# EKeys

> Repository: <https://github.com/endthemexai/EKeys> ｜ Gitee mirror: <https://gitee.com/EndTheme/EKeys> ｜ Hardware project (OSHWHub): <https://oshwhub.com/team_qxsphisn/project_odosauou>
>
> [简体中文](README.md) | **English**

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![PlatformIO](https://img.shields.io/badge/build-PlatformIO-orange.svg)](https://platformio.org/)
[![MCU](https://img.shields.io/badge/MCU-ESP32--S3--WROOM--1%20N16R8-red.svg)](https://www.espressif.com/)
[![Framework](https://img.shields.io/badge/framework-Arduino-00979D.svg)](https://www.arduino.cc/)
[![LVGL](https://img.shields.io/badge/LVGL-8.3.11-green.svg)](https://lvgl.io/)
[![C++](https://img.shields.io/badge/language-C%2B%2B17-00599C.svg)](https://isocpp.org/)
[![React](https://img.shields.io/badge/Web%20Configurator-React%2018-61DAFB.svg)](https://react.dev/)

A multifunctional macro keyboard project based on the **ESP32-S3-WROOM-1 (N16R8)**: an 11-key matrix + EC11 rotary encoder + SPI LCD + WS2812B LED strip, supporting dual USB HID / BLE keyboards, an LVGL graphical interface, Wi-Fi provisioning, and two-way integration with a desktop app. It ships with a **Web configurator** (Web Serial) and an open-source desktop app [EKeysApp](https://github.com/endthemexai/EKeysApp) (Rust + egui) — connect the device directly to configure keymaps, lighting effects, audio, and firmware upgrades.

Current versions: firmware `0.6.0` ｜ communication protocol `1.0` ｜ web configurator `0.6.0`.

> Note: all features listed in this document are the ones the author actually uses. The microphone hardware is on board as a reserve, but microphone-related features have not been developed yet.

> This project is derived from [ZhiFun/FunModularKeyboard](https://github.com/ZhiFun/FunModularKeyboard) (AGPL-3.0) and is released under **AGPL-3.0**. See the [License](#license) section at the end for the full license and derivative-work notices.

***

## 1. Project Overview

EKeys is a keyboard controller for desktop / tablet scenarios: it works as a regular HID keyboard, and can also communicate with the desktop app ([EKeysApp](https://github.com/endthemexai/EKeysApp), Rust + egui) over Wi-Fi / USB to switch keymaps, lighting, and themes across 8 profiles with one tap, while displaying PC status on its screen.

The firmware main flow, LVGL interface, network protocol, and OTA are all functional, and the project is under active development. See [Firmware/README.md](Firmware/README.md) for firmware module details, and [Section 7](#7-web-configurator) for the web configurator.

### 1.1 Hardware Showcase

![EKeys device · front view](Imgs/EKeys.jpg)

![EKeys device · lighting effects on](Imgs/EKeys%203.jpg)

The photos above show the actual device; keycaps and switches are matched to personal preference: the top features a 428×142 SPI LCD status screen (time, date, connection status, and profile), below it a 3×4 matrix key area with an EC11 rotary encoder at the top right, and customizable keycap icons; the bottom WS2812B strip supports mono, rainbow, breathing, and other lighting effects.

### 1.2 Home Screen Themes

The home screen offers two layout themes, switchable on the device or from the Web configurator / desktop app via `tft_theme`:

**Classic Flip (default)**: a flip-clock style clock as the main visual, with a bottom status bar showing connectivity, date/weekday, and the active profile.

![EKeys home screen · Classic Flip](Imgs/theme1.png)

**Dark Glass**: a card layout with time and date on the left, active profile, work mode, device volume, and voice recognition status on the right, and a status bar on top.

![EKeys home screen · Dark Glass](Imgs/theme2.png)

***

## 2. Hardware Specifications

| Item | Specification |
| ---- | ---- |
| MCU | ESP32-S3-WROOM-1 N16R8 (16MB Flash / 8MB OPI PSRAM) |
| Input | 3×4 matrix, 11 keys total; EC11 rotary encoder (UI navigation only, not mapped to HID) |
| Extended input | Reserved I2C interface: ModA `0x06` (encoder + slide potentiometer), ModB `0x08` (mechanical encoder); not yet enabled in current firmware |
| Display | SPI LCD NV3007, 428×142, Arduino_GFX driver |
| Lighting | WS2812B ×11 |
| Audio | I2S: MAX98357 amplifier + ICS43434 microphone (microphone hardware is on board; related features not yet developed) |
| Touchscreen | **None** (UI is operated via the encoder + matrix keys; touch buttons are reserved for future expansion) |

See [Firmware/PINOUT.md](Firmware/PINOUT.md) for pin definitions.

Schematics, PCB, BOM, and enclosure hardware files are open-sourced on OSHWHub (立创开源广场): <https://oshwhub.com/team_qxsphisn/project_odosauou>. The 3D-printable enclosure model is available on MakerWorld: <https://makerworld.com.cn/zh/models/3586921-kai-yuan-ekeys-diyxiao-jian-pan>.

***

## 3. Key Features

- **Input**: matrix scanning + 10ms debouncing; encoder click / double-click / rotation
- **Output**: USB HID (TinyUSB) + BLE HID (t-vk ESP32-BLE-Keyboard), switched via the `IKeyboard` abstraction according to `WORK_MODE`
- **Display**: LVGL 8.3 multi-screen UI (home / keymap / music / audio / PC status / HA status / settings and sub-pages), with a top status bar
- **Lighting**: mono / rainbow / color wave / color cycle / level / flame / pulse / sound-reactive, adjustable speed; per-key click highlight
- **Storage**: SPIFFS holds `config.ini`, 8 `keymapN.ini` files (only `keymap1.ini` is included in the repository; the rest are generated from defaults), profile icons, and audio; NVS persists device settings
- **Network**: Wi-Fi STA auto-reconnect + NTP; three links — TCP server `30000`, UDP broadcast discovery `30001`, and USB CDC 115200 — using a line-delimited JSON protocol (when TCP is online, protocol frames go over TCP only and are not mirrored to serial)
- **Upgrade**: streaming HTTP OTA + MD5 verification; the original firmware is not overwritten on failure
- **Task model**: `MainTask` (Core 1) + `DisplayTask` (Core 0), communicating via message queues

***

## 4. Tech Stack

- Build: PlatformIO + Arduino framework (`espressif32@6.8.0`), `gnu++17`
- Flash: 16MB, **DIO @80MHz**; PSRAM: 8MB OPI
- Partition table: `partitions-16MB.csv`, app offset `0x20000`

Third-party components (versions from [Firmware/platformio.ini](Firmware/platformio.ini)):

| Component | Version | Purpose |
| ---- | ---- | ---- |
| LVGL | 8.3.11 | Graphical interface |
| GFX Library for Arduino | 1.6.0 | NV3007 LCD driver |
| SimpleIni | 4.19 | INI config read/write |
| ArduinoJson | ^7.0.4 | JSON protocol |
| ESP32Encoder | ^0.10.2 | EC11 encoder |
| OneButton | ^2.6.1 | Button detection |
| t-vk/ESP32-BLE-Keyboard | `b7aaf9b` | BLE HID |
| Adafruit NeoPixel | ^1.11.0 | WS2812B |
| arduinoFFT | ^2.0.4 | Audio spectrum |
| ESP32-audioI2S | 2.3.0 fork (bundled in `Firmware/lib/`) | I2S audio playback |

Each component is governed by its own license; refer to the LICENSE of the corresponding repository when using them.

***

## 5. Directory Structure

```
EKeys/
├── LICENSE                     # Full AGPL-3.0 text
├── README.md                   # Project overview & license info (Simplified Chinese)
├── README_EN.md                # This file (English)
├── Firmware/                   # ESP32-S3 firmware project (PlatformIO)
    ├── src/                    # Application source code
    │   ├── app/                #   AppContext, task assembly
    │   ├── display/  ui/       #   Display driver / LVGL UI
    │   ├── input/  keymap/     #   Matrix, encoder, key parsing
    │   ├── output/  rgb/       #   HID / BLE / lighting effects
    │   ├── audio/  ha/         #   I2S audio / Home Assistant
    │   ├── hardware/           #   Pin tables, battery monitoring
    │   ├── network/  protocol/ #   Wi-Fi, TCP/UDP / desktop app protocol
    │   ├── config/  services/  #   Config storage & background services
    │   ├── upgrade/  logging/  #   OTA / logging
    │   └── tasks/  utils/      #   MainTask, DisplayTask / utilities
    ├── include/                # Global headers (lv_conf.h, etc.)
    ├── lib/                    # Bundled third-party libs (ESP32-audioI2S, GFX Library for Arduino)
    ├── data/                   # SPIFFS assets (config.ini, keymapN.ini)
    ├── boards/                 # Custom board definitions
    ├── test/                   # Test directory (reserved)
    ├── platformio.ini          # Build configuration
    ├── partitions-16MB.csv     # Partition table
    ├── PINOUT.md               # Pin definitions
    ├── desktop-app-protocol.md # Desktop app communication protocol
    ├── LICENSE                 # Full AGPL-3.0 text (used when the firmware directory is distributed separately)
    └── README.md               # Firmware feature details
└── Web/                        # Web configurator (Vite + React + TypeScript)
    ├── index.html              # Entry page
    ├── vite.config.ts          # Vite build configuration
    ├── tsconfig.json           # TypeScript configuration
    └── src/
        ├── App.tsx / main.tsx  # Entry & layout (hash routing)
        ├── panels/             # Feature pages: settings / keymap / lighting / audio / firmware / logs / about
        ├── components/         # Keymap editor, setting controls, confirmation dialogs
        ├── hooks/              # Web Serial connection, device state & log management
        ├── protocol/           # Line-delimited JSON codec (shares the protocol with firmware)
        ├── i18n/               # Chinese & English texts with language switching
        ├── styles/             # Theme variables (dark / light) & styles
        └── utils/              # Image and other utility functions
```

***

## 6. First Flash

> One-click flashing targets **blank boards** for the first flash; boards that already have firmware must enter download mode first (hold BOOT while resetting, or click "Reset into download mode" on the Flash tab of the Web configurator).

### 6.1 Method 1: One-click flash in the browser (recommended, no tools to install)

Open the Flash tab of the Web configurator: <https://ekeys.endtheme.cn/#flash> (desktop Chrome / Edge required; the configurator can also run locally — see [Section 7](#7-web-configurator)), then follow these steps:

1. **Blank board**: hold the BOOT key, plug in the USB data cable, then release BOOT — the board enters download mode
2. Click "Connect & flash" and pick the EKeys serial port in the dialog
3. Wait for the write to finish (about 1–3 minutes); the device reboots automatically

Notes:

- The browser writes 5 images: bootloader (`0x0`), partition table (`0x8000`), otadata (`0xE000`), app firmware (`0x20000`) and the SPIFFS filesystem (`0x620000`)
- Only check "Erase entire flash before install" if the device fails to boot or must be fully reset — it wipes config, keymaps and the filesystem
- Only for ESP32-S3-WROOM-1 N16R8 (16MB flash / 8MB PSRAM); other variants are not supported
- If the board already has firmware (re-flash), hold BOOT while resetting to enter download mode, or click "Reset into download mode" on the Flash tab, then click "Connect & flash"

### 6.2 Method 2: PlatformIO development flashing (after entering download mode)

> Prerequisites: install [PlatformIO Core](https://platformio.org/install/cli) (or VS Code + PlatformIO IDE); Windows 10+ is usually driver-free. If the serial port is not recognized, try a different data cable or port. For boards that already have firmware, hold BOOT while resetting to enter download mode before flashing.

```bash
# Get the source code
git clone https://github.com/endthemexai/EKeys.git
cd EKeys/Firmware

# Build
pio run -e esp32-s3-wroom-1-n16r8

# Flash the firmware
pio run -e esp32-s3-wroom-1-n16r8 -t upload --upload-port <port-path>

# Upload SPIFFS assets (required on first flash)
pio run -e esp32-s3-wroom-1-n16r8 -t uploadfs

# Serial monitor
pio device monitor -b 115200
```

> Note: this board's Flash must use **DIO@80MHz**, and the app offset is fixed at `0x20000` (see `platformio.ini`) — do not modify the partition table. You can run `pio device list` before `-t upload` to confirm the port. After the first flash, run `uploadfs` and then reset.

***

## 7. Web Configurator

The `Web/` directory contains the browser-based configurator: no desktop app needed — connect the keyboard with a data cable and configure the device right from your browser. Online: <https://ekeys.endtheme.cn> (direct link to the Flash tab: <https://ekeys.endtheme.cn/#flash>). Device communication reuses the firmware's line-delimited JSON protocol (see [Firmware/desktop-app-protocol.md](Firmware/desktop-app-protocol.md)), connecting directly to the USB CDC serial port via the **Web Serial API**.

### 7.1 Features

- **Settings**: view device info, read/write system configuration, write Wi-Fi SSID / password (first-time provisioning), switch among 8 profiles
- **Keymap**: visual key editor with multi-layer (Layer) switching and key binding selection
- **Lighting**: lighting mode, color, and speed configuration
- **Audio**: sound file list management and chunked upload (Base64 chunked transfer)
- **Flash**: firmware info view, browser one-click first flash for blank boards (ESP Web Tools, see [Section 6](#6-first-flash)), and re-flashing during development via download mode
- **Logs**: real-time device serial log viewer
- **About**: project & protocol info

The UI supports Chinese/English switching and dark / light themes; tab state is synchronized bidirectionally with the URL hash, so you can go directly to pages like `#/keymap`.

### 7.2 Browser Requirements

The Web Serial API is currently supported only by **Chromium-based browsers** (Chrome / Edge 89+) and requires an `https://` or `localhost` context; Firefox / Safari are not supported yet.

### 7.3 Tech Stack & Development

| Item | Description |
| ---- | ---- |
| Build tool | Vite 5 |
| Framework | React 18 + TypeScript 5 |
| Device connection | Web Serial API (USB CDC) |
| Protocol | Line-delimited JSON, shared with the firmware / desktop app |
| i18n / theme | In-house i18n hook, CSS-variable dual themes |

```bash
cd EKeys/Web

# Install dependencies
npm install

# Local development (browsers access localhost, which satisfies Web Serial's secure-context requirement)
npm run dev

# Production build
npm run build

# Preview the build locally (output in dist/, deployable to any https static site)
npm run preview
```

***

## 8. Desktop App (EKeysApp)

The companion desktop app is open source: <https://github.com/endthemexai/EKeysApp> (MIT license), built with **Rust + egui** (eframe 0.33), currently at `0.1.0`. It shares the same line-delimited JSON protocol (`v1.0`) with the firmware and the web configurator (see [Firmware/desktop-app-protocol.md](Firmware/desktop-app-protocol.md)). It connects to the device over USB CDC serial (115200) by default, and also supports the TCP `30000` / UDP broadcast discovery `30001` LAN links.

### 8.1 Features

- **Connection management**: serial connection, auto-detection of bridge chips like CH340 with warnings, heartbeat keep-alive, auto-reconnect, auto-connect to the last port on startup
- **Full config read/write**: covers 25 device settings, supports incremental writes
- **7 pages**: Device, Keymap, Lighting, Wi-Fi, sound pad (audio upload + key binding + preview), Logs, About
- **Keymap editing**: FUN combos, profile names / custom icons, one-tap sync after local edits
- **OTA upgrade**: push firmware over LAN with MD5 verification
- **PC status & music status push**: periodically pushes lock / CPU / memory status and "now playing" info (toggleable locally, off by default); the device music page's knob / keys are forwarded as Windows system media keys
- **Logs**: protocol / firmware / app logs shown in separate colors, with filtering and search
- **Extras**: auto-masking of sensitive fields, persisted local preferences, Chinese/English UI + dark / light themes, shortcuts (`F5` refresh config, `Ctrl+1~7` switch pages)

### 8.2 Platforms & Download

| Platform | Status | Notes |
| ---- | ---- | ---- |
| Windows 10/11 x64 | ✅ Verified | Primary development target; PC status / music status push relies on Windows APIs |
| Windows 11 ARM64 | ⚠️ Should compile | Untested |
| macOS | ⚠️ Compile-verified only | PC status / music status push unavailable, everything else works |
| Linux | ⚠️ Compile-verified only | Add the user to the `dialout` group at runtime; push features need porting |

- **Prebuilt binary**: the app repo's `build/` folder ships a ready-to-use Windows `EKeysPad.exe` (unsigned; if SmartScreen blocks it, click "More info → Run anyway")
- **Build from source**: Rust stable (MSRV 1.85); Windows needs VS Build Tools 2022 (C++ workload):

```bash
cargo build --release
# Output at target/release/EKeysPad.exe
```

***

## 9. Documentation Index

| Document | Content |
| ---- | ---- |
| [Firmware/README.md](Firmware/README.md) | Firmware features, modules & development guide |
| [Firmware/PINOUT.md](Firmware/PINOUT.md) | Pin definitions & functions |
| [Firmware/desktop-app-protocol.md](Firmware/desktop-app-protocol.md) | Desktop app communication protocol |
| [EKeysApp repository](https://github.com/endthemexai/EKeysApp) | Companion desktop app (Rust + egui, MIT) |

***

## FAQ

- **Serial port sends but never receives**: TinyUSB CDC requires the host to assert DTR (in Rust's `serialport`, call `write_data_terminal_ready(true)`; pyserial asserts it by default). Prefer matching USB VID `0x303A` during enumeration.
- **Device won't boot after flashing**: confirm Flash is `DIO@80MHz` and `board_upload.offset_address = 0x20000`; do not modify `partitions-16MB.csv`.
- **Browser can't find the device**: Web Serial only works on Chrome / Edge 89+ and requires an `https://` or `localhost` context.
- **One-click flash fails**: make sure you use desktop Chrome / Edge and the page is served over `https://` or `localhost`; if an older firmware is installed, hold BOOT while resetting to enter download mode; do not unplug the cable during flashing.
- **OTA upgrade fails**: check that the firmware URL is reachable and the MD5 matches the file; the original firmware is not overwritten if verification fails.
- **Desktop app connects but nothing happens**: confirm firmware ≥ `0.6.0` and protocol version `v1.0`; CH340 / WCH bridge-chip ports cannot speak the firmware protocol — use the board's native ESP32-S3 USB port.

***

## Acknowledgements

Thanks to **ZhiFun** for open-sourcing [FunModularKeyboard](https://github.com/ZhiFun/FunModularKeyboard) under AGPL-3.0. This project's hardware form, feature design, and protocol references all come from that project — without its open-source work, EKeys would not exist.

We also thank the open-source projects and maintainers this project depends on: LVGL, GFX Library for Arduino, ESP32-audioI2S, ArduinoJson, SimpleIni, ESP32Encoder, OneButton, ESP32-BLE-Keyboard, Adafruit NeoPixel, arduinoFFT, as well as Arduino-ESP32 / ESP-IDF.

***

## License

Released under the **GNU Affero General Public License v3.0 (AGPL-3.0)**; see [LICENSE](LICENSE) for the full text (a separate [Firmware/LICENSE](Firmware/LICENSE) is provided for standalone distribution of the firmware directory).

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

This version was modified from upstream by EndTheme in 2026: refactored into a layered architecture, rebuilt the LVGL UI and input routing, and added BLE HID, 8 profiles, the desktop app protocol, and OTA.

When distributing binaries externally or offering a modified version as a network service, the complete corresponding source code must be provided; derivative works remain licensed under AGPL-3.0.
