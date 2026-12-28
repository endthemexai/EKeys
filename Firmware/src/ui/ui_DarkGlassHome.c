/**
 * @file ui_DarkGlassHome.c
 * @brief 主页「暗夜玻璃」主题组件实现（参考 docs/layout-preview/layouts/dark-glass.html）
 *
 * 布局（428×142，子对象坐标均相对父内容区，screen = 内容区原点 + 父边框/pad）：
 *   - 背景 #0D131E，顶部 2px 琥珀色强调条 #F59E0B；
 *   - 顶部状态条（本地 x 10~416, y 0~22 → 屏幕 x 11~417, y 1~23）：
 *       左：红色录音圆点（6×6）+ EKeys 品牌字（有录音时品牌字右移 13px 避让）；
 *       右：模式胶囊（USB/BLE）+ WiFi 文本 + VOL 文本 + 电池框/填充条 + 电量百分比；
 *       左右文本统一基线（box top y=3，Mont14/CKJ16 基线都落在 top+13）；
 *   - 左侧时钟卡（x=10, y=26, 196×106，圆角 12，边框 #283952）：
 *       HH:MM（Bebas48 白，内容宽度自适应）+ :SS（Bebas24 琥珀，冒号常亮）
 *       + 底部日期星期；:SS 基线通过 y=-5 与 HH:MM 对齐（Bebas24 base_line=5，Bebas48 base_line=10）；
 *   - 右侧信息区（x=214, y=26, 202×106，内容左右各缩进 2px）：
 *       当前方案标签 + 语言标签 → 方案名（琥珀）→ 分隔线 →
 *       三张指标卡（模式 / 音量 / 语音识别，64 宽 / 间隔 3）→ 底部提示 + 01 / 07。
 *
 * 字体说明：
 *   - BebasNeue 仅含 ASCII（0x20~0x7F），只用于纯 ASCII 时间数字；
 *   - 含中文的文本一律使用 ui_font_FontCKJGT16（已核对全部所需汉字字形均在字体内；
 *     注意 "·" U+00B7 不在字体内，日期与星期之间用空格分隔）。
 */
#include "ui_DarkGlassHome.h"
#include "ui_lang.h"

#include <stdio.h>
#include <string.h>

/* ---------- 色板（与 dark-glass.html CSS 变量一一对应） ---------- */
#define DG_BG_COLOR 0x0D131E
#define DG_BORDER_COLOR 0x223047
#define DG_ACCENT_COLOR 0xF59E0B
#define DG_TEXT_MAIN 0xEAF0FA
#define DG_TEXT_SB 0x8EA0BD
#define DG_BRAND_COLOR 0xD6E2F5
#define DG_CHIP_BG 0x1B273B
#define DG_CHIP_TEXT 0x9FB4D4
#define DG_REC_COLOR 0xEF4444
#define DG_BATT_GREEN 0x22C55E
#define DG_CARD_BG 0x162133
#define DG_CARD_BORDER 0x283952
#define DG_DATE_COLOR 0x93A6C4
#define DG_LABEL_DIM 0x6E82A3
#define DG_TAG_BORDER 0x2A3A54
#define DG_METRIC_BG 0x142032
#define DG_METRIC_BORDER 0x253650
#define DG_METRIC_VAL 0xDCE7F7
#define DG_HINT_COLOR 0x617697

/* ---------- 组件状态 ---------- */
static lv_obj_t *s_root = NULL;

/* 状态条 */
static lv_obj_t *s_rec_dot = NULL;
static lv_obj_t *s_brand_lbl = NULL;
static lv_obj_t *s_mode_chip = NULL;
static lv_obj_t *s_mode_chip_lbl = NULL;
static lv_obj_t *s_wifi_lbl = NULL;
static lv_obj_t *s_vol_lbl = NULL;
static lv_obj_t *s_batt_box = NULL;
static lv_obj_t *s_batt_fill = NULL;
static lv_obj_t *s_batt_pct_lbl = NULL;

/* 时钟卡 */
static lv_obj_t *s_hm_lbl = NULL;
static lv_obj_t *s_colon_lbl = NULL;
static lv_obj_t *s_sec_lbl = NULL;
static lv_obj_t *s_date_lbl = NULL;

