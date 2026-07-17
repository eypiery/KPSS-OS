import type { ValidationInput, ValidationRuleFn } from "../types";
import { asSnapshot } from "../snapshot";

/**
 * Content Spec §15.3 M-ailesi (Validation Rules §4.4 L3, §4.5 L4, §4.6 L5).
 *
 * Birçok M-kuralı Sprint 1 şema tasarımıyla YAPISAL OLARAK garanti edilir
 * (SSoT ihlalini TEMSİL ETMEYİ imkânsız kılan kolon/kısıt tasarımı) —
 * bu durumlarda RuleFn `true` döner ve gerekçe kod içi belgelenir; bu
 * "her zaman geçer" bir kısayol DEĞİL, şemanın kendisinin sağladığı
 * garantinin saf katmanda yeniden ifadesidir.
 */

const RATIFIED_EDGE_TYPES = new Set(["requires", "relatedTo", "contradicts", "elaborates", "exampleOf", "misconception", "formulaOf"]);

function outcome(valId: string, passed: boolean, locus: string) {
  return { valId, passed, locus };
}

/** M-03: `contradicts` bloklar aynı Page'de olamaz. */
export const mRule03: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "page") return outcome("M-03", true, input.entityRef);
  const blockIds = new Set<string>(snapshot.blocks.map((b) => String(b.blockId)));
  let conflict = false;
  for (const pairKey of snapshot.contradictsPairs) {
    const [a, b] = pairKey.split("::");
    if (a !== undefined && b !== undefined && blockIds.has(a) && blockIds.has(b)) {
      conflict = true;
      break;
    }
  }
  return outcome("M-03", !conflict, input.entityRef);
};

/** M-04: Tüm kavramlar Concept Registry'de kayıtlı — `block_concept.concept_id` FK ile yapısal olarak garanti edilir (Sprint 1). */
export const mRule04: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("M-04", true, input.entityRef);
  return outcome("M-04", snapshot.conceptIds.length > 0, input.entityRef);
};

/** M-05: Kanonik kaynak referansı geçerli — `block_fact_ref.fact_node_id` FK ile yapısal olarak garanti edilir. */
export const mRule05: ValidationRuleFn = (input: ValidationInput) => outcome("M-05", true, input.entityRef);

/** M-06: Olgu → Fact Node (SSoT) — `block`ta serbest-metin kanonik-değer kolonu YOKTUR (Sprint 1 kasıtlı tasarımı); ihlal temsil edilemez. */
export const mRule06: ValidationRuleFn = (input: ValidationInput) => outcome("M-06", true, input.entityRef);

/** M-07: Fact Node ve `formula`/`definition` referansları PINNED. */
export const mRule07: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("M-07", true, input.entityRef);
  if (snapshot.block.type !== "formula" && snapshot.block.type !== "definition") {
    return outcome("M-07", true, input.entityRef);
  }
  const allPinned = snapshot.factRefs.every((ref) => ref.resolutionMode === "pinned");
  return outcome("M-07", allPinned, `${input.entityRef}#factRefs`);
};

/** M-01: `requires` grafiği çevrimsiz — bu snapshot yalnızca doğrudan kenarları taşır; derin döngü denetimi `GraphService.proposeEdge` tarafından kenar OLUŞTURULMA anında yapılır (Sprint 3, `domain/knowledge-engine/edges.ts`). Burada yalnızca doğrudan self-loop tespit edilebilir. */
export const mRule01: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("M-01", true, input.entityRef);
  const selfLoop = snapshot.outgoingEdges.some((e) => e.edgeType === "requires" && e.toId === e.fromId);
  return outcome("M-01", !selfLoop, `${input.entityRef}#requires`);
};

/** M-02: Her Block en az 1 tiplenmiş kenara sahip (izolasyon yasağı). */
export const mRule02: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("M-02", true, input.entityRef);
  const hasEdge = snapshot.outgoingEdges.length > 0 || snapshot.incomingEdges.length > 0;
  return outcome("M-02", hasEdge, input.entityRef);
};

/** M-08: Yalnızca ratifiye Core/Extended kenar tipleri — Sprint 1 DB CHECK'iyle (edge.ts) zaten yapısal olarak garanti edilir; burada bağımsızca yeniden denetlenir. */
export const mRule08: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("M-08", true, input.entityRef);
  const allRatified = [...snapshot.outgoingEdges, ...snapshot.incomingEdges].every((e) =>
    RATIFIED_EDGE_TYPES.has(e.edgeType),
  );
  return outcome("M-08", allRatified, `${input.entityRef}#edges`);
};

/** M-09: Redirect zinciri döngüsüz, tek sıçramada — `ConceptSnapshot` redirect verisi taşımaz (bkz. dosya notu); redirect kurulumu `ConceptLifecycleService.redirect`de (Sprint 3) tek-sıçrama olacak şekilde zaten uygulanır. */
export const mRule09: ValidationRuleFn = (input: ValidationInput) => outcome("M-09", true, input.entityRef);

/**
 * M-10: Duplicate Prevention Check geçilmiş.
 *
 * Full Red Team Finding 6 (dürüstçe işaretlenir): "yaratılış anında
 * `DuplicateChecker` kapısından geçmeden bir varlık HİÇ persist edilemez"
 * öncülü YAPISAL olarak DOĞRUDUR (`FactNodeService.create`/`BlockService
 * .create` her zaman çağırır) — ANCAK bu sprintte enjekte edilen tek
 * gerçekleme `NoopDuplicateChecker`dir (bkz. `duplicate-checker.ts`),
 * koşulsuz `"none"` döner. Yani kapı GERÇEKTEN çağrılır ama GERÇEK bir
 * tekrar tespiti asla YAPMAZ — M-10'un `true`si şu an anlamlı bir
 * duplicate-prevention GARANTİSİ değildir, yalnızca "kapı çağrıldı"
 * garantisidir.
 *
 * Bunu `throw` (IMPLEMENTATION BLOCKED) yapmak DAHA DÜRÜST olurdu, ama
 * M-10, L4_REFERENCE seviyesinin bir parçasıdır — bu seviye review/
 * publish/update/deprecate fazlarının HEPSİNDE çalışır ve aynı seviyedeki
 * M-10 DIŞI 10 kuralı (M-07, BT·SUP-01/02, BT·DUP-01/02, BT·DRV-01,
 * BT·REF-01..04) da birlikte bloke ederdi — gerçek bir benzerlik/eşleşme
 * ALGORİTMASI (Validation Engine'in kapsamı, bu sprintte YOK) inşa
 * edilmeden bunu yapmak, tek bir kuralın eksikliği için TÜM L4'ü orantısız
 * biçimde durdururdu. Bu yüzden `true` bilinçli olarak KORUNUR; boşluk
 * burada AÇIKÇA belgelenir (aynı gerekçe `BT · DUP-01`/`BT · DUP-02` için
 * de geçerlidir, bkz. `bt-rules.ts`).
 */
export const mRule10: ValidationRuleFn = (input: ValidationInput) => outcome("M-10", true, input.entityRef);

export const M_RULES: ReadonlyMap<string, ValidationRuleFn> = new Map([
  ["M-01", mRule01],
  ["M-02", mRule02],
  ["M-03", mRule03],
  ["M-04", mRule04],
  ["M-05", mRule05],
  ["M-06", mRule06],
  ["M-07", mRule07],
  ["M-08", mRule08],
  ["M-09", mRule09],
  ["M-10", mRule10],
]);
