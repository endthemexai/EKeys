/**
 * 键映射（0x05 / 0x06）—— 11 个物理键 × 8 个 Profile。
 *
 * 每个键有单击通道（function > text > normal > macro）与两个 FUN 组合层
 * （combo1_* / combo2_*，无宏通道）。字符串格式：
 * - normal / combo*_normal：`+` 分隔的同时按下键，最多 6 段；
 * - macro：`+` 分隔的 5 步以内序列，每步 `键名[:间隔ms]`；
 * - text：ASCII 文本。固件单键上限 128 字符；草稿 / UI 模型保存完整全文
 *   （可 > 128），SET 编码时按 128 字符分块溢出到后续非 FUN 按键
 *   （projectTextSpill / applyTextSpill），GET 回读时再回并为全文
 *   （mergeTextSpill），往返稳定；
 * - function：内置功能串（KEY_FUNCTION_PAGE_*）或组合键字符串。
 */

import { asNumber, asRecord, asString, type Frame } from "./frame";

export const PHYSICAL_KEY_COUNT = 11;
export const PROFILE_COUNT = 8;
export const MAX_NORMAL_SEGMENTS = 6;
export const MAX_MACRO_STEPS = 5;
export const MAX_TEXT_LENGTH = 128;
export const MACRO_DEFAULT_MS = 20;
export const MACRO_MAX_MS = 60000;

export interface KeyEntry {
  physical: number;
  normal: string;
  macro: string;
  text: string;
  function: string;
  combo1_normal: string;
  combo1_text: string;
  combo1_function: string;
  combo2_normal: string;
  combo2_text: string;
  combo2_function: string;
}

export type Channel = "single" | "combo1" | "combo2";

/** 全部通道（溢出拆分 / 回并按通道独立处理）。 */
const ALL_CHANNELS: readonly Channel[] = ["single", "combo1", "combo2"];

/** 界面上的绑定类型（由通道内各字段的优先级推导，见 bindingKindOf）。 */
export type BindingKind =
  | "unbound"
  | "keyboard"
  | "combo"
  | "text"
  | "macro"
  | "builtin";

/** 通道实际存储的字段名（宏仅单击通道存在）。 */
export type BindingField =
  | "normal"
  | "text"
  | "function"
  | "macro"
  | "combo1_normal"
  | "combo1_text"
  | "combo1_function"
  | "combo2_normal"
  | "combo2_text"
  | "combo2_function";

export interface ChannelFields {
  normal: BindingField;
  text: BindingField;
  function: BindingField;
  macro: BindingField | null;
}

export function channelFields(channel: Channel): ChannelFields {
  switch (channel) {
    case "combo1":
      return {
        normal: "combo1_normal",
        text: "combo1_text",
        function: "combo1_function",
        macro: null,
      };
    case "combo2":
      return {
        normal: "combo2_normal",
        text: "combo2_text",
        function: "combo2_function",
        macro: null,
      };
    default:
      return {
        normal: "normal",
        text: "text",
        function: "function",
        macro: "macro",
      };
  }
}

export interface KeymapSnapshot {
  profile: number;
  funKey1: number;
  funKey2: number;
  keys: KeyEntry[];
}

export const KEY_ENTRY_FIELDS = [
  "physical",
  "normal",
  "macro",
  "text",
  "function",
  "combo1_normal",
  "combo1_text",
  "combo1_function",
  "combo2_normal",
  "combo2_text",
  "combo2_function",
] as const;

export function emptyKeyEntry(physical: number): KeyEntry {
  return {
    physical,
    normal: "",
    macro: "",
    text: "",
    function: "",
    combo1_normal: "",
    combo1_text: "",
    combo1_function: "",
    combo2_normal: "",
    combo2_text: "",
    combo2_function: "",
  };
}

/** 键名选项（与固件 KeyNameTable.cpp 实际解析的名字一致）。 */
export interface KeyOptionGroup {
  id: string;
  labelKey: string;
  options: string[];
}

