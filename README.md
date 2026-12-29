# EKeys

> 仓库地址：<https://github.com/endthemexai/EKeys> ｜ Gitee 镜像：<https://gitee.com/EndTheme/EKeys> ｜ 硬件开源工程（立创开源广场）：<https://oshwhub.com/team_qxsphisn/project_odosauou>
>
> **简体中文** | [English](README_EN.md)

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![PlatformIO](https://img.shields.io/badge/build-PlatformIO-orange.svg)](https://platformio.org/)
[![MCU](https://img.shields.io/badge/MCU-ESP32--S3--WROOM--1%20N16R8-red.svg)](https://www.espressif.com/)
[![Framework](https://img.shields.io/badge/framework-Arduino-00979D.svg)](https://www.arduino.cc/)
[![LVGL](https://img.shields.io/badge/LVGL-8.3.11-green.svg)](https://lvgl.io/)
[![C++](https://img.shields.io/badge/language-C%2B%2B17-00599C.svg)](https://isocpp.org/)
[![React](https://img.shields.io/badge/Web%20Configurator-React%2018-61DAFB.svg)](https://react.dev/)

基于 **ESP32-S3-WROOM-1 (N16R8)** 的多功能宏键盘工程：11 键矩阵 + EC11 旋钮 + SPI LCD + WS2812B 灯带，支持 USB HID / BLE 双键盘、LVGL 图形界面、Wi-Fi 配网与桌面 App 双向联动；配套 **Web 配置台**（Web Serial）与开源桌面 App [EKeysApp](https://github.com/endthemexai/EKeysApp)（Rust + egui），直连设备即可完成键映射、灯效、音频与固件升级配置。

当前版本：固件 `0.6.0` ｜ 通信协议 `1.0` ｜ Web 配置台 `0.6.0`。

> 说明：本文档所列功能均为作者实际在用的功能。麦克风硬件已板载预留，但麦克风相关功能尚未开发。

> 本项目基于 [ZhiFun/FunModularKeyboard](https://github.com/ZhiFun/FunModularKeyboard)（AGPL-3.0）修改而来，以 **AGPL-3.0** 发布。许可证全文与衍生声明见文末 [许可证](#许可证) 章节。

***

## 1. 项目概览

EKeys 是一块面向桌面 / 平板场景的键盘主控：既可以当普通 HID 键盘使用，也可以通过 Wi-Fi / USB 与桌面 App（[EKeysApp](https://github.com/endthemexai/EKeysApp)，Rust + egui）通信，在 8 套 Profile 中一键切换键映射、灯光、主题，并在屏幕上显示 PC 状态。

固件主流程、LVGL 界面、网络协议与 OTA 已可用，项目处于持续迭代阶段。固件各模块细节见 [Firmware/README.md](Firmware/README.md)，Web 配置台介绍见 [第 7 节](#7-web-配置台)。

### 1.1 实物展示

![EKeys 实物 · 正面](Imgs/EKeys.jpg)

![EKeys 实物 · 灯效点亮](Imgs/EKeys%203.jpg)

上图为实物实拍，键帽轴体按个人喜好搭配：顶部为 428×142 SPI LCD 状态屏（时间、日期、连接状态与 Profile），下方为 3×4 矩阵键区与右上角 EC11 旋钮，键帽可自定义图标；底部 WS2812B 灯带支持单色、彩虹、呼吸等多种灯效。

### 1.2 主屏主题

主屏提供两种布局主题，可在设备设置或 Web 配置台 / 桌面 App 中通过 `tft_theme` 切换：

**经典翻页（默认）**：以翻页时钟为主视觉，底部状态栏显示连接状态、日期星期与当前方案。

![EKeys 主屏 · 经典翻页](Imgs/theme1.png)

**暗夜玻璃**：卡片式布局，左侧为时间与日期，右侧显示当前方案、工作模式、设备音量与语音识别状态，顶部为状态栏。

![EKeys 主屏 · 暗夜玻璃](Imgs/theme2.png)

***

## 2. 硬件规格

| 项目   | 规格                                                 |
| ---- | -------------------------------------------------- |
| 主控   | ESP32-S3-WROOM-1 N16R8（16MB Flash / 8MB OPI PSRAM） |
| 输入   | 3×4 矩阵共 11 键；EC11 旋钮（仅 UI 导航，不进 HID 映射）            |
| 扩展输入 | 预留 I2C 接口：ModA `0x06`（旋钮 + 滑动电位器）、ModB `0x08`（机械旋钮），当前固件未启用 |
| 显示   | SPI LCD NV3007，428×142，Arduino\_GFX 驱动             |
| 灯光   | WS2812B ×11                                        |
| 音频   | I2S：MAX98357 功放 + ICS43434 麦克风（麦克风硬件已板载，相关功能暂未开发）  |
| 触屏   | **无**（UI 仅由旋钮 + 矩阵键操作，触屏按钮为预留扩展）                   |

引脚定义见 [Firmware/PINOUT.md](Firmware/PINOUT.md)。

原理图、PCB、BOM 与外壳等硬件工程已在立创开源广场开源：<https://oshwhub.com/team_qxsphisn/project_odosauou>。3D 打印外壳模型见 MakerWorld：<https://makerworld.com.cn/zh/models/3586921-kai-yuan-ekeys-diyxiao-jian-pan>。

***

## 3. 主要功能

- **输入**：矩阵扫描 + 10ms 消抖；旋钮单击 / 双击 / 旋转
- **输出**：USB HID（TinyUSB）+ BLE HID（t-vk ESP32-BLE-Keyboard），通过 `IKeyboard` 抽象按 `WORK_MODE` 切换
- **显示**：LVGL 8.3 多屏 UI（主屏 / 键映射 / 音乐 / 音频 / PC 状态 / HA 状态 / 设置及二级页），顶部状态条
- **灯效**：单色 / 彩虹 / 彩浪 / 颜色循环 / 电平 / 火焰 / 脉冲 / 拾音，速度可调；按键点击高亮
- **存储**：SPIFFS 存放 `config.ini`、8 套 `keymapN.ini`（仓库仅附 `keymap1.ini`，其余由默认值生成）、Profile 图标与音频；NVS 持久化设备设置
- **网络**：Wi-Fi STA 自动重连 + NTP；TCP Server `30000`、UDP 广播发现 `30001`、USB CDC 115200 三条链路，JSON 行协议（TCP 在线时协议帧只走 TCP，串口不镜像）
- **升级**：HTTP 流式 OTA + MD5 校验，失败不覆盖原固件
- **任务模型**：`MainTask`(Core 1) + `DisplayTask`(Core 0)，消息队列通信

***

## 4. 技术栈

- 构建：PlatformIO + Arduino 框架（`espressif32@6.8.0`）、`gnu++17`
- Flash：16MB，**DIO @80MHz**；PSRAM：8MB OPI
- 分区：`partitions-16MB.csv`，app 偏移 `0x20000`

第三方组件（版本取自 [Firmware/platformio.ini](Firmware/platformio.ini)）：

| 组件                      | 版本                               | 用途            |
| ----------------------- | -------------------------------- | ------------- |
| LVGL                    | 8.3.11                           | 图形界面          |
| GFX Library for Arduino | 1.6.0                            | NV3007 LCD 驱动 |
| SimpleIni               | 4.19                             | INI 配置读写      |
| ArduinoJson             | ^7.0.4                           | JSON 协议       |
| ESP32Encoder            | ^0.10.2                          | EC11 编码器      |
| OneButton               | ^2.6.1                           | 按键识别          |
| t-vk/ESP32-BLE-Keyboard | `b7aaf9b`                        | BLE HID       |
| Adafruit NeoPixel       | ^1.11.0                          | WS2812B       |
| arduinoFFT              | ^2.0.4                           | 音频频谱          |
| ESP32-audioI2S          | 2.3.0 fork（源码内置 `Firmware/lib/`） | I2S 音频播放      |

各组件分别遵循其自身许可，使用时以对应仓库的 LICENSE 为准。

***

## 5. 目录结构

```
EKeys/
├── LICENSE                     # AGPL-3.0 全文
├── README.md                   # 本文件：项目总览与许可信息（简体中文）
├── README_EN.md                # 英文版项目总览与许可信息
├── Firmware/                   # ESP32-S3 固件工程（PlatformIO）
    ├── src/                    # 应用源码
    │   ├── app/                #   AppContext、任务装配
    │   ├── display/  ui/       #   显示驱动 / LVGL 界面
    │   ├── input/  keymap/     #   矩阵、旋钮、键解析
    │   ├── output/  rgb/       #   HID / BLE / 灯效
    │   ├── audio/  ha/         #   I2S 音频 / Home Assistant
    │   ├── hardware/           #   引脚表、电池监测
    │   ├── network/  protocol/ #   Wi-Fi、TCP/UDP / 桌面 App 协议
    │   ├── config/  services/  #   配置存储与后台服务
    │   ├── upgrade/  logging/  #   OTA / 日志
    │   └── tasks/  utils/      #   MainTask、DisplayTask / 工具
    ├── include/                # 全局头文件（lv_conf.h 等）
    ├── lib/                    # 内置第三方库（ESP32-audioI2S、GFX Library for Arduino）
    ├── data/                   # SPIFFS 资源（config.ini、keymapN.ini）
    ├── boards/                 # 自定义板卡定义
    ├── test/                   # 测试目录（预留）
    ├── platformio.ini          # 构建配置
    ├── partitions-16MB.csv     # 分区表
    ├── PINOUT.md               # 引脚定义
    ├── desktop-app-protocol.md # 桌面 App 通信协议
    ├── LICENSE                 # AGPL-3.0 全文（随固件目录单独分发时使用）
    └── README.md               # 固件功能详解
└── Web/                        # Web 配置台（Vite + React + TypeScript）
    ├── index.html              # 入口页面
    ├── vite.config.ts          # Vite 构建配置
    ├── tsconfig.json           # TypeScript 配置
    └── src/
        ├── App.tsx / main.tsx  # 入口与布局（hash 路由）
        ├── panels/             # 功能页：设置 / 键映射 / 灯效 / 音频 / 固件 / 日志 / 关于
        ├── components/         # 键映射编辑器、设置控件、确认对话框
        ├── hooks/              # Web Serial 连接、设备状态与日志管理
        ├── protocol/           # JSON 行协议编解码（与固件共用一套协议）
        ├── i18n/                # 中英文文案与语言切换
        ├── styles/              # 主题变量（深 / 浅色）与样式
        └── utils/               # 图片等工具函数
```

***

## 6. 首次烧录

> 一键烧录面向**空白主控板**的首次烧录；已烧录过固件的板子需先进入下载模式（按住 BOOT 复位，或在 Web 配置台「烧录」页点击「复位进入下载模式」）。

### 6.1 方式一：浏览器一键烧录（推荐，无需安装任何工具）

打开 Web 配置台烧录页：<https://ekeys.endtheme.cn/#flash>（需 Chrome / Edge 桌面版；也可本地运行配置台，方式见 [第 7 节](#7-web-配置台)），按以下步骤操作：

1. **空白主控板**：按住 BOOT 键再插入 USB 数据线连接电脑，然后松开 BOOT 键，即进入下载模式
2. 点击「连接并烧录」，在弹出的串口选择框中选择 EKeys 对应的端口
3. 等待写入完成（约 1~3 分钟），完成后设备自动重启

说明：

- 一键烧录会在浏览器里完整写入 5 个镜像：bootloader（`0x0`）、分区表（`0x8000`）、otadata（`0xE000`）、应用固件（`0x20000`）与 SPIFFS 文件系统（`0x620000`）
- 「烧录前擦除全部 Flash」仅在设备无法启动或需要彻底重置时勾选，会清除配置、键位方案与文件系统
- 仅适用于 ESP32-S3-WROOM-1 N16R8（16MB Flash / 8MB PSRAM），其它型号不可用
- 若设备中已有旧固件（再次烧录），先按住 BOOT 键复位进入下载模式，或在「烧录」页点击「复位进入下载模式」，再点击「连接并烧录」

### 6.2 方式二：PlatformIO 开发烧录（进入下载模式后使用）

> 前置：安装 [PlatformIO Core](https://platformio.org/install/cli)（或 VS Code + PlatformIO IDE）；Windows 10+ 通常免驱，若无法识别串口请更换数据线或端口。已烧录过固件的板子，烧录前请先按住 BOOT 键复位进入下载模式。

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

> 说明：本板 Flash 必须使用 **DIO@80MHz**，应用偏移固定 `0x20000`（见 `platformio.ini`），不要改动分区表；`-t upload` 前可用 `pio device list` 确认端口。首次烧录后执行 `uploadfs` 再复位。

***

## 7. Web 配置台

`Web/` 目录是配套的浏览器端配置台：无需安装桌面 App，用数据线连接键盘后即可在浏览器中完成设备配置。线上地址：<https://ekeys.endtheme.cn>（烧录页直达：<https://ekeys.endtheme.cn/#flash>）。设备通信复用固件的 JSON 行协议（见 [Firmware/desktop-app-protocol.md](Firmware/desktop-app-protocol.md)），通过 **Web Serial API** 直连 USB CDC 串口。

### 7.1 功能

- **设置**：设备信息查看、系统配置读写、Wi-Fi SSID / 密码写入（首次配网）、8 套 Profile 切换
- **键映射**：可视化键位编辑器，支持多层（Layer）切换与按键绑定选择
- **灯效**：灯效模式、颜色与速度配置
- **音频**：音效文件列表管理与分块上传（Base64 分片传输）
- **烧录**：固件信息查看、空白主控板首次一键烧录（ESP Web Tools，见 [第 6 节](#6-首次烧录)）、开发期进入下载模式再烧录
- **日志**：设备串口日志实时查看
- **关于**：项目与协议信息

界面支持中英文切换与深 / 浅色主题，Tab 状态与 URL hash 双向同步，可直达如 `#/keymap` 的页面。

### 7.2 浏览器要求

Web Serial API 目前仅 **Chromium 系浏览器**（Chrome / Edge 89+）支持，且要求 `https://` 或 `localhost` 环境；Firefox / Safari 暂不支持。

### 7.3 技术栈与开发

| 项目       | 说明                          |
| -------- | --------------------------- |
| 构建工具     | Vite 5                       |
| 框架       | React 18 + TypeScript 5      |
| 设备连接     | Web Serial API（USB CDC）      |
| 协议       | JSON 行协议，与固件 / 桌面 App 共用     |
| 国际化 / 主题 | 自研 i18n hook，CSS 变量双主题       |

```bash
cd EKeys/Web

# 安装依赖
npm install

# 本地开发（浏览器访问 localhost 即满足 Web Serial 的安全上下文要求）
npm run dev

# 生产构建
npm run build

# 本地预览构建产物（产物在 dist/，可部署到任意 https 静态站点）
npm run preview
```

***

## 8. 桌面 App（EKeysApp）

配套桌面端 App 已开源：<https://github.com/endthemexai/EKeysApp>（MIT 许可），基于 **Rust + egui**（eframe 0.33）构建，当前版本 `0.1.0`，与固件、Web 配置台共用同一套 JSON 行协议（`v1.0`，见 [Firmware/desktop-app-protocol.md](Firmware/desktop-app-protocol.md)）。默认通过 USB CDC 串口（115200）连接设备，也支持 TCP `30000` / UDP 广播发现 `30001` 局域网链路。

### 8.1 功能

- **连接管理**：串口连接、CH340 等桥接芯片自动识别与警告、心跳保活、断线自动重连、启动自动连接上次端口
- **全量配置读写**：覆盖 25 项设备配置，支持增量下发
- **7 个功能页**：设备、键映射、灯效、WiFi、音效板（音频上传 + 按键绑定 + 试播）、日志、关于
- **键映射编辑**：FUN 组合键、Profile 名称 / 自定义图标，本地编辑后一键同步
- **OTA 升级**：局域网下发固件并做 MD5 校验
- **PC 状态与音乐状态推送**：定时推送 Lock / CPU / 内存等状态与「正在播放」信息（可在本地开关，默认关闭）；设备音乐页的旋钮 / 按键控制转发为 Windows 系统媒体键
- **日志**：协议 / 固件 / 应用三类日志分色展示，支持过滤与搜索
- **其他**：敏感字段自动脱敏、本地偏好持久化、中英双语 + 深浅双主题、快捷键（`F5` 刷新配置、`Ctrl+1~7` 切换页面）

### 8.2 平台支持与获取

| 平台                | 状态       | 说明                                       |
| ----------------- | -------- | ---------------------------------------- |
| Windows 10/11 x64 | ✅ 已验证    | 主开发目标；PC 状态 / 音乐状态推送依赖 Windows API      |
| Windows 11 ARM64  | ⚠️ 理论可编译 | 未实测                                      |
| macOS             | ⚠️ 仅编译验证 | PC 状态 / 音乐状态推送不可用，其余功能正常                 |
| Linux             | ⚠️ 仅编译验证 | 运行时需加入 `dialout` 组；推送功能需补全               |

- **直接下载**：App 仓库 `build/` 目录提供现成的 Windows 版 `EKeysPad.exe`（未签名，SmartScreen 拦截时点「更多信息 → 仍要运行」）
- **自行构建**：Rust stable（MSRV 1.85），Windows 需 VS Build Tools 2022（C++ 工作负载）：

```bash
cargo build --release
# 产物位于 target/release/EKeysPad.exe
```

***

## 9. 文档索引

| 文档                                                                   | 内容           |
| -------------------------------------------------------------------- | ------------ |
| [Firmware/README.md](Firmware/README.md)                             | 固件功能、模块与开发说明 |
| [Firmware/PINOUT.md](Firmware/PINOUT.md)                             | 引脚定义与功能对应    |
| [Firmware/desktop-app-protocol.md](Firmware/desktop-app-protocol.md) | 桌面 App 通信协议  |
| [EKeysApp 仓库](https://github.com/endthemexai/EKeysApp)                | 配套桌面 App（Rust + egui，MIT） |

***

## 常见问题

- **串口只能发不能收**：TinyUSB CDC 要求主机拉高 DTR（Rust `serialport` 调 `write_data_terminal_ready(true)`，pyserial 默认已拉高）；枚举时优先匹配 USB VID `0x303A`。
- **烧录后无法启动**：确认 Flash 为 `DIO@80MHz`、`board_upload.offset_address = 0x20000`，不要改动 `partitions-16MB.csv`。
- **浏览器找不到设备**：Web Serial 仅 Chrome / Edge 89+，且需 `https://` 或 `localhost` 环境。
- **一键烧录失败**：确认浏览器为 Chrome / Edge 桌面版且页面在 `https://` 或 `localhost` 下；若设备已有旧固件，先按住 BOOT 复位进入下载模式；烧录中不要拔线。
- **OTA 升级失败**：检查固件 URL 可访问、MD5 与文件一致；校验失败不会覆盖原固件。
- **桌面 App 连接后没反应**：确认固件版本 ≥ `0.6.0`、协议版本为 `v1.0`；CH340 等 WCH 桥接芯片端口无法与固件协议正常通信，请使用板载 ESP32-S3 原生 USB 口。

***

## 致谢

感谢 **ZhiFun** 将 [FunModularKeyboard](https://github.com/ZhiFun/FunModularKeyboard) 以 AGPL-3.0 开源。本项目的硬件形态、功能设计与协议参考均来自该项目，没有它的开源就不会有 EKeys。

同时也感谢本项目所依赖的开源项目及其维护者：LVGL、GFX Library for Arduino、ESP32-audioI2S、ArduinoJson、SimpleIni、ESP32Encoder、OneButton、ESP32-BLE-Keyboard、Adafruit NeoPixel、arduinoFFT，以及 Arduino-ESP32 / ESP-IDF。

***

## 许可证

以 **GNU Affero General Public License v3.0（AGPL-3.0）** 发布，全文见 [LICENSE](LICENSE)（固件目录另有 [Firmware/LICENSE](Firmware/LICENSE)）。

```
Copyright (C) 2026 EndTheme
https://github.com/endthemexai/EKeys
https://gitee.com/EndTheme/EKeys
Based on FunModularKeyboard, Copyright (C) 2026 ZhiFun
https://github.com/ZhiFun/FunModularKeyboard

Licensed under the GNU Affero General Public License v3.0.
This program is distributed WITHOUT ANY WARRANTY; without even the
implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
See LICENSE for the full terms.
```

本版本由 EndTheme 于 2026 年基于上游修改：重构为分层架构，重做 LVGL 界面与输入路由，新增 BLE HID、8 套 Profile、桌面 App 协议与 OTA。

对外分发二进制或以网络服务方式提供修改版时，须一并提供完整对应源码；衍生作品继续以 AGPL-3.0 授权。
