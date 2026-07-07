// Bölüm 21.2 (RT2-01) — "Storage foto senkronu" (Implementation Plan S4).
// GitHub Actions nightly job'unda çalışır: service-role ile `wrong-answer-photos`
// bucket'ının tamamını (kullanıcı klasörü altındaki tüm dosyalar) yerel bir
// dizine indirir; workflow bu dizini backup artifact'ına dahil eder.
import { createClient } from "@supabase/supabase-js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BUCKET = "wrong-answer-photos";
const OUT_DIR = "photos-backup";

async function main() {
  const url = process.env.SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE;
  if (!url || !serviceRole) {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE tanımlı değil.");
  }

  const supabase = createClient(url, serviceRole);

  // Bucket'ta doğrudan dosya yoksa yalnızca kullanıcı klasörleri (ör. "{userId}/")
  // görünür; her klasörü ayrı ayrı listelemek gerekir (Storage API tek seviyeli).
  const { data: topLevel, error: listError } = await supabase.storage.from(BUCKET).list("");
  if (listError) throw new Error(`Bucket listelenemedi: ${listError.message}`);

  let downloaded = 0;
  for (const entry of topLevel ?? []) {
    // `id` alanı yalnızca gerçek dosyalarda dolu olur; klasörlerde null'dır.
    const isFolder = entry.id === null;
    const folder = isFolder ? entry.name : "";
    const { data: files, error: subListError } = isFolder
      ? await supabase.storage.from(BUCKET).list(folder)
      : { data: [entry], error: null };
    if (subListError) throw new Error(`Klasör listelenemedi (${folder}): ${subListError.message}`);

    for (const file of files ?? []) {
      if (file.id === null) continue; // iç içe klasör — bu bucket'ta beklenmiyor, atlanır.
      const remotePath = folder ? `${folder}/${file.name}` : file.name;
      const { data: blob, error: downloadError } = await supabase.storage.from(BUCKET).download(remotePath);
      if (downloadError) throw new Error(`İndirilemedi (${remotePath}): ${downloadError.message}`);

      const localPath = path.join(OUT_DIR, remotePath);
      await mkdir(path.dirname(localPath), { recursive: true });
      await writeFile(localPath, Buffer.from(await blob.arrayBuffer()));
      downloaded++;
    }
  }

  console.log(`Storage foto senkronu tamamlandı: ${downloaded} dosya indirildi.`);
}

main().catch((err) => {
  console.error("Storage foto senkronu hatası:", err);
  process.exit(1);
});
