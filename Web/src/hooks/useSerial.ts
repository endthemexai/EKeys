/**
 * useSerial — 通过 Web Serial API 连接 EKeys USB CDC 串口，
 * 并按行解析 JSON 协议帧（参见 docs/web-config-design.md §3）。
 *
 * 注意：
 * - 需要 Chrome / Edge 桌面版，且页面必须运行在 HTTPS 或 localhost；
 * - TinyUSB CDC 依赖 DTR，浏览器在 port.open() 时默认拉高 DTR/RTS；
 * - 串口同时承载日志和协议帧：仅以 `{` 开头的行进入 JSON 解析器，
 *   其它行通过 onLogLine 上抛（供 useDeviceLog 渲染）；
 * - close() 必须先释放 reader / writer，否则 port.close() 会抛
 *   "Cannot close port, read or write operation in progress";
 * - 读取循环异常（USB 拔出 / reader 抛错）通过 onError 上抛
 *   `{ kind: "deviceLost" }`，让 useEKeysDevice 把 phase 切回 idle。
 */

export type SerialFrame = Record<string, unknown>;

export type FrameCallback = (frame: SerialFrame) => void;
export type LogLineCallback = (line: string) => void;
export type ErrorCallback = (err: { kind: string; message: string }) => void;

export interface EKeysSerial {
  /** 写入一行 JSON 协议帧（自动追加 `\n`）。 */
  write: (line: string) => Promise<void>;
  /**
   * 写入原始字节（AI 二进制帧分片）。不追加任何分隔符。
   * 与 write() 共用同一串行队列，避免并发占用 writer 锁。
   */
  writeRaw: (data: Uint8Array) => Promise<void>;
  /** 订阅解析出的协议帧，返回取消订阅函数。 */
  onFrame: (cb: FrameCallback) => () => void;
  /** 订阅串口日志行（非 JSON 行）。 */
  onLogLine: (cb: LogLineCallback) => () => void;
  /** 订阅底层错误（reader 异常 / port 关闭事件）。 */
  onError: (cb: ErrorCallback) => () => void;
  /**
   * 彻底关闭串口。会取消读取循环、释放 reader/writer 锁、关闭 port。
   * 调用方可重复调用，后续调用是 no-op。
   */
  close: () => Promise<void>;
  /** 是否已经关闭。 */
  readonly closed: boolean;
}

/** VID = 0x303A (Espressif)，用于过滤设备列表。 */
const EKEYS_USB_FILTERS = [{ usbVendorId: 0x303a }] as const;

/** 检测浏览器是否支持 Web Serial。 */
export function isWebSerialSupported(): boolean {
  return typeof navigator !== "undefined" && "serial" in navigator;
}

export async function connectEKeysSerial(): Promise<EKeysSerial> {
  if (!isWebSerialSupported()) {
    throw new Error("当前浏览器不支持 Web Serial，请使用 Chrome / Edge 桌面版");
  }

  const nav = navigator as unknown as {
    serial: {
      requestPort: (opts?: { filters?: unknown[] }) => Promise<SerialPort>;
    };
  };

  const port = await nav.serial.requestPort({ filters: [...EKEYS_USB_FILTERS] });
  await port.open({ baudRate: 115200, bufferSize: 4096 });

  const decoder = new TextDecoder("utf-8");
  const encoder = new TextEncoder();
  const frameCallbacks: FrameCallback[] = [];
  const logCallbacks: LogLineCallback[] = [];
  const errorCallbacks: ErrorCallback[] = [];
  let buffer = "";
  let closed = false;
  let fatalEmitted = false;
  /** 所有写操作串行化：Web Serial 的 writer 是独占锁，两处同时 write 会抛错。 */
  let writeChain: Promise<void> = Promise.resolve();

  function enqueueWrite(task: () => Promise<void>): Promise<void> {
    const next = writeChain.then(task, task);
    writeChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  // 必须保留 reader / writer 引用，关闭时释放锁
  const reader = port.readable!.getReader();
  const writer = port.writable!.getWriter();

  function emitError(err: { kind: string; message: string }) {
    if (fatalEmitted) return;
    fatalEmitted = true;
    errorCallbacks.forEach((cb) => cb(err));
  }

  // 异步读取循环：按 \n 切帧，过滤日志，仅向订阅者分发 JSON 帧
  const readLoop = (async () => {
    try {
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          buffer += decoder.decode(value, { stream: true });

          let idx = buffer.indexOf("\n");
          while (idx >= 0) {
            const line = buffer.slice(0, idx).replace(/\r$/, "");
            buffer = buffer.slice(idx + 1);
            const trimmed = line.trim();
            if (trimmed.startsWith("{")) {
              try {
                const obj = JSON.parse(trimmed) as SerialFrame;
                frameCallbacks.forEach((cb) => cb(obj));
              } catch {
                /* 忽略坏 JSON：当作日志行转发 */
                logCallbacks.forEach((cb) => cb(line));
              }
            } else if (trimmed.length > 0) {
              logCallbacks.forEach((cb) => cb(line));
            }
            idx = buffer.indexOf("\n");
          }
        }
      }
      // 正常退出：reader done —— 通常意味着设备拔出
      emitError({ kind: "deviceLost", message: "serial stream closed" });
    } catch (e) {
      emitError({
        kind: "deviceLost",
        message: e instanceof Error ? e.message : String(e),
      });
    }
  })();

  async function close(): Promise<void> {
    if (closed) return;
    closed = true;

    // 1) 取消底层 readable，让 reader.read() 立刻返回 done
    try {
      if (port.readable) await port.readable.cancel();
    } catch {
      /* ignore */
    }
    // 2) 中断底层 writable
    try {
      if (port.writable) await port.writable.abort();
    } catch {
      /* ignore */
    }
    // 3) 释放 reader / writer 锁
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
    try {
      writer.releaseLock();
    } catch {
      /* ignore */
    }
    // 4) 等待读取循环退出
    try {
      await readLoop;
    } catch {
      /* ignore */
    }
    // 5) 最后才能 close port
    try {
      await port.close();
    } catch {
      /* 串口可能已关闭 */
    }
  }

  return {
    async write(line: string) {
      if (closed) throw new Error("serial closed");
      /* 固件按 '\n' 切行解析，缺行尾分隔符的帧会一直滞留，必须补齐 */
      const bytes = encoder.encode(line.endsWith("\n") ? line : `${line}\n`);
      await enqueueWrite(() => writer.write(bytes));
    },
    async writeRaw(data: Uint8Array) {
      if (closed) throw new Error("serial closed");
      await enqueueWrite(() => writer.write(data));
    },
    onFrame(cb) {
      frameCallbacks.push(cb);
      return () => {
        const i = frameCallbacks.indexOf(cb);
        if (i >= 0) frameCallbacks.splice(i, 1);
      };
    },
    onLogLine(cb) {
      logCallbacks.push(cb);
      return () => {
        const i = logCallbacks.indexOf(cb);
        if (i >= 0) logCallbacks.splice(i, 1);
      };
    },
    onError(cb) {
      errorCallbacks.push(cb);
      return () => {
        const i = errorCallbacks.indexOf(cb);
        if (i >= 0) errorCallbacks.splice(i, 1);
      };
    },
    close,
    get closed() {
      return closed;
    },
  };
}

/** 浏览器原生 SerialPort 类型的最少子集，用于避开 lib.dom 缺失的问题。 */
type SerialPort = {
  open: (opts: { baudRate: number; bufferSize?: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};
