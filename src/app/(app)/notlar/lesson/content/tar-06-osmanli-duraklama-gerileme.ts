import {
  DeclineBeginningDiagram,
  DuraklamaGerilemeMasterTimelineDiagram,
  FinalReformMatchingWorkedDiagram,
  IIOsmanFirstKilledDiagram,
  IIOsmanVsIIISelimTrapDiagram,
  IVMuratAuthorityDiagram,
  KabakciVsPatronaTrapDiagram,
  KarlofcaDiscoveryDiagram,
  KarlofcaVsKucukKaynarcaTrapDiagram,
  KucukKaynarcaConsequencesDiagram,
  LaleDevriDiagram,
  NizamiCeditAndReformNatureDiagram,
} from "../diagrams/osmanli-duraklama-gerileme-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-06-osmanli-duraklama-gerileme.md'den elle türetildi (bilgi kaybı yok).
 * 3 alt konu (XVII. yy Islahatları, XVIII. yy Islahatları, Savaşlar-
 * Antlaşmalar) 11 bölümle işlendi. Pattern sırası: rule-first(1) →
 * rule-first(2) → misconception(3) → rule-first(4) → discovery(5) →
 * misconception(6) → rule-first(7) → rule-first(8) → misconception(9) →
 * rule-first(10) → worked-question(11) — art arda en fazla 2 aynı
 * pattern (1,2 ve 7,8).
 */
