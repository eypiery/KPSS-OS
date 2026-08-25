import type { BlockId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Block, BlockVersion, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { ExitCriterionCode } from "./review.service";

/**
 * `BlockService` — Technical Architecture §6.
 *
 * İş sorumluluğu: oluşturma (dedup kapısı sonrası), sürümleme (semver
 * karar tablosu, Content Spec §9.3), tip/plane/sahip atama; destekleyici
 * bloklar için `supports_ref` bağını zorunlu kılma (Block Types §5.13).
 */
export type CreateBlockInput = Omit<Block, "id" | "createdAt" | "updatedAt" | "latestPublishedVersion">;
/**
 * P2-D.1 — CREATE sözleşmesi kasıtlı olarak `BlockVersion`in kendisinden
 * (`Omit<BlockVersion, "createdAt">`) TÜREMEZ: bu, `createdBy: UserId | null`i
 * (okuma modeli — tarihi satırlar için meşru olarak null) doğrudan create
 * girdisine sızdırırdı ve hiçbir tip hatası olmadan `createdBy: null` ile
 * YENİ bir sürüm oluşturmayı mümkün kılardı. `BlockVersion.createdBy` OKUMA
 * için nullable KALIR (tarihi satırlar gerçekten null); bu CREATE sözleşmesi
 * ise `createdBy: UserId`i ZORUNLU kılar — yeni bir sürüm asla yazarsız
 * oluşturulamaz. Çalışma-zamanı koruması `DrizzleBlockService.createVersion`
 * içindedir (TS tipi tek başına niteliksiz/JS çağıranları durduramaz).
 */
export type CreateBlockVersionInput = Omit<BlockVersion, "createdAt" | "createdBy"> & { readonly createdBy: UserId };

export interface BlockCreationRejected {
  readonly reason: "duplicate_prevention_check_failed" | "supports_ref_invalid";
}

/**
 * P2-O — Content Spec §9.3 (yayınlanmış içeriğe yeni sürüm eklenmesi normal)
 * + P2-N.1 Governance kararı (içerik kabul/ret = Reviewer yetkisi; Release
 * Manager/Board her Block'u AYRI onaylamaz). `expectedCurrentPublishedVersion`
 * çağıranın KENDİ gözlemlediği pointer'ı AÇIKÇA taşır — sessizce çıkarılmaz
 * (P2-J.1'in "TOCTOU'ya asla izin verme" ilkesiyle AYNI gerekçe).
 */
export interface PromoteUpdateVersionInput {
  readonly blockId: BlockId;
  readonly candidateVersion: SemanticVersion;
  readonly expectedCurrentPublishedVersion: SemanticVersion;
}

/**
 * P2-O — `blockingCriteria`, YALNIZCA `reason==="not_eligible"` için,
 * ŞU ANKİ makine-uygulanabilir kriter alt kümesinden (EX-1/EX-4/EX-5/EX-7)
 * hangilerinin engellediğini taşır — EX-2/EX-3/EX-6 asla burada YER ALMAZ
 * (P2-N.1: bu üç kriterin alt sistemi yok, kalıcı olarak engellemeleri
 * tanıtımı SONSUZA DEK imkânsız kılardı).
 */
export interface PromotionRejected {
  readonly reason: "block_not_found" | "candidate_version_not_found" | "not_eligible" | "stale_state";
  readonly blockingCriteria?: readonly ExitCriterionCode[];
}

export interface BlockService {
  create(input: CreateBlockInput, actingAs: Role): Promise<Result<Block, BlockCreationRejected>>;
  createVersion(id: BlockId, input: CreateBlockVersionInput, actingAs: Role): Promise<BlockVersion>;
  /**
   * P2-O — YAYIN SONRASI, TAM sürüm tanıtımı. `LifecycleService.transition`
   * DEĞİLDİR — `status` DEĞİŞMEZ (`published` olarak KALIR, P2-N.1 Section
   * 16); YALNIZCA `latestPublishedVersion`i ilerletir. İLK yayın (P2-J/
   * P2-J.1, `LifecycleService`nin `approved->published` yolu) BU metotla
   * DEĞİŞTİRİLMEZ — ayrı, adı farklı bir işlemdir.
   */
  promoteUpdateVersion(input: PromoteUpdateVersionInput, actingAs: Role): Promise<Result<Block, PromotionRejected>>;
}
