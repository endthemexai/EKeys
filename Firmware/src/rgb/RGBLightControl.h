/*
 * RGBLightControl.h
 *
 * RGB 灯效控制（FEATURE_DOC §9，阶段 06 任务 6.15）。
 *
 *   - RGBMode 枚举与 DeviceSettings.rgb_mode 同序
 *   - 单色模式使用 24 色调色板（rgb_single_color 为调色板索引）
 *   - 动画循环由 DisplayTask::run() tick 驱动（约 30ms 一帧）
 *   - 点击高亮经 ClickHighlight 写入 override，本类渲染时优先
 */

#ifndef EKEYS_RGB_RGB_LIGHT_CONTROL_H
#define EKEYS_RGB_RGB_LIGHT_CONTROL_H

#include <stdint.h>

#include <freertos/FreeRTOS.h>
#include <freertos/portmacro.h>

#include "config/DeviceSettings.h"

namespace ekeys
{

    enum RGBMode : uint8_t
    {
        RGB_NONE_MODE = 0,
        RGB_SINGLE_MODE = 1,
        RGB_RAINBOW_MODE = 2,
        RGB_RAINBOWWARE_MODE = 3,
        RGB_COLORCYCLE_MODE = 4,
        RGB_METER_MODE = 5,
        RGB_FIRE_MODE = 6,
        RGB_PULSE_MODE = 7,
        RGB_SOUND_MODE = 8,
    };

    /*
     * 动态灯效速度档位（DeviceSettings.rgb_speed）：
     * 0=慢（0.5x）1=中（1x，默认）2=快（2x）。
     * 只作用于时间驱动的动画（彩虹 / 彩浪 / 循环 / 火焰 / 脉冲），
     * 单色 / 电平 / 拾音等非时间驱动模式不受影响。
     */
    enum RGBSpeed : uint8_t
    {
        RGB_SPEED_SLOW = 0,
        RGB_SPEED_MEDIUM = 1,
        RGB_SPEED_FAST = 2,
    };

    /* 24 色调色板（FEATURE_DOC §9 单色模式索引） */
    struct RgbColor
    {
        uint8_t r, g, b;
    };

    constexpr RgbColor kPalette24[24] = {
        {255, 255, 255},
        {255, 0, 0},
        {255, 64, 0},
        {255, 128, 0},
        {255, 192, 0},
        {255, 255, 0},
        {192, 255, 0},
        {128, 255, 0},
        {64, 255, 0},
        {0, 255, 0},
        {0, 255, 64},
        {0, 255, 128},
        {0, 255, 192},
        {0, 255, 255},
        {0, 192, 255},
        {0, 128, 255},
        {0, 64, 255},
        {0, 0, 255},
        {64, 0, 255},
        {128, 0, 255},
        {192, 0, 255},
        {255, 0, 255},
        {255, 0, 192},
        {255, 0, 128},
    };

    class RGBLightControl
    {
    public:
        static RGBLightControl &instance();

        RGBLightControl(const RGBLightControl &) = delete;
        RGBLightControl &operator=(const RGBLightControl &) = delete;

        /* 设置变更时调用（SETTING_UPDATE / UI 反向同步后） */
        void applySettings(const DeviceSettings &snap);

        /* DisplayTask 周期驱动动画 */
        void tick(uint32_t elapsed_ms);

        /* 点击高亮 override（ClickHighlight 写入，tick 渲染时优先） */
        void setHighlight(uint8_t led, bool active);

        /* 拾音模式：DisplayTask 频谱链路喂入 16 频段能量（0~1） */
        void setAudioBands(const float *bands, uint8_t count);

        /* 当前是否为拾音模式（DisplayTask 据此决定是否接管 Mic） */
        bool wantsMic() const
        {
            return mode_ == RGB_SOUND_MODE;
        }

    private:
        RGBLightControl() = default;

        void renderFrame();
        RgbColor currentSingleColor() const;
        static uint8_t hueWheel(uint16_t hue);

        /* 清空全部点击高亮（切灯效模式时调用，避免旧高亮跨模式残留） */
        void clearHighlights();
        /* 高亮保持超时兜底：release 边沿丢失时强制熄灭，避免单颗灯被钉住 */
        void expireHighlights(uint32_t now_ms);

        RGBMode mode_ = RGB_NONE_MODE;
        uint8_t single_index_ = 0;
        uint8_t brightness_ = 25;
        uint32_t elapsed_ms_ = 0;
        /* 动画时间轴（已按速度档位缩放）：仅时间驱动灯效使用，
         * elapsed_ms_ 仍保留真实时间给 30ms 帧节流 */
        uint32_t anim_ms_ = 0;
        /* 速度档位对应的时间倍率（Q8 定点：128=0.5x 256=1x 512=2x） */
        uint16_t speed_q8_ = 256;
        /* 点击高亮 + 置高时刻（millis）。跨任务访问：MainTask 写（按键边沿）、
         * DisplayTask 读写（渲染 / 超时兜底），双双由 highlight_lock_ 保护。
         * 锁内只做几个字节的读写，禁止在锁内打日志。 */
        bool highlight_[11] = {false};
        uint32_t highlight_since_ms_[11] = {0};
        mutable portMUX_TYPE highlight_lock_ = portMUX_INITIALIZER_UNLOCKED;
        uint32_t last_render_ms_ = 0;
        uint8_t fire_seed_[11] = {0};
        /* 拾音模式：最近一帧 16 频段能量（0~1，AudioAnalyzer 已平滑） */
        float audio_bands_[16] = {0};
        /* NONE 模式下上帧渲染的高亮掩码（位 i = highlight_[i]）。
         * 11 颗 LED 需 11 位，必须 uint16_t（uint8_t 会截断 LED 8~10） */
        uint16_t last_none_mask_ = 0xFFFF;
    };

} // namespace ekeys

#endif // EKEYS_RGB_RGB_LIGHT_CONTROL_H
