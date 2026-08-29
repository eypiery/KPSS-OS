import {
  AdjectiveTypesDiagram,
  AdjectiveVsAdverbTrapDiagram,
  AdverbDiagram,
  DemonstrativeAdjectiveVsPronounTrapDiagram,
  FinalWordTypeWorkedDiagram,
  NominalizedAdjectiveDiagram,
  NounPhraseDiagram,
  PostpositionVsConjunctionDiagram,
  PronounTypesDiagram,
  UnmarkedPhraseVsAdjectiveTrapDiagram,
  WordTypeByRoleDiagram,
} from "../diagrams/sozcuk-turleri-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-09-sozcuk-turleri.md'den elle türetildi (bilgi kaybı yok).
 * 5 alt konu (TRK-09.1 İsim/İsim Tamlamaları, TRK-09.2 Sıfat, TRK-09.3
 * Zamir, TRK-09.4 Zarf, TRK-09.5 Edat/Bağlaç/Ünlem). Dil bilgisi bloğunun
 * en geniş konusu olduğundan 11 bölümle işlendi.
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → discovery(5) → rule-first(6) → misconception(7) →
 * rule-first(8) → misconception(9) → rule-first(10) → worked-question(11)
 * — art arda en fazla 2 aynı pattern (1,2).
 */
