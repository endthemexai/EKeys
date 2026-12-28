/**
 * 配置快照（0x07 / 0x08 / 0x87）—— 字段与 Firmware/desktop-app-protocol.md §5 对齐。
 */

import { asBool, asNumber, asRecord, asString } from "./frame";

export interface DeviceSettings {
  wifi_switch: number;
  connect_host: number;
  wifi_ssid: string;
  wifi_password: string;
  work_mode: number;
  rgb_mode: number;
  rgb_single_color: number;
  rgb_click_mode: number;
  rgb_brightness: number;
  rgb_speed: number;
  /** 主页主题：1=经典翻页（默认）、2=暗夜玻璃。 */
  tft_theme: number;
  tft_brightness: number;
  device_volume: number;
  audio_enable: number;
  power_mode: number;
  pc_status_mask: number;
  active_keymap_profile: number;
  /** 只读：未自定义名称时是 LVGL 内置符号字符。 */
  active_profile_name: string;
  /** 只读。 */
  active_profile_has_custom_icon: boolean;
}

export type SettingsField = keyof DeviceSettings;

/** 只读字段：仅用于展示，不会出现在 0x08 增量里。 */
export const READONLY_FIELDS = [
  "active_profile_name",
  "active_profile_has_custom_icon",
] as const;

/** 可写字段，0x08 只发送有变化的项。 */
export const WRITABLE_FIELDS: SettingsField[] = [
  "wifi_switch",
  "connect_host",
  "wifi_ssid",
  "wifi_password",
  "work_mode",
  "rgb_mode",
  "rgb_single_color",
  "rgb_click_mode",
  "rgb_brightness",
  "rgb_speed",
  "tft_theme",
  "tft_brightness",
  "device_volume",
  "audio_enable",
  "power_mode",
  "pc_status_mask",
  "active_keymap_profile",
];

/** 字段容量（字节）。 */
export const LIMITS = {
  ssidBytes: 32,
  passwordBytes: 64,
  tftBrightnessMin: 5,
  tftBrightnessMax: 100,
  brightnessMax: 100,
  volumeMax: 100,
} as const;

/** 24 色调色板（固件 kPalette24，索引 0 = 白）。 */
export const RGB_PALETTE = [
  "#ffffff",
  "#ff0000",
  "#ff4000",
  "#ff8000",
  "#ffc000",
  "#ffff00",
  "#c0ff00",
  "#80ff00",
  "#40ff00",
  "#00ff00",
  "#00ff40",
  "#00ff80",
  "#00ffc0",
  "#00ffff",
  "#00c0ff",
  "#0080ff",
  "#0040ff",
  "#0000ff",
  "#4000ff",
  "#8000ff",
  "#c000ff",
  "#ff00ff",
  "#ff00c0",
  "#ff0080",
] as const;

/** rgb_mode：0 关闭 … 8 拾音。 */
export const RGB_MODES = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

/** rgb_click_mode：0 关闭、1 单色、2 渐变（当前同单色）。 */
export const RGB_CLICK_MODES = [0, 1, 2] as const;

/** rgb_speed：0 慢、1 中、2 快。 */
export const RGB_SPEEDS = [0, 1, 2] as const;

/** work_mode：0 USB、1 BLE。 */
export const WORK_MODES = [0, 1] as const;

/** tft_theme：1 经典翻页、2 暗夜玻璃。 */
export const HOME_THEMES = [1, 2] as const;
export const DEFAULT_HOME_THEME = 1;

const DEFAULTS: DeviceSettings = {
  wifi_switch: 0,
  connect_host: 0,
  wifi_ssid: "",
  wifi_password: "",
  work_mode: 0,
  rgb_mode: 0,
  rgb_single_color: 0,
  rgb_click_mode: 0,
  rgb_brightness: 80,
  rgb_speed: 1,
  tft_theme: DEFAULT_HOME_THEME,
  tft_brightness: 75,
  device_volume: 60,
  audio_enable: 1,
  power_mode: 0,
  pc_status_mask: 0,
  active_keymap_profile: 0,
  active_profile_name: "",
  active_profile_has_custom_icon: false,
};

/** 非法主题 ID 回落默认主题（与固件归一规则一致）。 */
function normalizeHomeTheme(value: number): number {
  return (HOME_THEMES as readonly number[]).includes(value)
    ? value
    : DEFAULT_HOME_THEME;
}

