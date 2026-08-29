import {
  CommonFactorDiagram,
  CubeIdentityDiagram,
  DifferenceOfSquaresDiagram,
  GroupingDiagram,
  MissingMiddleTermDiagram,
  PerfectSquareDiagram,
  SumOfSquaresTrapDiagram,
  SumProductDiagram,
  SymmetricPatternDiagram,
} from "../diagrams/carpanlara-ayirma-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-10-carpanlara-ayirma.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * misconception(4) → rule-first(5) → misconception(6) → rule-first(7) →
 * worked-question(8) → worked-question(9) — art arda en fazla 2 aynı pattern (8,9).
 */
export const mat10CarpanlaraAyirmaLesson: LessonContent = {
  hero: {
    title: "Çarpanlara Ayırma ve Özdeşlikler",
    oneLiner:
      "Çarpanlara ayırma, ifadeleri çarpım biçimine dönüştürerek sadeleştirme ve hızlı değer hesabı yapma sanatıdır. Dört özdeşlik, konunun tamamını taşır.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Ortak Çarpan Parantezi",
      pattern: "rule-first",
      rule: "ab + ac = a(b + c) — her terimde ortak olan çarpan parantezine alınır.",
      why: [
        "ab ve ac teriminin ikisinde de a çarpanı bulunur.",
        "Ortak çarpan dışarı alınıp geri kalanlar parantez içinde toplanır.",
        "Bu, çarpanlara ayırmanın en temel ve ilk denenmesi gereken adımıdır.",
      ],
      diagram: CommonFactorDiagram(),
      diagramCaption: "ab+ac → ortak çarpan a dışarı alınır → a(b+c).",
      badges: ["temel-kural"],
      example: {
        prompt: "6x + 9 ifadesi çarpanlarına nasıl ayrılır?",
        solutionLines: ["Ortak çarpan 3'tür."],
        answer: "3(2x+3).",
      },
      miniConclusion: "Her çarpanlara ayırma sorusunda ilk adım ortak çarpan aramaktır. Şimdi dört terimli ifadelerde bu fikri genişletelim.",
      miniChallenge: {
        question: "4a + 4b ifadesinin ortak çarpanı nedir?",
        answer: "4 — 4(a+b).",
      },
    },
    {
      step: 2,
      title: "Gruplandırma",
      pattern: "discovery",
      bridge: "ax+ay+bx+by gibi dört terimli bir ifadede tek bir ortak çarpan yok — peki nasıl ayrılır?",
      rule: "Dört terimli ifade ikişerli gruplanır, her grup kendi ortak çarpanına ayrılır, ortaya çıkan ortak parantez tekrar dışarı alınır: ax+ay+bx+by=(a+b)(x+y).",
      why: [
        "İlk iki terim (ax+ay) ortak çarpanı a olduğundan a(x+y) olur.",
        "Son iki terim (bx+by) ortak çarpanı b olduğundan b(x+y) olur.",
        "Her iki grupta da (x+y) ortaya çıktığından bu da ortak çarpan olarak dışarı alınır.",
      ],
      diagram: GroupingDiagram(),
      diagramCaption: "ax+ay+bx+by → a(x+y)+b(x+y) → (a+b)(x+y).",
      example: {
        prompt: "2x+2y+3x+3y ifadesi çarpanlarına nasıl ayrılır?",
        solutionLines: ["2(x+y)+3(x+y)"],
        answer: "(2+3)(x+y) = 5(x+y).",
      },
      miniConclusion: "Dört terim ikişerli gruplanıp ortak paranteze tekrar ayrılır. Şimdi en sık kullanılan özdeşliklerden biri olan tam kareye bakalım.",
      miniChallenge: {
        question: "ax+bx+ay+by ifadesi gruplandırmayla nasıl ayrılır?",
        answer: "x(a+b)+y(a+b) = (a+b)(x+y).",
      },
    },
    {
      step: 3,
      title: "Tam Kare Açılımı",
      pattern: "rule-first",
      bridge: "Ortak çarpan ve gruplandırma birer teknikti — şimdi ezberlenmesi gereken ilk özdeşliğe geçelim.",
      rule: "(a+b)² = a² + 2ab + b². (a−b)² = a² − 2ab + b² — ortadaki terim (2ab) asla unutulmamalıdır.",
      why: [
        "(a+b)² demek (a+b)(a+b) demektir; açılınca a², ab, ab, b² terimleri ortaya çıkar.",
        "İki tane ab terimi toplanır ve 2ab olur.",
        "Fark hâlinde (a−b)² için orta terim −2ab olur, uç terimler yine pozitiftir.",
      ],
      diagram: PerfectSquareDiagram(),
      diagramCaption: "(a+b)² geometrik olarak a²+ab+ab+b² alanlarının toplamıdır.",
      badges: ["temel-kural"],
      example: {
        prompt: "(x+4)² ifadesinin açılımı nedir?",
        solutionLines: ["a=x, b=4: a²+2ab+b²"],
        answer: "x²+8x+16.",
      },
      miniConclusion: "(a±b)² açılımında orta terim 2ab'dir. Şimdi bu açılımda en sık yapılan hataya bakalım.",
      miniChallenge: {
        question: "(x−3)² ifadesinin açılımı nedir?",
        answer: "x²−6x+9.",
      },
    },
    {
      step: 4,
      title: "Eksik Orta Terim Hatası",
      pattern: "misconception",
      bridge: "Tam kare açılımında en sık yapılan hata, ortadaki terimi hiç yazmamaktır.",
      rule: "(a+b)² açılırken ortadaki terim (2ab) MUTLAKA yazılmalıdır; (a+b)²=a²+b² yazmak temel bir açılım hatasıdır.",
      why: [
        "(a+b)², a ile b'nin toplamının karesidir — sadece a² ile b²'nin toplamı değildir.",
        "Açılımda çapraz çarpımlardan (a·b ve b·a) gelen iki terim vardır.",
        "Bu iki terim toplanınca 2ab olur ve asla atlanmamalıdır.",
      ],
      diagram: MissingMiddleTermDiagram(),
      diagramCaption: "(a+b)²=a²+2ab+b² doğrudur; a²+b² yazmak orta terimi unutmaktır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"(a+b)² = a² + b², çünkü kare almak her terime ayrı ayrı uygulanır.\"",
        whyWrong: "Kare alma toplama içindeki her terime tek tek dağılmaz. (a+b)(a+b) açıldığında mutlaka 2ab çapraz terimi ortaya çıkar ve toplama eklenir.",
      },
      example: {
        prompt: "(2x+5)² ifadesinin açılımında orta terim nedir?",
        solutionLines: ["2ab = 2·(2x)·5"],
        answer: "20x.",
      },
      miniConclusion: "Orta terim (2ab) hiçbir zaman atlanmaz. Şimdi tam karenin tersine, iki terimin FARKININ karesine bakalım.",
      miniChallenge: {
        question: "(x+1)² açılımında orta terim nedir?",
        answer: "2x (2·x·1).",
      },
    },
    {
      step: 5,
      title: "İki Kare Farkı",
      pattern: "rule-first",
      bridge: "Tam kareyi öğrendik — şimdi iki karenin FARKININ nasıl çarpanlara ayrıldığına bakalım.",
      rule: "a² − b² = (a − b)(a + b) — iki terimin ikisi de tam kareyse ve aralarında ÇIKARMA varsa bu özdeşlik uygulanır.",
      why: [
        "a²−b² ifadesi (a−b)(a+b) çarpımının açılımıyla aynı sonucu verir.",
        "Açılımda ortadaki çapraz terimler (+ab ve −ab) birbirini götürür.",
        "Geriye yalnızca a² ve −b² kalır, bu da başlangıç ifadesiyle örtüşür.",
      ],
      diagram: DifferenceOfSquaresDiagram(),
      diagramCaption: "a²−b² = (a−b)(a+b) — iki kare, aralarında fark.",
      example: {
        prompt: "x² − 9 ifadesi çarpanlarına nasıl ayrılır?",
        solutionLines: ["9=3², x²−3²"],
        answer: "(x−3)(x+3).",
      },
      miniConclusion: "İki kare farkı doğrudan çarpanlarına ayrılır. Şimdi aynı iki terimin TOPLAMI (a²+b²) için ne olduğuna bakalım.",
      miniChallenge: {
        question: "x²−16 ifadesi çarpanlarına nasıl ayrılır?",
        answer: "(x−4)(x+4).",
      },
    },
    {
      step: 6,
      title: "İki Kare Toplamı Tuzağı",
      pattern: "misconception",
      bridge: "a²−b² ayrıldığına göre a²+b² de aynı şekilde ayrılabilir mi?",
      rule: "a² + b² reel katsayılarla ÇARPANLARA AYRILAMAZ; ama (a+b)² − 2ab veya (a−b)² + 2ab biçiminde yeniden yazılabilir (değer hesabı için).",
      why: [
        "a²−b²'deki çapraz terimler birbirini götürdüğü için çarpanlara ayrılabiliyordu.",
        "a²+b²'de böyle bir götürme yoktur, bu yüzden iki reel çarpana bölünemez.",
        "Yine de a+b ve ab biliniyorsa (a+b)²−2ab eşitliğiyle değeri hesaplanabilir.",
      ],
      diagram: SumOfSquaresTrapDiagram(),
      diagramCaption: "a²+b² ayrılmaz; ama (a+b)²−2ab olarak yeniden yazılıp değeri hesaplanabilir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"a²+b² de a²−b² gibi (a+b)(a−b) şeklinde ayrılır çünkü ikisi de iki kareden oluşuyor.\"",
        whyWrong: "(a+b)(a−b) açılımı a²−b² verir, a²+b² değil. Toplam biçiminde çapraz terimler götürülemediğinden reel çarpanlara ayrılamaz.",
      },
      example: {
        prompt: "a+b=7 ve ab=10 ise a²+b² kaçtır?",
        solutionLines: ["a²+b² = (a+b)²−2ab = 49−20"],
        answer: "29.",
      },
      miniConclusion: "a²+b² ayrılmaz ama (a+b)²−2ab ile yeniden yazılır. Şimdi üç terimli ifadelerin ötesine, küp özdeşliklerine geçelim.",
      miniChallenge: {
        question: "a−b=4 ve ab=5 ise a²+b² kaçtır?",
        answer: "26 — (a−b)²+2ab = 16+10.",
      },
    },
    {
      step: 7,
      title: "Küp Özdeşlikleri",
      pattern: "rule-first",
      bridge: "Kareler için gördüğümüz kalıp, küpler için biraz farklı bir işaret deseniyle devam eder.",
      rule: "a³ − b³ = (a − b)(a² + ab + b²). a³ + b³ = (a + b)(a² − ab + b²) — ilk çarpanın işareti, ikinci çarpanın orta teriminin TERSİDİR.",
      why: [
        "a³−b³'te ilk çarpan (a−b) eksi işaretlidir, ama ikinci çarpandaki orta terim (+ab) artıdır.",
        "a³+b³'te ise tam tersi olur: ilk çarpan (a+b) artı, ikinci çarpandaki orta terim (−ab) eksidir.",
        "Bu ters işaret deseni, iki küp özdeşliğini birbirinden ayırt etmenin anahtarıdır.",
      ],
      diagram: CubeIdentityDiagram(),
      diagramCaption: "a³−b³ ve a³+b³'te birinci çarpanın işareti, ikinci çarpanın orta teriminin tersidir.",
      example: {
        prompt: "x³ − 8 ifadesi çarpanlarına nasıl ayrılır?",
        solutionLines: ["8=2³, x³−2³=(x−2)(x²+2x+4)"],
        answer: "(x−2)(x²+2x+4).",
      },
      miniConclusion: "Küp özdeşliklerinde işaret deseni tersinedir. Şimdi ikinci dereceden ifadeleri toplam-çarpım yöntemiyle ayıralım.",
      miniChallenge: {
        question: "x³ + 27 ifadesi çarpanlarına nasıl ayrılır?",
        answer: "(x+3)(x²−3x+9).",
      },
    },
    {
      step: 8,
      title: "Toplam-Çarpım Yöntemi",
      pattern: "worked-question",
      bridge: "Bir KPSS klasiğini çözelim: x²+5x+6 ifadesi hangi iki çarpana ayrılır?",
      rule: "x² + bx + c = (x+m)(x+n) biçiminde ayrılır; burada m·n = c ve m+n = b'dir (toplam-çarpım yöntemi).",
      why: [
        "(x+m)(x+n) açıldığında x²+(m+n)x+mn elde edilir.",
        "Bu ifadeyi x²+bx+c ile karşılaştırınca m+n=b ve mn=c olduğu görülür.",
        "Çarpımı c, toplamı b olan (m,n) çifti bulununca ifade direkt yazılabilir.",
      ],
      diagram: SumProductDiagram(),
      diagramCaption: "x²+5x+6: çarpımı 6, toplamı 5 olan çift (2,3) → (x+2)(x+3).",
      badges: ["kpss-sik"],
      example: {
        prompt: "x² + 5x + 6 ifadesi çarpanlarına nasıl ayrılır?",
        solutionLines: ["Çarpımı 6, toplamı 5 olan sayılar: 2 ve 3"],
        answer: "(x+2)(x+3).",
      },
      miniConclusion: "Çarpımı c, toplamı b olan çift bulunca ifade direkt yazılır. Son olarak bu özdeşlikleri simetrik değer sorularında ve hızlı hesapta kullanalım.",
      miniChallenge: {
        question: "x² − 7x + 12 ifadesi çarpanlarına nasıl ayrılır?",
        answer: "(x−3)(x−4) (çarpımı 12, toplamı −7 olan −3 ve −4).",
      },
    },
    {
      step: 9,
      title: "Simetrik Kalıplar ve Hızlı Hesap",
      pattern: "worked-question",
      bridge: "Son olarak özdeşliklerin değer hesaplama sorularında nasıl kısayol sağladığına bakalım.",
      rule: "a + 1/a = k verilirse a² + 1/a² = k² − 2 bulunur (kare alınca fazladan gelen 2 çıkarılır). Aynı özdeşlikler büyük sayıları hızlı çarpmakta da kullanılır: 99² = (100−1)² = 9801.",
      why: [
        "(a+1/a)² açıldığında a²+2·a·(1/a)+1/a² = a²+2+1/a² olur.",
        "Bu ifade k² değerine eşit olduğundan a²+1/a² = k²−2 çıkar (fazladan gelen 2 çıkarılır).",
        "Aynı mantıkla 99, (100−1) olarak yazılırsa (100−1)² özdeşliğiyle hızlıca hesaplanır.",
      ],
      diagram: SymmetricPatternDiagram(),
      diagramCaption: "a+1/a=k → a²+1/a²=k²−2; 99²=(100−1)²=9801.",
      badges: ["kpss-sik"],
      example: {
        prompt: "a + 1/a = 3 ise a² + 1/a² kaçtır?",
        solutionLines: ["k²−2 = 3²−2 = 9−2"],
        answer: "7.",
      },
      miniConclusion: "Çarpanlara Ayırma ve Özdeşlikler konusunu tamamladın! Ortak çarpandan küp özdeşliklerine, toplam-çarpım yönteminden hızlı hesaba kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "47² − 37² işlemi özdeşlikle nasıl hızlı hesaplanır?",
        answer: "(47−37)(47+37) = 10·84 = 840.",
      },
    },
  ],
  finalSummary: [
    "Ortak çarpan: ab+ac=a(b+c). Dört terim: gruplandırmayla (a+b)(x+y).",
    "(a±b)² = a² ± 2ab + b² — orta terim (2ab) asla atlanmaz.",
    "a²−b² = (a−b)(a+b) ayrılır; a²+b² reel çarpanlara AYRILMAZ, (a+b)²−2ab ile yeniden yazılır.",
    "a³∓b³ = (a∓b)(a²±ab+b²) — birinci çarpanın işareti, ikincinin orta teriminin tersidir.",
    "x²+bx+c = (x+m)(x+n); m·n=c, m+n=b (toplam-çarpım yöntemi).",
    "a+1/a=k → a²+1/a²=k²−2. Aynı özdeşlikler hızlı hesapta kullanılır: 99²=(100−1)²=9801.",
  ],
};
