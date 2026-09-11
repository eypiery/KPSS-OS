// W2-D remediation (third Codex re-audit, W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS) —
// regenerates the deterministic date-time differential corpus consumed by
// RegistrationEventDateTimeOracleParityTest
// (platform-account/src/test/resources/w2d/datetime-differential-corpus.json).
//
// Runs against the REAL repository Ajv2020 + ajv-formats pipeline (the exact
// construction contracts/codegen/resolve.mjs uses: `new Ajv2020(...); addFormats(ajv)`
// with no `mode` option -> ajv-formats "fullFormats", "date-time" = strictTimeZone).
// That live Ajv instance is the canonical oracle for every case's expected verdict.
//
// Usage (from the repo root, needs the root node_modules -- ajv + ajv-formats):
//   node services/spring-platform/scripts/generate-datetime-differential-corpus.mjs
// writes platform-account/src/test/resources/w2d/datetime-differential-corpus.json.
//
// Every separator character is built from an explicit numeric codepoint
// (String.fromCodePoint) -- never a raw literal -- so there is zero ambiguity about
// which character is under test.
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const OUTPUT_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "platform-account",
  "src",
  "test",
  "resources",
  "w2d",
  "datetime-differential-corpus.json",
);

const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: true });
addFormats(ajv); // no `mode` option -> fullFormats (see contracts/codegen/resolve.mjs)
const validate = ajv.compile({ type: "string", format: "date-time" });

function oracle(value) {
  return validate(value) === true;
}

const cp = (n) => String.fromCodePoint(n);

// ---- Dimension 1: the mandatory Unicode date/time separator matrix -------------
// [name, codepoint] -- codepoints per the task's mandatory matrix (ECMAScript
// WhiteSpace + LineTerminator: TAB/LF/VT/FF/CR/SPACE/NBSP/ZWNBSP plus every Zs
// (Space_Separator) category codepoint, plus LS/PS) -- plus adversarial characters
// that LOOK like whitespace but are NOT in the ECMAScript \s domain.
const SEPARATORS = [
  ["T", 0x0054],
  ["t", 0x0074],
  ["SPACE", 0x0020],
  ["TAB", 0x0009],
  ["LF", 0x000a],
  ["VT", 0x000b],
  ["FF", 0x000c],
  ["CR", 0x000d],
  ["NBSP", 0x00a0],
  ["OGHAM_SPACE_MARK", 0x1680],
  ["EN_QUAD", 0x2000],
  ["EM_QUAD", 0x2001],
  ["EN_SPACE", 0x2002],
  ["EM_SPACE", 0x2003],
  ["THREE_PER_EM_SPACE", 0x2004],
  ["FOUR_PER_EM_SPACE", 0x2005],
  ["SIX_PER_EM_SPACE", 0x2006],
  ["FIGURE_SPACE", 0x2007],
  ["PUNCTUATION_SPACE", 0x2008],
  ["THIN_SPACE", 0x2009],
  ["HAIR_SPACE", 0x200a],
  ["LINE_SEPARATOR", 0x2028],
  ["PARAGRAPH_SEPARATOR", 0x2029],
  ["NARROW_NBSP", 0x202f],
  ["MEDIUM_MATHEMATICAL_SPACE", 0x205f],
  ["IDEOGRAPHIC_SPACE", 0x3000],
  ["ZWNBSP_BOM", 0xfeff],
  // adversarial: NOT whitespace in the ECMAScript/Ajv domain -- must still reject
  ["ZERO_WIDTH_SPACE", 0x200b],
  ["WORD_JOINER", 0x2060],
  ["SOFT_HYPHEN", 0x00ad],
  ["MONGOLIAN_VOWEL_SEPARATOR", 0x180e],
  ["LETTER_X", 0x0078],
  ["DIGIT_5", 0x0035],
  ["HYPHEN", 0x002d],
].map(([name, codepoint]) => [name, cp(codepoint)]);

const SKELETONS = [
  ["2026-09-11", "00:00:00Z"],
  ["2026-09-11", "00:00:00.123Z"],
  ["2026-09-11", "00:00:00+03:00"],
  ["2026-09-11", "00:00:00+01"],
  ["2026-09-11", "00:00:00+0100"],
  ["1990-12-31", "23:59:60Z"],
  ["2024-02-29", "00:00:00z"],
  ["2026-09-11", "00:00"], // invalid: missing seconds (separator-independent negative control)
  ["2026-09-11", "00:00:00"], // invalid: missing timezone (separator-independent negative control)
];

const cases = [];
function add(group, value) {
  cases.push({ group, value, expected: oracle(value) });
}

for (const [sepName, sep] of SEPARATORS) {
  for (const [date, time] of SKELETONS) {
    add(`sep:${sepName}`, date + sep + time);
  }
}

