// Wave 5 W5-B — generates the Knowledge Engine domain differential corpus consumed by
// KeDomainDifferentialParityTest
// (platform-knowledge-engine/src/test/resources/w5b/ke-differential-corpus.json).
//
// The oracle is the REAL Core TypeScript domain code (src/domain/knowledge-engine/*,
// src/services/knowledge-engine/drizzle/semver.ts) and, for the review gates, the REAL
// `DrizzleReviewService` driven with in-memory fake repositories and the real static
// `ValidationRegistry` (brief §1 C17 / tech-lead decision T5: Core stays unchanged). Every
// case's `expected` is whatever that code returns ({ ok: value }) or { throws: true } when it
// throws. The Java `knowledgeengine.domain` port must agree on every case.
//
// Pattern: services/spring-platform/scripts/generate-datetime-differential-corpus.mjs.
// Inputs are generated from a seeded mulberry32 PRNG plus curated adversarial groups (ES
// whitespace padding on every rule, Turkish casing, the META_LEARNING_PROMISE `\b` boundary
// under /iu, semver leading zeros / padding / values above 2^53 / `1e+23`, generated redirect
// and requires graphs, review gates). Every special character is built from an explicit
// numeric codepoint (String.fromCodePoint) — never a raw literal.
//
// Imports only pure domain modules and the IO-free review service class (whose repository /
// validation dependencies are type-only); never src/db.
//
// Usage (repo root):
//   npx tsx services/spring-platform/scripts/generate-ke-differential-corpus.mjs           # write
//   npx tsx services/spring-platform/scripts/generate-ke-differential-corpus.mjs --check   # verify
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BLOCK_PLANE_VALUES,
  CONCEPT_LIFECYCLE_OP_VALUES,
  DUPLICATE_CHECK_OUTCOME_VALUES,
  EDGE_TAXONOMY_TIER_VALUES,
  KE_STATUS_VALUES,
  KE_SUBJECT_VALUES,
  RELEASE_TYPE_VALUES,
  RESOLUTION_MODE_VALUES,
  REVIEW_OUTCOME_VALUES,
  RFC_STAGE_VALUES,
  VALIDATION_RESULT_KIND_VALUES,
  VOLATILITY_TIER_VALUES,
} from "../../../src/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "../../../src/domain/knowledge-engine/shared/roles";
import { VALIDATION_CATEGORY_VALUES, VALIDATION_LEVEL_VALUES } from "../../../src/domain/knowledge-engine/shared/validation-report";
import {
  allAllowedTransitions,
  allowedNextStates,
  classifyRedirectProposal,
  isAllowedTransition,
  isPublishableStatus,
  isTerminalState,
  preservesConceptId,
  requiresManualReassignment,
  resolveRedirectChain,
  triggersRevalidation,
} from "../../../src/domain/knowledge-engine/lifecycle-invariants";
import { bumpPartForChange, nextVersion, triggersDependentReview } from "../../../src/domain/knowledge-engine/versioning";
import { classifyVersionBump } from "../../../src/services/knowledge-engine/drizzle/semver";
import { wouldCreateRequiresCycle } from "../../../src/domain/knowledge-engine/edges";
import { evaluateAtomicity, isStructurallyAtomic, pendingHumanJudgment } from "../../../src/domain/knowledge-engine/atomicity";
import { bloomLevelOf, classifyActionVerb, isAllowedActionVerb, isBannedActionVerb } from "../../../src/domain/knowledge-engine/bloom-verb";
import {
  hasExactRepeatedSentence,
  measureDensity,
  meetsDensityRatio,
  meetsDensityRequirements,
  meetsFillerLimit,
} from "../../../src/domain/knowledge-engine/density";
import {
  countUnknownTerms,
  exceedsHardSentenceLength,
  exceedsNewConceptLimit,
  exceedsStepLimit,
  firstParagraphOrSentenceViolation,
  oversizedSentences,
  violatesParagraphOrSentenceLimits,
  withinRecommendedSentenceLength,
} from "../../../src/domain/knowledge-engine/cognitive-load";
import { splitParagraphs, splitSentences, wordCount } from "../../../src/domain/knowledge-engine/validation/rules/rule-helpers";
import { ALL_RULE_DESCRIPTORS } from "../../../src/domain/knowledge-engine/validation/registry-data";
import { StaticRuleLoader } from "../../../src/domain/knowledge-engine/validation/loader";
import { DrizzleReviewService } from "../../../src/services/knowledge-engine/drizzle/review.service";

export const CORPUS_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "platform-knowledge-engine",
  "src",
  "test",
  "resources",
  "w5b",
  "ke-differential-corpus.json",
);

export const SEED = 0x5eed_0b05;

const cp = (...codepoints) => String.fromCodePoint(...codepoints);

/** Seeded mulberry32 — deterministic across runs and engines. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------
// Codepoint tables
// ---------------------------------------------------------------------------------------------

/** The full ECMAScript \s domain (WhiteSpace + LineTerminator). */
const ES_WHITESPACE = [
  0x0009, 0x000a, 0x000b, 0x000c, 0x000d, 0x0020, 0x00a0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006,
  0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
];
/** Look-alikes that are NOT in the ES \s domain (several ARE Java Character.isWhitespace). */
const NOT_ES_WHITESPACE = [0x0085, 0x001c, 0x001d, 0x001e, 0x001f, 0x200b, 0x200c, 0x200d, 0x2060, 0x00ad, 0x180e, 0x0000, 0x0008];
const PADS = [...ES_WHITESPACE, ...NOT_ES_WHITESPACE];

const DOTTED_CAPITAL_I = cp(0x0130);
const DOTLESS_SMALL_I = cp(0x0131);
const COMBINING_DOT_ABOVE = cp(0x0307);
const LONG_S = cp(0x017f);
const KELVIN = cp(0x212a);
const SHARP_S = cp(0x00df);
const LIGATURE_FI = cp(0xfb01);
const CAPITAL_SIGMA = cp(0x03a3);
const NBSP = cp(0x00a0);
const G_OMICRON = cp(0x039f);
const G_DELTA = cp(0x0394);
const G_ALPHA = cp(0x0391);
const G_BETA = cp(0x0392);

