import {
  ArcSectorDiagram,
  CentralAngleDiagram,
  CentralVsInscribedTrapDiagram,
  CircleVsDiskDiagram,
  CircumferenceAreaTrapDiagram,
  InscribedAngleDiagram,
  TangentPropertiesDiagram,
  ThalesTheoremDiagram,
  TwoTangentsDiagram,
} from "../diagrams/cember-daire-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-22-cember-daire.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * discovery(4) → misconception(5) → worked-question(6) → rule-first(7) →
 * rule-first(8) → worked-question(9) — art arda en fazla 2 aynı pattern (7,8).
 */
export const mat22CemberDaireLesson: LessonContent = {
  hero: {
    title: "Çember ve Daire",
    oneLiner:
      "Temel ölçülerden (çevre, alan) merkez/çevre açı ilişkisine, Thales'ten teğet özelliklerine kadar tüm konu, tek bir oranlama mantığı üzerine kuruludur.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Çember vs Daire ve Temel Ölçüler",
      pattern: "rule-first",
      rule: "Çember, merkeze eşit uzaklıktaki noktalar kümesidir (yalnızca KENAR, uzunluk). Daire ise çemberin içiyle birlikte DOLU bölgedir (alan). Çevre=2πr, alan=πr² (r: yarıçap, çap=2r).",
      why: [
        "Çember bir sınır çizgisidir; üzerinde durduğun tüm noktalar merkeze eşit uzaklıktadır.",
        "Daire ise bu sınırın içini de kapsayan dolu bir bölgedir.",
        "Bu ayrım, 'çevre' (çemberin uzunluğu) ile 'alan' (dairenin yüzölçümü) sorularının hangi formülü kullanacağını belirler.",
      ],
      diagram: CircleVsDiskDiagram(),
      diagramCaption: "Çember: kenar (çevre=2πr). Daire: dolu bölge (alan=πr²).",
      badges: ["temel-kural"],
      example: {
        prompt: "Yarıçapı 5 cm olan bir dairenin alanı kaç cm²'dir (π=3 alınız)?",
        solutionLines: ["π·5²=3·25"],
        answer: "75 cm².",
      },
      miniConclusion: "Çember uzunluk, daire alan kavramıdır. Şimdi bu iki formülün neden karıştırılmaması gerektiğine bakalım.",
      miniChallenge: {
        question: "Yarıçapı 4 cm olan bir çemberin çevresi kaç cm'dir (π=3)?",
        answer: "24 cm (2·3·4).",
      },
    },
    {
      step: 2,
      title: "Çevre vs Alan Karışıklığı",
      pattern: "misconception",
      bridge: "2πr ile πr² formülleri birbirine çok benziyor — bu ikisi karıştırılırsa ne olur?",
      rule: "Çevre (2πr) bir UZUNLUKTUR (r'nin 1. kuvveti); alan (πr²) bir ALANDIR (r'nin 2. kuvveti). Bu iki formülü karıştırmak BOYUT HATASINA yol açar.",
      why: [
        "Çevre, r ile doğru orantılı büyür (r ikiye katlanırsa çevre de ikiye katlanır).",
        "Alan ise r'nin karesiyle büyür (r ikiye katlanırsa alan dört katına çıkar).",
        "Bu farklı büyüme hızları, iki formülün birbirinin yerine kullanılamayacağını gösterir.",
      ],
      diagram: CircumferenceAreaTrapDiagram(),
      diagramCaption: "Çevre=2πr (uzunluk, r¹); Alan=πr² (alan, r²) — farklı boyutlar, karıştırılamaz.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Çevre de alan da aynı π ve r'yi kullandığı için ikisi de πr formülüyle bulunur.\"",
        whyWrong: "Çevre 2πr, alan πr²'dir — ikisi farklı formüllerdir ve farklı büyüklükleri (uzunluk vs alan) ölçer. r'nin kuvveti (1 veya 2) bu ayrımın anahtarıdır.",
      },
      example: {
        prompt: "Yarıçapı 3 cm olan bir dairenin hem çevresi hem alanı kaçtır (π=3)?",
        solutionLines: ["Çevre: 2·3·3=18 cm", "Alan: 3·3²=27 cm²"],
        answer: "Çevre 18 cm, alan 27 cm².",
      },
      miniConclusion: "Çevre uzunluk, alan yüzölçümdür — karıştırılmamalı. Şimdi çemberdeki en önemli konuya, açılara geçelim.",
      miniChallenge: {
        question: "Yarıçapı 2 cm olan bir dairenin alanı kaç cm²'dir (π=3)?",
        answer: "12 cm² (3·2²).",
      },
    },
    {
      step: 3,
      title: "Merkez Açı",
      pattern: "rule-first",
      bridge: "Çemberde bir açının köşesi merkezdeyse, bu açı ile gördüğü yay arasında nasıl bir ilişki vardır?",
      rule: "Merkez açı, köşesi çemberin MERKEZİNDE olan açıdır ve gördüğü yayın ölçüsüne EŞİTTİR.",
      why: [
        "Merkez açının iki kenarı, çemberin merkezinden çevre üzerindeki iki noktaya uzanan yarıçaplardır.",
        "Bu iki yarıçap arasındaki açıklık, tam olarak bu iki nokta arasındaki yayın ölçüsünü belirler.",
        "Bu yüzden merkez açı ile gördüğü yayın sayısal değeri birebir aynıdır.",
      ],
      diagram: CentralAngleDiagram(),
      diagramCaption: "Merkez açı α, gördüğü yayın ölçüsüne birebir eşittir.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir merkez açı 70° ise gördüğü yayın ölçüsü kaç derecedir?",
        solutionLines: ["Merkez açı=yay"],
        answer: "70°.",
      },
      miniConclusion: "Merkez açı, gördüğü yayla birebir eşittir. Şimdi köşesi merkezde değil çember üzerinde olan açıya bakalım.",
      miniChallenge: {
        question: "Bir yayın ölçüsü 100° ise bu yayı gören merkez açı kaç derecedir?",
        answer: "100°.",
      },
    },
    {
      step: 4,
      title: "Çevre Açı",
      pattern: "discovery",
      bridge: "Köşesi merkezde değil de çemberin ÜZERİNDE olan bir açı aynı yayı görürse, ölçüsü nasıl değişir dersin?",
      rule: "Çevre açı, köşesi çember üzerinde olan açıdır ve gördüğü yayın YARISINA eşittir.",
      why: [
        "Çevre açının köşesi merkezden uzaklaştığı için, aynı yayı 'daha geniş bir açıdan' değil, geometrik olarak yayın yarısı kadar bir açıyla görür.",
        "Bu, çember geometrisinin temel bir sonucudur: köşe merkezden çember üzerine taşındığında açı yarıya iner.",
        "Bu yüzden aynı yayı gören merkez açı ile çevre açı arasında sabit bir '2 kat' ilişkisi vardır.",
      ],
      diagram: InscribedAngleDiagram(),
      diagramCaption: "Çevre açı β, gördüğü yayın YARISINA eşittir.",
      example: {
        prompt: "Bir yayın ölçüsü 80° ise bu yayı gören bir çevre açı kaç derecedir?",
        solutionLines: ["80/2"],
        answer: "40°.",
      },
      miniConclusion: "Çevre açı, gördüğü yayın yarısıdır. Şimdi merkez açı ile çevre açı arasındaki bu '2 kat' ilişkisinin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Bir yayın ölçüsü 60° ise bu yayı gören çevre açı kaç derecedir?",
        answer: "30° (60/2).",
      },
    },
    {
      step: 5,
      title: "Merkez Açı vs Çevre Açı Karışıklığı",
      pattern: "misconception",
      bridge: "Aynı yayı gören merkez açı ile çevre açı birbirine eşit midir?",
      rule: "Aynı yayı gören merkez açı, çevre açının 2 KATIDIR (merkez açı=yay, çevre açı=yay/2); ikisini EŞİT saymak temel bir hatadır.",
      why: [
        "Merkez açı doğrudan yayın kendisine eşitken, çevre açı bu yayın yarısına eşittir.",
        "Aynı yayı gördüklerinden, merkez açının değeri her zaman çevre açının tam iki katı çıkar.",
        "Hangi açının merkez, hangisinin çevre açısı olduğu (köşenin konumuna bakarak) önce belirlenmelidir.",
      ],
      diagram: CentralVsInscribedTrapDiagram(),
      diagramCaption: "Aynı 80° yayda merkez açı=80°, çevre açı=40° — merkez, çevrenin 2 katıdır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Aynı yayı gördüklerine göre merkez açı ile çevre açı birbirine eşit olmalıdır.\"",
        whyWrong: "Merkez açı yayın tamamına, çevre açı ise yayın yarısına eşittir. Aynı yayı görseler de köşelerinin konumu (merkez vs çember üzeri) farklı olduğundan ölçüleri de 2 kat farklıdır.",
      },
      example: {
        prompt: "Bir merkez açı 90° ise aynı yayı gören çevre açı kaç derecedir?",
        solutionLines: ["Çevre açı, merkez açının yarısıdır: 90/2"],
        answer: "45°.",
      },
      miniConclusion: "Merkez açı yayın tamamı, çevre açı yarısıdır. Şimdi bu ilişkinin özel ve çok kullanışlı bir sonucuna, Thales teoremine bakalım.",
      miniChallenge: {
        question: "Bir çevre açı 25° ise aynı yayı gören merkez açı kaç derecedir?",
        answer: "50° (25×2).",
      },
    },
    {
      step: 6,
      title: "Thales Teoremi",
      pattern: "worked-question",
      bridge: "Bir KPSS klasiğini çözelim: çapı gören bir çevre açının ölçüsü her zaman kaç derecedir?",
      rule: "Çapı gören çevre açı HER ZAMAN 90°'dir (Thales bağıntısı) — çünkü çap, çemberin yarısını (180°'lik yayı) oluşturur ve çevre açı bu yayın yarısına (90°) eşittir.",
      why: [
        "Çap, çemberi tam ortadan ikiye böler; çapın gördüğü yay tam 180°'dir.",
        "Çevre açı kuralı gereği, bir yayı gören çevre açı o yayın yarısına eşittir.",
        "180°'nin yarısı 90° olduğundan, çapı gören HER çevre açı otomatik olarak 90° çıkar.",
      ],
      diagram: ThalesTheoremDiagram(),
      diagramCaption: "Çap, 180°'lik yayı görür; bu yayı gören çevre açı 180/2=90°'dir.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Bir çemberde çapı gören bir üçgenin üçüncü açısı 55° ise diğer açı kaç derecedir?",
        solutionLines: ["Çapı gören açı 90°'dir", "180−90−55"],
        answer: "35°.",
      },
      miniConclusion: "Çapı gören çevre açı her zaman 90°'dir — bu, yarım çemberdeki dik üçgen sorularının anahtarıdır. Şimdi yay ve dilim hesaplarındaki oranlama mantığına bakalım.",
      miniChallenge: {
        question: "Çapı gören bir çevre açı kaç derecedir?",
        answer: "90° (her zaman, Thales).",
      },
    },
    {
      step: 7,
      title: "Yay Uzunluğu ve Dilim Alanı",
      pattern: "rule-first",
      bridge: "Tam çemberin yalnızca bir kısmının (belirli bir açının gördüğü) uzunluğunu veya alanını bulmak istersek ne yapılır?",
      rule: "Yay uzunluğu = 2πr·(α/360). Daire dilimi (sektör) alanı = πr²·(α/360) (α: merkez açı, derece cinsinden).",
      why: [
        "Tam çember 360°'ye, tam çevre 2πr'ye karşılık gelir; bir yay, bu tam çevrenin (α/360) kesridir.",
        "Aynı mantıkla tam daire alanı πr²'dir; bir dilim, bu tam alanın (α/360) kesridir.",
        "Bu oranlama, MAT-17'deki daire grafik köprüsüyle (yüzde-derece ilişkisi) aynı mantığı taşır.",
      ],
      diagram: ArcSectorDiagram(),
      diagramCaption: "Yay uzunluğu=2πr·(α/360); dilim alanı=πr²·(α/360) — aynı oran, farklı temel formül.",
      badges: ["temel-kural"],
      example: {
        prompt: "Yarıçapı 6 cm olan bir dairede merkez açısı 60° olan dilimin alanı kaçtır (π=3)?",
        solutionLines: ["πr²·(60/360) = 3·36·(1/6)"],
        answer: "18 cm².",
      },
      miniConclusion: "Yay ve dilim hesapları, tam çevre/alanın açı oranı kadarıdır. Şimdi çembere dışarıdan değen doğrulara, teğetlere bakalım.",
      miniChallenge: {
        question: "Yarıçapı 9 cm olan bir çemberde merkez açısı 40° olan yayın uzunluğu kaçtır (π=3)?",
        answer: "6 cm (2·3·9·(40/360)).",
      },
    },
    {
      step: 8,
      title: "Teğet Özellikleri",
      pattern: "rule-first",
      bridge: "Çembere dışarıdan tek bir noktada değen bir doğru (teğet), o değme noktasındaki yarıçapla nasıl bir açı yapar?",
      rule: "Teğet, değme noktasındaki yarıçapa DİKTİR (90°). Bir dış noktadan çembere çizilen iki teğetin uzunlukları birbirine EŞİTTİR.",
      why: [
        "Teğet, çemberi yalnızca tek bir noktada kestiğinden, bu noktadaki yarıçapla her zaman dik açı oluşturur.",
        "Bu diklik özelliği, teğet içeren üçgen sorularında Pisagor bağıntısını devreye sokar.",
        "Bir dış noktadan çembere çizilen iki teğet, simetri nedeniyle her zaman eşit uzunluktadır.",
      ],
      diagram: TangentPropertiesDiagram(),
      diagramCaption: "Teğet, değme noktasındaki yarıçapa dik (90°) açı yapar.",
      example: {
        prompt: "Yarıçapı 5 cm olan bir çembere dış bir noktadan çizilen teğetin uzunluğu 12 cm ise, dış nokta ile merkez arası uzaklık kaçtır?",
        solutionLines: ["Teğet-yarıçap dik üçgen oluşturur", "Pisagor: √(5²+12²)"],
        answer: "13 cm.",
      },
      miniConclusion: "Teğet yarıçapa diktir; bu üçgen sorularına Pisagor'u davet eder. Son olarak dış noktadan iki teğetin eşitliğini bir KPSS sorusunda kullanalım.",
      miniChallenge: {
        question: "Teğet ile değme noktasındaki yarıçap arasındaki açı kaç derecedir?",
        answer: "90° (her zaman dik).",
      },
    },
    {
      step: 9,
      title: "İki Teğet Uzunluğu Problemi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: dış bir noktadan çembere çizilen iki teğetin eşitliği bir problemde nasıl kullanılır?",
      rule: "Bir dış noktadan çembere çizilen iki teğet uzunluğu EŞİT olduğundan, bu eşitlik bilinmeyen bir uzunluğu bulmak için doğrudan bir denklem kurar.",
      why: [
        "İki teğetin eşit olması, dış noktadan çembere olan 'simetrik' iki yolun aynı uzunlukta olduğunu garanti eder.",
        "Bu eşitlik, çembere teğet çizilen çokgen (örneğin bir üçgenin kenarlarının çembere teğet olması) problemlerinde kenar uzunluklarını ilişkilendirir.",
        "Bu eşitlik atlanırsa, dış noktadan çembere ilişkin problemlerde denklem kurulamaz.",
      ],
      diagram: TwoTangentsDiagram(),
      diagramCaption: "Dış noktadan çizilen iki teğet (t, t) birbirine eşittir.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Bir dış noktadan çembere çizilen iki teğetten biri 8 cm ise diğeri kaç cm'dir?",
        solutionLines: ["İki teğet birbirine eşittir."],
        answer: "8 cm.",
      },
      miniConclusion: "Çember ve Daire konusunu tamamladın! Temel ölçülerden merkez/çevre açı ilişkisine, Thales'ten yay-dilim oranlamasına ve teğet özelliklerine kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Bir dış noktadan çembere çizilen iki teğetten biri 15 cm ise diğeri kaç cm'dir?",
        answer: "15 cm (iki teğet her zaman eşittir).",
      },
    },
  ],
  finalSummary: [
    "Çember: kenar (çevre=2πr). Daire: dolu bölge (alan=πr²).",
    "Çevre uzunluktur (r¹), alan alandır (r²) — karıştırılmamalı.",
    "Merkez açı, gördüğü yaya eşittir. Çevre açı, gördüğü yayın yarısıdır.",
    "Aynı yayı gören merkez açı, çevre açının 2 katıdır.",
    "Çapı gören çevre açı her zaman 90°'dir (Thales).",
    "Yay uzunluğu=2πr·(α/360); dilim alanı=πr²·(α/360).",
    "Teğet, değme noktasındaki yarıçapa diktir; dış noktadan çizilen iki teğet eşittir.",
  ],
};