/* 右侧信息区 */
static lv_obj_t *s_lbl_profile = NULL;
static lv_obj_t *s_lang_tag = NULL;
static lv_obj_t *s_lang_tag_lbl = NULL;
static lv_obj_t *s_profile_name_lbl = NULL;
static lv_obj_t *s_metric_keys[3] = {NULL, NULL, NULL}; /* 0=模式 1=音量 2=语音 */
static lv_obj_t *s_metric_vals[3] = {NULL, NULL, NULL};
static lv_obj_t *s_hint_lbl = NULL;

/* 缓存数据（语言切换 / 主题切换时重绘多语言文本用） */
static uint8_t s_lang = 0; /* 0=中文 1=English */
static int32_t s_work_mode = 0;
static uint8_t s_volume = 0;
static uint8_t s_battery = 100;
static bool s_wifi_enabled = false;
static bool s_wifi_connected = false;
static bool s_recording = false;
static char s_date[20] = "--";
static char s_week[16] = "";

/* ---------- 工具 ---------- */
static lv_obj_t *box_create(lv_obj_t *parent, lv_coord_t x, lv_coord_t y,
                            lv_coord_t w, lv_coord_t h)
{
    lv_obj_t *o = lv_obj_create(parent);
    lv_obj_remove_style_all(o);
    lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_pos(o, x, y);
    lv_obj_set_size(o, w, h);
    lv_obj_set_style_bg_opa(o, LV_OPA_TRANSP, 0);
    lv_obj_set_style_border_width(o, 0, 0);
    lv_obj_set_style_pad_all(o, 0, 0);
    lv_obj_set_style_radius(o, 0, 0);
    return o;
}