// ---------------------------------------------------------------------------------------------
// The closed function table: corpus `fn` name -> TS oracle adapter (args are JSON values)
// ---------------------------------------------------------------------------------------------

const ENUMS = {
  KeStatus: KE_STATUS_VALUES,
  KeSubject: KE_SUBJECT_VALUES,
  ResolutionMode: RESOLUTION_MODE_VALUES,
  BlockPlane: BLOCK_PLANE_VALUES,
  EdgeTaxonomyTier: EDGE_TAXONOMY_TIER_VALUES,
  ValidationResultKind: VALIDATION_RESULT_KIND_VALUES,
  ReviewOutcome: REVIEW_OUTCOME_VALUES,
  VolatilityTier: VOLATILITY_TIER_VALUES,
  ConceptLifecycleOp: CONCEPT_LIFECYCLE_OP_VALUES,
  DuplicateCheckOutcome: DUPLICATE_CHECK_OUTCOME_VALUES,
  RfcStage: RFC_STAGE_VALUES,
  ReleaseType: RELEASE_TYPE_VALUES,
  AuthoringRole: ROLE_VALUES,
  ValidationLevel: VALIDATION_LEVEL_VALUES,
  ValidationCategory: VALIDATION_CATEGORY_VALUES,
};

function pairLookup(pairs) {
  const map = new Map(pairs);
  return (id) => (map.has(id) ? map.get(id) : null);
}

function adjacencyLookup(edges) {
  const map = new Map();
  for (const [from, to] of edges) {
    if (!map.has(from)) map.set(from, []);
    map.get(from).push({ toId: to });
  }
  return async (id) => map.get(id) ?? [];
}

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const registry = new StaticRuleLoader().load();

/**
 * Builds the REAL DrizzleReviewService over in-memory fakes. `fixture`:
 *   learningObjectiveCount / conceptCount — sizes of the block's LO / concept link lists;
 *   run — the recorded validation run (null = the validation service throws);
 *   block — null (no block) or { latestPublishedVersion };
 *   records — the review_record verdicts recorded for the content ([{ contentVersion, outcome }]);
 *   versionLookup — "found" | "found_null_author" | "missing" | "throws", author — created_by.
 */
function reviewServiceFor(fixture) {
  const records = (fixture.records ?? []).map((r, i) => ({
    id: `rr-${i}`,
    contentRef: "fixture",
    contentVersion: r.contentVersion,
    reviewerId: "fixture-reviewer",
    outcome: r.outcome,
    violatedCodes: [],
    ruleVersions: "fixture",
    createdAt: new Date(0),
  }));
  const reviewRepo = {
    listForContent: async () => records,
    append: async () => undefined,
  };
  const blockRepo = {
    listLearningObjectives: async () => Array.from({ length: fixture.learningObjectiveCount ?? 0 }, (_, i) => ({ id: `lo-${i}` })),
    listConcepts: async () => Array.from({ length: fixture.conceptCount ?? 0 }, (_, i) => ({ id: `c-${i}` })),
    findById: async () => (fixture.block === null || fixture.block === undefined ? null : { latestPublishedVersion: fixture.block.latestPublishedVersion }),
    findVersion: async () => {
      switch (fixture.versionLookup) {
        case "found":
          return { createdBy: fixture.author };
        case "found_null_author":
          return { createdBy: null };
        case "throws":
          throw new Error("fixture: version lookup failed");
        default:
          return null;
      }
    },
  };
  const toRunResult = () => {
    if (fixture.run === null || fixture.run === undefined) throw new Error("fixture: validation unavailable");
    return {
      kind: fixture.run.violations.length > 0 ? "fail" : "pass",
      violations: fixture.run.violations,
      notEvaluated: fixture.run.notEvaluated,
      registryVersion: registry.version,
    };
  };
  const validationService = {
    runForPhase: async () => toRunResult(),
    runForVersion: async () => toRunResult(),
  };
  return new DrizzleReviewService(reviewRepo, blockRepo, validationService, registry, silentLogger);
}

