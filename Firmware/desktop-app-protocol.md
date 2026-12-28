# EKeys 桌面 App 通信协议与接入指南

> 本文按当前固件源码整理，面向需要与 EKeys 通信的桌面 App 开发者。
>
> 官方桌面 App 实现见 [endthemexai/EKeysApp](https://github.com/endthemexai/EKeysApp)（Rust + egui，MIT，协议 `v1.0`）。
>
> 仓库地址：<https://github.com/endthemexai/EKeys> ｜ Gitee 镜像：<https://gitee.com/EndTheme/EKeys>
>
> 固件：ESP32-S3 N16R8（`0.6.0`），协议实现位于 [`src/protocol/`](./src/protocol/)。
>
> 文档版本：v0.3（2026-11-30，按当前源码重写）
>
> 固件启动后会同时提供 USB CDC 与 WiFi/TCP 两条链路，两者复用同一套 JSON 行协议与命令注册表。

---

## 1. 快速了解

当前固件提供两种桌面 App 通信方式：

```text
桌面 App
 ├─ USB CDC Serial
 │    └─ 115200，ESP32-S3 原生 USB 虚拟串口
 │
 └─ WiFi STA
      ├─ UDP 30001：设备发现
      └─ TCP 30000：控制通道，复用同一套 JSON 行协议
```

协议采用：

```text
一条消息 = 一行 UTF-8 JSON + 换行符 \n
```

命令 ID 范围为 `0x01~0x17`（`0x0C` 已移除），枚举见 [SerialProtocol.h](./src/protocol/SerialProtocol.h#L24-L48)，由 [registration.cpp](./src/protocol/registration.cpp#L25-L38) 统一注册。

**通道是互斥的**：TCP 连接建立后，固件发送的所有协议帧只走 TCP，串口不再镜像（避免心跳应答在串口刷屏）；TCP 断开后固件恢复从串口输出。详见 §2.3。

### 1.1 协议版本控制

协议版本采用 `MAJOR.MINOR`，常量定义在 [DeviceIdentity.h](./src/protocol/DeviceIdentity.h#L20-L21)，当前为 `1.0`：

| 变更类型 | 版本动作 | 示例 |
| --- | --- | --- |
| 破坏性变更：删除/重命名命令、字段含义改变、帧格式改变、复用 cmd ID、新增必填字段 | MAJOR +1 | v1.x → v2.0 |
| 向后兼容变更：新增命令、可选字段、枚举值、能力位 | MINOR +1 | v1.0 → v1.1 |
| 仅文案/内部实现修复，不改变线缆行为 | 不变 | — |

兼容规则：

- 客户端在 `0x03 device_info` 中读取 `protocol_version` / `protocol_minor`；
- 仅比较 MAJOR，不同即视为不兼容；MINOR 差异允许，客户端必须忽略未知字段；
- 旧固件未返回 `protocol_version` 时，客户端按 `1.0` 兜底；
- `config_version` 是配置结构版本，独立演进，只用于配置迁移，不参与协议兼容判定；
- 命令 ID 永不复用，新增能力优先用可选字段 / 能力位表达。

> ⚠️ 现状提示：`0x14~0x17` 是本次新增命令，按上表应使 MINOR +1，但固件常量仍是 `1.0`。客户端不要只依赖 MINOR 判断能力，应对新命令用「收到 `unknown command` 即视为不支持」的探测方式。

### 1.2 与 v0.2 文档的差异（本次对齐源码）

| 变化 | 说明 |
| --- | --- |
| `0x0C CMD_VOICE_TEXT` 已移除 | 语音识别功能整体移除，命令 ID 不再定义；配置中的语音字段也已删除 |
| 新增 `0x14 CMD_FIRMWARE_DOWNLOAD` | App 可请求设备复位进 USB 下载模式 |
| 新增 `0x15 CMD_PROFILE_NAME_SET` | 设置 / 清除 Profile 名称（UTF-8 中文） |
| 新增 `0x16 CMD_AUDIO_FILE` / `0x17 CMD_AUDIO_PAD` | 音效文件管理（分块上传）与 11 键音效板绑定/播放 |
| `0x05` 增强 | 新增可选 `data.profile` 参数；响应顶层新增 `profile` 字段；`macro`（宏）已真正实现 |
| `0x10` 增强 | 响应新增 `profiles[]`（8 个 Profile 的名称/图标元数据）；TCP 连接建立即主动推送 |
| `0x0D` 字段调整 | 移除 `cpu_temp_c` / 锁定键；新增 `gpu_usage_percent` / `disk_space_percent` |
| `0x0F` 已接通 | 设备音乐二级页的按钮/旋钮会真正发出 `music_control` 帧 |
| 通道输出规则变更 | TCP 在线时协议帧只走 TCP，串口不再同步输出 |
| 配置快照字段调整 | `voice_*` 全部移除；快照不含 `ui_lang` / `fun_key1` / `fun_key2` / `device_name` |
| `work_mode` 合法域收紧 | 仅 `0~1`（USB / BLE） |

---

## 2. 通信链路

### 2.1 USB CDC

USB CDC 是最简单、最稳定的调试和配置方式。

- ESP32-S3 原生 USB 控制器；
- USB D- 为 IO19，USB D+ 为 IO20，参考 [PINOUT.md](./PINOUT.md#L60-L67)；
- 固件构建选项（[platformio.ini](./platformio.ini#L43-L49)）：
  - `ARDUINO_USB_MODE=0`（TinyUSB CDC，不是硬件 HWCDC）
  - `ARDUINO_USB_CDC_ON_BOOT=1`
- **主机必须断言 DTR**：TinyUSB CDC 下固件的 `USBCDC::write()` 在 host 未拉高 DTR 时会静默丢弃全部输出。App 打开串口后必须设置 DTR/RTS（Rust `serialport`：`write_data_terminal_ready(true)`；pyserial 默认已拉高，无需处理），否则固件能收到请求但 App 收不到任何回复和日志；
- `main.cpp` 中使用 `Serial.begin(115200)` 初始化，见 [main.cpp](./src/main.cpp#L24-L30)。

CDC 本身不依赖波特率，桌面 App 可以按 115200 打开。实际串口枚举时应优先匹配 USB VID `0x303A`。

USB 串口同时承载两类内容：

```text
[I]MAIN: MainTask started
{"cmd":135,"seq":1,"status":0,"data":{...}}
```

日志和协议会混流。App 应按行读取后只处理以 `{` 开头（严格说是「首个非空白字符为 `{`」）的行，其他行作为日志丢弃。不要用固定字节数直接拆包。

### 2.2 WiFi、UDP 发现和 TCP 控制

WiFi 相关配置字段：

- `wifi_switch`：是否启用 WiFi；
- `connect_host`：是否允许连接桌面 App；
- `wifi_ssid`：WiFi 名称；
- `wifi_password`：WiFi 密码。

只有满足以下条件时，固件才会维持 WiFi 并启动桌面 App 发现（[WiFiManager::isEnabled](./src/network/WiFiManager.cpp#L54-L59)）：

```text
wifi_switch = 1
work_mode != 1        # 1 = BLE，BLE 模式下 WiFi 常关
```

`connect_host` 为 0 时 WiFi 仍可工作（HA / NTP），但不会发起 UDP 发现（[DiscoveryService.cpp](./src/network/DiscoveryService.cpp#L40-L54)）。

#### UDP 发现流程

设备在 UDP `30001` 端口发送：

```text
FUNKEYBOARD_DISCOVER
```

桌面 App 监听该端口后，回复：

```text
FUNKEYBOARD_HERE
```

设备收到回复后，提取桌面 App 的 IP，并通过回调连接 TCP `30000`。

当前实现的发现参数（[DiscoveryService.cpp](./src/network/DiscoveryService.cpp#L20-L29)）：

- UDP 端口：`30001`；
- 广播地址：`255.255.255.255`；
- 单轮超时：`800ms`；
- 最多发送 3 轮；
- 无应答时回退 IP：`192.168.31.1`。

> 注意：设备是 UDP 广播的发送方，桌面 App 是 `FUNKEYBOARD_HERE` 的回复方。不是桌面 App 主动广播 `FUNKEYBOARD_DISCOVER`。

#### TCP 控制通道

设备主动连接桌面 App 的 TCP `30000` 端口：

```text
设备 WiFi IP  ->  桌面 App IP:30000
```

TCP 收到的一行 JSON 直接交给 `SerialProtocol::handleTcpLine()` 解析，发送协议帧也复用 `SerialProtocol::sendDocument()`（[TcpChannel.cpp](./src/network/TcpChannel.cpp#L100-L214)）。

**连接建立时固件会主动推送一次 `0x10` Profile 状态**（含 8 个 Profile 的名称/图标元数据），App 可把它当作「设备已就绪」的信号（[TcpChannel.cpp](./src/network/TcpChannel.cpp#L128-L144)）。

当前 TCP 没有认证和加密层。如果局域网不可信，不能把 WiFi 密码、腾讯云 SecretKey 等配置明文暴露给不可信客户端。

### 2.3 通道选择规则（重要）

`SerialProtocol::sendDocument()` 的语义是「帧只发对端所在通道」（[SerialProtocol.cpp](./src/protocol/SerialProtocol.cpp#L130-L154)）：

```text
TCP 已连接（line sink 非空） → 帧只写 TCP，串口不镜像
TCP 未连接（sink 为空）     → 帧只写串口
```

对 App 的含义：

- 如果 App 同时开着串口和 TCP，那么 **TCP 一连上，串口就收不到任何协议帧**（日志仍会从串口输出）；
- 因此 App 应二选一：要么固定用 USB，要么在 WiFi 模式下只用 TCP；
- 收到设备 TCP 连接后，不要继续在串口上等待响应。

### 2.4 重连和离线恢复

TCP 没有 App → 固件的断线通知指令，所有重连由固件内部状态机驱动。App 端在心跳连续失败后只需**保持 TCP `30000` 监听**并继续按 `FUNKEYBOARD_HERE` 应答 UDP `30001` 探测。

固件侧的重连链路（[TcpChannel.cpp](./src/network/TcpChannel.cpp#L100-L214)）：

```text
WiFi 已连接
   └─ TcpChannel::process
        ├─ State::Idle       → 立即触发 DiscoveryService::start（无 delay）
        ├─ State::Connecting → 单次 connect 超时 5s（kTcpConnectTimeoutMs）
        │                       超时后回到 Idle 并 stop UDP，重新发现
        └─ State::Connected  → client->connected() 失效 = link lost
                                 ├─ last_disconnect_ms_ 置位
                                 ├─ 期间 WiFi 仍在线 + Discovery 重新发现 → 回到 Idle
                                 └─ 持续 15s 未恢复（kTcpReviveWifiAfterMs）
                                       └─ WiFiManager::scheduleConnect()
                                              触发 WiFi 整体重连
```

关键常量（[TcpChannel.cpp](./src/network/TcpChannel.cpp#L24-L28)）：

| 常量                    |      值 | 含义                                                    |
| ----------------------- | ------: | ------------------------------------------------------- |
| `kTcpConnectTimeoutMs`  |  `5000` | 单次 TCP connect 超时                                   |
| `kTcpReconnectDelayMs`  |  `2000` | **当前未在状态机中使用**（Idle 直接重新发现，无 delay） |
| `kTcpReviveWifiAfterMs` | `15000` | TCP 断开超过该时长未恢复 → 强制重启 WiFi                |

#### WiFi 重连状态机

[WiFiManager.cpp](./src/network/WiFiManager.cpp#L21-L25) 维护独立的 WiFi 重连：

| 常量                    |      值 | 含义                        |
| ----------------------- | ------: | --------------------------- |
| `kWifiRetryIntervalMs`  |  `5000` | 失败重试间隔                |
| `kWifiConnectTimeoutMs` | `10000` | 单次 connect 超时           |
| `kWifiLinkGraceMs`      | `15000` | 断链后给 STA 自恢复的宽限期 |

状态机：

```text
Idle ──scheduleConnect──> WaitingRetry
                              │  每 5s 一次
                              ▼
                          Connecting ──WL_CONNECTED──> Connected
                              │  10s 超时                    │
                              └──回 WaitingRetry            ▼
                                                  WL_LOST
                                                     │  给 15s 宽限
                                                     │   ├─ WL_CONNECTED 恢复 → 清 link_lost_ms_
                                                     │   └─ 超时 → disconnect(true) + WiFi OFF
                                                     │            → WaitingRetry（下一拍立即重试）
```

断链恢复后回调 [WiFiManager.cpp](./src/network/WiFiManager.cpp#L252-L264) 会重新触发 `on_connected_` 回调，进而再次启动 UDP 发现并重连 TCP。

---

## 3. 帧格式

### 3.1 请求：App → 固件

```json
{ "cmd": 7, "seq": 1, "data": {} }
```

字段：

| 字段   | 类型    | 必填 | 说明                                |
| ------ | ------- | ---: | ----------------------------------- |
| `cmd`  | integer |   是 | 命令 ID                             |
| `seq`  | integer |   否 | App 生成的请求序号；省略时按 0 处理 |
| `data` | object  |   否 | 命令参数；GET 类命令通常省略        |

### 3.2 响应：固件 → App

成功响应：

```json
{"cmd":135,"seq":1,"status":0,"data":{...}}
```

失败响应：

```json
{ "cmd": 135, "seq": 1, "status": 1, "error": "unknown command" }
```

一般约定：

```text
响应 cmd = 请求 cmd | 0x80
```

例如：

```text
0x01 → 0x81
0x03 → 0x83
0x08 → 0x88
0x10 → 0x10（例外，见 §3.5）
```

### 3.3 主动推送

固件主动发送的帧通常使用：

```json
{"cmd":135,"seq":0,"status":0,"data":{...}}
```

`seq=0` 表示这条消息不是某个 App 请求的同步响应。App 应单独处理主动推送，不应把它与请求响应放入同一个待匹配队列。

当前已实现的主动帧：

| 命令                   | 触发条件                                                          |
| ---------------------- | ----------------------------------------------------------------- |
| `0x87` 配置快照        | `0x08` 修改后至少一个字段实际发生变化                              |
| `0x10` Profile 状态    | TCP 连接建立、`0x11` 图标上传/清除成功、`0x15` 名称修改成功        |
| `0x0F` 音乐控制        | 设备音乐二级页的「上一首 / 播放暂停 / 下一首」被操作               |

### 3.4 行解析、长度限制与错误帧

固件以 `\n` 结束一帧，忽略 `\r`，最大行长度为 6144 字节（容纳 ≤4KB PNG 的 Base64 图标上传），见 [SerialProtocol.cpp](./src/protocol/SerialProtocol.cpp#L36-L73) 与 [TcpChannel.h](./src/network/TcpChannel.h#L61-L69)。

超过 6144 字节的行会被整行丢弃，**不会返回任何错误帧**。App 必须自行控制单行长度。

JSON 解析失败或缺少 `cmd` 时，固件返回（`cmd=0` 是固件内部占位，响应为 `0x80`）：

```json
{ "cmd": 128, "seq": 0, "status": 1, "error": "json parse error" }
```

或：

```json
{ "cmd": 128, "seq": 0, "status": 1, "error": "missing 'cmd' field" }
```

未知命令返回：

```json
{ "cmd": 139, "seq": 1, "status": 1, "error": "unknown command" }
```

App 应始终按 `cmd`、`seq`、`status` 解析，不要依赖响应字段的固定位置。

> ⚠️ 已知实现细节：命令处理器在参数校验失败时，通常会**先发送一条带具体 `error` 的失败帧并返回 `-1`**，而协议层把 `-1` 当作「无处理器」，随后**再补发一条 `unknown command` 失败帧**（同 `cmd|0x80`、同 `seq`）。因此 App 可能在同一 `seq` 上连续收到两条失败帧，第一条带有真实原因。建议：收到首条失败帧即结束等待，后续同 `seq` 失败帧直接丢弃。

### 3.5 非标准响应布局（重要）

以下响应的业务字段**不在 `data` 内**，而在顶层，并且不一定带 `status`：

| 命令               | 响应布局                                                                 |
| ------------------ | ------------------------------------------------------------------------ |
| `0x03`             | `{"cmd":131,"seq":N,"status":0,"device_info":{...}}`                     |
| `0x0B`（查询）     | `{"cmd":139,"seq":N,"status":0,"firmware":{...}}`                        |
| `0x05`             | `{"cmd":133,"seq":N,"status":0,"profile":N,"fun_key1":N,"fun_key2":N,"keymap":[...]}` |
| `0x0F`             | `{"cmd":15,"seq":0,"music_control":{"action":"..."}}`（无 `status`）      |
| `0x10`             | `{"cmd":16,"seq":N,"profile_state":{...},"profiles":[...]}`（无 `status`） |

App 解析时应先按 `cmd` 分流，再决定读取顶层字段还是 `data` 字段。

---

## 4. 命令总览

命令枚举见 [SerialProtocol.h](./src/protocol/SerialProtocol.h#L24-L48)。

|     ID | 命令名                  | 方向       | 当前状态       | 用途                                |
| -----: | ----------------------- | ---------- | -------------- | ----------------------------------- |
| `0x01` | `CMD_CONF_VERSION_GET`  | App → 固件 | 已接通         | 查询配置结构版本                    |
| `0x02` | `CMD_CONF_VERSION_SET`  | App → 固件 | 已接通         | 写入配置结构版本                    |
| `0x03` | `CMD_DEVICE_INFO_GET`   | App → 固件 | 已接通         | 查询设备信息                        |
| `0x04` | `CMD_DEVICE_INFO_SET`   | App → 固件 | 已接通         | 修改设备名或序列号                  |
| `0x05` | `CMD_KEYMAP_GET`        | App → 固件 | 已接通         | 读取指定/当前 Profile 的键映射      |
| `0x06` | `CMD_KEYMAP_SET`        | App → 固件 | 已接通         | 写入当前 Profile 的键映射           |
| `0x07` | `CMD_CONFIG_GET`        | App → 固件 | 已接通         | 读取配置全量快照                    |
| `0x08` | `CMD_CONFIG_SET`        | App → 固件 | 已接通         | 增量修改配置                        |
| `0x09` | `CMD_KEY_EVENT`         | 固件 → App | 仅定义         | 预留的物理按键上报                  |
| `0x0A` | `CMD_HEARTBEAT`         | 双向       | 已接通         | App 主动探测设备在线                |
| `0x0B` | `CMD_FIRMWARE_INFO`     | App → 固件 | 已接通         | 查询固件或触发 OTA                  |
| `0x0C` | ~~`CMD_VOICE_TEXT`~~    | —          | **已移除**     | 语音文本推送（功能已删除）          |
| `0x0D` | `CMD_PC_STATUS`         | App → 固件 | 已接通         | 推送 PC 状态 / 配置状态掩码         |
| `0x0E` | `CMD_MUSIC_STATUS`      | App → 固件 | 已接通         | 推送音乐播放器状态                  |
| `0x0F` | `CMD_MUSIC_CONTROL`     | 固件 → App | 已接通         | 推送上一首、播放/暂停、下一首       |
| `0x10` | `CMD_PROFILE_STATE`     | 双向       | 已接通         | 查询或推送 Profile 状态与列表       |
| `0x11` | `CMD_PROFILE_ICON_SET`  | App → 固件 | 已接通         | 上传或删除 Profile 图标             |
| `0x12` | `CMD_HA_STATUS`         | 固件 → App | 仅定义         | 预留的 HA 状态推送                  |
| `0x13` | `CMD_TIME_SET`          | App → 固件 | 已接通         | 写入系统时间（epoch + tz）          |
| `0x14` | `CMD_FIRMWARE_DOWNLOAD` | App → 固件 | 已接通         | 复位进 USB 下载模式（烧录）         |
| `0x15` | `CMD_PROFILE_NAME_SET`  | App → 固件 | 已接通         | 设置 / 清除 Profile 名称            |
| `0x16` | `CMD_AUDIO_FILE`        | App → 固件 | 已接通         | 音效文件管理（list/begin/data/end/abort/delete） |
| `0x17` | `CMD_AUDIO_PAD`         | App → 固件 | 已接通         | 音效板绑定与播放（get/set/play/stop） |

命令注册表最多支持 64 个命令，使用 FreeRTOS 临界区保护，见 [CommandRegistry.h](./src/protocol/CommandRegistry.h#L30-L64)。

---

## 5. 配置读写

配置字段定义在 [DeviceSettings.h](./src/config/DeviceSettings.h#L20-L69)，配置快照由 [cmd_config.cpp](./src/protocol/commands/cmd_config.cpp#L36-L70) 序列化。

### 5.1 读取配置：`0x07`

请求：

```json
{ "cmd": 7, "seq": 1 }
```

响应（顶层 `status`，业务字段在 `data`）：

```json
{
  "cmd": 135,
  "seq": 1,
  "status": 0,
  "data": {
    "wifi_switch": 1,
    "connect_host": 1,
    "wifi_ssid": "EKeys-Network",
    "wifi_password": "12345678",
    "work_mode": 0,
    "rgb_mode": 1,
    "rgb_single_color": 12,
    "rgb_click_mode": 0,
    "rgb_brightness": 80,
    "rgb_speed": 1,
    "tft_theme": 1,
    "tft_brightness": 75,
    "device_volume": 60,
    "audio_enable": 1,
    "power_mode": 0,
    "pc_status_mask": 0,
    "active_keymap_profile": 0,
    "active_profile_name": "\uf1eb",
    "active_profile_has_custom_icon": false
  }
}
```

字段说明：

| 字段                             | 类型   | 说明                                                          |
| -------------------------------- | ------ | ------------------------------------------------------------- |
| `wifi_switch`                    | int    | `0` 关闭，`1` 开启                                            |
| `connect_host`                   | int    | 是否允许固件主动连接桌面 App                                  |
| `wifi_ssid`                      | string | WiFi 名称，最大 32 字节                                       |
| `wifi_password`                  | string | WiFi 密码，最大 64 字节                                       |
| `work_mode`                      | int    | `0` USB、`1` BLE                                              |
| `rgb_mode`                       | int    | RGB 灯效模式，取值 `0~8`（见 §5.2）                            |
| `rgb_single_color`               | int    | 24 色调色板索引，固件按 `% 24` 取色                            |
| `rgb_click_mode`                 | int    | 点击高亮模式：`0` 关闭、`1` 单色、`2` 渐变（当前同单色）       |
| `rgb_brightness`                 | int    | RGB 亮度百分比，建议 `0~100`                                   |
| `rgb_speed`                      | int    | 动态灯效变化速度：`0` 慢、`1` 中（默认）、`2` 快（见 §5.2）     |
| `tft_theme`                      | int    | 主页主题：`1` 经典翻页（默认）、`2` 暗夜玻璃                  |
| `tft_brightness`                 | int    | 屏幕亮度，范围 `5~100`                                        |
| `device_volume`                  | int    | 设备音量百分比，建议 `0~100`（内部映射为 0~21 档）             |
| `audio_enable`                   | int    | 音频总开关：`0` 静音、`1` 允许发声                             |
| `power_mode`                     | int    | `0` 正常、`1` 低功耗、`2` 浅休眠、`3` 深休眠（暂按正常处理）   |
| `pc_status_mask`                 | int    | PC 状态显示位掩码（32 位）                                     |
| `active_keymap_profile`          | int    | 当前 Profile，`0~7`                                           |
| `active_profile_name`            | string | 当前 Profile 显示名；未自定义时为内置 LVGL 符号字符            |
| `active_profile_has_custom_icon` | bool   | 当前 Profile 是否有自定义图标                                 |

说明：

- 快照**不含** `ui_lang`、`fun_key1`、`fun_key2`、`device_name`、`serial_number`。这些字段分别通过设备 UI、`0x06`、`0x04` 维护；
- `active_profile_name` 在未通过 `0x15` 设置名称时，返回的是 LVGL 内置符号（私有区字符，形如 `"\uf1eb"`），App 应结合 `0x10` 的 `is_custom_name` 判断是否可展示。

### 5.2 `rgb_mode` 与 `rgb_speed` 取值

与固件 `RGBMode` 枚举同序（[RGBLightControl.h](./src/rgb/RGBLightControl.h#L25-L36)），App 端只应提供 `0~8`：

| 值  | 模式 | 说明                                      |
| --- | ---- | ----------------------------------------- |
| 0   | 关闭 | 无背景灯效（点击高亮仍独立生效）          |
| 1   | 单色 | 使用 `rgb_single_color` 调色板索引        |
| 2   | 彩虹 | 色相沿灯带铺开并随时间流动                |
| 3   | 彩浪 | 彩虹 + 沿灯带传播的亮度波                 |
| 4   | 循环 | 整条灯同色，色相循环                      |
| 5   | 电平 | 亮度条（按 `rgb_brightness` 点亮前 N 颗） |
| 6   | 火焰 | 随机闪烁的暖色                            |
| 7   | 脉冲 | 单色呼吸                                  |
| 8   | 拾音 | 麦克风 16 频段能量驱动 11 颗灯            |

> 原 `9=矩阵律动`、`10=频率渐变` 已移除。固件渲染层把 `>8` 一律按 `8=拾音` 处理，但配置快照仍回显写入值。

`rgb_speed` 控制**时间驱动**灯效的变化速度（[RGBSpeed](./src/rgb/RGBLightControl.h#L38-L49)）：

| 值  | 档位 | 动画时间倍率 | 典型效果                                    |
| --- | ---- | ------------ | ------------------------------------------- |
| 0   | 慢   | 0.5x         | 彩虹/循环慢速流动，彩浪约 10s 一周，呼吸约 2s |
| 1   | 中   | 1x（默认）   | 与原固件节奏一致（彩浪约 5s 一周，呼吸约 1s） |
| 2   | 快   | 2x           | 彩虹/循环快速流动，火焰闪烁更急促            |

- 仅对 `2=彩虹`、`3=彩浪`、`4=循环`、`6=火焰`、`7=脉冲` 生效；
- `1=单色`、`5=电平` 为静态灯效，`8=拾音` 由麦克风频谱驱动，均不受速度档位影响；
- 缺省（`config.ini` 无该键或值越界）按 `1=中` 处理。

### 5.3 修改配置：`0x08`

请求中的 `data.config` 是增量对象，只发送需要修改的字段：

```json
{
  "cmd": 8,
  "seq": 2,
  "data": {
    "config": {
      "tft_brightness": 50,
      "device_volume": 70
    }
  }
}
```

成功时，固件先返回：

```json
{ "cmd": 136, "seq": 2, "status": 0 }
```

如果至少一个字段实际发生变化，固件随后主动推送配置快照：

```json
{
  "cmd": 135,
  "seq": 0,
  "status": 0,
  "data": {
    "...": "完整配置"
  }
}
```

如果 App 发送的值与当前配置相同，则**不推送** `0x87` 快照。

主要副作用（[AppContext::applyUiSideEffects](./src/app/AppContext.cpp#L137-L160)）：

- `tft_theme`：立即切换主页布局主题（`1` 经典翻页、`2` 暗夜玻璃）；
- `tft_brightness`：立即调整屏幕背光；若处于省电空闲态，空闲态逻辑优先；
- `device_volume` / `audio_enable`：立即调整扬声器音量 / 总静音；
- `rgb_*`：立即重建 RGB 灯效参数；
- `work_mode`：重建 USB/BLE 键盘后端（BLE 模式同时关闭 WiFi）；
- `active_keymap_profile`：重新加载对应 Profile 的键映射；
- `wifi_switch` / `wifi_ssid` / `wifi_password` / `work_mode`：触发 WiFi 重连或关闭；
- 其他字段：写入配置存储，并刷新固件内部状态。

配置修改入口见 [cmd_config.cpp](./src/protocol/commands/cmd_config.cpp#L91-L143)，具体字段解析见 [parseConfigSetCommand.cpp](./src/config/parseConfigSetCommand.cpp#L42-L319)。

### 5.4 配置校验规则

| 字段                               | 当前固件行为                                                   |
| ---------------------------------- | -------------------------------------------------------------- |
| `tft_theme`                        | 仅接受 `1~2`，越界忽略该字段（缺键/越界配置按 `1=经典翻页` 加载） |
| `tft_brightness`                   | 小于 5 钳制为 5，大于 100 钳制为 100                           |
| `work_mode`                        | 仅接受 `0~1`，越界忽略该字段                                   |
| `active_keymap_profile`            | 仅接受 `0~7`，越界忽略该字段                                   |
| `wifi_switch`、`connect_host`      | 归一化为 `0/1`                                                 |
| `wifi_ssid`、`wifi_password`       | 按容量截断：SSID ≤32 字节，密码 ≤64 字节                       |
| `rgb_mode`                         | 不校验，原样存入（渲染层 `>8` 按 `8` 处理）                    |
| `rgb_single_color`                 | 不校验，渲染时按 `% 24` 取色                                    |
| `rgb_click_mode`                   | 不校验，`0` 关闭、非 0 视为开启点击高亮                        |
| `rgb_brightness`                   | 不校验，渲染层 `>100` 按 100 处理                               |
| `rgb_speed`                        | 仅接受 `0~2`，越界忽略该字段（缺键/越界配置按 `1=中` 加载）     |
| `device_volume`                    | 不校验，内部映射为 0~21 档                                      |
| `power_mode`                       | 不校验，仅 `1` 低功耗、`2` 浅休眠生效，其余按正常处理           |
| `pc_status_mask`                   | 按 32 位无符号写入并持久化                                     |
| 未知字段                           | 忽略，不影响请求结果                                           |

配置修改在内存层通过一次 `mutateSettings()` 完成，持久化会批量写入 `/config.ini`。因此协议层看起来是一次请求，但文件写入不是事务式的强一致提交。

### 5.5 设备本地修改不会推送

配置只在**协议 `0x08` 导致实际变化**后推送 `0x87`。用户在设备设置屏改亮度/音量/灯效/语言时，固件只更新本机状态与 `config.ini`，**不会**主动发送任何协议帧。

App 若需要保持同步，应：

- 定期（或切页时）发送 `0x07` 拉取快照；或
- 在设备端修改后由用户重新进入 App 设置页触发刷新。

---

## 6. 设备信息、版本、固件升级与下载模式

### 6.1 设备信息：`0x03`

请求：

```json
{ "cmd": 3, "seq": 1 }
```

响应（注意字段在顶层 `device_info`）：

```json
{
  "cmd": 131,
  "seq": 1,
  "status": 0,
  "device_info": {
    "device_name": "EKeys",
    "device_id": "AABBCCDDEEFF",
    "firmware_version": "0.6.0",
    "protocol_version": 1,
    "protocol_minor": 0,
    "config_version": 1
  }
}
```

- `device_id` 为 12 位大写十六进制，由 ESP32 eFuse MAC 生成；
- `protocol_version` / `protocol_minor` 用于协议兼容判定（只比较 MAJOR）；
- `config_version` 为配置结构版本，与协议版本独立；
- `device_name` 优先返回 `0x04` 写入的持久化值，空则回默认 `EKeys`；
- 固件版本常量见 [DeviceIdentity.h](./src/protocol/DeviceIdentity.h#L23-L30)；
- 处理实现见 [cmd_device_info.cpp](./src/protocol/commands/cmd_device_info.cpp#L40-L66)。

### 6.2 修改设备信息：`0x04`

请求：

```json
{
  "cmd": 4,
  "seq": 2,
  "data": {
    "device_name": "My EKeys",
    "serial": "EK-001"
  }
}
```

`device_name` 和 `serial` 至少提供一个，两个字段都可以修改。单个字符串最大 32 字节。

响应：

```json
{
  "cmd": 132,
  "seq": 2,
  "status": 0,
  "device_info": {
    "device_name": "My EKeys",
    "serial": "EK-001"
  }
}
```

实现见 [cmd_device_info.cpp](./src/protocol/commands/cmd_device_info.cpp#L68-L123)。

### 6.3 配置版本：`0x01/0x02`

查询：

```json
{ "cmd": 1, "seq": 1 }
```

响应：

```json
{ "cmd": 129, "seq": 1, "status": 0, "data": { "version": 1 } }
```

设置：

```json
{ "cmd": 2, "seq": 2, "data": { "version": 1 } }
```

`version` 合法范围是 `0~65535`。查询读取的是运行时实际保存的配置版本，不是固定返回常量。

实现见 [cmd_firmware.cpp](./src/protocol/commands/cmd_firmware.cpp#L35-L84)。

### 6.4 固件信息：`0x0B`

无 `data.url` 时查询固件信息：

```json
{ "cmd": 11, "seq": 1 }
```

响应（字段在顶层 `firmware`）：

```json
{
  "cmd": 139,
  "seq": 1,
  "status": 0,
  "firmware": {
    "version": "0.6.0",
    "device": "EKeys",
    "protocol_version": 1,
    "protocol_minor": 0,
    "build_date": "Nov 30 2026",
    "build_time": "12:00:00"
  }
}
```

### 6.5 OTA 升级

携带 URL 和 MD5 时，固件将 `0x0B` 解释为 OTA 触发：

```json
{
  "cmd": 11,
  "seq": 2,
  "data": {
    "url": "http://192.168.31.1/firmware.bin",
    "checksum": "0123456789abcdef0123456789abcdef"
  }
}
```

协议约定：

- `checksum` 必须是 32 位十六进制 MD5 字符串；缺失或格式错误立即返回失败（`missing 32-hex 'checksum' (md5)`）；
- 固件先回 `cmd=0x8B` 的成功响应，`delay(100)` 后开始阻塞下载；
- 下载过程流式计算 MD5，**校验通过才写入完成态**；校验失败调用 `Update.abort()`，当前固件保持不变；
- 成功写入后自动重启；
- 下载阶段使用 HTTP 明文，整体超时 120s、无数据超时 15s（[Upgrade.cpp](./src/upgrade/Upgrade.cpp#L60-L215)）；
- OTA 期间固件不处理任何协议请求，App 应把超时阈值放宽到 2~3 分钟。

触发前应确保 `url` 可被 ESP32 访问，且 OTA 分区足够容纳新固件（分区表见 [partitions-16MB.csv](./partitions-16MB.csv)）。

### 6.6 下载模式：`0x14`

请求（无参数）：

```json
{ "cmd": 20, "seq": 2 }
```

固件先回：

```json
{ "cmd": 148, "seq": 2, "status": 0, "data": {} }
```

随后把 `RTC_CNTL_FORCE_DOWNLOAD_BOOT` 写入 RTC 寄存器并立即软复位，ROM bootloader 进入 **USB-Serial-JTAG 下载模式**（[cmd_firmware.cpp](./src/protocol/commands/cmd_firmware.cpp#L129-L143)）。

App 端注意：

- 该操作必须通过 USB 进行，WiFi/TCP 下复位后连接会直接断开；
- 复位后 CDC 串口会消失，主机应以 `esptool` / `idf.py flash` 重新枚举下载口；
- 该命令无鉴权，任何能发串口数据的程序都能触发；桌面 App 应在 UI 上做二次确认。

---

## 7. 键映射、Profile、图标与名称

### 7.1 键映射：`0x05/0x06`

#### 查询键映射

请求（`data.profile` 可选，`0~7`；省略时返回当前激活 Profile）：

```json
{ "cmd": 5, "seq": 1, "data": { "profile": 0 } }
```

响应（业务字段全部在顶层）：

```json
{
  "cmd": 133,
  "seq": 1,
  "status": 0,
  "profile": 0,
  "fun_key1": 1,
  "fun_key2": 0,
  "keymap": [
    {
      "physical": 1,
      "normal": "Ctrl+Shift+A",
      "macro": "",
      "text": "",
      "function": "",
      "combo1_normal": "",
      "combo1_text": "",
      "combo1_function": "",
      "combo2_normal": "",
      "combo2_text": "",
      "combo2_function": ""
    },
    {
      "physical": 2,
      "normal": "b",
      "macro": "h:30+i:60",
      "text": "",
      "function": "MEDIA_PLAY",
      "combo1_normal": "Ctrl+c",
      "combo1_text": "",
      "combo1_function": "",
      "combo2_normal": "",
      "combo2_text": "",
      "combo2_function": ""
    }
  ]
}
```

- 每个 Profile 有 11 个物理键，`physical` 范围为 `1~11`，顺序固定；
- `profile` 回显实际返回的 Profile 索引，App 应按该字段对齐；
- 顶层 `fun_key1` / `fun_key2`：FUN 组合键配置，`0~11`，`0` = 未配置；
- 如果 `keymap{N}.ini` 缺失或为空，固件返回**默认映射** `a~k`（与设备实际行为一致）；
- `combo1_*` / `combo2_*`：FUN 组合层输出（见下方触发语义）；
- `macro` 以 `+` 拼接，步骤内用 `:ms` 表示间隔；`normal` 以 `+` 拼接同时按下的键；
- `data.profile` 越界返回 `profile out of range` 失败帧。

#### 通道优先级（单击）

```text
function > text > normal > macro
```

- `function`：内置功能串或单槽组合键。非空时其余字段被忽略；
  - 内置功能串（按键直接跳转二级页、不发 HID）：`KEY_FUNCTION_PAGE_PC`、`KEY_FUNCTION_PAGE_MUSIC`、`KEY_FUNCTION_PAGE_AUDIO`、`KEY_FUNCTION_PAGE_KEYMAP`、`KEY_FUNCTION_PAGE_SETTING`、`KEY_FUNCTION_PAGE_HA`（[MainTask.cpp](./src/tasks/MainTask.cpp#L380-L417)）；
  - 其它值会按组合键/单键解析后发送 HID；
- `text`：文本注入，按键按下时整串输出一次；仅支持 ASCII（HID 键盘限制），上限 128 字符，超出截断；
- `normal`：普通键/组合键序列，最多 6 段，`+` 分隔；修饰键名大小写不敏感（`Ctrl`/`Control`、`Shift`、`Alt`/`Option`、`Win`/`GUI`/`Meta`/`Cmd`）；字母建议小写（大写字母会按普通键规则附带 Shift）；
- `macro`：宏序列，最多 5 步，每步 `键名[:间隔ms]`；无后缀默认 20ms，间隔 clamp 到 `0~60000`；触发时逐步 `press → 等待 → release` **阻塞播放**；宏只在单击层存在。

#### FUN 组合触发语义

FUN 键在设备端「设置二级页 → FUN键 1 / FUN键 2」或 `0x06` 的 `fun_key1` / `fun_key2` 字段配置（`0` = 关闭；两个 FUN 键是两个独立的组合层）：

- 任一 FUN 键**先按住**，其它键在 FUN 按住期间按下 → 触发该键的 `combo1_*`（FUN1 层）或 `combo2_*`（FUN2 层）组合输出；松开该键 → 释放组合输出。两个 FUN 键同时按住时 FUN1 层优先；
- 其它键先按下（已触发单击输出）后再按 FUN → 不追加组合，保持单击状态；
- 组合层内某键未配置组合输出时，回落单击通道；
- FUN 键本身按下/松开不产生任何 HID 输出；
- 组合层内部优先级与单击相同：`function > text > normal`（无宏通道）；组合层与单击通道互相独立存储、互不影响。

#### 写入键映射

```json
{
  "cmd": 6,
  "seq": 2,
  "data": {
    "fun_key1": 1,
    "fun_key2": 0,
    "keymap": [
      {
        "physical": 1,
        "normal": "a+b",
        "macro": "",
        "text": "",
        "function": "",
        "combo1_normal": "",
        "combo1_text": "",
        "combo1_function": "",
        "combo2_normal": "",
        "combo2_text": "",
        "combo2_function": ""
      },
      {
        "physical": 2,
        "normal": "Ctrl+c",
        "macro": "",
        "text": "",
        "function": "",
        "combo1_normal": "Ctrl+Shift+c",
        "combo1_text": "",
        "combo1_function": "",
        "combo2_normal": "",
        "combo2_text": "",
        "combo2_function": ""
      },
      {
        "physical": 3,
        "normal": "",
        "macro": "h:30+i:60",
        "text": "",
        "function": "",
        "combo1_normal": "",
        "combo1_text": "",
        "combo1_function": "",
        "combo2_normal": "",
        "combo2_text": "",
        "combo2_function": ""
      }
    ]
  }
}
```

规则：

- **只写入当前激活 Profile**，没有 `profile` 参数。要编辑其它 Profile，请先用 `0x08` 切换 `active_keymap_profile`；
- 只提交数组内的键，未出现的键保持原值（`keymap` 数组可只带部分 `physical`）；
- `physical` 必须为 `1~11`，越界项被跳过；
- 至少要有一个合法物理键映射，否则返回 `no valid key mapping`；
- `fun_key1` / `fun_key2` 为**可选**字段：出现时校验 `0~11` 并持久化到 `config.ini [system]`，缺省保持现值，越界返回 `fun_key out of range (0~11)`；
- 处理顺序：先更新内存与 `KeyResolver` 并回 ACK，再批量落盘 `keymap{N}.ini` / `config.ini`；落盘失败只记日志（运行时已生效，下次 `0x05` 以设备实际为准）；
- SPIFFS 原子写实测约 4s（`keymap{N}.ini` + `config.ini`），因此 ACK 先回、落盘后才阻塞主任务；App 仍应把 `0x06` 的响应超时设为 ≥5s。

实现见 [cmd_keymap.cpp](./src/protocol/commands/cmd_keymap.cpp#L146-L423)。

### 7.2 Profile 状态：`0x10`

App 查询当前 Profile：

```json
{ "cmd": 16, "seq": 3 }
```

当前固件返回（注意：`cmd` 仍为 `16`，无 `status`，字段在顶层）：

```json
{
  "cmd": 16,
  "seq": 3,
  "profile_state": {
    "active_profile": 0,
    "profile_number": 1,
    "profile_name": "\uf1eb",
    "has_custom_icon": true,
    "icon_path": "/icon1.png"
  },
  "profiles": [
    {
      "profile": 0,
      "profile_number": 1,
      "profile_name": "\uf1eb",
      "is_custom_name": false,
      "has_custom_icon": true,
      "icon_path": "/icon1.png"
    },
    {
      "profile": 1,
      "profile_number": 2,
      "profile_name": "\uf001",
      "is_custom_name": false,
      "has_custom_icon": false
    }
  ]
}
```

要点：

- `profiles[]` 固定包含 8 个 Profile，只含名称与图标元数据，**不含键映射内容**；
- App 进入「键盘设置页」后再用 `0x05 + data.profile` 按需拉取选中方案的键映射；
- 无自定义图标时省略 `icon_path`；
- `profile_name` 未自定义时为 LVGL 内置符号字符；
- 主动推送时使用 `cmd=16`、`seq=0`；
- TCP 连接建立后会立即收到一次 `0x10`（`seq=0`）。

实现见 [cmd_profile.cpp](./src/protocol/commands/cmd_profile.cpp#L220-L267)。

### 7.3 Profile 图标：`0x11`

上传图标：

```json
{
  "cmd": 17,
  "seq": 4,
  "data": {
    "profile_icon": {
      "profile": 0,
      "clear": false,
      "png_base64": "iVBORw0KGgo..."
    }
  }
}
```

字段：

| 字段         | 说明                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `profile`    | Profile 索引，范围 `0~7`；省略时使用当前 Profile                                                                           |
| `clear`      | 为 `true` 时删除图标，不接收 Base64                                                                                        |
| `png_base64` | PNG 文件的 Base64 编码；需要 `clear=false`。解码后 PNG ≤ 4096 字节，宽高均 `1~48`（建议 48×48 带 alpha 通道），否则返回错误 |

成功响应：

```json
{
  "cmd": 145,
  "seq": 4,
  "status": 0,
  "data": {
    "profile": 0,
    "profile_number": 1,
    "has_custom_icon": true,
    "profile_name": "\uf1eb"
  }
}
```

成功后，固件还会主动推送一条 `cmd=16, seq=0` 的 Profile 状态，同时触发设备 UI 重推键映射视图，各屏（主页 / 键映射一级页 / 键映射二级页预览）重新加载并显示自定义图标。

校验失败示例（图标过大 / 尺寸超限 / 非法 PNG）：

```json
{
  "cmd": 145,
  "seq": 4,
  "status": 1,
  "error": "invalid png (max 48x48, 4KB)"
}
```

约束与实现（见 [cmd_profile.cpp](./src/protocol/commands/cmd_profile.cpp#L62-L216) / [ProfileIconImage.h](./src/utils/ProfileIconImage.h#L24-L37)）：

- PNG 解码后 ≤ 4096 字节，宽高均 `1~48`；**上传时即校验**，失败返回 `status=1`，不会落盘；
- 图标保存到 SPIFFS 根目录，路径为 `/icon{profile+1}.png`（Profile 0 → `/icon1.png`，Profile 7 → `/icon8.png`）；
- 协议行缓冲为 6144 字节：4KB PNG 的 Base64 约 5.5KB，可放入单行；
- 超过 6144 字节的请求行会被丢弃且无响应，App 端必须保证 PNG ≤4KB（含 Base64 后的整行 < 6KB）；
- 显示侧对存量/异常图标同样按 ≤4KB、≤48×48 判断，超限回退内置符号。

### 7.4 Profile 名称：`0x15`

设置名称（UTF-8，可中文）：

```json
{
  "cmd": 21,
  "seq": 5,
  "data": {
    "profile": 2,
    "name": "剪辑方案"
  }
}
```

清除自定义名称（回退内置符号名）：

```json
{ "cmd": 21, "seq": 5, "data": { "profile": 2, "name": "" } }
```

响应：

```json
{
  "cmd": 149,
  "seq": 5,
  "status": 0,
  "data": {
    "profile": 2,
    "profile_number": 3,
    "profile_name": "剪辑方案",
    "is_custom_name": true
  }
}
```

规则：

- `profile` 可选，省略时使用当前 Profile；
- `name` 必填（字符串，可为空串）；容量 32 字节（含 `\0`），超长按 UTF-8 字符边界截断；
- 先更新内存并回 ACK，再落盘 `config.ini [profile] profile_name_N`；落盘失败仅记日志；
- ACK 后固件主动推送 `0x10`（`seq=0`），App 可据此刷新方案列表。

实现见 [cmd_profile.cpp](./src/protocol/commands/cmd_profile.cpp#L269-L320)。

---

## 8. 心跳、PC 状态、音乐与时间

### 8.1 心跳：`0x0A`

App 定时发送：

```json
{ "cmd": 10, "seq": 3 }
```

固件响应：

```json
{
  "cmd": 138,
  "seq": 3,
  "status": 0,
  "data": {
    "timestamp": 123456,
    "device": "EKeys"
  }
}
```

建议 App：

1. 每 1~3 秒发送一次心跳（经验值，非协议硬约束）；
2. 连续多次未收到响应后判定离线；
3. `timestamp` 是设备开机后的 `millis()`，可用于粗略判断设备是否重启（数值回退视为重启）；
4. 固件不会主动周期发送心跳。

> 心跳由 `SerialProtocol` 自处理，不经过命令注册表；TCP 在线时心跳响应只走 TCP。

### 8.2 PC 状态：`0x0D`

推送 PC 状态到设备：

```json
{
  "cmd": 13,
  "seq": 1,
  "data": {
    "pc_status": {
      "network_connected": true,
      "cpu_usage_percent": 35.2,
      "memory_usage_percent": 61.8,
      "gpu_usage_percent": 12.5,
      "disk_io_percent": 4.1,
      "disk_space_percent": 68.0,
      "network_up_kbps": 120.5,
      "network_down_kbps": 880.2
    }
  }
}
```

支持字段：

- `network_connected`（bool）
- `cpu_usage_percent`（float，`%`）
- `memory_usage_percent`（float，`%`）
- `gpu_usage_percent`（float，`%`；设备 PC 状态二级页原「CPU 温度」槽位改显示 GPU 使用率）
- `disk_io_percent`（float，`%`）
- `disk_space_percent`（float，`%`，磁盘占用率）
- `network_up_kbps` / `network_down_kbps`（float）

未实现（推送会被静默忽略）：`caps_lock` / `num_lock` / `scroll_lock` / `on_ac_power` / `battery_percent`。

配置 PC 状态掩码：

```json
{
  "cmd": 13,
  "seq": 2,
  "data": {
    "pc_status": {
      "type": "config",
      "mask": 4294967295
    }
  }
}
```

- `type` 省略或为 `update` 时按状态推送处理；为 `config` 时只处理 `mask`；
- 两种分支都会回 `0x8D status=0`（无 `data`）。

实现见 [cmd_pc_status.cpp](./src/protocol/commands/cmd_pc_status.cpp#L36-L81)。

### 8.3 音乐状态：`0x0E`

App 推送播放器状态：

```json
{
  "cmd": 14,
  "seq": 1,
  "data": {
    "music_status": {
      "connected": true,
      "is_playing": true,
      "is_paused": false,
      "can_prev": true,
      "can_next": true,
      "position_ms": 125000,
      "duration_ms": 240000,
      "title": "Song Title",
      "artist": "Artist",
      "player": "PC MUSIC",
      "lyric_current": "current lyric",
      "lyric_next": "next lyric"
    }
  }
}
```

- `position_ms` / `duration_ms` 会被换算成秒后显示；
- 字符串按 UTF-8 安全截断到固定容量（标题 95、作者 63、播放器名 31、两句歌词各 159 字节）；
- 缺省值：`title` 缺省为 `WAITING FOR PLAYER`，`player` 缺省为 `PC MUSIC`；
- 固件只回 `0x8E status=0`，不返回数据。

实现见 [cmd_music.cpp](./src/protocol/commands/cmd_music.cpp#L60-L96)。

### 8.4 音乐控制：`0x0F`

设备音乐二级页上的按钮/旋钮操作会触发固件主动推送：

```json
{
  "cmd": 15,
  "seq": 0,
  "music_control": {
    "action": "toggle"
  }
}
```

动作值：

| 值       | 含义      |
| -------- | --------- |
| `prev`   | 上一首    |
| `toggle` | 播放/暂停 |
| `next`   | 下一首    |

实现位于 [SerialProtocol.cpp](./src/protocol/SerialProtocol.cpp#L170-L178)，触发链路在 [DisplayTask.cpp](./src/tasks/DisplayTask.cpp#L239-L252)。桌面 App 收到后应转换为系统媒体键（或走系统媒体 API），无需回包。

### 8.5 系统时间注入：`0x13`

把桌面 App 持有的系统时间注入主控，替代或优先于 NTP 同步：

```json
{
  "cmd": 19,
  "seq": 1,
  "data": {
    "epoch": 1757236200,
    "tz": "CST-8"
  }
}
```

字段：

- `epoch`：自 `1970-01-01 00:00:00 UTC` 起的秒数，整数；必填
- `tz`：POSIX TZ 字符串（如 `CST-8`、`UTC`），可选；省略或空字符串保持当前 TZ（默认 `CST-8`）

行为：

- 主控调用 `settimeofday()` 写入系统时间，`setenv("TZ", ...)` 切换时区；
- 写入后立即标记 `synced_ = true`，主屏 1s tick 刷新时间（`HH:MM:SS`）+ 日期 + 星期；日期/星期文本按设备 `ui_lang` 生成（中文 `09月08日`/`星期一`，英文 `SEP 08`/`MON`）；
- 若 NTP 同步尚未完成，写入即生效；若 NTP 已同步，请求后 SNTP 后续仍可能再次校时；
- 成功回 `{"cmd":147,"seq":N,"status":0,"data":{}}`；
- `epoch` 缺失时返回 `missing 'epoch'`。

实现见 [cmd_time.cpp](./src/protocol/commands/cmd_time.cpp#L22-L39) 与 [NtpSync.cpp](./src/network/NtpSync.cpp#L52-L79)。

---

## 9. 音效板：`0x16 / 0x17`

设备侧有 11 个物理键的音效板（Sound Pad）功能：音频文件存放在 SPIFFS 根目录，每个物理键可绑定一个文件，按键或协议触发即播放。音量复用配置里的 `device_volume`。

### 9.1 文件管理：`0x16`

`data.op` 分发六种操作。

#### list：列出音频文件

请求：

```json
{ "cmd": 22, "seq": 1, "data": { "op": "list" } }
```

响应：

```json
{
  "cmd": 150,
  "seq": 1,
  "status": 0,
  "data": {
    "files": [
      { "name": "kick.mp3", "size": 12345 },
      { "name": "snare.wav", "size": 8800 }
    ],
    "total_bytes": 4063232,
    "used_bytes": 153600,
    "free_bytes": 3909632
  }
}
```

- 只列出符合命名白名单的文件，最多 64 条；
- `name` 不含前导 `/`；
- `total_bytes` 为 SPIFFS 分区总量（约 3.875MB，与配置 / 键映射 / Profile 图标等共享）；

#### begin：开始上传

```json
{ "cmd": 22, "seq": 2, "data": { "op": "begin", "name": "kick.mp3", "size": 12345 } }
```

响应：

```json
{ "cmd": 150, "seq": 2, "status": 0, "data": { "received": 0, "free_bytes": 3909632 } }
```

校验：

- `name` 必须匹配 `^[a-z0-9_]{1,20}\.(mp3|wav)$`（最长 24 字符）；
- `size` 必须为 `1B ~ 2MB`；
- 空闲空间必须 ≥ `size + 64KB`；
- 同时只允许一个上传流，冲突返回 `another upload in progress`；
- 固件创建临时文件 `/<name>.part`（若已存在先删除）。

#### data：上传数据块

```json
{
  "cmd": 22,
  "seq": 3,
  "data": {
    "op": "data",
    "name": "kick.mp3",
    "index": 0,
    "b64": "SUQzBAAAAAA..."
  }
}
```

响应：

```json
{ "cmd": 150, "seq": 3, "status": 0, "data": { "received": 1024 } }
```

规则（[cmd_audio.cpp](./src/protocol/commands/cmd_audio.cpp#L248-L315)）：

- 每块二进制建议 `1024` 字节（Base64 约 1368 字符，远小于 6144 行缓冲）；
- `b64` 长度必须 `1~1400` 字符（约 ≤1050 字节解码后）；
- `index` 必须严格等于下一块序号（从 `0` 递增），乱序/重发返回 `block index mismatch`；
- 累计字节数不得超过 `begin` 声明的 `size`，超限会**立即终止上传并删除 `.part`**（`exceeds declared size`）；
- 写入失败返回 `write failed`。

> ⚠️ 由于 `index` 严格递增且无幂等重传，如果某个 `data` 的响应丢失，App **不能重发同一块**，应 `abort` 后重新 `begin` 上传。

#### end：提交

```json
{ "cmd": 22, "seq": 4, "data": { "op": "end", "name": "kick.mp3", "size": 12345 } }
```

响应：

```json
{ "cmd": 150, "seq": 4, "status": 0, "data": { "free_bytes": 3908608 } }
```

- `name` / `size` 必须与 `begin` 一致；
- `received` 必须精确等于 `size`，否则返回 `size mismatch`（不会自动提交）；
- 提交会把 `.part` 原子改名为终名（如已存在同名文件，先删旧文件）。

#### abort：取消上传

```json
{ "cmd": 22, "seq": 5, "data": { "op": "abort", "name": "kick.mp3" } }
```

响应：

```json
{ "cmd": 150, "seq": 5, "status": 0, "data": { "free_bytes": 3908608 } }
```

幂等：状态不匹配或文件不存在也返回成功。

#### delete：删除文件

```json
{ "cmd": 22, "seq": 6, "data": { "op": "delete", "name": "kick.mp3" } }
```

响应：

```json
{
  "cmd": 150,
  "seq": 6,
  "status": 0,
  "data": {
    "pads": [
      { "key": 1, "file": "" },
      { "key": 2, "file": "snare.wav" }
    ],
    "free_bytes": 3909632
  }
}
```

- 正在播放该文件时返回 `file is playing`，需先 `0x17 op=stop`；
- 删除会同时清除所有指向该文件的键位绑定，响应里带回最新的 11 个 `pads`；
- 文件名非法 / 文件不存在分别返回 `invalid file name` / `no such file`。

> 启动时固件会清理残留的 `.part` 文件（异常掉电/断连场景），App 无需处理。

### 9.2 绑定与播放：`0x17`

#### get：读取绑定表

```json
{ "cmd": 23, "seq": 1, "data": { "op": "get" } }
```

响应（固定 11 项）：

```json
{
  "cmd": 151,
  "seq": 1,
  "status": 0,
  "data": {
    "pads": [
      { "key": 1, "file": "kick.mp3" },
      { "key": 2, "file": "" },
      { "key": 3, "file": "" }
    ]
  }
}
```

#### set：设置 / 清除绑定

```json
{ "cmd": 23, "seq": 2, "data": { "op": "set", "key": 1, "file": "kick.mp3" } }
```

- `key` 范围 `1~11`，越界返回 `key out of range`；
- `file` 为空串表示清除绑定；
- 非空时必须满足命名白名单且文件已存在于 SPIFFS，否则返回 `set binding failed`；
- 响应 `{"cmd":151,"seq":2,"status":0,"data":{"key":1,"file":"kick.mp3"}}`；
- 固件先 ACK 再落盘 `audio_pad.ini`，落盘失败只记日志。

#### play：试播

```json
{ "cmd": 23, "seq": 3, "data": { "op": "play", "key": 1 } }
```

或按文件名试播：

```json
{ "cmd": 23, "seq": 3, "data": { "op": "play", "file": "kick.mp3" } }
```

成功：

```json
{ "cmd": 151, "seq": 3, "status": 0, "data": { "playing": true } }
```

失败（未绑定 / 文件缺失 / 正在录音）：

```json
{ "cmd": 151, "seq": 3, "status": 1, "error": "play rejected (unbound/missing/recording)" }
```

- 按 `key` 播放会点亮该键位高亮；按 `file` 试播不亮高亮；
- 播放新音效会先停止当前播放；
- 播放之间互斥：同一时刻只有一个音频流。

#### stop：停止播放

```json
{ "cmd": 23, "seq": 4, "data": { "op": "stop" } }
```

响应：

```json
{ "cmd": 151, "seq": 4, "status": 0, "data": { "playing": false } }
```

设备侧行为：在「音效 二级页」按物理键会直接触发对应音效（[DisplayTask.cpp](./src/tasks/DisplayTask.cpp#L332-L341)），与 App 的 `play` 竞争同一个播放器。

实现见 [cmd_audio.cpp](./src/protocol/commands/cmd_audio.cpp#L489-L633) 与 [AudioPad.h](./src/audio/AudioPad.h#L42-L128)。

### 9.3 音频上传示例（Python）

```python
import base64
import json
import os


CHUNK = 1024


def call(ser, cmd, seq, data=None, expect_cmd=None):
    """发一条请求，读到匹配 cmd/seq 的响应为止。"""
    frame = {"cmd": cmd, "seq": seq}
    if data is not None:
        frame["data"] = data
    ser.write((json.dumps(frame, separators=(",", ":")) + "\n").encode("utf-8"))

    while True:
        resp = read_frames(ser)          # 见 §11.4
        if resp is None:
            raise TimeoutError("no response")
        if resp.get("cmd") == expect_cmd and resp.get("seq") == seq:
            return resp


def upload_audio(ser, local_path, name, seq_base=100):
    size = os.path.getsize(local_path)

    call(ser, 0x16, seq_base,
         {"op": "begin", "name": name, "size": size}, 0x96)

    index = 0
    with open(local_path, "rb") as f:
        while True:
            chunk = f.read(CHUNK)
            if not chunk:
                break
            resp = call(ser, 0x16, seq_base + 1 + index, {
                "op": "data",
                "name": name,
                "index": index,
                "b64": base64.b64encode(chunk).decode("ascii"),
            }, 0x96)
            if resp.get("status") != 0:
                # 响应丢失/失败时不能重发同一 index，只能 abort 重来
                call(ser, 0x16, seq_base + 90, {"op": "abort", "name": name}, 0x96)
                raise RuntimeError(resp.get("error"))
            index += 1

    resp = call(ser, 0x16, seq_base + 95,
                {"op": "end", "name": name, "size": size}, 0x96)
    if resp.get("status") != 0:
        raise RuntimeError(resp.get("error"))


def bind_and_play(ser, key, name):
    call(ser, 0x17, 1, {"op": "set", "key": key, "file": name}, 0x97)
    call(ser, 0x17, 2, {"op": "play", "key": key}, 0x97)
```

---

## 10. 已定义但未接通 / 已移除

### 10.1 `CMD_KEY_EVENT`：`0x09`

命令 ID 已在协议头文件中定义，但当前源码没有实现 `CMD_KEY_EVENT` 序列化发送，也没有注册处理器。

因此，App 当前不能依赖固件上报：

- 物理键按下/释放边沿；
- 物理键 ID；
- 键映射执行结果。

物理按键目前只走本机 HID/UI 路径。

### 10.2 `CMD_HA_STATUS`：`0x12`

命令 ID 已定义，但当前 `MainTask` 只是把 HA 状态聚合为 `DisplayMessageType::HaStatus` 刷新本机 UI（2.5s 节流），尚未转换为 `cmd=0x12` 协议帧发送给桌面 App。

相关内部状态见：

- [MainTask.cpp](./src/tasks/MainTask.cpp#L1037-L1059)
- [NetDiagnostics.cpp](./src/network/NetDiagnostics.cpp#L14-L47)
- [message_types.h](./src/message_types.h#L59-L71)

> 设备与 Home Assistant 的交互走独立的 HA Native API 客户端（[docs/11-home-assistant-native-api.md](./docs/11-home-assistant-native-api.md)），与桌面 App 协议无关。

### 10.3 `CMD_VOICE_TEXT`：`0x0C`（已移除）

语音识别功能已从固件移除：

- `CommandType` 中不再定义 `0x0C`；
- 配置里没有 `voice_*` 字段；
- 固件不会主动推送语音文本。

App 端应删除对应处理逻辑；若发送 `cmd=12` 会收到 `unknown command`。

### 10.4 音频电量与锁定键

`0x0D` 不承载电池电量与 Caps/Num/Scroll 锁定状态。设备电量只在本地状态条显示（5s 采样），无协议上报。

---

## 11. 桌面 App 接入流程

### 11.1 USB 方式

推荐流程：

```text
1. 枚举 USB CDC 串口（优先 VID 0x303A）
2. 打开 115200 CDC，并断言 DTR
3. 逐行读取，只处理 '{' 开头的行
4. 发送 0x03 查询设备信息与协议版本
5. 发送 0x01 / 0x07 获取配置版本与配置快照
6. 建立 seq 响应匹配
7. 定时发送 0x0A 心跳
8. 监听 0x87 主动配置快照、0x10 Profile 推送、0x0F 音乐控制
```

### 11.2 WiFi/TCP 方式

推荐流程：

```text
1. 固件连接到配置好的 WiFi（wifi_switch=1、connect_host=1、work_mode=0）
2. 桌面 App 监听 UDP 30001
3. 收到 FUNKEYBOARD_DISCOVER 后回复 FUNKEYBOARD_HERE
4. 桌面 App 监听 TCP 30000
5. 接受固件主动连接
6. 连接建立后先收到一条 0x10（seq=0）Profile 状态
7. 将 TCP 按行切分并使用同一套 JSON 解析器
8. 同时维护心跳和 seq
```

App 端的离线/重连行为要点（与 §2.4 状态机对应）：

- **协议层不提供 App → 固件的断线通知指令**。App 不能主动告诉固件「我断开了」；
- TCP 断开后，App 只需保持 `TCP 30000` 监听 + 继续应答 `FUNKEYBOARD_DISCOVER`，由固件侧 `TcpChannel` / `WiFiManager` 自动恢复；
- 心跳连续失败并不立即触发任何固件端动作；App 判定离线后建议降低心跳频率或暂停一段时间再恢复探测，避免在 WiFi 重连窗口期反复发起请求；
- 若 App 同时开串口，TCP 连上后串口不再输出协议帧（§2.3），需要按「当前活跃通道」切换读取源。

### 11.3 请求/响应匹配

App 建议为每个请求生成唯一自增的 `seq`，并维护待响应队列：

```text
发送请求(seq=N)
        │
        ├─ 收到 cmd = request_cmd | 0x80 且 seq=N
        │      └─ 作为请求响应处理
        │
        ├─ 收到 cmd = 0x10/0x0F（特殊命令）且 seq=N
        │      └─ 按命令名识别，不套用 cmd|0x80 规则
        │
        └─ 收到 seq=0 或 seq 不匹配
               └─ 作为主动消息或异常消息处理
```

同一条请求可能收到两条失败帧（§3.4），以第一条带具体 `error` 的为准。

### 11.4 最小 Python USB 示例

```python
import json
import time

import serial


def read_frames(ser):
    while True:
        line = ser.readline()
        if not line:
            return None

        text = line.decode("utf-8", errors="ignore").strip()
        if not text.startswith("{"):
            continue

        try:
            return json.loads(text)
        except json.JSONDecodeError:
            continue


def send(ser, cmd, seq, data=None):
    frame = {"cmd": cmd, "seq": seq}
    if data is not None:
        frame["data"] = data
    ser.write((json.dumps(frame, separators=(",", ":")) + "\n").encode("utf-8"))


# 使用时替换为实际 CDC 端口
with serial.Serial("COM5", 115200, timeout=1) as ser:
    time.sleep(1)

    send(ser, 3, 1)       # 设备信息（顶层 device_info）
    print(read_frames(ser))

    send(ser, 1, 2)       # 配置版本
    print(read_frames(ser))

    send(ser, 7, 3)       # 配置全量快照
    print(read_frames(ser))

    send(ser, 8, 4, {     # 修改屏幕亮度
        "config": {
            "tft_brightness": 50
        }
    })
    print(read_frames(ser))  # 0x88
    print(read_frames(ser))  # 0x87 主动快照

    send(ser, 16, 5)      # Profile 状态（顶层 profile_state + profiles）
    print(read_frames(ser))
```

实际设备端口可能不同。Windows 下应枚举串口并优先选择 VID `0x303A` 的 ESP32 USB CDC 设备；使用 Rust `serialport` 时记得 `write_data_terminal_ready(true)`。

---

## 12. 异常处理和兼容性建议

### 12.1 必须忽略未知字段和未知命令

协议后续版本可能增加字段。App 应：

- 保留已知字段；
- 忽略未知字段；
- 对未知命令记录日志，不应导致界面崩溃；
- 不应因为当前没有 `status` 字段就丢弃整个 JSON（`0x10` 就没有）。

### 12.2 不应依赖固定行长度

App 始终使用 `\n` 分帧，不应假设每条消息固定长度。USB 和 TCP 都是流式连接。

### 12.3 注意日志和协议混流

只有以 `{` 开头的行才应进入协议解析器。日志行可能以 `[` 开头，也可能包含 JSON 文本片段，不能简单查找第一个 `{`。

### 12.4 配置和密钥信息

`CMD_CONFIG_GET` 会返回以下敏感信息：

- `wifi_password`

桌面 App 不应将完整快照写入普通日志，也不要通过不可信局域网长期暴露 TCP 30000。当前协议没有认证/加密，`0x14`（下载模式）更是无鉴权的危险操作，应在 UI 层做确认。

### 12.5 大帧限制

当前每帧最大 6144 字节（TCP 与串口一致）：

- 普通 JSON 控制帧没有问题；
- Profile 图标 PNG 限制 ≤4KB（Base64 后整行约 5.5KB，可单帧传输）；
- 音效文件必须走 `0x16` 分块上传（每块 1KB 二进制），不能整包塞进一行；
- 超过 6144 字节的帧会被丢弃且无响应；
- 没有长度字段/分片协议的其它大文件传输，需要后续扩展。

### 12.6 识别非标准响应

解析时建议优先判断命令类型，再判断是否存在 `status`：

```python
def dispatch(frame):
    cmd = frame.get("cmd", 0)

    if cmd == 0x10 and "profile_state" in frame:
        return handle_profile_state(frame)

    if cmd == 0x0F and "music_control" in frame:
        return handle_music_control(frame)

    if cmd & 0x80:
        if frame.get("status", 0) != 0:
            return handle_error(frame)
        return handle_response(frame)

    return handle_unknown(frame)
```

### 12.7 超时建议

| 命令             | 建议超时 | 原因                                        |
| ---------------- | -------: | ------------------------------------------- |
| 心跳 `0x0A`      |     1~3s | 由协议层直接应答，几乎无延迟                  |
| 查询类命令       |       3s | 需要读 SPIFFS 的命令（`0x05`）可能较慢        |
| `0x06` 键映射写入 |      ≥5s | ACK 先回，但 SPIFFS 原子写会阻塞主任务        |
| `0x08` 配置写入   |     ≥5s | 批量写 `config.ini`                          |
| `0x11` 图标上传   |     ≥5s | Base64 解码 + PNG 校验 + 写文件 + UI 刷新     |
| `0x16` 单块上传   |       3s | 每块仅 1KB，正常远小于该值                    |
| `0x0B` OTA       |  2~3min | 阻塞下载 + MD5 校验 + 重启                    |

---

## 13. 主要源码索引

| 内容                     | 文件                                                                             |
| ------------------------ | -------------------------------------------------------------------------------- |
| 命令枚举                 | [`SerialProtocol.h`](./src/protocol/SerialProtocol.h#L24-L48)                     |
| JSON 行解析和通道发送    | [`SerialProtocol.cpp`](./src/protocol/SerialProtocol.cpp#L36-L216)                |
| 命令注册表               | [`CommandRegistry.cpp`](./src/protocol/CommandRegistry.cpp#L28-L80)               |
| 命令统一注册             | [`registration.cpp`](./src/protocol/registration.cpp#L25-L38)                     |
| 版本 / 固件号常量        | [`DeviceIdentity.h`](./src/protocol/DeviceIdentity.h)                             |
| 配置读写                 | [`cmd_config.cpp`](./src/protocol/commands/cmd_config.cpp#L36-L155)               |
| 配置字段解析             | [`parseConfigSetCommand.cpp`](./src/config/parseConfigSetCommand.cpp#L42-L302)    |
| 设备信息                 | [`cmd_device_info.cpp`](./src/protocol/commands/cmd_device_info.cpp#L40-L123)     |
| 固件信息 / OTA / 下载模式 | [`cmd_firmware.cpp`](./src/protocol/commands/cmd_firmware.cpp#L35-L168)           |
| OTA 实现                 | [`Upgrade.cpp`](./src/upgrade/Upgrade.cpp#L53-L215)                               |
| 键映射                   | [`cmd_keymap.cpp`](./src/protocol/commands/cmd_keymap.cpp#L146-L423)              |
| 键映射类型与默认表       | [`keymap_types.h`](./src/utils/keymap_types.h)                                    |
| 按键解析 / 宏播放        | [`KeyResolver.cpp`](./src/keymap/KeyResolver.cpp#L171-L392)                       |
| Profile 状态 / 图标 / 名称 | [`cmd_profile.cpp`](./src/protocol/commands/cmd_profile.cpp#L146-L320)            |
| Profile 图标校验         | [`ProfileIconImage.h`](./src/utils/ProfileIconImage.h#L24-L37)                    |
| 音效文件与音效板         | [`cmd_audio.cpp`](./src/protocol/commands/cmd_audio.cpp#L140-L633)                |
| 音效板本地播放           | [`AudioPad.h`](./src/audio/AudioPad.h)                                            |
| PC 状态                  | [`cmd_pc_status.cpp`](./src/protocol/commands/cmd_pc_status.cpp#L36-L81)          |
| 音乐状态                 | [`cmd_music.cpp`](./src/protocol/commands/cmd_music.cpp#L60-L96)                  |
| 系统时间注入             | [`cmd_time.cpp`](./src/protocol/commands/cmd_time.cpp#L22-L39)                    |
| TCP 通道                 | [`TcpChannel.cpp`](./src/network/TcpChannel.cpp#L25-L214)                         |
| UDP 发现                 | [`DiscoveryService.cpp`](./src/network/DiscoveryService.cpp#L22-L150)             |
| WiFi 管理                | [`WiFiManager.cpp`](./src/network/WiFiManager.cpp#L21-L287)                       |
| 协议轮询和网络调度       | [`MainTask.cpp`](./src/tasks/MainTask.cpp#L420-L423)                              |
| HA 内部状态聚合          | [`MainTask.cpp`](./src/tasks/MainTask.cpp#L1037-L1059)                            |
