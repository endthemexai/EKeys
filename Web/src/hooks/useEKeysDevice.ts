/**
 * useEKeysDevice — Web Serial 连接、请求/响应匹配、心跳与主动推送。
 *
 * 连接流程：0x01 版本 → 0x03 设备信息 → 0x07 配置 → 0x10 Profile
 * → 0x0B 固件信息 → 0x13 时间注入（失败忽略）。之后每 5s 心跳，
 * 连续 3 次失败判定离线。
 *
 * 推送：0x87 配置快照、0x10 Profile 状态、0x0F 音乐控制。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CMD,
  TIMEOUT,
  matchesResponse,
  responseCmd,
} from "../protocol/commands";
import {
  asNumber,
  asRecord,
  asString,
  buildRequest,
  frameError,
  stringifyFrame,
  type Frame,
} from "../protocol/frame";
import {
  normalizeConfig,
  sanitizeForWrite,
  type DeviceSettings,
} from "../protocol/settings";
import {
  parseKeymapFrame,
  type KeymapSnapshot,
} from "../protocol/keymap";
import {
  parseProfileFrame,
  type ProfileMeta,
  type ProfileState,
} from "../protocol/profile";
import {
  AUDIO_CHUNK_SIZE,
  AUDIO_MAX_BYTES,
  bytesToBase64,
  isValidAudioName,
  parseAudioList,
  parsePads,
  type AudioListResult,
  type AudioPad,
} from "../protocol/audio";
import {
  connectEKeysSerial,
  isWebSerialSupported,
  type EKeysSerial,
} from "./useSerial";
import { useDeviceLog } from "./useDeviceLog";

export type Phase = "idle" | "connecting" | "connected" | "disconnecting";

export interface DeviceError {
  kind: string;
  message: string;
}

export interface DeviceInfo {
  device_name: string;
  device_id: string;
  firmware_version: string;
  protocol_version: number;
  protocol_minor: number;
  config_version: number;
  /** 仅 0x04 响应携带，0x03 不返回。 */
  serial?: string;
}

export interface FirmwareInfo {
  version: string;
  device: string;
  protocol_version: number;
  protocol_minor: number;
  build_date: string;
  build_time: string;
}

export interface DeviceSnapshot {
  configVersion: number | null;
  info: DeviceInfo | null;
  config: DeviceSettings | null;
  profileState: ProfileState | null;
  profiles: ProfileMeta[];
  firmware: FirmwareInfo | null;
}

interface Pending {
  cmd: number;
  resolve: (frame: Frame) => void;
  reject: (err: Error) => void;
  timer: number;
}

const EMPTY_SNAPSHOT: DeviceSnapshot = {
  configVersion: null,
  info: null,
  config: null,
  profileState: null,
  profiles: [],
  firmware: null,
};

const HEARTBEAT_INTERVAL_MS = 5000;
const HEARTBEAT_MAX_MISSES = 3;
/** OTA 触发后等待设备自动重启的窗口：窗口内失联不判离线。 */
const OTA_REBOOT_WINDOW_MS = 150000;
const LOG_LINE_LIMIT = 600;

function truncateForLog(line: string): string {
  return line.length > LOG_LINE_LIMIT
    ? `${line.slice(0, LOG_LINE_LIMIT)}… (${line.length} B)`
    : line;
}

function parseDeviceInfo(frame: Frame): DeviceInfo | null {
  const obj = asRecord(frame.device_info);
  if (!obj) return null;
  return {
    device_name: asString(obj.device_name, "EKeys"),
    device_id: asString(obj.device_id),
    firmware_version: asString(obj.firmware_version),
    protocol_version: asNumber(obj.protocol_version, 1),
    protocol_minor: asNumber(obj.protocol_minor, 0),
    config_version: asNumber(obj.config_version, 0),
  };
}