export const KEY_NAME_GROUPS: KeyOptionGroup[] = [
  {
    id: "letters",
    labelKey: "keymap.keyGroup.letters",
    options: "abcdefghijklmnopqrstuvwxyz".split(""),
  },
  {
    id: "upper",
    labelKey: "keymap.keyGroup.upper",
    options: "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""),
  },
  {
    id: "digits",
    labelKey: "keymap.keyGroup.digits",
    options: "0123456789".split(""),
  },
  {
    id: "symbols",
    labelKey: "keymap.keyGroup.symbols",
    options: ["-", "=", "[", "]", "\\", ";", "'", "`", ",", ".", "/"],
  },
  {
    id: "editing",
    labelKey: "keymap.keyGroup.editing",
    options: [
      "Space",
      "Enter",
      "Esc",
      "Backspace",
      "Tab",
      "CapsLock",
      "Insert",
      "Delete",
      "Home",
      "End",
      "PageUp",
      "PageDown",
    ],
  },
  {
    id: "arrows",
    labelKey: "keymap.keyGroup.arrows",
    options: ["Up", "Down", "Left", "Right"],
  },
  {
    id: "function",
    labelKey: "keymap.keyGroup.function",
    options: [
      "F1",
      "F2",
      "F3",
      "F4",
      "F5",
      "F6",
      "F7",
      "F8",
      "F9",
      "F10",
      "F11",
      "F12",
      "PrintScreen",
      "ScrollLock",
      "Pause",
    ],
  },
  {
    id: "modifiers",
    labelKey: "keymap.keyGroup.modifiers",
    options: ["Ctrl", "Shift", "Alt", "Win"],
  },
];

/** 固件内置功能串（按键直接跳转二级页，不发 HID）。 */
export const BUILTIN_FUNCTIONS = [
  {
    id: "KEY_FUNCTION_PAGE_PC",
    labelKey: "keymap.builtin.pc",
    shortLabelKey: "keymap.builtinShort.pc",
  },
  {
    id: "KEY_FUNCTION_PAGE_MUSIC",
    labelKey: "keymap.builtin.music",
    shortLabelKey: "keymap.builtinShort.music",
  },
  {
    id: "KEY_FUNCTION_PAGE_AUDIO",
    labelKey: "keymap.builtin.audio",
    shortLabelKey: "keymap.builtinShort.audio",
  },
  {
    id: "KEY_FUNCTION_PAGE_KEYMAP",
    labelKey: "keymap.builtin.keymap",
    shortLabelKey: "keymap.builtinShort.keymap",
  },
  {
    id: "KEY_FUNCTION_PAGE_SETTING",
    labelKey: "keymap.builtin.setting",
    shortLabelKey: "keymap.builtinShort.setting",
  },
  {
    id: "KEY_FUNCTION_PAGE_HA",
    labelKey: "keymap.builtin.ha",
    shortLabelKey: "keymap.builtinShort.ha",
  },
] as const;

export function isBuiltinFunction(value: string): boolean {
  return BUILTIN_FUNCTIONS.some((f) => f.id === value);
}

/** 解析 0x05 响应（业务字段在顶层）。 */
export function parseKeymapFrame(frame: Frame): KeymapSnapshot | null {
  const raw = frame.keymap;
  if (!Array.isArray(raw)) return null;
  const keys = Array.from({ length: PHYSICAL_KEY_COUNT }, (_, i) =>
    emptyKeyEntry(i + 1),
  );
  for (const item of raw) {
    const obj = asRecord(item);
    if (!obj) continue;
    const physical = asNumber(obj.physical, 0);
    if (physical < 1 || physical > PHYSICAL_KEY_COUNT) continue;
    keys[physical - 1] = {
      physical,
      normal: asString(obj.normal),
      macro: asString(obj.macro),
      text: asString(obj.text),
      function: asString(obj.function),
      combo1_normal: asString(obj.combo1_normal),
      combo1_text: asString(obj.combo1_text),
      combo1_function: asString(obj.combo1_function),
      combo2_normal: asString(obj.combo2_normal),
      combo2_text: asString(obj.combo2_text),
      combo2_function: asString(obj.combo2_function),
    };
  }
  const funKey1 = asNumber(frame.fun_key1, 0);
  const funKey2 = asNumber(frame.fun_key2, 0);
  // 回读回并：把保存时溢出拆分出去的 128 字符分块合并回起始键全文
  for (const channel of ALL_CHANNELS) {
    mergeTextSpill(keys, channel, funKey1, funKey2);
  }
  return {
    profile: asNumber(frame.profile, 0),
    funKey1,
    funKey2,
    keys,
  };
}

