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
  LIMITS,
  POWER_MODES,
  WORK_MODES,
  WRITABLE_FIELDS,
  countDirty,
  diffConfig,
  truncateUtf8,
  type DeviceSettings,
  type SettingsField,
} from "../protocol/settings";
import { profileDisplayName } from "../protocol/profile";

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

  const [identityName, setIdentityName] = useState("");
  const [identitySerial, setIdentitySerial] = useState("");
  const [identityMsg, setIdentityMsg] = useState("");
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

  useEffect(() => {
    setIdentityName(info?.device_name ?? "");
    setIdentitySerial(info?.serial ?? "");
  }, [info?.device_name, info?.serial]);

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

  const handleIdentitySave = async () => {
    setIdentityMsg("");
    try {
      const payload: { device_name?: string; serial?: string } = {};
      if (identityName.trim()) {
        payload.device_name = truncateUtf8(identityName.trim(), 32);
      }
      if (identitySerial.trim()) {
        payload.serial = truncateUtf8(identitySerial.trim(), 32);
      }
      await device.setDeviceInfo(payload);
      setIdentityMsg(t("settings.identity.saved"));
    } catch (e) {
      setIdentityMsg(e instanceof Error ? e.message : String(e));
    }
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
                maxLength={LIMITS.ssidBytes}
                onChange={(v) => update("wifi_ssid", v)}
              />
              <TextRow
                label={t("settings.password")}
                value={draft.wifi_password}
                sensitive
                maxLength={LIMITS.passwordBytes}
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
              <SelectRow
                label={t("settings.powerMode")}
                value={draft.power_mode}
                options={POWER_MODES.map((v) => ({
                  value: v,
                  label: t(`settings.powerMode.${v}`),
                }))}
                onChange={(v) => update("power_mode", v)}
              />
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

            <div className="card settings-card">
              <h2 className="settings-card__title">
                {t("settings.identity.title")}
              </h2>
              <TextRow
                label={t("settings.identity.name")}
                value={identityName}
                maxLength={32}
                onChange={setIdentityName}
              />
              <TextRow
                label={t("settings.identity.serial")}
                value={identitySerial}
                maxLength={32}
                onChange={setIdentitySerial}
              />
              <div className="app-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void handleIdentitySave()}
                >
                  {t("settings.identity.save")}
                </button>
                {identityMsg && <span className="hint">{identityMsg}</span>}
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
