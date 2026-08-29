import {
  DisGocMapDiagram,
  FinalGocWorkedMapDiagram,
  IcGocNedenSonucDiagram,
  IcGocYonMapDiagram,
  KentlesmeVsCarpikTrapDiagram,
  KirKentTuruDiagram,
  MevsimlikGocDiscoveryDiagram,
  TopluDaginikMapDiagram,
  TopluVsDaginikTrapDiagram,
  YerlesmeGocOverviewMapDiagram,
} from "../diagrams/cog-07-yerlesme-ve-goc-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-07-yerlesme-ve-goc.md'den elle türetildi (bilgi kaybı yok). Premium
 * Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: göç yönleri ve
 * yerleşme tipleri doğrudan harita üzerindeki oklar ve bölgelerle gösterilir.
 * Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * misconception(4) → rule-first(5) → discovery(6) → rule-first(7) →
 * misconception(8) → worked-question(9).
 */
export const cog07YerlesmeVeGocLesson: LessonContent = {
  hero: {
    title: "Türkiye'de Yerleşme ve Göç",
    oneLiner: "Haritaya bak: göç okları doğudan batıya akar, yerleşme biçimi suyun bolluğuna göre şekillenir.",
    importance: "Orta",
  },
  overviewDiagram: YerlesmeGocOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Kır ve Kent Yerleşmesi",
      pattern: "rule-first",
      rule: "KIR yerleşmeleri tarım-hayvancılıkla geçinen, nüfusu az yerleşmelerdir; KENT yerleşmeleri tarım DIŞI (sanayi-ticaret-hizmet) ekonomiye sahip, nüfusu fazla yerleşmelerdir.",
      why: [
        "Ekonomik faaliyet türü yerleşmenin kır mı kent mi olduğunu belirler.",
        "Nüfus yoğunluğu bu ayrımın doğal bir sonucudur.",
      ],
      diagram: KirKentTuruDiagram(),
      diagramCaption: "Kır (tarım, az nüfus) vs kent (tarım dışı, çok nüfus).",
      badges: ["temel-kural"],
      example: {
        prompt: "Kent yerleşmesinin temel ekonomik özelliği nedir?",
        solutionLines: ["Bu ekonomi tarıma dayanmaz."],
        answer: "Tarım dışı (sanayi, ticaret, hizmet) ekonomi.",
      },
      miniConclusion: "Kır tarımsal, kent tarım dışıdır. Şimdi kır yerleşmesinin toplu mu dağınık mı olduğuna bakalım.",
      miniChallenge: {
        question: "Kır yerleşmesinin temel geçim kaynağı nedir?",
        answer: "Tarım ve hayvancılık.",
      },
    },
    {
      step: 2,
      title: "Keşif: Su Kır Yerleşmesini Nasıl Şekillendirir?",
      pattern: "discovery",
      bridge: "Haritada İç Anadolu ile Karadeniz'in yerleşme deseni neden farklı?",
      rule: "Suyun AZ olduğu düz alanlarda (İç Anadolu) yerleşme TOPLU; suyun BOL ve arazinin engebeli olduğu yerlerde (Karadeniz) yerleşme DAĞINIKTIR.",
      why: [
        "Su az olunca herkes tek kaynağın etrafında toplanır.",
        "Su her yerde bol olunca tek noktaya toplanmaya gerek kalmaz.",
      ],
      diagram: TopluDaginikMapDiagram(),
      diagramCaption: "İç Anadolu (su az → toplu), Karadeniz (su bol-engebe → dağınık).",
      badges: ["kpss-sik"],
      example: {
        prompt: "İç Anadolu'da kır yerleşmesi neden topludur?",
        solutionLines: ["Bu neden su kaynağının azlığıyla ilgilidir."],
        answer: "Su kaynaklarının az olması (herkes kaynağa yakın yerleşir).",
      },
      miniConclusion: "Su azlığı toplu, su bolluğu dağınık yerleşme yaratır. Şimdi göçün yönüne bakalım.",
      miniChallenge: {
        question: "Karadeniz'de kır yerleşmesi neden dağınıktır?",
        answer: "Su bol ve arazi engebeli olduğu için.",
      },
    },
    {
      step: 3,
      title: "İç Göçün Yönü",
      pattern: "rule-first",
      bridge: "Haritadaki oka bak — insanlar hangi yönde hareket ediyor?",
      rule: "İç göç genellikle KIRDAN KENTE ve DOĞUDAN BATIYA (az gelişmişten gelişmişe, sanayi bölgelerine) doğru gerçekleşir.",
      why: [
        "Batıdaki sanayi bölgeleri iş imkânıyla göç çeker.",
        "Doğudaki kırsal bölgeler göç verir.",
      ],
      diagram: IcGocYonMapDiagram(),
      diagramCaption: "İç göç: kırdan kente, doğudan batıya.",
      badges: ["kpss-sik"],
      example: {
        prompt: "İç göç genellikle hangi yönde gerçekleşir?",
        solutionLines: ["Bu yön ekonomik gelişmişlik farkından kaynaklanır."],
        answer: "Kırdan kente, doğudan batıya.",
      },
      miniConclusion: "Göç batıya ve kente akar. Şimdi yerleşme tiplerinin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Göçün yönünü belirleyen temel etken nedir?",
        answer: "Bölgeler arası gelişmişlik farkı (iş imkânı).",
      },
    },
    {
      step: 4,
      title: "Toplu Yerleşme vs Dağınık Yerleşme",
      pattern: "misconception",
      bridge: "'Su bol yerde toplu yerleşme olur' denebilir mi?",
      rule: "TOPLU yerleşme SU AZ ve düz alanlarda; DAĞINIK yerleşme SU BOL ve engebeli alanlarda görülür — yön SIKÇA TERS kurulur.",
      why: [
        "Su kıtlığı insanları tek kaynağa mecbur bırakır (toplu).",
        "Su bolluğu her evin kendi kaynağını bulmasını sağlar (dağınık).",
      ],
      diagram: TopluVsDaginikTrapDiagram(),
      diagramCaption: "Toplu (su az) vs dağınık (su bol-engebe).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Su kaynağı bol olan yerlerde yerleşme topludur çünkü herkes suya yakın yaşamak ister.\"",
        whyWrong: "Tam tersidir: su BOL olduğunda herkesin ayrı ayrı su kaynağına erişimi olur ve yerleşme DAĞINIK olur (Karadeniz). Su AZ olduğunda ise insanlar mecburen tek kaynağın çevresinde TOPLANIR (İç Anadolu). Yön sık ters kurulur.",
      },
      example: {
        prompt: "Su kaynağının kıt olduğu düz bir bölgede yerleşme tipi nasıl olur?",
        solutionLines: ["Bu bölgede insanlar tek kaynağa mecbur kalır."],
        answer: "Toplu yerleşme.",
      },
      miniConclusion: "Su azlığı toplar, su bolluğu dağıtır. Şimdi iç göçün nedenlerine ve sonuçlarına bakalım.",
      miniChallenge: {
        question: "Karadeniz'de yerleşme neden dağınıktır?",
        answer: "Su bol ve arazi engebeli olduğu için.",
      },
    },
    {
      step: 5,
      title: "İç Göçün Nedenleri ve Sonuçları",
      pattern: "rule-first",
      bridge: "İnsanlar neden göç eder, göç ettiklerinde ne olur?",
      rule: "İç göçün NEDENLERİ iş, eğitim, sağlık, tarımda makineleşme ve toprak yetersizliğidir; SONUÇLARI kentte gecekondu-işsizlik, kırda nüfus azalmasıdır.",
      why: [
        "En önemli itici neden ekonomiktir (iş olanağı).",
        "Makineleşme kırda işgücü fazlası yaratarak göçü tetikler.",
      ],
      diagram: IcGocNedenSonucDiagram(),
      diagramCaption: "Nedenler (iş, eğitim, makineleşme) → sonuçlar (gecekondu, nüfus azalması).",
      badges: ["temel-kural"],
      example: {
        prompt: "İç göçün en önemli itici nedeni nedir?",
        solutionLines: ["Bu neden ekonomiktir."],
        answer: "İş olanağı arayışı.",
      },
      miniConclusion: "Neden ekonomik, sonuç dengesizlik yaratır. Şimdi mevsimlik göçün farkına bakalım.",
      miniChallenge: {
        question: "İç göçün kırsaldaki sonucu nedir?",
        answer: "Nüfus azalması ve tarımsal iş gücü kaybı.",
      },
    },
    {
      step: 6,
      title: "Keşif: Mevsimlik Göç Neden Kalıcı Değil?",
      pattern: "discovery",
      bridge: "Hasat mevsimi bitince tarım işçisi ne yapar?",
      rule: "MEVSİMLİK GÖÇ, tarım/inşaat/turizm için yapılan GEÇİCİ (DÖNÜŞLÜ) bir yer değiştirmedir; kalıcı göçten farklıdır.",
      why: [
        "İş biter bitmez kişi eski yerine geri döner.",
        "Bu yüzden nüfus dağılışında kalıcı bir değişim yaratmaz.",
      ],
      diagram: MevsimlikGocDiscoveryDiagram(),
      diagramCaption: "Mevsimlik göç → geçici, iş bitince geri döner.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Mevsimlik göç nedir?",
        solutionLines: ["Bu göç kalıcı değildir."],
        answer: "Tarım, inşaat veya turizm için yapılan geçici (dönüşlü) yer değiştirme.",
      },
      miniConclusion: "Mevsimlik göç dönüşlüdür. Şimdi dış göçe ve beyin göçüne bakalım.",
      miniChallenge: {
        question: "Mevsimlik göç hangi işler için yapılır?",
        answer: "Tarım, inşaat veya turizm için.",
      },
    },
    {
      step: 7,
      title: "Dış Göç ve Beyin Göçü",
      pattern: "rule-first",
      bridge: "Haritada Türkiye'den Avrupa'ya uzanan oka bak — bu hangi dönemin göçü?",
      rule: "DIŞ GÖÇ ülkeler arası göçtür; Türkiye'den 1960'LARDA Avrupa'ya yoğun İŞÇİ GÖÇÜ yaşanmıştır. BEYİN GÖÇÜ ise nitelikli/eğitimli insanların yurt dışına gitmesidir (ülke için kayıp).",
      why: [
        "İşçi göçü genel işgücünü, beyin göçü nitelikli işgücünü kapsar.",
        "Beyin göçü ülkeye nitelik kaybı olarak geri döner.",
      ],
      diagram: DisGocMapDiagram(),
      diagramCaption: "Türkiye → Avrupa işçi göçü (1960'lar); beyin göçü = nitelikli kayıp.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'den Avrupa'ya yoğun işçi göçü hangi dönemde yaşanmıştır?",
        solutionLines: ["Bu dönem Cumhuriyet tarihinin ortalarına denk gelir."],
        answer: "1960'lı yıllarda.",
      },
      miniConclusion: "Dış göç ülkeler arasıdır, beyin göçü niteliklidir. Şimdi kentleşme türlerini ayıralım.",
      miniChallenge: {
        question: "Beyin göçü neden ülke için bir kayıptır?",
        answer: "Nitelikli/eğitimli işgücünü ülke dışına kaybettirdiği için.",
      },
    },
    {
      step: 8,
      title: "Kentleşme vs Çarpık Kentleşme",
      pattern: "misconception",
      bridge: "Her hızlı büyüyen kent 'gelişiyor' mu demektir?",
      rule: "SAĞLIKLI kentleşme SANAYİLEŞMEYLE BİRLİKTE yürür; sanayileşme olmadan hızlı göç alan kentlerde ÇARPIK kentleşme (gecekondulaşma) ortaya çıkar.",
      why: [
        "Sanayisiz büyüyen kent göçmenlere yeterli iş sunamaz.",
        "Bu da plansız yapılaşmaya ve altyapı sorunlarına yol açar.",
      ],
      diagram: KentlesmeVsCarpikTrapDiagram(),
      diagramCaption: "Sağlıklı (sanayiyle) vs çarpık (sanayisiz hızlı göç).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir kentin nüfusu hızla artıyorsa bu, o kentin sağlıklı biçimde geliştiğini gösterir.\"",
        whyWrong: "Nüfus artışı tek başına sağlıklı gelişmeyi göstermez. SANAYİLEŞME olmadan hızlı göç alan kentlerde ÇARPIK KENTLEŞME (gecekondulaşma, işsizlik, altyapı sorunları) ortaya çıkar. Sağlıklı kentleşme, nüfus artışının sanayileşmeyle birlikte yürümesini gerektirir.",
      },
      example: {
        prompt: "Çarpık kentleşme neden ortaya çıkar?",
        solutionLines: ["Bu durum sanayileşme olmadan gerçekleşen bir süreçtir."],
        answer: "Sanayileşme olmadan hızlı göç alınması nedeniyle.",
      },
      miniConclusion: "Sanayisiz hızlı göç çarpık kentleşme yaratır. Şimdi tüm göç ve yerleşme bilgisini haritada test edelim.",
      miniChallenge: {
        question: "Sağlıklı kentleşme neyle birlikte yürümelidir?",
        answer: "Sanayileşmeyle.",
      },
    },
    {
      step: 9,
      title: "Genel Yerleşme ve Göç Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki göç okunu ve yerleşme bölgelerini birlikte yorumlayabilir misin?",
      rule: "Yerleşme ve göç BİRLİKTE okunur: yerleşme tipi suya bağlıdır (toplu/dağınık), göç yönü ekonomik gelişmişliğe bağlıdır (doğu→batı, kır→kent).",
      why: [
        "Her iki olgu da bölgesel eşitsizlikten kaynaklanır.",
        "Sınav bu iki kavramı aynı soruda birleştirebilir.",
      ],
      diagram: FinalGocWorkedMapDiagram(),
      diagramCaption: "Göç yönü (doğu→batı) + yerleşme tipi (toplu/dağınık) bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Doğu Anadolu'dan Marmara'ya yaşanan yoğun göçün temel nedeni ve kentteki sonucu nedir?",
        solutionLines: ["Neden ekonomik, sonuç ise plansız büyümeyle ilgilidir."],
        answer: "Neden: iş imkânı farkı (ekonomik gelişmişlik); sonuç: sanayisiz büyürse çarpık kentleşme.",
      },
      miniConclusion: "Türkiye'de Yerleşme ve Göç konusunu tamamladın! Haritadaki her okun bir ekonomik nedeni, her yerleşme tipinin bir su ilişkisi taşıdığını gördün.",
      miniChallenge: {
        question: "İç göçün en önemli itici nedeni nedir?",
        answer: "İş olanağı (ekonomik neden).",
      },
    },
  ],
  finalSummary: [
    "Kır yerleşmeleri tarım-hayvancılıkla geçinen az nüfuslu (toplu/dağınık), kent yerleşmeleri tarım dışı ekonomiye sahip çok nüfuslu yerleşmelerdir.",
    "Toplu yerleşme su az düz alanlarda (İç Anadolu), dağınık yerleşme su bol engebeli alanlarda (Karadeniz) görülür.",
    "İç göç kırdan kente, doğudan batıya akar; nedenleri iş-eğitim-sağlık-makineleşme-toprak yetersizliğidir; sonuçları kentte gecekondu-işsizlik, kırda nüfus azalmasıdır.",
    "Mevsimlik göç tarım/inşaat/turizm için geçici ve dönüşlüdür; dış göç ülkeler arasıdır (Türkiye'den Avrupa'ya 1960'larda işçi göçü); beyin göçü nitelikli işgücü kaybıdır.",
    "Sağlıklı kentleşme sanayileşmeyle birlikte yürür; sanayileşme olmadan hızlı göç alan kentlerde çarpık kentleşme (gecekondulaşma) ortaya çıkar.",
  ],
};
