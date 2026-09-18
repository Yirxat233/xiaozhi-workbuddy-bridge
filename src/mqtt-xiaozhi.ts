import { EventEmitter } from "node:events";
import { connect as mqttConnect, type IClientOptions, type MqttClient } from "mqtt";
import type { DeviceState, SpeakRecord, SpeakRequest, XiaozhiNotifier } from "./domain.js";
import { synthesizeLocalSpeech } from "./local-speech.js";

export interface MqttXiaozhiOptions {
  url: string;
  deviceId: string;
  username?: string;
  password?: string;
  commandTopic?: string;
  eventTopic?: string;
  clientId?: string;
  ca?: string | string[] | Buffer | Buffer[];
  reconnectPeriodMs?: number;
  requestTimeoutMs?: number;
  statusIntervalMs?: number;
}

export interface MqttClientLike {
  connected: boolean;
  on(event: "connect" | "reconnect" | "offline" | "close", listener: () => void): this;
  on(event: "error", listener: (error: Error) => void): this;
  on(event: "message", listener: (topic: string, payload: Buffer) => void): this;
  subscribe(topic: string, options: { qos: 1 }, callback: (error?: Error | null) => void): this;
  publish(topic: string, payload: string, options: { qos: 1 }, callback: (error?: Error) => void): this;
  end(force?: boolean, callback?: () => void): this;
}

type Reply = {
  id?: string;
  type?: string;
  state?: string;
  error?: string;
  firmware?: string;
};

