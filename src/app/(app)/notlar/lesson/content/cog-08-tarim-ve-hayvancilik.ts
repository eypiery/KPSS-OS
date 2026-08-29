import {
  AkdenizUrunleriMapDiagram,
  BuyukbasVsKucukbasTrapDiagram,
  CayFindikMapDiagram,
  FinalTarimWorkedMapDiagram,
  HayvancilikMapDiagram,
  MuzVsTuruncgillerTrapDiagram,
  PamukVsBugdayMapDiagram,
  SulamaDiscoveryDiagram,
  TarimFaktorleriDiagram,
  TarimOverviewMapDiagram,
} from "../diagrams/cog-08-tarim-ve-hayvancilik-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-08-tarim-ve-hayvancilik.md'den elle türetildi (bilgi kaybı yok).
 * Premium Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir:
 * ürün-bölge eşleştirmesi doğrudan harita üzerinde gösterilir. Pattern
 * sırası: rule-first(1) → discovery(2) → rule-first(3) → misconception(4)
 * → rule-first(5) → discovery(6) → rule-first(7) → misconception(8) →
 * worked-question(9).
 */
export const cog08TarimVeHayvancilikLesson: LessonContent = {
  hero: {
    title: "Türkiye'de Tarım ve Hayvancılık",
    oneLiner: "Haritaya bak: her ürünün iklim isteği kendi bölgesini gösterir — çay Rize'de, buğday İç Anadolu'da yetişir.",
    importance: "Yüksek",
  },
  overviewDiagram: TarimOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Tarımı Etkileyen Faktörler",
      pattern: "rule-first",
      rule: "Tarımı DOĞAL faktörler (iklim, toprak, su, eğim) ve BEŞERÎ faktörler (sulama, gübreleme, makineleşme, tohum ıslahı) birlikte etkiler; sulama/seracılık iklimin sınırlayıcı etkisini AŞABİLİR.",
      why: [
        "Sıcaklık ve yağış ürünün yetişip yetişemeyeceğini belirler.",
        "Modern yöntemler doğal koşulun etkisini azaltabilir.",
      ],
      diagram: TarimFaktorleriDiagram(),
      diagramCaption: "Doğal (iklim, toprak) + beşerî (sulama, makine) faktörler.",
      badges: ["temel-kural"],
      example: {
        prompt: "Tarımda doğal koşulların sınırlayıcı etkisi nasıl azaltılabilir?",
        solutionLines: ["Bu yöntem su eksikliğini gidermeye yöneliktir."],
        answer: "Sulama ve seracılık gibi modern yöntemlerle.",
      },
      miniConclusion: "Doğal + beşerî etkenler ürünü belirler. Şimdi Karadeniz'in iki farklı ürününe bakalım.",
      miniChallenge: {
        question: "Beşerî faktörlerden ikisini say.",
        answer: "Sulama ve makineleşme (gübre, tohum ıslahı da doğru).",
      },
    },
    {
      step: 2,
      title: "Keşif: Çay ve Fındık Aynı Kıyıda Neden Ayrışır?",
      pattern: "discovery",
      bridge: "İkisi de Karadeniz kıyısında ama haritada farklı noktalarda işaretli — neden?",
      rule: "ÇAY en bol yağış isteyen üründür ve DOĞU KARADENİZ'de (Rize ve çevresi) yetişir; FINDIK ise Karadeniz kıyılarında (Giresun, Ordu çevresi) yaygındır.",
      why: [
        "Çayın yağış ihtiyacı fındıktan daha fazladır.",
        "Bu yüzden en yağışlı nokta (Rize) çaya, diğer kıyı fındığa aittir.",
      ],
      diagram: CayFindikMapDiagram(),
      diagramCaption: "Rize → çay (en bol yağış). Giresun/Ordu → fındık.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Çay hangi iklim koşulunu ister ve nerede yetişir?",
        solutionLines: ["Bu ürün Karadeniz'in en yağışlı kesiminde yetişir."],
        answer: "Bol yağış ister; Doğu Karadeniz'de (Rize ve çevresi).",
      },
      miniConclusion: "Aynı kıyıda bile yağış miktarı ürünü ayırır. Şimdi Akdeniz iklimi ürünlerine bakalım.",
      miniChallenge: {
        question: "Fındık üretimi hangi bölgede yoğunlaşmıştır?",
        answer: "Karadeniz kıyılarında (Giresun, Ordu çevresi).",
      },
    },
    {
      step: 3,
      title: "Akdeniz İklimi Ürünleri",
      pattern: "rule-first",
      bridge: "Haritada Ege ve Akdeniz kıyısına bak — hangi ürünler burada yetişir?",
      rule: "ZEYTİN, İNCİR, ÜZÜM ve TURUNÇGİLLER Akdeniz ikliminin ürünleridir; EGE ve AKDENİZ kıyılarında yetişirler.",
      why: [
        "Bu ürünler Akdeniz ikliminin yazı kurak-kışı ılık ritmine uyar.",
        "Kışın dona dayanıksız oldukları için kıyı kesimle sınırlıdırlar.",
      ],
      diagram: AkdenizUrunleriMapDiagram(),
      diagramCaption: "Ege: zeytin, incir, üzüm. Akdeniz: turunçgiller.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Zeytin, incir ve üzüm hangi iklimin ürünleridir?",
        solutionLines: ["Bu iklim yazın kurak, kışın ılık-yağışlıdır."],
        answer: "Akdeniz ikliminin ürünleridir.",
      },
      miniConclusion: "Akdeniz ürünleri kıyıya bağlıdır. Şimdi bu kıyıdaki en dar alanlı ürüne, muza bakalım.",
      miniChallenge: {
        question: "Turunçgiller nerede yetişir?",
        answer: "Ege ve Akdeniz kıyılarında.",
      },
    },
    {
      step: 4,
      title: "Muz vs Turunçgiller",
      pattern: "misconception",
      bridge: "İkisi de Akdeniz kıyısı ürünü — aynı genişlikte bir alanda mı yetişir?",
      rule: "MUZ, kışı EN ILIK olan yerleri ister ve yalnızca ANAMUR çevresinde yetişir; TURUNÇGİLLER ise daha GENİŞ bir Akdeniz kıyı şeridinde yetişebilir.",
      why: [
        "Muz soğuğa turunçgillerden daha dayanıksızdır.",
        "Bu yüzden muzun yetiştiği alan çok daha dardır.",
      ],
      diagram: MuzVsTuruncgillerTrapDiagram(),
      diagramCaption: "Muz (dar alan, en ılık) vs turunçgiller (geniş alan, ılık).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Muz ve turunçgiller aynı sıcaklık isteğine sahiptir, ikisi de tüm Akdeniz kıyısında yetişir.\"",
        whyWrong: "MUZ, turunçgillerden DAHA SICAK bir kış ister; bu yüzden yalnızca Akdeniz'in en sıcak kıyı kesiminde (Anamur çevresi) yetişir. TURUNÇGİLLER ise daha soğuğa dayanıklı olduğu için tüm Akdeniz kıyısında yetişebilir. Sıcaklık eşiği farklıdır.",
      },
      example: {
        prompt: "Muz Türkiye'de neden yalnızca Anamur çevresinde yetişir?",
        solutionLines: ["Bu ürün soğuğa çok dayanıksızdır."],
        answer: "Kışı en ılık geçen yerleri istediği için.",
      },
      miniConclusion: "Muz turunçgillerden daha sıcak ister. Şimdi pamuk ile buğdayın zıt koşullarına bakalım.",
      miniChallenge: {
        question: "Turunçgiller ile muzdan hangisi daha geniş alanda yetişir?",
        answer: "Turunçgiller.",
      },
    },
    {
      step: 5,
      title: "Pamuk vs Buğday",
      pattern: "rule-first",
      bridge: "Haritada bu iki bölgenin renk farkına bak — birinde sıcak-sulama, diğerinde kuru-karasal iklim var.",
      rule: "PAMUK yüksek sıcaklık ve SULAMA ister; Çukurova, GAP ve Ege'de yetişir. BUĞDAY ise fazla su istemez, KARASAL iklime uyar; İç Anadolu ağırlıklı geniş alanlarda yetişir.",
      why: [
        "Pamuk sıcak yaz + bol su isterken buğday kurak-soğuk kışa dayanır.",
        "Bu yüzden ikisinin bölgesi ve iklim isteği tam zıttır.",
      ],
      diagram: PamukVsBugdayMapDiagram(),
      diagramCaption: "Buğday (İç Anadolu, karasal) vs pamuk (Çukurova/GAP/Ege, sıcak-sulama).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Buğday hangi iklim tipine uygundur?",
        solutionLines: ["Bu iklim fazla su istemez."],
        answer: "Karasal iklim (İç Anadolu ağırlıklı).",
      },
      miniConclusion: "Pamuk sıcak-sulama, buğday karasal-az su ister. Şimdi sulamanın iklimi nasıl aştığına bakalım.",
      miniChallenge: {
        question: "Pamuğun yetişmesi için gerekli temel koşullar nelerdir?",
        answer: "Yüksek sıcaklık ve sulama.",
      },
    },
    {
      step: 6,
      title: "Keşif: Sulama İklimin Sınırını Nasıl Aşar?",
      pattern: "discovery",
      bridge: "GAP bölgesi kurak bir iç bölge — burada pamuk nasıl yetişebiliyor?",
      rule: "SULAMA PROJELERİ (GAP gibi) doğal su eksikliğini giderir; bu sayede pamuk gibi ürünler DOĞAL İKLİMİ DIŞINDA da yetiştirilebilir.",
      why: [
        "Modern sulama, kurak bir bölgeyi tarıma elverişli hale getirir.",
        "Bu yüzden 'yalnızca doğal iklim belirler' ifadesi eksiktir.",
      ],
      diagram: SulamaDiscoveryDiagram(),
      diagramCaption: "GAP → sulama → doğal su eksikliği aşılır → pamuk üretimi.",
      badges: ["kpss-sik"],
      example: {
        prompt: "GAP bölgesinde pamuk üretiminin artmasının temel nedeni nedir?",
        solutionLines: ["Bu neden su eksikliğinin giderilmesiyle ilgilidir."],
        answer: "Sulama projeleriyle doğal su eksikliğinin giderilmesi.",
      },
      miniConclusion: "Sulama doğal sınırı aşabilir. Şimdi hayvancılık türlerine bakalım.",
      miniChallenge: {
        question: "Sulama olmadan pamuk hangi tür bölgede yetişemez?",
        answer: "Kurak, susuz bölgelerde.",
      },
    },
    {
      step: 7,
      title: "Hayvancılık Türleri",
      pattern: "rule-first",
      bridge: "Haritada üç farklı renkli bölgeye bak — her biri farklı bir hayvancılık türünü besliyor.",
      rule: "BÜYÜKBAŞ (sığır) bol otlak isteyen Karadeniz ve Doğu Anadolu'da; KÜÇÜKBAŞ (koyun-keçi) bozkır alanları olan İç ve Doğu Anadolu'da; KÜMES hayvancılığı tüketim merkezlerine yakın Marmara ve Ege'de yaygındır.",
      why: [
        "Büyükbaş bol yem ister, küçükbaş kurak otsu alanlara dayanır.",
        "Kümes hayvancılığı pazara yakınlıkla, bitki örtüsüyle ilgili değildir.",
      ],
      diagram: HayvancilikMapDiagram(),
      diagramCaption: "Büyükbaş (Karadeniz/Doğu), küçükbaş (İç/Doğu), kümes (Marmara/Ege).",
      badges: ["temel-kural"],
      example: {
        prompt: "Küçükbaş hayvancılık hangi bitki örtüsüne sahip alanlarda yaygındır?",
        solutionLines: ["Bu bitki örtüsü kurak ve otsudur."],
        answer: "Bozkır (step) alanlarında.",
      },
      miniConclusion: "Her hayvancılık türü farklı bir bitki örtüsüne bağlıdır. Şimdi büyükbaş ile küçükbaşın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Kümes hayvancılığı neden Marmara ve Ege'de gelişmiştir?",
        answer: "Tüketim merkezlerine (büyük şehirlere) yakın olması nedeniyle.",
      },
    },
    {
      step: 8,
      title: "Büyükbaş vs Küçükbaş Hayvancılık",
      pattern: "misconception",
      bridge: "İkisi de 'hayvancılık' — aynı bitki örtüsünde mi yapılır?",
      rule: "BÜYÜKBAŞ hayvancılık bol OTLAK/yem (nemli-yeşil alan) isterken, KÜÇÜKBAŞ hayvancılık BOZKIR (kurak-otsu alan) gerektirir.",
      why: [
        "Sığır bol yeşil ota ihtiyaç duyar; koyun-keçi seyrek otla yetinebilir.",
        "Bu yüzden bölgeleri bitki örtüsüne göre ayrışır.",
      ],
      diagram: BuyukbasVsKucukbasTrapDiagram(),
      diagramCaption: "Büyükbaş (otlak, nemli) vs küçükbaş (bozkır, kurak).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Büyükbaş ve küçükbaş hayvancılık aynı bitki örtüsüne sahip alanlarda yapılır, ikisi de otlak ister.\"",
        whyWrong: "BÜYÜKBAŞ hayvancılık (sığır) bol ve nemli OTLAK gerektirdiği için Karadeniz ve Doğu Anadolu'nun yeşil meralarında yapılır. KÜÇÜKBAŞ hayvancılık (koyun-keçi) ise kurak BOZKIR alanlarına dayanabildiği için İç ve Doğu Anadolu'da yaygındır. Bitki örtüsü ihtiyaçları farklıdır.",
      },
      example: {
        prompt: "Büyükbaş hayvancılığın yaygın olduğu bölgeler ve nedeni nedir?",
        solutionLines: ["Bu bölgelerde bol yeşil alan bulunur."],
        answer: "Karadeniz ve Doğu Anadolu; bol otlak ve yem bulunması.",
      },
      miniConclusion: "Büyükbaş nemli otlak, küçükbaş kurak bozkır ister. Şimdi tüm tarım ve hayvancılık bilgisini haritada test edelim.",
      miniChallenge: {
        question: "Büyükbaş hayvancılık hangi tür alanı gerektirir?",
        answer: "Bol otlak/yem (nemli-yeşil alan).",
      },
    },
    {
      step: 9,
      title: "Genel Ürün-Bölge Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki her ürünü kendi bölgesiyle eşleştirebilir misin?",
      rule: "Ürün-bölge eşleştirmesi ekonomik coğrafyanın EN KLASİK soru tipidir: her ürünün iklim isteği (sıcaklık/yağış) bölgesini belirler.",
      why: [
        "Çay-fındık Karadeniz, buğday İç Anadolu, pamuk-zeytin-turunçgiller Ege/Akdeniz kıyısı.",
        "Bu eşleştirme haritada tek bakışta okunur.",
      ],
      diagram: FinalTarimWorkedMapDiagram(),
      diagramCaption: "Çay/fındık, buğday, pamuk/zeytin/turunçgiller haritada bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Bol yağış isteyen, karasal iklime uyan ve yüksek sıcaklık+sulama isteyen üç ürünü bölgeleriyle eşleştir.",
        solutionLines: ["Her ürünün iklim isteği farklı bir bölgeye karşılık gelir."],
        answer: "Çay (Doğu Karadeniz), buğday (İç Anadolu), pamuk (Çukurova/GAP/Ege).",
      },
      miniConclusion: "Türkiye'de Tarım ve Hayvancılık konusunu tamamladın! Haritadaki her ürünün ve hayvancılık türünün kendi iklim/bitki örtüsü koşuluna bağlı olduğunu gördün.",
      miniChallenge: {
        question: "Türkiye'nin ürün çeşitliliğinin temel nedeni nedir?",
        answer: "İklim çeşitliliği.",
      },
    },
  ],
  finalSummary: [
    "Tarımı doğal (iklim, toprak, su, eğim) ve beşerî (sulama, gübreleme, makineleşme) faktörler birlikte etkiler; sulama/seracılık iklimin sınırını aşabilir.",
    "Çay bol yağışla Doğu Karadeniz'de (Rize), fındık Karadeniz kıyılarında (Giresun, Ordu); zeytin-incir-üzüm ve turunçgiller Ege-Akdeniz kıyısında, muz ise yalnızca Anamur çevresinde yetişir.",
    "Pamuk yüksek sıcaklık ve sulamayla Çukurova-GAP-Ege'de; buğday karasal iklime uyarak İç Anadolu ağırlıklı geniş alanlarda yetişir.",
    "Sulama projeleri (GAP gibi) doğal su eksikliğini gidererek ürünlerin doğal iklimi dışında da yetiştirilmesini sağlar.",
    "Büyükbaş hayvancılık bol otlakla Karadeniz-Doğu Anadolu'da, küçükbaş bozkırla İç-Doğu Anadolu'da, kümes hayvancılığı tüketime yakınlıkla Marmara-Ege'de yaygındır.",
  ],
};
