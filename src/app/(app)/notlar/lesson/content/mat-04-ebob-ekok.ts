import {
  BoundDiagram,
  EbobEkokDefinitionDiagram,
  FractionPatternDiagram,
  GivenEbobDiagram,
  PrimeFactorMethodDiagram,
  ProblemSignalDiagram,
  ProductRelationDiagram,
  RemainderPatternDiagram,
} from "../diagrams/ebob-ekok-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-04-ebob-ekok.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → worked-question(2) → discovery(3) →
 * rule-first(4) → misconception(5) → worked-question(6) → misconception(7)
 * → rule-first(8) — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat04EbobEkokLesson: LessonContent = {
  hero: {
    title: "EBOB - EKOK",
    oneLiner:
      "Hem doğrudan hesap hem de klasik problem kalıplarıyla KPSS'nin en istikrarlı konularından biri. Tek bir yöntem, birçok soru tipini çözer.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "EBOB ve EKOK Tanımı",
      pattern: "rule-first",
      rule: "EBOB, sayıları birlikte bölen en büyük doğal sayıdır. EKOK, sayıların ortak katlarının en küçüğüdür.",
      why: [
        "EBOB bir 'bölen' arar — sayıları bölen ortak değerlerin en büyüğü.",
        "EKOK bir 'kat' arar — sayıların ortak katlarının en küçüğü.",
        "Yön tam ters: EBOB küçülmeye, EKOK büyümeye doğru arar.",
      ],
      diagram: EbobEkokDefinitionDiagram(),
      diagramCaption: "EBOB: 12 ve 18'i bölen en büyük sayı (6). EKOK: ikisinin de katı olan en küçük sayı (36).",
      example: {
        prompt: "12 ve 18'in ortak bölenlerinden en büyüğü hangisidir?",
        solutionLines: ["Ortak bölenler: 1,2,3,6"],
        answer: "6 (EBOB).",
      },
      miniConclusion: "EBOB=ortak bölen (en büyük), EKOK=ortak kat (en küçük). Şimdi bunları hızlıca hesaplamayı öğrenelim.",
      miniChallenge: {
        question: "Aralarında asal iki sayının EBOB'u kaçtır?",
        answer: "1.",
      },
    },
    {
      step: 2,
      title: "Asal Çarpanlarla Hesaplama",
      pattern: "worked-question",
      bridge: "Tanımı biliyoruz — şimdi EBOB ve EKOK'u hızlıca hesaplama yöntemine bakalım.",
      rule: "Sayılar asal çarpanlarına ayrılır: EBOB = ortak asal çarpanların KÜÇÜK üsleri; EKOK = tüm asal çarpanların BÜYÜK üsleri.",
      why: [
        "12=2²×3 ve 18=2×3² asal çarpanlarına ayrıldı.",
        "Ortak asallar (2 ve 3) küçük üsleriyle çarpılınca EBOB çıkar: 2¹×3¹=6.",
        "Tüm asallar büyük üsleriyle çarpılınca EKOK çıkar: 2²×3²=36.",
      ],
      diagram: PrimeFactorMethodDiagram(),
      diagramCaption: "Ortak asallar küçük üsle → EBOB; tüm asallar büyük üsle → EKOK.",
      badges: ["temel-kural"],
      example: {
        prompt: "EBOB(12,18) ve EKOK(12,18) nedir?",
        solutionLines: ["12=2²×3, 18=2×3²", "EBOB=2×3=6", "EKOK=2²×3²=36"],
        answer: "EBOB=6, EKOK=36.",
      },
      miniConclusion: "Asal çarpan yöntemi: EBOB küçük üs, EKOK büyük üs. Bu ikisi arasında ilginç bir ilişki var, hemen bakalım.",
      miniChallenge: {
        question: "20=2²×5 ve 8=2³ ise EBOB kaçtır?",
        answer: "4 (ortak asal 2'nin küçük üssü: 2²=4).",
      },
    },
    {
      step: 3,
      title: "EBOB × EKOK = Çarpım İlişkisi",
      pattern: "discovery",
      bridge: "12×18 ile 6×36'yı hesaplayıp karşılaştıralım — ilginç bir şey fark edeceksin.",
      rule: "İki sayı için: EBOB × EKOK = sayıların çarpımı. Bu özellik ÜÇ ve daha çok sayıda GEÇERLİ DEĞİLDİR.",
      why: [
        "12×18=216 ve 6×36=216 — aynı çıktı!",
        "Bu, asal çarpan yapısından kaynaklanır (küçük üs × büyük üs = orijinal üslerin toplamı).",
        "Ama bu eşleşme yalnızca İKİ sayı için garanti edilir; üçüncü bir sayı eklenince bozulur.",
      ],
      diagram: ProductRelationDiagram(),
      diagramCaption: "12×18 = 6×36 = 216 — EBOB×EKOK sayıların çarpımına eşittir.",
      example: {
        prompt: "İki sayının çarpımı 240, EBOB'u 4 ise EKOK'u kaçtır?",
        solutionLines: ["EBOB×EKOK=çarpım", "4×EKOK=240"],
        answer: "EKOK=60.",
      },
      miniConclusion: "EBOB×EKOK=çarpım (yalnız 2 sayı). Şimdi EBOB ve EKOK'un alabileceği değerlerin sınırına bakalım.",
      miniChallenge: {
        question: "Bu özellik 3 sayı için de kullanılabilir mi?",
        answer: "Hayır — yalnızca iki sayı için geçerlidir.",
      },
    },
    {
      step: 4,
      title: "Sınır İlişkileri",
      pattern: "rule-first",
      bridge: "EBOB ve EKOK'un değerlerinin nerede durduğuna bakalım.",
      rule: "EBOB, sayıların küçüğünden büyük OLAMAZ. EKOK, sayıların büyüğünden küçük OLAMAZ.",
      why: [
        "EBOB her sayıyı böldüğü için, en çok küçük sayı kadar olabilir.",
        "EKOK her sayının katı olduğu için, en az büyük sayı kadar olmalıdır.",
        "Bu yüzden EBOB ≤ küçük sayı ≤ büyük sayı ≤ EKOK sıralaması her zaman geçerlidir.",
      ],
      diagram: BoundDiagram(),
      diagramCaption: "EBOB en solda (en küçük), EKOK en sağda (en büyük) durur.",
      example: {
        prompt: "12 ve 18'in EBOB'u 6'dan büyük olabilir mi?",
        solutionLines: ["EBOB, her iki sayıyı da bölmeli.", "En küçük sayı 12'den büyük bir EBOB, 12'yi bölemez."],
        answer: "Hayır — EBOB en çok 12 (küçük sayı) kadar olabilir.",
      },
      miniConclusion: "EBOB≤küçük sayı, EKOK≥büyük sayı. Şimdi problemlerde EBOB mü EKOK mü kullanılacağını nasıl anlarız, bakalım.",
      miniChallenge: {
        question: "İki sayının EKOK'u, büyük sayılarından küçük olabilir mi?",
        answer: "Hayır — EKOK en az büyük sayı kadardır.",
      },
    },
    {
      step: 5,
      title: "Problem Sinyalleri: EBOB mü, EKOK mü?",
      pattern: "misconception",
      bridge: "Hesaplamayı öğrendik — ama asıl zorluk, sözel bir problemde hangisinin kullanılacağını anlamaktır.",
      rule: "\"Eşit parçalara ayırma, en büyük boyutta paketleme, hiç artmadan bölme\" → EBOB. \"Birlikte tekrar, aynı anda çakışma, yeniden buluşma\" → EKOK.",
      why: [
        "EBOB sorularında bir şey PARÇALANIR (bölünür, paylaştırılır).",
        "EKOK sorularında birden fazla olay yeniden BULUŞUR/ÇAKIŞIR.",
        "Soru fiiline bakmak, hangisinin kullanılacağını netleştirir.",
      ],
      diagram: ProblemSignalDiagram(),
      diagramCaption: "Parçalama/paketleme → EBOB. Buluşma/çakışma → EKOK.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İki lamba aynı anda yanıp söndükten sonra tekrar birlikte yanma zamanını EBOB ile bulurum çünkü ikisi birlikte oluyor.\"",
        whyWrong: "'Birlikte' kelimesi burada 'tekrar buluşma/çakışma' anlamına gelir, bu EKOK sinyalidir. EBOB, parçalama/bölme sorularında kullanılır.",
      },
      example: {
        prompt: "En büyük boyutlu eşit karolarla, hiç artmadan bir zemini kaplama problemi hangi araçla çözülür?",
        solutionLines: ["Anahtar kelimeler: 'en büyük', 'eşit', 'hiç artmadan' → parçalama sinyali"],
        answer: "EBOB ile.",
      },
      miniConclusion: "Parçalama=EBOB, buluşma=EKOK. Şimdi EKOK'un kalanlı problem tipine bakalım.",
      miniChallenge: {
        question: "'İki koşucu aynı anda başlayıp tekrar aynı noktada buluşuyor' problemi EBOB mü EKOK mü?",
        answer: "EKOK (buluşma/çakışma sinyali).",
      },
    },
    {
      step: 6,
      title: "Kalanlı ve Fark Tipi Problemler",
      pattern: "worked-question",
      bridge: "EKOK'un buluşma anlamını biliyoruz — şimdi bunu kalan içeren bir soruya uygulayalım.",
      rule: "Hangi sayıya bölünürse bölünsün k kalanını veren sayılar = EKOK×t + k. Her bölende k eksik kalan sayılar = EKOK×t − k.",
      why: [
        "Bir sayı tüm bölenlere göre k kalanı veriyorsa, kalanı çıkarınca kalan kısım TÜM bölenlere tam bölünür.",
        "Tüm bölenlere tam bölünen en küçük sayı EKOK'tur.",
        "Bu yüzden sayı = EKOK'un katı + k biçiminde yazılır.",
      ],
      diagram: RemainderPatternDiagram(),
      diagramCaption: "Sayı = EKOK×t + k (kalan) ya da EKOK×t − k (eksik).",
      badges: ["kpss-sik"],
      example: {
        prompt: "3'e, 4'e ve 5'e bölündüğünde her seferinde 2 kalanını veren en küçük sayı kaçtır?",
        solutionLines: ["EKOK(3,4,5) = 60", "Sayı = 60×t + 2, en küçük için t=1"],
        answer: "62.",
      },
      warning: {
        color: "purple",
        text: "'Her bölende 2 eksik kalan' tipinde sayı EKOK×t − 2'dir; kalan eklemek yerine eksiği çıkarma yönü karıştırılmamalıdır.",
      },
      miniConclusion: "Kalanlı tip = EKOK×t+k. Şimdi EBOB-EKOK'un kesirlerdeki kullanımına bakalım.",
      miniChallenge: {
        question: "3'e ve 4'e bölününce her ikisinde de 1 eksik kalan en küçük sayı kaçtır?",
        answer: "11 (EKOK(3,4)=12, 12×1−1=11).",
      },
    },
    {
      step: 7,
      title: "Kesir Kalıpları",
      pattern: "misconception",
      bridge: "EBOB-EKOK'u kesirlerle birleştiren iki formülü öğrenelim.",
      rule: "İki kesri de TAM SAYI yapan en küçük kesir = EKOK(paydalar)/EBOB(paylar). İki kesri de TAM BÖLEN en büyük kesir = EBOB(paylar)/EKOK(paydalar).",
      why: [
        "Tam sayı yapmak için paydaları sadeleştirecek bir payda gerekir — bu EKOK'tur, ama PAYA yazılır (çarpınca paydalar sadeleşsin diye).",
        "Tam bölen bir kesir aramak farklıdır — burada EBOB paya, EKOK paydaya yazılır.",
        "İki formül birbirinin TAM TERSİ yapıdadır.",
      ],
      diagram: FractionPatternDiagram(),
      diagramCaption: "İki kesir kalıbı ters yönlüdür — hangisinin hangi formülle çözüldüğüne dikkat et.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İki kesri de tam sayı yapan en küçük kesir için paydaların EBOB'unu paya yazarım.\"",
        whyWrong: "Tam sayı YAPAN kesirde paydaya EKOK, paya EBOB yazılır (ters çevrildiğinde: EKOK(payda)/EBOB(pay)) — EBOB'u paydaların yerine kullanmak yön hatasıdır.",
      },
      example: {
        prompt: "2/3 ve 4/9 kesirlerinin her ikisini de tam sayı yapan en küçük kesir nedir?",
        solutionLines: ["Paydalar: 3,9 → EKOK=9", "Paylar: 2,4 → EBOB=2"],
        answer: "9/2.",
      },
      miniConclusion: "Tam yapan: EKOK(payda)/EBOB(pay). Tam bölen: EBOB(pay)/EKOK(payda). Son olarak EBOB'u verilen sayı problemlerine bakalım.",
      miniChallenge: {
        question: "1/2 ve 1/3 kesirlerini tam sayı yapan en küçük kesrin paydası kaçtır (EKOK(2,3))?",
        answer: "6.",
      },
    },
    {
      step: 8,
      title: "EBOB'u Verilen Sayı Problemleri",
      pattern: "rule-first",
      bridge: "Son olarak, EBOB'u bilinen iki sayının kendisini nasıl bulacağımıza bakalım.",
      rule: "EBOB'u verilen iki sayı x=EBOB×m, y=EBOB×n biçiminde yazılır (m, n aralarında asaldır).",
      why: [
        "EBOB, iki sayının ortak çarpanıdır.",
        "Kalan kısımlar (m, n) artık ortak çarpan içermez, yani aralarında asaldır.",
        "Toplam veya fark verildiğinde, m+n (veya m−n) üzerinden olası aralarında asal çiftler taranır.",
      ],
      diagram: GivenEbobDiagram(),
      diagramCaption: "x=EBOB×m, y=EBOB×n — m ve n aralarında asaldır.",
      example: {
        prompt: "EBOB'u 5 olan iki sayının toplamı 35 ise bu sayılar ne olabilir?",
        solutionLines: ["x=5m, y=5n, m+n=7 (aralarında asal çiftler: (1,6),(2,5),(3,4))", "Örnek: m=2,n=5 → x=10,y=25"],
        answer: "10 ve 25 (veya diğer aralarında asal çiftler).",
      },
      miniConclusion: "EBOB-EKOK konusunu tamamladın! Artık hem hesaplayabilir hem de hangi aracı kullanacağını sözel sorulardan çıkarabilirsin.",
      miniChallenge: {
        question: "x=5m, y=5n ifadesinde m ve n hangi özelliği taşımalıdır?",
        answer: "Aralarında asal olmalıdır (EBOB(m,n)=1).",
      },
    },
  ],
  finalSummary: [
    "EBOB=ortak bölen (en büyük); EKOK=ortak kat (en küçük).",
    "Asal çarpan yöntemi: EBOB=ortak asallar küçük üs; EKOK=tüm asallar büyük üs.",
    "EBOB×EKOK=çarpım (yalnız 2 sayı). EBOB≤küçük sayı≤büyük sayı≤EKOK.",
    "Parçalama/paketleme→EBOB; buluşma/çakışma→EKOK.",
    "Kalanlı tip: EKOK×t+k (fazla) veya EKOK×t−k (eksik).",
    "Tam yapan kesir: EKOK(payda)/EBOB(pay). Tam bölen kesir: EBOB(pay)/EKOK(payda).",
    "EBOB'u verilen sayılar: x=EBOB×m, y=EBOB×n (m,n aralarında asal).",
  ],
};
