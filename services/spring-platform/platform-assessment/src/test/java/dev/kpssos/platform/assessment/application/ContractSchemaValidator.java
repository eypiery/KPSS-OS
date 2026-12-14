package dev.kpssos.platform.assessment.application;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.TextNode;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * W9-E test-only validator that checks a JSON instance against the canonical Draft 2020-12 contract sources under
 * {@code contracts/schema/} (it never restates a schema rule: every rule is read from the files, the same discipline as
 * {@code AccountEventContract}). The Spring build has no JSON Schema library, so this interprets the keyword subset the
 * repository's schemas use. It FAILS CLOSED: a keyword, a {@code format} or a {@code $ref} it does not understand is a
 * violation, never silently accepted, so a schema that grows a construct this class cannot evaluate turns the check red
 * instead of green.
 *
 * <p>Numbers are read exactly ({@link BigDecimal}), so {@code multipleOf: 0.01} is the exact decimal rule. Violations
 * name instance paths and keywords only; payload values are never printed.
 */
final class ContractSchemaValidator {

  /** The {@code $id} prefix every repository schema uses; it maps onto {@code <repo>/contracts/schema/}. */
  static final String SCHEMA_BASE = "https://contracts.kpss-os.dev/schema/";

  /** W9-C's event contract (WAVE9_EXECUTION_BRIEF §4 W9-C). Absent until W9-C commits. */
  static final String COMPLETED_EVENT_SCHEMA = "contracts/schema/events/assessment-attempt-completed.v1.json";

  /** The committed strict new-producer envelope base (shared, present today). */
  static final String ENRICHED_ENVELOPE = "contracts/schema/shared/event-envelope.v1.json#/$defs/EnrichedEventEnvelope";

  /** Exact reader: decimals as {@link BigDecimal}, never through {@code double}. */
  static final ObjectMapper EXACT =
      JsonMapper.builder()
          .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
          .nodeFactory(JsonNodeFactory.withExactBigDecimals(true))
          .build();

  private static final Set<String> ANNOTATIONS =
      Set.of("$schema", "$id", "$comment", "$defs", "title", "description", "examples", "default", "deprecated", "readOnly", "writeOnly", "tsType");
  private static final Pattern UUID_FORMAT = Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
  private static final int MAX_DEPTH = 256;

  private final Path root;
  private final Map<URI, JsonNode> documents = new HashMap<>();

  ContractSchemaValidator() {
    this.root = repoRoot();
  }

