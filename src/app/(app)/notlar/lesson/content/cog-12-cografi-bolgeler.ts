import {
  BolgelerOverviewMapDiagram,
  BolgeselEnlerMapDiagram,
  BolgeSistemiMapDiagram,
  DoguVsGuneydoguDiscoveryDiagram,
  EgeAkdenizMapDiagram,
  EgeVsAkdenizTrapDiagram,
  EnBuyukVsEnKucukTrapDiagram,
  FinalBolgelerWorkedMapDiagram,
  IcAnadoluMapDiagram,
  MarmaraKaradenizMapDiagram,
} from "../diagrams/cog-12-cografi-bolgeler-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-12-cografi-bolgeler.md'den elle türetildi (bilgi kaybı yok). Premium
 * Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir; bu konu tüm
 * coğrafya bilgisinin bileşkesi olduğu için haritanın en yoğun kullanıldığı
 * derstir. Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * misconception(4) → rule-first(5) → discovery(6) → rule-first(7) →
 * misconception(8) → worked-question(9).
 */
export const cog12CografiBolgelerLesson: LessonContent = {
  hero: {
    title: "Türkiye'nin Coğrafi Bölgeleri",
    oneLiner: "Haritaya bak: yedi bölgenin her biri kendi iklimi, ürünü ve 'en'iyle haritada sabit bir yere sahiptir.",
    importance: "Yüksek",
  },
  overviewDiagram: BolgelerOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Bölge Sistemi: 1941 Coğrafya Kongresi",
      pattern: "rule-first",
      rule: "Türkiye 1941 Coğrafya Kongresi'nde YEDİ coğrafi bölgeye ayrılmıştır; BÖLGE (geniş) ile BÖLÜM (bölge içi alt birim) farklı düzeydir ve bölge sınırları İL sınırlarıyla tam ÖRTÜŞMEZ.",
      why: [
        "Bölgeler hem komşu denizlere hem coğrafi özelliklere göre adlandırılmıştır.",
        "Bir il birden fazla coğrafi bölgede yer alabilir.",
      ],
      diagram: BolgeSistemiMapDiagram(),
      diagramCaption: "7 bölge (1941 Coğrafya Kongresi); bölge ≠ il sınırı.",
      badges: ["temel-kural"],
      example: {
        prompt: "Türkiye kaç coğrafi bölgeye ayrılmıştır ve bu ayrım hangi kongrede yapılmıştır?",
        solutionLines: ["Bu kongre Cumhuriyetin ilk yıllarında toplanmıştır."],
        answer: "7 coğrafi bölge; 1941 Coğrafya Kongresi'nde.",
      },
      miniConclusion: "7 bölge, il sınırından bağımsız bir sistemdir. Şimdi Karadeniz ile Marmara'nın ayırt edici özelliklerine bakalım.",
      miniChallenge: {
        question: "Bölge ile bölüm arasındaki fark nedir?",
        answer: "Bölge geniş bir birimdir; bölüm bölge içindeki alt birimdir.",
      },
    },
    {
      step: 2,
      title: "Keşif: Karadeniz ve Marmara Nasıl Ayrışır?",
      pattern: "discovery",
      bridge: "Haritada bu iki kıyı bölgesine bak — biri yağışıyla, diğeri ekonomisiyle öne çıkıyor.",
      rule: "KARADENİZ Bölgesi her mevsim yağışlı ve ormanlıktır (çay-fındık); MARMARA Bölgesi ise en gelişmiş SANAYİ ve en yoğun NÜFUSA sahip bölgedir.",
      why: [
        "Karadeniz'in özelliği iklim-bitki örtüsü kaynaklıdır.",
        "Marmara'nın özelliği ekonomik-beşerî kaynaklıdır.",
      ],
      diagram: MarmaraKaradenizMapDiagram(),
      diagramCaption: "Karadeniz (yağış, orman) vs Marmara (sanayi, nüfus).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Çay ve fındık üretimiyle öne çıkan bölge hangisidir?",
        solutionLines: ["Bu bölge her mevsim yağış alır."],
        answer: "Karadeniz Bölgesi.",
      },
      miniConclusion: "Her bölgenin ayırt edici özelliği farklı bir kategoriden gelir. Şimdi Ege ile Akdeniz'e bakalım.",
      miniChallenge: {
        question: "En yoğun nüfusa ve en gelişmiş sanayiye sahip bölge hangisidir?",
        answer: "Marmara Bölgesi.",
      },
    },
    {
      step: 3,
      title: "Ege ve Akdeniz Bölgeleri",
      pattern: "rule-first",
      bridge: "Haritada bu iki kıyı bölgesine bak — ikisi de Akdeniz iklimi ama farklı ürün ve kıyı biçimi taşıyor.",
      rule: "EGE Bölgesi zeytin-incir-üzüm-tütünle ve GİRİNTİLİ ÇIKINTILI kıyısıyla; AKDENİZ Bölgesi turunçgil-muz-pamukla, Toroslar ve Çukurova ile öne çıkar.",
      why: [
        "Ege'de dağlar kıyıya dik uzandığı için kıyı parçalıdır.",
        "Akdeniz'de dağlar (Toroslar) kıyıya paralel uzandığı için kıyı düzdür.",
      ],
      diagram: EgeAkdenizMapDiagram(),
      diagramCaption: "Ege (zeytin-incir-üzüm, girintili kıyı) vs Akdeniz (turunçgil-muz, Çukurova).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Zeytin, incir ve üzüm üretimiyle öne çıkan, kıyıları girintili çıkıntılı bölge hangisidir?",
        solutionLines: ["Bu bölgede dağlar kıyıya dik uzanır."],
        answer: "Ege Bölgesi.",
      },
      miniConclusion: "Ege parçalı kıyı, Akdeniz düz kıyı taşır. Şimdi bu iki bölgenin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Çukurova hangi bölgede yer alır?",
        answer: "Akdeniz Bölgesi.",
      },
    },
    {
      step: 4,
      title: "Ege vs Akdeniz",
      pattern: "misconception",
      bridge: "İkisi de Akdeniz iklimine sahip — aynı bölge mi sayılır?",
      rule: "EGE ve AKDENİZ aynı iklime (Akdeniz iklimi) sahip olsa da FARKLI bölgelerdir; Ege'nin kıyısı GİRİNTİLİ, Akdeniz'in kıyısı DÜZDÜR — dağların kıyıyla açısı bu farkı yaratır.",
      why: [
        "İklim benzerliği iki bölgeyi aynı bölge yapmaz.",
        "Kıyı biçimi ve ürün deseni ayırt edici kalır.",
      ],
      diagram: EgeVsAkdenizTrapDiagram(),
      diagramCaption: "Ege (enine kıyı) vs Akdeniz (boyuna kıyı) — ikisi de Akdeniz iklimi.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Ege ve Akdeniz aynı iklime sahip olduğu için aynı coğrafi bölgedir.\"",
        whyWrong: "Ege ve Akdeniz Bölgeleri her ikisi de AKDENİZ İKLİMİNE sahiptir ancak FARKLI coğrafi bölgelerdir. Ege'de dağlar kıyıya DİK uzandığı için kıyı GİRİNTİLİ ÇIKINTILIDIR (koy-körfez bol); Akdeniz'de dağlar (Toroslar) kıyıya PARALEL uzandığı için kıyı DÜZDÜR. İklim benzerliği bölge sınırını belirlemez.",
      },
      example: {
        prompt: "Ege ile Akdeniz kıyılarının farkı nedir?",
        solutionLines: ["Bu fark dağların kıyıyla yaptığı açıdan kaynaklanır."],
        answer: "Ege girintili-çıkıntılı (enine), Akdeniz düz (boyuna) kıyıdır.",
      },
      miniConclusion: "Aynı iklim farklı bölge demek değildir. Şimdi İç Anadolu'nun özelliklerine bakalım.",
      miniChallenge: {
        question: "Ege ve Akdeniz hangi ortak iklime sahiptir?",
        answer: "Akdeniz iklimi.",
      },
    },
    {
      step: 5,
      title: "İç Anadolu Bölgesi",
      pattern: "rule-first",
      bridge: "Haritanın ortasındaki bu geniş bölgeye bak — burası neden 'tahıl ambarı' olarak anılır?",
      rule: "İÇ ANADOLU Bölgesi karasal iklimlidir, bozkır (step) örtülüdür, BUĞDAY (tahıl) ambarıdır ve Türkiye'nin EN AZ yağış alan bölgesidir.",
      why: [
        "Karasal iklim buğday gibi az su isteyen tahıllara uygundur.",
        "Denizden uzaklık ve çevredeki dağlar yağışı azaltır.",
      ],
      diagram: IcAnadoluMapDiagram(),
      diagramCaption: "İç Anadolu → karasal, bozkır, buğday, en az yağış.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin en az yağış alan coğrafi bölgesi hangisidir?",
        solutionLines: ["Bu bölge karasal iklime sahiptir."],
        answer: "İç Anadolu Bölgesi.",
      },
      miniConclusion: "İç Anadolu kurak-tahıl bölgesidir. Şimdi Doğu ile Güneydoğu Anadolu'nun nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "İç Anadolu Bölgesi hangi tarım ürünü ve bitki örtüsüyle öne çıkar?",
        answer: "Buğday (tahıl) ve bozkır (step).",
      },
    },
    {
      step: 6,
      title: "Keşif: Doğu Anadolu ile Güneydoğu Anadolu Nasıl Ayrışır?",
      pattern: "discovery",
      bridge: "İkisi de 'doğu' bölgesi ama haritada tam zıt özellikler taşıyor.",
      rule: "DOĞU ANADOLU en YÜKSEK, en SOĞUK ve yüzölçümü en BÜYÜK bölgedir; GÜNEYDOĞU ANADOLU ise yüzölçümü en KÜÇÜK bölge olup en SICAK yazlara ve GAP projesine sahiptir.",
      why: [
        "Doğu Anadolu'nun yüksekliği soğuk kışlara yol açar.",
        "Güneydoğu Anadolu'nun alçak-güneye yakın konumu sıcak yazlara yol açar.",
      ],
      diagram: DoguVsGuneydoguDiscoveryDiagram(),
      diagramCaption: "Doğu Anadolu (en yüksek, en büyük) vs Güneydoğu (en küçük, en sıcak).",
      badges: ["kpss-sik"],
      example: {
        prompt: "GAP (Güneydoğu Anadolu Projesi) hangi bölgededir?",
        solutionLines: ["Bu bölge yüzölçümü en küçük bölgedir."],
        answer: "Güneydoğu Anadolu Bölgesi.",
      },
      miniConclusion: "İki doğu bölgesi zıt özellikler taşır. Şimdi bölgesel 'en'leri haritada topluca görelim.",
      miniChallenge: {
        question: "Ortalama yükseltisi en fazla olan bölge hangisidir?",
        answer: "Doğu Anadolu Bölgesi.",
      },
    },
    {
      step: 7,
      title: "Bölgesel Üstünlükler (\"En\"ler)",
      pattern: "rule-first",
      bridge: "Haritadaki her etiket bir 'en' — bu üstünlükler hep aynı bölgeye mi ait?",
      rule: "Bölgesel üstünlükler haritada SABİTTİR: en çok yağış Karadeniz, en az yağış İç Anadolu, en yoğun nüfus/sanayi Marmara, en büyük alan Doğu Anadolu, en küçük alan Güneydoğu Anadolu'dur.",
      why: [
        "Her üstünlük farklı bir bölgeye sabitlenmiştir; karışması sık görülür.",
        "Bu üstünlükler önceki tüm coğrafya konularının özetidir.",
      ],
      diagram: BolgeselEnlerMapDiagram(),
      diagramCaption: "Her üstünlük (yağış, nüfus, alan) haritada farklı bir bölgeye sabittir.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Yüzölçümü en büyük ve en küçük bölgeler hangileridir?",
        solutionLines: ["Bu iki bölge de 'Anadolu' ismini taşır."],
        answer: "En büyük: Doğu Anadolu; en küçük: Güneydoğu Anadolu.",
      },
      miniConclusion: "Her üstünlük tek bir bölgeye aittir. Şimdi en büyük alan ile en küçük alanın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "En çok ve en az yağış alan bölgeler hangileridir?",
        answer: "En çok: Karadeniz; en az: İç Anadolu.",
      },
    },
    {
      step: 8,
      title: "En Büyük Alan vs En Küçük Alan",
      pattern: "misconception",
      bridge: "'En büyük' ile 'en küçük' bölgeler hangi yönde birbirine karışır?",
      rule: "Yüzölçümü EN BÜYÜK bölge DOĞU ANADOLU'dur (aynı zamanda en yüksek); yüzölçümü EN KÜÇÜK bölge ise GÜNEYDOĞU ANADOLU'dur (aynı zamanda en sıcak yazlara sahiptir).",
      why: [
        "İki 'Anadolu doğu' bölgesi isim benzerliğinden dolayı karışır.",
        "Alan büyüklüğü ile sıcaklık/yükselti özellikleri ters yönde eşleşir.",
      ],
      diagram: EnBuyukVsEnKucukTrapDiagram(),
      diagramCaption: "En büyük (Doğu Anadolu, yüksek) vs en küçük (Güneydoğu, sıcak).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Güneydoğu Anadolu yüzölçümü en büyük bölgedir çünkü GAP gibi büyük bir proje barındırır.\"",
        whyWrong: "Bir bölgenin önemli bir projeye (GAP) sahip olması yüzölçümüyle ilgili değildir. Yüzölçümü EN BÜYÜK bölge DOĞU ANADOLU'dur; GÜNEYDOĞU ANADOLU ise yüzölçümü EN KÜÇÜK bölgedir. İsim benzerliği ('Anadolu', 'doğu') bu ikisinin sık karıştırılmasına yol açar.",
      },
      example: {
        prompt: "Yüzölçümü en küçük coğrafi bölge hangisidir?",
        solutionLines: ["Bu bölge en sıcak yazlara sahiptir."],
        answer: "Güneydoğu Anadolu Bölgesi.",
      },
      miniConclusion: "İsim benzerliği büyüklükle karıştırılmamalı. Şimdi tüm 7 bölge bilgisini haritada test edelim.",
      miniChallenge: {
        question: "Yüzölçümü en büyük coğrafi bölge hangisidir?",
        answer: "Doğu Anadolu Bölgesi.",
      },
    },
    {
      step: 9,
      title: "Genel Yedi Bölge Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS bölgesel sentez sorusunu çözelim: Haritadaki yedi bölgeyi ayırt edici özellikleriyle eşleştirebilir misin?",
      rule: "Bölgesel sentez sorusu tüm coğrafya konularının (iklim, tarım, nüfus, maden, yer şekli) BİLEŞKESİDİR; her bölge kendine özgü bir 'en' ve ayırt edici özellik taşır.",
      why: [
        "Bu konu, önceki tüm coğrafya derslerinin haritada birleştiği yerdir.",
        "Sınavda bölge adı verilmeden özellik tarif edilip bölge sorulur.",
      ],
      diagram: FinalBolgelerWorkedMapDiagram(),
      diagramCaption: "7 bölge + bölgesel üstünlükler haritada bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "'Yüzölçümü en büyük, en yüksek ve en soğuk bölge' tarifi hangi bölgeye aittir?",
        solutionLines: ["Bu bölge aynı zamanda seyrek nüfusludur."],
        answer: "Doğu Anadolu Bölgesi.",
      },
      miniConclusion: "Türkiye'nin Coğrafi Bölgeleri konusunu tamamladın! Haritadaki her bölgenin kendine özgü bir iklim, ürün ve üstünlük taşıdığını, tüm coğrafya bilgisinin burada birleştiğini gördün.",
      miniChallenge: {
        question: "Türkiye kaç coğrafi bölgeye ayrılmıştır?",
        answer: "7.",
      },
    },
  ],
  finalSummary: [
    "Türkiye 1941 Coğrafya Kongresi'nde 7 coğrafi bölgeye ayrılmıştır; bölge (geniş) ile bölüm (alt birim) farklı düzeydir ve bölge sınırları il sınırıyla tam örtüşmez.",
    "Karadeniz (her mevsim yağış, orman, çay-fındık), Marmara (en gelişmiş sanayi, en yoğun nüfus), Ege (zeytin-incir-üzüm, girintili kıyı), Akdeniz (turunçgil-muz, Çukurova, düz kıyı) kıyı bölgeleridir.",
    "İç Anadolu (karasal, bozkır, buğday, en az yağış), Doğu Anadolu (en yüksek, en soğuk, en büyük alan) ve Güneydoğu Anadolu (en küçük alan, en sıcak yaz, GAP) iç/doğu bölgeleridir.",
    "Bölgesel üstünlükler sabittir: en çok yağış Karadeniz, en az yağış İç Anadolu, en yoğun nüfus/sanayi Marmara, en büyük alan Doğu Anadolu, en küçük alan Güneydoğu Anadolu.",
    "Ege ile Akdeniz aynı iklime (Akdeniz iklimi) sahip olsa da farklı bölgelerdir; Doğu Anadolu ile Güneydoğu Anadolu isim benzerliğine rağmen zıt özellikler (büyük-küçük, soğuk-sıcak) taşır.",
  ],
};
