/*
 * parseConfigSetCommand.cpp
 *
 * 见 parseConfigSetCommand.h。
 */

#include "parseConfigSetCommand.h"

#include <stdio.h>
#include <string.h>

#include "logging/LogManager.h"

// 配置层接口与 DeviceSettings
#include "config/Configuration.h"
#include "ui/ui_home_theme.h"

namespace ekeys
{

    namespace
    {

        constexpr size_t kMaxIntChanges = 20;
        constexpr size_t kMaxStrChanges = 5;
        constexpr size_t kMaxMaskChanges = 2;

        /* 与渲染 / UI 侧取值域保持一致，避免 App 下发脏值污染持久化配置 */
        constexpr int kRgbModeMax = 8;       /* RGBLightControl::RGB_SOUND_MODE */
        constexpr int kRgbClickModeMax = 2;  /* 0 关 / 1 单色 / 2 渐变 */
        constexpr int kPowerModeMax = 3;     /* 3 深休眠预留（当前按 0 处理） */

        int clampInt(int v, int lo, int hi)
        {
            return v < lo ? lo : (v > hi ? hi : v);
        }

        /*
         * 变更列表直接用 pair 存储，可整体交给
         * Configuration::saveSettings(kvs, count) 批量持久化
         * （单次 config.ini 读/写，避免逐键 saveSetting 的写放大）。
         */
        using IntChange = std::pair<const char *, int>;
        using StrChange = std::pair<const char *, const char *>;
        struct MaskChange
        {
            const char *key;
            uint32_t value;
        };

    } // namespace

