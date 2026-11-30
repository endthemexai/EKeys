/*
 * RGBLightControl.cpp
 *
 * 见 RGBLightControl.h。
 */

#include "RGBLightControl.h"

#include <Arduino.h>

#include "rgb/RGBDriver.h"

#include "audio/AudioAnalyzer.h"
#include "logging/LogManager.h"

namespace ekeys
{

    namespace
    {

        constexpr uint32_t kFrameIntervalMs = 30;

        /* 点击高亮兜底：单颗高亮最长保持时间（ms）。
         * 正常路径靠按键 release 边沿清除；这里只兜"边沿丢失"的情况
         * （如按住期间切 Profile / 配置变化导致 release 分支判定不一致），
         * 避免单颗灯被调色板色永久钉住 —— 在循环/单色等
         * 整条灯同色的灯效里会被看成"某颗灯颜色不一致"。
         * 取值远大于正常按键时长，不影响长按手感。 */
        constexpr uint32_t kHighlightMaxHoldMs = 10000;

        /* 拾音模式：静噪门限 0.04，
         * 避免长时峰值归一化把室内底噪放大成灯光微闪。
         * 起跳/回落平滑已下沉到 AudioAnalyzer。 */
        constexpr float kSoundNoiseGate = 0.04f;
        /* 拾音模式 gamma（≈sRGB 感知曲线）：低电平提亮
         * （0.2→0.35、0.5→0.64），弱声音的亮度变化在人眼里更连续 */
        constexpr float kSoundGamma = 0.65f;
        /* 拾音模式：静默时的最低亮度比例（保持模式可见） */
        constexpr float kSoundIdleFloor = 0.12f;

        /* 0~255 色相 → RGB（简化色环，256 步一循环） */
        void hueToRgb(uint8_t hue, uint8_t &r, uint8_t &g, uint8_t &b)
        {
            const uint8_t sector = hue / 43; // 0~5
            const uint8_t frac = (hue % 43) * 6;
            switch (sector)
            {
            case 0:
                r = 255;
                g = frac;
                b = 0;
                break;
            case 1:
                r = 255 - frac;
                g = 255;
                b = 0;
                break;
            case 2:
                r = 0;
                g = 255;
                b = frac;
                break;
            case 3:
                r = 0;
                g = 255 - frac;
                b = 255;
                break;
            case 4:
                r = frac;
                g = 0;
                b = 255;
                break;
            default:
                r = 255;
                g = 0;
                b = 255 - frac;
                break;
            }
        }

    } // namespace

    RGBLightControl &RGBLightControl::instance()
    {
        static RGBLightControl inst;
        return inst;
    }

    void RGBLightControl::applySettings(const DeviceSettings &snap)
    {
        /* 旧配置里已移除的矩阵/渐变模式回落到拾音，避免落在无渲染分支上 */
        const uint8_t raw_mode = (snap.rgb_mode > RGB_SOUND_MODE) ? RGB_SOUND_MODE
                                                                 : snap.rgb_mode;
        const RGBMode new_mode = static_cast<RGBMode>(raw_mode);
        const bool mode_changed = (new_mode != mode_);
        mode_ = new_mode;
        single_index_ = snap.rgb_single_color % 24;
        brightness_ = (snap.rgb_brightness > 100) ? 100 : snap.rgb_brightness;
        /*
         * 速度档位 → 动画时间倍率（Q8 定点，避免每帧浮点乘法）：
         * 慢 0.5x / 中 1x / 快 2x。越界值按"中"处理，与配置文件加载口径一致。
         */
        switch (snap.rgb_speed)
        {
        case RGB_SPEED_SLOW:
            speed_q8_ = 128;
            break;
        case RGB_SPEED_FAST:
            speed_q8_ = 512;
            break;
        default:
            speed_q8_ = 256;
            break;
        }

        RGBDriver::instance().begin();
        RGBDriver::instance().SetBrightness(brightness_);
        if (mode_changed)
        {
            /* 清空最近一帧频段：audio_bands_ 在离开拾音后会保留最后一帧值，
             * 不清会让重新进入拾音模式的首帧用陈旧数据闪一下
             * （尤其上一段会话最后是满电平） */
            for (uint8_t i = 0; i < 16; ++i)
            {
                audio_bands_[i] = 0.0f;
            }
            /* 点击高亮同样要清：高亮 override 优先于灯效渲染，残留会让
             * 某颗灯在新模式下一直显示旧调色板色（与原音频状态同理） */
            clearHighlights();
        }
        if (mode_changed && mode_ == RGB_NONE_MODE)
        {
            /* 强制 NONE 分支首帧重绘，避免切回后高亮掩码恰好相同被跳过 */
            last_none_mask_ = 0xFFFF;
            RGBDriver::instance().clearAll();
            RGBDriver::instance().show();
        }
    }

    RgbColor RGBLightControl::currentSingleColor() const
    {
        return kPalette24[single_index_];
    }

