import {
  AfetBolgeEslesmeMapDiagram,
  AfetlerCevreOverviewMapDiagram,
  CevreSorunlariDiagram,
  CigSelMapDiagram,
  DepremMapDiagram,
  DogalAfetVsCevreSorunuTrapDiagram,
  FinalAfetlerCevreWorkedMapDiagram,
  HeyelanDiscoveryDiagram,
  HeyelanVsCigTrapDiagram,
  KureselIsinmaDiscoveryDiagram,
} from "../diagrams/cog-13-dogal-afetler-cevre-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-13-dogal-afetler-cevre.md'den elle türetildi (bilgi kaybı yok).
 * Premium Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: afet-
 * bölge eşleştirmesi doğrudan harita üzerinde gösterilir. Pattern sırası:
 * rule-first(1) → discovery(2) → rule-first(3) → misconception(4) →
 * rule-first(5) → discovery(6) → rule-first(7) → misconception(8) →
 * worked-question(9).
 */
export const cog13DogalAfetlerCevreLesson: LessonContent = {
  hero: {
    title: "Türkiye'de Doğal Afetler ve Çevre Sorunları",
    oneLiner: "Haritaya bak: her afet kendi doğal koşuluyla bir bölgeye sabittir — deprem fayda, heyelan Karadeniz'de, çığ Doğu Anadolu'da.",
    importance: "Düşük",
  },
  overviewDiagram: AfetlerCevreOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Deprem: En Yıkıcı Afet",
      pattern: "rule-first",
      rule: "DEPREM Türkiye'nin en yıkıcı doğal afetidir; ülke Alp-Himalaya deprem kuşağında, başlıca KUZEY ANADOLU (KAF) ve DOĞU ANADOLU (DAF) fay hatları üzerindedir; afet yönetiminden AFAD sorumludur.",
      why: [
        "Yapı denetimi ve deprem yönetmeliği en temel önlemlerdir.",
        "Toplumsal bilinçlendirme can kaybını azaltır.",
      ],
      diagram: DepremMapDiagram(),
      diagramCaption: "KAF + DAF fay hatları → en yıkıcı afet.",
      badges: ["temel-kural"],
      example: {
        prompt: "Türkiye'de afetlerin yönetiminden sorumlu kurum hangisidir?",
        solutionLines: ["Bu kurumun adı afet ve acil durumla ilgilidir."],
        answer: "AFAD (Afet ve Acil Durum Yönetimi Başkanlığı).",
      },
      miniConclusion: "Deprem fay hatları boyunca en yıkıcı afettir. Şimdi heyelanın neden Karadeniz'de yoğunlaştığına bakalım.",
      miniChallenge: {
        question: "Depreme karşı temel önlemlerden biri nedir?",
        answer: "Yapı denetimi/deprem yönetmeliğine uygun inşaat.",
      },
    },
    {
      step: 2,
      title: "Keşif: Heyelan Neden Karadeniz'de Yoğunlaşır?",
      pattern: "discovery",
      bridge: "Karadeniz'de üç koşul aynı anda var — bu koşullar bir araya gelince ne olur?",
      rule: "HEYELAN, eğim + bol yağış + killi (uygun) zeminin BİR ARADA bulunduğu yerlerde oluşur; bu üç koşul Karadeniz'de bulunduğu için heyelan en çok bu bölgede görülür.",
      why: [
        "Tek başına eğim ya da tek başına yağış heyelan için yeterli değildir.",
        "Üç koşulun aynı anda bulunması Karadeniz'i heyelan riski açısından öne çıkarır.",
      ],
      diagram: HeyelanDiscoveryDiagram(),
      diagramCaption: "Eğim + yağış + killi zemin (bir arada) → heyelan.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Heyelanın oluşması için gerekli üç koşul nedir?",
        solutionLines: ["Bu koşulların hepsi aynı anda bulunmalıdır."],
        answer: "Eğim (dik arazi), bol yağış ve uygun (killi/geçirimsiz) zemin.",
      },
      miniConclusion: "Üç koşul bir arada olmalı. Şimdi çığ ve sel/taşkın afetlerine bakalım.",
      miniChallenge: {
        question: "Heyelan en çok hangi bölgede görülür?",
        answer: "Karadeniz Bölgesi.",
      },
    },
    {
      step: 3,
      title: "Çığ ve Sel/Taşkın",
      pattern: "rule-first",
      bridge: "Haritada bu iki farklı afetin koşuluna bak — biri kar, diğeri su kaynaklı.",
      rule: "ÇIĞ, karla kaplı DİK yamaçlarda (özellikle Doğu Anadolu) oluşur; SEL/TAŞKIN ise aşırı yağış ve akarsu taşmasıyla düz/vadi tabanı yerleşimlerinde görülür.",
      why: [
        "Çığ kar kütlesinin kaymasıdır, dik yamaç ve kar birikimi gerektirir.",
        "Sel/taşkın su kaynaklıdır, akarsu yatağına yakın yerleşimleri etkiler.",
      ],
      diagram: CigSelMapDiagram(),
      diagramCaption: "Çığ (Doğu Anadolu, kar+dik yamaç) vs sel/taşkın (vadi tabanı).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Çığ afeti en çok hangi bölgede görülür?",
        solutionLines: ["Bu bölgede kar örtüsü ve dik yamaçlar bulunur."],
        answer: "Doğu Anadolu Bölgesi.",
      },
      miniConclusion: "Çığ kar, sel su kaynaklıdır. Şimdi heyelan ile çığın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Sel/taşkının temel nedeni nedir?",
        answer: "Aşırı yağış ve akarsuların taşması.",
      },
    },
    {
      step: 4,
      title: "Heyelan vs Çığ",
      pattern: "misconception",
      bridge: "İkisi de bir kütlenin kayması — aynı afet mi?",
      rule: "HEYELAN toprak/kaya kütlesinin eğim+YAĞIŞ+zemin koşuluyla (Karadeniz) kaymasıdır; ÇIĞ ise KAR kütlesinin dik yamaçta (Doğu Anadolu) kaymasıdır — ikisi FARKLI afet ve FARKLI bölgeye aittir.",
      why: [
        "Heyelanın malzemesi toprak/kaya, çığın malzemesi kardır.",
        "Bu yüzden bölgeleri ve mevsimsel koşulları farklıdır.",
      ],
      diagram: HeyelanVsCigTrapDiagram(),
      diagramCaption: "Heyelan (toprak, Karadeniz) vs çığ (kar, Doğu Anadolu).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Heyelan ve çığ aynı afettir, ikisi de dağlık bölgelerde aynı koşullarda oluşur.\"",
        whyWrong: "Heyelan ve çığ ikisi de bir KÜTLE HAREKETİ olsa da farklı afetlerdir. HEYELAN toprak/kaya kütlesinin eğim+bol yağış+killi zemin koşuluyla (en çok Karadeniz) kaymasıdır. ÇIĞ ise KAR kütlesinin dik yamaçta (en çok Doğu Anadolu) kaymasıdır. Malzemeleri ve bölgeleri farklıdır.",
      },
      example: {
        prompt: "Heyelan ile çığ arasındaki temel fark nedir?",
        solutionLines: ["Bu fark kayan kütlenin türüyle ilgilidir."],
        answer: "Heyelanda toprak/kaya, çığda kar kütlesi kayar.",
      },
      miniConclusion: "Malzeme ve bölge ikisini ayırır. Şimdi çevre sorunlarına bakalım.",
      miniChallenge: {
        question: "Çığın oluşması için hangi malzeme gereklidir?",
        answer: "Kar örtüsü.",
      },
    },
    {
      step: 5,
      title: "Çevre Sorunları",
      pattern: "rule-first",
      rule: "Başlıca çevre sorunları HAVA kirliliği (fosil yakıt, sanayi, trafik), SU kirliliği (atık), TOPRAK kirliliği (yanlış tarım), KÜRESEL ISINMA (sera gazları) ve ORMANSIZLAŞMADIR (yangın, kaçak kesim).",
      why: [
        "Bu sorunların ortak noktası insan faaliyetiyle ortaya çıkmalarıdır.",
        "Önlemler geri dönüşüm, arıtma, ağaçlandırma ve koruma alanlarıdır.",
      ],
      diagram: CevreSorunlariDiagram(),
      diagramCaption: "Hava, su, toprak kirliliği; küresel ısınma; ormansızlaşma.",
      badges: ["temel-kural"],
      example: {
        prompt: "Hava kirliliğinin başlıca nedenleri nelerdir?",
        solutionLines: ["Bu nedenler yanma süreciyle ilgilidir."],
        answer: "Fosil yakıt kullanımı, sanayi ve trafik.",
      },
      miniConclusion: "Çevre sorunları insan kaynaklıdır. Şimdi küresel ısınmanın zincirleme etkisine bakalım.",
      miniChallenge: {
        question: "Erozyona karşı alınan bir önlem nedir?",
        answer: "Ağaçlandırma (geri dönüşüm, arıtma, koruma alanı da doğru).",
      },
    },
    {
      step: 6,
      title: "Keşif: Küresel Isınma Nasıl Bir Zincir Etkisi Yaratır?",
      pattern: "discovery",
      bridge: "Sera gazları atmosferde birikince iklimde ne değişir?",
      rule: "SERA GAZLARININ atmosferde birikmesi KÜRESEL ISINMAYA yol açar; bu da KURAKLIK ve DÜZENSİZ YAĞIŞ gibi iklimsel sonuçlar doğurur.",
      why: [
        "Küresel ısınma yalnızca sıcaklık artışı değil, yağış düzenini de bozar.",
        "Bu zincir dolaylı olarak tarımı ve su kaynaklarını da etkiler.",
      ],
      diagram: KureselIsinmaDiscoveryDiagram(),
      diagramCaption: "Sera gazı → küresel ısınma → kuraklık + düzensiz yağış.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Küresel ısınmanın temel nedeni ve başlıca sonucu nedir?",
        solutionLines: ["Neden atmosferdeki gaz birikimiyle ilgilidir."],
        answer: "Nedeni sera gazlarıdır; sonucu kuraklık ve düzensiz yağıştır.",
      },
      miniConclusion: "Sera gazı zincirleme iklim etkisi yaratır. Şimdi tüm afet-bölge eşleştirmesini haritada görelim.",
      miniChallenge: {
        question: "Küresel ısınmanın temel nedeni nedir?",
        answer: "Sera gazları.",
      },
    },
    {
      step: 7,
      title: "Afet-Bölge Eşleştirmesi",
      pattern: "rule-first",
      bridge: "Haritadaki üç afeti ve bölgesini tekrar birlikte görelim.",
      rule: "Afet-bölge eşleştirmesi SABİTTİR: DEPREM fay hatları boyunca, HEYELAN en çok Karadeniz'de, ÇIĞ en çok Doğu Anadolu'da görülür; yönetimden AFAD sorumludur.",
      why: [
        "Her afetin oluşum koşulu belirli bir coğrafyaya bağlıdır.",
        "Bu eşleştirme haritada tek bakışta okunur.",
      ],
      diagram: AfetBolgeEslesmeMapDiagram(),
      diagramCaption: "Deprem (fay hatları), heyelan (Karadeniz), çığ (Doğu Anadolu).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Heyelan ve çığ afetlerini bölgeleriyle eşleştir.",
        solutionLines: ["Her ikisi de farklı bir doğal koşula bağlıdır."],
        answer: "Heyelan: Karadeniz; çığ: Doğu Anadolu.",
      },
      miniConclusion: "Her afet kendi bölgesine sabittir. Şimdi doğal afet ile çevre sorununu ayıralım.",
      miniChallenge: {
        question: "Deprem hangi hatlar boyunca yoğunlaşır?",
        answer: "Fay hatları boyunca (KAF-DAF).",
      },
    },
    {
      step: 8,
      title: "Doğal Afet vs Çevre Sorunu",
      pattern: "misconception",
      bridge: "Deprem ile hava kirliliği aynı kategoriye mi girer?",
      rule: "DOĞAL AFETLER (deprem, çığ, heyelan) insan etkisi olmadan da DOĞA kaynaklı oluşabilirken; ÇEVRE SORUNLARI (hava kirliliği, küresel ısınma) İNSAN faaliyetiyle ortaya çıkar veya artar — ikisi FARKLI kategoridir.",
      why: [
        "Deprem insan olmasa da olur; hava kirliliği insan faaliyetinin sonucudur.",
        "Bu ayrım 'afet mi sorun mu' sorularında test edilir.",
      ],
      diagram: DogalAfetVsCevreSorunuTrapDiagram(),
      diagramCaption: "Doğal afet (doğa kaynaklı) vs çevre sorunu (insan kaynaklı).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Deprem ve hava kirliliği aynı kategoridedir, ikisi de insan faaliyetinin sonucudur.\"",
        whyWrong: "DEPREM bir DOĞAL AFETTİR; insan faaliyeti olmasa da yer kabuğu hareketleriyle oluşur. HAVA KİRLİLİĞİ ise bir ÇEVRE SORUNUDUR; fosil yakıt, sanayi ve trafik gibi İNSAN faaliyetleriyle ortaya çıkar ve artar. Kaynakları temelden farklıdır.",
      },
      example: {
        prompt: "Küresel ısınma doğal afet midir, çevre sorunu mudur?",
        solutionLines: ["Bu olgu insan faaliyetiyle ortaya çıkar."],
        answer: "Çevre sorunudur.",
      },
      miniConclusion: "Doğal afet doğa kaynaklı, çevre sorunu insan kaynaklıdır. Şimdi tüm afet ve çevre bilgisini haritada test edelim.",
      miniChallenge: {
        question: "Çığ doğal afet midir, çevre sorunu mudur?",
        answer: "Doğal afettir.",
      },
    },
    {
      step: 9,
      title: "Genel Afet-Çevre Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki afetleri bölgeleriyle ve doğal/çevre kategorisiyle eşleştirebilir misin?",
      rule: "Afet-bölge eşleştirmesi (deprem-fay hattı, heyelan-Karadeniz, çığ-Doğu Anadolu) ile doğal afet/çevre sorunu ayrımı BİRLİKTE değerlendirilir.",
      why: [
        "Her afetin hem bir bölgesi hem bir kategorisi (doğal/insan kaynaklı) vardır.",
        "Bu konu güncel afet/çevre olaylarıyla da ilişkilendirilebilir.",
      ],
      diagram: FinalAfetlerCevreWorkedMapDiagram(),
      diagramCaption: "Deprem, heyelan, çığ haritada bölgeleriyle bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Heyelan, çığ ve deprem afetlerini oluşum koşullarıyla eşleştir.",
        solutionLines: ["Her afetin ayrı bir doğal koşulu vardır."],
        answer: "Heyelan: eğim+yağış+zemin (Karadeniz); çığ: kar+dik yamaç (Doğu Anadolu); deprem: fay hatları.",
      },
      miniConclusion: "Türkiye'de Doğal Afetler ve Çevre Sorunları konusunu tamamladın! Haritadaki her afetin kendi doğal koşuluna bağlı bir bölgesi olduğunu ve çevre sorunlarının insan kaynaklı olduğunu gördün. Coğrafya serisini tamamladın!",
      miniChallenge: {
        question: "Deprem doğal afet midir, çevre sorunu mudur?",
        answer: "Doğal afettir.",
      },
    },
  ],
  finalSummary: [
    "Deprem Türkiye'nin en yıkıcı doğal afetidir; Alp-Himalaya deprem kuşağında, KAF ve DAF fay hatları üzerindedir; afet yönetiminden AFAD sorumludur.",
    "Heyelan eğim+bol yağış+killi zeminin bir arada bulunduğu Karadeniz'de; çığ kar örtülü dik yamaçların bulunduğu Doğu Anadolu'da en sık görülür.",
    "Sel/taşkın aşırı yağış ve akarsu taşmasıyla vadi tabanı yerleşimlerinde; erozyon toprağın yavaş aşınmasıyla oluşur.",
    "Çevre sorunları (hava/su/toprak kirliliği, küresel ısınma, ormansızlaşma) insan faaliyetiyle ortaya çıkar; önlemler geri dönüşüm, arıtma, ağaçlandırma ve koruma alanlarıdır.",
    "Doğal afetler (deprem, heyelan, çığ) doğa kaynaklıdır; çevre sorunları (kirlilik, küresel ısınma) insan kaynaklıdır — bu iki kategori karıştırılmamalıdır.",
  ],
};
