import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseAndValidateMasterProgram } from "./parse-master-program";

/**
 * CLI script: v3 dokümanını ayrıştırır/doğrular (`parse-master-program.ts`)
 * ve sonucu `src/db/seed/master-program-v3.json`'a yazar. `npm run
 * db:build-program` ile çalıştırılır. Doğrulama başarısız olursa hatayı
 * yazdırıp exit code 1 ile durur — seed script'i bu dosyayı asla
 * doğrulanmamış üretmez (R-7 azaltması).
 */
const OUTPUT_JSON = join(process.cwd(), "src/db/seed/master-program-v3.json");

function main() {
  const { output, actualPhaseCounts, completableCount, totalStated } = parseAndValidateMasterProgram();

  writeFileSync(OUTPUT_JSON, JSON.stringify(output, null, 2), "utf-8");

  console.log("✅ v3 program doğrulandı ve dönüştürüldü.");
  console.log(`   Gün sayısı: ${output.days.length}`);
  console.log(`   Faz dağılımı: ${JSON.stringify(actualPhaseCounts)}`);
  console.log(`   Tamamlanabilir konu: ${completableCount}/98`);
  console.log(`   Toplam hedef soru: ${totalStated}`);
  console.log(`   Ders payları: ${JSON.stringify(output._meta.dersPaylari)}`);
  console.log(`   Çıktı: ${OUTPUT_JSON}`);
}

try {
  main();
} catch (err) {
  console.error(`\n❌ ${err instanceof Error ? err.message : err}\n`);
  process.exit(1);
}