function parseFirmware(frame: Frame): FirmwareInfo | null {
  const obj = asRecord(frame.firmware);
  if (!obj) return null;
  return {
    version: asString(obj.version),
    device: asString(obj.device),
    protocol_version: asNumber(obj.protocol_version, 1),
    protocol_minor: asNumber(obj.protocol_minor, 0),
    build_date: asString(obj.build_date),
    build_time: asString(obj.build_time),
  };
}

function currentTimePayload(): { epoch: number; tz: string } {
  const now = new Date();
  const offsetHours = -now.getTimezoneOffset() / 60;
  const sign = offsetHours >= 0 ? "-" : "+";
  const tz =
    offsetHours === 0 ? "UTC" : `UTC${sign}${Math.abs(offsetHours)}`;
  return { epoch: Math.floor(now.getTime() / 1000), tz };
}

export function useEKeysDevice() {
  const supported = isWebSerialSupported();
  const { entries, push: pushLog, clear: clearLog } = useDeviceLog();

  const [phase, setPhaseState] = useState<Phase>("idle");
  const [snapshot, setSnapshot] = useState<DeviceSnapshot>(EMPTY_SNAPSHOT);
  const [error, setError] = useState<DeviceError | null>(null);

  const phaseRef = useRef<Phase>("idle");
  const serialRef = useRef<EKeysSerial | null>(null);
  const pendingRef = useRef(new Map<number, Pending>());
  const seqRef = useRef(1);
  const missedRef = useRef(0);
  const heartbeatRef = useRef<number | null>(null);
  const unsubsRef = useRef<Array<() => void>>([]);
  /** 固件 OTA ACK 后进入“预期重启”窗口，期间心跳超时不判离线。 */
  const rebootExpectedRef = useRef(false);
  const rebootTimerRef = useRef<number | null>(null);
  const disconnectRef = useRef<(reason?: DeviceError) => Promise<void>>(
    async () => undefined,
  );

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  /** 通过函数读取，避免 TS 把 ref 收窄成某个字面量。 */
  const readPhase = useCallback((): Phase => phaseRef.current, []);

  const stopHeartbeat = useCallback(() => {
    if (heartbeatRef.current !== null) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
  }, []);

  /** 结束“预期重启”状态并清理兜底定时器。 */
  const clearRebootExpected = useCallback(() => {
    rebootExpectedRef.current = false;
    if (rebootTimerRef.current !== null) {
      window.clearTimeout(rebootTimerRef.current);
      rebootTimerRef.current = null;
    }
  }, []);

  const rejectAll = useCallback((message: string) => {
    pendingRef.current.forEach((pending) => {
      window.clearTimeout(pending.timer);
      pending.reject(new Error(message));
    });
    pendingRef.current.clear();
  }, []);

  const teardown = useCallback(
    async (message?: string) => {
      stopHeartbeat();
      rejectAll(message ?? "connection closed");
      unsubsRef.current.forEach((fn) => {
        try {
          fn();
        } catch {
          /* ignore */
        }
      });
      unsubsRef.current = [];
      const serial = serialRef.current;
      serialRef.current = null;
      if (serial) {
        try {
          await serial.close();
        } catch {
          /* ignore */
        }
      }
    },
    [rejectAll, stopHeartbeat],
  );

  const handleFrame = useCallback(
    (frame: Frame) => {
      pushLog("rx", "info", truncateForLog(stringifyFrame(frame)));
      const cmd = frame.cmd;
      const seq = typeof frame.seq === "number" ? frame.seq : 0;

      if (seq !== 0) {
        const pending = pendingRef.current.get(seq);
        if (pending && (matchesResponse(cmd, pending.cmd) || cmd === 0x80)) {
          pendingRef.current.delete(seq);
          window.clearTimeout(pending.timer);
          const failure = frameError(frame);
          if (failure) pending.reject(new Error(failure));
          else pending.resolve(frame);
        }
      }

      // 0x87 配置推送（也可能是 0x07 的响应，由调用方读取）
      if (cmd === responseCmd(CMD.CONFIG_GET)) {
        const config = normalizeConfig(frame.data);
        if (config) setSnapshot((prev) => ({ ...prev, config }));
      }

      // 0x10 Profile 状态：响应 cmd 仍是 0x10，无 status
      if (cmd === CMD.PROFILE_STATE) {
        const parsed = parseProfileFrame(frame);
        if (parsed) {
          setSnapshot((prev) => ({
            ...prev,
            profileState: parsed.state ?? prev.profileState,
            profiles:
              parsed.profiles.length > 0 ? parsed.profiles : prev.profiles,
          }));
        }
      }

      // 0x0F 音乐控制（顶层 music_control.action）
      if (cmd === CMD.MUSIC_CONTROL) {
        const music = asRecord(frame.music_control);
        const action = asString(music?.action);
        if (action) pushLog("app", "info", `music_control: ${action}`);
      }
    },
    [pushLog],
  );

  const sendCmd = useCallback(
    (
      cmd: number,
      data?: Record<string, unknown>,
      timeout: number = TIMEOUT.normal,
    ): Promise<Frame> => {
      const serial = serialRef.current;
      if (!serial) {
        return Promise.reject(new Error("device not connected"));
      }
      const seq = seqRef.current++;
      const line = buildRequest(cmd, seq, data);
      pushLog("tx", "info", truncateForLog(line));
      return new Promise<Frame>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          pendingRef.current.delete(seq);
          reject(new Error(`timeout: cmd 0x${cmd.toString(16)}`));
        }, timeout);
        pendingRef.current.set(seq, { cmd, resolve, reject, timer });
        serial.write(line).catch((err: unknown) => {
          const pending = pendingRef.current.get(seq);
          if (pending) {
            pendingRef.current.delete(seq);
            window.clearTimeout(pending.timer);
          }
          reject(err instanceof Error ? err : new Error(String(err)));
        });
      });
    },
    [pushLog],
  );

  const startHeartbeat = useCallback(() => {
    stopHeartbeat();
    missedRef.current = 0;
    heartbeatRef.current = window.setInterval(() => {
      void sendCmd(CMD.HEARTBEAT, undefined, TIMEOUT.fast).then(
        () => {
          missedRef.current = 0;
          /* 设备仍能回心跳 → 说明未重启（如 OTA 失败），退出预期重启态 */
          if (rebootExpectedRef.current) clearRebootExpected();
        },
        () => {
          /* OTA 阻塞或重启窗口内的心跳超时属预期，不计入离线判定 */
          if (rebootExpectedRef.current) return;
          missedRef.current += 1;
          if (missedRef.current >= HEARTBEAT_MAX_MISSES) {
            void disconnectRef.current({
              kind: "offline",
              message: "heartbeat lost",
            });
          }
        },
      );
    }, HEARTBEAT_INTERVAL_MS);
  }, [clearRebootExpected, sendCmd, stopHeartbeat]);

  const refreshConfig = useCallback(async () => {
    const frame = await sendCmd(CMD.CONFIG_GET);
    const config = normalizeConfig(frame.data);
    if (config) setSnapshot((prev) => ({ ...prev, config }));
    return config;
  }, [sendCmd]);

  const refreshProfile = useCallback(async () => {
    const frame = await sendCmd(CMD.PROFILE_STATE, undefined, TIMEOUT.fast);
    const parsed = parseProfileFrame(frame);
    if (parsed) {
      setSnapshot((prev) => ({
        ...prev,
        profileState: parsed.state ?? prev.profileState,
        profiles: parsed.profiles.length > 0 ? parsed.profiles : prev.profiles,
      }));
    }
    return parsed;
  }, [sendCmd]);

  const refreshFirmware = useCallback(async () => {
    const frame = await sendCmd(CMD.FIRMWARE_INFO, undefined, TIMEOUT.normal);
    const firmware = parseFirmware(frame);
    if (firmware) setSnapshot((prev) => ({ ...prev, firmware }));
    return firmware;
  }, [sendCmd]);

  const refreshDeviceInfo = useCallback(async () => {
    const frame = await sendCmd(CMD.DEVICE_INFO_GET, undefined, TIMEOUT.fast);
    const info = parseDeviceInfo(frame);
    if (info) setSnapshot((prev) => ({ ...prev, info }));
    return info;
  }, [sendCmd]);

  const syncTime = useCallback(async () => {
    await sendCmd(CMD.TIME_SET, { ...currentTimePayload() }, TIMEOUT.normal);
  }, [sendCmd]);

  const connect = useCallback(async () => {
    if (phaseRef.current !== "idle") return;
    clearRebootExpected();
    setError(null);
    setPhase("connecting");
    try {
      const serial = await connectEKeysSerial();
      serialRef.current = serial;
      unsubsRef.current.push(
        serial.onFrame((frame) => handleFrame(frame as unknown as Frame)),
        serial.onLogLine((line) => pushLog("firmware", "info", line)),
        serial.onError((err) => {
          if (err.kind !== "deviceLost") return;
          /* OTA 成功后设备主动重启导致串口消失，属预期，不报错 */
          if (rebootExpectedRef.current) {
            pushLog("app", "info", "device rebooted after firmware update");
            void disconnectRef.current();
            return;
          }
          void disconnectRef.current({
            kind: "deviceLost",
            message: err.message,
          });
        }),
      );

      const versionFrame = await sendCmd(
        CMD.CONF_VERSION_GET,
        undefined,
        TIMEOUT.fast,
      );
      const versionData = asRecord(versionFrame.data);
      const configVersion = asNumber(versionData?.version, 0);

      const infoFrame = await sendCmd(CMD.DEVICE_INFO_GET);
      const configFrame = await sendCmd(CMD.CONFIG_GET);
      const profileFrame = await sendCmd(
        CMD.PROFILE_STATE,
        undefined,
        TIMEOUT.fast,
      ).catch(() => null);
      const firmwareFrame = await sendCmd(CMD.FIRMWARE_INFO).catch(
        () => null,
      );

      const parsedProfile = profileFrame
        ? parseProfileFrame(profileFrame)
        : null;

      setSnapshot({
        configVersion,
        info: parseDeviceInfo(infoFrame),
        config: normalizeConfig(configFrame.data),
        profileState: parsedProfile?.state ?? null,
        profiles: parsedProfile?.profiles ?? [],
        firmware: firmwareFrame ? parseFirmware(firmwareFrame) : null,
      });

      await sendCmd(CMD.TIME_SET, { ...currentTimePayload() }, TIMEOUT.fast).catch(
        () => undefined,
      );

      if (readPhase() === "connecting") {
        setPhase("connected");
        startHeartbeat();
        pushLog("app", "info", "device ready");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      /* 用户在浏览器设备选择器中取消（requestPort 抛 NotFoundError）不算连接失败 */
      const cancelled =
        e instanceof DOMException
          ? e.name === "NotFoundError"
          : /no device selected/i.test(message);
      if (readPhase() === "connecting") {
        await teardown();
        setPhase("idle");
        if (cancelled) {
          pushLog("app", "info", "connect cancelled by user");
        } else {
          setError({ kind: "connectFailed", message });
          pushLog("app", "error", `connect failed: ${message}`);
        }
      }
    }
  }, [
    clearRebootExpected,
    handleFrame,
    pushLog,
    readPhase,
    sendCmd,
    setPhase,
    startHeartbeat,
    teardown,
  ]);

  const disconnect = useCallback(
    async (reason?: DeviceError) => {
      clearRebootExpected();
      const current = readPhase();
      if (current === "idle" || current === "disconnecting") {
        return;
      }
      setPhase("disconnecting");
      await teardown(reason?.message);
      setPhase("idle");
      setSnapshot(EMPTY_SNAPSHOT);
      if (reason) setError(reason);
      pushLog("app", "info", reason ? reason.kind : "disconnected");
    },
    [clearRebootExpected, pushLog, readPhase, setPhase, teardown],
  );
  disconnectRef.current = disconnect;

  const applyConfig = useCallback(
    async (partial: Partial<DeviceSettings>) => {
      const clean = sanitizeForWrite(partial);
      if (Object.keys(clean).length === 0) return null;
      await sendCmd(CMD.CONFIG_SET, { config: clean }, TIMEOUT.configWrite);
      return clean;
    },
    [sendCmd],
  );

  const setProfileName = useCallback(
    async (profile: number, name: string) => {
      await sendCmd(CMD.PROFILE_NAME_SET, { profile, name }, TIMEOUT.normal);
      await refreshProfile().catch(() => null);
    },
    [refreshProfile, sendCmd],
  );

  const setProfileIcon = useCallback(
    async (profile: number, pngBase64: string | null) => {
      if (pngBase64 && pngBase64.length > 5500) {
        throw new Error("icon base64 too large (max 4096B png)");
      }
      const icon: Record<string, unknown> = {
        profile,
        clear: pngBase64 === null,
      };
      if (pngBase64 !== null) icon.png_base64 = pngBase64;
      await sendCmd(
        CMD.PROFILE_ICON_SET,
        { profile_icon: icon },
        TIMEOUT.normal,
      );
      await refreshProfile().catch(() => null);
    },
    [refreshProfile, sendCmd],
  );

  const readKeymap = useCallback(
    async (profile?: number): Promise<KeymapSnapshot | null> => {
      const data =
        profile === undefined ? undefined : { profile };
      const frame = await sendCmd(CMD.KEYMAP_GET, data, TIMEOUT.normal);
      return parseKeymapFrame(frame);
    },
    [sendCmd],
  );

  const writeKeymap = useCallback(
    async (data: Record<string, unknown>) => {
      await sendCmd(CMD.KEYMAP_SET, data, TIMEOUT.keymapWrite);
      return true;
    },
    [sendCmd],
  );

  const enterDownloadMode = useCallback(async () => {
    try {
      await sendCmd(CMD.FIRMWARE_DOWNLOAD, undefined, TIMEOUT.normal);
    } catch {
      /* 设备复位会直接断开，视为成功 */
    }
    await disconnectRef.current();
    return true;
  }, [sendCmd]);

  const ota = useCallback(
    async (url: string, checksum: string) => {
      await sendCmd(CMD.FIRMWARE_INFO, { url, checksum }, TIMEOUT.ota);
      /*
       * 固件回 ACK 后立即阻塞执行 OTA 并自动重启：进入预期重启窗口，
       * 期间心跳超时不判离线；设备回心跳（OTA 失败）或串口断开（重启）
       * 都会结束该状态。
       */
      rebootExpectedRef.current = true;
      missedRef.current = 0;
      if (rebootTimerRef.current !== null) {
        window.clearTimeout(rebootTimerRef.current);
      }
      rebootTimerRef.current = window.setTimeout(() => {
        rebootExpectedRef.current = false;
        rebootTimerRef.current = null;
      }, OTA_REBOOT_WINDOW_MS);
      return true;
    },
    [sendCmd],
  );

  /* ------------------------------------------------------------ 音频 */

  const listAudio = useCallback(async (): Promise<AudioListResult | null> => {
    const frame = await sendCmd(
      CMD.AUDIO_FILE,
      { op: "list" },
      TIMEOUT.normal,
    );
    return parseAudioList(frame.data);
  }, [sendCmd]);

  const listPads = useCallback(async (): Promise<AudioPad[] | null> => {
    const frame = await sendCmd(CMD.AUDIO_PAD, { op: "get" }, TIMEOUT.normal);
    return parsePads(frame.data);
  }, [sendCmd]);

  const setPad = useCallback(
    async (key: number, file: string) => {
      const frame = await sendCmd(
        CMD.AUDIO_PAD,
        { op: "set", key, file },
        TIMEOUT.audioCommit,
      );
      return parsePads(frame.data) ?? null;
    },
    [sendCmd],
  );

  const playPad = useCallback(
    async (key: number) => {
      await sendCmd(CMD.AUDIO_PAD, { op: "play", key }, TIMEOUT.normal);
      return true;
    },
    [sendCmd],
  );

  const playFile = useCallback(
    async (file: string) => {
      await sendCmd(CMD.AUDIO_PAD, { op: "play", file }, TIMEOUT.normal);
      return true;
    },
    [sendCmd],
  );

  const stopAudio = useCallback(async () => {
    await sendCmd(CMD.AUDIO_PAD, { op: "stop" }, TIMEOUT.normal);
  }, [sendCmd]);

  const deleteAudio = useCallback(
    async (name: string) => {
      const frame = await sendCmd(
        CMD.AUDIO_FILE,
        { op: "delete", name },
        TIMEOUT.audioCommit,
      );
      return parsePads(frame.data) ?? null;
    },
    [sendCmd],
  );

  const uploadAudio = useCallback(
    async (
      file: File,
      name: string,
      onProgress?: (ratio: number) => void,
    ) => {
      if (!isValidAudioName(name)) {
        throw new Error("invalid audio name");
      }
      if (file.size <= 0 || file.size > AUDIO_MAX_BYTES) {
        throw new Error("audio size must be 1B~2MB");
      }
      const buffer = new Uint8Array(await file.arrayBuffer());
      if (buffer.length !== file.size) {
        throw new Error("failed to read file");
      }

      await sendCmd(
        CMD.AUDIO_FILE,
        { op: "begin", name, size: buffer.length },
        TIMEOUT.normal,
      );
      try {
        let index = 0;
        for (let offset = 0; offset < buffer.length; offset += AUDIO_CHUNK_SIZE) {
          const chunk = buffer.subarray(
            offset,
            Math.min(offset + AUDIO_CHUNK_SIZE, buffer.length),
          );
          await sendCmd(
            CMD.AUDIO_FILE,
            {
              op: "data",
              name,
              index,
              b64: bytesToBase64(chunk),
            },
            TIMEOUT.audioChunk,
          );
          index += 1;
          onProgress?.(Math.min(1, (offset + chunk.length) / buffer.length));
        }
        await sendCmd(
          CMD.AUDIO_FILE,
          { op: "end", name, size: buffer.length },
          TIMEOUT.audioCommit,
        );
        onProgress?.(1);
        return true;
      } catch (e) {
        await sendCmd(
          CMD.AUDIO_FILE,
          { op: "abort", name },
          TIMEOUT.normal,
        ).catch(() => undefined);
        throw e;
      }
    },
    [sendCmd],
  );

  /* ------------------------------------------------------------ 生命周期 */

  const refreshAll = useCallback(async () => {
    await Promise.allSettled([
      refreshDeviceInfo(),
      refreshConfig(),
      refreshProfile(),
      refreshFirmware(),
    ]);
  }, [refreshConfig, refreshDeviceInfo, refreshFirmware, refreshProfile]);

  useEffect(() => {
    return () => {
      clearRebootExpected();
      stopHeartbeat();
      rejectAll("unmounted");
      const serial = serialRef.current;
      serialRef.current = null;
      if (serial) void serial.close();
    };
  }, [clearRebootExpected, rejectAll, stopHeartbeat]);

  return {
    supported,
    phase,
    connected: phase === "connected",
    snapshot,
    error,
    clearError: () => setError(null),
    log: { entries, clear: clearLog, push: pushLog },
    connect,
    disconnect,
    refreshAll,
    refreshConfig,
    refreshProfile,
    refreshFirmware,
    refreshDeviceInfo,
    syncTime,
    applyConfig,
    setProfileName,
    setProfileIcon,
    readKeymap,
    writeKeymap,
    enterDownloadMode,
    ota,
    listAudio,
    listPads,
    setPad,
    playPad,
    playFile,
    stopAudio,
    deleteAudio,
    uploadAudio,
    sendCmd,
  };
}

export type EKeysDevice = ReturnType<typeof useEKeysDevice>;
