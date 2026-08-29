import {
  DefinitelyTrapDiagram,
  DefinitelyVsPossiblyDiagram,
  FamilyTreeWorkedDiagram,
  GroupingTimeManagementDiagram,
  MatchingWorkedDiagram,
  NatureOfVerbalLogicDiagram,
  OrderingDiagram,
  OrderingDirectionTrapDiagram,
  PositiveNegativeClueDiagram,
  UniversalStrategyVerbalDiagram,
} from "../diagrams/sozel-mantik-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-04-sozel-mantik.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → rule-first(2) → discovery(3) →
 * misconception(4) → worked-question(5) → rule-first(6) → rule-first(7) →
 * misconception(8) → worked-question(9) → worked-question(10) — art arda en
 * fazla 2 aynı pattern (1,2 / 6,7 / 9,10).
 */
export const trk04SozelMantikLesson: LessonContent = {
  hero: {
    title: "Sözel Mantık",
    oneLiner:
      "İkinci en yüksek ağırlıklı Türkçe konusu — ama ezber formülü yoktur. Kazanan tek şey verilen öncülleri düzenli göstermek ve sistematik eleme yapmaktır.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Sözel Mantığın Doğası",
      pattern: "rule-first",
      rule: "Sözel mantık, verilen sözel koşullardan (öncüllerden) KESİN sonuçlara ulaşmayı gerektiren bir soru grubudur; ezberlenecek bir formülü yoktur.",
      why: [
        "Bu sorularda hazır bir denklem ya da formül aranmaz; verilen ipuçlarından mantıksal ADIM ADIM ilerlenir.",
        "Sorular sıralama, eşleştirme, gruplama, konumlandırma ve kan bağı gibi farklı görünse de hepsi aynı akıl yürütme mantığını paylaşır.",
        "Son yıllarda bu konunun KPSS Türkçe testindeki ağırlığı artmıştır; yorum gücünü doğrudan ölçer.",
      ],
      diagram: NatureOfVerbalLogicDiagram(),
      diagramCaption: "Formül yok; öncüllerden kesin sonuca sistematik akıl yürütmeyle ulaşılır.",
      badges: ["temel-kural"],
      example: {
        prompt: "Sözel mantık sorularında hazır bir formül aranmalı mıdır?",
        solutionLines: ["Bu soru grubu sayısal/sözel bir formüle değil, akıl yürütmeye dayanır."],
        answer: "Hayır — verilen öncüllerden sistematik biçimde sonuca ulaşılır.",
      },
      miniConclusion: "Bu konu formül değil, sistematik akıl yürütme konusudur. Şimdi tüm soru tiplerinde işe yarayan evrensel stratejiye bakalım.",
      miniChallenge: {
        question: "Sözel mantık sorularını çözmenin anahtarı ezber midir?",
        answer: "Hayır, sistematik akıl yürütme ve düzenli gösterimdir.",
      },
    },
    {
      step: 2,
      title: "Evrensel Çözüm Stratejisi",
      pattern: "rule-first",
      bridge: "Sıralama, eşleştirme, kan bağı gibi çok farklı görünen soru tiplerinin ortak bir çözüm iskeleti var mı?",
      rule: "Evrensel strateji dört adımdır: (1) koşulları SEMBOL/TABLO/ŞEMA ile göster, (2) KESİN (tek olasılıklı) ipucundan başla, (3) OLUMSUZ ipuçlarıyla ele, (4) kalan tek olasılık cevaptır.",
      why: [
        "Koşulları görselleştirmek, zihinde tutmaya çalışmaktan doğan hataları önler.",
        "\"Yalnız\", \"hemen\", \"en\" gibi ifadeler genellikle tek bir olasılığa işaret eden GÜÇLÜ ipuçlarıdır; çözüme buradan başlanır.",
        "Olumsuz ipuçları (\"X, Y'nin yanında değil\") doğrudan bir yerleşim vermez, yalnızca yanlış olasılıkları eler.",
      ],
      diagram: UniversalStrategyVerbalDiagram(),
      diagramCaption: "Şema/tabloya dök → kesin ipucundan başla → olumsuzla ele → kalan tek olasılık cevaptır.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"X, tam ortada oturuyor\" gibi bir ipucu ile \"Y, Z'nin yanında değil\" ipucundan hangisiyle başlanmalıdır?",
        solutionLines: ["\"Tam ortada\" tek bir olasılığa işaret eden kesin bir ipucudur."],
        answer: "\"X, tam ortada oturuyor\" ipucuyla başlanmalıdır (kesin, tek olasılıklı).",
      },
      miniConclusion: "Dört adımlı iskelet tüm soru tiplerinin temelidir. Şimdi bu stratejiyi sıralama sorularında uygulayalım.",
      miniChallenge: {
        question: "Evrensel stratejinin ilk adımı nedir?",
        answer: "Koşulları sembol/tablo/şema ile görselleştirmek.",
      },
    },
    {
      step: 3,
      title: "Sıralama Soruları",
      pattern: "discovery",
      bridge: "\"A, B'nin önünde; C, A'nın arkasında\" ipuçlarından üç kişinin sırasını nasıl çıkarırsın?",
      rule: "Sıralama sorularında kişi/nesneler bir EKSEN üzerinde konumlandırılır; her koşul bu eksende bir kısıt olarak işaretlenir.",
      why: [
        "\"A, B'nin önünde\" ipucu, A'nın eksende B'den daha ileri bir konumda olduğunu söyler.",
        "\"C, A'nın arkasında\" ipucu ise C'nin A'dan daha geride olduğunu ekler.",
        "Bu iki koşul birleştirildiğinde tek bir sıra (A-B-C ya da benzeri) ortaya çıkar; koşullar arttıkça sıra daha da netleşir.",
      ],
      diagram: OrderingDiagram(),
      diagramCaption: "\"A, B'nin önünde; C, A'nın arkasında\" → koşullar eksene dökülünce sıra netleşir.",
      example: {
        prompt: "\"X, Y'den daha uzun; Z, X'ten daha uzun\" ipuçlarından en uzun kimdir?",
        solutionLines: ["Z>X>Y sırası ortaya çıkar."],
        answer: "Z (en uzun).",
      },
      miniConclusion: "Sıralama, koşulları bir eksene dökmekle çözülür. Şimdi \"önünde/önce\" gibi ifadelerin yönünün nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "\"A, B'den daha ağır; B, C'den daha ağır\" ipuçlarından en hafif kimdir?",
        answer: "C (en hafif).",
      },
    },
    {
      step: 4,
      title: "Sıralama Yönü Karışıklığı",
      pattern: "misconception",
      bridge: "\"A, B'nin önünde\" derken bu, kuyrukta mı, masada mı, hangi yöne göre \"önde\" demektir?",
      rule: "Sıralama ifadelerinin (\"önünde\", \"önce\") yönü SORUNUN BAŞINDA netleştirilmeli ve tüm koşullara AYNI yön kabulüyle uygulanmalıdır; yarı yolda yön değiştirmek sıralamayı TERSİNE çevirir.",
      why: [
        "\"Önünde\" bir kuyrukta \"daha başa yakın\" anlamına gelirken, başka bir düzende farklı bir konumu işaret edebilir.",
        "Sorunun başında hangi yönün \"ön\" kabul edildiği belirlenmezse, sonraki koşullar yanlış yönde uygulanabilir.",
        "Bir kez yön seçildikten sonra TÜM koşullar bu aynı yön kabulüyle işlenmelidir; ortada yön değiştirmek tüm sıralamayı bozar.",
      ],
      diagram: OrderingDirectionTrapDiagram(),
      diagramCaption: "Yön baştan sabitlenmezse ters okunur; tüm koşullar aynı yön kabulüyle uygulanmalıdır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'Önünde' ifadesinin yönü her koşulda kendiliğinden bellidir, ayrıca sabitlemeye gerek yoktur.\"",
        whyWrong: "Yön (\"ön\" hangi taraf) bağlama göre değişebilir. Sorunun başında bu yön netleştirilip TÜM koşullara aynı kabulle uygulanmazsa, sıralama yarı yolda tersine dönebilir.",
      },
      example: {
        prompt: "Bir sırada \"A, B'nin önünde\" derken \"ön\" kuyruğun başı olarak kabul edilmişse, bu kabul sıralamanın geri kalanında değiştirilebilir mi?",
        solutionLines: ["Yön tutarlılığı bozulursa sıralama yanlış çıkar."],
        answer: "Hayır, aynı yön kabulü sonuna kadar korunmalıdır.",
      },
      miniConclusion: "Yön baştan sabitlenip sonuna kadar korunmalıdır. Şimdi kim-hangi-özellik ilişkilerini kuran eşleştirme sorularına bakalım.",
      miniChallenge: {
        question: "Sıralama sorularında yön ne zaman belirlenmelidir?",
        answer: "Sorunun en başında, ve tüm koşullarda aynı kalmalıdır.",
      },
    },
    {
      step: 5,
      title: "Eşleştirme Sorusu",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: 3 kişiden hangisi doktordur?",
      rule: "Eşleştirme sorularında kişi-özellik ilişkileri bir TABLOYA dökülür; kesin ipucundan başlanıp koşullar tek tek uygulanarak çelişen hücreler ELENİR.",
      why: [
        "Bir tablo, kim-hangi meslek/renk/şehir eşleşmelerini görsel olarak takip etmeyi kolaylaştırır.",
        "Kesin bir ipucu (\"Ali kesinlikle doktordur\") tabloda doğrudan işaretlenip diğer olasılıkları otomatik olarak eler.",
        "Her yeni koşul bazı hücreleri çelişkili hâle getirir; bu hücreler çizilerek olasılıklar daraltılır.",
      ],
      diagram: MatchingWorkedDiagram(),
      diagramCaption: "Kişi-meslek tablosu: kesin ipucundan başlanır, çelişen hücreler elenir.",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Ali mühendis değildir. Veli doktor değildir. Can mühendistir.\" ipuçlarından Ali'nin mesleği nedir?",
        solutionLines: ["Can mühendis olduğundan Ali mühendis olamaz (zaten değil), geriye doktor/öğretmen kalır.", "Veli doktor değilse, doktor Ali'dir."],
        answer: "Ali doktordur.",
      },
      miniConclusion: "Tablo ve eleme, eşleştirme sorularının standart aracıdır. Şimdi olumlu ve olumsuz ipuçlarının nasıl farklı kullanıldığına bakalım.",
      miniChallenge: {
        question: "Eşleştirme sorularında ilk adım ne olmalıdır?",
        answer: "Kişi-özellik ilişkilerini bir tabloya dökmek.",
      },
    },
    {
      step: 6,
      title: "Olumlu vs Olumsuz İpucu",
      pattern: "rule-first",
      bridge: "\"X doktordur\" ile \"X doktor değildir\" ipuçları çözümde aynı şekilde mi kullanılır?",
      rule: "Olumlu ipucu (\"X doktordur\") DOĞRUDAN bir yerleşim verir. Olumsuz ipucu (\"X doktor değildir\") ise yerleştirme yapmaz, yalnızca bir olasılığı ELER.",
      why: [
        "Olumlu bir ipucu kesin bir bilgi taşıdığından, tabloya hemen ve doğrudan işlenebilir.",
        "Olumsuz bir ipucu ise yalnızca \"bu değil\" der; X'in gerçekte ne olduğunu söylemez, yalnızca bir olasılığı devre dışı bırakır.",
        "Olumsuz ipucunu olumlu gibi kullanıp doğrudan bir yerleşim çıkarmaya çalışmak, sözel mantığın en sık yapılan hatalarından biridir.",
      ],
      diagram: PositiveNegativeClueDiagram(),
      diagramCaption: "Olumlu ipucu doğrudan yerleştirir; olumsuz ipucu yalnızca eler.",
      example: {
        prompt: "\"Ali doktor değildir\" ipucundan Ali'nin mesleği kesin olarak çıkarılabilir mi?",
        solutionLines: ["Bu ipucu yalnızca doktorluk olasılığını eler."],
        answer: "Hayır, yalnızca Ali'nin doktor OLMADIĞI çıkarılır; gerçek mesleği başka ipuçlarıyla belirlenir.",
      },
      miniConclusion: "Olumlu yerleştirir, olumsuz eler. Şimdi konunun en kritik ayrımına, \"kesinlikle doğrudur\" ile \"olabilir\" arasındaki farka bakalım.",
      miniChallenge: {
        question: "\"Y, kırmızı arabaya sahip değildir\" ipucu ne işe yarar?",
        answer: "Yalnızca kırmızı araba olasılığını eler, Y'nin gerçek arabasını söylemez.",
      },
    },
    {
      step: 7,
      title: "\"Kesinlikle Doğrudur\" vs \"Olabilir\"",
      pattern: "rule-first",
      bridge: "Bir ifade birden fazla olası dizilime uyuyorsa, bu ifade \"kesinlikle doğru\" mudur, yoksa yalnızca \"olabilir\" mi?",
      rule: "\"Kesinlikle doğrudur\": ifade TÜM olası dizilimlerde geçerlidir. \"Olabilir\": ifade EN AZ BİR dizilimde geçerlidir. Bu ayrım hangi sorunun sorulduğuna göre cevabı tamamen değiştirir.",
      why: [
        "Bir koşul kümesi bazen birden fazla geçerli diziliş (olasılık) bırakabilir.",
        "Bir ifade bu olası dizilişlerin HEPSİNDE doğruysa, o ifade kesinlikle doğrudur — hiçbir istisna yoktur.",
        "Ama ifade yalnızca dizilişlerden BİRİNDE doğruysa, bu yalnızca \"olabilir\" demektir; kesin değildir.",
      ],
      diagram: DefinitelyVsPossiblyDiagram(),
      diagramCaption: "Kesinlikle doğru: tüm dizilimlerde geçerli. Olabilir: en az bir dizilimde geçerli.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir kısıt kümesi iki farklı diziliş bırakıyor ve bu iki dizilimde de \"A ortada oturuyor\" doğruysa, bu ifade kesin midir?",
        solutionLines: ["İfade her iki olası dizilimde de geçerli."],
        answer: "Evet, kesinlikle doğrudur (tüm dizilimlerde geçerli).",
      },
      miniConclusion: "Kesin, tüm dizilimlerde; olabilir, en az birinde geçerlidir. Şimdi bu ayrımın nasıl bir tuzağa dönüştüğüne bakalım.",
      miniChallenge: {
        question: "Bir ifade yalnızca olası dizilimlerin birinde doğruysa bu ifade ne olarak adlandırılır?",
        answer: "\"Olabilir\" (kesin değildir).",
      },
    },
    {
      step: 8,
      title: "Kesin Doğru Tuzağı",
      pattern: "misconception",
      bridge: "\"A her zaman ortada oturur\" iddiasını doğrulamak için kaç dizilimi kontrol etmen gerekir?",
      rule: "Bir ifadenin \"kesinlikle doğru\" olduğunu söylemek için TÜM olası dizilimler kontrol edilmelidir; TEK bir KARŞI dizilim bile bu iddiayı ÇÜRÜTMEYE yeter.",
      why: [
        "Bir koşul kümesi birden fazla geçerli dizilime izin veriyorsa, bunlardan yalnızca birkaçına bakıp \"kesin\" demek YETERSİZ bir kontrolüdür.",
        "Kontrol edilmeyen bir dizilimde ifade yanlış çıkabilir; bu tek istisna bile ifadeyi \"kesin\" olmaktan çıkarır.",
        "Bu yüzden \"kesinlikle doğru/yanlış\" sorularında acele karar vermeden ÖNCE mümkün olan tüm dizilimler taranmalıdır.",
      ],
      diagram: DefinitelyTrapDiagram(),
      diagramCaption: "3 dizilimden birinde A kenarda oturuyorsa, \"A her zaman ortada\" iddiası tek bu dizilimle çürür.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İlk denediğim iki dizilimde de A ortada oturuyor, bu yüzden 'A her zaman ortada oturur' kesinlikle doğrudur.\"",
        whyWrong: "Yalnızca birkaç dizilime bakmak yeterli değildir. Kontrol edilmeyen bir dizilimde ifade yanlış çıkabilir; \"kesinlikle doğru\" demeden önce TÜM olası dizilimler taranmalıdır.",
      },
      example: {
        prompt: "Bir soruda 4 farklı geçerli dizilim varsa ve bir ifade bunlardan yalnızca 3'ünde doğruysa, bu ifade kesinlikle doğru mudur?",
        solutionLines: ["Bir dizilimde yanlış çıktığından istisnasız değildir."],
        answer: "Hayır, yalnızca \"olabilir\" düzeyindedir (kesin değildir).",
      },
      miniConclusion: "Kesinlik iddiası tüm dizilimlerin kontrolünü gerektirir. Şimdi kan bağı sorularında aile ağacı kurmayı öğrenelim.",
      miniChallenge: {
        question: "Bir ifadeyi çürütmek için kaç karşı örnek yeterlidir?",
        answer: "Bir tane (tek bir karşı dizilim).",
      },
    },
    {
      step: 9,
      title: "Kan Bağı Sorusu",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Babamın tek kız kardeşinin oğlu\" bana göre kimdir?",
      rule: "Kan bağı (akrabalık) sorularında ilişkiler bir AİLE AĞACI şeklinde adım adım çizilir; her akrabalık ifadesi ağaca bir düğüm/bağlantı olarak eklenir.",
      why: [
        "\"Babamın kız kardeşi\" ifadesi doğrudan halamı işaret eder; bu ilk düğümdür.",
        "\"Halamın oğlu\" ifadesi ise halamdan çıkan bir sonraki düğümdür.",
        "Bu adım adım ilerleyen ağaç sayesinde, karmaşık görünen akrabalık ilişkisi netleşir: halamın oğlu, benim kuzenimdir.",
      ],
      diagram: FamilyTreeWorkedDiagram(),
      diagramCaption: "Baba → kız kardeşi (halam) → halamın oğlu = kuzenim. Aile ağacı adım adım kurulur.",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Annemin annesinin kızı (kendisi hariç)\" kimdir?",
        solutionLines: ["Annemin annesi benim anneannem; onun kızı (annem hariç) teyzemdir."],
        answer: "Teyzem.",
      },
      miniConclusion: "Kan bağı soruları aile ağacı çizilerek adım adım çözülür. Son olarak gruplama/konumlandırma sorularına ve zaman yönetimine bakalım.",
      miniChallenge: {
        question: "\"Babamın oğlu (ben değilim)\" kimdir?",
        answer: "Erkek kardeşim.",
      },
    },
    {
      step: 10,
      title: "Gruplama, Konumlandırma ve Zaman Yönetimi",
      pattern: "worked-question",
      bridge: "Masaya/oda düzenine yerleştirme soruları uzun sürüyorsa, hızlıca çözmenin bir yolu var mıdır?",
      rule: "Gruplama ve konumlandırma sorularında düzen bir ŞEKLE (masa, oda, kat planı) dökülür. Soru uzun sürüyorsa, ŞIKLAR sırayla koşullara sokularak test edilir; çelişki çıkaran şık ELENİR.",
      why: [
        "Bir masa ya da oda düzenini kafada tutmak yerine kâğıda çizmek, koşulların birbirini nasıl etkilediğini görünür kılar.",
        "Karmaşık bir gruplama sorusunda doğrudan çözüm uzarsa, sınırlı sayıdaki şıkları tek tek koşullara sokup test etmek daha hızlı olabilir.",
        "Bu, zaman baskısı altında kullanılan pratik bir yedek stratejidir; garantili soruları güvenceye almak için değişken güçlükteki bu soruları zamanında bırakmak da stratejik bir tercihtir.",
      ],
      diagram: GroupingTimeManagementDiagram(),
      diagramCaption: "Düzeni şekle dök; uzun sürerse şıkları koşullarda test ederek ele.",
      example: {
        prompt: "4 kişi yuvarlak bir masaya oturuyor ve bir soru şıklarda 4 farklı oturma düzeni sunuyorsa, en hızlı çözüm yolu nedir?",
        solutionLines: ["Her şıkkı verilen koşullara sırayla sokup test etmek."],
        answer: "Şıkları tek tek koşullarla test edip çelişeni elemek.",
      },
      miniConclusion: "Sözel Mantık konusunu tamamladın! Konunun formülsüz doğasından evrensel stratejiye, sıralama ve eşleştirmeden kesin/olabilir ayrımına, kan bağından zaman yönetimine kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Bir soru çok uzun sürüyorsa hangi alternatif strateji denenir?",
        answer: "Şıkları sırayla koşullarda test edip çelişeni elemek.",
      },
    },
  ],
  finalSummary: [
    "Sözel mantık formül değil, öncüllerden kesin sonuç çıkaran sistematik akıl yürütme konusudur.",
    "Evrensel strateji: koşulları şema/tabloya dök → kesin ipucundan başla → olumsuzla ele → kalan cevaptır.",
    "Sıralama sorularında koşullar bir eksene dökülür; yön baştan sabitlenip sonuna kadar korunmalıdır.",
    "Eşleştirme sorularında kişi-özellik ilişkileri tabloya dökülür, kesin ipucundan başlanıp çelişenler elenir.",
    "Olumlu ipucu doğrudan yerleştirir; olumsuz ipucu yalnızca eler, kendisi bir yerleşim vermez.",
    "\"Kesinlikle doğru\" tüm dizilimlerde geçerlidir; \"olabilir\" en az bir dizilimde geçerlidir.",
    "\"Kesinlikle doğru\" demeden önce tüm olası dizilimler kontrol edilmelidir; tek bir karşı örnek iddiayı çürütür.",
    "Kan bağı soruları aile ağacı çizilerek adım adım çözülür.",
    "Uzun süren sorularda şıkları koşullarda test etmek etkili bir zaman yönetimi stratejisidir.",
  ],
};
