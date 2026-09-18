# 小智 × WorkBuddy WB5 主动播报桥接器

这是小智设备与 WorkBuddy 的 Windows 桥接服务。它通过公网 MQTT/TLS 把 WorkBuddy 的任务完成、提问和错误事件主动发送到小智设备，无需 USB，也不要求电脑与设备处于同一局域网。

当前固件保留小智原有的语音唤醒、ASR、LLM、TTS、屏幕、按键、麦克风、OTA、设备 MCP 和 USB 调试功能；WorkBuddy 通道是独立增加的第二条连接。

## 一、源码仓库结构

| 路径 | 用途 |
| --- | --- |
| `src/` | Bridge、WorkBuddy、MQTT、MCP 和播报队列源码 |
| `public/` | Web 控制台 |
| `firmware-patch/` | 基于客户 Gitee 固件仓库的完整可复现补丁 |
| `scripts/` | 本地启动、部署、自启、诊断和打包脚本 |
| `deploy/` | MQTT Broker 部署示例 |
| `tests/` | Node 自动测试 |
| `启动测试版.cmd` | 授权交付包中的一键启动入口 |

## 二、运行条件

- Windows 10/11 64 位。
- 已安装 WorkBuddy，并至少启动、登录过一次。
- Node.js 20 或更高版本。
- FFmpeg，并确保 `ffmpeg.exe` 位于 `PATH`，或设置 `FFMPEG_PATH`。
- 小智设备已经烧录对应固件并能联网。

授权交付 ZIP 会附带 Node.js、FFmpeg、npm 依赖和私有 Cloud 配置；这些运行时、凭据和预编译私有固件不会提交到源码仓库。

## 三、源码启动

1. 确认 WorkBuddy 已安装并登录。
2. 运行 `npm ci` 安装依赖。
3. 按 [CLOUD_MQTT_GUIDE.md](CLOUD_MQTT_GUIDE.md) 创建本机 `.runtime/cloud-deploy/bridge.env.json` 和 CA 文件。
4. 运行 `npm run check`。
5. 使用 `scripts/start-cloud-background.ps1` 启动，或用 `npm run dev` 进入模拟开发模式。

```powershell
npm ci
npm run check
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-cloud-background.ps1
```

授权交付 ZIP 已包含上述私有配置和运行时，可直接双击 `启动测试版.cmd`。

正常情况下，页面顶部应显示：

- `BRIDGE HTTP`：已连接。
- `LOCAL MCP`：显示工具数量和延迟。
- `XIAOZHI MCP CLOUD`：小智 MCP 的独立连接状态；未配置不会影响 MQTT 主动播报。
- `WORKBUDDY`：`CodeBuddyCliAdapter` 和版本号。
- `SPEAK QUEUE`：通常为 `idle`。

如果 Windows 弹出防火墙提示，只需允许专用网络；Bridge 本身只监听 `127.0.0.1`，不会向局域网开放控制台。

## 四、Web 控制台

控制台可以查看 Bridge、WorkBuddy、MQTT 设备、MCP 和播报队列状态，模拟语音命令，精确发送 WorkBuddy 项目消息，查看项目、历史 Session、事件时间线与 `speak_request` 记录，并运行 MCP 探针和自动故障诊断。

### 可调整播报参数

| 参数 | 默认值 | 可调范围 | 说明 |
| --- | ---: | ---: | --- |
| 播报语速 | 2 | -5～8 | 数值越大，设备收到的播报越快 |
| 普通回复长度 | 48 字 | 20～120 字 | 超长回复自动摘要 |
| 任务名称长度 | 28 字 | 8～60 字 | 控制完成、提问和错误播报里的任务名 |
| 提问摘要长度 | 60 字 | 20～120 字 | 控制待回答问题的播报长度 |
| 错误摘要长度 | 48 字 | 20～100 字 | 控制失败原因的播报长度 |

点击“保存并立即应用”后无需重启服务或重新烧录。参数保存在 `data/adjustable-settings.json`，重启后仍会保留。“试听当前语速”会向真实设备发送一条测试播报。

## 五、必须执行的验收项目

1. 连续完成三个 WorkBuddy 任务：每个任务只播报一次，三次均不能漏报。
2. 播报完成后：设备应及时回到待机或正常聆听状态，不能一直显示说话中。
3. 静置测试：没有新任务时，不能反复播报“任务已完成”。
4. 忙碌队列测试：设备正在对话时产生完成事件，应先排队，设备空闲后只播报一次。
5. 参数测试：调整语速或摘要长度并保存，下一条播报立即使用新参数。
6. 重启测试：停止再启动 Bridge，保存的参数仍在，未完成队列可恢复。
7. Web 测试：桌面窗口和窄窗口均不应出现遮挡、黑底或绿色主题残留。

建议每次记录触发时间、WorkBuddy 任务名、是否播报、播报次数、结束后的设备状态和 Web 中对应事件 ID。

## 六、日常操作

### 启动

授权交付包可双击 `启动测试版.cmd`。源码环境运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-cloud-background.ps1
```

### 查看状态

双击 `查看状态.cmd`，或访问 `http://127.0.0.1:8787/health`。

### 停止

双击 `停止测试版.cmd`。

### 设置登录自启

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-cloud-autostart.ps1
```

取消登录自启：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\uninstall-autostart.ps1
```