export const tar06OsmanliDuraklamaGerilemeLesson: LessonContent = {
  hero: {
    title: "Osmanlı Duraklama ve Gerileme Dönemi (XVII-XVIII. yy)",
    oneLiner:
      "İki yüzyıl boyunca ıslahatlar hep aynı kalıba düştü: kişiye bağlı, geçici, kalıcı olmayan — asıl köklü değişim çok daha sonra gelecekti.",
    importance: "Orta",
  },
  overviewDiagram: DuraklamaGerilemeMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Duraklamanın Başlangıcı: İç Sorunlar",
      pattern: "rule-first",
      rule: "Duraklama Dönemi'nin başlangıcı genellikle SOKULLU MEHMET PAŞA'NIN ÖLÜMÜ (1579) kabul edilir. Bu dönemde CELALİ İSYANLARI (Anadolu'da), Yeniçeri/Kapıkulu isyanları, TIMAR SİSTEMİNİN BOZULMASI ve saray kadınlarının yönetime etkisi gibi iç sorunlar yaşanmıştır.",
      why: [
        "Sokullu'nun ölümü devlet yönetiminde otorite boşluğu doğurdu.",
        "Tımarın bozulması Anadolu'da Celali İsyanlarını tetikledi.",
      ],
      diagram: DeclineBeginningDiagram(),
      diagramCaption: "Sokullu'nun ölümü (1579) → Celali İsyanları, Yeniçeri isyanları, tımar bozulması.",
      badges: ["temel-kural"],
      example: {
        prompt: "Duraklama döneminde Anadolu'da çıkan halk isyanlarına ne ad verilir?",
        solutionLines: ["Bu isyanlar tımar sisteminin bozulmasıyla da ilişkilidir."],
        answer: "Celali İsyanları.",
      },
      miniConclusion: "Duraklama, dış değil iç sorunlarla başladı. Şimdi bu sorunları kökten çözmeye çalışan ama bunun bedelini canıyla ödeyen bir padişaha bakalım.",
      miniChallenge: {
        question: "Duraklama Dönemi'nin başlangıcı hangi olayla ilişkilendirilir?",
        answer: "Sokullu Mehmet Paşa'nın ölümü (1579).",
      },
    },
    {
      step: 2,
      title: "II. Osman: Yeniçerilerce Öldürülen İlk Padişah",
      pattern: "rule-first",
      bridge: "Yeniçeri isyanları öylesine güçlüydü ki, onları ıslah etmeye çalışan bir padişahın sonu ne oldu?",
      rule: "II. Osman (Genç Osman), Yeniçeri Ocağını kaldırmak istemiştir; bu girişim sonucunda 1622'de YENİÇERİLER TARAFINDAN ÖLDÜRÜLEN İLK PADİŞAH olmuştur.",
      why: [
        "II. Osman Yeniçeri Ocağını kaldırıp yeni ordu kurmak istedi.",
        "Bu girişim Yeniçerilerce sert biçimde engellendi.",
      ],
      diagram: IIOsmanFirstKilledDiagram(),
      diagramCaption: "II. Osman Yeniçeri Ocağını kaldırmak istedi → 1622'de yeniçerilerce öldürülen ilk padişah.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Yeniçeriler tarafından öldürülen ilk Osmanlı padişahı kimdir?",
        solutionLines: ["Bu padişah Yeniçeri Ocağını kaldırmak istemiştir."],
        answer: "II. Osman (Genç Osman), 1622.",
      },
      miniConclusion: "II. Osman'ın ıslahat girişimi hayatına mal oldu. Şimdi bu \"ilk\"in, çok daha sonraki bir başka ıslahatçı padişahla nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "II. Osman hangi kurumu kaldırmak istemiştir?",
        answer: "Yeniçeri Ocağı.",
      },
    },
    {
      step: 3,
      title: "II. Osman vs III. Selim",
      pattern: "misconception",
      bridge: "İkisi de ordu ıslahatı yapmaya çalışan, isyanla karşılaşan padişahlar — aynı olay mı?",
      rule: "II. Osman (1622, XVII. yy) Yeniçeri Ocağını kaldırmaya çalışırken ÖLDÜRÜLMÜŞTÜR. III. Selim ise (XVIII. yy sonu) yeni bir ordu (Nizam-ı Cedit) kurarken Kabakçı Mustafa İsyanı ile TAHTTAN İNDİRİLMİŞTİR — öldürülmemiştir.",
      why: [
        "İkisi de askeri ıslahat denedi, bu ortak nokta karıştırılır.",
        "II. Osman öldürüldü; III. Selim önce tahttan indirildi.",
      ],
      diagram: IIOsmanVsIIISelimTrapDiagram(),
      diagramCaption: "II. Osman (1622, öldürüldü) vs III. Selim (XVIII. yy, Kabakçı Mustafa ile tahttan indirildi).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"II. Osman ve III. Selim aynı yüzyılda, aynı isyanla tahttan indirilmiş/öldürülmüş ıslahatçı padişahlardır.\"",
        whyWrong: "II. Osman XVII. yüzyılda (1622) Yeniçeri Ocağını kaldırmaya çalışırken ÖLDÜRÜLMÜŞTÜR. III. Selim ise XVIII. yüzyıl sonunda Nizam-ı Cedit'i kurarken Kabakçı Mustafa İsyanı ile ayrı bir olayda TAHTTAN İNDİRİLMİŞTİR. Farklı yüzyıl, farklı isyan, farklı sonuç.",
      },
      example: {
        prompt: "Nizam-ı Cedit ordusunu kurarken tahttan indirilen padişah kimdir?",
        solutionLines: ["Bu padişah II. Osman'dan çok sonra yaşamıştır."],
        answer: "III. Selim.",
      },
      miniConclusion: "İki padişah da ıslahatçı ama farklı yüzyıl ve farklı sonla anılır. Şimdi otoriteyi sert biçimde yeniden sağlayan bir padişaha bakalım.",
      miniChallenge: {
        question: "III. Selim'i tahttan indiren isyan hangisidir?",
        answer: "Kabakçı Mustafa İsyanı.",
      },
    },
    {
      step: 4,
      title: "IV. Murat: Otorite ve Koçi Bey Risalesi",
      pattern: "rule-first",
      bridge: "II. Osman'ın başaramadığını bir başka padişah nasıl başardı?",
      rule: "IV. Murat, SERT TEDBİRLERLE devlet otoritesini yeniden sağlamış, Bağdat'ı geri almıştır. Devletin bozulma nedenlerini anlatan KOÇİ BEY RİSALESİ bu padişaha sunulmuştur.",
      why: [
        "IV. Murat sert cezalarla merkezi otoriteyi kısaca güçlendirdi.",
        "Koçi Bey Risalesi bozulma nedenlerini (rüşvet, liyakatsizlik) analiz eder.",
      ],
      diagram: IVMuratAuthorityDiagram(),
      diagramCaption: "IV. Murat: sert tedbirler + Bağdat'ın geri alınması + Koçi Bey Risalesi.",
      example: {
        prompt: "Bozulmanın nedenlerini anlatan ve IV. Murat'a sunulan ünlü rapor hangisidir?",
        solutionLines: ["Bu rapor devletin çöküş nedenlerini analiz eder."],
        answer: "Koçi Bey Risalesi.",
      },
      miniConclusion: "IV. Murat otoriteyi sağladı ama bu geçiciydi. Şimdi Osmanlı'nın Batı karşısında ilk kez büyük toprak kaybettiği dönüm noktasını keşfedelim.",
      miniChallenge: {
        question: "IV. Murat hangi şehri geri almıştır?",
        answer: "Bağdat.",
      },
    },
    {
      step: 5,
      title: "Keşif: Karlofça Neden Dönüm Noktası?",
      pattern: "discovery",
      bridge: "Büyük bir kuşatma başarısız olunca Osmanlı'nın Avrupa'daki konumu nasıl değişti?",
      rule: "1683'teki II. VİYANA KUŞATMASI'nın başarısızlığı sonrası imzalanan 1699 KARLOFÇA ANTLAŞMASI'yla Osmanlı İLK KEZ büyük ölçüde toprak kaybetmiştir; bu, Osmanlı'nın Batı karşısında GERİLEMEYE geçtiğinin belgesidir.",
      why: [
        "II. Viyana bozgunu Osmanlı'nın artık saldırgan olmadığını gösterdi.",
        "Karlofça'da Macaristan gibi önemli topraklar kaybedildi.",
      ],
      diagram: KarlofcaDiscoveryDiagram(),
      diagramCaption: "II. Viyana Kuşatması (1683, başarısız) → Karlofça Antlaşması (1699, ilk büyük toprak kaybı).",
      example: {
        prompt: "Karlofça Antlaşması (1699) Osmanlı tarihi açısından neyi ifade eder?",
        solutionLines: ["Bu antlaşma öncesindeki kuşatma başarısız olmuştur."],
        answer: "Osmanlı'nın ilk kez büyük toprak kaybettiği ve Batı karşısında gerilemeye geçtiği antlaşmadır.",
      },
      miniConclusion: "Karlofça, Duraklama'dan Gerileme'ye geçişin belgesidir. Şimdi bu antlaşmanın, yüzyıl sonraki bir başka ağır antlaşmayla nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Karlofça Antlaşması'ndan önceki başarısız kuşatma hangisidir?",
        answer: "II. Viyana Kuşatması (1683).",
      },
    },
    {
      step: 6,
      title: "Karlofça vs Küçük Kaynarca",
      pattern: "misconception",
      bridge: "İkisi de Osmanlı'nın büyük toprak/itibar kaybettiği antlaşmalar — aynı mı?",
      rule: "Karlofça (1699) Osmanlı'nın İLK BÜYÜK toprak kaybı ve gerilemeye GEÇİŞ belgesidir; Küçük Kaynarca (1774) ise Rusya ile imzalanan, Osmanlı'nın kabul ettiği EN AĞIR antlaşmalardan biridir ve Kırım sürecini başlatır.",
      why: [
        "Karlofça, Avusturya ile imzalandı — gerilemenin başlangıcıdır.",
        "Küçük Kaynarca, Rusya ile imzalandı — Kırım'ı Rus etkisine soktu.",
      ],
      diagram: KarlofcaVsKucukKaynarcaTrapDiagram(),
      diagramCaption: "Karlofça (1699, ilk toprak kaybı) vs Küçük Kaynarca (1774, en ağır, Kırım) — 75 yıl arayla.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Karlofça ve Küçük Kaynarca aynı devletle (Avusturya ile) imzalanmış, aynı sonucu doğurmuş antlaşmalardır.\"",
        whyWrong: "Karlofça (1699) esas olarak Avusturya başta olmak üzere birkaç Avrupa devletiyle imzalanmıştır ve gerilemenin BAŞLANGICIDIR. Küçük Kaynarca (1774) ise RUSYA ile imzalanmıştır ve Kırım'ın kaybına giden süreci başlatan, çok daha ağır bir antlaşmadır.",
      },
      example: {
        prompt: "Kırım'ın elden çıkma sürecini başlatan antlaşma hangisidir?",
        solutionLines: ["Bu antlaşma Rusya ile imzalanmıştır."],
        answer: "Küçük Kaynarca Antlaşması (1774).",
      },
      miniConclusion: "Karlofça başlangıç, Küçük Kaynarca en ağır sonuçtur. Şimdi bu iki antlaşma arasındaki döneme, Lale Devri'ne bakalım.",
      miniChallenge: {
        question: "Karlofça Antlaşması hangi yılda imzalanmıştır?",
        answer: "1699.",
      },
    },
    {
      step: 7,
      title: "Lale Devri: Batı'ya Yöneliş",
      pattern: "rule-first",
      bridge: "Toprak kaybının ardından Osmanlı, Batı'ya karşı tutumunu nasıl değiştirdi?",
      rule: "Lale Devri'nde (1718-1730, III. Ahmet — Nevşehirli Damat İbrahim Paşa) İLK MATBAA (İbrahim Müteferrika), ilk itfaiye ve çiçek aşısı gibi yenilikler getirilmiş, Batı'ya yöneliş başlamıştır. Dönem PATRONA HALİL İSYANI ile son bulmuştur.",
      why: [
        "İlk kez Avrupa başkentlerine elçiler gönderilmeye başlandı.",
        "Yenilikler geleneksel kesimi rahatsız etti, isyan çıkardı.",
      ],
      diagram: LaleDevriDiagram(),
      diagramCaption: "Lale Devri (1718-1730): ilk matbaa, itfaiye, çiçek aşısı, Batı'ya yöneliş → Patrona Halil İsyanı ile bitti.",
      badges: ["kpss-sik"],
      example: {
        prompt: "İlk Türk matbaasını kim, hangi dönemde kurmuştur?",
        solutionLines: ["Bu dönem Batı'ya yönelişin başladığı dönemdir."],
        answer: "İbrahim Müteferrika; Lale Devri (1718-1730).",
      },
      miniConclusion: "Lale Devri Batı'ya açılan ilk pencereydi ama kısa sürdü. Şimdi Küçük Kaynarca Antlaşması'nın tam sonuçlarına bakalım.",
      miniChallenge: {
        question: "Lale Devri hangi isyanla sona ermiştir?",
        answer: "Patrona Halil İsyanı.",
      },
    },
    {
      step: 8,
      title: "Küçük Kaynarca Antlaşması: En Ağır Sonuçlar",
      pattern: "rule-first",
      bridge: "Bu antlaşmanın \"en ağır\" sayılmasının somut nedenleri nelerdi?",
      rule: "1774 Küçük Kaynarca Antlaşması ile Kırım'a görünüşte bağımsızlık verilmiş ama bölge FİİLEN RUS ETKİSİNE girmiş; Rusya'ya kapitülasyon ve ORTODOKSLARIN KORUYUCULUĞU hakkı tanınmıştır.",
      why: [
        "Kırım'ın \"bağımsızlığı\" sonraki Rus ilhakının zeminini hazırladı.",
        "Ortodoks koruyuculuğu Rusya'ya iç işlere müdahale imkânı verdi.",
      ],
      diagram: KucukKaynarcaConsequencesDiagram(),
      diagramCaption: "Küçük Kaynarca (1774): Kırım fiilen Rus etkisine, Rusya'ya kapitülasyon + Ortodoks koruyuculuğu.",
      example: {
        prompt: "Küçük Kaynarca Antlaşması (1774) hangi devletle imzalanmış ve önemi nedir?",
        solutionLines: ["Bu antlaşma Kırım'ın kaybına giden süreci başlatmıştır."],
        answer: "Rusya ile; Osmanlı'nın imzaladığı en ağır antlaşmalardandır (Kırım süreci başlamıştır).",
      },
      miniConclusion: "Küçük Kaynarca, görünüşte bağımsızlık verip fiilen Rus etkisi getirdi. Şimdi Lale Devri'ni bitiren isyanla, III. Selim'i deviren isyanın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Küçük Kaynarca Antlaşması'nda Rusya'ya hangi dinî grubun koruyuculuğu verilmiştir?",
        answer: "Ortodokslar.",
      },
    },
    {
      step: 9,
      title: "Kabakçı Mustafa vs Patrona Halil",
      pattern: "misconception",
      bridge: "İki isyan da bir ıslahat/yenilik dönemini bitirdi — aynı isyan mı?",
      rule: "Patrona Halil İsyanı (1730), Lale Devri'ni (III. Ahmet dönemi) bitirmiştir. Kabakçı Mustafa İsyanı (1807) ise III. Selim'i ve Nizam-ı Cedit'i hedef alarak padişahı TAHTTAN İNDİRMİŞTİR. İKİ AYRI isyan, iki ayrı dönemdir.",
      why: [
        "Patrona Halil, Lale Devri'nin lüks yaşamına tepkiydi.",
        "Kabakçı Mustafa, 77 yıl sonra Nizam-ı Cedit'e tepkiydi.",
      ],
      diagram: KabakciVsPatronaTrapDiagram(),
      diagramCaption: "Patrona Halil (1730, Lale Devri'ni bitirdi) vs Kabakçı Mustafa (1807, III. Selim'i devirdi).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Patrona Halil İsyanı ile Kabakçı Mustafa İsyanı aynı olayın farklı adlarıdır.\"",
        whyWrong: "Patrona Halil İsyanı (1730) Lale Devri'ni ve III. Ahmet'in saltanatını sona erdirmiştir. Kabakçı Mustafa İsyanı (1807) ise yaklaşık 77 yıl sonra III. Selim'i ve Nizam-ı Cedit ordusunu hedef almıştır. İki ayrı isyan, iki ayrı padişah ve dönemdir.",
      },
      example: {
        prompt: "III. Selim'i tahttan indiren isyan hangisidir, hangi kuruma tepkiydi?",
        solutionLines: ["Bu isyan Lale Devri'nden çok sonra gerçekleşmiştir."],
        answer: "Kabakçı Mustafa İsyanı; Nizam-ı Cedit ordusuna tepkiydi.",
      },
      miniConclusion: "Patrona Halil Lale Devri'ni, Kabakçı Mustafa III. Selim'i bitirdi. Şimdi bu son ıslahatçı padişahın reformuna ve dönemin genel dersine bakalım.",
      miniChallenge: {
        question: "Patrona Halil İsyanı hangi dönemi sona erdirmiştir?",
        answer: "Lale Devri'ni (1718-1730).",
      },
    },
    {
      step: 10,
      title: "III. Selim: Nizam-ı Cedit ve Islahatların Ortak Özelliği",
      pattern: "rule-first",
      bridge: "Yüzyılın sonunda son bir büyük ıslahat girişimi daha oldu — bu sefer sonuç farklı mıydı?",
      rule: "III. Selim, NİZAM-I CEDİT (yeni düzen) adıyla Batı tarzı bir ordu ve ıslahat programı başlatmış, ancak Kabakçı Mustafa İsyanı ile tahttan indirilmiştir. XVII-XVIII. yy ıslahatlarının ortak özelliği KİŞİYE/KUVVETE dayalı olması, KÖKLÜ olmamasıdır.",
      why: [
        "Nizam-ı Cedit, Batı tarzı yeni bir ordu kurmayı amaçladı.",
        "Bu ıslahat da kişiye bağlı kaldı, kurumsallaşamadan söndü.",
      ],
      diagram: NizamiCeditAndReformNatureDiagram(),
      diagramCaption: "III. Selim: Nizam-ı Cedit — XVII-XVIII. yy ıslahatları kişiye dayalı, köklü değil (asıl köklü değişim Tanzimat'la gelir).",
      badges: ["temel-kural"],
      example: {
        prompt: "XVII-XVIII. yy Osmanlı ıslahatlarının ortak özelliği nedir?",
        solutionLines: ["Bu ıslahatlar padişah/sadrazam değişince sona ermiştir."],
        answer: "Kişiye/kuvvete dayalı, köklü ve kalıcı olmayan (süreklilik göstermeyen) ıslahatlar olmalarıdır.",
      },
      miniConclusion: "Nizam-ı Cedit de bir öncekiler gibi kişiye bağlı kaldı ve söndü. Şimdi tüm bu iki yüzyıllık zinciri kronolojik olarak test edelim.",
      miniChallenge: {
        question: "III. Selim'in kurduğu yeni ordunun adı nedir?",
        answer: "Nizam-ı Cedit.",
      },
    },
    {
      step: 11,
      title: "Genel Islahat-Antlaşma Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: II. Osman'dan III. Selim'e kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Duraklama ve Gerileme Dönemi KRONOLOJİK bir zincirdir; her padişah, her antlaşma ve her isyan FARKLI bir olaya işaret eder ve birbirinin yerine kullanılamaz.",
      why: [
        "1622 II. Osman → 1699 Karlofça arası IV. Murat'ın toparlanmasıdır.",
        "1718-30 Lale Devri → 1774 K. Kaynarca 45 yıllık bir süredir.",
      ],
      diagram: FinalReformMatchingWorkedDiagram(),
      diagramCaption: "1622 II. Osman → 1699 Karlofça → 1718-30 Lale Devri → 1774 Küçük Kaynarca.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Karlofça Antlaşması ile Lale Devri arasında hangi olay/dönem yaşanmıştır?",
        solutionLines: ["Bu aralık yaklaşık 20 yıldır."],
        answer: "Karlofça sonrası toparlanma çabaları; ardından III. Ahmet'in tahta çıkışı ve Lale Devri'nin başlaması.",
      },
      miniConclusion: "Osmanlı Duraklama ve Gerileme Dönemi konusunu tamamladın! II. Osman'dan III. Selim'e, Karlofça'dan Küçük Kaynarca'ya kadar tüm zinciri kurdun — her ıslahatın kişiye bağlı kaldığını ve her antlaşmanın FARKLI bir ağırlıkta olduğunu gördün.",
      miniChallenge: {
        question: "Osmanlı'nın Batı karşısında gerilemeye geçtiğinin belgesi sayılan antlaşma hangisidir?",
        answer: "Karlofça Antlaşması (1699).",
      },
    },
  ],
  finalSummary: [
    "Duraklama, Sokullu Mehmet Paşa'nın ölümüyle (1579) başlar; Celali İsyanları, Yeniçeri isyanları ve tımar sisteminin bozulması dönemin iç sorunlarıdır.",
    "II. Osman (1622), Yeniçeri Ocağını kaldırmaya çalışırken yeniçerilerce öldürülen ilk padişahtır; IV. Murat ise sert tedbirlerle otoriteyi sağlamış, Koçi Bey Risalesi'ni almıştır.",
    "1683 II. Viyana bozgunu sonrası imzalanan 1699 Karlofça Antlaşması, Osmanlı'nın ilk büyük toprak kaybı ve Batı karşısında gerilemeye geçişin belgesidir.",
    "Lale Devri (1718-1730), ilk matbaa (İbrahim Müteferrika) ve Batı'ya yönelişle anılır; Patrona Halil İsyanı ile sona ermiştir.",
    "1774 Küçük Kaynarca Antlaşması (Rusya), Kırım'ı fiilen Rus etkisine sokan, en ağır antlaşmalardan biridir (Karlofça ile karıştırılmamalı — 75 yıl arayla, farklı taraf).",
    "III. Selim'in Nizam-ı Cedit ordusu Kabakçı Mustafa İsyanı ile sona ermiştir (Patrona Halil ile karıştırılmamalı — ayrı isyan, ayrı dönem).",
    "XVII-XVIII. yy ıslahatlarının ortak özelliği kişiye/kuvvete dayalı, köklü olmamasıdır; asıl köklü değişim 1839 Tanzimat ile başlayacaktır.",
  ],
};
