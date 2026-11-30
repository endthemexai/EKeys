/*
 * KeyEventDispatcher.cpp
 *
 * 见 KeyEventDispatcher.h。
 */

#include "KeyEventDispatcher.h"

#include "rgb/ClickHighlight.h"

namespace ekeys
{

    void KeyEventDispatcher::onKeyEdge(uint8_t key_id, bool pressed)
    {
        ClickHighlight::onKeyEdge(key_id, pressed);
    }

} // namespace ekeys
