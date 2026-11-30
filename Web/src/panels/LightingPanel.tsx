/**
 * LightingPanel — RGB 模式、单色、点击高亮、亮度与速度。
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
} from "../components/settings/controls";
import {
  RGB_CLICK_MODES,
  RGB_MODES,
  RGB_PALETTE,
  RGB_SPEEDS,
  diffConfig,
  type DeviceSettings,
} from "../protocol/settings";

const LIGHTING_FIELDS = [
  "rgb_mode",
  "rgb_single_color",
  "rgb_click_mode",
  "rgb_brightness",
  "rgb_speed",
] as const;

type LightingDraft = Pick<DeviceSettings, (typeof LIGHTING_FIELDS)[number]>;

function pickLighting(config: DeviceSettings): LightingDraft {
  return {
    rgb_mode: config.rgb_mode,
    rgb_single_color: config.rgb_single_color,
    rgb_click_mode: config.rgb_click_mode,
    rgb_brightness: config.rgb_brightness,
    rgb_speed: config.rgb_speed,
  };
}

export function LightingPanel({ device }: { device: EKeysDevice }) {
  const { t } = useI18n();
  const { snapshot, error } = device;
  const config = snapshot.config;

  const [draft, setDraft] = useState<LightingDraft | null>(null);
  const baseRef = useRef<LightingDraft | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!config) {
      baseRef.current = null;
      setDraft(null);
      return;
    }
    const next = pickLighting(config);
    const prevBase = baseRef.current;
    setDraft((prev) => {
      if (!prev || !prevBase) return { ...next };
      const merged = { ...next };
      for (const key of LIGHTING_FIELDS) {
        if (prev[key] !== prevBase[key]) merged[key] = prev[key];
      }
      return merged;
    });
    baseRef.current = next;
  }, [config]);

  const update = <K extends keyof LightingDraft>(
    key: K,
    value: LightingDraft[K],
  ) => {
    setSaved(false);
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const dirtyParts =
    config && draft ? diffConfig(config, { ...config, ...draft }) : null;
  const dirtyCount = dirtyParts ? Object.keys(dirtyParts).length : 0;

  const handleApply = async () => {
    if (!config || !draft || !dirtyParts) return;
    setApplying(true);
    setApplyError(null);
    setSaved(false);
    try {
      const onlyLighting: Partial<DeviceSettings> = {};
      for (const key of LIGHTING_FIELDS) {
        if (key in dirtyParts) {
          (onlyLighting as Record<string, unknown>)[key] = dirtyParts[key];
        }
      }
      await device.applyConfig(onlyLighting);
      const fresh = await device.refreshConfig();
      if (fresh) {
        const picked = pickLighting(fresh);
        setDraft(picked);
        baseRef.current = picked;
      }
      setSaved(true);
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : String(e));
    } finally {
      setApplying(false);
    }
  };

  const colorIndex = draft?.rgb_single_color ?? 0;
  const paletteColor =
    RGB_PALETTE[((colorIndex % RGB_PALETTE.length) + RGB_PALETTE.length) % RGB_PALETTE.length];

  return (
    <section className="settings-panel">
      <PanelHead
        eyebrow={t("lighting.eyebrow")}
        title={t("lighting.title")}
        lede={t("lighting.lede")}
      />

      {error && <ErrorBanner error={error} />}

      {!config || !draft ? (
        <div className="card">
          <p className="app-empty">{t("common.notConnected")}</p>
        </div>
      ) : (
        <>
          <p className="app-note">{t("lighting.note")}</p>

          <div className="settings-panel__grid">
            <div className="card settings-card">
              <h2 className="settings-card__title">{t("lighting.mode")}</h2>
              <SelectRow
                label={t("lighting.mode")}
                value={draft.rgb_mode}
                options={RGB_MODES.map((v) => ({
                  value: v,
                  label: t(`lighting.mode.${v}`),
                }))}
                onChange={(v) => update("rgb_mode", v)}
              />
              <SelectRow
                label={t("lighting.click")}
                value={draft.rgb_click_mode}
                options={RGB_CLICK_MODES.map((v) => ({
                  value: v,
                  label: t(`lighting.click.${v}`),
                }))}
                onChange={(v) => update("rgb_click_mode", v)}
              />
              <SelectRow
                label={t("lighting.speed")}
                value={draft.rgb_speed}
                options={RGB_SPEEDS.map((v) => ({
                  value: v,
                  label: t(`lighting.speed.${v}`),
                }))}
                hint={t("lighting.speedHint")}
                onChange={(v) => update("rgb_speed", v)}
              />
              <SliderRow
                label={t("lighting.brightness")}
                value={draft.rgb_brightness}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => update("rgb_brightness", v)}
              />
            </div>

            <div className="card settings-card">
              <h2 className="settings-card__title">{t("lighting.color")}</h2>
              <div
                className="lighting-preview"
                style={{
                  height: 28,
                  background: paletteColor,
                  border: "1px solid var(--border-1)",
                  marginBottom: 12,
                  opacity: Math.max(0.15, draft.rgb_brightness / 100),
                }}
                aria-hidden="true"
              />
              <div className="lighting-palette">
                {RGB_PALETTE.map((hex, index) => (
                  <button
                    key={hex + index}
                    type="button"
                    className={`lighting-swatch ${
                      index === draft.rgb_single_color % RGB_PALETTE.length
                        ? "is-active"
                        : ""
                    }`}
                    style={{ background: hex }}
                    title={`#${index} ${hex}`}
                    aria-label={`#${index} ${hex}`}
                    onClick={() => update("rgb_single_color", index)}
                  >
                    <span className="lighting-swatch__index mono">{index}</span>
                  </button>
                ))}
              </div>
              <p className="settings-card__hint">{t("lighting.colorHint")}</p>
            </div>
          </div>

          <DiffBar
            dirtyCount={dirtyCount}
            applying={applying}
            applyError={applyError}
            saved={saved}
            onApply={() => void handleApply()}
            onDiscard={() => {
              if (!config) return;
              setDraft(pickLighting(config));
              setSaved(false);
              setApplyError(null);
            }}
          />
        </>
      )}
    </section>
  );
}
