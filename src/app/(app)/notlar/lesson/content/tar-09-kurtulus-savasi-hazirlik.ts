import {
  ErzurumDecisionsDiagram,
  ErzurumSpecialDiscoveryDiagram,
  ErzurumVsSivasTrapDiagram,
  FinalPreparationTimelineWorkedDiagram,
  GenelgelerDiagram,
  HavzaVsAmasyaTrapDiagram,
  MisakiMilliConsequenceDiscoveryDiagram,
  MisakiMilliDiagram,
  PreparationMasterTimelineDiagram,
  SamsunLandingDiagram,
  SamsunVsTBMMTrapDiagram,
  SivasCongressDiagram,
  TBMMOpeningDiagram,
} from "../diagrams/kurtulus-savasi-hazirlik-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-09-kurtulus-savasi-hazirlik.md'den elle türetildi (bilgi kaybı
 * yok). 4 alt konu (Genelgeler, Kongreler, Misak-ı Millî, TBMM) Kurtuluş
 * Savaşı'nın çekirdeği olduğundan 12 bölümle işlendi. Pattern sırası:
 * rule-first(1) → rule-first(2) → misconception(3) → discovery(4) →
 * rule-first(5) → rule-first(6) → misconception(7) → rule-first(8) →
 * discovery(9) → rule-first(10) → misconception(11) →
 * worked-question(12) — art arda en fazla 2 aynı pattern (1,2 ve 5,6).
 *
 * PREMIUM LESSON STANDARD v1.2 — TARİH PİLOT DÖNÜŞÜMÜ: Tarih bir
 * KRONOLOJİ dersidir; anlatım TIMELINE mantığıyla kurulur. Bu dosyada
 * `overviewDiagram` (sayfa başında 30 saniyelik tam zaman çizelgesi) eklendi
 * ve her bölümün `why` metni 3 uzun cümleden 2 KISA satıra indirildi —
 * öğretme yükü artık diyagramda, metin yalnızca doğrular.
 */
