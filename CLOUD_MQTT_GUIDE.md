# WorkBuddy 公网主动消息通道

这套部署让 WorkBuddy 和小智设备通过公网 MQTT/TLS 通信，运行时不需要 USB，也不要求电脑和设备在同一局域网。原小智云端语音、MCP、OTA、屏幕、按键、麦克风和 USB 调试链路均保留；新增连接只是独立的第二条出站通道。

## 架构

```text
WorkBuddy Bridge ── MQTT/TLS 8883 ── 公网 Broker ── MQTT/TLS 8883 ── ESP32-S3
        │                                                        │
        └── 原小智 MCP/WebSocket                         原小智语音/OTA/UI 不变
```

默认 Topic：

- Bridge 发布、设备订阅：`workbuddy/v1/devices/<device-id>/commands`
- 设备发布、Bridge 订阅：`workbuddy/v1/devices/<device-id>/events`
- 两个方向都使用 QoS 1，每一帧都带请求 ID 并等待设备确认。

公网 Broker 必须使用 `mqtts://域名或IP:8883`。可使用公开可信证书，也可在 Bridge 和固件中同时固定部署方的私有 CA；两端都会执行完整证书和主机名/IP 校验。固件会拒绝其他端口，Bridge 会拒绝公网明文 `mqtt://`。

## 1. 部署 Broker

`deploy/mosquitto` 提供了只开放 TLS 8883 的 Mosquitto 2 配置模板。准备一台有公网域名的 Linux 主机并安装 Docker，然后：

1. 将域名的 A/AAAA 记录指向主机，并取得该域名的公开可信 TLS 证书。
2. 将完整证书链和私钥分别放到 `deploy/mosquitto/secrets/fullchain.pem`、`deploy/mosquitto/secrets/privkey.pem`。
3. 复制 `acl.example` 为 `secrets/acl`，把示例设备 ID 和用户名改成实际值。
4. 创建密码文件：

   ```bash
   docker run --rm -it -v "$PWD/secrets:/secrets" eclipse-mosquitto:2 \
     mosquitto_passwd -c /secrets/passwords workbuddy-device-001-device
   docker run --rm -it -v "$PWD/secrets:/secrets" eclipse-mosquitto:2 \
     mosquitto_passwd /secrets/passwords workbuddy-device-001-bridge
   ```

5. 启动并检查日志：

   ```bash
   docker compose up -d
   docker compose logs -f mosquitto
   ```

设备账号只能读取命令、写入事件；Bridge 账号权限相反。不同设备应使用不同 ID、账号和密码。

## 2. 生成固件本地配置

在 `firmware` 目录运行：

```powershell
.\configure-workbuddy-cloud.ps1 `
  -Endpoint "mqtts://mqtt.example.com:8883" `
  -DeviceId "workbuddy-device-001" `
  -Username "workbuddy-device-001-device" `
  -Password "DEVICE_SECRET"
```

私有 CA 部署时增加 `-CaCertificate "certs/workbuddy-mqtt-ca.pem"`。ESP-IDF 的证书包生成器要求该文件使用 `.pem` 或 `.der` 扩展名。Bridge 侧设置 `WORKBUDDY_MQTT_CA_FILE` 指向同一 CA 的公开证书。

该命令生成被 Git 忽略的 `sdkconfig.defaults.workbuddy-cloud.local`。密码不会进入仓库，但会写入本次设备固件；生产环境应为每台设备分配独立凭据。

构建旧硬件 PDM 版本：

```powershell
.\build-workbuddy.ps1 -Board taiji-pi-s3-pdm
```

脚本会自动发现当前机器的 ESP-IDF 5.5。若 Windows 用户目录包含中文，脚本会在 `C:\workbuddy-firmware-build` 创建 ASCII 临时副本，并把可烧录文件复制回 `firmware/build-workbuddy-taiji-pi-s3-pdm`。

烧录仍使用原项目方法；新增功能没有改变分区地址：

```powershell
python -m esptool --chip esp32s3 -b 460800 --before default_reset --after hard_reset write_flash `
  --flash_mode dio --flash_size 16MB --flash_freq 80m `
  0x0 .\build-workbuddy-taiji-pi-s3-pdm\bootloader\bootloader.bin `
  0x8000 .\build-workbuddy-taiji-pi-s3-pdm\partition_table\partition-table.bin `
  0xd000 .\build-workbuddy-taiji-pi-s3-pdm\ota_data_initial.bin `
  0x20000 .\build-workbuddy-taiji-pi-s3-pdm\xiaozhi.bin `
  0x800000 .\build-workbuddy-taiji-pi-s3-pdm\generated_assets.bin
```

## 3. 启动本地 WorkBuddy Bridge

在项目根目录创建 `.env.local` 或在启动终端设置：

```powershell
$env:XIAOZHI_NOTIFIER = "mqtt"
$env:WORKBUDDY_MQTT_URL = "mqtts://mqtt.example.com:8883"
$env:WORKBUDDY_DEVICE_ID = "workbuddy-device-001"
$env:WORKBUDDY_MQTT_USERNAME = "workbuddy-device-001-bridge"
$env:WORKBUDDY_MQTT_PASSWORD = "BRIDGE_SECRET"
$env:WORKBUDDY_MQTT_CA_FILE = "C:\path\to\workbuddy-mqtt-ca.crt"
$env:WORKBUDDY_ADAPTER = "codebuddy"
npm run dev
```

Bridge 和设备都只需要主动连接公网 Broker，因此家庭路由器无需端口映射。调试控制台仍位于 `http://127.0.0.1:8787/`。

## 验收

1. 设备正常启动、联网、原唤醒词和语音对话可用。
2. Broker 日志出现两个不同客户端：`workbuddy-device-...` 与 `workbuddy-bridge-...`。
3. 调试台设备状态从 `offline` 变为 `idle`。
4. 发送完成事件，设备直接播报后回到 `idle`；发送问题，设备播报并进入回答流程。
5. 拔掉 USB、让电脑与设备使用不同网络后重复第 4 步。

当前固件在没有配置 endpoint 时不会创建新增连接，行为与原版一致；USB 通道也没有删除，可用于返修和诊断。