export function cloneKeymap(snapshot: KeymapSnapshot): KeymapSnapshot {
  return {
    profile: snapshot.profile,
    funKey1: snapshot.funKey1,
    funKey2: snapshot.funKey2,
    keys: snapshot.keys.map((k) => ({ ...k })),
  };
}

export function keyEntriesEqual(a: KeyEntry, b: KeyEntry): boolean {
  return KEY_ENTRY_FIELDS.every((field) => a[field] === b[field]);
}

/* ---------------------------------------------- 文本注入溢出拆分 / 回并 */

/** planTextSpill 的规划结果。 */
export interface TextSpillPlan {
  /** (slot 0 基, chunk) 列表，首项为起始键本身（全文前 128 字符）。 */
  chunks: Array<{ slot: number; chunk: string }>;
  /** 非 FUN 键容量不足而被截断的字符数（0 = 全文都放得下）。 */
  truncatedChars: number;
}

/**
 * 规划文本注入溢出拆分：从 originSlot 起（含）按物理键顺序循环分配
 * 128 字符分块，跳过 FUN 键槽位，直到文本用尽或所有非 FUN 键都已分配；
 * 容量不足时截断（truncatedChars > 0）。
 * SET 编码（projectTextSpill）与 UI 溢出预览共用，保证所见即所发。
 */
export function planTextSpill(
  text: string,
  originSlot: number,
  funKey1: number,
  funKey2: number,
): TextSpillPlan {
  const skip = new Set(
    [funKey1 - 1, funKey2 - 1].filter((s) => s >= 0 && s !== originSlot),
  );
  const order: number[] = [];
  for (let i = 0; i < PHYSICAL_KEY_COUNT; i++) {
    const slot = (originSlot + i) % PHYSICAL_KEY_COUNT;
    if (!skip.has(slot)) order.push(slot);
  }
  const chunks: Array<{ slot: number; chunk: string }> = [];
  let pos = 0;
  for (const slot of order) {
    if (pos >= text.length) break;
    chunks.push({ slot, chunk: text.slice(pos, pos + MAX_TEXT_LENGTH) });
    pos += MAX_TEXT_LENGTH;
  }
  return { chunks, truncatedChars: Math.max(0, text.length - pos) };
}

/** 清空指定通道的全部字段（溢出分块覆盖目标键该层所有通道）。 */
function clearChannelFields(
  channel: Channel,
): Partial<Record<BindingField, string>> {
  const fields = channelFields(channel);
  const patch: Partial<Record<BindingField, string>> = {
    [fields.normal]: "",
    [fields.text]: "",
    [fields.function]: "",
  };
  if (fields.macro) patch[fields.macro] = "";
  return patch;
}

/**
 * 溢出投影：把 draft 中「起始键保存的完整全文」按 applyTextSpill 的规则
 * 映射成逐键状态（起始键截到 128 + 后续非 FUN 键的分块），即保存将实际
 * 下发的设备状态。用于 KeyGrid 展示、脏键比较与 0x06 编码；编辑器
 * （KeyBindingPicker）仍用原始 draft 的完整全文。
 */
export function projectTextSpill(snapshot: KeymapSnapshot): KeymapSnapshot {
  const keys = snapshot.keys.map((k) => ({ ...k }));
  for (const channel of ALL_CHANNELS) {
    const fields = channelFields(channel);
    for (let i = 0; i < keys.length; i++) {
      const text = keys[i][fields.text];
      if (text.length <= MAX_TEXT_LENGTH) continue;
      const { chunks } = planTextSpill(
        text,
        i,
        snapshot.funKey1,
        snapshot.funKey2,
      );
      for (const { slot, chunk } of chunks) {
        const patch = clearChannelFields(channel);
        patch[fields.text] = chunk;
        keys[slot] = { ...keys[slot], ...patch };
      }
    }
  }
  return { ...snapshot, keys };
}

/**
 * 文本注入溢出回并（解码侧）：0x05 回读时把拆分出去的 128 字符分块合并
 * 回起始键的全文（draft / UI 始终保存完整文本，所见即所编）。
 * 合并条件与编码侧对称：起始块满 128 字符，后续块按物理键循环顺序、
 * 跳过 FUN 键、通道内连续为 text 且该层无其它绑定；末块不足 128 即停止。
 * 注：若某键被刻意配置为恰好满 128 字符且相邻键同通道也有文本，会被并入
 * 起始键展示 —— 重新保存时 projectTextSpill 会拆回相同设备状态，往返幂等。
 */
