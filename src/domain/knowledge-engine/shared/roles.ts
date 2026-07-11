/**
 * Knowledge Engine — roller.
 *
 * Governance §4 rol kümesinin transkripsiyonu ("roller kişi bazlı değil,
 * görev bazlı tanımlanır; bir kişi birden çok rol taşıyabilir").
 *
 * IMPLEMENTATION BLOCKED (B-1, Technical Architecture "Implementation-Blocked
 * & Deferred Register"): bir kimliğin (authenticated user) bu rollerden
 * hangisini/hangilerini taşıdığını belirleyen atama mekanizması Governance.md
 * içinde tanımlı DEĞİLDİR. Bu dosya yalnızca rol *kümesini* (kapalı, sabit)
 * tanımlar; `resolveRolesForUser`-benzeri bir bağlama fonksiyonu, o mekanizma
 * Governance.md'de (RFC ile) tanımlanana kadar YAZILAMAZ.
 */

function makeGuard<T extends string>(values: readonly T[]) {
  return (value: string): value is T => (values as readonly string[]).includes(value);
}

/** Governance §4 */
export const ROLE_VALUES = [
  "author",
  "ai_agent",
  "reviewer",
  "unit_owner",
  "domain_owner",
  "knowledge_architect",
  "document_owner",
  "release_manager",
  "auditor",
  "governance_board",
] as const;

export type Role = (typeof ROLE_VALUES)[number];
export const isRole = makeGuard(ROLE_VALUES);
