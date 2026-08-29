import {
  DescriptionVsNarrationTrapDiagram,
  FlowBreakingSplitDiagram,
  FlowBreakingTrapDiagram,
  IntroSentenceRecognitionDiagram,
  NarrativeStylesDiagram,
  ParagraphStructureDiagram,
  ReadingStrategyWorkedDiagram,
  SentenceOrderingWorkedDiagram,
  TitleSupportingIdeaDiagram,
  TopicMainIdeaTrapDiagram,
  TopicVsMainIdeaDiagram,
  UnmentionedWorkedDiagram,
} from "../diagrams/paragraf-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-03-paragraf.md'den elle türetildi (bilgi kaybı yok).
 * 4 alt konu (TRK-03.1 Ana Düşünce ve Konu, TRK-03.2 Yardımcı Düşünce,
 * TRK-03.3 Paragraf Yapısı, TRK-03.4 Anlatım Teknikleri ve Düşünceyi
 * Geliştirme Yolları). Testin en yüksek ağırlıklı konusu (~yarısı) olduğundan
 * MAT-13 (Problemler) düzeyinde zengin işlendi (12 bölüm).
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * worked-question(4) → rule-first(5) → discovery(6) → worked-question(7) →
 * rule-first(8) → misconception(9) → rule-first(10) → misconception(11) →
 * worked-question(12) — hiçbir pattern art arda tekrarlanmıyor.
 */
