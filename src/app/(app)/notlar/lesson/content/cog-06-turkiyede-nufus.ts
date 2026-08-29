import {
  ArtisHiziVsDogalArtisTrapDiagram,
  DogalVsBeseriTrapDiagram,
  FinalNufusWorkedMapDiagram,
  MarmaraDiscoveryDiagram,
  NufusOverviewMapDiagram,
  NufusPiramidiDiagram,
  NufusPolitikalariDiagram,
  SeyrekBolgelerMapDiagram,
  SektorelDagilimDiscoveryDiagram,
  YogunSeyrekMapDiagram,
} from "../diagrams/cog-06-turkiyede-nufus-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-06-turkiyede-nufus.md'den elle türetildi (bilgi kaybı yok). Premium
 * Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: nüfus dağılışı
 * haritada, piramit ve politika sırası ise konunun doğasına uygun yapısal
 * diyagramla gösterilir. Pattern sırası: rule-first(1) → discovery(2) →
 * rule-first(3) → misconception(4) → rule-first(5) → discovery(6) →
 * rule-first(7) → misconception(8) → worked-question(9).
 */
export const cog06TurkiyedeNufusLesson: LessonContent = {
  hero: {
    title: "Türkiye'de Nüfus",
    oneLiner: "Haritaya bak: nüfus yoğunluğu rastgele değil, doğal ve beşerî koşulların doğrudan sonucudur.",
    importance: "Yüksek",
  },
  overviewDiagram: NufusOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Nüfus Dağılışını Etkileyen Faktörler",
      pattern: "rule-first",
      rule: "Nüfusun dağılışını DOĞAL faktörler (iklim, yer şekli, su, toprak) ve BEŞERÎ faktörler (sanayi, ticaret, ulaşım, turizm) birlikte belirler.",
      why: [
        "Ilıman-yağışlı ovalar ve kıyılar yoğun nüfuslu olur.",
        "Sanayi ve ticaretin geliştiği yerler iş imkânıyla nüfus çeker.",
      ],
      diagram: YogunSeyrekMapDiagram(),
      diagramCaption: "Marmara + kıyı ovaları yoğun; iç/doğu yüksek kesim seyrek.",
      badges: ["temel-kural"],
      example: {
        prompt: "Nüfusun dağılışını etkileyen doğal faktörlerden ikisini say.",
        solutionLines: ["Bu faktörler insan etkisi olmadan var olan koşullardır."],
        answer: "İklim ve yer şekilleri (su kaynakları, toprak da doğru).",
      },
      miniConclusion: "Doğal + beşerî etkenler dağılışı belirler. Şimdi Marmara'nın neden en yoğun bölge olduğuna bakalım.",
      miniChallenge: {
        question: "Beşerî faktörlerden ikisini say.",
        answer: "Sanayi ve ticaret (ulaşım, turizm de doğru).",
      },
    },
    {
      step: 2,
      title: "Keşif: Marmara Neden En Yoğun Bölge?",
      pattern: "discovery",
      bridge: "Marmara'nın ikliminden çok, ekonomisine bak — burada ne farklı?",
      rule: "MARMARA, sanayi, ticaret ve ulaşımın en gelişmiş olduğu bölge olduğu için Türkiye'nin EN YOĞUN nüfuslu bölgesidir.",
      why: [
        "İş imkânı fazla olan yerler göç çeker.",
        "Bu, doğal değil BEŞERÎ (ekonomik) bir nedendir.",
      ],
      diagram: MarmaraDiscoveryDiagram(),
      diagramCaption: "Marmara → sanayi+ticaret gelişmiş → yoğun nüfus.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Marmara'nın en yoğun nüfuslu bölge olmasının temel nedeni nedir?",
        solutionLines: ["Bu neden ekonomik faaliyetlerle ilgilidir."],
        answer: "Sanayi ve ticaretin gelişmiş olması (beşerî faktör).",
      },
      miniConclusion: "Marmara'nın yoğunluğu beşerî kökenlidir. Şimdi seyrek nüfuslu bölgelere bakalım.",
      miniChallenge: {
        question: "Marmara'nın yoğunluğu doğal mı, beşerî mi bir nedendir?",
        answer: "Beşerî.",
      },
    },
    {
      step: 3,
      title: "Seyrek Nüfuslu Bölgeler",
      pattern: "rule-first",
      bridge: "Haritada işaretli iki bölgeye bak — ikisi de neden seyrek?",
      rule: "DOĞU ANADOLU'nun yüksek-engebeli kesimleri ve TUZ GÖLÜ çevresindeki kurak alanlar, olumsuz doğal koşullar nedeniyle SEYREK nüfusludur.",
      why: [
        "Yükseklik tarımı ve yaşamı zorlaştırır.",
        "Kuraklık su ve tarım kaynağını sınırlar.",
      ],
      diagram: SeyrekBolgelerMapDiagram(),
      diagramCaption: "Doğu Anadolu (yüksek) + Tuz Gölü çevresi (kurak) → seyrek.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'de seyrek nüfuslu yerlerin ortak özelliği nedir?",
        solutionLines: ["Bu özellik yükseklik, engebe veya kuraklıkla ilgilidir."],
        answer: "Yüksek, engebeli veya kurak olmalarıdır.",
      },
      miniConclusion: "Seyreklik doğal koşullardan kaynaklanır. Şimdi doğal ve beşerî faktörleri netleştirelim.",
      miniChallenge: {
        question: "Tuz Gölü çevresi neden seyrek nüfusludur?",
        answer: "Kurak olması nedeniyle.",
      },
    },
    {
      step: 4,
      title: "Doğal Faktör vs Beşerî Faktör",
      pattern: "misconception",
      bridge: "Marmara'nın yoğunluğu ile Doğu'nun seyrekliği aynı tür nedenden mi kaynaklanır?",
      rule: "DOĞAL FAKTÖRLER (iklim, yer şekli, su, toprak) insan dışı koşullardır; BEŞERÎ FAKTÖRLER (sanayi, ticaret, ulaşım) insan faaliyetinin sonucudur — ikisi FARKLI kategoridir.",
      why: [
        "Bir bölgenin yoğun/seyrek olma nedeni bu iki kategoriden birine ya da ikisine birden bağlanabilir.",
        "Sınavda 'doğal mı beşerî mi' ayrımı doğrudan sorulur.",
      ],
      diagram: DogalVsBeseriTrapDiagram(),
      diagramCaption: "Doğal (iklim, yer şekli) vs beşerî (sanayi, ticaret).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir bölgenin nüfusça yoğun ya da seyrek olması yalnızca iklimine bağlıdır.\"",
        whyWrong: "Nüfus dağılışını YALNIZCA doğal faktörler değil, BEŞERÎ faktörler de belirler. Örneğin Marmara'nın yoğunluğu iklimden çok sanayi ve ticaretten (beşerî) kaynaklanır; iklimi benzer başka bir bölge, ekonomik gelişmişliği düşükse çok daha seyrek nüfuslu olabilir.",
      },
      example: {
        prompt: "Sanayi ve ticaret hangi faktör grubuna girer?",
        solutionLines: ["Bu faktörler insan faaliyetinin sonucudur."],
        answer: "Beşerî (ekonomik) faktörler.",
      },
      miniConclusion: "Doğal ve beşerî faktörler birlikte çalışır. Şimdi nüfusun yaş yapısına, piramide bakalım.",
      miniChallenge: {
        question: "İklim hangi faktör grubuna girer?",
        answer: "Doğal faktörler.",
      },
    },
    {
      step: 5,
      title: "Nüfus Piramidi Yorumu",
      pattern: "rule-first",
      bridge: "Bir piramidin tabanı geniş mi dar mı — bu ülke hakkında ne söyler?",
      rule: "GENİŞ TABANLI piramit yüksek doğum oranını ve fazla GENÇ nüfusu (gelişmekte olan); DARALAN TABAN ise düşen doğum oranını ve YAŞLANMAYI gösterir.",
      why: [
        "Piramidin tabanı en genç yaş grubunu temsil eder.",
        "Taban geniş kaldıkça nüfus daha genç kalır.",
      ],
      diagram: NufusPiramidiDiagram(),
      diagramCaption: "Geniş taban → genç nüfus; daralan taban → yaşlanma.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Tabanı daralan bir nüfus piramidi neyi gösterir?",
        solutionLines: ["Bu piramitte doğum oranı düşmektedir."],
        answer: "Doğum oranının düştüğünü ve nüfusun yaşlandığını.",
      },
      miniConclusion: "Piramidin tabanı yaş yapısını okutur. Şimdi çalışan nüfusun sektörel dağılımına bakalım.",
      miniChallenge: {
        question: "Geniş tabanlı piramit hangi tür ülkelerde görülür?",
        answer: "Gelişmekte olan (genç nüfuslu) ülkelerde.",
      },
    },
    {
      step: 6,
      title: "Keşif: Gelişmişlik Sektörel Dağılımı Nasıl Değiştirir?",
      pattern: "discovery",
      bridge: "Bir ülke geliştikçe insanlar tarladan nereye geçer?",
      rule: "Gelişmişlik arttıkça çalışan nüfusun TARIM payı AZALIR, HİZMET sektörü payı ARTAR.",
      why: [
        "Sanayileşme ve şehirleşme tarım nüfusunu hizmete kaydırır.",
        "Bu yüzden tarım payının yüksekliği az gelişmişlik göstergesidir.",
      ],
      diagram: SektorelDagilimDiscoveryDiagram(),
      diagramCaption: "Gelişmişlik ↑ → tarım payı ↓, hizmet payı ↑.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Bir ülkede tarım sektöründe çalışan nüfus oranının yüksek olması neyi gösterir?",
        solutionLines: ["Bu oran gelişmişlik seviyesiyle ters ilişkilidir."],
        answer: "Az gelişmişliği (sanayi/hizmet sektörünün henüz gelişmediğini).",
      },
      miniConclusion: "Tarım azalır, hizmet artar. Şimdi nüfus politikalarının dönemlere göre nasıl değiştiğine bakalım.",
      miniChallenge: {
        question: "Gelişmiş ülkelerde hangi sektörün payı yüksektir?",
        answer: "Hizmet sektörü.",
      },
    },
    {
      step: 7,
      title: "Nüfus Politikaları Dönemleri",
      pattern: "rule-first",
      bridge: "Cumhuriyetin ilk yıllarındaki politika, günümüzdekiyle aynı mı?",
      rule: "Nüfus politikası dönem dönem DEĞİŞMİŞTİR: ilk yıllarda ARTIRICI (savaş sonrası azlık), sonra DÜŞÜRÜCÜ (planlama), günümüzde yaşlanma kaygısıyla yeniden ARTIRICI yönelim.",
      why: [
        "Her dönemin politikası o dönemin nüfus sorununa göre şekillenmiştir.",
        "Politika 'her zaman aynı' değildir; sırası karıştırılmamalıdır.",
      ],
      diagram: NufusPolitikalariDiagram(),
      diagramCaption: "İlk yıllar (artırıcı) → ara dönem (düşürücü) → günümüz (artırıcı).",
      badges: ["temel-kural"],
      example: {
        prompt: "Cumhuriyetin ilk yıllarında nüfus politikası nasıldı?",
        solutionLines: ["Bu dönemde savaş sonrası nüfus azlığı sorunu vardı."],
        answer: "Nüfusu artırıcı politika izlenmiştir.",
      },
      miniConclusion: "Politika sabit değil, döneme göre değişir. Şimdi nüfus artış hızı ile doğal artışı ayıralım.",
      miniChallenge: {
        question: "Günümüzde nüfus politikası hangi yöne evrilmiştir?",
        answer: "Yeniden artırıcı yöne (yaşlanma/azalma kaygısıyla).",
      },
    },
    {
      step: 8,
      title: "Nüfus Artış Hızı vs Doğal Artış",
      pattern: "misconception",
      bridge: "İkisi de 'nüfus artışı' — aynı şeyi mi ölçer?",
      rule: "DOĞAL ARTIŞ yalnızca DOĞUM-ÖLÜM farkıdır; NÜFUS ARTIŞ HIZI ise doğal artışa GÖÇÜ de ekler.",
      why: [
        "Göç alan bir yerde artış hızı doğal artıştan yüksek olabilir.",
        "Göç veren bir yerde ise artış hızı doğal artıştan düşük olabilir.",
      ],
      diagram: ArtisHiziVsDogalArtisTrapDiagram(),
      diagramCaption: "Doğal artış (doğum-ölüm) vs artış hızı (+ göç).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Nüfus artış hızı ile doğal artış aynı şeydir, ikisi de doğum-ölüm farkını gösterir.\"",
        whyWrong: "DOĞAL ARTIŞ yalnızca doğum ve ölüm oranları arasındaki farktır. NÜFUS ARTIŞ HIZI ise bu doğal artışa GÖÇÜ (net göç) de ekler. Göç alan bir bölgede artış hızı doğal artıştan daha yüksek olabilir; bu yüzden ikisi aynı sayı değildir.",
      },
      example: {
        prompt: "Bir bölgede yoğun göç varsa, nüfus artış hızı ile doğal artış arasındaki ilişki nasıl olur?",
        solutionLines: ["Göç, doğal artışın dışında ayrı bir bileşendir."],
        answer: "Nüfus artış hızı doğal artıştan farklılaşır (göçe bağlı olarak yüksek ya da düşük olabilir).",
      },
      miniConclusion: "Doğal artış göçü içermez, artış hızı içerir. Şimdi tüm nüfus konusunu haritada test edelim.",
      miniChallenge: {
        question: "Doğal artış neyi kapsamaz?",
        answer: "Göçü kapsamaz.",
      },
    },
    {
      step: 9,
      title: "Genel Nüfus Dağılışı Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki yoğun ve seyrek bölgeleri nedenleriyle açıklayabilir misin?",
      rule: "Türkiye'de nüfus dağılışı DOĞAL ve BEŞERÎ etkenlerin BİRLİKTE sonucudur; yaş yapısı ve politika ise bu dağılımın zaman içindeki değişimini tamamlar.",
      why: [
        "Yoğun bölge → beşerî neden (Marmara); seyrek bölge → doğal neden (Doğu Anadolu, Tuz Gölü).",
        "Bu ayrım sınavda doğrudan 'nedenini açıkla' şeklinde sorulur.",
      ],
      diagram: FinalNufusWorkedMapDiagram(),
      diagramCaption: "Marmara (beşerî-yoğun), Doğu Anadolu + Tuz Gölü (doğal-seyrek).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Doğu Anadolu'nun yüksek kesimlerinin seyrek, Marmara'nın yoğun nüfuslu olmasının nedenleri sırasıyla nedir?",
        solutionLines: ["Biri doğal, diğeri beşerî bir nedene bağlıdır."],
        answer: "Doğu Anadolu: doğal (yükseklik/engebe); Marmara: beşerî (sanayi/ticaret).",
      },
      miniConclusion: "Türkiye'de Nüfus konusunu tamamladın! Haritadaki her yoğun ve seyrek bölgenin doğal veya beşerî bir nedene bağlı olduğunu gördün.",
      miniChallenge: {
        question: "Nüfus sayımını hangi kurum yürütür?",
        answer: "TÜİK (adrese dayalı nüfus kayıt sistemi - ADNKS).",
      },
    },
  ],
  finalSummary: [
    "Nüfusun dağılışını doğal faktörler (iklim, yer şekli, su, toprak) ve beşerî faktörler (sanayi, ticaret, ulaşım, turizm) birlikte belirler.",
    "Marmara ve kıyı ovaları beşerî nedenlerle (sanayi-ticaret) yoğun; Doğu Anadolu'nun yüksek kesimleri ve Tuz Gölü çevresi doğal nedenlerle (yükseklik, kuraklık) seyrek nüfusludur.",
    "Nüfus piramidinde geniş taban genç nüfusu (doğum oranı yüksek), daralan taban yaşlanmayı gösterir; gelişmişlik arttıkça tarım payı azalır, hizmet payı artar.",
    "Nüfus politikası dönem dönem değişmiştir: ilk yıllarda artırıcı, sonra düşürücü, günümüzde yaşlanma kaygısıyla yeniden artırıcı yönelim.",
    "Doğal artış yalnızca doğum-ölüm farkıdır; nüfus artış hızı ise buna göçü de ekler — ikisi aynı değer değildir.",
  ],
};
