// Secret redaction for everything that leaves the bridge. The local adapter never reads credential files, but
// messages copied from orchestrator logs (task feedback, blocker reasons) may quote a token by accident.
const PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED PRIVATE KEY]"],
  [/\b(sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,})/g, "[REDACTED]"],
  [/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, "[REDACTED]"],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, "[REDACTED]"],
  [/\bya29\.[0-9A-Za-z_-]{20,}/g, "[REDACTED]"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "[REDACTED]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[REDACTED JWT]"],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi, "$1 [REDACTED]"],
  [/((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|https?):\/\/[^:\s/@]+:)[^@\s]+@/gi, "$1[REDACTED]@"],
  [
    /\b([A-Za-z0-9_]*(?:api[_-]?key|secret|token|password|passwd|cookie|session[_-]?key|private[_-]?key|credential)[A-Za-z0-9_]*)(["']?\s*[:=]\s*["']?)([^\s"',;]{6,})/gi,
    "$1$2[REDACTED]",
  ],
];

export function redactString(input: string): string {
  let out = input;
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return out;
}

const SECRET_KEY = /^(.*(api[_-]?key|secret|token|password|passwd|cookie|credential|authorization|private[_-]?key).*)$/i;

/** Deep-redacts strings; values under secret-looking keys are dropped entirely. Returns a new value. */
export function redactDeep<T>(value: T, depth = 0): T {
  if (depth > 12) return value;
  if (typeof value === "string") return redactString(value) as T;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, depth + 1)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) && typeof v === "string" ? "[REDACTED]" : redactDeep(v, depth + 1);
    }
    return out as T;
  }
  return value;
}
