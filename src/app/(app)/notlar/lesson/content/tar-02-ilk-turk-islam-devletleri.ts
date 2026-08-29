import {
  BuyukSelcukluFoundingDiscoveryDiagram,
  DandanakanVsMalazgirtTrapDiagram,
  FinalWorksTimelineWorkedDiagram,
  FirstMuslimCommunityVsStateTrapDiagram,
  GazneliSultanFirstDiagram,
  KarahanlilarFirstMuslimStateDiagram,
  KutadguBiligVsDivanLugatTrapDiagram,
  MalazgirtCauseEffectDiagram,
  NizamulmulkDiagram,
  StateAndCultureStructureDiagram,
  TalasCauseEffectDiagram,
  TurkIslamMasterTimelineDiagram,
} from "../diagrams/ilk-turk-islam-devletleri-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-02-ilk-turk-islam-devletleri.md'den elle türetildi (bilgi kaybı yok).
 * 3 alt konu (İslamiyeti Kabul, İlk Devletler, Kültür-Uygarlık) 11 bölümle
 * işlendi. Pattern sırası: rule-first(1) → rule-first(2) →
 * misconception(3) → rule-first(4) → discovery(5) → misconception(6) →
 * rule-first(7) → rule-first(8) → misconception(9) → rule-first(10) →
 * worked-question(11) — art arda en fazla 2 aynı pattern (1,2 ve 7,8).
 */
