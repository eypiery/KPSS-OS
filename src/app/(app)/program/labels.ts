/** Sunucu bağımlılığı olmayan görüntüleme etiketleri — client component'ler de içe aktarabilir. */
export const PHASE_LABELS: Record<string, string> = {
  temel: "Temel",
  gelisim: "Gelişim",
  deneme: "Deneme",
  taper: "Taper",
  sinav: "Sınav",
};

export const TASK_TYPE_LABELS: Record<string, string> = {
  konu_calisma: "Konu Çalışma",
  soru_cozumu: "Soru Çözümü",
  tekrar: "Tekrar",
  deneme: "Deneme",
  deneme_analizi: "Deneme Analizi",
  yanlis_analizi: "Yanlış Analizi",
};
