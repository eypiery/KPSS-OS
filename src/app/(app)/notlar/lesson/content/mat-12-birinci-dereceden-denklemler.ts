import {
  EquationBalanceDiagram,
  EquationScalingDiagram,
  FractionalEquationDiagram,
  NoSolutionVsInfiniteDiagram,
  SignFlipVsDivideDiagram,
  SolutionCountDiagram,
  SolutionTemplateDiagram,
  SystemEliminationDiagram,
  VerbalTranslationTrapDiagram,
} from "../diagrams/birinci-dereceden-denklemler-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-12-birinci-dereceden-denklemler.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → discovery(2) → worked-question(3) →
 * misconception(4) → rule-first(5) → misconception(6) → rule-first(7) →
 * misconception(8) → worked-question(9) — hiçbir pattern art arda tekrarlanmıyor.
 */
export const mat12BirinciDercedenDenklemlerLesson: LessonContent = {
  hero: {
    title: "Birinci Dereceden Denklemler",
    oneLiner:
      "Birinci dereceden denklemler, tüm problem konularının cebirsel motorudur. Eşitliğin korunumundan sözel çeviriye kadar tek bir zincirle bağlanır.",
    importance: "Yüksek",
  },
  sections: [
    {
      step: 1,
      title: "Denklem ve Eşitliğin Korunumu",
      pattern: "rule-first",
      rule: "ax + b = 0 (a≠0) biçimindeki denklemin çözümü x=−b/a'dır. Eşitlik korunur: iki tarafa aynı sayı eklenebilir/çıkarılabilir, iki taraf aynı (sıfırdan farklı) sayıyla çarpılabilir/bölünebilir.",
      why: [
        "Bir terazi gibi düşünülürse, iki tarafa aynı işlem uygulandığında denge bozulmaz.",
        "Bu sayede denklemin bir tarafındaki x'i yalnız bırakacak işlemler güvenle yapılabilir.",
        "ax=−b'den x=−b/a'ya geçmek, iki tarafı a'ya bölmekle olur (a≠0 olmalı).",
      ],
      diagram: EquationBalanceDiagram(),
      diagramCaption: "ax+b=0 → x=−b/a; iki tarafa aynı işlem uygulanınca denge korunur.",
      badges: ["temel-kural"],
      example: {
        prompt: "2x + 6 = 0 denkleminin çözümü nedir?",
        solutionLines: ["x = −b/a = −6/2"],
        answer: "x=−3.",
      },
      miniConclusion: "Eşitlik korunduğu sürece iki tarafa aynı işlem uygulanabilir. Şimdi bu fikri tam bir çözüm şablonuna dönüştürelim.",
      miniChallenge: {
        question: "5x − 10 = 0 denkleminin çözümü nedir?",
        answer: "x=2.",
      },
    },
    {
      step: 2,
      title: "Çözüm Şablonu",
      pattern: "discovery",
      bridge: "3x+5=20 denklemini adım adım x'i yalnız bırakacak şekilde çözmeyi dene.",
      rule: "Çözüm şablonu dört adımdır: (1) payda varsa EKOK ile kurtul, (2) parantezleri aç, (3) x'liler bir tarafa sabitler diğer tarafa (işaret değiştirerek), (4) katsayıya böl.",
      why: [
        "Önce sabit terim (+5) karşıya işaret değiştirerek geçer: 3x=20−5.",
        "3x=15 elde edilir, bu da x'in katsayısı 3'e bölünmeyi bekleyen bir denklemdir.",
        "15'i 3'e bölünce x'in değeri (5) tek başına ortaya çıkar.",
      ],
      diagram: SolutionTemplateDiagram(),
      diagramCaption: "3x+5=20 → 3x=15 → x=5 (sabit karşıya, sonra katsayıya böl).",
      example: {
        prompt: "4x − 7 = 13 denkleminin çözümü nedir?",
        solutionLines: ["4x=13+7=20"],
        answer: "x=5.",
      },
      miniConclusion: "Sabit karşıya işaret değiştirerek geçer, sonra katsayıya bölünür. Şimdi bu şablonu paydalı bir denklemde uygulayalım.",
      miniChallenge: {
        question: "2x + 3 = 11 denkleminin çözümü nedir?",
        answer: "x=4.",
      },
    },
    {
      step: 3,
      title: "Kesirli Denklem Çözümü",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: x/2 + x/3 = 10 denkleminde paydalar varken ilk adım nedir?",
      rule: "Paydalı denklemde ilk adım, paydaların EKOK'u ile İKİ TARAFI da çarpıp kesirlerden kurtulmaktır.",
      why: [
        "x/2 ve x/3'ün paydalarının EKOK'u 6'dır.",
        "Denklemin HER İKİ tarafı da 6 ile çarpılır: sol taraf 3x+2x, sağ taraf 60 olur.",
        "Sağ taraftaki sabiti çarpmayı unutmak (yalnız sol tarafı çarpmak) en sık yapılan mekanik hatadır.",
      ],
      diagram: FractionalEquationDiagram(),
      diagramCaption: "x/2+x/3=10 → 6 ile çarp → 3x+2x=60 → 5x=60 → x=12.",
      badges: ["kpss-sik"],
      example: {
        prompt: "x/2 + x/3 = 10 denkleminin çözümü nedir?",
        solutionLines: ["EKOK(2,3)=6 ile çarp: 3x+2x=60", "5x=60"],
        answer: "x=12.",
      },
      miniConclusion: "Paydalarda EKOK ile çarpma, her iki tarafa da uygulanır. Şimdi taraf değiştirmenin bölmeyle karıştırılan yönüne bakalım.",
      miniChallenge: {
        question: "x/4 + x/2 = 9 denkleminin çözümü nedir?",
        answer: "x=12 (EKOK 4 ile çarp: x+2x=36 → 3x=36).",
      },
    },
    {
      step: 4,
      title: "Taraf Değiştirme vs Bölme Karışıklığı",
      pattern: "misconception",
      bridge: "Bir terim karşıya geçerken her zaman işaret mi değiştirir, yoksa bazen bölünür mü?",
      rule: "TOPLANAN/ÇIKARILAN bir terim karşıya İŞARET DEĞİŞTİREREK geçer; ÇARPAN bir sayı ise karşıya BÖLÜNEREK geçer (işaret değişmez).",
      why: [
        "3x+5=20'de +5 toplanan bir terimdir, karşıya −5 olarak geçer.",
        "3x=15'te 3 ise x'i çarpan bir katsayıdır, karşıya bölme işlemiyle geçer.",
        "Bu iki farklı kuralın karıştırılması (örneğin 3'ü de işaret değiştirerek taşımak) klasik bir katsayı hatasıdır.",
      ],
      diagram: SignFlipVsDivideDiagram(),
      diagramCaption: "Toplanan (+5) işaret değiştirerek geçer; çarpan (3) bölünerek geçer.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"3x=15 denkleminde 3 de karşıya işaret değiştirerek geçer, x=15−3=12 olur.\"",
        whyWrong: "3, x'i ÇARPAN bir katsayıdır; toplanan bir terim değildir. Katsayılar karşıya işaret değiştirerek değil, BÖLÜNEREK geçer: x=15/3=5.",
      },
      example: {
        prompt: "5x = 30 denkleminde x'i yalnız bırakmak için ne yapılır?",
        solutionLines: ["5, x'i çarpan katsayıdır"],
        answer: "Her iki taraf 5'e bölünür: x=6.",
      },
      miniConclusion: "Toplananlar işaret değiştirir, çarpanlar bölünür. Şimdi bir denklemin kaç çözümü olduğunu nasıl anlayacağımıza bakalım.",
      miniChallenge: {
        question: "7x=21 denkleminde x kaçtır?",
        answer: "x=3 (21, 7'ye bölünür).",
      },
    },
    {
      step: 5,
      title: "Çözüm Sayısı Analizi",
      pattern: "rule-first",
      bridge: "Bazı denklemlerin hiç çözümü olmaz, bazılarının ise sonsuz çözümü vardır — bunu ax=b biçiminden okuyalım.",
      rule: "ax=b biçiminde: a≠0 ise TEK çözüm (x=b/a) vardır; a=0 ve b≠0 ise ÇÖZÜM YOKTUR; a=0 ve b=0 ise SONSUZ çözüm vardır (her x).",
      why: [
        "a≠0 iken iki tarafı a'ya bölmek mümkündür ve tek bir x değeri çıkar.",
        "a=0 olduğunda denklem 0=b hâline gelir; b sıfır değilse bu imkansızdır.",
        "a=0 ve b=0 ise denklem 0=0'a döner, bu her x için doğrudur.",
      ],
      diagram: SolutionCountDiagram(),
      diagramCaption: "ax=b: a≠0→tek çözüm, a=0,b≠0→çözümsüz, a=0,b=0→sonsuz çözüm.",
      badges: ["kpss-sik"],
      example: {
        prompt: "(k−3)x = 0 denkleminin her x için sağlanması hangi k değerinde olur?",
        solutionLines: ["a=0 ve b=0 olmalı: k−3=0"],
        answer: "k=3.",
      },
      miniConclusion: "a'nın sıfır olup olmadığı, b'nin sıfır olup olmadığıyla birlikte çözüm sayısını belirler. Şimdi bu iki özel durumu birbirinden netçe ayıralım.",
      miniChallenge: {
        question: "0·x = 7 denkleminin kaç çözümü vardır?",
        answer: "Hiç (0, 7'ye eşit olamaz — çözümsüz).",
      },
    },
    {
      step: 6,
      title: "Çözümsüz vs Sonsuz Çözüm",
      pattern: "misconception",
      bridge: "a=0 durumunun iki alt hâli (0=b ve 0=0) sık sık birbirine karıştırılır.",
      rule: "0=b (b≠0) İMKANSIZ bir ifadedir → ÇÖZÜM YOKTUR. 0=0 ise HER ZAMAN doğrudur → SONSUZ çözüm vardır. İkisi de a=0 durumudur, b'nin sıfır olup olmaması sonucu ayırır.",
      why: [
        "0=5 gibi bir ifade hiçbir x değeri için doğru olamaz, çünkü sabitler eşit değildir.",
        "0=0 ise her zaman doğrudur, yani x ne olursa olsun denklem sağlanır.",
        "Bu ayrım yalnızca b'nin (sağ taraftaki sabitin) sıfır olup olmadığına bakılarak yapılır.",
      ],
      diagram: NoSolutionVsInfiniteDiagram(),
      diagramCaption: "0=5 → çözümsüz (imkansız); 0=0 → sonsuz çözüm (her zaman doğru).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"a=0 çıkan her denklemin çözümü yoktur, çünkü x'in katsayısı kalmadı.\"",
        whyWrong: "a=0 çıkması tek başına yeterli değildir. Sağ taraf da sıfırsa (0=0) denklem her x için doğrudur, yani sonsuz çözüm vardır — çözümsüzlük yalnız b≠0 iken geçerlidir.",
      },
      example: {
        prompt: "2x+3=2x+3 denkleminin çözüm kümesi nedir?",
        solutionLines: ["Sadeleştirince 0=0 elde edilir"],
        answer: "Tüm reel sayılar (sonsuz çözüm).",
      },
      miniConclusion: "0=b çözümsüz, 0=0 sonsuz çözümdür. Şimdi tek bilinmeyenden iki bilinmeyenli sistemlere geçelim.",
      miniChallenge: {
        question: "3x+1=3x+4 denkleminin çözüm kümesi nedir?",
        answer: "Boş küme — sadeleşince 1=4 (imkansız), çözüm yok.",
      },
    },
    {
      step: 7,
      title: "İki Bilinmeyenli Sistem: Yok Etme",
      pattern: "rule-first",
      bridge: "Tek denklemde tek bilinmeyeni çözdük — iki denklem, iki bilinmeyen olduğunda ne yapılır?",
      rule: "Yok etme yönteminde bir bilinmeyenin katsayıları eşitlenir (ya da zaten eşitse), denklemler taraf tarafa TOPLANIR ya da ÇIKARILIR ki o bilinmeyen yok olsun.",
      why: [
        "x+y=10 ve x−y=4 denklemlerinde y'nin katsayıları zıt işaretlidir (+1 ve −1).",
        "Taraf tarafa toplanınca y terimleri birbirini götürür, yalnızca x kalır: 2x=14.",
        "x bulunduktan sonra (x=7) ilk denkleme geri koyularak y=3 bulunur.",
      ],
      diagram: SystemEliminationDiagram(),
      diagramCaption: "x+y=10, x−y=4 → taraf tarafa toplanır → 2x=14 → x=7, y=3.",
      badges: ["temel-kural"],
      example: {
        prompt: "x+y=10 ve x−y=4 sisteminde y kaçtır?",
        solutionLines: ["x=7 bulunduktan sonra ilk denkleme yaz: 7+y=10"],
        answer: "y=3.",
      },
      miniConclusion: "Zıt işaretli katsayılar toplanarak, aynı işaretliler çıkarılarak yok edilir. Şimdi denklemleri sözel bir cümleden kurmayı öğrenelim.",
      miniChallenge: {
        question: "2x+y=8 ve x−y=1 sisteminde denklemleri toplarsak hangi bilinmeyen kalır?",
        answer: "Yalnızca x kalır (y'ler birbirini götürür): 3x=9.",
      },
    },
    {
      step: 8,
      title: "Sözel Çeviri Sıralama Tuzağı",
      pattern: "misconception",
      bridge: "Sözel bir cümleyi denkleme çevirirken kelimelerin SIRASI parantezi belirler — bu sıra karıştırılırsa yanlış denklem kurulur.",
      rule: "\"3 katının 5 fazlası\" = 3x+5 (önce katla, sonra ekle). \"5 fazlasının 3 katı\" = 3(x+5) (önce ekle, sonra katla) — Türkçe okunuş sırası çeviriyi belirler.",
      why: [
        "\"3 katı\" önce geldiğinde x önce 3 ile çarpılır, sonra 5 eklenir: 3x+5.",
        "\"5 fazlası\" önce geldiğinde x önce 5 ile toplanır, bu toplam sonra 3 ile çarpılır: 3(x+5).",
        "Parantez, cümledeki işlemlerin SIRASINI korumak için zorunludur; parantezsiz yazmak yanlış ifadeye götürür.",
      ],
      diagram: VerbalTranslationTrapDiagram(),
      diagramCaption: "\"3 katının 5 fazlası\"=3x+5; \"5 fazlasının 3 katı\"=3(x+5) — sıra parantezi belirler.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"5 fazlasının 3 katı da 3 katının 5 fazlası da aynı ifadedir, ikisi de 3x+5'tir.\"",
        whyWrong: "\"5 fazlasının 3 katı\" önce toplama sonra çarpma gerektirir: 3(x+5)=3x+15. Bu, 3x+5'ten farklı bir ifadedir — okunuş sırası parantezin yerini belirler.",
      },
      example: {
        prompt: "\"Bir sayının 2 eksiğinin 4 katı 20'dir\" cümlesinin denklemi nedir?",
        solutionLines: ["Önce eksik (x−2), sonra kat (4·(x−2))"],
        answer: "4(x−2)=20.",
      },
      miniConclusion: "Okunuş sırası işlem sırasını, işlem sırası da parantezi belirler. Son olarak x'i hiç bulmadan istenen ifadeye ulaşan bir KPSS tekniğine bakalım.",
      miniChallenge: {
        question: "\"Bir sayının yarısının 2 eksiği\" ifadesi nasıl yazılır?",
        answer: "x/2 − 2 (önce yarısı alınır, sonra 2 çıkarılır).",
      },
    },
    {
      step: 9,
      title: "Denklemi Ölçekleme",
      pattern: "worked-question",
      bridge: "Son bir KPSS hız tekniğini görelim: 2x+3=11 iken 4x+6'nın değeri x'i bulmadan bulunabilir mi?",
      rule: "KPSS'de çoğu zaman x'in kendisi değil, x'i içeren bir İFADENİN değeri sorulur; denklemin tamamı uygun bir sayıyla çarpılarak/bölünerek istenen ifadeye doğrudan ulaşılabilir.",
      why: [
        "4x+6 ifadesi, 2x+3 ifadesinin tam olarak 2 katıdır.",
        "Bu yüzden denklemin HER İKİ tarafı da 2 ile çarpılırsa sol taraf otomatik olarak 4x+6 olur.",
        "Sağ taraf da aynı şekilde 2 ile çarpılır (11·2=22), x hiç hesaplanmadan sonuca ulaşılır.",
      ],
      diagram: EquationScalingDiagram(),
      diagramCaption: "2x+3=11 → tüm denklem 2 ile çarpılır → 4x+6=22 (x bulunmadan).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "2x+3=11 ise 4x+6 kaçtır?",
        solutionLines: ["Denklemin tamamı 2 ile çarpılır: 2(2x+3)=2·11"],
        answer: "22.",
      },
      miniConclusion: "Birinci Dereceden Denklemler konusunu tamamladın! Eşitliğin korunumundan çözüm sayısı analizine, sözel çeviriden denklemi ölçeklemeye kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "3x−1=8 ise 6x−2 kaçtır?",
        answer: "16 (denklemin tamamı 2 ile çarpılır: 2·8=16).",
      },
    },
  ],
  finalSummary: [
    "ax+b=0 (a≠0) → x=−b/a; eşitlik iki tarafa aynı işlemle korunur.",
    "Çözüm şablonu: paydadan kurtul → parantez aç → x'liler/sabitler ayrılır (işaret değiştirerek) → katsayıya böl.",
    "Toplananlar karşıya işaret değiştirerek geçer; çarpanlar bölünerek geçer.",
    "ax=b: a≠0→tek çözüm, a=0,b≠0→çözümsüz, a=0,b=0→sonsuz çözüm.",
    "İki bilinmeyenli sistemde yok etme: zıt işaretli katsayılar toplanır, aynı işaretliler çıkarılır.",
    "Sözel çeviri Türkçe okunuş sırasını izler: \"3 katının 5 fazlası\"=3x+5 ≠ \"5 fazlasının 3 katı\"=3(x+5).",
    "KPSS'de x bulmadan denklem uygun sayıyla ölçeklenerek istenen ifadeye doğrudan ulaşılabilir.",
  ],
};
