/**
 * @file ui_DarkGlassHome.h
 * @brief 主页「暗夜玻璃」主题组件（1:1 还原 layouts/dark-glass.html 的 428×142 布局）。
 *
 * 作为 ui_MainScreen 的子容器挂载，与经典翻页布局并存，通过显隐切换；
 * 所有 setter 内部均做空指针保护，容器隐藏或未创建时调用安全。
 */
#ifndef UI_DARK_GLASS_HOME_H
#define UI_DARK_GLASS_HOME_H

#include "ui_types.h"

#ifdef __cplusplus
extern "C"
{
#endif

    /** 在 parent 下创建暗夜玻璃布局（初始为隐藏状态） */
    void ui_DarkGlassHome_create(lv_obj_t *parent);
    void ui_DarkGlassHome_destroy(void);

    /** 显示 / 隐藏整个布局容器 */
    void ui_DarkGlassHome_set_visible(bool show);

    /** HH:MM 大数字 + :SS 琥珀秒（冒号常亮） */
    void ui_DarkGlassHome_set_time(const char *time_text);
    void ui_DarkGlassHome_set_date_week(const char *date, const char *week);

    /** 顶部状态栏数据（同时驱动右侧指标卡） */
    void ui_DarkGlassHome_set_work_mode(int32_t mode); /* 0=USB 1=BLE */
    void ui_DarkGlassHome_set_volume(uint8_t volume);
    void ui_DarkGlassHome_set_battery(uint8_t level);
    void ui_DarkGlassHome_set_wifi(bool enabled, bool connected);
    void ui_DarkGlassHome_set_recording(bool recording);

    /** 当前方案名 label（供 ui_KeyMappedSecondary 镜像刷新绑定） */
    lv_obj_t *ui_DarkGlassHome_profile_name_label(void);

    /** 按语言刷新静态文案与多语言动态文案（0=中文 1=English） */
    void ui_DarkGlassHome_apply_language(uint8_t lang);

#ifdef __cplusplus
}
#endif

#endif
