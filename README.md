# EKeys

> 仓库地址：<https://github.com/endthemexai/EKeys>

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![PlatformIO](https://img.shields.io/badge/build-PlatformIO-orange.svg)](https://platformio.org/)
[![MCU](https://img.shields.io/badge/MCU-ESP32--S3--WROOM--1%20N16R8-red.svg)](https://www.espressif.com/)
[![Framework](https://img.shields.io/badge/framework-Arduino-00979D.svg)](https://www.arduino.cc/)
[![LVGL](https://img.shields.io/badge/LVGL-8.3.11-green.svg)](https://lvgl.io/)
[![C++](https://img.shields.io/badge/language-C%2B%2B17-00599C.svg)](https://isocpp.org/)

基于 **ESP32-S3-WROOM-1 (N16R8)** 的多功能宏键盘固件工程：11 键矩阵 + EC11 旋钮 + SPI LCD + WS2812B 灯带，支持 USB HID / BLE 双键盘、LVGL 图形界面、Wi-Fi 配网与桌面 App 双向联动。

> 本项目基于 [ZhiFun/FunModularKeyboard](https://github.com/ZhiFun/FunModularKeyboard)（AGPL-3.0）修改而来，以 **AGPL-3.0** 发布。许可证全文与衍生声明见文末 [许可证](#许可证) 章节。

---

## 1. 项目概览

EKeys 是一块面向桌面 / 平板场景的键盘主控：既可以当普通 HID 键盘使用，也可以通过 Wi-Fi / USB 与桌面 App（`EKeysApp`）通信，在 8 套 Profile 中一键切换键映射、灯光、主题，并在屏幕上显示 PC 状态。

固件主流程、LVGL 界面、网络协议与 OTA 已可用，项目处于持续迭代阶段。各模块细节见 [Firmware/README.md](Firmware/README.md)。

---

## 2. 硬件规格

| 项目     | 规格                                                                    |
| -------- | ----------------------------------------------------------------------- |
| 主控     | ESP32-S3-WROOM-1 N16R8（16MB Flash / 8MB OPI PSRAM）                    |
| 输入     | 3×4 矩阵共 11 键；EC11 旋钮（仅 UI 导航，不进 HID 映射）                |
| 扩展输入 | I2C 外挂模块：ModA `0x06`（旋钮 + 滑动电位器）、ModB `0x08`（机械旋钮） |
| 显示     | SPI LCD NV3007，428×142，Arduino_GFX 驱动                               |
| 灯光     | WS2812B ×11                                                             |
| 音频     | I2S：MAX98357 功放 + ICS43434 麦克风                                    |
| 触屏     | **无**（UI 仅由旋钮 + 矩阵键操作，触屏按钮为预留扩展）                  |

引脚定义见 [Firmware/PINOUT.md](Firmware/PINOUT.md)。

---

## 3. 主要功能

- **输入**：矩阵扫描 + 10ms 消抖；旋钮单击 / 双击 / 旋转；外挂模块热插拔检测
- **输出**：USB HID（TinyUSB）+ BLE HID（t-vk ESP32-BLE-Keyboard），通过 `IKeyboard` 抽象按 `WORK_MODE` 切换
- **显示**：LVGL 8.3 多屏 UI（主屏 / 键映射 / 音乐 / PC 状态 / HA 状态 / 设置及二级页），顶部状态条
- **灯效**：单色 / 彩虹 / 颜色循环 / 火焰 / 呼吸 / 按键高亮，速度可调
- **存储**：SPIFFS 存放 `config.ini`、8 套 `keymapN.ini`、Profile 图标与音频；NVS 持久化设备设置
- **网络**：Wi-Fi STA 自动重连 + NTP；TCP Server `30000`、UDP 广播发现 `30001`、USB CDC 115200 三通道并存，JSON 行协议
- **升级**：HTTP 流式 OTA + MD5 校验，失败不覆盖原固件
- **任务模型**：`MainTask`(Core 1) + `DisplayTask`(Core 0)，消息队列通信

---

## 4. 技术栈

- 构建：PlatformIO + Arduino 框架（`espressif32@6.8.0`）、`gnu++17`
- Flash：16MB，**DIO @80MHz**（本板 QIO 读数不可靠，勿改）；PSRAM：8MB OPI
- 分区：`partitions-16MB.csv`，app 偏移 `0x20000`

第三方组件（版本取自 [Firmware/platformio.ini](Firmware/platformio.ini)）：

| 组件                    | 版本                                   | 用途            |
| ----------------------- | -------------------------------------- | --------------- |
| LVGL                    | 8.3.11                                 | 图形界面        |
| GFX Library for Arduino | 1.6.0                                  | NV3007 LCD 驱动 |
| SimpleIni               | 4.19                                   | INI 配置读写    |
| ArduinoJson             | ^7.0.4                                 | JSON 协议       |
| ESP32Encoder            | ^0.10.2                                | EC11 编码器     |
| OneButton               | ^2.6.1                                 | 按键识别        |
| t-vk/ESP32-BLE-Keyboard | `b7aaf9b`                              | BLE HID         |
| Adafruit NeoPixel       | ^1.11.0                                | WS2812B         |
| arduinoFFT              | ^2.0.4                                 | 音频频谱        |
| ESP32-audioI2S          | 2.3.0 fork（源码内置 `Firmware/lib/`） | I2S 音频播放    |

各组件分别遵循其自身许可，使用时以对应仓库的 LICENSE 为准。

---

## 5. 目录结构

```
EKeys/
├── LICENSE                     # AGPL-3.0 全文
├── README.md                   # 本文件：项目总览与许可信息
└── Firmware/                   # ESP32-S3 固件工程（PlatformIO）
    ├── src/                    # 应用源码
    │   ├── app/                #   AppContext、任务装配
    │   ├── display/  ui/       #   显示驱动 / LVGL 界面
    │   ├── input/  keymap/     #   矩阵、旋钮、键解析
    │   ├── output/  rgb/       #   HID / BLE / 灯效
    │   ├── audio/  ha/         #   I2S 音频 / Home Assistant
    │   ├── network/  protocol/ #   Wi-Fi、TCP/UDP / 桌面 App 协议
    │   ├── config/  services/  #   配置存储与后台服务
    │   ├── upgrade/  logging/  #   OTA / 日志
    │   └── tasks/  utils/      #   MainTask、DisplayTask / 工具
    ├── include/                # 全局头文件（lv_conf.h 等）
    ├── lib/                    # 内置第三方库（ESP32-audioI2S、Arduino_GFX）
    ├── data/                   # SPIFFS 资源（config.ini、keymapN.ini）
    ├── boards/                 # 自定义板卡定义
    ├── test/                   # 测试与硬件自检（hwtest 单独 env）
    ├── platformio.ini          # 构建配置
    ├── partitions-16MB.csv     # 分区表
    ├── PINOUT.md               # 引脚定义
    ├── desktop-app-protocol.md # 桌面 App 通信协议
    ├── LICENSE                 # AGPL-3.0 全文（随固件目录单独分发时使用）
    └── README.md               # 固件功能详解
```

---

## 6. 构建与烧录

```bash
# 获取源码
git clone https://github.com/endthemexai/EKeys.git
cd EKeys/Firmware

# 编译
pio run -e esp32-s3-wroom-1-n16r8

# 烧录固件
pio run -e esp32-s3-wroom-1-n16r8 -t upload --upload-port <port-path>

# 上传 SPIFFS 资源（首次必做）
pio run -e esp32-s3-wroom-1-n16r8 -t uploadfs

# 串口监视
pio device monitor -b 115200
```

---

## 7. 文档索引

| 文档                                                                 | 内容                     |
| -------------------------------------------------------------------- | ------------------------ |
| [Firmware/README.md](Firmware/README.md)                             | 固件功能、模块与开发说明 |
| [Firmware/PINOUT.md](Firmware/PINOUT.md)                             | 引脚定义与功能对应       |
| [Firmware/desktop-app-protocol.md](Firmware/desktop-app-protocol.md) | 桌面 App 通信协议        |

---

## 致谢

感谢 **ZhiFun** 将 [FunModularKeyboard](https://github.com/ZhiFun/FunModularKeyboard) 以 AGPL-3.0 开源。本项目的硬件形态、功能设计与协议参考均来自该项目，没有它的开源就不会有 EKeys。

同时也感谢本项目所依赖的开源项目及其维护者：LVGL、GFX Library for Arduino、ESP32-audioI2S、ArduinoJson、SimpleIni、ESP32Encoder、OneButton、ESP32-BLE-Keyboard、Adafruit NeoPixel、arduinoFFT，以及 Arduino-ESP32 / ESP-IDF。

---

## 许可证

以 **GNU Affero General Public License v3.0（AGPL-3.0）** 发布，全文见 [LICENSE](LICENSE)（固件目录另有 [Firmware/LICENSE](Firmware/LICENSE)）。

```
Copyright (C) 2026 EndTheme
https://github.com/endthemexai/EKeys
Based on FunModularKeyboard, Copyright (C) 2026 ZhiFun
https://github.com/ZhiFun/FunModularKeyboard

Licensed under the GNU Affero General Public License v3.0.
This program is distributed WITHOUT ANY WARRANTY; without even the
implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
See LICENSE for the full terms.
```

本版本由 EndTheme 于 2026 年基于上游修改：重构为分层架构，重做 LVGL 界面与输入路由，新增 BLE HID、8 套 Profile、桌面 App 协议与 OTA。完整差异见 Git 历史。

对外分发二进制或以网络服务方式提供修改版时，须一并提供完整对应源码；衍生作品继续以 AGPL-3.0 授权。
