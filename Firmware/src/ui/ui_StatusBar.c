#include "ui_StatusBar.h"
#include "ui_MainScreen.h"
#include "ui_home_theme.h"
#include "ui_DarkGlassHome.h"

// 状态栏对象
static lv_obj_t *status_bar = NULL;

// 状态栏组件（经典模式位于屏幕底部一行，从左到右：工作模式 → WiFi → 音量 → 电量）
static lv_obj_t *workmode_icon = NULL;
static lv_obj_t *volume_icon = NULL;
static lv_obj_t *wifi_icon = NULL;
static lv_obj_t *battery_icon = NULL;

/* 缓存最近一次状态：主题切换时同步刷新暗夜玻璃顶栏/指标卡（本工程语音识别已移除） */
static uint8_t s_sb_theme = UI_HOME_THEME_DEFAULT;
static int s_sb_work_mode = 0;
static uint8_t s_sb_volume = 0;
static uint8_t s_sb_battery = 100;
static bool s_sb_wifi_enabled = false;
static bool s_sb_wifi_connected = false;

/*
 * 底部一行图标布局约定：
 *   - 以第一个图标（工作模式）为唯一基准，固定绝对坐标；
 *   - 其余图标一律 lv_obj_align_to 排到前一个图标的右侧居中
 *     （OUT_RIGHT_MID），x 由前一图标宽度 + 间隔相对计算，
 *     y 由 MID 对齐自动保持一致；
 *   - 图标统一 montserrat_24 字号，视觉大小一致。
 * 注意 status_bar 有 pad_all(5)，基准坐标按内容区写，实际渲染 = 设定值 + 5。
 *
 * 2026 语音功能移除：原"录音红点"（12x12，位于最左且是整行的布局基准）
 * 一并删除。为不改变其余图标的既有位置，这里保留它在布局上的占位尺寸
 * （STATUS_BAR_RECORD_DOT_SIZE），首个图标起始 x 与垂直居中按该尺寸计算。
 */
#define STATUS_BAR_FIRST_ICON_X 6
#define STATUS_BAR_FIRST_ICON_Y 109
#define STATUS_BAR_ICON_GAP 6
/* 已删除的录音红点原尺寸：仅用于保持首图标位置不变 */
#define STATUS_BAR_RECORD_DOT_SIZE 12

