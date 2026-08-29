import {
  FinalSuVarligiWorkedMapDiagram,
  FiratDicleMapDiagram,
  GolOlusumTuruDiagram,
  GollerMapDiagram,
  HavzalarMapDiagram,
  KiyiTipleriMapDiagram,
  KizilirmakDiscoveryDiagram,
  KizilirmakVsFiratTrapDiagram,
  SuVarligiOverviewMapDiagram,
  TektonikVsVolkanikGolTrapDiagram,
  VanGoluDiscoveryDiagram,
} from "../diagrams/cog-04-turkiyenin-su-varligi-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-04-turkiyenin-su-varligi.md'den elle türetildi (bilgi kaybı yok),
 * Atlas Teaching System V2'ye göre genişletildi (bkz.
 * docs/architecture/atlas-teaching-system.md §10) — göl oluşum tipleri
 * artık kendi harita bölümüne sahip; önceden yalnızca kavramsal/haritasız
 * kalıyordu. Ayrıca Bölüm 1'in (Havzalar) haritasına eksik olan Marmara
 * havzası eklendi (gerçek tutarsızlık düzeltmesi).
 *
 * Premium Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: akarsu
 * havzaları, göller ve kıyı tipleri doğrudan harita üzerinde gösterilir.
 * Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * misconception(4) → rule-first(5) → rule-first(6) → discovery(7) →
 * rule-first(8) → misconception(9) → worked-question(10) — art arda en
 * fazla 2 aynı pattern.
 */
