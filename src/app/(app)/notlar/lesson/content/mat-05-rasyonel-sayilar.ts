import {
  CloseToOneDiagram,
  DensityDiagram,
  FourOperationsDiagram,
  FractionTypesDiagram,
  NegativeOrderDiagram,
  PizzaSliceDiagram,
  RepeatingDecimalDiagram,
} from "../diagrams/rasyonel-sayilar-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-05-rasyonel-sayilar.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → worked-question(2) → discovery(3) →
 * misconception(4) → rule-first(5) → worked-question(6) → rule-first(7)
 * — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat05RasyonelSayilarLesson: LessonContent = {
  hero: {
    title: "Rasyonel Sayılar (Kesirler)",
    oneLiner:
      "Kesir aritmetiği ile sıralama becerisini test eder — hem doğrudan işlem sorularının hem de tüm problem konularının (MAT-13) hesap altyapısıdır.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Rasyonel Sayı ve Kesir Türleri",
      pattern: "rule-first",
      rule:
        "Rasyonel sayı, a/b biçiminde yazılabilen (a,b tam sayı, b≠0) her sayıdır. Basit kesrin değeri 1'den küçük, bileşik kesrinki 1 ve üstündür; tam sayılı kesir a b/c = (ac+b)/c ile bileşiğe çevrilir.",
      why: [
        "Payda asla 0 olamaz (tanımsızlık).",
        "Pay paydadan küçükse kesir 'tam olmamış'tır (basit).",
        "Pay paydaya eşit ya da büyükse en az bir bütünü kapsar (bileşik).",
      ],
      diagram: FractionTypesDiagram(),
      diagramCaption: "3/4 basit, 5/4 bileşik, 1 2/3 tam sayılı kesir örnekleri.",
      example: {
        prompt: "1 2/3 tam sayılı kesrini bileşik kesre çevir.",
        solutionLines: ["a=1, b=2, c=3", "(1×3+2)/3"],
        answer: "5/3.",
      },
      miniConclusion: "Basit<1, bileşik≥1, tam sayılı=(ac+b)/c. Şimdi kesirlerle dört işlemi öğrenelim.",
      miniChallenge: {
        question: "7/3 bileşik kesrini tam sayılı kesre çevirirsen ne olur?",
        answer: "2 1/3 (7=3×2+1).",
      },
    },
    {
      step: 2,
      title: "Kesirlerde Dört İşlem",
      pattern: "worked-question",
      bridge: "Kesir türlerini tanıdık — şimdi onlarla nasıl işlem yapılacağına bakalım.",
      rule: "Toplama/çıkarmada paydalar EKOK'ta eşitlenir. Çarpmada pay×pay, payda×payda çarpılır (önce sadeleştirmek hız kazandırır). Bölmede ikinci kesir ters çevrilip çarpılır.",
      why: [
        "Farklı paydalı kesirler doğrudan toplanamaz — ortak birim (EKOK) gerekir.",
        "Çarpma paydaları eşitlemeyi gerektirmez, doğrudan çarpılır.",
        "Bölme, ikinci kesrin tersiyle çarpmaya eşdeğerdir.",
      ],
      diagram: FourOperationsDiagram(),
      diagramCaption: "Topla/çıkar→EKOK; çarp→düz çarpım; böl→ters çevir çarp.",
      badges: ["temel-kural"],
      example: {
        prompt: "1/2 ÷ 2/3 işleminin sonucu nedir?",
        solutionLines: ["İkinciyi ters çevir: 1/2 × 3/2"],
        answer: "3/4.",
      },
      miniConclusion: "Topla/çıkar=EKOK, çarp=düz, böl=ters çevir çarp. Şimdi kesirleri büyüklüklerine göre sıralamayı öğrenelim.",
      miniChallenge: {
        question: "1/4 + 1/3 işleminin sonucu nedir (EKOK=12)?",
        answer: "7/12 (3/12+4/12).",
      },
    },
    {
      step: 3,
      title: "Sıralama: Payda veya Pay Eşitken",
      pattern: "discovery",
      bridge: "Bir pastayı 4 kişiye mi, 8 kişiye mi bölersen dilim daha büyük olur? Önce tahmin et.",
      rule: "Paydalar eşitse payı büyük olan kesir büyüktür. Paylar eşitse paydası KÜÇÜK olan kesir büyüktür.",
      why: [
        "Aynı sayıda dilime bölünmüşse, daha çok dilim alan (büyük pay) daha büyük pay alır.",
        "Aynı sayıda dilim alıyorsan, pasta az kişiye bölünmüşse (küçük payda) her dilim daha büyüktür.",
        "Bu yüzden pay eşitken KÜÇÜK payda daha büyük kesri verir.",
      ],
      diagram: PizzaSliceDiagram(),
      diagramCaption: "1/4, 1/8'den büyüktür — pasta az kişiye (4) bölününce dilim büyür.",
      example: {
        prompt: "1/4 ile 1/8'den hangisi büyüktür?",
        solutionLines: ["Paylar eşit (1)", "Payda küçük olan (4) daha büyük kesirdir"],
        answer: "1/4 > 1/8.",
      },
      miniConclusion: "Payda eşit→pay büyük kazanır; pay eşit→payda küçük kazanır. Şimdi daha zor bir sıralama tipine bakalım.",
      miniChallenge: {
        question: "3/5 ile 4/5'ten hangisi büyüktür (paydalar eşit)?",
        answer: "4/5 (payı büyük olan).",
      },
    },
    {
      step: 4,
      title: "1'e Yakınlık Kuralı",
      pattern: "misconception",
      bridge: "Pay ve payda hem farklı hem de belirli bir örüntüyle artıyorsa, farklı bir kısayol kullanılır.",
      rule: "Pay-payda farkı eşit olan pozitif basit kesirlerde, payı (ve paydası) büyük olan kesir 1'e daha yakındır, dolayısıyla daha büyüktür: 3/4 < 4/5 < 5/6.",
      why: [
        "Her kesirde pay ile payda arasındaki fark 1'dir (3/4, 4/5, 5/6).",
        "Pay ve payda büyüdükçe kesir 1'e yaklaşır.",
        "Bu yüzden en büyük pay-paydaya sahip olan (5/6) en büyük kesirdir.",
      ],
      diagram: CloseToOneDiagram(),
      diagramCaption: "3/4, 4/5, 5/6 sayı doğrusunda 1'e doğru sıralanır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"3/4, 4/5, 5/6 kesirlerinde payda büyüdükçe kesir küçülür, o yüzden 5/6 en küçüktür.\"",
        whyWrong: "Bu kural yalnızca PAY SABİTKEN geçerlidir. Burada hem pay hem payda birlikte büyüyor ve farkları sabit (1) kalıyor — bu durumda büyüyen kesir 1'e yaklaşır ve BÜYÜR, küçülmez.",
      },
      example: {
        prompt: "5/6 ile 6/7'den hangisi büyüktür (ikisinde de fark 1)?",
        solutionLines: ["Payı-paydası büyük olan 1'e daha yakındır."],
        answer: "6/7 (5/6'dan büyük).",
      },
      miniConclusion: "Fark eşitse, büyük pay-payda 1'e yakındır ve büyüktür. Şimdi bu kuralın negatif kesirlerde nasıl değiştiğine bakalım.",
      miniChallenge: {
        question: "7/8 ile 3/4'ten hangisi 1'e daha yakındır?",
        answer: "7/8 (pay-payda farkı 1, daha büyük değerler).",
      },
    },
    {
      step: 5,
      title: "Negatif Kesirlerde Sıralama",
      pattern: "rule-first",
      bridge: "Pozitif kesirlerdeki sıralama kurallarını öğrendik — negatifte tam tersi olur.",
      rule: "Negatif kesirlerde büyüklük sıralaması, pozitifteki sıranın TAM TERSİNE döner.",
      why: [
        "Pozitifte 3/4 < 4/5 idi.",
        "Aynı kesirlerin negatifleri alınınca büyüklük ilişkisi ters döner.",
        "Bu yüzden −4/5 < −3/4 olur (mutlak değeri büyük olan negatif, DEĞERCE küçüktür).",
      ],
      diagram: NegativeOrderDiagram(),
      diagramCaption: "Pozitifte 3/4<4/5 idi; negatifte −4/5<−3/4 olur.",
      example: {
        prompt: "−3/4 ile −4/5'ten hangisi büyüktür?",
        solutionLines: ["Pozitifte 3/4 < 4/5 idi, negatifte ters döner."],
        answer: "−3/4 (−4/5'ten büyük).",
      },
      warning: {
        color: "red",
        text: "Mutlak değerce büyük olan negatif sayı, DEĞERCE küçüktür — pozitif alışkanlığı taşınırsa sıra ters kurulur.",
      },
      miniConclusion: "Negatifte sıralama pozitifin tersidir. Şimdi ondalık sayılara, özellikle devirli olanlara geçelim.",
      miniChallenge: {
        question: "−1/2 ile −1/3'ten hangisi büyüktür?",
        answer: "−1/3 (mutlak değerce küçük olan negatif, değerce büyüktür).",
      },
    },
    {
      step: 6,
      title: "Devirli Ondalığın Kesre Çevrimi",
      pattern: "worked-question",
      bridge: "Şimdi kesirlerin ondalık karşılığına, özellikle tekrar eden (devirli) ondalıklara bakalım.",
      rule: "Devirli ondalığı kesre çevirme: (sayının tamamı − devretmeyen kısım) / (devreden hane kadar 9, devretmeyen hane kadar 0).",
      why: [
        "0,3̄'te devreden kısım '3', devretmeyen kısım yok.",
        "Payda, devreden hane sayısı (1) kadar 9 olur: 9.",
        "Pay, tamamın devretmeyen kısmı çıkarılmış hâlidir: 3−0=3. Sonuç: 3/9=1/3.",
      ],
      diagram: RepeatingDecimalDiagram(),
      diagramCaption: "0,3̄ = 3/9 = 1/3 · 1,2̄ = (12−1)/9 = 11/9.",
      badges: ["kpss-sik"],
      example: {
        prompt: "0,1̅2̅ (12 devirli) hangi kesre eşittir?",
        solutionLines: ["Devreden 2 hane (12) → payda 99", "Devretmeyen yok → pay 12"],
        answer: "12/99.",
      },
      warning: {
        color: "purple",
        text: "9'lar devreden, 0'lar devretmeyen basamak sayısıncadır — ikisi yer değiştirilirse yanlış payda çıkar.",
      },
      miniConclusion: "Devirli ondalık = (tamamı−devretmeyen)/(9'lar+0'lar). Son olarak rasyonel sayıların ilginç bir özelliğine bakalım.",
      miniChallenge: {
        question: "0,7̄ (7 devirli) hangi kesre eşittir?",
        answer: "7/9.",
      },
    },
    {
      step: 7,
      title: "Rasyonel Sayıların Yoğunluğu",
      pattern: "rule-first",
      bridge: "Son olarak, iki rasyonel sayı arasında kaç rasyonel sayı olduğuna bakalım.",
      rule: "İki farklı rasyonel sayı arasında DAİMA sonsuz sayıda başka rasyonel sayı vardır (örneğin ikisinin aritmetik ortalaması).",
      why: [
        "İki sayının ortalaması her zaman ikisinin arasındadır.",
        "Bu ortalama ile uçlardan biri arasında yeni bir ortalama alınabilir.",
        "Bu işlem sonsuza kadar tekrarlanabilir, bu yüzden aralarında sonsuz rasyonel vardır.",
      ],
      diagram: DensityDiagram(),
      diagramCaption: "1/4 ile 1/2 arasında ortalama (3/8) daima bulunur — bu işlem sonsuz tekrarlanabilir.",
      example: {
        prompt: "1/4 ile 1/2 arasında bir rasyonel sayı bul.",
        solutionLines: ["Ortalama = (1/4+1/2)/2 = (3/4)/2"],
        answer: "3/8.",
      },
      miniConclusion: "Rasyonel Sayılar konusunu tamamladın! Artık kesirlerle işlem yapabilir, sıralayabilir ve ondalığa/kesre çevirebilirsin.",
      miniChallenge: {
        question: "İki farklı rasyonel sayı arasında kaç rasyonel sayı vardır?",
        answer: "Sonsuz.",
      },
    },
  ],
  finalSummary: [
    "Rasyonel sayı=a/b (b≠0). Basit<1, bileşik≥1, tam sayılı=(ac+b)/c.",
    "Topla/çıkar→EKOK; çarp→düz çarpım; böl→ters çevir çarp.",
    "Payda eşit→pay büyük kazanır; pay eşit→payda küçük kazanır.",
    "Fark eşit pozitif kesirlerde büyük pay-payda 1'e yakındır (3/4<4/5<5/6).",
    "Negatif kesirlerde sıralama TERSİNE döner.",
    "Devirli ondalık=(tamamı−devretmeyen)/(9'lar+0'lar). 0,3̄=1/3.",
    "İki rasyonel sayı arasında daima sonsuz rasyonel sayı vardır.",
  ],
};
