/**
 * P2-F (Governance Ownership Transfer) — Content Spec §18.5'in iki
 * katmanlı sahiplik modeli (`unit_owner_id`/`domain_owner_id`, bkz.
 * `db/schema/knowledge-engine/common.ts` `keOwnedColumns()`) için
 * paylaşılan, KÜÇÜK bir hedef-kolon ayırt edici. Yeni bir sahiplik
 * modeli/tablosu İCAT ETMEZ — yalnızca `transferOwnershipIfCurrent`in
 * beş sahiplenilen agregat repository'sinde (concept/fact_node/block/
 * page/learning_objective) HANGİ kolon(lar)ın koşullu güncelleneceğini
 * ifade eder. `GovernanceService.transferOwnership` bunu, `fromOwnerId`
 * hangi kolona (veya HER İKİSİNE) GÜNCEL olarak eşit olduğunu okuyarak
 * hesaplar — çağıran (client) bunu ASLA doğrudan seçmez.
 */
export type OwnershipTarget = "unit" | "domain" | "both";
