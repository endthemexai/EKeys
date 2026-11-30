/**
 * Profile 状态（0x10）—— 业务字段在顶层，响应 cmd 仍为 0x10 且无 status。
 * 主动推送 seq=0；TCP 连接建立时固件会先推一次。
 */

import { asBool, asNumber, asRecord, asString, type Frame } from "./frame";

export interface ProfileMeta {
  profile: number;
  profile_number: number;
  profile_name: string;
  is_custom_name: boolean;
  has_custom_icon: boolean;
  icon_path?: string;
}

export interface ProfileState {
  active_profile: number;
  profile_number: number;
  profile_name: string;
  has_custom_icon: boolean;
  icon_path?: string;
}

export interface ProfileSnapshot {
  state: ProfileState | null;
  profiles: ProfileMeta[];
}

export function parseProfileFrame(frame: Frame): ProfileSnapshot | null {
  const stateObj = asRecord(frame.profile_state);
  const profilesRaw = frame.profiles;
  if (!stateObj && !Array.isArray(profilesRaw)) return null;

  const profiles: ProfileMeta[] = [];
  if (Array.isArray(profilesRaw)) {
    for (const item of profilesRaw) {
      const obj = asRecord(item);
      if (!obj) continue;
      const profile = asNumber(obj.profile, -1);
      if (profile < 0) continue;
      profiles.push({
        profile,
        profile_number: asNumber(obj.profile_number, profile + 1),
        profile_name: asString(obj.profile_name),
        is_custom_name: asBool(obj.is_custom_name),
        has_custom_icon: asBool(obj.has_custom_icon),
        icon_path:
          typeof obj.icon_path === "string" ? obj.icon_path : undefined,
      });
    }
    profiles.sort((a, b) => a.profile - b.profile);
  }

  const state = stateObj
    ? {
        active_profile: asNumber(stateObj.active_profile, 0),
        profile_number: asNumber(stateObj.profile_number, 1),
        profile_name: asString(stateObj.profile_name),
        has_custom_icon: asBool(stateObj.has_custom_icon),
        icon_path:
          typeof stateObj.icon_path === "string"
            ? stateObj.icon_path
            : undefined,
      }
    : null;

  return { state, profiles };
}

/** 列表展示名：自定义名优先，否则用方案序号（LVGL 符号无法在浏览器可靠渲染）。 */
export function profileDisplayName(meta: ProfileMeta): string {
  return meta.is_custom_name && meta.profile_name.trim().length > 0
    ? meta.profile_name
    : `P${meta.profile_number}`;
}
