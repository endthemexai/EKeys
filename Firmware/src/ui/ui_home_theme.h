/**
 * @file ui_home_theme.h
 * @brief 主页布局主题 ID 常量（tft_theme 持久化值，纯宏/内联，无 LVGL 依赖）。
 *
 * 主题 ID 约定：
 *   1 = 经典翻页（原六卡翻页钟 + 底部日期/方案 + 底部图标状态栏，默认）
 *   2 = 暗夜玻璃（docs/layout-preview/layouts/dark-glass.html：左时钟卡 + 右方案/三指标卡 + 顶部状态条）
 *
 * 与 docs/theme-spec 的多页主题段位（1~99）保持一致；非法/历史 0 值统一归一为默认主题。
 */
#ifndef UI_HOME_THEME_H
#define UI_HOME_THEME_H

#include <stdint.h>

#ifdef __cplusplus
extern "C"
{
#endif

#define UI_HOME_THEME_CLASSIC 1
#define UI_HOME_THEME_DARK_GLASS 2

#define UI_HOME_THEME_MIN UI_HOME_THEME_CLASSIC
#define UI_HOME_THEME_MAX UI_HOME_THEME_DARK_GLASS
#define UI_HOME_THEME_DEFAULT UI_HOME_THEME_CLASSIC

    /** 将任意配置值归一到合法主题 ID（越界回落默认主题） */
    static inline uint8_t ui_home_theme_normalize(int32_t theme)
    {
        if (theme < UI_HOME_THEME_MIN || theme > UI_HOME_THEME_MAX)
        {
            return UI_HOME_THEME_DEFAULT;
        }
        return (uint8_t)theme;
    }

#ifdef __cplusplus
}
#endif

#endif
