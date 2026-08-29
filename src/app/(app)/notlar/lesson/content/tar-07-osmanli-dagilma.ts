import {
  DagilmaMasterTimelineDiagram,
  FinalDissolutionTimelineWorkedDiagram,
  IdeologiesDiagram,
  IIMahmutReformsDiagram,
  IIMahmutVsIIISelimTrapDiagram,
  IIMesrutiyetDiagram,
  IMesrutiyetDiagram,
  IMesrutiyetVsIIMesrutiyetTrapDiagram,
  IslahatFermanDiscoveryDiagram,
  KanuniEsasiVsCumhuriyetTrapDiagram,
  TanzimatFermanDiagram,
  TanzimatVsIslahatTrapDiagram,
  YeniceriAbolishedDiagram,
} from "../diagrams/osmanli-dagilma-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-07-osmanli-dagilma.md'den elle türetildi (bilgi kaybı yok).
 * 4 alt konu (II. Mahmut Islahatları, Tanzimat-Islahat, Meşrutiyet, Fikir
 * Akımları) İnkılap Tarihi'nin zemini olduğundan 12 bölümle işlendi.
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → discovery(5) → misconception(6) → rule-first(7) →
 * rule-first(8) → misconception(9) → rule-first(10) → misconception(11)
 * → worked-question(12) — art arda en fazla 2 aynı pattern (1,2 / 7,8).
 */
