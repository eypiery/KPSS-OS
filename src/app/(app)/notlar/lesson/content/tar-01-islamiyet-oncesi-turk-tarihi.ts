import {
  AsyaHunFirstStateDiagram,
  AsyaHunVsAvrupaHunTrapDiagram,
  FinalFirstsWorkedDiagram,
  FirstOrganizedVsFirstNameTrapDiagram,
  FirstsMasterTimelineDiagram,
  GokturkFirstNameDiagram,
  GokturkVsUygurAlphabetTrapDiagram,
  KavimlerGocuCauseEffectDiagram,
  OrhunYazitlariTimelineDiagram,
  ReligionWritingCalendarDiagram,
  StateAndArmyDiagram,
  UygurFirstSettledDiagram,
} from "../diagrams/islamiyet-oncesi-turk-tarihi-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-01-islamiyet-oncesi-turk-tarihi.md'den elle türetildi (bilgi kaybı yok).
 * 2 alt konu (Orta Asya Türk Devletleri, Kültür-Uygarlık) 11 bölümle işlendi.
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → discovery(5) → misconception(6) → rule-first(7) →
 * rule-first(8) → misconception(9) → rule-first(10) → worked-question(11)
 * — art arda en fazla 2 aynı pattern (1,2 ve 7,8).
 *
 * PREMIUM LESSON STANDARD v1.2: `overviewDiagram` neden-sonuç zinciriyle
 * dönemin tüm "ilk"lerini 30 saniyede gösterir; `why` metinleri kısaltıldı.
 */
