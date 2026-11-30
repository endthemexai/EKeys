/**
 * 命令 ID 与响应规则 —— 对齐 Firmware/desktop-app-protocol.md v0.3。
 */

export const CMD = {
  CONF_VERSION_GET: 0x01,
  CONF_VERSION_SET: 0x02,
  DEVICE_INFO_GET: 0x03,
  DEVICE_INFO_SET: 0x04,
  KEYMAP_GET: 0x05,
  KEYMAP_SET: 0x06,
  CONFIG_GET: 0x07,
  CONFIG_SET: 0x08,
  KEY_EVENT: 0x09,
  HEARTBEAT: 0x0a,
  FIRMWARE_INFO: 0x0b,
  PC_STATUS: 0x0d,
  MUSIC_STATUS: 0x0e,
  MUSIC_CONTROL: 0x0f,
  PROFILE_STATE: 0x10,
  PROFILE_ICON_SET: 0x11,
  HA_STATUS: 0x12,
  TIME_SET: 0x13,
  FIRMWARE_DOWNLOAD: 0x14,
  PROFILE_NAME_SET: 0x15,
  AUDIO_FILE: 0x16,
  AUDIO_PAD: 0x17,
} as const;

export type CommandId = (typeof CMD)[keyof typeof CMD];

/** 一般响应帧的 cmd = 请求 cmd | 0x80。 */
export const RESPONSE_FLAG = 0x80;

export function responseCmd(cmd: number): number {
  return cmd | RESPONSE_FLAG;
}

/** 帧是否为某条请求的响应（含 0x10 不回 0x80 的例外）。 */
export function matchesResponse(cmd: number, request: number): boolean {
  return cmd === responseCmd(request) || cmd === request;
}

/** 超时档位（毫秒）。 */
export const TIMEOUT = {
  /** GET 类 / 心跳。 */
  fast: 2500,
  /** 普通命令。 */
  normal: 3000,
  /** 0x06 键映射写入：固件 ACK 先回、落盘约 4s，官方建议 ≥5s。 */
  keymapWrite: 8000,
  /** 0x08 配置写入。 */
  configWrite: 6000,
  /** 0x16 音频数据块。 */
  audioChunk: 5000,
  /** 0x16 end / 0x17 绑定落盘。 */
  audioCommit: 8000,
  /** OTA：固件下载最坏 2~3 分钟。 */
  ota: 180000,
} as const;
