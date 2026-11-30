/**
 * 音效板（0x16 / 0x17）常量与响应解析。
 *
 * 文件存放在 SPIFFS 根目录，命名白名单 `^[a-z0-9_]{1,20}\.(mp3|wav)$`，
 * 单文件 1B~2MB；上传分块固定 1024B，index 严格递增。
 */

import { asNumber, asRecord, asString } from "./frame";

export const AUDIO_NAME_RE = /^[a-z0-9_]{1,20}\.(mp3|wav)$/;
export const AUDIO_CHUNK_SIZE = 1024;
export const AUDIO_MAX_BYTES = 2 * 1024 * 1024;
export const AUDIO_MAX_B64_CHARS = 1400;
export const AUDIO_PAD_KEYS = 11;

export interface AudioFile {
  name: string;
  size: number;
}

export interface AudioUsage {
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
}

export interface AudioListResult extends AudioUsage {
  files: AudioFile[];
}

export interface AudioPad {
  key: number;
  file: string;
}

export function isValidAudioName(name: string): boolean {
  return AUDIO_NAME_RE.test(name);
}

/** 从 File 名推断规范化的设备文件名（小写、空格转下划线）。 */
export function normalizeAudioName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const ext = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : "";
  const base = (dot >= 0 ? fileName.slice(0, dot) : fileName)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .slice(0, 20);
  return `${base || "clip"}.${ext === "wav" ? "wav" : "mp3"}`;
}

export function parseAudioList(data: unknown): AudioListResult | null {
  const obj = asRecord(data);
  if (!obj) return null;
  const files: AudioFile[] = [];
  if (Array.isArray(obj.files)) {
    for (const item of obj.files) {
      const file = asRecord(item);
      if (!file) continue;
      const name = asString(file.name);
      if (!name) continue;
      files.push({ name, size: asNumber(file.size, 0) });
    }
  }
  return {
    files,
    total_bytes: asNumber(obj.total_bytes, 0),
    used_bytes: asNumber(obj.used_bytes, 0),
    free_bytes: asNumber(obj.free_bytes, 0),
  };
}

export function parsePads(data: unknown): AudioPad[] | null {
  const obj = asRecord(data);
  if (!obj || !Array.isArray(obj.pads)) return null;
  const out: AudioPad[] = [];
  for (const item of obj.pads) {
    const pad = asRecord(item);
    if (!pad) continue;
    const key = asNumber(pad.key, 0);
    if (key < 1 || key > AUDIO_PAD_KEYS) continue;
    out.push({ key, file: asString(pad.file) });
  }
  out.sort((a, b) => a.key - b.key);
  return out;
}

export function emptyPads(): AudioPad[] {
  return Array.from({ length: AUDIO_PAD_KEYS }, (_, i) => ({
    key: i + 1,
    file: "",
  }));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 1024B 分块 → Base64（避免 btoa 参数过长）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 512;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}
