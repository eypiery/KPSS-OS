import {
  BmVsNatoTrapDiagram,
  CagdasMasterTimelineDiagram,
  ColdWarBlocsDiagram,
  DetenteGlobalizationDiagram,
  FinalContemporaryTimelineWorkedDiagram,
  NatoMembershipDiagram,
  NeutralityVsDeclarationTrapDiagram,
  TrumanMarshallDiscoveryDiagram,
  TrumanVsMarshallTrapDiagram,
  TurkeyNeutralityDiagram,
  WwiiBlocsDiagram,
} from "../diagrams/cagdas-turk-dunya-tarihi-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-14-cagdas-turk-dunya-tarihi.md'den elle türetildi (bilgi kaybı
 * yok). 3 alt konu (II. Dünya Savaşı, Soğuk Savaş, Yumuşama-Küreselleşme)
 * 10 bölümle işlendi. Pattern sırası: rule-first(1) → rule-first(2) →
 * misconception(3) → rule-first(4) → discovery(5) → misconception(6) →
 * rule-first(7) → misconception(8) → rule-first(9) → worked-question(10)
 * — art arda en fazla 2 aynı pattern (1,2).
 */
export const tar14CagdasTurkDunyaTarihiLesson: LessonContent = {
  hero: {
    title: "Çağdaş Türk ve Dünya Tarihi",
    oneLiner:
      "II. Dünya Savaşı'nın tarafsız gözlemcisinden Soğuk Savaş'ın Batı Bloku üyesine: Türkiye'nin çağdaş dünya düzenindeki yeri.",
    importance: "Orta",
  },
  overviewDiagram: CagdasMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "II. Dünya Savaşı ve Bloklar",
      pattern: "rule-first",
      rule: "II. DÜNYA SAVAŞI (1939-1945), MİHVER DEVLETLERİ (Almanya, İtalya, Japonya) ile MÜTTEFİKLER (İngiltere, Fransa, SSCB, ABD) arasında yaşanmıştır.",
      why: [
        "Bu savaş dünya siyasi haritasını kökten değiştirmiştir.",
        "SSCB ve ABD'nin taraf oluşu Soğuk Savaş dengelerini şekillendirdi.",
      ],
      diagram: WwiiBlocsDiagram(),
      diagramCaption: "Mihver Devletleri (Almanya-İtalya-Japonya) vs Müttefikler (İngiltere-Fransa-SSCB-ABD).",
      badges: ["temel-kural"],
      example: {
        prompt: "II. Dünya Savaşı'nda Mihver Devletleri hangileridir?",
        solutionLines: ["Bu blok saldırgan/yayılmacı tutumuyla bilinir."],
        answer: "Almanya, İtalya ve Japonya.",
      },
      miniConclusion: "Dünya iki blok arasında savaştı. Şimdi Türkiye'nin bu savaştaki tutumuna bakalım.",
      miniChallenge: {
        question: "II. Dünya Savaşı hangi yıllar arasında yaşanmıştır?",
        answer: "1939-1945.",
      },
    },
    {
      step: 2,
      title: "Türkiye'nin Tarafsızlığı ve BM Kurucu Üyeliği",
      pattern: "rule-first",
      bridge: "Peki Türkiye bu büyük savaşta hangi tarafta yer aldı?",
      rule: "Türkiye, İSMET İNÖNÜ döneminde savaşın büyük bölümünde TARAFSIZ kalmıştır. Savaşın sonuna doğru (ŞUBAT 1945) Almanya ve Japonya'ya SEMBOLİK olarak savaş ilan etmiş, ardından BİRLEŞMİŞ MİLLETLER'in KURUCU üyelerinden olmuştur (1945).",
      why: [
        "Tarafsızlık, genç Cumhuriyet'in savaşmadan kalkınmasını hedefliyordu.",
        "Şubat 1945 ilanı San Francisco Konferansı şartını yerine getirdi.",
      ],
      diagram: TurkeyNeutralityDiagram(),
      diagramCaption: "1939-1945 tarafsızlık → Şubat 1945 sembolik savaş ilanı → 1945 BM kurucu üyeliği.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye Şubat 1945'te hangi devletlere karşı sembolik savaş ilan etmiştir?",
        solutionLines: ["Bu ilanın amacı BM'ye kurucu üye olabilmektir."],
        answer: "Almanya ve Japonya'ya.",
      },
      miniConclusion: "Türkiye fiilen savaşmadı ama sembolik bir adımla BM'ye kurucu üye oldu. Şimdi bu iki durumun nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Türkiye Birleşmiş Milletler'e ne şekilde katılmıştır?",
        answer: "Kurucu üye olarak (1945).",
      },
    },
    {
      step: 3,
      title: "Tarafsızlık vs Sembolik Savaş İlanı",
      pattern: "misconception",
      bridge: "Türkiye'nin savaş ilan etmesi, savaşa fiilen girdiği anlamına mı gelir?",
      rule: "Türkiye savaşın büyük bölümünde TARAFSIZ kalmış, FİİLEN SAVAŞA GİRMEMİŞTİR. Şubat 1945'teki ilan yalnızca SEMBOLİKTİR; amacı BM kurucu üyeliğidir, gerçek bir askeri çatışma yaşanmamıştır.",
      why: [
        "\"Savaş ilan etti\" genelde fiilen girildiği sanılır; burada tersidir.",
        "Ordu bu ilan sonrasında hiçbir çatışmaya girmemiştir.",
      ],
      diagram: NeutralityVsDeclarationTrapDiagram(),
      diagramCaption: "Türkiye fiilen savaşa girmedi vs Şubat 1945 ilanı yalnızca sembolikti (BM için).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Türkiye Şubat 1945'te Almanya ve Japonya'ya savaş ilan ederek II. Dünya Savaşı'na fiilen girmiştir.\"",
        whyWrong: "Türkiye bu ilandan sonra da FİİLEN SAVAŞA GİRMEMİŞTİR; ilan tamamen SEMBOLİKTİR ve tek amacı Birleşmiş Milletler'e kurucu üye olabilmektir. Türkiye savaşın büyük bölümünde olduğu gibi bu dönemde de gerçek bir çatışmaya taraf olmamıştır.",
      },
      example: {
        prompt: "Türkiye'nin Şubat 1945'teki savaş ilanı neden sembolik kabul edilir?",
        solutionLines: ["Bu ilan sonrasında gerçek bir askeri çatışma yaşanmamıştır."],
        answer: "Çünkü Türkiye fiilen savaşmamış, ilan yalnızca BM kurucu üyeliği şartını yerine getirmek için yapılmıştır.",
      },
      miniConclusion: "Türkiye hiç fiilen savaşmadı. Şimdi savaş sonrası dönemin yeni gerginliğine, Soğuk Savaş'a bakalım.",
      miniChallenge: {
        question: "Türkiye II. Dünya Savaşı boyunca genel olarak hangi tutumu benimsemiştir?",
        answer: "Büyük ölçüde tarafsız kalmış, fiilen savaşa girmemiştir.",
      },
    },
    {
      step: 4,
      title: "Soğuk Savaş ve Türkiye'nin Batı'ya Yaklaşması",
      pattern: "rule-first",
      bridge: "Savaş bitti ama dünya barışa mı kavuştu?",
      rule: "SOĞUK SAVAŞ, II. Dünya Savaşı sonrası ABD (BATI BLOKU) ile SSCB (DOĞU BLOKU) arasında, doğrudan SICAK ÇATIŞMAYA dönüşmeyen bir rekabet/gerginlik dönemidir. SSCB'nin Türkiye'den Boğazlarda üs ve doğu illerinde toprak talep etmesi, Türkiye'yi BATI BLOKU'na yaklaştırmıştır.",
      why: [
        "İki süper güç arasındaki rekabet savaşa dönüşmediği için \"soğuk\"tur.",
        "SSCB'nin talepleri Türkiye'yi Batı'ya yaklaştırdı.",
      ],
      diagram: ColdWarBlocsDiagram(),
      diagramCaption: "ABD (Batı Bloku) vs SSCB (Doğu Bloku) — SSCB'nin toprak/üs talebi Türkiye'yi Batı'ya yaklaştırdı.",
      badges: ["temel-kural"],
      example: {
        prompt: "Türkiye'yi Batı Bloku'na yaklaştıran temel etken nedir?",
        solutionLines: ["Bu etken Türkiye'nin güvenlik kaygısını artırmıştır."],
        answer: "SSCB'nin Türkiye'den Boğazlarda üs ve doğu illerinde toprak talep etmesi.",
      },
      miniConclusion: "SSCB'nin talepleri Türkiye'yi Batı'ya itti. Şimdi ABD'nin bu yakınlaşmayı nasıl desteklediğini keşfedelim.",
      miniChallenge: {
        question: "Soğuk Savaş nedir?",
        answer: "II. Dünya Savaşı sonrası ABD ile SSCB blokları arasındaki, sıcak çatışmaya dönüşmeyen rekabet/gerginlik dönemidir.",
      },
    },
    {
      step: 5,
      title: "Keşif: ABD Türkiye'ye Nasıl Destek Verdi?",
      pattern: "discovery",
      bridge: "SSCB'nin baskısı karşısında ABD, Türkiye'ye ne tür bir yardımda bulundu?",
      rule: "1947'de TRUMAN DOKTRİNİ ilan edilmiş, aynı yıl (1947-48) MARSHALL PLANI uygulamaya konmuştur. Bu iki girişimle ABD, Türkiye ve Yunanistan'a askerî-ekonomik yardım sağlamıştır.",
      why: [
        "Truman Doktrini tehdit altındaki ülkelere askerî destek sağlar.",
        "Marshall Planı Avrupa ekonomilerinin toparlanmasını hedefler.",
      ],
      diagram: TrumanMarshallDiscoveryDiagram(),
      diagramCaption: "1947 Truman Doktrini (askerî-siyasi) ve 1947-48 Marshall Planı (ekonomik) — Türkiye ve Yunanistan'a.",
      example: {
        prompt: "ABD'nin Türkiye ve Yunanistan'a yardımını içeren 1947 girişimleri hangileridir?",
        solutionLines: ["Bu girişimlerden biri doktrin, diğeri ekonomik plan niteliğindedir."],
        answer: "Truman Doktrini ve Marshall Planı.",
      },
      miniConclusion: "ABD, Türkiye'ye hem askerî hem ekonomik destek verdi. Şimdi bu iki girişimin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Marshall Planı hangi yıllarda uygulanmıştır?",
        answer: "1947-48.",
      },
    },
    {
      step: 6,
      title: "Truman Doktrini vs Marshall Planı",
      pattern: "misconception",
      bridge: "İkisi de 1947, ikisi de ABD'den — aynı türde bir yardım mı?",
      rule: "TRUMAN DOKTRİNİ, ASKERÎ-SİYASİ bir destek/doktrindir. MARSHALL PLANI ise EKONOMİK bir yardım planıdır. İkisi de aynı yıl (1947) ilan edilmiş olsa da NİTELİKLERİ farklıdır.",
      why: [
        "Truman Doktrini askerî-siyasi destek veren bir doktrindir.",
        "Marshall Planı Avrupa'yı yeniden inşa eden ekonomik bir programdır.",
      ],
      diagram: TrumanVsMarshallTrapDiagram(),
      diagramCaption: "Truman Doktrini (1947, askerî-siyasi) vs Marshall Planı (1947-48, ekonomik yardım).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Truman Doktrini ve Marshall Planı aynı türde, ikisi de ekonomik yardım programıdır.\"",
        whyWrong: "Truman Doktrini ASKERÎ-SİYASİ bir destek ilkesidir; Marshall Planı ise EKONOMİK bir yardım programıdır. İkisi de 1947'de ABD tarafından Türkiye ve Yunanistan'a yönelik olarak devreye alınmış olsa da, nitelikleri (askerî-siyasi vs ekonomik) birbirinden farklıdır.",
      },
      example: {
        prompt: "Truman Doktrini ile Marshall Planı arasındaki temel fark nedir?",
        solutionLines: ["Fark, desteğin türündedir (askerî-siyasi mi, ekonomik mi)."],
        answer: "Truman Doktrini askerî-siyasi destektir, Marshall Planı ekonomik yardım planıdır.",
      },
      miniConclusion: "Biri askerî-siyasi, diğeri ekonomik yardımdı. Şimdi Türkiye'nin Batı Bloku'ndaki en somut adımına, NATO üyeliğine bakalım.",
      miniChallenge: {
        question: "Truman Doktrini hangi nitelikte bir destektir?",
        answer: "Askerî-siyasi.",
      },
    },
    {
      step: 7,
      title: "Kore Savaşı ve NATO Üyeliği",
      pattern: "rule-first",
      bridge: "Türkiye, Batı Bloku'na tam üyeliğini hangi askeri katkıyla kazandı?",
      rule: "Türkiye'nin KORE SAVAŞI'na asker göndermesi (1950), NATO'ya ÜYELİĞİNİ (1952) KOLAYLAŞTIRMIŞTIR. Türkiye böylece Batı Bloku (ABD-NATO) içinde yer almıştır.",
      why: [
        "Kore'ye asker göndermek Batı ittifakına bağlılığı kanıtladı.",
        "1952'de NATO'ya üye olan Türkiye güvenlik şemsiyesine girdi.",
      ],
      diagram: NatoMembershipDiagram(),
      diagramCaption: "1950 Kore Savaşı'na asker gönderimi → 1952 NATO üyeliği.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin NATO üyeliğini kolaylaştıran askerî katkısı nedir?",
        solutionLines: ["Bu katkı NATO üyeliğinden iki yıl önce gerçekleşmiştir."],
        answer: "Kore Savaşı'na asker göndermesi (1950).",
      },
      miniConclusion: "Kore katkısı NATO'nun yolunu açtı. Şimdi NATO üyeliğini BM kurucu üyeliğiyle karşılaştıralım.",
      miniChallenge: {
        question: "Türkiye NATO'ya hangi yılda üye olmuştur?",
        answer: "1952.",
      },
    },
    {
      step: 8,
      title: "BM Kurucu Üyeliği vs NATO Üyeliği",
      pattern: "misconception",
      bridge: "Türkiye her iki örgüte de aynı şekilde mi katıldı?",
      rule: "Türkiye BM'ye (1945) KURUCU üye olarak, II. Dünya Savaşı'nın sonunda katılmıştır. NATO'ya (1952) ise SONRADAN üye olmuştur; bu, Soğuk Savaş döneminde ve Kore Savaşı katkısıyla gerçekleşmiştir.",
      why: [
        "BM kurucu üyeliği yeni barış düzenine en baştan dahil oluştur.",
        "NATO üyeliği yedi yıl sonra, Kore katkısıyla gerçekleşti.",
      ],
      diagram: BmVsNatoTrapDiagram(),
      diagramCaption: "BM (1945, kurucu üye) vs NATO (1952, sonradan üye) — katılım biçimi ve tarihi farklı.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Türkiye BM'ye ve NATO'ya aynı şekilde, kurucu üye olarak katılmıştır.\"",
        whyWrong: "Türkiye BM'YE (1945) KURUCU üye olarak katılmıştır; NATO'YA (1952) ise SONRADAN, Kore Savaşı katkısıyla üye olmuştur. İki örgüte katılım biçimi ve tarihi birbirinden tamamen farklıdır.",
      },
      example: {
        prompt: "BM ve NATO üyeliği arasındaki temel fark nedir?",
        solutionLines: ["Fark, katılımın kurucu mu sonradan mı olduğudur."],
        answer: "BM'ye kurucu üye (1945), NATO'ya sonradan üye (1952) olunmuştur.",
      },
      miniConclusion: "BM'de kurucu, NATO'da sonradan üyeydi. Şimdi Soğuk Savaş'ın nasıl sona erdiğine ve sonrasına bakalım.",
      miniChallenge: {
        question: "BM (1945, kurucu üye) vs NATO (1952, sonradan üye) — Türkiye'nin katılım biçimi hangi örgütte kurucu üye şeklindedir?",
        answer: "BM'de.",
      },
    },
    {
      step: 9,
      title: "Yumuşama, SSCB'nin Dağılması ve Küreselleşme",
      pattern: "rule-first",
      bridge: "Soğuk Savaş sonsuza dek mi sürdü?",
      rule: "YUMUŞAMA (Détente), blokların gerginliğinin azaldığı dönemdir. 1991'DE SSCB'NİN DAĞILMASI, Soğuk Savaş'ı sona erdirmiş ve Orta Asya'da BAĞIMSIZ TÜRK CUMHURİYETLERİ'nin (Azerbaycan, Kazakistan, Kırgızistan, Özbekistan, Türkmenistan) ortaya çıkmasına yol açmıştır. KÜRESELLEŞME ise ekonomik-kültürel bütünleşmeyi ifade eder.",
      why: [
        "Yumuşama iki süper gücün çatışma riskini azalttığı dönemdir.",
        "SSCB'nin dağılması hem Soğuk Savaş'ı bitirdi hem Türk cumhuriyetlerini doğurdu.",
      ],
      diagram: DetenteGlobalizationDiagram(),
      diagramCaption: "Yumuşama → 1991 SSCB dağıldı → bağımsız Türk cumhuriyetleri doğdu (+ küreselleşme).",
      badges: ["temel-kural"],
      example: {
        prompt: "SSCB'nin dağılmasının Türk dünyası açısından sonucu ne olmuştur?",
        solutionLines: ["Bu sonuç Orta Asya'da yeni devletlerin ortaya çıkmasıdır."],
        answer: "Orta Asya'da bağımsız Türk cumhuriyetleri (Azerbaycan, Kazakistan, Kırgızistan, Özbekistan, Türkmenistan) ortaya çıkmıştır.",
      },
      miniConclusion: "SSCB'nin dağılması hem Soğuk Savaş'ı bitirdi hem yeni Türk cumhuriyetlerini doğurdu. Şimdi tüm çağdaş tarihi kronolojik olarak test edelim.",
      miniChallenge: {
        question: "Soğuk Savaş hangi olayla sona ermiştir?",
        answer: "SSCB'nin dağılmasıyla (1991).",
      },
    },
    {
      step: 10,
      title: "Genel Çağdaş Tarih Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: BM'den SSCB'nin dağılmasına kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Çağdaş Türk ve Dünya Tarihi, DÖNEM-OLAY-ÖRGÜT eşleştirmeleriyle sınanan KRONOLOJİK bir zincirdir; her örgüt ve olay FARKLI bir tarihe ve amaca aittir.",
      why: [
        "1945 BM → 1947 Truman/Marshall arasında Batı bağı arttı.",
        "1950 Kore → 1952 NATO doğrudan neden-sonuç ilişkisidir.",
      ],
      diagram: FinalContemporaryTimelineWorkedDiagram(),
      diagramCaption: "1945 BM → 1947 Truman/Marshall → 1950-52 Kore/NATO → 1991 SSCB dağıldı.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Türkiye'nin NATO üyeliğini kolaylaştıran olay hangi yıl gerçekleşmiştir?",
        solutionLines: ["Bu olay NATO üyeliğinden iki yıl önce yaşanmıştır."],
        answer: "1950 (Kore Savaşı'na asker gönderilmesi).",
      },
      miniConclusion: "Çağdaş Türk ve Dünya Tarihi konusunu tamamladın! BM'den NATO'ya, Truman Doktrini'nden SSCB'nin dağılmasına kadar tüm zinciri kurdun — Tarih modülünün son konusunu bitirdin.",
      miniChallenge: {
        question: "Türkiye'yi Batı Bloku'na yaklaştıran temel etken nedir?",
        answer: "SSCB'nin Türkiye'den Boğazlarda üs ve doğu illerinde toprak talep etmesi.",
      },
    },
  ],
  finalSummary: [
    "Türkiye, İsmet İnönü döneminde II. Dünya Savaşı'nın (1939-1945, Mihver vs Müttefikler) büyük bölümünde tarafsız kaldı, fiilen savaşa girmedi; Şubat 1945'teki sembolik savaş ilanı yalnızca BM kurucu üyeliği (1945) içindi.",
    "SSCB'nin Boğazlarda üs ve toprak talebi Türkiye'yi Batı Bloku'na yaklaştırdı; 1947'de Truman Doktrini (askerî-siyasi) ve Marshall Planı (ekonomik) ile ABD desteği geldi.",
    "Kore Savaşı'na asker gönderilmesi (1950), Türkiye'nin NATO üyeliğini (1952) kolaylaştırdı — BM'ye kurucu, NATO'ya sonradan üye olunduğu unutulmamalı.",
    "1991'de SSCB'nin dağılmasıyla Soğuk Savaş sona erdi ve Orta Asya'da bağımsız Türk cumhuriyetleri (Azerbaycan, Kazakistan, Kırgızistan, Özbekistan, Türkmenistan) ortaya çıktı; küreselleşme süreci de bu dönemde hızlandı.",
  ],
};
