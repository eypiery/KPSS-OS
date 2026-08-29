import {
  AkarsularDiscoveryDiagram,
  AkarsuSekilleriMapDiagram,
  BuzulSekilleriMapDiagram,
  DaglarMapDiagram,
  DeltaVsIcOvaTrapDiagram,
  DisKuvvetlerOverviewMapDiagram,
  DisKuvvetlerTuruDiagram,
  ErozyonNedenOnlemDiagram,
  FinalYerSekilleriWorkedMapDiagram,
  KarstDiscoveryDiagram,
  KarstVsVolkanikTrapDiagram,
  PeribacalariMapDiagram,
  RuzgarSekilleriMapDiagram,
  YukseltiPlatoMapDiagram,
} from "../diagrams/cog-03-dis-kuvvetler-yer-sekilleri-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-03-dis-kuvvetler-yer-sekilleri.md'den elle türetildi (bilgi kaybı yok),
 * Atlas Teaching System V2'ye göre genişletildi (bkz.
 * docs/architecture/atlas-teaching-system.md §10) — akarsu şekilleri
 * (aşındırma/biriktirme), rüzgâr şekilleri, buzul şekilleri ve peribacaları
 * artık kendi harita bölümlerine sahip; önceden yalnızca kavramsal/haritasız
 * kalıyorlardı.
 *
 * Premium Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: dağlar,
 * ovalar, platolar, karstik/rüzgâr/buzul şekilleri ve peribacaları doğrudan
 * harita üzerinde gösterilir.
 * Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * rule-first(4) → misconception(5) → rule-first(6) → discovery(7) →
 * rule-first(8) → discovery(9) → rule-first(10) → misconception(11) →
 * discovery(12) → worked-question(13) — art arda en fazla 2 aynı pattern.
 */