export const FUNCTIONS = {
  "EcmaWhitespace.isWhitespace": (codepoint) => /^\s$/u.test(String.fromCodePoint(codepoint)),
  "EcmaWhitespace.trim": (s) => s.trim(),
  "EcmaWhitespace.split": (s) => s.split(/\s+/),
  "EcmaNumberFormat.toString": (n) => String(n),
  "Enums.values": (name) => {
    if (!Object.prototype.hasOwnProperty.call(ENUMS, name)) throw new Error(`unknown enum ${name}`);
    return [...ENUMS[name]];
  },

  "TextSegmentation.lowerTr": (s) => s.toLocaleLowerCase("tr"),
  "TextSegmentation.splitSentences": (s) => [...splitSentences(s)],
  "TextSegmentation.splitParagraphs": (s) => [...splitParagraphs(s)],
  "TextSegmentation.wordCount": (s) => wordCount(s),

  "ContentLifecycle.allowedNextStates": (s) => [...allowedNextStates(s)],
  "ContentLifecycle.isAllowedTransition": (from, to) => isAllowedTransition(from, to),
  "ContentLifecycle.isTerminalState": (s) => isTerminalState(s),
  "ContentLifecycle.isPublishableStatus": (s) => isPublishableStatus(s),
  "ContentLifecycle.allAllowedTransitions": () => allAllowedTransitions().map((pair) => [...pair]),

  "ConceptLifecycleInvariants.preservesConceptId": (op) => preservesConceptId(op),
  "ConceptLifecycleInvariants.triggersRevalidation": (op) => triggersRevalidation(op),
  "ConceptLifecycleInvariants.requiresManualReassignment": (op) => requiresManualReassignment(op),
  "ConceptLifecycleInvariants.resolveRedirectChain": (start, pairs) => resolveRedirectChain(start, pairLookup(pairs)),
  "ConceptLifecycleInvariants.classifyRedirectProposal": (from, to, pairs) => classifyRedirectProposal(from, to, pairLookup(pairs)),

  "SemverDecision.bumpPartForChange": (changeType) => bumpPartForChange(changeType),
  "SemverDecision.nextVersion": (current, changeType) => nextVersion(current, changeType),
  "SemverDecision.classifyVersionBump": (previous, next) => classifyVersionBump(previous, next),
  "SemverDecision.triggersDependentReview": (part) => triggersDependentReview(part),

  "EdgeRules.wouldCreateRequiresCycle": (from, to, edges) => wouldCreateRequiresCycle(from, to, adjacencyLookup(edges)),

  "Atomicity.evaluate": (lo, cs) => evaluateAtomicity({ learningObjectiveCount: lo, canonicalSourceCount: cs }).map((o) => ({ ...o })),
  "Atomicity.isStructurallyAtomic": (lo, cs) => isStructurallyAtomic({ learningObjectiveCount: lo, canonicalSourceCount: cs }),
  "Atomicity.pendingHumanJudgment": (lo, cs) => [...pendingHumanJudgment({ learningObjectiveCount: lo, canonicalSourceCount: cs })],

  "BloomVerb.classify": (verb) => ({ ...classifyActionVerb(verb) }),
  "BloomVerb.isBanned": (verb) => isBannedActionVerb(verb),
  "BloomVerb.isAllowed": (verb) => isAllowedActionVerb(verb),
  "BloomVerb.levelOf": (verb) => bloomLevelOf(verb),

  "Density.measure": (text) => ({ ...measureDensity(text) }),
  "Density.meetsDensityRatio": (text) => meetsDensityRatio(text),
  "Density.meetsFillerLimit": (text) => meetsFillerLimit(text),
  "Density.hasExactRepeatedSentence": (text) => hasExactRepeatedSentence(text),
  "Density.meetsDensityRequirements": (text) => meetsDensityRequirements(text),

  "CognitiveLoad.exceedsNewConceptLimit": (n) => exceedsNewConceptLimit(n),
  "CognitiveLoad.exceedsStepLimit": (n) => exceedsStepLimit(n),
  "CognitiveLoad.oversizedSentences": (text, limit) => [...oversizedSentences(text, limit)],
  "CognitiveLoad.exceedsHardSentenceLength": (text) => exceedsHardSentenceLength(text),
  "CognitiveLoad.withinRecommendedSentenceLength": (text) => withinRecommendedSentenceLength(text),
  "CognitiveLoad.violatesParagraphOrSentenceLimits": (text) => violatesParagraphOrSentenceLimits(text),
  "CognitiveLoad.firstParagraphOrSentenceViolation": (text) => firstParagraphOrSentenceViolation(text),
  "CognitiveLoad.countUnknownTerms": (sentence, knownTerms) => {
    const known = new Set(knownTerms);
    return countUnknownTerms(sentence, (term) => known.has(term));
  },

  "ReviewGates.entry": async (contentRef, learningObjectiveCount, conceptCount) => ({
    ...(await reviewServiceFor({ learningObjectiveCount, conceptCount }).assertEntry(contentRef)),
  }),
  "ReviewGates.exitForCurrentState": async (contentRef, run, block, records) => ({
    ...(await reviewServiceFor({ run, block, records }).assertExit(contentRef)),
  }),
  "ReviewGates.exitForVersion": async (contentRef, contentVersion, run, records) => ({
    ...(await reviewServiceFor({ run, records }).assertExitForVersion(contentRef, contentVersion, "review")),
  }),
  "ReviewGates.outcomeToNextStatus": (outcome) => reviewServiceFor({}).outcomeToNextStatus(outcome),
  "FourEyes.decide": async (contentRef, contentVersion, reviewerId, versionLookup, author) => {
    const result = await reviewServiceFor({ versionLookup, author }).submitOutcome(
      { contentRef, contentVersion, reviewerId, outcome: "approve", violatedCodes: [], ruleVersions: "fixture" },
      "reviewer",
    );
    return result.ok ? "accepted" : result.error.reason;
  },
};

// ---------------------------------------------------------------------------------------------
// Case generation
// ---------------------------------------------------------------------------------------------

const WORDS = [
  "Anayasa", "madde", "hüküm", "yasama", "yürütme", "yargı", "Türkiye", "Büyük", "Millet", "Meclisi", "kanun", "teklif",
  "eder", "İstanbul", "Iğdır", "ılık", "iklim", "dağ", "ova", "nehir", "sayı", "oran", "kesir", "denklem", "çözüm",
  "ölçü", "şehir", "ülke", "bölge", "nüfus", "göç", "ekonomi", "tarım", "sanayi", "olay", "dönem", "savaş", "antlaşma",
  "padişah", "ferman", "IŞIK", "ĞÜŞİÖÇ", "kavram", "tanım",
];
const FILLER_OPENERS = ["Şimdi", "Burada", "Bu bölümde", "Gelin", "Hadi", "Unutmayalım ki", "ŞİMDİ", "BURADA", "şimdi"];
const META_PROMISES = [
  "bunu öğreneceğiz", "konuyu göreceğiz", "örnekleri inceleyeceğiz", "başlığı ele alacağız", "kuralı öğreneceksiniz",
  "tabloyu göreceksiniz", "ele alacak",
];
const TERMINATORS = [".", "!", "?", ".", "."];

