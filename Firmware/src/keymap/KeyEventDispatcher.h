/*
 * KeyEventDispatcher.h
 *
 * 按键边沿分发（阶段 06 任务 6.12 / 6.16）：
 *
 *   - 所有按键边沿 → ClickHighlight::onKeyEdge（RGB 点击高亮）
 *
 * 由 MainTask 在 5ms tick 的按键边沿处调用。
 * 语音识别（ASR）已移除：原先命中语音触发键的分支与 KeyResolver 注入
 * 一并删除，本类不再依赖键映射。
 */

#ifndef EKEYS_KEYMAP_KEY_EVENT_DISPATCHER_H
#define EKEYS_KEYMAP_KEY_EVENT_DISPATCHER_H

#include <stdint.h>

namespace ekeys
{

    class KeyEventDispatcher
    {
    public:
        KeyEventDispatcher() = delete;

        static void onKeyEdge(uint8_t key_id, bool pressed);
    };

} // namespace ekeys

#endif // EKEYS_KEYMAP_KEY_EVENT_DISPATCHER_H
