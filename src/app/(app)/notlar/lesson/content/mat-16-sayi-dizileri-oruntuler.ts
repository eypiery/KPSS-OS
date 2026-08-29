import {
  ArithmeticGeneralTermDiagram,
  ArithmeticSumDiagram,
  GeometricPatternDiagram,
  OffByOneTrapDiagram,
  PatternTypeRecognitionDiagram,
  SecondDifferenceDiagram,
  ShapePatternDiagram,
  TwoWayQuestionDiagram,
} from "../diagrams/sayi-dizileri-oruntuler-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-16-sayi-dizileri-oruntuler.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → discovery(2) → misconception(3) →
 * rule-first(4) → rule-first(5) → misconception(6) → worked-question(7)
 * → worked-question(8) — art arda en fazla 2 aynı pattern (4,5 ve 7,8).
 */
export const mat16SayiDizileriOruntulerLesson: LessonContent = {
  hero: {
    title: "Sayı Dizileri ve Örüntüler",
    oneLiner:
      "KPSS'de kural bulma ve terim hesabı düzeyinde sorulan bu konu, ardışık terimler arasındaki farkı ya da oranı tanımaktan ibarettir; ileri dizi teorisi kapsam dışıdır.",
    importance: "Düşük",
  },
  sections: [
    {
      step: 1,
      title: "Örüntü Türünü Tanıma",
      pattern: "rule-first",
      rule: "Ardışık terimler arasındaki FARK sabitse dizi ARİTMETİKTİR; ORAN sabitse dizi GEOMETRİKTİR. Fark bile sabit değilse (örn. kare sayılar) ikinci farklara bakılır.",
      why: [
        "Bir örüntünün türünü anlamanın ilk adımı, ardışık terimler arasında neyin sabit kaldığına bakmaktır.",
        "Toplanarak ilerleyen diziler aritmetik, çarpılarak ilerleyenler geometriktir.",
        "Fark da sabit değilse (1,4,9,16 gibi), farkların kendisi bir örüntü oluşturur — bu durumda ikinci farklara bakılır.",
      ],
      diagram: PatternTypeRecognitionDiagram(),
      diagramCaption: "2,5,8,11 (fark +3 sabit → aritmetik); 2,6,18,54 (oran ×3 sabit → geometrik).",
      badges: ["temel-kural"],
      example: {
        prompt: "3, 7, 11, 15, ... dizisi hangi türdendir?",
        solutionLines: ["Ardışık farklar: 4,4,4 (sabit)"],
        answer: "Aritmetik (ortak fark d=4).",
      },
      miniConclusion: "Fark sabitse aritmetik, oran sabitse geometrik. Şimdi aritmetik dizinin genel terim kuralını türetelim.",
      miniChallenge: {
        question: "1, 3, 9, 27, ... dizisi hangi türdendir?",
        answer: "Geometrik (ortak oran r=3).",
      },
    },
    {
      step: 2,
      title: "Aritmetik Dizi Genel Terimi",
      pattern: "discovery",
      bridge: "İlk terime ortak farkı kaç kez eklersek n. terime ulaşırız?",
      rule: "Aritmetik dizide genel terim aₙ = a₁ + (n−1)·d'dir (a₁: ilk terim, d: ortak fark).",
      why: [
        "İkinci terime ulaşmak için a₁'e d bir kez eklenir: a₂=a₁+d.",
        "Üçüncü terime ulaşmak için d iki kez eklenmiştir: a₃=a₁+2d.",
        "Bu örüntüyü izleyerek, n. terime ulaşmak için d TAM OLARAK (n−1) kez eklenmiş olur.",
      ],
      diagram: ArithmeticGeneralTermDiagram(),
      diagramCaption: "a₁, a₁+d, a₁+2d, a₁+3d... → n. terimde d, (n−1) kez eklenir.",
      example: {
        prompt: "İlk terimi 5, ortak farkı 3 olan aritmetik dizinin 10. terimi kaçtır?",
        solutionLines: ["a₁₀ = 5 + (10−1)·3"],
        answer: "32.",
      },
      miniConclusion: "d, ilk terime (n−1) kez eklenir. Şimdi bu (n−1) çarpanının neden sık unutulduğuna bakalım.",
      miniChallenge: {
        question: "İlk terimi 2, ortak farkı 4 olan dizinin 6. terimi kaçtır?",
        answer: "22 (2+5·4).",
      },
    },
    {
      step: 3,
      title: "(n−1) Çarpanı Tuzağı",
      pattern: "misconception",
      bridge: "Formülde neden n değil (n−1) kullanılıyor? İlk terime hiç d eklenmemesi gerektiğini unutursak ne olur?",
      rule: "aₙ = a₁ + (n−1)·d formülünde (n−1) ZORUNLUDUR; n kullanmak (aₙ=a₁+n·d) ilk terime FAZLADAN bir d ekler ve tüm dizide hata yapar.",
      why: [
        "İlk terim (n=1) formülde hiç d almamalıdır, çünkü kendisi zaten a₁'dir.",
        "(n−1) yerine n konursa, n=1 için a₁+d çıkar — bu yanlıştır çünkü ilk terime hiç fark eklenmemelidir.",
        "Bu hata her terimi bir d kadar kaydırarak tüm hesaplamayı bozar.",
      ],
      diagram: OffByOneTrapDiagram(),
      diagramCaption: "aₙ=a₁+(n−1)d doğru; aₙ=a₁+n·d yanlış (ilk terime fazladan d eklenir).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"aₙ = a₁ + n·d formülünü kullanırım, n'yi doğrudan yerine koyarım.\"",
        whyWrong: "Bu formül ilk terime (n=1 için) fazladan bir d ekler. Doğru formül aₙ=a₁+(n−1)d'dir; ilk terimde (n−1)=0 olduğundan hiç d eklenmez.",
      },
      example: {
        prompt: "İlk terimi 10, ortak farkı 2 olan dizinin 1. terimi (a₁) kaç olmalıdır?",
        solutionLines: ["a₁ = 10 + (1−1)·2 = 10 + 0"],
        answer: "10 (kendisi, d hiç eklenmez).",
      },
      miniConclusion: "(n−1) çarpanı, ilk terimin hiç fark almamasını garanti eder. Şimdi aritmetik dizinin toplam formülüne geçelim.",
      miniChallenge: {
        question: "aₙ=a₁+(n−1)d formülünde n=1 iken (n−1) kaçtır?",
        answer: "0 (ilk terime d hiç eklenmez).",
      },
    },
    {
      step: 4,
      title: "Aritmetik Dizi Toplamı",
      pattern: "rule-first",
      bridge: "Bir aritmetik dizinin ilk n terimini tek tek toplamadan hesaplamanın yolu nedir?",
      rule: "Aritmetik dizide ilk n terimin toplamı Sₙ = n·(a₁+aₙ)/2'dir — terim SAYISI çarpı uç değerlerin ORTALAMASI.",
      why: [
        "Aritmetik dizide uzak uçlardan alınan çiftlerin toplamı hep aynıdır (a₁+aₙ = a₂+aₙ₋₁ = ...).",
        "Bu sabit çift toplamı, (a₁+aₙ)/2 ortalamasıyla temsil edilebilir.",
        "Toplam, bu ortalamanın terim sayısı (n) ile çarpılmasıyla bulunur.",
      ],
      diagram: ArithmeticSumDiagram(),
      diagramCaption: "Sₙ=n·(a₁+aₙ)/2 (terim sayısı × uçların ortalaması); n=(son−ilk)/d+1.",
      badges: ["temel-kural"],
      example: {
        prompt: "İlk terimi 2, son terimi 20 olan ve 10 terimden oluşan aritmetik dizinin toplamı kaçtır?",
        solutionLines: ["S₁₀ = 10·(2+20)/2"],
        answer: "110.",
      },
      miniConclusion: "Toplam, terim sayısı ile uçların ortalamasının çarpımıdır. Şimdi toplamanın yerini almanın olduğu geometrik örüntüye bakalım.",
      miniChallenge: {
        question: "İlk terimi 1, son terimi 9 olan 5 terimli bir dizinin toplamı kaçtır?",
        answer: "25 (5·(1+9)/2).",
      },
    },
    {
      step: 5,
      title: "Geometrik Örüntü",
      pattern: "rule-first",
      bridge: "Aritmetik dizide terimler toplanarak ilerliyordu — bazı örüntülerde ise ÇARPILARAK ilerler.",
      rule: "Geometrik örüntüde ardışık terimler arası ORAN sabittir (ortak oran r); genel terim aₙ = a₁·r^(n−1)'dir.",
      why: [
        "Her terim, bir öncekinin sabit bir r katıdır: a₂=a₁·r, a₃=a₁·r², ...",
        "n. terime ulaşmak için bu çarpma işlemi (n−1) kez tekrarlanmış olur.",
        "Bu yüzden genel terimde r'nin üssü de (n−1)'dir, tıpkı aritmetik dizide d'nin katsayısının (n−1) olması gibi.",
      ],
      diagram: GeometricPatternDiagram(),
      diagramCaption: "a₁, a₁r, a₁r², a₁r³... → aₙ=a₁·r^(n−1).",
      example: {
        prompt: "İlk terimi 3, ortak oranı 2 olan geometrik dizinin 5. terimi kaçtır?",
        solutionLines: ["a₅ = 3·2⁴"],
        answer: "48.",
      },
      miniConclusion: "Geometride üs, aritmetikte çarpan (n−1)'dir. Şimdi farkın kendisinin de sabit olmadığı kare tabanlı örüntülere bakalım.",
      miniChallenge: {
        question: "İlk terimi 5, ortak oranı 3 olan dizinin 3. terimi kaçtır?",
        answer: "45 (5·3²).",
      },
    },
    {
      step: 6,
      title: "Kare Tabanlı Örüntü",
      pattern: "misconception",
      bridge: "1, 4, 9, 16 dizisinde ardışık farklar 3, 5, 7'dir — bu dizi aritmetik midir?",
      rule: "İlk farklar SABİT DEĞİLSE dizi aritmetik DEĞİLDİR; farkların kendisi bir örüntü oluşturuyorsa İKİNCİ farklara bakılır. 1,4,9,16 dizisinde ikinci farklar sabittir (2), kural n²'dir.",
      why: [
        "1,4,9,16'nın ardışık farkları 3,5,7'dir — bunlar sabit olmadığından dizi aritmetik değildir.",
        "Ama bu farkların kendi aralarındaki fark (5−3=2, 7−5=2) sabittir; bu, ikinci derece (kare) bir örüntüye işaret eder.",
        "Gerçekten de 1,4,9,16 sırasıyla 1²,2²,3²,4²'dir — kural n²'dir.",
      ],
      diagram: SecondDifferenceDiagram(),
      diagramCaption: "1,4,9,16: ilk farklar (3,5,7) sabit değil; ikinci farklar (2,2) sabit → kural n².",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"1,4,9,16 dizisinde farklar sabit olmadığı için bu dizide bir kural bulunamaz.\"",
        whyWrong: "Farklar sabit olmasa da kendi aralarında bir örüntü (ikinci fark) oluşturabilir. Burada ikinci farklar sabit (2) olduğundan dizi kare tabanlıdır: kural n²'dir.",
      },
      example: {
        prompt: "2, 5, 10, 17, ... dizisinin ilk ve ikinci farkları nedir?",
        solutionLines: ["İlk farklar: 3,5,7 (sabit değil)", "İkinci farklar: 2,2 (sabit)"],
        answer: "Kare tabanlı örüntü (kural n²+1).",
      },
      miniConclusion: "İlk fark sabit değilse ikinci farka bakılır. Şimdi bu mantığı şekil örüntülerinde bir KPSS sorusuyla uygulayalım.",
      miniChallenge: {
        question: "1, 4, 9, 16 dizisinin 5. terimi kaçtır?",
        answer: "25 (5²).",
      },
    },
    {
      step: 7,
      title: "Şekil Örüntüsü",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: kibrit çöpleriyle oluşturulan bir şeklin n. adımdaki çöp sayısı nasıl bulunur?",
      rule: "Şekil örüntülerinde n. adımdaki nesne sayısı n cinsinden bir kurala bağlanır; artış her adımda SABİTSE kural an+b (doğrusal) biçimindedir.",
      why: [
        "Adımlar arasındaki artış incelenerek örüntünün doğrusal mı yoksa kareye bağlı mı olduğu anlaşılır.",
        "Artış sabitse (örneğin her adımda +2 kibrit), kural an+b biçiminde yazılabilir.",
        "İlk birkaç adımın değerleri bu kuralda yerine konularak a ve b katsayıları çözülür.",
      ],
      diagram: ShapePatternDiagram(),
      diagramCaption: "Adım 1:3, Adım 2:5, Adım 3:7 → her adımda +2 → kural 2n+1.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Bir örüntüde 1. adımda 3, 2. adımda 5, 3. adımda 7 kibrit kullanılıyorsa 10. adımda kaç kibrit kullanılır?",
        solutionLines: ["Kural: 2n+1", "10. adım: 2·10+1"],
        answer: "21.",
      },
      miniConclusion: "Sabit artışlı şekil örüntüleri an+b kuralına oturur. Son olarak örüntü sorularının iki farklı yönüne bakalım.",
      miniChallenge: {
        question: "Kuralı 3n−1 olan bir örüntüde 4. adımda kaç nesne vardır?",
        answer: "11 (3·4−1).",
      },
    },
    {
      step: 8,
      title: "İki Yönlü Sorular",
      pattern: "worked-question",
      bridge: "Son olarak örüntü sorularının ters yönden nasıl sorulabileceğine bakalım: bir terimin kaçıncı sırada olduğunu bulmak.",
      rule: "\"n. terim kaçtır\" sorularında kural, verilen n değeriyle hesaplanır. \"Bu sayı kaçıncı terimdir\" sorularında ise kural o sayıya EŞİTLENİR ve n için çözülür.",
      why: [
        "İlk soru tipinde n bilinir, kuralda yerine konur ve terimin değeri bulunur.",
        "İkinci soru tipinde ise terimin değeri bilinir ama n bilinmez; kural bu değere eşitlenip bir denklem çözülür.",
        "Aynı kural, hangi bilginin verildiğine göre iki farklı yönde kullanılabilir.",
      ],
      diagram: TwoWayQuestionDiagram(),
      diagramCaption: "\"10. terim kaçtır?\" → n=10 ile hesapla. \"77 kaçıncı terim?\" → kuralı 77'ye eşitle, n'i çöz.",
      example: {
        prompt: "Genel terimi aₙ=3n+2 olan bir dizide 41 sayısı kaçıncı terimdir?",
        solutionLines: ["3n+2=41", "3n=39"],
        answer: "13. terim (n=13).",
      },
      miniConclusion: "Sayı Dizileri ve Örüntüler konusunu tamamladın! Örüntü türünü tanımaktan genel terime, toplam formülünden ikinci farka ve iki yönlü sorulara kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Genel terimi aₙ=2n+3 olan dizide 4. terim kaçtır?",
        answer: "11 (2·4+3).",
      },
    },
  ],
  finalSummary: [
    "Fark sabitse aritmetik, oran sabitse geometrik; fark sabit değilse ikinci farka bakılır.",
    "Aritmetik genel terim: aₙ=a₁+(n−1)d — ilk terime hiç d eklenmez ((n−1)=0).",
    "Aritmetik toplam: Sₙ=n·(a₁+aₙ)/2 (terim sayısı × uçların ortalaması).",
    "Geometrik genel terim: aₙ=a₁·r^(n−1).",
    "Kare tabanlı örüntülerde (1,4,9,16) ilk farklar sabit değildir, ikinci farklar sabittir.",
    "Sabit artışlı şekil örüntüleri an+b kuralına oturur.",
    "\"n. terim kaçtır\" → n'i kuralda yerine koy; \"kaçıncı terim\" → kuralı değere eşitleyip n'i çöz.",
  ],
};
