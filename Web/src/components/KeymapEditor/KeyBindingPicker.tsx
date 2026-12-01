/**
 * KeyBindingPicker — 按键功能配置面板。
 *
 * 为选中物理键的当前层选择绑定类型并编辑参数。绑定类型由固件通道优先级
 * 推导（功能 > 文本 > 普通 > 宏）：切换类型时清空低优先级字段，保证界面
 * 显示与设备实际行为一致（bindingKindPatch）。
 *
 * 同时承载 FUN 键角色分配（FUN1 / FUN2 互斥），对应按住 FUN 键进入组合层。
 */

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { useI18n } from "../../i18n/useI18n.tsx";
import { NumberRow, SelectRow, TextRow } from "../settings/controls";
import {
  BUILTIN_FUNCTIONS,
  KEY_NAME_GROUPS,
  MACRO_DEFAULT_MS,
  MACRO_MAX_MS,
  MAX_MACRO_STEPS,
  MAX_NORMAL_SEGMENTS,
  MAX_TEXT_LENGTH,
  bindingKindOf,
  bindingKindPatch,
  buildMacroSteps,
  channelFields,
  keyDisplaySymbol,
  parseMacroSteps,
  planTextSpill,
  splitSegments,
  validateKeyEntry,
  type BindingField,
  type BindingKind,
  type Channel,
  type KeyEntry,
  type MacroStep,
} from "../../protocol/keymap";

const ALL_KINDS: BindingKind[] = [
  "unbound",
  "keyboard",
  "combo",
  "text",
  "macro",
  "builtin",
];

/**
 * 按键名下拉：自定义弹层替代原生 select，分组可点击折叠 / 展开。
 * 显示固件解析的键名（a / Enter / Ctrl…），未知键名原样保留在弹层顶部。
 */
