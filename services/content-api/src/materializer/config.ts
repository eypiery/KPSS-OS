/**
 * W6-M — the materializer's ONLY configuration reader (WAVE6_EXECUTION_BRIEF §2 T4, T10; §4 W6-M "Invocation contract").
 *
 * Exactly four environment variables, read nowhere else in content-api (W6-E `content-api-no-db-fence`; the
 * `platform-event-backbone` `dbConnectionOwnership` allowance names this exact file):
 *
 *   PLATFORM_EVENT_BACKBONE_DATABASE_URL   the platform event backbone (read-only use: SELECT on platform_event_backbone)
 *   CONTENT_API_PLATFORM_BASE_URL          the Spring platform-app base URL (http/https origin, optional path prefix);
 *                                          the W6-S / W6-T route paths are appended by published-version-http-client.ts
 *   CONTENT_API_PLATFORM_SERVICE_SECRET    the `content-api` workload credential for those routes (T10)
 *   CONTENT_GENERATIONS_DIR                the WRITABLE generations root — required, no default: the materializer never
 *                                          writes into the baked, git-tracked `services/content-api/generations/`
 *
 * A missing or malformed input → {@link MaterializerConfigError} (materializer-index.ts maps it to exit 6) BEFORE any
 * read, connection or lock. Error messages name the variable only, never its value.
 */

import path from "node:path";
import { BAKED_GENERATIONS_DIR } from "../delivery/pointer.js";

export interface MaterializerConfig {
  /** postgres:// or postgresql:// URL of the platform event backbone. */
  readonly backboneDatabaseUrl: string;
  /** Spring platform-app base URL without a trailing slash. */
  readonly platformBaseUrl: string;
  /** The `content-api` caller credential (never logged). */
  readonly platformServiceSecret: string;
  /** Absolute, writable generations root (never the baked root). */
  readonly generationsDir: string;
}

export type MaterializerConfigVariable =
  | "PLATFORM_EVENT_BACKBONE_DATABASE_URL"
  | "CONTENT_API_PLATFORM_BASE_URL"
  | "CONTENT_API_PLATFORM_SERVICE_SECRET"
  | "CONTENT_GENERATIONS_DIR";

export class MaterializerConfigError extends Error {
  constructor(
    readonly variable: MaterializerConfigVariable,
    readonly reason: "MISSING" | "MALFORMED",
    detail: string,
  ) {
    super(`${variable} ${reason === "MISSING" ? "is not set" : `is malformed: ${detail}`}`);
    this.name = "MaterializerConfigError";
  }
}

function present(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => {
    const resolved = path.resolve(p).replace(/[\\/]+$/, "");
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return norm(a) === norm(b);
}

/** Reads and validates the four materializer inputs from `process.env`. Throws {@link MaterializerConfigError}. */
export function loadMaterializerConfig(): MaterializerConfig {
  const backbone = process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL;
  const baseUrl = process.env.CONTENT_API_PLATFORM_BASE_URL;
  const secret = process.env.CONTENT_API_PLATFORM_SERVICE_SECRET;
  const generationsDir = process.env.CONTENT_GENERATIONS_DIR;

  if (!present(backbone)) throw new MaterializerConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MISSING", "");
  let backboneUrl: URL;
  try {
    backboneUrl = new URL(backbone.trim());
  } catch {
    throw new MaterializerConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MALFORMED", "not a URL");
  }
  if (backboneUrl.protocol !== "postgres:" && backboneUrl.protocol !== "postgresql:") {
    throw new MaterializerConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MALFORMED", "scheme must be postgres(ql)");
  }

  if (!present(baseUrl)) throw new MaterializerConfigError("CONTENT_API_PLATFORM_BASE_URL", "MISSING", "");
  let platformUrl: URL;
  try {
    platformUrl = new URL(baseUrl.trim());
  } catch {
    throw new MaterializerConfigError("CONTENT_API_PLATFORM_BASE_URL", "MALFORMED", "not a URL");
  }
  if (platformUrl.protocol !== "http:" && platformUrl.protocol !== "https:") {
    throw new MaterializerConfigError("CONTENT_API_PLATFORM_BASE_URL", "MALFORMED", "scheme must be http(s)");
  }
  if (platformUrl.search !== "" || platformUrl.hash !== "" || platformUrl.username !== "" || platformUrl.password !== "") {
    throw new MaterializerConfigError("CONTENT_API_PLATFORM_BASE_URL", "MALFORMED", "no query, fragment or userinfo");
  }

  if (!present(secret)) throw new MaterializerConfigError("CONTENT_API_PLATFORM_SERVICE_SECRET", "MISSING", "");

  if (!present(generationsDir)) throw new MaterializerConfigError("CONTENT_GENERATIONS_DIR", "MISSING", "");
  if (!path.isAbsolute(generationsDir.trim())) {
    throw new MaterializerConfigError("CONTENT_GENERATIONS_DIR", "MALFORMED", "must be an absolute path");
  }
  if (samePath(generationsDir.trim(), BAKED_GENERATIONS_DIR)) {
    throw new MaterializerConfigError("CONTENT_GENERATIONS_DIR", "MALFORMED", "must not be the baked generations root");
  }

  return Object.freeze({
    backboneDatabaseUrl: backbone.trim(),
    platformBaseUrl: platformUrl.toString().replace(/\/+$/, ""),
    platformServiceSecret: secret,
    generationsDir: path.resolve(generationsDir.trim()),
  });
}
