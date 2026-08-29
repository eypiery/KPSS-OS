import {
  ArmyStructureDiagram,
  DivanHumayunDiagram,
  EconomyAndMilletSystemDiagram,
  EducationAndLawDiagram,
  FinalInstitutionMatchingWorkedDiagram,
  KapikuluVsTimarliTrapDiagram,
  KazaskerVsSeyhulislamTrapDiagram,
  LandSystemHierarchyDiagram,
  MilletSystemVsEqualCitizenshipTrapDiagram,
  NisanciVsDefterdarTrapDiagram,
  ProvincialAdminHierarchyDiagram,
  StateStructureMasterDiagram,
  TimarSystemChainDiscoveryDiagram,
} from "../diagrams/osmanli-kultur-uygarlik-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-05-osmanli-kultur-uygarlik.md'den elle türetildi (bilgi kaybı yok).
 * 4 alt konu (Devlet Yönetimi, Ordu, Toprak Sistemi, Eğitim-Hukuk-Ekonomi)
 * Osmanlı bloğunun en istikrarlı soru alanı olduğundan 12 bölümle işlendi.
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * rule-first(4) → misconception(5) → discovery(6) → rule-first(7) →
 * misconception(8) → rule-first(9) → rule-first(10) → misconception(11) →
 * worked-question(12) — art arda en fazla 2 aynı pattern (3,4 ve 9,10).
 */