export const trk03ParagrafLesson: LessonContent = {
  hero: {
    title: "Paragraf",
    oneLiner:
      "KPSS Türkçe testinin açık farkla en yüksek ağırlıklı konusu — testin yaklaşık yarısı. Tek bir ana düşünce etrafında toplanan cümleler bütününü çözümlemek, tek bir okuma stratejisiyle öğrenilir.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Konu vs Ana Düşünce",
      pattern: "rule-first",
      rule: "Konu, paragrafın NE HAKKINDA olduğudur (genel çerçeve). Ana düşünce ise paragrafın vermek istediği temel YARGI/iletidir ve çoğu zaman çıkarım gerektirir.",
      why: [
        "Konu, paragrafı tek bir başlık altında toplayan geniş bir çerçevedir; \"ne anlatılıyor\" sorusuna cevap verir.",
        "Ana düşünce ise bu çerçeve içinde yazarın asıl söylemek istediği YARGIDIR; \"ne demek isteniyor\" sorusuna cevap verir.",
        "Ana düşünce çoğu zaman paragrafta tek bir cümle olarak geçmez; tüm cümlelerden birlikte ÇIKARILIR.",
      ],
      diagram: TopicVsMainIdeaDiagram(),
      diagramCaption: "Konu: \"şehir hayatı\" (genel). Ana düşünce: \"şehir hayatı insanı yalnızlaştırır\" (yargı).",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir paragrafın konusu \"kitap okuma alışkanlığı\" ise ana düşüncesi de aynı ifade midir?",
        solutionLines: ["Konu genel çerçevedir, ana düşünce bunun üzerine kurulan bir yargıdır."],
        answer: "Hayır — ana düşünce bu konu hakkında yazarın verdiği yargıdır (ör. \"kitap okuma alışkanlığı erken yaşta kazandırılmalıdır\").",
      },
      miniConclusion: "Konu genel çerçeve, ana düşünce yargısal iletidir. Şimdi bu iki kavramın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "\"Ne anlatılıyor?\" sorusu konuyu mu ana düşünceyi mi hedefler?",
        answer: "Konuyu.",
      },
    },
    {
      step: 2,
      title: "Konu-Ana Düşünce Karışıklığı",
      pattern: "misconception",
      bridge: "İki farklı paragrafın konusu aynı (\"teknoloji\") olabilir — bu, ana düşüncelerinin de aynı olacağı anlamına gelir mi?",
      rule: "Aynı KONUYA sahip iki paragrafın ana düşünceleri TAMAMEN FARKLI, hatta ZIT olabilir; konu sabit bir çerçeve, ana düşünce ise yazarın o çerçeveye getirdiği ÖZGÜN yargıdır.",
      why: [
        "Konu yalnızca paragrafın hangi genel alanda durduğunu gösterir, yazarın o konu hakkında ne düşündüğünü göstermez.",
        "Bir yazar \"teknoloji hayatı kolaylaştırır\" derken başka bir yazar aynı konuda \"teknoloji bağımlılık yaratır\" diyebilir.",
        "Bu yüzden \"konusu aynı, demek ki ana düşüncesi de aynıdır\" varsayımı YANLIŞTIR.",
      ],
      diagram: TopicMainIdeaTrapDiagram(),
      diagramCaption: "Aynı konu (\"teknoloji\") → tamamen farklı ana düşünceler (\"kolaylaştırır\" vs \"bağımlılık yaratır\").",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İki paragrafın konusu aynıysa (ikisi de 'teknoloji'den bahsediyorsa) ana düşünceleri de aynı olmalıdır.\"",
        whyWrong: "Konu yalnızca genel çerçevedir. Ana düşünce, yazarın o çerçeve hakkındaki ÖZGÜN yargısıdır ve aynı konuda yazan iki kişi tamamen farklı, hatta zıt yargılara ulaşabilir.",
      },
      example: {
        prompt: "Bir paragrafın konusu \"sosyal medya\" ise, ana düşüncesini bulmak için tek başına konuya bakmak yeterli midir?",
        solutionLines: ["Konu yalnızca çerçeveyi verir, yargıyı vermez."],
        answer: "Hayır — paragrafın TAMAMI okunup yazarın getirdiği yargı bulunmalıdır.",
      },
      miniConclusion: "Konu sabit bir çerçeve, ana düşünce değişken bir yargıdır. Şimdi ana düşünceyi destekleyen yardımcı düşüncelere ve başlığa bakalım.",
      miniChallenge: {
        question: "Konu tek başına ana düşünceyi verir mi?",
        answer: "Hayır — ana düşünce, konu hakkındaki yargıdan (paragrafın tamamından) çıkarılır.",
      },
    },
    {
      step: 3,
      title: "Başlık ve Yardımcı Düşünce",
      pattern: "rule-first",
      bridge: "Bir paragrafa en kısa özeti (başlığı) koyacak olsan, neye bakarak seçersin?",
      rule: "Başlık, paragrafın en kısa özetidir; ana düşünceyi/konuyu YANSITIR. Yardımcı düşünceler ise ana düşünceyi DESTEKLEYEN ara bilgilerdir — \"değinilmemiştir/çıkarılamaz\" soruları bunları hedefler.",
      why: [
        "İyi bir başlık, paragrafın tamamını okumadan da okuyucuya ana fikri hissettirmelidir.",
        "Yardımcı düşünceler, ana düşünceyi örnekleyen, açan, kanıtlayan ayrıntılardır; ana fikrin kendisi değildir.",
        "Bir paragrafta \"hangi bilgiye değinilmemiştir\" sorulduğunda, aranan şey tam olarak bu yardımcı düşüncelerin dışında kalan bir detaydır.",
      ],
      diagram: TitleSupportingIdeaDiagram(),
      diagramCaption: "Başlık: en kısa özet. Yardımcı düşünceler: ana düşünceyi destekleyen ayrıntılar.",
      badges: ["temel-kural"],
      example: {
        prompt: "Ana düşüncesi \"düzenli spor yapmak sağlığı korur\" olan bir paragrafa en uygun başlık hangisidir?",
        solutionLines: ["Başlık, ana düşünceyi kısaca özetlemelidir."],
        answer: "\"Sporun Sağlığa Katkısı\" gibi kısa bir ifade.",
      },
      miniConclusion: "Başlık ana düşünceyi özetler, yardımcı düşünceler onu destekler. Şimdi bu ayrımı gerçek bir KPSS sorusunda uygulayalım.",
      miniChallenge: {
        question: "\"Değinilmemiştir\" sorusu paragrafın hangi ögesini hedefler?",
        answer: "Yardımcı düşünceleri (metinde yer almayan seçenek aranır).",
      },
    },
    {
      step: 4,
      title: "\"Değinilmemiştir/Çıkarılamaz\" Sorusu",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: dört şıktan üçü metinde varsa, dördüncüsünü nasıl bulursun?",
      rule: "Bu tip sorularda ölçüt DOĞRULUK ya da MANTIK değil, METİNDE GEÇME'dir; dört şıktan metinde YER ALMAYAN tek seçenek doğru cevaptır.",
      why: [
        "Şıkların dördü de akla yatkın, doğru bilgiler olabilir — ama bu, sorunun cevabıyla ilgisizdir.",
        "Tek belirleyici soru şudur: bu bilgi METİNDE açıkça geçiyor mu, geçmiyor mu?",
        "Metinde geçmeyen tek şık, ne kadar mantıklı görünürse görünsün, doğru cevaptır.",
      ],
      diagram: UnmentionedWorkedDiagram(),
      diagramCaption: "A, B, C metinde var; D yok → cevap D. Doğruluk değil, metinde geçme esastır.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Bir paragrafta yazarın çocukluğu, eğitimi ve ilk eseri anlatılıyor ama evliliğinden hiç söz edilmiyorsa, \"aşağıdakilerden hangisine değinilmemiştir\" sorusunun cevabı hangi bilgi olur?",
        solutionLines: ["Metinde geçmeyen tek bilgi aranır."],
        answer: "Evliliğiyle ilgili şık (metinde hiç geçmiyor).",
      },
      miniConclusion: "Metinde geçmeyen bilgi, doğruluğuna bakılmaksızın cevaptır. Şimdi paragrafın giriş-gelişme-sonuç yapısına geçelim.",
      miniChallenge: {
        question: "\"Değinilmemiştir\" sorularında hangi ölçüt esastır: doğruluk mu, metinde geçme mi?",
        answer: "Metinde geçme.",
      },
    },
    {
      step: 5,
      title: "Paragraf Yapısı: Giriş-Gelişme-Sonuç",
      pattern: "rule-first",
      bridge: "Bir paragraf rastgele cümlelerin bir araya gelmesi mi, yoksa belirli bir yapıyı mı izler?",
      rule: "Paragraf üç bölümden oluşur: GİRİŞ (konuya başlayan, önceki bir cümleye bağlı olmayan cümle), GELİŞME (konuyu açan, örnekleyen cümleler), SONUÇ (özetleyen/bağlayan cümle).",
      why: [
        "Giriş cümlesi, okuyucuyu konuya sokar; kendinden önce bir cümle olmadığından herhangi bir bağlaca/zamire ihtiyaç duymaz.",
        "Gelişme bölümü, girişte açılan konuyu örneklerle, açıklamalarla derinleştirir.",
        "Sonuç bölümü ise anlatılanları toparlayan ya da bir yargıyla kapatan cümle(ler)dir.",
      ],
      diagram: ParagraphStructureDiagram(),
      diagramCaption: "Giriş (bağımsız) → Gelişme (örnek/açıklama) → Sonuç (özet/bağlama).",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir paragrafın ilk cümlesi \"Ancak bu durum herkes için geçerli değildir.\" olabilir mi?",
        solutionLines: ["\"Ancak\" ile başlayan bir cümle önceki bir cümleye bağlıdır."],
        answer: "Hayır, giriş cümlesi olamaz (bağlaçla başlıyor, bağımsız değil).",
      },
      miniConclusion: "Giriş bağımsızdır, gelişme açar, sonuç toparlar. Şimdi giriş cümlesini tanımanın kesin bir yöntemine bakalım.",
      miniChallenge: {
        question: "Paragrafın hangi bölümü konuyu örnekler ve açar?",
        answer: "Gelişme bölümü.",
      },
    },
    {
      step: 6,
      title: "Giriş Cümlesini Tanıma",
      pattern: "discovery",
      bridge: "Karışık sırada verilmiş cümlelerden hangisinin ilk cümle (giriş) olduğunu nasıl anlarsın?",
      rule: "Giriş cümlesi kendinden önceki bir cümleye BAĞLI DEĞİLDİR; genellikle BAĞLAÇSIZ ve ZAMİRSİZDİR (\"bu, o, ancak, bunun için\" ile BAŞLAMAZ).",
      why: [
        "\"Bu durum...\", \"Bunun için...\", \"Ancak...\" gibi ifadelerle başlayan bir cümle, mutlaka kendinden ÖNCE bir cümlenin var olduğunu gösterir.",
        "Böyle bir cümle, hangi \"bu\"dan veya hangi karşıtlıktan (\"ancak\") söz ettiğini anlamak için önceki cümleye muhtaçtır.",
        "Bu yüzden bağlaçsız ve zamirsiz, kendi başına anlaşılabilen cümle, sıralamada GİRİŞ olmaya en uygun adaydır.",
      ],
      diagram: IntroSentenceRecognitionDiagram(),
      diagramCaption: "Bağımsız cümle → giriş olabilir. \"Bu durum...\" ile başlayan cümle → önceye bağlı, giriş olamaz.",
      example: {
        prompt: "\"Bunun sonucunda üretim iki katına çıktı.\" cümlesi bir paragrafın ilk cümlesi olabilir mi?",
        solutionLines: ["\"Bunun\" zamiri önceki bir cümleye işaret ediyor."],
        answer: "Hayır, olamaz (bir öncesine bağlıdır).",
      },
      miniConclusion: "Bağlaçsız/zamirsiz cümle giriş adayıdır. Şimdi bu tanıma becerisini tam bir sıralama sorusunda kullanalım.",
      miniChallenge: {
        question: "\"Çünkü herkes aynı fikirde değildi.\" cümlesi giriş cümlesi olabilir mi?",
        answer: "Hayır, \"çünkü\" bir öncesine bağlıdır.",
      },
    },
    {
      step: 7,
      title: "Cümlelerden Paragraf Oluşturma",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: üç karışık cümleyi (I, II, III) anlamlı bir paragraf olacak şekilde nasıl sıralarsın?",
      rule: "Sıralama sorularında önce BAĞIMSIZ (giriş adayı) cümle bulunur, sonra her cümledeki zamir/bağlaç HANGİ cümleye işaret ettiği takip edilerek zincir kurulur.",
      why: [
        "\"Takım, finalde beklenmedik bir gol yedi\" cümlesi bağımsızdır ve olayı başlatır — giriş budur.",
        "\"Bu sonuç, herkesi şaşırttı\" cümlesindeki \"bu sonuç\" doğrudan gol yeme olayına işaret eder — ikinci cümle budur.",
        "\"Ancak oyuncular yılmadı\" cümlesindeki \"ancak\" bir öncesindeki şaşkınlık durumuna karşıt bir devam getirir — üçüncü cümle budur.",
      ],
      diagram: SentenceOrderingWorkedDiagram(),
      diagramCaption: "I (bağımsız/giriş) → II (\"bu sonuç\" ile I'e bağlı) → III (\"ancak\" ile II'ye bağlı).",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Bu yüzden herkes ona güveniyordu.\" ile \"Ahmet, sözünü her zaman tutardı.\" cümlelerinden hangisi önce gelir?",
        solutionLines: ["\"Bu yüzden\" bir öncesindeki bir bilgiye (sözünü tutma) işaret ediyor."],
        answer: "\"Ahmet, sözünü her zaman tutardı\" önce, \"Bu yüzden herkes ona güveniyordu\" sonra gelir.",
      },
      miniConclusion: "Bağımsız cümle önce, zamir/bağlaçla bağlı cümleler zincirleme sonra gelir. Şimdi bir paragrafın akışını bozan cümleye ve ikiye bölünme noktasına bakalım.",
      miniChallenge: {
        question: "Sıralama sorularında hangi cümle her zaman en başa gelir?",
        answer: "Bağımsız (zamirsiz/bağlaçsız) giriş cümlesi.",
      },
    },
    {
      step: 8,
      title: "Akışı Bozan Cümle ve İkiye Bölme",
      pattern: "rule-first",
      bridge: "Bir paragrafta konudan tamamen kopan bir cümle varsa, bu cümleye ne yapılır?",
      rule: "Paragrafın akışını bozan cümle, KONUDAN KOPAN cümledir ve paragraftan ÇIKARILIR. İkiye bölme sorusunda ise paragraf, konunun DEĞİŞTİĞİ cümleden itibaren iki parçaya ayrılır.",
      why: [
        "Bir paragrafın tüm cümleleri aynı konu etrafında dönmelidir; bu bütünlükten kopan bir cümle, akışı bozar.",
        "Akışı bozan cümle sorusunda bu cümle tamamen ELENİR, çünkü paragrafa hiç ait değildir.",
        "İkiye bölme sorusunda ise durum farklıdır: konu tamamen değişmiştir ama her iki parça da kendi içinde tutarlıdır; bölme, konunun değiştiği TAM noktadan yapılır.",
      ],
      diagram: FlowBreakingSplitDiagram(),
      diagramCaption: "Konudan kopan cümle (4.) elenir. İkiye bölmede paragraf, konunun değiştiği o cümleden ayrılır.",
      example: {
        prompt: "Kitap okumanın faydalarını anlatan bir paragrafta aniden sinema tarihinden söz eden bir cümle varsa, bu cümleye ne yapılır?",
        solutionLines: ["Konudan tamamen kopmuş bir cümle."],
        answer: "Akışı bozan cümledir, paragraftan çıkarılır.",
      },
      miniConclusion: "Akışı bozan cümle elenir, ikiye bölme konunun değiştiği noktadan yapılır. Şimdi bu cümlenin \"yanlış\" değil \"konu dışı\" olduğuna dikkat edelim.",
      miniChallenge: {
        question: "İkiye bölme sorusunda paragraf hangi noktadan ayrılır?",
        answer: "Konunun/düşüncenin değiştiği cümleden.",
      },
    },
    {
      step: 9,
      title: "Akışı Bozan Cümle Tuzağı",
      pattern: "misconception",
      bridge: "Akışı bozan cümleyi ararken \"hangi cümle yanlış bilgi veriyor?\" diye mi sormalısın?",
      rule: "Akışı bozan cümle \"YANLIŞ\" bir bilgi taşıyan cümle DEĞİLDİR; doğru bir bilgi de konu dışına çıkıyorsa akışı bozar. Ölçüt doğruluk değil, KONU BÜTÜNLÜĞÜDÜR.",
      why: [
        "Bir cümlenin doğru ya da yanlış bilgi vermesi, onun paragrafa ait olup olmadığından tamamen bağımsız bir konudur.",
        "Tamamen doğru ve mantıklı bir cümle bile, paragrafın konusuyla ilgisizse akışı bozar.",
        "Bu yüzden doğru soru \"bu cümle doğru mu?\" değil, \"bu cümle KONUYLA İLGİLİ mi?\" olmalıdır.",
      ],
      diagram: FlowBreakingTrapDiagram(),
      diagramCaption: "\"Yanlış mı?\" yanlış sorudur. \"Konu dışı mı?\" doğru sorudur — akışı bozan cümlenin ölçütü budur.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Akışı bozan cümleyi bulmak için paragraftaki hangi cümlenin yanlış/mantıksız bir bilgi verdiğine bakarım.\"",
        whyWrong: "Akışı bozan cümle mutlaka yanlış bir bilgi taşımaz; tamamen doğru bir cümle de KONUDAN KOPMUŞSA akışı bozar. Ölçüt doğruluk değil, paragrafın konu bütünlüğüne uyup uymadığıdır.",
      },
      example: {
        prompt: "Ekonomiyle ilgili bir paragrafta, doğru ama tamamen sağlıkla ilgili bir cümle geçiyorsa bu cümle akışı bozar mı?",
        solutionLines: ["Cümle doğru olsa da paragrafın konusuyla ilgisi yok."],
        answer: "Evet, akışı bozar (doğruluk değil, konu ilgisi ölçü alınır).",
      },
      miniConclusion: "Doğruluk değil, konu bütünlüğü akışı bozan cümleyi belirler. Şimdi paragrafın HANGİ biçimde anlatıldığına, anlatım biçimlerine bakalım.",
      miniChallenge: {
        question: "Akışı bozan cümle her zaman yanlış bir bilgi mi içerir?",
        answer: "Hayır — doğru bir bilgi de konu dışıysa akışı bozar.",
      },
    },
    {
      step: 10,
      title: "Anlatım Biçimleri",
      pattern: "rule-first",
      bridge: "Bir yazar bilgi mi veriyor, bir görüşü mü çürütüyor, bir manzarayı mı tasvir ediyor, yoksa bir olayı mı anlatıyor?",
      rule: "Dört temel anlatım biçimi vardır: AÇIKLAMA (bilgi verme), TARTIŞMA (bir görüşü çürütme/savunma), BETİMLEME (görsel tasvir), ÖYKÜLEME (olayı zaman akışında anlatma).",
      why: [
        "Açıklamada amaç okuyucuyu bilgilendirmektir; duygu veya görüş öne çıkmaz.",
        "Tartışmada bir düşünce ileri sürülür ve bu düşünce kanıtlarla savunulur ya da başka bir görüş çürütülür.",
        "Betimleme ve öyküleme ise farklı bir eksende ayrılır: betimleme bir ANI dondurup tasvir eder, öyküleme ise zamanla İLERLEYEN bir olayı anlatır.",
      ],
      diagram: NarrativeStylesDiagram(),
      diagramCaption: "Açıklama: bilgi verme. Tartışma: görüş çürütme. Betimleme: tasvir. Öyküleme: olay-zaman akışı.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Bence bu yöntem, eskisinden çok daha etkilidir; çünkü...\" cümlesiyle başlayan bir paragraf hangi anlatım biçimindedir?",
        solutionLines: ["Bir görüş savunuluyor ve gerekçelendiriliyor."],
        answer: "Tartışma.",
      },
      miniConclusion: "Dört anlatım biçimi farklı amaçlara hizmet eder. Şimdi bunlardan ikisinin, betimleme ile öykülemenin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Bir olayı zaman sırasıyla anlatan paragraf hangi anlatım biçimindedir?",
        answer: "Öyküleme.",
      },
    },
    {
      step: 11,
      title: "Betimleme vs Öyküleme Karışıklığı",
      pattern: "misconception",
      bridge: "\"Deniz masmaviydi, kumlar altın renginde parlıyordu\" ile \"Kapıyı açtı, içeri girdi\" aynı anlatım biçimi midir?",
      rule: "Betimlemede SIFATLAR (renk, biçim, doku) yoğundur ve görüntü DURAĞANDIR. Öykülemede ise FİİLLER ve zaman ifadeleri baskındır, bir HAREKET/olay akışı vardır.",
      why: [
        "\"Masmavi\", \"altın renginde\" gibi sıfatlar bir ANI, sabit bir görüntüyü tasvir eder — bu betimlemedir.",
        "\"Açtı\", \"girdi\", \"yaktı\" gibi ardışık fiiller ise zamanla İLERLEYEN bir eylem dizisini anlatır — bu öykülemedir.",
        "İkisi bazen aynı metinde iç içe geçse de, hangi ögenin (sıfat mı fiil mi) baskın olduğuna bakarak ayrılırlar.",
      ],
      diagram: DescriptionVsNarrationTrapDiagram(),
      diagramCaption: "Sıfat yoğun, durağan → betimleme. Fiil/zaman yoğun, hareketli → öyküleme.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir paragrafta hem görsel ayrıntılar hem de eylemler geçiyorsa bu betimleme sayılır, çünkü tasvir var.\"",
        whyWrong: "Görsel ayrıntı bulunması tek başına betimleme yapmaz. Hangi ögenin BASKIN olduğuna bakılır: sıfatlarla durağan bir görüntü mü çiziliyor (betimleme), yoksa fiillerle bir olay mı ilerletiliyor (öyküleme)?",
      },
      example: {
        prompt: "\"Yaşlı adam, kırışık elleriyle kapıyı yavaşça araladı ve içeri süzüldü.\" cümlesi hangi anlatım biçimine daha yakındır?",
        solutionLines: ["\"Araladı\" ve \"süzüldü\" fiilleri bir hareketi ilerletiyor, sıfatlar (kırışık) yardımcı kalıyor."],
        answer: "Öyküleme (fiil/hareket baskın).",
      },
      miniConclusion: "Sıfat baskınsa betimleme, fiil/hareket baskınsa öykülemedir. Son olarak düşünceyi geliştirme yollarına ve okuma stratejisine bakalım.",
      miniChallenge: {
        question: "\"Odanın duvarları soluk sarıydı, pencereler tozluydu.\" cümlesi hangi anlatım biçimidir?",
        answer: "Betimleme (sıfatlar baskın, durağan görüntü).",
      },
    },
    {
      step: 12,
      title: "Düşünceyi Geliştirme Yolları ve Okuma Stratejisi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"...uykusuz kaldı. (BOŞLUK) Sabah geç kalktı.\" boşluğuna uygun cümle nasıl bulunur?",
      rule: "Düşünceyi geliştirme yolları (tanımlama, örnekleme, karşılaştırma, tanık gösterme, sayısal veri, benzetme) bir görüşü güçlendirmenin teknikleridir. Boşluk sorularında ise okuma stratejisi şudur: ÖNCESİNİ ve SONRASINI oku, ikisini BAĞLAYAN cümleyi seç — baştan sona ezbere okumak yerine bağlamı hedefle.",
      why: [
        "Tanımlama bir kavramı açıklar, örnekleme somutlaştırır, tanık gösterme bir otoriteden alıntı yapar, sayısal veri istatistikle destekler, benzetme ise iki kavramı ilişkilendirir.",
        "Boşluk sorularında cümlenin öncesi (\"uykusuz kaldı\") ile sonrası (\"sabah geç kalktı\") arasında bir anlam boşluğu vardır.",
        "Doğru şık, bu iki bilgi arasında MANTIKLI bir köprü kuran cümledir; metnin tamamını değil, yalnızca boşluğun çevresini dikkatle okumak yeterlidir.",
      ],
      diagram: ReadingStrategyWorkedDiagram(),
      diagramCaption: "Öncesi: uykusuzluk. Sonrası: geç kalkma. Boşluk, bu ikisini bağlayan cümledir.",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Şirket son üç yılda üç kat büyüdü.\" cümlesi düşünceyi hangi yolla geliştirir?",
        solutionLines: ["Somut bir rakamla (üç kat) destekleniyor."],
        answer: "Sayısal verilerden yararlanma.",
      },
      miniConclusion: "Paragraf konusunu tamamladın! Konu-ana düşünce ayrımından paragraf yapısına, sıralama ve akış sorularından anlatım biçimlerine ve boşluk doldurma stratejisine kadar KPSS'nin en yüksek ağırlıklı konusunun tüm zincirini kurdun.",
      miniChallenge: {
        question: "Boşluk doldurma sorularında metnin tamamını mı, yoksa boşluğun çevresini mi dikkatle okumak yeterlidir?",
        answer: "Boşluğun öncesi ve sonrası (bağlamı) — baştan sona ezbere okumaya gerek yoktur.",
      },
    },
  ],
  finalSummary: [
    "Konu genel çerçevedir (\"ne hakkında\"); ana düşünce yargısal iletidir (\"ne demek istiyor\") ve çıkarım gerektirir.",
    "Aynı konudaki iki paragrafın ana düşünceleri tamamen farklı, hatta zıt olabilir.",
    "Başlık en kısa özettir; yardımcı düşünceler ana düşünceyi destekler — \"değinilmemiştir\" soruları bunları hedefler.",
    "\"Değinilmemiştir\" sorularında ölçüt doğruluk değil, metinde geçip geçmediğidir.",
    "Paragraf giriş (bağımsız) → gelişme (örnek/açıklama) → sonuç (özet) sırasını izler.",
    "Giriş cümlesi bağlaçsız/zamirsizdir (\"bu, o, ancak\" ile başlamaz); sıralama bu ilkeyle çözülür.",
    "Akışı bozan cümle konudan kopan cümledir (elenir); ikiye bölme konunun değiştiği noktadan yapılır — ölçüt doğruluk değil konu bütünlüğüdür.",
    "Anlatım biçimleri: açıklama (bilgi), tartışma (görüş), betimleme (durağan tasvir, sıfat), öyküleme (hareket, fiil).",
    "Düşünceyi geliştirme yolları: tanımlama, örnekleme, karşılaştırma, tanık gösterme, sayısal veri, benzetme.",
    "Boşluk doldurma sorularında öncesi-sonrası bağlamı okumak yeterlidir, metnin tamamı gerekmez.",
  ],
};
