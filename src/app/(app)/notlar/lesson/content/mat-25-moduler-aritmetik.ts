import {
  DayProblemDiagram,
  DigitSumShortcutDiagram,
  ExponentPeriodDiagram,
  ModAdditionMultiplicationDiagram,
  ModChoiceTrapDiagram,
  ModularDefinitionDiagram,
  NegativeModTrapDiagram,
  ZeroRemainderTrapDiagram,
} from "../diagrams/moduler-aritmetik-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-25-moduler-aritmetik.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * discovery(4) → worked-question(5) → misconception(6) → rule-first(7) →
 * worked-question(8) — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat25ModulerAritmetikLesson: LessonContent = {
  hero: {
    title: "Modüler Aritmetik",
    oneLiner:
      "Sayıların bir modüle göre kalanları üzerinden yapılan işlem. MAT-03'teki bölünebilme ve MAT-08'deki birler basamağı mantığının, gün/saat gibi devirli problemlere genişlemesi.",
    importance: "Düşük",
  },
  sections: [
    {
      step: 1,
      title: "Modüler Aritmetik Tanımı ve Kalan Aralığı",
      pattern: "rule-first",
      rule: "a ≡ b (mod m), a ile b'nin m'ye bölümünden kalanlarının AYNI olduğu anlamına gelir (a−b, m'ye tam bölünür). Kalan daima 0 ≤ kalan < m aralığındadır.",
      why: [
        "Modüler aritmetik, sayının kendisiyle değil, bir modüle göre bıraktığı KALANLA ilgilenir.",
        "İki sayının farkı modüle tam bölünüyorsa, bu iki sayı aynı kalan sınıfındadır.",
        "Kalan hiçbir zaman modüle eşit ya da ondan büyük olamaz; m'ye ulaştığı an bir sonraki tam bölüme geçilmiş demektir ve kalan 0'a döner.",
      ],
      diagram: ModularDefinitionDiagram(),
      diagramCaption: "a≡b (mod m) ⟺ a−b, m'ye tam bölünür; kalan her zaman 0 ile m−1 arasındadır.",
      badges: ["temel-kural"],
      example: {
        prompt: "17 sayısının 5'e göre kalanı kaçtır?",
        solutionLines: ["17=5·3+2"],
        answer: "2.",
      },
      miniConclusion: "Modüler aritmetik kalanla ilgilenir, kalan her zaman 0 ile m−1 arasındadır. Şimdi negatif bir sayının kalanının nasıl bulunduğuna bakalım.",
      miniChallenge: {
        question: "23 sayısının 7'ye göre kalanı kaçtır?",
        answer: "2 (23=7·3+2).",
      },
    },
    {
      step: 2,
      title: "Negatif Sayıda Kalan",
      pattern: "misconception",
      bridge: "−7 sayısının 5'e göre kalanı, doğrudan −7'yi 5'e bölüp kalanı negatif mi bırakmalı?",
      rule: "Negatif bir sayının moddaki kalanı DAİMA POZİTİF alınır: −7 mod 5 = 3, çünkü −7 = 5·(−2) + 3'tür.",
      why: [
        "Kalan tanımı gereği her zaman 0 ile m−1 arasında olmalıdır; negatif bir kalan bu tanıma uymaz.",
        "−7'den küçük en yakın 5 katı −10'dur (5·(−2)); −7 ile −10 arasındaki fark 3'tür, bu da kalandır.",
        "Negatif kalanı pozitife çevirmek için modül eklenir: −2+5=3 (çıkarmak değil, EKLEMEK doğru yöndür).",
      ],
      diagram: NegativeModTrapDiagram(),
      diagramCaption: "−7 = 5·(−2)+3 → kalan=3 (pozitif); −7 mod 5=−2 yazmak yanlıştır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"−7'yi 5'e bölünce kalan −2 çıkar, çünkü −7/5 yaklaşık −1,4'tür ve kalan negatif olabilir.\"",
        whyWrong: "Modüler aritmetikte kalan HER ZAMAN pozitiftir (0 ile m−1 arasında). −7=5·(−2)+3 yazılarak doğru kalan (3) bulunur; negatif bir kalan modülün tanımına aykırıdır.",
      },
      example: {
        prompt: "−13 sayısının 4'e göre kalanı kaçtır?",
        solutionLines: ["−13=4·(−4)+3"],
        answer: "3.",
      },
      miniConclusion: "Negatif sayılarda kalan her zaman pozitife tamamlanır. Şimdi büyük sayılarla toplama/çarpma işlemini modda nasıl kolaylaştıracağımıza bakalım.",
      miniChallenge: {
        question: "−9 sayısının 4'e göre kalanı kaçtır?",
        answer: "3 (−9=4·(−3)+3).",
      },
    },
    {
      step: 3,
      title: "Toplama ve Çarpmada Mod İndirgeme",
      pattern: "rule-first",
      bridge: "Çok büyük iki sayıyı toplamadan/çarpmadan önce, bunları küçültmenin bir yolu var mı?",
      rule: "(a+b) mod m = ((a mod m)+(b mod m)) mod m. (a×b) mod m = ((a mod m)×(b mod m)) mod m — her sayı işlem yapılmadan ÖNCE mod'a indirgenebilir.",
      why: [
        "Toplama ve çarpma işlemleri, kalanlar üzerinde de tutarlı bir şekilde çalışır.",
        "Büyük bir sayıyı toplamadan/çarpmadan önce küçük kalanına indirgemek, işlemi küçük sayılarla yapmaya izin verir.",
        "Sonunda tekrar mod alınması, ara işlemde ortaya çıkabilecek büyümeyi son kalan aralığına geri getirir.",
      ],
      diagram: ModAdditionMultiplicationDiagram(),
      diagramCaption: "(a+b) mod m ve (a×b) mod m, önce a ve b'yi mod'a indirgeyip işlem yapmaya izin verir.",
      badges: ["temel-kural"],
      example: {
        prompt: "(23×17) sayısının 5'e göre kalanı kaçtır?",
        solutionLines: ["23 mod 5=3, 17 mod 5=2", "3×2=6, 6 mod 5"],
        answer: "1.",
      },
      miniConclusion: "Büyük sayılar önce küçük kalanlarına indirgenip işlem yapılabilir. Şimdi bu mantığın büyük üslü ifadelere nasıl uygulandığına bakalım.",
      miniChallenge: {
        question: "(14+19) sayısının 6'ya göre kalanı kaçtır?",
        answer: "3 (14 mod 6=2, 19 mod 6=1, 2+1=3).",
      },
    },
    {
      step: 4,
      title: "Üslü İfadelerde Periyot",
      pattern: "discovery",
      bridge: "7¹⁰⁰ gibi devasa bir sayının 5'e göre kalanını bulmak için önce onu hesaplamak mı gerekir?",
      rule: "Büyük üslü ifadelerde önce TABAN mod'a indirgenir, sonra üssün PERİYODU bulunur — bu, MAT-08'deki birler basamağı periyodu mantığının aynısıdır.",
      why: [
        "7¹⁰⁰'ü doğrudan hesaplamak imkânsız derecede büyük bir sayı verir; bunun yerine taban önce 5'e göre kalanına (7≡2 mod 5) indirgenir.",
        "2'nin kuvvetlerinin 5'e göre kalanları belirli bir periyotla tekrar eder (2,4,3,1,2,4,3,1...).",
        "Üs, bu periyoda bölünüp kalana bakılarak doğru kalan bulunur — tıpkı MAT-08'de birler basamağı periyodu bulmak gibi.",
      ],
      diagram: ExponentPeriodDiagram(),
      diagramCaption: "7≡2(mod 5); 2ⁿ periyodu (2,4,3,1); 100÷4 kalan 0 → son eleman (1).",
      example: {
        prompt: "3¹⁰ sayısının 4'e göre kalanı kaçtır?",
        solutionLines: ["3ⁿ mod 4 periyodu: 3,1,3,1 (periyot 2)", "10÷2 kalan 0 → son eleman"],
        answer: "1.",
      },
      miniConclusion: "Taban mod'a indirgenir, üssün periyodu bulunur. Şimdi bu mantığın en sık sorulan uygulamasına, gün problemine bakalım.",
      miniChallenge: {
        question: "2⁵ sayısının 3'e göre kalanı kaçtır?",
        answer: "2 (2⁵=32, 32=3·10+2).",
      },
    },
    {
      step: 5,
      title: "Gün Problemi",
      pattern: "worked-question",
      bridge: "Bir KPSS klasiğini çözelim: bugün Pazartesi ise, 100 gün sonra hangi güne denk gelir?",
      rule: "Gün problemlerinde toplam ilerleme (n gün), haftanın 7 günlük periyoduna göre (mod 7) küçültülür; kalan kadar bugünden ileri sayılır.",
      why: [
        "Haftanın günleri 7'lik bir döngüyle tekrar eder; 7 gün sonra aynı güne dönülür.",
        "100 günün 7'ye göre kalanı (100 mod 7=2), gerçek ilerlemenin yalnızca 2 gün olduğunu gösterir (7'nin tam katları hep aynı güne döner).",
        "Bu 2 günlük kalan, başlangıç gününden (Pazartesi) itibaren sayılarak sonuç bulunur.",
      ],
      diagram: DayProblemDiagram(),
      diagramCaption: "100 mod 7=2 → Pazartesi'den 2 gün ileri = Çarşamba.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Bugün Perşembe ise 50 gün sonra hangi gündür?",
        solutionLines: ["50 mod 7 = 1"],
        answer: "Cuma (Perşembe'den 1 gün ileri).",
      },
      miniConclusion: "Gün problemleri mod 7 ile çözülür. Şimdi hangi problemde hangi modülün (7 mi 12 mi) kullanılacağına netlik getirelim.",
      miniChallenge: {
        question: "Bugün Salı ise 30 gün sonra hangi gündür?",
        answer: "Perşembe (30 mod 7=2, Salı'dan 2 gün ileri).",
      },
    },
    {
      step: 6,
      title: "Mod 7 vs Mod 12 Seçimi",
      pattern: "misconception",
      bridge: "Bir saat problemi de gün problemi gibi mod 7 ile mi çözülür?",
      rule: "Modül, problemin DEVİR uzunluğuna göre seçilir: gün problemlerinde mod 7 (haftanın 7 günü), saat problemlerinde mod 12 (veya 24) kullanılır. Bu ikisi birbirinin yerine KULLANILAMAZ.",
      why: [
        "Her devirli problemin kendine özgü bir periyodu vardır; gün probleminde bu periyot 7'dir (hafta), saat probleminde 12 veya 24'tür (saat kadranı).",
        "Yanlış modülü kullanmak (örneğin saat problemine mod 7 uygulamak), periyodu yanlış kabul ederek tamamen yanlış bir sonuca götürür.",
        "Problemi okurken 'hangi devir?' sorusu, doğru modülü seçmenin ilk adımıdır.",
      ],
      diagram: ModChoiceTrapDiagram(),
      diagramCaption: "Gün problemi → mod 7. Saat problemi → mod 12 (veya 24). Problem türü modülü belirler.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Devirli her problemde aynı modül (7) kullanılır, çünkü modüler aritmetik hep aynı mantıkla çalışır.\"",
        whyWrong: "Modül, problemin kendi devir uzunluğuna göre seçilir. Gün problemlerinde 7 (hafta), saat problemlerinde 12 veya 24 (saat kadranı) kullanılır — modül sabit değildir, probleme göre değişir.",
      },
      example: {
        prompt: "Saat tam 5:00 iken 50 saat sonra saat kaç olur (12 saatlik kadran)?",
        solutionLines: ["50 mod 12 = 2", "5+2"],
        answer: "7:00.",
      },
      miniConclusion: "Modül, problemin devir uzunluğuna göre seçilir. Şimdi bölünebilme konusuyla köprü kuran bir kısayola bakalım.",
      miniChallenge: {
        question: "Saat tam 10:00 iken 30 saat sonra saat kaç olur (12 saatlik kadran)?",
        answer: "4:00 (30 mod 12=6, 10+6=16→16−12=4).",
      },
    },
    {
      step: 7,
      title: "9'a/3'e Bölme Kısayolu",
      pattern: "rule-first",
      bridge: "Büyük bir sayının 9'a göre kalanını bulmak için sayının tamamıyla mı uğraşmak gerekir?",
      rule: "Bir sayının 9'a (veya 3'e) bölümünden kalanı, o sayının RAKAMLARI TOPLAMININ 9'a (veya 3'e) göre kalanına EŞİTTİR (MAT-03 bağlantısı).",
      why: [
        "10'un kuvvetleri (10, 100, 1000...) 9'a bölündüğünde her zaman 1 kalanını verir, bu da her basamağın katkısını rakamın kendisine indirger.",
        "Bu yüzden sayının 9'a göre kalanı, tüm rakamlarının toplamının 9'a göre kalanıyla aynı çıkar.",
        "Aynı mantık 3 için de geçerlidir, çünkü 9'a bölünen her sayı aynı zamanda 3'e de bölünür.",
      ],
      diagram: DigitSumShortcutDiagram(),
      diagramCaption: "4578 rakamları toplamı 24; 24'ün 9'a göre kalanı 6 → 4578 mod 9=6.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "2643 sayısının 9'a göre kalanı kaçtır?",
        solutionLines: ["Rakamlar toplamı: 2+6+4+3=15", "15'in 9'a göre kalanı"],
        answer: "6.",
      },
      miniConclusion: "9'a (ve 3'e) bölme kalanı, rakam toplamının kalanıyla aynıdır. Son olarak kalan sıfır çıktığında yapılan klasik bir yorum hatasına bakalım.",
      miniChallenge: {
        question: "1234 sayısının 3'e göre kalanı kaçtır?",
        answer: "1 (rakamlar toplamı 1+2+3+4=10, 10'un 3'e göre kalanı 1).",
      },
    },
    {
      step: 8,
      title: "Kalan Sıfır Tuzağı",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: bugün Salı ise, tam 14 gün sonra hangi gündür?",
      rule: "Kalan 0 çıktığında (tam bölünme), devirli problem BAŞLANGIÇ noktasına geri döner — 'hiç ilerleme olmadı' değil, 'tam bir devir tamamlandı' anlamına gelir.",
      why: [
        "14, 7'ye tam bölündüğünden (14 mod 7=0), bu tam olarak 2 haftalık bir devri temsil eder.",
        "Her tam devir (7 günün katları), haftanın başladığı güne geri döner.",
        "Bu yüzden kalan 0 çıktığında cevap, başlangıç günüyle (Salı) AYNI gündür — bu sonuç gözden kaçırılmamalıdır.",
      ],
      diagram: ZeroRemainderTrapDiagram(),
      diagramCaption: "14 mod 7=0 → tam devir tamamlanır, başlangıç günü (Salı) tekrar gelir.",
      example: {
        prompt: "Bugün Cuma ise 21 gün sonra hangi gündür?",
        solutionLines: ["21 mod 7 = 0"],
        answer: "Yine Cuma (tam devir).",
      },
      miniConclusion: "Modüler Aritmetik konusunu tamamladın! Tanımdan negatif kalana, mod indirgemeden periyoda, gün/saat problemlerinden 9'a bölme kısayoluna kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Bugün Çarşamba ise 28 gün sonra hangi gündür?",
        answer: "Yine Çarşamba (28 mod 7=0, tam devir).",
      },
    },
  ],
  finalSummary: [
    "a≡b (mod m) ⟺ a−b, m'ye tam bölünür; kalan her zaman 0 ile m−1 arasındadır.",
    "Negatif sayılarda kalan pozitife tamamlanır: −7 mod 5=3.",
    "(a+b) mod m ve (a×b) mod m, a ve b önce mod'a indirgenerek hesaplanabilir.",
    "Büyük üslerde taban mod'a indirgenir, üssün periyodu bulunur (MAT-08 mantığı).",
    "Gün problemleri mod 7, saat problemleri mod 12 (veya 24) ile çözülür.",
    "9'a/3'e bölme kalanı, rakamlar toplamının kalanına eşittir (MAT-03 bağlantısı).",
    "Kalan 0 çıkarsa devirli problem başlangıç noktasına (aynı gün/saat) döner.",
  ],
};
