import {
  CircularVsLinearDiagram,
  CombinationRelationDiagram,
  ComplementAtLeastOneDiagram,
  CountingPrincipleDiagram,
  DisjointIndependentDiagram,
  PermCombDecisionDiagram,
  PermutationBasicDiagram,
  ProbabilityDefinitionDiagram,
  RepeatedPermutationDiagram,
  WithWithoutReplacementDiagram,
} from "../diagrams/permutasyon-kombinasyon-olasilik-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-15-permutasyon-kombinasyon-olasilik.md'den elle türetildi (bilgi kaybı yok).
 * 3 alt konu (15.1 Sayma/Permütasyon, 15.2 Kombinasyon, 15.3 Olasılık).
 * Pattern sırası: rule-first(1) → discovery(2) → misconception(3) →
 * rule-first(4) → rule-first(5) → misconception(6) → rule-first(7) →
 * rule-first(8) → worked-question(9) → misconception(10) — art arda en fazla
 * 2 aynı pattern (4,5 ve 7,8).
 */
export const mat15PermutasyonKombinasyonOlasilikLesson: LessonContent = {
  hero: {
    title: "Permütasyon, Kombinasyon ve Olasılık",
    oneLiner:
      "İki sayma ilkesi (toplama, çarpma) üzerine kurulan bu konu, sıralamanın önemli olup olmadığı tek ayrımla permütasyon ve kombinasyona, oran mantığıyla da olasılığa açılır.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Sayma İlkeleri",
      pattern: "rule-first",
      rule: "Toplama ilkesi: bir iş 'YA A YA B' yoluyla yapılıyorsa toplam yol sayısı a+b'dir (ayrık seçenekler). Çarpma ilkesi: bir iş 'ÖNCE A SONRA B' adımıyla yapılıyorsa toplam yol sayısı a×b'dir (ardışık adımlar).",
      why: [
        "Bir işi yapmanın birbirinden BAĞIMSIZ birkaç YOLU varsa, bu yollar birbirini dışladığından toplanır.",
        "Bir iş birbirini takip eden ADIMLARDAN oluşuyorsa, her adımın seçenek sayısı bir öncekiyle çarpılır.",
        "Bu iki ilke, permütasyon ve kombinasyondaki tüm formüllerin temelini oluşturur.",
      ],
      diagram: CountingPrincipleDiagram(),
      diagramCaption: "\"ya/veya\" → topla; \"önce...sonra\" → çarp.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir öğrenci 3 kalem veya 2 silgiden birini seçecek, sonra 4 defterden birini alacaksa toplam kaç seçenek vardır?",
        solutionLines: ["Kalem/silgi seçimi: 3+2=5 (ya/veya)", "Defter seçimiyle çarpılır: 5×4"],
        answer: "20.",
      },
      miniConclusion: "Ayrık seçenekler toplanır, ardışık adımlar çarpılır. Şimdi bu çarpma ilkesinin sıralamaya nasıl uygulandığına bakalım.",
      miniChallenge: {
        question: "3 gömlek ve 2 pantolonla kaç farklı kombin yapılır?",
        answer: "6 (3×2, ardışık seçim).",
      },
    },
    {
      step: 2,
      title: "Permütasyon Temeli",
      pattern: "discovery",
      bridge: "3 kişinin 3 koltuğa kaç farklı şekilde oturabileceğini çarpma ilkesiyle bulmayı dene.",
      rule: "n elemanın tümünün sıralanış sayısı n!'dir. n elemandan r tanesinin sıralı seçimi (permütasyonu) P(n,r) = n!/(n−r)!'dir.",
      why: [
        "İlk koltuğa 3, ikinciye kalan 2, üçüncüye kalan 1 kişi oturabilir: 3×2×1=3!.",
        "Her adımda bir önceki seçimden geriye kalanlar arasından seçim yapılır, bu da çarpma ilkesinin bir sonucudur.",
        "Yalnızca r tanesi seçilip sıralanacaksa, kalan (n−r) elemanın sıralanışı formülden bölünerek çıkarılır: n!/(n−r)!.",
      ],
      diagram: PermutationBasicDiagram(),
      diagramCaption: "3 kişi 3 koltuğa 3!=6 şekilde oturur; r'li seçimde P(n,r)=n!/(n−r)!.",
      example: {
        prompt: "5 kişiden 2'si sıralı olarak (1. ve 2. sıra) seçilecekse kaç farklı seçim vardır?",
        solutionLines: ["P(5,2) = 5!/3!"],
        answer: "20.",
      },
      miniConclusion: "Sıralı seçim çarpma ilkesinin doğal bir sonucudur. Şimdi yuvarlak bir masada oturma düzeninin neden farklı hesaplandığına bakalım.",
      miniChallenge: {
        question: "4 kişinin tamamı düz bir sırada kaç farklı şekilde dizilir?",
        answer: "24 (4!).",
      },
    },
    {
      step: 3,
      title: "Dairesel vs Düz Permütasyon",
      pattern: "misconception",
      bridge: "Yuvarlak bir masaya oturan n kişi için de düz sıradaki gibi n! mi kullanılır?",
      rule: "Düz sırada n! kullanılır; ancak DAİRESEL (yuvarlak masa) permütasyonda bir kişi SABİTLENİR ve (n−1)! kullanılır.",
      why: [
        "Düz sırada A-B-C ile B-C-A farklı dizilimler sayılır çünkü baş ve son belli bir noktadır.",
        "Yuvarlak masada ise A-B-C dizilimi döndürüldüğünde B-C-A ile AYNI oturma düzenidir.",
        "Bu fazla sayımı önlemek için bir kişi referans noktası olarak sabitlenir, geri kalan (n−1) kişi sıralanır.",
      ],
      diagram: CircularVsLinearDiagram(),
      diagramCaption: "Düz sırada n! (baş-son belli); yuvarlak masada (n−1)! (bir kişi sabit referans).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Yuvarlak masada da 5 kişi oturuyorsa 5! farklı düzen vardır, tıpkı düz sırada olduğu gibi.\"",
        whyWrong: "Yuvarlak masada dönüşle elde edilen aynı düzenler (A-B-C-D-E ile B-C-D-E-A) TEK bir oturma sayılır. Bu yüzden bir kişi sabitlenip yalnızca (n−1)! hesaplanır, n! değil.",
      },
      example: {
        prompt: "6 kişi yuvarlak bir masaya kaç farklı şekilde oturabilir?",
        solutionLines: ["(6−1)! = 5!"],
        answer: "120.",
      },
      miniConclusion: "Dairesel düzende bir kişi sabitlenir, (n−1)! kullanılır. Şimdi aynı elemanların tekrar ettiği permütasyonlara bakalım.",
      miniChallenge: {
        question: "4 kişi yuvarlak bir masaya kaç farklı şekilde oturabilir?",
        answer: "6 ((4−1)!=3!).",
      },
    },
    {
      step: 4,
      title: "Tekrarlı Permütasyon",
      pattern: "rule-first",
      bridge: "'ANNE' kelimesindeki iki 'N' harfi birbirinden ayırt edilemez — bu, sıralama sayısını nasıl etkiler?",
      rule: "Aynı elemanların tekrar ettiği bir dizide, toplam sıralama sayısı n!'yi tekrar eden grupların faktöriyellerine BÖLEREK bulunur: n!/(a!·b!...).",
      why: [
        "4 farklı harf olsaydı 4! farklı dizilim olurdu.",
        "Ama iki 'N' birbirinden ayırt edilemediğinden, bu iki harfin yer değiştirdiği dizilimler AYNI kelimeyi verir.",
        "Bu fazla sayılan dizilimleri elemek için 4!, tekrar eden N'lerin kendi aralarındaki sıralama sayısına (2!) bölünür.",
      ],
      diagram: RepeatedPermutationDiagram(),
      diagramCaption: "\"ANNE\": 4 harf, 2 tekrar eden N → 4!/2!=12 farklı diziliş.",
      badges: ["en-cok-karistirilan"],
      example: {
        prompt: "\"KİTAP\" kelimesinin harfleri kaç farklı şekilde dizilir?",
        solutionLines: ["5 farklı harf, tekrar yok"],
        answer: "120 (5!, bölme gerekmez).",
      },
      miniConclusion: "Tekrar eden elemanlar faktöriyele bölünerek fazla sayım önlenir. Şimdi sıralamanın önemsiz olduğu kombinasyona geçelim.",
      miniChallenge: {
        question: "\"ATA\" kelimesinin harfleri kaç farklı şekilde dizilir?",
        answer: "3 (3!/2!, iki A tekrarlı).",
      },
    },
    {
      step: 5,
      title: "Kombinasyon ve Permütasyon İlişkisi",
      pattern: "rule-first",
      bridge: "Permütasyonda sıra önemliydi — ya sıra hiç önemli değilse?",
      rule: "n elemandan r'li SIRASIZ seçim (kombinasyon): C(n,r) = n!/(r!(n−r)!). Permütasyon ile kombinasyon şu şekilde bağlıdır: P(n,r) = C(n,r) × r! (seçim × sıralama).",
      why: [
        "Kombinasyonda önce r eleman SEÇİLİR, ama bu elemanların kendi aralarındaki sırası önemli değildir.",
        "Permütasyon ise aynı seçimi yapıp ayrıca seçilenleri de sıralar; bu yüzden r! kadar fazla sayar.",
        "Bu ilişkiden C(n,r) = P(n,r)/r! elde edilir — permütasyonu sıralama sayısına bölmek kombinasyonu verir.",
      ],
      diagram: CombinationRelationDiagram(),
      diagramCaption: "C(n,r)=n!/(r!(n−r)!); P(n,r)=C(n,r)×r! (seçim çarpı sıralama).",
      badges: ["temel-kural"],
      example: {
        prompt: "5 kişiden 2'sinin (sırasız) seçilmesiyle kaç farklı ikili oluşturulabilir?",
        solutionLines: ["C(5,2) = 5!/(2!·3!)"],
        answer: "10.",
      },
      miniConclusion: "Kombinasyon, seçimi sıralamadan ayıran formüldür. Şimdi hangi durumda permütasyon, hangisinde kombinasyon kullanılacağına karar verelim.",
      miniChallenge: {
        question: "C(6,2) kaçtır?",
        answer: "15 (6!/(2!·4!)).",
      },
    },
    {
      step: 6,
      title: "Permütasyon vs Kombinasyon Kararı",
      pattern: "misconception",
      bridge: "'2 kişilik bir komisyon seçimi' ile 'başkan ve yardımcı seçimi' aynı formülle mi çözülür?",
      rule: "Karar tek ölçüte dayanır: SIRA/ROL önemli mi? Önemliyse (başkan-yardımcı, şifre, koltuk) PERMÜTASYON; önemsizse (komisyon, ekip, grup) KOMBİNASYON kullanılır.",
      why: [
        "'Başkan ve yardımcı' seçiminde kim başkan kim yardımcı olduğu SONUCU değiştirir — bu bir sıralama meselesidir.",
        "'İki üyeli komisyon' seçiminde ise iki kişinin hangi sırayla seçildiği önemli değildir, yalnızca KİMLERİN seçildiği önemlidir.",
        "Aynı iki kişiden oluşan bir grup için permütasyon kullanmak, aynı komisyonu birden fazla kez saymak anlamına gelir.",
      ],
      diagram: PermCombDecisionDiagram(),
      diagramCaption: "\"Başkan-yardımcı\" (roller farklı) → permütasyon; \"komisyon\" (roller aynı) → kombinasyon.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"5 kişiden 2 kişilik bir komisyon seçmek de, başkan-yardımcı seçmek de aynı sayıda sonuç verir çünkü ikisinde de 2 kişi seçiliyor.\"",
        whyWrong: "Komisyonda roller aynıdır (P(5,2)/2!=10 farklı komisyon), başkan-yardımcıda roller farklıdır (P(5,2)=20 farklı atama). Kombinasyon sonucu, permütasyon sonucunun r! kat AZIDIR.",
      },
      example: {
        prompt: "4 aday arasından 1 başkan ve 1 yardımcı seçilecekse kaç farklı atama yapılabilir?",
        solutionLines: ["Roller farklı olduğundan permütasyon"],
        answer: "12 (P(4,2)=4·3).",
      },
      miniConclusion: "Roller farklıysa permütasyon, aynıysa kombinasyon kullanılır. Şimdi olasılığın temel tanımına geçelim.",
      miniChallenge: {
        question: "4 kişiden 2 kişilik (rolsüz) bir ekip kaç farklı şekilde kurulur?",
        answer: "6 (C(4,2)=4!/(2!·2!)).",
      },
    },
    {
      step: 7,
      title: "Olasılık Tanımı",
      pattern: "rule-first",
      bridge: "Sayma ilkelerinden şimdi bir olayın 'ne kadar olası' olduğunu ölçen olasılığa geçelim.",
      rule: "P(E) = istenen durum sayısı / tüm durum sayısı. Olasılık daima 0 ile 1 arasındadır: imkânsız olay 0, kesin olay 1'dir.",
      why: [
        "İstenen durumlar, tüm olası durumların bir alt kümesidir, bu yüzden oran her zaman 1'i geçemez.",
        "Hiç gerçekleşemeyen bir olayın istenen durum sayısı 0'dır, bu da olasılığı 0 yapar.",
        "Her zaman gerçekleşen bir olayda istenen durumlar tüm durumlara eşittir, oran 1 çıkar.",
      ],
      diagram: ProbabilityDefinitionDiagram(),
      diagramCaption: "P(E)=istenen/tüm; 1 zarda çift gelme: 3/6=1/2. 0≤P(E)≤1.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir zarın atılmasında 4'ten büyük gelme olasılığı kaçtır?",
        solutionLines: ["İstenen: {5,6} → 2 durum", "Tüm durum: 6"],
        answer: "2/6=1/3.",
      },
      miniConclusion: "Olasılık, istenen durumun tüm durumlar içindeki oranıdır. Şimdi iki olayın birlikte ele alınmasında topla mı çarp mı kararına bakalım.",
      miniChallenge: {
        question: "Bir zarın atılmasında 7 gelme olasılığı kaçtır?",
        answer: "0 (imkânsız olay, zarda 7 yok).",
      },
    },
    {
      step: 8,
      title: "Ayrık ve Bağımsız Olaylar",
      pattern: "rule-first",
      bridge: "İki olayın olasılığını birleştirirken bazen toplama bazen çarpma kullanılır — bu ayrımı netleştirelim.",
      rule: "Ayrık (bağdaşmaz) olaylarda P(A∪B) = P(A)+P(B) (ikisi AYNI ANDA gerçekleşemez). Bağımsız olaylarda P(A∩B) = P(A)×P(B) (biri diğerini ETKİLEMEZ).",
      why: [
        "Ayrık olaylarda ortak bir durum olmadığından çift sayım riski yoktur, olasılıklar doğrudan toplanır.",
        "Bağımsız olaylarda ise iki olayın BİRLİKTE gerçekleşme olasılığı aranır; bu da sayma ilkesindeki çarpma mantığına benzer.",
        "Ayrıklık ve bağımsızlık birbirinden farklı kavramlardır: biri 'birlikte olamama', diğeri 'birbirini etkilememe' anlamına gelir.",
      ],
      diagram: DisjointIndependentDiagram(),
      diagramCaption: "Ayrık olaylar: P(A∪B)=P(A)+P(B). Bağımsız olaylar: P(A∩B)=P(A)×P(B).",
      example: {
        prompt: "Bir zar atılışında 2 VEYA 5 gelme olasılığı kaçtır?",
        solutionLines: ["2 ve 5 gelmesi ayrık olaylardır: 1/6+1/6"],
        answer: "2/6=1/3.",
      },
      miniConclusion: "Ayrık olaylar toplanır, bağımsız olaylar çarpılır. Şimdi 'en az bir' geçen sorularda kullanılan hızlı bir tekniğe bakalım.",
      miniChallenge: {
        question: "İki zarın (bağımsız) ikisinin de 6 gelme olasılığı kaçtır?",
        answer: "1/36 (1/6×1/6).",
      },
    },
    {
      step: 9,
      title: "Tümleyen ile 'En Az Bir' Tekniği",
      pattern: "worked-question",
      bridge: "Bir KPSS klasiğini çözelim: iki zar atıldığında en az bir tane 6 gelme olasılığı nasıl bulunur?",
      rule: "'En az bir' geçen sorularda doğrudan saymak yerine TÜMLEYEN kullanılır: P(en az bir) = 1 − P(hiçbiri).",
      why: [
        "'En az bir 6 gelmesi'nin tüm alt durumlarını (yalnız 1. zar, yalnız 2. zar, ikisi de) tek tek saymak uzundur.",
        "Bunun yerine 'hiç 6 gelmemesi' olasılığı çok daha kolay hesaplanır (her zarda 6 hariç 5 seçenek).",
        "Tüm olasılıkların toplamı 1 olduğundan, 'en az bir' olasılığı 1'den 'hiçbiri' olasılığı çıkarılarak bulunur.",
      ],
      diagram: ComplementAtLeastOneDiagram(),
      diagramCaption: "P(en az bir 6) = 1 − P(hiç 6 gelmemesi) = 1 − (5/6)².",
      badges: ["kpss-sik"],
      example: {
        prompt: "İki zar atıldığında en az bir tane 6 gelme olasılığı kaçtır?",
        solutionLines: ["P(hiç 6 gelmemesi) = (5/6)×(5/6) = 25/36", "P(en az bir) = 1−25/36"],
        answer: "11/36.",
      },
      miniConclusion: "'En az bir' sorularında tümleyen (1−hiçbiri) en kısa yoldur. Son olarak torbadan çekme sorularındaki iadeli/iadesiz ayrımına bakalım.",
      miniChallenge: {
        question: "Bir madeni para 2 kez atıldığında en az bir yazı gelme olasılığı kaçtır?",
        answer: "3/4 (1−(1/2)²=1−1/4).",
      },
    },
    {
      step: 10,
      title: "İadeli vs İadesiz Çekim",
      pattern: "misconception",
      bridge: "Bir torbadan ardışık iki nesne çekilirken, ilk çekilen geri konursa mı konmazsa mı toplam durum sayısı değişir?",
      rule: "İADELİ çekimde her çekimden sonra torbaya geri konur, toplam durum sayısı SABİT kalır. İADESİZ çekimde ise her çekimden sonra toplam durum sayısı 1 AZALIR.",
      why: [
        "İadeli çekimde çekilen nesne torbaya geri döndüğünden, ikinci çekimin paydası ilkiyle AYNIDIR.",
        "İadesiz çekimde ise çekilen nesne torbada kalmadığından, ikinci çekimin paydası bir eksiktir.",
        "Payda ile pay AYNI sayma yöntemiyle (ikisi de iadeli ya da ikisi de iadesiz) hesaplanmazsa oran bozulur.",
      ],
      diagram: WithWithoutReplacementDiagram(),
      diagramCaption: "İadeli: payda sabit kalır. İadesiz: her çekimde payda 1 azalır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Torbadan iade etmeden art arda iki çekim yapılırken de ikinci çekimin toplam durum sayısı ilk çekimle aynıdır.\"",
        whyWrong: "İadesiz çekimde ilk çekilen nesne torbada kalmadığından, ikinci çekimde toplam nesne sayısı 1 AZALMIŞTIR. Paydayı sabit tutmak, iadeli ve iadesiz çekimi karıştırmaktır.",
      },
      example: {
        prompt: "10 toplu bir torbadan iade edilmeden 2 top çekiliyor; ilk top kırmızıysa ikinci çekimde toplam kaç top vardır?",
        solutionLines: ["İlk top torbada kalmadığından"],
        answer: "9 top.",
      },
      miniConclusion: "Permütasyon, Kombinasyon ve Olasılık konusunu tamamladın! Sayma ilkelerinden dairesel/tekrarlı permütasyona, kombinasyon kararından tümleyen tekniğine ve iadeli/iadesiz çekime kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "8 kişilik bir torbadan iade edilmeden 3 kişi seçilirse üçüncü seçimde kaç kişi kalmıştır (seçimden önce)?",
        answer: "6 kişi (8−2, ilk iki seçim torbadan çıkmıştır).",
      },
    },
  ],
  finalSummary: [
    "Toplama ilkesi: \"ya/veya\" → topla. Çarpma ilkesi: \"önce...sonra\" → çarp.",
    "n elemanın tam sıralanışı n!; r'li sıralı seçim P(n,r)=n!/(n−r)!.",
    "Dairesel permütasyon (n−1)! (bir kişi sabitlenir); tekrarlı permütasyon n!/(tekrarların faktöriyelleri).",
    "Kombinasyon C(n,r)=n!/(r!(n−r)!); P(n,r)=C(n,r)×r! (seçim×sıralama).",
    "Karar: rol/sıra önemliyse permütasyon, önemsizse kombinasyon.",
    "P(E)=istenen/tüm, 0≤P(E)≤1. Ayrık olaylar toplanır, bağımsız olaylar çarpılır.",
    "\"En az bir\" sorularında P(en az bir)=1−P(hiçbiri) kullanılır.",
    "İadeli çekimde payda sabit kalır; iadesiz çekimde her adımda 1 azalır.",
  ],
};