void ui_StatusBar_init(void)
{
    // 只在主屏幕存在时才创建状态栏
    if (ui_MainScreen == NULL)
    {
        return;
    }

    // 图标统一字号样式
    static lv_style_t icon_style;
    lv_style_init(&icon_style);
    lv_style_set_text_font(&icon_style, &lv_font_montserrat_24);

    // 在顶层创建状态栏
    /// status_bar = lv_obj_create(lv_layer_top());
    status_bar = lv_obj_create(ui_MainScreen);
    lv_obj_remove_style_all(status_bar); // 移除默认样式
    lv_obj_set_size(status_bar, LV_HOR_RES, LV_VER_RES);
    lv_obj_align(status_bar, LV_ALIGN_TOP_LEFT, 0, 0);
    lv_obj_clear_flag(status_bar, LV_OBJ_FLAG_SCROLLABLE);

    // 设置半透明背景
    static lv_style_t style;
    lv_style_init(&style);
    // lv_style_set_bg_opa(&style, LV_OPA_50);
    lv_style_set_bg_color(&style, lv_color_hex(0x000000));
    lv_style_set_pad_all(&style, 5);
    lv_style_set_text_color(&style, lv_color_white());
    lv_obj_add_style(status_bar, &style, 0);

    // 基准图标：工作模式（有线 USB / 蓝牙），固定绝对坐标
    workmode_icon = lv_label_create(status_bar);
    lv_label_set_text(workmode_icon, LV_SYMBOL_USB);
    lv_obj_add_style(workmode_icon, &icon_style, 0);
    lv_obj_set_style_text_color(workmode_icon, lv_color_hex(0x808080), 0);

    // WiFi 图标
    wifi_icon = lv_label_create(status_bar);
    lv_label_set_text(wifi_icon, LV_SYMBOL_WIFI);
    lv_obj_add_style(wifi_icon, &icon_style, 0);
    lv_obj_set_style_text_color(wifi_icon, lv_color_hex(0x808080), 0);

    // 音量图标
    volume_icon = lv_label_create(status_bar);
    lv_label_set_text(volume_icon, LV_SYMBOL_VOLUME_MAX);
    lv_obj_add_style(volume_icon, &icon_style, 0);
    lv_obj_set_style_text_color(volume_icon, lv_color_hex(0x808080), 0);

    // 电量图标
    battery_icon = lv_label_create(status_bar);
    lv_label_set_text(battery_icon, LV_SYMBOL_BATTERY_FULL);
    lv_obj_add_style(battery_icon, &icon_style, 0);
    lv_obj_set_style_text_color(battery_icon, lv_color_hex(0x808080), 0);

    // 相对布局：先落定基准图标的坐标/尺寸，再依次把后续图标排到前一个右侧
    lv_obj_update_layout(workmode_icon);
    lv_obj_align(workmode_icon, LV_ALIGN_TOP_LEFT,
                 STATUS_BAR_FIRST_ICON_X + STATUS_BAR_RECORD_DOT_SIZE + STATUS_BAR_ICON_GAP,
                 STATUS_BAR_FIRST_ICON_Y +
                     (STATUS_BAR_RECORD_DOT_SIZE - lv_obj_get_height(workmode_icon)) / 2);
    lv_obj_align_to(wifi_icon, workmode_icon, LV_ALIGN_OUT_RIGHT_MID, STATUS_BAR_ICON_GAP, 0);
    lv_obj_align_to(volume_icon, wifi_icon, LV_ALIGN_OUT_RIGHT_MID, STATUS_BAR_ICON_GAP, 0);
    lv_obj_align_to(battery_icon, volume_icon, LV_ALIGN_OUT_RIGHT_MID, STATUS_BAR_ICON_GAP, 0);

    /* 按当前主页主题应用图标显隐与暗夜玻璃顶栏数据 */
    ui_StatusBar_set_theme(s_sb_theme);
}

/*
 * 工作模式图标更新（由 DisplayTask 推送）：
 *   有线 → USB，蓝牙 → BT
 *   未知 mode 落入 default，不改变图标
 */
void status_bar_set_working_mode(int mode)
{
    s_sb_work_mode = mode;
    ui_DarkGlassHome_set_work_mode(mode);

    if (workmode_icon == NULL)
    {
        return;
    }
    switch (mode)
    {
    case WIRED_KEYBOARD_MODE:
        lv_label_set_text(workmode_icon, LV_SYMBOL_USB);
        lv_obj_set_style_text_color(workmode_icon, lv_color_hex(0xFFFFFF), 0);
        break;
    case BLUETOOTH_KEYBOARD_MODE:
        lv_label_set_text(workmode_icon, LV_SYMBOL_BLUETOOTH);
        break;
    default:
        break;
    }
}

// 在status_bar.c中实现
void ui_StatusBar_show(bool show)
{
    if (status_bar == NULL)
        return;

    if (show)
    {
        lv_obj_clear_flag(status_bar, LV_OBJ_FLAG_HIDDEN);
    }
    else
    {
        lv_obj_add_flag(status_bar, LV_OBJ_FLAG_HIDDEN);
    }
}

/*
 * 状态栏 WiFi 图标更新：
 *   enabled=false → 图标灰（未开启 WiFi）
 *   enabled=true & !connected → 图标橙（正在连接）
 *   enabled=true & connected → 图标白（已连接）
 */
