import {
  AbsoluteValueDefinitionDiagram,
  DistanceDiagram,
  EquationSolutionDiagram,
  InequalityInOutDiagram,
  MinDistanceSumDiagram,
  SignAnalysisDiagram,
  SqrtSquareDiagram,
  TriangleInequalityDiagram,
} from "../diagrams/mutlak-deger-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-07-mutlak-deger.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * worked-question(4) → rule-first(5) → discovery(6) → worked-question(7)
 * → misconception(8) — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat07MutlakDegerLesson: LessonContent = {
  hero: {
    title: "Mutlak Değer",
    oneLiner:
      "Mutlak değer, bir sayının sıfıra olan uzaklığıdır. Bu tek geometrik fikir, konunun tamamını (denklem, eşitsizlik, işaret analizi) birbirine bağlar.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Mutlak Değer Tanımı",
      pattern: "rule-first",
      rule: "|x|, x'in 0'a olan uzaklığıdır: x≥0 ise |x|=x, x<0 ise |x|=−x. Mutlak değer asla negatif olmaz.",
      why: [
        "Uzaklık her zaman pozitif ya da sıfırdır, yön (işaret) önemli değildir.",
        "−4 ile 4, 0'a aynı uzaklıktadır (4 birim).",
        "Bu yüzden |−4|=|4|=4 olur — ikisi de aynı mutlak değeri verir.",
      ],
      diagram: AbsoluteValueDefinitionDiagram(),
      diagramCaption: "−4 ve 4, 0'a aynı uzaklıktadır (4 birim) — |−4|=|4|=4.",
      example: {
        prompt: "|−7| ve |7| değerleri nedir?",
        solutionLines: ["İkisi de 0'a 7 birim uzaklıktadır."],
        answer: "İkisi de 7'dir.",
      },
      miniConclusion: "|x| = 0'a uzaklık, asla negatif olmaz. Şimdi mutlak değerin işlemlerle nasıl davrandığına bakalım.",
      miniChallenge: {
        question: "|0| kaçtır?",
        answer: "0 (0, kendisine 0 uzaklıktadır).",
      },
    },
    {
      step: 2,
      title: "Temel Özellikler: Dağılım",
      pattern: "misconception",
      bridge: "Mutlak değer bazı işlemlere 'dağılır' — ama hangi işlemlere?",
      rule: "Mutlak değer ÇARPMA ve BÖLMEYE dağılır (|xy|=|x||y|); ama TOPLAMAYA dağılmaz: |x+y| ≤ |x|+|y| (üçgen eşitsizliği).",
      why: [
        "Çarpma/bölmede işaretler çarpılır, mutlak değer bunu doğru yansıtır.",
        "Toplamada ise işaretler birbirini götürebilir (3 ve −5 gibi), bu yüzden |x+y| çoğu zaman |x|+|y|'den KÜÇÜKTÜR.",
        "Eşitlik yalnızca x ve y aynı işaretliyken sağlanır.",
      ],
      diagram: TriangleInequalityDiagram(),
      diagramCaption: "x=3, y=−5 iken |x+y|=2 ama |x|+|y|=8 — eşit değil, yalnızca ≤.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"|x+y| her zaman |x|+|y|'ye eşittir çünkü ikisi de toplam işlemi.\"",
        whyWrong: "Bu yalnızca eşitsizliktir (≤), eşitlik değil. x ve y farklı işaretliyken |x+y|, |x|+|y|'den kesinlikle küçük çıkar (3 ve −5 örneğinde 2≠8).",
      },
      example: {
        prompt: "|(−4)×5| değeri nedir?",
        solutionLines: ["|−4|×|5| = 4×5"],
        answer: "20.",
      },
      miniConclusion: "Çarpma/bölmeye dağılır, toplamaya dağılmaz (üçgen eşitsizliği). Şimdi kök ve kare ile ilişkisine bakalım.",
      miniChallenge: {
        question: "|10/(−2)| değeri nedir?",
        answer: "5 (|10|/|−2|=10/2).",
      },
    },
    {
      step: 3,
      title: "Kök-Kare İlişkisi",
      pattern: "rule-first",
      bridge: "Tanımdan yararlanarak, karekök alma işlemindeki gizli bir mutlak değere bakalım.",
      rule: "√(x²) = |x| — x'in kendisi DEĞİL. x negatifken bu fark kritik hâle gelir.",
      why: [
        "Karekök işlemi her zaman negatif olmayan bir sonuç verir.",
        "x negatifse, x² pozitiftir ve √(x²) de pozitif çıkmalıdır.",
        "Bu yüzden √(x²), x değil |x| olarak yazılır.",
      ],
      diagram: SqrtSquareDiagram(),
      diagramCaption: "x=−3 iken x²=9, √9=3=|−3| — x'in kendisi (−3) değil.",
      example: {
        prompt: "x=−6 iken √(x²) kaçtır?",
        solutionLines: ["√(x²)=|x|=|−6|"],
        answer: "6 (−6 değil).",
      },
      warning: {
        color: "red",
        text: "√(x²)=x sanmak, x negatif olabildiği sorularda işaret hatası doğurur — doğrusu her zaman |x|'tir.",
      },
      miniConclusion: "√(x²)=|x|. Şimdi mutlak değerli bir denklemi çözmeyi öğrenelim.",
      miniChallenge: {
        question: "x=4 iken √(x²) kaçtır?",
        answer: "4 (bu durumda x zaten pozitif olduğundan |x|=x).",
      },
    },
    {
      step: 4,
      title: "Mutlak Değerli Denklem Çözümü",
      pattern: "worked-question",
      bridge: "Tanımı biliyoruz — şimdi |x|=a biçimindeki bir denklemi çözelim.",
      rule: "|ifade| = a: a>0 ise ifade=a VEYA ifade=−a (iki çözüm); a=0 ise tek çözüm; a<0 ise ÇÖZÜM YOKTUR.",
      why: [
        "Mutlak değer hem +a hem −a'dan gelebilir (ikisi de a'ya eşit mutlak değer verir).",
        "a=0 ise yalnızca ifade=0 mümkündür (tek çözüm).",
        "a<0 ise mutlak değer asla negatif bir sayıya eşit olamayacağından çözüm kümesi boştur.",
      ],
      diagram: EquationSolutionDiagram(),
      diagramCaption: "|x|=5 → x=5 veya x=−5 (iki dal).",
      badges: ["temel-kural"],
      example: {
        prompt: "|x| = 5 denkleminin çözüm kümesi nedir?",
        solutionLines: ["x=5 veya x=−5"],
        answer: "{−5, 5}.",
      },
      miniConclusion: "a>0→2 çözüm, a=0→1 çözüm, a<0→çözüm yok. Şimdi |x−a|=b tipi denklemin geometrik anlamına bakalım.",
      miniChallenge: {
        question: "|x| = −3 denkleminin çözümü nedir?",
        answer: "Çözüm yoktur (mutlak değer negatife eşit olamaz).",
      },
    },
    {
      step: 5,
      title: "|x−a|=b: Uzaklık Yorumu",
      pattern: "rule-first",
      bridge: "|x|=a denklemini biliyoruz — şimdi içi kaydırılmış bir versiyonuna bakalım.",
      rule: "|x−a| = b (b>0) denklemi, x=a+b VEYA x=a−b çözümlerini verir — geometrik olarak a'ya uzaklığı b olan iki noktadır.",
      why: [
        "|x−a| ifadesi, x'in a'ya olan uzaklığını ölçer.",
        "Bu uzaklık b'ye eşitse, x, a'nın ya sağında ya solunda b birim öteki noktadır.",
        "Bu yüzden x=a+b veya x=a−b yazılır.",
      ],
      diagram: DistanceDiagram(),
      diagramCaption: "|x−2|=7 → 2'ye uzaklığı 7 olan iki nokta: −5 ve 9.",
      example: {
        prompt: "|x−2| = 7 denkleminin çözümleri nelerdir?",
        solutionLines: ["x=2+7=9", "x=2−7=−5"],
        answer: "x=9 veya x=−5.",
      },
      miniConclusion: "|x−a|=b → x=a±b (a'ya uzaklığı b olan iki nokta). Şimdi mutlak değerli eşitsizliklere geçelim.",
      miniChallenge: {
        question: "|x−5| = 3 denkleminin çözümleri nelerdir?",
        answer: "x=8 veya x=2.",
      },
    },
    {
      step: 6,
      title: "Mutlak Değerli Eşitsizlik",
      pattern: "discovery",
      bridge: "|x|<3 eşitsizliğini sağlayan x değerleri nasıl bir bölge oluşturur dersin?",
      rule: "|x| < a (a>0) → −a < x < a (İÇ bölge). |x| > a → x < −a VEYA x > a (DIŞ bölge, iki kol).",
      why: [
        "|x|<a demek, x'in 0'a uzaklığının a'dan küçük olması demektir — bu, 0'ın etrafındaki bir aralıktır (İÇ).",
        "|x|>a demek, x'in 0'a uzaklığının a'dan büyük olması demektir — bu, aralığın DIŞINDaki iki koldur.",
        "Kısaca: küçüktür İÇ bölge verir, büyüktür DIŞ bölge (iki kol) verir.",
      ],
      diagram: InequalityInOutDiagram(),
      diagramCaption: "|x|<a → tek aralık (İÇ). |x|>a → iki kol (DIŞ).",
      example: {
        prompt: "|x| < 3 eşitsizliğinin çözüm kümesi nedir?",
        solutionLines: ["İÇ bölge: −3 ile 3 arası"],
        answer: "−3 < x < 3.",
      },
      miniConclusion: "Küçüktür-İÇ, büyüktür-DIŞ. Şimdi mutlak değer içindeki ifadenin işaretine göre parantez açmayı öğrenelim.",
      miniChallenge: {
        question: "|x| > 2 eşitsizliğinin çözüm kümesi nedir?",
        answer: "x < −2 veya x > 2 (dış bölge).",
      },
    },
    {
      step: 7,
      title: "İşaret Analizi",
      pattern: "worked-question",
      bridge: "Bazı sorularda mutlak değerin içindeki ifadenin işareti önceden bellidir — bunu kullanalım.",
      rule: "Mutlak değerin içi NEGATİFSE, dışarı TERS işaretle çıkar: x<3 iken |x−3| = 3−x (−(x−3) değil, doğrudan 3−x).",
      why: [
        "x<3 olduğundan x−3 negatiftir.",
        "Negatif bir ifadenin mutlak değeri, o ifadenin −1 katıdır: |negatif| = −(negatif).",
        "−(x−3) sadeleştirilince 3−x elde edilir.",
      ],
      diagram: SignAnalysisDiagram(),
      diagramCaption: "x<3 iken x−3 negatiftir, bu yüzden |x−3|=3−x yazılır.",
      example: {
        prompt: "x < 0 < y iken |x−y| ifadesi nasıl açılır?",
        solutionLines: ["x negatif, y pozitif olduğundan x−y kesinlikle negatiftir.", "|x−y| = −(x−y) = y−x"],
        answer: "y−x.",
      },
      miniConclusion: "İçi negatifse ters işaretle çıkar. Son olarak iki mutlak değerin toplamıyla ilgili özel durumlara bakalım.",
      miniChallenge: {
        question: "x > 5 iken |x−5| ifadesi nasıl açılır?",
        answer: "x−5 (içi pozitif olduğundan işaret değişmez).",
      },
    },
    {
      step: 8,
      title: "Sıfır Toplamı ve Minimum Mesafe",
      pattern: "misconception",
      bridge: "Son olarak, iki mutlak değerin toplamıyla ilgili iki özel kalıba bakalım.",
      rule: "|A|+|B|=0 ancak ve ancak A=0 VE B=0 iken sağlanır. |x−p|+|x−q| toplamının minimum değeri, p ile q arasındaki uzaklıktır.",
      why: [
        "Mutlak değerler negatif olamayacağından, iki negatif-olmayan sayının toplamı ancak ikisi de sıfırsa sıfır olur.",
        "|x−p|+|x−q| toplamı, x'in p ve q noktalarına olan uzaklıklarının toplamıdır.",
        "x, p ile q arasındayken bu toplam en küçük olur ve tam olarak p-q arasındaki uzaklığa eşittir.",
      ],
      diagram: MinDistanceSumDiagram(),
      diagramCaption: "|x−3|+|x+2| toplamının minimumu, −2 ile 3 arasındaki uzaklıktır (5).",
      badges: ["ezber-mantik"],
      misconception: {
        wrongAnswer: "\"|x−3|+|x+2| ifadesinin minimum değerini bulmak için x=3 veya x=−2 deneyip en küçüğünü ararım.\"",
        whyWrong: "Deneme yapmaya gerek yoktur — minimum değer doğrudan iki noktanın (3 ve −2) arasındaki uzaklığa eşittir (burada 5), x bu iki nokta arasındaki HERHANGİ bir değer olduğunda bu minimum sağlanır.",
      },
      example: {
        prompt: "|x−3|+|x+2| toplamının alabileceği en küçük değer kaçtır?",
        solutionLines: ["p=3, q=−2", "Aralarındaki uzaklık: |3−(−2)|"],
        answer: "5.",
      },
      miniConclusion: "Mutlak Değer konusunu tamamladın! Artık tanımdan denklem/eşitsizlik çözümüne, işaret analizinden minimum mesafeye kadar her şeyi biliyorsun.",
      miniChallenge: {
        question: "|A|+|B|=0 ise A ve B ne olmalıdır?",
        answer: "İkisi de 0 olmalıdır.",
      },
    },
  ],
  finalSummary: [
    "|x| = 0'a uzaklık, asla negatif olmaz.",
    "Çarpma/bölmeye dağılır; toplamaya dağılmaz (|x+y|≤|x|+|y|).",
    "√(x²)=|x| (x'in kendisi değil).",
    "|x|=a: a>0→2 çözüm, a=0→1 çözüm, a<0→çözüm yok. |x−a|=b→x=a±b.",
    "|x|<a→iç bölge (−a<x<a); |x|>a→dış bölge (iki kol).",
    "İçi negatifse ters işaretle çıkar: x<3 iken |x−3|=3−x.",
    "|A|+|B|=0 ⇔ A=0 ve B=0. |x−p|+|x−q| minimumu = p,q arası uzaklık.",
  ],
};
