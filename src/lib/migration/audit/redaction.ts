/**
 * @fileoverview Secret detection + redaction for migration audit metadata (W0-C5).
 *
 * Audit intent metadata is bounded, safe context only. Sensitive keys and
 * obvious secret VALUES are rejected fail-closed by default (`scanForSecrets`);
 * an explicit `redactMetadata` is available for callers that want to sanitize
 * and record anyway.
 *
 * §O11: this is audit records, not metrics — no `user_id` / `preparation_id`
 * is used as a label anywhere. Callers should still avoid putting raw business
 * IDs into free-text metadata values.
 */

export const REDACTED = "[REDACTED]" as const;

/** Metadata key names that must never carry a real value into an audit record. */
const SENSITIVE_KEY_TOKENS = [
  "password",
  "passwd",
  "pwd",
  "secret",
  "token",
  "access_token",
  "accesstoken",
  "refresh_token",
  "refreshtoken",
  "id_token",
  "idtoken",
  "bearer",
  "authorization",
  "auth",
  "cookie",
  "set-cookie",
  "setcookie",
  "session",
  "api_key",
  "apikey",
  "client_secret",
  "clientsecret",
  "service_role",
  "servicerole",
  "service-role",
  "private_key",
  "privatekey",
  "connection_string",
  "connectionstring",
  "database_url",
  "databaseurl",
  "dsn",
  "answer_key",
  "answerkey",
  "correct_answer",
  "correctanswer",
  "rubric",
  // W5-M (WAVE5_EXECUTION_BRIEF §4 "W5-M"): the answer-key fields of the study pool and the Question Bank
  "correctindex",
  "correctoptionid",
];

/** Regexes that flag a VALUE as an obvious secret regardless of its key. */
const SECRET_VALUE_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: "jwt", pattern: /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/ },
  { name: "bearer-header", pattern: /bearer\s+[A-Za-z0-9._~+/-]{10,}=*/i },
  { name: "db-connection-string", pattern: /\b(postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/\S+/i },
  { name: "secret-key-prefix", pattern: /\b(sbp_|sb_secret_|sk_live_|sk_test_|xox[baprs]-|ghp_|glpat-)[A-Za-z0-9_-]{6,}/ },
  { name: "pem-private-key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: "aws-access-key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
];

export function isSensitiveMetadataKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[\s_-]/g, "");
  return SENSITIVE_KEY_TOKENS.some((token) => {
    const t = token.replace(/[\s_-]/g, "");
    return normalized === t || normalized.endsWith(t) || normalized.startsWith(t);
  });
}

export function detectSecretInValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  for (const { name, pattern } of SECRET_VALUE_PATTERNS) {
    if (pattern.test(value)) return name;
  }
  return null;
}

/** Also scans a plain string (e.g. a `reason` field) for secret-shaped content. */
export function detectSecretInText(text: unknown): string | null {
  return detectSecretInValue(text);
}

export interface SecretScanResult {
  clean: boolean;
  /** Keys whose NAME is sensitive. */
  sensitiveKeys: string[];
  /** `path` -> matched pattern name, for values that look like secrets. */
  secretValues: { path: string; pattern: string }[];
}

/**
 * Recursively scans a metadata object (bounded depth) for sensitive keys and
 * secret-shaped values. Does not mutate the input.
 */
export function scanForSecrets(metadata: unknown, path = "", depth = 0): SecretScanResult {
  const sensitiveKeys: string[] = [];
  const secretValues: { path: string; pattern: string }[] = [];

  if (depth > 6 || metadata === null || metadata === undefined) {
    return { clean: true, sensitiveKeys, secretValues };
  }

  if (typeof metadata === "string") {
    const hit = detectSecretInValue(metadata);
    if (hit) secretValues.push({ path: path || "$", pattern: hit });
    return { clean: secretValues.length === 0, sensitiveKeys, secretValues };
  }

  if (Array.isArray(metadata)) {
    metadata.forEach((item, index) => {
      const nested = scanForSecrets(item, `${path}[${index}]`, depth + 1);
      sensitiveKeys.push(...nested.sensitiveKeys);
      secretValues.push(...nested.secretValues);
    });
    return { clean: sensitiveKeys.length === 0 && secretValues.length === 0, sensitiveKeys, secretValues };
  }

  if (typeof metadata === "object") {
    for (const [key, value] of Object.entries(metadata as Record<string, unknown>)) {
      const childPath = path ? `${path}.${key}` : key;
      if (isSensitiveMetadataKey(key)) {
        sensitiveKeys.push(childPath);
      }
      const nested = scanForSecrets(value, childPath, depth + 1);
      sensitiveKeys.push(...nested.sensitiveKeys);
      secretValues.push(...nested.secretValues);
    }
  }

  return { clean: sensitiveKeys.length === 0 && secretValues.length === 0, sensitiveKeys, secretValues };
}

/**
 * Returns a copy of `metadata` in which:
 *   - a key whose NAME is sensitive is DROPPED entirely (so it cannot re-trip
 *     the fail-closed key check), and
 *   - a secret-shaped string VALUE is replaced by {@link REDACTED}.
 *
 * Use only when a caller has explicitly opted to sanitize-and-record; the
 * default recorder path REJECTS instead.
 */
export function redactMetadata(metadata: unknown, depth = 0): unknown {
  if (depth > 6 || metadata === null || metadata === undefined) return metadata;

  if (typeof metadata === "string") {
    return detectSecretInValue(metadata) ? REDACTED : metadata;
  }
  if (Array.isArray(metadata)) {
    return metadata.map((item) => redactMetadata(item, depth + 1));
  }
  if (typeof metadata === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(metadata as Record<string, unknown>)) {
      if (isSensitiveMetadataKey(key)) continue; // drop the whole entry
      out[key] = redactMetadata(value, depth + 1);
    }
    return out;
  }
  return metadata;
}
