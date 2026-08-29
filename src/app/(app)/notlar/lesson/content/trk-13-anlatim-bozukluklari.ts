import {
  AgreementVsMissingElementTrapDiagram,
  AmbiguityDiagram,
  AmbiguityVsLogicTrapDiagram,
  FinalErrorDetectionWorkedDiagram,
  LogicOrderDiscoveryDiagram,
  MissingObjectComplementDiagram,
  MissingSuffixAndVoiceMismatchDiagram,
  RedundantVsContradictionTrapDiagram,
  RedundantWordDiagram,
  SubjectPredicateAgreementDiagram,
  TwoErrorGroupsDiagram,
} from "../diagrams/anlatim-bozukluklari-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-13-anlatim-bozukluklari.md'den elle türetildi (bilgi kaybı yok).
 * 2 alt konu (Anlama Dayalı, Yapıya Dayalı Bozukluklar). Dil bilgisi
 * bloğunun sentez konusu olduğundan 11 bölümle işlendi. Pattern sırası:
 * rule-first(1) → rule-first(2) → misconception(3) → rule-first(4) →
 * discovery(5) → misconception(6) → rule-first(7) → rule-first(8) →
 * misconception(9) → rule-first(10) → worked-question(11) — art arda en
 * fazla 2 aynı pattern (1,2 ve 7,8).
 */
