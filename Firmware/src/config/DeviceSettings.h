/*
 * DeviceSettings.h
 *
 * 全局设置 POD（FEATURE_DOC §6），字段与桌面 App CMD_CONFIG_SET 一致。
 * 阶段 03：先全部 = 0 占位，实际生效随阶段 04~06 逐步接入。
 */

#ifndef EKEYS_CONFIG_DEVICE_SETTINGS_H
#define EKEYS_CONFIG_DEVICE_SETTINGS_H

#include <stdint.h>

namespace ekeys
{

    /*
     * 字符串字段容量：
     *   SSID ≤ 32 字节（IEEE 802.11），密码 ≤ 64 字节（PSK）。
     */
    struct DeviceSettings
    {
        /* WiFi / 主机连接 */
        uint8_t wifi_switch;
        uint8_t connect_host;
        char wifi_ssid[33];
        char wifi_password[65];

        /* 工作模式（0=USB 1=BLE） */
        uint8_t work_mode;

        /* RGB */
        uint8_t rgb_mode;
        uint8_t rgb_single_color;
        uint8_t rgb_click_mode;
        uint8_t rgb_brightness;
        /* 动态灯效变化速度：0=慢 1=中 2=快（仅时间驱动的动画生效） */
        uint8_t rgb_speed;

        /* 屏幕 */
        uint8_t tft_theme; /* 主页主题：1=经典翻页（默认），2=暗夜玻璃 */
        uint8_t tft_brightness;

        /* 音频 */
        uint8_t device_volume;
        uint8_t audio_enable;
        uint8_t power_mode;

        /* PC 状态位掩码 */
        uint32_t pc_status_mask;

        /* 当前激活键映射 Profile（0~7） */
        uint8_t active_keymap_profile;

        /*
         * FUN 组合键 1/2：0=未配置，1~11=对应物理键作为 FUN 键。
         * FUN 键按住时其它键触发各自 combo1/combo2 组合层；
         * FUN 键本身不产生 HID 输出。持久化在 system 节。
         */
        uint8_t fun_key1;
        uint8_t fun_key2;

        /* 阶段 07：设备元数据（0x02/0x04 写入，system 节持久化） */
        uint32_t config_version;
        char device_name[33];
        char serial_number[33];

        /*
         * 主页日期/星期语言：0=中文（默认），1=英文。
         * 持久化在 system 节，键名 "ui_lang"。
         */
        uint8_t ui_lang;
    };

} // namespace ekeys

#endif // EKEYS_CONFIG_DEVICE_SETTINGS_H