export const tar05OsmanliKulturUygarlikLesson: LessonContent = {
  hero: {
    title: "Osmanlı Kültür ve Uygarlığı",
    oneLiner:
      "Bu konu ezber değil eşleştirmedir — her kurum TEK bir göreve, her asker sınıfı TEK bir gelir kaynağına karşılık gelir; karışıklık hep bu eşleşmeyi bozmaya çalışır.",
    importance: "Yüksek",
  },
  overviewDiagram: StateStructureMasterDiagram(),
  sections: [
    {
      step: 1,
      title: "Divan-ı Hümayun ve Üyeleri",
      pattern: "rule-first",
      rule: "Divan-ı Hümayun, Osmanlı'nın EN YÜKSEK yönetim ve danışma organıdır; başkanlığını önce PADİŞAH, sonra SADRAZAM yapmıştır. Üyeleri arasında Sadrazam (padişah vekili), Kazasker (askerî-hukuk davaları), Defterdar (maliye), Nişancı (tapu-tuğra) ve Kaptan-ı Derya (donanma) bulunur.",
      why: [
        "Devlet büyüyünce başkanlık zamanla Sadrazam'a devredildi.",
        "Her üyenin görevi kesin çizgilerle ayrılmıştır.",
      ],
      diagram: DivanHumayunDiagram(),
      diagramCaption: "Divan-ı Hümayun: Sadrazam, Kazasker, Defterdar, Nişancı, Kaptan-ı Derya — her biri ayrı görevde.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Divan'da maliye ve hazineden sorumlu üye kimdir?",
        solutionLines: ["Bu görev devletin gelir-giderini ilgilendirir."],
        answer: "Defterdar.",
      },
      miniConclusion: "Divan üyelerinin her biri farklı bir işten sorumludur. Şimdi Divan'a benzeyen ama aslında üyesi olmayan bir makama, Şeyhülislam'a bakalım.",
      miniChallenge: {
        question: "Divan'da tapu-kadastro işlerini yürüten ve fermanlara tuğra çeken üye kimdir?",
        answer: "Nişancı.",
      },
    },
    {
      step: 2,
      title: "Kazasker vs Şeyhülislam",
      pattern: "misconception",
      bridge: "İkisi de dinî-hukuki konularla ilgilenir — ikisi de Divan üyesi midir?",
      rule: "Kazasker, askerî ve hukuk-eğitim davalarına bakan bir DİVAN ÜYESİDİR. Şeyhülislam ise fetva veren en yüksek dinî makamdır ama Divan'ın ASIL ÜYESİ DEĞİLDİR — yalnızca gerektiğinde danışılır.",
      why: [
        "Kazasker Divan'da yer alır ve doğrudan dava görür.",
        "Şeyhülislam yalnızca sorulunca fetva bildirir.",
      ],
      diagram: KazaskerVsSeyhulislamTrapDiagram(),
      diagramCaption: "Kazasker (Divan üyesi, dava görür) vs Şeyhülislam (Divan üyesi değil, fetva verir).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Şeyhülislam da Kazasker gibi Divan-ı Hümayun'un asıl üyelerinden biridir.\"",
        whyWrong: "Şeyhülislam, dinî-hukuki konularda fetva veren en yüksek makamdır ama Divan-ı Hümayun'un ASIL ÜYESİ değildir; yalnızca gerektiğinde görüşüne başvurulur. Divan üyesi olan Kazasker'dir.",
      },
      example: {
        prompt: "Divan'da askerî ve hukuki-eğitim davalarına bakan üye kimdir?",
        solutionLines: ["Bu üye Şeyhülislam'dan farklı olarak doğrudan dava görür."],
        answer: "Kazasker.",
      },
      miniConclusion: "Kazasker Divan üyesidir, Şeyhülislam yalnızca danışılır. Şimdi merkezden taşraya, yönetimin nasıl örgütlendiğine bakalım.",
      miniChallenge: {
        question: "Şeyhülislam'ın temel görevi nedir?",
        answer: "Dinî-hukuki konularda fetva vermek.",
      },
    },
    {
      step: 3,
      title: "Taşra Yönetimi",
      pattern: "rule-first",
      bridge: "Merkezdeki Divan'ın kararları taşrada nasıl uygulanıyordu?",
      rule: "Taşra yönetimi EYALET → SANCAK → KAZA → KÖY sıralamasıyla örgütlenmiştir. Eyaleti BEYLERBEYİ, sancağı SANCAK BEYİ yönetir; kaza düzeyinde KADI adalet, belediye ve yerel yönetim görevlerini BİR ARADA yürütür.",
      why: [
        "Bu kademeli yapı merkezi otoriteyi en ücra köye taşır.",
        "Kadı'da adalet, belediye ve yerel yönetim bir aradadır.",
      ],
      diagram: ProvincialAdminHierarchyDiagram(),
      diagramCaption: "Eyalet (Beylerbeyi) → Sancak (Sancak Beyi) → Kaza (Kadı) → Köy.",
      badges: ["temel-kural"],
      example: {
        prompt: "Osmanlı taşra yönetiminde kaza düzeyinde adalet ve yerel yönetimden sorumlu görevli kimdir?",
        solutionLines: ["Bu görevli aynı zamanda belediye işlerine de bakar."],
        answer: "Kadı.",
      },
      miniConclusion: "Taşra yönetimi eyaletten köye kademeli bir zincirdir. Şimdi bu düzenin dayandığı askeri yapıya bakalım.",
      miniChallenge: {
        question: "Eyaleti kim yönetir?",
        answer: "Beylerbeyi.",
      },
    },
    {
      step: 4,
      title: "Ordu Yapısı: Kapıkulu vs Eyalet Askerleri",
      pattern: "rule-first",
      bridge: "Bu geniş toprakları koruyan ordu nasıl iki farklı biçimde örgütlenmişti?",
      rule: "Osmanlı ordusu iki temel gruptan oluşur: KAPIKULU ASKERLERİ (Yeniçeri, Cebeci, Topçu, Sipahi — devşirme kökenli, MERKEZDE) ve EYALET ASKERLERİ (Tımarlı Sipahiler — toprak karşılığı asker yetiştiren, TAŞRADA).",
      why: [
        "Kapıkulu devşirmeyle toplanır, merkezde padişahın emrindedir.",
        "Eyalet askerleri taşradadır, toprak geliriyle asker yetiştirir.",
      ],
      diagram: ArmyStructureDiagram(),
      diagramCaption: "Kapıkulu (Yeniçeri vb., merkez, devşirme) vs Eyalet Askerleri (Tımarlı Sipahi, taşra, toprak karşılığı).",
      example: {
        prompt: "Osmanlı piyade sınıfını oluşturan kapıkulu askerleri hangileridir?",
        solutionLines: ["Bu sınıf devşirme kökenlidir ve merkezde bulunur."],
        answer: "Yeniçeriler.",
      },
      miniConclusion: "Kapıkulu merkezde, Eyalet Askerleri taşradadır. Şimdi bu iki sınıfın en sık karıştırılan özelliğine, maaş meselesine bakalım.",
      miniChallenge: {
        question: "Devşirme sistemi nedir?",
        answer: "Hristiyan çocuklarının seçilip eğitilerek devlet/askerî hizmete (özellikle Kapıkulu'na) alınmasıdır.",
      },
    },
    {
      step: 5,
      title: "Kapıkulu vs Tımarlı Sipahi: Maaş Meselesi",
      pattern: "misconception",
      bridge: "İkisi de asker — ikisi de devletten maaş mı alır?",
      rule: "Kapıkulu askerleri hazineden MAAŞLI ödenir; Tımarlı Sipahiler ise MAAŞ ALMAZ, kendilerine tahsis edilen toprağın gelirinden geçinir ve bu gelirle asker besler.",
      why: [
        "Kapıkulu merkezi hazineden düzenli nakit maaş alır.",
        "Tımarlı Sipahi toprak vergi gelirinden geçinir, maaş almaz.",
      ],
      diagram: KapikuluVsTimarliTrapDiagram(),
      diagramCaption: "Kapıkulu (maaşlı, hazineden) vs Tımarlı Sipahi (maaşsız, toprak gelirinden).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Tımarlı Sipahiler de Kapıkulu gibi devletten düzenli maaş alır.\"",
        whyWrong: "Tımarlı Sipahiler maaş ALMAZ; kendilerine verilen toprağın (tımarın) gelirinden geçinir ve bu gelirle asker yetiştirirler. Maaşlı olan yalnızca Kapıkulu askerleridir.",
      },
      example: {
        prompt: "Kapıkulu askerleri ile eyalet askerleri arasındaki temel fark nedir?",
        solutionLines: ["Fark, gelirin nereden geldiğidir."],
        answer: "Kapıkulu maaşlıdır ve merkezdedir (devşirme); eyalet askerleri (Tımarlı Sipahi) toprak geliri karşılığı asker besler, maaş almaz.",
      },
      miniConclusion: "Maaş yalnızca Kapıkulu'ya özgüdür. Şimdi Tımarlı Sipahi'yi besleyen toprak sisteminin nasıl işlediğini keşfedelim.",
      miniChallenge: {
        question: "Tımarlı Sipahi geçimini nereden sağlar?",
        answer: "Kendisine verilen toprağın (tımarın) gelirinden.",
      },
    },
    {
      step: 6,
      title: "Keşif: Tımar Sisteminin Zinciri",
      pattern: "discovery",
      bridge: "Bir sipahi maaş almadan nasıl sürekli asker besleyebiliyordu?",
      rule: "Tımar sisteminde toprak geliri sipahiye verilir; bu gelir hem ASKER BESLENMESİNİ hem ÜRETİMİN SÜREKLİLİĞİNİ hem de GÜVENLİĞİ bir arada sağlar. Bu zincir bozulduğunda üçü BİRLİKTE zayıflar.",
      why: [
        "Toprak geliri sipahinin geçimini ve askerini karşılar.",
        "Bu üçlü fayda bağlıdır: biri bozulunca hepsi zayıflar.",
      ],
      diagram: TimarSystemChainDiscoveryDiagram(),
      diagramCaption: "Toprak geliri → asker + üretim + güvenlik → bozulunca üçü birlikte zayıflar.",
      example: {
        prompt: "Tımar sisteminin sağladığı üç temel yarar nedir?",
        solutionLines: ["Bu üç yarar birbirine bağlı bir zincir oluşturur."],
        answer: "Toprak geliriyle asker beslenmesi, üretimin sürekliliği ve ülke güvenliği.",
      },
      miniConclusion: "Tımar sistemi asker, üretim ve güvenliği tek zincirde birleştirir. Şimdi bu toprakların kendi içindeki gelir sıralamasına bakalım.",
      miniChallenge: {
        question: "Tımar sisteminin bozulması Osmanlı için ne anlama gelir?",
        answer: "Asker, üretim ve güvenlik zincirinin birlikte zayıflaması — gerilemede etkili bir faktördür.",
      },
    },
    {
      step: 7,
      title: "Toprak Sistemi: Has-Zeamet-Tımar",
      pattern: "rule-first",
      bridge: "Sipahiye verilen toprak herkese aynı büyüklükte miydi?",
      rule: "Dirlik toprakları gelirine göre üçe ayrılır: HAS (en yüksek gelir, üst yöneticiler), ZEAMET (orta gelir) ve TIMAR (en küçük gelir, sipahi). Bu toprakların çoğu MİRİ (devletin) arazidir.",
      why: [
        "Has, sadrazam gibi üst düzey yöneticilere ayrılan en büyük gelirdir.",
        "Tımar, sıradan sipahiye verilen en küçük gelirli topraktır.",
      ],
      diagram: LandSystemHierarchyDiagram(),
      diagramCaption: "Has (en yüksek) > Zeamet (orta) > Tımar (en küçük) — dirlik topraklarının gelir sıralaması.",
      badges: ["temel-kural"],
      example: {
        prompt: "Dirlik topraklarının gelire göre sıralaması (büyükten küçüğe) nasıldır?",
        solutionLines: ["En büyük gelir üst düzey yöneticilere ayrılır."],
        answer: "Has > Zeamet > Tımar.",
      },
      miniConclusion: "Has en büyük, Tımar en küçük gelirli dirlik toprağıdır. Şimdi Divan üyelerinden ikisinin, Nişancı ve Defterdar'ın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Dirlik topraklarının çoğunluğu kime aittir?",
        answer: "Devlete (miri arazi).",
      },
    },
    {
      step: 8,
      title: "Nişancı vs Defterdar",
      pattern: "misconception",
      bridge: "İkisi de Divan'ın önemli üyeleri — ama işleri aynı mı?",
      rule: "Nişancı, TAPU-KADASTRO işlerini yürütür ve fermanlara TUĞRA çeker; Defterdar ise MALİYE ve HAZİNEDEN sorumludur. Biri belge/toprak kaydı, diğeri devletin parasıyla ilgilenir.",
      why: [
        "Nişancı toprak kaydı ve ferman tuğrasından sorumludur.",
        "Defterdar devletin gelir-giderini, hazineyi yönetir.",
      ],
      diagram: NisanciVsDefterdarTrapDiagram(),
      diagramCaption: "Nişancı (tapu-kadastro, tuğra) vs Defterdar (maliye, hazine) — farklı görev alanları.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Nişancı da Defterdar gibi devletin maliye işlerinden sorumludur.\"",
        whyWrong: "Nişancı'nın görevi tapu-kadastro işleri ve fermanlara tuğra çekmektir; maliye ve hazineden sorumlu olan DEFTERDAR'dır. İki görev birbirinden tamamen ayrıdır.",
      },
      example: {
        prompt: "Fermanlara padişah tuğrasını çeken görevli kimdir?",
        solutionLines: ["Bu görevli aynı zamanda tapu-kadastro işlerine de bakar."],
        answer: "Nişancı.",
      },
      miniConclusion: "Nişancı toprak/belge, Defterdar para işidir. Şimdi Osmanlı'nın eğitim ve hukuk kurumlarına bakalım.",
      miniChallenge: {
        question: "Devletin gelir-gider işlerinden sorumlu Divan üyesi kimdir?",
        answer: "Defterdar.",
      },
    },
    {
      step: 9,
      title: "Eğitim ve Hukuk",
      pattern: "rule-first",
      bridge: "Osmanlı, hem din adamı hem devlet yöneticisi yetiştirmek için hangi kurumları kullandı?",
      rule: "Eğitimde temel kurum MEDRESE'dir; yönetici ve devşirme kökenli devlet adamlarını yetiştiren saray okulu ise ENDERUN'dur. Hukukta ŞER'İ HUKUK (dinî) ile ÖRFİ HUKUK (padişah/kanun) BİR ARADA uygulanır.",
      why: [
        "Medrese, ilmiye sınıfını (din adamı, kadı) yetiştirir.",
        "Enderun, devşirme gençleri üst düzey yönetici yapar.",
      ],
      diagram: EducationAndLawDiagram(),
      diagramCaption: "Medrese (temel eğitim) vs Enderun (saray/yönetici) — Şer'i (dinî) + Örfi (kanun) hukuku birlikte.",
      badges: ["temel-kural"],
      example: {
        prompt: "Osmanlı'da yönetici yetiştiren saray okulu hangisidir?",
        solutionLines: ["Bu okul devşirme kökenli gençleri yetiştirir."],
        answer: "Enderun.",
      },
      miniConclusion: "Medrese temel, Enderun yönetici eğitimidir. Şimdi Osmanlı ekonomisine ve gayrimüslimlerin durumuna bakalım.",
      miniChallenge: {
        question: "Osmanlı'da temel eğitim kurumu hangisidir?",
        answer: "Medrese.",
      },
    },
    {
      step: 10,
      title: "Ekonomi ve Millet Sistemi",
      pattern: "rule-first",
      bridge: "Osmanlı ekonomisi neye dayanır, farklı dinden topluluklar nasıl yönetilirdi?",
      rule: "Osmanlı ekonomisinde TARIM esastır; esnaf LONCA teşkilatlarıyla, fiyatlar NARH ile denetlenir; İpek ve Baharat yolları önemlidir. Gayrimüslimler ise MİLLET SİSTEMİ içinde dinî topluluklar hâlinde örgütlenip iç işlerinde serbest bırakılmıştır.",
      why: [
        "Lonca esnafın üretim ve fiyatını kendi içinde denetler.",
        "Millet sistemi toplulukların iç işlerini (evlilik, miras) yönetir.",
      ],
      diagram: EconomyAndMilletSystemDiagram(),
      diagramCaption: "Lonca, narh, İpek/Baharat yolları — millet sistemi: gayrimüslimler iç işlerinde serbest.",
      example: {
        prompt: "Osmanlı'da esnafın kendi içinde örgütlendiği teşkilata ne ad verilir?",
        solutionLines: ["Bu teşkilat üretim ve fiyat denetimi de yapar."],
        answer: "Lonca.",
      },
      miniConclusion: "Millet sistemi gayrimüslimlere iç işlerinde serbestlik tanır. Şimdi bu serbestliğin \"eşitlik\" ile nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Osmanlı'da gayrimüslimlerin dinî topluluklar hâlinde örgütlendiği sisteme ne ad verilir?",
        answer: "Millet sistemi.",
      },
    },
    {
      step: 11,
      title: "Millet Sistemi vs Eşit Vatandaşlık",
      pattern: "misconception",
      bridge: "Millet sistemindeki \"serbestlik\", gayrimüslimlerin Müslümanlarla eşit olduğu anlamına mı gelir?",
      rule: "Millet sistemi gayrimüslimlere yalnızca İÇ İŞLERİNDE (dinî, aile, miras) serbestlik tanır; bu bir EŞİT VATANDAŞLIK değildir. Eşit vatandaşlık kavramı çok daha sonra, TANZİMAT ve ISLAHAT Fermanlarıyla gündeme gelmiştir.",
      why: [
        "Millet sistemi özerklik sağlar ama hukuki eşitlik değildir.",
        "Eşit vatandaşlık, Tanzimat (1839) ve Islahat (1856) ile geldi.",
      ],
      diagram: MilletSystemVsEqualCitizenshipTrapDiagram(),
      diagramCaption: "Millet sistemi (iç işlerinde serbestlik, klasik dönem) vs eşit vatandaşlık (Tanzimat/Islahat ile).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Millet sistemi, gayrimüslimlere Müslümanlarla tam eşit vatandaşlık hakları tanımıştır.\"",
        whyWrong: "Millet sistemi yalnızca dinî toplulukların İÇ İŞLERİNDE serbestliğini sağlar; genel hukuki eşitlik anlamına gelmez. Eşit vatandaşlık kavramı çok daha sonra, Tanzimat ve Islahat Fermanlarıyla (bkz. TAR-07) gündeme gelmiştir.",
      },
      example: {
        prompt: "Gayrimüslimlere Müslümanlarla eşit haklar tanıma fikri hangi dönemde ortaya çıkmıştır?",
        solutionLines: ["Bu dönem klasik Osmanlı düzeninden çok sonradır."],
        answer: "Tanzimat ve Islahat Fermanları döneminde.",
      },
      miniConclusion: "Millet sistemi serbestlik, eşit vatandaşlık ise çok sonraki bir kazanımdır. Şimdi tüm bu kurumları bir arada test edelim.",
      miniChallenge: {
        question: "Millet sistemi gayrimüslimlere hangi alanda serbestlik tanır?",
        answer: "İç işlerinde (dinî, aile, miras gibi).",
      },
    },
    {
      step: 12,
      title: "Genel Kurum-Görev Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Aşağıdaki kurumları görevleriyle doğru eşleştirebilir misin?",
      rule: "Osmanlı kurumları birbirinden BAĞIMSIZ, TEK bir göreve karşılık gelir; bir kurumun görevini bir başkasına atfetmek en sık yapılan hatadır.",
      why: [
        "Divan üyeleri her biri kendi alanında (dava, maliye, tapu) çalışır.",
        "Ordu, toprak, eğitim ve toplumsal düzen kendi eşleşmesini ister.",
      ],
      diagram: FinalInstitutionMatchingWorkedDiagram(),
      diagramCaption: "Defterdar-maliye, Nişancı-tuğra, Kazasker-dava, Kadı-yerel yönetim — her kurum tek göreve karşılık gelir.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Adalet + belediye + yerel yönetim\" görevini bir arada yürüten görevli kimdir?",
        solutionLines: ["Bu görevli kaza düzeyinde bulunur, Divan üyesi değildir."],
        answer: "Kadı.",
      },
      miniConclusion: "Osmanlı Kültür ve Uygarlığı konusunu tamamladın! Divan üyelerinden ordu sınıflarına, toprak sisteminden eğitim ve toplumsal düzene kadar her kurumun TEK bir göreve karşılık geldiğini gördün.",
      miniChallenge: {
        question: "Kaptan-ı Derya'nın görevi nedir?",
        answer: "Donanmayı yönetmek.",
      },
    },
  ],
  finalSummary: [
    "Divan-ı Hümayun en yüksek yönetim organıdır; Sadrazam (vekil), Kazasker (dava), Defterdar (maliye), Nişancı (tuğra/tapu) ve Kaptan-ı Derya (donanma) üyeleridir — Şeyhülislam üye değildir, yalnızca danışılır.",
    "Taşra Eyalet (Beylerbeyi) → Sancak (Sancak Beyi) → Kaza (Kadı) → Köy sıralamasıyla yönetilir; Kadı adalet+belediye+yerel yönetimi birlikte yürütür.",
    "Ordu Kapıkulu (maaşlı, devşirme, merkez, Yeniçeri) ve Eyalet Askerleri (Tımarlı Sipahi, maaşsız, toprak karşılığı, taşra) olarak ikiye ayrılır.",
    "Tımar sistemi toprak geliriyle asker besler, üretimi ve güvenliği sağlar; bozulması Osmanlı'nın gerilemesinde etkilidir. Dirlik toprakları Has > Zeamet > Tımar sırasıyla gelire göre ayrılır.",
    "Eğitimde Medrese (temel) ve Enderun (saray/yönetici) ayrı kurumlardır; hukukta Şer'i (dinî) ve Örfi (padişah kanunu) birlikte uygulanır.",
    "Ekonomi tarıma dayanır; lonca ve narh ile denetlenir. Millet sistemi gayrimüslimlere yalnızca iç işlerinde serbestlik tanır — eşit vatandaşlık değildir (o, Tanzimat/Islahat ile gelir).",
  ],
};
