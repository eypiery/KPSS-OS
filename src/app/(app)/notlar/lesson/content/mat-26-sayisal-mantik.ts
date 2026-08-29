import {
  AlwaysNeverTrapDiagram,
  BacktrackStrategyDiagram,
  DigitPuzzleDiagram,
  NatureOfLogicDiagram,
  OrderingDirectionTrapDiagram,
  OrderingMatchingDiagram,
  PatternRuleOrderDiagram,
  ScaleEquationDiagram,
  SingleRuleTrapDiagram,
  UniversalStrategyDiagram,
} from "../diagrams/sayisal-mantik-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-26-sayisal-mantik.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → rule-first(2) → discovery(3) →
 * misconception(4) → worked-question(5) → rule-first(6) → misconception(7)
 * → rule-first(8) → worked-question(9) → worked-question(10) — art arda en
 * fazla 2 aynı pattern (1,2 ve 9,10).
 */
export const mat26SayisalMantikLesson: LessonContent = {
  hero: {
    title: "Sayısal Mantık",
    oneLiner:
      "Son yılların en belirleyici soru grubu — ama ezber formülü yoktur. Kazanan tek şey sistematik yöntemdir: düzenli göster, kesin bilgiden başla, eleme yap.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Sayısal Mantığın Doğası",
      pattern: "rule-first",
      rule: "Sayısal mantık ezber formülle değil, SİSTEMATİK AKIL YÜRÜTMEYLE çözülen bir soru grubudur; başarı düzenli gösterim ve sistematik elemeye dayanır.",
      why: [
        "Diğer matematik konularının aksine bu grupta ezberlenecek bir formül yoktur.",
        "Sorular, verilen bilgileri doğru organize edip mantıksal adımlarla ilerlemeyi test eder.",
        "Bu yüzden bu konu 'yorum gücünü' ölçer ve son yıllarda KPSS'de ağırlığı artmıştır.",
      ],
      diagram: NatureOfLogicDiagram(),
      diagramCaption: "Ezberlenecek formül yok; düzenli gösterim + sistematik eleme yöntemdir.",
      badges: ["temel-kural"],
      example: {
        prompt: "Sayısal mantık sorularını çözmek için önce ne aranmalıdır: bir formül mü, bir yöntem mi?",
        solutionLines: ["Bu soru grubunda hazır formül yoktur."],
        answer: "Sistematik bir yöntem (düzenli gösterim + eleme).",
      },
      miniConclusion: "Bu konu formül değil yöntem konusudur. Şimdi bu yöntemin dört adımlı evrensel iskeletine bakalım.",
      miniChallenge: {
        question: "Sayısal mantık sorularında ezberlenecek bir formül var mıdır?",
        answer: "Hayır, yöntem (sistematik akıl yürütme) esastır.",
      },
    },
    {
      step: 2,
      title: "Evrensel Çözüm Stratejisi",
      pattern: "rule-first",
      bridge: "Altı farklı soru tipi (örüntü, bulmaca, sıralama, tablo, terazi, kurallı işlem) olsa da, hepsinin çözümünde ortak bir iskelet var mı?",
      rule: "Evrensel strateji dört adımdır: (1) verilenleri DÜZENLİ göster (tablo/liste/şekil), (2) KESİN (tek olasılıklı) bilgiden başla, (3) koşulları tek tek uygulayıp çelişeni ELE, (4) kalan tek olasılık cevaptır.",
      why: [
        "Verilenleri düzenli göstermek, zihinde tutmaya çalışmaktan doğan hataları önler.",
        "Kesin bilgiden başlamak, dallanmayı (birden fazla olası yol) engeller ve doğrudan ilerlemeyi sağlar.",
        "Koşulları tek tek uygulayıp çelişen olasılıkları elemek, seçenekleri sistematik olarak daraltır.",
      ],
      diagram: UniversalStrategyDiagram(),
      diagramCaption: "Düzenli göster → kesin bilgiden başla → eleme yap → kalan tek olasılık cevaptır.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir sıralama sorusunda hangi ipucundan başlamak daha güvenlidir: 'A, B'den önce olabilir' mi, 'A kesinlikle birincidir' mi?",
        solutionLines: ["Kesin bilgi tek olasılık taşır."],
        answer: "\"A kesinlikle birincidir\" ipucundan başlanır.",
      },
      miniConclusion: "Dört adımlı iskelet tüm soru tiplerinin temelidir. Şimdi bu stratejiyi örüntü tamamlama sorularında uygulayalım.",
      miniChallenge: {
        question: "Evrensel stratejinin ilk adımı nedir?",
        answer: "Verilenleri düzenli bir tabloya/listeye/şekle dökmek.",
      },
    },
    {
      step: 3,
      title: "Örüntü Tamamlamada Kural Arama Sırası",
      pattern: "discovery",
      bridge: "2, 4, 8, 14, ... dizisinde bir sonraki terimi bulmak için hangi kuralı önce denemelisin?",
      rule: "Örüntü kuralı ararken sıra izlenir: önce ARDIŞIK FARKLAR, sonra ÇARPIM/ORAN, sonra KARMA (fark+çarpım birlikte), en son BASAMAK İŞLEMLERİ denenir.",
      why: [
        "En basit kural genellikle ardışık farktır (aritmetik dizi); bu yüzden ilk denenmesi gereken kuraldır.",
        "Fark sabit değilse, oran (çarpım) denenir; bu da geometrik bir örüntüye işaret edebilir.",
        "İkisi de tutmuyorsa, fark ve çarpımın birlikte kullanıldığı karma kurallar ya da basamaklara özgü işlemler devreye girer.",
      ],
      diagram: PatternRuleOrderDiagram(),
      diagramCaption: "Kural arama sırası: fark → çarpım/oran → karma → basamak işlemleri.",
      example: {
        prompt: "2, 4, 8, 14, 22, ... dizisinde kural nedir?",
        solutionLines: ["Farklar: 2,4,6,8 (sabit değil ama artışın kendisi kural)", "Karma kural: her adımda fark 2 artıyor"],
        answer: "Farkların kendisi 2'şer arttığı bir örüntü (sonraki terim 32).",
      },
      miniConclusion: "Kurallar en basitten en karmaşığa doğru sırayla denenir. Şimdi bir örüntüde tek bir kuralın yeterli olduğunu varsaymanın neden riskli olduğuna bakalım.",
      miniChallenge: {
        question: "Bir sayı örüntüsünde kural ararken ilk denenmesi gereken nedir?",
        answer: "Ardışık farklar (aritmetik kural).",
      },
    },
    {
      step: 4,
      title: "Tek Kural Varsayımı Tuzağı",
      pattern: "misconception",
      bridge: "2, 4, 8 dizisinde ×2 kuralı görülüyor — bu, sonraki terimin kesinlikle 16 olacağı anlamına gelir mi?",
      rule: "Bir örüntü BİRDEN ÇOK kurala uyabilir; yalnızca üç terimle bir kuralı KESİNLEŞTİRMEK risklidir. Kural, EN AZ dört terimle doğrulanmalıdır.",
      why: [
        "2, 4, 8 dizisi ×2 kuralına uysa da, aynı zamanda başka bir kurala (örneğin +2, +4 gibi artan farklara) da uyabilir.",
        "Yalnızca birkaç terime bakarak kesin karar vermek, sınavda kasıtlı olarak yerleştirilen çeldiricilere düşmeye yol açar.",
        "Bir kuralın doğruluğu, dizinin daha fazla teriminde de tutarlı çalıştığı görülerek doğrulanmalıdır.",
      ],
      diagram: SingleRuleTrapDiagram(),
      diagramCaption: "2,4,8 dizisi hem ×2 hem başka kurallara uyabilir; en az 4. terimle doğrulama şart.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"2, 4, 8 dizisinde açıkça ×2 kuralı var, bu yüzden sonraki terim kesinlikle 16'dır.\"",
        whyWrong: "Üç terim, bir kuralı kesinleştirmeye yetmez. Aynı üç terim (2,4,8) örneğin '+2, +4, +6...' gibi artan farklı bir kurala da uyabilir (bu durumda sonraki terim 8+8=16 değil, farklı çıkabilir). Kural, dördüncü bir terimle veya soru bağlamıyla doğrulanmalıdır.",
      },
      example: {
        prompt: "1, 2, 4 dizisinde hem ×2 hem de '+1, +2, +3...' kuralı denenebilir. Hangi ek bilgi kuralı netleştirir?",
        solutionLines: ["Dördüncü terimin verilmesi ya da sorunun bağlamı"],
        answer: "Dizinin dördüncü (veya daha fazla) teriminin verilmesi.",
      },
      miniConclusion: "Az terimle kural kesinleştirmek risklidir, en az dört terimle doğrulanmalı. Şimdi rakam bulmacalarına, farklı bir soru tipine geçelim.",
      miniChallenge: {
        question: "Bir örüntü kuralını kesinleştirmek için en az kaç terim gereklidir?",
        answer: "Dört (yalnızca üç terim yeterli değildir).",
      },
    },
    {
      step: 5,
      title: "Rakam/İşlem Bulmacaları",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: A7 + 5B = 132 işleminde A ve B rakamları nasıl bulunur?",
      rule: "Rakam bulmacalarında BASAMAK ve İŞLEM kısıtlarından (elde alma, birler/onlar basamağı) yola çıkılarak bilinmeyen rakamlar sırayla çözülür.",
      why: [
        "Toplama işleminde birler basamağındaki rakamlar, sonucun birler basamağını belirler; bu ilk kısıttır.",
        "Eğer birler basamağı toplamı 10'u geçiyorsa, bir sonraki basamağa 'elde' aktarılır; bu elde, onlar basamağı denklemine dahil edilmelidir.",
        "Bu şekilde basamak basamak ilerleyerek her bilinmeyen rakam sırayla çözülür.",
      ],
      diagram: DigitPuzzleDiagram(),
      diagramCaption: "A7+5B=132: birler basamağı 7+B=12(elde 1)→B=5; onlar basamağı A+5+1=13→A=7.",
      badges: ["kpss-sik"],
      example: {
        prompt: "A7 + 5B = 132 işleminde A ve B rakamları kaçtır?",
        solutionLines: ["Birler: 7+B, 2 ile bitmeli → B=5 (elde 1)", "Onlar: A+5+1=13 → A=7"],
        answer: "A=7, B=5.",
      },
      miniConclusion: "Basamak kısıtları sırayla uygulanarak rakamlar bulunur. Şimdi kişilerin sıralandığı mantık sorularına bakalım.",
      miniChallenge: {
        question: "3A + 2B = 71 işleminde birler basamağı A+B'nin sonucu 1 ile bitiyorsa, elde var mıdır?",
        answer: "Evet, A+B toplamı 11 veya daha büyükse elde 1 vardır.",
      },
    },
    {
      step: 6,
      title: "Mantıksal Sıralama ve Eşleştirme",
      pattern: "rule-first",
      bridge: "Üç kişinin hangi sırada durduğu ya da hangi rengi seçtiği verilen ipuçlarından nasıl çözülür?",
      rule: "Sıralama/eşleştirme sorularında verilenler bir TABLOYA dökülür; kesin ipucundan başlanıp koşullar tek tek uygulanarak çelişen hücreler ELENİR.",
      why: [
        "Bir tablo, kişi-özellik eşleşmelerini görsel olarak takip etmeyi kolaylaştırır; zihinde tutmak hataya açıktır.",
        "Kesin bir ipucu (örneğin 'X kesinlikle mavi seçti') tabloda doğrudan işaretlenip diğer olasılıkları otomatik olarak eler.",
        "Her yeni koşul, tablodaki bazı hücreleri çelişkili hâle getirir; bu hücreler çizilerek olasılıklar daraltılır.",
      ],
      diagram: OrderingMatchingDiagram(),
      diagramCaption: "Kişi-özellik tablosu: kesin ipucundan başlanır, çelişen hücreler elenir.",
      badges: ["temel-kural"],
      example: {
        prompt: "Ali, Veli'den daha uzun; Veli en kısa değilse, üç kişi arasında en kısa kimdir?",
        solutionLines: ["Ali>Veli ve Veli en kısa değil"],
        answer: "Üçüncü kişi en kısadır.",
      },
      miniConclusion: "Tablo ve eleme, sıralama sorularının standart aracıdır. Şimdi bu tür sorularda sık karışan bir yön ifadesine bakalım.",
      miniChallenge: {
        question: "Sıralama sorularında ilk adım ne olmalıdır?",
        answer: "Verilenleri bir tabloya dökmek.",
      },
    },
    {
      step: 7,
      title: "Sıralama Yönü Karışıklığı",
      pattern: "misconception",
      bridge: "\"A, B'nin önünde\" ile \"A, B'den önce geldi\" ifadeleri aynı şeyi mi anlatır?",
      rule: "\"A, B'NİN ÖNÜNDE\" konumsal bir ifadedir (A, B'den daha ileride/yukarıda bir sırada). \"A, B'DEN ÖNCE\" ise genellikle ZAMANSAL bir ifadedir (A daha erken gerçekleşti). Bu iki ifade türü baştan netleştirilmelidir.",
      why: [
        "\"Önünde\" bir mekânsal/sıra ilişkisini tarif eder — kuyrukta kimin daha ileride olduğunu anlatır.",
        "\"Önce\" ise çoğunlukla zamansal bir sıralamayı tarif eder — hangi olayın daha erken gerçekleştiğini anlatır.",
        "Bu iki ifade karıştırılırsa, kurulan sıralama tablosu tamamen yanlış yönde ilerler.",
      ],
      diagram: OrderingDirectionTrapDiagram(),
      diagramCaption: "\"Önünde\" konum/sıra ifadesi; \"önce\" genellikle zaman ifadesidir — karıştırılmamalı.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'A, B'nin önünde' ile 'A, B'den önce geldi' aynı anlama gelir, ikisi de A'nın B'den önce olduğunu söyler.\"",
        whyWrong: "Bu ifadeler bağlama göre farklı yönler ifade edebilir (konum vs zaman). Soru metnindeki tanım baştan sabitlenmeden bu ifadeleri aynı kabul etmek, sıralamayı ters kurmaya yol açabilir.",
      },
      example: {
        prompt: "Bir kuyrukta \"A, B'nin önünde\" ifadesi verilmişse, kuyruğun başına kim daha yakındır?",
        solutionLines: ["Önünde olmak, kuyrukta daha ileride/başa yakın olmaktır."],
        answer: "A, kuyruğun başına B'den daha yakındır.",
      },
      miniConclusion: "Yön ifadeleri baştan netleştirilmeli, karıştırılmamalıdır. Şimdi nesneler arası ağırlık ilişkilerini çözen terazi problemlerine bakalım.",
      miniChallenge: {
        question: "\"A, B'den önce bitirdi\" ifadesi genellikle neyi anlatır?",
        answer: "Zamansal sırayı (A, B'den daha erken bitirdi).",
      },
    },
    {
      step: 8,
      title: "Terazi/Denklik ve Kurallı İşlem",
      pattern: "rule-first",
      bridge: "1 elma 2 armuda, 1 armut 3 eriğe eşitse, 1 elma kaç erik eder?",
      rule: "Terazi/denklik problemlerinde nesneler arası ağırlık ilişkileri EŞİTLİK (denklem) olarak yazılıp zincirleme çözülür. Kurallı (tanımlı) işlem sorularında ise verilen sembol kuralı, işlem sırasına ve parantez önceliğine uyularak AYNEN uygulanır.",
      why: [
        "Bir birim (örneğin erik) referans seçilirse, diğer tüm nesneler bu birim cinsinden ifade edilebilir.",
        "1 elma=2 armut ve 1 armut=3 erik olduğundan, 1 elma=2×3=6 erik zincirleme çarpımıyla bulunur.",
        "Kurallı işlemde ise (MAT-18'deki tanımlı işlem mantığıyla) sembolün kuralı harfiyen uygulanır; iç içe ifadelerde en içteki işlemden dışa doğru gidilir.",
      ],
      diagram: ScaleEquationDiagram(),
      diagramCaption: "1 elma=2 armut=2×3 erik=6 erik (birim seçilip zincirleme eşitlik kurulur).",
      example: {
        prompt: "1 kalem 3 silgiye, 1 silgi 2 kaleme değil 2 ataşa eşitse, 1 kalem kaç ataş eder?",
        solutionLines: ["1 kalem=3 silgi", "1 silgi=2 ataş → 3 silgi=6 ataş"],
        answer: "6 ataş.",
      },
      miniConclusion: "Terazi problemleri birim seçip zincirleme eşitlik kurar; kurallı işlemler sembolü aynen uygular. Şimdi mantık sorularında 'her zaman/asla' gibi kesin ifadelerin nasıl test edildiğine bakalım.",
      miniChallenge: {
        question: "1 kutu 4 topa, 1 top 5 miskete eşitse, 1 kutu kaç misket eder?",
        answer: "20 misket (4×5).",
      },
    },
    {
      step: 9,
      title: "\"Her Zaman/Asla\" İfadelerinin Çürütülmesi",
      pattern: "worked-question",
      bridge: "Bir mantık sorusunda \"iki basamaklı her sayı çift ise karesi de çifttir\" gibi bir iddia doğru mudur?",
      rule: "\"Her zaman/asla/kesinlikle\" içeren iddialar, TEK bir KARŞI ÖRNEKLE çürütülebilir; bu tür ifadelerin doğruluğu çoğu durumda değil, İSTİSNASIZ tüm durumlarda geçerli olmalıdır.",
      why: [
        "'Her zaman doğru' bir iddia, yalnızca TEK bir istisna bulunduğunda bile yanlış sayılır.",
        "Bu yüzden bu tür ifadeleri değerlendirirken, iddiayı çürütecek bir karşı örnek aramak en hızlı yoldur.",
        "Çoğu durumda doğru olması, iddianın 'her zaman' doğru olduğu anlamına gelmez — sınav bu farkı doğrudan test eder.",
      ],
      diagram: AlwaysNeverTrapDiagram(),
      diagramCaption: "\"Her zaman doğrudur\" iddiası tek bir karşı örnekle çürür; istisnasız olmalıdır.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"İki asal sayının toplamı her zaman çifttir\" iddiası doğru mudur?",
        solutionLines: ["2 asaldır ve tek asal çift sayıdır", "2+3=5 (tek sayı) bir karşı örnektir"],
        answer: "Yanlıştır (2+3=5 tek sayı, karşı örnek).",
      },
      miniConclusion: "Bir karşı örnek, 'her zaman' iddiasını çürütmeye yeter. Son olarak zaman baskısı altında kullanılan bir stratejiye bakalım.",
      miniChallenge: {
        question: "\"Ardışık iki sayının çarpımı her zaman çifttir\" iddiası doğru mudur?",
        answer: "Evet, doğrudur (ardışık iki sayıdan biri mutlaka çifttir, karşı örnek yoktur).",
      },
    },
    {
      step: 10,
      title: "Zaman Yönetimi: Şıklardan Geri Gitme",
      pattern: "worked-question",
      bridge: "Bir mantık sorusu doğrudan çözümde çok uzun sürüyorsa, alternatif bir yol var mıdır?",
      rule: "Soru uzun sürüyorsa, ŞIKLARDAN GERİ GİDİLİR: her seçenek sırayla verilen koşullara sokulur, çelişki çıkaran şıklar elenir; tüm koşulları sağlayan tek şık cevaptır.",
      why: [
        "Bazı mantık sorularının doğrudan (ileri yönde) çözümü uzun sürebilir, oysa şıklar sınırlı ve somuttur.",
        "Her şıkkı sırayla koşullara sokup test etmek, doğrudan çözümden çok daha hızlı olabilir.",
        "Bu yöntem özellikle zaman baskısı altında, karmaşık koşullu sorularda pratik bir kısayoldur.",
      ],
      diagram: BacktrackStrategyDiagram(),
      diagramCaption: "Her şık sırayla koşullara sokulur; çelişki çıkaran elenir, kalan tek şık cevaptır.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Bir soruda \"toplamı 20 olan ve biri diğerinin 3 katı olan iki sayı\" isteniyor, şıklarda (5,15) var. Bu şık koşulu sağlar mı?",
        solutionLines: ["5+15=20 (toplam koşulu sağlanır)", "15, 5'in 3 katıdır (oran koşulu sağlanır)"],
        answer: "Evet, (5,15) şıkkı her iki koşulu da sağlar.",
      },
      miniConclusion: "Sayısal Mantık konusunu tamamladın! Konunun formülsüz doğasından evrensel stratejiye, örüntü/rakam/sıralama/terazi sorularından 'her zaman' ifadelerinin çürütülmesine ve zaman yönetimine kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Bir soru çok uzun sürüyorsa hangi alternatif strateji denenir?",
        answer: "Şıklardan geri giderek her birini koşullarda test etmek.",
      },
    },
  ],
  finalSummary: [
    "Sayısal mantık formül değil, sistematik yöntem konusudur: düzenli gösterim + eleme.",
    "Evrensel strateji: düzenli göster → kesin bilgiden başla → eleme yap → kalan tek olasılık cevaptır.",
    "Örüntü kuralı arama sırası: önce fark, sonra çarpım/oran, sonra karma, en son basamak işlemleri.",
    "Bir örüntü birden çok kurala uyabilir; en az dört terimle doğrulanmalıdır.",
    "Rakam bulmacaları basamak/elde kısıtlarından sırayla çözülür.",
    "Sıralama-eşleştirme sorularında tablo kurulur, kesin ipucundan başlanıp çelişenler elenir.",
    "\"Önünde\" (konum) ile \"önce\" (zaman) ifadeleri karıştırılmamalıdır.",
    "Terazi problemlerinde birim seçilip zincirleme eşitlik kurulur; kurallı işlemde sembol aynen uygulanır.",
    "\"Her zaman/asla\" iddiaları tek bir karşı örnekle çürütülebilir.",
    "Uzun süren sorularda şıklardan geri gidip koşullarda test etmek etkili bir stratejidir.",
  ],
};
