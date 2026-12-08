/**
 * KeymapPanel — 8 套方案 × 11 键映射编辑。
 * 0x05 读取指定方案；0x06 只写当前激活方案；其它方案需先 0x08 切换。
 *
 * 布局参照 EKeysWeb：方案卡 → 左侧物理键栅格 + 右侧层选择 / 按键功能配置面板。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n.tsx";
import type { EKeysDevice } from "../hooks/useEKeysDevice";
import { DiffBar, ErrorBanner, PanelHead } from "../components/settings/controls";
import { KeyGrid } from "../components/KeymapEditor/KeyGrid";
import { LayerSelector } from "../components/KeymapEditor/LayerSelector";
import { KeyBindingPicker } from "../components/KeymapEditor/KeyBindingPicker";
import {
  buildKeymapPayload,
  cloneKeymap,
  keymapDirtyKeys,
  projectTextSpill,
  validateKeyEntry,
  type BindingField,
  type Channel,
  type KeymapSnapshot,
} from "../protocol/keymap";
import { profileDisplayName } from "../protocol/profile";
import { readPngIcon } from "../utils/image";
import { truncateUtf8 } from "../protocol/settings";

export function KeymapPanel({ device }: { device: EKeysDevice }) {
  const { t } = useI18n();
  const { snapshot, connected, error } = device;
  const { readKeymap } = device;

  const activeProfile =
    snapshot.profileState?.active_profile ??
    snapshot.config?.active_keymap_profile ??
    0;

  const [profile, setProfile] = useState(activeProfile);
  const [base, setBase] = useState<KeymapSnapshot | null>(null);
  const [draft, setDraft] = useState<KeymapSnapshot | null>(null);
  const [selectedKey, setSelectedKey] = useState(1);
  const [layer, setLayer] = useState<Channel>("single");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [switchBusy, setSwitchBusy] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [profileMsg, setProfileMsg] = useState("");
  const iconInputRef = useRef<HTMLInputElement | null>(null);

  const isActive = profile === activeProfile;

  const load = useCallback(
    async (target: number) => {
      setLoading(true);
      setLoadError("");
      try {
        const result = await readKeymap(target);
        if (!result) throw new Error("empty keymap response");
        setBase(result);
        setDraft(cloneKeymap(result));
        setSaved(false);
        setSaveError(null);
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [readKeymap],
  );

  useEffect(() => {
    setProfile(activeProfile);
  }, [activeProfile]);

  useEffect(() => {
    if (!connected) {
      setBase(null);
      setDraft(null);
      return;
    }
    void load(profile);
  }, [connected, profile, load]);

  const profileMeta = snapshot.profiles.find((p) => p.profile === profile);
  useEffect(() => {
    setNameInput(profileMeta?.is_custom_name ? profileMeta.profile_name : "");
  }, [profile, profileMeta?.is_custom_name, profileMeta?.profile_name]);

  const funKey1 = draft?.funKey1 ?? 0;
  const funKey2 = draft?.funKey2 ?? 0;

  // 切方案 / 切键时回到 Base，避免停留在已失效的组合层
  useEffect(() => {
    setLayer("single");
  }, [profile]);

  // FUN 键被取消分配后其组合层不可再触发：自动回落到 Base 层
  useEffect(() => {
    if (layer === "combo1" && (funKey1 === 0 || selectedKey === funKey1)) {
      setLayer("single");
    } else if (layer === "combo2" && (funKey2 === 0 || selectedKey === funKey2)) {
      setLayer("single");
    }
  }, [layer, funKey1, funKey2, selectedKey]);

  const entry = draft ? draft.keys[selectedKey - 1] ?? null : null;
  // 溢出投影：文本注入超 128 时，溢出目标键的键帽也显示分块（与下发状态一致）；
  // 编辑器（KeyBindingPicker）仍使用原始 draft 的完整全文
  const projectedDraft = useMemo(
    () => (draft ? projectTextSpill(draft) : null),
    [draft],
  );
  const dirtyKeys = base && draft ? keymapDirtyKeys(base, draft) : [];
  const funDirty =
    base && draft
      ? base.funKey1 !== draft.funKey1 || base.funKey2 !== draft.funKey2
      : false;
  const dirtyCount = dirtyKeys.length + (funDirty ? 1 : 0);

  const updateEntry = (patch: Partial<Record<BindingField, string>>) => {
    // FUN 键本体不允许分配其它功能（UI 已禁用编辑，此处兜底拦截）
    if (selectedKey === funKey1 || selectedKey === funKey2) return;
    setSaved(false);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            keys: prev.keys.map((item) =>
              item.physical === selectedKey ? { ...item, ...patch } : item,
            ),
          }
        : prev,
    );
  };

  /** 分配 / 取消 FUN 键角色（side=1|2，phys=0 取消）；两个 FUN 键互斥。 */
  const setFunKey = (side: 1 | 2, phys: number) => {
    setSaved(false);
    setDraft((prev) => {
      if (!prev) return prev;
      if (side === 1) {
        return {
          ...prev,
          funKey1: phys,
          funKey2: phys !== 0 && prev.funKey2 === phys ? 0 : prev.funKey2,
        };
      }
      return {
        ...prev,
        funKey1: phys !== 0 && prev.funKey1 === phys ? 0 : prev.funKey1,
        funKey2: phys,
      };
    });
  };

  const handleSave = async () => {
    if (!base || !draft) return;
    const payload = buildKeymapPayload(base, draft);
    if (!payload) return;
    if (draft.keys.some((item) => validateKeyEntry(item).length > 0)) {
      setSaveError(t("keymap.error.validation"));
      return;
    }
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      await device.writeKeymap(payload);
      const fresh = await readKeymap(profile).catch(() => null);
      if (fresh) {
        setBase(fresh);
        setDraft(cloneKeymap(fresh));
      }
      setSaved(true);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchProfile = async () => {
    setSwitchBusy(true);
    setProfileMsg("");
    try {
      await device.applyConfig({ active_keymap_profile: profile });
      await device.refreshConfig();
      await device.refreshProfile().catch(() => null);
      await load(profile);
      setProfileMsg(t("keymap.profileSwitched"));
    } catch (e) {
      setProfileMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSwitchBusy(false);
    }
  };

  const handleProfileName = async (clear: boolean) => {
    setProfileMsg("");
    try {
      await device.setProfileName(
        profile,
        clear ? "" : truncateUtf8(nameInput.trim(), 31),
      );
      if (clear) setNameInput("");
      setProfileMsg(t("keymap.profile.nameSaved"));
    } catch (e) {
      setProfileMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleIconFile = async (file: File | null) => {
    if (!file) return;
    setProfileMsg("");
    try {
      const base64 = await readPngIcon(file);
      await device.setProfileIcon(profile, base64);
      setProfileMsg(t("keymap.profile.iconSaved"));
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      setProfileMsg(`${t("keymap.profile.iconInvalid")} (${detail})`);
    } finally {
      if (iconInputRef.current) iconInputRef.current.value = "";
    }
  };

  const profiles = Array.from({ length: 8 }, (_, i) => {
    const found = snapshot.profiles.find((p) => p.profile === i);
    return (
      found ?? {
        profile: i,
        profile_number: i + 1,
        profile_name: "",
        is_custom_name: false,
        has_custom_icon: false,
      }
    );
  });

  return (
    <section className="settings-panel">
      <PanelHead
        eyebrow={t("keymap.eyebrow")}
        title={t("keymap.title")}
        lede={t("keymap.lede")}
      />

      {error && <ErrorBanner error={error} />}

      {!connected || !draft ? (
        <div className="card">
          <p className="app-empty">
            {loading ? t("keymap.loading") : t("common.notConnected")}
          </p>
          {loadError && <p className="hint hint--warn">{loadError}</p>}
        </div>
      ) : (
        <>
          <div className="card keymap-profile">
            <h2 className="settings-card__title">{t("keymap.profile.title")}</h2>
            <div className="keymap-profile__buttons">
              {profiles.map((meta) => (
                <button
                  key={meta.profile}
                  type="button"
                  className={`keymap-profile__btn ${
                    meta.profile === profile ? "is-active" : ""
                  }`}
                  onClick={() => setProfile(meta.profile)}
                >
                  <span>{profileDisplayName(meta)}</span>
                  {meta.profile === activeProfile && (
                    <span className="mono">●</span>
                  )}
                </button>
              ))}
            </div>
            <div className="keymap-profile__meta">
              <div className="keymap-profile__field">
                <span className="keymap-profile__field-label">
                  {t("keymap.profile.rename")}
                </span>
                <div className="keymap-profile__field-row">
                  <input
                    className="app-input"
                    value={nameInput}
                    maxLength={31}
                    placeholder={t("keymap.profile.renamePlaceholder")}
                    onChange={(e) =>
                      setNameInput(truncateUtf8(e.target.value, 31))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => void handleProfileName(false)}
                  >
                    {t("keymap.profile.saveName")}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => void handleProfileName(true)}
                  >
                    {t("keymap.profile.clearName")}
                  </button>
                </div>
              </div>
              <div className="keymap-profile__field">
                <span className="keymap-profile__field-label">
                  {t("keymap.profile.icon")}
                </span>
                <div className="keymap-profile__field-row">
                  <div className="keymap-profile__icon-preview">
                    {profileMeta?.has_custom_icon ? "✓" : "—"}
                  </div>
                  <input
                    ref={iconInputRef}
                    type="file"
                    accept="image/png"
                    style={{ display: "none" }}
                    onChange={(e) =>
                      void handleIconFile(e.target.files?.[0] ?? null)
                    }
                  />
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => iconInputRef.current?.click()}
                  >
                    {t("keymap.profile.uploadIcon")}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() =>
                      void device
                        .setProfileIcon(profile, null)
                        .then(() => setProfileMsg(t("keymap.profile.iconSaved")))
                        .catch((e: unknown) =>
                          setProfileMsg(
                            e instanceof Error ? e.message : String(e),
                          ),
                        )
                    }
                  >
                    {t("keymap.profile.clearIcon")}
                  </button>
                  <span className="settings-row__hint">
                    {t("keymap.profile.iconHint")}
                  </span>
                </div>
              </div>
            </div>
            {profileMsg && <p className="hint">{profileMsg}</p>}
            {!isActive && (
              <div className="app-actions">
                <p className="hint hint--warn" style={{ margin: 0 }}>
                  {t("keymap.profile.readOnly")}
                </p>
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={switchBusy}
                  onClick={() => void handleSwitchProfile()}
                >
                  {switchBusy ? t("common.saving") : t("keymap.profile.switch")}
                </button>
              </div>
            )}
          </div>

          <div className="keymap-grid-wrap">
            <div className="keymap-grid-col">
              <KeyGrid
                draft={projectedDraft ?? draft}
                layer={layer}
                selected={selectedKey}
                dirtyKeys={dirtyKeys}
                funKey1={draft.funKey1}
                funKey2={draft.funKey2}
                disabled={!isActive || loading}
                onSelect={(slot) => {
                  setSelectedKey(slot);
                  // 组合层中选中 FUN 键本体时回到 Base（其组合层无绑定）
                  if (
                    (layer === "combo1" && slot === draft.funKey1) ||
                    (layer === "combo2" && slot === draft.funKey2)
                  ) {
                    setLayer("single");
                  }
                }}
              />
            </div>

            <div className="keymap-drawer-col">
              <LayerSelector
                layer={layer}
                selected={selectedKey}
                funKey1={draft.funKey1}
                funKey2={draft.funKey2}
                disabled={!isActive}
                onChange={setLayer}
              />
              {!isActive && (
                <p className="hint hint--warn">{t("keymap.profile.readOnly")}</p>
              )}
              <KeyBindingPicker
                slot={selectedKey}
                entry={entry}
                channel={layer}
                funKey1={draft.funKey1}
                funKey2={draft.funKey2}
                disabled={!isActive}
                onChange={updateEntry}
                onSetFunKey={setFunKey}
              />
            </div>
          </div>

          {saveError && <p className="app-note app-note--warn">{saveError}</p>}

          <DiffBar
            dirtyCount={dirtyCount}
            applying={saving}
            applyError={null}
            saved={saved}
            applyLabel={t("keymap.save")}
            busyLabel={t("common.saving")}
            busyHint={null}
            discardLabel={t("keymap.reset")}
            countText={t("keymap.dirtyCount").replace(
              "{count}",
              String(dirtyCount),
            )}
            applyDisabled={!isActive}
            onApply={() => void handleSave()}
            onDiscard={() => {
              if (!base) return;
              setDraft(cloneKeymap(base));
              setSaved(false);
              setSaveError(null);
            }}
          />
        </>
      )}
    </section>
  );
}
