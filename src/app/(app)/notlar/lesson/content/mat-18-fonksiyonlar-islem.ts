import {
  CoefficientFindingDiagram,
  CompositeFunctionDiagram,
  CompositeOrderTrapDiagram,
  DefinedOperationDiagram,
  FunctionDefinitionDiagram,
  FunctionVsRelationDiagram,
  ShiftedInputTrapDiagram,
} from "../diagrams/fonksiyonlar-islem-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-18-fonksiyonlar-islem.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * discovery(4) → misconception(5) → worked-question(6) → misconception(7)
 * — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat18FonksiyonlarIslemLesson: LessonContent = {
  hero: {
    title: "Fonksiyonlar ve İşlem",
    oneLiner:
      "KPSS Önlisans'ta marjinal ve temel düzeyde sorulan bu konu, kuralda yerine koymaktan ibarettir: fonksiyon değeri, bileşke ve tanımlı işlem, hepsi aynı 'kuralı uygula' mantığına dayanır.",
    importance: "Düşük",
  },
  sections: [
    {
      step: 1,
      title: "Fonksiyon Tanımı ve Görüntü Hesabı",
      pattern: "rule-first",
      rule: "Fonksiyon, tanım kümesindeki her elemanı değer kümesinin TEK bir elemanına eşleyen bağıntıdır. f(a) değeri, kuralda x yerine a yazılarak hesaplanır.",
      why: [
        "Fonksiyon olabilmek için her girdinin kesinlikle bir çıktısı olmalı ve bu çıktı TEK olmalıdır.",
        "f(x)=2x+3 kuralı, x'e verilen her değeri belirli bir işlemle dönüştürür.",
        "f(4) istendiğinde, kuraldaki x harfinin yerine doğrudan 4 sayısı konur ve işlem yapılır.",
      ],
      diagram: FunctionDefinitionDiagram(),
      diagramCaption: "f(x)=2x+3 → x yerine 4 yazılır → f(4)=11.",
      badges: ["temel-kural"],
      example: {
        prompt: "f(x) = 3x − 1 ise f(5) kaçtır?",
        solutionLines: ["3·5−1"],
        answer: "14.",
      },
      miniConclusion: "f(a), kuralda x yerine a yazmaktır. Şimdi her bağıntının fonksiyon olup olmadığına bakalım.",
      miniChallenge: {
        question: "f(x) = x + 7 ise f(3) kaçtır?",
        answer: "10.",
      },
    },
    {
      step: 2,
      title: "Fonksiyon vs Bağıntı",
      pattern: "misconception",
      bridge: "Bir eşleşmede, aynı girdi iki farklı çıktıya gidiyorsa bu da bir fonksiyon mudur?",
      rule: "Bir girdiye BİRDEN FAZLA çıktı karşılık geliyorsa bu bir BAĞINTIDIR, FONKSİYON DEĞİLDİR. Fonksiyon olmak için her girdinin tam olarak bir çıktısı olmalıdır.",
      why: [
        "Fonksiyon tanımının özü 'her girdiye tek çıktı' koşuludur.",
        "Bir x değeri hem y=3 hem y=5'e gidiyorsa, bu x için 'tek görüntü' şartı bozulmuştur.",
        "Böyle bir eşleşme yine de bir bağıntıdır (elemanlar arası bir ilişkidir), ama fonksiyon sayılmaz.",
      ],
      diagram: FunctionVsRelationDiagram(),
      diagramCaption: "Her girdi tek çıktıya gidiyorsa fonksiyon; bir girdi iki çıktıya gidiyorsa yalnızca bağıntı.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"x ile y arasındaki her ilişki bir fonksiyondur, çünkü ikisi arasında bir bağlantı var.\"",
        whyWrong: "Fonksiyon olmak için her x değerinin TEK bir y görüntüsü olmalıdır. Bir x, birden fazla y'ye gidiyorsa bu yalnızca bir bağıntıdır, fonksiyon değildir.",
      },
      example: {
        prompt: "x=2 değeri hem y=4 hem y=6 ile eşleşiyorsa bu bir fonksiyon mudur?",
        solutionLines: ["Aynı girdiye iki farklı çıktı var."],
        answer: "Hayır, fonksiyon değildir (bağıntıdır).",
      },
      miniConclusion: "Tek çıktı koşulu fonksiyonu bağıntıdan ayırır. Şimdi bilinmeyen katsayıları içeren bir fonksiyonu çözelim.",
      miniChallenge: {
        question: "Her x değeri tek bir y'ye gidiyorsa bu bir fonksiyon mudur?",
        answer: "Evet.",
      },
    },
    {
      step: 3,
      title: "Katsayı Bulma",
      pattern: "rule-first",
      bridge: "f(x)=ax+b kuralındaki a ve b bilinmiyorsa, bunları bulmak için ne gereklidir?",
      rule: "f(x) = ax + b tipinde a ve b'yi bulmak için İKİ KOŞUL (iki farklı f değeri) gerekir; bu iki denklem birlikte çözülerek a ve b elde edilir.",
      why: [
        "Tek bir f değeri (örneğin yalnızca f(1)) hem a hem b'yi belirlemeye yetmez, çünkü iki bilinmeyen vardır.",
        "İki farklı x değeri için f sonuçları verilirse, iki denklemli bir sistem kurulur.",
        "Bu sistem MAT-12'deki yok etme veya yerine koyma yöntemleriyle çözülerek a ve b bulunur.",
      ],
      diagram: CoefficientFindingDiagram(),
      diagramCaption: "f(1)=5, f(2)=8 → a+b=5, 2a+b=8 → a=3, b=2.",
      example: {
        prompt: "f(x)=ax+b, f(0)=4 ve f(1)=7 ise a ve b kaçtır?",
        solutionLines: ["f(0)=b=4", "f(1)=a+b=7 → a=3"],
        answer: "a=3, b=4.",
      },
      miniConclusion: "İki bilinmeyen için iki koşul gerekir. Şimdi iki fonksiyonun art arda uygulandığı bileşkeye bakalım.",
      miniChallenge: {
        question: "f(x)=ax+b, f(0)=2 ise b kaçtır?",
        answer: "2 (f(0)=b).",
      },
    },
    {
      step: 4,
      title: "Bileşke Fonksiyon",
      pattern: "discovery",
      bridge: "f(x)=x+1 ve g(x)=2x iken (f∘g)(3) ifadesini hangi sırayla hesaplarsın?",
      rule: "(f∘g)(x) = f(g(x)) — İÇTEN dışa uygulanır: önce g hesaplanır, çıkan sonuç f'e girdi olarak verilir.",
      why: [
        "(f∘g)(x) ifadesinde g(x), f'in İÇİNDE yazılıdır; bu yüzden önce g hesaplanmalıdır.",
        "g(x)'in sonucu bir sayı hâline gelir, bu sayı sonra f kuralına x yerine konur.",
        "Sırayı ters çevirip önce f'i hesaplamak (g∘f gibi) tamamen farklı bir sonuç verir.",
      ],
      diagram: CompositeFunctionDiagram(),
      diagramCaption: "(f∘g)(x)=f(g(x)) — önce g(x) hesaplanır, sonucu f'e girdi olur.",
      example: {
        prompt: "f(x)=x+1, g(x)=2x ise (f∘g)(3) kaçtır?",
        solutionLines: ["Önce g(3)=6", "Sonra f(6)=6+1"],
        answer: "7.",
      },
      miniConclusion: "Bileşkede önce içteki fonksiyon hesaplanır. Şimdi sıranın neden bu kadar kritik olduğuna bakalım.",
      miniChallenge: {
        question: "f(x)=x², g(x)=x+2 ise (f∘g)(1) kaçtır?",
        answer: "9 (önce g(1)=3, sonra f(3)=9).",
      },
    },
    {
      step: 5,
      title: "f∘g vs g∘f Sıra Tuzağı",
      pattern: "misconception",
      bridge: "(f∘g)(3) ile (g∘f)(3) aynı sonucu verir mi?",
      rule: "Genel olarak f∘g ≠ g∘f'dir — bileşkede SIRA sonucu değiştirir; hangi fonksiyonun içte hangisinin dışta olduğu net şekilde ayırt edilmelidir.",
      why: [
        "(f∘g)(x)'te önce g, sonra f uygulanırken, (g∘f)(x)'te önce f, sonra g uygulanır.",
        "Bu iki farklı işlem sırası genellikle birbirinden farklı sayısal sonuçlar üretir.",
        "f(x)=x+1, g(x)=2x örneğinde (f∘g)(3)=7 iken (g∘f)(3)=8 çıkar — ikisi eşit değildir.",
      ],
      diagram: CompositeOrderTrapDiagram(),
      diagramCaption: "f(x)=x+1, g(x)=2x: (f∘g)(3)=7 ama (g∘f)(3)=8 — sıra sonucu değiştirir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"(f∘g)(x) ile (g∘f)(x) aynı iki fonksiyonun bileşkesi olduğu için her zaman eşittir.\"",
        whyWrong: "Bileşke işlemi sıraya bağımlıdır: hangi fonksiyonun önce (içte), hangisinin sonra (dışta) uygulandığı sonucu değiştirir. f∘g ile g∘f genellikle FARKLI sonuçlar verir.",
      },
      example: {
        prompt: "f(x)=x−2, g(x)=3x ise (g∘f)(4) kaçtır?",
        solutionLines: ["Önce f(4)=2", "Sonra g(2)=6"],
        answer: "6.",
      },
      miniConclusion: "Bileşkede sıra değiştirilemez, f∘g ile g∘f genelde farklıdır. Şimdi özel bir sembolle tanımlanan işlemlere bakalım.",
      miniChallenge: {
        question: "f(x)=x+3, g(x)=x² ise (f∘g)(2) kaçtır?",
        answer: "7 (önce g(2)=4, sonra f(4)=7).",
      },
    },
    {
      step: 6,
      title: "Tanımlı İşlem ve Değişme Özelliği",
      pattern: "worked-question",
      bridge: "a∗b = a²+b şeklinde tanımlanmış özel bir işlem verilse, 3∗2 nasıl hesaplanır?",
      rule: "Tanımlı (özel) işlemde, sembolün kuralı VERİLDİĞİ GİBİ uygulanır. Kuralın değişme özelliği (a∗b=b∗a) olup olmadığı, kuralın simetrik olup olmadığına bakılarak anlaşılır.",
      why: [
        "a∗b=a²+b kuralında, sembolün solundaki değer kareye, sağındaki değer ise doğrudan toplama girer.",
        "3∗2 hesaplanırken 3 kareye (9), 2 ise doğrudan eklenir (9+2=11).",
        "Kural a ve b için simetrik olmadığından (a² var ama b² yok), a∗b genellikle b∗a'ya eşit değildir.",
      ],
      diagram: DefinedOperationDiagram(),
      diagramCaption: "a∗b=a²+b: 3∗2=11, ama 2∗3=7 — kural simetrik olmadığından farklı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "a∗b = a²+b tanımlıysa 4∗1 kaçtır?",
        solutionLines: ["4²+1"],
        answer: "17.",
      },
      miniConclusion: "Tanımlı işlemde kural aynen uygulanır, simetri yoksa değişme özelliği de yoktur. Son olarak kaydırmalı görüntülerdeki klasik bir hataya bakalım.",
      miniChallenge: {
        question: "a∗b = 2a−b tanımlıysa 5∗3 kaçtır?",
        answer: "7 (2·5−3).",
      },
    },
    {
      step: 7,
      title: "Kaydırmalı Görüntü Tuzağı",
      pattern: "misconception",
      bridge: "f(x)=x²+3 iken f(x+1) istenirse, x'e sadece 1 mi eklenir yoksa x'in TAMAMI mı değişir?",
      rule: "f(x+1) hesaplanırken, kuraldaki x yerine TÜMÜYLE (x+1) yazılır: f(x+1)=(x+1)²+3. Yalnızca sonuca 1 eklemek (f(x)+1) FARKLI ve YANLIŞ bir ifadedir.",
      why: [
        "f(a) kuralı, x yerine a'yı YAZMA işlemidir; burada a=(x+1) olduğundan x'in bulunduğu HER yere (x+1) yazılır.",
        "f(x)+1 ifadesi ise f'in SONUCUNA 1 eklemektir, bu tamamen farklı bir işlemdir.",
        "(x+1)²+3 ile x²+3+1 (=x²+4) genellikle birbirinden farklı ifadelerdir.",
      ],
      diagram: ShiftedInputTrapDiagram(),
      diagramCaption: "f(x+1)=(x+1)²+3 doğru; f(x)+1=x²+4 farklı bir ifadedir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"f(x+1) demek, f(x) sonucuna 1 eklemek demektir.\"",
        whyWrong: "f(x+1), kuraldaki x yerine TÜMÜYLE (x+1) yazmayı gerektirir. f(x)+1 ise f'in sonucuna sonradan 1 eklemektir; bu iki işlem genellikle farklı sonuçlar verir.",
      },
      example: {
        prompt: "f(x) = 2x + 1 ise f(x+2) ifadesi nedir?",
        solutionLines: ["x yerine tümüyle (x+2) yazılır: 2(x+2)+1"],
        answer: "2x+5.",
      },
      miniConclusion: "Fonksiyonlar ve İşlem konusunu tamamladın! Fonksiyon tanımından bileşkeye, katsayı bulmadan tanımlı işleme ve kaydırmalı görüntüye kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "f(x)=3x ise f(x+1) ifadesi nedir?",
        answer: "3x+3 (3(x+1)).",
      },
    },
  ],
  finalSummary: [
    "Fonksiyon: her girdiye TEK çıktı; f(a), kuralda x yerine a yazmaktır.",
    "Bir girdiye birden fazla çıktı varsa bu bir bağıntıdır, fonksiyon değildir.",
    "f(x)=ax+b'de a ve b'yi bulmak için iki koşul (iki f değeri) gerekir.",
    "(f∘g)(x)=f(g(x)) — önce g (içteki), sonra f (dıştaki) hesaplanır.",
    "f∘g genellikle g∘f'ye eşit değildir; sıra sonucu değiştirir.",
    "Tanımlı işlemde sembolün kuralı aynen uygulanır; simetrik değilse değişme özelliği yoktur.",
    "f(x+1) hesaplanırken x yerine TÜMÜYLE (x+1) yazılır; f(x)+1'den farklıdır.",
  ],
};
