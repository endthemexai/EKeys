/**
 * useDeviceLog — TX / RX / Firmware / App 四类会话日志仓库。
 *
 * 长连接下的性能与内存约束：
 * - 日志放在模块级外部 store（useSyncExternalStore 订阅），push 不再 setState
 *   触发整个 App / 当前面板重渲染，仅日志面板订阅刷新；
 * - 批量合帧刷新（FLUSH_INTERVAL_MS）：突发事件（连接初始化、固件日志刷屏、
 *   大帧收发）合并为每 120ms 一次通知；
 * - 条数 + 总字符数双上限淘汰最旧日志，避免长时间连接内存无限增长；
 * - 单条超长文本（异常行）按 MAX_ENTRY_CHARS 保护性截断。
 */

import { useSyncExternalStore } from "react";

export type LogChannel = "tx" | "rx" | "firmware" | "app";
export type LogLevel = "info" | "warn" | "error";

export interface LogEntry {
  id: number;
  ts: number;
  channel: LogChannel;
  level: LogLevel;
  text: string;
}

const MAX_ENTRIES = 2000;
/** 总字符预算（约 1.5M 字符），超预算优先淘汰最旧日志。 */
const MAX_TOTAL_CHARS = 1_500_000;
/** 单条日志字符上限（协议最长帧约 12KB，此值仅防异常超长行）。 */
const MAX_ENTRY_CHARS = 128 * 1024;
const FLUSH_INTERVAL_MS = 120;

let entries: LogEntry[] = [];
let totalChars = 0;
let seq = 1;
let pending: LogEntry[] = [];
let timer: number | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((cb) => cb());
}

function clampText(text: string): string {
  if (text.length <= MAX_ENTRY_CHARS) return text;
  return `${text.slice(0, MAX_ENTRY_CHARS)} … (${text.length - MAX_ENTRY_CHARS} chars truncated)`;
}

function flush(): void {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
  if (pending.length === 0) return;
  const batch = pending;
  pending = [];
  let next = entries.concat(batch);
  for (const item of batch) {
    totalChars += item.text.length;
  }
  let drop = 0;
  while (
    drop < next.length &&
    (next.length - drop > MAX_ENTRIES || totalChars > MAX_TOTAL_CHARS)
  ) {
    totalChars -= next[drop].text.length;
    drop += 1;
  }
  if (drop > 0) next = next.slice(drop);
  entries = next;
  notify();
}

export function pushLog(
  channel: LogChannel,
  level: LogLevel,
  text: string,
): void {
  pending.push({
    id: seq++,
    ts: Date.now(),
    channel,
    level,
    text: clampText(text),
  });
  if (timer === null) {
    timer = window.setTimeout(flush, FLUSH_INTERVAL_MS);
  }
}

export function clearLog(): void {
  pending = [];
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
  if (entries.length === 0) return;
  entries = [];
  totalChars = 0;
  notify();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot(): LogEntry[] {
  return entries;
}

/** 日志面板专用：订阅日志仓库（其它组件不会因日志刷新而重渲染）。 */
export function useDeviceLogEntries(): LogEntry[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
