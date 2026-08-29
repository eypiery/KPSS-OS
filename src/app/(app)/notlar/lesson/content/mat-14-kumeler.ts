import {
  DeMorganDiagram,
  InclusionExclusionDiagram,
  ProperSubsetDiagram,
  SetOperationsDiagram,
  SetSubsetDiagram,
  SubsetCountDiagram,
  ThreeSetFormulaDiagram,
  UnionFormulaTrapDiagram,
  VennRegionLanguageDiagram,
} from "../diagrams/kumeler-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-14-kumeler.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → discovery(2) → misconception(3) →
 * rule-first(4) → rule-first(5) → discovery(6) → misconception(7) →
 * worked-question(8) → worked-question(9) — art arda en fazla 2 aynı pattern (4,5 ve 8,9).
 */
export const mat14KumelerLesson: LessonContent = {
  hero: {
    title: "Kümeler",
    oneLiner:
      "Kümeler, KPSS'de büyük ölçüde eleman sayısı (Venn şeması) problemleriyle sorulur. Alt küme sayısından De Morgan'a, eleman sayısı formülünden Venn bölge diline kadar tek zincir.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Küme Tanımı ve Alt Küme İlişkisi",
      pattern: "rule-first",
      rule: "Küme, iyi tanımlanmış nesneler topluluğudur; s(A) eleman sayısını gösterir. A'nın her elemanı B'de ise A⊆B (A, B'nin alt kümesidir). Boş küme (∅) her kümenin alt kümesidir.",
      why: [
        "Bir eleman kümenin İÇİNDEDİR (a∈A), bir alt küme ise kümenin İÇİNE KAPSANIR (A⊆B).",
        "{a} bir kümedir ve A'nın alt kümesi olabilir ({a}⊆A), ama a tek başına bir eleman olarak a∈A yazılır.",
        "Boş kümenin hiç elemanı olmadığından, herhangi bir kümenin şartını otomatik olarak sağlar ve alt kümesi kabul edilir.",
      ],
      diagram: SetSubsetDiagram(),
      diagramCaption: "a∈A (eleman) ile {a}⊆A (alt küme) farklı ilişkilerdir; ∅ her kümenin alt kümesidir.",
      badges: ["temel-kural"],
      example: {
        prompt: "A={1,2,3} kümesi için 1∈A mı yoksa 1⊆A mı doğrudur?",
        solutionLines: ["1 bir elemandır, küme değildir."],
        answer: "1∈A doğrudur ({1}⊆A da doğrudur, ama 1⊆A yanlıştır).",
      },
      miniConclusion: "Eleman içindedir, alt küme kapsanır. Şimdi bir kümenin kaç alt kümesi olduğuna bakalım.",
      miniChallenge: {
        question: "∅, her kümenin alt kümesi midir?",
        answer: "Evet, her zaman.",
      },
    },
    {
      step: 2,
      title: "Alt Küme Sayısı Formülü",
      pattern: "discovery",
      bridge: "{a,b} kümesinin kaç farklı alt kümesi olabileceğini tek tek yazarak bulmayı dene.",
      rule: "n elemanlı bir kümenin alt küme sayısı 2ⁿ'dir (her eleman için 'alınır/alınmaz' iki seçenek vardır).",
      why: [
        "{a,b} kümesinin alt kümeleri: ∅, {a}, {b}, {a,b} — toplam 4 tanedir.",
        "Her eleman için bağımsız olarak 'alt kümede var' veya 'yok' seçeneği vardır, bu da 2×2=4 olasılık demektir.",
        "n elemanlı kümede bu çarpım 2ⁿ'ye genişler.",
      ],
      diagram: SubsetCountDiagram(),
      diagramCaption: "{a,b} kümesinin 4 alt kümesi vardır: ∅,{a},{b},{a,b} = 2².",
      example: {
        prompt: "3 elemanlı bir kümenin kaç alt kümesi vardır?",
        solutionLines: ["2³"],
        answer: "8.",
      },
      miniConclusion: "n elemanlı kümenin 2ⁿ alt kümesi vardır. Şimdi 'alt küme' ile 'öz alt küme' arasındaki farka bakalım.",
      miniChallenge: {
        question: "4 elemanlı bir kümenin kaç alt kümesi vardır?",
        answer: "16 (2⁴).",
      },
    },
    {
      step: 3,
      title: "Alt Küme vs Öz Alt Küme",
      pattern: "misconception",
      bridge: "2ⁿ alt küme sayısına kümenin KENDİSİ de dahil mi?",
      rule: "Alt küme sayısı 2ⁿ, kümenin KENDİSİNİ de içerir. Öz alt küme sayısı 2ⁿ−1'dir — yalnızca kümenin kendisi hariç tutulur, boş küme yine dahildir.",
      why: [
        "{a,b} kümesinin alt kümeleri arasında {a,b}'nin kendisi de vardır (bir küme kendi alt kümesidir).",
        "Öz alt küme tanımı yalnızca bu 'kendisi' olan kümeyi dışlar, başka hiçbir şeyi dışlamaz.",
        "Bu yüzden öz alt küme sayısı toplam alt küme sayısından yalnızca 1 eksiktir: 2ⁿ−1.",
      ],
      diagram: ProperSubsetDiagram(),
      diagramCaption: "Alt küme: 2ⁿ (kendisi dahil). Öz alt küme: 2ⁿ−1 (yalnızca kendisi hariç).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Öz alt küme sayısı 2ⁿ−1 olduğuna göre hem kendisi hem boş küme hariç tutulmuş olmalı.\"",
        whyWrong: "Öz alt küme tanımında yalnızca kümenin KENDİSİ dışlanır. Boş küme (∅) öz alt kümedir ve sayıma dahildir; çıkarılan tek eleman kümenin kendisidir.",
      },
      example: {
        prompt: "5 elemanlı bir kümenin öz alt küme sayısı kaçtır?",
        solutionLines: ["2⁵−1 = 32−1"],
        answer: "31.",
      },
      miniConclusion: "Öz alt kümede yalnız kümenin kendisi çıkar, boş küme kalır. Şimdi kümeler arası işlemlere geçelim.",
      miniChallenge: {
        question: "Boş küme öz alt küme sayılır mı?",
        answer: "Evet — yalnızca kümenin kendisi öz alt küme sayılmaz.",
      },
    },
    {
      step: 4,
      title: "Küme İşlemleri",
      pattern: "rule-first",
      bridge: "Alt küme ilişkisinden sonra, iki kümeyi birleştiren/kesiştiren temel işlemlere bakalım.",
      rule: "Birleşim A∪B: A VEYA B'de olan elemanlar. Kesişim A∩B: hem A HEM B'de olanlar. Fark A\\B: A'da olup B'de OLMAYANLAR. Tümleyen A': evrensel kümede olup A'da OLMAYANLAR.",
      why: [
        "Birleşim, iki kümenin tüm elemanlarını bir araya toplar; ortak elemanlar bir kez sayılır.",
        "Kesişim yalnızca her iki kümede de bulunan ortak elemanları alır.",
        "Fark ve tümleyen, bir kümeden başka bir kümeyi veya evrenselin dışını 'çıkarma' fikrine dayanır.",
      ],
      diagram: SetOperationsDiagram(),
      diagramCaption: "A∪B (veya), A∩B (ve), A\\B (farkı), A' (tümleyeni).",
      badges: ["temel-kural"],
      example: {
        prompt: "A={1,2,3}, B={2,3,4} ise A\\B nedir?",
        solutionLines: ["A'da olup B'de olmayanlar"],
        answer: "{1}.",
      },
      miniConclusion: "Dört temel işlem: birleşim, kesişim, fark, tümleyen. Şimdi tümleyenin birleşim/kesişimi nasıl etkilediğine bakalım.",
      miniChallenge: {
        question: "A={1,2,3}, B={2,3,4} ise A∩B nedir?",
        answer: "{2,3}.",
      },
    },
    {
      step: 5,
      title: "De Morgan Kuralları",
      pattern: "rule-first",
      bridge: "Bir birleşim ya da kesişimin tümleyenini alırsak ne olur?",
      rule: "De Morgan kuralları: (A∪B)' = A'∩B' ve (A∩B)' = A'∪B' — tümleyen alınınca ∪ ile ∩ YER DEĞİŞTİRİR.",
      why: [
        "'A veya B'de olmayan' demek, hem A'da hem B'de olmamak demektir: (A∪B)'=A'∩B'.",
        "'A ve B'de birlikte olmayan' demek, A'da olmayan VEYA B'de olmayan demektir: (A∩B)'=A'∪B'.",
        "Bu simetrik yer değiştirme, tümleyenin mantıksal 'değil' işlemiyle aynı davrandığını gösterir.",
      ],
      diagram: DeMorganDiagram(),
      diagramCaption: "(A∪B)'=A'∩B' ve (A∩B)'=A'∪B' — tümleyende ∪↔∩ yer değiştirir.",
      example: {
        prompt: "(A∩B)' ifadesi De Morgan ile nasıl yazılır?",
        solutionLines: ["Kesişimin tümleyeni, tümleyenlerin birleşimidir"],
        answer: "A'∪B'.",
      },
      miniConclusion: "Tümleyende ∪ ve ∩ birbirinin yerine geçer. Şimdi konunun en sık sorulan kısmına, eleman sayısı formülüne geçelim.",
      miniChallenge: {
        question: "(A∪B)' ifadesi De Morgan ile nasıl yazılır?",
        answer: "A'∩B'.",
      },
    },
    {
      step: 6,
      title: "Eleman Sayısı Formülü",
      pattern: "discovery",
      bridge: "s(A) ve s(B)'yi doğrudan toplarsak s(A∪B)'yi doğru bulmuş olur muyuz?",
      rule: "s(A∪B) = s(A) + s(B) − s(A∩B) — kesişimdeki elemanlar hem s(A) hem s(B)'de sayıldığından bir kez ÇIKARILIR.",
      why: [
        "s(A) ve s(B) toplanınca A∩B'deki her eleman İKİ KEZ sayılmış olur.",
        "Çift sayımı düzeltmek için bu ortak bölge bir kez çıkarılmalıdır.",
        "Sonuç, birleşimdeki her elemanın tam olarak bir kez sayıldığı doğru toplamı verir.",
      ],
      diagram: InclusionExclusionDiagram(),
      diagramCaption: "Kesişim s(A) ve s(B) içinde iki kez sayılır; s(A∪B) formülünde bir kez çıkarılır.",
      badges: ["kpss-sik"],
      example: {
        prompt: "s(A)=12, s(B)=9, s(A∩B)=4 ise s(A∪B) kaçtır?",
        solutionLines: ["12+9−4"],
        answer: "17.",
      },
      miniConclusion: "Kesişim bir kez çıkarılarak çift sayım düzeltilir. Şimdi bu formülde en sık yapılan işaret hatasına bakalım.",
      miniChallenge: {
        question: "A ve B ayrık kümelerse (A∩B=∅) s(A∪B) nedir?",
        answer: "s(A)+s(B) (çıkarılacak terim yok).",
      },
    },
    {
      step: 7,
      title: "Birleşim Formülünde İşaret Hatası",
      pattern: "misconception",
      bridge: "Bazı çözümlerde kesişim çıkarılmak yerine yanlışlıkla toplama eklenir — bu neden hatalıdır?",
      rule: "s(A∪B) formülünde kesişim TERİMİ ÇIKARILIR, eklenmez: s(A∪B)=s(A)+s(B)−s(A∩B). Kesişimi eklemek, o bölgeyi üç kez saymak anlamına gelir.",
      why: [
        "s(A) ve s(B) toplandığında kesişim zaten iki kez sayılmıştır.",
        "Kesişimi bir kez daha eklemek, o bölgeyi üç kez saymaya götürür.",
        "Doğru sonuç yalnızca kesişimin BİR KEZ çıkarılmasıyla elde edilir.",
      ],
      diagram: UnionFormulaTrapDiagram(),
      diagramCaption: "s(A∪B)=s(A)+s(B)−s(A∩B) doğrudur; kesişimi eklemek onu üç kez saymaktır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"s(A∪B) = s(A) + s(B) + s(A∩B), çünkü birleşimde her şeyi toplarız.\"",
        whyWrong: "Kesişim zaten s(A) ve s(B)'nin her ikisinde de sayılmıştır. Onu bir kez daha eklemek üç kata çıkarır; doğru işlem kesişimi bir kez ÇIKARMAKTIR.",
      },
      example: {
        prompt: "s(A)=20, s(B)=15, s(A∩B)=5 ise s(A∪B) kaçtır?",
        solutionLines: ["20+15−5"],
        answer: "30.",
      },
      miniConclusion: "Kesişim çıkarılır, eklenmez. Şimdi bu formülü üç kümeye genişletelim.",
      miniChallenge: {
        question: "s(A)=8, s(B)=6, s(A∩B)=2 ise s(A∪B) kaçtır?",
        answer: "12 (8+6−2).",
      },
    },
    {
      step: 8,
      title: "Üç Küme Formülü",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: üç kümenin birleşiminde eleman sayısı nasıl bulunur?",
      rule: "s(A∪B∪C) = s(A)+s(B)+s(C) − s(A∩B) − s(A∩C) − s(B∩C) + s(A∩B∩C) — tekliler toplanır, ikili kesişimler çıkarılır, üçlü kesişim geri eklenir.",
      why: [
        "Üç tekli toplandığında ikili kesişim bölgeleri birden fazla kez sayılmış olur, bu yüzden çıkarılır.",
        "Ancak üçlü kesişim bölgesi, üç ikili çıkarmada da düşürüldüğünden net sayımdan tamamen silinmiş olur.",
        "Bu yüzden üçlü kesişim son adımda bir kez geri eklenerek doğru sayıma dönülür.",
      ],
      diagram: ThreeSetFormulaDiagram(),
      diagramCaption: "Tekliler +, ikili kesişimler −, üçlü kesişim + (içten dışa doldurma çift sayımı önler).",
      badges: ["kpss-sik"],
      example: {
        prompt: "s(A)=10, s(B)=12, s(C)=8, s(A∩B)=4, s(A∩C)=3, s(B∩C)=2, s(A∩B∩C)=1 ise s(A∪B∪C) kaçtır?",
        solutionLines: ["10+12+8−4−3−2+1"],
        answer: "22.",
      },
      miniConclusion: "Üç kümede tekli+, ikili−, üçlü+ sırası izlenir. Son olarak Venn sorularındaki bölge dilini öğrenelim.",
      miniChallenge: {
        question: "Üç küme ayrıksa (hiç kesişim yoksa) s(A∪B∪C) nedir?",
        answer: "s(A)+s(B)+s(C) (tüm kesişim terimleri sıfır).",
      },
    },
    {
      step: 9,
      title: "Venn Bölge Dili",
      pattern: "worked-question",
      bridge: "Son olarak Venn sorularında geçen 'yalnız', 'en az biri', 'hiçbiri' gibi ifadeleri formüle çevirelim.",
      rule: "\"Yalnız A\" = s(A)−s(A∩B). \"En az biri\" = s(A∪B). \"Hiçbiri\" = evrensel−s(A∪B). \"Tam olarak biri\" = s(A∪B)−s(A∩B).",
      why: [
        "\"Yalnız A\" ifadesi, A'dan kesişimi çıkararak yalnızca A'ya özgü bölgeyi verir.",
        "\"En az biri\" doğrudan birleşimin tamamıdır, çünkü A veya B'de olmak yeterlidir.",
        "\"Hiçbiri\" ise birleşimin evrensel kümedeki tümleyenidir; \"tam olarak biri\" ise birleşimden kesişimi çıkarır (ikisinde birden olanlar hariç tutulur).",
      ],
      diagram: VennRegionLanguageDiagram(),
      diagramCaption: "yalnız A=s(A)−s(A∩B); en az biri=s(A∪B); hiçbiri=evrensel−s(A∪B); tam olarak biri=s(A∪B)−s(A∩B).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "30 kişilik bir sınıfta 18 kişi İngilizce, 12 kişi Almanca, 6 kişi her ikisini biliyorsa hiçbirini bilmeyen kaç kişidir?",
        solutionLines: ["s(A∪B)=18+12−6=24", "Hiçbiri: 30−24"],
        answer: "6 kişi.",
      },
      miniConclusion: "Kümeler konusunu tamamladın! Alt küme sayısından De Morgan'a, eleman sayısı formülünden Venn bölge diline kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "\"Tam olarak biri\" ifadesi hangi formülle bulunur?",
        answer: "s(A∪B)−s(A∩B) (yalnız A ile yalnız B'nin toplamı).",
      },
    },
  ],
  finalSummary: [
    "Eleman içindedir (∈), alt küme kapsanır (⊆); ∅ her kümenin alt kümesidir.",
    "n elemanlı kümenin alt küme sayısı 2ⁿ; öz alt küme sayısı 2ⁿ−1 (yalnız kendisi hariç).",
    "Dört işlem: birleşim (∪), kesişim (∩), fark (\\), tümleyen (′).",
    "De Morgan: (A∪B)′=A′∩B′, (A∩B)′=A′∪B′ — tümleyende ∪↔∩ yer değiştirir.",
    "s(A∪B)=s(A)+s(B)−s(A∩B); kesişim ÇIKARILIR, eklenmez.",
    "Üç kümede: s(A∪B∪C)=tekliler−ikili kesişimler+üçlü kesişim.",
    "Venn dili: yalnız A=s(A)−s(A∩B); en az biri=s(A∪B); hiçbiri=evrensel−s(A∪B); tam olarak biri=s(A∪B)−s(A∩B).",
  ],
};