// ---- Dimension 2: fractional-second precision sweep -----------------------------
const T = cp(0x0054);
const NBSP = cp(0x00a0);
for (const digits of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 100, 200, 300, 400, 500]) {
  const frac = digits === 0 ? "" : "." + "1".repeat(digits);
  for (const [offName, off] of [
    ["Z", "Z"],
    ["OFFSET", "+03:00"],
    ["OFFSET_NO_COLON", "+0100"],
  ]) {
    for (const [sepName, sep] of [
      ["T", T],
      ["NBSP", NBSP],
    ]) {
      add(`frac:${digits}:${offName}:${sepName}`, `2026-09-11${sep}00:00:00${frac}${off}`);
    }
  }
}

// ---- Dimension 3: year / offset / leap-second matrix -----------------------------
const EM_SPACE = cp(0x2003);
const THIN_SPACE = cp(0x2009);
const FF = cp(0x000c);
const YEARS = ["0000", "0001", "0099", "0999", "1900", "2000", "2024", "2026", "9999"];
const OFFSETS = [
  "Z",
  "z",
  "+00",
  "-00",
  "+0000",
  "-0000",
  "+00:00",
  "-00:00",
  "+01",
  "+0100",
  "+01:00",
  "-01:00",
  "+23",
  "+23:59",
  "-23:59",
  "+24",
  "+24:00",
  "+99",
  "+99:99",
];
for (const year of YEARS) {
  for (const offset of OFFSETS) {
    for (const [sepName, sep] of [
      ["T", T],
      ["EM_SPACE", EM_SPACE],
    ]) {
      add(`year-offset:${year}:${offset}:${sepName}`, `${year}-06-15${sep}12:00:00${offset}`);
    }
  }
}
const LEAP_SECOND_FAMILIES = ["23:59:60Z", "23:59:60+00:00", "23:59:60-00:00", "23:59:60+01:00", "00:59:60+01:00"];
for (const time of LEAP_SECOND_FAMILIES) {
  for (const [sepName, sep] of [
    ["T", T],
    ["THIN_SPACE", THIN_SPACE],
    ["FF", FF],
  ]) {
    add(`leap:${time}:${sepName}`, `1990-12-31${sep}${time}`);
  }
}

// ---- Dimension 3b: separator x offset x date full cross (volume + cross-coverage) ----
const CROSS_DATES = ["2026-09-11", "2024-02-29", "1900-01-01"];
for (const [sepName, sep] of SEPARATORS) {
  for (const offset of OFFSETS) {
    for (const date of CROSS_DATES) {
      add(`sep-offset-date:${sepName}:${offset}:${date}`, `${date}${sep}12:00:00${offset}`);
    }
  }
}

// ---- Dimension 4: malformed-shape negative controls, varying separator ----------
const ZERO_WIDTH_SPACE = cp(0x200b);
const CR = cp(0x000d);
const IDEOGRAPHIC_SPACE = cp(0x3000);
const INVALID_SKELETONS = [
  ["2026-13-01", "00:00:00Z"], // invalid month
  ["2026-09-32", "00:00:00Z"], // invalid day
  ["2026-02-29", "00:00:00Z"], // non-leap Feb 29
  ["2026-09-11", "00:00:00+01:02:03"], // seconds in the offset
  ["2026-09-11", "00:00:00.Z"], // malformed fraction
  ["2026-09-11", "aa:00:00Z"], // non-numeric hour
];
for (const [date, time] of INVALID_SKELETONS) {
  for (const [sepName, sep] of [
    ["T", T],
    ["NBSP", NBSP],
    ["ZERO_WIDTH_SPACE", ZERO_WIDTH_SPACE],
    ["CR", CR],
    ["IDEOGRAPHIC_SPACE", IDEOGRAPHIC_SPACE],
  ]) {
    add(`invalid-shape:${date}:${time}:${sepName}`, date + sep + time);
  }
}
// empty / whitespace-only / non-canonical
for (const v of ["", cp(0x0020), cp(0x00a0), "not-a-date", "2026-09-11", "T00:00:00Z", "2026-09-11T", "2026-09-11TT00:00:00Z"]) {
  add("degenerate", v);
}
// leading/trailing EXTRA whitespace around an otherwise-valid string (not just the separator)
for (const padCp of [0x0020, 0x00a0, 0x0009, 0x000a]) {
  const pad = cp(padCp);
  add("padded", pad + "2026-09-11T00:00:00Z");
  add("padded", "2026-09-11T00:00:00Z" + pad);
}

const validCount = cases.filter((c) => c.expected).length;
const invalidCount = cases.length - validCount;
console.log(`total=${cases.length} valid=${validCount} invalid=${invalidCount}`);

writeFileSync(
  OUTPUT_PATH,
  JSON.stringify(
    { generatedBy: "ajv2020+ajv-formats (fullFormats, strictTimeZone via full mode)", count: cases.length, cases },
    null,
    0,
  ),
);
console.log(`wrote ${OUTPUT_PATH}`);
