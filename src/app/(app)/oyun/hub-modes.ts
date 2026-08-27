import type { LucideIcon } from "lucide-react";
import { CalendarClock, Calculator, Globe2, Layers, SpellCheck } from "lucide-react";

/**
 * Oyun Merkezi'nde "Yakında" olarak gösterilen mod fikirleri.
 *
 * BUNLAR OYNANABİLİR DEĞİLDİR ve öyleymiş gibi gösterilmez: kart tıklanabilir
 * değildir, sönük bir yüzeyde durur ve üstünde "Yakında" yazar. Amaç, oyun
 * alanının bir yön vaadi taşıması — sahte bir menü kurmak değil.
 *
 * Buraya bir mod eklemek onu ÜRETMEZ; gerçek bir mod eklendiğinde bu
 * listeden ÇIKARILIR ve `PLAYABLE_MODES` tarafına geçer.
 */
export type UpcomingMode = {
  name: string;
  hint: string;
  icon: LucideIcon;
};

export const UPCOMING_MODES: UpcomingMode[] = [
  { name: "Hafıza Eşleştirme", hint: "Kavram ve tanımı eşleştir", icon: Layers },
  { name: "Kelime Avı", hint: "Anlam ilişkilerini yakala", icon: SpellCheck },
  { name: "Tarih Sıralama", hint: "Olayları doğru sıraya diz", icon: CalendarClock },
  { name: "Harita Mücadelesi", hint: "Bölge ve konum bilgisi", icon: Globe2 },
  { name: "Matematik Sprinti", hint: "İşlem hızını çalıştır", icon: Calculator },
];
