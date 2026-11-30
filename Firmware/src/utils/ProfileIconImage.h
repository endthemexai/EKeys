/*
 * ProfileIconImage.h
 *
 * Profile 自定义图标（0x11 上传到 SPIFFS 的 /iconN.png）解码工具：
 * 读文件 → lodepng 解码 RGBA8888 → 转成 LVGL 8 16bpp
 * LV_IMG_CF_TRUE_COLOR_ALPHA 交错格式（每像素 RGB565 低 2 字节 +
 * alpha 高 1 字节，LV_COLOR_16_SWAP=0，见 lv_img_buf.c 的像素寻址）。
 *
 * 尺寸/体积上限（防止 App 上传大图拖垮 DisplayTask 渲染帧 / OOM）：
 *   - PNG 文件 ≤ 4KB（0x11 上传与显示共用同一上限）
 *   - 解码尺寸 ≤ 48×48（展示位 50×50 徽章与 19px 底栏缩略，按原始像素显示）
 * 超限返回 false，调用方走符号回退。
 */

#ifndef EKEYS_UTILS_PROFILE_ICON_IMAGE_H
#define EKEYS_UTILS_PROFILE_ICON_IMAGE_H

#include <stddef.h>
#include <stdint.h>

namespace ekeys
{

    /*
     * 0x11 上传与显示共用的图标约束（APP 端按此裁剪图片）：
     * PNG 原始字节 ≤ 4KB，宽高均 ≤ 48。
     * 4KB PNG 的 Base64 约 5.5KB，需连同 JSON 结构放进 6KB 协议行缓冲
     * （SerialProtocol / TcpChannel）。
     */
    constexpr size_t kProfileIconMaxPngBytes = 4 * 1024;
    constexpr uint16_t kProfileIconMaxDim = 48;

    /*
     * 校验 App 上传的 PNG：签名可解码、宽高 1~48、文件 ≤4KB。
     * 成功返回 true；失败返回 false 并记录具体原因，调用方应返回错误响应。
     */
    bool profileIconValidatePng(const uint8_t *png_data, size_t png_size);

    /*
     * 加载并解码指定 profile 的图标。
     * 成功返回 true，*out_pixels 为 malloc 缓冲（调用方 free），尺寸
     * *out_size = w*h*3（TRUE_COLOR_ALPHA 16bpp）。
     * 失败（无文件 / 超限 / 解码错误 / 内存不足）返回 false 且不写出参。
     */
    bool profileIconLoadTrueColorAlpha(uint8_t profile,
                                       uint8_t **out_pixels,
                                       size_t *out_size,
                                       uint16_t *out_w,
                                       uint16_t *out_h);

} // namespace ekeys

#endif // EKEYS_UTILS_PROFILE_ICON_IMAGE_H
