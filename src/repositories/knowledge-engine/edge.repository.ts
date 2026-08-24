import type { ConceptId } from "@/domain/knowledge-engine/shared/ids";
import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import type { KeTransaction } from "./transaction";

/**
 * `EdgeRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: edge ekle/oku; öğrenme yolu ve fan-out için adjacency
 * sorguları (`edge(from_id, edge_type)`, `edge(to_id, edge_type)` —
 * Architecture §13.2).
 *
 * ASLA yapmaz: döngüsüzlük denetimi (`M-01`) — bu domain katmanının
 * sorumluluğudur (Architecture §3.4: sınırlı geri-yol taraması). Aynı
 * şekilde self-edge/çakışma GEÇERLİLİĞİ de (P2-E.2) burada denetlenmez —
 * `repointConcept` kör bir UPDATE'tir, çağıran (`ConceptLifecycleService.
 * merge`) mutasyondan ÖNCE geçerlilik denetimini yapmış olmalıdır.
 */
export interface EdgeRepository {
  findById(id: string, tx?: KeTransaction): Promise<Edge | null>;
  outgoing(fromId: string, edgeType?: string, tx?: KeTransaction): Promise<readonly Edge[]>;
  incoming(toId: string, edgeType?: string, tx?: KeTransaction): Promise<readonly Edge[]>;
  insert(edge: Edge, tx?: KeTransaction): Promise<void>;
  /**
   * P2-E.2 (Concept Merge) — kaybedene bağlı TÜM edge'leri (HEM
   * `from_id=losing` HEM `to_id=losing`) kazanana taşır. Tekillik kısıtı
   * `(from_id, to_id, edge_type)`dir — kazanan zaten AYNI mantıksal
   * kenara (aynı diğer uç + tip) sahipse kaybedenin satırı SİLİNİR
   * (dedup), kalanlar taşınır — `BlockRepository.repointConcept`in
   * `block_concept` için yaptığı AYNI iki-adımlı (sil-çakışanı, sonra
   * taşı-kalanı) desen, burada HEM outgoing HEM incoming yönü için
   * ayrı ayrı uygulanır.
   *
   * ÇAĞIRAN bu metottan ÖNCE kaybeden/kazanan arasında DOĞRUDAN bir
   * kenar (repoint sonrası self-edge — `winner->winner` — üretecek)
   * olup olmadığını DENETLEMELİDİR; bu metot böyle bir durumu
   * ENGELLEMEZ/algılamaz, kayıtsızca uygular.
   */
  repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void>;
}
