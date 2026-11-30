/**
 * LogPanel — 会话日志（TX / RX / 固件 / 应用）过滤、搜索与自动滚动。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n.tsx";
import type { EKeysDevice } from "../hooks/useEKeysDevice";
import type { LogChannel, LogLevel } from "../hooks/useDeviceLog";
import { PanelHead } from "../components/settings/controls";

const CHANNELS: LogChannel[] = ["tx", "rx", "firmware", "app"];
const LEVELS: LogLevel[] = ["info", "warn", "error"];
const MAX_VISIBLE = 500;

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number, size = 2) => String(n).padStart(size, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

export function LogPanel({ device }: { device: EKeysDevice }) {
  const { t } = useI18n();
  const { entries, clear } = device.log;

  const [enabled, setEnabled] = useState<Record<LogChannel, boolean>>({
    tx: true,
    rx: true,
    firmware: true,
    app: true,
  });
  const [level, setLevel] = useState<"all" | LogLevel>("all");
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const listRef = useRef<HTMLDivElement | null>(null);

  const counts = useMemo(() => {
    const out: Record<LogChannel, number> = {
      tx: 0,
      rx: 0,
      firmware: 0,
      app: 0,
    };
    entries.forEach((entry) => {
      out[entry.channel] += 1;
    });
    return out;
  }, [entries]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = entries.filter((entry) => {
      if (!enabled[entry.channel]) return false;
      if (level !== "all" && entry.level !== level) return false;
      if (needle && !entry.text.toLowerCase().includes(needle)) return false;
      return true;
    });
    return rows.slice(Math.max(0, rows.length - MAX_VISIBLE));
  }, [entries, enabled, level, query]);

  useEffect(() => {
    if (!follow) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [filtered, follow]);

  const toggleChannel = (channel: LogChannel) => {
    setEnabled((prev) => ({ ...prev, [channel]: !prev[channel] }));
  };

  return (
    <section className="settings-panel">
      <PanelHead
        eyebrow={t("log.eyebrow")}
        title={t("log.title")}
        lede={t("log.lede")}
      />

      <div className="log-toolbar">
        <div className="log-toolbar__channels">
          {CHANNELS.map((channel) => (
            <label
              key={channel}
              className={`log-channel log-channel--${channel}`}
            >
              <input
                type="checkbox"
                checked={enabled[channel]}
                onChange={() => toggleChannel(channel)}
              />
              <span>{t(`log.channel.${channel}`)}</span>
              <span className="log-channel__count mono">{counts[channel]}</span>
            </label>
          ))}
        </div>
        <div className="log-toolbar__filters">
          <select
            className="app-select"
            value={level}
            onChange={(e) => setLevel(e.target.value as "all" | LogLevel)}
          >
            <option value="all">{t("log.level.all")}</option>
            {LEVELS.map((value) => (
              <option key={value} value={value}>
                {t(`log.level.${value}`)}
              </option>
            ))}
          </select>
          <div className="log-toolbar__search">
            <input
              className="app-input"
              value={query}
              placeholder={t("log.searchPlaceholder")}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
        <div className="log-toolbar__actions">
          <label className="log-follow">
            <input
              type="checkbox"
              checked={follow}
              onChange={(e) => setFollow(e.target.checked)}
            />
            <span>{t("log.follow")}</span>
          </label>
          <span className="settings-row__hint">
            {t("log.count").replace("{count}", String(filtered.length))}
          </span>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={clear}
            disabled={entries.length === 0}
          >
            {t("log.clear")}
          </button>
        </div>
      </div>

      <div className="log-list" ref={listRef}>
        <div className="log-vlist">
          <div className="log-vlist__header">
            <span>TIME</span>
            <span>CHANNEL</span>
            <span>LEVEL</span>
            <span>TEXT</span>
          </div>
          {filtered.length === 0 ? (
            <p className="log-list__empty">{t("log.empty")}</p>
          ) : (
            filtered.map((entry) => (
              <div
                key={entry.id}
                className={`log-row log-row--${entry.channel} log-row--${entry.level}`}
              >
                <span className="log-row__time mono">
                  {formatTime(entry.ts)}
                </span>
                <span className="log-row__channel">
                  {t(`log.channel.${entry.channel}`)}
                </span>
                <span className="log-row__level">{entry.level}</span>
                <span className="log-row__text mono">{entry.text}</span>
              </div>
            ))
          )}
        </div>
      </div>
      {entries.length > MAX_VISIBLE && (
        <p className="settings-row__hint">{t("log.truncated")}</p>
      )}
    </section>
  );
}
