/**
 * @fileoverview Lightweight structured JSON logging with strict secret & sensitive data redaction.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntry {
  timestamp: string;
  service: string;
  level: LogLevel;
  requestId?: string;
  event: string;
  message?: string;
  metadata?: Record<string, unknown>;
  error?: {
    name: string;
    message: string;
    stack?: string;
    code?: string;
  };
}

export interface StructuredLogger {
  debug(event: string, meta?: Record<string, unknown>, message?: string): void;
  info(event: string, meta?: Record<string, unknown>, message?: string): void;
  warn(event: string, meta?: Record<string, unknown>, message?: string): void;
  error(event: string, error?: unknown, meta?: Record<string, unknown>, message?: string): void;
  child(context: { requestId?: string; [key: string]: unknown }): StructuredLogger;
}

const SENSITIVE_KEYS = new Set([
  "authorization",
  "auth",
  "cookie",
  "set-cookie",
  "password",
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "secret",
  "api_key",
  "apikey",
  "code",
  "oauth_code",
  "session",
  "studentprivatecontext",
  "service_role",
  "x-service-auth",
  "serviceauthcallersjson",
]);

/**
 * Recursively redacts sensitive keys and values from logging metadata.
 */
export function redactSensitiveData(data: unknown, depth = 0): unknown {
  if (depth > 8) return "[MAX_DEPTH_REACHED]";
  if (data === null || data === undefined) return data;

  if (typeof data === "string") {
    // Redact bearer tokens if present in a string
    if (/bearer\s+[a-zA-Z0-9._-]+/i.test(data)) {
      return data.replace(/bearer\s+[a-zA-Z0-9._-]+/gi, "Bearer [REDACTED]");
    }
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => redactSensitiveData(item, depth + 1));
  }

  if (typeof data === "object") {
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const lowerKey = key.toLowerCase();
      if (SENSITIVE_KEYS.has(lowerKey) || lowerKey.includes("secret") || lowerKey.includes("password")) {
        sanitized[key] = "[REDACTED]";
      } else {
        sanitized[key] = redactSensitiveData(value, depth + 1);
      }
    }
    return sanitized;
  }

  return data;
}

export class JsonLogger implements StructuredLogger {
  private readonly serviceName: string;
  private readonly defaultContext: Record<string, unknown>;
  private readonly outputStream: (entry: LogEntry) => void;

  constructor(options: {
    serviceName: string;
    defaultContext?: Record<string, unknown>;
    outputStream?: (entry: LogEntry) => void;
  }) {
    this.serviceName = options.serviceName;
    this.defaultContext = options.defaultContext ?? {};
    this.outputStream =
      options.outputStream ??
      ((entry: LogEntry) => {
        const jsonStr = JSON.stringify(entry);
        if (entry.level === "error") {
          console.error(jsonStr);
        } else if (entry.level === "warn") {
          console.warn(jsonStr);
        } else {
          console.log(jsonStr);
        }
      });
  }

  private createEntry(
    level: LogLevel,
    event: string,
    meta?: Record<string, unknown>,
    message?: string,
    err?: unknown
  ): LogEntry {
    const combinedMeta = {
      ...this.defaultContext,
      ...meta,
    };

    const requestId = typeof combinedMeta.requestId === "string" ? combinedMeta.requestId : undefined;
    delete combinedMeta.requestId;

    const sanitizedMeta = redactSensitiveData(combinedMeta) as Record<string, unknown>;

    let errorObj: LogEntry["error"] | undefined;
    if (err instanceof Error) {
      errorObj = {
        name: err.name,
        message: err.message,
        stack: process.env.NODE_ENV === "production" ? undefined : err.stack,
        code: "code" in err && typeof (err as { code: unknown }).code === "string" ? (err as { code: string }).code : undefined,
      };
    } else if (err) {
      errorObj = {
        name: "UnknownError",
        message: String(err),
      };
    }

    return {
      timestamp: new Date().toISOString(),
      service: this.serviceName,
      level,
      requestId,
      event,
      message,
      metadata: Object.keys(sanitizedMeta).length > 0 ? sanitizedMeta : undefined,
      error: errorObj,
    };
  }

  public debug(event: string, meta?: Record<string, unknown>, message?: string): void {
    this.outputStream(this.createEntry("debug", event, meta, message));
  }

  public info(event: string, meta?: Record<string, unknown>, message?: string): void {
    this.outputStream(this.createEntry("info", event, meta, message));
  }

  public warn(event: string, meta?: Record<string, unknown>, message?: string): void {
    this.outputStream(this.createEntry("warn", event, meta, message));
  }

  public error(event: string, error?: unknown, meta?: Record<string, unknown>, message?: string): void {
    this.outputStream(this.createEntry("error", event, meta, message, error));
  }

  public child(context: { requestId?: string; [key: string]: unknown }): StructuredLogger {
    return new JsonLogger({
      serviceName: this.serviceName,
      defaultContext: {
        ...this.defaultContext,
        ...context,
      },
      outputStream: this.outputStream,
    });
  }
}

export function createLogger(serviceName: string, defaultContext?: Record<string, unknown>): StructuredLogger {
  return new JsonLogger({ serviceName, defaultContext });
}
