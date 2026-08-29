import {
  AdverbialVsIndirectTrapDiagram,
  AsideNotElementTrapDiagram,
  FinalSentenceElementsWorkedDiagram,
  IndirectObjectDiagram,
  ObjectTypesDiagram,
  ObjectVsSubjectQuestionDiagram,
  PostpositionObjectAndIndivisibleDiagram,
  PredicateFirstDiagram,
  RealVsPseudoSubjectTrapDiagram,
  SubjectTypesDiagram,
} from "../diagrams/cumlenin-ogeleri-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-11-cumlenin-ogeleri.md'den elle türetildi (bilgi kaybı yok).
 * Alt konu yok (tek konu). 10 bölümle işlendi. Pattern sırası:
 * rule-first(1) → rule-first(2) → misconception(3) → rule-first(4) →
 * discovery(5) → rule-first(6) → misconception(7) → rule-first(8) →
 * misconception(9) → worked-question(10) — art arda en fazla 2 aynı
 * pattern (1,2).
 */
export const trk11CumleninOgeleriLesson: LessonContent = {
  hero: {
    title: "Cümlenin Ögeleri",
    oneLiner:
      "Bir cümleyi ögelerine ayırmanın tek geçerli yolu vardır: her zaman YÜKLEMDEN başlamak ve ona sırayla soru sormak.",
    importance: "Düşük",
  },
  sections: [
    {
      step: 1,
      title: "Yüklem: Öge Bulmanın Başlangıç Noktası",
      pattern: "rule-first",
      rule: "YÜKLEM, cümlenin iş/oluş/durumu ya da yargıyı bildiren TEMEL ögesidir; fiil ya da ek fiil almış bir isim olabilir. Öge bulmaya HER ZAMAN yüklemden başlanır.",
      why: [
        "Diğer tüm ögeler (özne, nesne, tümleçler) yükleme SORULAN sorularla bulunur; yüklem bilinmeden hiçbir öge doğru aranamaz.",
        "\"Öğrenciyim\" gibi ek fiil almış bir isim de yüklem olabilir; yüklem yalnızca çekimli fiillerle sınırlı değildir.",
        "Bu yüzden bir cümle öge sorusunda ilk adım her zaman aynıdır: önce yargıyı bildiren sözcüğü bulmak.",
      ],
      diagram: PredicateFirstDiagram(),
      diagramCaption: "Yüklem → özne → nesne → dolaylı tümleç → zarf tümleci — bu sıra zorunludur.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Sınıf çok sessizdi.\" cümlesinde yüklem hangisidir?",
        solutionLines: ["Yargıyı bildiren sözcük \"sessizdi\"dir (ek fiil almış sıfat)."],
        answer: "\"Sessizdi\" — yüklem.",
      },
      miniConclusion: "Öge bulma her zaman yüklemle başlar. Şimdi yükleme \"kim/ne yaptı\" sorusuyla bulunan özneye bakalım.",
      miniChallenge: {
        question: "Öge bulmaya hangi ögeden başlanır?",
        answer: "Yüklemden.",
      },
    },
    {
      step: 2,
      title: "Özne Türleri: Gerçek, Sözde, Gizli",
      pattern: "rule-first",
      bridge: "\"Ali geldi\", \"Cam kırıldı\", \"Geldik\" — üçünde de özne var ama aynı şekilde mi bulunuyor?",
      rule: "Özneyi bulmak için yükleme \"kim/ne yaptı, kim/ne oldu?\" sorulur. Üç türü vardır: GERÇEK özne işi bizzat yapar (Ali geldi); SÖZDE özne edilgen fiilde işi yapan değil işten ETKİLENENDİR (Cam kırıldı); GİZLİ özne cümlede yazılmaz, yüklemin kişi ekinden anlaşılır (Geldik → biz).",
      why: [
        "\"Ali geldi\" cümlesinde \"Ali\" gelme işini bizzat yapmıştır; bu GERÇEK öznedir.",
        "\"Cam kırıldı\" cümlesinde camı kıran başka biridir, cam yalnızca bu işten ETKİLENMİŞTİR; bu SÖZDE öznedir ve yalnızca edilgen çatıda görülür.",
        "\"Geldik\" cümlesinde özne hiç yazılmamıştır ama \"-k\" kişi ekinden \"biz\" olduğu anlaşılır; bu GİZLİ öznedir.",
      ],
      diagram: SubjectTypesDiagram(),
      diagramCaption: "Gerçek (Ali geldi), sözde (Cam kırıldı), gizli (Geldik → biz) — üç özne türü.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Yarın erken kalkacağım.\" cümlesinde özne yazılı mı, gizli mi?",
        solutionLines: ["Özne cümlede görünmüyor, \"-ım\" kişi ekinden \"ben\" anlaşılıyor."],
        answer: "Gizli özne (\"ben\").",
      },
      miniConclusion: "Özne gerçek, sözde ya da gizli olabilir. Şimdi gerçek özneyle sözde öznenin en sık karıştırıldığı noktaya bakalım.",
      miniChallenge: {
        question: "\"Bahçede çiçekler sulandı.\" cümlesindeki özne türü nedir?",
        answer: "Sözde özne (edilgen çatı — çiçekler işi yapmıyor, işten etkileniyor).",
      },
    },
    {
      step: 3,
      title: "Gerçek Özne vs Sözde Özne",
      pattern: "misconception",
      bridge: "\"Ali geldi\" ile \"Cam kırıldı\" ikisinde de özne var — ikisi de aynı şekilde mi işi \"yapıyor\"?",
      rule: "Sözde özne YALNIZCA edilgen çatılı fiillerde aranır; etken çatılı bir cümlede özne her zaman gerçek öznedir. Bir cümlenin çatısına bakılmadan sözde özne aranamaz.",
      why: [
        "\"Ali geldi\" etken çatılıdır (gel-di); özne \"Ali\" işi bizzat yapar — burada sözde özne YOKTUR.",
        "\"Cam kırıldı\" edilgen çatılıdır (kır-ıl-dı); \"cam\" işi yapmamış, kıran belirsiz bir başkasıdır — bu yüzden \"cam\" SÖZDE öznedir.",
        "Bu ayrımı yapmanın hızlı yolu önce fiilin çatısına (etken mi edilgen mi) bakmaktır; çatı belirlenmeden özne türü söylenemez.",
      ],
      diagram: RealVsPseudoSubjectTrapDiagram(),
      diagramCaption: "Ali geldi (etken → gerçek özne) vs Cam kırıldı (edilgen → sözde özne).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Her cümlede özne, işi yapan gerçek öznedir; 'sözde özne' yalnızca ismi farklı bir gerçek öznedir.\"",
        whyWrong: "Edilgen çatılı bir fiilde özne işi yapan değil, işten ETKİLENENDİR (Cam kırıldı → camı biri kırmıştır). Bu, gerçek öznelik ile temelde farklıdır ve yalnızca edilgen çatıda ortaya çıkar.",
      },
      example: {
        prompt: "\"Kapı açıldı.\" cümlesindeki özne gerçek midir sözde midir?",
        solutionLines: ["Fiil edilgen çatılıdır (aç-ıl-dı); kapı işi yapmıyor, işten etkileniyor."],
        answer: "Sözde özne.",
      },
      miniConclusion: "Sözde özne yalnız edilgen çatıda aranır. Şimdi yükleme \"neyi/kimi\" sorusuyla bulunan nesneye geçelim.",
      miniChallenge: {
        question: "\"Öğretmen dersi anlattı.\" cümlesindeki özne gerçek midir sözde midir?",
        answer: "Gerçek özne (etken çatı — öğretmen işi bizzat yapıyor).",
      },
    },
    {
      step: 4,
      title: "Nesne Türleri: Belirtili ve Belirtisiz",
      pattern: "rule-first",
      bridge: "\"Kitabı okudu\" ile \"Kitap okudu\" arasındaki tek fark bir ek mi?",
      rule: "NESNE, yüklemin bildirdiği işten etkilenen ögedir; yalnız GEÇİŞLİ fiillerde bulunur. BELİRTİLİ nesne belirtme (-i) hâl ekini alır ve \"neyi/kimi?\" sorusuna cevap verir (Kitabı okudu). BELİRTİSİZ nesne hâl eki almaz ve \"ne?\" sorusuna cevap verir (Kitap okudu).",
      why: [
        "\"-i\" eki nesneyi BELİRLİ/BELİRTİLİ hâle getirir: \"kitabı\" belirli bir kitabı işaret eder.",
        "Ek almayan \"kitap\" ise belirsiz/genel bir nesnedir; \"ne okudu?\" sorusuyla bulunur.",
        "Nesne yalnızca geçişli fiillerde (okudu, yazdı gibi) aranır; geçişsiz fiillerde (uyudu, geldi) nesne YOKTUR.",
      ],
      diagram: ObjectTypesDiagram(),
      diagramCaption: "Belirtili (kitabı, -i ekli, \"neyi?\") vs belirtisiz (kitap, eksiz, \"ne?\").",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Çocuk süt içti.\" cümlesindeki nesne türü nedir?",
        solutionLines: ["\"Süt\" hâl eki almamış."],
        answer: "Belirtisiz nesne.",
      },
      miniConclusion: "Belirtili nesne -i eki alır, belirtisiz almaz. Şimdi \"ne\" sorusunun hem özneye hem nesneye nasıl karıştığını keşfedelim.",
      miniChallenge: {
        question: "\"Elmayı yedi.\" cümlesindeki nesne türü nedir?",
        answer: "Belirtili nesne (-yı eki almış).",
      },
    },
    {
      step: 5,
      title: "Keşif: \"Ne\" Sorusu Özneye mi Nesneye mi Gider?",
      pattern: "discovery",
      bridge: "\"Kitap masada duruyor.\" cümlesinde \"ne duruyor?\" diye sorulursa cevap hangi ögeye gider?",
      rule: "Belirtisiz nesne de \"ne?\" sorusuna cevap verdiğinden özneyle karışabilir; ayrımı yapan şey sorunun YÜKLEME nasıl bağlandığıdır: \"ne yaptı/ne oldu?\" cevabı ÖZNEyi, \"neyi/ne?\" (bir işi geçişli fiile bağlayan) cevabı NESNEyi verir.",
      why: [
        "\"Kitap masada duruyor.\" cümlesinde \"ne duruyor?\" sorusunun cevabı \"kitap\"tır — burada \"durmak\" geçişsiz bir fiildir, dolayısıyla \"kitap\" NESNE değil ÖZNEDİR.",
        "\"Kitap okudu.\" cümlesinde ise \"kitap\", geçişli \"okumak\" fiilinin doğrudan etkilediği şeydir; burada \"kitap\" NESNEDİR.",
        "Bu yüzden yalnızca soru kalıbına değil, fiilin geçişli mi geçişsiz mi olduğuna da bakılmalıdır.",
      ],
      diagram: ObjectVsSubjectQuestionDiagram(),
      diagramCaption: "\"Ne duruyor?\" (geçişsiz fiil → özne) vs \"ne okudu?\" (geçişli fiil → nesne).",
      example: {
        prompt: "\"Yemek pişti.\" cümlesindeki \"yemek\" özne midir nesne midir?",
        solutionLines: ["\"Pişmek\" geçişsiz bir fiildir, nesne alamaz."],
        answer: "Özne (\"ne pişti?\" → yemek).",
      },
      miniConclusion: "Fiilin geçişli olup olmadığı \"ne\" sorusunun cevabını özneye mi nesneye mi götüreceğini belirler. Şimdi yönelme/bulunma/ayrılma eki alan dolaylı tümlece bakalım.",
      miniChallenge: {
        question: "\"Pasta kesildi.\" cümlesindeki \"pasta\" hangi ögedir?",
        answer: "Özne (sözde özne — edilgen çatı, \"kesilmek\" geçişsiz kullanılmış).",
      },
    },
    {
      step: 6,
      title: "Dolaylı Tümleç: Yönelme, Bulunma, Ayrılma",
      pattern: "rule-first",
      bridge: "\"Okula gitti\", \"Evde kaldı\", \"Okuldan geldi\" — üçü de yer bildiriyor ama farklı ek alıyor.",
      rule: "DOLAYLI TÜMLEÇ, yönelme (-e), bulunma (-de) ya da ayrılma (-den) hâl eki alan ögedir; \"kime, nerede, nereden, kimden?\" sorularına cevap verir.",
      why: [
        "Yönelme eki (-e) \"kime/nereye gidildiğini\" gösterir: \"Okula gitti.\"",
        "Bulunma eki (-de) \"nerede olunduğunu\" gösterir: \"Evde kaldı.\"",
        "Ayrılma eki (-den) \"nereden/kimden uzaklaşıldığını\" gösterir: \"Okuldan geldi.\"",
      ],
      diagram: IndirectObjectDiagram(),
      diagramCaption: "Yönelme (-e: okula), bulunma (-de: evde), ayrılma (-den: okuldan) — üç dolaylı tümleç eki.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Arkadaşıma mektup yazdım.\" cümlesindeki \"arkadaşıma\" hangi ögedir?",
        solutionLines: ["\"-a\" yönelme eki almış, \"kime?\" sorusuna cevap veriyor."],
        answer: "Dolaylı tümleç.",
      },
      miniConclusion: "Dolaylı tümleç -e/-de/-den ekleriyle yer/kişi bildirir. Şimdi bu ekin her zaman dolaylı tümleç göstermediği tuzağa bakalım.",
      miniChallenge: {
        question: "\"Kardeşimden haber aldım.\" cümlesindeki \"kardeşimden\" hangi ögedir?",
        answer: "Dolaylı tümleç (-den ayrılma eki, \"kimden?\").",
      },
    },
    {
      step: 7,
      title: "Zarf Tümleci vs Dolaylı Tümleç",
      pattern: "misconception",
      bridge: "\"Evde kaldı\" ile \"Soğuktan üşüdü\" ikisinde de -de/-den türü bir ek var — ikisi de dolaylı tümleç midir?",
      rule: "\"-e/-de/-den\" ekli her öge dolaylı tümleç DEĞİLDİR; ek SEBEP bildiriyorsa (niçin? sorusuna cevap veriyorsa) bu bir ZARF TÜMLECİDİR, dolaylı tümleç değil. Ayrımı ekin kendisi değil, sorduğu SORU TÜRÜ belirler.",
      why: [
        "\"Evde kaldı\" cümlesinde \"-de\" yer bildirir, \"nerede?\" sorusuna cevap verir — bu DOLAYLI TÜMLEÇTİR.",
        "\"Soğuktan üşüdü\" cümlesinde \"-den\" yer değil SEBEP bildirir; soru \"nereden?\" değil \"niçin üşüdü?\"dür — bu bir ZARF TÜMLECİDİR.",
        "Bu yüzden -e/-de/-den eki görülünce hemen dolaylı tümleç dememeli, önce hangi soruya cevap verdiği kontrol edilmelidir.",
      ],
      diagram: AdverbialVsIndirectTrapDiagram(),
      diagramCaption: "Evde kaldı (nerede → dolaylı) vs Soğuktan üşüdü (niçin → zarf, -den ekine rağmen).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'-den' ekini gördüğüm her öge dolaylı tümleçtir, çünkü bu ek dolaylı tümlecin ekidir.\"",
        whyWrong: "\"-den\" eki sebep de bildirebilir (Soğuktan üşüdü → niçin üşüdü?). Bu durumda öge yer/kaynak değil SEBEP bildirdiği için ZARF TÜMLECİDİR; ekin kendisi değil sorduğu soru türü ögeyi belirler.",
      },
      example: {
        prompt: "\"Yorgunluktan uyudu.\" cümlesindeki \"yorgunluktan\" dolaylı tümleç midir zarf tümleci midir?",
        solutionLines: ["\"Nereden uyudu?\" değil, \"niçin uyudu?\" sorusuna cevap veriyor."],
        answer: "Zarf tümleci (sebep bildiriyor).",
      },
      miniConclusion: "Ekin türü değil, sorduğu soru ögeyi belirler. Şimdi edatla kurulan tümlece ve öge bölünmezliği ilkesine bakalım.",
      miniChallenge: {
        question: "\"Korkudan bağırdı.\" cümlesindeki \"korkudan\" hangi ögedir?",
        answer: "Zarf tümleci (\"niçin bağırdı?\" — sebep bildiriyor).",
      },
    },
    {
      step: 8,
      title: "Edat Tümleci ve Öge Bölünmezliği İlkesi",
      pattern: "rule-first",
      bridge: "\"Kalemle yazdı\" ve \"kırmızı arabayı gördü\" — bu iki ifade kaçar öge içerir?",
      rule: "EDAT (İLGEÇ) TÜMLECİ, edatla kurulan ve araç/birliktelik/amaç bildiren ögedir (Kalemle yazdı, Seninle geldi). Ayrıca bir ÖGE birden çok sözcükten oluşabilir ama BÖLÜNMEZ — bir tamlama tek ögedir (\"kırmızı arabayı\" tek nesne ögesidir).",
      why: [
        "\"Kalemle yazdı\" cümlesinde \"kalemle\" bir edatla (ile) kurulmuştur ve \"ne ile yazdı?\" sorusuna cevap verir.",
        "\"Kırmızı arabayı gördü\" cümlesinde \"kırmızı arabayı\" bir sıfat tamlamasıdır; iki sözcükten oluşsa da TEK bir nesne ögesidir, ayrı ayrı ögeye bölünmez.",
        "Bu ilkenin doğal bir sonucu vurgu kuralıdır: cümlede yükleme EN YAKIN öge, vurgulanan ögedir.",
      ],
      diagram: PostpositionObjectAndIndivisibleDiagram(),
      diagramCaption: "Kalemle yazdı (edat tümleci) + kırmızı arabayı (tek öge, bölünmez) + vurgu: yükleme en yakın öge.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Arkadaşıyla sinemaya gitti.\" cümlesinde vurgulanan öge hangisidir?",
        solutionLines: ["Yükleme en yakın öge \"sinemaya\"dır."],
        answer: "\"Sinemaya\" (dolaylı tümleç) — yükleme en yakın öge.",
      },
      miniConclusion: "Edat tümleci edatla kurulur; öge bölünmez, vurgu yükleme en yakın ögededir. Şimdi ara sözlerin neden öge sayılmadığına bakalım.",
      miniChallenge: {
        question: "\"Seninle konuşmak istiyorum.\" cümlesindeki \"seninle\" hangi ögedir?",
        answer: "Edat tümleci (birliktelik: \"kiminle?\").",
      },
    },
    {
      step: 9,
      title: "Ara Söz Öge Sayılır mı?",
      pattern: "misconception",
      bridge: "\"Ali, yani en yakın arkadaşım, geldi.\" cümlesinde virgüller arasındaki ifade bir öge midir?",
      rule: "Virgülle ayrılan ARA SÖZ/AÇIKLAMA, cümlenin öge yapısına DAHİL DEĞİLDİR; bu bir cümle dışı unsurdur ve çıkarıldığında cümlenin öge sayısı değişmez.",
      why: [
        "\"Ali, yani en yakın arkadaşım, geldi.\" cümlesinde asıl öge yapısı \"Ali geldi\"dir (özne + yüklem).",
        "\"Yani en yakın arkadaşım\" ifadesi \"Ali\"yi açıklamak için eklenmiştir ama kendisi bir öge DEĞİLDİR; çıkarılsa cümlenin anlamı ve öge sayısı bozulmaz.",
        "Bu yüzden öge bulurken virgülle ayrılan açıklama/ara sözler önce ELENMELİ, sonra kalan asıl cümle üzerinde öge aranmalıdır.",
      ],
      diagram: AsideNotElementTrapDiagram(),
      diagramCaption: "\"yani en yakın arkadaşım\" ara sözdür, öge değildir — asıl öge yapısı \"Ali geldi\"dir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Virgüller arasındaki her ifade de cümlenin bir ögesidir, çünkü cümlenin içinde yer alır.\"",
        whyWrong: "Virgülle ayrılan ara söz/açıklamalar cümlenin ASIL yapısına değil, bir ögeyi açıklamaya hizmet eder; cümle dışı unsur sayılır ve öge olarak sayılmaz. Öge yapısı ara söz çıkarılınca da aynı kalır.",
      },
      example: {
        prompt: "\"Kitap, yani en sevdiğim roman, rafta duruyor.\" cümlesinde asıl özne hangisidir?",
        solutionLines: ["Ara söz çıkarılınca cümle \"Kitap rafta duruyor\" olur."],
        answer: "\"Kitap\" — gerçek özne (ara söz öge değildir).",
      },
      miniConclusion: "Ara sözler cümle dışı unsurdur, öge sayılmaz. Şimdi tüm öge kavramlarını bir cümlede birlikte test edelim.",
      miniChallenge: {
        question: "\"Öğretmenimiz, yani en sevdiğimiz hoca, geldi.\" cümlesinde kaç öge vardır (ara söz hariç)?",
        answer: "İki: özne (öğretmenimiz) ve yüklem (geldi).",
      },
    },
    {
      step: 10,
      title: "Genel Öge Analizi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Öğrenciler dün okula kitaplarını hızlıca götürdü.\" cümlesindeki tüm ögeleri sırayla bulabilir misin?",
      rule: "Bir cümlede tüm öge türleri BİR ARADA test edilebilir; yöntem her zaman aynıdır: önce yüklem bulunur, sonra yükleme sırasıyla \"kim/ne, neyi/ne, kime/nerede/nereden, nasıl/ne zaman\" soruları sorulur.",
      why: [
        "\"Götürdü\" yargıyı bildiren tek sözcüktür — bu YÜKLEMDİR.",
        "\"Kim götürdü?\" → \"öğrenciler\" (ÖZNE); \"neyi götürdü?\" → \"kitaplarını\" (belirtili NESNE, -i eki almış).",
        "\"Nereye götürdü?\" → \"okula\" (DOLAYLI TÜMLEÇ, -e eki); \"ne zaman?\" → \"dün\", \"nasıl?\" → \"hızlıca\" (ikisi de ZARF TÜMLECİ).",
      ],
      diagram: FinalSentenceElementsWorkedDiagram(),
      diagramCaption: "götürdü (yüklem) + öğrenciler (özne) + kitaplarını (nesne) + okula (dolaylı t.) + dün/hızlıca (zarf t.).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Çocuk parkta arkadaşıyla neşeyle oynadı.\" cümlesinde \"arkadaşıyla\" hangi ögedir?",
        solutionLines: ["Edatla (ile) kurulmuş, \"kiminle?\" sorusuna cevap veriyor."],
        answer: "Edat tümleci.",
      },
      miniConclusion: "Cümlenin Ögeleri konusunu tamamladın! Yüklemden başlayan sıralı yöntemden özne türlerine, nesne-özne soru ayrımından dolaylı-zarf tümleci farkına ve ara söz tuzağına kadar tüm zinciri kurdun — her adımda aynı yöntem geçerliydi: önce yüklemi bul, sonra sırayla sor.",
      miniChallenge: {
        question: "\"Küçük kardeşim bahçede topla neşeyle oynuyor.\" cümlesinde yüklem hangisidir?",
        answer: "\"Oynuyor\" — yargıyı bildiren temel öge.",
      },
    },
  ],
  finalSummary: [
    "Öge bulmaya her zaman yüklemden başlanır; sıra zorunludur (yüklem → özne → nesne → dolaylı tümleç → zarf tümleci).",
    "Özne gerçek (Ali geldi), sözde (Cam kırıldı — yalnız edilgen çatıda) veya gizli (Geldik → biz) olabilir.",
    "Nesne belirtili (-i eki, kitabı, \"neyi?\") veya belirtisiz (eksiz, kitap, \"ne?\") olabilir; yalnız geçişli fiillerde bulunur.",
    "\"Ne\" sorusu hem özneye hem nesneye gidebilir; ayrımı fiilin geçişli/geçişsiz olması belirler.",
    "Dolaylı tümleç -e/-de/-den ekiyle yer/kişi bildirir (kime/nerede/nereden); ama bu ek sebep bildiriyorsa (niçin?) zarf tümlecidir.",
    "Edat tümleci edatla kurulur (kalemle); bir tamlama birden çok sözcükten oluşsa da tek öge sayılır, bölünmez.",
    "Vurgulanan öge yükleme en yakın ögedir; virgülle ayrılan ara söz/açıklama öge sayılmaz.",
  ],
};
