# EKeys

> 仓库地址：<https://github.com/endthemexai/EKeys> ｜ Gitee 镜像：<https://gitee.com/EndTheme/EKeys>

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![PlatformIO](https://img.shields.io/badge/build-PlatformIO-orange.svg)](https://platformio.org/)
[![MCU](https://img.shields.io/badge/MCU-ESP32--S3--WROOM--1%20N16R8-red.svg)](https://www.espressif.com/)
[![Framework](https://img.shields.io/badge/framework-Arduino-00979D.svg)](https://www.arduino.cc/)
[![LVGL](https://img.shields.io/badge/LVGL-8.3.11-green.svg)](https://lvgl.io/)

基于 **ESP32-S3-WROOM-1 (N16R8)** 的 11 键 HID 键盘 + 旋钮 + LCD 显示固件（Arduino + PlatformIO）。
支持 USB HID / BLE 双键盘、LVGL 8.3 图形界面、按键矩阵扫描、EC11 旋钮、WS2812B RGB LED、I2S 麦克风/功放、Wi-Fi 配网与 TCP 桌面 App 协议。

---

## 1. 项目简介

EKeys 是一个面向 **桌面 / 平板场景** 的多功能宏键盘主控：11 个物理按键 + 1 个 EC11 旋钮 + 一块 SPI LCD + 一圈 RGB 灯，既可以当普通 HID 键盘使用，也可以通过 Wi-Fi / USB 与桌面 App 联动，在 8 个 Profile 中一键切换键映射、灯光、主题与 PC 状态显示。

整套固件运行在 ESP32-S3 (N16R8) 上，使用 Arduino + PlatformIO 工具链开发。当前固件版本 `0.6.0`，通信协议版本 `1.0`。

![EKeys 实物 · 正面](../Imgs/EKeys.jpg)

![EKeys 实物 · 灯效点亮](../Imgs/EKeys%203.jpg)

---

## 2. 核心功能

### 2.1 输入

- **3×4 矩阵（11 键）**：行列扫描 + 10 ms 消抖，1~11 应用键 ID
- **板载 EC11 旋钮**：单击/双击/旋转，仅用于屏幕导航（**不进入 HID 键映射**）
- **I2C 扩展模块（预留）**：ModA（旋钮 + 滑动电位器，`0x06`）、ModB（机械旋钮，`0x08`），当前固件未启用

### 2.2 输出

- **USB HID 键盘 + 消费控制**（TinyUSB CDC + HID）
- **BLE HID 键盘**（`t-vk/ESP32 BLE Keyboard`，自动释放经典蓝牙内存）
- **WS2812B × 11**：单色 / 彩虹 / 彩浪 / 颜色循环 / 电平 / 火焰 / 脉冲 / 拾音；速度可调（慢 / 中 / 快），按键点击高亮独立
- **I2S 音频**：MAX98357 功放 + ICS43434 麦克风（麦克风硬件已板载，相关功能暂未开发）；本地 WAV + 远程音频流

### 2.3 显示

- **SPI LCD (NV3007, 428×142)**：Arduino_GFX 驱动
- **LVGL 8.3.11 UI**：SquareLine Studio 生成的 13 个界面（主屏 + 6 组主/二级页）
  - 主屏 / 键映射 / 音乐 / 音频 / PC 状态 / HA 状态 / 设置（含二级页）
- **状态条**：工作模式 / Wi-Fi / 音量 / 电池
- **主页主题**：`tft_theme` 切换「经典翻页」（默认，翻页时钟）与「暗夜玻璃」（卡片式布局）

![主屏 · 经典翻页](../Imgs/theme1.png)

![主屏 · 暗夜玻璃](../Imgs/theme2.png)

### 2.4 存储与配置

- **SPIFFS**：`config.ini` + 8 套 `keymapN.ini`（仓库仅附 `keymap1.ini`，其余由默认值生成）+ Profile 图标 + 音频
- **SimpleIni** 读写，互斥量保护
- **NVS**：DeviceSettings 持久化
- **8 套 Profile**：自定义图标（PNG ≤4KB、≤48×48）+ 显示名 + 独立键映射

### 2.5 网络与协议

- **Wi-Fi STA**：自动重连，NTP 同步（GMT+8）
- **TCP Server (30000)**：桌面 App 控制通道
- **UDP 广播发现 (30001)**：自动协商 IP
- **USB CDC 115200**：与 TCP 复用同一 JSON 行协议 + 心跳；TCP 在线时协议帧只走 TCP，串口不镜像
- **22 条命令（0x01~0x17，0x0C 已移除）**：键映射 / 配置 / Profile / 设备信息 / 固件 / PC 状态 / 音乐 / HA / OTA / 音效

### 2.6 其它

- **OTA 升级**：HTTP 流式下载 + MD5 校验，失败不覆盖原固件
- **日志系统**：分级（DEBUG/INFO/WARN/ERROR），可注册回调
- **电源模式**：NORMAL / LOW / LIGHT / DEEPSLEEP（占位，5V 升压可控）
- **双 FreeRTOS 任务**：`MainTask` (Core 1) + `DisplayTask` (Core 0)，消息队列通信

---

## 3. 项目特点

- **硬件无触屏**：UI 操作仅依赖 EC11 旋钮 + 11 键矩阵，SquareLine 触屏按钮保留作未来扩展
- **桌面 App 联动**：通过自研协议在局域网内与 PC 双向同步键事件、键映射、设置、状态（官方 App 实现：[endthemexai/EKeysApp](https://github.com/endthemexai/EKeysApp)）
- **键映射灵活**：每键支持 `function_key` / `normal_key[]` / `macros_key[]` 三种内容，互斥生效；另支持 FUN1 / FUN2 组合层（`combo1_*` / `combo2_*`）
- **8 套 Profile**：按场景一键切换，名称与图标可由桌面 App / Web 配置台下发
- **PC 状态屏**：显示 CapsLock、网络速率、CPU / 内存 / 温度 / 磁盘 IO（数据由桌面 App 推送）
- **可替换架构**：USB / BLE 键盘后端通过 `IKeyboard` 抽象，按 `WORK_MODE` 动态切换
- **构建可追溯**：依赖版本固定、分区表 ASCII、字体白名单、烧录参数集中
- **配套文档**：[PINOUT.md](PINOUT.md)（引脚）/ [desktop-app-protocol.md](desktop-app-protocol.md)（桌面 App 协议）

---

## 4. 快速开始

```bash
# 1. 克隆仓库
git clone https://github.com/endthemexai/EKeys.git EKeys
cd EKeys/Firmware

# 2. 编译
pio run -e esp32-s3-wroom-1-n16r8

# 3. 烧录固件
pio run -e esp32-s3-wroom-1-n16r8 -t upload --upload-port <port-path>

# 4. 上传 SPIFFS 资源（首次必做）
pio run -e esp32-s3-wroom-1-n16r8 -t uploadfs

# 5. 串口监视
pio device monitor -b 115200
```

---

## 5. 许可证

本固件以 **GNU Affero General Public License v3.0（AGPL-3.0）** 发布，全文见同目录 [LICENSE](LICENSE) 或仓库根目录 [../LICENSE](../LICENSE)。

- 上游：FunModularKeyboard，Copyright (C) 2026 ZhiFun（<https://github.com/ZhiFun/FunModularKeyboard>，AGPL-3.0）
- 本项目：Copyright (C) 2026 EndTheme
- 修改起点与改动摘要见仓库根目录 [README.md](../README.md) 的「许可证」章节。
- 对外分发二进制时，须同时提供完整对应源码（含 `lib/`、`data/` 与构建配置），衍生作品继续以 AGPL-3.0 授权；若以网络服务方式提供修改版，还须依 §13 向使用者提供完整对应源码。

---
