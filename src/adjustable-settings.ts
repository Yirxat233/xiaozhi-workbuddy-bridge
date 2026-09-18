import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface AdjustableSettings {
  speechRate: number;
  replyMaxChars: number;
  projectNameMaxChars: number;
  questionMaxChars: number;
  errorMaxChars: number;
}

type SettingKey = keyof AdjustableSettings;

export const DEFAULT_ADJUSTABLE_SETTINGS: Readonly<AdjustableSettings> = Object.freeze({
  speechRate: 2,
  replyMaxChars: 48,
  projectNameMaxChars: 28,
  questionMaxChars: 60,
  errorMaxChars: 48,
});

export const ADJUSTABLE_SETTING_LIMITS: Readonly<Record<SettingKey, { minimum: number; maximum: number }>> = Object.freeze({
  speechRate: { minimum: -5, maximum: 8 },
  replyMaxChars: { minimum: 20, maximum: 120 },
  projectNameMaxChars: { minimum: 8, maximum: 60 },
  questionMaxChars: { minimum: 20, maximum: 120 },
  errorMaxChars: { minimum: 20, maximum: 100 },
});

const settingKeys = Object.keys(DEFAULT_ADJUSTABLE_SETTINGS) as SettingKey[];

export class AdjustableSettingsStore {
  private values: AdjustableSettings = { ...DEFAULT_ADJUSTABLE_SETTINGS };
  readonly persistenceFile?: string;

  constructor(persistenceFile?: string) {
    this.persistenceFile = persistenceFile ? resolve(persistenceFile) : undefined;
    this.restore();
  }

  get(): AdjustableSettings {
    return structuredClone(this.values);
  }

  snapshot() {
    return {
      values: this.get(),
      defaults: { ...DEFAULT_ADJUSTABLE_SETTINGS },
      limits: structuredClone(ADJUSTABLE_SETTING_LIMITS),
      persistenceFile: this.persistenceFile,
    };
  }

  update(input: Record<string, unknown>): AdjustableSettings {
    const next = { ...this.values };
    for (const key of settingKeys) {
      if (input[key] === undefined) continue;
      const value = input[key];
      const limit = ADJUSTABLE_SETTING_LIMITS[key];
      if (typeof value !== "number" || !Number.isInteger(value)
        || value < limit.minimum || value > limit.maximum) {
        throw new Error(`${key} 必须是 ${limit.minimum}–${limit.maximum} 之间的整数`);
      }
      next[key] = value;
    }
    this.values = next;
    this.persist();
    return this.get();
  }

  private restore(): void {
    if (!this.persistenceFile) return;
    try {
      const parsed = JSON.parse(readFileSync(this.persistenceFile, "utf8")) as Record<string, unknown>;
      this.update(parsed);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.error(`播报参数读取失败，使用推荐值：${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  private persist(): void {
    if (!this.persistenceFile) return;
    mkdirSync(dirname(this.persistenceFile), { recursive: true });
    const temporary = `${this.persistenceFile}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(this.values, null, 2)}\n`, "utf8");
    renameSync(temporary, this.persistenceFile);
  }
}