export async function buildCorpus() {
  const rand = mulberry32(SEED);
  const int = (n) => Math.floor(rand() * n);
  const pick = (array) => array[int(array.length)];
  const cases = [];

  async function add(group, fn, ...args) {
    const oracle = FUNCTIONS[fn];
    if (oracle === undefined) throw new Error(`unknown fn ${fn}`);
    let expected;
    try {
      const value = await oracle(...args);
      if (value === undefined) throw new Error(`oracle ${fn} returned undefined for ${JSON.stringify(args)}`);
      expected = { ok: value };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("oracle ")) throw error;
      expected = { throws: true };
    }
    cases.push({ group, fn, args, expected });
  }

  const sep = () => {
    const r = rand();
    if (r < 0.85) return " ";
    return cp(pick([0x00a0, 0x0009, 0x3000, 0x2009, 0x202f]));
  };
  const sentence = (minWords, maxWords) => {
    const n = minWords + int(maxWords - minWords + 1);
    const words = [];
    for (let i = 0; i < n; i++) words.push(pick(WORDS));
    return words.join(sep()) + pick(TERMINATORS);
  };
  const paragraph = (maxSentences, maxWords) => {
    const n = 1 + int(maxSentences);
    const parts = [];
    for (let i = 0; i < n; i++) {
      const r = rand();
      if (r < 0.12) parts.push(`${pick(FILLER_OPENERS)} ${sentence(1, 6)}`);
      else if (r < 0.2) parts.push(`${sentence(1, 4).slice(0, -1)} ${pick(META_PROMISES)}.`);
      else parts.push(sentence(1, maxWords));
    }
    if (rand() < 0.15 && parts.length > 0) parts.push(parts[0]);
    return parts.join(rand() < 0.9 ? " " : cp(0x2028));
  };
  const text = (maxParagraphs, maxSentences, maxWords) => {
    const n = 1 + int(maxParagraphs);
    const parts = [];
    for (let i = 0; i < n; i++) parts.push(paragraph(maxSentences, maxWords));
    return parts.join(pick(["\n\n", "\n \n", "\n" + cp(0x00a0) + "\n", "\n\n\n", "\r\n\r\n"]));
  };

  // -- enums: Java enum order == shared/enums.ts, roles.ts, validation-report.ts ---------------
  for (const name of Object.keys(ENUMS)) await add("enums", "Enums.values", name);

  // -- ES whitespace primitives ----------------------------------------------------------------
  for (const c of [...PADS, 0x0041, 0x0130, 0x00df, 0xd800, 0xdfff, 0x1f600, 0x10ffff]) {
    await add("es-whitespace", "EcmaWhitespace.isWhitespace", c);
  }
  for (let c = 0; c < 0x3001; c += 1 + int(17)) await add("es-whitespace", "EcmaWhitespace.isWhitespace", c);
  for (const pad of PADS) {
    const p = cp(pad);
    await add("es-whitespace", "EcmaWhitespace.trim", `${p}a${p}b${p}`);
    await add("es-whitespace", "EcmaWhitespace.trim", `${p}${p}`);
    await add("es-whitespace", "EcmaWhitespace.split", `${p}a${p}${p}b${p}`);
    await add("es-whitespace", "EcmaWhitespace.split", `a${p}b`);
  }
  for (const s of ["", " ", "a", "  a  b  ", " ", cp(0xd800) + " " + cp(0xdc00), "a" + cp(0x1f600) + " b"]) {
    await add("es-whitespace", "EcmaWhitespace.trim", s);
    await add("es-whitespace", "EcmaWhitespace.split", s);
  }

  // -- ECMAScript Number::toString -----------------------------------------------------------
  const numbers = [
    0, 1, -1, 7, 10, 100, 0.1, 0.5, 1.5, 123.456, 1e21, 1e21 - 65536 * 2, 999999999999999900000, 1e22, 1e23, 1.2345e25,
    1e-6, 1e-7, 1.5e-7, 0.000001, 0.0000012345, 123e-20, 2 ** 53, 2 ** 53 - 1, 2 ** 53 + 2, 2 ** 64, 2 ** 70, 2 ** 1023,
    Number.MAX_VALUE, Number.MIN_VALUE, 2.2250738585072014e-308, 5e-324 * 3, 4.35, 0.3, 0.1 + 0.2, 1 / 3, 2 / 3, 100 / 3,
    5, 50, 500000000000000000000, 9007199254740993, -1e-7, -(2 ** 60),
  ];
  for (const n of numbers) await add("number-format", "EcmaNumberFormat.toString", n);
  const view = new DataView(new ArrayBuffer(8));
  for (let i = 0; i < 400; i++) {
    view.setUint32(0, Math.floor(rand() * 4294967296));
    view.setUint32(4, Math.floor(rand() * 4294967296));
    const n = view.getFloat64(0);
    if (!Number.isFinite(n)) continue;
    await add("number-format", "EcmaNumberFormat.toString", n);
  }
  for (let i = 0; i < 150; i++) {
    await add("number-format", "EcmaNumberFormat.toString", Math.floor(rand() * 2 ** int(70)) * (rand() < 0.2 ? -1 : 1));
    await add("number-format", "EcmaNumberFormat.toString", Number((rand() * 10 ** (int(40) - 20)).toPrecision(1 + int(17))));
  }

  // -- Turkish casing (toLocaleLowerCase("tr")) ------------------------------------------------
  const casing = [
    DOTTED_CAPITAL_I, "I", DOTLESS_SMALL_I, "i", DOTTED_CAPITAL_I + COMBINING_DOT_ABOVE, "I" + COMBINING_DOT_ABOVE,
    "I" + cp(0x0316) + COMBINING_DOT_ABOVE, "I" + cp(0x0301) + COMBINING_DOT_ABOVE, COMBINING_DOT_ABOVE, "i" + COMBINING_DOT_ABOVE,
    "ISTANBUL", "I" + COMBINING_DOT_ABOVE + "STANBUL", DOTTED_CAPITAL_I + "STANBUL", "IĞDIR", "ŞİMDİ", "ÇİÇEK", "ÖĞRENİR",
    "ÖĞRENIR", CAPITAL_SIGMA, G_OMICRON + G_DELTA + G_OMICRON + CAPITAL_SIGMA,
    G_OMICRON + G_DELTA + G_OMICRON + CAPITAL_SIGMA + " " + G_ALPHA + G_BETA, G_ALPHA + CAPITAL_SIGMA + ".", CAPITAL_SIGMA + G_ALPHA,
    G_ALPHA + CAPITAL_SIGMA + "'" + G_ALPHA, G_ALPHA + CAPITAL_SIGMA + "'", G_ALPHA + CAPITAL_SIGMA + cp(0x0301),
    G_ALPHA + CAPITAL_SIGMA + cp(0x00ad) + G_ALPHA, G_ALPHA + CAPITAL_SIGMA + cp(0x200d), "1" + CAPITAL_SIGMA, SHARP_S, cp(0x1e9e),
    LIGATURE_FI, KELVIN, KELVIN + "ELVIN", LONG_S, cp(0x212b), cp(0x2126), cp(0x01c5), cp(0x01c4), cp(0x01c8), cp(0x216b),
    cp(0x24b6), cp(0x10400), cp(0xd801), "AbC dEf", "", " ", NBSP + "I" + NBSP,
    "TANIMLAR", "AÇIKLAR", "AYIRT EDER", "BİLİR", "BILIR", "Bİlİr", "ÖĞRENMEK", "GÖRECEĞİZ",
  ];
  for (const s of casing) await add("turkish-casing", "TextSegmentation.lowerTr", s);
  for (const s of casing) await add("turkish-casing", "TextSegmentation.lowerTr", s.normalize("NFD"));

  // -- text segmentation primitives ------------------------------------------------------------
  const segmentationInputs = [
    "", " ", "a", "a.b", "a. b", "a.  b", "a." + NBSP + "b", "a.\nb", "a!?  b", "a...  b", ". a", " . ", "a. ",
    "a\n\nb", "a\n \nb", "a\n\t\n\nb", "a\n" + cp(0x2028) + "\nb", "a\r\n\r\nb", "\n\n", "a\n\n", "\n\na", "a\nb",
    "Bir. İki! Üç? Dört", "Bir." + cp(0x2029) + "İki.", "Bir." + cp(0x200b) + "İki.", "Bir." + cp(0x0085) + "İki.",
    "Bir." + cp(0x3000) + cp(0xfeff) + "İki.", "a" + cp(0x1680) + "b" + cp(0x180e) + "c", "x\n" + NBSP + "\ny\n\n\nz",
  ];
  for (const s of segmentationInputs) {
    await add("segmentation", "TextSegmentation.splitSentences", s);
    await add("segmentation", "TextSegmentation.splitParagraphs", s);
    await add("segmentation", "TextSegmentation.wordCount", s);
  }
  for (let i = 0; i < 60; i++) {
    const t = text(3, 6, 12);
    await add("segmentation", "TextSegmentation.splitSentences", t);
    await add("segmentation", "TextSegmentation.splitParagraphs", t);
    await add("segmentation", "TextSegmentation.wordCount", t);
  }

  // -- content lifecycle -------------------------------------------------------------------------
  const statuses = [...KE_STATUS_VALUES, "Draft", "draft ", "", "rejected", "constructor", "__proto__"];
  for (const s of statuses) {
    await add("lifecycle", "ContentLifecycle.allowedNextStates", s);
    await add("lifecycle", "ContentLifecycle.isTerminalState", s);
    await add("lifecycle", "ContentLifecycle.isPublishableStatus", s);
    for (const t of statuses) await add("lifecycle", "ContentLifecycle.isAllowedTransition", s, t);
  }
  await add("lifecycle", "ContentLifecycle.allAllowedTransitions");
  await add("lifecycle", "ContentLifecycle.allAllowedTransitions");
  await add("lifecycle", "ContentLifecycle.allAllowedTransitions");
  for (const op of [...CONCEPT_LIFECYCLE_OP_VALUES, "Merge", "", "split ", "toString"]) {
    await add("concept-ops", "ConceptLifecycleInvariants.preservesConceptId", op);
    await add("concept-ops", "ConceptLifecycleInvariants.triggersRevalidation", op);
    await add("concept-ops", "ConceptLifecycleInvariants.requiresManualReassignment", op);
  }

  // -- generated redirect graphs -----------------------------------------------------------------
  const curatedRedirects = [
    [],
    [["a", "a"]],
    [["a", "b"]],
    [["a", "b"], ["b", "c"]],
    [["a", "b"], ["b", "a"]],
    [["a", "b"], ["b", "c"], ["c", "b"]],
    [["a", ""], ["", "b"]],
    [["b", "c"], ["c", "d"], ["d", "e"]],
  ];
  for (const pairs of curatedRedirects) {
    for (const start of ["a", "b", "c", "d", "", "z"]) {
      await add("redirect-graphs", "ConceptLifecycleInvariants.resolveRedirectChain", start, pairs);
      for (const to of ["a", "b", "c", "e"]) await add("redirect-graphs", "ConceptLifecycleInvariants.classifyRedirectProposal", start, to, pairs);
    }
  }
  for (let g = 0; g < 70; g++) {
    const size = 2 + int(9);
    const ids = Array.from({ length: size }, (_, i) => `c${g}-${i}`);
    const pairs = [];
    for (const id of ids) if (rand() < 0.6) pairs.push([id, pick(ids)]);
    for (let k = 0; k < 4; k++) await add("redirect-graphs", "ConceptLifecycleInvariants.resolveRedirectChain", pick(ids), pairs);
    for (let k = 0; k < 5; k++) await add("redirect-graphs", "ConceptLifecycleInvariants.classifyRedirectProposal", pick(ids), pick(ids), pairs);
  }

  // -- generated requires graphs (M-01) ------------------------------------------------------------
  const curatedEdges = [[], [["a", "b"]], [["a", "b"], ["b", "c"]], [["b", "a"]], [["a", "a"]], [["b", "c"], ["c", "b"]], [["b", "c"], ["b", "c"], ["c", "a"]]];
  for (const edges of curatedEdges) {
    for (const [from, to] of [["a", "b"], ["b", "a"], ["a", "a"], ["c", "a"], ["a", "c"], ["x", "y"]]) {
      await add("edge-graphs", "EdgeRules.wouldCreateRequiresCycle", from, to, edges);
    }
  }
  for (let g = 0; g < 70; g++) {
    const size = 2 + int(12);
    const ids = Array.from({ length: size }, (_, i) => `n${g}-${i}`);
    const edges = [];
    const density = rand() * 0.35;
    const acyclic = rand() < 0.6;
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < size; j++) {
        if (i === j || rand() >= density) continue;
        if (acyclic && j < i) continue;
        edges.push([ids[i], ids[j]]);
      }
    }
    for (let k = 0; k < 5; k++) await add("edge-graphs", "EdgeRules.wouldCreateRequiresCycle", pick(ids), pick(ids), edges);
  }

  // -- semver ----------------------------------------------------------------------------------
  const versions = [
    "1.2.3", "0.0.0", "01.02.003", "000.000.000", "1.2", "1.2.3.4", "v1.2.3", "1.2.3-beta", "-1.2.3", "+1.2.3", "1e3.0.0",
    "1.2.3\n", "\n1.2.3", "1..3", ".1.2", "1.2.", "", " ", "1 .2.3", cp(0x0661) + "." + cp(0x0662) + "." + cp(0x0663),
    cp(0xff11) + ".2.3", "9007199254740991.0.0", "9007199254740992.0.0", "9007199254740993.0.0", "0.9007199254740993.0",
    "0.0.9007199254740993", "18446744073709551616.3.5", "1" + "0".repeat(23) + ".0.0", "99999999999999999999999.1.1",
    "1" + "0".repeat(400) + ".0.0", "0." + "9".repeat(320) + ".0", "1.0" + "0".repeat(30) + ".7", "00001.00002.00003",
  ];
  const changeTypes = ["meaning_breaking", "meaning_preserving_addition", "formatting"];
  for (const v of versions) {
    for (const ct of changeTypes) await add("semver", "SemverDecision.nextVersion", v, ct);
  }
  for (const pad of PADS) {
    const p = cp(pad);
    for (const ct of changeTypes) await add("es-padding", "SemverDecision.nextVersion", `${p}1.2.3${p}`, ct);
    await add("es-padding", "SemverDecision.classifyVersionBump", `${p}1.2.3`, "1.2.4");
    await add("es-padding", "SemverDecision.classifyVersionBump", "1.2.3", `1.2.4${p}`);
  }
  const versionPairs = [
    ["1.2.3", "1.2.3"], ["1.2.3", "2.0.0"], ["1.2.3", "1.3.0"], ["1.2.3", "1.2.4"], ["01.2.3", "1.2.3"], ["1.2.3", "1.02.3"],
    ["9007199254740992.0.0", "9007199254740993.0.0"], ["0.0.9007199254740992", "0.0.9007199254740993"],
    ["1" + "0".repeat(400) + ".0.0", "2" + "0".repeat(400) + ".0.0"], ["2.0.0", "1.0.0"], ["1.2.3", "1.2"], ["1.2.3\n", "1.2.3"],
    ["1.2.3", "v1.2.3"], ["", ""], ["99999999999999999999999.0.0", "99999999999999999999998.0.0"],
  ];
  for (const [a, b] of versionPairs) await add("semver", "SemverDecision.classifyVersionBump", a, b);
  const randomVersion = () => {
    const seg = () => {
      const r = rand();
      if (r < 0.1) return "0".repeat(1 + int(3)) + String(int(100));
      if (r < 0.15) return String(Math.floor(rand() * 2 ** 60)) + String(int(1000));
      return String(int(r < 0.5 ? 10 : 1000));
    };
    return `${seg()}.${seg()}.${seg()}`;
  };
  for (let i = 0; i < 150; i++) {
    const v = randomVersion();
    await add("semver", "SemverDecision.nextVersion", v, pick(changeTypes));
    await add("semver", "SemverDecision.classifyVersionBump", v, rand() < 0.3 ? v : randomVersion());
  }
  for (const ct of changeTypes) await add("semver", "SemverDecision.bumpPartForChange", ct);
  for (const part of ["major", "minor", "patch", "none", "Major", ""]) await add("semver", "SemverDecision.triggersDependentReview", part);

  // -- atomicity ---------------------------------------------------------------------------------
  const counts = [-1, 0, 1, 2, 3, 1000];
  for (const lo of counts) {
    for (const cs of counts) {
      await add("atomicity", "Atomicity.evaluate", lo, cs);
      await add("atomicity", "Atomicity.isStructurallyAtomic", lo, cs);
      await add("atomicity", "Atomicity.pendingHumanJudgment", lo, cs);
    }
  }

  // -- Bloom verbs -------------------------------------------------------------------------------
  const verbs = [
    "tanımlar", "listeler", "adlandırır", "eşleştirir", "açıklar", "örneklendirir", "sınıflandırır", "özetler", "hesaplar",
    "çözer", "uygular", "gösterir", "karşılaştırır", "ayırt eder", "ilişkilendirir", "gerekçelendirir", "eleştirir", "seçer",
    "bilir", "hatırlar", "anlar", "kavrar", "uygulayabilir", "analiz eder", "değerlendirir", "anlamak", "bilmek", "öğrenmek",
    "öğrenir", "TANIMLAR", "Tanımlar", "AÇIKLAR", "SEÇER", "AYIRT EDER", "ANALİZ EDER", "ANALIZ EDER", "BİLİR", "BILIR",
    "ÖĞRENİR", "ÖĞRENIR", "Ö" + "ğrenir".normalize("NFD"), "ayırt  eder", "ayırt" + NBSP + "eder", "yapar", "", " ",
    "tanimlar", "tanımlar.", "ÇÖZER", "çözer".normalize("NFD"), "HESAPLAR", "SECER", "Kavrar", "bİlİr", "toString",
    "constructor", "ELEŞTİRİR", "ELEŞTIRIR", "UYGULAYABİLİR", "ÖZETLER", "ÖRNEKLENDİRİR", "SINIFLANDIRIR",
  ];
  for (const v of verbs) {
    await add("bloom", "BloomVerb.classify", v);
    await add("bloom", "BloomVerb.isBanned", v);
    await add("bloom", "BloomVerb.isAllowed", v);
    await add("bloom", "BloomVerb.levelOf", v);
  }
  for (const pad of PADS) {
    const p = cp(pad);
    await add("es-padding", "BloomVerb.classify", `${p}açıklar${p}`);
    await add("es-padding", "BloomVerb.classify", `${p}BİLİR`);
    await add("es-padding", "BloomVerb.levelOf", `ayırt eder${p}`);
  }

  // -- META_LEARNING_PROMISE \b boundary under /iu (through measureDensity) ------------------------
  const metaCases = [
    "Bunu öğreneceğiz.", "Bunu öğreneceğizx.", "Bunu öğreneceğiz_.", "Bunu öğreneceğiz9.", "Bunu öğreneceğizı.",
    "Bunu öğreneceğizş.", "Bunu öğreneceğiz" + LONG_S + ".", "Bunu öğreneceğiz" + KELVIN + ".", "Bunu ÖĞRENECEĞİZ.",
    "Bunu ÖĞRENECEĞIZ.", "Bunu göreceksiniz.", "Bunu görecek" + LONG_S + "iniz.", "Bunu görecek" + LONG_S + "in" + DOTLESS_SMALL_I + "z.",
    "Bunu göreceKsiniz.", "Bunu görece" + KELVIN + "siniz.", "Konuyu ele alacak.", "Konuyu ele  alacak.", "Konuyu ele" + NBSP + "alacak.",
    "Konuyu ELE ALACAK.", "Konuyu ele alacakk.", "Konuyu ele alacağız.", "İnceleyeceğiz!", "INCELEYECEĞIZ!", "inceleyecek?",
    "inceleyeceğiz" + COMBINING_DOT_ABOVE + ".", "öğrenecek" + cp(0x0301) + ".", "öğrenecek" + cp(0x00e9) + ".",
    "öğrenecek" + cp(0x0430) + ".", "xöğreneceğiz.", "öğrenece", "öğrenecekk ve öğrenecek.", "göreceğizgöreceğiz.",
    "ö" + "ğreneceğiz".normalize("NFD") + ".", "Ö".normalize("NFD") + "ĞRENECEĞİZ.".normalize("NFD"),
  ];
  for (const s of metaCases) {
    await add("meta-learning-boundary", "Density.measure", s);
    await add("meta-learning-boundary", "Density.measure", `Olgu bir. ${s} Olgu iki.`);
  }

  // -- density -----------------------------------------------------------------------------------
  const densityTexts = [
    "", " ", "Tek cümle.", "Şimdi başlıyoruz. Olgu bir.", "Burada. Burada.", "Olgu. olgu.", "Olgu.  OLGU.", "Olgu." + NBSP + "Olgu.",
    "Olgu bir. Olgu" + NBSP + "bir.", "Olgu bir. Olgu  bir.", "İl. il.", "IŞIK. ışık.", "Unutmayalım ki kural. Gelin bakalım. Hadi.",
    "Bu bölümde konu. Bu bölüm konu.", "şimdiki zaman. Şimdiki.",
  ];
  for (const t of densityTexts) {
    await add("density", "Density.measure", t);
    await add("density", "Density.meetsDensityRatio", t);
    await add("density", "Density.meetsFillerLimit", t);
    await add("density", "Density.hasExactRepeatedSentence", t);
    await add("density", "Density.meetsDensityRequirements", t);
  }
  for (let i = 0; i < 120; i++) {
    const t = text(2, 7, 10);
    await add("density", "Density.measure", t);
    await add("density", "Density.meetsDensityRatio", t);
    await add("density", "Density.meetsFillerLimit", t);
    await add("density", "Density.hasExactRepeatedSentence", t);
    await add("density", "Density.meetsDensityRequirements", t);
  }
  for (const pad of PADS) {
    const p = cp(pad);
    await add("es-padding", "Density.measure", `${p}Şimdi olgu.${p}Olgu.${p}`);
    await add("es-padding", "Density.hasExactRepeatedSentence", `Olgu${p}bir. Olgu bir.`);
  }

  // -- cognitive load ----------------------------------------------------------------------------
  for (const n of [-1, 0, 1, 2, 6, 7, 8, 100]) {
    await add("cognitive-load", "CognitiveLoad.exceedsNewConceptLimit", n);
    await add("cognitive-load", "CognitiveLoad.exceedsStepLimit", n);
  }
  const words = (n) => Array.from({ length: n }, (_, i) => WORDS[i % WORDS.length]).join(" ");
  const loadTexts = [
    "", `${words(25)}.`, `${words(26)}.`, `${words(35)}.`, `${words(36)}.`, `${words(36)}`,
    "Bir. İki. Üç. Dört. Beş.", "Bir. İki. Üç. Dört. Beş. Altı.", "Bir. İki. Üç.\n\nDört. Beş. Altı.",
    `Kısa.\n\n${words(40)}.`, `${words(20)}.${NBSP}${words(20)}.`, `${words(20)}.${cp(0x200b)}${words(20)}.`,
    "Bir. İki. Üç. Dört. Beş. Altı.\n\n" + `${words(40)}.`, `${words(40)}.\n\nBir. İki. Üç. Dört. Beş. Altı.`,
  ];
  for (let i = 0; i < 80; i++) loadTexts.push(text(3, 7, 40));
  for (const t of loadTexts) {
    await add("cognitive-load", "CognitiveLoad.oversizedSentences", t, pick([25, 35, 10, 0]));
    await add("cognitive-load", "CognitiveLoad.exceedsHardSentenceLength", t);
    await add("cognitive-load", "CognitiveLoad.withinRecommendedSentenceLength", t);
    await add("cognitive-load", "CognitiveLoad.violatesParagraphOrSentenceLimits", t);
    await add("cognitive-load", "CognitiveLoad.firstParagraphOrSentenceViolation", t);
  }
  const knownSets = [[], ["Anayasa", "madde"], WORDS.slice(0, 20), WORDS, ["kavram", "tanım", "Iğdır"]];
  const termSentences = [
    "", " ", "Anayasa madde.", "(Anayasa) madde, hüküm; yasama!", "\"tanım\" 'kavram' Iğdır?", "Anayasa" + NBSP + "madde",
    "Anayasa" + cp(0x200b) + "madde", "... ,,, !!!", "Anayasa.madde", "kavram-tanım", "  Anayasa  ",
  ];
  for (let i = 0; i < 40; i++) termSentences.push(sentence(1, 15));
  for (const s of termSentences) await add("cognitive-load", "CognitiveLoad.countUnknownTerms", s, pick(knownSets));
  for (const pad of PADS) {
    const p = cp(pad);
    await add("es-padding", "CognitiveLoad.countUnknownTerms", `${p}Anayasa${p}madde${p}`, ["Anayasa"]);
    await add("es-padding", "CognitiveLoad.firstParagraphOrSentenceViolation", `Bir.${p}İki.${p}Üç.${p}Dört.${p}Beş.${p}Altı.`);
    await add("es-padding", "TextSegmentation.wordCount", `${p}bir${p}iki${p}`);
    await add("es-padding", "TextSegmentation.splitParagraphs", `bir\n${p}\niki`);
  }

  // -- review gates (driven through the real DrizzleReviewService with fakes, T5) ------------------
  const BLOCK_REF = "block:5b3c1f0e-0000-4000-8000-000000000001";
  const refs = [
    BLOCK_REF, "block:x", "block:", "block: ", "block:" + NBSP, "block:" + cp(0x2028), "block:" + cp(0x200b), "block::",
    "block:a:b", "Block:x", "concept:x", "fact_node:x", "page:x", "learning_objective:x", "glossary:x", "", ":", "block",
    " block:x",
  ];
  for (const ref of refs) {
    for (const [lo, c] of [[0, 0], [1, 0], [0, 1], [1, 1], [3, 2]]) await add("review-entry", "ReviewGates.entry", ref, lo, c);
  }
  for (const pad of PADS) await add("es-padding", "ReviewGates.entry", "block:" + cp(pad), 1, 1);

  const valIds = ALL_RULE_DESCRIPTORS.map((d) => d.valId);
  const levels = [...VALIDATION_LEVEL_VALUES];
  const categories = [...VALIDATION_CATEGORY_VALUES];
  const versionPool = ["1.0.0", "1.0.1", "2.0.0", "1.0.0 ", "01.0.0"];
  const outcomes = [...REVIEW_OUTCOME_VALUES];
  const randomRun = () => {
    if (rand() < 0.12) return null;
    const violations = [];
    const nv = int(4);
    for (let i = 0; i < nv; i++) {
      const code = rand() < 0.85 ? pick(valIds) : pick(["VAL-9999", "M-03", "EG · ED-1", ""]);
      violations.push({ code, level: pick(levels), category: pick(categories), locus: `locus-${i}` });
    }
    const notEvaluated = [];
    const nn = rand() < 0.6 ? 0 : 1 + int(2);
    for (let i = 0; i < nn; i++) notEvaluated.push({ level: pick(levels), blockedBy: pick(valIds) });
    return { violations, notEvaluated };
  };
  const randomRecords = () => {
    const n = int(4);
    return Array.from({ length: n }, () => ({ contentVersion: pick(versionPool), outcome: pick(outcomes) }));
  };
  // every registered rule, alone, as a non-mandatory violation: proves the EX-4 / EX-7 family table
  for (const valId of valIds) {
    await add("review-exit", "ReviewGates.exitForVersion", BLOCK_REF, "1.0.0", { violations: [{ code: valId, level: "L1_SYNTAX", category: "warning", locus: "x" }], notEvaluated: [] }, [{ contentVersion: "1.0.0", outcome: "approve" }]);
  }
  for (const level of levels) {
    await add("review-exit", "ReviewGates.exitForVersion", BLOCK_REF, "1.0.0", { violations: [], notEvaluated: [{ level, blockedBy: "VAL-1001" }] }, [{ contentVersion: "1.0.0", outcome: "approve" }]);
  }
  for (const category of categories) {
    await add("review-exit", "ReviewGates.exitForVersion", BLOCK_REF, "1.0.0", { violations: [{ code: "VAL-9999", level: "L1_SYNTAX", category, locus: "x" }], notEvaluated: [] }, []);
  }
  for (let i = 0; i < 120; i++) {
    await add("review-exit", "ReviewGates.exitForVersion", pick([BLOCK_REF, "concept:x", "block: ", "bogus"]), pick(versionPool), randomRun(), randomRecords());
  }
  const blocks = [null, { latestPublishedVersion: null }, { latestPublishedVersion: "1.0.0" }, { latestPublishedVersion: "2.0.0" }];
  for (const ref of [BLOCK_REF, "block: ", "block:" + cp(0x3000), "concept:x", "page:x", "bogus", ""]) {
    for (const block of blocks) {
      await add("review-exit", "ReviewGates.exitForCurrentState", ref, { violations: [], notEvaluated: [] }, block, [{ contentVersion: "1.0.0", outcome: "approve" }]);
    }
  }
  for (let i = 0; i < 120; i++) {
    await add("review-exit", "ReviewGates.exitForCurrentState", pick([BLOCK_REF, BLOCK_REF, "concept:x", "block:" + NBSP]), randomRun(), pick(blocks), randomRecords());
  }
  for (const outcome of outcomes) await add("review-outcome", "ReviewGates.outcomeToNextStatus", outcome);

  const lookups = ["found", "found_null_author", "missing", "throws"];
  for (const ref of [BLOCK_REF, "block: ", "block:" + cp(0x2029), "block:", "concept:x", "fact_node:x", "bogus", ""]) {
    for (const lookup of lookups) {
      for (const [reviewer, author] of [["u-1", "u-2"], ["u-1", "u-1"], ["u-1", "U-1"], ["", ""], ["u-1", "u-1 "]]) {
        await add("four-eyes", "FourEyes.decide", ref, "1.0.0", reviewer, lookup, author);
      }
    }
  }

  return { generatedBy: "ke-differential-corpus (Core TS domain + DrizzleReviewService over fakes)", node: process.version, icu: process.versions.icu ?? null, unicode: process.versions.unicode ?? null, seed: SEED, count: cases.length, cases };
}

/** The exact file content: compact JSON, no trailing newline. */
export function renderCorpus(corpus) {
  return JSON.stringify(corpus, null, 0);
}

async function main(argv) {
  const rendered = renderCorpus(await buildCorpus());
  if (argv.includes("--check")) {
    let committed = "";
    try {
      committed = readFileSync(CORPUS_PATH, "utf8");
    } catch {
      committed = "";
    }
    if (committed !== rendered) {
      console.error(`ke-differential-corpus is stale: regenerate ${CORPUS_PATH}`);
      return 1;
    }
    console.log("ke-differential-corpus is up to date");
    return 0;
  }
  writeFileSync(CORPUS_PATH, rendered, "utf8");
  console.log(`wrote ${CORPUS_PATH} (${JSON.parse(rendered).count} cases)`);
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exit(await main(process.argv.slice(2)));
}
