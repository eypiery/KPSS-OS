import { MISTAKE_REASONS, type MistakeReason } from "@/db/schema/taxonomies";

/** Bölüm 9/6.8 — hata nedeni taksonomisinin (RT2-18) Türkçe görüntü adları. */
export const MISTAKE_REASON_LABELS: Record<MistakeReason, string> = {
  bilgi_eksigi: "Bilgi Eksiği",
  dikkat_hatasi: "Dikkat Hatası",
  yorum_hatasi: "Yorum Hatası",
  islem_hatasi: "İşlem Hatası",
  sure_baskisi: "Süre Baskısı",
  isaretleme_hatasi: "İşaretleme Hatası",
};

export const MISTAKE_REASON_LIST = MISTAKE_REASONS;

export const DIFFICULTY_LABELS: Record<"kolay" | "orta" | "zor", string> = {
  kolay: "Kolay",
  orta: "Orta",
  zor: "Zor",
};

export const STATUS_LABELS: Record<"acik" | "cozuldu", string> = {
  acik: "Açık",
  cozuldu: "Çözüldü",
};
