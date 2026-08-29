import {
  AdditionExceptionDiagram,
  ComparisonDiagram,
  DivisionRuleDiagram,
  ExponentialEquationDiagram,
  MultiplicationRuleDiagram,
  NegativeExponentDiagram,
  PowerDefinitionDiagram,
  PowerOfPowerDiagram,
  SignDistinctionDiagram,
  UnitsDigitCycleDiagram,
} from "../diagrams/uslu-sayilar-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-08-uslu-sayilar.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) → rule-first(4)
 * → misconception(5) → rule-first(6) → misconception(7) → worked-question(8)
 * → discovery(9) → worked-question(10) — art arda en fazla 2 aynı pattern (3,4).
 */
export const mat08UsluSayilarLesson: LessonContent = {
  hero: {
    title: "Üslü Sayılar",
    oneLiner:
      "Üslü sayılar, tekrarlı çarpımı kısaltan bir yazım biçimidir. Beş çarpma-bölme kuralı ve birkaç kritik istisna, konunun tamamını oluşturur.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Üs Kavramı ve Temel Değerler",
      pattern: "rule-first",
      rule: "aⁿ = a·a·...·a (n tane a çarpımı); a taban, n üstür. a⁰=1 (a≠0), a¹=a.",
      why: [
        "Üs, aynı sayının kaç kez çarpıldığını kısaca gösterir.",
        "a⁰=1 kuralı, bölme kuralının (aⁿ/aⁿ=a⁰) tutarlı kalması için gereklidir.",
        "0⁰ tanımsızdır; a¹=a, tek çarpanın kendisidir.",
      ],
      diagram: PowerDefinitionDiagram(),
      diagramCaption: "2³ = 2·2·2 = 8 — taban 2, üs 3.",
      badges: ["temel-kural"],
      example: {
        prompt: "5⁰ ve 5¹ değerleri nedir?",
        solutionLines: ["5⁰=1 (a≠0 kuralı)", "5¹=5 (tek çarpan)"],
        answer: "5⁰=1, 5¹=5.",
      },
      miniConclusion: "aⁿ = n tane a çarpımı, a⁰=1, a¹=a. Şimdi aynı tabanlı üslü sayılar çarpılınca ne olduğuna bakalım.",
      miniChallenge: {
        question: "4⁰ kaçtır?",
        answer: "1 (taban sıfır olmadığı sürece her sayının 0. kuvveti 1'dir).",
      },
    },
    {
      step: 2,
      title: "Çarpma Kuralı",
      pattern: "discovery",
      bridge: "2³ ile 2² çarpılırsa üs ne olur dersin? Açılımlarını yan yana yazıp say.",
      rule: "aᵐ·aⁿ = aᵐ⁺ⁿ — aynı tabanlı çarpımda üsler TOPLANIR.",
      why: [
        "2³ = 2·2·2 (üç tane 2), 2² = 2·2 (iki tane 2).",
        "İkisini yan yana çarpınca toplam beş tane 2 elde edilir.",
        "Bu yüzden 2³·2² = 2⁵ = 2³⁺².",
      ],
      diagram: MultiplicationRuleDiagram(),
      diagramCaption: "2³·2² = (2·2·2)(2·2) = 5 tane 2 = 2⁵.",
      example: {
        prompt: "3⁴ · 3² işleminin sonucu üslü biçimde nedir?",
        solutionLines: ["Üsler toplanır: 4+2"],
        answer: "3⁶.",
      },
      miniConclusion: "Aynı tabanlı çarpımda üsler toplanır. Şimdi bölme işleminde neler değiştiğine bakalım.",
      miniChallenge: {
        question: "2² · 2³ kaç eder (üslü biçimde)?",
        answer: "2⁵.",
      },
    },
    {
      step: 3,
      title: "Bölme Kuralı",
      pattern: "rule-first",
      bridge: "Çarpmada üsler toplandı — bölmede tam tersi bir şey bekleyebiliriz.",
      rule: "aᵐ/aⁿ = aᵐ⁻ⁿ (a≠0) — aynı tabanlı bölmede üsler ÇIKARILIR.",
      why: [
        "Bölme, çarpımdaki ortak faktörlerin sadeleşmesidir.",
        "2⁵/2² = (2·2·2·2·2)/(2·2) işleminde iki çift 2 sadeleşir.",
        "Geriye 5−2=3 tane 2 kalır, yani 2³.",
      ],
      diagram: DivisionRuleDiagram(),
      diagramCaption: "2⁵/2² → iki 2 çifti sadeleşir → 2³.",
      example: {
        prompt: "7⁶ / 7² işleminin sonucu üslü biçimde nedir?",
        solutionLines: ["Üsler çıkarılır: 6−2"],
        answer: "7⁴.",
      },
      miniConclusion: "Aynı tabanlı bölmede üsler çıkarılır. Şimdi kuvvetin kuvvetini ve çarpıma dağılmayı öğrenelim.",
      miniChallenge: {
        question: "5⁷ / 5³ kaç eder (üslü biçimde)?",
        answer: "5⁴.",
      },
    },
    {
      step: 4,
      title: "Kuvvetin Kuvveti ve Dağılma",
      pattern: "rule-first",
      bridge: "Bir üslü sayının kendisi de üs alınırsa ne olur?",
      rule: "(aᵐ)ⁿ = aᵐ·ⁿ (üsler ÇARPILIR). (a·b)ⁿ = aⁿ·bⁿ ve (a/b)ⁿ = aⁿ/bⁿ (üs, çarpım/bölümün her iki tarafına dağılır).",
      why: [
        "(2³)² demek, 2³'ün kendisiyle çarpılmasıdır: 2³·2³ = 2³⁺³ = 2⁶.",
        "Bu da 3·2 ile aynıdır — kuvvetin kuvvetinde üsler çarpılır.",
        "Çarpım içindeki her taban, üssü ayrı ayrı alır: (2·3)²=2²·3².",
      ],
      diagram: PowerOfPowerDiagram(),
      diagramCaption: "(2³)²=2⁶ (üsler çarpılır); (2·3)²=2²·3² (üs dağılır).",
      example: {
        prompt: "(x²)⁴ ifadesi neye eşittir?",
        solutionLines: ["Üsler çarpılır: 2·4"],
        answer: "x⁸.",
      },
      miniConclusion: "Kuvvetin kuvvetinde üsler çarpılır, üs çarpım/bölüme dağılır. Şimdi bu kuralların TOPLAMADA geçmediğini görelim.",
      miniChallenge: {
        question: "(3²)³ ifadesi neye eşittir (üslü biçimde)?",
        answer: "3⁶.",
      },
    },
    {
      step: 5,
      title: "Toplama İstisnası",
      pattern: "misconception",
      bridge: "Çarpma ve bölme kurallarını öğrendik — peki 2ⁿ+2ⁿ toplamı ne olur?",
      rule: "Üs kuralları yalnızca ÇARPMA/BÖLME içindir; TOPLAMADA aynı üslü terimler ortak paranteze alınır: 2ⁿ+2ⁿ = 2·2ⁿ = 2ⁿ⁺¹.",
      why: [
        "2ⁿ+2ⁿ, aynı terimin iki katıdır: 2·2ⁿ.",
        "2·2ⁿ ifadesi çarpma kuralıyla 2¹⁺ⁿ = 2ⁿ⁺¹ olur.",
        "Üsler DOĞRUDAN toplanamaz — 2ⁿ+2ⁿ=2²ⁿ yazmak yanlıştır.",
      ],
      diagram: AdditionExceptionDiagram(),
      diagramCaption: "2ⁿ+2ⁿ = 2·2ⁿ = 2ⁿ⁺¹ (2²ⁿ DEĞİL).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"2ⁿ+2ⁿ = 2²ⁿ çünkü üsler her işlemde toplanır.\"",
        whyWrong: "Üs kuralı yalnızca çarpma içindir. Toplamada ortak parantez alınır: 2ⁿ+2ⁿ=2·2ⁿ=2ⁿ⁺¹, 2²ⁿ değil.",
      },
      example: {
        prompt: "3ⁿ+3ⁿ+3ⁿ ifadesi üslü biçimde neye eşittir?",
        solutionLines: ["3 tane 3ⁿ: 3·3ⁿ", "Çarpma kuralı: 3¹⁺ⁿ"],
        answer: "3ⁿ⁺¹.",
      },
      miniConclusion: "Toplamada ortak parantez alınır, üsler toplanmaz. Şimdi üssün sıfır ve negatif olduğu durumlara bakalım.",
      miniChallenge: {
        question: "5ⁿ+5ⁿ ifadesi üslü biçimde neye eşittir?",
        answer: "2·5ⁿ (5ⁿ⁺¹ değil, çünkü katsayı 2'dir).",
      },
    },
    {
      step: 6,
      title: "Sıfır ve Negatif Üs",
      pattern: "rule-first",
      bridge: "Bölme kuralını genişletelim: aⁿ/aⁿ hem a⁰ hem 1'e eşit olmalı — ya üs negatif olursa?",
      rule: "a⁰ = 1 (a≠0). a⁻ⁿ = 1/aⁿ (a≠0) — negatif üs SAYIYI değil, ÜSSÜ ters çevirir.",
      why: [
        "aⁿ/aⁿ hem bölme kuralıyla a⁰ hem doğrudan 1'dir — bu yüzden a⁰=1.",
        "Bölme kuralını ileri taşırsak (örn. a²/a⁵=a⁻³) negatif üs ortaya çıkar.",
        "a⁻³=1/a³ olmalıdır ki a²/a⁵=1/a³ ile tutarlı olsun.",
      ],
      diagram: NegativeExponentDiagram(),
      diagramCaption: "2⁻³ = 1/2³ — negatif üs tersini alır, işaret DEĞİŞMEZ.",
      example: {
        prompt: "(−3)⁻² kaçtır?",
        solutionLines: ["1/(−3)²", "(−3)² = 9 (çift üs, pozitif)"],
        answer: "1/9.",
      },
      miniConclusion: "a⁻ⁿ=1/aⁿ, negatif üs tersini alır ama işareti değiştirmez. Şimdi negatif TABAN ile negatif İŞARET arasındaki farka bakalım.",
      miniChallenge: {
        question: "2⁻⁴ kaçtır?",
        answer: "1/16 (1/2⁴).",
      },
    },
    {
      step: 7,
      title: "İşaret Ayrımı",
      pattern: "misconception",
      bridge: "(−2)⁴ ile −2⁴ aynı şey midir? Parantezin yeri sonucu değiştirir.",
      rule: "(−a)ⁿ: n çiftse SONUÇ POZİTİF, n tekse NEGATİF. −aⁿ (parantezsiz) ise üs yalnız a'ya işler, sonuç DAİMA −(aⁿ)'dir.",
      why: [
        "(−2)⁴ demek, tabanın kendisi −2'dir; (−2)⁴=16 (çift üs pozitif yapar).",
        "−2⁴ demek, önce 2⁴=16 hesaplanır, sonra eksi eklenir: −16.",
        "Parantezin varlığı, negatifin üsse dahil olup olmadığını belirler.",
      ],
      diagram: SignDistinctionDiagram(),
      diagramCaption: "(−2)⁴=16 (taban negatif, çift üs) ama −2⁴=−16 (üs yalnız 2'ye işler).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"−2⁴ ile (−2)⁴ aynı sonucu verir, ikisi de −2'nin dördüncü kuvveti.\"",
        whyWrong: "Parantez olmadan üs yalnızca 2'ye işler: −2⁴=−(2⁴)=−16. Parantezli (−2)⁴ ise tabanı −2 alır ve 16 verir.",
      },
      example: {
        prompt: "−3² ile (−3)² arasındaki fark nedir?",
        solutionLines: ["−3² = −(3²) = −9", "(−3)² = 9 (çift üs, taban negatif)"],
        answer: "−3²=−9, (−3)²=9.",
      },
      miniConclusion: "Parantez, negatifin üsse dahil olup olmadığını belirler. Şimdi bir KPSS sorusuyla üslü denklem çözelim.",
      miniChallenge: {
        question: "−2² kaçtır?",
        answer: "−4 (üs yalnız 2'ye işler, sonra eksi eklenir).",
      },
    },
    {
      step: 8,
      title: "Üslü Denklem",
      pattern: "worked-question",
      bridge: "Şimdiye kadarki tüm kuralları kullanarak gerçek bir KPSS sorusunu çözelim.",
      rule: "aˣ = aʸ (a≠0, a≠1, a≠−1) ise x=y'dir. Taban bilinmiyorsa a=0, a=1, a=−1 özel durumları AYRICA kontrol edilir.",
      why: [
        "Aynı tabanlı iki üslü sayı eşitse, tabanlar 0/1/−1 değilken üsler de eşit olmalıdır.",
        "a=1 iken her üs 1 verdiğinden x=y şartı gerekmez (denklem otomatik sağlanır).",
        "a=0 ve a=−1 tabanları da kendine özgü davranışları yüzünden ayrıca denenmelidir.",
      ],
      diagram: ExponentialEquationDiagram(),
      diagramCaption: "aˣ=aʸ → x=y (a≠0,1,−1 koşuluyla); özel tabanlar ayrıca kontrol edilir.",
      badges: ["kpss-sik"],
      example: {
        prompt: "2^(x+1) = 2⁵ denkleminin çözümü nedir?",
        solutionLines: ["Taban ikisinde de 2 (2≠0,1,−1)", "Üsler eşitlenir: x+1=5"],
        answer: "x=4.",
      },
      miniConclusion: "Tabanlar eşitse (özel durumlar hariç) üsler de eşittir. Şimdi farklı tabanlı iki üslü sayıyı karşılaştıralım.",
      miniChallenge: {
        question: "3^x = 3⁷ denkleminin çözümü nedir?",
        answer: "x=7.",
      },
    },
    {
      step: 9,
      title: "Karşılaştırma",
      pattern: "discovery",
      bridge: "2¹⁵ ile 3¹⁰'dan hangisi daha büyüktür dersin? Tabanları değil, üsleri ortak bir noktada buluşturmayı dene.",
      rule: "Farklı tabanlı üslü sayıları karşılaştırmak için üsleri ORTAK BÖLENDE eşitle, sonra tabanları karşılaştır.",
      why: [
        "15 ve 10'un ortak böleni 5'tir; her ikisi 5. kuvvet biçiminde yazılabilir.",
        "2¹⁵=(2³)⁵=8⁵ ve 3¹⁰=(3²)⁵=9⁵ olur.",
        "Üsler eşitlendiğinde tabanı büyük olan sonuç da büyüktür: 9⁵>8⁵.",
      ],
      diagram: ComparisonDiagram(),
      diagramCaption: "2¹⁵=8⁵, 3¹⁰=9⁵ → 9>8 olduğundan 3¹⁰ daha büyüktür.",
      badges: ["kpss-sik"],
      example: {
        prompt: "4²⁰ ile 8¹³'ten hangisi büyüktür?",
        solutionLines: ["4²⁰=(2²)²⁰=2⁴⁰", "8¹³=(2³)¹³=2³⁹"],
        answer: "4²⁰ (2⁴⁰>2³⁹).",
      },
      miniConclusion: "Üsleri ortak bölende eşitleyip tabanları karşılaştır. Son olarak birler basamağının periyodik davranışına bakalım.",
      miniChallenge: {
        question: "2⁶ ile 4³'ten hangisi büyüktür?",
        answer: "Eşittir: 4³=(2²)³=2⁶.",
      },
    },
    {
      step: 10,
      title: "Birler Basamağı Periyodu",
      pattern: "worked-question",
      bridge: "Son bir KPSS klasiğine bakalım: 2¹⁰⁰ sayısının birler basamağını bulmak.",
      rule: "Kuvvetlerin birler basamağı PERİYODİKTİR (2,3,7,8 → periyot 4; 4,9 → periyot 2). Üs, periyoda bölünür; kalana karşılık gelen rakam okunur (kalan 0 ise dizinin SON elemanı).",
      why: [
        "7'nin kuvvetlerinin son rakamı 7,9,3,1 diye döner ve dördüncüde başa sarar.",
        "Hangi kuvvette olduğumuzu bulmak için üssü periyoda (4) böleriz.",
        "Kalan 0 çıkarsa, bu tam periyodun bittiği an demektir — dizinin son elemanı geçerlidir.",
      ],
      diagram: UnitsDigitCycleDiagram(),
      diagramCaption: "7'nin periyodu (7,9,3,1); 100÷4 kalan 0 → dizinin son elemanı.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "2¹⁰⁰ sayısının birler basamağı kaçtır?",
        solutionLines: ["2'nin periyodu: 2,4,8,6 (periyot 4)", "100÷4 kalanı 0 → dizinin son elemanı"],
        answer: "6.",
      },
      miniConclusion: "Üslü Sayılar konusunu tamamladın! Tanımdan çarpma/bölme kurallarına, negatif üsten birler basamağı periyoduna kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "3¹⁰ sayısının birler basamağı kaçtır?",
        answer: "9 (3'ün periyodu 3,9,7,1; 10÷4 kalanı 2 → dizinin 2. elemanı).",
      },
    },
  ],
  finalSummary: [
    "aⁿ = n tane a çarpımı; a⁰=1 (a≠0), a¹=a.",
    "aᵐ·aⁿ=aᵐ⁺ⁿ, aᵐ/aⁿ=aᵐ⁻ⁿ, (aᵐ)ⁿ=aᵐⁿ, (ab)ⁿ=aⁿbⁿ.",
    "Toplamada kurallar geçmez: 2ⁿ+2ⁿ=2ⁿ⁺¹ (2²ⁿ değil), ortak parantez alınır.",
    "a⁻ⁿ=1/aⁿ (işaret değil, üssü ters çevirir).",
    "(−a)^çift pozitif, (−a)^tek negatif; parantezsiz −a^çift daima negatiftir.",
    "aˣ=aʸ→x=y (a≠0,1,−1); taban bilinmiyorsa bu üç değer ayrıca denenir.",
    "Karşılaştırmada üsler ortak bölende eşitlenir (2¹⁵=8⁵, 3¹⁰=9⁵).",
    "Birler basamağı periyodiktir; üs periyoda bölünür, kalan 0 ise dizinin son elemanı okunur.",
  ],
};
