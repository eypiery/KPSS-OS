import { randomUUID } from "node:crypto";
import { db } from "@/db/client";
import { ConceptId, type UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { classifyRedirectProposal } from "@/domain/knowledge-engine/lifecycle-invariants";
import type {
  ConceptLifecycleService,
  ConceptService,
  CreateConceptInput,
} from "../concept.service";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";

/**
 * `DrizzleConceptService` — `ConceptService`in (Sprint 0, frozen)
 * gerçeklemesi.
 */
export class DrizzleConceptService implements ConceptService {
  constructor(
    private readonly conceptRepo: ConceptRepository,
    private readonly logger: Logger,
  ) {}

  async create(input: CreateConceptInput, actingAs: Role): Promise<Concept> {
    const now = new Date();
    const entity: Concept = { ...input, id: ConceptId(randomUUID()), lifecycleStatus: "draft", createdAt: now, updatedAt: now };
    await this.conceptRepo.insert(entity);
    this.logger.info("concept oluşturuldu", { conceptId: entity.id, actingAs });
    return entity;
  }

  async addAlias(conceptId: ConceptId, alias: string, actingAs: Role): Promise<void> {
    await this.conceptRepo.insertAlias({ conceptId, alias });
    this.logger.info("concept alias eklendi", { conceptId, alias, actingAs });
  }
}

/**
 * `DrizzleConceptLifecycleService` — `ConceptLifecycleService`in (Sprint 0,
 * frozen) gerçeklemesi.
 *
 * P2-C — `rename`/`deprecate` artık TAM implement edilmiştir, İKİSİ DE
 * koşullu (compare-and-swap) yazım kullanır: `ConceptRepository.
 * updateCanonicalNameIfCurrent`/`updateStatusIfCurrent` bu sözleşmeyi
 * tamamlar (bkz. `../../repositories/knowledge-engine/concept.
 * repository.ts` doc'u). `redirect` artık M-09 (döngüsüz, ≤1 sıçrama)
 * denetimini `domain/knowledge-engine/lifecycle-invariants.ts`teki (zaten
 * var, zaten test edilmiş) saf `classifyRedirectProposal`den geçirir —
 * önceden bu denetim HİÇ yapılmıyordu (kör upsert). `merge` KASITLI OLARAK
 * hâlâ IMPLEMENTATION BLOCKED: "kaybedene bağlı TÜM referanslar kazanana
 * taşınır" tek bir atomik sözleşmenin parçasıdır (§7.5) ve bu, `fact_node`,
 * `block_concept`, `glossary_entry` VE (frozen Sprint 0 repository setinde
 * hiç YER ALMAYAN) `learning_objective` üzerinde UPDATE metotları gerektirir
 * — üçünü yapıp dördüncüsünü (learning_objective) atlamak "kısmi başarı"
 * üretir ki bu ASLA kabul edilmez; bkz. P2-C teslim raporu.
 */
export class DrizzleConceptLifecycleService implements ConceptLifecycleService {
  constructor(
    private readonly conceptRepo: ConceptRepository,
    private readonly logger: Logger,
  ) {}

  /**
   * Content Spec §7.5: kanonik ad değişir, ID sabit kalır, eski ad
   * otomatik alias olur.
   *
   * P2-C devam — atomiklik/eşzamanlılık sınırı doğrulandı ve kapatıldı:
   * önceden `updateCanonicalName` KOŞULSUZDU — iki eşzamanlı `rename` AYNI
   * `oldName`i okuyup İKİSİ DE yazabilirdi ("son yazan kazanır", sessiz
   * veri kaybı, kaybeden hiç haberdar olmazdı). Artık oku → transaction {
   * alias insert → KOŞULLU canonical-name update → lifecycle-event append
   * } akışını izler; koşullu yazım `expectedCanonicalName`i (ilk okumadan)
   * DB'deki güncel değerle karşılaştırır (`updateCanonicalNameIfCurrent`,
   * `updateStatusIfCurrent`/`GovernanceRepository.updateRfcStage` ile aynı
   * desen) — eşleşmezse (başka bir yazar araya girmiş) transaction İÇİNDE
   * throw edilir, TÜM yazımlar (alias + event dahil) GERİ ALINIR. Frozen
   * imza (`Promise<Concept>`, Result taşımaz) gereği bu durumda THROW
   * edilir — `deprecate` ile aynı gerekçe.
   *
   * Kontrol edilen, spec'te TANIMSIZ bulunan noktalar (uydurulmadı):
   * - Aynı isimle "rename" (`newCanonicalName === oldCanonicalName`):
   *   Content Spec §7.5 bunu ayrı bir durum olarak ELE ALMAZ; engellenmez.
   * - "alias ≠ canonical" (§7.5 A6): `concept.ts` şema yorumunun kendisi bu
   *   denetimi domain/Validation Engine katmanına atar (DB CHECK'e ASLA
   *   gömülmez, tek-tablo sınırı) — bu servis katmanında YENİDEN
   *   uygulanmaz/icat edilmez.
   * - Case-normalizasyon: kod tabanında concept adı için hiçbir normalize
   *   fonksiyonu YOK (doğrulandı) — eklenmedi.
   * - Ad çakışması: `concept_canonical_name_subject_key` (canonical_name,
   *   subject) UNIQUE kısıtı zaten var — çakışma DB hatası olarak doğal
   *   şekilde yükselir (yutulmaz), ayrıca ele alınmaz.
   */
  async rename(conceptId: ConceptId, newCanonicalName: string, actor: UserId, reason: string): Promise<Concept> {
    const current = await this.conceptRepo.findById(conceptId);
    if (!current) {
      throw new Error(`ConceptLifecycleService.rename(${conceptId}): concept bulunamadı.`);
    }
    const oldCanonicalName = current.canonicalName;
    await db.transaction(async (tx) => {
      await this.conceptRepo.insertAlias({ conceptId, alias: oldCanonicalName }, tx);
      const applied = await this.conceptRepo.updateCanonicalNameIfCurrent(conceptId, oldCanonicalName, newCanonicalName, tx);
      if (!applied) {
        throw new Error(
          `ConceptLifecycleService.rename(${conceptId}): eşzamanlı bir yazıcı canonical_name'i zaten değiştirdi ` +
            `(beklenen "${oldCanonicalName}" artık güncel değil) — güvenli tarafta kalınıp reddedildi.`,
        );
      }
      await this.conceptRepo.appendLifecycleEvent(
        {
          conceptId,
          op: "rename",
          payload: { oldCanonicalName, newCanonicalName },
          actor,
          reason,
          createdAt: new Date(),
        },
        tx,
      );
    });
    this.logger.info("concept yeniden adlandırıldı", { conceptId, oldCanonicalName, newCanonicalName, actor });
    return { ...current, canonicalName: newCanonicalName, updatedAt: new Date() };
  }

  /**
   * P2-C devam — kalan concept lifecycle envanteri gözden geçirildi:
   * `merge`in "kaybeden deprecated + kazanana redirect" adımlarını tek
   * başına, KISMİ bir merge olarak SUNMADAN implement etmek MÜMKÜN olurdu
   * (ikisi de artık atomik/CAS-korumalı primitifler — bkz. `deprecate`/
   * `redirect`), ANCAK frozen arayüz belgesi merge'i TEK bir sözleşme
   * olarak tanımlar ("kaybeden deprecated + kazanana redirect + TÜM
   * referanslar taşınır") — bu üçünün BİR ALT KÜMESİNİ "merge tamamlandı"
   * olarak dönmek, referansları taşınmamış çağıranları YANILTIR (frozen
   * kontrata sadakatsizlik, "kısmi başarı" ile aynı sınıf hata). Bu yüzden
   * blok DEĞİŞMEDİ. `block.repository.ts`/`glossary.repository.ts` da
   * doğrulandı: `concept_id`i güncelleyen/yeniden atayan hiçbir metot YOK
   * (yalnızca `learning_objective` değil — üç tablonun TAMAMI aynı boşluğu
   * paylaşıyor).
   *
   * OVERNIGHT — Content Spec §7.5 Merge satırı KAYNAKTAN yeniden okundu
   * (varsayılmadı): "...`contradicts` çakışması varsa önce Governance
   * çözer." Bu, mekanik bir repository işlemi DEĞİL, İKİNCİ bir gerçek
   * DESIGN DECISION boşluğudur — hiçbir frozen belge/repository şunu
   * TANIMLAMAZ: (a) bu çakışma HANGİ varlıklar arasında denetlenir (kaybeden/
   * kazanana bağlı block'lar arasındaki `contradicts` kenarları mı?), (b)
   * "Governance çözer" operasyonel olarak ne anlama gelir (merge'i tipli
   * reddetmek mi, bekleyen bir RFC'ye mi bağlamak mı?), (c) bu çözüm
   * DB'de nasıl "zaten çözülmüş" olarak işaretlenir. Bu yüzden merge
   * yalnızca eksik repository metotları (Category B) DEĞİL, AYRICA bu
   * governance-precondition belirsizliği (Category D) nedeniyle bloklu —
   * iki bağımsız gerekçe, ikisi de tek başına yeterli.
   */
  async merge(losingConceptId: ConceptId): Promise<void> {
    throw new Error(
      `ConceptLifecycleService.merge(${losingConceptId}): IMPLEMENTATION BLOCKED — kaybeden concept'e bağlı ` +
        "TÜM referansları (fact_node, block_concept, glossary_entry, learning_objective) kazanana taşımak " +
        "için gereken UPDATE/repoint metotlarının HİÇBİRİ (dördü de) frozen Sprint 0 repository setinde " +
        "yok — bir kısmını yapıp diğerlerini atlamak kısmi/yanıltıcı bir merge üretirdi, bu yüzden " +
        "operasyonun TAMAMI bloklu kalır. İnterim: çağıran, bu tek atomik operasyonun YERİNE GEÇMEDEN " +
        "(ayrı, açıkça kısmi olduğu bilinerek) deprecate(losingConceptId) + redirect(losingConceptId, " +
        "winningConceptId) çağrılarını KENDİSİ art arda yapabilir — bu ikisi ayrı ayrı atomiktir, ama " +
        "birlikte fact_node/block_concept/glossary_entry/learning_objective referanslarını TAŞIMAZ " +
        "(bkz. P2-C teslim raporu).",
    );
  }

  /**
   * Content Spec §7.5 Split: statü değişimi opsiyoneldir ("deprecated
   * edilebilir VEYA dar anlamıyla korunur"); referans yeniden ataması
   * ZATEN insan kararına bırakılmıştır (otomatik atama YASAK). Bu yüzden
   * bu operasyon yalnızca append-only bir lifecycle event ile tam olarak
   * temsil edilebilir — UPDATE gerektirmez.
   */
  async split(conceptId: ConceptId, actor: UserId, reason: string): Promise<{ readonly originalConceptId: ConceptId }> {
    await this.conceptRepo.appendLifecycleEvent({
      conceptId,
      op: "split",
      payload: {},
      actor,
      reason,
      createdAt: new Date(),
    });
    this.logger.info("concept split olayı kaydedildi", { conceptId, actor });
    return { originalConceptId: conceptId };
  }

  /**
   * Content Spec §7.5: yeni içerikte kullanımı engellenir, silinmez. Frozen
   * imza (`Promise<void>`, "from" parametresi yok) bunu Domain Owner
   * otoritesiyle KOŞULSUZ bir operasyon olarak tanımlar — bu yüzden
   * `LifecycleService.transition`in aksine (ki `from`i çağırandan alır ve
   * tipli bir `stale_state` reddi döner) burada güncel durumu ÖNCE okuyup
   * ONA karşı CAS uygularız; kaybedersek (gerçek eşzamanlı yarış, nadir)
   * bu frozen imzanın bir Result taşımaması nedeniyle throw ederiz —
   * asla sessizce "başarılı" dönmeyiz.
   */
  async deprecate(conceptId: ConceptId, actor: UserId, reason: string): Promise<void> {
    const current = await this.conceptRepo.findById(conceptId);
    if (!current) {
      throw new Error(`ConceptLifecycleService.deprecate(${conceptId}): concept bulunamadı.`);
    }
    await db.transaction(async (tx) => {
      const applied = await this.conceptRepo.updateStatusIfCurrent(conceptId, current.lifecycleStatus, "deprecated", tx);
      if (!applied) {
        throw new Error(
          `ConceptLifecycleService.deprecate(${conceptId}): eşzamanlı bir yazıcı durumu zaten değiştirdi ` +
            `(beklenen "${current.lifecycleStatus}" artık güncel değil) — güvenli tarafta kalınıp reddedildi.`,
        );
      }
      await this.conceptRepo.appendLifecycleEvent(
        { conceptId, op: "deprecate", payload: { previousStatus: current.lifecycleStatus }, actor, reason, createdAt: new Date() },
        tx,
      );
    });
    this.logger.info("concept deprecated edildi", { conceptId, previousStatus: current.lifecycleStatus, actor });
  }

  /**
   * Full Red Team Finding 4: `upsertRedirect` + `appendLifecycleEvent` iki
   * AYRI yazımdır (redirect kaydı + onun denetim izi); önceden transaction
   * olmadan art arda çağrılıyordu — ikisi arasında bir hata/kesinti,
   * denetim izi OLMADAN kalıcı bir redirect bırakabilirdi. `ConceptRepository`
   * (frozen, Sprint 0/2) her iki metot için de `tx?: KeTransaction` zaten
   * kabul ediyor ve `resolveExecutor` bunu zaten doğru çözümlüyor (bkz.
   * `transaction.service.integration.test.ts`) — burada değişen yalnızca bu
   * ZATEN VAR OLAN tutamacın kullanılmasıdır; ne yeni mimari ne frozen
   * arayüz değişikliği (public imza `Promise<void>` aynı kalır).
   *
   * P2-C — M-09 (döngüsüz, ≤1 sıçrama) artık GERÇEKTEN denetlenir: önceden
   * bu metot körlemesine `upsertRedirect` çağırıyordu, hiçbir döngü/çok-
   * sıçrama kontrolü YOKTU. `toConceptId`nin GÜNCEL zincirini (bounded,
   * en fazla 10 sıçrama — M-09'un kendi ≤1 sıçrama değişmezinin çok
   * üzerinde bir savunma payı) önceden okuyup saf `classifyRedirectProposal`e
   * (zaten var, zaten birim test edilmiş, `lifecycle-invariants.ts`)
   * geçiririz: döngü tespit edilirse THROW edilir (frozen imza Result
   * taşımaz); çok-sıçrama tespit edilirse yazım OTOMATİK OLARAK düzleştirilir
   * (A→B→C yerine A→C yazılır, §7.5'in kendi kuralı). Kapsam DIŞI (bilerek,
   * belgelenmiş): bu operasyon `from`a ZATEN işaret eden BAŞKA satırları
   * (ör. X→from) geriye dönük düzleştirmez — frozen imza yalnızca tek bir
   * (from,to) çiftini alır, bu davranış hiçbir frozen belgede tanımlanmaz.
   */
  async redirect(fromConceptId: ConceptId, toConceptId: ConceptId, actor: UserId, reason: string): Promise<void> {
    const lookup = await this.buildRedirectLookup(toConceptId);
    const proposal = classifyRedirectProposal(fromConceptId, toConceptId, lookup);
    if (proposal.kind === "cycle") {
      throw new Error(
        `ConceptLifecycleService.redirect(${fromConceptId} -> ${toConceptId}): döngü tespit edildi (M-09) — ` +
          `zincir: ${proposal.path.join(" -> ")}.`,
      );
    }
    const finalTarget = proposal.kind === "must_flatten" ? ConceptId(proposal.flattenTo) : toConceptId;

    await db.transaction(async (tx) => {
      await this.conceptRepo.upsertRedirect({ fromConceptId, toConceptId: finalTarget }, tx);
      await this.conceptRepo.appendLifecycleEvent(
        {
          conceptId: fromConceptId,
          op: "redirect",
          payload: { toConceptId: finalTarget, requestedTarget: toConceptId },
          actor,
          reason,
          createdAt: new Date(),
        },
        tx,
      );
    });
    this.logger.info("concept redirect uygulandı", { fromConceptId, toConceptId: finalTarget, actor });
  }

  /**
   * `toConceptId`den başlayarak GÜNCEL redirect zincirini (bounded, en fazla
   * 10 sıçrama) senkron kullanılabilir bir haritaya toplar —
   * `classifyRedirectProposal`/`resolveRedirectChain` saf fonksiyonları
   * (domain katmanı, "NO IO") senkron bir `lookup` bekler, DB okuması ise
   * asenkrondur; bu metot ikisi arasındaki köprüdür (IO çağıran taraf, tıpkı
   * `resolveRedirectChain`in kendi doc'unun öngördüğü gibi).
   */
  private async buildRedirectLookup(startId: ConceptId): Promise<(conceptId: string) => string | null> {
    const chain = new Map<string, string>();
    let current: ConceptId = startId;
    for (let hop = 0; hop < 10; hop += 1) {
      const next = await this.conceptRepo.resolveRedirect(current);
      if (!next) break;
      chain.set(current, next.toConceptId);
      if (chain.has(next.toConceptId) && next.toConceptId !== current) {
        // Zaten ziyaret edilmiş bir düğüme dönüldü — döngü; haritayı burada
        // kapatmak yeterli, `resolveRedirectChain`in kendi `visited` denetimi
        // bunu ayrıca doğrular.
        break;
      }
      current = next.toConceptId;
    }
    return (conceptId: string) => chain.get(conceptId) ?? null;
  }
}