export const tar02IlkTurkIslamDevletleriLesson: LessonContent = {
  hero: {
    title: "İlk Türk-İslam Devletleri",
    oneLiner:
      "Türklerin İslamiyete geçişinden Malazgirt'e kadar zincirleme bir dönüşüm — her savaş, her devlet ve her eser birbirine neden-sonuçla bağlanır.",
    importance: "Orta",
  },
  overviewDiagram: TurkIslamMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Talas Savaşı (751): Dönüm Noktası",
      pattern: "rule-first",
      rule: "751'deki Talas Savaşı, Araplar (Abbasiler) ile Çinliler arasında yaşanmıştır; Karluk Türklerinin Arapların yanında yer alması Arap zaferini sağlamış ve TÜRK-İSLAM YAKINLAŞMASINI başlatmıştır.",
      why: [
        "Karlukların Arap tarafında olması Arap zaferini sağladı.",
        "En kalıcı sonuç: kâğıt bilgisinin İslam dünyasına yayılması.",
      ],
      diagram: TalasCauseEffectDiagram(),
      diagramCaption: "Neden (Karluklar Arap tarafında) → olay (Talas 751) → sonuç (Türk-İslam yakınlaşması, kâğıt yayıldı).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Talas Savaşı'nın en kalıcı kültürel sonucu nedir?",
        solutionLines: ["Bir üretim bilgisinin coğrafi olarak yayılmasıdır."],
        answer: "Kâğıdın İslam dünyasına yayılması.",
      },
      miniConclusion: "Talas Savaşı Türk-İslam yakınlaşmasının başlangıcıdır. Şimdi bu yakınlaşmanın ilk somut sonucuna, Karahanlılara bakalım.",
      miniChallenge: {
        question: "Talas Savaşı (751) kimler arasında olmuştur?",
        answer: "Araplar (Abbasiler) ile Çinliler arasında.",
      },
    },
    {
      step: 2,
      title: "Karahanlılar: İlk Müslüman Türk Devleti",
      pattern: "rule-first",
      bridge: "Talas'tan sonra Türkler İslamiyete yakınlaştı — peki İslamiyeti resmen kabul eden ilk Türk devleti hangisidir?",
      rule: "Karahanlılar (840), İLK MÜSLÜMAN Türk devletidir. Türkçeyi resmî dil olarak kullanmışlar; Kutadgu Bilig ve Divan-ı Lugati't-Türk gibi İLK Türk-İslam eserleri bu dönemde yazılmıştır.",
      why: [
        "İslamiyeti devlet dini yapan ilk örgütlü Türk yapısıdır.",
        "Bu dönemin eserleri Türk-İslam kültürünün ilk ürünleridir.",
      ],
      diagram: KarahanlilarFirstMuslimStateDiagram(),
      diagramCaption: "Karahanlılar (840): ilk Müslüman Türk devleti — Türkçe resmî dil, ilk Türk-İslam eserleri.",
      badges: ["temel-kural"],
      example: {
        prompt: "İlk Müslüman Türk devleti hangisidir ve hangi dili resmî dil yapmıştır?",
        solutionLines: ["840 yılında kurulmuştur."],
        answer: "Karahanlılar; Türkçeyi resmî dil yapmıştır.",
      },
      miniConclusion: "Karahanlılar ilk Müslüman TÜRK DEVLETİ'dir. Şimdi bu \"ilk\"in, ilk Müslüman TOPLULUK ile nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "İlk Müslüman Türk devleti hangisidir?",
        answer: "Karahanlılar (840).",
      },
    },
    {
      step: 3,
      title: "İlk Müslüman Topluluk vs İlk Müslüman Devlet",
      pattern: "misconception",
      bridge: "Karluklar da Karahanlılar da İslamiyetle anılıyor — aynı \"ilk\"e mi sahipler?",
      rule: "Karluklar İSLAMİYETİ KABUL EDEN İLK TÜRK TOPLULUĞUDUR; bir devlet değil, bir Türk boyudur. Karahanlılar ise İLK MÜSLÜMAN TÜRK DEVLETİDİR — örgütlü bir siyasi yapı.",
      why: [
        "Karluklar, Talas'ta İslamiyeti kabul eden ilk topluluktur.",
        "Karahanlılar, devlet düzeyinde örgütlenen ilk Müslüman yapıdır.",
      ],
      diagram: FirstMuslimCommunityVsStateTrapDiagram(),
      diagramCaption: "Karluklar (ilk Müslüman topluluk) vs Karahanlılar (ilk Müslüman devlet) — topluluk-devlet ayrımı.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İslamiyeti kabul eden ilk Türkler ile ilk Müslüman Türk devleti aynı şeydir (Karahanlılar).\"",
        whyWrong: "İslamiyeti kabul eden ilk Türk TOPLULUĞU Karluklardır; ilk Müslüman Türk DEVLETİ ise daha sonra kurulan Karahanlılardır. Topluluk olmak ile devlet kurmak farklı aşamalardır.",
      },
      example: {
        prompt: "Talas Savaşı'nda Araplar tarafında yer alan ve İslamiyeti ilk kabul eden Türk topluluğu hangisidir?",
        solutionLines: ["Bu bir devlet değil, bir Türk boyudur."],
        answer: "Karluklar.",
      },
      miniConclusion: "Karluklar topluluk, Karahanlılar devlet düzeyinde \"ilk\"tir. Şimdi \"Sultan\" unvanını ilk kullanan Türk hükümdarına bakalım.",
      miniChallenge: {
        question: "İslamiyeti kabul eden ilk Türk topluluğu hangisidir?",
        answer: "Karluklar.",
      },
    },
    {
      step: 4,
      title: "Gazneliler: Sultan Unvanını İlk Kullanan",
      pattern: "rule-first",
      bridge: "Karahanlılardan sonra kurulan bir başka Türk-İslam devleti, yönetici unvanında da bir \"ilk\" getirdi.",
      rule: "Gazneliler, Alp Tekin tarafından kurulmuştur. En güçlü hükümdarı Gazneli Mahmut, \"SULTAN\" unvanını kullanan İLK Türk hükümdarıdır; Hindistan'a düzenlediği seferlerle İslamiyeti bu bölgeye yaymıştır.",
      why: [
        "\"Sultan\" dinî ve siyasi otoriteyi birlikte taşıyan yeni unvandır.",
        "Hindistan seferleri İslamiyetin bu bölgeye yayılmasını sağladı.",
      ],
      diagram: GazneliSultanFirstDiagram(),
      diagramCaption: "Gazneliler (Alp Tekin) — Gazneli Mahmut, \"Sultan\" unvanını ilk kullanan Türk hükümdarı.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Sultan\" unvanını kullanan ilk Türk hükümdarı kimdir?",
        solutionLines: ["Bu hükümdar Hindistan'a seferler düzenlemiştir."],
        answer: "Gazneli Mahmut.",
      },
      miniConclusion: "Gazneli Mahmut Sultan unvanını ilk kullanan hükümdardır. Şimdi bir başka Türk-İslam devletinin, Büyük Selçuklu'nun nasıl kurulduğunu keşfedelim.",
      miniChallenge: {
        question: "Gazneli Devleti'ni kim kurmuştur?",
        answer: "Alp Tekin.",
      },
    },
    {
      step: 5,
      title: "Keşif: Büyük Selçuklu Nasıl Kuruldu?",
      pattern: "discovery",
      bridge: "Tuğrul Bey bağımsız bir devlet kurmak istiyordu — bunun için hangi devleti yenmesi gerekiyordu?",
      rule: "Büyük Selçuklu Devleti, Tuğrul Bey'in 1040'taki DANDANAKAN SAVAŞI'nda Gaznelileri yenmesiyle kurulmuştur. Devlet, Melikşah döneminde en geniş sınırlarına ulaşmıştır.",
      why: [
        "Bağımsızlık için önce Gaznelileri yenmek gerekiyordu.",
        "Zaferden sonra devlet Melikşah'ta en geniş sınırlara ulaştı.",
      ],
      diagram: BuyukSelcukluFoundingDiscoveryDiagram(),
      diagramCaption: "Dandanakan Savaşı (1040, Tuğrul Bey — Gazneliler) → Büyük Selçuklu Devleti kuruldu.",
      example: {
        prompt: "Büyük Selçuklu Devleti hangi savaşla, kime karşı kurulmuştur?",
        solutionLines: ["Bu savaş Selçukluları Gaznelilerden bağımsızlaştırmıştır."],
        answer: "Dandanakan Savaşı (1040) — Gaznelilere karşı.",
      },
      miniConclusion: "Dandanakan, Büyük Selçuklu'yu KURAN savaştır. Şimdi bu savaşın, Anadolu'yu AÇAN Malazgirt ile nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Büyük Selçuklu Devleti'nin en geniş sınırlara ulaştığı dönem hangi hükümdara aittir?",
        answer: "Melikşah dönemi.",
      },
    },
    {
      step: 6,
      title: "Dandanakan (1040) vs Malazgirt (1071)",
      pattern: "misconception",
      bridge: "İkisi de Selçuklu tarihinin dönüm noktası — ama aynı şeyi mi başarmışlar?",
      rule: "Dandanakan (1040) Büyük Selçuklu Devleti'ni KURAR (Gaznelilere karşı); Malazgirt (1071) ise Anadolu'nun kapılarını Türklere AÇAR (Bizans'a karşı). İkisi FARKLI sonuçlar doğurmuştur.",
      why: [
        "Dandanakan'da rakip Gaznelilerdir — sonuç bir DEVLETİN DOĞUŞU.",
        "Malazgirt'te rakip Bizans'tır — sonuç Anadolu'nun açılması.",
      ],
      diagram: DandanakanVsMalazgirtTrapDiagram(),
      diagramCaption: "Dandanakan (1040, kurar) vs Malazgirt (1071, açar) — iki farklı dönüm noktası.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Dandanakan ve Malazgirt aynı sonucu doğurmuş, ikisi de Anadolu'nun açılmasını sağlamıştır.\"",
        whyWrong: "Dandanakan (1040) Gaznelilere karşı kazanılmış ve Büyük Selçuklu'yu KURMUŞTUR; Malazgirt (1071) ise Bizans'a karşı kazanılmış ve Anadolu'yu Türklere AÇMIŞTIR. Sonuçları temelde farklıdır.",
      },
      example: {
        prompt: "Anadolu'nun kapılarının Türklere açıldığı savaş hangisidir?",
        solutionLines: ["Bu savaşın rakibi Bizans'tır, Gazneliler değil."],
        answer: "Malazgirt Savaşı (1071).",
      },
      miniConclusion: "Dandanakan kurar, Malazgirt açar. Şimdi Malazgirt'in tam sonucuna, Anadolu'nun Türkleşmesine bakalım.",
      miniChallenge: {
        question: "Dandanakan Savaşı hangi devlete karşı kazanılmıştır?",
        answer: "Gaznelilere karşı.",
      },
    },
    {
      step: 7,
      title: "Malazgirt Savaşı: Anadolu'nun Kapıları Açıldı",
      pattern: "rule-first",
      bridge: "Malazgirt'in Selçuklu tarihindeki en büyük sonucu neydi?",
      rule: "1071 Malazgirt Savaşı'nda Alparslan, Bizans'ı yenerek ANADOLU'NUN KAPILARINI Türklere açmıştır; Anadolu'nun Türkleşmesi bu tarihle başlamıştır.",
      why: [
        "Bizans yenilgisi Anadolu'yu Türk akınlarına açık bıraktı.",
        "\"Vatan\" oluşu ayrı bir aşamadır — 1176 Miryokefalon ile pekişir.",
      ],
      diagram: MalazgirtCauseEffectDiagram(),
      diagramCaption: "Malazgirt (1071, Alparslan-Bizans) → Anadolu'nun kapıları açıldı → Anadolu'nun Türkleşmesi başladı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Anadolu'nun Türklere \"vatan\" olarak pekiştiği savaş hangisidir?",
        solutionLines: ["Bu, Malazgirt'ten sonra gerçekleşen ayrı bir savaştır."],
        answer: "Miryokefalon Savaşı (1176).",
      },
      miniConclusion: "Malazgirt Anadolu'yu açtı, Miryokefalon vatan yaptı. Şimdi Selçuklu'nun ünlü vezirine, Nizamülmülk'e bakalım.",
      miniChallenge: {
        question: "Malazgirt Savaşı kimler arasında olmuştur?",
        answer: "Alparslan (Selçuklu) ile Bizans arasında.",
      },
    },
    {
      step: 8,
      title: "Nizamülmülk: Nizamiye Medreseleri ve Siyasetname",
      pattern: "rule-first",
      bridge: "Selçuklu'nun eğitim ve düşünce mirasını kim şekillendirdi?",
      rule: "Nizamülmülk, Selçuklu veziri olarak NİZAMİYE MEDRESELERİNİ kurmuş, ayrıca SİYASETNAME adlı eseri yazmıştır. Bu iki katkı AYNI KİŞİYLE ilişkilidir.",
      why: [
        "Nizamiye Medreseleri devlet için memur/din adamı yetiştirir.",
        "Siyasetname yöneticilere yol gösteren bir eserdir.",
      ],
      diagram: NizamulmulkDiagram(),
      diagramCaption: "Nizamülmülk: Nizamiye Medreseleri (eğitim) + Siyasetname (eser) — aynı kişi.",
      example: {
        prompt: "Nizamiye Medreselerini kuran ve Siyasetname'yi yazan kişi kimdir?",
        solutionLines: ["Bu kişi Selçuklu Devleti'nin vezirlerinden biridir."],
        answer: "Nizamülmülk.",
      },
      miniConclusion: "Nizamülmülk hem medrese kurmuş hem eser yazmıştır. Şimdi bu dönemin en çok karıştırılan iki eserine, Kutadgu Bilig ve Divan-ı Lugati't-Türk'e bakalım.",
      miniChallenge: {
        question: "Siyasetname adlı eserin yazarı kimdir?",
        answer: "Nizamülmülk.",
      },
    },
    {
      step: 9,
      title: "Kutadgu Bilig vs Divan-ı Lugati't-Türk",
      pattern: "misconception",
      bridge: "Karahanlı döneminin bu iki ünlü eserinin yazarları sık sık karıştırılır.",
      rule: "Kutadgu Bilig, YUSUF HAS HACİP tarafından yazılmış ilk siyasetname türü eserdir. Divan-ı Lugati't-Türk ise KAŞGARLI MAHMUT tarafından yazılmış İLK TÜRKÇE SÖZLÜK/ANSİKLOPEDİDİR.",
      why: [
        "Kutadgu Bilig ideal yöneticiyi anlatan ilk siyasetnamedir.",
        "Divan-ı Lugati't-Türk, Türkçeyi Araplara öğreten ilk sözlüktür.",
      ],
      diagram: KutadguBiligVsDivanLugatTrapDiagram(),
      diagramCaption: "Kutadgu Bilig (Yusuf Has Hacip, siyasetname) vs Divan-ı Lugati't-Türk (Kaşgarlı Mahmut, sözlük).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Kutadgu Bilig ile Divan-ı Lugati't-Türk aynı yazara aittir, ikisi de bir sözlüktür.\"",
        whyWrong: "Kutadgu Bilig'in yazarı Yusuf Has Hacip'tir ve bir siyasetnamedir; Divan-ı Lugati't-Türk'ün yazarı ise Kaşgarlı Mahmut'tur ve ilk Türkçe sözlüktür. İki eser hem yazar hem tür bakımından farklıdır.",
      },
      example: {
        prompt: "İlk Türkçe sözlük/ansiklopedi kabul edilen eser hangisidir ve yazarı kimdir?",
        solutionLines: ["Bu eser Türkçe kelimeleri Araplara öğretmek için yazılmıştır."],
        answer: "Divan-ı Lugati't-Türk; yazarı Kaşgarlı Mahmut.",
      },
      miniConclusion: "Kutadgu Bilig ve Divan-ı Lugati't-Türk farklı yazarlara, farklı türlere aittir. Şimdi bu devletlerin ortak devlet ve kültür yapısına bakalım.",
      miniChallenge: {
        question: "Kutadgu Bilig'in yazarı kimdir?",
        answer: "Yusuf Has Hacip.",
      },
    },
    {
      step: 10,
      title: "Devlet ve Kültür Yapısı",
      pattern: "rule-first",
      bridge: "Bu üç devletin (Karahanlı, Gazneli, Selçuklu) ortak yönetim ve kültür ilkeleri nelerdi?",
      rule: "İlk Türk-İslam devletlerinde yönetici SULTAN unvanını taşır; toprak ve askerlik İKTA SİSTEMİYLE, devlet işleri DİVAN TEŞKİLATIYLA yürütülür. Eğitim ise MEDRESELER üzerinden verilir — bu yapı İslami-Türk sentezidir.",
      why: [
        "İkta, toprağı asker yetiştirme karşılığı görevlilere dağıtır.",
        "Divan teşkilatı devlet işlerini ayrı birimlerce yürütür.",
      ],
      diagram: StateAndCultureStructureDiagram(),
      diagramCaption: "Sultan, ikta sistemi, divan teşkilatı, medrese — İslami-Türk sentezinin dört unsuru.",
      badges: ["temel-kural"],
      example: {
        prompt: "İlk Türk-İslam devletlerinde toprak ve asker düzenini sağlayan sistem hangisidir?",
        solutionLines: ["Bu sistem toprağı görev karşılığında dağıtır."],
        answer: "İkta sistemi.",
      },
      miniConclusion: "Sultan, ikta, divan ve medrese İslami-Türk sentezinin temel taşlarıdır. Şimdi tüm bu \"ilk\"leri kronolojik sırayla bir arada test edelim.",
      miniChallenge: {
        question: "Devlet işlerinin farklı birimlerce yürütüldüğü merkezi yapıya ne denir?",
        answer: "Divan teşkilatı.",
      },
    },
    {
      step: 11,
      title: "Genel Eser-Yazar-Devlet Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Talas'tan Malazgirt'e kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Bu dönemin tüm \"ilk\"leri ve olayları KRONOLOJİK bir zincir oluşturur: her tarih AYRI bir devlete/olaya işaret eder ve birbirinin yerine kullanılamaz.",
      why: [
        "751 Talas → yakınlaşma; 840 Karahanlı → ilk Müslüman devlet.",
        "1040 Dandanakan → kuruluş; 1071 Malazgirt → Anadolu açıldı.",
      ],
      diagram: FinalWorksTimelineWorkedDiagram(),
      diagramCaption: "751 Talas → 840 Karahanlı → 1040 Dandanakan → 1071 Malazgirt — kronolojik zincir.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Sultan\" unvanını ilk kullanan hükümdar ile Nizamiye Medreselerini kuran vezir hangi devletlere aittir?",
        solutionLines: ["Biri Gazneli, diğeri Selçuklu dönemine aittir."],
        answer: "Gazneli Mahmut (Gazneliler), Nizamülmülk (Büyük Selçuklu).",
      },
      miniConclusion: "İlk Türk-İslam Devletleri konusunu tamamladın! Talas'tan Malazgirt'e, Karahanlılardan Selçuklu'ya kadar tüm zinciri kurdun — her tarihin, her eserin FARKLI bir \"ilk\"e ait olduğunu gördün.",
      miniChallenge: {
        question: "Büyük Selçuklu Devleti'ni kim, hangi savaşla kurmuştur?",
        answer: "Tuğrul Bey, Dandanakan Savaşı (1040) ile.",
      },
    },
  ],
  finalSummary: [
    "751 Talas Savaşı (Arap-Çin), Karlukların Arap tarafında yer almasıyla Türk-İslam yakınlaşmasını başlattı; kâğıt İslam dünyasına yayıldı.",
    "Karluklar İslamiyeti kabul eden ilk Türk TOPLULUĞU, Karahanlılar (840) ise ilk Müslüman Türk DEVLETİdir; Türkçeyi resmî dil yapmışlardır.",
    "Gazneliler'in (Alp Tekin) en güçlü hükümdarı Gazneli Mahmut, \"Sultan\" unvanını kullanan ilk Türk hükümdarıdır.",
    "Büyük Selçuklu Devleti, Tuğrul Bey'in 1040 Dandanakan Savaşı'yla Gaznelileri yenmesiyle KURULMUŞ; 1071 Malazgirt Savaşı'yla (Alparslan-Bizans) Anadolu'nun kapıları AÇILMIŞTIR.",
    "Nizamülmülk, Nizamiye Medreselerini kurmuş ve Siyasetname'yi yazmıştır.",
    "Kutadgu Bilig (Yusuf Has Hacip, siyasetname) ile Divan-ı Lugati't-Türk (Kaşgarlı Mahmut, ilk Türkçe sözlük) farklı yazarlara ve türlere aittir.",
    "Devlet yapısı Sultan, ikta sistemi, divan teşkilatı ve medreseden oluşan İslami-Türk sentezine dayanır.",
  ],
};