    bool parseConfigSetCommand(JsonObject cfg, ConfigSetResult &result)
    {
        if (cfg.isNull())
        {
            LOG_ERROR("CFG_SET", "config object missing");
            return false;
        }

        IntChange int_changes[kMaxIntChanges];
        size_t n_int = 0;
        StrChange str_changes[kMaxStrChanges];
        size_t n_str = 0;
        MaskChange mask_changes[kMaxMaskChanges];
        size_t n_mask = 0;
        char mask_bufs[kMaxMaskChanges][12];
        bool want_profile = false;
        uint8_t new_profile = 0;

        Configuration &config = Configuration::instance();

        config.mutateSettings([&](DeviceSettings &s)
                              {
        /* ---- WiFi / 主机连接 ---- */
        if (!cfg["wifi_switch"].isNull()) {
            int v = cfg["wifi_switch"].as<int>();
            v = (v != 0) ? 1 : 0;
            if (s.wifi_switch != v) {
                LOG_INFO("CFG_SET", "wifi_switch: %u -> %u",
                         s.wifi_switch, v);
                s.wifi_switch = static_cast<uint8_t>(v);
                result.any_changed = true;
                result.wifi_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"wifi_switch", v};
                }
            }
        }
        if (!cfg["connect_host"].isNull()) {
            int v = cfg["connect_host"].as<int>();
            v = (v != 0) ? 1 : 0;
            if (s.connect_host != v) {
                LOG_INFO("CFG_SET", "connect_host: %u -> %u",
                         s.connect_host, v);
                s.connect_host = static_cast<uint8_t>(v);
                result.any_changed = true;
                result.wifi_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"connect_host", v};
                }
            }
        }
        if (!cfg["wifi_ssid"].isNull()) {
            const char *v = cfg["wifi_ssid"].as<const char *>();
            if (v != nullptr && strcmp(s.wifi_ssid, v) != 0) {
                LOG_INFO("CFG_SET", "wifi_ssid: '%s' -> '%s'", s.wifi_ssid, v);
                strncpy(s.wifi_ssid, v, sizeof(s.wifi_ssid) - 1);
                s.wifi_ssid[sizeof(s.wifi_ssid) - 1] = '\0';
                result.any_changed = true;
                result.wifi_changed = true;
                if (n_str < kMaxStrChanges) {
                    str_changes[n_str++] = {"wifi_ssid", s.wifi_ssid};
                }
            }
        }
        if (!cfg["wifi_password"].isNull()) {
            const char *v = cfg["wifi_password"].as<const char *>();
            if (v != nullptr && strcmp(s.wifi_password, v) != 0) {
                LOG_INFO("CFG_SET", "wifi_password changed (len %u -> %u)",
                         strlen(s.wifi_password), strlen(v));
                strncpy(s.wifi_password, v, sizeof(s.wifi_password) - 1);
                s.wifi_password[sizeof(s.wifi_password) - 1] = '\0';
                result.any_changed = true;
                result.wifi_changed = true;
                if (n_str < kMaxStrChanges) {
                    str_changes[n_str++] = {"wifi_password", s.wifi_password};
                }
            }
        }

        /* ---- 工作模式 ---- */
        if (!cfg["work_mode"].isNull()) {
            int v = cfg["work_mode"].as<int>();
            if (v >= 0 && v <= 1) {
                if (s.work_mode != v) {
                    LOG_INFO("CFG_SET", "work_mode: %u -> %u", s.work_mode, v);
                    s.work_mode = static_cast<uint8_t>(v);
                    result.any_changed = true;
                    result.work_mode_changed = true;
                    result.work_mode = static_cast<uint8_t>(v);
                    if (n_int < kMaxIntChanges) {
                        int_changes[n_int++] = {"work_mode", v};
                    }
                }
            } else {
                LOG_WARNING("CFG_SET", "work_mode %d out of range, ignored", v);
            }
        }

        /* ---- RGB ---- */
        if (!cfg["rgb_mode"].isNull()) {
            int v = cfg["rgb_mode"].as<int>();
            v = clampInt(v, 0, kRgbModeMax);
            if (s.rgb_mode != v) {
                LOG_INFO("CFG_SET", "rgb_mode: %u -> %d", s.rgb_mode, v);
                s.rgb_mode = static_cast<uint8_t>(v);
                result.any_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"rgb_mode", v};
                }
            }
        }
        if (!cfg["rgb_single_color"].isNull()) {
            int v = cfg["rgb_single_color"].as<int>();
            v = clampInt(v, 0, 255);
            if (s.rgb_single_color != v) {
                LOG_INFO("CFG_SET", "rgb_single_color: %u -> %d",
                         s.rgb_single_color, v);
                s.rgb_single_color = static_cast<uint8_t>(v);
                result.any_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"rgb_single_color", v};
                }
            }
        }
        if (!cfg["rgb_click_mode"].isNull()) {
            int v = cfg["rgb_click_mode"].as<int>();
            v = clampInt(v, 0, kRgbClickModeMax);
            if (s.rgb_click_mode != v) {
                LOG_INFO("CFG_SET", "rgb_click_mode: %u -> %d",
                         s.rgb_click_mode, v);
                s.rgb_click_mode = static_cast<uint8_t>(v);
                result.any_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"rgb_click_mode", v};
                }
            }
        }
        if (!cfg["rgb_brightness"].isNull()) {
            int v = cfg["rgb_brightness"].as<int>();
            v = clampInt(v, 0, 100);
            if (s.rgb_brightness != v) {
                LOG_INFO("CFG_SET", "rgb_brightness: %u -> %d",
                         s.rgb_brightness, v);
                s.rgb_brightness = static_cast<uint8_t>(v);
                result.any_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"rgb_brightness", v};
                }
            }
        }

        if (!cfg["rgb_speed"].isNull()) {
            int v = cfg["rgb_speed"].as<int>();
            if (v >= 0 && v <= 2) {
                if (s.rgb_speed != v) {
                    LOG_INFO("CFG_SET", "rgb_speed: %u -> %d",
                             s.rgb_speed, v);
                    s.rgb_speed = static_cast<uint8_t>(v);
                    result.any_changed = true;
                    if (n_int < kMaxIntChanges) {
                        int_changes[n_int++] = {"rgb_speed", v};
                    }
                }
            } else {
                LOG_WARNING("CFG_SET", "rgb_speed %d out of range, ignored", v);
            }
        }

        /* ---- 屏幕（亮度下限 5，FEATURE_DOC §6） ---- */
        if (!cfg["tft_theme"].isNull()) {
            int v = cfg["tft_theme"].as<int>();
            if (v >= UI_HOME_THEME_MIN && v <= UI_HOME_THEME_MAX) {
                if (s.tft_theme != v) {
                    LOG_INFO("CFG_SET", "tft_theme: %u -> %d", s.tft_theme, v);
                    s.tft_theme = static_cast<uint8_t>(v);
                    result.any_changed = true;
                    if (n_int < kMaxIntChanges) {
                        int_changes[n_int++] = {"tft_theme", v};
                    }
                }
            } else {
                LOG_WARNING("CFG_SET", "tft_theme %d out of range, ignored", v);
            }
        }
        if (!cfg["tft_brightness"].isNull()) {
            int v = cfg["tft_brightness"].as<int>();
            if (v < 5) {
                v = 5;
            }
            if (v > 100) {
                v = 100;
            }
            if (s.tft_brightness != v) {
                LOG_INFO("CFG_SET", "tft_brightness: %u -> %d",
                         s.tft_brightness, v);
                s.tft_brightness = static_cast<uint8_t>(v);
                result.any_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"tft_brightness", v};
                }
            }
        }

        /* ---- 音频 ---- */
        if (!cfg["device_volume"].isNull()) {
            int v = cfg["device_volume"].as<int>();
            v = clampInt(v, 0, 100);
            if (s.device_volume != v) {
                LOG_INFO("CFG_SET", "device_volume: %u -> %d",
                         s.device_volume, v);
                s.device_volume = static_cast<uint8_t>(v);
                result.any_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"device_volume", v};
                }
            }
        }
        if (!cfg["audio_enable"].isNull()) {
            int v = cfg["audio_enable"].as<int>();
            v = (v != 0) ? 1 : 0;
            if (s.audio_enable != v) {
                LOG_INFO("CFG_SET", "audio_enable: %u -> %d",
                         s.audio_enable, v);
                s.audio_enable = static_cast<uint8_t>(v);
                result.any_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"audio_enable", v};
                }
            }
        }
        if (!cfg["power_mode"].isNull()) {
            int v = cfg["power_mode"].as<int>();
            v = clampInt(v, 0, kPowerModeMax);
            if (s.power_mode != v) {
                LOG_INFO("CFG_SET", "power_mode: %u -> %d", s.power_mode, v);
                s.power_mode = static_cast<uint8_t>(v);
                result.any_changed = true;
                if (n_int < kMaxIntChanges) {
                    int_changes[n_int++] = {"power_mode", v};
                }
            }
        }

        /* ---- PC 状态位掩码 ---- */
        if (!cfg["pc_status_mask"].isNull()) {
            uint32_t v = cfg["pc_status_mask"].as<uint32_t>();
            if (s.pc_status_mask != v) {
                LOG_INFO("CFG_SET", "pc_status_mask: 0x%08lX -> 0x%08lX",
                         static_cast<unsigned long>(s.pc_status_mask),
                         static_cast<unsigned long>(v));
                s.pc_status_mask = v;
                result.any_changed = true;
                if (n_mask < kMaxMaskChanges) {
                    mask_changes[n_mask++] = {"pc_status_mask", v};
                }
            }
        }

        /* ---- Profile 切换（经 switchActiveProfile 统一持久化） ---- */
        if (!cfg["active_keymap_profile"].isNull()) {
            int v = cfg["active_keymap_profile"].as<int>();
            if (v >= 0 && v < Configuration::CONFIG_PROFILE_COUNT) {
                if (s.active_keymap_profile != v) {
                    LOG_INFO("CFG_SET", "active_keymap_profile: %u -> %d",
                             s.active_keymap_profile, v);
                    want_profile = true;
                    new_profile = static_cast<uint8_t>(v);
                }
            } else {
                LOG_WARNING("CFG_SET",
                            "active_keymap_profile %d out of range, ignored",
                            v);
            }
        } });

        /* ---- 批量持久化（saveSettings 内部自行加锁，单次 config.ini 读/写） ---- */
        if (n_int > 0)
        {
            config.saveSettings(int_changes, n_int);
        }
        if (n_str > 0)
        {
            config.saveSettings(str_changes, n_str);
        }
        /* pc_status_mask（uint32）目前仅一个键，保持单键持久化 */
        for (size_t i = 0; i < n_mask; ++i)
        {
            snprintf(mask_bufs[i], sizeof(mask_bufs[i]), "%lu",
                     static_cast<unsigned long>(mask_changes[i].value));
            config.saveSetting(mask_changes[i].key, mask_bufs[i]);
        }
        if (want_profile)
        {
            config.switchActiveProfile(new_profile);
            result.profile_changed = true;
            result.any_changed = true;
        }

        return true;
    }

} // namespace ekeys