    void RGBLightControl::setHighlight(uint8_t led, bool active)
    {
        if (led < 11)
        {
            const uint32_t now = static_cast<uint32_t>(millis());
            taskENTER_CRITICAL(&highlight_lock_);
            if (active && !highlight_[led])
            {
                /* 只在"抬起→按下"的边沿重新计时，重复 press 不刷新保持时间，
                 * 保证卡住的边沿一定能被超时兜底收掉 */
                highlight_since_ms_[led] = now;
            }
            highlight_[led] = active;
            taskEXIT_CRITICAL(&highlight_lock_);
        }
    }

    void RGBLightControl::clearHighlights()
    {
        taskENTER_CRITICAL(&highlight_lock_);
        for (uint8_t i = 0; i < 11; ++i)
        {
            highlight_[i] = false;
            highlight_since_ms_[i] = 0;
        }
        taskEXIT_CRITICAL(&highlight_lock_);
    }

    void RGBLightControl::expireHighlights(uint32_t now_ms)
    {
        uint16_t expired = 0;
        taskENTER_CRITICAL(&highlight_lock_);
        for (uint8_t i = 0; i < 11; ++i)
        {
            if (highlight_[i] &&
                (now_ms - highlight_since_ms_[i]) >= kHighlightMaxHoldMs)
            {
                highlight_[i] = false;
                expired |= static_cast<uint16_t>(1u << i);
            }
        }
        taskEXIT_CRITICAL(&highlight_lock_);
        if (expired != 0)
        {
            /* 正常按键不会走到这里：出现即说明 release 边沿丢失
             * （配置/Profile 变更、扫描边沿异常），便于上机定位 */
            LOG_WARNING("RGB", "click highlight expired (%ums): mask=0x%03X",
                        static_cast<unsigned>(kHighlightMaxHoldMs),
                        static_cast<unsigned>(expired));
        }
    }

    void RGBLightControl::setAudioBands(const float *bands, uint8_t count)
    {
        if (bands == nullptr || count == 0)
        {
            return;
        }
        if (count > 16)
        {
            count = 16;
        }
        for (uint8_t i = 0; i < count; ++i)
        {
            audio_bands_[i] = bands[i];
        }
    }

    uint8_t RGBLightControl::hueWheel(uint16_t hue)
    {
        return static_cast<uint8_t>(hue & 0xFF);
    }

