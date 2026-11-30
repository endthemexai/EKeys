/*
 * ClickHighlight.cpp
 *
 * 见 ClickHighlight.h。
 */

#include "ClickHighlight.h"

#include "rgb/RGBDriver.h"
#include "rgb/RGBLightControl.h"

namespace ekeys
{

    ClickHighlight::ClickMode ClickHighlight::mode_ =
        ClickHighlight::CLICK_NONE_COLOR_MODE;

    void ClickHighlight::applySettings(const DeviceSettings &snap)
    {
        mode_ = static_cast<ClickMode>(snap.rgb_click_mode);
    }

    void ClickHighlight::onKeyEdge(uint8_t key_id, bool pressed)
    {
        if (key_id < 1 || key_id > RGBDriver::kLedCount)
        {
            return;
        }

        const uint8_t led = static_cast<uint8_t>(key_id - 1);
        if (!pressed)
        {
            /*
             * 抬起边沿无条件清除，不看 mode_：
             * 若按住按键期间把点击灯效关掉（CLICK_NONE_COLOR_MODE），旧的
             * 实现会在这里 return，忽略掉唯一的清除边沿 —— 该 LED 被调色板色
             * 永久钉住，在循环/单色这类整条同色的灯效里表现为"某颗灯颜色
             * 不一致"。清除未点亮的高亮是无副作用的。
             */
            RGBLightControl::instance().setHighlight(led, false);
            return;
        }

        if (mode_ == CLICK_NONE_COLOR_MODE)
        {
            return;
        }
        RGBLightControl::instance().setHighlight(led, true);
    }

} // namespace ekeys