static lv_obj_t *label_create(lv_obj_t *parent, const lv_font_t *font, uint32_t color)
{
    lv_obj_t *lbl = lv_label_create(parent);
    lv_obj_clear_flag(lbl, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_style_text_font(lbl, font, 0);
    lv_obj_set_style_text_color(lbl, lv_color_hex(color), 0);
    lv_obj_set_style_text_opa(lbl, LV_OPA_COVER, 0);
    lv_label_set_text(lbl, "");
    return lbl;
}

static void copy_str(char *dst, size_t cap, const char *src)
{
    if (dst == NULL || cap == 0 || src == NULL)
    {
        return;
    }
    strncpy(dst, src, cap - 1);
    dst[cap - 1] = '\0';
}

/* ---------- 局部刷新 ---------- */

/* 状态条右侧链式左对齐：从右往左排，避免文本宽度变化互相挤压。
 * 所有文本统一 TOP 对齐到 y=3：Mont14/CKJ16 的 base_line 都是 3/6，
 * 即基线都落在 top+13，避免 MID 居中因行高不同产生 2px 基线错位。 */
static void statusbar_right_relayout(void)
{
    if (s_batt_pct_lbl == NULL)
    {
        return;
    }
    lv_obj_align(s_batt_pct_lbl, LV_ALIGN_TOP_RIGHT, 0, 3);
    /* 电池框 14×8：文本可见墨迹中心在 y=10.5，框顶 = 10.5 - 4 ≈ 7（相对 pct 标签顶 y=3 偏移 +4） */
    lv_obj_align_to(s_batt_box, s_batt_pct_lbl, LV_ALIGN_OUT_LEFT_TOP, -4, 4);
    lv_obj_align_to(s_vol_lbl, s_batt_box, LV_ALIGN_OUT_LEFT_TOP, -8, -4);
    lv_obj_align_to(s_wifi_lbl, s_vol_lbl, LV_ALIGN_OUT_LEFT_TOP, -8, 0);
    lv_obj_align_to(s_mode_chip, s_wifi_lbl, LV_ALIGN_OUT_LEFT_TOP, -8, 0);
}

static void clock_row_relayout(void)
{
    if (s_hm_lbl == NULL || s_colon_lbl == NULL || s_sec_lbl == NULL)
    {
        return;
    }
    /* Bebas48 基线在框底上方 10px，Bebas24 基线在框底上方 5px → y 偏移 -5 对齐基线。
     * 间距对齐 CSS：.clock-row gap 4px（HH:MM 与冒号），.colon margin-right 2px（冒号与秒）。 */
    lv_obj_align_to(s_colon_lbl, s_hm_lbl, LV_ALIGN_OUT_RIGHT_BOTTOM, 4, -5);
    lv_obj_align_to(s_sec_lbl, s_colon_lbl, LV_ALIGN_OUT_RIGHT_BOTTOM, 2, 0);
}

static void refresh_mode_texts(void)
{
    const bool ble = (s_work_mode == 1);
    if (s_mode_chip_lbl != NULL)
    {
        lv_label_set_text(s_mode_chip_lbl, ble ? "BLE" : "USB");
    }
    if (s_mode_chip != NULL && s_mode_chip_lbl != NULL)
    {
        /* 胶囊宽度跟随文本：文本宽 + 左右各 5px 内边距（对齐 CSS 10px 字号 + 5px padding） */
        lv_obj_update_layout(s_mode_chip_lbl);
        lv_obj_set_width(s_mode_chip, lv_obj_get_width(s_mode_chip_lbl) + 10);
        lv_obj_align(s_mode_chip_lbl, LV_ALIGN_CENTER, 0, 0);
    }
    if (s_metric_vals[0] != NULL)
    {
        lv_label_set_text(s_metric_vals[0], ble ? "BLE HID" : "USB HID");
    }
    statusbar_right_relayout();
}

static void refresh_wifi_text(void)
{
    if (s_wifi_lbl == NULL)
    {
        return;
    }
    if (!s_wifi_enabled)
    {
        lv_label_set_text(s_wifi_lbl, "WIFI --");
    }
    else if (s_wifi_connected)
    {
        lv_label_set_text(s_wifi_lbl, s_lang == 1 ? "WIFI ON" : "WIFI 连接");
    }
    else
    {
        /* 已开启未连接：沿用开启态标识，与状态栏图标配色区分语义 */
        lv_label_set_text(s_wifi_lbl, s_lang == 1 ? "WIFI ..." : "WIFI 连接");
    }
}

static void refresh_recording_text(void)
{
    if (s_metric_vals[2] == NULL)
    {
        return;
    }
    if (s_recording)
    {
        lv_label_set_text(s_metric_vals[2], s_lang == 1 ? "REC" : "录音中");
    }
    else
    {
        lv_label_set_text(s_metric_vals[2], s_lang == 1 ? "READY" : "就绪");
    }
}

static void refresh_date_text(void)
{
    if (s_date_lbl == NULL)
    {
        return;
    }
    char buf[40];
    if (s_week[0] != '\0')
    {
        /* 分隔用空格：中文字体不含 "·"（U+00B7）字形 */
        snprintf(buf, sizeof(buf), "%s %s", s_date, s_week);
    }
    else
    {
        snprintf(buf, sizeof(buf), "%s", s_date);
    }
    lv_label_set_text(s_date_lbl, buf);
}

/* ---------- 创建 / 销毁 ---------- */

void ui_DarkGlassHome_create(lv_obj_t *parent)
{
    if (parent == NULL)
    {
        return;
    }
    ui_DarkGlassHome_destroy();

    /* 全屏根容器：自带暗夜玻璃底色与 1px 细边框，不污染 ui_MainScreen 自身经典样式 */
    s_root = lv_obj_create(parent);
    lv_obj_remove_style_all(s_root);
    lv_obj_clear_flag(s_root, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_pos(s_root, 0, 0);
    lv_obj_set_size(s_root, LV_HOR_RES, LV_VER_RES);
    lv_obj_set_style_bg_color(s_root, lv_color_hex(DG_BG_COLOR), 0);
    lv_obj_set_style_bg_opa(s_root, LV_OPA_COVER, 0);
    lv_obj_set_style_border_color(s_root, lv_color_hex(DG_BORDER_COLOR), 0);
    lv_obj_set_style_border_width(s_root, 1, 0);
    lv_obj_set_style_radius(s_root, 0, 0);
    lv_obj_set_style_pad_all(s_root, 0, 0);
    lv_obj_add_flag(s_root, LV_OBJ_FLAG_HIDDEN); /* 初始隐藏，由 ui_MainScreen_set_theme 开启 */

    /* 顶部 2px 强调条（宽度取根容器内容宽，避免盖住 1px 右边框） */
    lv_obj_t *accent = box_create(s_root, 0, 0, LV_HOR_RES - 2, 2);
    lv_obj_set_style_bg_color(accent, lv_color_hex(DG_ACCENT_COLOR), 0);
    lv_obj_set_style_bg_opa(accent, LV_OPA_COVER, 0);

    /* ---------- 顶部状态条（本地 x=10, y=0, 406×22 → 屏幕 x 11~417, y 1~23） ---------- */
    lv_obj_t *sb = box_create(s_root, 10, 0, LV_HOR_RES - 22, 22);

    s_rec_dot = box_create(sb, 0, 8, 6, 6);
    lv_obj_set_style_radius(s_rec_dot, LV_RADIUS_CIRCLE, 0);
    lv_obj_set_style_bg_color(s_rec_dot, lv_color_hex(DG_REC_COLOR), 0);
    lv_obj_set_style_bg_opa(s_rec_dot, LV_OPA_COVER, 0);
    lv_obj_add_flag(s_rec_dot, LV_OBJ_FLAG_HIDDEN);

    s_brand_lbl = label_create(sb, &lv_font_montserrat_14, DG_BRAND_COLOR);
    lv_obj_set_style_text_letter_space(s_brand_lbl, 1, 0);
    lv_label_set_text(s_brand_lbl, "EKeys");
    lv_obj_align(s_brand_lbl, LV_ALIGN_TOP_LEFT, 0, 3);

    /* 右侧各项：先给初值，再一次性链式对齐 */
    s_mode_chip = box_create(sb, 300, 3, 36, 16);
    lv_obj_set_style_bg_color(s_mode_chip, lv_color_hex(DG_CHIP_BG), 0);
    lv_obj_set_style_bg_opa(s_mode_chip, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(s_mode_chip, 4, 0);
    s_mode_chip_lbl = label_create(s_mode_chip, &lv_font_montserrat_14, DG_CHIP_TEXT);
    lv_obj_align(s_mode_chip_lbl, LV_ALIGN_CENTER, 0, 0);

    s_wifi_lbl = label_create(sb, &ui_font_FontCKJGT16, DG_TEXT_SB);
    lv_obj_set_height(s_wifi_lbl, 19);

    s_vol_lbl = label_create(sb, &ui_font_FontCKJGT16, DG_TEXT_SB);
    lv_obj_set_height(s_vol_lbl, 19);

    s_batt_box = box_create(sb, 380, 7, 14, 8);
    lv_obj_set_style_bg_opa(s_batt_box, LV_OPA_TRANSP, 0);
    lv_obj_set_style_border_color(s_batt_box, lv_color_hex(0x7F93B2), 0);
    lv_obj_set_style_border_width(s_batt_box, 1, 0);
    lv_obj_set_style_radius(s_batt_box, 2, 0);
    lv_obj_set_style_pad_all(s_batt_box, 1, 0);

    s_batt_fill = box_create(s_batt_box, 0, 0, 8, 4);
    lv_obj_set_style_bg_color(s_batt_fill, lv_color_hex(DG_BATT_GREEN), 0);
    lv_obj_set_style_bg_opa(s_batt_fill, LV_OPA_COVER, 0);

    s_batt_pct_lbl = label_create(sb, &ui_font_FontCKJGT16, DG_TEXT_SB);
    lv_obj_set_height(s_batt_pct_lbl, 19);

    /* ---------- 左侧时钟卡（196×106） ---------- */
    lv_obj_t *card = box_create(s_root, 10, 26, 196, 106);
    lv_obj_set_style_bg_color(card, lv_color_hex(DG_CARD_BG), 0);
    lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
    lv_obj_set_style_border_color(card, lv_color_hex(DG_CARD_BORDER), 0);
    lv_obj_set_style_border_width(card, 1, 0);
    lv_obj_set_style_radius(card, 12, 0);
    lv_obj_set_style_clip_corner(card, true, 0);

    s_hm_lbl = label_create(card, &ui_font_BebasNeueFont48, DG_TEXT_MAIN);
    lv_obj_set_style_text_letter_space(s_hm_lbl, -1, 0);
    /* 不固定宽度：Bebas48 的 "HH:MM" 实际宽度 81px，写死 112 会让冒号/秒右移 31px 留出大空隙 */
    lv_label_set_long_mode(s_hm_lbl, LV_LABEL_LONG_CLIP);
    lv_label_set_text(s_hm_lbl, "00:00");
    lv_obj_set_pos(s_hm_lbl, 12, 10);

    s_colon_lbl = label_create(card, &ui_font_BebasNeueFont24, DG_ACCENT_COLOR);
    lv_label_set_text(s_colon_lbl, ":");

    s_sec_lbl = label_create(card, &ui_font_BebasNeueFont24, DG_ACCENT_COLOR);
    lv_label_set_text(s_sec_lbl, "00");
    clock_row_relayout();

    s_date_lbl = label_create(card, &ui_font_FontCKJGT16, DG_DATE_COLOR);
    lv_obj_set_size(s_date_lbl, 170, 18);
    lv_label_set_long_mode(s_date_lbl, LV_LABEL_LONG_CLIP);
    lv_obj_align(s_date_lbl, LV_ALIGN_BOTTOM_LEFT, 11, -8);
    refresh_date_text();

    /* ---------- 右侧信息区（x=214, y=26, 202×106；内容左右缩进 2px，与 HTML padding 0 2px 对齐） ---------- */
    lv_obj_t *info = box_create(s_root, 214, 26, 202, 106);

    s_lbl_profile = label_create(info, &ui_font_FontCKJGT16, DG_LABEL_DIM);
    lv_obj_set_size(s_lbl_profile, 152, 18);
    lv_label_set_long_mode(s_lbl_profile, LV_LABEL_LONG_CLIP);
    lv_obj_set_pos(s_lbl_profile, 2, 3);

    s_lang_tag = box_create(info, 0, 3, 44, 20);
    lv_obj_set_style_border_color(s_lang_tag, lv_color_hex(DG_TAG_BORDER), 0);
    lv_obj_set_style_border_width(s_lang_tag, 1, 0);
    lv_obj_set_style_radius(s_lang_tag, 4, 0);

    s_lang_tag_lbl = label_create(s_lang_tag, &ui_font_FontCKJGT16, DG_LABEL_DIM);
    lv_obj_align(s_lang_tag_lbl, LV_ALIGN_CENTER, 0, 0);

    s_profile_name_lbl = label_create(info, &ui_font_FontCKJGT16, DG_ACCENT_COLOR);
    lv_obj_set_size(s_profile_name_lbl, 198, 19);
    lv_label_set_long_mode(s_profile_name_lbl, LV_LABEL_LONG_CLIP);
    lv_obj_set_pos(s_profile_name_lbl, 2, 22);

    lv_obj_t *divider = box_create(info, 2, 42, 198, 1);
    lv_obj_set_style_bg_color(divider, lv_color_hex(DG_BORDER_COLOR), 0);
    lv_obj_set_style_bg_opa(divider, LV_OPA_COVER, 0);

    for (int i = 0; i < 3; ++i)
    {
        /* 内容区宽 198：3×64 + 2×3 = 198，保证 "USB HID"（59px）左右各留 ≥2px 内边距 */
        lv_obj_t *m = box_create(info, 2 + i * 67, 46, 64, 40);
        lv_obj_set_style_bg_color(m, lv_color_hex(DG_METRIC_BG), 0);
        lv_obj_set_style_bg_opa(m, LV_OPA_COVER, 0);
        lv_obj_set_style_border_color(m, lv_color_hex(DG_METRIC_BORDER), 0);
        lv_obj_set_style_border_width(m, 1, 0);
        lv_obj_set_style_radius(m, 6, 0);

        /* 标签与数值左对齐同 x=2（原数值 x=1 / 标签 x=5 会错开 4px），纵向 3px 上下留白均衡 */
        s_metric_keys[i] = label_create(m, &ui_font_FontCKJGT16, DG_LABEL_DIM);
        lv_obj_set_size(s_metric_keys[i], 58, 16);
        lv_label_set_long_mode(s_metric_keys[i], LV_LABEL_LONG_CLIP);
        lv_obj_set_pos(s_metric_keys[i], 2, 1);

        s_metric_vals[i] = label_create(m, &ui_font_FontCKJGT16, DG_METRIC_VAL);
        lv_obj_set_size(s_metric_vals[i], 60, 17);
        lv_label_set_long_mode(s_metric_vals[i], LV_LABEL_LONG_CLIP);
        lv_obj_set_pos(s_metric_vals[i], 2, 20);
    }

    s_hint_lbl = label_create(info, &ui_font_FontCKJGT16, DG_HINT_COLOR);
    lv_obj_set_size(s_hint_lbl, 150, 17);
    lv_label_set_long_mode(s_hint_lbl, LV_LABEL_LONG_CLIP);
    lv_obj_set_pos(s_hint_lbl, 2, 88);

    lv_obj_t *page_lbl = label_create(info, &lv_font_montserrat_14, DG_HINT_COLOR);
    lv_label_set_text(page_lbl, "01 / 07");
    /* y=88 与提示同顶：Mont14/CKJ16 基线均为 top+13，左右数值基线一致 */
    lv_obj_align(page_lbl, LV_ALIGN_TOP_RIGHT, -2, 88);

    /* 初始数据落位 */
    statusbar_right_relayout();
    s_lang = ui_lang_current();
    ui_DarkGlassHome_set_work_mode(0);
    ui_DarkGlassHome_set_volume(0);
    ui_DarkGlassHome_set_battery(100);
    ui_DarkGlassHome_set_wifi(false, false);
    ui_DarkGlassHome_set_recording(false);
    ui_DarkGlassHome_apply_language(s_lang);
}

void ui_DarkGlassHome_destroy(void)
{
    if (s_root != NULL)
    {
        lv_obj_del(s_root);
    }
    s_root = NULL;
    s_rec_dot = NULL;
    s_brand_lbl = NULL;
    s_mode_chip = NULL;
    s_mode_chip_lbl = NULL;
    s_wifi_lbl = NULL;
    s_vol_lbl = NULL;
    s_batt_box = NULL;
    s_batt_fill = NULL;
    s_batt_pct_lbl = NULL;
    s_hm_lbl = NULL;
    s_colon_lbl = NULL;
    s_sec_lbl = NULL;
    s_date_lbl = NULL;
    s_lbl_profile = NULL;
    s_lang_tag = NULL;
    s_lang_tag_lbl = NULL;
    s_profile_name_lbl = NULL;
    for (int i = 0; i < 3; ++i)
    {
        s_metric_keys[i] = NULL;
        s_metric_vals[i] = NULL;
    }
    s_hint_lbl = NULL;
}

/* ---------- 对外接口 ---------- */

void ui_DarkGlassHome_set_visible(bool show)
{
    if (s_root == NULL)
    {
        return;
    }
    if (show)
    {
        lv_obj_clear_flag(s_root, LV_OBJ_FLAG_HIDDEN);
    }
    else
    {
        lv_obj_add_flag(s_root, LV_OBJ_FLAG_HIDDEN);
    }
}

void ui_DarkGlassHome_set_time(const char *time_text)
{
    if (time_text == NULL || strlen(time_text) < 8 ||
        time_text[2] != ':' || time_text[5] != ':' ||
        s_hm_lbl == NULL || s_sec_lbl == NULL || s_colon_lbl == NULL)
    {
        return;
    }

    char hm[6];
    char ss[3];
    memcpy(hm, time_text, 5);
    hm[5] = '\0';
    memcpy(ss, time_text + 6, 2);
    ss[2] = '\0';

    lv_label_set_text(s_hm_lbl, hm);
    lv_label_set_text(s_sec_lbl, ss);
    clock_row_relayout();
}

void ui_DarkGlassHome_set_date_week(const char *date, const char *week)
{
    if (date != NULL && date[0] != '\0')
    {
        copy_str(s_date, sizeof(s_date), date);
    }
    if (week != NULL && week[0] != '\0')
    {
        copy_str(s_week, sizeof(s_week), week);
    }
    refresh_date_text();
}

void ui_DarkGlassHome_set_work_mode(int32_t mode)
{
    s_work_mode = (mode == 1) ? 1 : 0;
    refresh_mode_texts();
}

void ui_DarkGlassHome_set_volume(uint8_t volume)
{
    if (volume > 100)
    {
        volume = 100;
    }
    s_volume = volume;
    if (s_vol_lbl != NULL)
    {
        char buf[16];
        snprintf(buf, sizeof(buf), "VOL %u", (unsigned)s_volume);
        lv_label_set_text(s_vol_lbl, buf);
    }
    if (s_metric_vals[1] != NULL)
    {
        char buf[12];
        snprintf(buf, sizeof(buf), "%u%%", (unsigned)s_volume);
        lv_label_set_text(s_metric_vals[1], buf);
    }
    statusbar_right_relayout();
}

void ui_DarkGlassHome_set_battery(uint8_t level)
{
    if (level > 100)
    {
        level = 100;
    }
    s_battery = level;
    if (s_batt_fill != NULL)
    {
        /* 电池框内容区宽 10px（14 - 2 边框 - 2 pad），高 4px */
        const int32_t fill_w = ((int32_t)level * 10 + 50) / 100;
        lv_obj_set_size(s_batt_fill, fill_w, 4);
        lv_obj_set_style_bg_color(s_batt_fill,
                                  lv_color_hex(level < 20 ? DG_REC_COLOR : DG_BATT_GREEN), 0);
    }
    if (s_batt_pct_lbl != NULL)
    {
        char buf[12];
        snprintf(buf, sizeof(buf), "%u%%", (unsigned)s_battery);
        lv_label_set_text(s_batt_pct_lbl, buf);
    }
    statusbar_right_relayout();
}

void ui_DarkGlassHome_set_wifi(bool enabled, bool connected)
{
    s_wifi_enabled = enabled;
    s_wifi_connected = connected;
    refresh_wifi_text();
    statusbar_right_relayout();
}

void ui_DarkGlassHome_set_recording(bool recording)
{
    s_recording = recording;
    if (s_rec_dot != NULL)
    {
        if (recording)
        {
            lv_obj_clear_flag(s_rec_dot, LV_OBJ_FLAG_HIDDEN);
        }
        else
        {
            lv_obj_add_flag(s_rec_dot, LV_OBJ_FLAG_HIDDEN);
        }
    }
    /* 与 CSS .sb-left gap 7px 一致：红点 6px + 7px 间距 → 录音时品牌字右移 13px */
    if (s_brand_lbl != NULL)
    {
        lv_obj_align(s_brand_lbl, LV_ALIGN_TOP_LEFT, recording ? 13 : 0, 3);
    }
    refresh_recording_text();
}

lv_obj_t *ui_DarkGlassHome_profile_name_label(void)
{
    return s_profile_name_lbl;
}

void ui_DarkGlassHome_apply_language(uint8_t lang)
{
    s_lang = (lang == 1) ? 1 : 0;
    if (s_root == NULL)
    {
        return;
    }

    const bool en = (s_lang == 1);
    const lv_font_t *body_font = en ? &lv_font_montserrat_14 : &ui_font_FontCKJGT16;

    if (s_lbl_profile != NULL)
    {
        lv_label_set_text(s_lbl_profile, en ? "ACTIVE PROFILE" : "当前方案");
        lv_obj_set_style_text_font(s_lbl_profile, body_font, 0);
    }
    if (s_lang_tag_lbl != NULL && s_lang_tag != NULL)
    {
        lv_label_set_text(s_lang_tag_lbl, en ? "EN" : "中文");
        lv_obj_set_style_text_font(s_lang_tag_lbl, body_font, 0);
        /* 标签宽度跟随文本：文本宽 + 左右各 5px 内边距 + 2px 边框（与 CSS padding 2px 5px 对齐） */
        lv_obj_update_layout(s_lang_tag_lbl);
        lv_obj_set_width(s_lang_tag, lv_obj_get_width(s_lang_tag_lbl) + 12);
        lv_obj_align(s_lang_tag, LV_ALIGN_TOP_RIGHT, -2, 3);
        lv_obj_align(s_lang_tag_lbl, LV_ALIGN_CENTER, 0, 0);
    }

    static const char *const kKeysZh[3] = {"模式", "音量", "语音"};
    static const char *const kKeysEn[3] = {"MODE", "VOL", "ASR"};
    for (int i = 0; i < 3; ++i)
    {
        if (s_metric_keys[i] == NULL)
        {
            continue;
        }
        lv_label_set_text(s_metric_keys[i], en ? kKeysEn[i] : kKeysZh[i]);
        lv_obj_set_style_text_font(s_metric_keys[i], body_font, 0);
    }

    if (s_hint_lbl != NULL)
    {
        lv_label_set_text(s_hint_lbl, en ? "Rotate to browse" : "旋钮切换页面");
        lv_obj_set_style_text_font(s_hint_lbl, body_font, 0);
    }

    /* 英文状态条/日期为纯 ASCII，改用 14 号拉丁字体，高度更贴近设计稿 11/12px；
     * Mont14 与 CKJ16 的基线都在 box top+13，切换字体不会破坏已统一的对齐。 */
    if (s_wifi_lbl != NULL)
    {
        lv_obj_set_style_text_font(s_wifi_lbl, body_font, 0);
    }
    if (s_vol_lbl != NULL)
    {
        lv_obj_set_style_text_font(s_vol_lbl, body_font, 0);
    }
    if (s_batt_pct_lbl != NULL)
    {
        lv_obj_set_style_text_font(s_batt_pct_lbl, body_font, 0);
    }
    if (s_date_lbl != NULL)
    {
        lv_obj_set_style_text_font(s_date_lbl, body_font, 0);
    }

    refresh_wifi_text();
    refresh_recording_text();
    statusbar_right_relayout();
}
