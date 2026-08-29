import {
  ApostropheDiagram,
  ColonEllipsisDiagram,
  CommaBasicDiagram,
  CommaBeforeConjunctionTrapDiagram,
  CommaMeaningDiagram,
  CommaVsSemicolonTrapDiagram,
  FinalPunctuationWorkedDiagram,
  QuoteQuestionExclamationDiagram,
  SemicolonDiagram,
} from "../diagrams/noktalama-isaretleri-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-07-noktalama-isaretleri.md'den elle türetildi (bilgi kaybı yok).
 * Sprint direktifi: cümle → renkli işaretleme → neden → sonuç zinciri.
 * Pattern sırası: rule-first(1) → worked-question(2) → misconception(3) →
 * rule-first(4) → misconception(5) → rule-first(6) → rule-first(7) →
 * worked-question(8) → worked-question(9) — art arda en fazla 2 aynı
 * pattern (6,7 ve 8,9).
 */
export const trk07NoktalamaIsaretleriLesson: LessonContent = {
  hero: {
    title: "Noktalama İşaretleri",
    oneLiner:
      "TDK kurallarına dayanan, düzenli sorulan bir konu. Her işaretin kendi cümlesi, kendi rengi, kendi nedeni ve kendi sonucu vardır — en sık virgül ile noktalı virgül test edilir.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Virgülün Temel İşlevi",
      pattern: "rule-first",
      rule: "Virgül, bir cümlede EŞ GÖREVLİ (sıralı) ögeleri ve sıralı cümleleri birbirinden AYIRIR.",
      why: [
        "\"Kırmızı, sarı, mavi\" örneğinde üç renk adı aynı görevi (sayılan nesneler) üstlenir; virgül bu listeyi net okunur kılar.",
        "Virgül olmadan bu tür bir sıralama okuyucuda hangi ögenin nerede bittiğine dair belirsizlik yaratır.",
        "Aynı mantık, birbiri ardına sıralanan cümlelerde de geçerlidir; her cümle kendi virgülüyle ayrılır.",
      ],
      diagram: CommaBasicDiagram(),
      diagramCaption: "\"kırmızı, sarı, mavi\": eş görevli ögeler virgülle ayrılır, liste net okunur.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Elma armut ve muz aldım.\" cümlesinde virgül eksik midir?",
        solutionLines: ["Üç eş görevli öge (meyve adları) sıralanıyor."],
        answer: "Evet, \"Elma, armut ve muz aldım.\" olmalıdır.",
      },
      miniConclusion: "Virgül, eş görevli ögeleri ve sıralı cümleleri ayırır. Şimdi virgülün bir cümlenin anlamını nasıl tamamen değiştirebileceğine bakalım.",
      miniChallenge: {
        question: "\"Kalem defter ve silgi getir.\" cümlesine virgül nereye eklenmelidir?",
        answer: "\"Kalem, defter ve silgi getir.\" (kalem'den sonra).",
      },
    },
    {
      step: 2,
      title: "Virgül Anlam Karışıklığını Önler",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"İhtiyar, adama baktı.\" ile \"İhtiyar adama baktı.\" aynı şeyi mi anlatır?",
      rule: "Virgül, cümledeki ÖZNEYİ veya ANLAM BİRİMİNİ netleştirerek olası KARIŞIKLIĞI önler; virgülün varlığı/yokluğu anlamı tamamen DEĞİŞTİREBİLİR.",
      why: [
        "\"İhtiyar, adama baktı.\" cümlesinde virgül \"ihtiyar\"ı özne yapar: yaşlı biri, (başka) bir adama baktı.",
        "\"İhtiyar adama baktı.\" cümlesinde ise virgül olmadığından \"ihtiyar adam\" bir TAMLAMA hâline gelir: biri, o yaşlı adama baktı.",
        "Bu örnek, virgülün yalnızca bir duraklama işareti olmadığını, cümlenin GRAMER YAPISINI belirleyen kritik bir araç olduğunu gösterir.",
      ],
      diagram: CommaMeaningDiagram(),
      diagramCaption: "\"İhtiyar, adama baktı\" (özne: ihtiyar) vs \"İhtiyar adama baktı\" (tamlama: ihtiyar adam).",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Yaşlı, kadına yardım etti.\" ile \"Yaşlı kadına yardım etti.\" cümleleri aynı anlama mı gelir?",
        solutionLines: ["Virgüllü cümlede özne 'yaşlı' biridir; virgülsüzde 'yaşlı kadın' bir tamlamadır."],
        answer: "Hayır, farklıdır (özne değişir).",
      },
      miniConclusion: "Virgül, anlamı belirleyen bir gramer aracıdır. Şimdi virgülün ASLA kullanılmadığı bir yere, \"ki/de-da/mi\" öncesine bakalım.",
      miniChallenge: {
        question: "\"Genç, adama seslendi.\" ile \"Genç adama seslendi.\" cümleleri aynı mıdır?",
        answer: "Hayır — biri özne (genç biri), diğeri tamlamadır (genç adam).",
      },
    },
    {
      step: 3,
      title: "\"ki/de-da/mi\" Öncesi Virgül Tuzağı",
      pattern: "misconception",
      bridge: "\"Duydum, ki gelmişsin.\" cümlesinde virgül doğru yere mi konmuş?",
      rule: "\"ki\", \"de/da\" ve \"mi\" bağlaçlarından/eklerinden ÖNCE virgül KONMAZ; bu, virgül sorularının en sık test edilen çeldiricisidir.",
      why: [
        "\"Duydum ki gelmişsin.\" cümlesinde \"ki\" iki yargıyı doğal bir akışla bağlar; araya virgül koymak bu akışı gereksiz yere BÖLER.",
        "TDK kuralı gereği bu bağlaçlardan önce durma/ayırma işareti kullanılmaz, çünkü onlar zaten cümleyi kendi başına bağlayan sözcüklerdir.",
        "Bu kural, virgülün \"her duraklamada kullanılır\" şeklindeki yaygın ama yanlış varsayımını çürütür.",
      ],
      diagram: CommaBeforeConjunctionTrapDiagram(),
      diagramCaption: "\"Duydum, ki gelmişsin\" yanlış; \"Duydum ki gelmişsin\" doğru — ki öncesi virgül yok.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'ki, de/da, mi' gibi bağlaçlardan önce de, tıpkı diğer bağlaçlar gibi (ama, fakat) virgül konabilir.\"",
        whyWrong: "\"Ki, de/da, mi\" bağlaçları/ekleri özel bir kategoridir; bunlardan ÖNCE virgül KONMAZ. Bu kural yalnızca bu üçlü için geçerlidir, \"ama/fakat\" gibi diğer bağlaçlarla karıştırılmamalıdır.",
      },
      example: {
        prompt: "\"Sen de, gel.\" cümlesindeki virgül doğru mudur?",
        solutionLines: ["\"de\" bağlacından önce virgül konmamalıdır."],
        answer: "Hayır, doğrusu \"Sen de gel.\"dir (virgülsüz).",
      },
      miniConclusion: "\"Ki, de/da, mi\" öncesi virgül konmaz. Şimdi virgülden farklı bir işaret olan noktalı virgüle bakalım.",
      miniChallenge: {
        question: "\"Geldin, mi?\" cümlesindeki virgül doğru mudur?",
        answer: "Hayır, doğrusu \"Geldin mi?\"dir (virgülsüz).",
      },
    },
    {
      step: 4,
      title: "Noktalı Virgülün İki Kullanımı",
      pattern: "rule-first",
      bridge: "\"Erken kalktı; işe yetişti.\" cümlesinde neden nokta değil de noktalı virgül kullanılmış?",
      rule: "Noktalı virgül iki durumda kullanılır: (1) kendi içinde VİRGÜLLE ayrılmış GRUPLARI birbirinden ayırmak, (2) anlamca birbirine BAĞLI bağımsız cümleleri ayırmak.",
      why: ["\"Erken kalktı; işe yetişti.\" iki ayrı, bağımsız cümledir ama aralarında güçlü bir NEDEN-SONUÇ bağı vardır — nokta bu bağı kaybettirebilir, noktalı virgül korur.",
        "Eğer bu iki cümle nokta ile ayrılsaydı, aralarındaki anlamsal yakınlık daha az vurgulanmış olurdu.",
        "Virgülle ayrılmış gruplar iç içe geçtiğinde (örneğin \"elma, armut; kalem, silgi\" gibi), noktalı virgül bu gruplar arasındaki üst düzey ayrımı sağlar.",
      ],
      diagram: SemicolonDiagram(),
      diagramCaption: "\"Erken kalktı; işe yetişti.\": iki bağımsız ama anlamca bağlı cümle.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Çok çalıştı; sınavı geçti.\" cümlesinde noktalı virgül neden kullanılmıştır?",
        solutionLines: ["İki bağımsız cümle arasında güçlü bir anlam bağı (neden-sonuç) var."],
        answer: "Anlamca bağlı iki bağımsız cümleyi ayırmak için.",
      },
      miniConclusion: "Noktalı virgül, bağlı bağımsız cümleleri ya da virgüllü grupları ayırır. Şimdi bu işaretin virgülle nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "\"Hava soğudu; herkes içeri girdi.\" cümlesinde noktalı virgül ne işe yarar?",
        answer: "İki bağımsız ama anlamca bağlı cümleyi ayırır.",
      },
    },
    {
      step: 5,
      title: "Virgül vs Noktalı Virgül Karışıklığı",
      pattern: "misconception",
      bridge: "Virgül de noktalı virgül de bir \"ayırma\" işareti — bunlar birbirinin yerine kullanılabilir mi?",
      rule: "Virgül EŞ GÖREVLİ ögeleri (tek cümle içinde) ayırırken, noktalı virgül BAĞIMSIZ CÜMLELERİ ya da virgülle ayrılmış GRUPLARI ayırır; ikisi FARKLI SEVİYEDE çalışır.",
      why: [
        "Virgül, bir cümlenin İÇİNDEKİ ögeleri (kelimeler, kısa öbekler) ayırmak için kullanılır.",
        "Noktalı virgül ise virgülden bir seviye daha BÜYÜK bir ayrımı, yani tam cümleleri veya virgüllü öge gruplarını ayırır.",
        "Bu ikisini birbirinin yerine kullanmak (örneğin eş görevli ögeleri noktalı virgülle ayırmak), cümlenin gramer düzeyini yanlış yansıtır.",
      ],
      diagram: CommaVsSemicolonTrapDiagram(),
      diagramCaption: "Virgül: eş görevli ögeler (tek cümle içi). Noktalı virgül: bağımsız cümleler/virgüllü gruplar.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Virgül ve noktalı virgül aynı işi yapar, ikisi de bir cümlede 'durma' anlamına gelir, birbirinin yerine kullanılabilir.\"",
        whyWrong: "Virgül tek bir cümle içindeki ögeleri ayırırken, noktalı virgül bağımsız CÜMLELERİ ya da virgüllü GRUPLARI ayırır. Bu ikisi farklı gramer seviyelerinde çalışır ve birbirinin yerine geçmez.",
      },
      example: {
        prompt: "\"Kalem, defter, silgi aldım; çantama koydum.\" cümlesinde virgül ve noktalı virgül nasıl görev paylaşımı yapmıştır?",
        solutionLines: ["Virgüller eş görevli nesneleri (kalem, defter, silgi) ayırır; noktalı virgül ise bu grubu ikinci cümleden ayırır."],
        answer: "Virgül ögeleri, noktalı virgül iki bağımsız cümleyi ayırmıştır.",
      },
      miniConclusion: "Virgül ve noktalı virgül farklı seviyelerde ayırma yapar. Şimdi iki nokta ve üç noktanın kullanım yerlerine bakalım.",
      miniChallenge: {
        question: "Virgül mü noktalı virgül mü tek bir cümle içindeki eş görevli ögeleri ayırır?",
        answer: "Virgül.",
      },
    },
    {
      step: 6,
      title: "İki Nokta ve Üç Nokta",
      pattern: "rule-first",
      bridge: "\"Şunu unutma: çalışmadan başarı olmaz.\" ile \"Belki gelir...\" aynı işlevi mi görür?",
      rule: "İki nokta (:), kendisinden SONRA bir AÇIKLAMA, ÖRNEK ya da ALINTI geleceğini gösterir. Üç nokta (...) ise TAMAMLANMAMIŞ bir cümleyi veya sürüp giden bir anlatımı gösterir.",
      why: [
        "\"Şunu unutma: çalışmadan başarı olmaz.\" cümlesinde iki nokta, okuyucuya \"şimdi bir açıklama geliyor\" sinyalini verir.",
        "\"Belki gelir...\" cümlesinde ise üç nokta, sözün ya bilerek yarıda bırakıldığını ya da düşüncenin sürdüğünü gösterir.",
        "TDK kuralı gereği bu işaret her zaman TAM ÜÇ nokta olmalıdır; dört veya beş nokta kullanmak yanlıştır.",
      ],
      diagram: ColonEllipsisDiagram(),
      diagramCaption: "İki nokta: sonrasında açıklama gelir. Üç nokta: tamamlanmamış/süren anlatım.",
      example: {
        prompt: "\"Aklımda tek bir şey var: seni görmek.\" cümlesinde iki nokta neden kullanılmıştır?",
        solutionLines: ["Sonrasında bir açıklama (neyin aklında olduğu) geliyor."],
        answer: "Açıklama/örnek öncesi kullanılmıştır.",
      },
      miniConclusion: "İki nokta açıklama getirir, üç nokta anlatımı yarıda bırakır. Şimdi kesme işaretinin çekim eki ile yapım eki arasındaki ayrımına bakalım.",
      miniChallenge: {
        question: "\"Eğer zamanında gelseydi...\" cümlesinde üç nokta ne anlatır?",
        answer: "Cümlenin tamamlanmadığını, sözün yarıda bırakıldığını.",
      },
    },
    {
      step: 7,
      title: "Kesme İşareti: Çekim Eki vs Yapım Eki",
      pattern: "rule-first",
      bridge: "\"İstanbul'da\" ile \"Türkçe\" — ikisi de özel bir addan türüyor, ama biri kesme alıyor biri almıyor.",
      rule: "Kesme işareti, özel adlara, kısaltmalara ve sayılara gelen ÇEKİM eklerini ayırır (İstanbul'da, TDK'nin, 2026'da). YAPIM ekleri kesme İLE AYRILMAZ (Türkçe, Avrupalı).",
      why: [
        "\"İstanbul'da\" örneğinde \"-da\" bir çekim ekidir (konum bildirir); özel adın kendisini değiştirmediğinden kesmeyle ayrılır.",
        "\"Türkçe\" örneğinde ise \"-çe\" bir yapım ekidir; \"Türk\" adından TAMAMEN yeni bir sözcük (dilin adı) türetir, bu yüzden kesme kullanılmaz.",
        "Kısaltmalara gelen ekler de aynı mantıkla, kısaltmanın SON HARFİNİN OKUNUŞUNA göre kesmeyle ayrılır (TDK'nin, TBMM'ye).",
      ],
      diagram: ApostropheDiagram(),
      diagramCaption: "İstanbul'da (çekim eki, kesme var). Türkçe (yapım eki, kesme yok).",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"TBMM'ye\" ifadesindeki kesme işareti neyi ayırır?",
        solutionLines: ["Kısaltmaya gelen bir çekim (yönelme) ekini ayırıyor."],
        answer: "Kısaltmaya gelen çekim ekini (yönelme durumu).",
      },
      miniConclusion: "Çekim eki kesme alır, yapım eki almaz. Son olarak tırnak, soru işareti ve ünlemin kullanım yerlerine bakalım.",
      miniChallenge: {
        question: "\"2026'da\" ifadesindeki kesme işareti hangi ekibi ayırır?",
        answer: "Sayıya gelen çekim ekini.",
      },
    },
    {
      step: 8,
      title: "Tırnak, Soru İşareti, Ünlem",
      pattern: "worked-question",
      bridge: "\"Yarın geleceğim.\" dedi.\" ile \"Bugün geldin mi?\" ve \"Ne güzel bir gün!\" cümleleri farklı işaretler kullanıyor — hangisi neden?",
      rule: "Tırnak işareti, başkasından AKTARILAN sözü, eser adını veya özellikle VURGULANAN sözü gösterir. Soru işareti, soru ANLAMI taşıyan cümlenin sonuna konur. Ünlem ise sevinç, korku, heyecan veya SESLENME bildirir.",
      why: [
        "\"'Yarın geleceğim.' dedi.\" cümlesinde tırnak, başka birinin söylediği sözü OLDUĞU GİBİ aktardığımızı gösterir.",
        "\"Bugün geldin mi?\" cümlesinde soru eki (\"mi\") olmasa bile cümle bir soru ANLAMI taşıyorsa yine soru işareti konur.",
        "\"Ne güzel bir gün!\" cümlesinde ünlem, sözün taşıdığı coşkuyu/duyguyu vurgular; bu işaret duygu yoğunluğunun görsel karşılığıdır.",
      ],
      diagram: QuoteQuestionExclamationDiagram(),
      diagramCaption: "Tırnak: aktarma. Soru işareti: soru anlamı. Ünlem: coşku/heyecan/seslenme.",
      example: {
        prompt: "\"Kitabın adı 'Kürk Mantolu Madonna'dır.\" cümlesinde tırnak neden kullanılmıştır?",
        solutionLines: ["Bir eser (kitap) adı gösteriliyor."],
        answer: "Eser adını göstermek için.",
      },
      miniConclusion: "Her işaret cümlenin türünü ya da duygusunu sinyaller. Son olarak birden fazla noktalama kuralının bir arada test edildiği bir örneğe bakalım.",
      miniChallenge: {
        question: "\"Aman ne kadar geç kaldın!\" cümlesinde hangi işaret kullanılmalıdır?",
        answer: "Ünlem işareti (!) — şaşkınlık/tepki bildiriyor.",
      },
    },
    {
      step: 9,
      title: "Genel Noktalama Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Ahmet, ki sınıf birincisiydi geldi.\" cümlesindeki noktalama hatalarını bulabilir misin?",
      rule: "Bir cümlede BİRDEN FAZLA noktalama kuralı aynı anda test edilebilir; her işaret kendi kuralına göre AYRI AYRI kontrol edilmelidir.",
      why: [
        "\"Ahmet, ki...\" ifadesinde \"ki\" bağlacından önce fazladan bir virgül konmuş; bu, \"ki\" öncesi virgül konmaz kuralına aykırıdır.",
        "Cümlenin kendisi de anlamca bozuktur; \"ki\" bağlacı burada doğru bir cümle kurmaz, düzeltilmesi gerekir.",
        "Doğru cümle, hem noktalama hem anlam açısından yeniden kurulmalıdır: \"Sınıf birincisi olan Ahmet geldi.\"",
      ],
      diagram: FinalPunctuationWorkedDiagram(),
      diagramCaption: "\"Ahmet, ki sınıf birincisiydi geldi.\" → 2 hata → \"Sınıf birincisi olan Ahmet geldi.\"",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Yağmur yağıyordu, bu yüzden, şemsiye aldım.\" cümlesindeki fazladan virgül nerededir?",
        solutionLines: ["\"bu yüzden\" bir bağlayıcı ifadedir, öncesinde ve sonrasında ayrı ayrı virgüle gerek yoktur."],
        answer: "\"bu yüzden\"den sonraki virgül gereksizdir: \"Yağmur yağıyordu, bu yüzden şemsiye aldım.\"",
      },
      miniConclusion: "Noktalama İşaretleri konusunu tamamladın! Virgülün temel işlevinden anlam ayrımına, noktalı virgülden kesme işaretine ve tırnak/soru/ünleme kadar tüm zinciri kurdun — her işaret kendi cümlesi, kendi nedeni, kendi sonucuyla.",
      miniChallenge: {
        question: "\"Sen de mi Brütüs!\" cümlesinde hangi işaretler bir arada kullanılır?",
        answer: "Ünlem (!) — şaşkınlık/hayal kırıklığı bildiriyor.",
      },
    },
  ],
  finalSummary: [
    "Virgül eş görevli ögeleri ve sıralı cümleleri ayırır; anlam karışıklığını önler (İhtiyar, adama baktı).",
    "\"Ki, de/da, mi\" öncesi virgül konmaz — en sık test edilen çeldirici.",
    "Noktalı virgül, virgüllü grupları veya anlamca bağlı bağımsız cümleleri ayırır (Erken kalktı; yetişti).",
    "İki nokta açıklama/örnek/alıntı öncesi kullanılır; üç nokta tamamlanmamış anlatımı gösterir.",
    "Kesme işareti çekim ekini ayırır (İstanbul'da); yapım eki kesme almaz (Türkçe).",
    "Tırnak aktarma/eser adını, soru işareti soru anlamını, ünlem coşku/seslenmeyi gösterir.",
    "Bir cümlede birden fazla noktalama kuralı aynı anda test edilebilir; her işaret ayrı kontrol edilmelidir.",
  ],
};