function mergeTextSpill(
  keys: KeyEntry[],
  channel: Channel,
  funKey1: number,
  funKey2: number,
): void {
  const fields = channelFields(channel);
  const tf = fields.text;
  const funSlots = new Set([funKey1 - 1, funKey2 - 1].filter((s) => s >= 0));
  for (let i = 0; i < keys.length; i++) {
    const head = keys[i][tf];
    if (head.length < MAX_TEXT_LENGTH) continue;
    let merged = head;
    const consumed: number[] = [];
    let j = (i + 1) % keys.length;
    while (j !== i && merged.length % MAX_TEXT_LENGTH === 0) {
      if (funSlots.has(j)) {
        j = (j + 1) % keys.length;
        continue;
      }
      const target = keys[j];
      // 目标键该层必须是「纯 text 分块」（其它通道字段为空），避免误吞手写绑定
      const pureTextChunk =
        target[tf].length > 0 &&
        (fields.normal ? target[fields.normal].trim().length === 0 : true) &&
        (fields.function ? target[fields.function].trim().length === 0 : true) &&
        (fields.macro ? target[fields.macro].trim().length === 0 : true);
      if (!pureTextChunk) break;
      merged += target[tf];
      consumed.push(j);
      j = (j + 1) % keys.length;
    }
    if (consumed.length > 0) {
      const mergedEntry = { ...keys[i] };
      mergedEntry[tf] = merged;
      keys[i] = mergedEntry;
      for (const s of consumed) {
        keys[s] = { ...keys[s], ...clearChannelFields(channel) };
      }
    }
  }
}

/** 生成 0x06 请求 data；没有变化返回 null。
 *
 * 比较与编码都在「溢出投影」上进行：文本注入超 128 时，起始键与溢出
 * 目标键（分块落点）都会计入变更并一起下发，与设备实际写入状态一致。
 */
export function buildKeymapPayload(
  base: KeymapSnapshot,
  draft: KeymapSnapshot,
): Record<string, unknown> | null {
  const pBase = projectTextSpill(base);
  const pDraft = projectTextSpill(draft);
  const changed = pDraft.keys.filter(
    (entry, index) => !keyEntriesEqual(entry, pBase.keys[index]),
  );
  const funChanged =
    draft.funKey1 !== base.funKey1 || draft.funKey2 !== base.funKey2;
  const data: Record<string, unknown> = {};
  if (draft.funKey1 !== base.funKey1) data.fun_key1 = draft.funKey1;
  if (draft.funKey2 !== base.funKey2) data.fun_key2 = draft.funKey2;
  if (changed.length > 0) {
    data.keymap = changed.map((entry) => ({ ...entry }));
  } else if (funChanged) {
    // 固件 0x06 要求必须携带非空 keymap 数组（否则返回
    // "missing 'keymap' array" 整帧拒绝）；仅修改 FUN 角色时附带一条
    // 未变更的键位（值与设备现值一致，不会改动键位映射）。
    data.keymap = [{ ...pDraft.keys[0] }];
  }
  return Object.keys(data).length > 0 ? data : null;
}

export function keymapDirtyKeys(
  base: KeymapSnapshot,
  draft: KeymapSnapshot,
): number[] {
  const pBase = projectTextSpill(base);
  const pDraft = projectTextSpill(draft);
  const out: number[] = [];
  pDraft.keys.forEach((entry, index) => {
    if (!keyEntriesEqual(entry, pBase.keys[index])) out.push(index + 1);
  });
  if (draft.funKey1 !== base.funKey1 || draft.funKey2 !== base.funKey2) {
    // FUN 变化不影响键帽脏点，单独在保存条上提示
  }
  return out;
}

/* ---------------------------------------------------------------- 校验 */

export interface KeyIssue {
  /** 出问题的字段（用于 UI 定位）。 */
  field: string;
  /** i18n key。 */
  messageKey: string;
}