/** 把 0x07 / 0x87 的 data 归一化为完整快照。 */
export function normalizeConfig(raw: unknown): DeviceSettings | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  return {
    wifi_switch: asNumber(obj.wifi_switch, DEFAULTS.wifi_switch),
    connect_host: asNumber(obj.connect_host, DEFAULTS.connect_host),
    wifi_ssid: asString(obj.wifi_ssid, DEFAULTS.wifi_ssid),
    wifi_password: asString(obj.wifi_password, DEFAULTS.wifi_password),
    work_mode: asNumber(obj.work_mode, DEFAULTS.work_mode),
    rgb_mode: asNumber(obj.rgb_mode, DEFAULTS.rgb_mode),
    rgb_single_color: asNumber(
      obj.rgb_single_color,
      DEFAULTS.rgb_single_color,
    ),
    rgb_click_mode: asNumber(obj.rgb_click_mode, DEFAULTS.rgb_click_mode),
    rgb_brightness: asNumber(obj.rgb_brightness, DEFAULTS.rgb_brightness),
    rgb_speed: asNumber(obj.rgb_speed, DEFAULTS.rgb_speed),
    tft_theme: normalizeHomeTheme(asNumber(obj.tft_theme, DEFAULTS.tft_theme)),
    tft_brightness: asNumber(obj.tft_brightness, DEFAULTS.tft_brightness),
    device_volume: asNumber(obj.device_volume, DEFAULTS.device_volume),
    audio_enable: asNumber(obj.audio_enable, DEFAULTS.audio_enable),
    power_mode: Math.min(Math.max(asNumber(obj.power_mode, DEFAULTS.power_mode), 0), 2),
    pc_status_mask: asNumber(obj.pc_status_mask, DEFAULTS.pc_status_mask),
    active_keymap_profile: asNumber(
      obj.active_keymap_profile,
      DEFAULTS.active_keymap_profile,
    ),
    active_profile_name: asString(
      obj.active_profile_name,
      DEFAULTS.active_profile_name,
    ),
    active_profile_has_custom_icon: asBool(
      obj.active_profile_has_custom_icon,
      DEFAULTS.active_profile_has_custom_icon,
    ),
  };
}

/** 生成 0x08 增量；没有变化返回 null。 */
export function diffConfig(
  base: DeviceSettings,
  draft: DeviceSettings,
): Partial<DeviceSettings> | null {
  const out: Partial<DeviceSettings> = {};
  let count = 0;
  for (const key of WRITABLE_FIELDS) {
    if (draft[key] !== base[key]) {
      (out as Record<string, unknown>)[key] = draft[key];
      count += 1;
    }
  }
  return count > 0 ? out : null;
}

export function countDirty(
  base: DeviceSettings,
  draft: DeviceSettings,
): number {
  return WRITABLE_FIELDS.filter((k) => draft[k] !== base[k]).length;
}

export function utf8Bytes(text: string): number {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text).length;
  return unescape(encodeURIComponent(text)).length;
}

/** 按 UTF-8 字符边界截断到 maxBytes。 */
export function truncateUtf8(text: string, maxBytes: number): string {
  if (utf8Bytes(text) <= maxBytes) return text;
  let out = "";
  let used = 0;
  for (const ch of text) {
    const size = utf8Bytes(ch);
    if (used + size > maxBytes) break;
    out += ch;
    used += size;
  }
  return out;
}

/** 下发前统一收敛到固件合法域。 */
export function sanitizeForWrite(
  partial: Partial<DeviceSettings>,
): Partial<DeviceSettings> {
  const out: Partial<DeviceSettings> = { ...partial };
  if (out.wifi_ssid !== undefined) {
    out.wifi_ssid = truncateUtf8(out.wifi_ssid, LIMITS.ssidBytes);
  }
  if (out.wifi_password !== undefined) {
    out.wifi_password = truncateUtf8(out.wifi_password, LIMITS.passwordBytes);
  }
  if (out.tft_theme !== undefined) {
    out.tft_theme = normalizeHomeTheme(out.tft_theme);
  }
  if (out.tft_brightness !== undefined) {
    out.tft_brightness = Math.min(
      LIMITS.tftBrightnessMax,
      Math.max(LIMITS.tftBrightnessMin, Math.round(out.tft_brightness)),
    );
  }
  if (out.rgb_brightness !== undefined) {
    out.rgb_brightness = Math.min(100, Math.max(0, Math.round(out.rgb_brightness)));
  }
  if (out.device_volume !== undefined) {
    out.device_volume = Math.min(100, Math.max(0, Math.round(out.device_volume)));
  }
  if (out.pc_status_mask !== undefined) {
    out.pc_status_mask = out.pc_status_mask >>> 0;
  }
  return out;
}

/** 是否为 RGB 调色板合法索引。 */
export function isPaletteIndex(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < RGB_PALETTE.length;
}
