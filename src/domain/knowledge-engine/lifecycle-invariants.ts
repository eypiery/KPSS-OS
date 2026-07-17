import { CONCEPT_LIFECYCLE_OP_VALUES, KE_STATUS_VALUES, type ConceptLifecycleOp, type KeStatus } from "./shared/enums";

/**
 * Yaşam döngüsü değişmezleri — Content Spec §17.1 (içerik durum makinesi) ve
 * §7.5 (Concept lifecycle referans bütünlüğü) birebir transkripsiyonu
 * (Architecture §15 domain modülü `lifecycle-invariants.ts`, §18.1
 * "redirect single-hop/acyclic").
 *
 * Saf/IO'suz determinant. Yeni durum/geçiş/operasyon İCAT ETMEZ; frozen
 * belgelerdeki state machine ve Concept lifecycle kurallarını kod tarafına
 * SSoT olarak taşır. (Sprint 3 `DrizzleLifecycleService` aynı geçiş kümesini
 * servis-yerel olarak taşır; o çalışan kod "yeniden tasarlama" yasağı gereği
 * değiştirilmedi — bu modül ileriye dönük kanonik SSoT'tur, bkz. Sprint 5
 * teslim raporu §3/§5.)
 */

// ---------------------------------------------------------------------------
// İçerik durum makinesi — Content Spec §17.1
// ---------------------------------------------------------------------------

/**
 * §17.1 diyagramı:
 * ```
 * draft → review → approved → published → deprecated → archived
 *    ▲       │
 *    └───────┘  (revizyon gerekirse geri döner)
 * ```
 * Yalnızca bu altı geçiş İZİN VERİLİDİR; durum atlama YASAKTIR (AP-26).
 */
const CONTENT_STATE_TRANSITIONS: ReadonlyMap<KeStatus, readonly KeStatus[]> = new Map([
  ["draft", ["review"]],
  ["review", ["approved", "draft"]],
  ["approved", ["published"]],
  ["published", ["deprecated"]],
  ["deprecated", ["archived"]],
  ["archived", []],
]);

/** Bir durumdan §17.1 gereği geçilebilecek durumlar (kanonik SSoT). */
export function allowedNextStates(from: KeStatus): readonly KeStatus[] {
  return CONTENT_STATE_TRANSITIONS.get(from) ?? [];
}

/** `from → to` §17.1 state machine'de izinli bir geçiş mi (atlama/sıçrama reddedilir). */
export function isAllowedTransition(from: KeStatus, to: KeStatus): boolean {
  return allowedNextStates(from).includes(to);
}

/** Terminal durum mu (çıkışı olmayan) — §17.1'de yalnızca `archived`. */
export function isTerminalState(state: KeStatus): boolean {
  return allowedNextStates(state).length === 0;
}

/**
 * Content Spec §10.3: yalnızca published/approved bloklara referans/
 * kompozisyon verilebilir.
 *
 * Full Red Team Finding 12: bu küme önceden `page.service.ts` VE
 * `bt-rules.ts`te birbirinden bağımsız, birebir aynı satır-içi kopya
 * olarak tanımlıydı (DRY/SSoT ihlali — biri değişip diğeri unutulursa
 * sessiz tutarsızlık). Kanonik tanım artık YALNIZCA burada; her iki
 * çağıran da bunu import eder.
 */
export const PUBLISHABLE_STATUSES: ReadonlySet<KeStatus> = new Set(["approved", "published"]);

/**
 * `PUBLISHABLE_STATUSES.has(status)`in okunabilir yüklem biçimi. Parametre
 * kasıtlı olarak `string` (dar `KeStatus` değil) — `bt-rules.ts`teki
 * `ValidationSnapshot.supportsRefTargetStatus` alanı `string | null`dur
 * (snapshot katmanı branded tipleri taşımaz); `KeStatus` zaten `string`in
 * bir alt kümesi olduğundan bu, `page.service.ts`teki `block.status:
 * KeStatus` çağrısını da güvenle kapsar.
 */
export function isPublishableStatus(status: string): boolean {
  return PUBLISHABLE_STATUSES.has(status as KeStatus);
}

/** Tüm izinli geçiş çiftleri (test/denetim yüzeyi). */
export function allAllowedTransitions(): readonly (readonly [KeStatus, KeStatus])[] {
  const pairs: [KeStatus, KeStatus][] = [];
  for (const from of KE_STATUS_VALUES) {
    for (const to of allowedNextStates(from)) pairs.push([from, to]);
  }
  return pairs;
}

// ---------------------------------------------------------------------------
// Concept lifecycle — Content Spec §7.5
// ---------------------------------------------------------------------------

