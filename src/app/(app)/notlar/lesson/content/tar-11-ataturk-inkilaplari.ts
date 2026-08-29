import {
  CaliphateAbolitionDiagram,
  EducationCultureDiagram,
  FinalReformsTimelineWorkedDiagram,
  FirstTwoStepsDiagram,
  InkilaplarMasterTimelineDiagram,
  MedeniKanunDiagram,
  MultiPartyAttemptsDiscoveryDiagram,
  SocialReformsDiagram,
  SultanateVsCaliphateTrapDiagram,
  TevhidiTedrisatVsHarfTrapDiagram,
  TTKandTDKDiagram,
  TTKvsTDKTrapDiagram,
  WomensRightsDiscoveryDiagram,
} from "../diagrams/ataturk-inkilaplari-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-11-ataturk-inkilaplari.md'den elle türetildi (bilgi kaybı yok).
 * 4 alt konu (Siyasi, Hukuk, Eğitim-Kültür, Toplumsal-Ekonomik) 12
 * bölümle işlendi. Pattern sırası: rule-first(1) → rule-first(2) →
 * misconception(3) → discovery(4) → rule-first(5) → rule-first(6) →
 * misconception(7) → rule-first(8) → misconception(9) → rule-first(10)
 * → discovery(11) → worked-question(12) — art arda en fazla 2 aynı
 * pattern (1,2 ve 5,6).
 */
