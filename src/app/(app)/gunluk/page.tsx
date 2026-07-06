import { getGunlukData } from "./data";
import { GunlukClient } from "./gunluk-client";

/**
 * Günlük Çalışma (Bölüm 6.2/15.2) — günün yürütme ekranı. Sol: görev listesi;
 * orta: Quick Log (hedef < 10 sn); sağ: günlük hedef çubukları + tekrar
 * özeti placeholder (tam ekran akış S2).
 */
export default async function GunlukPage() {
  const data = await getGunlukData();
  return <GunlukClient initialData={data} />;
}
