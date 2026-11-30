/**
 * 帧编解码 —— 一条消息 = 一行 UTF-8 JSON + `\n`。
 * 响应业务字段偶有放在顶层（0x03 device_info / 0x0B firmware / 0x05 keymap /
 * 0x10 profile_state），因此 Frame 保留任意顶层字段。
 */

export interface Frame {
  cmd: number;
  seq?: number;
  status?: number;
  error?: string;
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface RequestFrame {
  cmd: number;
  seq: number;
  data?: Record<string, unknown>;
}

export function buildRequest(
  cmd: number,
  seq: number,
  data?: Record<string, unknown>,
): string {
  const frame: RequestFrame = { cmd, seq };
  if (data !== undefined) frame.data = data;
  return JSON.stringify(frame);
}

/** 解析一行；非法 JSON / 缺少 cmd 返回 null。 */
export function parseFrame(line: string): Frame | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.cmd !== "number") return null;
    return obj as Frame;
  } catch {
    return null;
  }
}

export function frameError(frame: Frame): string | null {
  if (frame.status === undefined || frame.status === 0) return null;
  return frame.error || `device error (cmd 0x${frame.cmd.toString(16)})`;
}

/** 字符串化用于日志展示（保留原始顺序）。 */
export function stringifyFrame(frame: Frame): string {
  return JSON.stringify(frame);
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

export function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : fallback;
}

export function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function asBool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}
