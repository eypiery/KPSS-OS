import {
  ConeDiagram,
  ConeHeightVsSlantTrapDiagram,
  CubeDiagonalTrapDiagram,
  CylinderDiagram,
  GeneralVolumeLogicDiagram,
  RectangularPrismCubeDiagram,
  ScalingWorkedDiagram,
  SphereDiagram,
  SphereVolumeAreaTrapDiagram,
} from "../diagrams/kati-cisimler-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-24-kati-cisimler.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → discovery(5) → misconception(6) → rule-first(7) →
 * misconception(8) → worked-question(9) — art arda en fazla 2 aynı pattern (1,2).
 */
export const mat24KatiCisimlerLesson: LessonContent = {
  hero: {
    title: "Katı Cisimler",
    oneLiner:
      "KPSS Önlisans'ta temel düzeyde ve seyrek sorulan bir konu. Tek bir mantık — prizma/silindir taban×yükseklik, piramit/koni bunun üçte biri — tüm hacim formüllerini birbirine bağlar.",
    importance: "Düşük",
  },
  sections: [
    {
      step: 1,
      title: "Genel Hacim Mantığı",
      pattern: "rule-first",
      rule: "Prizma ve silindirin hacmi TABAN ALANI × YÜKSEKLİK'tir. Piramit ve koninin hacmi ise aynı taban ve yükseklikteki prizma/silindirin ÜÇTE BİRİDİR (taban alanı × yükseklik / 3).",
      why: [
        "Prizma ve silindirde taban, yükseklik boyunca aynı şekilde devam eder; bu yüzden hacim doğrudan taban×yükseklik'tir.",
        "Piramit ve koni ise tepeye doğru daralır; bu daralma, hacmi aynı taban/yükseklikteki prizma/silindirin tam üçte birine indirir.",
        "Bu tek mantık, konudaki neredeyse tüm hacim formüllerinin (küp hariç, çünkü o prizmanın özel hâlidir) çatısını oluşturur.",
      ],
      diagram: GeneralVolumeLogicDiagram(),
      diagramCaption: "Prizma/silindir: taban×h. Piramit/koni: taban×h/3 (üçte biri).",
      badges: ["temel-kural"],
      example: {
        prompt: "Taban alanı 12 cm², yüksekliği 5 cm olan bir piramidin hacmi kaç cm³'tür?",
        solutionLines: ["12×5/3"],
        answer: "20 cm³.",
      },
      miniConclusion: "Prizma/silindir taban×h, piramit/koni bunun üçte biridir. Şimdi bu mantığı dikdörtgenler prizması ve küpte somutlaştıralım.",
      miniChallenge: {
        question: "Taban alanı 9 cm², yüksekliği 6 cm olan bir koninin hacmi kaç cm³'tür?",
        answer: "18 cm³ (9×6/3).",
      },
    },
    {
      step: 2,
      title: "Dikdörtgenler Prizması ve Küp",
      pattern: "rule-first",
      bridge: "Taban alanı × yükseklik mantığını en basit katı cisme, dikdörtgenler prizmasına uygulayalım.",
      rule: "Dikdörtgenler prizması (kenarları a,b,c): Hacim=a·b·c, Yüzey alanı=2(ab+bc+ac), cisim köşegeni=√(a²+b²+c²). Küp (kenar a), tüm kenarları eşit özel bir prizmadır: Hacim=a³, Yüzey alanı=6a², köşegen=a√3.",
      why: [
        "Dikdörtgenler prizmasının tabanı bir dikdörtgendir (alanı a·b); bu taban, c yüksekliği boyunca uzanır, hacim a·b·c olur.",
        "Yüzey alanı, üç farklı boyuttaki dikdörtgen yüzeyin (ab, bc, ac) her birinin ikişer kez sayılmasıyla bulunur.",
        "Küp, a=b=c olan özel bir prizma olduğundan formüller sadeleşir: hacim a³, yüzey 6a² (altı eş kare yüzey).",
      ],
      diagram: RectangularPrismCubeDiagram(),
      diagramCaption: "Prizma: hacim=abc, yüzey=2(ab+bc+ac). Küp: hacim=a³, yüzey=6a², köşegen=a√3.",
      badges: ["temel-kural"],
      example: {
        prompt: "Kenarları 2 cm, 3 cm, 4 cm olan bir dikdörtgenler prizmasının hacmi kaç cm³'tür?",
        solutionLines: ["2×3×4"],
        answer: "24 cm³.",
      },
      miniConclusion: "Küp, prizmanın a=b=c olan özel hâlidir. Şimdi küp köşegeninin düz bir karenin köşegeninden nasıl farklı olduğuna bakalım.",
      miniChallenge: {
        question: "Kenarı 3 cm olan bir küpün hacmi kaç cm³'tür?",
        answer: "27 cm³ (3³).",
      },
    },
    {
      step: 3,
      title: "Küp Köşegeni vs Kare Köşegeni",
      pattern: "misconception",
      bridge: "MAT-20'de kare köşegeni a√2 idi — küpün (üç boyutlu) köşegeni de aynı formülle mi bulunur?",
      rule: "Kare köşegeni (İKİ boyutlu, düz yüzey) = a√2. Küp köşegeni (ÜÇ boyutlu, cismin içinden geçen) = a√3. Bu iki köşegen FARKLI formüllere sahiptir.",
      why: [
        "Kare köşegeni, düz bir yüzeyde iki kenar arasında Pisagor uygulanarak bulunur: √(a²+a²)=a√2.",
        "Küp köşegeni ise önce bir yüzey köşegeni (a√2) bulunur, sonra bu köşegen ile küpün yüksekliği arasında TEKRAR Pisagor uygulanır: √((a√2)²+a²)=√(3a²)=a√3.",
        "Üç boyutlu köşegen, iki boyutlu köşegenin üzerine bir Pisagor işlemi daha eklendiğinden kök içindeki katsayı 2'den 3'e çıkar.",
      ],
      diagram: CubeDiagonalTrapDiagram(),
      diagramCaption: "Kare köşegeni (2 boyutlu)=a√2; küp köşegeni (3 boyutlu)=a√3.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Küpün köşegeni de a√2'dir, çünkü küp zaten karelerden oluşuyor.\"",
        whyWrong: "Küpün yüzeyindeki bir KARENİN köşegeni a√2'dir, ama küpün İÇİNDEN geçen (bir köşeden karşı köşeye) cisim köşegeni a√3'tür — üçüncü boyut (yükseklik) hesaba katılmalıdır.",
      },
      example: {
        prompt: "Kenarı 4 cm olan bir küpün cisim köşegeni kaç cm'dir?",
        solutionLines: ["a√3 = 4√3"],
        answer: "4√3 cm.",
      },
      miniConclusion: "İki boyutlu köşegen √2, üç boyutlu köşegen √3 taşır. Şimdi dairesel tabanlı bir cisme, silindire geçelim.",
      miniChallenge: {
        question: "Kenarı 2 cm olan bir karenin köşegeni kaç cm'dir?",
        answer: "2√2 cm (küp köşegeni değil, düz kare köşegeni).",
      },
    },
    {
      step: 4,
      title: "Silindir",
      pattern: "rule-first",
      bridge: "Taban dairesel olduğunda, prizma mantığı (taban×yükseklik) nasıl uygulanır?",
      rule: "Silindir (taban yarıçapı r, yükseklik h): Hacim=πr²h (taban alanı πr² × yükseklik). Yanal alan=2πrh. Toplam yüzey alanı=2πrh+2πr² (yanal alan + iki taban dairesi).",
      why: [
        "Silindirin tabanı bir daire olduğundan taban alanı πr²'dir; bu taban, h yüksekliği boyunca değişmeden uzanır.",
        "Yanal alan, silindirin yan yüzeyinin açılmış hâlidir — bu bir dikdörtgendir, genişliği taban çevresi (2πr), yüksekliği h'dir.",
        "Toplam yüzey, bu yanal alana iki taban dairesinin (üst ve alt, her biri πr²) eklenmesiyle bulunur.",
      ],
      diagram: CylinderDiagram(),
      diagramCaption: "Hacim=πr²h; yanal alan=2πrh; toplam yüzey=2πrh+2πr².",
      example: {
        prompt: "Taban yarıçapı 3 cm, yüksekliği 5 cm olan bir silindirin hacmi kaçtır (π=3)?",
        solutionLines: ["3·3²·5"],
        answer: "135 cm³.",
      },
      miniConclusion: "Silindir hacmi, dairesel tabanın yükseklik boyunca uzamasıdır. Şimdi tepeye doğru daralan koniye bakalım.",
      miniChallenge: {
        question: "Taban yarıçapı 2 cm, yüksekliği 4 cm olan bir silindirin hacmi kaçtır (π=3)?",
        answer: "48 cm³ (3·2²·4).",
      },
    },
    {
      step: 5,
      title: "Koni",
      pattern: "discovery",
      bridge: "Koni, silindirle aynı tabana sahipken tepeye doğru sivrilir — hacminin silindirle ilişkisini tahmin etmeye çalış.",
      rule: "Koni (taban yarıçapı r, yükseklik h, ana doğru l): Hacim=πr²h/3 (aynı taban/yükseklikteki silindirin üçte biri). Ana doğru l=√(r²+h²). Yanal alan=πrl.",
      why: [
        "Koni, silindirle aynı taban ve yüksekliğe sahip olsa da tepeye doğru daraldığından hacmi silindirin tam üçte biridir.",
        "Ana doğru (l), tepe noktasından taban çemberine giden eğik uzaklıktır; r ve h'nin oluşturduğu dik üçgenin hipotenüsüdür (Pisagor).",
        "Yanal alan, koninin yan yüzeyinin açılmış hâlidir ve ana doğru (l) kullanılarak hesaplanır, yükseklik (h) değil.",
      ],
      diagram: ConeDiagram(),
      diagramCaption: "Hacim=πr²h/3; l=√(r²+h²); yanal alan=πrl.",
      example: {
        prompt: "Taban yarıçapı 3 cm, yüksekliği 4 cm olan bir koninin ana doğrusu ve hacmi kaçtır (π=3)?",
        solutionLines: ["l=√(3²+4²)=√25=5", "Hacim: 3·3²·4/3"],
        answer: "Ana doğru 5 cm, hacim 36 cm³.",
      },
      miniConclusion: "Koni hacmi silindirin üçte biri, ana doğru Pisagor'la bulunur. Şimdi hacimde h, yanal alanda l kullanmanın neden karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Taban yarıçapı 6 cm, yüksekliği 8 cm olan bir koninin ana doğrusu kaçtır?",
        answer: "10 cm (√(6²+8²)=√100).",
      },
    },
    {
      step: 6,
      title: "Koni Yüksekliği vs Ana Doğrusu",
      pattern: "misconception",
      bridge: "Koninin hacim formülünde h kullanılıyordu, yanal alan formülünde l — bu ikisi birbirinin yerine kullanılabilir mi?",
      rule: "Hacim formülünde (πr²h/3) YÜKSEKLİK (h, tabana DİK uzaklık) kullanılır. Yanal alan formülünde (πrl) ANA DOĞRU (l, tepe noktasından taban çemberine EĞİK uzaklık) kullanılır. Bu ikisi birbirinin yerine KULLANILAMAZ.",
      why: [
        "Yükseklik (h), koninin tepesinden tabana DİK inen uzaklıktır ve hacmin 'ne kadar yer kapladığını' ölçer.",
        "Ana doğru (l) ise tepeden taban çemberinin kenarına giden EĞİK bir çizgidir ve yanal yüzeyin 'ne kadar alan kapladığını' ölçer.",
        "h her zaman l'den KISADIR (h, l'nin bir dik bileşenidir); bu ikisini karıştırmak hem hacimde hem yanal alanda yanlış sonuca götürür.",
      ],
      diagram: ConeHeightVsSlantTrapDiagram(),
      diagramCaption: "Hacimde h (dik yükseklik); yanal alanda l (eğik ana doğru) kullanılır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Koninin hacmini bulurken de yanal alanını bulurken de aynı uzunluğu (ana doğruyu) kullanırım, ikisi de koninin 'boyu'.\"",
        whyWrong: "Hacimde tabana DİK olan yükseklik (h) kullanılır; yanal alanda ise EĞİK olan ana doğru (l) kullanılır. Bu ikisi farklı uzunluklardır (l>h) ve birbirinin yerine geçmez.",
      },
      example: {
        prompt: "Taban yarıçapı 5 cm, ana doğrusu 13 cm olan bir koninin yüksekliği kaçtır?",
        solutionLines: ["h=√(l²−r²)=√(13²−5²)=√144"],
        answer: "12 cm.",
      },
      miniConclusion: "h dik yükseklik, l eğik ana doğrudur — hacim h, yanal alan l kullanır. Son olarak küreye ve onun kendine özgü formüllerine bakalım.",
      miniChallenge: {
        question: "Taban yarıçapı 3 cm, ana doğrusu 5 cm olan bir koninin yüksekliği kaçtır?",
        answer: "4 cm (√(5²−3²)=√16).",
      },
    },
    {
      step: 7,
      title: "Küre",
      pattern: "rule-first",
      bridge: "Prizma/silindir ve piramit/koni ailelerinden farklı olarak, küre kendine özgü bir formüle sahiptir.",
      rule: "Küre (yarıçap r): Hacim=4πr³/3. Yüzey alanı=4πr².",
      why: [
        "Küre, tüm yüzeyi merkeze eşit uzaklıkta olan tek katı cisimdir; bu simetri, kendine özgü sabit formüllere yol açar.",
        "Hacim formülündeki r³ (küp), kürenin üç boyutta da eşit şekilde 'şiştiğini' yansıtır.",
        "Yüzey alanındaki r² (kare) ise yüzeyin iki boyutlu bir örtü olduğunu yansıtır — hacimden bir boyut eksiktir.",
      ],
      diagram: SphereDiagram(),
      diagramCaption: "Hacim=4πr³/3; yüzey alanı=4πr².",
      badges: ["temel-kural"],
      example: {
        prompt: "Yarıçapı 3 cm olan bir kürenin yüzey alanı kaçtır (π=3)?",
        solutionLines: ["4·3·3²"],
        answer: "108 cm².",
      },
      miniConclusion: "Küre hacmi r³, yüzey alanı r² ile ölçeklenir. Şimdi bu iki formülün neden karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Yarıçapı 3 cm olan bir kürenin hacmi kaçtır (π=3)?",
        answer: "108 cm³ (4·3·3³/3).",
      },
    },
    {
      step: 8,
      title: "Küre Hacmi vs Yüzey Alanı",
      pattern: "misconception",
      bridge: "4πr³/3 ile 4πr² formülleri birbirine çok benziyor — bu ikisi karıştırılırsa ne olur?",
      rule: "Küre hacminde r'NİN KÜPÜ (r³) kullanılır, katsayı 4/3'tür. Küre yüzey alanında r'NİN KARESİ (r²) kullanılır, katsayı yalnızca 4'tür. Üs ve katsayı ikisi de FARKLIDIR.",
      why: [
        "Hacim üç boyutlu bir ölçüdür, bu yüzden r üç kez (r³) çarpılır.",
        "Yüzey alanı iki boyutlu bir ölçüdür, bu yüzden r yalnızca iki kez (r²) çarpılır.",
        "Katsayılardaki fark (4/3 vs 4) da ayrıca ezberlenmesi gereken bir detaydır; üs farkı kadar kritik bir ayrım noktasıdır.",
      ],
      diagram: SphereVolumeAreaTrapDiagram(),
      diagramCaption: "Hacim: 4πr³/3 (r'nin küpü). Yüzey alanı: 4πr² (r'nin karesi).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Kürenin hacmi de yüzey alanı da 4πr² formülüyle bulunur, katsayı hep 4'tür.\"",
        whyWrong: "Yüzey alanı 4πr²'dir ama hacim 4πr³/3'tür — üs (r² değil r³) ve katsayı (4 değil 4/3) ikisi de farklıdır. Hacim üç boyutlu, yüzey alanı iki boyutlu bir ölçüdür.",
      },
      example: {
        prompt: "Yarıçapı 6 cm olan bir kürenin hacmi ve yüzey alanı kaçtır (π=3)?",
        solutionLines: ["Hacim: 4·3·6³/3=4·3·72", "Yüzey alanı: 4·3·6²"],
        answer: "Hacim 864 cm³, yüzey alanı 432 cm².",
      },
      miniConclusion: "Hacimde r³, alanda r² kullanılır — bu üs farkı asla karıştırılmaz. Son olarak yarıçap büyüdükçe hacim ve alanın nasıl farklı hızda arttığına bakalım.",
      miniChallenge: {
        question: "Yarıçapı 2 cm olan bir kürenin yüzey alanı kaçtır (π=3)?",
        answer: "48 cm² (4·3·2²).",
      },
    },
    {
      step: 9,
      title: "Yarıçap Büyüdükçe Hacim ve Alan",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: bir kürenin yarıçapı 2 katına çıkarsa, hacmi ve yüzey alanı kaç katına çıkar?",
      rule: "Yarıçap 2 katına çıkarsa, hacim (r³'e bağlı olduğundan) 2³=8 KATINA, yüzey alanı (r²'ye bağlı olduğundan) 2²=4 KATINA çıkar.",
      why: [
        "Hacim formülünde r küp alındığından, r'nin katı da küp alınarak hacme yansır: (2r)³=8r³.",
        "Yüzey alanı formülünde r kare alındığından, r'nin katı kare alınarak alana yansır: (2r)²=4r².",
        "Bu, hacim ve yüzey alanı sorularında 'oransal artış' istendiğinde doğrudan üs farkından yararlanmayı sağlar.",
      ],
      diagram: ScalingWorkedDiagram(),
      diagramCaption: "r→2r: hacim (2r)³/r³=8 kat, yüzey alanı (2r)²/r²=4 kat artar.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Yarıçapı 3 katına çıkan bir kürenin hacmi kaç katına çıkar?",
        solutionLines: ["(3r)³/r³=27"],
        answer: "27 katına çıkar.",
      },
      miniConclusion: "Katı Cisimler konusunu tamamladın! Genel hacim mantığından prizma/küpe, silindir/koniden küreye ve oransal büyümeye kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Yarıçapı 2 katına çıkan bir kürenin yüzey alanı kaç katına çıkar?",
        answer: "4 katına (2²).",
      },
    },
  ],
  finalSummary: [
    "Prizma/silindir hacmi: taban alanı×yükseklik. Piramit/koni hacmi: bunun üçte biri.",
    "Dikdörtgenler prizması: hacim=abc, yüzey=2(ab+bc+ac), köşegen=√(a²+b²+c²).",
    "Küp: hacim=a³, yüzey=6a², köşegen=a√3 (kare köşegeni a√2'den farklıdır).",
    "Silindir: hacim=πr²h, toplam yüzey=2πrh+2πr².",
    "Koni: hacim=πr²h/3, l=√(r²+h²); hacimde h, yanal alanda l kullanılır.",
    "Küre: hacim=4πr³/3 (r'nin küpü), yüzey alanı=4πr² (r'nin karesi).",
    "Yarıçap 2 katına çıkarsa hacim 8 kat, yüzey alanı 4 kat artar.",
  ],
};
