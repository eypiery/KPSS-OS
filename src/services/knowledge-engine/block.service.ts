import type { BlockId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Block, BlockVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";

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

export interface BlockService {
  create(input: CreateBlockInput, actingAs: Role): Promise<Result<Block, BlockCreationRejected>>;
  createVersion(id: BlockId, input: CreateBlockVersionInput, actingAs: Role): Promise<BlockVersion>;
}