function KeyNameSelect({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [activeIndex, setActiveIndex] = useState(0);
  const [dropUp, setDropUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const known = KEY_NAME_GROUPS.some((g) => g.options.includes(value));

  /** 弹层内可导航的扁平选项列表（折叠的组不参与导航）。 */
  const items: { value: string; label: string }[] = [];
  if (value !== "" && !known) {
    items.push({ value, label: keyDisplaySymbol(value) });
  }
  for (const group of KEY_NAME_GROUPS) {
    if (collapsed.has(group.id)) continue;
    for (const name of group.options) {
      items.push({ value: name, label: name === " " ? "Space" : name });
    }
  }
  const currentItem = items[Math.min(activeIndex, items.length - 1)] ?? null;

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    // 滚动到当前选中项（对应分组已在 openDropdown 里同步展开）
    const raf = requestAnimationFrame(() => {
      popRef.current
        ?.querySelector<HTMLElement>('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      cancelAnimationFrame(raf);
    };
  }, [open]);

  /** 打开下拉：未配置按键时收起全部分组；已配置则只展开对应分组并定位。 */
  const openDropdown = () => {
    const groupOf = KEY_NAME_GROUPS.find((g) => g.options.includes(value));
    setCollapsed(
      new Set(KEY_NAME_GROUPS.filter((g) => g !== groupOf).map((g) => g.id)),
    );
    setActiveIndex(
      Math.max(0, items.findIndex((it) => it.value === value)),
    );
    const rect = rootRef.current?.getBoundingClientRect();
    if (rect) setDropUp(rect.bottom + 300 > window.innerHeight && rect.top > 320);
    setOpen(true);
  };

  const commit = (name: string) => {
    onChange(name);
    setOpen(false);
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        openDropdown();
        return;
      }
      const delta = e.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((i) => (i + delta + items.length) % items.length);
      return;
    }
    if (
      e.key === "Enter" &&
      open &&
      (e.target as HTMLElement).dataset.role === "trigger"
    ) {
      e.preventDefault();
      if (currentItem) commit(currentItem.value);
    }
  };

  const toggleGroup = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className="settings-row settings-row--select keyname-select"
      ref={rootRef}
      onKeyDown={onKeyDown}
    >
      <span className="settings-row__label">{label}</span>
      <button
        type="button"
        className="settings-row__select keyname-select__trigger"
        data-role="trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openDropdown())}
      >
        {value === "" ? "—" : keyDisplaySymbol(value)}
      </button>
      {open && (
        <div
          ref={popRef}
          role="listbox"
          className={`keyname-select__pop${dropUp ? " keyname-select__pop--up" : ""}`}
        >
          {value !== "" && !known && (
            <button
              type="button"
              role="option"
              aria-selected={currentItem?.value === value}
              className="keyname-select__option"
              onClick={() => commit(value)}
            >
              {keyDisplaySymbol(value)}
            </button>
          )}
          {KEY_NAME_GROUPS.map((group) => {
            const isCollapsed = collapsed.has(group.id);
            return (
              <div className="keyname-select__group" key={group.id}>
                <button
                  type="button"
                  className="keyname-select__group-toggle"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroup(group.id)}
                >
                  <span className="keyname-select__chevron" aria-hidden="true">
                    {isCollapsed ? "▸" : "▾"}
                  </span>
                  {t(group.labelKey)}
                </button>
                {!isCollapsed &&
                  group.options.map((name) => (
                    <button
                      key={name}
                      type="button"
                      role="option"
                      aria-selected={name === value}
                      className={`keyname-select__option${
                        name === value ? " keyname-select__option--selected" : ""
                      }${
                        name === currentItem?.value
                          ? " keyname-select__option--focus"
                          : ""
                      }`}
                      onClick={() => commit(name)}
                    >
                      {name === " " ? "Space" : name}
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function KeyBindingPicker({
  slot,
  entry,
  channel,
  onChange,
  onSetFunKey,
  funKey1 = 0,
  funKey2 = 0,
  disabled,
}: {
  /** 选中的物理键号（1..11）。 */
  slot: number;
  entry: KeyEntry | null;
  channel: Channel;
  onChange: (patch: Partial<Record<BindingField, string>>) => void;
  onSetFunKey: (side: 1 | 2, phys: number) => void;
  funKey1?: number;
  funKey2?: number;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [pasteFailed, setPasteFailed] = useState(false);
  /**
   * 文本 / 宏在内容为空时无法从字段反推类型（空即未绑定），
   * 用本地状态记住用户刚选的类型，切键或换层时自动失效。
   */
  const [kindDraft, setKindDraft] = useState<{
    slot: number;
    channel: Channel;
    kind: BindingKind;
  } | null>(null);

  /** 写单个字段（计算属性键统一在此转换，避免各处断言）。 */
  const setField = (field: BindingField, value: string) => {
    const patch: Partial<Record<BindingField, string>> = { [field]: value };
    onChange(patch);
  };

  const kinds = channel === "single"
    ? ALL_KINDS
    : ALL_KINDS.filter((k) => k !== "macro");
  const derivedKind: BindingKind = entry
    ? bindingKindOf(entry, channel)
    : "unbound";
  const funRole: 0 | 1 | 2 =
    funKey1 === slot ? 1 : funKey2 === slot ? 2 : 0;
  // FUN 键本体已被固件抑制单击输出，禁止再分配其它功能
  const funLocked = funRole !== 0;
  const kind: BindingKind =
    kindDraft &&
    kindDraft.slot === slot &&
    kindDraft.channel === channel &&
    !funLocked
      ? kindDraft.kind
      : derivedKind;

  const kindOptions = kinds.map((k) => ({
    value: k,
    label: t(`keymap.bind.${k}`),
  }));

  /* ---------------- 各类型参数编辑 ---------------- */

  let body: ReactNode = null;

  if (!entry) {
    body = <p className="hint">{t("keymap.editor.empty")}</p>;
  } else if (funLocked) {
    body = (
      <p className="hint hint--warn">
        {t("keymap.fun.locked").replace("{side}", String(funRole))}
      </p>
    );
  } else {
    const fields = channelFields(channel);
    const normalField = fields.normal;
    const textField = fields.text;
    const functionField = fields.function;
    const macroField = fields.macro;

    const segments = splitSegments(entry[normalField]);

    switch (kind) {
      case "keyboard":
        body = (
          <>
            <KeyNameSelect
              label={t("keymap.key.select")}
              value={segments[0] ?? ""}
              onChange={(name) => setField(normalField, name)}
              disabled={disabled}
            />
            <p className="hint">{t("keymap.keyboard.hint")}</p>
          </>
        );
        break;

      case "combo":
        body = (
          <>
            <div className="keymap-macro">
              <span className="settings-card__title">
                {t("keymap.combo.keys")} ({segments.length}/{MAX_NORMAL_SEGMENTS})
              </span>
              {segments.map((name, index) => (
                <div className="keymap-macro__step" key={index}>
                  <span className="keymap-macro__index mono">#{index + 1}</span>
                  <KeyNameSelect
                    label={t("keymap.key.select")}
                    value={name}
                    onChange={(next) => {
                      const list = segments.slice();
                      list[index] = next;
                      setField(
                        normalField,
                        list.filter((s) => s.trim().length > 0).join("+"),
                      );
                    }}
                    disabled={disabled}
                  />
                  <button
                    type="button"
                    className="btn btn--ghost keymap-macro__remove"
                    disabled={disabled}
                    onClick={() => {
                      const list = segments.slice();
                      list.splice(index, 1);
                      setField(normalField, list.join("+"));
                    }}
                  >
                    {t("keymap.macro.removeStep")}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn--ghost"
                disabled={disabled || segments.length >= MAX_NORMAL_SEGMENTS}
                onClick={() => {
                  // 空组合键先补成两段，避免单段被识别为「键盘键」
                  const next =
                    segments.length === 0
                      ? ["Ctrl", "c"]
                      : segments.concat("Ctrl");
                  setField(normalField, next.join("+"));
                }}
              >
                {t("keymap.combo.addKey")}
              </button>
            </div>
            <p className="hint">{t("keymap.combo.hint")}</p>
          </>
        );
        break;

      case "text": {
        const text = entry[textField];
        // 溢出预览与保存编码共用 planTextSpill，保证所见即所发
        const plan =
          text.length > MAX_TEXT_LENGTH
            ? planTextSpill(text, slot - 1, funKey1, funKey2)
            : null;
        const spillSlots = plan
          ? plan.chunks
              .slice(1)
              .map((c) => `#${c.slot + 1}`)
              .join(", ")
          : "";
        body = (
          <>
            <TextRow
              label={t("keymap.text.label")}
              value={text}
              disabled={disabled}
              onChange={(v) => setField(textField, v)}
              hint={`${t("keymap.text.hint")} (${text.length}/${MAX_TEXT_LENGTH})`}
              trailing={
                <button
                  type="button"
                  className="settings-row__text-action"
                  disabled={disabled}
                  title={t("keymap.text.paste")}
                  onClick={() => {
                    setPasteFailed(false);
                    navigator.clipboard
                      .readText()
                      .then((clip) => setField(textField, clip))
                      .catch(() => setPasteFailed(true));
                  }}
                >
                  {t("keymap.text.paste")}
                </button>
              }
            />
            {plan && spillSlots && (
              <p className="hint">
                {t("keymap.text.spill")
                  .replace("{count}", String(text.length - MAX_TEXT_LENGTH))
                  .replace("{slots}", spillSlots)}
              </p>
            )}
            {plan && plan.truncatedChars > 0 && (
              <p className="hint hint--warn">
                {t("keymap.text.spillTruncated")
                  .replace("{count}", String(plan.truncatedChars))
                  .replace("{cap}", String(plan.chunks.length * MAX_TEXT_LENGTH))}
              </p>
            )}
            {/[^\x20-\x7e]/.test(text) && (
              <p className="hint hint--warn">{t("keymap.text.warn")}</p>
            )}
            {pasteFailed && (
              <p className="hint hint--warn">{t("keymap.text.pasteFail")}</p>
            )}
          </>
        );
        break;
      }

      case "builtin": {
        const fn = entry[functionField];
        const known = BUILTIN_FUNCTIONS.some((f) => f.id === fn);
        body = (
          <>
            {known ? (
              <SelectRow<string>
                label={t("keymap.builtin.label")}
                value={fn}
                options={BUILTIN_FUNCTIONS.map((f) => ({
                  value: f.id,
                  label: t(f.labelKey),
                }))}
                onChange={(v) => setField(functionField, v)}
                disabled={disabled}
              />
            ) : (
              <TextRow
                label={t("keymap.builtin.label")}
                value={fn}
                monospace
                disabled={disabled}
                onChange={(v) => setField(functionField, v)}
              />
            )}
            <p className="hint">
              {known ? t("keymap.builtin.hint") : t("keymap.builtin.rawHint")}
            </p>
          </>
        );
        break;
      }

      case "macro": {
        if (!macroField) break;
        const steps = parseMacroSteps(entry[macroField]);
        const setSteps = (next: MacroStep[]) =>
          setField(macroField, buildMacroSteps(next));
        body = (
          <>
            <div className="keymap-macro">
              <span className="settings-card__title">
                {t("keymap.macro.steps")} ({steps.length}/{MAX_MACRO_STEPS})
              </span>
              {steps.length === 0 && (
                <p className="hint">{t("keymap.bind.none")}</p>
              )}
              {steps.map((step, index) => (
                <div className="keymap-macro__step" key={index}>
                  <span className="keymap-macro__index mono">#{index + 1}</span>
                  <KeyNameSelect
                    label={t("keymap.key.select")}
                    value={step.key}
                    onChange={(name) =>
                      setSteps(
                        steps.map((s, i) => (i === index ? { ...s, key: name } : s)),
                      )
                    }
                    disabled={disabled}
                  />
                  <NumberRow
                    label={t("keymap.macro.delay")}
                    value={step.ms ?? MACRO_DEFAULT_MS}
                    min={0}
                    max={MACRO_MAX_MS}
                    step={10}
                    disabled={disabled}
                    onChange={(v) =>
                      setSteps(
                        steps.map((s, i) =>
                          i === index
                            ? {
                                ...s,
                                ms: Math.max(0, Math.min(MACRO_MAX_MS, v)),
                              }
                            : s,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="btn btn--ghost keymap-macro__remove"
                    disabled={disabled}
                    onClick={() => setSteps(steps.filter((_, i) => i !== index))}
                  >
                    {t("keymap.macro.removeStep")}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn--ghost"
                disabled={disabled || steps.length >= MAX_MACRO_STEPS}
                onClick={() =>
                  setSteps(steps.concat({ key: "a", ms: null }))
                }
              >
                {t("keymap.macro.addStep")}
              </button>
            </div>
            <p className="hint">{t("keymap.macro.hint")}</p>
          </>
        );
        break;
      }

      default:
        body = <p className="hint">{t("keymap.bind.unboundHint")}</p>;
    }
  }

  const issues = entry && !funLocked ? validateKeyEntry(entry) : [];

  return (
    <section className="keymap-picker card">
      <span className="eyebrow">
        {t("keymap.editor.title")}
        <span className="keymap-picker__slot mono"> · #{slot}</span>
      </span>

      <SelectRow<BindingKind>
        label={t("keymap.bind.title")}
        value={kind}
        options={kindOptions}
        onChange={(next) => {
          if (!entry || funLocked || next === kind) return;
          setKindDraft({ slot, channel, kind: next });
          onChange(bindingKindPatch(entry, channel, next));
        }}
        disabled={disabled || funLocked}
      />

      {body}

      {issues.length > 0 && (
        <ul className="hint hint--warn" style={{ margin: 0 }}>
          {issues.map((issue, index) => (
            <li key={`${issue.field}-${index}`}>{t(issue.messageKey)}</li>
          ))}
        </ul>
      )}

      <div className="keymap-macro">
        <span className="settings-card__title">{t("keymap.fun.title")}</span>
        <p className="hint">{t("keymap.fun.hint")}</p>
        <div className="app-actions">
          <button
            type="button"
            className="btn btn--ghost"
            disabled={disabled || funRole === 2}
            onClick={() => onSetFunKey(1, funRole === 1 ? 0 : slot)}
          >
            {funRole === 1 ? t("keymap.fun.unset1") : t("keymap.fun.set1")}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            disabled={disabled || funRole === 1}
            onClick={() => onSetFunKey(2, funRole === 2 ? 0 : slot)}
          >
            {funRole === 2 ? t("keymap.fun.unset2") : t("keymap.fun.set2")}
          </button>
        </div>
        {funRole !== 0 && (
          <p className="hint">
            {t("keymap.fun.self").replace("{side}", String(funRole))}
          </p>
        )}
      </div>
    </section>
  );
}