export function splitSegments(value: string): string[] {
  return value
    .split("+")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export interface MacroStep {
  key: string;
  /** null 表示使用固件默认 20ms。 */
  ms: number | null;
}

export function parseMacroSteps(macro: string): MacroStep[] {
  return splitSegments(macro).map((segment) => {
    const idx = segment.lastIndexOf(":");
    if (idx < 0) return { key: segment, ms: null };
    const key = segment.slice(0, idx).trim();
    const rawMs = segment.slice(idx + 1).trim();
    if (!/^\d+$/.test(rawMs)) return { key: segment, ms: null };
    return { key, ms: Number(rawMs) };
  });
}

export function buildMacroSteps(steps: MacroStep[]): string {
  return steps
    .filter((s) => s.key.trim().length > 0)
    .map((s) => {
      const key = s.key.trim();
      return s.ms === null ? key : `${key}:${s.ms}`;
    })
    .join("+");
}

function checkNormal(value: string): KeyIssue[] {
  if (value.trim().length === 0) return [];
  if (splitSegments(value).length > MAX_NORMAL_SEGMENTS) {
    return [{ field: "normal", messageKey: "keymap.error.normalMax" }];
  }
  return [];
}

function checkMacro(value: string): KeyIssue[] {
  if (value.trim().length === 0) return [];
  const steps = splitSegments(value);
  if (steps.length > MAX_MACRO_STEPS) {
    return [{ field: "macro", messageKey: "keymap.error.macroMax" }];
  }
  const bad = steps.some((step) => {
    const idx = step.lastIndexOf(":");
    if (idx < 0) return step.length === 0;
    const ms = step.slice(idx + 1).trim();
    return !/^\d+$/.test(ms) || Number(ms) > MACRO_MAX_MS;
  });
  return bad ? [{ field: "macro", messageKey: "keymap.error.macroSyntax" }] : [];
}

function checkText(value: string): KeyIssue[] {
  if (value.length === 0) return [];
  // 超过 128 字符允许：保存时按 128 分块溢出到后续非 FUN 键（projectTextSpill）
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x7f) {
      return [{ field: "text", messageKey: "keymap.error.textAscii" }];
    }
  }
  return [];
}

function checkFunction(value: string): KeyIssue[] {
  if (value.trim().length === 0) return [];
  if (splitSegments(value).length > MAX_NORMAL_SEGMENTS) {
    return [{ field: "function", messageKey: "keymap.error.functionMax" }];
  }
  return [];
}

export function validateKeyEntry(entry: KeyEntry): KeyIssue[] {
  return [
    ...checkNormal(entry.normal),
    ...checkMacro(entry.macro),
    ...checkText(entry.text),
    ...checkFunction(entry.function),
    ...checkNormal(entry.combo1_normal),
    ...checkText(entry.combo1_text),
    ...checkFunction(entry.combo1_function),
    ...checkNormal(entry.combo2_normal),
    ...checkText(entry.combo2_text),
    ...checkFunction(entry.combo2_function),
  ];
}

/* ---------------------------------------------------------------- 展示 */

/** 由通道内四个字段的优先级（功能 > 文本 > 普通 > 宏）推导绑定类型。 */
export function bindingKindOf(
  entry: KeyEntry,
  channel: Channel,
): BindingKind {
  const fields = channelFields(channel);
  if (entry[fields.function].trim().length > 0) return "builtin";
  if (entry[fields.text].length > 0) return "text";
  const normal = entry[fields.normal].trim();
  if (normal.length > 0) {
    return splitSegments(normal).length > 1 ? "combo" : "keyboard";
  }
  if (fields.macro && entry[fields.macro].trim().length > 0) return "macro";
  return "unbound";
}

/**
 * 切换绑定类型时同步清空低优先级字段，避免「界面显示 A、设备实际执行 B」。
 * 返回值可直接并入 KeyEntry。
 */
export function bindingKindPatch(
  entry: KeyEntry,
  channel: Channel,
  kind: BindingKind,
): Partial<Record<BindingField, string>> {
  const fields = channelFields(channel);
  const patch: Partial<Record<BindingField, string>> = {
    [fields.normal]: "",
    [fields.text]: "",
    [fields.function]: "",
  };
  if (fields.macro) patch[fields.macro] = "";

  const segments = splitSegments(entry[fields.normal]);
  const first = segments[0] ?? "";
  switch (kind) {
    case "keyboard":
      patch[fields.normal] = first || "a";
      break;
    case "combo":
      patch[fields.normal] =
        segments.length > 1
          ? entry[fields.normal]
          : first
            ? `${first}+c`
            : "Ctrl+c";
      break;
    case "text":
      patch[fields.text] = entry[fields.text];
      break;
    case "builtin":
      patch[fields.function] =
        entry[fields.function].trim() || "KEY_FUNCTION_PAGE_MUSIC";
      break;
    case "macro":
      if (fields.macro) patch[fields.macro] = entry[fields.macro];
      break;
    default:
      break;
  }
  return patch;
}