export const tar09KurtulusSavasiHazirlikLesson: LessonContent = {
  hero: {
    title: "Kurtuluş Savaşı Hazırlık Dönemi",
    oneLiner:
      "Bir genelgeden bir meclise uzanan zincir — her adım bir öncekinin doğal sonucu, milletin kendi kaderini eline almasının kronolojik hikâyesi.",
    importance: "Yüksek",
  },
  overviewDiagram: PreparationMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Mustafa Kemal'in Samsun'a Çıkışı",
      pattern: "rule-first",
      rule: "19 Mayıs 1919'da Mustafa Kemal'in Samsun'a çıkışı, Millî Mücadele'nin FİİLÎ BAŞLANGICIDIR. Görünürde 9. Ordu Müfettişi olarak ASAYİŞİ sağlamakla görevlendirilmiş, gerçekte ise TEŞKİLATLANMAYA öncülük etmiştir.",
      why: [
        "Görev bahanesi asayişti; gerçek amaç teşkilatlanmaktı.",
        "Bu yüzden 19 Mayıs, örgütlü direnişin sembolik başlangıcıdır.",
      ],
      diagram: SamsunLandingDiagram(),
      diagramCaption: "19 Mayıs 1919, Samsun: görünürde asayiş, gerçekte teşkilatlanma — Millî Mücadele'nin fiilî başlangıcı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Mustafa Kemal'in Samsun'a çıkış tarihi ve önemi nedir?",
        solutionLines: ["Bu görevlendirme görünürde başka bir amaç taşıyordu."],
        answer: "19 Mayıs 1919; Millî Mücadele'nin fiilî başlangıcıdır.",
      },
      miniConclusion: "Samsun'a çıkış, örgütlü direnişin fiilî başlangıcıdır. Şimdi bu direnişin ilk yazılı adımlarına, genelgelere bakalım.",
      miniChallenge: {
        question: "Mustafa Kemal Samsun'a hangi görevle gönderilmiştir?",
        answer: "9. Ordu Müfettişi olarak (görünürde asayişi sağlamak için).",
      },
    },
    {
      step: 2,
      title: "Genelgeler: Havza ve Amasya",
      pattern: "rule-first",
      bridge: "Samsun'daki teşkilatlanma, ilk olarak hangi yazılı belgelerle halka duyuruldu?",
      rule: "HAVZA GENELGESİ (28 Mayıs 1919) işgalleri protesto eden MİTİNGLER çağrısı yapmıştır. AMASYA GENELGESİ (22 Haziran 1919) ise Millî Mücadele'nin AMAÇ, GEREKÇE ve YÖNTEMİNİN İLK KEZ açıklandığı belgedir.",
      why: [
        "Havza yalnızca tepki çağrısıdır; Amasya bir PROGRAMDIR.",
        "Amasya ayrıca Sivas'ta kongre toplanmasına karar vermiştir.",
      ],
      diagram: GenelgelerDiagram(),
      diagramCaption: "Havza (28 Mayıs, miting çağrısı) → Amasya (22 Haziran, amaç-yöntem-gerekçe ilk kez açıklandı).",
      badges: ["kpss-sik"],
      example: {
        prompt: "'Milletin istiklalini yine milletin azim ve kararı kurtaracaktır' ifadesi hangi belgede yer alır?",
        solutionLines: ["Bu belge Millî Mücadele'nin programını kurar."],
        answer: "Amasya Genelgesi'nde.",
      },
      miniConclusion: "Havza tepki, Amasya program belgesidir. Şimdi bu iki genelgenin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Millî Mücadele'nin gerekçe, yöntem ve amacının ilk kez açıklandığı belge hangisidir?",
        answer: "Amasya Genelgesi (22 Haziran 1919).",
      },
    },
    {
      step: 3,
      title: "Havza vs Amasya Genelgesi",
      pattern: "misconception",
      bridge: "İkisi de \"genelge\" adını taşıyor — aynı işlevi mi görüyorlar?",
      rule: "Havza Genelgesi yalnızca bir MİTİNG ÇAĞRISIDIR; tepki göstermeyi amaçlar. Amasya Genelgesi ise Millî Mücadele'nin AMAÇ VE YÖNTEMİNİ belirleyen stratejik bir PROGRAM belgesidir.",
      why: [
        "Havza yalnızca gösteriye çağırır; kapsamı sınırlıdır.",
        "Amasya bir sonraki adımı (Sivas Kongresi) da planlar.",
      ],
      diagram: HavzaVsAmasyaTrapDiagram(),
      diagramCaption: "Havza (miting çağrısı) vs Amasya (amaç-yöntem açıklaması, stratejik program).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Havza ve Amasya Genelgeleri aynı içeriğe sahiptir, ikisi de Millî Mücadele'nin amacını açıklar.\"",
        whyWrong: "Havza Genelgesi yalnızca protesto mitingleri çağrısıdır. Amasya Genelgesi ise Millî Mücadele'nin AMAÇ, GEREKÇE ve YÖNTEMİNİ ilk kez açıklayan, çok daha kapsamlı stratejik bir belgedir.",
      },
      example: {
        prompt: "Havza Genelgesi'nin temel işlevi nedir?",
        solutionLines: ["Bu genelge Amasya'dan önce, daha sınırlı bir amaçla çıkmıştır."],
        answer: "İşgalleri protesto eden mitingler çağrısı yapmak.",
      },
      miniConclusion: "Havza tepki çağrısı, Amasya program belgesidir. Şimdi Amasya'nın işaret ettiği kongreye, Erzurum'a bakalım.",
      miniChallenge: {
        question: "Amasya Genelgesi hangi kongrenin toplanmasına karar vermiştir?",
        answer: "Sivas Kongresi.",
      },
    },
    {
      step: 4,
      title: "Keşif: Erzurum Kongresi Neden Özel?",
      pattern: "discovery",
      bridge: "Bir bölgede toplanan bir kongre, tüm ülkeyi bağlayan kararlar alabilir mi?",
      rule: "Erzurum Kongresi (23 Temmuz - 7 Ağustos 1919) BÖLGESEL olarak toplanmıştır, ama \"vatan bir bütündür, bölünemez\" gibi ULUSAL nitelikte kararlar almıştır.",
      why: [
        "Yalnızca doğu illerinin delegeleri katılmıştır — bölgesel.",
        "Ama kararlar (vatan bütünlüğü, manda-himaye reddi) ULUSALDIR.",
      ],
      diagram: ErzurumSpecialDiscoveryDiagram(),
      diagramCaption: "Erzurum Kongresi bölgesel toplandı ama ulusal kararlar aldı (vatan bölünemez).",
      example: {
        prompt: "Erzurum Kongresi'nin niteliği nedir?",
        solutionLines: ["Toplanma biçimi ile aldığı kararların kapsamı farklıdır."],
        answer: "Bölgesel olarak toplanmış ama ulusal (millî) kararlar almış kongredir.",
      },
      miniConclusion: "Erzurum bölgesel toplandı ama ulusal karar aldı. Şimdi bu kongrenin tam kararlarına bakalım.",
      miniChallenge: {
        question: "Erzurum Kongresi hangi tarihler arasında toplanmıştır?",
        answer: "23 Temmuz - 7 Ağustos 1919.",
      },
    },
    {
      step: 5,
      title: "Erzurum Kongresi Kararları",
      pattern: "rule-first",
      bridge: "Bu bölgesel ama ulusal nitelikli kongrede tam olarak neler kararlaştırıldı?",
      rule: "Erzurum Kongresi'nde \"Millî sınırlar içinde vatan bir bütündür, bölünemez\" ve \"MANDA VE HİMAYE KABUL EDİLEMEZ\" ilkeleri benimsenmiş; ulusal iradeyi temsil edecek TEMSİL HEYETİ (Heyet-i Temsiliye) oluşturulmuş ve Mustafa Kemal başkan seçilmiştir.",
      why: [
        "\"Vatan bölünemez\" işgalci parçalama girişimlerine en temel duruştur.",
        "Temsil Heyeti, dağınık direnişi TEK LİDERLİK altında topladı.",
      ],
      diagram: ErzurumDecisionsDiagram(),
      diagramCaption: "Erzurum: vatan bölünemez, manda-himaye red, Temsil Heyeti kuruldu (M. Kemal başkan).",
      badges: ["temel-kural"],
      example: {
        prompt: "Erzurum ve Sivas Kongrelerinde reddedilen, ülkeyi bir devletin koruyuculuğuna bırakma fikri nedir?",
        solutionLines: ["Bu fikir tam bağımsızlık ilkesine aykırıdır."],
        answer: "Manda ve himaye.",
      },
      miniConclusion: "Temsil Heyeti ilk kez Erzurum'da kuruldu. Şimdi bu heyetin yetkisinin tüm yurda yayıldığı Sivas Kongresi'ne bakalım.",
      miniChallenge: {
        question: "Temsil Heyeti ilk kez hangi kongrede oluşturulmuştur?",
        answer: "Erzurum Kongresi'nde.",
      },
    },
    {
      step: 6,
      title: "Sivas Kongresi: Ulusal Birleşme",
      pattern: "rule-first",
      bridge: "Bölgesel Erzurum'dan sonra, tüm yurdu kapsayan bir kongre nasıl toplandı?",
      rule: "Sivas Kongresi (4-11 Eylül 1919) doğrudan ULUSAL bir kongredir; tüm millî cemiyetler \"ANADOLU VE RUMELİ MÜDAFAA-İ HUKUK CEMİYETİ\" adı altında BİRLEŞTİRİLMİŞ, manda-himaye KESİN olarak reddedilmiş ve Temsil Heyeti artık TÜM YURDU temsil eder hâle gelmiştir.",
      why: [
        "Ülkenin dört bir yanından delege katılması Sivas'ı baştan ULUSAL yapar.",
        "Dağınık cemiyetler TEK çatı altında birleşti, direniş güçlendi.",
      ],
      diagram: SivasCongressDiagram(),
      diagramCaption: "Sivas Kongresi: cemiyetler birleşti (Anadolu ve Rumeli Müdafaa-i Hukuk), manda-himaye kesin red.",
      example: {
        prompt: "Sivas Kongresi'nde millî cemiyetler hangi ad altında birleştirilmiştir?",
        solutionLines: ["Bu isim hem Anadolu hem Rumeli'yi kapsar."],
        answer: "Anadolu ve Rumeli Müdafaa-i Hukuk Cemiyeti.",
      },
      miniConclusion: "Sivas'ta cemiyetler birleşti, Temsil Heyeti tüm yurdu temsil etmeye başladı. Şimdi Erzurum ile Sivas'ın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Sivas Kongresi hangi tarihler arasında toplanmıştır?",
        answer: "4-11 Eylül 1919.",
      },
    },
    {
      step: 7,
      title: "Erzurum vs Sivas Kongresi",
      pattern: "misconception",
      bridge: "İkisi de manda-himayeyi reddediyor, ikisi de Temsil Heyeti'nden bahsediyor — aynı kongre mi?",
      rule: "Erzurum Kongresi BÖLGESEL toplanmıştır ve Temsil Heyeti'ni İLK KEZ kurmuştur (bölgesel kapsamla). Sivas Kongresi ise ULUSAL toplanmıştır ve Temsil Heyeti'nin yetkisini TÜM YURDA genişletmiştir.",
      why: [
        "Erzurum'a yalnızca doğu illeri katıldı — bölgesel toplanma.",
        "Sivas'a ülkenin her yerinden delege katıldı — ulusal toplanma.",
      ],
      diagram: ErzurumVsSivasTrapDiagram(),
      diagramCaption: "Erzurum (bölgesel toplanma, Temsil Heyeti ilk kuruluş) vs Sivas (ulusal toplanma, Temsil Heyeti tüm yurt).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Erzurum ve Sivas Kongreleri aynı kapsamda toplanmış, aynı işlevi gören iki kongredir.\"",
        whyWrong: "Erzurum Kongresi BÖLGESEL olarak toplanmıştır (doğu illeri); Sivas Kongresi ise baştan itibaren ULUSAL olarak toplanmıştır (tüm yurttan delegeler). Temsil Heyeti Erzurum'da bölgesel yetkiyle kurulmuş, Sivas'ta tüm yurdu temsil eder hâle gelmiştir.",
      },
      example: {
        prompt: "Hangi kongre doğrudan ulusal nitelikte toplanmıştır?",
        solutionLines: ["Bu kongreye ülkenin her yerinden delegeler katılmıştır."],
        answer: "Sivas Kongresi.",
      },
      miniConclusion: "Erzurum bölgesel başlangıç, Sivas ulusal birleşmedir. Şimdi Millî Mücadele'nin bağımsızlık belgesine, Misak-ı Millî'ye bakalım.",
      miniChallenge: {
        question: "Sivas Kongresi'nde Temsil Heyeti'nin kapsamı nasıl değişmiştir?",
        answer: "Bölgesel kapsamdan tüm yurdu temsil eder hâle genişlemiştir.",
      },
    },
    {
      step: 8,
      title: "Misak-ı Millî ve Son Osmanlı Mebusan Meclisi",
      pattern: "rule-first",
      bridge: "Anadolu'daki bu örgütlenme, İstanbul'daki resmî meclise nasıl yansıdı?",
      rule: "Ocak 1920'de İstanbul'da toplanan SON OSMANLI MEBUSAN MECLİSİ, 28 Ocak 1920'de MİSAK-I MİLLÎ (Millî Ant) kararlarını kabul etmiştir; bu belge ULUSAL SINIRLARIN ve BAĞIMSIZLIĞIN temel şartlarını ortaya koyar.",
      why: [
        "Meclis, Anadolu'daki direniş hareketinden etkilenen vekillerden oluşur.",
        "Misak-ı Millî, Anadolu'nun iradesini resmî bir karara dönüştürür.",
      ],
      diagram: MisakiMilliDiagram(),
      diagramCaption: "Son Osmanlı Mebusan Meclisi (Ocak 1920) → Misak-ı Millî kabul edildi (28 Ocak 1920).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Misak-ı Millî hangi meclis tarafından, hangi tarihte kabul edilmiştir?",
        solutionLines: ["Bu meclis İstanbul'da, Anadolu hareketinden etkilenerek toplanmıştır."],
        answer: "Son Osmanlı Mebusan Meclisi; 28 Ocak 1920.",
      },
      miniConclusion: "Misak-ı Millî, ulusal sınır ve bağımsızlığın resmî belgesidir. Şimdi bu belgenin İtilaf Devletleri'nde yarattığı sert tepkiyi keşfedelim.",
      miniChallenge: {
        question: "Misak-ı Millî nedir?",
        answer: "Ulusal sınırların ve bağımsızlığın temel şartlarını ortaya koyan belge (Millî Ant).",
      },
    },
    {
      step: 9,
      title: "Keşif: Misak-ı Millî'nin Sonucu Ne Oldu?",
      pattern: "discovery",
      bridge: "Bir bağımsızlık ilanı, işgalci güçleri nasıl harekete geçirdi?",
      rule: "Misak-ı Millî'nin kabulü üzerine İtilaf Devletleri, 16 Mart 1920'de İSTANBUL'U RESMEN İŞGAL ETMİŞ ve meclisi kapatmıştır. Bu gelişme, TBMM'NİN AÇILIŞINI HIZLANDIRMIŞTIR.",
      why: [
        "Misak-ı Millî, İtilaf Devletleri'nce kabul edilemez bir meydan okumaydı.",
        "İstanbul'un işgali, Anadolu'da yeni bir meclisi ACİL hâle getirdi.",
      ],
      diagram: MisakiMilliConsequenceDiscoveryDiagram(),
      diagramCaption: "Misak-ı Millî (28 Ocak 1920) → İstanbul'un resmen işgali (16 Mart 1920) → TBMM'nin açılışı hızlandı.",
      example: {
        prompt: "Misak-ı Millî'nin kabulünün doğrudan sonucu ne olmuştur?",
        solutionLines: ["Bu sonuç İstanbul'daki meclisi de etkilemiştir."],
        answer: "İtilaf Devletleri İstanbul'u resmen işgal etmiş (16 Mart 1920) ve meclisi kapatmıştır.",
      },
      miniConclusion: "Misak-ı Millî İstanbul'un işgaline, o da TBMM'nin açılışına yol açtı. Şimdi bu yeni meclise, TBMM'ye bakalım.",
      miniChallenge: {
        question: "İstanbul hangi tarihte resmen işgal edilmiştir?",
        answer: "16 Mart 1920.",
      },
    },
    {
      step: 10,
      title: "TBMM'nin Açılışı",
      pattern: "rule-first",
      bridge: "İstanbul kapanınca, milletin iradesi nerede ve nasıl yeniden vücut buldu?",
      rule: "23 Nisan 1920'de Ankara'da TBMM (Türkiye Büyük Millet Meclisi) açılmıştır; bu meclis ULUSAL EGEMENLİĞE dayanır — \"Egemenlik kayıtsız şartsız milletindir.\" TBMM'ye karşı çıkan ayaklanmalar HIYANET-İ VATANİYE KANUNU ve İSTİKLAL MAHKEMELERİ ile bastırılmıştır.",
      why: [
        "İstanbul kapanınca milletin iradesi Ankara'da yeniden kuruldu.",
        "İç ayaklanmalar Hıyanet-i Vataniye Kanunu ile bastırıldı.",
      ],
      diagram: TBMMOpeningDiagram(),
      diagramCaption: "TBMM (23 Nisan 1920, Ankara): ulusal egemenlik — ayaklanmalar Hıyanet-i Vataniye Kanunu ve İstiklal Mahkemeleriyle bastırıldı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "TBMM'nin dayandığı temel ilke nedir?",
        solutionLines: ["Bu ilke padişah/halife otoritesinden farklı bir kaynağa dayanır."],
        answer: "Ulusal egemenlik — \"Egemenlik kayıtsız şartsız milletindir.\"",
      },
      miniConclusion: "TBMM, ulusal egemenliğe dayanan yeni devletin temelidir. Şimdi bu açılışın, Samsun'a çıkışla nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "TBMM hangi tarihte, nerede açılmıştır?",
        answer: "23 Nisan 1920; Ankara'da.",
      },
    },
    {
      step: 11,
      title: "Samsun'a Çıkış vs TBMM'nin Açılışı",
      pattern: "misconception",
      bridge: "İkisi de Millî Mücadele'nin önemli tarihleri — aynı aşamayı mı temsil ediyorlar?",
      rule: "19 Mayıs 1919 (Samsun'a çıkış) Millî Mücadele'nin FİİLÎ BAŞLANGICIDIR — henüz bir meclis yoktur. 23 Nisan 1920 (TBMM'nin açılışı) ise bu mücadelenin KURUMSALLAŞTIĞI, resmî bir meclise kavuştuğu aşamadır.",
      why: [
        "19 Mayıs'ta henüz resmî bir devlet organı yoktur.",
        "23 Nisan'da seçilmiş, egemen bir meclis (TBMM) faaliyettedir.",
      ],
      diagram: SamsunVsTBMMTrapDiagram(),
      diagramCaption: "19 Mayıs 1919 (fiilî başlangıç) vs 23 Nisan 1920 (meclisin açılışı) — 11 ay arayla.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Mustafa Kemal'in Samsun'a çıkışı ile TBMM'nin açılışı aynı olayın farklı adlarıdır.\"",
        whyWrong: "19 Mayıs 1919, Millî Mücadele'nin FİİLÎ (henüz kurumsallaşmamış) başlangıcıdır. 23 Nisan 1920 ise bu mücadelenin ulusal egemenliğe dayanan RESMÎ bir meclise (TBMM) kavuştuğu tarihtir. Aralarında 11 aylık bir süreç ve birçok ara aşama vardır.",
      },
      example: {
        prompt: "Millî Mücadele'nin fiilî başlangıcı ile kurumsallaştığı tarih arasında hangi ara aşamalar yaşanmıştır?",
        solutionLines: ["Bu aşamalar genelge, kongre ve meclis kararlarını içerir."],
        answer: "Havza/Amasya Genelgeleri, Erzurum/Sivas Kongreleri ve Misak-ı Millî.",
      },
      miniConclusion: "19 Mayıs başlangıç, 23 Nisan kurumsallaşmadır. Şimdi tüm bu hazırlık dönemini kronolojik olarak test edelim.",
      miniChallenge: {
        question: "19 Mayıs 1919 ile 23 Nisan 1920 arasında kaç ay vardır?",
        answer: "Yaklaşık 11 ay.",
      },
    },
    {
      step: 12,
      title: "Genel Genelge-Kongre-Meclis Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Samsun'dan TBMM'ye kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Kurtuluş Savaşı Hazırlık Dönemi KRONOLOJİK bir zincirdir; her genelge, her kongre ve Misak-ı Millî, TBMM'nin açılışına giden yolun FARKLI bir basamağıdır.",
      why: [
        "Samsun → Amasya: teşkilatlanmanın ilk adımı (1 ay).",
        "Misak-ı Millî → TBMM: İstanbul kapandı, Ankara açıldı (3 ay).",
      ],
      diagram: FinalPreparationTimelineWorkedDiagram(),
      diagramCaption: "19 Mayıs Samsun → Temmuz-Eylül Erzurum/Sivas → 28 Ocak Misak-ı Millî → 23 Nisan TBMM.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Erzurum Kongresi ile Sivas Kongresi arasında hangi ortak ilke benimsenmiştir?",
        solutionLines: ["Bu ilke tam bağımsızlık iradesini gösterir."],
        answer: "Manda ve himayenin reddi.",
      },
      miniConclusion: "Kurtuluş Savaşı Hazırlık Dönemi konusunu tamamladın! Samsun'dan Amasya'ya, Erzurum'dan Sivas'a, Misak-ı Millî'den TBMM'ye kadar tüm zinciri kurdun — her adımın bir öncekinin doğal sonucu olduğunu gördün.",
      miniChallenge: {
        question: "TBMM'ye karşı çıkan ayaklanmalar hangi kanun ve mahkemelerle bastırılmıştır?",
        answer: "Hıyanet-i Vataniye Kanunu ve İstiklal Mahkemeleri.",
      },
    },
  ],
  finalSummary: [
    "Mustafa Kemal'in Samsun'a çıkışı (19 Mayıs 1919) Millî Mücadele'nin fiilî başlangıcıdır.",
    "Havza Genelgesi (28 Mayıs) miting çağrısı, Amasya Genelgesi (22 Haziran) ise amaç-yöntem-gerekçenin ilk kez açıklandığı programdır.",
    "Erzurum Kongresi (Temmuz-Ağustos 1919) bölgesel toplandı ama ulusal kararlar aldı (vatan bölünemez, manda-himaye red, Temsil Heyeti); Sivas Kongresi (Eylül 1919) ulusal toplandı, cemiyetleri birleştirdi ve Temsil Heyeti'ni tüm yurda genişletti.",
    "Son Osmanlı Mebusan Meclisi Misak-ı Millî'yi kabul etti (28 Ocak 1920) — bunun üzerine İtilaf Devletleri İstanbul'u resmen işgal etti (16 Mart 1920), bu da TBMM'nin açılışını hızlandırdı.",
    "TBMM (23 Nisan 1920, Ankara) ulusal egemenliğe dayanır (\"Egemenlik kayıtsız şartsız milletindir\"); karşı ayaklanmalar Hıyanet-i Vataniye Kanunu ve İstiklal Mahkemeleriyle bastırılmıştır.",
    "19 Mayıs (fiilî başlangıç) ile 23 Nisan (meclisin kurumsallaşması) farklı aşamalardır, birbirinin yerine kullanılmamalıdır.",
  ],
};