export const cog03DisKuvvetlerYerSekilleriLesson: LessonContent = {
  hero: {
    title: "Dış Kuvvetler ve Türkiye'nin Yer Şekilleri",
    oneLiner: "Haritaya bak: dağlar kıyıya paralel, platolar içeride, karst Toroslar'da — her şekil bir dış kuvvetin izidir.",
    importance: "Yüksek",
  },
  overviewDiagram: DisKuvvetlerOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Dış Kuvvetlerin Beş Türü",
      pattern: "rule-first",
      rule: "DIŞ KUVVETLER'in kaynağı güneş enerjisi/atmosferdir ve genellikle YIKICIDIR: akarsu, rüzgâr, buzul, dalga, karstik süreçler (yer altı suyu).",
      why: [
        "Beşi de var olan yer şekillerini aşındırır ve biriktirir.",
        "İç kuvvetlerin tam tersi bir role sahiptirler.",
      ],
      diagram: DisKuvvetlerTuruDiagram(),
      diagramCaption: "Akarsu, rüzgâr, buzul, dalga, karst — beşi de yıkıcı.",
      badges: ["temel-kural"],
      example: {
        prompt: "Dış kuvvetlerin enerji kaynağı nedir?",
        solutionLines: ["Bu kaynak yerin dışındadır."],
        answer: "Güneş enerjisi/atmosfer.",
      },
      miniConclusion: "Dış kuvvetler yıkıcıdır. Şimdi bunların en etkilisine bakalım.",
      miniChallenge: {
        question: "Dış kuvvetlerin genel etkisi nedir?",
        answer: "Yıkıcıdır; aşındırır ve biriktirir.",
      },
    },
    {
      step: 2,
      title: "Keşif: Türkiye'de En Etkili Dış Kuvvet Hangisi?",
      pattern: "discovery",
      bridge: "Türkiye'nin her yerinde, her iklimde çalışan bir dış kuvvet var mı?",
      rule: "AKARSULAR Türkiye'nin en etkili ve en yaygın dış kuvvetidir; VADİ, DELTA, birikinti ovası ve MENDERES oluştururlar.",
      why: [
        "Akarsular hemen her bölgede sürekli aşındırma yapar.",
        "Rüzgâr yalnızca kurak, bitki örtüsü zayıf yerlerde etkilidir.",
      ],
      diagram: AkarsularDiscoveryDiagram(),
      diagramCaption: "Akarsu → en etkili dış kuvvet → vadi, delta, menderes.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'de en etkili dış kuvvet hangisidir?",
        solutionLines: ["Bu kuvvet hemen her bölgede etkilidir."],
        answer: "Akarsular.",
      },
      miniConclusion: "Akarsu en etkili dış kuvvettir. Peki bu etkiyi her yerde aynı mı gösterir? Haritada görelim.",
      miniChallenge: {
        question: "Akarsuların oluşturduğu şekillerden ikisini say.",
        answer: "Vadi ve delta (menderes, birikinti ovası da doğru).",
      },
    },
    {
      step: 3,
      title: "Akarsu Şekilleri: Aşındırma ve Biriktirme",
      pattern: "rule-first",
      bridge: "Haritada aynı akarsu sürecinin iki farklı ucuna bak: biri dağlık, biri kıyıda.",
      rule: "AKARSU dağlık/eğimli yukarı çığırda AŞINDIRIR (dar-derin kanyon vadisi); düz, kıyıya yakın aşağı çığırda BİRİKTİRİR (delta ovası).",
      why: [
        "Yukarı çığırda akış hızlı ve taşıma gücü yüksektir → aşındırma baskındır.",
        "Aşağı çığırda akış yavaşlar, taşınan malzeme birikir → biriktirme baskındır.",
      ],
      diagram: AkarsuSekilleriMapDiagram(),
      diagramCaption: "Köprülü Kanyon (aşındırma, Toroslar) — Çukurova (biriktirme, kıyı).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Bir akarsuyun dağlık kesiminde hangi süreç, kıyıya yakın kesiminde hangi süreç baskındır?",
        solutionLines: ["Eğim ve akış hızı ikisi arasındaki farkı belirler."],
        answer: "Dağlık kesimde aşındırma, kıyıya yakın kesimde biriktirme.",
      },
      miniConclusion: "Aynı akarsu, iki farklı yerde iki farklı iz bırakır. Şimdi Türkiye'nin dağlarına bakalım.",
      miniChallenge: {
        question: "Köprülü Kanyon hangi sürecin sonucudur?",
        answer: "Akarsu aşındırması.",
      },
    },
    {
      step: 4,
      title: "Türkiye'nin Dağları",
      pattern: "rule-first",
      bridge: "Haritada kıyı boyunca uzanan iki dağ sırasına bak.",
      rule: "Dağlar Türkiye'de KIYIYA PARALEL uzanır: Karadeniz kıyısı boyunca KUZEY ANADOLU DAĞLARI, Akdeniz kıyısı boyunca TOROS DAĞLARI; en yüksek nokta AĞRI DAĞI'dır (5137 m).",
      why: [
        "Kıyıya paralel dağlar nemin iç kesime girmesini engeller.",
        "Ağrı Dağı volkanik kökenli olsa da ülkenin en yüksek noktasıdır.",
      ],
      diagram: DaglarMapDiagram(),
      diagramCaption: "Kuzey Anadolu (Karadeniz), Toroslar (Akdeniz), Ağrı 5137 m.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin en yüksek noktası hangi dağdır ve yüksekliği kaçtır?",
        solutionLines: ["Bu dağ volkanik kökenlidir."],
        answer: "Ağrı Dağı, 5137 metre.",
      },
      miniConclusion: "Dağlar kıyıya paralel uzanır. Şimdi kıyı ovaları ile iç ovaları ayıralım.",
      miniChallenge: {
        question: "Toros Dağları hangi kıyı boyunca uzanır?",
        answer: "Akdeniz kıyısı boyunca.",
      },
    },
    {
      step: 5,
      title: "Delta Ovası vs İç Ova",
      pattern: "misconception",
      bridge: "İkisi de düz — konumları da aynı mı?",
      rule: "DELTA OVALARI (Çukurova, Bafra, Çarşamba) akarsuların denize döküldüğü KIYIDA; İÇ OVALAR (Konya) ise kıyıdan uzak KARADA oluşur.",
      why: [
        "Delta ovası akarsu taşıdığı malzemeyi denize dökerken biriktirir.",
        "İç ova çevresi dağlarla kapalı bir düzlüktür.",
      ],
      diagram: DeltaVsIcOvaTrapDiagram(),
      diagramCaption: "Delta ovası (kıyı) vs iç ova (kara içi).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Konya Ovası bir delta ovasıdır çünkü Çukurova gibi geniş ve düzdür.\"",
        whyWrong: "Konya Ovası bir İÇ OVADIR; kıyıdan uzakta, kara içinde yer alır. DELTA OVALARI (Çukurova, Bafra, Çarşamba) ise akarsuların denize döküldüğü kıyı kesiminde oluşur. Düzlük olmaları ikisini aynı tür yapmaz.",
      },
      example: {
        prompt: "Çukurova hangi tür ovadır?",
        solutionLines: ["Bu ova bir akarsu ağzında oluşmuştur."],
        answer: "Delta ovası (kıyı ovası).",
      },
      miniConclusion: "Delta kıyıda, iç ova karada. Şimdi platolara ve yükseltinin değişimine bakalım.",
      miniChallenge: {
        question: "Konya Ovası hangi tür ovadır?",
        answer: "İç ova.",
      },
    },
    {
      step: 6,
      title: "Platolar ve Yükselti",
      pattern: "rule-first",
      bridge: "Haritada renk batıdan doğuya nasıl koyulaşıyor?",
      rule: "PLATOLAR, akarsularla yarılmış geniş düzlüklerdir (İç Anadolu, Doğu Anadolu'da yaygın); Türkiye'nin YÜKSELTİSİ BATIDAN DOĞUYA doğru ARTAR.",
      why: [
        "Doğuya gidildikçe kütleler ve platolar yükselir.",
        "Bu yüzden Doğu Anadolu ortalama yükseltisi en fazla bölgedir.",
      ],
      diagram: YukseltiPlatoMapDiagram(),
      diagramCaption: "Yükselti batıdan doğuya artar; platolar İç/Doğu Anadolu'da.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin yükseltisi hangi yönde artar?",
        solutionLines: ["Yön batı-doğu ekseninde tektir, ters kurulmamalı."],
        answer: "Batıdan doğuya doğru artar.",
      },
      miniConclusion: "Yükselti doğuya doğru artar. Şimdi Toroslar'daki karstik şekillere bakalım.",
      miniChallenge: {
        question: "Platolar Türkiye'nin hangi bölgelerinde yaygındır?",
        answer: "İç Anadolu ve Doğu Anadolu'da.",
      },
    },
    {
      step: 7,
      title: "Keşif: Toroslar'da Neden Mağaralar Var?",
      pattern: "discovery",
      bridge: "Haritada Toroslar bölgesine bak — burada hangi kayaç türü baskın?",
      rule: "KALKER (kireçtaşı) alanlarında yer altı suyu kayacı ERİTİR; bu KARSTİK süreç MAĞARA, OBRUK, DOLİN ve POLYE oluşturur (özellikle Akdeniz-Toroslar).",
      why: [
        "Karstik şekiller yalnızca kalker alanlarında görülür.",
        "Başka kayaç türünde bu şekiller oluşmaz.",
      ],
      diagram: KarstDiscoveryDiagram(),
      diagramCaption: "Toroslar (kalker) → yer altı suyu erimesi → mağara/obruk/dolin/polye.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Karstik şekiller hangi kayaç türünün bulunduğu alanlarda oluşur?",
        solutionLines: ["Bu kayaç yer altı suyuyla erir."],
        answer: "Kalker (kireçtaşı).",
      },
      miniConclusion: "Karstik şekiller kalkerde oluşur. Şimdi Türkiye'nin en kurak iç kesimine, rüzgârın etkili olduğu yere bakalım.",
      miniChallenge: {
        question: "Karstik süreç hangi bölgede en belirgindir?",
        answer: "Akdeniz-Toroslar bölgesinde.",
      },
    },
    {
      step: 8,
      title: "Rüzgâr Şekilleri: Kurak İç Kesimin İzi",
      pattern: "rule-first",
      bridge: "Toroslar'da yer altı suyu etkiliydi — peki Türkiye'nin en kurak, bitki örtüsü en zayıf kesiminde hangi kuvvet devreye girer?",
      rule: "RÜZGÂR yalnızca KURAK, bitki örtüsü ZAYIF alanlarda etkilidir; aşındırma ve biriktirme (KUMUL) şekilleri oluşturur — İç Anadolu'nun en kurak kesimi (Konya-Karapınar) Türkiye'nin en bilinen örneğidir.",
      why: [
        "Bitki örtüsü zayıf/yok olan toprak rüzgârın önünde korumasız kalır.",
        "Nem az olduğu için toprak taneleri gevşek, kolay taşınır.",
      ],
      diagram: RuzgarSekilleriMapDiagram(),
      diagramCaption: "Karapınar (Konya) — Türkiye'nin en bilinen rüzgâr erozyonu/kumul sahası.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Rüzgârın en etkili olduğu yerlerin ortak özelliği nedir?",
        solutionLines: ["Bu özellik toprağı rüzgâra karşı savunmasız bırakır."],
        answer: "Kurak iklim ve zayıf/yok bitki örtüsü.",
      },
      miniConclusion: "Rüzgâr yalnızca kurak, çıplak alanlarda iz bırakır. Şimdi çok daha yüksek ve soğuk bir yere, buzullara bakalım.",
      miniChallenge: {
        question: "Karapınar hangi bölgede yer alır ve neden rüzgâr burada etkilidir?",
        answer: "İç Anadolu'da; kurak iklim ve zayıf bitki örtüsü nedeniyle.",
      },
    },
    {
      step: 9,
      title: "Keşif: Buzul Şekilleri Neden Yalnızca En Yüksek Zirvelerde?",
      pattern: "discovery",
      bridge: "Rüzgâr kurak ovada etkiliydi — peki Türkiye'nin en soğuk, en yüksek noktalarında hangi kuvvet iz bırakır?",
      rule: "BUZUL yalnızca kar sınırının üzerindeki EN YÜKSEK zirvelerde (Kaçkar Dağları, 3932 m) etkilidir; erimesiyle SİRK GÖLÜ gibi buzul şekilleri bırakır.",
      why: [
        "Buzul oluşumu için sürekli kar/buz birikimi gerekir — bu yalnızca çok yüksek/soğuk zirvelerde mümkündür.",
        "Kaçkar Dağları Türkiye'de güncel buzullaşmanın görüldüğü ender yerlerden biridir.",
      ],
      diagram: BuzulSekilleriMapDiagram(),
      diagramCaption: "Kaçkar Dağları (3932 m) — sirk gölü, Türkiye'nin en net buzul-şekli örneği.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Buzul şekilleri Türkiye'de en çok hangi tür yerlerde görülür?",
        solutionLines: ["Bu yerler kar sınırının üzerindedir."],
        answer: "En yüksek zirveler (örn. Kaçkar Dağları).",
      },
      miniConclusion: "Buzul yalnızca en yüksek zirvelerde iz bırakır. Şimdi erozyonun nedenlerine ve önlemlerine bakalım.",
      miniChallenge: {
        question: "Sirk gölü hangi kuvvetin sonucudur?",
        answer: "Buzul (dış kuvvet).",
      },
    },
    {
      step: 10,
      title: "Erozyon: Nedenler ve Önlemler",
      pattern: "rule-first",
      bridge: "Eğimli ve bitki örtüsü zayıf bir yamaçta toprak ne olur?",
      rule: "EROZYON (toprak aşınması) Türkiye'nin ciddi bir çevre sorunudur; NEDENLERİ eğim, aşırı otlatma, yanlış tarım ve bitki tahribidir; ÖNLEMLERİ ağaçlandırma, teraslama ve nöbetleşe ekimdir.",
      why: [
        "Bitki örtüsü toprağı köklerle tutarak erozyonu azaltır.",
        "Eğimli arazide su akışı toprağı daha hızlı taşır.",
      ],
      diagram: ErozyonNedenOnlemDiagram(),
      diagramCaption: "Erozyon nedenleri (eğim, otlatma, tarım) ve önlemleri (ağaçlandırma, teras).",
      badges: ["temel-kural"],
      example: {
        prompt: "Erozyona karşı alınabilecek önlemlerden ikisini say.",
        solutionLines: ["Bu önlemler toprağı yerinde tutmayı hedefler."],
        answer: "Ağaçlandırma ve teraslama (nöbetleşe ekim de doğru).",
      },
      miniConclusion: "Erozyon nedenleri ve önlemleri farklı kategorilerdir. Şimdi karstik ve volkanik şekilleri ayıralım.",
      miniChallenge: {
        question: "Erozyonu artıran insan kaynaklı bir neden söyle.",
        answer: "Aşırı otlatma (yanlış tarım, bitki tahribi de doğru).",
      },
    },
    {
      step: 11,
      title: "Karstik Şekil vs Volkanik Şekil",
      pattern: "misconception",
      bridge: "İkisi de yer altından kaynaklanıyor gibi düşünülür — aynı kökenli mi?",
      rule: "KARSTİK ŞEKİLLER (mağara, obruk) kalkerin yer altı suyuyla ERİMESİYLE (dış kuvvet) oluşurken, VOLKANİK ŞEKİLLER (Ağrı, Erciyes) magmanın yüzeye çıkmasıyla (iç kuvvet) oluşur.",
      why: [
        "Karstik sürecin kaynağı su, volkanizmanın kaynağı magmadır.",
        "Biri dış kuvvet, diğeri iç kuvvet kategorisindedir.",
      ],
      diagram: KarstVsVolkanikTrapDiagram(),
      diagramCaption: "Karstik (dış kuvvet, erime) vs volkanik (iç kuvvet, magma).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Mağaralar ve volkanik dağlar aynı kökenden, yer altı hareketlerinden oluşur.\"",
        whyWrong: "Mağaralar (karstik şekil) yer altı SUYUNUN kalkeri eritmesiyle oluşan bir DIŞ KUVVET sonucudur. Volkanik dağlar ise MAGMANIN yüzeye çıkmasıyla oluşan bir İÇ KUVVET sonucudur. Kaynakları ve kategorileri tamamen farklıdır.",
      },
      example: {
        prompt: "Obruk hangi kuvvetin sonucudur?",
        solutionLines: ["Bu kuvvetin kaynağı yer altı suyudur."],
        answer: "Dış kuvvet (karstik süreç).",
      },
      miniConclusion: "Karstik dış kuvvet, volkanik iç kuvvet kökenlidir. Peki ikisi AYNI yerde bir araya gelebilir mi?",
      miniChallenge: {
        question: "Ağrı Dağı hangi kuvvetin sonucudur?",
        answer: "İç kuvvet (volkanizma).",
      },
    },
    {
      step: 12,
      title: "Keşif: Aynı Yerde Hem İç Hem Dış Kuvvet — Peribacaları",
      pattern: "discovery",
      bridge: "Volkanik ve karstik şekillerin farklı kuvvetlerden geldiğini gördük — ikisi aynı yerde birleşebilir mi?",
      rule: "KAPADOKYA'da (Ürgüp-Göreme) PERİBACALARI, önce volkanik püskürmenin bıraktığı yumuşak TÜF tabakasının, sonra su/rüzgâr AŞINDIRMASIYLA farklı sertlikte oyulmasıyla oluşur — İÇ KUVVET (volkanizma) + DIŞ KUVVET (aşındırma) BİRLİKTE.",
      why: [
        "Tüf tabakası yumuşak olduğu için aşındırmaya karşı zayıftır.",
        "Üstteki daha sert kayaç parçaları şapka gibi kalarak peribacası şeklini korur.",
      ],
      diagram: PeribacalariMapDiagram(),
      diagramCaption: "Kapadokya — volkanik tüf (iç kuvvet) + aşındırma (dış kuvvet) bir arada.",
      badges: ["kpss-sik", "ezber-mantik"],
      example: {
        prompt: "Peribacalarının oluşumunda hangi iki kuvvet birlikte rol oynar?",
        solutionLines: ["Biri kayacı oluşturur, diğeri onu şekillendirir."],
        answer: "İç kuvvet (volkanizma, tüf oluşumu) + dış kuvvet (aşındırma).",
      },
      miniConclusion: "Peribacaları iç ve dış kuvvetin birlikte imzasıdır. Şimdi tüm yer şekillerini haritada birlikte test edelim.",
      miniChallenge: {
        question: "Peribacalarını oluşturan yumuşak kayaç türü nedir?",
        answer: "Volkanik tüf.",
      },
    },
    {
      step: 13,
      title: "Genel Yer Şekilleri Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki dağ, ova, plato, karstik bölge ve peribacalarını eşleştirebilir misin?",
      rule: "Türkiye'nin yer şekilleri BİRLİKTE okunur: kıyıya paralel dağlar (Kuzey Anadolu, Toroslar), kıyıda delta ovaları, içeride platolar, Toroslar'da karstik şekiller, Kapadokya'da iç+dış kuvvet sentezi.",
      why: [
        "Her yer şekli belirli bir dış/iç kuvvetin izidir.",
        "Harita üzerinde konum bilgisi doğrudan yer şekli tahminine dönüşür.",
      ],
      diagram: FinalYerSekilleriWorkedMapDiagram(),
      diagramCaption: "Dağ-kıyı, ova-delta/iç, plato-iç kesim, karst-Toroslar, Kapadokya-sentez bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Kalker alanında bulunan çukur şekiller (dolin, obruk) hangi kuvvetin sonucudur ve nerede yaygındır?",
        solutionLines: ["Bu şekiller yer altı suyunun etkisiyle oluşur."],
        answer: "Dış kuvvet (karstik süreç); Akdeniz-Toroslar bölgesinde yaygındır.",
      },
      miniConclusion: "Dış Kuvvetler ve Türkiye'nin Yer Şekilleri konusunu tamamladın! Haritadaki her dağın, ovanın, karstik bölgenin ve peribacasının bir dış/iç kuvvetin izini taşıdığını gördün.",
      miniChallenge: {
        question: "Türkiye'nin en yüksek noktası nedir?",
        answer: "Ağrı Dağı (5137 m).",
      },
    },
  ],
  finalSummary: [
    "Dış kuvvetlerin kaynağı güneş enerjisi/atmosferdir ve genellikle yıkıcıdır: akarsu, rüzgâr, buzul, dalga, karstik süreçler.",
    "Akarsular Türkiye'nin en etkili dış kuvvetidir; yukarı çığırda aşındırır (Köprülü Kanyon), aşağı çığırda biriktirir (Çukurova deltası).",
    "Dağlar kıyıya paralel uzanır (Kuzey Anadolu - Karadeniz, Toroslar - Akdeniz); en yüksek nokta Ağrı Dağı'dır (5137 m); yükselti batıdan doğuya artar.",
    "Delta ovaları (Çukurova, Bafra, Çarşamba) kıyıda, iç ovalar (Konya) karada oluşur; platolar akarsularla yarılmış iç kesim düzlükleridir.",
    "Karstik şekiller (mağara, obruk, dolin, polye) kalker alanlarında yer altı suyunun erimesiyle oluşur (Toroslar); rüzgâr yalnızca kurak iç kesimde (Karapınar) etkilidir; buzul yalnızca en yüksek zirvelerde (Kaçkar) etkilidir.",
    "Kapadokya'daki peribacaları iç kuvvet (volkanik tüf) ile dış kuvvetin (aşındırma) BİRLİKTE imzasıdır.",
    "Erozyona karşı ağaçlandırma, teraslama ve nöbetleşe ekim uygulanır.",
  ],
};
