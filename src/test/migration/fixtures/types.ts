/**
 * @fileoverview Types and interfaces for Wave 0 deterministic migration fixtures.
 *
 * Wave 0 Exit Gate Requirement (§M10 / §FTA42):
 * Frozen, versioned fixtures for current legacy deterministic calculations
 * (mastery, spaced repetition, carryover, net scoring) to support future
 * legacy-vs-target parity verification, shadow comparisons, and reconciliation.
 */

export const FIXTURE_FORMAT_VERSION = "1.0.0" as const;

export type FixtureCategory = "normal" | "boundary" | "edge";

export interface FixtureMetadata {
  readonly formatVersion: typeof FIXTURE_FORMAT_VERSION;
  readonly domain: "mastery" | "spaced_repetition" | "carryover" | "net_scoring";
  readonly description: string;
  readonly createdAt: string; // ISO 8601 deterministic timestamp
  readonly totalCases: number;
}

// ---------------------------------------------------------------------------
// 1. Mastery Fixture Types
// ---------------------------------------------------------------------------

export interface MasteryInput {
  readonly last50AccuracyPct: number;
  readonly srLevelScore: number;
  readonly examNormPerf: number | null;
}

export interface MasteryExpectedComponents {
  readonly accuracy: number;
  readonly srLevel: number;
  readonly exam: number | null;
  readonly weights: {
    readonly ws: number;
    readonly wr: number;
    readonly wd: number;
  };
}

export interface MasteryExpected {
  readonly score: number;
  readonly components: MasteryExpectedComponents;
}

export interface MasteryFixtureCase {
  readonly id: string;
  readonly name: string;
  readonly category: FixtureCategory;
  readonly description: string;
  readonly input: MasteryInput;
  readonly expected: MasteryExpected;
  readonly legacyQuirkNote?: string;
}

export interface MasteryFixtureSuite {
  readonly meta: FixtureMetadata;
  readonly cases: readonly MasteryFixtureCase[];
}

// ---------------------------------------------------------------------------
// 2. Spaced Repetition (SR) Fixture Types
// ---------------------------------------------------------------------------

export type SrStep = 1 | 3 | 7 | 14 | 30;
export type SrReviewResult = "unuttum" | "kismen" | "hatirladim";
export type SrItemStatus = "aktif" | "kalici" | "donduruldu";

export interface SrTransitionInput {
  readonly currentStep: SrStep;
  readonly today: string; // YYYY-MM-DD deterministic date string
  readonly result: SrReviewResult;
}

export interface SrTransitionExpected {
  readonly stepAfter: SrStep;
  readonly nextReviewDate: string; // YYYY-MM-DD deterministic date string
  readonly statusAfter: "aktif" | "kalici";
  readonly lapseCountDelta: 0 | 1;
}

export interface SrTransitionFixtureCase {
  readonly id: string;
  readonly name: string;
  readonly category: FixtureCategory;
  readonly description: string;
  readonly input: SrTransitionInput;
  readonly expected: SrTransitionExpected;
  readonly legacyQuirkNote?: string;
}

export interface SrScoringInput {
  readonly step: SrStep;
  readonly status: SrItemStatus;
}

export interface SrScoringExpected {
  readonly levelScore: number;
}

export interface SrScoringFixtureCase {
  readonly id: string;
  readonly name: string;
  readonly category: FixtureCategory;
  readonly description: string;
  readonly input: SrScoringInput;
  readonly expected: SrScoringExpected;
  readonly legacyQuirkNote?: string;
}

export interface SrFixtureSuite {
  readonly meta: FixtureMetadata;
  readonly transitions: readonly SrTransitionFixtureCase[];
  readonly scoring: readonly SrScoringFixtureCase[];
}

// ---------------------------------------------------------------------------
// 3. Carryover Fixture Types
// ---------------------------------------------------------------------------

export type TaskType =
  | "konu_calisma"
  | "soru_cozumu"
  | "tekrar"
  | "deneme"
  | "deneme_analizi"
  | "yanlis_analizi";

export type TaskStatus = "bekliyor" | "tamamlandi" | "devredildi" | "iptal";

export type CarryAction = "no_carry" | "carry_blocked" | "carry";

export interface CarryDecisionInput {
  readonly status: TaskStatus;
  readonly type: TaskType;
  readonly carryCount: number;
  readonly targetQuestions: number | null;
  readonly completedQuestions: number;
}

export interface CarryDecisionExpected {
  readonly action: CarryAction;
  readonly targetQuestions: number | null;
}

export interface CarryDecisionFixtureCase {
  readonly id: string;
  readonly name: string;
  readonly category: FixtureCategory;
  readonly description: string;
  readonly input: CarryDecisionInput;
  readonly expected: CarryDecisionExpected;
  readonly legacyQuirkNote?: string;
}

export interface RestDayMovementInput {
  readonly status: TaskStatus;
}

export interface RestDayMovementExpected {
  readonly shouldMove: boolean;
}

export interface RestDayMovementFixtureCase {
  readonly id: string;
  readonly name: string;
  readonly category: FixtureCategory;
  readonly description: string;
  readonly input: RestDayMovementInput;
  readonly expected: RestDayMovementExpected;
  readonly legacyQuirkNote?: string;
}

export interface CarryoverFixtureSuite {
  readonly meta: FixtureMetadata;
  readonly decisions: readonly CarryDecisionFixtureCase[];
  readonly restDay: readonly RestDayMovementFixtureCase[];
}

// ---------------------------------------------------------------------------
// 4. Net Scoring Fixture Types
// ---------------------------------------------------------------------------

export interface NetScoringInput {
  readonly correct: number;
  readonly wrong: number;
  readonly blank?: number; // Optional context, does not affect calculation
}

export interface NetScoringExpected {
  readonly net: number; // Raw exact floating point: correct - wrong / 4
}

export interface NetScoringFixtureCase {
  readonly id: string;
  readonly name: string;
  readonly category: FixtureCategory;
  readonly description: string;
  readonly input: NetScoringInput;
  readonly expected: NetScoringExpected;
  readonly legacyQuirkNote?: string;
}

export interface NetScoringFixtureSuite {
  readonly meta: FixtureMetadata;
  readonly cases: readonly NetScoringFixtureCase[];
}
