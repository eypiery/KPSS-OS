import {
  CubeNetDiagram,
  CubeNetOrientationTrapDiagram,
  FoldPunchDiagram,
  GeneralStrategyDiagram,
  NatureOfShapeAbilityDiagram,
  OddOneOutDiagram,
  PatternMultiFeatureDiagram,
  RotationDiagram,
  RotationVsReflectionDiagram,
  SingleFeatureTrapDiagram,
} from "../diagrams/sekil-yetenegi-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-27-sekil-yetenegi.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → discovery(2) → misconception(3) →
 * rule-first(4) → misconception(5) → rule-first(6) → rule-first(7) →
 * misconception(8) → worked-question(9) → worked-question(10) — art arda en
 * fazla 2 aynı pattern (6,7 ve 9,10).
 */
export const mat27SekilYetenegiLesson: LessonContent = {
  hero: {
    title: "Şekil Yeteneği",
    oneLiner:
      "Matematik dersinin son konusu — ama sayı değil, GÖRSEL-UZAMSAL muhakeme sorar. Kazanan tek şey değişen özelliği izole edip eleme yapmaktır.",
    importance: "Düşük",
  },
  sections: [
    {
      step: 1,
      title: "Şekil Yeteneğinin Doğası",
      pattern: "rule-first",
      rule: "Şekil yeteneği, şekillerin DÖNÜŞÜM, sıralama ve ilişki kurallarını çözen görsel-uzamsal bir muhakeme grubudur; ezberlenecek bir formülü yoktur. Yöntem, DEĞİŞEN ÖZELLİĞİ izole etmek ve eleme yapmaktır.",
      why: [
        "Diğer matematik konularının aksine burada sayısal bir formül yerine gözlem becerisi test edilir.",
        "Sorular, bir şeklin dönme, yansıma, katlama gibi dönüşümler altında nasıl davrandığını takip etmeyi gerektirir.",
        "KPSS'de sözel bölümle birlikte 'genel yetenek' muhakemesi kapsamında değerlendirilir.",
      ],
      diagram: NatureOfShapeAbilityDiagram(),
      diagramCaption: "Ezberlenecek formül yok; değişen özelliği izole etmek + eleme yapmak esastır.",
      badges: ["temel-kural"],
      example: {
        prompt: "Şekil yeteneği sorularında hazır bir formül aranmalı mıdır?",
        solutionLines: ["Bu soru grubu sayısal formüle değil, gözleme dayanır."],
        answer: "Hayır — değişen özelliği izlemek ve eleme yapmak esastır.",
      },
      miniConclusion: "Bu konu formül değil, gözlem disiplini konusudur. Şimdi bir şekil örüntüsünde birden çok özelliğin nasıl aynı anda değiştiğine bakalım.",
      miniChallenge: {
        question: "Şekil yeteneği soruları hangi beceriyi ölçer?",
        answer: "Görsel-uzamsal muhakeneyi (şekilleri zihinde döndürme, yansıtma, ilişkilendirme).",
      },
    },
    {
      step: 2,
      title: "Şekil Örüntüsü Tamamlama",
      pattern: "discovery",
      bridge: "Bir şekil dizisinde hem şeklin döndüğünü hem renginin değiştiğini fark edersen, dördüncü şekli nasıl tahmin edersin?",
      rule: "Şekil örüntülerinde BİRDEN ÇOK özellik AYNI ANDA değişebilir (dönme, renk/dolgu, eleman sayısı, konum). Her özellik AYRI bir dizi gibi izlenip sonra birleştirilir.",
      why: [
        "Bir örüntüde yalnızca tek bir şeyin değiştiğini varsaymak, çoğu zaman eksik bir gözlemdir.",
        "Dönme açısı kendi başına bir dizi oluşturur (0°,90°,180°...), renk de kendi başına ayrı bir dizi oluşturur.",
        "Bu iki (veya daha fazla) dizi ayrı ayrı takip edilip aynı adımda birleştirildiğinde doğru sonraki şekil ortaya çıkar.",
      ],
      diagram: PatternMultiFeatureDiagram(),
      diagramCaption: "Her adımda hem 90° döner hem rengi değişir — iki özellik ayrı dizi gibi izlenir.",
      example: {
        prompt: "Bir dizide şekil her adımda 90° dönüyor ve bir kenar ekleniyor. Üçüncü şekil 180° dönmüş ve 4 kenarlıysa, ilk şekil kaç kenarlıydı?",
        solutionLines: ["Dönme: 0°,90°,180° (3. adım)", "Kenar: 3. şekilde 4 ise, ilk şekilde 4−2=2 kenar eklenmemiş, yani ilk şekil 2 kenar azdı"],
        answer: "İlk şekil 2 kenar eksikti (yani 2 kenarlıydı, adım başına +1 kenar eklenerek 4'e ulaşıldı).",
      },
      miniConclusion: "Her özellik kendi dizisi gibi ayrı izlenir, sonra birleştirilir. Şimdi yalnızca tek bir özelliği takip etmenin neden riskli olduğuna bakalım.",
      miniChallenge: {
        question: "Bir örüntüde şeklin hem boyutu büyüyor hem rengi koyulaşıyorsa, kaç ayrı dizi izlenmelidir?",
        answer: "İki (boyut dizisi ve renk dizisi ayrı ayrı).",
      },
    },
    {
      step: 3,
      title: "Tek Özellik Tuzağı",
      pattern: "misconception",
      bridge: "Bir örüntüde yalnızca dönme değişimini fark edip renk değişimini gözden kaçırırsan ne olur?",
      rule: "Örüntüde 'EN BARİZ' tek değişimi yakalayıp diğer eş zamanlı değişimleri gözden kaçırmak EN SIK yapılan hatadır; her özellik AYRI kontrol edilmelidir.",
      why: [
        "Göze ilk çarpan değişim (genellikle dönme veya boyut) dikkat çekicidir, ama TEK değişim olduğu anlamına gelmez.",
        "Gözden kaçan ikinci bir özellik (renk, dolgu, eleman sayısı) doğru şıkkı yanlış şıktan ayıran asıl detay olabilir.",
        "Bu yüzden bir özelliği doğruladıktan sonra bile, diğer tüm görsel detaylar tek tek yeniden kontrol edilmelidir.",
      ],
      diagram: SingleFeatureTrapDiagram(),
      diagramCaption: "Yalnız dönmeyi görmek yetersizdir; her özellik ayrı bir dizi gibi kontrol edilmelidir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Şekiller her adımda döndüğüne göre, cevap yalnızca doğru açıya döndürülmüş şık olmalı.\"",
        whyWrong: "Dönme tek değişen özellik olmayabilir; renk, dolgu veya eleman sayısı da aynı anda değişmiş olabilir. Yalnızca dönme açısına bakıp diğer detayları kontrol etmemek, çeldiricilerle dolu bir şıkkı seçmeye yol açar.",
      },
      example: {
        prompt: "Dört şıkta da doğru açıya döndürülmüş bir şekil varsa, doğru şık nasıl belirlenir?",
        solutionLines: ["Dönme aynıysa ayırt edici özellik başka bir detaydır."],
        answer: "Renk, dolgu veya eleman sayısı gibi diğer özellikler kontrol edilerek.",
      },
      miniConclusion: "Her özellik ayrı ayrı doğrulanmalıdır. Şimdi döndürme sorularında yön karışıklığını önleyen tekniğe bakalım.",
      miniChallenge: {
        question: "Bir örüntüde yalnızca bir özelliği kontrol etmek neden risklidir?",
        answer: "Çünkü birden fazla özellik aynı anda değişmiş olabilir.",
      },
    },
    {
      step: 4,
      title: "Döndürme",
      pattern: "rule-first",
      bridge: "Bir şekil 90° döndürüldüğünde, bu dönüşü doğru okumanın en güvenilir yolu nedir?",
      rule: "Döndürme (rotasyon) sorularında bir REFERANS ELEMAN (nokta, ok, işaret) seçilip bu eleman adım adım TAKİP EDİLİR; şeklin kendisi aynı yönlü kalır, yalnızca konumu döner.",
      why: [
        "Bir şeklin tamamını karşılaştırmak yerine, üzerindeki tek bir işaretli noktayı takip etmek dönüş açısını netleştirir.",
        "Bu referans nokta, döndürülmüş her hâlde aynı köşede/kenarda kalır; yalnızca konumu (açısı) değişir.",
        "Döndürmede şeklin 'el yönü' (saat yönü mantığı) korunur — şekil kendi içinde ters çevrilmez, yalnızca çevrilir.",
      ],
      diagram: RotationDiagram(),
      diagramCaption: "İşaretli köşe (nokta) 0°→90°→180° takip edilir; şeklin kendisi ters çevrilmez.",
      badges: ["temel-kural"],
      example: {
        prompt: "Üzerinde bir ok işareti olan bir şekil saat yönünde 90° döndürülüyor. Ok başlangıçta yukarı bakıyorsa, döndürülmüş hâlde nereyi gösterir?",
        solutionLines: ["Saat yönünde 90° dönüş, yukarıyı sağa çevirir."],
        answer: "Sağı gösterir.",
      },
      miniConclusion: "Referans eleman takip edilerek döndürme netleştirilir. Şimdi döndürme ile yansımanın (simetrinin) neden karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Döndürme sorularında yön karışıklığını önlemenin yolu nedir?",
        answer: "Bir referans eleman (ok/işaret) seçip onu adım adım takip etmek.",
      },
    },
    {
      step: 5,
      title: "Döndürme vs Yansıma Karışıklığı",
      pattern: "misconception",
      bridge: "Döndürülmüş bir şekil ile aynadaki (yansıtılmış) hâli aynı şey midir?",
      rule: "Döndürmede (rotasyon) şekil AYNI YÖNLÜ çevrilir (el yönü korunur); yansımada (simetri) ise AYNA GÖRÜNTÜSÜ (TERS, el yönü değişmiş) oluşur. Bu ikisi FARKLI dönüşümlerdir.",
      why: [
        "Döndürme, şekli bir eksende değil bir NOKTA etrafında çevirir; iç yapısı (el yönü) hiç bozulmaz.",
        "Yansıma ise şekli bir EKSENDE ters çevirir; bu, elin aynadaki görüntüsü gibi 'tersine dönmüş' bir kopya oluşturur.",
        "Bir şekli döndürerek asla onun ayna görüntüsünü elde edemezsin — bu iki işlem geometrik olarak farklı sonuçlar üretir.",
      ],
      diagram: RotationVsReflectionDiagram(),
      diagramCaption: "Döndürülmüş şekil aynı el yönünü korur; yansıtılmış şekil ters (ayna) görüntüdür.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir şekli yeterince döndürürsem, sonunda onun ayna görüntüsünü (yansımasını) elde ederim.\"",
        whyWrong: "Döndürme, şeklin el yönünü asla değiştirmez — ne kadar döndürülürse döndürülsün. Ayna görüntüsü yalnızca bir YANSIMA (simetri) işlemiyle elde edilir; bu, döndürmeden tamamen farklı bir dönüşümdür.",
      },
      example: {
        prompt: "Üzerinde bir harf bulunan bir kart 180° döndürülüyor ile yansıtılıyor arasındaki temel fark nedir?",
        solutionLines: ["Döndürmede harf baş aşağı ama aynı el yönünde olur", "Yansımada harf ayna görüntüsü (tersine çevrilmiş) olur"],
        answer: "Döndürme aynı yönlü çevirir, yansıma ters (ayna) görüntü oluşturur.",
      },
      miniConclusion: "Döndürme yön korur, yansıma tersine çevirir — ikisi farklı işlemdir. Şimdi bir kağıdın katlanıp delinmesi sorusuna bakalım.",
      miniChallenge: {
        question: "Bir şekli döndürerek onun ayna görüntüsünü elde edebilir misin?",
        answer: "Hayır — döndürme el yönünü değiştirmez, yalnızca yansıma değiştirir.",
      },
    },
    {
      step: 6,
      title: "Katlama ve Delme",
      pattern: "rule-first",
      bridge: "Bir kağıt katlanıp delindikten sonra tekrar açılırsa, delikler nasıl bir düzende ortaya çıkar?",
      rule: "Katlama-delme sorularında kat GERİYE AÇILIR ve her katlama EKSENİNDE delikler SİMETRİK olarak yansıtılır — her katlama ekseni delik sayısını ikiye katlar.",
      why: [
        "Katlanmış hâldeki bir delik, kağıt tekrar açıldığında katlama ekseninin İKİ tarafında da (ayna görüntüsü gibi) belirir.",
        "Birden fazla katlama yapıldıysa, her kat kendi ekseninde bu simetrik yansımayı tekrarlar.",
        "Bu yüzden n kez katlanmış bir kağıttaki tek bir delik, açıldığında 2ⁿ deliğe dönüşebilir.",
      ],
      diagram: FoldPunchDiagram(),
      diagramCaption: "Katlı kağıttaki delik, açılınca katlama ekseninde simetrik olarak yansır.",
      example: {
        prompt: "Bir kağıt tam ortadan ikiye katlanıp bir kez deliniyor. Açıldığında kaç delik oluşur?",
        solutionLines: ["Tek katlama, deliği ekseninde bir kez yansıtır."],
        answer: "2 delik (katlama ekseninde simetrik).",
      },
      miniConclusion: "Kat açıldığında delikler katlama ekseninde simetrik çoğalır. Şimdi konunun en görsel-uzamsal tipine, küp açılımına geçelim.",
      miniChallenge: {
        question: "Bir kağıt iki kez katlanıp bir kez delinirse, açıldığında en fazla kaç delik oluşabilir?",
        answer: "4 delik (her katlama deliği ikiye katlar: 2×2).",
      },
    },
    {
      step: 7,
      title: "Küp Açılımı: Komşu ve Karşılıklı Yüzler",
      pattern: "rule-first",
      bridge: "Bir küpün açılmış (net) hâlinde, hangi iki yüzün kapalı küpte karşı karşıya geleceği nasıl anlaşılır?",
      rule: "Açık şekilde (net) KARŞILIKLI yüzler ARALARINDA BİR YÜZ olacak biçimde durur (bir yüz arayla). BİTİŞİK (komşu) yüzler kapalı küpte ORTAK KENAR paylaşır; karşılıklı yüzler ASLA komşu olmaz.",
      why: [
        "Bir küp net'inde düz bir sırada yan yana duran (bitişik) yüzler, katlandığında birbirine komşu (ortak kenarlı) kalır.",
        "Karşılıklı yüzler ise net üzerinde aralarında tam bir yüz bırakacak şekilde konumlanır — bu boşluk, katlama sırasında iki yüzü birbirinin tam karşısına taşır.",
        "Bu yüzden karşılıklı ve komşu yüzler net üzerindeki KONUMLARINA bakılarak, katlamayı zihinde canlandırmadan bile belirlenebilir.",
      ],
      diagram: CubeNetDiagram(),
      diagramCaption: "1 ve 6 arasında (2 üzerinden) bir yüz arayla duruyor → kapalı küpte karşılıklıdır.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir küp net'inde 3 numaralı yüzle 4 numaralı yüz yan yana (bitişik) duruyorsa, kapalı küpte bu iki yüz nasıl bir ilişkidedir?",
        solutionLines: ["Bitişik yüzler net üzerinde doğrudan komşudur."],
        answer: "Komşudur (ortak kenar paylaşırlar), karşılıklı değildir.",
      },
      miniConclusion: "Karşılıklı yüzler bir yüz arayla durur, bitişik yüzler komşudur. Şimdi bu kuralın gözden kaçan bir ek boyutuna, desenin yönüne bakalım.",
      miniChallenge: {
        question: "Küp net'inde bir yüz arayla duran iki yüz, kapalı küpte nasıl bir ilişkidedir?",
        answer: "Karşılıklıdır (birbirine bakan yüzlerdir).",
      },
    },
    {
      step: 8,
      title: "Küp Açılımında Desen Yönü Tuzağı",
      pattern: "misconception",
      bridge: "Doğru yüzlerin komşu olduğunu doğruladın — bu, şıkkın kesinlikle doğru olduğu anlamına mı gelir?",
      rule: "Küp açılımı sorularında yalnızca HANGİ yüzlerin komşu/karşılıklı olduğu değil, her yüzdeki DESENİN YÖNÜ (dönük olup olmadığı) da kontrol edilmelidir; doğru yüzde YANLIŞ yönlü desen klasik bir çeldiricidir.",
      why: [
        "İki yüzün doğru şekilde komşu veya karşılıklı olması, o yüzlerdeki desenlerin doğru YÖNDE olduğu anlamına gelmez.",
        "Bir küp katlanırken her yüz kendi ekseninde döner; bu dönüş, üzerindeki deseni de belirli bir yöne çevirir.",
        "Sınav hazırlayıcıları, doğru yüz konumunu koruyup deseni yanlış yöne çevirerek ince bir çeldirici yaratabilir.",
      ],
      diagram: CubeNetOrientationTrapDiagram(),
      diagramCaption: "Doğru yüz konumu yeterli değildir; desenin yönü de ayrıca kontrol edilmelidir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Şıktaki küpte doğru yüzler komşu duruyor, bu yüzden bu şık kesinlikle doğrudur.\"",
        whyWrong: "Yüzlerin konumu doğru olsa da, üzerlerindeki desenin YÖNÜ yanlış olabilir. Küp açılımı sorularında hem 'hangi yüzler nerede' hem 'her yüzdeki desen nasıl dönük' ayrı ayrı kontrol edilmelidir.",
      },
      example: {
        prompt: "Bir şıkta yüzler doğru konumda ama bir yüzdeki ok işareti ters yönü gösteriyorsa, bu şık doğru mudur?",
        solutionLines: ["Yüz konumu doğru olsa da desen yönü yanlıştır."],
        answer: "Hayır, yanlıştır (desen yönü uyuşmuyor).",
      },
      miniConclusion: "Yüz konumu ve desen yönü ayrı ayrı doğrulanmalıdır. Son olarak gruptan farklı olanı bulma ve genel stratejiye bakalım.",
      miniChallenge: {
        question: "Küp açılımı sorularında yüz konumu doğru olması tek başına yeterli midir?",
        answer: "Hayır, desenin yönü de ayrıca kontrol edilmelidir.",
      },
    },
    {
      step: 9,
      title: "Gruptan Farklı Olanı Bulma",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: dört şekilden üçü birbirinin döndürülmüş hâliyken, dördüncüsü neden farklı olabilir?",
      rule: "Parça birleştirme ve 'gruptan farklı olanı bulma' sorularında parçaların genellikle DÖNDÜRÜLEBİLECEĞİ (ama YANSITILAMAYACAĞI) kısıtı geçerlidir; bu kısıt okunmadan yapılan eşleştirme yanlış çıkabilir.",
      why: [
        "Üç şekil birbirinin döndürülmüş hâli olabilirken, dördüncüsü aslında bir YANSIMA (ayna görüntüsü) olabilir — bu da onu 'farklı' yapan şeydir.",
        "Döndürme ile yansımanın el yönünü koruyup korumadığı ayrımı (bkz. bölüm 5), burada doğrudan devreye girer.",
        "Sorunun 'parçalar döndürülebilir mi yansıtılabilir mi' kısıtını netleştirmesi, doğru eşleştirmenin ön koşuludur.",
      ],
      diagram: OddOneOutDiagram(),
      diagramCaption: "İlk üç şekil döndürülmüş (aynı el yönü), dördüncüsü yansıtılmış (ters el yönü) — farklı olan odur.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Dört şekilden üçü saat yönünde farklı açılarla döndürülmüş, dördüncüsü ise ayna görüntüsüyse, gruptan farklı olan hangisidir?",
        solutionLines: ["Döndürme el yönünü korur, yansıma korumaz."],
        answer: "Dördüncü şekil (yansıtılmış olan) gruptan farklıdır.",
      },
      miniConclusion: "Döndürme-yansıma ayrımı, gruptan farklı olanı bulmanın anahtarıdır. Son olarak tüm soru tiplerini kapsayan genel stratejiye bakalım.",
      miniChallenge: {
        question: "Parça birleştirme sorularında parçalar genellikle yansıtılabilir mi?",
        answer: "Hayır, genellikle yalnızca döndürülebilirler (kısıt soruda belirtilir).",
      },
    },
    {
      step: 10,
      title: "Genel Strateji",
      pattern: "worked-question",
      bridge: "Altı farklı soru tipini (örüntü, döndürme, yansıma, katlama, küp açılımı, parça birleştirme) tek bir yöntemle bağlayan ortak iskelet nedir?",
      rule: "Genel strateji üç adımdır: (1) bir REFERANS NOKTA seç (işaretli köşe, ok, belirgin yüz), (2) bu referansı ADIM ADIM takip et, (3) EMİN OLUNAN bir özellikten hareketle çelişen şıkları ELE.",
      why: [
        "Bir referans noktası seçmek, karmaşık bir dönüşümü tek bir basit gözleme indirger.",
        "Bu referansı adım adım takip etmek, dönme/yansıma/katlama gibi işlemlerin sonucunu güvenilir şekilde öngörmeyi sağlar.",
        "Emin olunan bir özellikten (örneğin doğru renk) başlayarak diğer şıkları elemek, tüm detayları aynı anda değerlendirmeye çalışmaktan daha hızlı ve güvenlidir.",
      ],
      diagram: GeneralStrategyDiagram(),
      diagramCaption: "Referans seç → adım adım takip et → emin olandan ele — tüm 6 soru tipinde aynı iskelet.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Karmaşık bir döndürme sorusunda dört şık da benzer görünüyorsa, ilk kontrol edilecek şey ne olmalıdır?",
        solutionLines: ["Şeklin üzerindeki tek bir referans elemanın (işaretli köşe/ok) yeni konumu."],
        answer: "Referans elemanın döndürme sonrası doğru konumda olup olmadığı.",
      },
      miniConclusion: "Şekil Yeteneği konusunu tamamladın — Matematik dersinin son konusu! Örüntü tamamlamadan döndürme ve yansımaya, katlamadan küp açılımına ve genel stratejiye kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Şekil yeteneği sorularında genel strateji üç adımdan hangisiyle başlar?",
        answer: "Bir referans nokta/eleman seçmekle.",
      },
    },
  ],
  finalSummary: [
    "Şekil yeteneği formül değil, görsel-uzamsal gözlem ve eleme konusudur.",
    "Örüntülerde birden çok özellik (dönme, renk, eleman sayısı) aynı anda değişebilir; her biri ayrı izlenir.",
    "Döndürme referans eleman takibiyle çözülür; şeklin el yönü korunur.",
    "Yansıma (simetri) ayna görüntüsü oluşturur — el yönünü DEĞİŞTİRİR, döndürmeden farklıdır.",
    "Katlanmış kağıttaki delik, açılınca katlama ekseninde simetrik olarak çoğalır.",
    "Küp açılımında karşılıklı yüzler bir yüz arayla durur, bitişik yüzler komşudur (ortak kenarlı).",
    "Küp açılımında yüz konumu kadar desenin yönü de kontrol edilmelidir.",
    "Parça birleştirme sorularında parçalar genellikle döndürülebilir ama yansıtılamaz.",
    "Genel strateji: referans seç → adım adım takip et → emin olandan ele.",
  ],
};
