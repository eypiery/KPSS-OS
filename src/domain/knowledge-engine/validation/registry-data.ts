import type { ValidationCategory, ValidationLevel } from "../shared/validation-report";
import type { ValidationRuleDescriptor } from "./types";

/**
 * Knowledge Engine — Validation Registry verisi (VAL-#### ↔ kaynak kod).
 *
 * Validation_Rules.md §7.0.4: ID aralıkları seviyeye göre ayrılır
 * (VAL-1xxx Syntax … VAL-9xxx Governance); "kesin numara ataması …
 * implementasyona/register'a bırakılır" — bu dosya o atamadır. İçerik
 * (Purpose/Condition/Pass/Fail) burada YOKTUR (Zero New Rules, §"Temel
 * İlke"); yalnızca §4.2–§4.9 tablolarının birebir METADATA transkripsiyonu
 * (id, seviye, kategori, override edilebilirlik) vardır.
 *
 * KAPSAM SINIRI: yalnızca L1–L8 (kullanıcı talimatı "L1...L8"; L9
 * Governance bu sprintin adlandırılmış grupları arasında değildir —
 * bkz. teslim raporu §8, blocker değil, açık kapsam sınırı).
 *
 * Tip-özel `BT · <tip>-**` ailesi (Block Types §6–§10, 100'den fazla kod)
 * KASITLI OLARAK tek tek transkribe edilmedi — Validation_Rules.md'nin
 * kendisi bunları "aile olarak referanslanır, birebir kopyalanmaz" der
 * (§4.1 not, DRY). Küçük/kapalı aileler (EG·F1-10, EG·ER-1-8, EG·ED-1-10,
 * AI·OC-1-10, AI·PRE-1-8, BT·REF-01-04) tek tek genişletildi çünkü tam
 * içerikleri kaynak belgelerde (bu sprintte tam okunmuş) verilmiştir.
 *
 * Non-overridable küme (Validation §12.2, Architecture §8.6) — yalnızca
 * bu listedeki kurallar `overridable: false`: S-01..05, BT·nesting, M-06,
 * M-01, AI·OC-2, AI·GROUND, AI·DERIV (GOV·RATIFY L9 kapsam dışı).
 */

function rule(
  valId: string,
  sourceCode: string,
  level: ValidationLevel,
  category: ValidationCategory,
  overridable: boolean,
): ValidationRuleDescriptor {
  return { valId, sourceCode, level, category, overridable };
}

// ---------------------------------------------------------------------------
// L1 — Syntax (VAL-1xxx) — Validation Rules §4.2
// ---------------------------------------------------------------------------
const L1_SYNTAX: readonly ValidationRuleDescriptor[] = [
  rule("VAL-1001", "S-01", "L1_SYNTAX", "mandatory", false),
  rule("VAL-1002", "S-02", "L1_SYNTAX", "mandatory", false),
  rule("VAL-1003", "S-03", "L1_SYNTAX", "mandatory", false),
  rule("VAL-1004", "S-04", "L1_SYNTAX", "mandatory", false),
  rule("VAL-1005", "S-05", "L1_SYNTAX", "mandatory", false),
];

// ---------------------------------------------------------------------------
// L2 — Structure (VAL-2xxx) — Validation Rules §4.3 (yalnızca universal;
// tip-özel `BT · <tip>-**` ailesi yukarıdaki not gereği genişletilmedi)
// ---------------------------------------------------------------------------
const L2_STRUCTURE: readonly ValidationRuleDescriptor[] = [
  rule("VAL-2001", "BT · PLN-01", "L2_STRUCTURE", "mandatory", true),
  rule("VAL-2002", "BT · PLN-02", "L2_STRUCTURE", "mandatory", true),
  rule("VAL-2003", "BT · PRJ-01", "L2_STRUCTURE", "mandatory", true),
  rule("VAL-2004", "BT · PRJ-02", "L2_STRUCTURE", "mandatory", true),
  rule("VAL-2005", "BT · nesting", "L2_STRUCTURE", "mandatory", false),
];

