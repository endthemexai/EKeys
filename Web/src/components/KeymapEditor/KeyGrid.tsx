/**
 * KeyGrid — 11 键物理布局（3×4，第一行第四列固定为旋钮）。
 *
 * 物理布局（与固件 / 设备 UI 一致）：
 *
 *  [ 1 ] [ 2 ] [ 3 ] [ENC]
 *  [ 4 ] [ 5 ] [ 6 ] [ 7 ]
 *  [ 8 ] [ 9 ] [10 ] [11 ]
 *
 * 键帽显示当前层（Base / FUN1 / FUN2）对应通道的绑定摘要；FUN 键本体
 * 直接显示 FUN 角色角标（固件抑制其单击输出）。
 */

import { useI18n } from "../../i18n/useI18n.tsx";
import {
  BUILTIN_FUNCTIONS,
  PHYSICAL_KEY_COUNT,
  describeChannel,
  type Channel,
  type KeymapSnapshot,
} from "../../protocol/keymap";

const LAYOUT: ReadonlyArray<{
  slot: number;
  row: number;
  col: number;
  label: string;
}> = [
  { slot: 1, row: 0, col: 0, label: "1" },
  { slot: 2, row: 0, col: 1, label: "2" },
  { slot: 3, row: 0, col: 2, label: "3" },
  // (0, 3) → 旋钮占位，下方单独渲染
  { slot: 4, row: 1, col: 0, label: "4" },
  { slot: 5, row: 1, col: 1, label: "5" },
  { slot: 6, row: 1, col: 2, label: "6" },
  { slot: 7, row: 1, col: 3, label: "7" },
  { slot: 8, row: 2, col: 0, label: "8" },
  { slot: 9, row: 2, col: 1, label: "9" },
  { slot: 10, row: 2, col: 2, label: "10" },
  { slot: 11, row: 2, col: 3, label: "11" },
];

const ROWS = 3;
const COLS = 4;
const ENCODER_ROW = 0;
const ENCODER_COL = 3;

export function KeyGrid({
  draft,
  layer,
  selected,
  dirtyKeys,
  funKey1 = 0,
  funKey2 = 0,
  disabled,
  onSelect,
}: {
  draft: KeymapSnapshot;
  layer: Channel;
  selected: number;
  dirtyKeys: number[];
  /** 当前 FUN 键分配（物理键号 0 = 未分配）。 */
  funKey1?: number;
  funKey2?: number;
  disabled?: boolean;
  onSelect: (slot: number) => void;
}) {
  const { t } = useI18n();
  const dirtySet = new Set(dirtyKeys);

  return (
    <div className="keymap-board">
      <div
        className="keymap-grid"
        style={{
          gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
        }}
        role="grid"
        aria-label={t("keymap.grid.title")}
      >
        {Array.from({ length: ROWS * COLS }, (_, idx) => {
          const row = Math.floor(idx / COLS);
          const col = idx % COLS;
          if (row === ENCODER_ROW && col === ENCODER_COL) {
            return (
              <div
                key="encoder"
                className="keymap-key keymap-key--encoder"
                aria-label="Encoder"
                role="gridcell"
              >
                <span className="keymap-key__num mono">ENC</span>
              </div>
            );
          }
          const cell = LAYOUT.find((c) => c.row === row && c.col === col);
          if (!cell) return null;

          const entry = draft.keys[cell.slot - 1];
          const funRole =
            funKey1 === cell.slot ? 1 : funKey2 === cell.slot ? 2 : 0;
          const label = funRole
            ? `FUN${funRole}`
            : describeChannel(entry, layer, {
                builtin: (name) => {
                  const found = BUILTIN_FUNCTIONS.find((f) => f.id === name);
                  return found ? t(found.shortLabelKey) : name;
                },
                macro: t("keymap.macro.short"),
              });
          const dirty = dirtySet.has(cell.slot);

          return (
            <button
              key={cell.slot}
              type="button"
              role="gridcell"
              className={`keymap-key ${
                selected === cell.slot ? "is-selected" : ""
              } ${dirty ? "is-dirty" : ""}`}
              onClick={() => onSelect(cell.slot)}
              disabled={disabled}
              aria-pressed={selected === cell.slot}
              aria-label={`Key ${cell.label}${funRole ? ` (FUN${funRole})` : ""} – ${label}`}
            >
              <span className="keymap-key__num mono">#{cell.label}</span>
              {funRole > 0 && (
                <span className="keymap-key__fun mono">F{funRole}</span>
              )}
              <span className="keymap-key__label">{label}</span>
              {dirty && (
                <span className="keymap-key__dirty-dot" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
      <p className="hint">{t("keymap.grid.hint")}</p>
    </div>
  );
}

/** 校验 layout 总数与物理键数一致，防止悄悄失配。 */
if (PHYSICAL_KEY_COUNT !== LAYOUT.length) {
  // eslint-disable-next-line no-console
  console.warn(
    `[KeyGrid] LAYOUT entries (${LAYOUT.length}) !== PHYSICAL_KEY_COUNT (${PHYSICAL_KEY_COUNT})`,
  );
}