export const trk09SozcukTurleriLesson: LessonContent = {
  hero: {
    title: "Sözcük Türleri",
    oneLiner:
      "Dil bilgisi bloğunun en geniş konusu — ama tek bir ilkeye dayanır: bir sözcüğün türü sözlükte değil, cümledeki GÖREVİNDE gizlidir.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Temel İlke: Tür Cümledeki Göreve Göre Belirlenir",
      pattern: "rule-first",
      rule: "Bir sözcüğün türü CÜMLEDEKİ GÖREVİNE göre belirlenir; AYNI sözcük farklı cümlelerde FARKLI türde olabilir.",
      why: [
        "\"Bu kalem güzel\" cümlesinde \"bu\" bir isimle (kalem) birlikte kullanılır ve onu belirtir — bu bir sıfat görevidir.",
        "\"Bu benim\" cümlesinde ise \"bu\" tek başına, bir ismin YERİNE geçerek kullanılır — bu bir zamir görevidir.",
        "Bu yüzden sözcük türü sorularının neredeyse tamamı \"bu cümlede\" ifadesiyle sorulur; sözlükteki tek bir tür yoktur.",
      ],
      diagram: WordTypeByRoleDiagram(),
      diagramCaption: "\"bu kalem\" (sıfat, isimle) vs \"bu benim\" (zamir, tek başına) — aynı sözcük, farklı görev.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Hızlı\" sözcüğü hem \"hızlı araba\" hem \"hızlı koştu\" cümlelerinde aynı türde midir?",
        solutionLines: ["Birinde isimle, diğerinde fiille birlikte kullanılıyor."],
        answer: "Hayır — biri sıfat, biri zarftır (görev farklı).",
      },
      miniConclusion: "Tür, sözlükte değil cümlede belirlenir. Şimdi ismi ve isim tamlamalarının üç türüne bakalım.",
      miniChallenge: {
        question: "Bir sözcüğün türünü belirlemek için nereye bakılır?",
        answer: "Cümledeki görevine.",
      },
    },
    {
      step: 2,
      title: "İsim ve İsim Tamlamaları",
      pattern: "rule-first",
      bridge: "\"evin kapısı\", \"ev kapısı\", \"demir kapı\" — üçü de bir tamlama ama ek durumları farklı.",
      rule: "İsim tamlamalarında ek durumu üç türü ayırır: BELİRTİLİ (her iki öge de ek alır: evin kapısı), BELİRTİSİZ (yalnız tamlanan ek alır: ev kapısı), TAKISIZ (ikisi de eksizdir: demir kapı).",
      why: [
        "\"Evin kapısı\"nda hem \"ev-in\" (tamlayan) hem \"kapı-sı\" (tamlanan) ek alır; bu belirtili tamlamadır.",
        "\"Ev kapısı\"nda yalnızca \"kapı-sı\" ek alır, \"ev\" eksizdir; bu belirtisiz tamlamadır.",
        "\"Demir kapı\"da hiçbir öge ek almaz; bu takısız tamlamadır ve genellikle \"neyden yapıldığını\" belirtir.",
      ],
      diagram: NounPhraseDiagram(),
      diagramCaption: "Belirtili (evin kapısı, 2 ek), belirtisiz (ev kapısı, 1 ek), takısız (demir kapı, 0 ek).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Okulun bahçesi\" hangi tamlama türüdür?",
        solutionLines: ["Hem \"okul-un\" hem \"bahçe-si\" ek almış."],
        answer: "Belirtili isim tamlaması.",
      },
      miniConclusion: "Ek sayısı tamlama türünü belirler. Şimdi takısız isim tamlamasının sıfat tamlamasıyla nasıl karıştığına bakalım.",
      miniChallenge: {
        question: "\"Kapı kolu\" hangi tamlama türüdür?",
        answer: "Belirtisiz isim tamlaması (yalnız \"kol-u\" ek almış).",
      },
    },
    {
      step: 3,
      title: "Takısız İsim Tamlaması vs Sıfat Tamlaması",
      pattern: "misconception",
      bridge: "\"demir kapı\" ile \"güzel kapı\" ikisi de iki sözcükten oluşuyor ve eksiz — aynı yapı mıdır?",
      rule: "Takısız isim tamlaması \"NEYDEN yapılmış?\" sorusuna cevap verir (demir kapı). Sıfat tamlaması ise \"NASIL bir?\" sorusuna cevap verir (güzel kapı). İkisi de eksiz görünse de FARKLI yapılardır.",
      why: [
        "\"Demir\" bir MADDE/İSİMDİR; \"demir kapı\" kapının yapıldığı malzemeyi belirtir — bu bir isim tamlamasıdır.",
        "\"Güzel\" bir NİTELİKTİR; \"güzel kapı\" kapının bir özelliğini belirtir — bu bir sıfat tamlamasıdır.",
        "Bu ayrımı yapmanın en hızlı yolu, ilk sözcüğe \"neyden yapılmış?\" mı yoksa \"nasıl?\" mı sorusunun uyduğuna bakmaktır.",
      ],
      diagram: UnmarkedPhraseVsAdjectiveTrapDiagram(),
      diagramCaption: "demir kapı (neyden yapılmış → takısız isim tamlaması) vs güzel kapı (nasıl → sıfat tamlaması).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'Demir kapı' ve 'güzel kapı' ikisi de eksiz iki sözcükten oluştuğu için aynı tamlama türüdür.\"",
        whyWrong: "Görünüşleri benzese de \"demir\" bir isim/madde, \"güzel\" ise bir niteliktir. \"Demir kapı\" takısız İSİM tamlamasıdır (neyden yapılmış); \"güzel kapı\" bir SIFAT tamlamasıdır (nasıl bir).",
      },
      example: {
        prompt: "\"Altın yüzük\" ile \"küçük yüzük\" aynı tamlama türü müdür?",
        solutionLines: ["\"Altın\" madde/isim, \"küçük\" nitelik/sıfattır."],
        answer: "Hayır — \"altın yüzük\" takısız isim tamlaması, \"küçük yüzük\" sıfat tamlamasıdır.",
      },
      miniConclusion: "\"Neyden yapılmış\" isim tamlaması, \"nasıl\" sıfat tamlamasıdır. Şimdi sıfatların tüm türlerine bakalım.",
      miniChallenge: {
        question: "\"Taş bina\" hangi tamlama türüdür?",
        answer: "Takısız isim tamlaması (\"neyden yapılmış\" sorusuna cevap veriyor).",
      },
    },
    {
      step: 4,
      title: "Sıfat Türleri",
      pattern: "rule-first",
      bridge: "\"güzel ev\", \"bu ev\", \"üç ev\", \"hangi ev\" — bu dört ifadedeki sıfatlar aynı işi mi yapıyor?",
      rule: "Sıfatlar isimden ÖNCE gelir ve iki grupta toplanır: NİTELEME sıfatı \"nasıl?\" sorusuna cevap verir (güzel ev); BELİRTME sıfatları ise işaret (bu ev), sayı (üç kalem), belgisiz (bazı insan) ve soru (hangi kitap) sıfatlarıdır.",
      why: [
        "Niteleme sıfatı, ismin bir ÖZELLİĞİNİ (rengini, boyutunu, kalitesini) anlatır.",
        "Belirtme sıfatları ise ismi NİTELEMEZ, onun yerini/sayısını/belirsizliğini/sorgusunu gösterir.",
        "Dört belirtme sıfatı türü farklı sorulara cevap verir: işaret \"hangisi\" (yakınlık), sayı \"kaç tane\", belgisiz \"belirsiz sayıda\", soru ise doğrudan sorgular.",
      ],
      diagram: AdjectiveTypesDiagram(),
      diagramCaption: "Niteleme (nasıl: güzel) + belirtme (işaret/sayı/belgisiz/soru) — tümü isimden önce gelir.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Beşinci sırada oturuyor.\" cümlesindeki \"beşinci\" hangi sıfat türüdür?",
        solutionLines: ["Bir sayı/sıra bildiriyor."],
        answer: "Sayı sıfatı (sıra sayısı).",
      },
      miniConclusion: "Niteleme özellik, belirtme işaret/sayı/belirsizlik/soru bildirir. Şimdi bir sıfatın isim gibi kullanıldığı özel bir duruma bakalım.",
      miniChallenge: {
        question: "\"Bazı öğrenciler geldi.\" cümlesindeki \"bazı\" hangi sıfat türüdür?",
        answer: "Belgisiz sıfat.",
      },
    },
    {
      step: 5,
      title: "Adlaşmış Sıfat",
      pattern: "discovery",
      bridge: "\"Küçük çocuk ağladı\" cümlesinde nitelenen isim (çocuk) düşerse, geriye kalan \"küçük\" ne olur?",
      rule: "Bir sıfat, nitelediği isim CÜMLEDEN DÜŞÜP tek başına kullanıldığında, isim gibi davranmaya başlar; buna ADLAŞMIŞ SIFAT denir (\"Küçük ağladı\").",
      why: [
        "\"Küçük çocuk ağladı\" cümlesinde \"küçük\" bir sıfattır, \"çocuk\"u niteler.",
        "\"Çocuk\" sözcüğü cümleden çıkarılıp yalnızca \"Küçük ağladı\" denirse, \"küçük\" artık ÖZNE görevini üstlenir — tıpkı bir isim gibi.",
        "Bu durumda sıfat, biçimini değiştirmeden işlevini isimleştirir; bu yüzden \"adlaşmış sıfat\" adını alır.",
      ],
      diagram: NominalizedAdjectiveDiagram(),
      diagramCaption: "\"Küçük çocuk ağladı\" → çocuk düşer → \"Küçük ağladı\" (adlaşmış sıfat).",
      example: {
        prompt: "\"Yaşlılar bahçede oturuyor.\" cümlesindeki \"yaşlılar\" nedir?",
        solutionLines: ["Nitelediği isim (insanlar) düşmüş, sıfat tek başına özne olmuş."],
        answer: "Adlaşmış sıfat.",
      },
      miniConclusion: "İsim düşünce sıfat, isim gibi davranmaya başlar. Şimdi ismin yerini tutan asıl sözcük türüne, zamire geçelim.",
      miniChallenge: {
        question: "\"Güzeller güzeliydi.\" cümlesindeki \"güzeller\" nedir?",
        answer: "Adlaşmış sıfat (nitelediği isim düşmüş).",
      },
    },
    {
      step: 6,
      title: "Zamir Türleri",
      pattern: "rule-first",
      bridge: "\"o\", \"bu\", \"kimse\", \"kim\", \"seninki\" — bunların ortak noktası nedir?",
      rule: "Zamir, İSMİN YERİNİ tutan ve TEK BAŞINA kullanılan sözcüktür. Beş türü vardır: kişi (ben, o, biz), işaret (bu, şu — tek başına), belgisiz (herkes, kimse), soru (kim, ne) ve ilgi zamiri (-ki: seninki).",
      why: [
        "Zamirler, bir ismi tekrar tekrar söylemek yerine onun yerine geçerek cümleyi kısaltır.",
        "Kişi zamirleri konuşan/dinleyen/bahsedilen kişiyi, işaret zamirleri bir nesneye işaret etmeyi, belgisiz zamirler belirsiz bir varlığı gösterir.",
        "İlgi zamiri (-ki) ise bir isme eklenerek \"onunki\" anlamında yeni bir zamir oluşturur (seninki, benimki).",
      ],
      diagram: PronounTypesDiagram(),
      diagramCaption: "Kişi, işaret, belgisiz, soru, ilgi (-ki) — beş zamir türü, hepsi isim yerine geçer.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Kimse gelmedi.\" cümlesindeki \"kimse\" hangi zamir türüdür?",
        solutionLines: ["Belirsiz bir kişiyi/varlığı gösteriyor."],
        answer: "Belgisiz zamir.",
      },
      miniConclusion: "Zamirler ismin yerini tutar, tek başına kullanılır. Şimdi zamirin sıfatla en sık karıştırıldığı noktaya, işaret sözcüklerine bakalım.",
      miniChallenge: {
        question: "\"Bu, benim en sevdiğim kitap.\" cümlesindeki \"bu\" hangi zamir türüdür?",
        answer: "İşaret zamiri (tek başına kullanılmış).",
      },
    },
    {
      step: 7,
      title: "İşaret Sıfatı vs İşaret Zamiri",
      pattern: "misconception",
      bridge: "\"bu ev\" ile \"bu benim\" cümlelerindeki \"bu\" aynı türde midir?",
      rule: "\"Bu/şu/o\" bir İSİMLE BİRLİKTE kullanılırsa İŞARET SIFATIDIR (bu ev). TEK BAŞINA, ismin yerine kullanılırsa İŞARET ZAMİRİDİR (bu benim). Bu, en sık sorulan tür ayrımıdır.",
      why: [
        "\"Bu ev\" ifadesinde \"bu\", \"ev\" isminin hemen önünde durur ve onu BELİRTİR — bu bir sıfat görevidir.",
        "\"Bu benim\" ifadesinde ise \"bu\"nun yanında hiçbir isim yoktur; \"bu\" doğrudan bir varlığın YERİNE geçmiştir — bu bir zamir görevidir.",
        "Aynı üç sözcük (bu, şu, o) hem sıfat hem zamir olabildiğinden, bu ayrım her zaman CÜMLEDEKİ konuma bakılarak yapılmalıdır.",
      ],
      diagram: DemonstrativeAdjectiveVsPronounTrapDiagram(),
      diagramCaption: "\"bu ev\" (sıfat, isimle) vs \"bu benim\" (zamir, tek başına) — konum ayrımı belirler.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'Bu, şu, o' sözcükleri her zaman işaret zamiridir, çünkü bir şeyi işaret ederler.\"",
        whyWrong: "Bu sözcükler bir İSİMLE BİRLİKTE kullanıldığında (bu ev) İŞARET SIFATI olur; yalnızca TEK BAŞINA kullanıldıklarında (bu benim) İŞARET ZAMİRİ sayılırlar. Görev, konuma göre değişir.",
      },
      example: {
        prompt: "\"O kitabı okudum.\" ile \"O, çok akıllı.\" cümlelerindeki \"o\" aynı türde midir?",
        solutionLines: ["Birincisinde \"kitap\" ismiyle birlikte, ikincisinde tek başına kullanılmış."],
        answer: "Hayır — ilki işaret sıfatı, ikincisi (kişi) zamiridir.",
      },
      miniConclusion: "İsimle birlikte sıfat, tek başına zamirdir. Şimdi fiili etkileyen bir başka sözcük türüne, zarfa bakalım.",
      miniChallenge: {
        question: "\"Şu masayı temizle.\" cümlesindeki \"şu\" hangi türdür?",
        answer: "İşaret sıfatı (isimle birlikte kullanılmış).",
      },
    },
    {
      step: 8,
      title: "Zarf Türleri",
      pattern: "rule-first",
      bridge: "\"hızlı koştu\", \"dün geldi\", \"içeri girdi\", \"çok yedi\" — bu dört ifadenin ortak noktası nedir?",
      rule: "Zarf (belirteç), FİİLİ, sıfatı ya da başka bir zarfı ETKİLER. Dört ana türü vardır: durum (nasıl: hızlı koştu), zaman (ne zaman: dün geldi), yer-yön (nereye: içeri girdi), miktar (ne kadar: çok yedi).",
      why: [
        "Zarflar bir eylemin NASIL, NE ZAMAN, NEREYE ya da NE KADAR gerçekleştiğini netleştirir.",
        "İsimleri değil, FİİLLERİ (bazen sıfat/zarfları) etkiledikleri için sıfatlardan temelde ayrılırlar.",
        "Aynı sözcük (hızlı, çok gibi) bağlama göre hem sıfat hem zarf olabilir; bu konum farkı sonraki bölümde netleşecek.",
      ],
      diagram: AdverbDiagram(),
      diagramCaption: "Durum, zaman, yer-yön, miktar zarfları — hepsi fiile bağlanır, isme değil.",
      example: {
        prompt: "\"Az önce aradı.\" cümlesindeki \"az önce\" hangi zarf türüdür?",
        solutionLines: ["Aramanın NE ZAMAN olduğunu belirtiyor."],
        answer: "Zaman zarfı.",
      },
      miniConclusion: "Zarf fiili etkiler, isim değil. Şimdi bu farkın sıfatla nasıl karıştığına bakalım.",
      miniChallenge: {
        question: "\"Yukarı çıktı.\" cümlesindeki \"yukarı\" hangi zarf türüdür?",
        answer: "Yer-yön zarfı.",
      },
    },
    {
      step: 9,
      title: "Sıfat vs Zarf Karışıklığı",
      pattern: "misconception",
      bridge: "\"hızlı araba\" ile \"hızlı koştu\" cümlelerindeki \"hızlı\" aynı türde midir?",
      rule: "Aynı sözcük İSMİ nitelerse SIFATTIR (hızlı araba); FİİLİ etkilerse ZARFTIR (hızlı koştu). Tür, sözcüğün YANINDAKİ ögeye (isim mi fiil mi) bakılarak belirlenir.",
      why: [
        "\"Hızlı araba\" ifadesinde \"hızlı\", \"araba\" isminin bir özelliğini (nasıl bir araba olduğunu) anlatır — bu sıfattır.",
        "\"Hızlı koştu\" ifadesinde ise \"hızlı\", \"koşmak\" fiilinin nasıl gerçekleştiğini anlatır — bu zarftır.",
        "Sözcüğün kendisi hiç değişmez (\"hızlı\" hep aynı yazılır); değişen, YANINDAKİ ögenin türüdür.",
      ],
      diagram: AdjectiveVsAdverbTrapDiagram(),
      diagramCaption: "\"hızlı araba\" (sıfat, isme bağlı) vs \"hızlı koştu\" (zarf, fiile bağlı).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'Hızlı' sözcüğü her zaman sıfattır, çünkü bir niteliği anlatır.\"",
        whyWrong: "\"Hızlı\" bir isme bağlıysa (hızlı araba) sıfattır, ama bir fiile bağlıysa (hızlı koştu) zarftır. Sözcüğün türü sabit değildir; yanındaki ögeye göre değişir.",
      },
      example: {
        prompt: "\"Doğru cevap verdi.\" ile \"Doğru söyledi.\" cümlelerindeki \"doğru\" aynı türde midir?",
        solutionLines: ["Birincisinde isme (cevap), ikincisinde fiile (söylemek) bağlı."],
        answer: "Hayır — ilki sıfat, ikincisi zarftır.",
      },
      miniConclusion: "İsme bağlıysa sıfat, fiile bağlıysa zarftır. Şimdi tek başına anlamı olmayan iki sözcük türüne, edat ve bağlaca bakalım.",
      miniChallenge: {
        question: "\"Güzel resim yaptı.\" cümlesindeki \"güzel\" sıfat mıdır zarf mıdır?",
        answer: "Zarf (\"yapmak\" fiiline bağlı: nasıl yaptı? güzel yaptı).",
      },
    },
    {
      step: 10,
      title: "Edat vs Bağlaç Ayrımı",
      pattern: "rule-first",
      bridge: "\"Senin için geldim\" ile \"Geldim ve gördüm\" cümlelerindeki \"için\" ve \"ve\" aynı işi mi yapıyor?",
      rule: "Edat, TEK BAŞINA anlamı olmayan ve çıkarıldığında cümleyi BOZAN sözcüktür (gibi, kadar, için, ile). Bağlaç ise sözcük/cümleleri bağlayan ve çıkarıldığında anlamı BOZMAYAN sözcüktür (ve, ama, çünkü, de, ki).",
      why: [
        "\"Senin için geldim\" cümlesinden \"için\" çıkarılırsa \"Senin geldim\" kalır — bu anlamsız/bozuktur; bu yüzden \"için\" bir EDATTIR.",
        "\"Geldim ve gördüm\" cümlesinden \"ve\" çıkarılırsa iki ayrı ama anlamlı cümle (\"Geldim. Gördüm.\") kalır — bu yüzden \"ve\" bir BAĞLAÇTIR.",
        "Bu çıkarma testi, TRK-06'daki \"de/da\" bağlaç testiyle aynı mantığı taşır ve edat-bağlaç ayrımının en güvenilir yoludur.",
      ],
      diagram: PostpositionVsConjunctionDiagram(),
      diagramCaption: "Edat (için): çıkınca bozulur. Bağlaç (ve): çıkınca bozulmaz.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Yağmur gibi yağdı.\" cümlesinden \"gibi\" çıkarılırsa ne olur?",
        solutionLines: ["\"Yağmur yağdı\" anlamca farklı (ve eksik) bir cümle olur."],
        answer: "Cümle bozulur/anlam değişir — \"gibi\" bir edattır.",
      },
      miniConclusion: "Çıkarma testi edat ile bağlacı kesin ayırır. Son olarak tüm sözcük türlerini bir arada test eden bir cümleye bakalım.",
      miniChallenge: {
        question: "\"Çünkü hava çok soğuktu.\" cümlesindeki \"çünkü\" edat mıdır bağlaç mıdır?",
        answer: "Bağlaç (iki yargıyı/cümleyi birbirine bağlıyor).",
      },
    },
    {
      step: 11,
      title: "Genel Sözcük Türü Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Ah, bu güzel çocuk ne kadar hızlı koştu!\" cümlesindeki her sözcüğün türünü belirleyebilir misin?",
      rule: "Bir cümlede BİRDEN FAZLA sözcük türü aynı anda test edilebilir; her sözcük kendi CÜMLE İÇİ görevine göre AYRI AYRI belirlenmelidir.",
      why: [
        "\"Ah\" bir duygu/seslenme bildirdiğinden ÜNLEMDİR.",
        "\"Bu\" ve \"güzel\", \"çocuk\" isminin önünde durup onu belirttiğinden İŞARET ve NİTELEME SIFATIDIR.",
        "\"Ne kadar\" ve \"hızlı\" ise \"koşmak\" fiiline bağlı olduğundan (miktar ve durum) ZARFTIR.",
      ],
      diagram: FinalWordTypeWorkedDiagram(),
      diagramCaption: "Ah (ünlem) + bu/güzel (sıfat) + ne kadar/hızlı (zarf) + koştu (fiil) — her sözcük kendi göreviyle çözülür.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Vay, sen de mi geldin!\" cümlesindeki \"vay\" ve \"de\" hangi türlerdir?",
        solutionLines: ["\"Vay\" bir şaşkınlık bildiriyor, \"de\" ise cümleden çıkarılırsa anlam bozulmuyor."],
        answer: "\"Vay\" ünlem, \"de\" bağlaçtır.",
      },
      miniConclusion: "Sözcük Türleri konusunu tamamladın! Temel ilkeden isim tamlamalarına, sıfat-zamir ve sıfat-zarf ayrımından edat-bağlaç testine kadar tüm zinciri kurdun — her adımda aynı soru geçerliydi: bu sözcük cümlede ne YAPIYOR?",
      miniChallenge: {
        question: "\"Eyvah, geç kaldık!\" cümlesindeki \"eyvah\" hangi sözcük türüdür?",
        answer: "Ünlem (bir tedirginlik/pişmanlık bildiriyor).",
      },
    },
  ],
  finalSummary: [
    "Sözcük türü sözlükte değil, cümledeki görevde belirlenir; aynı sözcük farklı cümlede farklı tür olabilir.",
    "İsim tamlamaları: belirtili (evin kapısı, 2 ek), belirtisiz (ev kapısı, 1 ek), takısız (demir kapı, 0 ek).",
    "Takısız isim tamlaması \"neyden yapılmış\" (demir kapı), sıfat tamlaması \"nasıl\" (güzel kapı) sorar.",
    "Sıfat: niteleme (nasıl) + belirtme (işaret/sayı/belgisiz/soru) — isimden önce gelir.",
    "İsim düşünce sıfat tek başına kullanılırsa adlaşmış sıfat olur (Küçük ağladı).",
    "Zamir ismin yerini tutar (kişi, işaret, belgisiz, soru, ilgi -ki); \"bu ev\" sıfat, \"bu benim\" zamirdir.",
    "Zarf fiili/sıfatı/zarfı etkiler; \"hızlı araba\" sıfat (isme), \"hızlı koştu\" zarftır (fiile).",
    "Edat çıkınca cümle bozulur (için, gibi); bağlaç çıkınca anlam bozulmaz (ve, de, ki).",
  ],
};