export const tar01IslamiyetOncesiTurkTarihiLesson: LessonContent = {
  hero: {
    title: "İslamiyet Öncesi Türk Tarihi",
    oneLiner:
      "Bu dönem büyük ölçüde \"ilk\"ler üzerinden sorulur — ama her \"ilk\" FARKLI bir devlete/topluluğa aittir; birbirinin yerine kullanılamaz.",
    importance: "Orta",
  },
  overviewDiagram: FirstsMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Asya Hun Devleti: İlk Teşkilatlı Türk Devleti",
      pattern: "rule-first",
      rule: "Asya (Büyük) Hun Devleti, bilinen İLK TEŞKİLATLI Türk devletidir. En güçlü hükümdarı Mete Han, onluk sistemle İLK DÜZENLİ Türk ordusunu kurmuştur.",
      why: [
        "Düzenli yönetim/ordu yapısını ilk kez Asya Hun kurdu.",
        "Onluk sistem bugünkü ordu teşkilatının da temelidir.",
      ],
      diagram: AsyaHunFirstStateDiagram(),
      diagramCaption: "Asya Hun: ilk teşkilatlı devlet. Mete Han: onluk sistemle ilk düzenli ordu.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"İlk düzenli Türk ordusunu kim, hangi sistemle kurmuştur?\"",
        solutionLines: ["Onluk sistem Asya Hun döneminde uygulanmıştır."],
        answer: "Mete Han, onluk sistemle.",
      },
      miniConclusion: "Asya Hun ilk teşkilatlı devlet, Mete Han ilk düzenli ordunun kurucusudur. Şimdi bu devletin Avrupa'ya uzanan büyük sonucuna, Kavimler Göçü'ne bakalım.",
      miniChallenge: {
        question: "Bilinen ilk teşkilatlı Türk devleti hangisidir?",
        answer: "Asya (Büyük) Hun Devleti.",
      },
    },
    {
      step: 2,
      title: "Kavimler Göçü: Bir Çağın Kapanışı",
      pattern: "rule-first",
      bridge: "Asya Hun'un gücü doğuda kalmadı — batıdaki Hun kolu da Avrupa'nın kaderini değiştirdi.",
      rule: "375 yılında Avrupa (Batı) Hunlarının baskısıyla başlayan Kavimler Göçü, Roma İmparatorluğu'nu ikiye ayırmış, Avrupa'nın etnik yapısını değiştirmiş ve İLK ÇAĞ'ı kapatıp ORTA ÇAĞ'ı açmıştır.",
      why: [
        "Avrupa Hun baskısı zincirleme bir göç dalgası başlattı.",
        "Roma bu dalgayla Doğu-Batı olarak ikiye ayrıldı.",
      ],
      diagram: KavimlerGocuCauseEffectDiagram(),
      diagramCaption: "Neden (Avrupa Hun baskısı) → olay (375 Kavimler Göçü) → sonuç (İlk Çağ kapandı, Orta Çağ açıldı).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Kavimler Göçü'nün Avrupa tarihi açısından en büyük sonucu nedir?",
        solutionLines: ["Bir çağın kapanıp yenisinin açılması kadar büyük bir kırılmadır."],
        answer: "İlk Çağ'ın kapanıp Orta Çağ'ın açılması.",
      },
      miniConclusion: "Kavimler Göçü'nü başlatan Avrupa Hunlarıdır, Asya Hun değil. Şimdi bu iki farklı Hun devletinin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Kavimler Göçü hangi yılda olmuş ve hangi çağı kapatmıştır?",
        answer: "375; İlk Çağ'ı kapatıp Orta Çağ'ı açmıştır.",
      },
    },
    {
      step: 3,
      title: "Asya Hun vs Avrupa Hun",
      pattern: "misconception",
      bridge: "\"Hun\" adı geçince akla hemen Mete mi gelmeli, Attila mı?",
      rule: "Asya (Büyük) Hun Devleti ile Avrupa (Batı) Hun Devleti FARKLI devletlerdir. Asya Hun'un hükümdarı Mete Han'dır; Kavimler Göçü'nü başlatan ve en ünlü hükümdarı Attila olan devlet ise Avrupa Hun'dur.",
      why: [
        "Asya Hun, Orta Asya'da kuruldu; hükümdarı Mete Han'dır.",
        "Avrupa Hun, batıya göçen kolu; Kavimler Göçü'nü başlattı.",
      ],
      diagram: AsyaHunVsAvrupaHunTrapDiagram(),
      diagramCaption: "Asya Hun (Mete Han, Orta Asya) vs Avrupa Hun (Attila, Kavimler Göçü) — iki farklı devlet.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Hun Devleti tektir; Mete Han ile Attila aynı devletin hükümdarlarıdır.\"",
        whyWrong: "Asya Hun (Mete Han, Orta Asya, ilk teşkilatlı devlet) ile Avrupa Hun (Attila, Avrupa, Kavimler Göçü) tarihsel olarak FARKLI devletlerdir; biri diğerinin batıya göç eden koludur, ama ayrı bir siyasi varlıktır.",
      },
      example: {
        prompt: "Kavimler Göçü'nü başlatan hangi Hun devletidir?",
        solutionLines: ["Bu olay Avrupa'da yaşanmıştır, Orta Asya'da değil."],
        answer: "Avrupa (Batı) Hun Devleti.",
      },
      miniConclusion: "Asya Hun ve Avrupa Hun'u ayırt ettik. Şimdi \"Türk\" adını devlet adı olarak ilk kullanan devlete geçelim.",
      miniChallenge: {
        question: "Mete Han hangi Hun devletinin hükümdarıdır?",
        answer: "Asya (Büyük) Hun Devleti.",
      },
    },
    {
      step: 4,
      title: "I. Kök Türk Devleti: Türk Adını İlk Kullanan Devlet",
      pattern: "rule-first",
      bridge: "Asya Hun ilk teşkilatlı devletti — peki devlet adında \"Türk\" kelimesi ilk ne zaman geçti?",
      rule: "I. Kök Türk (Göktürk) Devleti, \"Türk\" adını DEVLET ADI olarak İLK kullanan Türk devletidir. Bumin Kağan tarafından kurulmuştur.",
      why: [
        "Önceki devletlerin adında \"Türk\" kelimesi geçmiyordu.",
        "Bu, Asya Hun'un \"ilk teşkilatlı\" unvanından FARKLI bir ilktir.",
      ],
      diagram: GokturkFirstNameDiagram(),
      diagramCaption: "I. Kök Türk Devleti (Bumin Kağan) — \"Türk\" adını devlet adı olarak ilk kullanan.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Türk\" adını devlet adı olarak ilk kullanan devlet hangisidir?",
        solutionLines: ["Bumin Kağan tarafından kurulmuştur."],
        answer: "I. Kök Türk (Göktürk) Devleti.",
      },
      miniConclusion: "Kök Türk, Türk adını ilk kullanan devlettir. Şimdi bu devletin en ünlü yazılı belgelerinin hangi döneme ait olduğunu keşfedelim.",
      miniChallenge: {
        question: "I. Kök Türk Devleti'ni kim kurmuştur?",
        answer: "Bumin Kağan.",
      },
    },
    {
      step: 5,
      title: "Keşif: Orhun Yazıtları Hangi Döneme Ait?",
      pattern: "discovery",
      bridge: "Orhun Yazıtları, Bumin Kağan'ın kurduğu I. Kök Türk döneminden mi kalmıştır?",
      rule: "Orhun (Göktürk) Yazıtları, I. Kök Türk değil, II. KÖK TÜRK döneminden (Bilge Kağan, Kültigin, Tonyukuk) kalmıştır. Türklerin İLK YAZILI belgeleridir.",
      why: [
        "I. Kök Türk henüz yazılı bir belge bırakmamıştır.",
        "Devlet parçalanınca II. Kök Türk'te Orhun Yazıtları dikildi.",
      ],
      diagram: OrhunYazitlariTimelineDiagram(),
      diagramCaption: "I. Kök Türk (Bumin Kağan) → II. Kök Türk (Bilge Kağan, Kültigin, Tonyukuk) → Orhun Yazıtları burada.",
      example: {
        prompt: "Orhun Yazıtları'nda adı geçen üç önemli isim kimdir?",
        solutionLines: ["Bu isimler II. Kök Türk dönemine aittir, I. Kök Türk'e değil."],
        answer: "Bilge Kağan, Kültigin ve Tonyukuk.",
      },
      miniConclusion: "Orhun Yazıtları II. Kök Türk dönemine, Türklerin ilk yazılı belgesi olarak aittir. Şimdi Asya Hun ile Kök Türk'ün \"ilk\"lerini net biçimde ayıralım.",
      miniChallenge: {
        question: "Orhun Yazıtları I. Kök Türk mü yoksa II. Kök Türk dönemine mi aittir?",
        answer: "II. Kök Türk dönemine (Bilge Kağan, Kültigin, Tonyukuk).",
      },
    },
    {
      step: 6,
      title: "İlk Teşkilatlı Devlet vs Türk Adını İlk Kullanan Devlet",
      pattern: "misconception",
      bridge: "\"İlk Türk devleti hangisidir?\" sorusuna tek bir cevap yeterli midir?",
      rule: "Asya Hun (İLK TEŞKİLATLI devlet) ile Kök Türk (\"TÜRK\" ADINI İLK kullanan devlet) FARKLI \"ilk\"lerdir. Soru hangi \"ilk\"i sorduğunu netleştirmeden ikisi birbirinin yerine kullanılamaz.",
      why: [
        "\"İlk teşkilatlı devlet\" sorusunun cevabı Asya Hun'dur.",
        "\"Türk adını ilk kullanan\" sorusunun cevabı Kök Türk'tür.",
      ],
      diagram: FirstOrganizedVsFirstNameTrapDiagram(),
      diagramCaption: "Asya Hun (ilk teşkilatlı) vs Kök Türk (Türk adını ilk kullanan) — iki ayrı \"ilk\".",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"En eski/ilk Türk devleti sorulduğunda her zaman aynı cevap (Asya Hun ya da Kök Türk) doğrudur.\"",
        whyWrong: "Soru \"teşkilatlı olma\" açısından soruyorsa cevap Asya Hun'dur; \"Türk adını kullanma\" açısından soruyorsa cevap Kök Türk'tür. İki farklı ölçüt, iki farklı doğru cevap üretir.",
      },
      example: {
        prompt: "\"Devlet adında ilk kez 'Türk' kelimesi hangi devlette geçmiştir?\" sorusunun cevabı nedir?",
        solutionLines: ["Bu soru teşkilatlılığı değil, adlandırmayı sorguluyor."],
        answer: "I. Kök Türk (Göktürk) Devleti.",
      },
      miniConclusion: "Sorunun hangi \"ilk\"i aradığına dikkat etmek gerekir. Şimdi göçebelikten yerleşik hayata geçen ilk topluluğa, Uygurlara bakalım.",
      miniChallenge: {
        question: "\"İlk düzenli Türk ordusu hangi devlette kurulmuştur?\" sorusunun cevabı nedir?",
        answer: "Asya Hun Devleti (Mete Han, onluk sistem).",
      },
    },
    {
      step: 7,
      title: "Uygurlar: Yerleşik Hayata Geçen İlk Türk Topluluğu",
      pattern: "rule-first",
      bridge: "Asya Hun ve Kök Türk konargöçerdi — peki ilk kez toprağa yerleşen Türk topluluğu hangisidir?",
      rule: "Uygurlar, konargöçer yaşamdan YERLEŞİK hayata geçen İLK Türk topluluğudur. Matbaa ve kâğıdı kullanmışlar, 18 harfli kendi alfabelerini oluşturmuşlardır.",
      why: [
        "Önceki devletler konargöçerdi; Uygurlar toprağa yerleşti.",
        "Yerleşik hayat matbaa ve kâğıt kullanımını mümkün kıldı.",
      ],
      diagram: UygurFirstSettledDiagram(),
      diagramCaption: "Uygurlar: yerleşik hayata geçen ilk topluluk — matbaa, kâğıt, 18 harfli alfabe.",
      badges: ["temel-kural"],
      example: {
        prompt: "Göçebelikten yerleşik düzene geçişin sembolü kabul edilen Türk topluluğu hangisidir?",
        solutionLines: ["Bu topluluk aynı zamanda matbaa ve kâğıdı kullanmıştır."],
        answer: "Uygurlar.",
      },
      miniConclusion: "Uygurlar yerleşik hayata geçen ilk topluluktur — bu, Asya Hun'un teşkilatlılık \"ilk\"inden farklı bir \"ilk\"tir. Şimdi devlet yönetimi ve ordu yapısına genel olarak bakalım.",
      miniChallenge: {
        question: "Uygurların kültür alanındaki iki önemli katkısı nedir?",
        answer: "Matbaa ve kâğıdı kullanmaları; 18 harfli kendi alfabelerini oluşturmaları.",
      },
    },
    {
      step: 8,
      title: "Devlet Yönetimi ve Ordu",
      pattern: "rule-first",
      bridge: "Tüm bu devletlerin ortak yönetim ve ordu ilkeleri nelerdi?",
      rule: "İslamiyet öncesi Türk devletlerinde yönetim KAĞAN ve KUT anlayışına (yönetme yetkisinin Gök Tanrı'dan geldiği inancı) dayanır; KURULTAY danışma meclisidir. Ordu ise Mete Han'ın ONLUK SİSTEMİNE ve ORDU-MİLLET anlayışına dayanır.",
      why: [
        "\"Kut\", kağanın yetkisinin Gök Tanrı'dan geldiğini ifade eder.",
        "Kurultay, mutlak değil paylaşılan bir yönetimi gösterir.",
      ],
      diagram: StateAndArmyDiagram(),
      diagramCaption: "Kağan+kut, kurultay, ikili teşkilat (yönetim) — onluk sistem, ordu-millet (ordu).",
      example: {
        prompt: "İslamiyet öncesi Türklerde devlet, doğu ve batı olmak üzere nasıl yönetilirdi?",
        solutionLines: ["Bu yapı tek merkezli değil, ikiye bölünmüş bir yönetimdi."],
        answer: "İkili teşkilat (doğu-batı yönetimi) ile.",
      },
      miniConclusion: "Yönetim kut ve kurultaya, ordu ise onluk sisteme ve ordu-millet anlayışına dayanır. Şimdi Göktürk ve Uygur alfabelerinin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Türklerde yönetme yetkisinin Gök Tanrı'dan geldiği inanışına ne denir?",
        answer: "Kut anlayışı.",
      },
    },
    {
      step: 9,
      title: "Göktürk Alfabesi vs Uygur Alfabesi",
      pattern: "misconception",
      bridge: "Orhun Yazıtları hangi alfabeyle yazılmıştır — Göktürk mü, Uygur mu?",
      rule: "Göktürk alfabesi ile Uygur alfabesi FARKLI alfabelerdir. Orhun Yazıtları GÖKTÜRK alfabesiyle yazılmıştır; Uygur alfabesi ise Uygurların kendi döneminde geliştirdiği 18 harfli AYRI bir alfabedir.",
      why: [
        "Göktürk alfabesi Orhun Yazıtları'nda (II. Kök Türk) kullanıldı.",
        "Uygur alfabesi daha sonra, ayrı bir 18 harfli sistemdir.",
      ],
      diagram: GokturkVsUygurAlphabetTrapDiagram(),
      diagramCaption: "Göktürk alfabesi (Orhun Yazıtları) vs Uygur alfabesi (18 harf) — iki ayrı yazı sistemi.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Orhun Yazıtları, Uygurların geliştirdiği 18 harfli alfabeyle yazılmıştır.\"",
        whyWrong: "Orhun Yazıtları GÖKTÜRK alfabesiyle, II. Kök Türk döneminde yazılmıştır. Uygur alfabesi ayrı, daha sonraki bir dönemde geliştirilen 18 harfli bir yazı sistemidir; ikisi karıştırılmamalıdır.",
      },
      example: {
        prompt: "18 harfli alfabe hangi Türk topluluğuna aittir?",
        solutionLines: ["Bu alfabe Orhun Yazıtları'nın alfabesinden farklıdır."],
        answer: "Uygurlara (Uygur alfabesi).",
      },
      miniConclusion: "Göktürk alfabesi Orhun Yazıtları'na, Uygur alfabesi ise 18 harfle Uygurlara aittir. Şimdi din, yazı ve takvim konusunu bir arada toparlayalım.",
      miniChallenge: {
        question: "Orhun Yazıtları hangi alfabeyle yazılmıştır?",
        answer: "Göktürk alfabesiyle.",
      },
    },
    {
      step: 10,
      title: "Din, Yazı ve Takvim",
      pattern: "rule-first",
      bridge: "İslamiyet öncesi Türklerin inanç ve zaman anlayışı nasıldı?",
      rule: "İslamiyet öncesi Türkler temelde GÖK TANRI (Tengri) inancına sahipti; ölümden sonra yaşam inancı KURGAN (mezar) ve BALBAL (mezar taşı) geleneğini doğurdu. Zaman ölçümünde 12 HAYVANLI TÜRK TAKVİMİ kullanıldı. Ancak Türkler tek bir dine bağlı kalmadı; Budizm, Manihaizm, Musevilik gibi pek çok dini de benimsedi.",
      why: [
        "Ölülerin kurganlara gömülüp balbal dikilmesi ahiret inancını gösterir.",
        "Türkler zamanla Budizm, Manihaizm, Musevilik de benimsemiştir.",
      ],
      diagram: ReligionWritingCalendarDiagram(),
      diagramCaption: "Gök Tanrı, kurgan/balbal, 12 Hayvanlı Takvim — ama tek din değil, dinî çeşitlilik var.",
      badges: ["temel-kural"],
      example: {
        prompt: "İslamiyet öncesi Türklerin tek bir dine bağlı kaldığı doğru mudur?",
        solutionLines: ["Türkler farklı dönemlerde farklı dinler benimsemiştir."],
        answer: "Hayır; Gök Tanrı dışında Budizm, Manihaizm, Musevilik gibi dinler de benimsenmiştir.",
      },
      miniConclusion: "Gök Tanrı temel inançtı ama tek din değildi; kurgan-balbal ve 12 Hayvanlı Takvim bu kültürün izleridir. Şimdi tüm bu \"ilk\"leri kronolojik sırayla bir arada test edelim.",
      miniChallenge: {
        question: "İslamiyet öncesi Türklerin mezarlarına ve mezar taşlarına ne ad verilir?",
        answer: "Kurgan (mezar) ve balbal (mezar taşı).",
      },
    },
    {
      step: 11,
      title: "Genel 'İlk'ler Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Asya Hun, Kavimler Göçü, Kök Türk ve Uygur — bu dört \"ilk\"i kronolojik sırayla eşleştirebilir misin?",
      rule: "Bu dönemin \"ilk\"leri KRONOLOJİK bir sıra izler ve her biri FARKLI bir alanın (devlet yapısı, tarihsel kırılma, adlandırma, yaşam biçimi) \"ilk\"idir; birbirinin yerine kullanılmaz.",
      why: [
        "Asya Hun (ilk teşkilatlı) kronolojik olarak en erken gelir.",
        "Kök Türk (ad) ve Uygur (yerleşik), sonraki iki farklı ilktir.",
      ],
      diagram: FinalFirstsWorkedDiagram(),
      diagramCaption: "Asya Hun (ilk teşkilatlı) → 375 Kavimler Göçü → Kök Türk (Türk adı ilk) → Uygur (yerleşik ilk).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"İlk yazılı belge\", \"ilk düzenli ordu\" ve \"ilk teşkilatlı devlet\" unvanları sırasıyla hangilerine aittir?",
        solutionLines: ["Her unvan farklı bir konuya (yazı, ordu, devlet yapısı) işaret eder."],
        answer: "Orhun Yazıtları (yazı), Mete Han/Asya Hun (ordu), Asya Hun (devlet yapısı).",
      },
      miniConclusion: "İslamiyet Öncesi Türk Tarihi konusunu tamamladın! Asya Hun'dan Kavimler Göçü'ne, Kök Türk'ten Uygurlara kadar tüm \"ilk\"lerin zincirini kurdun — her birinin FARKLI bir alana ait olduğunu gördün.",
      miniChallenge: {
        question: "Yerleşik hayata geçen ilk Türk topluluğu hangisidir?",
        answer: "Uygurlar.",
      },
    },
  ],
  finalSummary: [
    "Asya (Büyük) Hun Devleti ilk teşkilatlı Türk devletidir; Mete Han onluk sistemle ilk düzenli orduyu kurmuştur.",
    "375'teki Kavimler Göçü, Avrupa Hunlarının baskısıyla başlamış; İlk Çağ'ı kapatıp Orta Çağ'ı açmıştır (Attila, Avrupa Hun'un hükümdarıdır — Mete Han'la karıştırılmamalı).",
    "I. Kök Türk Devleti (Bumin Kağan), \"Türk\" adını devlet adı olarak ilk kullanan devlettir — bu, Asya Hun'un \"ilk teşkilatlılık\" unvanından farklı bir \"ilk\"tir.",
    "Orhun Yazıtları, I. değil II. Kök Türk döneminden (Bilge Kağan, Kültigin, Tonyukuk) kalan, Türklerin ilk yazılı belgeleridir; Göktürk alfabesiyle yazılmıştır (Uygur alfabesi değil).",
    "Uygurlar, yerleşik hayata geçen ilk Türk topluluğudur; matbaa, kâğıt ve 18 harfli kendi alfabelerini kullanmışlardır.",
    "Yönetim kağan+kut inancı ve kurultaya, ordu ise onluk sisteme ve ordu-millet anlayışına dayanır.",
    "Gök Tanrı (Tengri) temel inançtı, kurgan/balbal ve 12 Hayvanlı Takvim bu kültüre aittir — ama Türkler tek bir dine bağlı kalmamış, Budizm, Manihaizm, Musevilik gibi dinleri de benimsemiştir.",
  ],
};
