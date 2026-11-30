/**
 * LayerSelector — 层切换（Base / FUN1 / FUN2）。
 *
 * 可编辑性：
 * - Base：始终可编辑；
 * - FUN1 / FUN2：对应 FUN 键已分配且当前选中键不是 FUN 键本身
 *   （FUN 键按住时才进入组合层，自身在组合层无绑定）。
 */

import { useI18n } from "../../i18n/useI18n.tsx";
import type { Channel } from "../../protocol/keymap";

export function LayerSelector({
  layer,
  selected,
  funKey1 = 0,
  funKey2 = 0,
  disabled,
  onChange,
}: {
  layer: Channel;
  /** 当前选中的物理键号（1..11）。 */
  selected: number;
  /** FUN 键分配（物理键号 1..11，0 = 未分配）。 */
  funKey1?: number;
  funKey2?: number;
  disabled?: boolean;
  onChange: (next: Channel) => void;
}) {
  const { t } = useI18n();

  const layers: ReadonlyArray<{
    channel: Channel;
    labelKey: string;
    editable: boolean;
    lockedHint: string;
  }> = [
    {
      channel: "single",
      labelKey: "keymap.layer.base",
      editable: true,
      lockedHint: "",
    },
    {
      channel: "combo1",
      labelKey: "keymap.layer.fun1",
      editable: funKey1 !== 0 && selected !== funKey1,
      lockedHint: funKey1 === 0 ? "keymap.layer.needFun" : "keymap.layer.funSelf",
    },
    {
      channel: "combo2",
      labelKey: "keymap.layer.fun2",
      editable: funKey2 !== 0 && selected !== funKey2,
      lockedHint: funKey2 === 0 ? "keymap.layer.needFun" : "keymap.layer.funSelf",
    },
  ];

  return (
    <div className="keymap-layers" role="tablist" aria-label={t("keymap.layer.label")}>
      <span className="settings-card__title">{t("keymap.layer.label")}</span>
      <div className="keymap-layers__buttons">
        {layers.map((item) => {
          const editable = item.editable && !disabled;
          return (
            <button
              key={item.channel}
              type="button"
              role="tab"
              aria-selected={layer === item.channel}
              disabled={!editable}
              className={`keymap-layers__btn ${
                layer === item.channel ? "is-active" : ""
              } ${editable ? "" : "is-locked"}`}
              onClick={() => {
                if (editable) onChange(item.channel);
              }}
              title={editable ? t(item.labelKey) : t(item.lockedHint)}
            >
              {t(item.labelKey)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
