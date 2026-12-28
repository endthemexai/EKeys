/**
 * 共享设置控件：Switch / Select / Slider / Number / Text / 状态条 / DiffBar。
 * 所有控件在 disabled 时仍展示当前值，便于过渡态显示设备真实数据。
 */

import { useState, type ReactNode } from "react";
import type { DeviceError, Phase } from "../../hooks/useEKeysDevice";
import { useI18n } from "../../i18n/useI18n.tsx";
import {
  truncateUtf8,
  type DeviceSettings,
  type SettingsField,
} from "../../protocol/settings";

/* SettingsField → i18n 标签（DiffBar「将下发」明细用）。 */
const FIELD_LABEL_KEYS: Partial<Record<SettingsField, string>> = {
  wifi_switch: "settings.field.wifiSwitch",
  connect_host: "settings.field.connectHost",
  wifi_ssid: "settings.field.wifiSsid",
  wifi_password: "settings.field.wifiPassword",
  work_mode: "settings.field.workMode",
  rgb_mode: "settings.field.rgbMode",
  rgb_single_color: "settings.field.rgbSingleColor",
  rgb_click_mode: "settings.field.rgbClickMode",
  rgb_brightness: "settings.field.rgbBrightness",
  rgb_speed: "settings.field.rgbSpeed",
  tft_theme: "settings.field.tftTheme",
  tft_brightness: "settings.field.tftBrightness",
  device_volume: "settings.field.deviceVolume",
  audio_enable: "settings.field.audioEnable",
  power_mode: "settings.field.powerMode",
  active_keymap_profile: "settings.field.activeProfile",
};

export function dirtyFieldLabels(
  delta: Partial<DeviceSettings>,
  t: (k: string) => string,
): string[] {
  return (Object.keys(delta) as SettingsField[])
    .filter((k) => FIELD_LABEL_KEYS[k])
    .map((k) => t(FIELD_LABEL_KEYS[k] as string));
}

/* ============================================================
 * ErrorBanner
 * ============================================================ */

export function ErrorBanner({ error }: { error: DeviceError }) {
  const { t } = useI18n();
  const key = `config.error.${error.kind}`;
  const localized = t(key);
  const headline = localized === key ? t("config.error.unknown") : localized;
  return (
    <div className="settings-panel__error" role="alert">
      <span className="settings-panel__error-icon" aria-hidden="true">
        ⚠
      </span>
      <div className="settings-panel__error-body">
        <strong className="settings-panel__error-title">{headline}</strong>
        <details className="settings-panel__error-detail">
          <summary>{t("config.error.detail")}</summary>
          <code>{error.message}</code>
        </details>
      </div>
    </div>
  );
}

/* ============================================================
 * ConnectButton
 * ============================================================ */

export function ConnectButton({
  phase,
  supported,
  connected,
  onConnect,
  onDisconnect,
}: {
  phase: Phase;
  supported: boolean;
  connected: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const { t } = useI18n();
  const busy = phase === "connecting" || phase === "disconnecting";
  if (connected) {
    return (
      <button
        type="button"
        className="btn btn--ghost"
        onClick={onDisconnect}
        disabled={busy}
      >
        {phase === "disconnecting"
          ? t("config.busyDisconnect")
          : t("config.disconnect")}
      </button>
    );
  }
  return (
    <button
      type="button"
      className="btn btn--primary"
      onClick={onConnect}
      disabled={!supported || busy}
      title={!supported ? t("app.noSerial") : undefined}
    >
      {phase === "connecting" ? t("config.busy") : t("config.connect")}
    </button>
  );
}

/* ============================================================
 * 行控件
 * ============================================================ */

export function SwitchRow({
  label,
  checked,
  onChange,
  disabled,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className="settings-row settings-row--switch">
      <span className="settings-row__label">{label}</span>
      {hint && <span className="settings-row__hint">{hint}</span>}
      <span className="settings-row__control">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="settings-row__track" aria-hidden="true" />
      </span>
    </label>
  );
}

export function SelectRow<T extends number | string>({
  label,
  value,
  options,
  onChange,
  disabled,
  hint,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className="settings-row settings-row--select">
      <span className="settings-row__label">{label}</span>
      <select
        className="settings-row__select"
        value={String(value)}
        disabled={disabled}
        onChange={(e) => {
          const found = options.find(
            (o) => String(o.value) === e.target.value,
          );
          if (found) onChange(found.value);
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && <span className="settings-row__hint">{hint}</span>}
    </label>
  );
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled,
  unit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  unit?: string;
}) {
  return (
    <label className="settings-row settings-row--slider">
      <span className="settings-row__label">{label}</span>
      <span className="settings-row__slider-wrap">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <span className="settings-row__slider-value">
          {value}
          {unit ? <span className="settings-row__slider-unit">{unit}</span> : null}
        </span>
      </span>
    </label>
  );
}

export function NumberRow({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled,
  unit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  unit?: string;
}) {
  return (
    <label className="settings-row settings-row--number">
      <span className="settings-row__label">{label}</span>
      <span className="settings-row__number-wrap">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) onChange(n);
          }}
        />
        {unit && <span className="settings-row__unit">{unit}</span>}
      </span>
    </label>
  );
}

