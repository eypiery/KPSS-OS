// Minimal JSON-Schema validator (draft-07 subset) so the orchestration layer stays
// dependency-free: type, enum, const, required, properties, additionalProperties, items,
// minItems, maxItems, minLength, pattern, minimum, maximum, oneOf, anyOf, $ref (#/definitions/..).
export function validate(schema, value, root = schema, at = "$") {
  const errors = [];
  const push = (msg) => errors.push(`${at}: ${msg}`);

  if (schema.$ref) {
    const name = schema.$ref.replace(/^#\/definitions\//, "");
    const target = root.definitions?.[name];
    if (!target) return [`${at}: unresolved $ref ${schema.$ref}`];
    return validate(target, value, root, at);
  }
  if (schema.const !== undefined && value !== schema.const) push(`must equal ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) push(`must be one of ${schema.enum.join(", ")} (got ${JSON.stringify(value)})`);

  const types = schema.type ? [].concat(schema.type) : null;
  if (types) {
    const actual = value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
    const ok = types.some((t) => t === actual || (t === "number" && actual === "integer"));
    if (!ok) {
      push(`expected ${types.join("|")}, got ${actual}`);
      return errors;
    }
  }
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((s) => validate(s, value, root, at).length === 0).length;
    if (matches !== 1) push(`must match exactly one of oneOf (matched ${matches})`);
  }
  if (schema.anyOf && !schema.anyOf.some((s) => validate(s, value, root, at).length === 0)) push("must match at least one of anyOf");

  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) push(`shorter than ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) push(`does not match /${schema.pattern}/`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) push(`< ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) push(`> ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) push(`fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) push(`more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => errors.push(...validate(schema.items, v, root, `${at}[${i}]`)));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) push(`missing required "${key}"`);
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) errors.push(...validate(props[k], v, root, `${at}.${k}`));
      else if (schema.additionalProperties === false) push(`unexpected property "${k}"`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
        errors.push(...validate(schema.additionalProperties, v, root, `${at}.${k}`));
      }
    }
  }
  return errors;
}

export function assertValid(schema, value, label = "value") {
  const errors = validate(schema, value);
  if (errors.length) throw new Error(`${label} failed schema validation:\n  - ${errors.slice(0, 12).join("\n  - ")}`);
  return value;
}