/**
 * §7.5 Genel kural (1): Concept ID HİÇBİR operasyonda değişmez; kimlik
 * değişmezliği tüm referans bütünlüğünün temelidir. Altı operasyonun
 * tamamı için `true` (yapısal değişmez).
 */
export function preservesConceptId(op: ConceptLifecycleOp): boolean {
  // Altı operasyonun TAMAMI ID'yi korur; op yalnızca geçerli bir lifecycle
  // operasyonu olduğu sürece değişmez tutulur.
  return CONCEPT_LIFECYCLE_OP_VALUES.includes(op);
}

/**
 * §7.5 Genel kural (3): Merge/Split gibi anlam değiştiren operasyonlar,
 * etkilenen Block'ları otomatik olarak revalidation kuyruğuna (§19.5) alır.
 * Bu saf yüklem, bir operasyonun revalidation tetikleyip tetiklemediğini
 * söyler (kuyruğa alma IO'su servis işidir).
 */
export function triggersRevalidation(op: ConceptLifecycleOp): boolean {
  return op === "merge" || op === "split";
}

/**
 * §7.5 Split kuralı: "her bağlı referans ELLE doğru yeni kavrama atanır
 * (otomatik atama YASAKTIR, çünkü anlam ayrımı insan kararı gerektirir)."
 * Bu yüzden split, referans atamasını otomatikleştiremez.
 */
export function requiresManualReassignment(op: ConceptLifecycleOp): boolean {
  return op === "split";
}

// ---------------------------------------------------------------------------
// Redirect bütünlüğü — Content Spec §7.5 (M-09) — döngüsüz, ≤1 sıçrama
// ---------------------------------------------------------------------------

/**
 * Redirect çözümleme sonucu. §7.5: "Redirect zinciri döngüsüz olmalıdır ve
 * en fazla 1 sıçrama derinliğinde çözülmelidir (A→B→C zincirleri
 * düzleştirilir: A→C)."
 */
export type RedirectResolution =
  | { readonly kind: "resolved"; readonly target: string; readonly hops: number }
  | { readonly kind: "cycle"; readonly path: readonly string[] }
  | { readonly kind: "none" };

/**
 * Bir kavram için redirect zincirini, enjekte edilen saf arama fonksiyonuyla
 * çözer (domain katmanı §1.2 "NO IO" — IO çağıran tarafça sağlanır).
 * `lookup(id)` verilen kavramın DOĞRUDAN redirect hedefini döner (yoksa null).
 */
export function resolveRedirectChain(
  start: string,
  lookup: (conceptId: string) => string | null,
): RedirectResolution {
  const visited = new Set<string>([start]);
  const path: string[] = [start];
  let current = start;
  let hops = 0;

  for (;;) {
    const next = lookup(current);
    if (next === null) {
      return hops === 0 ? { kind: "none" } : { kind: "resolved", target: current, hops };
    }
    if (visited.has(next)) {
      return { kind: "cycle", path: [...path, next] };
    }
    visited.add(next);
    path.push(next);
    current = next;
    hops += 1;
  }
}

/**
 * §7.5 M-09: `from → to` redirect'i EKLEMEK bütünlüğü bozar mı?
 * - Döngü yaratıyorsa (to zaten from'a çözülüyorsa) → geçersiz.
 * - `to` başka bir redirect'in kaynağıysa zincir >1 sıçrama olur; §7.5 bunun
 *   düzleştirilmesini (A→C) ŞART koşar, dolayısıyla ham `from→to` tek başına
 *   geçersizdir ve `flattenTo` ile verilen düzleştirilmiş hedefe çevrilmelidir.
 */
export type RedirectProposal =
  | { readonly kind: "ok" }
  | { readonly kind: "cycle"; readonly path: readonly string[] }
  | { readonly kind: "must_flatten"; readonly flattenTo: string };

export function classifyRedirectProposal(
  from: string,
  to: string,
  lookup: (conceptId: string) => string | null,
): RedirectProposal {
  if (from === to) return { kind: "cycle", path: [from, to] };

  // `to`'nun mevcut zincirini çöz: from'a geri dönüyorsa döngü.
  const resolution = resolveRedirectChain(to, lookup);
  if (resolution.kind === "cycle") return { kind: "cycle", path: [from, ...resolution.path] };
  if (resolution.kind === "resolved") {
    if (resolution.target === from) return { kind: "cycle", path: [from, to, from] };
    // to → ... → target (>0 hop): tek-sıçrama kuralı gereği from doğrudan target'a bağlanmalı.
    return { kind: "must_flatten", flattenTo: resolution.target };
  }
  return { kind: "ok" };
}