    void RGBLightControl::renderFrame()
    {
        RGBDriver &led = RGBDriver::instance();
        const RgbColor c = currentSingleColor();

        /*
         * 关灯模式下仍渲染点击高亮（FEATURE_DOC §9：RGB_CLICK_MODE 独立于
         * rgb_mode）：高亮键点亮调色板色、其余键熄灭；掩码无变化时跳过重发。
         */
        if (mode_ == RGB_NONE_MODE)
        {
            /* 11 颗 LED 需 11 位掩码，必须用 uint16_t（uint8_t 会把
             * LED 8~10 的位截断为 0，导致键 9~11 高亮失效） */
            uint16_t mask = 0;
            for (uint8_t i = 0; i < RGBDriver::kLedCount; ++i)
            {
                if (highlight_[i])
                {
                    mask |= static_cast<uint16_t>(1u << i);
                }
            }
            if (mask == last_none_mask_)
            {
                return;
            }
            last_none_mask_ = mask;
            for (uint8_t i = 0; i < RGBDriver::kLedCount; ++i)
            {
                if (mask & (1u << i))
                {
                    led.setPixel(i, c.r, c.g, c.b);
                }
                else
                {
                    led.setPixel(i, 0, 0, 0);
                }
            }
            led.show();
            return;
        }

        switch (mode_)
        {
        case RGB_SINGLE_MODE:
        {
            led.setAll(c.r, c.g, c.b);
            break;
        }

        case RGB_RAINBOW_MODE:
        case RGB_RAINBOWWARE_MODE:
        {
            for (uint8_t i = 0; i < RGBDriver::kLedCount; ++i)
            {
                uint8_t r, g, b;
                hueToRgb(hueWheel(anim_ms_ / 8 + i * 23), r, g, b);
                if (mode_ == RGB_RAINBOWWARE_MODE)
                {
                    /* 波形亮度：沿灯带传播的正弦（中速约 5s 一周） */
                    const float wave = 0.55f + 0.45f *
                                                   sinf((anim_ms_ * 0.00125f) + i * 0.6f);
                    r = static_cast<uint8_t>(r * wave);
                    g = static_cast<uint8_t>(g * wave);
                    b = static_cast<uint8_t>(b * wave);
                }
                led.setPixel(i, r, g, b);
            }
            break;
        }

        case RGB_COLORCYCLE_MODE:
        {
            uint8_t r, g, b;
            hueToRgb(hueWheel(anim_ms_ / 8), r, g, b);
            led.setAll(r, g, b);
            break;
        }

        case RGB_METER_MODE:
        {
            /* 亮度条：绿→红渐变点亮前 N 颗（保留模式） */
            const uint8_t lit = static_cast<uint8_t>(
                (static_cast<uint32_t>(brightness_) * RGBDriver::kLedCount) / 100);
            for (uint8_t i = 0; i < RGBDriver::kLedCount; ++i)
            {
                if (i < lit)
                {
                    const uint8_t level = static_cast<uint8_t>(255 * (i + 1) / RGBDriver::kLedCount);
                    led.setPixel(i, level, 255 - level, 0);
                }
                else
                {
                    led.setPixel(i, 0, 0, 0);
                }
            }
            break;
        }

        case RGB_FIRE_MODE:
        {
            /* 每 ~120ms 才允许每颗灯重洗一次 flicker seed（中速），
             * 比之前每帧 30ms 抖动更接近真实火焰"舔动"的节奏 */
            const uint8_t fire_tick = static_cast<uint8_t>(anim_ms_ >> 7);
            for (uint8_t i = 0; i < RGBDriver::kLedCount; ++i)
            {
                if (static_cast<uint8_t>(fire_tick + i * 17 + fire_seed_[i] / 16) % 4 == 0)
                {
                    fire_seed_[i] = static_cast<uint8_t>(random(256));
                }
                const uint8_t flicker = 120 + fire_seed_[i] / 3;
                led.setPixel(i, flicker, static_cast<uint8_t>(flicker * 0.35f), 0);
            }
            break;
        }

        case RGB_PULSE_MODE:
        {
            const float breath = 0.5f - 0.5f * cosf(anim_ms_ * 0.006f); // 中速 ~1s 呼吸
            led.setAll(static_cast<uint8_t>(c.r * breath),
                       static_cast<uint8_t>(c.g * breath),
                       static_cast<uint8_t>(c.b * breath));
            break;
        }

        case RGB_SOUND_MODE:
        {
            /*
             * 拾音：16 频段能量 → 11 灯（按段覆盖范围取峰值）。
             * 快速起跳、慢速回落形成"峰值下落"效果；色相沿灯带铺开。
             */
            for (uint8_t i = 0; i < RGBDriver::kLedCount; ++i)
            {
                const uint8_t start = static_cast<uint8_t>(
                    i * AudioAnalyzer::kBandCount / RGBDriver::kLedCount);
                const uint8_t stop = static_cast<uint8_t>(
                    (i + 1) * AudioAnalyzer::kBandCount / RGBDriver::kLedCount);
                /* 注意：这里不能用 `float target = 0.0f;` 归零起步。
                 * xtensa-esp32s3-elf-g++ 8.4.0 在 -Os 下会对"浮点局部变量
                 * 用字面量常量初始化"生成非法 insn（postreload:
                 * movsf_internal 直接吃常量池符号），报
                 * "insn does not satisfy its constraints" 的 ICE。
                 * 改为从段内首个频段起步（kBandCount > kLedCount 保证
                 * start < stop，段必非空），行为等价且避开该编译器缺陷。 */
                float target = audio_bands_[start];
                for (uint8_t b = start + 1; b < stop; ++b)
                {
                    if (audio_bands_[b] > target)
                    {
                        target = audio_bands_[b];
                    }
                }
                /* 静噪门限：底噪不驱动灯光 */
                if (target < kSoundNoiseGate)
                {
                    target = 0.0f;
                }

                /* A2：起跳/回落平滑已下沉到 AudioAnalyzer，
                 * 这里直接使用平滑后的频段能量 */
                const float level = target;

                uint8_t r, g, b;
                hueToRgb(hueWheel(i * 256 / RGBDriver::kLedCount), r, g, b);
                /* 先 gamma 提亮低电平、再保底亮度：静音时仍是 0.12 底亮 */
                const float bright = powf(level, kSoundGamma);
                const float scale = (bright > kSoundIdleFloor) ? bright
                                                               : kSoundIdleFloor;
                led.setPixel(i,
                             static_cast<uint8_t>(r * scale),
                             static_cast<uint8_t>(g * scale),
                             static_cast<uint8_t>(b * scale));
            }
            break;
        }
        }

        /* 点击高亮 override（FEATURE_DOC §9 RGB_CLICK_MODE） */
        for (uint8_t i = 0; i < RGBDriver::kLedCount; ++i)
        {
            if (highlight_[i])
            {
                led.setPixel(i, c.r, c.g, c.b);
            }
        }

        led.show();
    }

    void RGBLightControl::tick(uint32_t elapsed_ms)
    {
        /* NONE 模式不早退：点击高亮（RGB_CLICK_MODE）仍需按帧渲染 */
        elapsed_ms_ += elapsed_ms;
        const uint32_t frame_delta = elapsed_ms_ - last_render_ms_;
        if (frame_delta < kFrameIntervalMs)
        {
            return;
        }
        last_render_ms_ = elapsed_ms_;
        /* 动画时间轴只按实际渲染帧推进，并按速度档位缩放（Q8 定点）。
         * 用 64 位中间值只为规避极端长停顿下的乘法溢出。 */
        anim_ms_ += static_cast<uint32_t>(
            (static_cast<uint64_t>(frame_delta) * speed_q8_) >> 8);
        /* 先做高亮超时兜底再渲染：本帧就能把卡住的高亮收掉，
         * 不出现"已失效但还亮一帧"的残留 */
        expireHighlights(static_cast<uint32_t>(millis()));
        renderFrame();
    }

} // namespace ekeys
