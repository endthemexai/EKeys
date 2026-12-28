/**
 * SettingsPanel — 设备信息、连接、显示、音频、电源、方案与时间。
 * 配置修改汇总为 0x08 增量下发。
 */

import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n.tsx";
import type { EKeysDevice } from "../hooks/useEKeysDevice";
import {
  DiffBar,
  ErrorBanner,
  PanelHead,
  SelectRow,
  SliderRow,
  SwitchRow,
  TextRow,
  dirtyFieldLabels,
} from "../components/settings/controls";
import {
  HOME_THEMES,
  LIMITS,
  WORK_MODES,
  WRITABLE_FIELDS,
  countDirty,
  diffConfig,
  type DeviceSettings,
  type SettingsField,
} from "../protocol/settings";
import { profileDisplayName } from "../protocol/profile";

const POWER_MODE_KEYS = [
  "settings.field.powerMode.0",
  "settings.field.powerMode.1",
  "settings.field.powerMode.2",
] as const;

export function SettingsPanel({ device }: { device: EKeysDevice }) {
  const { t } = useI18n();
  const { snapshot, connected, supported, error } = device;
  const config = snapshot.config;
  const info = snapshot.info;

  const [draft, setDraft] = useState<DeviceSettings | null>(null);
  const baseRef = useRef<DeviceSettings | null>(null);

  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [timeMsg, setTimeMsg] = useState("");

  /* 设备快照变化时合并：已修改字段保留，其余跟随设备。 */
  useEffect(() => {
    if (!config) {
      baseRef.current = null;
      setDraft(null);
      return;
    }
    const prevBase = baseRef.current;
    setDraft((prev) => {
      if (!prev || !prevBase) return { ...config };
      const next = { ...config };
      for (const key of WRITABLE_FIELDS) {
        if (prev[key] !== prevBase[key]) {
          (next as Record<string, unknown>)[key] = prev[key];
        }
      }
      return next;
    });
    baseRef.current = config;
  }, [config]);

  const selectedProfile =
    draft?.active_keymap_profile ??
    snapshot.profileState?.active_profile ??
    config?.active_keymap_profile ??
    0;
  const profileMeta = snapshot.profiles.find(
    (p) => p.profile === selectedProfile,
  );

  const dirty = config && draft ? diffConfig(config, draft) : null;
  const dirtyCount = config && draft ? countDirty(config, draft) : 0;

  const update = <K extends SettingsField>(
    key: K,
    value: DeviceSettings[K],
  ) => {
    setSaved(false);
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleApply = async () => {
    if (!config || !draft || !dirty) return;
    setApplying(true);
    setApplyError(null);
    setSaved(false);
    try {
      await device.applyConfig(dirty);
      const fresh = await device.refreshConfig();
      if (fresh) {
        setDraft(fresh);
        baseRef.current = fresh;
      }
      setSaved(true);
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : String(e));
    } finally {
      setApplying(false);
    }
  };

  const handleDiscard = () => {
    if (!config) return;
    setDraft({ ...config });
    setApplyError(null);
    setSaved(false);
  };

  const handleSyncTime = async () => {
    setTimeMsg("");
    try {
      await device.syncTime();
      setTimeMsg(t("settings.time.synced"));
    } catch (e) {
      setTimeMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const meta = [
    {
      label: t("settings.device.firmware"),
      value: info?.firmware_version || "—",
    },
    {
      label: t("settings.device.protocol"),
      value: info ? `${info.protocol_version}.${info.protocol_minor}` : "—",
    },
    {
      label: t("settings.device.configVersion"),
      value:
        snapshot.configVersion !== null
          ? String(snapshot.configVersion)
          : "—",
    },
    {
      label: t("settings.device.profile"),
      value: profileMeta ? profileDisplayName(profileMeta) : `P${selectedProfile + 1}`,
    },
  ];

  return (
    <section className="settings-panel">
      <PanelHead
        eyebrow={t("settings.eyebrow")}
        title={t("settings.title")}
        lede={t("settings.lede")}
        right={
          <button
            type="button"
            className="btn btn--ghost"
            disabled={!connected}
            onClick={() => void device.refreshAll()}
          >
            {t("common.refresh")}
          </button>
        }
      />

      {!supported && <p className="app-note app-note--warn">{t("app.noSerial")}</p>}
      {error && <ErrorBanner error={error} />}

      <div className="card settings-panel__device">
        <div className="settings-panel__device-row">
          <div>
            <p className="eyebrow">{t("settings.device.title")}</p>
            <h2 className="settings-panel__device-name">
              {info?.device_name || t("app.notConnected")}
            </h2>
            <p className="settings-panel__device-id mono">
              {info?.device_id || t("app.connectHint")}
            </p>
          </div>
        </div>
        <div className="settings-panel__device-meta">
          {meta.map((item) => (
            <div className="settings-panel__meta-item" key={item.label}>
              <span className="settings-panel__meta-label">{item.label}</span>
              <span className="settings-panel__meta-value mono">
                {item.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {!config || !draft ? (
        <div className="card">
          <p className="app-empty">{t("common.notConnected")}</p>
        </div>
      ) : (
        <>
          <div className="settings-panel__grid">
            <div className="card settings-card">
              <h2 className="settings-card__title">
                {t("settings.connection.title")}
              </h2>
              <SwitchRow
                label={t("settings.wifiSwitch")}
                checked={draft.wifi_switch === 1}
                hint={t("settings.wifiSwitch.hint")}
                onChange={(v) => update("wifi_switch", v ? 1 : 0)}
              />
              <SwitchRow
                label={t("settings.connectHost")}
                checked={draft.connect_host === 1}
                hint={t("settings.connectHost.hint")}
                onChange={(v) => update("connect_host", v ? 1 : 0)}
              />
              <TextRow
                label={t("settings.ssid")}
                value={draft.wifi_ssid}
                maxBytes={LIMITS.ssidBytes}
                onChange={(v) => update("wifi_ssid", v)}
              />
              <TextRow
                label={t("settings.password")}
                value={draft.wifi_password}
                sensitive
                maxBytes={LIMITS.passwordBytes}
                onChange={(v) => update("wifi_password", v)}
              />
              <SelectRow
                label={t("settings.workMode")}
                value={draft.work_mode}
                options={WORK_MODES.map((v) => ({
                  value: v,
                  label: t(`settings.workMode.${v}`),
                }))}
                onChange={(v) => update("work_mode", v)}
              />
            </div>

            <div className="card settings-card">
              <h2 className="settings-card__title">
                {t("settings.display.title")}
              </h2>
              <SelectRow
                label={t("settings.homeTheme")}
                value={draft.tft_theme}
                options={HOME_THEMES.map((v) => ({
                  value: v as number,
                  label: t(`settings.homeTheme.${v}`),
                }))}
                hint={t("settings.homeTheme.hint")}
                onChange={(v) => update("tft_theme", v)}
              />
              <SliderRow
                label={t("settings.tftBrightness")}
                value={draft.tft_brightness}
                min={LIMITS.tftBrightnessMin}
                max={LIMITS.tftBrightnessMax}
                unit="%"
                onChange={(v) => update("tft_brightness", v)}
              />
              <h2 className="settings-card__title">
                {t("settings.audio.title")}
              </h2>
              <SwitchRow
                label={t("settings.audioEnable")}
                checked={draft.audio_enable === 1}
                onChange={(v) => update("audio_enable", v ? 1 : 0)}
              />
              <SliderRow
                label={t("settings.deviceVolume")}
                value={draft.device_volume}
                min={0}
                max={LIMITS.volumeMax}
                unit="%"
                onChange={(v) => update("device_volume", v)}
              />
              <h2 className="settings-card__title">
                {t("settings.power.title")}
              </h2>
              <div className="settings-field">
                <span className="settings-row__label">
                  {t("settings.field.powerMode")}
                </span>
                <div
                  className="settings-power-modes"
                  role="radiogroup"
                  aria-label={t("settings.field.powerMode")}
                >
                  {POWER_MODE_KEYS.map((key, index) => {
                    const active = index === draft.power_mode;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={
                          active
                            ? "settings-power-modes__item is-active"
                            : "settings-power-modes__item"
                        }
                        onClick={() => update("power_mode", index)}
                      >
                        <span
                          className="settings-power-modes__radio"
                          aria-hidden="true"
                        />
                        <span className="settings-power-modes__name">
                          {t(key)}
                        </span>
                        <span className="settings-power-modes__desc">
                          {t(`${key}.desc`)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <span className="settings-row__hint">
                  {t("settings.field.powerModeHint")}
                </span>
              </div>
            </div>

            <div className="card settings-card">
              <h2 className="settings-card__title">
                {t("settings.profile.title")}
              </h2>
              <SelectRow
                label={t("settings.profile.active")}
                value={draft.active_keymap_profile}
                options={Array.from({ length: 8 }, (_, i) => {
                  const meta = snapshot.profiles.find((p) => p.profile === i);
                  return {
                    value: i,
                    label: meta ? profileDisplayName(meta) : `P${i + 1}`,
                  };
                })}
                onChange={(v) => update("active_keymap_profile", v)}
              />
              <p className="settings-card__hint">
                {t("settings.profile.editHint")}
              </p>
            </div>

            <div className="card settings-card">
              <h2 className="settings-card__title">{t("settings.time.title")}</h2>
              <p className="settings-card__hint">{t("settings.time.hint")}</p>
              <div className="app-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void handleSyncTime()}
                >
                  {t("settings.time.sync")}
                </button>
                {timeMsg && <span className="hint">{timeMsg}</span>}
              </div>
            </div>
          </div>

          <DiffBar
            dirtyCount={dirtyCount}
            dirtyLabels={
              dirty ? dirtyFieldLabels(dirty, t) : undefined
            }
            applying={applying}
            applyError={applyError}
            saved={saved}
            onApply={() => void handleApply()}
            onDiscard={handleDiscard}
          />
        </>
      )}
    </section>
  );
}
