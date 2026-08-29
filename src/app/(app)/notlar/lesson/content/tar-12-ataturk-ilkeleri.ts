import {
  CaliphateAbolitionPrincipleDiscoveryDiagram,
  CumhuriyetcilikMilliyetcilikDiagram,
  DevletcilikDiagram,
  DevletcilikVsHalkcilikTrapDiagram,
  FinalPrincipleMatchingWorkedDiagram,
  HalkcilikDiagram,
  HalkcilikVsMilliyetcilikTrapDiagram,
  InkilapcilikDiagram,
  LaiklikDiagram,
  PrinciplesMasterMapDiagram,
  SixPrinciplesOverviewDiagram,
  TemelVsButunleyiciTrapDiagram,
} from "../diagrams/ataturk-ilkeleri-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-12-ataturk-ilkeleri.md'den elle türetildi (bilgi kaybı yok).
 * 2 alt konu (Temel İlkeler, Bütünleyici İlkeler) 11 bölümle işlendi.
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → rule-first(5) → misconception(6) → discovery(7) →
 * rule-first(8) → rule-first(9) → misconception(10) →
 * worked-question(11) — art arda en fazla 2 aynı pattern (1,2 / 4,5 /
 * 8,9).
 */
export const tar12AtaturkIlkeleriLesson: LessonContent = {
  hero: {
    title: "Atatürk İlkeleri ve Atatürkçülük",
    oneLiner:
      "Bu konu ezber değil eşleştirmedir — her inkılap belirli bir ilkenin somut yansımasıdır ve bir ilke bir başkasının yerine geçemez.",
    importance: "Yüksek",
  },
  overviewDiagram: PrinciplesMasterMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Altı Temel İlke: Genel Bakış",
      pattern: "rule-first",
      rule: "Atatürk'ün ALTI TEMEL İLKESİ (6 ok) şunlardır: Cumhuriyetçilik, Milliyetçilik, Halkçılık, Devletçilik, Laiklik ve İnkılapçılık. Bu ilkeler CUMHURİYET HALK PARTİSİ'nin simgesidir ve 1937'DE ANAYASAYA girmiştir.",
      why: [
        "Bu altı ilke tüm inkılapların ortak felsefesini özetler.",
        "İlkeler önce uygulandı, 1937'de sonradan anayasaya girdi.",
      ],
      diagram: SixPrinciplesOverviewDiagram(),
      diagramCaption: "Altı temel ilke (6 ok): Cumhuriyetçilik, Milliyetçilik, Halkçılık, Devletçilik, Laiklik, İnkılapçılık — 1937'de anayasaya girdi.",
      badges: ["temel-kural"],
      example: {
        prompt: "Atatürk'ün altı temel ilkesi (6 ok) hangileridir?",
        solutionLines: ["Bu ilkeler CHP'nin simgesidir."],
        answer: "Cumhuriyetçilik, Milliyetçilik, Halkçılık, Devletçilik, Laiklik, İnkılapçılık.",
      },
      miniConclusion: "Altı ilke 1937'de anayasaya girdi. Şimdi bu ilkelerden ilk ikisine, Cumhuriyetçilik ve Milliyetçilik'e bakalım.",
      miniChallenge: {
        question: "Atatürk ilkeleri hangi yılda anayasaya girmiştir?",
        answer: "1937.",
      },
    },
    {
      step: 2,
      title: "Cumhuriyetçilik ve Milliyetçilik",
      pattern: "rule-first",
      bridge: "Yeni devletin yönetim biçimi ve toplumsal birlik anlayışı hangi ilkelere dayanır?",
      rule: "CUMHURİYETÇİLİK, egemenliğin MİLLETE ait olmasını ve cumhuriyet yönetimini esas alır (cumhuriyetin ilanı, TBMM buna dayanır). MİLLİYETÇİLİK ise IRK değil ORTAK VATAN-KÜLTÜR-DİL temelinde ulus birliğini savunur (TDK, TTK, Misak-ı Millî buna dayanır).",
      why: [
        "Cumhuriyetçilik yetkiyi hanedandan alıp millete verir; TBMM bunun ifadesidir.",
        "Milliyetçilik ırkçı değil, ortak vatan-kültür birliğine dayanır.",
      ],
      diagram: CumhuriyetcilikMilliyetcilikDiagram(),
      diagramCaption: "Cumhuriyetçilik (egemenlik millette) ve Milliyetçilik (ortak vatan-kültür-dil birliği).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Egemenliğin millete ait olmasını ve cumhuriyet yönetimini esas alan ilke hangisidir?",
        solutionLines: ["Bu ilke TBMM'nin kuruluşuyla ilişkilidir."],
        answer: "Cumhuriyetçilik.",
      },
      miniConclusion: "Cumhuriyetçilik yönetim biçimi, Milliyetçilik ulus birliğidir. Şimdi Milliyetçiliğin Halkçılık ile nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Türk Dil Kurumu ve Türk Tarih Kurumu hangi ilkeyle ilişkilendirilir?",
        answer: "Milliyetçilik.",
      },
    },
    {
      step: 3,
      title: "Halkçılık vs Milliyetçilik",
      pattern: "misconception",
      bridge: "İkisi de \"halk/millet\" kelimesini çağrıştırıyor — aynı şeyi mi ifade ediyorlar?",
      rule: "HALKÇILIK, toplumun İÇİNDE sınıf ve ayrıcalık farkını reddeden bir EŞİTLİK ilkesidir. MİLLİYETÇİLİK ise topluma DIŞARIDAN (diğer uluslara karşı) bakan bir ORTAK KİMLİK/BİRLİK ilkesidir.",
      why: [
        "Halkçılık toplum içinde ayrıcalık olmamasını savunur.",
        "Milliyetçilik ulusun dışa karşı kendine özgü kimliğini savunur.",
      ],
      diagram: HalkcilikVsMilliyetcilikTrapDiagram(),
      diagramCaption: "Halkçılık (iç eşitlik, sınıfsızlık) vs Milliyetçilik (ulus birliği, dışa karşı kimlik).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Halkçılık ve Milliyetçilik aynı ilkedir; ikisi de milletin birlik ve beraberliğini ifade eder.\"",
        whyWrong: "Halkçılık toplum İÇİNDEKİ bireyler arası eşitliği (sınıfsızlık) savunur. Milliyetçilik ise ulusun DIŞA karşı ortak kimliğini ve bağımsızlığını savunur. Biri iç eşitlik, diğeri dış birlik eksenlidir; farklı ilkelerdir.",
      },
      example: {
        prompt: "Medeni Kanun ve kadın hakları en çok hangi ilkeyle ilişkilidir?",
        solutionLines: ["Bu inkılaplar bireyler arası eşitliği hedefler."],
        answer: "Halkçılık (ve laiklik).",
      },
      miniConclusion: "Halkçılık iç eşitlik, Milliyetçilik dış birliktir. Şimdi Halkçılığın dayandığı inkılaplara yakından bakalım.",
      miniChallenge: {
        question: "Halkçılık ilkesinin özü nedir?",
        answer: "Halkın eşitliği; sınıf ve ayrıcalığın reddi.",
      },
    },
    {
      step: 4,
      title: "Halkçılık: Eşitlik ve Sınıfsızlık",
      pattern: "rule-first",
      bridge: "Toplumdaki eşitlik ilkesi hangi somut inkılaplarla hayata geçirildi?",
      rule: "HALKÇILIK, halkın eşitliğini ve sınıf/ayrıcalık reddini savunur; herkesin yönetime katılabilmesini esas alır. MEDENİ KANUN, kadın hakları, AŞARIN KALDIRILMASI ve Soyadı Kanunu bu ilkeye dayanır.",
      why: [
        "Medeni Kanun'daki kadın-erkek eşitliği halkçılığın en somut yansımasıdır.",
        "Soyadı Kanunu unvan/lakapları kaldırıp herkesi eşitledi.",
      ],
      diagram: HalkcilikDiagram(),
      diagramCaption: "Halkçılık: Medeni Kanun, kadın hakları, aşarın kaldırılması, Soyadı Kanunu.",
      badges: ["temel-kural"],
      example: {
        prompt: "Aşar vergisinin kaldırılması hangi ilkeyle ilişkilidir?",
        solutionLines: ["Bu, köylü üzerindeki ağır bir yükü kaldıran bir eşitlik adımıdır."],
        answer: "Halkçılık.",
      },
      miniConclusion: "Halkçılık toplumsal eşitliği hedefler. Şimdi ekonomideki devlet rolünü tanımlayan Devletçilik ilkesine bakalım.",
      miniChallenge: {
        question: "Lakap ve unvanların kaldırılması hangi ilkeyle ilişkilidir?",
        answer: "Halkçılık.",
      },
    },
    {
      step: 5,
      title: "Devletçilik: Ekonomide Devletin Öncü Rolü",
      pattern: "rule-first",
      bridge: "Genç Cumhuriyet'in sınırlı özel sermayesi karşısında ekonomiyi kim yönlendirdi?",
      rule: "DEVLETÇİLİK, özellikle ÖZEL SERMAYENİN YETERSİZ kaldığı alanlarda devletin ekonomide ÖNCÜ ve DÜZENLEYİCİ rol üstlenmesidir. BEŞ YILLIK SANAYİ PLANI, KİT'ler (Kamu İktisadi Teşekkülleri) ve devlet bankaları bu ilkeye dayanır.",
      why: [
        "Özel sermaye yetersizdi, büyük yatırımları devlet üstlendi.",
        "KİT'ler devletin doğrudan üretici olmasını sağladı.",
      ],
      diagram: DevletcilikDiagram(),
      diagramCaption: "Devletçilik: Beş Yıllık Sanayi Planı, KİT'ler, devlet bankaları — özel sermaye yetersiz kaldığında.",
      example: {
        prompt: "Ekonomide devletin öncü ve düzenleyici rolünü savunan ilke hangisidir?",
        solutionLines: ["Bu ilke Beş Yıllık Sanayi Planı ile somutlaşır."],
        answer: "Devletçilik.",
      },
      miniConclusion: "Devletçilik ekonomik bir ilkedir. Şimdi bu ilkenin Halkçılık ile nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "KİT nedir?",
        answer: "Kamu İktisadi Teşekkülü — devletin sahibi olduğu üretim/işletme kuruluşu.",
      },
    },
    {
      step: 6,
      title: "Devletçilik vs Halkçılık",
      pattern: "misconception",
      bridge: "İkisi de toplumu ilgilendiriyor — aynı alanda mı etki ediyorlar?",
      rule: "DEVLETÇİLİK, EKONOMİK alanda devletin rolünü tanımlar (üretim, yatırım, planlama). HALKÇILIK ise TOPLUMSAL alanda bireyler arası eşitliği tanımlar (sınıfsızlık, ayrıcalık reddi).",
      why: [
        "Devletçilik \"kim üretiyor?\" sorusuna cevap verir: devlet.",
        "Halkçılık \"ayrıcalık var mı?\" sorusuna cevap verir: hayır.",
      ],
      diagram: DevletcilikVsHalkcilikTrapDiagram(),
      diagramCaption: "Devletçilik (ekonomik alan, devletin rolü) vs Halkçılık (toplumsal alan, bireyler arası eşitlik).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Devletçilik de Halkçılık gibi doğrudan bireyler arası eşitliği hedefleyen bir ilkedir.\"",
        whyWrong: "Devletçilik EKONOMİK bir ilkedir; devletin üretim ve yatırımdaki rolünü tanımlar (Beş Yıllık Plan, KİT). Halkçılık ise TOPLUMSAL bir ilkedir; bireyler arası eşitliği ve sınıfsızlığı tanımlar (Medeni Kanun, kadın hakları). Farklı alanlara aittirler.",
      },
      example: {
        prompt: "Beş Yıllık Sanayi Planı hangi ilkeyle ilişkilidir?",
        solutionLines: ["Bu plan devletin ekonomideki rolünü gösterir."],
        answer: "Devletçilik.",
      },
      miniConclusion: "Devletçilik ekonomik, Halkçılık toplumsaldır. Şimdi bir inkılabın ilkeyle ilişkisini keşfedelim: halifeliğin kaldırılması.",
      miniChallenge: {
        question: "Devletçilik ilkesinin temel alanı nedir?",
        answer: "Ekonomi (devletin üretim/yatırımdaki öncü rolü).",
      },
    },
    {
      step: 7,
      title: "Keşif: Halifeliğin Kaldırılması Hangi İlkeyle İlişkili?",
      pattern: "discovery",
      bridge: "Halifelik bir yönetim makamı mıydı, yoksa dinî bir makam mı?",
      rule: "Halifeliğin kaldırılması, bir YÖNETİM BİÇİMİ değişikliği değil, DİN İLE DEVLETİN AYRILMASIDIR. Bu yüzden Cumhuriyetçilik değil, LAİKLİK ilkesiyle ilişkilidir.",
      why: [
        "Halifelik dinî bir makamdı; siyasi yetki zaten 1922'de bitmişti.",
        "1924'teki kaldırılma din-devlet ayrımını gösterir.",
      ],
      diagram: CaliphateAbolitionPrincipleDiscoveryDiagram(),
      diagramCaption: "Halifeliğin kaldırılması: dinî liderlik makamı → Laiklik ilkesiyle ilişkili, Cumhuriyetçilik değil.",
      example: {
        prompt: "Halifeliğin kaldırılması hangi ilkeyle ilişkilidir?",
        solutionLines: ["Bu adım din-devlet ilişkisini düzenler, yönetim biçimini değil."],
        answer: "Laiklik.",
      },
      miniConclusion: "Halifeliğin kaldırılması Laiklik ilkesine aittir. Şimdi bu ilkenin diğer dayanaklarına bakalım.",
      miniChallenge: {
        question: "Cumhuriyetin ilanı hangi ilkeyle, halifeliğin kaldırılması hangi ilkeyle ilişkilidir?",
        answer: "Cumhuriyetin ilanı Cumhuriyetçilik, halifeliğin kaldırılması Laiklik ile ilişkilidir.",
      },
    },
    {
      step: 8,
      title: "Laiklik: Din-Devlet Ayrımı",
      pattern: "rule-first",
      bridge: "Laiklik ilkesinin tam kapsamı nedir, hangi inkılaplara dayanır?",
      rule: "LAİKLİK, din ve devlet işlerinin AYRILMASINI, din-vicdan özgürlüğünü ve AKIL-BİLİM esasını savunur. Halifeliğin kaldırılması, Tevhid-i Tedrisat, Medeni Kanun, tekke-zaviyelerin kapatılması ve 1928'de \"devletin dini İslam'dır\" ibaresinin anayasadan çıkarılması bu ilkeye dayanır.",
      why: [
        "Tevhid-i Tedrisat eğitimi devletin tekeline vererek laikleştirdi.",
        "1928'de \"devletin dini İslam'dır\" ibaresi anayasadan çıkarıldı.",
      ],
      diagram: LaiklikDiagram(),
      diagramCaption: "Laiklik: halifelik kaldırma, Tevhid-i Tedrisat, Medeni Kanun, tekke-zaviye kapatma, 1928 anayasa değişikliği.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Din ve devlet işlerinin ayrılmasını esas alan ilke hangisidir?",
        solutionLines: ["Bu ilke akıl ve bilimi de esas alır."],
        answer: "Laiklik.",
      },
      miniConclusion: "Laiklik pek çok inkılabın ortak paydasıdır. Şimdi tüm inkılapların sürekliliğini sağlayan ilkeye, İnkılapçılığa bakalım.",
      miniChallenge: {
        question: "Halifeliğin kaldırılması ve Tevhid-i Tedrisat hangi ilkeyle ilişkilidir?",
        answer: "Laiklik.",
      },
    },
    {
      step: 9,
      title: "İnkılapçılık: Sürekli Yenilenme",
      pattern: "rule-first",
      bridge: "Yapılan tüm bu inkılapların kalıcı olmasını hangi ilke güvence altına alır?",
      rule: "İNKILAPÇILIK (Devrimcilik), çağın gereklerine göre SÜREKLİ YENİLENMEYİ, atılan adımların KORUNMASINI ve GELİŞTİRİLMESİNİ ifade eder. Tek bir inkılaba değil, TÜM inkılapların sürekliliğine bağlıdır.",
      why: [
        "İnkılapçılık değişikliklerin geri dönüştürülmemesini savunur.",
        "Diğer beş ilkeden farklı olarak tek bir alana değil, bütüne odaklanır.",
      ],
      diagram: InkilapcilikDiagram(),
      diagramCaption: "İnkılapçılık: sürekli yenilenme, tüm inkılapların korunması ve geliştirilmesi.",
      example: {
        prompt: "Atatürk inkılaplarının korunmasını ve sürekli yenilenmeyi ifade eden ilke hangisidir?",
        solutionLines: ["Bu ilke tek bir inkılaba değil, tüm sürece bağlıdır."],
        answer: "İnkılapçılık (Devrimcilik).",
      },
      miniConclusion: "İnkılapçılık tüm inkılapların sürekliliğini kapsar. Şimdi temel ilkelerle bütünleyici ilkelerin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "İnkılapçılık ilkesi tek bir inkılaba mı yoksa tüm inkılaplara mı bağlıdır?",
        answer: "Tüm inkılaplara (sürekliliklerine).",
      },
    },
    {
      step: 10,
      title: "Temel İlke vs Bütünleyici İlke",
      pattern: "misconception",
      bridge: "\"Yurtta sulh cihanda sulh\" de bir Atatürk ilkesi değil mi — 6 ok'tan biri mi?",
      rule: "6 ok (Cumhuriyetçilik...İnkılapçılık) TEMEL ilkelerdir ve 1937'de ANAYASAYA girmiştir. Millî egemenlik, millî bağımsızlık, \"Yurtta sulh cihanda sulh\", çağdaşlaşma gibi ilkeler ise BÜTÜNLEYİCİ ilkelerdir; temel ilkeleri DESTEKLER ama anayasadaki 6 ok'a dahil DEĞİLDİR.",
      why: [
        "Temel ilkeler anayasal statüye sahiptir, 6 ok ile simgelenir.",
        "Bütünleyici ilkeler bu altısını açıklayan yardımcı kavramlardır.",
      ],
      diagram: TemelVsButunleyiciTrapDiagram(),
      diagramCaption: "Temel ilke (6 ok, anayasada) vs bütünleyici ilke (millî egemenlik, barışçılık — temeli destekler).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Yurtta sulh cihanda sulh de Atatürk'ün altı temel ilkesinden (6 ok) biridir.\"",
        whyWrong: "\"Yurtta sulh cihanda sulh\" bir BÜTÜNLEYİCİ ilkedir (barışçılık); altı temel ilkeye (6 ok: Cumhuriyetçilik, Milliyetçilik, Halkçılık, Devletçilik, Laiklik, İnkılapçılık) DAHİL DEĞİLDİR. Bütünleyici ilkeler temel ilkeleri destekler ama anayasadaki 6 ok'un bir parçası değildir.",
      },
      example: {
        prompt: "\"Yurtta sulh cihanda sulh\" hangi ilke kapsamında değerlendirilir?",
        solutionLines: ["Bu ilke anayasadaki 6 ok'un bir parçası değildir."],
        answer: "Bütünleyici bir ilke olan barışçılık (millî dış politika ilkesi).",
      },
      miniConclusion: "6 ok temel, millî egemenlik/barışçılık gibi kavramlar bütünleyicidir. Şimdi tüm inkılap-ilke eşleştirmelerini bir arada test edelim.",
      miniChallenge: {
        question: "Millî egemenlik hangi temel ilkeyi bütünler?",
        answer: "Cumhuriyetçiliği.",
      },
    },
    {
      step: 11,
      title: "Genel İnkılap-İlke Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Aşağıdaki inkılapları hangi ilkelerle eşleştirebilirsin?",
      rule: "Her inkılap BİR VEYA BİRDEN FAZLA ilkenin somut yansımasıdır; soru \"en çok/öncelikle hangisi\" derse BASKIN ilke seçilmelidir.",
      why: [
        "Halifelik kaldırma → Laiklik; TDK/TTK → Milliyetçilik (tek ilke).",
        "Medeni Kanun hem Halkçılık hem Laiklik ile ilişkilidir.",
      ],
      diagram: FinalPrincipleMatchingWorkedDiagram(),
      diagramCaption: "Halifelik kaldırma→Laiklik, TDK/TTK→Milliyetçilik, Medeni Kanun→Halkçılık(+Laiklik), Beş Yıllık Plan→Devletçilik.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Kadın hakları ve toplumsal eşitliğe yönelik inkılaplar en çok hangi ilkeyle ilişkilidir?",
        solutionLines: ["Bu inkılaplar hem bireyler arası eşitliği hem laik hukuku ilgilendirir."],
        answer: "Halkçılık (ve laiklik).",
      },
      miniConclusion: "Atatürk İlkeleri ve Atatürkçülük konusunu tamamladın! Altı temel ilkeden bütünleyici ilkelere, halifeliğin kaldırılmasından Medeni Kanun'a kadar tüm inkılap-ilke eşleştirmelerini kurdun — her inkılabın belirli bir ilkenin (bazen birden fazlasının) somut yansıması olduğunu gördün.",
      miniChallenge: {
        question: "Altı ok hangi partinin simgesidir?",
        answer: "Cumhuriyet Halk Partisi'nin (CHP).",
      },
    },
  ],
  finalSummary: [
    "Altı temel ilke (6 ok): Cumhuriyetçilik, Milliyetçilik, Halkçılık, Devletçilik, Laiklik, İnkılapçılık — CHP'nin simgesi, 1937'de anayasaya girdi.",
    "Cumhuriyetçilik (egemenlik millette, TBMM) ve Milliyetçilik (ortak vatan-kültür-dil, TDK/TTK/Misak-ı Millî) farklı eksenlere aittir.",
    "Halkçılık (iç eşitlik: Medeni Kanun, kadın hakları, aşar kaldırma) ile Milliyetçilik (dış birlik) ve Devletçilik (ekonomik: Beş Yıllık Plan, KİT) birbirinden ayrı ilkelerdir.",
    "Halifeliğin kaldırılması Cumhuriyetçilik değil LAİKLİK ilkesiyle ilişkilidir (halifelik dinî bir makamdır, yönetim biçimi değil).",
    "Laiklik: halifelik kaldırma, Tevhid-i Tedrisat, Medeni Kanun, tekke-zaviye kapatma, 1928 anayasa değişikliği. İnkılapçılık ise tek bir inkılaba değil, tüm inkılapların sürekliliğine bağlıdır.",
    "Temel ilkeler (6 ok, anayasada) ile bütünleyici ilkeler (millî egemenlik, yurtta sulh cihanda sulh gibi, temeli destekler) farklı kategorilerdir.",
  ],
};
