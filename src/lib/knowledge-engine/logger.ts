/**
 * Knowledge Engine — logger altyapısı.
 *
 * Jenerik, tanısal/operasyonel günlükleme altyapısıdır; Governance §20'nin
 * gerektirdiği kalıcı, append-only denetim izi (`audit_log` tablosu,
 * Technical Architecture §3.3/§11.6) DEĞİLDİR — o, DB şeması sprintinde
 * `GovernanceRepository` üzerinden yazılacak ayrı bir kayıttır. Bu dosya
 * yalnızca servis/repository katmanlarının insan-okunur işletim günlüğü
 * üretmesi için kullanılır; framework'e veya IO kaynağına bağımlı değildir
 * (domain katmanı §1.2 gereği bu modülü ASLA import etmez — logger IO'dur).
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  /** Sabit alanları (ör. `requestId`, `actorId`) taşıyan bir alt logger döner. */
  child(bindings: LogFields): Logger;
}

interface ConsoleLike {
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

const LEVEL_TO_CONSOLE_METHOD: Record<LogLevel, keyof ConsoleLike> = {
  debug: "debug",
  info: "info",
  warn: "warn",
  error: "error",
};

export class ConsoleLogger implements Logger {
  private readonly bindings: LogFields;
  private readonly sink: ConsoleLike;

  constructor(bindings: LogFields = {}, sink: ConsoleLike = console) {
    this.bindings = bindings;
    this.sink = sink;
  }

  debug(message: string, fields?: LogFields): void {
    this.write("debug", message, fields);
  }

  info(message: string, fields?: LogFields): void {
    this.write("info", message, fields);
  }

  warn(message: string, fields?: LogFields): void {
    this.write("warn", message, fields);
  }

  error(message: string, fields?: LogFields): void {
    this.write("error", message, fields);
  }

  child(bindings: LogFields): Logger {
    return new ConsoleLogger({ ...this.bindings, ...bindings }, this.sink);
  }

  private write(level: LogLevel, message: string, fields?: LogFields): void {
    const entry = {
      level,
      time: new Date().toISOString(),
      message,
      ...this.bindings,
      ...fields,
    };
    this.sink[LEVEL_TO_CONSOLE_METHOD[level]](JSON.stringify(entry));
  }
}

export const knowledgeEngineLogger: Logger = new ConsoleLogger({ module: "knowledge-engine" });