export const cog04TurkiyeninSuVarligiLesson: LessonContent = {
  hero: {
    title: "Türkiye'nin Su Varlığı",
    oneLiner: "Haritaya bak: akarsular hangi denize döküldüğünü, göllerin şekli nasıl oluştuğunu, kıyılar dağların yönünü anlatır.",
    importance: "Orta",
  },
  overviewDiagram: SuVarligiOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Akarsu Havzaları",
      pattern: "rule-first",
      rule: "Türkiye akarsuları döküldükleri denize göre havzalara ayrılır: KARADENİZ (Kızılırmak, Yeşilırmak, Sakarya), AKDENİZ (Seyhan, Ceyhan), EGE (Gediz, Büyük Menderes), MARMARA (Susurluk).",
      why: [
        "Havza, bir akarsuyun sularını topladığı alandır.",
        "Aynı havzadaki akarsular aynı denize dökülür.",
      ],
      diagram: HavzalarMapDiagram(),
      diagramCaption: "Karadeniz, Akdeniz, Ege, Marmara havzaları haritada.",
      badges: ["temel-kural"],
      example: {
        prompt: "Seyhan ve Ceyhan hangi havzada yer alır?",
        solutionLines: ["Bu ırmaklar Güney Anadolu'dan bu denize dökülür."],
        answer: "Akdeniz havzası.",
      },
      miniConclusion: "Havza = döküldüğü deniz. Şimdi Türkiye içindeki en uzun akarsuya bakalım.",
      miniChallenge: {
        question: "Kızılırmak hangi havzada yer alır?",
        answer: "Karadeniz havzası.",
      },
    },
    {
      step: 2,
      title: "Keşif: Türkiye İçindeki En Uzun Akarsu Hangisi?",
      pattern: "discovery",
      bridge: "Haritada bu ırmağın kaynağından denize ulaşana kadar tamamen Türkiye içinde kaldığına bak.",
      rule: "KIZILIRMAK, Türkiye sınırları içinde doğup yine Türkiye içinden Karadeniz'e dökülen EN UZUN akarsudur (~1355 km).",
      why: [
        "Kaynağı da ağzı da Türkiye sınırları içindedir.",
        "Bu yüzden 'Türkiye içi en uzun' unvanını taşır.",
      ],
      diagram: KizilirmakDiscoveryDiagram(),
      diagramCaption: "Kızılırmak ~1355 km → Türkiye içi en uzun akarsu.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye sınırları içinde doğup içinde dökülen en uzun akarsu hangisidir?",
        solutionLines: ["Bu akarsu Karadeniz'e dökülür."],
        answer: "Kızılırmak (~1355 km).",
      },
      miniConclusion: "Kızılırmak sınır-içi rekortmendir. Şimdi sınır dışına akan ırmaklara bakalım.",
      miniChallenge: {
        question: "Kızılırmak hangi denize dökülür?",
        answer: "Karadeniz'e.",
      },
    },
    {
      step: 3,
      title: "Fırat ve Dicle: Sınır Aşan Sular",
      pattern: "rule-first",
      bridge: "Haritada bu iki ırmağın Türkiye sınırının dışına çıktığına bak.",
      rule: "FIRAT ve DİCLE, Türkiye'de doğup ülke SINIRLARI DIŞINA (Basra Körfezi'ne) akan SINIR AŞAN sulardır.",
      why: [
        "Kaynakları Türkiye'de olsa da ağızları başka ülkededir.",
        "Bu yüzden 'Türkiye içi' tanımına girmezler.",
      ],
      diagram: FiratDicleMapDiagram(),
      diagramCaption: "Fırat-Dicle → Türkiye'de doğar, Basra Körfezi'ne akar.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Fırat ve Dicle nehirleri nereye dökülür?",
        solutionLines: ["Bu körfez Türkiye sınırları dışındadır."],
        answer: "Basra Körfezi'ne (sınır aşan sular).",
      },
      miniConclusion: "Fırat-Dicle sınır aşan sulardır. Şimdi bu ikisiyle Kızılırmak'ın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Sınır aşan su ne demektir?",
        answer: "Türkiye'de doğup başka ülkeye akan su.",
      },
    },
    {
      step: 4,
      title: "Kızılırmak vs Fırat: 'En Uzun' Hangisi?",
      pattern: "misconception",
      bridge: "'En uzun akarsu' denince akla hangisi gelmeli?",
      rule: "KIZILIRMAK Türkiye SINIRLARI İÇİNDE en uzun akarsudur; FIRAT ise TOPLAM uzunlukta daha uzundur ama büyük bölümü sınır dışındadır.",
      why: [
        "Ölçüt değişince cevap değişir: sınır içi mi, toplam mı?",
        "Sınavda bu ayrım net belirtilmezse Kızılırmak beklenir.",
      ],
      diagram: KizilirmakVsFiratTrapDiagram(),
      diagramCaption: "Kızılırmak (sınır içi) vs Fırat (toplam uzunluk).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Fırat, Türkiye'nin en uzun akarsuyudur çünkü toplam uzunluğu Kızılırmak'tan fazladır.\"",
        whyWrong: "Toplam uzunlukta Fırat daha uzun olsa da büyük bölümü Türkiye SINIRLARI DIŞINDADIR. 'Türkiye sınırları içinde doğup içinde dökülen en uzun akarsu' tanımına uyan KIZILIRMAK'tır; bu, KPSS'de sorulan standart tanımdır.",
      },
      example: {
        prompt: "'Türkiye sınırları içinde en uzun akarsu' sorusunun cevabı nedir?",
        solutionLines: ["Bu akarsu hem doğar hem de Türkiye içinde denize dökülür."],
        answer: "Kızılırmak.",
      },
      miniConclusion: "Ölçüt netse cevap netleşir. Şimdi göllerin oluşum tiplerine bakalım.",
      miniChallenge: {
        question: "Toplam uzunlukta hangi ırmak daha uzundur?",
        answer: "Fırat.",
      },
    },
    {
      step: 5,
      title: "Göllerin Oluşum Tipleri",
      pattern: "rule-first",
      bridge: "Bir göl çukuru nasıl oluşur? Beş farklı yol var.",
      rule: "Göller oluşumuna göre beşe ayrılır: TEKTONİK (İznik, Beyşehir, Eğirdir), VOLKANİK (Nemrut, Meke), KARSTİK (Kestel, Salda), SET (Tortum, Sera), BARAJ/yapay (Atatürk, Keban).",
      why: [
        "Her tip farklı bir çukurlaşma sürecinin sonucudur.",
        "Örnek göller sınavda tip ile birlikte sorulur.",
      ],
      diagram: GolOlusumTuruDiagram(),
      diagramCaption: "Tektonik, volkanik, karstik, set, baraj — beş göl tipi.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Set gölüne örnek ver.",
        solutionLines: ["Bu göl heyelan, lav veya alüvyon setiyle oluşur."],
        answer: "Tortum veya Sera Gölü.",
      },
      miniConclusion: "Beş göl tipi, beş farklı oluşum. Şimdi bu tiplerin haritadaki gerçek yerlerine bakalım.",
      miniChallenge: {
        question: "Nemrut Gölü hangi tip göldür?",
        answer: "Volkanik (kaldera) göl.",
      },
    },
    {
      step: 6,
      title: "Göller Haritada: Beş Tip, Beş Gerçek Göl",
      pattern: "rule-first",
      bridge: "Beş oluşum tipini gördük — peki her biri Türkiye'nin neresinde?",
      rule: "Her göl oluşum tipinin haritada sabit bir konumu vardır: İZNİK (tektonik), MEKE (volkanik/maar, Karapınar), SALDA (karstik), TORTUM (set), ATATÜRK BARAJI (yapay).",
      why: [
        "Konum bilgisi, oluşum tipini hatırlamayı somutlaştırır.",
        "Sınavda örnek göl adı verilip tip sorulabilir, ya da tersi.",
      ],
      diagram: GollerMapDiagram(),
      diagramCaption: "İznik, Meke, Salda, Tortum, Atatürk Barajı — beş tip, beş gerçek yer.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Salda Gölü hangi oluşum tipine girer?",
        solutionLines: ["Bu göl kalkerin yer altı suyuyla erimesiyle oluşur."],
        answer: "Karstik göl.",
      },
      miniConclusion: "Her göl tipi gerçek bir yerle eşleşir. Şimdi Türkiye'nin en büyük gölüne bakalım.",
      miniChallenge: {
        question: "Atatürk Barajı hangi oluşum tipine girer?",
        answer: "Yapay (baraj) göl.",
      },
    },
    {
      step: 7,
      title: "Keşif: Van Gölü'nün Üç Özelliği",
      pattern: "discovery",
      bridge: "Haritanın doğusundaki bu büyük göl neden bu kadar sık sorulur?",
      rule: "VAN GÖLÜ Türkiye'nin EN BÜYÜK gölüdür (~3713 km²); SODALIDIR ve suyunu denize ulaştıramayan KAPALI HAVZADA yer alır.",
      why: [
        "Bu üç özellik (en büyük + sodalı + kapalı havza) birlikte sorulur.",
        "Kapalı havza suyunu bir denize ulaştıramaz.",
      ],
      diagram: VanGoluDiscoveryDiagram(),
      diagramCaption: "Van Gölü → en büyük + sodalı + kapalı havza.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin en büyük gölü hangisidir?",
        solutionLines: ["Bu göl sodalı ve kapalı havzadadır."],
        answer: "Van Gölü (~3713 km²).",
      },
      miniConclusion: "Van Gölü üç özelliği birlikte taşır. Şimdi kıyı tiplerine bakalım.",
      miniChallenge: {
        question: "Kapalı havza ne demektir?",
        answer: "Suyunu denize ulaştıramayan havza.",
      },
    },
    {
      step: 8,
      title: "Kıyı Tipleri: Enine ve Boyuna",
      pattern: "rule-first",
      bridge: "Haritada Ege kıyısının parçalı, Akdeniz-Karadeniz kıyısının düz olduğuna bak.",
      rule: "EGE kıyıları ENİNE'dir (dağlar kıyıya DİK, girintili-çıkıntılı, koy-körfez bol); AKDENİZ-KARADENİZ kıyıları BOYUNA'dır (dağlar kıyıya PARALEL, düz).",
      why: [
        "Dağın kıyıya dik ya da paralel uzanması kıyı biçimini belirler.",
        "Enine kıyıda liman kurmak daha kolaydır.",
      ],
      diagram: KiyiTipleriMapDiagram(),
      diagramCaption: "Ege: enine (dik dağlar). Akdeniz-Karadeniz: boyuna (paralel dağlar).",
      badges: ["temel-kural"],
      example: {
        prompt: "Ege kıyılarının koy-körfez bakımından zengin olmasının nedeni nedir?",
        solutionLines: ["Bu neden dağların kıyıyla açısıyla ilgilidir."],
        answer: "Dağların kıyıya dik (enine) uzanması.",
      },
      miniConclusion: "Dağın yönü kıyı tipini belirler. Şimdi tektonik ile volkanik gölü ayıralım.",
      miniChallenge: {
        question: "Akdeniz kıyıları hangi tiptir?",
        answer: "Boyuna (düz) kıyı.",
      },
    },
    {
      step: 9,
      title: "Tektonik Göl vs Volkanik Göl",
      pattern: "misconception",
      bridge: "İkisi de 'doğal göl' — çukurları aynı kaynaktan mı oluşuyor?",
      rule: "TEKTONİK GÖLLER (İznik, Beyşehir) yer kabuğunun ÇÖKMESİYLE; VOLKANİK GÖLLER (Nemrut, Meke) krater/kaldera ÇUKURUNDA oluşur.",
      why: [
        "Tektonik göl geniş bir çöküntü alanını doldurur.",
        "Volkanik göl bir yanardağın ağzını doldurur.",
      ],
      diagram: TektonikVsVolkanikGolTrapDiagram(),
      diagramCaption: "Tektonik (çöküntü) vs volkanik (krater/kaldera).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İznik ve Nemrut gölleri aynı şekilde, yer kabuğu çöküntüsüyle oluşmuştur.\"",
        whyWrong: "İZNİK bir TEKTONİK göldür; yer kabuğunun geniş bir alanda çökmesiyle oluşmuştur. NEMRUT ise bir VOLKANİK göldür; bir yanardağın krater/kaldera çukurunda oluşmuştur. Çukurlaşma kaynakları tamamen farklıdır.",
      },
      example: {
        prompt: "Beyşehir Gölü hangi tip göldür?",
        solutionLines: ["Bu göl yer kabuğu hareketleriyle oluşmuştur."],
        answer: "Tektonik göl.",
      },
      miniConclusion: "Tektonik çöküntü, volkanik krater kökenlidir. Şimdi tüm su varlığını haritada birlikte test edelim.",
      miniChallenge: {
        question: "Meke Gölü hangi tip göldür?",
        answer: "Volkanik göl.",
      },
    },
    {
      step: 10,
      title: "Genel Su Varlığı Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki akarsu, göl ve kıyı bilgilerini birlikte kullanabilir misin?",
      rule: "Türkiye'nin su varlığı BİRLİKTE okunur: havza→döküldüğü deniz, göl oluşum tipi→örnek göl, dağın yönü→kıyı tipi.",
      why: [
        "Her bilgi haritadaki bir konumla eşleşir.",
        "Sınav soruları genelde bu üçünü aynı soruda birleştirir.",
      ],
      diagram: FinalSuVarligiWorkedMapDiagram(),
      diagramCaption: "Havza + göl tipi + kıyı tipi bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Türkiye sınırları içinde en uzun akarsu, en büyük göl ve enine kıyı tipi sırasıyla nelerdir?",
        solutionLines: ["Bu üç bilgi farklı bölgelere aittir."],
        answer: "Kızılırmak, Van Gölü, Ege kıyıları.",
      },
      miniConclusion: "Türkiye'nin Su Varlığı konusunu tamamladın! Haritadaki her akarsuyun bir havzaya, her gölün bir oluşum tipine, her kıyının bir dağ yönüne bağlı olduğunu gördün.",
      miniChallenge: {
        question: "Van Gölü kaç km²'dir?",
        answer: "Yaklaşık 3713 km².",
      },
    },
  ],
  finalSummary: [
    "Akarsular döküldükleri denize göre havzalara ayrılır: Karadeniz (Kızılırmak, Yeşilırmak, Sakarya), Akdeniz (Seyhan, Ceyhan), Ege (Gediz, B. Menderes), Marmara (Susurluk).",
    "Kızılırmak Türkiye sınırları içinde en uzun akarsudur (~1355 km); Fırat ve Dicle ise Türkiye'de doğup Basra Körfezi'ne akan sınır aşan sulardır.",
    "Göller oluşumuna göre tektonik (İznik, Beyşehir), volkanik (Nemrut, Meke), karstik (Kestel, Salda), set (Tortum, Sera) ve baraj (Atatürk, Keban) olarak ayrılır.",
    "Van Gölü Türkiye'nin en büyük gölüdür (~3713 km²), sodalıdır ve kapalı havzada yer alır.",
    "Ege kıyıları enine (dağlar dik, girintili-çıkıntılı); Akdeniz-Karadeniz kıyıları boyunadır (dağlar paralel, düz).",
  ],
};