void status_bar_set_wifi_status(bool enabled, bool connected, int rssi)
{
    (void)rssi; // RSSI 仅用于将来扩展图标当前状态档位
    s_sb_wifi_enabled = enabled;
    s_sb_wifi_connected = connected;
    ui_DarkGlassHome_set_wifi(enabled, connected);

    if (wifi_icon == NULL)
    {
        return;
    }
    if (!enabled)
    {
        lv_label_set_text(wifi_icon, LV_SYMBOL_WIFI);
        lv_obj_set_style_text_color(wifi_icon, lv_color_hex(0x808080), 0);
    }
    else if (connected)
    {
        lv_label_set_text(wifi_icon, LV_SYMBOL_WIFI);
        lv_obj_set_style_text_color(wifi_icon, lv_color_hex(0xFFFFFF), 0);
    }
    else
    {
        lv_label_set_text(wifi_icon, LV_SYMBOL_WIFI);
        lv_obj_set_style_text_color(wifi_icon, lv_color_hex(0xF59E0B), 0);
    }
}

// 更新电池电量
void status_bar_set_battery_level(uint8_t level)
{
    s_sb_battery = level;
    ui_DarkGlassHome_set_battery(level);
    if (battery_icon == NULL)
    {
        return;
    }
    if (level > 80)
    {
        lv_label_set_text(battery_icon, LV_SYMBOL_BATTERY_FULL);
    }
    else if (level > 50)
    {
        lv_label_set_text(battery_icon, LV_SYMBOL_BATTERY_3);
    }
    else if (level > 20)
    {
        lv_label_set_text(battery_icon, LV_SYMBOL_BATTERY_2);
    }
    else if (level > 5)
    {
        lv_label_set_text(battery_icon, LV_SYMBOL_BATTERY_1);
    }
    else
    {
        lv_label_set_text(battery_icon, LV_SYMBOL_BATTERY_EMPTY);
    }

    // 可以添加颜色变化
    if (level < 20)
    {
        lv_obj_set_style_text_color(battery_icon, lv_color_hex(0xFF0000), 0);
    }
    else
    {
        // 非低电量：白色
        lv_obj_set_style_text_color(battery_icon, lv_color_hex(0xFFFFFF), 0);
    }
}

void ui_StatusBar_set_theme(int32_t theme)
{
    s_sb_theme = ui_home_theme_normalize(theme);
    const bool classic = (s_sb_theme == UI_HOME_THEME_CLASSIC);

    lv_obj_t *icons[] = {workmode_icon, wifi_icon, volume_icon, battery_icon};
    for (unsigned i = 0; i < sizeof(icons) / sizeof(icons[0]); ++i)
    {
        if (icons[i] == NULL)
        {
            continue;
        }
        if (classic)
        {
            lv_obj_clear_flag(icons[i], LV_OBJ_FLAG_HIDDEN);
        }
        else
        {
            lv_obj_add_flag(icons[i], LV_OBJ_FLAG_HIDDEN);
        }
    }

    /* 确保顶栏组件与缓存数据一致（首次创建或主题切换时兜底同步） */
    ui_DarkGlassHome_set_work_mode(s_sb_work_mode);
    ui_DarkGlassHome_set_volume(s_sb_volume);
    ui_DarkGlassHome_set_battery(s_sb_battery);
    ui_DarkGlassHome_set_wifi(s_sb_wifi_enabled, s_sb_wifi_connected);
    ui_DarkGlassHome_set_recording(false);
}

// 更新音量状态
void status_bar_set_volume(uint8_t volume)
{
    s_sb_volume = volume;
    ui_DarkGlassHome_set_volume(volume);
    if (volume_icon == NULL)
    {
        return;
    }
    if (volume == 0)
    {
        lv_label_set_text(volume_icon, LV_SYMBOL_MUTE);
        lv_obj_set_style_text_color(volume_icon, lv_color_hex(0x808080), 0);
    }
    else if (volume < 66)
    {
        lv_label_set_text(volume_icon, LV_SYMBOL_VOLUME_MID);
        lv_obj_set_style_text_color(volume_icon, lv_color_hex(0xFFFFFF), 0);
    }
    else
    {
        lv_label_set_text(volume_icon, LV_SYMBOL_VOLUME_MAX);
        lv_obj_set_style_text_color(volume_icon, lv_color_hex(0xFFFFFF), 0);
    }
}