/* ---------------------------------------------------------------- 显示符 */

/**
 * HID usage id → 按键印刷符（与固件 keyDisplayName 对齐）：
 * 方向键用箭头，其余用可读名；未收录的 code 原样保留。
 */
const HID_SYMBOLS: Record<number, string> = (() => {
  const table: Record<number, string> = {
    0x28: "Enter",
    0x29: "Esc",
    0x2a: "Backspace",
    0x2b: "Tab",
    0x2c: "Space",
    0x2d: "-",
    0x2e: "=",
    0x2f: "[",
    0x30: "]",
    0x31: "\\",
    0x33: ";",
    0x34: "'",
    0x35: "`",
    0x36: ",",
    0x37: ".",
    0x38: "/",
    0x39: "CapsLock",
    0x46: "PrintScreen",
    0x47: "ScrollLock",
    0x48: "Pause",
    0x49: "Insert",
    0x4a: "Home",
    0x4b: "PageUp",
    0x4c: "Delete",
    0x4d: "End",
    0x4e: "PageDown",
    0x4f: "→",
    0x50: "←",
    0x51: "↓",
    0x52: "↑",
    0x53: "NumLock",
    0x65: "Menu",
    0xe0: "Ctrl",
    0xe1: "Shift",
    0xe2: "Alt",
    0xe3: "Win",
    0xe4: "Ctrl",
    0xe5: "Shift",
    0xe6: "Alt",
    0xe7: "Win",
  };
  for (let i = 0; i < 26; i += 1) {
    table[0x04 + i] = String.fromCharCode(97 + i);
  }
  const digits = "1234567890";
  for (let i = 0; i < digits.length; i += 1) {
    table[0x1e + i] = digits[i];
  }
  for (let i = 0; i < 12; i += 1) {
    table[0x3a + i] = `F${i + 1}`;
  }
  return table;
})();

/** 方向键别名 → 箭头符号。 */
const NAME_SYMBOLS: Record<string, string> = {
  up: "↑",
  arrowup: "↑",
  down: "↓",
  arrowdown: "↓",
  left: "←",
  arrowleft: "←",
  right: "→",
  arrowright: "→",
};

/**
 * 存储键名 → 显示符：
 * `0xNN` / 两位以上十进制字面量按 HID code 翻译成印刷符，方向键别名转箭头，
 * 其余（a / Enter / Ctrl / Space…）本身就是可读名，原样返回。
 */
export function keyDisplaySymbol(name: string): string {
  const raw = name.trim();
  if (raw.length === 0) return "";
  if (/^0x[0-9a-f]{1,2}$/i.test(raw)) {
    const code = Number.parseInt(raw.slice(2), 16);
    return HID_SYMBOLS[code] ?? raw;
  }
  // 单个数字是字符键（"4"），两位以上才按十进制字面量翻译
  if (/^\d{2,3}$/.test(raw)) {
    const code = Number(raw);
    return HID_SYMBOLS[code] ?? raw;
  }
  const alias = NAME_SYMBOLS[raw.toLowerCase()];
  if (alias) return alias;
  const numeric = /^NUM_([0-9])$/i.exec(raw);
  if (numeric) return numeric[1];
  return raw;
}

/** 组合键字符串（"+" 分隔）→ 显示符串。 */
export function comboDisplaySymbol(value: string): string {
  return splitSegments(value).map(keyDisplaySymbol).join("+");
}

/** 键帽摘要（按当前层显示对应通道的绑定）。 */
export function describeChannel(
  entry: KeyEntry,
  channel: Channel,
  labels?: { builtin?: (name: string) => string; macro?: string },
): string {
  const fields = channelFields(channel);
  switch (bindingKindOf(entry, channel)) {
    case "builtin": {
      const name = entry[fields.function];
      return labels?.builtin
        ? labels.builtin(name)
        : name.replace(/^KEY_FUNCTION_PAGE_/, "");
    }
    case "text": {
      const text = entry[fields.text];
      return text.length > 8 ? `${text.slice(0, 8)}…` : text;
    }
    case "keyboard":
    case "combo":
      return comboDisplaySymbol(entry[fields.normal]);
    case "macro":
      return labels?.macro ?? "MACRO";
    default:
      return "—";
  }
}
