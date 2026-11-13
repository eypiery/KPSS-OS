import { randomUUID } from "node:crypto";
import { mapKeDeadlockToRetryable, runKeAuthoringOp } from "@/application/ke-authoring-facts";
import { ConceptId, type UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import { classifyRedirectProposal, isTerminalState } from "@/domain/knowledge-engine/lifecycle-invariants";
import type {
  ConceptLifecycleService,
  ConceptService,
  CreateConceptInput,
  MergeRejected,
} from "../concept.service";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { GlossaryRepository } from "@/repositories/knowledge-engine/glossary.repository";
import type { LearningObjectiveRepository } from "@/repositories/knowledge-engine/learning-objective.repository";
import type { EdgeRepository } from "@/repositories/knowledge-engine/edge.repository";
import { withSerializationRetry } from "./serialization-retry";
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

  /** W5-D1: `concept.create` — the insert and its fact in one transaction. */
  async create(input: CreateConceptInput, actingAs: Role): Promise<Concept> {
    const entity = await runKeAuthoringOp({ op: "concept.create", input: { ...input }, actor: { role: actingAs } }, async (fact) => {
      const now = new Date();
      const created: Concept = { ...input, id: ConceptId(randomUUID()), lifecycleStatus: "draft", createdAt: now, updatedAt: now };
      await this.conceptRepo.insert(created);
      fact.touch("concept", { id: created.id });
      return created;
    });
    this.logger.info("concept oluşturuldu", { conceptId: entity.id, actingAs });
    return entity;
  }

  /** W5-D1: `concept.add_alias`. */
  async addAlias(conceptId: ConceptId, alias: string, actingAs: Role): Promise<void> {
    await runKeAuthoringOp({ op: "concept.add_alias", input: { conceptId, alias }, actor: { role: actingAs } }, async (fact) => {
      await this.conceptRepo.insertAlias({ conceptId, alias });
      fact.touch("concept_alias", { concept_id: conceptId, alias });
    });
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
 * önceden bu denetim HİÇ yapılmıyordu (kör upsert).
 *
 * P2-E — `merge` artık TAM implement edilmiştir. P2-C'nin bloke ettiği iki
 * bağımsız gerekçe ŞÖYLE kapatıldı: (Category B) dört repoint metodu
 * eklendi (`FactNodeRepository`/`BlockRepository`/`GlossaryRepository`nin
 * frozen arayüzlerine + YENİ, minimal `LearningObjectiveRepository`ye,
 * bkz. o dosyaların P2-E notları); (Category D) `contradicts` çakışması
 * için Governance-çözümü belirsizliği, "hiçbir çakışma-çözüm primitive'i
 * İCAT ETME" kararıyla kapatıldı — bunun yerine merge, kaybeden/kazanan
 * arasında DOĞRUDAN bir `contradicts` kenarı varsa FAIL CLOSED olur
 * (`contradicts_conflict`), `DrizzlePageService.appendBlock`in M-03
 * denetimiyle AYNI, zaten kanıtlanmış `edgeRepo.outgoing`/`incoming` +
 * SERIALIZABLE + `withSerializationRetry` deseni kullanılır (bkz. aşağıda).
 * Governance'ın bu çakışmayı GELECEKTE nasıl "çözdüğü" (RFC'ye mi bağlar,
 * başka bir mekanizma mı) hâlâ TANIMSIZDIR — bu P2-E'nin kapsamı DIŞINDA
 * bırakılır, uydurulmadı.
 */
export class DrizzleConceptLifecycleService implements ConceptLifecycleService {
  constructor(
    private readonly conceptRepo: ConceptRepository,
    private readonly factNodeRepo: FactNodeRepository,
    private readonly blockRepo: BlockRepository,
    private readonly glossaryRepo: GlossaryRepository,
    private readonly learningObjectiveRepo: LearningObjectiveRepository,
    private readonly edgeRepo: EdgeRepository,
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
    // W5-D1: the read of the current name now runs INSIDE the op's transaction (brief §4 "W5-D1"); the CAS below is
    // still what makes a concurrent rename lose (read committed re-checks the WHERE against the committed row).
    const { current, oldCanonicalName } = await runKeAuthoringOp(
      { op: "concept.rename", input: { conceptId, newCanonicalName, reason }, actor: { userId: actor } },
      async (fact) => {
        const found = await this.conceptRepo.findById(conceptId);
        if (!found) {
          throw new Error(`ConceptLifecycleService.rename(${conceptId}): concept bulunamadı.`);
        }
        const previousName = found.canonicalName;
        fact.prior("canonicalName", previousName);
        await this.conceptRepo.insertAlias({ conceptId, alias: previousName });
        fact.touch("concept_alias", { concept_id: conceptId, alias: previousName });
        const applied = await this.conceptRepo.updateCanonicalNameIfCurrent(conceptId, previousName, newCanonicalName);
        if (!applied) {
          throw new Error(
            `ConceptLifecycleService.rename(${conceptId}): eşzamanlı bir yazıcı canonical_name'i zaten değiştirdi ` +
              `(beklenen "${previousName}" artık güncel değil) — güvenli tarafta kalınıp reddedildi.`,
          );
        }
        fact.touch("concept", { id: conceptId });
        await this.conceptRepo.appendLifecycleEvent({
          conceptId,
          op: "rename",
          payload: { oldCanonicalName: previousName, newCanonicalName },
          actor,
          reason,
          createdAt: new Date(),
        });
        fact.touchWrittenInTx("concept_lifecycle_event", { concept_id: conceptId });
        return { current: found, oldCanonicalName: previousName };
      },
    );
    this.logger.info("concept yeniden adlandırıldı", { conceptId, oldCanonicalName, newCanonicalName, actor });
    return { ...current, canonicalName: newCanonicalName, updatedAt: new Date() };
  }

  /**
   * Content Spec §7.5 Merge — TEK atomik operasyon: kaybeden `deprecated`
   * olur, kazanana bir `redirect` yaratılır, kaybedene bağlı TÜM
   * referanslar (fact_node, block_concept, glossary_entry,
   * learning_objective, graph edge — P2-E.2) kazanana taşınır, bir
   * `merge` lifecycle event'i kaydedilir — hepsi TEK bir DB
   * transaction'ında. Kısmi başarı YOKTUR: herhangi bir adım başarısız
   * olursa TÜM transaction (repoint dahil) geri alınır.
   *
   * P2-E.2 (Decision Packet 3, Option A) — graph edge'ler artık merge'in
   * "kaybedene bağlı referanslar" kapsamına girer: `GraphService`
   * traversal sırasında `concept_redirect`i ÇÖZMEDİĞİNDEN (kod
   * incelemesiyle doğrulandı, bkz. P2-E.1 audit notu), kaybedende
   * bırakılan bir kenar kazananın öğrenme yolundan/fan-out'undan
   * SESSİZCE kaybolurdu. Kaybeden/kazanan arasında DOĞRUDAN bir kenar
   * (HER İKİ yönde) varsa repoint bunu bir `winner->winner` self-edge'e
   * çevirirdi — bu FAIL CLOSED'dır: `contradicts` tipi için var olan
   * `contradicts_conflict` KORUNUR (anlamlı, mevcut bir neden), DİĞER
   * tüm tipler için YENİ `graph_conflict` kullanılır. Mükerrer edge'ler
   * (kazanan ZATEN aynı (diğer-uç, tip) çiftine sahipse) `block_concept`
   * ile AYNI dedup deseniyle (bkz. `EdgeRepository.repointConcept` doc'u)
   * sessizce elenir — kaybedenin satırı silinir, kazananınki bozulmaz.
   *
   * SIRALAMA bilerek şöyledir — ÖNCE tüm SALT-OKUNUR doğrulamalar (var
   * olma, aynı concept, terminal durum, `contradicts` çakışması, çakışan
   * redirect), SONRA (ve YALNIZCA hepsi geçerse) kaybedenin CAS'li
   * deprecate'i, SONRA repoint'ler, SONRA redirect + event. Bu sıralama
   * `DrizzlePageService.appendBlock`teki AYNI ilke ("yalnızca ok() yolu
   * mutasyona uğratır") — doğrulama aşamasında bir `err(...)` DÖNÜŞÜ
   * (throw DEĞİL) güvenlidir çünkü o ana kadar HİÇBİR satır yazılmamıştır;
   * transaction boş "commit" eder (etkisizdir).
   *
   * `contradicts` çakışması + eşzamanlı "aynı kaybeden, farklı kazananlar"
   * koruması AYNI, zaten kanıtlanmış mekanizmayla sağlanır:
   * `DrizzlePageService.appendBlock`in M-03 denetimiyle BİREBİR aynı desen
   * — SERIALIZABLE izolasyon + `withSerializationRetry` (Final Audit
   * Finding A). Yeni kilitleme/kuyruk/dağıtık mutex İCAT EDİLMEDİ.
   *
   * `invalid_lifecycle`: yalnızca TERMİNAL durum (`archived`,
   * `lifecycle-invariants.ts`teki kanonik `isTerminalState`) reddedilir —
   * `deprecate()`in KENDİSİ hiçbir başlangıç-durumu kısıtlaması
   * uygulamadığından (bkz. o metodun kodu, herhangi bir durumdan
   * "deprecated"a CAS'lar), merge de aynı serbestliği (draft/review/
   * approved/published'tan merge edilebilir) korur — YALNIZCA "zaten
   * tamamen emekli" (archived) bir concept'i kaybeden/kazanan yapmak
   * engellenir, bu deprecate()in mevcut davranışını KISITLAMAZ/DEĞİŞTİRMEZ.
   */
  async merge(
    losingConceptId: ConceptId,
    winningConceptId: ConceptId,
    actor: UserId,
    reason: string,
  ): Promise<Result<void, MergeRejected>> {
    if (losingConceptId === winningConceptId) {
      this.logger.warn("concept merge reddedildi: kaybeden ve kazanan aynı", { losingConceptId, actor });
      return err({ reason: "same_concept" });
    }

    // W5-D1: one top-level SERIALIZABLE authoring op; the retry re-runs the WHOLE attempt (fresh transaction, fresh
    // fact recorder, fresh stream sequence), so an aborted attempt leaves no gap. A deadlock against a concurrent
    // read-committed op (see `KeRetryableDeadlockError`) is retried like a 40001.
    const result = await runKeAuthoringOp(
      {
        op: "concept.merge",
        input: { losingConceptId, winningConceptId, reason },
        actor: { userId: actor },
        isolation: "serializable",
        retry: (attempt) => withSerializationRetry(this.logger, { losingConceptId, winningConceptId }, () => mapKeDeadlockToRetryable(attempt)),
      },
      async (fact): Promise<Result<void, MergeRejected>> => {
        const loser = await this.conceptRepo.findById(losingConceptId);
        if (!loser) return err({ reason: "not_found", which: "losing" });
        const winner = await this.conceptRepo.findById(winningConceptId);
        if (!winner) return err({ reason: "not_found", which: "winning" });

        if (isTerminalState(loser.lifecycleStatus)) {
          return err({ reason: "invalid_lifecycle", conceptId: losingConceptId, status: loser.lifecycleStatus });
        }
        if (isTerminalState(winner.lifecycleStatus)) {
          return err({ reason: "invalid_lifecycle", conceptId: winningConceptId, status: winner.lifecycleStatus });
        }

        // Kaybedenin TÜM (herhangi bir tipteki) kenarları tek seferde okunur —
        // hem contradicts_conflict hem graph_conflict (P2-E.2) AYNI sonuçtan türetilir.
        const [loserOutgoing, loserIncoming] = await Promise.all([
          this.edgeRepo.outgoing(losingConceptId),
          this.edgeRepo.incoming(losingConceptId),
        ]);
        const directEdgesToWinner = [
          ...loserOutgoing.filter((e) => e.toId === winningConceptId),
          ...loserIncoming.filter((e) => e.fromId === winningConceptId),
        ];
        if (directEdgesToWinner.some((e) => e.edgeType === "contradicts")) {
          return err({ reason: "contradicts_conflict" });
        }
        if (directEdgesToWinner.length > 0) {
          return err({ reason: "graph_conflict" });
        }

        const existingRedirect = await this.conceptRepo.resolveRedirect(losingConceptId);
        if (existingRedirect && existingRedirect.toConceptId !== winningConceptId) {
          return err({ reason: "redirect_conflict" });
        }

        // --- doğrulama bitti; buradan itibaren mutasyon başlar ---
        fact.prior("losingConceptStatus", loser.lifecycleStatus);
        fact.prior("winningConceptStatus", winner.lifecycleStatus);
        fact.prior("redirectToConceptId", existingRedirect?.toConceptId ?? null);
        const deprecated = await this.conceptRepo.updateStatusIfCurrent(losingConceptId, loser.lifecycleStatus, "deprecated");
        if (!deprecated) return err({ reason: "stale_state" });
        fact.touch("concept", { id: losingConceptId });

        // W5-D1: every composition row the repoint re-keys or deletes is captured BEFORE it moves (its old key's
        // post-state is then `null`); the moved `block_concept` rows get their new key from what this tx wrote.
        await fact.touchWhere("fact_node", { concept_id: losingConceptId });
        await fact.touchWhere("block_concept", { concept_id: losingConceptId });
        await fact.touchWhere("glossary_entry", { concept_ref: losingConceptId });
        await fact.touchWhere("learning_objective", { concept_id: losingConceptId });
        await fact.touchWhere("edge", { from_id: losingConceptId });
        await fact.touchWhere("edge", { to_id: losingConceptId });

        await this.factNodeRepo.repointConcept(losingConceptId, winningConceptId);
        await this.blockRepo.repointConcept(losingConceptId, winningConceptId);
        await this.glossaryRepo.repointConcept(losingConceptId, winningConceptId);
        await this.learningObjectiveRepo.repointConcept(losingConceptId, winningConceptId);
        await this.edgeRepo.repointConcept(losingConceptId, winningConceptId);
        fact.touchWrittenInTx("block_concept", { concept_id: winningConceptId });

        await this.conceptRepo.upsertRedirect({ fromConceptId: losingConceptId, toConceptId: winningConceptId });
        fact.touch("concept_redirect", { from_concept_id: losingConceptId });
        await this.conceptRepo.appendLifecycleEvent({
          conceptId: losingConceptId,
          op: "merge",
          payload: { winningConceptId },
          actor,
          reason,
          createdAt: new Date(),
        });
        fact.touchWrittenInTx("concept_lifecycle_event", { concept_id: losingConceptId });

        return ok(undefined);
      },
    );

    if (result.ok) {
      this.logger.info("concept merge edildi", { losingConceptId, winningConceptId, actor });
    } else {
      this.logger.warn("concept merge reddedildi", { losingConceptId, winningConceptId, reason: result.error.reason, actor });
    }
    return result;
  }

  /**
   * Content Spec §7.5 Split: statü değişimi opsiyoneldir ("deprecated
   * edilebilir VEYA dar anlamıyla korunur"); referans yeniden ataması
   * ZATEN insan kararına bırakılmıştır (otomatik atama YASAK). Bu yüzden
   * bu operasyon yalnızca append-only bir lifecycle event ile tam olarak
   * temsil edilebilir — UPDATE gerektirmez.
   */
  async split(conceptId: ConceptId, actor: UserId, reason: string): Promise<{ readonly originalConceptId: ConceptId }> {
    await runKeAuthoringOp({ op: "concept.split", input: { conceptId, reason }, actor: { userId: actor } }, async (fact) => {
      await this.conceptRepo.appendLifecycleEvent({
        conceptId,
        op: "split",
        payload: {},
        actor,
        reason,
        createdAt: new Date(),
      });
      fact.touchWrittenInTx("concept_lifecycle_event", { concept_id: conceptId });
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
    // W5-D1: the read of the current status now runs INSIDE the op's transaction (brief §4 "W5-D1").
    const previousStatus = await runKeAuthoringOp(
      { op: "concept.deprecate", input: { conceptId, reason }, actor: { userId: actor } },
      async (fact) => {
        const current = await this.conceptRepo.findById(conceptId);
        if (!current) {
          throw new Error(`ConceptLifecycleService.deprecate(${conceptId}): concept bulunamadı.`);
        }
        fact.prior("lifecycleStatus", current.lifecycleStatus);
        const applied = await this.conceptRepo.updateStatusIfCurrent(conceptId, current.lifecycleStatus, "deprecated");
        if (!applied) {
          throw new Error(
            `ConceptLifecycleService.deprecate(${conceptId}): eşzamanlı bir yazıcı durumu zaten değiştirdi ` +
              `(beklenen "${current.lifecycleStatus}" artık güncel değil) — güvenli tarafta kalınıp reddedildi.`,
          );
        }
        fact.touch("concept", { id: conceptId });
        await this.conceptRepo.appendLifecycleEvent({
          conceptId,
          op: "deprecate",
          payload: { previousStatus: current.lifecycleStatus },
          actor,
          reason,
          createdAt: new Date(),
        });
        fact.touchWrittenInTx("concept_lifecycle_event", { concept_id: conceptId });
        return current.lifecycleStatus;
      },
    );
    this.logger.info("concept deprecated edildi", { conceptId, previousStatus, actor });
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
    // W5-D1: the redirect-chain (cycle / flatten) read now runs INSIDE the op's transaction (brief §4 "W5-D1").
    const finalTarget = await runKeAuthoringOp(
      { op: "concept.redirect", input: { fromConceptId, toConceptId, reason }, actor: { userId: actor } },
      async (fact) => {
        const lookup = await this.buildRedirectLookup(toConceptId);
        const proposal = classifyRedirectProposal(fromConceptId, toConceptId, lookup);
        if (proposal.kind === "cycle") {
          throw new Error(
            `ConceptLifecycleService.redirect(${fromConceptId} -> ${toConceptId}): döngü tespit edildi (M-09) — ` +
              `zincir: ${proposal.path.join(" -> ")}.`,
          );
        }
        const target = proposal.kind === "must_flatten" ? ConceptId(proposal.flattenTo) : toConceptId;
        fact.note("finalTarget", target);

        await this.conceptRepo.upsertRedirect({ fromConceptId, toConceptId: target });
        fact.touch("concept_redirect", { from_concept_id: fromConceptId });
        await this.conceptRepo.appendLifecycleEvent({
          conceptId: fromConceptId,
          op: "redirect",
          payload: { toConceptId: target, requestedTarget: toConceptId },
          actor,
          reason,
          createdAt: new Date(),
        });
        fact.touchWrittenInTx("concept_lifecycle_event", { concept_id: fromConceptId });
        return target;
      },
    );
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