export const trk13AnlatimBozukluklariLesson: LessonContent = {
  hero: {
    title: "Anlatım Bozuklukları",
    oneLiner:
      "Türkçe dersinin sentez konusu — bir cümlenin bozukluğunu bulmak, sözcük türlerinden ögelere kadar öğrendiğin HER ŞEYİ tek bir cümlede birleştirmeyi gerektirir.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "İki Ana Bozukluk Grubu",
      pattern: "rule-first",
      rule: "Anlatım bozukluğu, bir cümlenin ANLAM ya da YAPI bakımından kusurlu olmasıdır. İki ana grup vardır: ANLAMA DAYALI bozukluklar (gereksiz sözcük, çelişki, belirsizlik, mantık hatası) ve YAPIYA DAYALI bozukluklar (özne-yüklem uyumu, öge/ek eksikliği, çatı uyuşmazlığı).",
      why: [
        "Anlama dayalı bir bozukluk genellikle bir SÖZCÜK çıkarılarak ya da değiştirilerek düzelir; cümlenin dil bilgisi yapısı bozuk değildir.",
        "Yapıya dayalı bir bozukluk ise bir ÖGE ya da EK eklenerek düzelir; sorun sözcük seçiminde değil, cümlenin kuruluşundadır.",
        "Bu ayırıcı test (düzeltme neyle yapılıyor?) her zaman hangi ana grupta olduğumuzu gösterir.",
      ],
      diagram: TwoErrorGroupsDiagram(),
      diagramCaption: "Anlama dayalı (sözcük çıkarınca düzelir) vs yapıya dayalı (öge/ek ekleyince düzelir).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Çocuklar bahçede oynuyor ve gülüyorlar.\" cümlesinde bir bozukluk var mı?",
        solutionLines: ["Özne-yüklem uyumu ve öge yapısı sağlam, gereksiz/çelişen sözcük yok."],
        answer: "Hayır, bu cümlede anlatım bozukluğu yoktur.",
      },
      miniConclusion: "Bozukluk ya anlamda ya yapıdadır; düzeltme yöntemi hangisi olduğunu gösterir. Şimdi en yaygın anlama dayalı bozukluğa, gereksiz sözcük kullanımına bakalım.",
      miniChallenge: {
        question: "Anlatım bozuklukları temelde hangi iki gruba ayrılır?",
        answer: "Anlama dayalı ve yapıya (dil bilgisine) dayalı bozukluklar.",
      },
    },
    {
      step: 2,
      title: "Gereksiz Sözcük Kullanımı",
      pattern: "rule-first",
      bridge: "\"Yaklaşık 5 kadar öğrenci geldi.\" cümlesinde \"yaklaşık\" ve \"kadar\" ikisi birden gerekli mi?",
      rule: "GEREKSİZ SÖZCÜK KULLANIMI, aynı anlamı veren iki sözcüğün birlikte kullanılmasıdır. \"Yaklaşık 5 kadar\", \"geri iade etmek\", \"art arda sıralamak\", \"sonuçta neticede\" bu bozukluğun tipik örnekleridir.",
      why: [
        "\"Yaklaşık\" ve \"kadar\" ikisi de bir sayının KESİN OLMADIĞINI bildirir; ikisi birlikte kullanılınca biri anlamca fazlalık yaratır.",
        "\"İade\" sözcüğü zaten \"geri verme\" anlamı taşır; \"geri iade etmek\" dediğimizde \"geri\" fazladan eklenmiş olur.",
        "Bu bozukluğu düzeltmenin yolu basittir: fazlalık yaratan sözcüklerden biri CIKARILIR, cümlenin yapısı değişmez.",
      ],
      diagram: RedundantWordDiagram(),
      diagramCaption: "\"Yaklaşık 5 kadar\" → sorun: aynı işlevi gören iki sözcük → doğrusu: \"Yaklaşık 5\".",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Öğrenciler art arda sıra ile geldi.\" cümlesindeki bozukluk nedir?",
        solutionLines: ["\"Art arda\" ve \"sıra ile\" aynı anlamı (sırayla) taşıyor."],
        answer: "Gereksiz sözcük kullanımı — biri çıkarılmalı.",
      },
      miniConclusion: "Gereksiz sözcük, eş anlamlı iki ifadenin birlikte kullanılmasıdır. Şimdi bunun tam tersi bir durumu, çelişen sözcüklerin bir aradalığını görelim.",
      miniChallenge: {
        question: "\"Sonuçta neticede kazandık.\" cümlesindeki bozukluk nedir?",
        answer: "Gereksiz sözcük kullanımı (\"sonuçta\" ve \"neticede\" aynı anlamda).",
      },
    },
    {
      step: 3,
      title: "Gereksiz Sözcük vs Anlamca Çelişki",
      pattern: "misconception",
      bridge: "\"Geri iade etti.\" ile \"Kesinlikle sanıyorum.\" ikisi de iki sözcüğün bir arada kullanılmasından doğuyor — aynı bozukluk mudur?",
      rule: "Gereksiz sözcük EŞ ANLAMLI iki ifadenin bir aradalığıdır (geri + iade). Anlamca çelişki ise ZIT/UYUŞMAZ iki anlamın bir aradalığıdır: \"kesinlikle\" (kesinlik) ile \"sanıyorum\" (belirsizlik) birbiriyle ÇELİŞİR.",
      why: [
        "\"Geri iade etti\" cümlesinde iki sözcük de AYNI YÖNDE anlam taşır (ikisi de \"geri verme\"); fazlalık sorunu vardır.",
        "\"Kesinlikle sanıyorum\" cümlesinde ise \"kesinlikle\" kesin bir yargı, \"sanıyorum\" ise belirsiz bir tahmin bildirir; bu iki anlam BİRBİRİNE AYKIRIDIR.",
        "Bu yüzden ikisini ayırt etmenin yolu sözcüklerin aynı yöne mi (gereksiz) yoksa zıt yönlere mi (çelişki) işaret ettiğine bakmaktır.",
      ],
      diagram: RedundantVsContradictionTrapDiagram(),
      diagramCaption: "Geri iade (eş anlam tekrarı → gereksiz) vs kesinlikle sanıyorum (zıt anlam → çelişki).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İki sözcüğün yan yana kullanıldığı her cümle 'gereksiz sözcük' bozukluğu taşır.\"",
        whyWrong: "İki sözcük AYNI anlamı taşıyorsa gereksizdir (geri iade); ama ZIT/uyuşmaz anlamlar taşıyorsa bu farklı bir bozukluktur — anlamca ÇELİŞKİ. İkisinin düzeltme yolu da farklıdır: birinde fazlalık atılır, diğerinde çelişen sözcüklerden biri değiştirilir.",
      },
      example: {
        prompt: "\"Eminim ki belki gelir.\" cümlesindeki bozukluk türü nedir?",
        solutionLines: ["\"Eminim\" (kesinlik) ile \"belki\" (olasılık) birbiriyle çelişiyor."],
        answer: "Anlamca çelişki.",
      },
      miniConclusion: "Gereksiz sözcük eş anlam, çelişki zıt anlam bir aradalığıdır. Şimdi bir cümlenin birden fazla anlama gelebildiği belirsizlik bozukluğuna bakalım.",
      miniChallenge: {
        question: "\"Az çok biliyorum.\" ifadesindeki \"az çok\" gereksiz midir çelişkili midir?",
        answer: "Bu kalıplaşmış bir ifadedir (\"kısmen\" anlamında); iki sözcük burada zıt değil, birlikte yeni bir anlam oluşturur — bozukluk değildir.",
      },
    },
    {
      step: 4,
      title: "Anlam Belirsizliği",
      pattern: "rule-first",
      bridge: "\"Ayşe annesini çok özlediğini söyledi.\" cümlesinde özleyen kesin olarak kim?",
      rule: "ANLAM BELİRSİZLİĞİ, bir cümlenin BİRDEN FAZLA yoruma açık olmasıdır. \"Ayşe annesini çok özlediğini söyledi\" cümlesinde özleyenin Ayşe mi yoksa annesi mi olduğu belli değildir.",
      why: [
        "\"Özlediğini\" ifadesindeki iyelik eki (-i) hem \"Ayşe'nin özlemesi\" hem \"annesinin özlemesi\" anlamına gelebilir.",
        "Bu tür belirsizlikler genellikle iyelik ekleri, zamirler ya da sıralama nedeniyle ortaya çıkar; cümle dil bilgisi açısından YANLIŞ değildir ama anlamı NET değildir.",
        "Belirsizliği gidermenin yolu, kimin özne olduğunu açıkça belirten bir sözcük ya da yapı eklemektir (\"annesinin kendisini özlediğini\").",
      ],
      diagram: AmbiguityDiagram(),
      diagramCaption: "\"Ayşe annesini özlediğini söyledi\" → kim özledi belirsiz → \"annesinin kendisini özlediğini\" ile netleşir.",
      badges: ["en-cok-karistirilan"],
      example: {
        prompt: "\"Ali'nin arabası çarptığı adamı hastaneye götürdü.\" cümlesinde belirsizlik var mıdır?",
        solutionLines: ["\"Çarptığı\" hem arabaya hem Ali'ye ait gibi okunabilir; kimin çarptığı ve kimin götürdüğü karışık."],
        answer: "Evet, anlam belirsizliği vardır.",
      },
      miniConclusion: "Belirsizlik cümlenin birden çok yoruma açık olmasıdır. Şimdi olayların gerçek sırasına aykırı bir bozukluk türünü keşfedelim.",
      miniChallenge: {
        question: "\"Öğretmenin öğrencisine kızdığını duydum.\" cümlesinde ne belirsizdir?",
        answer: "Kızan kişinin kesin olarak kim olduğu (öğretmenin kendisi mi, başka biri mi) net değildir; iyelik yapısı belirsizliğe yol açar.",
      },
    },
    {
      step: 5,
      title: "Keşif: Mantık ve Sıralama Hatası",
      pattern: "discovery",
      bridge: "\"Ölen ve yaralananların sayısı arttı.\" cümlesinde gerçek hayatta önce hangisi olur?",
      rule: "Bir olayda ÖLÜM her zaman YARALANMADAN sonra gelir; bu yüzden \"ölen ve yaralananlar\" ifadesi gerçek olay sırasına AYKIRIDIR. Bu tür bozukluklara MANTIK/SIRALAMA HATASI denir.",
      why: [
        "Cümledeki sözcüklerin sırası, gerçek dünyadaki OLAY SIRASIYLA uyuşmuyorsa bu bir mantık hatasıdır.",
        "Doğrusu \"yaralanan ve ölenlerin sayısı arttı\" olmalıdır; çünkü bir kişi önce yaralanır, sonra (bazen) ölür.",
        "Bu bozukluk türü \"hem geldi hem de gelmedi\" gibi birbirini dışlayan iki durumun aynı anda ileri sürülmesini de kapsar.",
      ],
      diagram: LogicOrderDiscoveryDiagram(),
      diagramCaption: "\"Ölen ve yaralananlar\" (sıralama ters) → \"Yaralanan ve ölenler\" (gerçek olay sırasına uygun).",
      example: {
        prompt: "\"Kapıyı kilitleyip evden çıktı.\" cümlesinde bir mantık hatası var mıdır?",
        solutionLines: ["Önce evden çıkılır, sonra kapı dışarıdan kilitlenir; sıralama olayların gerçek akışına uygun mu kontrol edilmeli."],
        answer: "Hayır — \"kilitleyip çıktı\" tersine bir sıralama önerir, oysa mantıklısı \"çıkıp kilitledi\"dir; bu haliyle küçük bir sıralama sorunu vardır.",
      },
      miniConclusion: "Mantık hatası, cümlenin gerçek olay sırasına aykırı olmasıdır. Şimdi bu bozukluğun belirsizlikten nasıl ayrıldığına bakalım.",
      miniChallenge: {
        question: "\"Doğan ve büyüyen çocuklar mutluydu.\" cümlesinde mantık hatası var mıdır?",
        answer: "Hayır — doğma büyümeden önce gelir, sıralama gerçek olay akışına uygundur.",
      },
    },
    {
      step: 6,
      title: "Anlam Belirsizliği vs Mantık Hatası",
      pattern: "misconception",
      bridge: "\"Annesini özlediğini söyledi\" ile \"Ölen ve yaralananlar\" ikisi de bir \"anlam\" sorunu — aynı bozukluk mudur?",
      rule: "ANLAM BELİRSİZLİĞİ bir cümlenin BİRDEN ÇOK yoruma açık olmasıdır (kim özledi, netleşmiyor). MANTIK HATASI ise cümlenin TEK bir gerçekliği yanlış sırada/biçimde anlatmasıdır (önce ölüm, sonra yaralanma denilmesi gibi).",
      why: [
        "Belirsizlikte cümlenin birden fazla DOĞRU okunuşu olabilir; hangisinin kastedildiği anlaşılmaz.",
        "Mantık hatasında ise cümlenin tek bir anlamı vardır ama bu anlam GERÇEK DÜNYAYLA çelişir (yaralanmadan önce ölüm olmaz).",
        "Bu yüzden \"kaç farklı yoruma açık?\" sorusu belirsizliği, \"gerçek hayatta böyle mi olur?\" sorusu mantık hatasını test eder.",
      ],
      diagram: AmbiguityVsLogicTrapDiagram(),
      diagramCaption: "Belirsizlik (birden çok yorum) vs mantık hatası (tek gerçeklik, yanlış sıra).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Anlamı net olmayan her cümle aynı bozukluk türüne (belirsizlik ya da mantık hatası) girer.\"",
        whyWrong: "Belirsizlik BİRDEN FAZLA olası yorum barındırır (kim yaptı belirsiz); mantık hatası ise TEK bir yorumu vardır ama bu yorum gerçek dünyayla/olay sırasıyla ÇELİŞİR. İkisi farklı testlerle ayırt edilir.",
      },
      example: {
        prompt: "\"Kardeşimin arkadaşını gördüğünü söyledi.\" cümlesinde hangi bozukluk vardır?",
        solutionLines: ["Gören kişi kardeşim mi yoksa başka biri mi, net değil; birden fazla yorum mümkün."],
        answer: "Anlam belirsizliği (mantık hatası değil).",
      },
      miniConclusion: "Belirsizlik yorum çokluğu, mantık hatası olay sırası yanlışıdır. Şimdi yapıya dayalı bozuklukların ilkine, özne-yüklem uyumsuzluğuna geçelim.",
      miniChallenge: {
        question: "\"Yaralanan ve ölen sayısı belirsiz.\" cümlesinde mantık hatası var mıdır?",
        answer: "Hayır — sıralama gerçek olay akışına (önce yaralanma, sonra ölüm) uygundur.",
      },
    },
    {
      step: 7,
      title: "Özne-Yüklem Uyumsuzluğu",
      pattern: "rule-first",
      bridge: "\"Ben ve sen bu işi çözeceğim.\" cümlesinde özne kaç kişi, yüklem kaç kişiye göre çekimlenmiş?",
      rule: "ÖZNE-YÜKLEM UYUMSUZLUĞU, öznenin TEKİL/ÇOĞUL ya da KİŞİ bakımından yükleme uymamasıdır. \"Ben ve sen\" özneyle bir araya gelen kişiler her zaman \"BİZ\" sayılır ve yüklem buna göre ÇOĞUL 1. kişi çekimlenmelidir.",
      why: [
        "\"Ben ve sen\" iki kişiden oluşan bir özne bildirir; bu özne dil bilgisinde her zaman \"biz\"e karşılık gelir.",
        "\"Çözeceğim\" yüklemi ise TEKİL 1. kişi çekimlidir; özne çoğul olduğu hâlde yüklem tekil kalmıştır — bu bir UYUMSUZLUKTUR.",
        "Doğrusu \"çözeceğiz\"dir; kural nettir: ben+sen ya da o+ben gibi birleşimler HER ZAMAN \"biz\" (çoğul 1. kişi) yüklem gerektirir.",
      ],
      diagram: SubjectPredicateAgreementDiagram(),
      diagramCaption: "\"Ben ve sen...çözeceğim\" (tekil yüklem, hata) → \"...çözeceğiz\" (çoğul 1. kişi, doğru).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"O ve ben yarın sinemaya gideceğim.\" cümlesindeki bozukluk nedir?",
        solutionLines: ["\"O ve ben\" birleşimi \"biz\"dir, ama yüklem tekil 1. kişi çekimlenmiş."],
        answer: "Özne-yüklem uyumsuzluğu; doğrusu \"gideceğiz\".",
      },
      miniConclusion: "Kişi zamirlerinin birleşimi her zaman \"biz\"e göre çekimlenir. Şimdi ortak bir ögenin iki farklı yükleme uymadığı bozukluğa bakalım.",
      miniChallenge: {
        question: "\"Çocuklar bahçede oynadı.\" cümlesinde özne-yüklem uyumu var mıdır?",
        answer: "Evet — çoğul özneye (çocuklar) tekil yüklem (oynadı) Türkçede kabul edilebilir bir kullanımdır, uyumsuzluk yoktur.",
      },
    },
    {
      step: 8,
      title: "Nesne/Tümleç Eksikliği",
      pattern: "rule-first",
      bridge: "\"Kardeşini sevmiş ve saygı duymuştu.\" cümlesinde \"kardeşini\" ögesi her iki yükleme de uyuyor mu?",
      rule: "NESNE/TÜMLEÇ EKSİKLİĞİ, ORTAK bir ögenin FARKLI ÇATI/EK gerektiren iki (veya daha fazla) yüklemle birlikte kullanılmasından doğar. \"Sevmek\" belirtili nesne (-i) ister, \"saygı duymak\" ise dolaylı tümleç (-e) ister; tek bir öge ikisine birden uyamaz.",
      why: [
        "\"Kardeşini\" sözcüğü -i (belirtme) eki almıştır ve yalnızca \"sevmek\" fiiline uyar.",
        "\"Saygı duymak\" fiili ise -e (yönelme) eki isteyen bir yapıdır (\"ona saygı duymak\"); \"kardeşini\" bu yükleme UYMAZ.",
        "Bu tür bozukluklar, ikinci yükleme kendi ögesi (\"ona\" gibi) eklenerek düzeltilir; ortak öge yalnızca uyduğu yüklemde bırakılır.",
      ],
      diagram: MissingObjectComplementDiagram(),
      diagramCaption: "\"...sevmiş ve saygı duymuştu\" (ortak öge uymuyor) → \"...sevmiş ve ona saygı duymuştu\" (eksik öge eklendi).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Kitabı okudu ve önem verdi.\" cümlesindeki bozukluk nedir?",
        solutionLines: ["\"Okumak\" -i (kitabı) ister, \"önem vermek\" ise -e ister; \"kitabı\" ikinci yükleme uymuyor."],
        answer: "Nesne/tümleç eksikliği; doğrusu \"kitabı okudu ve ona önem verdi\".",
      },
      miniConclusion: "Ortak öge her iki yükleme de uymalıdır, uymuyorsa eksik öge eklenmelidir. Şimdi bu bozukluğun özne-yüklem uyumsuzluğundan nasıl ayrıldığına bakalım.",
      miniChallenge: {
        question: "\"Arkadaşını aradı ve yardım etti.\" cümlesindeki bozukluk nedir?",
        answer: "Nesne/tümleç eksikliği — \"aramak\" -i, \"yardım etmek\" -e ister (doğrusu: \"...ona yardım etti\").",
      },
    },
    {
      step: 9,
      title: "Özne-Yüklem Uyumu vs Öge Eksikliği",
      pattern: "misconception",
      bridge: "\"Ben ve sen gideceğim\" ile \"Sevmiş ve saygı duymuştu\" ikisi de yapıya dayalı bozukluk — aynı sorun mu?",
      rule: "Özne-yüklem uyumsuzluğu KİŞİ/SAYI sorunudur (özne çoğul, yüklem tekil gibi). Öge eksikliği ise ÇATI/EK sorunudur (bir ögenin iki farklı yükleme aynı anda uymaması). İkisi de yapıya dayalıdır ama farklı noktada bozulur.",
      why: [
        "\"Ben ve sen gideceğim\" cümlesinde tek bir öge (özne) ve tek bir yüklem vardır; sorun bu ikisinin KİŞİ bakımından uyuşmamasıdır.",
        "\"Sevmiş ve saygı duymuştu\" cümlesinde ise İKİ yüklem ve TEK bir ortak öge vardır; sorun bu ögenin her iki yükleme aynı ekle uymamasıdır.",
        "Bu yüzden soruyu çözerken önce \"kaç yüklem var?\" diye sorulmalı: tek yüklemse özne-yüklem uyumuna, birden fazla yüklemse öge/ek eksikliğine bakılmalıdır.",
      ],
      diagram: AgreementVsMissingElementTrapDiagram(),
      diagramCaption: "Tek yüklem + kişi uyumsuzluğu (özne-yüklem) vs iki yüklem + tek öge uymazlığı (öge eksikliği).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Yapıya dayalı her bozukluk 'özne-yüklem uyumsuzluğu' olarak adlandırılır, çünkü ikisi de dil bilgisi hatasıdır.\"",
        whyWrong: "Özne-yüklem uyumsuzluğu TEK yüklemli cümlelerde kişi/sayı sorunudur. Öge eksikliği ise BİRDEN FAZLA yüklemli cümlelerde ortak bir ögenin çatı/ek uyumsuzluğudur. Yüklem sayısına bakılmadan bu ikisi karıştırılabilir.",
      },
      example: {
        prompt: "\"O ve ben bu filmi izledik ve beğendik.\" cümlesinde bozukluk var mıdır?",
        solutionLines: ["Özne \"biz\"e uygun çoğul yüklem kullanılmış (izledik, beğendik); ortak öge (filmi) de her iki yükleme uyuyor."],
        answer: "Hayır, bu cümlede bozukluk yoktur.",
      },
      miniConclusion: "Yüklem sayısı hangi yapı bozukluğuyla karşılaştığımızı gösterir. Şimdi son yapı bozukluğu türüne, ek ve çatı uyuşmazlığına bakalım.",
      miniChallenge: {
        question: "\"Çocuklar sınıfa girdiler ve oturdular.\" cümlesinde özne-yüklem uyumu mu öge eksikliği mi test edilir?",
        answer: "Özne-yüklem uyumu (tek özne, çoğul yüklemlerle uyumlu çekimlenmiş — bozukluk yok).",
      },
    },
    {
      step: 10,
      title: "Ek/Yüklem Eksikliği ve Çatı Uyuşmazlığı",
      pattern: "rule-first",
      bridge: "\"Türkçeyi seviyor ve önem veriyorum.\" cümlesinde \"Türkçeyi\" ögesi ikinci yükleme de uyuyor mu?",
      rule: "EK/YÜKLEM EKSİKLİĞİ, öge eksikliğinin bir başka görünümüdür: bir öge yalnızca İLK yükleme uyan ekle bırakılmış, İKİNCİ yüklemin gerektirdiği ek unutulmuştur. Aynı mantık TAMLAMA ve ÇATI (geçişli-geçişsiz, etken-edilgen) uyuşmazlıklarında da geçerlidir.",
      why: [
        "\"Türkçeyi seviyor\" doğru bir kullanımdır (-i eki, \"sevmek\" ister); ama \"Türkçeyi önem veriyorum\" yanlıştır, çünkü \"önem vermek\" -e eki ister.",
        "Doğrusu \"Türkçeyi seviyor ve ona önem veriyorum\"dur; ikinci yükleme kendi gerektirdiği ek (-e → ona) eklenmiştir.",
        "\"Ekonomik ve siyasi ilişkiler\" gibi tamlama yanlışları ile geçişli/geçişsiz fiillerin yanlış ortaklığı (çatı uyuşmazlığı) da aynı ilkeye dayanır: her ögenin bağlandığı yapıya uyması gerekir.",
      ],
      diagram: MissingSuffixAndVoiceMismatchDiagram(),
      diagramCaption: "\"...seviyor ve önem veriyorum\" (eksik ek) → \"...seviyor ve ona önem veriyorum\" (ek tamamlandı).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Sınava hazırlandı ve başarılı oldu.\" cümlesinde ek/öge eksikliği var mıdır?",
        solutionLines: ["\"Hazırlanmak\" -e (sınava) ister, \"başarılı olmak\" ise ayrı bir öge gerektirmez, doğrudan yüklemdir."],
        answer: "Hayır, bu cümlede ek/öge eksikliği yoktur.",
      },
      miniConclusion: "Ek/yüklem eksikliği ve çatı uyuşmazlığı aynı ilkeye dayanır: her öge bağlandığı yükleme uymalıdır. Şimdi tüm bozukluk türlerini bir cümlede birlikte test edelim.",
      miniChallenge: {
        question: "\"Kitabı okudum ve beğendim.\" cümlesinde ek eksikliği var mıdır?",
        answer: "Hayır — \"okumak\" ve \"beğenmek\" ikisi de -i (kitabı) ister, ortak öge her iki yükleme de uyuyor.",
      },
    },
    {
      step: 11,
      title: "Genel Bozukluk Tespiti",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"O, arkadaşlarını sevmiş ve saygı duymuştu, üstelik de yaklaşık 10 kadar hediye almıştı.\" cümlesindeki TÜM bozuklukları bulabilir misin?",
      rule: "Bir cümlede BİRDEN FAZLA bozukluk türü AYNI ANDA bulunabilir; her biri kendi testiyle (kaç yüklem var, ortak öge uyuyor mu, gereksiz/çelişen sözcük var mı) ayrı ayrı tespit edilmelidir.",
      why: [
        "\"Sevmiş ve saygı duymuştu\": \"sevmek\" -i, \"saygı duymak\" -e ister; ortak öge (\"arkadaşlarını\") ikinci yükleme uymuyor — bu ÖGE EKSİKLİĞİDİR.",
        "\"Yaklaşık 10 kadar\": \"yaklaşık\" ve \"kadar\" aynı işlevi (belirsiz miktar) taşıyor — bu GEREKSİZ SÖZCÜKTÜR (anlama dayalı).",
        "Bu iki bozukluk BİRBİRİNDEN BAĞIMSIZDIR; biri yapıya, diğeri anlama dayalıdır ve ayrı ayrı düzeltilir.",
      ],
      diagram: FinalErrorDetectionWorkedDiagram(),
      diagramCaption: "sevmiş/saygı duymuş (öge eksikliği) + yaklaşık...kadar (gereksiz sözcük) — iki bozukluk bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Ben ve kardeşim yaklaşık 3 kadar kitap okudum.\" cümlesindeki bozuklukları bul.",
        solutionLines: ["Özne \"biz\"dir ama yüklem tekil (okudum); ayrıca \"yaklaşık\" ve \"kadar\" aynı işi görüyor."],
        answer: "Hem özne-yüklem uyumsuzluğu (doğrusu: okuduk) hem gereksiz sözcük kullanımı (yaklaşık 3) bir arada vardır.",
      },
      miniConclusion: "Anlatım Bozuklukları konusunu tamamladın! Anlama dayalı (gereksiz sözcük, çelişki, belirsizlik, mantık hatası) ve yapıya dayalı (özne-yüklem uyumu, öge/ek eksikliği) bozuklukların tüm zincirini kurdun — ve bir cümlede bunların birden fazlasının bir arada bulunabileceğini gördün. Bu, Türkçe dersinin sentez konusuydu: buraya kadar öğrendiğin sözcük türleri, ögeler ve fiil bilgisi burada birleşti.",
      miniChallenge: {
        question: "\"O ve ben, geri iade edilen kitabı okudum.\" cümlesindeki bozuklukları bul.",
        answer: "Özne-yüklem uyumsuzluğu (doğrusu: okuduk) ve gereksiz sözcük kullanımı (geri iade → yalnız \"iade\" yeterli).",
      },
    },
  ],
  finalSummary: [
    "Anlatım bozukluğu anlama dayalı (sözcük çıkarınca düzelir) veya yapıya dayalı (öge/ek ekleyince düzelir) olabilir.",
    "Gereksiz sözcük eş anlamlı iki ifadenin bir aradalığıdır (yaklaşık...kadar); anlamca çelişki ise zıt anlamların bir aradalığıdır (kesinlikle...sanıyorum).",
    "Anlam belirsizliği cümlenin birden çok yoruma açık olmasıdır; mantık/sıralama hatası ise tek bir gerçekliğin yanlış sırada anlatılmasıdır (ölen ve yaralananlar).",
    "Özne-yüklem uyumsuzluğu kişi/sayı sorunudur (ben+sen=biz, yüklem çoğul olmalı).",
    "Nesne/tümleç eksikliği, ortak bir ögenin farklı çatı/ek gerektiren iki yükleme aynı anda uymamasından doğar (sevmiş ve saygı duymuştu → ona saygı duymuştu).",
    "Ek/yüklem eksikliği ve çatı/tamlama uyuşmazlığı da aynı ilkeye dayanır: her öge bağlandığı yükleme uymalıdır.",
    "Bir cümlede birden fazla bozukluk türü aynı anda bulunabilir; her biri kendi testiyle ayrı ayrı tespit edilir.",
  ],
};