export const tar07OsmanliDagilmaLesson: LessonContent = {
  hero: {
    title: "Osmanlı Dağılma Dönemi (XIX. yy)",
    oneLiner:
      "Bu yüzyıl, İnkılap Tarihi'nin zeminini kurar — her ferman, her meşrutiyet ve her fikir akımı, devleti dağılmaktan kurtarmaya çalışan farklı bir denemedir.",
    importance: "Yüksek",
  },
  overviewDiagram: DagilmaMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "II. Mahmut Islahatları: Yeniçeri Ocağının Kaldırılması",
      pattern: "rule-first",
      rule: "II. Mahmut, 1826'da VAKA-İ HAYRİYE (\"Hayırlı Olay\") ile Yeniçeri Ocağını KALDIRMIŞ, yerine ASAKİR-İ MANSURE-İ MUHAMMEDİYE adlı yeni bir ordu kurmuştur.",
      why: [
        "Yeniçeri, ıslahatların önündeki en büyük engel hâline gelmişti.",
        "II. Mahmut önceki padişahların aksine bunu başarıyla bitirdi.",
      ],
      diagram: YeniceriAbolishedDiagram(),
      diagramCaption: "Vaka-i Hayriye (1826) → Yeniçeri Ocağı kaldırıldı → Asakir-i Mansure-i Muhammediye kuruldu.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Yeniçeri Ocağı hangi padişah tarafından, hangi olayla kaldırılmıştır?",
        solutionLines: ["Bu olay \"hayırlı\" olarak nitelendirilmiştir."],
        answer: "II. Mahmut; 1826 Vaka-i Hayriye (Hayırlı Olay).",
      },
      miniConclusion: "II. Mahmut, öncekilerin başaramadığını başardı. Şimdi onun diğer merkezileştirme adımlarına bakalım.",
      miniChallenge: {
        question: "Yeniçeri Ocağının yerine kurulan ordunun adı nedir?",
        answer: "Asakir-i Mansure-i Muhammediye.",
      },
    },
    {
      step: 2,
      title: "II. Mahmut'un Diğer Islahatları",
      pattern: "rule-first",
      bridge: "Yeniçeriyi kaldıran padişah, devleti başka hangi alanlarda yeniledi?",
      rule: "II. Mahmut, Divan yerine NAZIRLIKLARI (bakanlıklar) kurmuş; İLK RESMÎ GAZETE (Takvim-i Vekayi) ve İLK NÜFUS SAYIMINI başlatmış; MÜSADEREYİ (mala el koyma) kaldırmış ve devleti MERKEZİLEŞTİRMİŞTİR.",
      why: [
        "Nazırlıklar, Divan yerine uzmanlaşmış bir bakanlık sistemidir.",
        "Müsaderenin kaldırılması Tanzimat'ın mal güvenliğine zemin hazırladı.",
      ],
      diagram: IIMahmutReformsDiagram(),
      diagramCaption: "Nazırlıklar, Takvim-i Vekayi (ilk gazete), ilk nüfus sayımı, müsaderenin kaldırılması — merkezileşme.",
      badges: ["temel-kural"],
      example: {
        prompt: "İlk resmî Osmanlı gazetesi hangisidir ve hangi padişah döneminde çıkmıştır?",
        solutionLines: ["Bu gazete devletin resmî haberlerini duyurmak için çıkarılmıştır."],
        answer: "Takvim-i Vekayi; II. Mahmut dönemi.",
      },
      miniConclusion: "II. Mahmut'un tüm ıslahatları merkezileşme amaçlıydı. Şimdi onun, bir önceki ıslahatçı padişahtan neden farklı bir sonla anıldığına bakalım.",
      miniChallenge: {
        question: "II. Mahmut döneminde kaldırılan, mala el koyma uygulaması nedir?",
        answer: "Müsadere.",
      },
    },
    {
      step: 3,
      title: "II. Mahmut vs III. Selim",
      pattern: "misconception",
      bridge: "İkisi de ordu ıslahatı yaptı — ama sonuçları aynı mıydı?",
      rule: "III. Selim, Nizam-ı Cedit'i kurarken Kabakçı Mustafa İsyanı ile TAHTTAN İNDİRİLMİŞTİR. II. Mahmut ise Yeniçeriyi kaldırırken BAŞARILI olmuş, tahtında kalmıştır. Aynı hedef, TERS sonuç.",
      why: [
        "III. Selim'in yeni ordusu eskiye paralel var olmaya çalıştı.",
        "II. Mahmut ise Yeniçeriyi doğrudan ortadan kaldırdı.",
      ],
      diagram: IIMahmutVsIIISelimTrapDiagram(),
      diagramCaption: "III. Selim (Nizam-ı Cedit, tahttan indirildi) vs II. Mahmut (Yeniçeri kaldırıldı, başarılı oldu).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"III. Selim ve II. Mahmut'un ordu ıslahatları aynı sonucu (başarı ya da başarısızlık) doğurmuştur.\"",
        whyWrong: "III. Selim'in Nizam-ı Cedit girişimi Kabakçı Mustafa İsyanı ile SONA ERMİŞ, kendisi tahttan indirilmiştir. II. Mahmut'un Yeniçeriyi kaldırma girişimi (1826) ise BAŞARILI olmuş ve kalıcı bir sonuç doğurmuştur. İkisi ters sonuçlanmıştır.",
      },
      example: {
        prompt: "Hangi padişahın ordu ıslahatı başarıyla sonuçlanmış ve kalıcı olmuştur?",
        solutionLines: ["Bu padişah Yeniçeriyi tamamen ortadan kaldırmıştır."],
        answer: "II. Mahmut.",
      },
      miniConclusion: "II. Mahmut'un kesin çözümü onu başarıya taşıdı. Şimdi onun ardılının, padişahlık yetkisini ilk kez sınırlayan büyük fermanına bakalım.",
      miniChallenge: {
        question: "Nizam-ı Cedit'i kuran padişah kimdir?",
        answer: "III. Selim.",
      },
    },
    {
      step: 4,
      title: "Tanzimat Fermanı (1839)",
      pattern: "rule-first",
      bridge: "II. Mahmut'un merkezileşme çabaları, oğlu döneminde nasıl bir anayasal adıma dönüştü?",
      rule: "1839'da Sultan Abdülmecit döneminde, Sadrazam MUSTAFA REŞİT PAŞA'nın öncülüğünde TANZİMAT FERMANI (Gülhane Hatt-ı Hümayunu) ilan edilmiştir. Padişah kendi yetkisini İLK KEZ kanunla sınırlamış; can, mal, namus güvenliği ve kanun önünde eşitlik TÜM TEBAAYA tanınmıştır.",
      why: [
        "Padişahın yetkisini kendi sınırlaması görülmemiş bir adımdı.",
        "\"Tüm tebaa\" Müslüman-gayrimüslim herkesi kapsar.",
      ],
      diagram: TanzimatFermanDiagram(),
      diagramCaption: "Tanzimat Fermanı (1839): padişah yetkisini ilk kez sınırladı — tüm tebaaya genel haklar.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Tanzimat Fermanı hangi yılda ilan edilmiştir ve temel önemi nedir?",
        solutionLines: ["Bu ferman padişahın kendi iradesiyle ilan edilmiştir."],
        answer: "1839; padişahın ilk kez kendi yetkisini kanunla sınırlaması ve tüm tebaaya kanun önünde eşitlik-güvence tanımasıdır.",
      },
      miniConclusion: "Tanzimat tüm tebaaya genel haklar getirdi. Şimdi bundan 17 yıl sonra, farklı bir nedenle çıkan bir başka fermanı keşfedelim.",
      miniChallenge: {
        question: "Tanzimat Fermanı'nı hangi sadrazam ilan etmiştir?",
        answer: "Mustafa Reşit Paşa.",
      },
    },
    {
      step: 5,
      title: "Keşif: Islahat Fermanı Neden Farklı Bir Amaçla Çıktı?",
      pattern: "discovery",
      bridge: "Bir savaş kaybedilince, galip devletlerin baskısı hangi fermanı doğurdu?",
      rule: "Kırım Savaşı sonrası Avrupa devletlerinin baskısıyla, 1856'da ISLAHAT FERMANI ilan edilmiştir; bu ferman özellikle GAYRIMÜSLİMLERE yönelik olup Müslüman-gayrimüslim TAM EŞİTLİĞİ derinleştirmiştir (memurluk, askerlik-bedelli, okul açma hakkı).",
      why: [
        "Avrupa, savaş sonrası gayrimüslim haklarının genişletilmesini istedi.",
        "Bu, Tanzimat'tan farklı olarak somut haklar (memurluk, okul) getirdi.",
      ],
      diagram: IslahatFermanDiscoveryDiagram(),
      diagramCaption: "Kırım Savaşı sonrası Avrupa baskısı → Islahat Fermanı (1856) → gayrimüslimlere tam eşitlik.",
      example: {
        prompt: "Islahat Fermanı (1856) özellikle kime yöneliktir?",
        solutionLines: ["Bu ferman Kırım Savaşı sonrası Avrupa baskısıyla çıkmıştır."],
        answer: "Gayrimüslimlere — Müslüman-gayrimüslim tam eşitliğini derinleştirir.",
      },
      miniConclusion: "Islahat Fermanı dış baskıyla, gayrimüslimlere yönelik çıktı. Şimdi bu iki fermanın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Islahat Fermanı hangi savaşın sonrasında ilan edilmiştir?",
        answer: "Kırım Savaşı.",
      },
    },
    {
      step: 6,
      title: "Tanzimat vs Islahat",
      pattern: "misconception",
      bridge: "İkisi de Abdülmecit döneminde çıktı — aynı kapsam ve nedene mi sahipler?",
      rule: "Tanzimat (1839) TÜM TEBAAYA yönelik GENEL bir ferman olup İÇ ıslahat iradesiyle çıkmıştır. Islahat (1856) ise özellikle GAYRIMÜSLİMLERE yönelik olup Kırım Savaşı sonrası DIŞ (Avrupa) baskısıyla çıkmıştır.",
      why: [
        "Tanzimat padişahın iradesiyle, GENEL bir düzenlemedir.",
        "Islahat dış baskıyla, ÖZEL olarak gayrimüslimlere yöneliktir.",
      ],
      diagram: TanzimatVsIslahatTrapDiagram(),
      diagramCaption: "Tanzimat (1839, tüm tebaa, iç irade) vs Islahat (1856, gayrimüslim, dış baskı).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Tanzimat ve Islahat Fermanları aynı kapsamda, aynı nedenle ilan edilmiş iki benzer belgedir.\"",
        whyWrong: "Tanzimat (1839) TÜM tebaaya yönelik GENEL bir fermandır ve İÇ ıslahat iradesiyle çıkmıştır. Islahat (1856) ise özellikle GAYRIMÜSLİMLERE yöneliktir ve Kırım Savaşı sonrası Avrupa'nın DIŞ baskısıyla ilan edilmiştir. Kapsam ve neden bakımından farklıdırlar.",
      },
      example: {
        prompt: "Tanzimat ile Islahat Fermanı arasındaki temel fark nedir?",
        solutionLines: ["Fark hem kapsamda hem çıkış nedenindedir."],
        answer: "Tanzimat tüm tebaaya genel haklar tanır; Islahat özellikle gayrimüslimlere yönelik eşitlik getirir (Avrupa baskısı/Kırım Savaşı sonrası).",
      },
      miniConclusion: "Tanzimat genel ve iç kaynaklı, Islahat özel ve dış kaynaklıdır. Şimdi bu anayasal sürecin zirvesine, Meşrutiyet dönemlerine bakalım.",
      miniChallenge: {
        question: "Islahat Fermanı hangi hakları gayrimüslimlere tanımıştır?",
        answer: "Devlet memurluğu, askerlik (bedelli) ve okul açma hakkı.",
      },
    },
    {
      step: 7,
      title: "I. Meşrutiyet (1876)",
      pattern: "rule-first",
      bridge: "Fermanlardan sonra, Osmanlı gerçek bir anayasaya ve parlamentoya nasıl kavuştu?",
      rule: "1876'da II. Abdülhamit döneminde İLK OSMANLI ANAYASASI olan KANUN-İ ESASİ ilan edilmiş, MECLİS-İ MEBUSAN (ilk parlamento) açılmıştır. Ancak 1877-78 OSMANLI-RUS SAVAŞI (93 Harbi) bahanesiyle meclis kapatılmış, İSTİBDAT (baskı) dönemi başlamıştır.",
      why: [
        "Kanun-i Esasi padişah yetkisini gerçek bir anayasaya bağladı.",
        "93 Harbi bahanesiyle meclis kapatılıp istibdat başladı.",
      ],
      diagram: IMesrutiyetDiagram(),
      diagramCaption: "I. Meşrutiyet (1876): Kanun-i Esasi + Meclis-i Mebusan → 93 Harbi bahanesiyle kapatıldı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "İlk Osmanlı anayasası hangisidir ve hangi dönemde ilan edilmiştir?",
        solutionLines: ["Bu anayasa I. Meşrutiyet'le birlikte ilan edilmiştir."],
        answer: "Kanun-i Esasi; I. Meşrutiyet (1876), II. Abdülhamit döneminde.",
      },
      miniConclusion: "I. Meşrutiyet bir savaş bahanesiyle kesintiye uğradı. Şimdi bu meşrutiyetin 32 yıl sonra nasıl yeniden canlandığına bakalım.",
      miniChallenge: {
        question: "I. Meşrutiyet'te açılan ilk Osmanlı parlamentosu hangisidir?",
        answer: "Meclis-i Mebusan.",
      },
    },
    {
      step: 8,
      title: "II. Meşrutiyet (1908)",
      pattern: "rule-first",
      bridge: "İstibdat dönemi nasıl sona erdi, anayasa nasıl geri geldi?",
      rule: "1908'de İTTİHAT VE TERAKKİ CEMİYETİ'nin baskısıyla II. Abdülhamit anayasayı YENİDEN yürürlüğe koymuş, meclis tekrar açılmıştır (II. Meşrutiyet). 1909'daki 31 MART OLAYI sonrası II. Abdülhamit TAHTTAN İNDİRİLMİŞTİR.",
      why: [
        "İttihat-Terakki baskısıyla anayasa yeniden yürürlüğe girdi.",
        "31 Mart Olayı gericilik ayaklanmasıydı, Abdülhamit'i devirdi.",
      ],
      diagram: IIMesrutiyetDiagram(),
      diagramCaption: "II. Meşrutiyet (1908): İttihat-Terakki baskısı → 31 Mart Olayı (1909) → Abdülhamit tahttan indirildi.",
      example: {
        prompt: "II. Abdülhamit'in tahttan indirilmesiyle sonuçlanan olay hangisidir?",
        solutionLines: ["Bu olay bir gericilik ayaklanmasıdır."],
        answer: "31 Mart Olayı (1909).",
      },
      miniConclusion: "II. Meşrutiyet İttihat-Terakki'nin baskısıyla geldi, 31 Mart Olayı ile Abdülhamit dönemini kapattı. Şimdi bu iki meşrutiyetin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "II. Meşrutiyet hangi yılda, hangi örgütün baskısıyla ilan edilmiştir?",
        answer: "1908; İttihat ve Terakki Cemiyeti baskısıyla.",
      },
    },
    {
      step: 9,
      title: "I. Meşrutiyet vs II. Meşrutiyet",
      pattern: "misconception",
      bridge: "İkisi de aynı anayasayı (Kanun-i Esasi) konu ediyor — aynı olay mı?",
      rule: "I. Meşrutiyet (1876) Kanun-i Esasi'nin İLK KEZ ilan edildiği dönemdir; II. Meşrutiyet (1908) ise bu anayasanın İttihat-Terakki baskısıyla YENİDEN yürürlüğe girdiği dönemdir. Aralarında 32 yıl vardır.",
      why: [
        "I. Meşrutiyet padişahın kendi kararıyla ilan edildi, kısa sürdü.",
        "II. Meşrutiyet örgütlü siyasi baskıyla yeniden yürürlüğe girdi.",
      ],
      diagram: IMesrutiyetVsIIMesrutiyetTrapDiagram(),
      diagramCaption: "I. Meşrutiyet (1876, ilk ilan) vs II. Meşrutiyet (1908, yeniden yürürlük) — 32 yıl arayla.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"I. Meşrutiyet ve II. Meşrutiyet aynı anda, aynı anayasanın ilk ve tek ilanıdır.\"",
        whyWrong: "I. Meşrutiyet (1876) Kanun-i Esasi'nin İLK ilanıdır; II. Meşrutiyet (1908) ise aynı anayasanın İttihat-Terakki baskısıyla YENİDEN yürürlüğe girmesidir. Aralarında 32 yıllık bir istibdat dönemi vardır.",
      },
      example: {
        prompt: "İttihat ve Terakki'nin baskısıyla anayasanın yeniden yürürlüğe girdiği dönem hangisidir?",
        solutionLines: ["Bu dönem ilk ilandan 32 yıl sonradır."],
        answer: "II. Meşrutiyet (1908).",
      },
      miniConclusion: "Aynı anayasa iki kez yürürlüğe girdi ama farklı koşullarda. Şimdi devleti dağılmaktan kurtarmaya çalışan fikir akımlarına bakalım.",
      miniChallenge: {
        question: "I. Meşrutiyet hangi savaş bahanesiyle sona ermiştir?",
        answer: "1877-78 Osmanlı-Rus Savaşı (93 Harbi).",
      },
    },
    {
      step: 10,
      title: "Fikir Akımları: Dağılmayı Önleme Çabaları",
      pattern: "rule-first",
      bridge: "Fermanlar ve anayasalar yetmeyince, aydınlar devleti kurtarmak için hangi fikirleri geliştirdi?",
      rule: "Osmanlı'yı dağılmaktan kurtarmak için OSMANLICILIK, İSLAMCILIK (Ümmetçilik), TÜRKÇÜLÜK (Milliyetçilik), BATICILIK ve Adem-i Merkeziyetçilik gibi fikir akımları geliştirilmiştir.",
      why: [
        "Osmanlıcılık tüm tebaayı \"Osmanlı\" kimliğinde birleştirmeyi amaçlar.",
        "Türkçülük ileride Millî Mücadele'nin fikrî temellerinden biri olur.",
      ],
      diagram: IdeologiesDiagram(),
      diagramCaption: "Osmanlıcılık, İslamcılık, Türkçülük, Batıcılık, Adem-i Merkeziyetçilik — dağılmayı önleme fikirleri.",
      badges: ["temel-kural"],
      example: {
        prompt: "Osmanlı'yı dağılmaktan kurtarmaya yönelik başlıca fikir akımları nelerdir?",
        solutionLines: ["Bu akımlardan biri ileride Millî Mücadele'nin temeli olacaktır."],
        answer: "Osmanlıcılık, İslamcılık, Türkçülük (Milliyetçilik), Batıcılık.",
      },
      miniConclusion: "Bu fikir akımlarından Türkçülük geleceğe taşınacaktır. Şimdi Kanun-i Esasi'nin, çok sonraki bir Cumhuriyet anayasasıyla nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "İleride Millî Mücadele'nin fikrî temellerinden biri olan akım hangisidir?",
        answer: "Türkçülük (Milliyetçilik).",
      },
    },
    {
      step: 11,
      title: "Kanun-i Esasi vs 1921 Teşkilat-ı Esasiye",
      pattern: "misconception",
      bridge: "İkisi de \"ilk anayasa\" olarak anılır — aynı devletin anayasası mı?",
      rule: "Kanun-i Esasi (1876) İLK OSMANLI ANAYASASIDIR; padişahlık devam ederken ilan edilmiştir. 1921 Teşkilat-ı Esasiye ise İLK TÜRK (Millî Mücadele dönemi) ANAYASASIDIR; TBMM tarafından hazırlanmıştır.",
      why: [
        "Kanun-i Esasi, padişahlı Osmanlı Devleti çatısında ilan edildi.",
        "1921 Anayasası, egemenliği millete veren TBMM'nin eseridir.",
      ],
      diagram: KanuniEsasiVsCumhuriyetTrapDiagram(),
      diagramCaption: "Kanun-i Esasi (1876, Osmanlı) vs 1921 Teşkilat-ı Esasiye (Türk/Millî Mücadele) — farklı devletler.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Kanun-i Esasi ve 1921 Teşkilat-ı Esasiye aynı anayasadır, sadece farklı yıllarda güncellenmiştir.\"",
        whyWrong: "Kanun-i Esasi (1876) OSMANLI DEVLETİ'nin ilk anayasasıdır. 1921 Teşkilat-ı Esasiye ise TBMM'nin hazırladığı, yeni kurulan TÜRK devletinin (Millî Mücadele döneminin) ilk anayasasıdır. İki ayrı devlete ait iki ayrı belgedir.",
      },
      example: {
        prompt: "TBMM tarafından hazırlanan ilk Türk anayasası hangisidir?",
        solutionLines: ["Bu anayasa Kanun-i Esasi'den çok sonradır."],
        answer: "1921 Teşkilat-ı Esasiye.",
      },
      miniConclusion: "Kanun-i Esasi Osmanlı'nın, 1921 Anayasası ise yeni Türk devletinin ilk anayasasıdır. Şimdi tüm bu dağılma dönemini kronolojik olarak test edelim.",
      miniChallenge: {
        question: "İlk Osmanlı anayasası hangisidir?",
        answer: "Kanun-i Esasi (1876).",
      },
    },
    {
      step: 12,
      title: "Genel Ferman-Meşrutiyet Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Vaka-i Hayriye'den II. Meşrutiyet'e kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Dağılma Dönemi'nin tüm olayları KRONOLOJİK bir zincirdir; her ferman ve her meşrutiyet FARKLI bir kapsama, nedene ve sonuca sahiptir.",
      why: [
        "1826 Vaka-i Hayriye → 1839 Tanzimat arası merkezileşmedir.",
        "1876 I. Meşrutiyet → 1908 II. Meşrutiyet arası 32 yıllık istibdattır.",
      ],
      diagram: FinalDissolutionTimelineWorkedDiagram(),
      diagramCaption: "1826 Vaka-i Hayriye → 1839 Tanzimat → 1856 Islahat → 1876/1908 Meşrutiyet.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Tanzimat Fermanı ile Islahat Fermanı arasında hangi savaş yaşanmıştır?",
        solutionLines: ["Bu savaş Islahat Fermanı'nın doğrudan nedenidir."],
        answer: "Kırım Savaşı.",
      },
      miniConclusion: "Osmanlı Dağılma Dönemi konusunu tamamladın! Vaka-i Hayriye'den II. Meşrutiyet'e, Tanzimat'tan fikir akımlarına kadar tüm zinciri kurdun — her belgenin ve her dönemin FARKLI bir kapsama ve nedene sahip olduğunu gördün.",
      miniChallenge: {
        question: "Islahat Fermanı'nı Tanzimat'tan ayıran temel özellik nedir?",
        answer: "Gayrimüslimlere özel yönelmesi ve dış (Avrupa) baskıyla çıkması.",
      },
    },
  ],
  finalSummary: [
    "II. Mahmut, 1826 Vaka-i Hayriye ile Yeniçeriyi kaldırdı (III. Selim'in aksine başarılı oldu); nazırlıklar, ilk resmî gazete, ilk nüfus sayımı ve müsaderenin kaldırılmasıyla devleti merkezileştirdi.",
    "Tanzimat Fermanı (1839, Mustafa Reşit Paşa) padişah yetkisini ilk kez sınırladı, tüm tebaaya genel haklar tanıdı; Islahat Fermanı (1856) ise Kırım Savaşı sonrası Avrupa baskısıyla özellikle gayrimüslimlere yönelik eşitlik getirdi.",
    "I. Meşrutiyet (1876, Kanun-i Esasi, Meclis-i Mebusan) 93 Harbi bahanesiyle kapatıldı; II. Meşrutiyet (1908, İttihat-Terakki) ile anayasa yeniden yürürlüğe girdi, 31 Mart Olayı (1909) ile II. Abdülhamit tahttan indirildi.",
    "Osmanlıcılık, İslamcılık, Türkçülük, Batıcılık gibi fikir akımları dağılmayı önlemeye çalıştı; Türkçülük ileride Millî Mücadele'nin fikrî temellerinden biri oldu.",
    "Kanun-i Esasi (1876) Osmanlı'nın, 1921 Teşkilat-ı Esasiye ise yeni Türk devletinin (Millî Mücadele) ilk anayasasıdır — ikisi ayrı devletlere aittir.",
  ],
};