export function TextRow({
  label,
  value,
  onChange,
  disabled,
  placeholder,
  sensitive,
  maxLength,
  maxBytes,
  monospace,
  hint,
  trailing,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  placeholder?: string;
  sensitive?: boolean;
  maxLength?: number;
  /** UTF-8 字节上限（固件按字节截断）；设置后输入即按字节收敛。 */
  maxBytes?: number;
  monospace?: boolean;
  hint?: string;
  trailing?: ReactNode;
}) {
  const [revealed, setRevealed] = useState(false);
  const showAsPassword = sensitive && !revealed && value !== "***";
  const maskedEmpty = sensitive && !revealed && value === "***";
  return (
    <label className="settings-row settings-row--text">
      <span className="settings-row__label">{label}</span>
      <span className="settings-row__text-wrap">
        <input
          type={showAsPassword ? "password" : "text"}
          value={maskedEmpty ? "" : value}
          placeholder={placeholder ?? (sensitive ? "••••••" : undefined)}
          disabled={disabled}
          maxLength={maxLength ?? maxBytes}
          autoComplete={sensitive ? "new-password" : "off"}
          className={monospace ? "mono" : undefined}
          onChange={(e) => {
            const next = e.target.value;
            onChange(maxBytes !== undefined ? truncateUtf8(next, maxBytes) : next);
          }}
        />
        {trailing}
        {sensitive && (
          <button
            type="button"
            className="settings-row__text-toggle"
            onClick={() => setRevealed((v) => !v)}
            disabled={disabled}
            title={revealed ? "Hide" : "Show"}
          >
            {revealed ? "🙈" : "👁"}
          </button>
        )}
      </span>
      {hint && <span className="settings-row__hint">{hint}</span>}
    </label>
  );
}

/* ============================================================
 * DiffBar — 草稿应用条
 * ============================================================ */

export function DiffBar({
  dirtyCount,
  dirtyLabels,
  applying,
  applyError,
  saved,
  onApply,
  onDiscard,
  applyLabel,
  busyLabel,
  busyHint,
  discardLabel,
  countText,
  applyDisabled,
}: {
  dirtyCount: number;
  dirtyLabels?: string[];
  applying: boolean;
  applyError: string | null;
  saved: boolean;
  onApply: () => void;
  onDiscard: () => void;
  applyLabel?: string;
  busyLabel?: string;
  /** null 隐藏提示；缺省用 common.applyingHint。 */
  busyHint?: string | null;
  discardLabel?: string;
  countText?: string;
  applyDisabled?: boolean;
}) {
  const { lang, t } = useI18n();
  const isDirty = dirtyCount > 0;
  const colon = lang === "zh" ? "：" : ": ";
  const joiner = lang === "zh" ? "、" : ", ";
  const fieldList = dirtyLabels?.join(joiner) ?? "";
  const countLabel =
    countText ?? t("common.diffCount").replace("{count}", String(dirtyCount));
  const busyHintLabel =
    busyHint === null ? null : (busyHint ?? t("common.applyingHint"));
  return (
    <div
      className={`settings-diff ${isDirty ? "settings-diff--active" : ""}`}
      aria-live="polite"
    >
      <div className="settings-diff__status">
        {applying ? (
          <>
            <span className="settings-diff__spinner" aria-hidden="true" />
            <span>{busyLabel ?? t("common.applying")}</span>
            {busyHintLabel && (
              <span className="settings-diff__hint">{busyHintLabel}</span>
            )}
          </>
        ) : isDirty ? (
          <>
            <span className="settings-diff__dot" aria-hidden="true" />
            <span>{t("common.dirty")}</span>
            <span
              className="settings-diff__hint"
              title={fieldList || String(dirtyCount)}
            >
              {countLabel}
              {fieldList && (
                <span className="settings-diff__fields">
                  {colon}
                  {fieldList}
                </span>
              )}
            </span>
          </>
        ) : saved ? (
          <>
            <span className="settings-diff__check" aria-hidden="true">
              ✓
            </span>
            <span>{t("common.saved")}</span>
          </>
        ) : null}
      </div>
      {applyError && (
        <div className="settings-diff__error">
          {t("common.errorWrite")}：{applyError}
        </div>
      )}
      <div className="settings-diff__actions">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={onDiscard}
          disabled={!isDirty || applying}
        >
          {discardLabel ?? t("common.discard")}
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={onApply}
          disabled={!isDirty || applying || applyDisabled}
        >
          {applying
            ? (busyLabel ?? t("common.applying"))
            : (applyLabel ?? t("common.apply"))}
        </button>
      </div>
    </div>
  );
}

/* ============================================================
 * PanelHead
 * ============================================================ */

export function PanelHead({
  eyebrow,
  title,
  lede,
  right,
}: {
  eyebrow: string;
  title: string;
  lede?: string;
  right?: ReactNode;
}) {
  return (
    <header className="settings-panel__head">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {lede && <p className="settings-panel__lede">{lede}</p>}
      </div>
      {right}
    </header>
  );
}