  static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null && !Files.isRegularFile(dir.resolve("contracts/schema/shared/scalars.v1.json"))) {
      dir = dir.getParent();
    }
    if (dir == null) throw new IllegalStateException("cannot locate the repository root (contracts/schema/shared/scalars.v1.json)");
    return dir;
  }

  /** True when {@code relativeFile} (repo-relative, no fragment) exists. */
  boolean exists(String relativeFile) {
    return Files.isRegularFile(root.resolve(relativeFile));
  }

  /** Reads JSON text exactly (decimals as {@link BigDecimal}). */
  static JsonNode readExact(String json) {
    try {
      return EXACT.readTree(json);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /**
   * Violations of {@code instance} against the schema at {@code schemaRef}: a repo-relative path under {@code
   * contracts/schema/}, optionally with a JSON-pointer fragment ({@code …json#/$defs/X}). Empty = valid.
   */
  List<String> validate(JsonNode instance, String schemaRef) {
    if (!schemaRef.startsWith("contracts/schema/")) throw new IllegalArgumentException("schemaRef must be under contracts/schema/");
    URI target = URI.create(SCHEMA_BASE + schemaRef.substring("contracts/schema/".length()));
    List<String> out = new ArrayList<>();
    Resolved r = resolve(target, out, "$");
    if (r != null) eval(r.schema(), r.base(), instance, "$", out, 0);
    return out;
  }

  /** Violations of {@code instance} against an inline {@code schema} (base = {@link #SCHEMA_BASE}). */
  List<String> validateInline(JsonNode instance, JsonNode schema) {
    List<String> out = new ArrayList<>();
    eval(schema, URI.create(SCHEMA_BASE), instance, "$", out, 0);
    return out;
  }

  private record Resolved(JsonNode schema, URI base) {}

  private Resolved resolve(URI target, List<String> out, String path) {
    String text = target.toString();
    int hash = text.indexOf('#');
    URI document = URI.create(hash < 0 ? text : text.substring(0, hash));
    String fragment = target.getFragment();
    if (!document.toString().startsWith(SCHEMA_BASE)) {
      out.add(path + ": unresolvable $ref outside the repository contracts (" + document + ")");
      return null;
    }
    JsonNode doc = documents.get(document);
    if (doc == null) {
      Path file = root.resolve("contracts/schema").resolve(document.toString().substring(SCHEMA_BASE.length()));
      if (!Files.isRegularFile(file)) {
        out.add(path + ": unresolvable $ref, no file " + root.relativize(file).toString().replace('\\', '/'));
        return null;
      }
      try {
        doc = EXACT.readTree(Files.readString(file));
      } catch (IOException e) {
        throw new UncheckedIOException(e);
      }
      documents.put(document, doc);
    }
    JsonNode schema = fragment == null || fragment.isEmpty() ? doc : doc.at(fragment);
    if (schema.isMissingNode()) {
      out.add(path + ": unresolvable $ref fragment #" + fragment + " in " + document);
      return null;
    }
    return new Resolved(schema, document);
  }

  private void eval(JsonNode schema, URI base, JsonNode inst, String path, List<String> out, int depth) {
    if (depth > MAX_DEPTH) {
      out.add(path + ": schema recursion deeper than " + MAX_DEPTH);
      return;
    }
    if (schema.isBoolean()) {
      if (!schema.booleanValue()) out.add(path + ": schema false");
      return;
    }
    if (!schema.isObject()) {
      out.add(path + ": schema is neither an object nor a boolean");
      return;
    }
    if (schema.has("$id")) base = base.resolve(schema.get("$id").asText());
    for (Iterator<Map.Entry<String, JsonNode>> it = schema.fields(); it.hasNext(); ) {
      Map.Entry<String, JsonNode> e = it.next();
      String k = e.getKey();
      JsonNode v = e.getValue();
      if (ANNOTATIONS.contains(k) || k.startsWith("x-")) continue;
      switch (k) {
        case "$ref" -> {
          Resolved r = resolve(base.resolve(v.asText()), out, path);
          if (r != null) eval(r.schema(), r.base(), inst, path, out, depth + 1);
        }
        case "type" -> {
          boolean ok = false;
          if (v.isArray()) {
            for (JsonNode t : v) ok |= hasType(inst, t.asText());
          } else {
            ok = hasType(inst, v.asText());
          }
          if (!ok) out.add(path + ": type is not " + v);
        }
        case "const" -> {
          if (!same(inst, v)) out.add(path + ": const mismatch");
        }
        case "enum" -> {
          boolean ok = false;
          for (JsonNode option : v) ok |= same(inst, option);
          if (!ok) out.add(path + ": not in enum");
        }
        case "pattern" -> {
          if (inst.isTextual() && !Pattern.compile(v.asText()).matcher(inst.textValue()).find()) out.add(path + ": pattern mismatch");
        }
        case "minLength" -> {
          if (inst.isTextual() && codePoints(inst) < v.asInt()) out.add(path + ": shorter than minLength " + v.asInt());
        }
        case "maxLength" -> {
          if (inst.isTextual() && codePoints(inst) > v.asInt()) out.add(path + ": longer than maxLength " + v.asInt());
        }
        case "format" -> format(v.asText(), inst, path, out);
        case "minimum" -> {
          if (inst.isNumber() && inst.decimalValue().compareTo(v.decimalValue()) < 0) out.add(path + ": below minimum");
        }
        case "maximum" -> {
          if (inst.isNumber() && inst.decimalValue().compareTo(v.decimalValue()) > 0) out.add(path + ": above maximum");
        }
        case "exclusiveMinimum" -> {
          if (inst.isNumber() && inst.decimalValue().compareTo(v.decimalValue()) <= 0) out.add(path + ": not above exclusiveMinimum");
        }
        case "exclusiveMaximum" -> {
          if (inst.isNumber() && inst.decimalValue().compareTo(v.decimalValue()) >= 0) out.add(path + ": not below exclusiveMaximum");
        }
        case "multipleOf" -> {
          if (inst.isNumber() && inst.decimalValue().remainder(v.decimalValue()).signum() != 0) out.add(path + ": not a multipleOf " + v);
        }
        case "properties" -> {
          if (inst.isObject()) {
            for (Iterator<Map.Entry<String, JsonNode>> p = v.fields(); p.hasNext(); ) {
              Map.Entry<String, JsonNode> prop = p.next();
              if (inst.has(prop.getKey())) eval(prop.getValue(), base, inst.get(prop.getKey()), path + "." + prop.getKey(), out, depth + 1);
            }
          }
        }
        case "required" -> {
          if (inst.isObject()) {
            for (JsonNode name : v) if (!inst.has(name.asText())) out.add(path + ": missing required " + name.asText());
          }
        }
        case "additionalProperties" -> {
          if (inst.isObject()) {
            Set<String> declared = new HashSet<>();
            if (schema.has("properties")) schema.get("properties").fieldNames().forEachRemaining(declared::add);
            for (Iterator<String> names = inst.fieldNames(); names.hasNext(); ) {
              String name = names.next();
              if (declared.contains(name)) continue;
              if (v.isBoolean() && !v.booleanValue()) out.add(path + ": undeclared key " + name);
              else eval(v, base, inst.get(name), path + "." + name, out, depth + 1);
            }
          }
        }
        case "propertyNames" -> {
          if (inst.isObject()) {
            for (Iterator<String> names = inst.fieldNames(); names.hasNext(); ) {
              String name = names.next();
              eval(v, base, TextNode.valueOf(name), path + "{key}", out, depth + 1);
            }
          }
        }
        case "minProperties" -> {
          if (inst.isObject() && inst.size() < v.asInt()) out.add(path + ": fewer than minProperties");
        }
        case "maxProperties" -> {
          if (inst.isObject() && inst.size() > v.asInt()) out.add(path + ": more than maxProperties");
        }
        case "dependentSchemas" -> {
          if (inst.isObject()) {
            for (Iterator<Map.Entry<String, JsonNode>> d = v.fields(); d.hasNext(); ) {
              Map.Entry<String, JsonNode> dep = d.next();
              if (inst.has(dep.getKey())) eval(dep.getValue(), base, inst, path, out, depth + 1);
            }
          }
        }
        case "items" -> {
          if (v.isArray()) {
            out.add(path + ": unsupported array-form items (Draft 2020-12 uses prefixItems)");
          } else if (inst.isArray()) {
            for (int i = 0; i < inst.size(); i++) eval(v, base, inst.get(i), path + "[" + i + "]", out, depth + 1);
          }
        }
        case "minItems" -> {
          if (inst.isArray() && inst.size() < v.asInt()) out.add(path + ": fewer than minItems " + v.asInt());
        }
        case "maxItems" -> {
          if (inst.isArray() && inst.size() > v.asInt()) out.add(path + ": more than maxItems " + v.asInt());
        }
        case "uniqueItems" -> {
          if (inst.isArray() && v.asBoolean()) {
            for (int i = 0; i < inst.size(); i++) {
              for (int j = i + 1; j < inst.size(); j++) if (same(inst.get(i), inst.get(j))) out.add(path + ": duplicate items " + i + "/" + j);
            }
          }
        }
        case "contains" -> {
          if (inst.isArray()) {
            boolean any = false;
            for (JsonNode item : inst) any |= passes(v, base, item, depth);
            if (!any) out.add(path + ": no item matches contains");
          }
        }
        case "allOf" -> {
          for (JsonNode sub : v) eval(sub, base, inst, path, out, depth + 1);
        }
        case "anyOf" -> {
          boolean any = false;
          for (JsonNode sub : v) any |= passes(sub, base, inst, depth);
          if (!any) out.add(path + ": matches no anyOf branch");
        }
        case "oneOf" -> {
          int matches = 0;
          for (JsonNode sub : v) if (passes(sub, base, inst, depth)) matches++;
          if (matches != 1) out.add(path + ": matches " + matches + " oneOf branches (exactly 1 required)");
        }
        case "not" -> {
          if (passes(v, base, inst, depth)) out.add(path + ": matches a not schema");
        }
        case "if" -> {
          if (passes(v, base, inst, depth)) {
            if (schema.has("then")) eval(schema.get("then"), base, inst, path, out, depth + 1);
          } else if (schema.has("else")) {
            eval(schema.get("else"), base, inst, path, out, depth + 1);
          }
        }
        case "then", "else" -> {
          // evaluated under "if"; without "if" they have no effect (Draft 2020-12)
        }
        default -> out.add(path + ": unsupported schema keyword '" + k + "' (this validator fails closed)");
      }
    }
  }

  private boolean passes(JsonNode schema, URI base, JsonNode inst, int depth) {
    List<String> scratch = new ArrayList<>();
    eval(schema, base, inst, "$", scratch, depth + 1);
    return scratch.isEmpty();
  }

  private static void format(String format, JsonNode inst, String path, List<String> out) {
    if (!inst.isTextual()) return;
    String s = inst.textValue();
    switch (format) {
      case "uuid" -> {
        if (!UUID_FORMAT.matcher(s).matches()) out.add(path + ": not a uuid");
      }
      case "date" -> {
        try {
          LocalDate.parse(s);
        } catch (DateTimeParseException e) {
          out.add(path + ": not an RFC 3339 full-date");
        }
      }
      case "date-time" -> {
        try {
          if (!s.matches("^\\d{4}-\\d{2}-\\d{2}[Tt]\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?([Zz]|[+-]\\d{2}:\\d{2})$")) throw new DateTimeParseException("shape", s, 0);
          OffsetDateTime.parse(s.toUpperCase(java.util.Locale.ROOT));
        } catch (DateTimeParseException e) {
          out.add(path + ": not an RFC 3339 date-time");
        }
      }
      default -> out.add(path + ": unsupported format '" + format + "' (this validator fails closed)");
    }
  }

  private static boolean hasType(JsonNode inst, String type) {
    return switch (type) {
      case "object" -> inst.isObject();
      case "array" -> inst.isArray();
      case "string" -> inst.isTextual();
      case "boolean" -> inst.isBoolean();
      case "null" -> inst.isNull();
      case "number" -> inst.isNumber();
      case "integer" -> inst.isIntegralNumber() || (inst.isNumber() && inst.decimalValue().stripTrailingZeros().scale() <= 0);
      default -> false;
    };
  }

  private static int codePoints(JsonNode text) {
    String s = text.textValue();
    return s.codePointCount(0, s.length());
  }

  /** JSON equality (numbers by value, objects by key set). */
  static boolean same(JsonNode a, JsonNode b) {
    if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) == 0;
    if (a.isObject() && b.isObject()) {
      if (a.size() != b.size()) return false;
      for (Iterator<String> it = a.fieldNames(); it.hasNext(); ) {
        String k = it.next();
        if (!b.has(k) || !same(a.get(k), b.get(k))) return false;
      }
      return true;
    }
    if (a.isArray() && b.isArray()) {
      if (a.size() != b.size()) return false;
      for (int i = 0; i < a.size(); i++) if (!same(a.get(i), b.get(i))) return false;
      return true;
    }
    return a.equals(b);
  }

  /**
   * The foundation relay's wire form of a stored outbox envelope: {@code OutboxStore.append} stores the optional,
   * non-nullable keys {@code aggregateVersion}/{@code traceparent}/{@code tracestate} as explicit JSON {@code null}
   * when unset, and {@code PostgresEventBackbone.serialize} OMITS exactly those nulls on the wire (W2-D remediation;
   * {@code causationId}, a required nullable key, is untouched). The contract binds the wire form, so the schema is
   * applied to this copy. Nothing else is changed.
   */
  static JsonNode wireForm(JsonNode stored) {
    JsonNode copy = stored.deepCopy();
    if (copy instanceof com.fasterxml.jackson.databind.node.ObjectNode envelope) {
      for (String key : RELAY_OMITTED_WHEN_NULL) {
        JsonNode field = envelope.get(key);
        if (field != null && field.isNull()) envelope.remove(key);
      }
    }
    return copy;
  }

  /** {@code PostgresEventBackbone.OPTIONAL_NON_NULLABLE_FIELDS} (private there; restated, a foundation relay rule). */
  static final List<String> RELAY_OMITTED_WHEN_NULL = List.of("aggregateVersion", "traceparent", "tracestate");

  /**
   * T6 data-minimisation: keys that must never appear anywhere in the completed event (selected option, key, content
   * hash, concept ids). This is the brief's own rule (T6), not a restatement of W9-C's schema.
   */
  static List<String> forbiddenKeys(JsonNode envelope) {
    List<String> out = new ArrayList<>();
    forbidden(envelope, "$", out);
    return out;
  }

  private static final Set<String> FORBIDDEN =
      Set.of("correctOptionId", "selectedOptionId", "answerKey", "contentHash", "conceptIds");

  private static void forbidden(JsonNode n, String path, List<String> out) {
    if (n.isObject()) {
      for (Iterator<String> it = n.fieldNames(); it.hasNext(); ) {
        String k = it.next();
        if (FORBIDDEN.contains(k)) out.add("forbidden key " + k + " at " + path);
        forbidden(n.get(k), path + "." + k, out);
      }
    } else if (n.isArray()) {
      for (JsonNode e : n) forbidden(e, path + "[]", out);
    }
  }
}
