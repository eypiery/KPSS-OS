import {
  CoordinatePlaneDiagram,
  DistanceMidpointDiagram,
  LineEquationDiagram,
  ParallelPerpendicularSlopeDiagram,
  QuadrantSignTrapDiagram,
  ReverseSolvingDiagram,
  SlopeDiagram,
  SlopeZeroUndefinedTrapDiagram,
} from "../diagrams/analitik-geometri-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-23-analitik-geometri.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * discovery(4) → misconception(5) → rule-first(6) → worked-question(7) →
 * worked-question(8) — art arda en fazla 2 aynı pattern (7,8).
 */
export const mat23AnalitikGeometriLesson: LessonContent = {
  hero: {
    title: "Analitik Geometri",
    oneLiner:
      "KPSS Önlisans'ta hafif ve temel düzeyde sorulan bir konu: koordinat düzleminde nokta, uzaklık, orta nokta, eğim ve temel doğru denklemiyle sınırlıdır.",
    importance: "Düşük",
  },
  sections: [
    {
      step: 1,
      title: "Koordinat Düzlemi ve Kadranlar",
      pattern: "rule-first",
      rule: "Koordinat düzlemi yatay (x) ve dikey (y) eksenlerinden oluşur, kesişim noktası orijindir O(0,0). Bir nokta A(x,y) sıralı ikilisiyle gösterilir; düzlem dört kadrana ayrılır: I(+,+), II(−,+), III(−,−), IV(+,−).",
      why: [
        "x ve y eksenleri birbirine dik iki referans doğrusudur; her nokta bu eksenlere göre konumlandırılır.",
        "Kadranlar, işaret kombinasyonlarına göre düzlemi dört bölgeye ayırır.",
        "Kadran numaralandırması saat yönünün TERSİNE ilerler: sağ üstten (I) başlayıp sol üst (II), sol alt (III), sağ alta (IV) döner.",
      ],
      diagram: CoordinatePlaneDiagram(),
      diagramCaption: "I(+,+), II(−,+), III(−,−), IV(+,−) — kadranlar saat yönünün tersine sayılır.",
      badges: ["temel-kural"],
      example: {
        prompt: "A(3,−4) noktası hangi kadrandadır?",
        solutionLines: ["x pozitif, y negatif"],
        answer: "IV. kadran.",
      },
      miniConclusion: "Kadranlar işaret kombinasyonlarıyla ve saat yönünün tersine sayılır. Şimdi bu kadranların en sık karıştırılan iki tanesine bakalım.",
      miniChallenge: {
        question: "B(−2,5) noktası hangi kadrandadır?",
        answer: "II. kadran (x negatif, y pozitif).",
      },
    },
    {
      step: 2,
      title: "Kadran İşaretleri Karışıklığı",
      pattern: "misconception",
      bridge: "II. kadran ile IV. kadranın işaretleri sık sık birbirine karıştırılır — bu ikisi nasıl ayırt edilir?",
      rule: "II. kadran: x NEGATİF, y POZİTİF (sol üst). IV. kadran: x POZİTİF, y NEGATİF (sağ alt). Bu ikisi birbirinin TERSİDİR.",
      why: [
        "II. kadran, orijinin sol üstünde yer alır; sol taraf x'in negatif olduğu, üst taraf y'nin pozitif olduğu bölgedir.",
        "IV. kadran ise orijinin sağ altındadır; sağ taraf x'in pozitif, alt taraf y'nin negatif olduğu bölgedir.",
        "Bu iki kadranın işaretleri (−,+) ve (+,−) simetrik ama TERS olduğundan, isimlerini karıştırmak yaygın bir hatadır.",
      ],
      diagram: QuadrantSignTrapDiagram(),
      diagramCaption: "II. bölge: (−,+) sol üst. IV. bölge: (+,−) sağ alt. İşaretler ters.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"II. kadranda x pozitif, y negatiftir — sayı sırasına göre ilerliyor sanıyorum.\"",
        whyWrong: "II. kadran x NEGATİF, y POZİTİF'tir (sol üst). Anlatılan işaretler (x pozitif, y negatif) aslında IV. kadranın işaretleridir; ikisi ters karıştırılmıştır.",
      },
      example: {
        prompt: "C(−5,−1) noktası hangi kadrandadır?",
        solutionLines: ["x negatif, y negatif"],
        answer: "III. kadran.",
      },
      miniConclusion: "II. kadran (−,+), IV. kadran (+,−) — ters işaretlidir. Şimdi iki nokta arasındaki uzaklığı ve orta noktayı hesaplayalım.",
      miniChallenge: {
        question: "D(6,3) noktası hangi kadrandadır?",
        answer: "I. kadran (x ve y ikisi de pozitif).",
      },
    },
    {
      step: 3,
      title: "İki Nokta Arası Uzaklık ve Orta Nokta",
      pattern: "rule-first",
      bridge: "İki noktanın koordinatları bilindiğinde, aralarındaki uzaklık ve tam ortalarındaki nokta nasıl bulunur?",
      rule: "A(x₁,y₁), B(x₂,y₂) için uzaklık |AB| = √((x₂−x₁)² + (y₂−y₁)²) (Pisagor'un koordinat hâli). Orta nokta = ((x₁+x₂)/2, (y₁+y₂)/2) (koordinatların ayrı ayrı ortalaması).",
      why: [
        "İki nokta arasındaki yatay ve dikey fark, bir dik üçgenin iki dik kenarı gibi düşünülebilir; uzaklık bu üçgenin hipotenüsüdür.",
        "Bu yüzden uzaklık formülü, MAT-20'deki Pisagor bağıntısının koordinat düzlemine uygulanmış hâlidir.",
        "Orta nokta ise x ve y koordinatlarının ayrı ayrı aritmetik ortalamasıdır — her eksende 'tam ortada' olma fikri.",
      ],
      diagram: DistanceMidpointDiagram(),
      diagramCaption: "|AB|=√((x₂−x₁)²+(y₂−y₁)²); orta nokta=((x₁+x₂)/2,(y₁+y₂)/2).",
      badges: ["temel-kural"],
      example: {
        prompt: "A(1,2) ve B(4,6) noktaları arasındaki uzaklık ve orta nokta nedir?",
        solutionLines: ["Uzaklık: √((4−1)²+(6−2)²)=√(9+16)=√25", "Orta nokta: ((1+4)/2,(2+6)/2)"],
        answer: "Uzaklık 5 birim, orta nokta (2,5; 4).",
      },
      miniConclusion: "Uzaklık karekök-fark, orta nokta ortalama formülüdür — karıştırılmamalı. Şimdi bir doğrunun ne kadar 'eğimli' olduğunu ölçen kavrama geçelim.",
      miniChallenge: {
        question: "A(0,0) ve B(3,4) noktaları arasındaki uzaklık kaçtır?",
        answer: "5 (√(3²+4²)=√25).",
      },
    },
    {
      step: 4,
      title: "Doğrunun Eğimi",
      pattern: "discovery",
      bridge: "Bir doğru üzerindeki iki nokta arasında yatayda ve dikeyde ne kadar değişim olduğuna bakarak, doğrunun 'eğikliğini' nasıl sayısallaştırabiliriz?",
      rule: "Doğrunun eğimi m = (y₂−y₁)/(x₂−x₁) = Δy/Δx'tir; bu, doğrunun x ekseniyle yaptığı açının tanjantına (tanα) eşittir.",
      why: [
        "Dikey değişim (Δy), doğrunun ne kadar 'yükseldiğini'; yatay değişim (Δx) ise ne kadar 'ilerlediğini' gösterir.",
        "Bu iki değişimin oranı, doğrunun birim yatay ilerleyişte ne kadar dikey yükseldiğini, yani eğikliğini ölçer.",
        "Geometrik olarak bu oran, doğrunun x ekseniyle yaptığı açının tanjantına eşittir.",
      ],
      diagram: SlopeDiagram(),
      diagramCaption: "m = Δy/Δx = tanα (dikey değişim / yatay değişim).",
      example: {
        prompt: "A(1,2) ve B(3,8) noktalarından geçen doğrunun eğimi kaçtır?",
        solutionLines: ["(8−2)/(3−1)"],
        answer: "3.",
      },
      miniConclusion: "Eğim, dikey değişimin yatay değişime oranıdır. Şimdi tamamen yatay ya da tamamen dikey doğrularda eğimin ne olduğuna bakalım.",
      miniChallenge: {
        question: "A(0,1) ve B(2,5) noktalarından geçen doğrunun eğimi kaçtır?",
        answer: "2 ((5−1)/(2−0)).",
      },
    },
    {
      step: 5,
      title: "Eğim 0 vs Tanımsız",
      pattern: "misconception",
      bridge: "Tamamen yatay bir doğru ile tamamen dikey bir doğrunun eğimleri arasında ne fark vardır?",
      rule: "Yatay bir doğrunun eğimi 0'dır (Δy=0). Dikey bir doğrunun eğimi TANIMSIZDIR (Δx=0, payda sıfır olur). Bu iki durum birbirinin YERİNE KULLANILAMAZ.",
      why: [
        "Yatay doğruda y hiç değişmez (Δy=0), bu yüzden m=0/Δx=0 çıkar — sıfır, geçerli bir sayıdır.",
        "Dikey doğruda ise x hiç değişmez (Δx=0); bu, formülün paydasını sıfır yapar ve bölme işlemi TANIMSIZ hâle gelir.",
        "Sıfır ile tanımsız birbirinden tamamen farklı kavramlardır: biri geçerli bir sayı, diğeri hiç sayı değildir.",
      ],
      diagram: SlopeZeroUndefinedTrapDiagram(),
      diagramCaption: "Yatay doğru: eğim=0. Dikey doğru: eğim tanımsız (payda sıfır).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Dikey bir doğrunun eğimi 0'dır, çünkü hem yatay hem dikey doğrular 'düz' çizgilerdir.\"",
        whyWrong: "Yatay doğrunun eğimi 0'dır ama dikey doğrunun eğimi TANIMSIZDIR (formülün paydası sıfır olur). Bu iki durum ters ezberlenirse hangi doğrunun hangi eğime sahip olduğu karışır.",
      },
      example: {
        prompt: "x=5 doğrusunun (dikey bir doğru) eğimi nedir?",
        solutionLines: ["Tüm noktalarda x sabit, Δx=0"],
        answer: "Tanımsızdır.",
      },
      miniConclusion: "Yatay eğim 0, dikey eğim tanımsızdır — asla karıştırılmaz. Şimdi iki doğrunun paralel ya da dik olma koşuluna bakalım.",
      miniChallenge: {
        question: "y=3 doğrusunun (yatay bir doğru) eğimi nedir?",
        answer: "0.",
      },
    },
    {
      step: 6,
      title: "Paralel ve Dik Doğrular",
      pattern: "rule-first",
      bridge: "İki doğrunun eğimleri arasındaki ilişki, bu doğruların paralel mi yoksa dik mi olduğunu nasıl belirler?",
      rule: "Paralel doğruların eğimleri EŞİTTİR (m₁=m₂). Dik doğruların eğimlerinin çarpımı −1'dir (m₁·m₂=−1, yani biri diğerinin negatif tersidir).",
      why: [
        "Paralel doğrular hiçbir zaman kesişmediğinden, aynı 'eğiklik' derecesine sahip olmalıdır — bu yüzden eğimleri birebir eşittir.",
        "Dik doğrular ise birbirine tam 90° açı yapar; bu geometrik ilişki, eğimlerin çarpımının her zaman −1 çıkmasına yol açar.",
        "Bir doğrunun dikinin eğimini bulmak için verilen eğimin hem tersi alınır hem de işareti değiştirilir (m'nin diki: −1/m).",
      ],
      diagram: ParallelPerpendicularSlopeDiagram(),
      diagramCaption: "Paralel: m₁=m₂. Dik: m₁·m₂=−1 (negatif ters).",
      badges: ["temel-kural"],
      example: {
        prompt: "Eğimi 2 olan bir doğruya dik olan doğrunun eğimi kaçtır?",
        solutionLines: ["Negatif tersi alınır: −1/2"],
        answer: "−1/2.",
      },
      miniConclusion: "Paralelde eğim eşit, dikte eğimlerin çarpımı −1'dir. Şimdi bir doğrunun denklemini yazmaya ve eksenleri nerede kestiğini bulmaya geçelim.",
      miniChallenge: {
        question: "Eğimi 3 olan bir doğruya paralel olan doğrunun eğimi kaçtır?",
        answer: "3 (paralel doğrularda eğimler eşittir).",
      },
    },
    {
      step: 7,
      title: "Doğru Denklemi ve Eksen Kesimleri",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: y=2x+3 doğrusu x eksenini hangi noktada keser?",
      rule: "Doğru denklemi genellikle y=mx+n biçiminde yazılır (m: eğim, n: y eksenini kestiği nokta). x eksenini kestiği nokta y=0 yazılarak, y eksenini kestiği nokta x=0 yazılarak bulunur.",
      why: [
        "y=mx+n denkleminde n, x=0 iken y'nin değeridir; bu da doğrunun y eksenini kestiği noktadır.",
        "x eksenindeki her nokta y=0 koşulunu sağladığından, doğrunun x eksenini kestiği yer bu koşulla bulunur.",
        "Bu iki kesim noktası, bir doğruyu koordinat düzleminde hızlıca çizmek için yeterlidir.",
      ],
      diagram: LineEquationDiagram(),
      diagramCaption: "y=mx+n; x-ekseni kesimi için y=0, y-ekseni kesimi için x=0 yazılır.",
      badges: ["kpss-sik"],
      example: {
        prompt: "y = 2x + 3 doğrusu x eksenini hangi noktada keser?",
        solutionLines: ["y=0 yazılır: 0=2x+3", "x=−3/2"],
        answer: "(−3/2, 0).",
      },
      miniConclusion: "Eksen kesimleri, denklemde ilgili değişkeni sıfır yaparak bulunur. Son olarak orta nokta ve dik eğim formüllerinin tersten nasıl kullanıldığına bakalım.",
      miniChallenge: {
        question: "y=2x+3 doğrusu y eksenini hangi noktada keser?",
        answer: "(0,3) (n=3).",
      },
    },
    {
      step: 8,
      title: "Ters Çözüm Teknikleri",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunda orta nokta ve bir uç veriliyor, diğer uç isteniyorsa formül nasıl tersten kullanılır?",
      rule: "Orta nokta ve bir uç biliniyorsa, diğer uç = 2·(orta nokta) − (bilinen uç) formülüyle bulunur. Benzer şekilde bir doğruya dik olan doğrunun eğimi, verilen eğimin negatif tersi (−1/m) alınarak bulunur.",
      why: [
        "Orta nokta formülü ((x₁+x₂)/2) bir denklemdir; bilinen uç ve orta nokta yerine konursa diğer uç için çözülebilir.",
        "Bu denklemi x₂ için çözmek, x₂=2·orta−x₁ sonucunu verir — aynı işlem y koordinatı için de yapılır.",
        "Dik doğru eğimini bulurken hem tersini almak hem işaretini değiştirmek gerekir; yalnızca birini yapmak yanlış sonuç verir.",
      ],
      diagram: ReverseSolvingDiagram(),
      diagramCaption: "Diğer uç=2·orta−bilinen uç. Dik doğrunun eğimi=−1/m (hem ters hem işaret değişir).",
      example: {
        prompt: "A(2,3) noktası ile B noktasının orta noktası (5,6) ise B noktası nedir?",
        solutionLines: ["B = 2·(5,6) − (2,3) = (10,12) − (2,3)"],
        answer: "B(8,9).",
      },
      miniConclusion: "Analitik Geometri konusunu tamamladın! Koordinat düzleminden uzaklık ve orta noktaya, eğimden paralel/dik doğrulara ve doğru denklemine kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Eğimi 4 olan bir doğruya dik olan doğrunun eğimi kaçtır?",
        answer: "−1/4 (negatif ters).",
      },
    },
  ],
  finalSummary: [
    "Koordinat düzlemi x,y eksenlerinden oluşur; kadranlar I(+,+), II(−,+), III(−,−), IV(+,−).",
    "Uzaklık: √((x₂−x₁)²+(y₂−y₁)²). Orta nokta: ((x₁+x₂)/2,(y₁+y₂)/2).",
    "Eğim: m=Δy/Δx=tanα. Yatay doğru eğimi 0, dikey doğru eğimi tanımsız.",
    "Paralel doğrularda m₁=m₂; dik doğrularda m₁·m₂=−1.",
    "Doğru denklemi y=mx+n; x-ekseni kesimi y=0, y-ekseni kesimi x=0 ile bulunur.",
    "Orta nokta ve bir uçtan diğer uç: 2·orta−bilinen uç. Dik doğru eğimi: −1/m.",
  ],
};
