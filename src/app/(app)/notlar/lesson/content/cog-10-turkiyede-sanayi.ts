import {
  DemirCelikDiscoveryDiagram,
  FinalSanayiWorkedMapDiagram,
  HammaddeVsPazarTrapDiagram,
  MarmaraSanayiDiscoveryDiagram,
  PetrokimyaGidaMapDiagram,
  SanayiFaktorleriDiagram,
  SanayiGelisimiDiagram,
  SanayiKoluVsBolgeTrapDiagram,
  SanayiOverviewMapDiagram,
  TekstilOtomotivMapDiagram,
} from "../diagrams/cog-10-turkiyede-sanayi-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-10-turkiyede-sanayi.md'den elle türetildi (bilgi kaybı yok). Premium
 * Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: sanayi
 * kolu-merkez eşleştirmesi doğrudan harita üzerinde gösterilir. Pattern
 * sırası: rule-first(1) → discovery(2) → rule-first(3) → misconception(4)
 * → rule-first(5) → discovery(6) → rule-first(7) → misconception(8) →
 * worked-question(9).
 */
export const cog10TurkiyedeSanayiLesson: LessonContent = {
  hero: {
    title: "Türkiye'de Sanayi",
    oneLiner: "Haritaya bak: her sanayi kolu ya ham maddesine ya da pazarına yakın kendi merkezinde yoğunlaşır.",
    importance: "Orta",
  },
  overviewDiagram: SanayiOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Sanayiyi Etkileyen Faktörler",
      pattern: "rule-first",
      rule: "Sanayinin kuruluş yerini HAM MADDE, enerji, sermaye, iş gücü, PAZAR, ulaşım ve devlet teşvikleri belirler; ağır sanayi/gıda ham maddeye, tüketim sanayisi pazara yakın kurulur.",
      why: [
        "Ham maddeye yakınlık taşıma maliyetini düşürür.",
        "Pazara yakınlık ürünün hızlı ulaşmasını sağlar.",
      ],
      diagram: SanayiFaktorleriDiagram(),
      diagramCaption: "Ham maddeye yakın (ağır sanayi) vs pazara yakın (tüketim).",
      badges: ["temel-kural"],
      example: {
        prompt: "Ham maddeye yakın kurulan sanayilere örnek nedir?",
        solutionLines: ["Bu sanayiler ağır ve taşıması maliyetli malzeme kullanır."],
        answer: "Ağır sanayi (demir-çelik) ve gıda sanayisi.",
      },
      miniConclusion: "Kuruluş yeri ham madde veya pazara göre belirlenir. Şimdi demir-çelik sanayisinin neden Karabük-Ereğli'de olduğuna bakalım.",
      miniChallenge: {
        question: "Tüketim sanayisi neden pazara yakın kurulur?",
        answer: "Ürünün hızlı ve ekonomik biçimde tüketiciye ulaşması için.",
      },
    },
    {
      step: 2,
      title: "Keşif: Demir-Çelik Neden Karabük-Ereğli'de?",
      pattern: "discovery",
      bridge: "Haritada bu iki noktaya bak — ikisi de Karadeniz'e yakın, ama neden tam burada?",
      rule: "Türkiye'nin İLK demir-çelik sanayisi KARABÜK'te (1937, devletçilik dönemi) kurulmuştur; EREĞLİ ise Zonguldak'ın TAŞ KÖMÜRÜNE yakınlığı sayesinde demir-çelik merkezi olmuştur.",
      why: [
        "Demir-çelik üretimi yüksek miktarda kömür (enerji) gerektirir.",
        "Kömürü taşımak yerine tesisi kömüre yakın kurmak daha ekonomiktir.",
      ],
      diagram: DemirCelikDiscoveryDiagram(),
      diagramCaption: "Karabük (ilk demir-çelik) + Ereğli (taş kömürüne yakın).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin ilk demir-çelik sanayisi hangi ilde kurulmuştur?",
        solutionLines: ["Bu il devletçilik döneminde sanayileşmenin sembolüdür."],
        answer: "Karabük.",
      },
      miniConclusion: "Demir-çelik enerji kaynağına yakın kurulur. Şimdi tekstil ve otomotivin merkezlerine bakalım.",
      miniChallenge: {
        question: "Ereğli demir-çelik sanayisi hangi kaynağa yakınlığından güç alır?",
        answer: "Zonguldak taş kömürüne yakınlığından.",
      },
    },
    {
      step: 3,
      title: "Tekstil ve Otomotiv Merkezleri",
      pattern: "rule-first",
      bridge: "Haritada Marmara ve çevresindeki noktalara bak — bu iki sanayi kolu neden burada yoğunlaşmış?",
      rule: "TEKSTİL sanayisi İstanbul, Bursa, Denizli, Gaziantep ve Adana'da; OTOMOTİV sanayisi ise Bursa, Kocaeli ve Sakarya'da (Marmara) yoğunlaşmıştır.",
      why: [
        "Tekstil hem pamuğa hem büyük pazara yakın illerde gelişir.",
        "Otomotiv sermaye, iş gücü ve ulaşım altyapısı güçlü olan Marmara'da yoğunlaşır.",
      ],
      diagram: TekstilOtomotivMapDiagram(),
      diagramCaption: "Tekstil (İstanbul, Bursa, Denizli, Gaziantep) + otomotiv (Bursa, Kocaeli, Sakarya).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Otomotiv sanayisi Türkiye'de hangi bölgede yoğunlaşmıştır?",
        solutionLines: ["Bu bölge sermaye, iş gücü ve ulaşım avantajına sahiptir."],
        answer: "Marmara Bölgesi'nde (Bursa, Kocaeli, Sakarya).",
      },
      miniConclusion: "Tekstil ve otomotiv Marmara çevresinde yoğunlaşır. Şimdi ham maddeye yakın ile pazara yakın sanayinin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Tekstil sanayisinin merkezlerinden ikisini say.",
        answer: "İstanbul ve Bursa (Denizli, Gaziantep, Adana da doğru).",
      },
    },
    {
      step: 4,
      title: "Ham Maddeye Yakın vs Pazara Yakın Sanayi",
      pattern: "misconception",
      bridge: "Her sanayi kolu aynı mantıkla mı yer seçer?",
      rule: "AĞIR SANAYİ (demir-çelik) ve GIDA sanayisi HAM MADDEYE yakın kurulur; TÜKETİM sanayisi (tekstil, otomotiv gibi ürünlerin bir kısmı) ise PAZARA yakın kurulur.",
      why: [
        "Ham madde ağır/taşınması pahalıysa kaynağa yakın kurulur.",
        "Ürün doğrudan tüketiciye gidiyorsa pazara yakın kurulur.",
      ],
      diagram: HammaddeVsPazarTrapDiagram(),
      diagramCaption: "Ağır sanayi/gıda (ham madde) vs tüketim sanayisi (pazar).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bütün sanayi kolları aynı nedenle, yalnızca ham maddeye yakınlık için kurulur.\"",
        whyWrong: "Sanayi kuruluş yeri tek bir mantığa bağlı değildir. AĞIR SANAYİ (demir-çelik) ve GIDA sanayisi HAM MADDEYE yakın kurulurken, tüketime yönelik sanayiler PAZARA (büyük şehirlere, tüketim merkezlerine) yakın kurulur. İki farklı kuruluş mantığı vardır.",
      },
      example: {
        prompt: "Gıda sanayisi neden hemen her bölgeye yayılmıştır?",
        solutionLines: ["Bu sanayinin ham maddesi tarım ürünleridir."],
        answer: "Ham maddesinin (tarım ürünleri) her bölgede üretilmesi nedeniyle.",
      },
      miniConclusion: "Ham madde ve pazar iki farklı kuruluş mantığıdır. Şimdi Türkiye sanayisinin tarihsel gelişimine bakalım.",
      miniChallenge: {
        question: "Ağır sanayi genellikle neye yakın kurulur?",
        answer: "Ham maddeye (ve enerjiye).",
      },
    },
    {
      step: 5,
      title: "Sanayinin Gelişimi",
      pattern: "rule-first",
      bridge: "Cumhuriyetin ilk yıllarında sanayiyi kim kurdu — devlet mi, özel sektör mü?",
      rule: "Sanayi ilk yıllarda DEVLETÇİLİK ilkesiyle (1934 Birinci Beş Yıllık Sanayi Planı, KİT'ler, Karabük demir-çelik) gelişmiş; sonraki dönemde ÖZEL SEKTÖR ve teşviklerle büyümüştür.",
      why: [
        "Savaş sonrası sermaye yetersizliği devletin öncülük etmesini gerektirmiştir.",
        "Zamanla özel sektör güçlenerek sanayinin ana aktörü olmuştur.",
      ],
      diagram: SanayiGelisimiDiagram(),
      diagramCaption: "İlk yıllar (devletçilik) → sonraki dönem (özel sektör).",
      badges: ["temel-kural"],
      example: {
        prompt: "Cumhuriyetin ilk yıllarında sanayi hangi ilkeyle geliştirilmiştir?",
        solutionLines: ["Bu ilke devletin sanayiye öncülük etmesini içerir."],
        answer: "Devletçilik ilkesiyle (1934 Birinci Beş Yıllık Sanayi Planı).",
      },
      miniConclusion: "Devletçilikten özel sektöre geçiş yaşanmıştır. Şimdi Marmara'nın neden en gelişmiş sanayi bölgesi olduğuna bakalım.",
      miniChallenge: {
        question: "Devletçilik döneminde kurulan KİT'lere örnek ver.",
        answer: "Sümerbank veya Etibank.",
      },
    },
    {
      step: 6,
      title: "Keşif: Marmara Neden En Gelişmiş Sanayi Bölgesi?",
      pattern: "discovery",
      bridge: "Haritada Marmara'nın çevresindeki yoğunluğa bak — tek bir avantajı mı var?",
      rule: "MARMARA Bölgesi, sermaye, iş gücü, ulaşım ve pazar avantajlarını BİR ARADA taşıdığı için Türkiye'nin EN GELİŞMİŞ sanayi bölgesidir.",
      why: [
        "Bu dört avantajın aynı anda bulunması nadir bir durumdur.",
        "Bu yüzden Marmara 'sanayinin kalbi' olarak anılır.",
      ],
      diagram: MarmaraSanayiDiscoveryDiagram(),
      diagramCaption: "Sermaye+iş gücü+ulaşım+pazar → Marmara en gelişmiş sanayi bölgesi.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin en gelişmiş sanayi bölgesi hangisidir ve nedeni nedir?",
        solutionLines: ["Bu bölge dört avantajı birlikte taşır."],
        answer: "Marmara Bölgesi; sermaye, iş gücü, ulaşım ve pazar avantajları nedeniyle.",
      },
      miniConclusion: "Marmara dört avantajı bir arada taşır. Şimdi petrokimya ve gıda sanayisinin merkezlerine bakalım.",
      miniChallenge: {
        question: "Marmara'yı sanayi bölgesi olarak güçlü kılan dört avantajdan ikisini say.",
        answer: "Sermaye ve pazar (iş gücü, ulaşım da doğru).",
      },
    },
    {
      step: 7,
      title: "Petrokimya ve Gıda Sanayisi",
      pattern: "rule-first",
      bridge: "Haritada bu üç nokta petrokimya için işaretli — gıda sanayisi neden haritada tek bir noktada değil?",
      rule: "PETROKİMYA/rafineri tesisleri İzmit, İzmir ve Kırıkkale'de yoğunlaşır; GIDA sanayisi ise ham maddesi (tarım) her bölgede bulunduğu için TÜM BÖLGELERE yayılmıştır.",
      why: [
        "Petrokimya belirli işlem tesislerine bağlıdır, bu yüzden az sayıda merkezde yoğunlaşır.",
        "Gıda sanayisi tarımsal ham maddenin bulunduğu her yerde kurulabilir.",
      ],
      diagram: PetrokimyaGidaMapDiagram(),
      diagramCaption: "Petrokimya (İzmit, İzmir, Kırıkkale) vs gıda (her bölgeye yaygın).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Petrokimya/rafineri tesisleri Türkiye'de hangi illerde bulunur?",
        solutionLines: ["Bu iller arasında bir Marmara, bir Ege ve bir İç Anadolu ili vardır."],
        answer: "İzmit, İzmir ve Kırıkkale.",
      },
      miniConclusion: "Petrokimya az merkezde, gıda her yerde yaygındır. Şimdi sanayi kolu ile sanayi bölgesini ayıralım.",
      miniChallenge: {
        question: "Gıda sanayisi neden hemen her bölgeye yayılmıştır?",
        answer: "Ham maddesi (tarım ürünleri) her bölgede üretildiği için.",
      },
    },
    {
      step: 8,
      title: "Sanayi Kolu vs Sanayi Bölgesi",
      pattern: "misconception",
      bridge: "'Marmara bir sanayi kolu mudur?' sorusuna nasıl cevap verirsin?",
      rule: "SANAYİ KOLU bir ÜRÜN TÜRÜNÜ (tekstil, demir-çelik, otomotiv); SANAYİ BÖLGESİ ise bir COĞRAFİ ALANI (Marmara, Ege, Akdeniz) ifade eder — bu iki kavram FARKLI düzeydedir.",
      why: [
        "Bir bölgede birden çok sanayi kolu bir arada bulunabilir.",
        "Bu yüzden 'kol' ile 'bölge' birbirinin yerine kullanılamaz.",
      ],
      diagram: SanayiKoluVsBolgeTrapDiagram(),
      diagramCaption: "Sanayi kolu (ürün türü) vs sanayi bölgesi (coğrafi alan).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Marmara bir sanayi kolu adıdır, tıpkı tekstil ya da otomotiv gibi.\"",
        whyWrong: "MARMARA bir SANAYİ BÖLGESİDİR (coğrafi bir alan); TEKSTİL, OTOMOTİV, DEMİR-ÇELİK gibi kavramlar ise SANAYİ KOLUDUR (ürün türü). Marmara bölgesinde hem tekstil hem otomotiv hem de petrokimya kolu bir arada bulunur; bölge ile kol farklı sınıflandırma düzeyleridir.",
      },
      example: {
        prompt: "Otomotiv bir sanayi kolu mudur, sanayi bölgesi mi?",
        solutionLines: ["Bu kavram bir ürün türünü ifade eder."],
        answer: "Sanayi kolu.",
      },
      miniConclusion: "Kol ürünü, bölge coğrafi alanı ifade eder. Şimdi tüm sanayi bilgisini haritada test edelim.",
      miniChallenge: {
        question: "Ege bir sanayi kolu mudur, sanayi bölgesi mi?",
        answer: "Sanayi bölgesi.",
      },
    },
    {
      step: 9,
      title: "Genel Sanayi Kolu-Merkez Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki sanayi kollarını merkezleriyle eşleştirebilir misin?",
      rule: "Sanayi kolu-merkez eşleştirmesi (tekstil→Marmara, demir-çelik→Karabük/Ereğli, otomotiv→Bursa/Kocaeli, petrokimya→İzmit/Kırıkkale) KPSS'nin düzenli sorduğu klasik eşleştirmedir.",
      why: [
        "Her kolun merkezi ham madde veya pazar mantığıyla açıklanır.",
        "Bu eşleştirme haritada tek bakışta okunur.",
      ],
      diagram: FinalSanayiWorkedMapDiagram(),
      diagramCaption: "Tekstil/otomotiv (Marmara), demir-çelik (Karabük/Ereğli), petrokimya (Kırıkkale).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Demir-çelik ve otomotiv sanayilerini merkezleriyle eşleştir.",
        solutionLines: ["Her ikisi de farklı bir kuruluş mantığına sahiptir."],
        answer: "Demir-çelik: Karabük/Ereğli/İskenderun; otomotiv: Bursa/Kocaeli/Sakarya.",
      },
      miniConclusion: "Türkiye'de Sanayi konusunu tamamladın! Haritadaki her sanayi kolunun ham madde veya pazar mantığıyla kendi merkezinde yoğunlaştığını gördün.",
      miniChallenge: {
        question: "Türkiye'nin en gelişmiş sanayi bölgesi hangisidir?",
        answer: "Marmara Bölgesi.",
      },
    },
  ],
  finalSummary: [
    "Sanayinin kuruluş yerini ham madde, enerji, sermaye, iş gücü, pazar, ulaşım ve devlet teşvikleri belirler; ağır sanayi/gıda ham maddeye, tüketim sanayisi pazara yakın kurulur.",
    "Türkiye'nin ilk demir-çelik sanayisi Karabük'te (devletçilik dönemi) kurulmuş, Ereğli taş kömürüne yakınlığıyla demir-çelik merkezi olmuştur.",
    "Tekstil İstanbul-Bursa-Denizli-Gaziantep'te, otomotiv Bursa-Kocaeli-Sakarya'da (Marmara), petrokimya İzmit-İzmir-Kırıkkale'de yoğunlaşır.",
    "Sanayi ilk yıllarda devletçilik ilkesiyle (1934 Plan, KİT'ler), sonraki dönemde özel sektör ve teşviklerle gelişmiştir; Marmara sermaye-iş gücü-ulaşım-pazar avantajlarıyla en gelişmiş sanayi bölgesidir.",
    "Sanayi kolu (tekstil, otomotiv gibi ürün türü) ile sanayi bölgesi (Marmara, Ege gibi coğrafi alan) farklı kavramlardır; bir bölgede birden çok kol bulunabilir.",
  ],
};
