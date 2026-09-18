import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { IClientOptions } from "mqtt";
import type { SpeakRequest } from "../src/domain.js";
import { MqttXiaozhiNotifier, type MqttClientLike } from "../src/mqtt-xiaozhi.js";

class FakeMqtt extends EventEmitter implements MqttClientLike {
  connected = false;
  audioReplyDelayMs = 0;
  inFlightAudio = 0;
  maxInFlightAudio = 0;
  readonly published: Array<{ topic: string; message: Record<string, unknown> }> = [];
  readonly subscriptions: string[] = [];
  private readonly states = new Map<string, string>();

  subscribe(topic: string, _options: { qos: 1 }, callback: (error?: Error | null) => void): this {
    this.subscriptions.push(topic);
    callback();
    return this;
  }

  publish(topic: string, payload: string, _options: { qos: 1 }, callback: (error?: Error) => void): this {
    const message = JSON.parse(payload) as Record<string, unknown>;
    this.published.push({ topic, message });
    callback();
    const isAudio = message.type === "audio" || message.type === "input_audio";
    if (isAudio) {
      this.inFlightAudio += 1;
      this.maxInFlightAudio = Math.max(this.maxInFlightAudio, this.inFlightAudio);
    }
    const reply = () => {
      this.replyFor(message);
      if (isAudio) this.inFlightAudio -= 1;
    };
    if (isAudio && this.audioReplyDelayMs) setTimeout(reply, this.audioReplyDelayMs);
    else queueMicrotask(reply);
    return this;
  }

  end(_force?: boolean, callback?: () => void): this {
    this.connected = false;
    callback?.();
    return this;
  }

  connect(): void {
    this.connected = true;
    this.emit("connect");
  }

  private replyFor(message: Record<string, unknown>): void {
    const type = String(message.type);
    const session = String(message.session_id ?? "");
    const state = this.states.get(session) ?? "idle";
    const replyType = type === "status" ? "status"
      : type === "speak_request" ? "speak_ready"
        : type === "ask_request" ? "ask_ready"
          : type === "audio" ? "audio_ack"
            : type === "input_audio" ? "input_ack"
              : type === "tts_stop" ? "speak_done"
                : type === "input_stop" ? "cloud_done"
                  : "cancelled";
    if (type === "speak_request" || type === "ask_request") this.states.set(session, type === "ask_request" ? "listening" : "speaking");
    if (type === "tts_stop" || type === "input_stop" || type === "cancel") this.states.set(session, "idle");
    this.emit("message", "workbuddy/v1/devices/device-1/events", Buffer.from(JSON.stringify({
      id: message.id,
      type: replyType,
      state: type === "status" ? state : this.states.get(session),
      firmware: "wb-cloud-test",
    })));
  }
}

const request: SpeakRequest = {
  type: "speak_request",
  session_id: "session-1",
  text: "任务已完成",
  event_id: "event-1",
  event_type: "result",
};

test("MQTT notifier uses per-device QoS1 topics and completes acknowledged playback", async () => {
  const fake = new FakeMqtt();
  let capturedOptions: IClientOptions | undefined;
  const notifier = new MqttXiaozhiNotifier({
    url: "mqtts://broker.example.com:8883",
    deviceId: "device-1",
    requestTimeoutMs: 200,
    statusIntervalMs: 60_000,
    ca: Buffer.from("test-ca"),
  }, async () => [Buffer.from([1, 2]), Buffer.from([3])], 0, (_url, options) => {
    capturedOptions = options;
    return fake;
  });
  try {
    fake.connect();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(notifier.getState(), "idle");
    assert.deepEqual(fake.subscriptions, ["workbuddy/v1/devices/device-1/events"]);
    assert.equal(capturedOptions?.clean, true);
    assert.equal((capturedOptions?.ca as Buffer).toString(), "test-ca");
    assert.equal(await notifier.speak(request), true);
    assert.deepEqual(fake.published.map(({ message }) => message.type), ["status", "speak_request", "audio", "audio", "tts_stop"]);
    assert.ok(fake.published.every(({ topic }) => topic === "workbuddy/v1/devices/device-1/commands"));
    assert.equal(notifier.getRecords().length, 1);
  } finally {
    notifier.close();
  }
});

test("MQTT notifier streams frames without multiplying playback by WAN round trips", async () => {
  const fake = new FakeMqtt();
  fake.audioReplyDelayMs = 40;
  const notifier = new MqttXiaozhiNotifier({
    url: "mqtts://broker.example.com:8883",
    deviceId: "device-1",
    requestTimeoutMs: 500,
    statusIntervalMs: 60_000,
  }, async () => Array.from({ length: 8 }, () => Buffer.from([1, 2, 3])), 1, () => fake);
  try {
    fake.connect();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(await notifier.speak(request), true);
    assert.ok(fake.maxInFlightAudio > 1, "audio acknowledgements should overlap instead of serializing WAN latency");
    assert.equal(notifier.getState(), "idle");
  } finally {
    notifier.close();
  }
});

test("MQTT notifier ignores stale QoS1 replies from an earlier request", async () => {
  const fake = new FakeMqtt();
  const notifier = new MqttXiaozhiNotifier({
    url: "mqtts://broker.example.com:8883",
    deviceId: "device-1",
    requestTimeoutMs: 200,
    statusIntervalMs: 60_000,
  }, async () => [], 0, () => fake);
  try {
    fake.connect();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(notifier.getState(), "idle");
    fake.emit("message", "workbuddy/v1/devices/device-1/events", Buffer.from(JSON.stringify({
      id: "old-request",
      type: "status",
      state: "speaking",
      firmware: "stale-firmware",
    })));
    assert.equal(notifier.getState(), "idle");
    assert.equal(notifier.firmware, "wb-cloud-test");
  } finally {
    notifier.close();
  }
});

test("MQTT notifier rejects insecure public brokers and invalid wildcard topics", () => {
  assert.throws(() => new MqttXiaozhiNotifier({ url: "mqtt://broker.example.com", deviceId: "device-1" }), /必须使用/);
  assert.throws(() => new MqttXiaozhiNotifier({
    url: "mqtts://broker.example.com",
    deviceId: "device-1",
    commandTopic: "workbuddy/#",
  }), /Topic/);
});
