/**
 * Knowledge Engine servis katmanı — `entityRef`/`contentRef` biçimi.
 *
 * Frozen arayüzlerde (`LifecycleService.transition`, `ValidationService
 * .runForPhase`, `ReviewService.assertEntry/assertExit`, vb.) `entityRef`/
 * `contentRef` daima düz `string` olarak tiplenmiştir; hangi agregatı
 * (concept/fact_node/block/page/learning_objective) işaret ettiği hiçbir
 * frozen belgede biçimsel olarak tanımlanmaz. Content Spec §1.4 ve AI
 * Contract §26.1 serileştirme biçimini açıkça implementasyona bırakır —
 * bu yüzden burada **tek** bir kayıt-defteri ADAYI değil, uygulama
 * genelinde tutarlı kullanılan bir biçim seçilir: `"<table>:<uuid>"`
 * (Sprint 2 entegrasyon testlerinde de aynı desen kullanıldı, ör.
 * `block:${uuid}`).
 */

export const ENTITY_REF_TABLES = ["concept", "fact_node", "block", "page", "learning_objective"] as const;
export type EntityRefTable = (typeof ENTITY_REF_TABLES)[number];

export interface ParsedEntityRef {
  readonly table: EntityRefTable;
  readonly id: string;
}

export function formatEntityRef(table: EntityRefTable, id: string): string {
  return `${table}:${id}`;
}

export function parseEntityRef(entityRef: string): ParsedEntityRef {
  const separatorIndex = entityRef.indexOf(":");
  const table = separatorIndex === -1 ? "" : entityRef.slice(0, separatorIndex);
  const id = separatorIndex === -1 ? "" : entityRef.slice(separatorIndex + 1);
  if (!isEntityRefTable(table) || id.length === 0) {
    throw new Error(
      `Geçersiz entityRef: "${entityRef}". Beklenen biçim "<table>:<uuid>" — tanınan tablolar: ${ENTITY_REF_TABLES.join(", ")}.`,
    );
  }
  return { table, id };
}

function isEntityRefTable(value: string): value is EntityRefTable {
  return (ENTITY_REF_TABLES as readonly string[]).includes(value);
}
