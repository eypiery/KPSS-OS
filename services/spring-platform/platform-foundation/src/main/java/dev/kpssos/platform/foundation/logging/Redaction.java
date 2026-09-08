package dev.kpssos.platform.foundation.logging;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Telemetry redaction capability (§O12 — LOCK the capability; Phase 12 owns the exact
 * policy). Seeded from the Node {@code redactSensitiveData}: a sensitive-key set + a
 * substring rule + value scrubbers (bearer, compact JWT, Postgres URL credential,
 * {@code password=}), with a recursion depth cap.
 *
 * <p>Never-list (default-deny): {@code Authorization} / bearer tokens, compact JWTs,
 * {@code x-service-auth} / pair credentials, DB connection-string passwords,
 * {@code password=} query fragments, cookies, API keys, {@code service_role}.
 */
public final class Redaction {

  static final String PLACEHOLDER = "[REDACTED]";
  private static final int MAX_DEPTH = 8;

  private static final Set<String> SENSITIVE_KEYS =
      Set.of(
          "authorization",
          "auth",
          "cookie",
          "set-cookie",
          "password",
          "passwd",
          "pwd",
          "token",
          "access_token",
          "refresh_token",
          "id_token",
          "secret",
          "api_key",
          "apikey",
          "client_secret",
          "code",
          "session",
          "service_role",
          "x-service-auth",
          "x-service-caller",
          "servicecredential",
          "paircredential",
          "credential",
          "jwt",
          "bearer");

  /** {@code Bearer <token>} anywhere in a string. */
  private static final Pattern BEARER = Pattern.compile("(?i)bearer\\s+[A-Za-z0-9._~+/=-]+");

  /** {@code Basic <base64>} HTTP auth. */
  private static final Pattern BASIC = Pattern.compile("(?i)basic\\s+[A-Za-z0-9+/=]{8,}");

  /** Compact JWS/JWT serialisation ({@code header.payload.signature}, base64url). */
  private static final Pattern COMPACT_JWT =
      Pattern.compile("eyJ[A-Za-z0-9_-]{5,}\\.[A-Za-z0-9_-]{5,}\\.[A-Za-z0-9_-]{5,}");

  /** Any {@code scheme://user:password@host} URL — scrub the password segment only. */
  private static final Pattern URL_CREDENTIAL =
      Pattern.compile("(?i)([a-z][a-z0-9+.-]*://[^:/@\\s]+:)[^@/\\s]+(@)");

  /**
   * A {@code key: value} / {@code key=value} secret fragment (colon OR equals, optional
   * quotes) — {@code password=…}, {@code x-service-auth: …}, {@code credential=…}, a
   * {@code *service-role*} key, {@code apiKey: …}.
   */
  private static final Pattern KV_SECRET =
      Pattern.compile(
          "(?i)\\b([a-z0-9_.-]*(?:password|passwd|pwd|secret|token|api[_-]?key"
              + "|x-service-auth|credential|service[_-]?role)[a-z0-9_.-]*)\\s*[:=]\\s*['\"]?[^\\s'\",;)}\\]]+");

  /** A PostgreSQL error DETAIL {@code (credential)=(value)} for a secret-ish column. */
  private static final Pattern PG_DETAIL_SECRET =
      Pattern.compile(
          "(?i)\\(([a-z0-9_]*(?:credential|secret|token|password|auth|api[_-]?key)[a-z0-9_]*)\\)\\s*=\\s*\\([^)]*\\)");

  private Redaction() {}

  /** Redact recursively. Maps are rebuilt with sensitive keys masked; strings are scrubbed. */
  public static Object redact(Object value) {
    return redact(value, 0);
  }

  public static String redactString(String value) {
    if (value == null) {
      return null;
    }
    String out = BEARER.matcher(value).replaceAll("Bearer " + PLACEHOLDER);
    out = BASIC.matcher(out).replaceAll("Basic " + PLACEHOLDER);
    out = COMPACT_JWT.matcher(out).replaceAll("[REDACTED_JWT]");
    out = URL_CREDENTIAL.matcher(out).replaceAll("$1" + PLACEHOLDER + "$2");
    out = PG_DETAIL_SECRET.matcher(out).replaceAll("($1)=(" + PLACEHOLDER + ")");
    out = KV_SECRET.matcher(out).replaceAll("$1=" + PLACEHOLDER);
    return out;
  }

  public static boolean isSensitiveKey(String key) {
    if (key == null) {
      return false;
    }
    String lower = key.toLowerCase(Locale.ROOT);
    if (SENSITIVE_KEYS.contains(lower)) {
      return true;
    }
    return lower.contains("secret") || lower.contains("password") || lower.contains("credential");
  }

  private static Object redact(Object value, int depth) {
    if (depth > MAX_DEPTH) {
      return "[MAX_DEPTH]";
    }
    if (value == null) {
      return null;
    }
    if (value instanceof String s) {
      return redactString(s);
    }
    if (value instanceof Map<?, ?> map) {
      Map<String, Object> out = new LinkedHashMap<>();
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        String key = String.valueOf(entry.getKey());
        out.put(key, isSensitiveKey(key) ? PLACEHOLDER : redact(entry.getValue(), depth + 1));
      }
      return out;
    }
    if (value instanceof Iterable<?> iterable) {
      List<Object> out = new ArrayList<>();
      for (Object item : iterable) {
        out.add(redact(item, depth + 1));
      }
      return out;
    }
    if (value instanceof Number || value instanceof Boolean) {
      return value;
    }
    return redactString(String.valueOf(value));
  }
}