// ---------------------------------------------------------------------------
// L3 — Semantic (VAL-3xxx) — Validation Rules §4.4
// ---------------------------------------------------------------------------
const L3_SEMANTIC: readonly ValidationRuleDescriptor[] = [
  rule("VAL-3001", "M-03", "L3_SEMANTIC", "mandatory", true),
  rule("VAL-3002", "M-04", "L3_SEMANTIC", "mandatory", true),
  rule("VAL-3003", "M-05", "L3_SEMANTIC", "mandatory", true),
  rule("VAL-3004", "M-06", "L3_SEMANTIC", "mandatory", false),
  rule("VAL-3005", "M-09", "L3_SEMANTIC", "mandatory", true),
];

// ---------------------------------------------------------------------------
// L4 — Reference (VAL-4xxx) — Validation Rules §4.5
// ---------------------------------------------------------------------------
const L4_REFERENCE: readonly ValidationRuleDescriptor[] = [
  rule("VAL-4001", "M-07", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4002", "M-10", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4003", "BT · SUP-01", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4004", "BT · SUP-02", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4005", "BT · DUP-01", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4006", "BT · DUP-02", "L4_REFERENCE", "warning", true),
  rule("VAL-4007", "BT · DRV-01", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4008", "BT · REF-01", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4009", "BT · REF-02", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4010", "BT · REF-03", "L4_REFERENCE", "mandatory", true),
  rule("VAL-4011", "BT · REF-04", "L4_REFERENCE", "mandatory", true),
];

// ---------------------------------------------------------------------------
// L5 — Graph (VAL-5xxx) — Validation Rules §4.6
// ---------------------------------------------------------------------------
const L5_GRAPH: readonly ValidationRuleDescriptor[] = [
  rule("VAL-5001", "M-01", "L5_GRAPH", "mandatory", false),
  rule("VAL-5002", "M-02", "L5_GRAPH", "mandatory", true),
  rule("VAL-5003", "M-08", "L5_GRAPH", "mandatory", true),
];

// ---------------------------------------------------------------------------
// L6 — Pedagogical (VAL-6xxx) — Validation Rules §4.7
// ---------------------------------------------------------------------------
const L6_PEDAGOGICAL: readonly ValidationRuleDescriptor[] = [
  rule("VAL-6001", "P-01", "L6_PEDAGOGICAL", "mandatory", true),
  // P-02: kaynak disjunction ("İşaretle/Reddet") — §6.4b Governance-pending
  // interim varsayılan: Reddet (Mandatory). Registry'nin kendi kararı
  // DEĞİLDİR; kaynağın sunduğu daha katı seçenektir.
  rule("VAL-6002", "P-02", "L6_PEDAGOGICAL", "mandatory", true),
  rule("VAL-6003", "P-03", "L6_PEDAGOGICAL", "warning", true),
  rule("VAL-6004", "P-04", "L6_PEDAGOGICAL", "mandatory", true),
  rule("VAL-6005", "P-05", "L6_PEDAGOGICAL", "mandatory", true),
  rule("VAL-6006", "P-06", "L6_PEDAGOGICAL", "mandatory", true),
];

// ---------------------------------------------------------------------------
// L7 — Editorial (VAL-7xxx) — Validation Rules §4.8; Editorial Guidelines
// §10 (F1-10), §11.2 (ER-1-8), §12 (ED-1-10)
// ---------------------------------------------------------------------------
const L7_EDITORIAL: readonly ValidationRuleDescriptor[] = [
  rule("VAL-7001", "EG · F1", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7002", "EG · F2", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7003", "EG · F3", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7004", "EG · F4", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7005", "EG · F5", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7006", "EG · F6", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7007", "EG · F7", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7008", "EG · F8", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7009", "EG · F9", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7010", "EG · F10", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7011", "EG · BLACKLIST", "L7_EDITORIAL", "mandatory", true),
  // EG·TONE §3.3 iki-fazlı hybrid: tek VAL-#### kimliği, deterministik alt-
  // katman burada Mandatory olarak çalıştırılır (ünlem=0, cümle≤35 kelime);
  // blacklist-dışı öznellik (yargı katmanı) makineyle karara BAĞLANAMAZ —
  // RuleFn bunu ayrı bir kural SAYMAZ, yalnızca deterministik alt-kümeyi
  // denetler (§3.3.3 "kimlik parçalanmaz").
  rule("VAL-7012", "EG · TONE", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7013", "EG · VOICE", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7014", "EG · SPELLING", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7015", "EG · TERM", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7016", "EG · ESCAPE", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7017", "EG · ER-1", "L7_EDITORIAL", "informational", true),
  rule("VAL-7018", "EG · ER-2", "L7_EDITORIAL", "informational", true),
  rule("VAL-7019", "EG · ER-3", "L7_EDITORIAL", "informational", true),
  rule("VAL-7020", "EG · ER-4", "L7_EDITORIAL", "informational", true),
  rule("VAL-7021", "EG · ER-5", "L7_EDITORIAL", "informational", true),
  rule("VAL-7022", "EG · ER-6", "L7_EDITORIAL", "informational", true),
  rule("VAL-7023", "EG · ER-7", "L7_EDITORIAL", "informational", true),
  rule("VAL-7024", "EG · ER-8", "L7_EDITORIAL", "informational", true),
  rule("VAL-7025", "EG · ED-1", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7026", "EG · ED-2", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7027", "EG · ED-3", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7028", "EG · ED-4", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7029", "EG · ED-5", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7030", "EG · ED-6", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7031", "EG · ED-7", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7032", "EG · ED-8", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7033", "EG · ED-9", "L7_EDITORIAL", "mandatory", true),
  rule("VAL-7034", "EG · ED-10", "L7_EDITORIAL", "mandatory", true),
];

// ---------------------------------------------------------------------------
// L8 — AI (VAL-8xxx) — Validation Rules §4.9; AI Authoring Contract §19, §26
// Yalnızca AI-üretimi içeriğe uygulanır (§4.9 "yalnızca AI-üretimi içeriğe").
// ---------------------------------------------------------------------------
const L8_AI: readonly ValidationRuleDescriptor[] = [
  rule("VAL-8001", "AI · OC-1", "L8_AI", "mandatory", true),
  rule("VAL-8002", "AI · OC-2", "L8_AI", "mandatory", false),
  rule("VAL-8003", "AI · OC-3", "L8_AI", "mandatory", true),
  rule("VAL-8004", "AI · OC-4", "L8_AI", "mandatory", true),
  rule("VAL-8005", "AI · OC-5", "L8_AI", "mandatory", true),
  rule("VAL-8006", "AI · OC-6", "L8_AI", "mandatory", true),
  rule("VAL-8007", "AI · OC-7", "L8_AI", "mandatory", true),
  rule("VAL-8008", "AI · OC-8", "L8_AI", "mandatory", true),
  rule("VAL-8009", "AI · OC-9", "L8_AI", "mandatory", true),
  rule("VAL-8010", "AI · OC-10", "L8_AI", "mandatory", true),
  rule("VAL-8011", "AI · PRE-1", "L8_AI", "mandatory", true),
  rule("VAL-8012", "AI · PRE-2", "L8_AI", "mandatory", true),
  rule("VAL-8013", "AI · PRE-3", "L8_AI", "mandatory", true),
  rule("VAL-8014", "AI · PRE-4", "L8_AI", "mandatory", true),
  rule("VAL-8015", "AI · PRE-5", "L8_AI", "mandatory", true),
  rule("VAL-8016", "AI · PRE-6", "L8_AI", "mandatory", true),
  rule("VAL-8017", "AI · PRE-7", "L8_AI", "mandatory", true),
  rule("VAL-8018", "AI · PRE-8", "L8_AI", "mandatory", true),
  rule("VAL-8019", "AI · GROUND", "L8_AI", "mandatory", false),
  rule("VAL-8020", "AI · DERIV", "L8_AI", "mandatory", false),
  rule("VAL-8021", "AI · TRACE-SCOPE", "L8_AI", "mandatory", true),
  rule("VAL-8022", "AI · SIGNAL", "L8_AI", "mandatory", true),
];

export const REGISTRY_VERSION = "validation-rules-1.1.1";

export const ALL_RULE_DESCRIPTORS: readonly ValidationRuleDescriptor[] = [
  ...L1_SYNTAX,
  ...L2_STRUCTURE,
  ...L3_SEMANTIC,
  ...L4_REFERENCE,
  ...L5_GRAPH,
  ...L6_PEDAGOGICAL,
  ...L7_EDITORIAL,
  ...L8_AI,
];
