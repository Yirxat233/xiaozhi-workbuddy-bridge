import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { readFileSync } from "node:fs";
import { BridgeRuntime } from "./bridge.js";
import { createBridgeMcpServer } from "./mcp-server.js";
import { UsbXiaozhiNotifier } from "./usb-xiaozhi.js";
import { MqttXiaozhiNotifier } from "./mqtt-xiaozhi.js";

const notifierMode = process.env.XIAOZHI_NOTIFIER ?? "mock";
const xiaozhiNotifier = notifierMode === "usb"
  ? new UsbXiaozhiNotifier()
  : notifierMode === "mqtt"
    ? new MqttXiaozhiNotifier({
      url: requiredEnv("WORKBUDDY_MQTT_URL"),
      deviceId: requiredEnv("WORKBUDDY_DEVICE_ID"),
      username: process.env.WORKBUDDY_MQTT_USERNAME,
      password: process.env.WORKBUDDY_MQTT_PASSWORD,
      commandTopic: process.env.WORKBUDDY_MQTT_COMMAND_TOPIC,
      eventTopic: process.env.WORKBUDDY_MQTT_EVENT_TOPIC,
      clientId: process.env.WORKBUDDY_MQTT_CLIENT_ID,
      ca: optionalCa(),
    })
    : undefined;

const runtime = new BridgeRuntime({
  stepDelayMs: Number(process.env.MOCK_STEP_DELAY_MS ?? 250),
  adapter: process.env.WORKBUDDY_ADAPTER === "codebuddy" ? "codebuddy" : "mock",
  workbuddyCwd: process.env.WORKBUDDY_CWD,
  workbuddyProjectRoots: process.env.WORKBUDDY_PROJECT_ROOTS?.split(";").filter(Boolean),
  workbuddySessionRoot: process.env.WORKBUDDY_SESSION_ROOT,
  workbuddyConfigDir: process.env.WORKBUDDY_CONFIG_DIR,
  workbuddyStateFile: process.env.WORKBUDDY_STATE_FILE,
  notificationQueueFile: process.env.NOTIFICATION_QUEUE_FILE,
  codebuddyCliScript: process.env.CODEBUDDY_CLI_SCRIPT,
  workbuddyDesktopTransport: process.env.WORKBUDDY_TRANSPORT as "auto" | "desktop" | "cli" | undefined,
  xiaozhiNotifier,
});
const server = createBridgeMcpServer(runtime);
const transport = new StdioServerTransport();

await server.connect(transport);

const shutdown = async () => {
  runtime.close();
  await server.close();
  process.exit(0);
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} 未配置`);
  return value;
}

function optionalCa(): Buffer | undefined {
  const file = process.env.WORKBUDDY_MQTT_CA_FILE?.trim();
  return file ? readFileSync(file) : undefined;
}
