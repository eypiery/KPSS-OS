import {
  BalkanVsSadabatTrapDiagram,
  BogazlarDiscoveryDiagram,
  FinalPoliticsTimelineWorkedDiagram,
  ForeignPolicyPrincipleDiagram,
  HatayDiagram,
  HatayIndependenceVsJoiningTrapDiagram,
  IcDisPolitikaMasterTimelineDiagram,
  MontroVsLozanTrapDiagram,
  MultiPartyPartiesDiagram,
  PactsDiagram,
  RebellionsDiagram,
  TerakkiVsSerbestTrapDiagram,
} from "../diagrams/ataturk-donemi-ic-dis-politika-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-13-ataturk-donemi-ic-dis-politika.md'den elle türetildi (bilgi
 * kaybı yok). 2 alt konu (Çok Partili Hayat, Dış Politika) 11 bölümle
 * işlendi. Pattern sırası: rule-first(1) → rule-first(2) →
 * misconception(3) → rule-first(4) → discovery(5) → misconception(6) →
 * rule-first(7) → misconception(8) → rule-first(9) → misconception(10)
 * → worked-question(11) — art arda en fazla 2 aynı pattern (1,2).
 */
export const tar13AtaturkDonemiIcDisPolitikaLesson: LessonContent = {
  hero: {
    title: "Atatürk Dönemi İç ve Dış Politika",
    oneLiner:
      "İçeride demokrasiyi denerken tek partiye dönen, dışarıda ise \"yurtta sulh cihanda sulh\" ilkesiyle sorunları teker teker çözen bir on beş yıl.",
    importance: "Orta",
  },
  overviewDiagram: IcDisPolitikaMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Çok Partili Hayat Denemeleri",
      pattern: "rule-first",
      rule: "Atatürk döneminde çok partili hayata iki kez geçilmeye çalışılmıştır: TERAKKİPERVER CUMHURİYET FIRKASI (1924, Kâzım Karabekir-Rauf Orbay), İLK muhalefet partisidir. SERBEST CUMHURİYET FIRKASI (1930, Fethi Okyar) ise İKİNCİ denemedir.",
      why: [
        "CHF tek parti kurulunca gerçek demokrasi için muhalefet gerekti.",
        "Serbest Fırka ekonomik bunalımda M. Kemal'in isteğiyle kuruldu.",
      ],
      diagram: MultiPartyPartiesDiagram(),
      diagramCaption: "Terakkiperver (1924, ilk muhalefet) → Serbest Cumhuriyet Fırkası (1930, ikinci deneme).",
      badges: ["kpss-sik"],
      example: {
        prompt: "İkinci çok partili hayat denemesi olan parti hangisidir ve kim kurmuştur?",
        solutionLines: ["Bu parti ekonomik bunalım ortamında kurulmuştur."],
        answer: "Serbest Cumhuriyet Fırkası (1930); Fethi Okyar.",
      },
      miniConclusion: "İki parti denemesi de kısa ömürlü oldu. Şimdi bu partilerin kapanmasına yol açan isyanlara bakalım.",
      miniChallenge: {
        question: "İlk muhalefet partisi hangisidir?",
        answer: "Terakkiperver Cumhuriyet Fırkası (1924).",
      },
    },
    {
      step: 2,
      title: "Şeyh Sait İsyanı ve Menemen Olayı",
      pattern: "rule-first",
      bridge: "Bu iki parti denemesinin sonunu getiren isyanlar nelerdi?",
      rule: "ŞEYH SAİT İSYANI (1925), rejime ve laikliğe karşı İLK BÜYÜK ayaklanmadır (Doğu'da); bunun üzerine TAKRİR-İ SÜKÛN KANUNU çıkarılmıştır. MENEMEN OLAYI (1930) ise laiklik karşıtı bir başka ayaklanmadır; bu olayda Kubilay şehit edilmiştir.",
      why: [
        "Şeyh Sait İsyanı yeni Cumhuriyet için ciddi bir güvenlik testiydi.",
        "Takrir-i Sükûn ile Terakkiperver Fırka da kapatıldı.",
      ],
      diagram: RebellionsDiagram(),
      diagramCaption: "Şeyh Sait İsyanı (1925, Takrir-i Sükûn) ve Menemen Olayı (1930, Kubilay şehit edildi).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Şeyh Sait İsyanı (1925) hangi nitelikte bir ayaklanmadır?",
        solutionLines: ["Bu isyan Takrir-i Sükûn Kanunu'nun çıkmasına yol açmıştır."],
        answer: "Rejime ve laikliğe karşı ilk büyük ayaklanmadır.",
      },
      miniConclusion: "Şeyh Sait Terakkiperver'i, Menemen dolaylı olarak Serbest Fırka'yı etkiledi. Şimdi bu iki parti denemesinin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Menemen Olayı'nda kim şehit edilmiştir?",
        answer: "Kubilay.",
      },
    },
    {
      step: 3,
      title: "Terakkiperver vs Serbest Cumhuriyet",
      pattern: "misconception",
      bridge: "İkisi de kısa ömürlü muhalefet partileri — aynı şekilde mi sona erdiler?",
      rule: "Terakkiperver Cumhuriyet Fırkası, Şeyh Sait İsyanı sonrası Takrir-i Sükûn Kanunu ile RESMEN KAPATILMIŞTIR. Serbest Cumhuriyet Fırkası ise rejim karşıtlarının toplanma zemini hâline gelince KENDİ KENDİNİ FESHETMİŞTİR.",
      why: [
        "Terakkiperver'in kapatılması dışarıdan gelen bir müdahaledir.",
        "Serbest Fırka'nın feshi Fethi Okyar'ın kendi kararıdır.",
      ],
      diagram: TerakkiVsSerbestTrapDiagram(),
      diagramCaption: "Terakkiperver (Takrir-i Sükûn ile kapatıldı) vs Serbest Cumhuriyet (kendini feshetti).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Terakkiperver ve Serbest Cumhuriyet Fırkaları aynı şekilde, devlet kararıyla kapatılmıştır.\"",
        whyWrong: "Terakkiperver Cumhuriyet Fırkası, Takrir-i Sükûn Kanunu ile RESMEN KAPATILMIŞTIR. Serbest Cumhuriyet Fırkası ise rejim karşıtı unsurların toplanması üzerine KENDİ KARARIYLA FESHEDİLMİŞTİR. Sona eriş biçimleri farklıdır.",
      },
      example: {
        prompt: "Serbest Cumhuriyet Fırkası neden sona ermiştir?",
        solutionLines: ["Bu, bir devlet kararı değil, kendi iç kararıdır."],
        answer: "Rejim karşıtlarının parti etrafında toplanması üzerine kendini feshetmiştir.",
      },
      miniConclusion: "Biri kapatıldı, diğeri kendini feshetti. Şimdi dış politikaya geçelim: dönemin temel ilkesine ve ilk büyük soruna, Musul'a bakalım.",
      miniChallenge: {
        question: "Terakkiperver Cumhuriyet Fırkası hangi kanunla kapatılmıştır?",
        answer: "Takrir-i Sükûn Kanunu.",
      },
    },
    {
      step: 4,
      title: "Dış Politikanın Temel İlkesi ve Musul Sorunu",
      pattern: "rule-first",
      bridge: "Yeni Türkiye, komşularıyla ilişkilerini hangi ilkeyle yürüttü?",
      rule: "Dönemin dış politika ilkesi \"YURTTA SULH, CİHANDA SULH\"tur (tam bağımsızlık, barışçılık, Misak-ı Millî). Lozan'dan kalan MUSUL SORUNU, İngiltere ile yapılan görüşmeler sonucu 1926'da Musul'un IRAK'A (İngiliz mandası) bırakılmasıyla sonuçlanmıştır.",
      why: [
        "\"Yurtta sulh cihanda sulh\" barışçı bir dış politikayı ilan eder.",
        "Şeyh Sait İsyanı'nın zayıflığı Musul kaybında etkili oldu.",
      ],
      diagram: ForeignPolicyPrincipleDiagram(),
      diagramCaption: "\"Yurtta sulh, cihanda sulh\" — Musul Sorunu (1926, Irak'a bırakıldı, Şeyh Sait İsyanı da etkili).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Musul sorunu nasıl sonuçlanmıştır?",
        solutionLines: ["Bu sonuçta iç politikadaki bir isyan da etkili olmuştur."],
        answer: "1926'da Musul Irak'a (İngiliz yönetimine) bırakılmıştır.",
      },
      miniConclusion: "Musul sorunu Türkiye aleyhine sonuçlandı. Şimdi Lozan'dan kalan bir başka sorunun, Boğazlar'ın nasıl çözüldüğünü keşfedelim.",
      miniChallenge: {
        question: "Atatürk dönemi dış politikasının temel ilkesi nedir?",
        answer: "\"Yurtta sulh, cihanda sulh\" (barışçılık, tam bağımsızlık).",
      },
    },
    {
      step: 5,
      title: "Keşif: Boğazlar Sorunu Nasıl Çözüldü?",
      pattern: "discovery",
      bridge: "Lozan'da sınırlanan Boğazlar egemenliği, on üç yıl sonra nasıl geri kazanıldı?",
      rule: "1936'da imzalanan MONTRÖ BOĞAZLAR SÖZLEŞMESİ ile Türkiye, Boğazlar üzerinde TAM EGEMENLİK ve denetim hakkı kazanmıştır; bu, dönemin en BÜYÜK DİPLOMATİK BAŞARILARINDAN biridir.",
      why: [
        "Lozan'da Boğazlar uluslararası bir komisyona bırakılmıştı.",
        "1930'ların değişen Avrupa ortamı Türkiye'nin talebini kolaylaştırdı.",
      ],
      diagram: BogazlarDiscoveryDiagram(),
      diagramCaption: "Montrö Boğazlar Sözleşmesi (1936) → Türkiye'ye tam egemenlik/denetim hakkı — büyük diplomatik başarı.",
      example: {
        prompt: "Montrö Boğazlar Sözleşmesi'nin önemi nedir?",
        solutionLines: ["Bu sözleşme Lozan'daki bir sınırlamayı ortadan kaldırmıştır."],
        answer: "Türkiye'ye Boğazlar üzerinde egemenlik ve denetim hakkı sağlamıştır (Lozan'daki sınırlama kaldırılmıştır).",
      },
      miniConclusion: "Montrö, Boğazlar'da tam egemenliği geri kazandırdı. Şimdi Montrö'nün Lozan ile ilişkisine daha yakından bakalım.",
      miniChallenge: {
        question: "Boğazlar sorunu hangi sözleşmeyle, hangi yılda Türkiye lehine çözülmüştür?",
        answer: "Montrö Boğazlar Sözleşmesi; 1936.",
      },
    },
    {
      step: 6,
      title: "Montrö vs Lozan",
      pattern: "misconception",
      bridge: "İkisi de Boğazlar'ı konu alıyor — aynı hükmü mü içeriyorlar?",
      rule: "Lozan (1923) Boğazlar'da Türkiye'nin egemenliğini SINIRLAMIŞ, uluslararası bir denetim komisyonu kurmuştu. Montrö (1936) ise bu SINIRLAMAYI KALDIRARAK Türkiye'ye tam egemenlik kazandırmıştır. Montrö, Lozan'ı Türkiye lehine GÜNCELLEYEN bir belgedir.",
      why: [
        "Lozan'daki hüküm Türkiye'nin egemenliğini tam tanımıyordu.",
        "Montrö, Lozan'ın hükmünü DEĞİŞTİREN bir belgedir, ayrı değil.",
      ],
      diagram: MontroVsLozanTrapDiagram(),
      diagramCaption: "Lozan (1923, sınırlı egemenlik) vs Montrö (1936, tam egemenlik) — Montrö, Lozan'ı günceller.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Montrö Boğazlar Sözleşmesi, Lozan'daki Boğazlar hükmüyle ilgisi olmayan tamamen ayrı bir antlaşmadır.\"",
        whyWrong: "Montrö (1936), doğrudan Lozan'daki (1923) Boğazlar hükmünü DEĞİŞTİRMEK için imzalanmıştır. Lozan'ın getirdiği uluslararası denetim ve sınırlamayı kaldırarak Türkiye'ye tam egemenlik kazandırmıştır; bu yüzden birbirinden bağımsız değil, birbirine bağlı iki belgedir.",
      },
      example: {
        prompt: "Lozan'daki Boğazlar hükmü ile Montrö'deki hüküm arasındaki fark nedir?",
        solutionLines: ["Fark, egemenliğin sınırlı mı tam mı olduğudur."],
        answer: "Lozan sınırlı egemenlik tanımıştı, Montrö bu sınırlamayı kaldırıp tam egemenlik kazandırmıştır.",
      },
      miniConclusion: "Montrö, Lozan'ın Boğazlar hükmünü Türkiye lehine değiştirdi. Şimdi Lozan'dan kalan bir başka soruna, Hatay'a bakalım.",
      miniChallenge: {
        question: "Montrö Boğazlar Sözleşmesi hangi antlaşmadaki bir hükmü değiştirmiştir?",
        answer: "Lozan Barış Antlaşması'ndaki (1923) Boğazlar hükmünü.",
      },
    },
    {
      step: 7,
      title: "Hatay Sorunu",
      pattern: "rule-first",
      bridge: "Fransa'nın mandası altındaki Hatay, Türkiye'ye nasıl katıldı?",
      rule: "Hatay Sorunu FRANSA (Suriye mandası) ile yürütülmüştür. Hatay önce BAĞIMSIZ BİR DEVLET olmuş (1938), ardından 1939'da TÜRKİYE'YE KATILMIŞTIR.",
      why: [
        "Hatay nüfusunun çoğu Türk olduğu için katılım uzun süredir talepti.",
        "Süreç önce bağımsız devlet oluşuyla, sonra katılımla bitti.",
      ],
      diagram: HatayDiagram(),
      diagramCaption: "Hatay: 1938 bağımsız devlet → 1939 Türkiye'ye katıldı (Atatürk'ün ölümünden sonra).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Hatay hangi yılda Türkiye'ye katılmıştır?",
        solutionLines: ["Bu tarih, bağımsızlığından bir yıl sonradır."],
        answer: "1939 (Atatürk'ün ölümünden sonra).",
      },
      miniConclusion: "Hatay önce bağımsız oldu, sonra Türkiye'ye katıldı. Şimdi bu iki aşamanın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Hatay Sorunu hangi devletle yürütülmüştür?",
        answer: "Fransa (Suriye mandası) ile.",
      },
    },
    {
      step: 8,
      title: "Hatay'ın Bağımsızlığı vs Türkiye'ye Katılması",
      pattern: "misconception",
      bridge: "Hatay'ın Türkiye'ye katılması Atatürk döneminde mi gerçekleşti?",
      rule: "Hatay'ın BAĞIMSIZ DEVLET olması (1938) Atatürk HAYATTAYKEN gerçekleşmiştir. Ancak Hatay'ın TÜRKİYE'YE KATILMASI (1939), Atatürk'ün ÖLÜMÜNDEN SONRA gerçekleşmiştir. \"Atatürk döneminde katıldı\" ifadesi YANLIŞTIR.",
      why: [
        "Atatürk bağımsızlık sürecini bizzat 1938'de başlattı.",
        "10 Kasım 1938'de vefat etti, katılım 1939'da İnönü döneminde oldu.",
      ],
      diagram: HatayIndependenceVsJoiningTrapDiagram(),
      diagramCaption: "1938 bağımsızlık (Atatürk hayatta) vs 1939 Türkiye'ye katılım (Atatürk'ün ölümünden sonra).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Hatay, Atatürk döneminde (1938'de) Türkiye'ye katılmıştır.\"",
        whyWrong: "1938'de gerçekleşen, Hatay'ın BAĞIMSIZ BİR DEVLET olmasıdır (Atatürk hayattayken). Hatay'ın Türkiye'ye fiilen KATILMASI ise 1939'da, Atatürk'ün ÖLÜMÜNDEN SONRA gerçekleşmiştir. Süreç Atatürk döneminde başlamış ama sonuçlanması ondan sonradır.",
      },
      example: {
        prompt: "Hatay'ın bağımsız bir devlet olması ile Türkiye'ye katılması arasında kim vefat etmiştir?",
        solutionLines: ["Bu, sürecin iki aşaması arasındaki en önemli olaydır."],
        answer: "Mustafa Kemal Atatürk (10 Kasım 1938).",
      },
      miniConclusion: "Bağımsızlık Atatürk zamanında, katılım ondan sonra oldu. Şimdi dönemin bölgesel güvenlik paktlarına bakalım.",
      miniChallenge: {
        question: "Hatay hangi yılda bağımsız bir devlet olmuştur?",
        answer: "1938.",
      },
    },
    {
      step: 9,
      title: "Paktlar: Balkan Antantı ve Sadabat Paktı",
      pattern: "rule-first",
      bridge: "Türkiye, komşu bölgelerdeki güvenliğini hangi anlaşmalarla sağladı?",
      rule: "1932'de Milletler Cemiyeti'ne girilmiştir. BALKAN ANTANTI (1934, Türkiye-Yunanistan-Romanya-Yugoslavya) BATI sınırı güvenliğini; SADABAT PAKTI (1937, Türkiye-İran-Irak-Afganistan) ise DOĞU sınırı güvenliğini sağlamıştır.",
      why: [
        "Milletler Cemiyeti'ne giriş Türkiye'yi saygın bir devlet yaptı.",
        "Balkan Antantı ve Sadabat Paktı iki yönden güvenlik sağladı.",
      ],
      diagram: PactsDiagram(),
      diagramCaption: "Balkan Antantı (1934, batı) ve Sadabat Paktı (1937, doğu) — Milletler Cemiyeti'ne giriş (1932).",
      badges: ["temel-kural"],
      example: {
        prompt: "Balkan Antantı (1934) hangi devletlerle imzalanmıştır?",
        solutionLines: ["Bu pakt batı sınırı güvenliğini hedefler."],
        answer: "Türkiye, Yunanistan, Romanya ve Yugoslavya.",
      },
      miniConclusion: "Balkan Antantı batı, Sadabat Paktı doğu güvenliğini sağladı. Şimdi bu iki paktın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Türkiye Milletler Cemiyeti'ne hangi yılda girmiştir?",
        answer: "1932.",
      },
    },
    {
      step: 10,
      title: "Balkan Antantı vs Sadabat Paktı",
      pattern: "misconception",
      bridge: "İkisi de bölgesel güvenlik paktı — aynı yöne mi bakıyorlar?",
      rule: "Balkan Antantı (1934) TÜRKİYE'NİN BATISINDAKİ (Yunanistan, Romanya, Yugoslavya) güvenliği sağlar. Sadabat Paktı (1937) ise TÜRKİYE'NİN DOĞUSUNDAKİ (İran, Irak, Afganistan) güvenliği sağlar. Farklı yön, farklı üye devletler.",
      why: [
        "Balkan Antantı üyeleri Türkiye'nin batısındaki devletlerdir.",
        "Sadabat Paktı üyeleri Türkiye'nin doğusundaki devletlerdir.",
      ],
      diagram: BalkanVsSadabatTrapDiagram(),
      diagramCaption: "Balkan Antantı (1934, batı: Yunanistan-Romanya-Yugoslavya) vs Sadabat Paktı (1937, doğu: İran-Irak-Afganistan).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Balkan Antantı ve Sadabat Paktı aynı devletlerle, aynı bölgesel güvenlik amacıyla imzalanmıştır.\"",
        whyWrong: "Balkan Antantı (1934) Türkiye'nin BATISINDAKİ devletlerle (Yunanistan, Romanya, Yugoslavya); Sadabat Paktı (1937) ise Türkiye'nin DOĞUSUNDAKİ devletlerle (İran, Irak, Afganistan) imzalanmıştır. Coğrafi yön ve üye devletler tamamen farklıdır.",
      },
      example: {
        prompt: "Sadabat Paktı (1937) hangi devletlerle ve hangi amaçla imzalanmıştır?",
        solutionLines: ["Bu pakt doğu sınırının güvenliğini hedefler."],
        answer: "Türkiye, İran, Irak, Afganistan; doğu sınırı güvenliği için.",
      },
      miniConclusion: "Balkan Antantı batıya, Sadabat Paktı doğuya bakar. Şimdi tüm bu iç ve dış politika olaylarını kronolojik olarak test edelim.",
      miniChallenge: {
        question: "Balkan Antantı hangi yılda imzalanmıştır?",
        answer: "1934.",
      },
    },
    {
      step: 11,
      title: "Genel İç-Dış Politika Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Şeyh Sait İsyanı'ndan Hatay'a kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Atatürk dönemi iç ve dış politikası KRONOLOJİK bir zincirdir; her isyan, her sorun ve her pakt FARKLI bir tarihe ve amaca aittir.",
      why: [
        "1925 Şeyh Sait → 1926 Musul arasında doğrudan bağlantı vardır.",
        "1936 Montrö → 1938-39 Hatay en büyük iki kazanımdır.",
      ],
      diagram: FinalPoliticsTimelineWorkedDiagram(),
      diagramCaption: "1925 Şeyh Sait → 1932-34 Milletler Cemiyeti/Balkan → 1936-37 Montrö/Sadabat → 1938-39 Hatay.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Musul sorununun kaybedilmesinde hangi iç olay etkili olmuştur?",
        solutionLines: ["Bu olay Türkiye'yi görüşmeler sırasında zayıf düşürmüştür."],
        answer: "Şeyh Sait İsyanı (1925).",
      },
      miniConclusion: "Atatürk Dönemi İç ve Dış Politika konusunu tamamladın! Terakkiperver'den Hatay'a, Musul'dan Montrö'ye kadar tüm zinciri kurdun — her olayın FARKLI bir tarihe ve amaca ait olduğunu gördün.",
      miniChallenge: {
        question: "Hangi antlaşma Boğazlar'da Türkiye'ye tam egemenlik kazandırmıştır?",
        answer: "Montrö Boğazlar Sözleşmesi (1936).",
      },
    },
  ],
  finalSummary: [
    "Terakkiperver Cumhuriyet Fırkası (1924, ilk muhalefet) Şeyh Sait İsyanı (1925) sonrası Takrir-i Sükûn ile kapatıldı; Serbest Cumhuriyet Fırkası (1930, ikinci deneme) kendini feshetti — Menemen Olayı (1930) da laiklik karşıtı bir ayaklanmadır.",
    "Dış politikanın temel ilkesi \"Yurtta sulh, cihanda sulh\"tur; Musul sorunu 1926'da Irak'a bırakılarak (İngiltere ile) sonuçlandı.",
    "Montrö Boğazlar Sözleşmesi (1936) Lozan'daki Boğazlar sınırlamasını kaldırıp Türkiye'ye tam egemenlik kazandırdı — büyük bir diplomatik başarı.",
    "Hatay 1938'de bağımsız devlet oldu (Atatürk hayattayken), 1939'da Türkiye'ye katıldı (Atatürk'ün ölümünden sonra) — bu iki aşama karıştırılmamalı.",
    "Türkiye 1932'de Milletler Cemiyeti'ne girdi; Balkan Antantı (1934, batı: Yunanistan-Romanya-Yugoslavya) ve Sadabat Paktı (1937, doğu: İran-Irak-Afganistan) bölgesel güvenliği sağladı.",
  ],
};