export const tar11AtaturkInkilaplariLesson: LessonContent = {
  hero: {
    title: "Atatürk İnkılapları",
    oneLiner:
      "Her inkılap belirli bir tarihe VE belirli bir alana aittir — siyasi, hukuki, eğitimsel ya da toplumsal; birini diğerinin yerine koymak en sık yapılan hatadır.",
    importance: "Yüksek",
  },
  overviewDiagram: InkilaplarMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Siyasi İnkılapların İlk İki Adımı",
      pattern: "rule-first",
      rule: "1 Kasım 1922'de SALTANAT KALDIRILMIŞ, saltanat ile halifelik birbirinden ayrılarak ulusal egemenlik güçlenmiştir. 29 Ekim 1923'te ise CUMHURİYET İLAN EDİLMİŞ; Mustafa Kemal ilk cumhurbaşkanı, İsmet İnönü ilk başbakan olmuştur.",
      why: [
        "Saltanatın kaldırılması yönetimin millete ait olacağının ilk adımıdır.",
        "Ankara'nın başkent oluşu (13 Ekim 1923) Cumhuriyet'ten hemen önce geldi.",
      ],
      diagram: FirstTwoStepsDiagram(),
      diagramCaption: "Saltanatın kaldırılması (1 Kasım 1922) → Cumhuriyetin ilanı (29 Ekim 1923, M. Kemal ilk cumhurbaşkanı).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Cumhuriyet hangi tarihte ilan edilmiştir ve ilk cumhurbaşkanı kimdir?",
        solutionLines: ["Bu tarih saltanatın kaldırılmasından yaklaşık bir yıl sonradır."],
        answer: "29 Ekim 1923; Mustafa Kemal.",
      },
      miniConclusion: "Saltanat 1922'de, Cumhuriyet 1923'te geldi. Şimdi siyasi inkılapların üçüncü ve en köklü adımına, halifeliğin kaldırılmasına bakalım.",
      miniChallenge: {
        question: "Saltanat hangi tarihte kaldırılmıştır?",
        answer: "1 Kasım 1922.",
      },
    },
    {
      step: 2,
      title: "Halifeliğin Kaldırılması",
      pattern: "rule-first",
      bridge: "Cumhuriyet ilan edildikten sonra, dinî liderlik makamına ne oldu?",
      rule: "3 Mart 1924'te HALİFELİK KALDIRILMIŞTIR; bu, LAİKLİĞE geçişin en önemli adımlarından biridir. AYNI GÜN Tevhid-i Tedrisat Kanunu kabul edilmiş ve Şer'iye-Evkaf Vekâleti kaldırılmıştır.",
      why: [
        "Halifelik sürdükçe laik bir devlet düzeni tam kurulamazdı.",
        "Üç karar (halifelik, öğretim birliği, Şer'iye) aynı gün alındı.",
      ],
      diagram: CaliphateAbolitionDiagram(),
      diagramCaption: "Halifeliğin kaldırılması (3 Mart 1924) — aynı gün Tevhid-i Tedrisat ve Şer'iye Vekâleti'nin kaldırılması.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Halifelik hangi tarihte kaldırılmıştır ve önemi nedir?",
        solutionLines: ["Bu tarihte aynı zamanda öğretim birliği de sağlanmıştır."],
        answer: "3 Mart 1924; laikliğe geçişin en önemli adımlarından biridir.",
      },
      miniConclusion: "Halifelik, Tevhid-i Tedrisat ile aynı gün kaldırıldı. Şimdi saltanat ve halifeliğin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Öğretim birliğini sağlayan kanun hangisidir ve hangi tarihte kabul edilmiştir?",
        answer: "Tevhid-i Tedrisat Kanunu; 3 Mart 1924.",
      },
    },
    {
      step: 3,
      title: "Saltanat vs Halifelik",
      pattern: "misconception",
      bridge: "İkisi de padişahlık düzeniyle ilgili kavramlar — aynı tarihte mi kaldırıldı?",
      rule: "SALTANAT (siyasi yönetim yetkisi) 1 KASIM 1922'de kaldırılmıştır. HALİFELİK (dinî liderlik) ise bundan yaklaşık 16 ay SONRA, 3 MART 1924'te kaldırılmıştır. İki AYRI olay, iki AYRI yıl.",
      why: [
        "Saltanat kalkınca siyasi yetki bitti, halifelik bir süre kaldı.",
        "Önce siyasi otorite, sonra laik düzen kuruldu.",
      ],
      diagram: SultanateVsCaliphateTrapDiagram(),
      diagramCaption: "Saltanat (1922, siyasi yetki) vs Halifelik (1924, dinî liderlik) — 16 ay arayla, iki ayrı olay.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Saltanat ve halifelik aynı tarihte, tek bir kararla birlikte kaldırılmıştır.\"",
        whyWrong: "Saltanat 1 KASIM 1922'de kaldırılmıştır; halifelik ise bundan yaklaşık 16 ay sonra, 3 MART 1924'te kaldırılmıştır. İkisi ayrı tarihlerde alınan, farklı kapsamlı (siyasi/dinî) iki ayrı karardır.",
      },
      example: {
        prompt: "Saltanatın kaldırılması ile halifeliğin kaldırılması arasında hangisi önce gerçekleşmiştir?",
        solutionLines: ["Aralarında yaklaşık 16 ay vardır."],
        answer: "Saltanatın kaldırılması (1922) önce, halifeliğin kaldırılması (1924) sonra gerçekleşmiştir.",
      },
      miniConclusion: "Saltanat önce, halifelik sonra kaldırıldı. Şimdi bu dönemde denenen ama başarısız olan çok partili hayat girişimlerini keşfedelim.",
      miniChallenge: {
        question: "Saltanatın ve halifeliğin kaldırılması arasında yaklaşık kaç ay vardır?",
        answer: "Yaklaşık 16 ay.",
      },
    },
    {
      step: 4,
      title: "Keşif: Çok Partili Denemeler Neden Başarısız Oldu?",
      pattern: "discovery",
      bridge: "Yeni Cumhuriyet, muhalefet partilerine izin verdiğinde ne oldu?",
      rule: "TERAKKİPERVER CUMHURİYET FIRKASI (1924), ilk muhalefet partisi olarak kurulmuş ama ŞEYH SAİT İSYANI sonrası KAPATILMIŞTIR. SERBEST CUMHURİYET FIRKASI (1930) ise ikinci deneme olmuş, o da KISA SÜRDE kapanmıştır.",
      why: [
        "Terakkiperver, Şeyh Sait İsyanı ile ilişkilendirilip kapatıldı.",
        "Serbest Fırka rejim karşıtı odak olma riskiyle kendini feshetti.",
      ],
      diagram: MultiPartyAttemptsDiscoveryDiagram(),
      diagramCaption: "Terakkiperver (1924, Şeyh Sait İsyanı sonrası kapandı) → Serbest Cumhuriyet Fırkası (1930, kısa sürede kapandı).",
      example: {
        prompt: "İlk muhalefet partisi olan Terakkiperver Cumhuriyet Fırkası hangi olay sonrası kapatılmıştır?",
        solutionLines: ["Bu olay bir isyandır."],
        answer: "Şeyh Sait İsyanı.",
      },
      miniConclusion: "İki çok partili deneme de kısa sürede sona erdi. Şimdi hukuk alanındaki en köklü değişime, Medeni Kanun'a bakalım.",
      miniChallenge: {
        question: "Serbest Cumhuriyet Fırkası hangi yılda kurulmuştur?",
        answer: "1930.",
      },
    },
    {
      step: 5,
      title: "Hukuk İnkılapları: Türk Medeni Kanunu",
      pattern: "rule-first",
      bridge: "Laik bir devlette, aile ve miras hukuku artık hangi kaynaktan gelecekti?",
      rule: "1926'da kabul edilen TÜRK MEDENİ KANUNU, İSVİÇRE'DEN uyarlanmıştır; KADIN-ERKEK EŞİTLİĞİNİ, tek eşliliği, resmî nikâhı ve miras/boşanma/tanıklıkta eşitliği getirerek LAİK HUKUK düzenini kurmuştur.",
      why: [
        "Dinî hukuk yerine laik bir kanunun benimsenmesi köklü bir kırılmadır.",
        "Kadın-erkek eşitliği ileride siyasi hakların hukuki temelidir.",
      ],
      diagram: MedeniKanunDiagram(),
      diagramCaption: "Türk Medeni Kanunu (1926, İsviçre): kadın-erkek eşitliği, tek eşlilik, resmî nikâh, laik hukuk.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türk Medeni Kanunu hangi yılda, hangi ülkeden uyarlanarak kabul edilmiştir?",
        solutionLines: ["Bu kanun laik hukukun temelini oluşturur."],
        answer: "1926; İsviçre'den.",
      },
      miniConclusion: "Medeni Kanun kadın-erkek eşitliğinin hukuki temelini attı. Şimdi eğitim ve kültür alanındaki köklü değişimlere bakalım.",
      miniChallenge: {
        question: "Medeni Kanun'un kadın hakları açısından getirdiği temel yenilik nedir?",
        answer: "Kadın-erkek eşitliği (evlilik, boşanma, miras, tanıklıkta).",
      },
    },
    {
      step: 6,
      title: "Eğitim-Kültür İnkılapları: Tevhid-i Tedrisat ve Harf İnkılabı",
      pattern: "rule-first",
      bridge: "Öğretim birliği sağlandıktan sonra, halkın okuma-yazması nasıl kolaylaştırıldı?",
      rule: "Tevhid-i Tedrisat Kanunu (1924) ÖĞRETİM BİRLİĞİNİ sağlamış, tüm okulları Millî Eğitim'e bağlamıştır. Harf İnkılabı (1 Kasım 1928) ile ise LATİN ESASLI yeni Türk alfabesine geçilmiş; Millet Mektepleri ile okuma-yazma seferberliği başlatılmıştır.",
      why: [
        "Öğretim birliği farklı okulları tek çatı altında birleştirdi.",
        "Latin alfabesi okuryazarlığı kolaylaştırmayı hedefledi.",
      ],
      diagram: EducationCultureDiagram(),
      diagramCaption: "Tevhid-i Tedrisat (1924, öğretim birliği) → Harf İnkılabı (1928, Latin alfabesi, Millet Mektepleri).",
      example: {
        prompt: "Harf İnkılabı hangi tarihte yapılmıştır?",
        solutionLines: ["Bu inkılapla Latin esaslı alfabeye geçilmiştir."],
        answer: "1 Kasım 1928 (Latin esaslı yeni Türk alfabesi).",
      },
      miniConclusion: "Tevhid-i Tedrisat birlik, Harf İnkılabı yeni alfabedir. Şimdi bu iki eğitim inkılabının nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Latin esaslı yeni Türk alfabesine geçişi halka öğreten kurum/kampanya nedir?",
        answer: "Millet Mektepleri.",
      },
    },
    {
      step: 7,
      title: "Tevhid-i Tedrisat vs Harf İnkılabı",
      pattern: "misconception",
      bridge: "İkisi de eğitimle ilgili — aynı konuyu mu düzenliyorlar?",
      rule: "Tevhid-i Tedrisat (1924) okulların ÖRGÜTSEL BİRLİĞİYLE (tek çatı altında toplanması) ilgilidir. Harf İnkılabı (1928) ise YAZI SİSTEMİNİN (alfabenin) değişmesiyle ilgilidir. Aralarında 4 yıl vardır.",
      why: [
        "Tevhid-i Tedrisat okulların yönetimini düzenleyen idari bir karardır.",
        "Harf İnkılabı yazının kendisini değiştiren kültürel bir karardır.",
      ],
      diagram: TevhidiTedrisatVsHarfTrapDiagram(),
      diagramCaption: "Tevhid-i Tedrisat (1924, öğretim birliği) vs Harf İnkılabı (1928, yeni alfabe) — 4 yıl arayla.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Tevhid-i Tedrisat Kanunu ile Harf İnkılabı aynı yıl, aynı amaçla kabul edilmiş kararlardır.\"",
        whyWrong: "Tevhid-i Tedrisat Kanunu 1924'te ÖĞRETİM BİRLİĞİNİ sağlamıştır; Harf İnkılabı ise 1928'de YENİ ALFABEYE geçişi sağlamıştır. Aralarında 4 yıl ve tamamen farklı bir konu (kurumsal yapı/yazı sistemi) vardır.",
      },
      example: {
        prompt: "Hangi inkılap doğrudan alfabenin değişmesiyle ilgilidir?",
        solutionLines: ["Bu inkılap Tevhid-i Tedrisat'tan 4 yıl sonradır."],
        answer: "Harf İnkılabı (1928).",
      },
      miniConclusion: "Tevhid-i Tedrisat kurumsal birlik, Harf İnkılabı yazı sistemidir. Şimdi kültürel kurumlaşmanın devamına, TTK ve TDK'ya bakalım.",
      miniChallenge: {
        question: "Tevhid-i Tedrisat Kanunu'nun temel işlevi nedir?",
        answer: "Tüm okulları Millî Eğitim'e bağlayarak öğretim birliğini sağlamak.",
      },
    },
    {
      step: 8,
      title: "Türk Tarih Kurumu ve Türk Dil Kurumu",
      pattern: "rule-first",
      bridge: "Yeni alfabeden sonra, Türk kültürünün bilimsel araştırılması nasıl kurumsallaştı?",
      rule: "TÜRK TARİH KURUMU 1931'de, TÜRK DİL KURUMU ise 1932'de kurulmuştur. 1933'te ise Darülfünun kapatılarak yerine İSTANBUL ÜNİVERSİTESİ (üniversite reformu) kurulmuştur.",
      why: [
        "TTK, Türk tarihini bilimsel yöntemlerle araştırmak için kuruldu.",
        "TDK bir yıl sonra Türkçenin sadeleşmesi için kuruldu.",
      ],
      diagram: TTKandTDKDiagram(),
      diagramCaption: "Türk Tarih Kurumu (1931) → Türk Dil Kurumu (1932) → Üniversite reformu (1933, İstanbul Üniversitesi).",
      badges: ["temel-kural"],
      example: {
        prompt: "Türk Tarih Kurumu ve Türk Dil Kurumu hangi yıllarda kurulmuştur?",
        solutionLines: ["Tarih Kurumu, Dil Kurumu'ndan bir yıl önce kurulmuştur."],
        answer: "TTK 1931, TDK 1932.",
      },
      miniConclusion: "Tarih Kurumu önce, Dil Kurumu bir yıl sonra kuruldu. Şimdi bu iki kurumun sırasının nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Darülfünun'un yerine hangi üniversite kurulmuştur?",
        answer: "İstanbul Üniversitesi (1933).",
      },
    },
    {
      step: 9,
      title: "TTK vs TDK",
      pattern: "misconception",
      bridge: "İkisi de aynı yıllarda kuruldu — hangisi önce geldi?",
      rule: "TÜRK TARİH KURUMU 1931'de kurulmuştur; Türk Dil Kurumu ise bundan BİR YIL SONRA, 1932'de kurulmuştur. Sıra: ÖNCE Tarih, SONRA Dil.",
      why: [
        "İki kurum art arda kurulduğu için sırası sık karıştırılır.",
        "Sıralama (Tarih → Dil) KPSS'de doğrudan sorulur.",
      ],
      diagram: TTKvsTDKTrapDiagram(),
      diagramCaption: "1931 Türk Tarih Kurumu → 1932 Türk Dil Kurumu — Tarih önce, Dil sonra.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Türk Dil Kurumu, Türk Tarih Kurumu'ndan önce kurulmuştur.\"",
        whyWrong: "Sıralama tam tersidir: Türk Tarih Kurumu 1931'de, Türk Dil Kurumu ise bir yıl sonra, 1932'de kurulmuştur. \"Tarih önce, Dil sonra\" biçiminde ezberlenmelidir.",
      },
      example: {
        prompt: "1931 yılında kurulan kültür kurumu hangisidir?",
        solutionLines: ["Bu kurum Dil Kurumu'ndan bir yıl önce kurulmuştur."],
        answer: "Türk Tarih Kurumu.",
      },
      miniConclusion: "Tarih Kurumu 1931, Dil Kurumu 1932'dir. Şimdi toplumsal alandaki inkılaplara, Şapka Kanunu ve Soyadı Kanunu'na bakalım.",
      miniChallenge: {
        question: "Türk Dil Kurumu hangi yılda kurulmuştur?",
        answer: "1932.",
      },
    },
    {
      step: 10,
      title: "Toplumsal İnkılaplar",
      pattern: "rule-first",
      bridge: "Kılık-kıyafetten kişisel kimliğe, toplumsal yaşamda hangi değişimler yaşandı?",
      rule: "1925'te ŞAPKA KANUNU çıkarılmış ve TEKKE-ZAVİYELER kapatılmıştır. 1934'te ise SOYADI KANUNU kabul edilmiş; Mustafa Kemal'e \"ATATÜRK\" soyadı verilmiştir.",
      why: [
        "Şapka Kanunu Batılı kılık-kıyafete geçişin sembolüdür.",
        "Soyadı Kanunu modern bir kimlik sistemi kurmuştur.",
      ],
      diagram: SocialReformsDiagram(),
      diagramCaption: "Şapka Kanunu ve Tekke-Zaviye kapatılması (1925) → Soyadı Kanunu (1934, Atatürk soyadı).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Soyadı Kanunu hangi yılda kabul edilmiş ve Mustafa Kemal'e hangi soyadı verilmiştir?",
        solutionLines: ["Bu kanun herkesin bir soyadı almasını zorunlu kılmıştır."],
        answer: "1934; \"Atatürk\".",
      },
      miniConclusion: "Şapka ve tekke-zaviye 1925'te, Soyadı Kanunu 1934'te geldi. Şimdi bu toplumsal değişimlerin en aşamalı olanına, kadın haklarına bakalım.",
      miniChallenge: {
        question: "Şapka Kanunu ve tekke-zaviyelerin kapatılması hangi yılda gerçekleşmiştir?",
        answer: "1925.",
      },
    },
    {
      step: 11,
      title: "Keşif: Kadın Hakları Aşamalı Geldi",
      pattern: "discovery",
      bridge: "Kadınlar tüm haklarını tek bir kanunla mı kazandı, yoksa adım adım mı?",
      rule: "Kadın hakları TEK BİR TARİHTE değil, AŞAMALI olarak verilmiştir: 1926 Medeni Kanun (HUKUKİ eşitlik) → 1930 belediye seçimi → 1933 muhtarlık → 5 ARALIK 1934 milletvekili seçme-seçilme (SİYASİ hak).",
      why: [
        "1926 Medeni Kanun'daki eşitlik yalnızca hukukidir, siyasi değil.",
        "1934 milletvekili hakkı bu aşamalı sürecin zirvesidir.",
      ],
      diagram: WomensRightsDiscoveryDiagram(),
      diagramCaption: "1926 hukuki eşitlik → 1930 belediye → 1933 muhtarlık → 1934 milletvekili seçme-seçilme.",
      example: {
        prompt: "Kadınlar milletvekili seçme ve seçilme hakkını hangi tarihte kazanmıştır?",
        solutionLines: ["Bu hak, aşamalı sürecin son ve en kapsamlı basamağıdır."],
        answer: "5 Aralık 1934.",
      },
      miniConclusion: "Kadın hakları hukuki eşitlikten siyasi hakka aşama aşama ilerledi. Şimdi tüm bu inkılapları kronolojik olarak test edelim.",
      miniChallenge: {
        question: "Kadınlar hangi tarihte belediye seçimlerine katılma hakkı kazanmıştır?",
        answer: "1930.",
      },
    },
    {
      step: 12,
      title: "Genel İnkılap-Alan-Tarih Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Saltanattan Soyadı Kanunu'na kadar olan inkılapları alanlarına göre eşleştirebilir misin?",
      rule: "Atatürk İnkılapları hem KRONOLOJİK hem de ALANSAL bir zincirdir; her inkılap belirli bir tarihe VE belirli bir alana (siyasi/hukuk/eğitim/toplumsal) aittir.",
      why: [
        "1922-24 (saltanat, cumhuriyet, halifelik) SİYASİ alandır.",
        "1925-34 (Şapka, Soyadı, kadın hakları) TOPLUMSAL alandır.",
      ],
      diagram: FinalReformsTimelineWorkedDiagram(),
      diagramCaption: "1922-24 Siyasi → 1926 Medeni Kanun → 1928 Harf İnkılabı → 1934 Soyadı/seçim hakkı.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Halifeliğin kaldırılması hangi alana, Medeni Kanun hangi alana aittir?",
        solutionLines: ["Biri dinî-siyasi bir kurumu, diğeri aile hukukunu ilgilendirir."],
        answer: "Halifeliğin kaldırılması siyasi (laiklik) alana, Medeni Kanun hukuk alanına aittir.",
      },
      miniConclusion: "Atatürk İnkılapları konusunu tamamladın! Saltanatın kaldırılmasından Soyadı Kanunu'na, Medeni Kanun'dan Harf İnkılabı'na kadar tüm zinciri kurdun — her inkılabın belirli bir tarihe VE belirli bir alana ait olduğunu gördün.",
      miniChallenge: {
        question: "Yeni Türk devletinin ekonomik yol haritasını belirleyen 1923 kongresi hangisidir?",
        answer: "İzmir İktisat Kongresi.",
      },
    },
  ],
  finalSummary: [
    "Siyasi alanda: Saltanat kaldırıldı (1 Kasım 1922) → Cumhuriyet ilan edildi (29 Ekim 1923, M. Kemal ilk cumhurbaşkanı) → Halifelik kaldırıldı (3 Mart 1924, aynı gün Tevhid-i Tedrisat).",
    "Terakkiperver Cumhuriyet Fırkası (1924, Şeyh Sait İsyanı sonrası kapandı) ve Serbest Cumhuriyet Fırkası (1930) çok partili hayat denemeleridir, ikisi de kısa sürede kapanmıştır.",
    "Hukuk alanında Türk Medeni Kanunu (1926, İsviçre'den) kadın-erkek eşitliğini ve laik hukuku getirmiştir.",
    "Eğitim-kültürde Tevhid-i Tedrisat (1924, öğretim birliği) ve Harf İnkılabı (1928, Latin alfabesi) ayrı inkılaplardır; Türk Tarih Kurumu (1931) Türk Dil Kurumu'ndan (1932) önce kurulmuştur.",
    "Toplumsal alanda Şapka Kanunu ve tekke-zaviyelerin kapatılması (1925), Soyadı Kanunu (1934, Atatürk soyadı) yer alır.",
    "Kadın hakları aşamalı verilmiştir: 1926 hukuki eşitlik → 1930 belediye → 1933 muhtarlık → 1934 milletvekili seçme-seçilme.",
  ],
};
