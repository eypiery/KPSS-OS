import {
  DenizKisTurizmiMapDiagram,
  DisTicaretAcigiDiscoveryDiagram,
  DogalVsKulturelTurizmTrapDiagram,
  EngebeDiscoveryDiagram,
  FinalTurizmWorkedMapDiagram,
  IhracatVsIthalatDiagram,
  KaraVsDenizYoluTrapDiagram,
  KulturTurizmiMapDiagram,
  UlasimTicaretTurizmOverviewMapDiagram,
  UlasimTurleriDiagram,
} from "../diagrams/cog-11-ulasim-ticaret-turizm-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-11-ulasim-ticaret-turizm.md'den elle türetildi (bilgi kaybı yok).
 * Premium Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir:
 * turizm değeri-yer eşleştirmesi doğrudan harita üzerinde gösterilir.
 * Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * misconception(4) → rule-first(5) → discovery(6) → rule-first(7) →
 * misconception(8) → worked-question(9).
 */
export const cog11UlasimTicaretTurizmLesson: LessonContent = {
  hero: {
    title: "Türkiye'de Ulaşım, Ticaret ve Turizm",
    oneLiner: "Haritaya bak: her turizm değeri kendi coğrafi koşuluyla eşleşir — deniz kıyıda, kayak dağda, antik kent tarihte.",
    importance: "Orta",
  },
  overviewDiagram: UlasimTicaretTurizmOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Ulaşım Türleri",
      pattern: "rule-first",
      rule: "KARA yolu en yaygın ve ESNEK; DEMİR yolu ağır yükte ucuz ama esnek değil; DENİZ yolu en UCUZ ve dış ticarette önemli; HAVA yolu en HIZLI ama en pahalıdır.",
      why: [
        "Her ulaşım türünün maliyet-hız dengesi farklıdır.",
        "Bu yüzden kargo türüne göre farklı yol tercih edilir.",
      ],
      diagram: UlasimTurleriDiagram(),
      diagramCaption: "Kara (yaygın), demir (ucuz-ağır yük), deniz (en ucuz), hava (en hızlı).",
      badges: ["temel-kural"],
      example: {
        prompt: "Dış ticarette en ucuz ulaşım türü hangisidir?",
        solutionLines: ["Bu tür liman ve kıyı gerektirir."],
        answer: "Deniz yolu.",
      },
      miniConclusion: "Her ulaşım türünün kendine has avantajı vardır. Şimdi Türkiye'nin engebeli yapısının ulaşıma etkisine bakalım.",
      miniChallenge: {
        question: "Türkiye'de en yaygın ulaşım türü hangisidir?",
        answer: "Kara yolu.",
      },
    },
    {
      step: 2,
      title: "Keşif: Engebe Ulaşımı Nasıl Etkiler?",
      pattern: "discovery",
      bridge: "Dağlık bir arazide yol yapmak neden pahalı olur?",
      rule: "Türkiye'nin ENGEBELİ-DAĞLIK yapısı kara ve demir yolu maliyetini ARTIRIR; tünel ve viyadük gibi pahalı yapılar gerektirir.",
      why: [
        "Düz arazide yol yapımı çok daha ucuz ve hızlıdır.",
        "Genç-dağlık arazi bu maliyeti kaçınılmaz kılar.",
      ],
      diagram: EngebeDiscoveryDiagram(),
      diagramCaption: "Engebeli arazi → tünel/viyadük → maliyet artışı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin engebeli yapısının kara/demir yolu ulaşımına etkisi nedir?",
        solutionLines: ["Bu etki inşaat maliyetiyle ilgilidir."],
        answer: "Maliyeti artırır (tünel, viyadük gibi pahalı yapılar gerektirir).",
      },
      miniConclusion: "Engebe maliyeti artırır. Şimdi deniz ve kış turizminin haritadaki yerine bakalım.",
      miniChallenge: {
        question: "Ulaşımı etkileyen en önemli doğal faktör nedir?",
        answer: "Yer şekilleri (engebe).",
      },
    },
    {
      step: 3,
      title: "Deniz ve Kış Turizmi",
      pattern: "rule-first",
      bridge: "Haritada kıyı ile dağ noktalarına bak — ikisi de turizm ama tamamen farklı mevsimde.",
      rule: "DENİZ turizmi yazın Akdeniz-Ege kıyılarında; KIŞ turizmi ise Uludağ, Palandöken ve Erciyes gibi yüksek dağlarda yapılır.",
      why: [
        "Deniz turizmi sıcak-güneşli yaz mevsimine bağlıdır.",
        "Kış turizmi kar örtüsü ve yükseklik gerektirir.",
      ],
      diagram: DenizKisTurizmiMapDiagram(),
      diagramCaption: "Akdeniz-Ege kıyısı (deniz, yaz) vs Uludağ/Palandöken/Erciyes (kış).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Kış turizmi merkezlerine Türkiye'den örnek ver.",
        solutionLines: ["Bu merkezler yüksek dağlarda yer alır."],
        answer: "Uludağ, Palandöken veya Erciyes.",
      },
      miniConclusion: "Deniz yazın kıyıda, kış turizmi dağda yapılır. Şimdi kara yolu ile deniz yolunun nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Deniz turizmi hangi kıyılarda yoğunlaşır?",
        answer: "Akdeniz ve Ege kıyılarında.",
      },
    },
    {
      step: 4,
      title: "Kara Yolu vs Deniz Yolu",
      pattern: "misconception",
      bridge: "İkisi de yaygın ulaşım aracı — aynı avantaja mı sahip?",
      rule: "KARA yolu en YAYGIN ve ESNEK ulaşım türüdür (her noktaya ulaşır); DENİZ yolu ise en UCUZ türdür ama LİMAN/kıyı gerektirdiği için esnek değildir.",
      why: [
        "Kara yolu her yere erişebilir ama deniz yolu kadar ucuz değildir.",
        "Deniz yolu ucuzdur ama yalnızca kıyı noktaları arasında çalışır.",
      ],
      diagram: KaraVsDenizYoluTrapDiagram(),
      diagramCaption: "Kara yolu (esnek, yaygın) vs deniz yolu (ucuz, liman gerekir).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Kara yolu hem en yaygın hem de en ucuz ulaşım türüdür.\"",
        whyWrong: "Kara yolu en YAYGIN ve ESNEK türdür ama en UCUZ tür DENİZ YOLUDUR. Deniz yolu özellikle dış ticarette maliyet avantajı sağlar; ancak liman ve kıyıya bağımlı olduğu için kara yolu kadar esnek değildir. 'Yaygın' ile 'ucuz' farklı özelliklerdir.",
      },
      example: {
        prompt: "Kara yolunun temel avantajı nedir?",
        solutionLines: ["Bu avantaj her noktaya ulaşabilmesiyle ilgilidir."],
        answer: "Yaygın ve esnek olması.",
      },
      miniConclusion: "Yaygınlık ve ucuzluk farklı avantajlardır. Şimdi kültür turizminin merkezlerine bakalım.",
      miniChallenge: {
        question: "Deniz yolunun kurulabilmesi için ne gereklidir?",
        answer: "Liman/kıyı.",
      },
    },
    {
      step: 5,
      title: "Kültür Turizmi",
      pattern: "rule-first",
      bridge: "Haritadaki bu üç noktaya bak — hepsi tarihî-kültürel bir değer taşıyor.",
      rule: "KÜLTÜR (tarihî-kültürel) turizmi Kapadokya, Efes, Pamukkale ve İstanbul gibi antik kent ve tarihî doku zengini yerlerde yoğunlaşır.",
      why: [
        "Bu değerler doğal değil, tarihî-kültürel mirasa dayanır.",
        "Deniz-güneş-kum turizminden farklı bir turist kitlesini çeker.",
      ],
      diagram: KulturTurizmiMapDiagram(),
      diagramCaption: "Kapadokya, Efes, Pamukkale, İstanbul → kültür turizmi.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Kapadokya, Efes ve Pamukkale hangi turizm türünün değerleridir?",
        solutionLines: ["Bu değerler tarihî-kültürel mirasa dayanır."],
        answer: "Kültür (tarihî-kültürel) turizmi.",
      },
      miniConclusion: "Kültür turizmi tarihî mirasa dayanır. Şimdi dış ticaret açığının nedenine bakalım.",
      miniChallenge: {
        question: "İstanbul hangi turizm türü için önemlidir?",
        answer: "Kültür (tarihî-kültürel) turizmi.",
      },
    },
    {
      step: 6,
      title: "Keşif: Dış Ticaret Açığı Neden Oluşur?",
      pattern: "discovery",
      bridge: "Türkiye enerjide dışa bağımlıysa, bu ticaret dengesini nasıl etkiler?",
      rule: "Türkiye'nin YÜKSEK petrol-doğal gaz İTHALATI, İHRACATTAN fazla olduğu için DIŞ TİCARET AÇIĞI oluşur; enerji bu açığın en etkili kalemidir.",
      why: [
        "İthalat ihracattan fazla olunca ödemeler dengesi olumsuz etkilenir.",
        "Enerji ithalatı Türkiye'nin toplam ithalatının büyük bir bölümünü oluşturur.",
      ],
      diagram: DisTicaretAcigiDiscoveryDiagram(),
      diagramCaption: "Enerji ithalatı yüksek → ithalat>ihracat → dış ticaret açığı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin dış ticaret açığında en etkili ithalat kalemi nedir?",
        solutionLines: ["Bu kalem enerji ile ilgilidir."],
        answer: "Enerji (petrol ve doğal gaz).",
      },
      miniConclusion: "Enerji ithalatı açığın başrolündedir. Şimdi ihracat ile ithalat kalemlerini netleştirelim.",
      miniChallenge: {
        question: "Dış ticaret açığı ne demektir?",
        answer: "İthalatın ihracattan fazla olması.",
      },
    },
    {
      step: 7,
      title: "İhracat vs İthalat Kalemleri",
      pattern: "rule-first",
      rule: "Türkiye'nin başlıca İHRACAT (satış) kalemleri tekstil, otomotiv, gıda ve tarım ürünleridir; İTHALAT (alış) kalemleri ise petrol, doğal gaz, makine ve ileri teknoloji ürünleridir.",
      why: [
        "İhracat genelde üretim gücünün göstergesidir.",
        "İthalat ise Türkiye'nin kaynak/teknoloji ihtiyacını yansıtır.",
      ],
      diagram: IhracatVsIthalatDiagram(),
      diagramCaption: "İhracat (tekstil, otomotiv, tarım) vs ithalat (petrol, doğal gaz, teknoloji).",
      badges: ["temel-kural"],
      example: {
        prompt: "Türkiye'nin başlıca ihracat kalemlerine örnek ver.",
        solutionLines: ["Bu kalemler üretim gücünü yansıtır."],
        answer: "Tekstil, otomotiv, tarım ürünleri (gıda da doğru).",
      },
      miniConclusion: "İhracat üretimi, ithalat ihtiyacı gösterir. Şimdi doğal ve kültürel turizm değerlerini ayıralım.",
      miniChallenge: {
        question: "Türkiye'nin başlıca ithalat kalemlerine örnek ver.",
        answer: "Petrol, doğal gaz (makine, teknoloji de doğru).",
      },
    },
    {
      step: 8,
      title: "Doğal Turizm Değeri vs Kültürel Turizm Değeri",
      pattern: "misconception",
      bridge: "Pamukkale ile Antalya kıyısı aynı turizm kategorisine mi girer?",
      rule: "DOĞAL turizm değerleri (deniz-güneş-kum, termal kaynaklar) doğa kaynaklıdır; KÜLTÜREL turizm değerleri (antik kentler, Kapadokya, İstanbul) tarihî mirasa dayanır — ikisi FARKLI kategoridir.",
      why: [
        "Doğal değerler iklim/coğrafyaya, kültürel değerler tarihe bağlıdır.",
        "Bir yer (örneğin Pamukkale) her iki türü de aynı anda barındırabilir.",
      ],
      diagram: DogalVsKulturelTurizmTrapDiagram(),
      diagramCaption: "Doğal (deniz, termal) vs kültürel (antik kent, tarihî doku).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Türkiye'deki tüm turizm değerleri aynı kategoriye, doğal turizme girer.\"",
        whyWrong: "Turizm değerleri tek kategoride değildir. DOĞAL değerler (Akdeniz-Ege kıyısı, termal kaynaklar) doğa kaynaklıyken, KÜLTÜREL değerler (Kapadokya, Efes, Pamukkale'nin travertenleri dışındaki tarihî dokusu, İstanbul) tarihî-kültürel mirasa dayanır. İkisi ayrı turizm türü kategorisidir.",
      },
      example: {
        prompt: "Termal (kaplıca) turizmi hangi kategoriye girer?",
        solutionLines: ["Bu turizm türü doğa kaynaklıdır."],
        answer: "Doğal turizm değeri.",
      },
      miniConclusion: "Doğal ve kültürel değerler farklı kategorilerdir. Şimdi tüm turizm bilgisini haritada test edelim.",
      miniChallenge: {
        question: "Kapadokya hangi kategoriye girer?",
        answer: "Kültürel (tarihî-kültürel) turizm değeri.",
      },
    },
    {
      step: 9,
      title: "Genel Turizm Değeri-Yer Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki turizm değerlerini türleriyle eşleştirebilir misin?",
      rule: "Turizm değeri-yer eşleştirmesi (deniz→Akdeniz/Ege, kültür→Kapadokya/Efes, kış→Uludağ/Palandöken) KPSS'nin düzenli sorduğu klasik eşleştirmedir.",
      why: [
        "Her turizm türü kendi coğrafi/tarihî koşuluna bağlıdır.",
        "Türkiye'nin turizm çeşitliliği bu eşleştirmeyi zenginleştirir.",
      ],
      diagram: FinalTurizmWorkedMapDiagram(),
      diagramCaption: "Deniz (kıyı), kültür (Kapadokya), kış (Palandöken) haritada bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Deniz, kültür ve kış turizmini birer örnek yerle eşleştir.",
        solutionLines: ["Her tür farklı bir coğrafi koşula bağlıdır."],
        answer: "Deniz: Akdeniz/Ege kıyısı; kültür: Kapadokya; kış: Uludağ/Palandöken/Erciyes.",
      },
      miniConclusion: "Türkiye'de Ulaşım, Ticaret ve Turizm konusunu tamamladın! Haritadaki her turizm değerinin kendi coğrafi koşuluna bağlı olduğunu gördün.",
      miniChallenge: {
        question: "Türkiye turizminin en önemli sorunu nedir?",
        answer: "Yaz-deniz turizmi ağırlıklı olması nedeniyle mevsimlik yoğunlaşma.",
      },
    },
  ],
  finalSummary: [
    "Ulaşım türleri farklı avantajlara sahiptir: kara yolu yaygın-esnek, demir yolu ucuz-ağır yük, deniz yolu en ucuz-dış ticaret, hava yolu en hızlı-en pahalı; Türkiye'nin engebeli yapısı kara/demir yolu maliyetini artırır.",
    "Dış ticaret ihracat (tekstil, otomotiv, tarım) ve ithalattan (petrol, doğal gaz, teknoloji) oluşur; enerji ithalatının yüksekliği Türkiye'nin dış ticaret açığının başlıca nedenidir.",
    "Deniz turizmi yazın Akdeniz-Ege kıyısında, kış turizmi Uludağ-Palandöken-Erciyes'te, kültür turizmi Kapadokya-Efes-Pamukkale-İstanbul'da yoğunlaşır.",
    "Doğal turizm değerleri (deniz, termal) doğa kaynaklı, kültürel turizm değerleri (antik kent, tarihî doku) tarihî mirasa dayanır — farklı kategorilerdir.",
    "Turizm döviz girdisi, istihdam ve tanıtım sağlar; Türkiye turizminin yaz-deniz ağırlıklı olması mevsimlik yoğunlaşma sorunu yaratır, bu yüzden çeşitlendirme hedeflenir.",
  ],
};
