import {
  AdditionPropertyDiagram,
  CrossMultiplicationDiagram,
  DirectInverseDiagram,
  InverseShareDiagram,
  MixedProportionDiagram,
  ProportionConstantDiagram,
  ProportionConstantSolvedDiagram,
  RatioVsRealValueTrapDiagram,
  WorkerDaysDiagram,
} from "../diagrams/oran-oranti-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-11-oran-oranti.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → discovery(2) → misconception(3) →
 * worked-question(4) → rule-first(5) → rule-first(6) → worked-question(7)
 * → misconception(8) → worked-question(9) — art arda en fazla 2 aynı pattern (5,6).
 */
export const mat11OranOrantiLesson: LessonContent = {
  hero: {
    title: "Oran ve Orantı",
    oneLiner:
      "Oran-orantı, KPSS problemlerinin (karışım, işçi, hız) ortak dilidir. Orantı sabiti tekniği ve doğru/ters ayrımı, konunun tamamını taşır.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Oran Tanımı ve İçler-Dışlar",
      pattern: "rule-first",
      rule: "Oran, aynı birimden iki çokluğun bölümüdür (a/b) ve BİRİMSİZDİR. Orantı, iki oranın eşitliğidir: a/b=c/d ⇔ a·d=b·c (içler-dışlar çarpımı).",
      why: [
        "Aynı birimden iki sayı bölündüğünde birimler sadeleşir, oran saf bir sayıdır.",
        "a/b=c/d eşitliğinde her iki tarafı b·d ile çarpınca a·d=b·c elde edilir.",
        "İçler-dışlar çarpımı, orantı denklemlerini kesirsiz forma çevirmenin standart yoludur.",
      ],
      diagram: CrossMultiplicationDiagram(),
      diagramCaption: "a/b=c/d ⇔ a·d=b·c (dışlar×içler eşitliği).",
      badges: ["temel-kural"],
      example: {
        prompt: "a/4 = 6/8 orantısında a kaçtır?",
        solutionLines: ["İçler-dışlar: a·8 = 4·6"],
        answer: "a=3.",
      },
      miniConclusion: "Oran birimsizdir, orantıda içler-dışlar çarpımı eşittir. Şimdi oranları gerçek değere çeviren tekniğe bakalım.",
      miniChallenge: {
        question: "3/x = 9/12 orantısında x kaçtır?",
        answer: "4 (3·12=9·x → x=4).",
      },
    },
    {
      step: 2,
      title: "Orantı Sabiti Tekniği",
      pattern: "discovery",
      bridge: "a/3=b/5 verilmiş ama a ve b'nin kesin değerleri yok — bu eksik bilgiyi nasıl kullanılabilir hâle getiririz?",
      rule: "a/3 = b/5 = k dersek, her iki oran da aynı k sabitine eşit olur: a=3k, b=5k. Bu, oranı işlem yapılabilir gerçek değere çevirir.",
      why: [
        "a/3=b/5 tek başına a ve b'nin değerini vermez, yalnızca oranlarını verir.",
        "Ortak bir k sabiti tanımlanırsa, her iki değişken de k cinsinden yazılabilir.",
        "Bu sayede toplam, fark ya da çarpım gibi ek bir bilgi verildiğinde denklem kurulabilir.",
      ],
      diagram: ProportionConstantDiagram(),
      diagramCaption: "a/3=b/5=k → a=3k, b=5k — k, ortak orantı sabiti.",
      example: {
        prompt: "x/2 = y/7 ise x ve y hangi k cinsinden yazılır?",
        solutionLines: ["x/2=y/7=k dersek"],
        answer: "x=2k, y=7k.",
      },
      miniConclusion: "Orantı sabiti (k), oranları gerçek değere çevirir. Şimdi bu k'yı gerçek sayı sanmanın neden yanlış olduğuna bakalım.",
      miniChallenge: {
        question: "a/6 = b/11 = k ise a ve b nasıl yazılır?",
        answer: "a=6k, b=11k.",
      },
    },
    {
      step: 3,
      title: "Oran vs Gerçek Değer Tuzağı",
      pattern: "misconception",
      bridge: "Bir soruda 'iki sayının oranı 2/7' dendiğinde bu, sayıların 2 ve 7 olduğu anlamına gelir mi?",
      rule: "Oranlar GERÇEK DEĞER DEĞİLDİR; '2/7 oranındaki sayılar' denince bunlar 2k ve 7k biçimindedir, k belirlenmeden kesin değerleri bilinemez.",
      why: [
        "2/7 oranı, sayıların birbirine göre BÜYÜKLÜĞÜNÜ anlatır, kesin miktarlarını değil.",
        "Aynı orana sahip sonsuz sayı çifti vardır: (2,7), (4,14), (6,21)...",
        "Kesin değerleri bulmak için toplam, fark gibi EK bir bilgi (k'yı sabitleyen) gereklidir.",
      ],
      diagram: RatioVsRealValueTrapDiagram(),
      diagramCaption: "Oran 2/7 → gerçek değerler 2k ve 7k'dır, doğrudan 2 ve 7 değildir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İki sayının oranı 2/7 ise sayılar kesinlikle 2 ve 7'dir.\"",
        whyWrong: "Oran yalnızca büyüklük ilişkisini verir. Sayılar 2k ve 7k biçimindedir; k'yı belirleyecek ek bir bilgi (toplam, fark vb.) olmadan kesin değer bulunamaz.",
      },
      example: {
        prompt: "İki sayının oranı 3/5 ve toplamları 40 ise sayılar nedir?",
        solutionLines: ["3k+5k=40 → 8k=40 → k=5"],
        answer: "15 ve 25 (3k=15, 5k=25).",
      },
      miniConclusion: "Oranlar k ile gerçek değere çevrilir, tek başına sayı değildir. Şimdi bu tekniği tam bir KPSS sorusunda uygulayalım.",
      miniChallenge: {
        question: "Oranı 1/4 olan iki sayının farkı 9 ise büyük sayı kaçtır?",
        answer: "12 — 4k−k=9 → k=3 → büyük sayı 4k=12.",
      },
    },
    {
      step: 4,
      title: "Orantı Sabitiyle Problem Çözümü",
      pattern: "worked-question",
      bridge: "Şimdi orantı sabiti tekniğini uçtan uca bir KPSS sorusunda uygulayalım.",
      rule: "Çözüm şablonu: (1) oranı k ile gerçek değere çevir, (2) verilen toplam/fark denklemini kur, (3) k'yi bul, (4) istenen değeri k ile hesapla.",
      why: [
        "a/3=b/5=k dersek a=3k, b=5k olur.",
        "a+b=24 bilgisi 3k+5k=24 denklemine dönüşür.",
        "8k=24'ten k=3 bulunur, ardından a=9 ve b=15 hesaplanır.",
      ],
      diagram: ProportionConstantSolvedDiagram(),
      diagramCaption: "a/3=b/5, a+b=24 → 8k=24 → k=3 → a=9, b=15.",
      badges: ["kpss-sik"],
      example: {
        prompt: "a/3 = b/5 ve a+b=24 ise a ve b kaçtır?",
        solutionLines: ["a=3k, b=5k → 8k=24 → k=3"],
        answer: "a=9, b=15.",
      },
      miniConclusion: "Orantı sabiti tekniği dört adımda çözer: k'ya çevir, denklem kur, k'yı bul, hesapla. Şimdi orantının başka bir yararlı özelliğine bakalım.",
      miniChallenge: {
        question: "a/2=b/3=k ve a+b=15 ise b kaçtır?",
        answer: "9 (2k+3k=15 → k=3 → b=3k=9).",
      },
    },
    {
      step: 5,
      title: "Toplama Özelliği",
      pattern: "rule-first",
      bridge: "Orantı sabiti tekniğinin arkasındaki genel kuralı isimlendirelim: toplama özelliği.",
      rule: "a/b = c/d = k ise (a+c)/(b+d) = k'dır (paydalar toplamı 0 değilse) — paylar kendi aralarında, paydalar kendi aralarında toplanır.",
      why: [
        "a=bk ve c=dk olduğundan a+c=bk+dk=(b+d)k olur.",
        "(a+c)/(b+d) ifadesi bu yüzden (b+d)k/(b+d)=k'ya sadeleşir.",
        "Bu, bir önceki bölümde kullandığımız 'oranı k'ya çevirme' tekniğinin genel kanıtıdır.",
      ],
      diagram: AdditionPropertyDiagram(),
      diagramCaption: "a/b=c/d=k → (a+c)/(b+d)=k — çapraz toplama (a+d)/(b+c) DEĞİLDİR.",
      example: {
        prompt: "2/5 = 6/15 = k ise (2+6)/(5+15) neye eşittir?",
        solutionLines: ["Toplama özelliği: aynı k değeri"],
        answer: "8/20 = 2/5 = k.",
      },
      miniConclusion: "Paylar ve paydalar kendi aralarında toplanınca aynı k çıkar. Şimdi oranın en önemli ayrımına, doğru ve ters orantıya geçelim.",
      miniChallenge: {
        question: "1/3 = 4/12 = k ise (1+4)/(3+12) kaçtır?",
        answer: "5/15 = 1/3 = k.",
      },
    },
    {
      step: 6,
      title: "Doğru Orantı ve Ters Orantı",
      pattern: "rule-first",
      bridge: "İki çokluk birlikte değişirken hangisinin sabit kaldığı, oranın türünü belirler.",
      rule: "Doğru orantı: BÖLÜM sabittir, y=k·x (biri artarken diğeri aynı oranda artar). Ters orantı: ÇARPIM sabittir, x·y=k (biri artarken diğeri aynı oranda azalır).",
      why: [
        "Doğru orantıda iki çokluk birlikte büyür/küçülür, oranları (bölümleri) hep aynı kalır.",
        "Ters orantıda biri büyürken öbürü küçülür, ama çarpımları sabit kalır.",
        "İşçi-gün, hız-süre, musluk-süre gibi 'sabit iş' ikilileri TERS orantılıdır.",
      ],
      diagram: DirectInverseDiagram(),
      diagramCaption: "Doğru orantı: y=kx (bölüm sabit). Ters orantı: xy=k (çarpım sabit).",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir aracın hızı ile yol alma süresi nasıl orantılıdır?",
        solutionLines: ["Yol sabitken hız×süre=yol (sabit)"],
        answer: "Ters orantılı.",
      },
      miniConclusion: "Bölüm sabitse doğru, çarpım sabitse ters orantı. Şimdi bunu klasik bir işçi-gün problemiyle uygulayalım.",
      miniChallenge: {
        question: "Kumbaradaki paranın miktarı ile gün sayısı arasında (her gün sabit miktar eklenirse) nasıl bir orantı vardır?",
        answer: "Doğru orantı (bölüm sabit: günlük ekleme miktarı).",
      },
    },
    {
      step: 7,
      title: "Ters Orantı Problemi",
      pattern: "worked-question",
      bridge: "Bir KPSS klasiğini çözelim: 4 işçi bir işi 6 günde bitiriyorsa, 8 işçi kaç günde bitirir?",
      rule: "İşçi sayısı ile bitirme süresi ters orantılıdır; işçi×gün çarpımı (toplam iş) sabit kalır: 4·6 = 8·x.",
      why: [
        "Toplam iş miktarı değişmediğinden işçi sayısı arttıkça süre kısalır.",
        "Bu ilişki çarpımın sabitliğiyle ifade edilir: işçi×gün=sabit.",
        "4 işçinin 6 günde yaptığı işi 8 işçi daha kısa sürede bitirir.",
      ],
      diagram: WorkerDaysDiagram(),
      diagramCaption: "4 işçi·6 gün = 8 işçi·x gün → x=3 gün.",
      badges: ["kpss-sik"],
      example: {
        prompt: "4 işçi bir işi 6 günde bitirirse 8 işçi kaç günde bitirir?",
        solutionLines: ["4·6 = 8·x", "24 = 8x"],
        answer: "3 gün.",
      },
      miniConclusion: "Ters orantıda çarpım sabit kalır. Şimdi doğru ve ters orantının BİRLİKTE göründüğü karma orantıya bakalım.",
      miniChallenge: {
        question: "6 musluk bir havuzu 4 saatte dolduruyorsa 3 musluk kaç saatte doldurur?",
        answer: "8 saat (6·4=3·x → x=8).",
      },
    },
    {
      step: 8,
      title: "Karma Orantı Pay-Payda Yerleşimi",
      pattern: "misconception",
      bridge: "Bir çokluk hem doğru hem ters orantılı başka çokluklara bağlıysa, kurulumda pay-payda sırası kritik hâle gelir.",
      rule: "a, b ile DOĞRU ve c ile TERS orantılıysa: doğru orantılı çokluk (b) PAYA, ters orantılı çokluk (c) PAYDAYA yazılır → a·c/b sabittir.",
      why: [
        "Doğru orantılı bir çokluk a ile birlikte büyüdüğünden payda (a ile aynı yönde) yer alır.",
        "Ters orantılı bir çokluk a büyürken küçüldüğünden paydada (a'nın tersi yönde) yer alır.",
        "Bu yerleşim ters çevrilirse (a·b/c yazılırsa) sonuç tamamen ters çıkar.",
      ],
      diagram: MixedProportionDiagram(),
      diagramCaption: "a, b ile doğru c ile ters orantılı → a·c/b sabit (b paya, c paydaya).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"a, b ile doğru c ile ters orantılıysa a·b/c sabittir, hangisinin paya hangisinin paydaya gideceği önemli değildir.\"",
        whyWrong: "Yerleşim rastgele değildir: doğru orantılı çokluk PAYA, ters orantılı çokluk PAYDAYA yazılır. a·b/c yazmak (b ve c'yi ters yerleştirmek) sonucu tersine çevirir.",
      },
      example: {
        prompt: "a, b ile doğru, c ile ters orantılıysa hangi ifade sabittir?",
        solutionLines: ["Doğru orantılı (b) paya, ters orantılı (c) paydaya"],
        answer: "a·b/c sabittir (b paya, c paydaya yazılır).",
      },
      miniConclusion: "Doğru orantılı paya, ters orantılı paydaya yazılır. Son olarak ters orantıyla verilen bir paylaşım problemine bakalım.",
      miniChallenge: {
        question: "x, y ile ters ve z ile doğru orantılıysa hangi ifade sabittir?",
        answer: "x·y/z sabittir (z paya, y paydaya yazılır).",
      },
    },
    {
      step: 9,
      title: "Ters Orantılı Paylaşım",
      pattern: "worked-question",
      bridge: "Son bir KPSS tipini çözelim: bir miktar, 1/2, 1/3, 1/5 ile TERS orantılı olarak paylaştırılıyor.",
      rule: "Bir büyüklüğe TERS orantılı paylaştırma yapılırken önce verilen sayıların TERSLERİ alınır; bu tersler artık DOĞRU orantı gibi paylaştırılır.",
      why: [
        "1/2, 1/3, 1/5 ile ters orantılı olmak, bu kesirlerin TERSLERİ (2, 3, 5) ile doğru orantılı olmakla aynı şeydir.",
        "Tersin tersi alındığında (1/(1/2)=2 gibi) orijinal ters orantı, doğru orantıya dönüşür.",
        "Böylece paylaşım, 2:3:5 oranıyla normal doğru orantı gibi yapılabilir.",
      ],
      diagram: InverseShareDiagram(),
      diagramCaption: "1/2,1/3,1/5 ile ters orantılı → önce tersleri (2,3,5) alınır → doğru orantı gibi paylaştırılır.",
      example: {
        prompt: "120 TL, 1/2 ve 1/3 ile ters orantılı olarak iki kişiye paylaştırılıyor. Küçük pay kaçtır?",
        solutionLines: ["Tersler: 2 ve 3 → 2:3 oranıyla doğru orantı", "2k+3k=120 → k=24"],
        answer: "48 TL (2k=48, küçük pay).",
      },
      miniConclusion: "Oran ve Orantı konusunu tamamladın! Oran tanımından orantı sabiti tekniğine, doğru/ters ayrımından karma orantı ve ters paylaşıma kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "60, 1/2 ve 1/3 ile ters orantılı olarak paylaştırılırsa büyük pay kaçtır?",
        answer: "36 (tersler 2:3, 2k+3k=60 → k=12, büyük pay 3k=36).",
      },
    },
  ],
  finalSummary: [
    "Oran (a/b) birimsizdir; orantıda içler-dışlar çarpımı eşittir: a/b=c/d ⇔ ad=bc.",
    "Orantı sabiti tekniği: a/3=b/5=k → a=3k, b=5k — oranlar gerçek değer değildir.",
    "Toplama özelliği: a/b=c/d=k ise (a+c)/(b+d)=k.",
    "Doğru orantı: bölüm sabit (y=kx). Ters orantı: çarpım sabit (xy=k).",
    "İşçi-gün, hız-süre gibi 'sabit iş' ikilileri ters orantılıdır (4 işçi·6 gün=8 işçi·3 gün).",
    "Karma orantıda doğru orantılı çokluk paya, ters orantılı çokluk paydaya yazılır: a·c/b sabit.",
    "Ters orantılı paylaşımda önce verilen sayıların tersleri alınır, sonra doğru orantı gibi paylaştırılır.",
  ],
};
