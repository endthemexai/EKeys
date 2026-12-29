/**
 * LogPanel — 会话日志（TX / RX / 固件 / 应用）过滤、搜索与自动滚动。
 *
 * 长日志默认按 PREVIEW_CHARS 截断展示，点击「全文」在弹窗中查看完整内容
 * 并支持一键复制（日志缓冲存的是完整原始文本，不在采集阶段截断）。
 */

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n/useI18n.tsx";
import {
  clearLog,
  useDeviceLogEntries,
  type LogChannel,
  type LogEntry,
  type LogLevel,
} from "../hooks/useDeviceLog";
import { PanelHead } from "../components/settings/controls";

const CHANNELS: LogChannel[] = ["tx", "rx", "firmware", "app"];
const LEVELS: LogLevel[] = ["info", "warn", "error"];
const MAX_VISIBLE = 500;
const PREVIEW_CHARS = 240;

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number, size = 2) => String(n).padStart(size, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** 单条日志完整内容弹窗：可滚动查看全文 + 复制。 */
function LogDetailDialog({
  entry,
  onClose,
}: {
  entry: LogEntry;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const copy = () => {
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(entry.text)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };

  return createPortal(
    <div
      className="modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal__panel log-detail__panel"
        role="dialog"
        aria-modal="true"
        aria-label={t("log.detail.title")}
      >
        <h2 className="modal__title">{t("log.detail.title")}</h2>
        <div className="log-detail__meta mono">
          <span>{formatTime(entry.ts)}</span>
          <span>{t(`log.channel.${entry.channel}`)}</span>
          <span>{entry.level}</span>
          <span>
            {t("log.detail.chars").replace("{count}", String(entry.text.length))}
          </span>
        </div>
        <pre className="log-detail__text mono">{entry.text}</pre>
        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={copy}>
            {copied ? t("log.detail.copied") : t("log.detail.copy")}
          </button>
          <button
            ref={closeRef}
            type="button"
            className="btn btn--primary"
            onClick={onClose}
          >
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** 单行日志：memo 化，日志刷新时仅新增行渲染。 */
const LogRow = memo(function LogRow({
  entry,
  onView,
}: {
  entry: LogEntry;
  onView: (entry: LogEntry) => void;
}) {
  const { t } = useI18n();
  const long = entry.text.length > PREVIEW_CHARS;
  return (
    <div
      className={`log-row log-row--${entry.channel} log-row--${entry.level}`}
    >
      <span className="log-row__time mono">{formatTime(entry.ts)}</span>
      <span className="log-row__channel">
        {t(`log.channel.${entry.channel}`)}
      </span>
      <span className="log-row__level">{entry.level}</span>
      <span className="log-row__main">
        <span className="log-row__text mono">
          {long ? `${entry.text.slice(0, PREVIEW_CHARS)}…` : entry.text}
        </span>
        {long && (
          <button
            type="button"
            className="log-row__more"
            onClick={() => onView(entry)}
          >
            {t("log.viewFull")}
          </button>
        )}
      </span>
    </div>
  );
});

export function LogPanel() {
  const { t } = useI18n();
  const entries = useDeviceLogEntries();

  const [enabled, setEnabled] = useState<Record<LogChannel, boolean>>({
    tx: true,
    rx: true,
    firmware: true,
    app: true,
  });
  const [level, setLevel] = useState<"all" | LogLevel>("all");
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const [detail, setDetail] = useState<LogEntry | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const openDetail = useCallback((entry: LogEntry) => setDetail(entry), []);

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
            onClick={clearLog}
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
              <LogRow key={entry.id} entry={entry} onView={openDetail} />
            ))
          )}
        </div>
      </div>
      {entries.length > MAX_VISIBLE && (
        <p className="settings-row__hint">{t("log.truncated")}</p>
      )}
      {detail && (
        <LogDetailDialog entry={detail} onClose={() => setDetail(null)} />
      )}
    </section>
  );
}
