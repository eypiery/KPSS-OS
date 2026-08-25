import type { FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode, FactNodeVersion, ReviewRecord, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";

/**
 * `FactNodeService` — Technical Architecture §6.
 *
 * İş sorumluluğu: Duplicate Prevention Check sonrası fact node
 * oluşturma/sürümleme; sahip + oynaklık katmanı atama; onaylı sürümün
 * yayına tanıtılması ve o anda bağımlıları Stale Queue'ya kuyruklama +
 * zorunlu incelemeye eskalasyon (Content Spec §9.5, §19.5, §19.6).
 *
 * `actingAs: Role` parametresi, bir kimliğin hangi rolle hareket ettiğini
 * açıkça taşır. Bir `UserId`'den somut rolün *otomatik* çözümlenmesi
 * IMPLEMENTATION BLOCKED'dır (B-1, Technical Architecture) — bu arayüz
 * o çözümlemeyi varsaymaz, rolü çağıran taraftan açıkça alır.
 *
 * P2-P — Governance karar paketi: FactNodeVersion OLUŞTURMA yayın (publish)
 * İLE AYNI ŞEY DEĞİLDİR (`fact_node.latest_published_version`, o an
 * kanonik/groundable kabul edilen TAM sürümü taşır). `createVersion` yalnızca
 * immutable bir ADAY sürüm ekler; `promoteVersion` bu adayı GERÇEK insan
 * onayından sonra AÇIKÇA yayına tanıtır.
 */

export type CreateFactNodeInput = Omit<FactNode, "id" | "createdAt" | "updatedAt" | "latestPublishedVersion">;
export type CreateFactNodeVersionInput = Omit<FactNodeVersion, "createdAt">;

/** Content Spec §17.6 / M-10: oluşturma, Duplicate Prevention Check'ten geçmeden yapılamaz */
export interface FactNodeCreationRejected {
  readonly reason: "duplicate_prevention_check_failed";
}

/**
 * P2-P — `expectedCurrentPublishedVersion: null` İLK yayın (FactNode hiç
 * yayınlanmamışken). Sonraki yayınlar için çağıran GERÇEK mevcut sürümü
 * geçer — `BlockService.promoteUpdateVersion`in AKSİNE (o iki AYRI metotla
 * ilk-yayın/güncelleme ayrımı yapar), FactNode TEK bir metotla HER iki
 * durumu da kapsar (Block'un "en son"u kendiliğinden seçen ilk-yayın
 * primitifi FactNode'a KASITLI olarak KOPYALANMADI — FactNode her zaman
 * AÇIK bir aday sürüm ister).
 */
export interface PromoteFactNodeVersionInput {
  readonly factNodeId: FactNodeId;
  readonly candidateVersion: SemanticVersion;
  readonly expectedCurrentPublishedVersion: SemanticVersion | null;
}

export interface FactNodePromotionRejected {
  readonly reason: "fact_node_not_found" | "candidate_version_not_found" | "not_approved" | "stale_state";
}

/**
 * P2-Q (final backend sweep) — `ReviewService.approveFactNodeVersion`in
 * KENDİSİ hiçbir varlık denetimi YAPMAZ (polimorfik `contentRef: string`
 * imzası kasıtlı olarak FactNode'a bağlı değildir — Block'un `submitOutcome`ı
 * da AYNI şekilde yalnızca dört-göz denetler, hedefin var olup olmadığını
 * DEĞİL). Bu, `fact_node:<var-olmayan-uuid>` veya var olan bir FactNode'un
 * VAR OLMAYAN bir sürümü için kalıcı, biçimsel olarak geçerli ama anlamsız
 * bir `review_record` yazılabileceği anlamına geliyordu (bozuk/öksüz
 * governance kanıtı). Çözüm, Block'un KENDİ deseniyle AYNI: varlık
 * denetimi ENTİTE-SAHİBİ serviste (`FactNodeService`, kendi `factNodeRepo`si
 * ile) yapılır, `ReviewService` polimorfik/entite-bağımsız KALIR.
 */
export interface FactNodeApprovalInput {
  readonly factNodeId: FactNodeId;
  readonly version: SemanticVersion;
  readonly reviewerId: UserId;
}

export interface FactNodeApprovalRejected {
  readonly reason: "fact_node_not_found" | "candidate_version_not_found";
}

export interface FactNodeService {
  /** P2-Q — bkz. `FactNodeApprovalRejected` doc'u. Gerçek yazma `ReviewService.approveFactNodeVersion`e devredilir (P2-P) — bu yalnızca TAM FactNode/sürüm var mı denetler. */
  approveVersion(input: FactNodeApprovalInput, actingAs: Role): Promise<Result<ReviewRecord, FactNodeApprovalRejected>>;
  create(input: CreateFactNodeInput, actingAs: Role): Promise<Result<FactNode, FactNodeCreationRejected>>;
  /**
   * Content Spec §9.3 semver karar tablosuna göre sürüm atar — immutable,
   * append-only bir ADAY sürüm INSERT'idir. P2-P: bu METOT ARTIK Stale
   * Queue'ya KUYRUKLAMAZ — bir aday sürümün VARLIĞI, hiçbir bağımlının
   * PINNED referansını bayat kılmaz (§9.5: kuyruk "hedefin daha yeni bir
   * PUBLISHED sürümü" olduğunda dolar, salt CREATE'te DEĞİL). Kuyruklama
   * ARTIK `promoteVersion`dedir (bkz. o metodun doc'u).
   */
  createVersion(id: FactNodeId, input: CreateFactNodeVersionInput, actingAs: Role): Promise<FactNodeVersion>;
  /**
   * P2-P — TAM `candidateVersion`i `fact_node.latest_published_version`e
   * tanıtır (Block'un `promoteUpdateVersion`iyle AYNI "asla en sonu
   * kendiliğinden seçme" ilkesi). Sıra: (1) FactNode var mı, (2) pointer TAM
   * `expectedCurrentPublishedVersion`e eşit mi (ATOMİK CAS'la AYNI denetim,
   * erken/ucuz bir kısayol), (3) TAM aday sürüm gerçekten var mı, (4) GERÇEK
   * insan onay kanıtı (`ReviewService.hasApprovedVersion`, TAM bu sürüm
   * için) var mı — YOKSA `not_approved`, (5) TEK atomik CAS UPDATE. Başarılı
   * promosyon, ÖNCEKİ bir published sürüm VARSA (`expectedCurrentPublishedVersion
   * !== null`), o SÜRÜMDEN yeni sürüme değişim büyüklüğünü (§9.3 semver
   * tablosu) hesaplayıp bağımlıları Stale Queue'ya kuyruklar (§9.5 — "hedefin
   * daha yeni bir PUBLISHED sürümü" ARTIK GERÇEKTEN doğrudur). İLK yayında
   * (`expectedCurrentPublishedVersion===null`) kuyruklama YOKTUR — bağımlıların
   * bayatlayabileceği ÖNCEKİ bir published sürüm yoktur (§9.4/§9.5'in
   * "PINNED referans... hedefin YENİ sürümünü" öncülü, ilk yayında
   * sağlanamaz). Kuyruklama best-effort'tur (Architecture §13.3) — başarısız
   * olsa bile promosyonun KENDİSİ BAŞARISIZ SAYILMAZ.
   */
  promoteVersion(input: PromoteFactNodeVersionInput, actingAs: Role): Promise<Result<FactNode, FactNodePromotionRejected>>;
}