## 七、故障排查

### 报错 `Cloud config not found`

说明 ZIP 没有完整解压，或 `.runtime` 隐藏目录被遗漏。确认下面两个文件存在：

```text
.runtime\cloud-deploy\bridge.env.json
.runtime\cloud-deploy\workbuddy-mqtt-ca.crt
```

授权交付包会包含它们；源码仓库不会提交真实凭据。不要只复制 `scripts`、`dist` 等可见目录。

### 报错 `WorkBuddy CLI was not found`

先安装并启动一次 WorkBuddy。默认位置是：

```text
%LOCALAPPDATA%\Programs\WorkBuddy\resources\app.asar.unpacked\cli\dist\codebuddy.js
```

启动脚本也会从 Windows 卸载信息中自动寻找其他安装位置。

### Bridge 启动后立即退出

查看：

```text
data\runtime\bridge.stderr.log
data\runtime\bridge.stdout.log
```

常见原因是 8787 端口被占用、WorkBuddy 未安装，或安全软件阻止随包运行时。

### 页面打不开

先双击 `查看状态.cmd`。若显示 `offline`，重新运行 `启动测试版.cmd`；若仍失败，查看上述日志。若显示 `online`，手动打开 `http://127.0.0.1:8787/`。

### MQTT 未连接或主动播报失败

1. 确认电脑和设备都能访问 `bridge.env.json` 中配置的 MQTT/TLS Broker。
2. 确认系统时间正确，否则 TLS 证书校验会失败。
3. 查看 Web 的“故障判断”和 `data/runtime/bridge.stderr.log`。
4. 不要同时在两台电脑启动同一个测试包，否则相同 MQTT Client ID 会互相顶下线。

### 播报后一直显示说话中

记录发生时间和 Web 的 `event_id`，检查 `speak_request` 是否收到播放完成确认。先不要重复触发任务，避免把多条事件混在一起；将 Web 诊断截图和日志一并反馈。

### 重复播报“任务已完成”

确认只有一个 Bridge 实例正在运行。查看 Windows 任务计划程序中是否存在多个旧任务，并在 Web 的播报记录里核对重复项是否使用相同 `event_id`。

## 八、老硬件固件构建与烧录

适用硬件：斑梨 / Guition JC3636W518 V2、ESP32-S3、360×360 圆屏、ST77916、PDM 麦克风，工程目标 `taiji-pi-s3-pdm`。

固件基于客户 Gitee 仓库的 `f0bbe76` 提交。先按 [firmware-patch/README.md](firmware-patch/README.md) 依次应用两个补丁，再按 [CLOUD_MQTT_GUIDE.md](CLOUD_MQTT_GUIDE.md) 配置私有 MQTT 参数和 CA，并在 ESP-IDF 5.5.2 环境中构建。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\firmware\build-workbuddy.ps1 -Board taiji-pi-s3-pdm
```

授权交付包另附可直接烧录的 `firmware/prebuilt-old-hardware/merged-flash-16MB.bin`，该文件含特定测试设备凭据，不进入源码仓库。

使用乐鑫 Flash Download Tool：

- 芯片：ESP32-S3。
- 地址：`0x0`。
- Flash：16MB。
- 模式：DIO。
- 频率：80MHz。

构建产物中的合并固件烧录地址为 `0x0`。更换 Broker、设备身份或证书时必须重新配置并编译。

## 九、工作原理

```text
WorkBuddy Session 事件
        │
        ▼
Bridge 去重与持久化队列
        │
        ▼
Windows TTS → Opus 音频
        │
        ▼
公网 MQTT/TLS QoS 1
        │
        ▼
小智固件播放并回传完成确认
        │
        ▼
Bridge 记录成功，设备回到 idle
```

Bridge 每两秒监测 WorkBuddy Session。设备忙碌时事件保存在 `data/notification-queue.json`；只有设备回到 `idle` 才发送下一条。相同事件 ID 只入队一次，收到播放完成确认后才记为成功。

## 十、开发与自动测试

安装依赖后可运行：

```powershell
npm run build
npm test
npm run check
```

主要入口：

- 服务：`src/index.ts`
- HTTP/Web：`src/http-server.ts`、`public/`
- MQTT 通道：`src/mqtt-xiaozhi.ts`
- 播报队列：`src/notification-dispatcher.ts`
- WorkBuddy 适配：`src/codebuddy-adapter.ts`
- 固件改动：`firmware-patch/`

详细部署说明见 [CLOUD_MQTT_GUIDE.md](CLOUD_MQTT_GUIDE.md)，USB 回退方案见 [LOCAL_USB_GUIDE.md](LOCAL_USB_GUIDE.md)，固件应用说明见 [firmware-patch/README.md](firmware-patch/README.md)。

## 十一、安全与配置

- Web 控制台只监听 `127.0.0.1`。
- MQTT 使用 TLS 8883、CA 校验和独立设备身份。
- 最终授权测试包包含真实 MQTT 运行配置，不得公开上传或转发给无关人员。
- 小智 MCP Token 不随包提供；如需使用，可在 Web 中粘贴，Bridge 会用当前 Windows 用户的 DPAPI 加密保存。
- 不要把 `.runtime/cloud-deploy/`、固件私有配置或测试包提交到公开仓库。