type PendingRequest = {
  expected: Set<string>;
  resolve: (reply: Reply) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

export type MqttClientFactory = (url: string, options: IClientOptions) => MqttClientLike;

const DEVICE_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class MqttXiaozhiNotifier implements XiaozhiNotifier {
  private state: DeviceState = "offline";
  private readonly emitter = new EventEmitter();
  private readonly records: SpeakRecord[] = [];
  private readonly pending = new Map<string, PendingRequest>();
  private readonly client: MqttClientLike;
  private readonly commandTopic: string;
  private readonly eventTopic: string;
  private readonly requestTimeoutMs: number;
  private readonly statusTimer: NodeJS.Timeout;
  private sending = false;
  private closed = false;
  lastError?: string;
  firmware?: string;

  constructor(
    options: MqttXiaozhiOptions,
    private readonly synthesize: (text: string, sampleRate?: number) => Promise<Buffer[]> = synthesizeLocalSpeech,
    private readonly frameDelayMs = 60,
    clientFactory: MqttClientFactory = (url, clientOptions) => mqttConnect(url, clientOptions) as MqttClient,
  ) {
    validateOptions(options);
    this.commandTopic = options.commandTopic ?? `workbuddy/v1/devices/${options.deviceId}/commands`;
    this.eventTopic = options.eventTopic ?? `workbuddy/v1/devices/${options.deviceId}/events`;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 10_000;
    this.client = clientFactory(options.url, {
      clientId: options.clientId ?? `workbuddy-bridge-${options.deviceId}`,
      username: options.username,
      password: options.password,
      // Voice commands and device state are ephemeral. A persistent MQTT
      // session can replay stale QoS1 replies after a bridge restart and make
      // the UI look busy long after the device has finished.
      clean: true,
      keepalive: 30,
      reconnectPeriod: options.reconnectPeriodMs ?? 2_000,
      connectTimeout: 10_000,
      rejectUnauthorized: true,
      ca: options.ca,
    });

    this.client.on("connect", () => {
      this.lastError = undefined;
      this.client.subscribe(this.eventTopic, { qos: 1 }, (error) => {
        if (error) {
          this.lastError = error.message;
          this.updateState("offline");
          return;
        }
        void this.poll();
      });
    });
    this.client.on("message", (topic, payload) => this.handleMessage(topic, payload));
    this.client.on("error", (error) => {
      this.lastError = error.message;
      this.updateState("offline");
    });
    this.client.on("offline", () => this.updateState("offline"));
    this.client.on("close", () => this.updateState("offline"));

    this.statusTimer = setInterval(() => void this.poll(), options.statusIntervalMs ?? 5_000);
    this.statusTimer.unref();
  }

  getState(): DeviceState { return this.state; }
  getRecords(): SpeakRecord[] { return structuredClone(this.records); }
  setState(_state: DeviceState): void { /* Device state is authoritative. */ }

  subscribeState(listener: (state: DeviceState) => void): () => void {
    this.emitter.on("state", listener);
    return () => this.emitter.off("state", listener);
  }

  async poll(): Promise<void> {
    if (this.closed || this.sending || !this.client.connected) return;
    try {
      const reply = await this.request({ type: "status" }, ["status"], Math.min(this.requestTimeoutMs, 4_000));
      this.lastError = undefined;
      this.firmware = reply.firmware;
      this.updateState(parseDeviceState(reply.state));
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.updateState("offline");
    }
  }

  async speak(request: SpeakRequest): Promise<boolean> {
    if (this.closed || this.sending || this.state !== "idle" || !this.client.connected) return false;
    this.sending = true;
    this.updateState("connecting");
    let started = false;
    let localAudioAccepted = false;
    try {
      const localCompletion = request.intent !== "command"
        && (request.event_type === "result" || request.event_type === "reply");
      const instruction = request.intent === "command"
        ? request.text
        : request.event_type === "question"
          ? `播报后等待用户回答，不要代答：${request.text}`
          : `播报后结束：${request.text}`;
      const frames = await this.synthesize(localCompletion ? request.text : instruction, localCompletion ? 24_000 : 16_000);
      const ready = await this.request({
        type: localCompletion ? "speak_request" : "ask_request",
        session_id: request.session_id,
        text: request.text,
        event_id: request.event_id,
        event_type: request.event_type,
      }, [localCompletion ? "speak_ready" : "ask_ready"]);
      started = true;
      this.updateState(localCompletion ? "speaking" : "listening");

      let audioError: Error | undefined;
      const acknowledgements: Array<Promise<void>> = [];
      for (let seq = 0; seq < frames.length; seq++) {
        const type = localCompletion ? "audio" : "input_audio";
        const acknowledgement = this.request({
          type,
          session_id: request.session_id,
          seq,
          data: frames[seq]!.toString("base64"),
        }, [localCompletion ? "audio_ack" : "input_ack"]).then(() => {
          if (localCompletion) localAudioAccepted = true;
        }).catch((error: unknown) => {
          audioError ??= error instanceof Error ? error : new Error(String(error));
        });
        acknowledgements.push(acknowledgement);
        // Pace delivery by audio duration, but do not serialize every frame on
        // the public MQTT round trip. QoS1 preserves order and acknowledgements
        // are collected before tts_stop/input_stop is sent.
        if (this.frameDelayMs && seq + 1 < frames.length) await delay(this.frameDelayMs);
      }
      await Promise.all(acknowledgements);
      if (audioError) throw audioError;

      await this.request({
        type: localCompletion ? "tts_stop" : "input_stop",
        session_id: request.session_id,
      }, [localCompletion ? "speak_done" : "cloud_done"], localCompletion ? 15_000 : 90_000);
      this.records.push({
        request: structuredClone(request),
        ready: { session_id: request.session_id, type: "speak_ready", state: "ready" },
        sentAt: new Date().toISOString(),
      });
      this.updateState("idle");
      return true;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      if (started && this.client.connected) {
        await this.request({ type: "cancel", session_id: request.session_id }, ["cancelled"], 3_000).catch(() => undefined);
      }
      this.updateState(this.client.connected ? "idle" : "offline");
      // Do not cause the dispatcher to replay an announcement that the device
      // already acknowledged and may already have played.
      return localAudioAccepted;
    } finally {
      this.sending = false;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.statusTimer);
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("MQTT 通道已关闭"));
    }
    this.pending.clear();
    this.client.end(false);
    this.updateState("offline");
  }

  private async request(message: Record<string, unknown>, expectedTypes: string[], timeoutMs = this.requestTimeoutMs): Promise<Reply> {
    if (this.closed || !this.client.connected) throw new Error("MQTT 尚未连接");
    const id = crypto.randomUUID();
    const payload = JSON.stringify({ v: 1, id, ...message });
    return new Promise<Reply>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`设备响应超时：${String(message.type)}`));
      }, timeoutMs);
      timer.unref();
      this.pending.set(id, { expected: new Set(expectedTypes), resolve, reject, timer });
      this.client.publish(this.commandTopic, payload, { qos: 1 }, (error) => {
        if (!error) return;
        const pending = this.pending.get(id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(id);
        pending.reject(error);
      });
    });
  }

  private handleMessage(topic: string, payload: Buffer): void {
    if (topic !== this.eventTopic || payload.length > 8_192) return;
    let reply: Reply;
    try {
      reply = JSON.parse(payload.toString("utf8")) as Reply;
    } catch {
      return;
    }
    if (typeof reply.id !== "string" || typeof reply.type !== "string") return;
    const pending = this.pending.get(reply.id);
    // QoS1 may redeliver an old reply. Only a reply for a request that is
    // currently in flight is authoritative for firmware/state.
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(reply.id);
    if (reply.type === "error" || reply.type === "busy") {
      pending.reject(new Error(reply.error ?? reply.type));
    } else if (!pending.expected.has(reply.type)) {
      pending.reject(new Error(`设备返回了意外响应：${reply.type}`));
    } else {
      this.lastError = undefined;
      if (reply.firmware) this.firmware = reply.firmware;
      if (reply.state) this.updateState(parseDeviceState(reply.state));
      pending.resolve(reply);
    }
  }

  private updateState(state: DeviceState): void {
    if (this.state === state) return;
    this.state = state;
    this.emitter.emit("state", state);
  }
}

function parseDeviceState(value: string | undefined): DeviceState {
  return value === "idle" || value === "connecting" || value === "speaking" || value === "listening"
    ? value
    : "offline";
}

function validateOptions(options: MqttXiaozhiOptions): void {
  if (!DEVICE_ID_PATTERN.test(options.deviceId)) throw new Error("WORKBUDDY_DEVICE_ID 格式无效");
  let url: URL;
  try {
    url = new URL(options.url);
  } catch {
    throw new Error("WORKBUDDY_MQTT_URL 格式无效");
  }
  const local = ["127.0.0.1", "localhost", "::1"].includes(url.hostname);
  if (!local && url.protocol !== "mqtts:" && url.protocol !== "wss:") {
    throw new Error("公网 MQTT 必须使用 mqtts:// 或 wss:// 加密连接");
  }
  for (const topic of [options.commandTopic, options.eventTopic]) {
    if (topic && (topic.length > 256 || topic.includes("#") || topic.includes("+"))) {
      throw new Error("WorkBuddy MQTT Topic 格式无效");
    }
  }
}
