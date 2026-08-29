import {
  BasicWordTrapWorkedDiagram,
  CompoundVsPhraseTrapDiagram,
  DerivationalSuffixDiagram,
  DerivationalVsInflectionalTrapDiagram,
  InflectionalSuffixDiagram,
  RootStemDiagram,
  RootTypeVsWordTypeTrapDiagram,
  SuffixOrderDiagram,
  WordStructureClassificationDiagram,
} from "../diagrams/sozcukte-yapi-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-08-sozcukte-yapi.md'den elle türetildi (bilgi kaybı yok).
 * 3 alt konu (TRK-08.1 Kök ve Gövde, TRK-08.2 Yapım ve Çekim Ekleri,
 * TRK-08.3 Basit/Türemiş/Birleşik Sözcükler).
 * Pattern sırası: rule-first(1) → misconception(2) → discovery(3) →
 * rule-first(4) → misconception(5) → rule-first(6) → rule-first(7) →
 * worked-question(8) → worked-question(9) — art arda en fazla 2 aynı
 * pattern (6,7 ve 8,9).
 */
export const trk08SozcukteYapiLesson: LessonContent = {
  hero: {
    title: "Sözcükte Yapı",
    oneLiner:
      "Bir sözcüğün kökten ve eklerden nasıl kurulduğunu anlamak. Tek kritik ayrım: bu ek anlamı DEĞİŞTİRİYOR mu (yapım), yoksa yalnızca GÖREV mi veriyor (çekim)?",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Kök ve Gövde",
      pattern: "rule-first",
      rule: "Kök, bir sözcüğün anlamlı en küçük, BÖLÜNEMEYEN parçasıdır (\"gözlük\"te \"göz\"). Gövde ise köke yapım eki eklenerek oluşan ve üzerine YENİ ekler alabilen biçimdir.",
      why: [
        "\"Göz\" sözcüğü daha küçük anlamlı parçalara bölünemez; bu onu bir KÖK yapar.",
        "\"Göz\"e \"-lük\" eklenince \"gözlük\" oluşur; bu artık bir gövdedir çünkü üzerine \"-çü\", \"-ler\" gibi başka ekler alabilir.",
        "Kökler isim kökü (göz, taş) ya da fiil kökü (gel-, yaz-) olarak ikiye ayrılır.",
      ],
      diagram: RootStemDiagram(),
      diagramCaption: "göz (kök, bölünemez) + lük (yapım eki) = gözlük (gövde, yeni ek alabilir).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"taşlık\" sözcüğünde kök hangisidir?",
        solutionLines: ["Anlamlı en küçük, bölünemeyen parça aranır."],
        answer: "\"taş\" köktür.",
      },
      miniConclusion: "Kök bölünemez, gövde kök+yapım ekidir. Şimdi bir kökün türünün, ondan türeyen sözcüğün türüyle nasıl karıştığına bakalım.",
      miniChallenge: {
        question: "\"sevgi\" sözcüğünde kök hangisidir?",
        answer: "\"sev-\" (fiil kökü).",
      },
    },
    {
      step: 2,
      title: "Kök Türü vs Sözcük Türü Karışıklığı",
      pattern: "misconception",
      bridge: "\"göz\" bir isim köküdür — o hâlde ondan türeyen her sözcük de isim midir?",
      rule: "Kökün türü (isim/fiil), ondan TÜREYEN sözcüğün türüyle AYNI olmak ZORUNDA DEĞİLDİR; \"göz\" (isim kökü) → \"gözle-\" (FİİL sözcük) olabilir.",
      why: [
        "\"Göz\" kendi başına bir isimdir (organ adı); bu onun KÖK TÜRÜDÜR.",
        "Ama \"göz\"e bir yapım eki eklenip \"gözle-\" (gözlemek anlamında) yapıldığında, ORTAYA ÇIKAN sözcük artık bir FİİLDİR.",
        "Bazı kökler ise sesteştir (\"yüz\" hem surat/isim hem yüzmek/fiil kökü olabilir); bu köklerin hangi türde kullanıldığı bağlamdan anlaşılır.",
      ],
      diagram: RootTypeVsWordTypeTrapDiagram(),
      diagramCaption: "\"yüz\" sesteş kök (isim/fiil); \"göz\" (isim kökü) → \"gözle-\" (fiil sözcük).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir kök isimse, o kökten türeyen her sözcük de mutlaka isim olur.\"",
        whyWrong: "Yapım ekleri kökün TÜRÜNÜ değiştirebilir. \"Göz\" bir isim köküdür, ama \"gözle-\" gibi bir yapım ekiyle fiil hâline gelebilir. Kök türü ile türetilen sözcüğün türü FARKLI olabilir.",
      },
      example: {
        prompt: "\"yaş\" (isim kökü) sözcüğünden türeyen \"yaşlan-\" hangi türdedir?",
        solutionLines: ["\"-lan\" yapım eki, isim kökünü fiile dönüştürmüştür."],
        answer: "Fiildir (yaşlanmak).",
      },
      miniConclusion: "Kök türü ile türetilen sözcüğün türü farklı olabilir. Şimdi bu türetimi sağlayan yapım ekine daha yakından bakalım.",
      miniChallenge: {
        question: "\"su\" (isim kökü) sözcüğünden türeyen \"sula-\" hangi türdedir?",
        answer: "Fiildir (sulamak).",
      },
    },
    {
      step: 3,
      title: "Yapım Eki",
      pattern: "discovery",
      bridge: "\"göz\" ile \"gözlük\" aynı şeyi mi anlatır, yoksa \"-lük\" eki tamamen yeni bir kavram mı yaratmıştır?",
      rule: "Yapım eki, sözcüğün ANLAMINI veya TÜRÜNÜ değiştirerek YENİ bir sözcük türetir; kökten HEMEN sonra gelir.",
      why: [
        "\"Göz\" bir organ adıyken, \"-lük\" eki eklenince \"gözlük\" artık tamamen farklı bir kavramı (bir eşyayı) karşılar.",
        "Bu değişim, yapım ekinin sözcüğe kattığı en belirgin özelliktir: anlamı KÖKTEN başka bir yöne taşır.",
        "Yapım ekleri dört yönde çalışabilir: isimden isim, isimden fiil, fiilden isim, fiilden fiil.",
      ],
      diagram: DerivationalSuffixDiagram(),
      diagramCaption: "göz (organ) → gözlük (eşya): yapım eki anlamı/türü değiştirir, yeni sözcük türetir.",
      example: {
        prompt: "\"yaz\" (fiil kökü) sözcüğünden \"-ı\" ekiyle türeyen \"yazı\" hangi anlam/tür değişimini gösterir?",
        solutionLines: ["Fiilden isim türetilmiş (yazmak eyleminden \"yazı\" nesnesine)."],
        answer: "Fiilden isim türetimi (yaz- → yazı).",
      },
      miniConclusion: "Yapım eki köke yeni bir anlam ve tür kazandırır. Şimdi anlamı hiç değiştirmeyen çekim ekine bakalım.",
      miniChallenge: {
        question: "\"göz\" sözcüğünden \"-cü\" ekiyle türeyen \"gözcü\" ne anlama gelir?",
        answer: "Gözetleme/nöbet tutma işiyle uğraşan kişi (yeni bir kavram).",
      },
    },
    {
      step: 4,
      title: "Çekim Eki",
      pattern: "rule-first",
      bridge: "\"göz\" ile \"gözler\" arasındaki fark, \"göz\" ile \"gözlük\" arasındaki farkla aynı mıdır?",
      rule: "Çekim eki, sözcüğün ANLAMINI veya TÜRÜNÜ DEĞİŞTİRMEZ; yalnızca cümledeki GÖREVİNİ veya İLİŞKİSİNİ belirler (çokluk, hâl, iyelik, kişi, kip ekleri).",
      why: [
        "\"Gözler\" hâlâ \"göz\" anlamındadır; yalnızca SAYI bilgisi (çoğul) eklenmiştir, yeni bir kavram doğmamıştır.",
        "\"Gözde\" sözcüğünde de anlam \"göz\"le aynıdır; yalnızca bir KONUM (bulunma durumu) bilgisi eklenmiştir.",
        "Bu yüzden çekim ekleri, yapım eklerinin aksine, sözcüğün TEMEL kimliğini hiç değiştirmez.",
      ],
      diagram: InflectionalSuffixDiagram(),
      diagramCaption: "göz → gözler: hâlâ \"göz\" anlamında, yalnız çokluk bilgisi eklendi.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"kitabım\" sözcüğündeki \"-ım\" eki hangi tür bir ektir?",
        solutionLines: ["\"Kitap\" anlamı değişmedi, yalnızca iyelik (sahiplik) bilgisi eklendi."],
        answer: "Çekim eki (iyelik eki).",
      },
      miniConclusion: "Çekim eki anlamı değil yalnızca görevi değiştirir. Şimdi yapım ve çekim ekinin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "\"geldi\" sözcüğündeki \"-di\" eki hangi tür bir ektir?",
        answer: "Çekim eki (zaman/kip eki).",
      },
    },
    {
      step: 5,
      title: "Yapım Eki vs Çekim Eki Karışıklığı",
      pattern: "misconception",
      bridge: "\"kitaplık\" ile \"kitaplar\" ikisi de \"kitap\" kökünden \"-l..\" ile başlayan bir ek almış — bunlar aynı tür ek midir?",
      rule: "\"-lık\" bir YAPIM ekidir (kitap→kitaplık: yeni bir kavram, raf). \"-lar\" bir ÇEKİM ekidir (kitap→kitaplar: hâlâ kitap, yalnızca çoğul). Yapı belirlerken YALNIZ yapım ekine bakılır.",
      why: [
        "\"Kitaplık\" bambaşka bir nesneyi (kitapların durduğu raf/oda) karşılar; bu köklü bir anlam değişimidir, yapım ekidir.",
        "\"Kitaplar\" ise hâlâ kitaptır, yalnızca sayısı birden fazladır; anlam değişmediğinden bu bir çekim ekidir.",
        "Görsel olarak benzer başlasalar da (\"-l\" ile), işlevleri TAMAMEN farklıdır ve bu ayrım sözcüğün yapısını (basit mi türemiş mi) belirler.",
      ],
      diagram: DerivationalVsInflectionalTrapDiagram(),
      diagramCaption: "kitaplık (yeni sözcük, yapım) vs kitaplar (hâlâ kitap, çekim) — yapı yalnız yapım ekine göre belirlenir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'-lık' ve '-lar' ikisi de benzer göründüğü için aynı tür (örneğin ikisi de çekim) ek olmalı.\"",
        whyWrong: "Eklerin GÖRÜNÜŞÜ değil İŞLEVİ önemlidir. \"-lık\" anlamı/türü değiştirip yeni bir sözcük (kitaplık) türetir — yapım ekidir. \"-lar\" ise anlamı değiştirmez, yalnızca çokluk bildirir — çekim ekidir.",
      },
      example: {
        prompt: "\"gözlükçü\" sözcüğündeki \"-çü\" eki yapım mıdır çekim midir?",
        solutionLines: ["\"Gözlük\" nesnesinden \"gözlükçü\" (meslek sahibi kişi) türetilmiş."],
        answer: "Yapım eki (yeni bir kavram/meslek adı türetmiş).",
      },
      miniConclusion: "İşlev, görünüşten önemlidir — yapı yalnız yapım ekine bakılarak belirlenir. Şimdi kök, yapım eki ve çekim ekinin sözcükte hangi sırayla dizildiğine bakalım.",
      miniChallenge: {
        question: "\"evim\" sözcüğündeki \"-im\" eki yapım mıdır çekim midir?",
        answer: "Çekim eki (iyelik, anlam değişmedi).",
      },
    },
    {
      step: 6,
      title: "Ek Sırası",
      pattern: "rule-first",
      bridge: "\"gözlükçüler\" sözcüğünde üç ek var — bunlar hangi sırada dizilmiştir?",
      rule: "Bir sözcükte ekler daima şu sırada dizilir: KÖK + YAPIM EKİ (yapım ekleri) + ÇEKİM EKİ (çekim ekleri). Yapım eki, çekim ekinden ÖNCE gelir.",
      why: [
        "\"Gözlükçüler\" sözcüğü \"göz\" (kök) + \"-lük\" (yapım) + \"-çü\" (yapım) + \"-ler\" (çekim) biçiminde çözümlenir.",
        "Önce kök yeni anlamlara (yapım ekleriyle) doğru genişler, en SONUNDA ise cümledeki göreve (çekim ekiyle) bağlanır.",
        "Bu sıra hiçbir zaman tersine dönmez; bir sözcükte çekim ekinden SONRA yeniden bir yapım eki gelmez.",
      ],
      diagram: SuffixOrderDiagram(),
      diagramCaption: "göz (kök) + lük+çü (yapım ekleri) + ler (çekim eki) — sıra hep aynıdır.",
      example: {
        prompt: "\"bilgisizlik\" sözcüğünü kök ve eklerine ayırınız.",
        solutionLines: ["\"bil-\" kök, \"-gi\" ve \"-siz\" ve \"-lik\" yapım ekleri (çekim eki yok)."],
        answer: "bil- (kök) + gi + siz + lik (yapım ekleri).",
      },
      miniConclusion: "Ek sırası her zaman kök→yapım→çekim şeklindedir. Şimdi bu bilgiyle sözcüğün yapısını (basit/türemiş/birleşik) sınıflandıralım.",
      miniChallenge: {
        question: "\"öğretmenlerimiz\" sözcüğünde yapım eki hangisidir?",
        answer: "\"-men\" (öğret- fiilinden öğretmen isim yapan yapım eki).",
      },
    },
    {
      step: 7,
      title: "Sözcük Yapısı Sınıflandırması",
      pattern: "rule-first",
      bridge: "\"kitaplar\", \"gözlük\" ve \"hanımeli\" — bu üç sözcük yapı bakımından aynı kategoride midir?",
      rule: "Basit sözcük, yapım eki İÇERMEZ (kitaplar, evde). Türemiş sözcük, en az bir YAPIM eki içerir (gözlük, sevgi). Birleşik sözcük, İKİ veya daha çok sözcüğün birleşmesiyle oluşur (hanımeli, biçerdöver).",
      why: [
        "\"Kitaplar\" yalnızca çekim eki (\"-lar\") aldığından basittir; yapım eki yoktur.",
        "\"Gözlük\" ise \"-lük\" yapım ekiyle türetildiğinden türemiştir.",
        "\"Hanımeli\" iki ayrı sözcüğün (hanım + eli) birleşip yeni, tek bir kavrama (çiçek adı) dönüşmesiyle oluşan birleşik bir sözcüktür.",
      ],
      diagram: WordStructureClassificationDiagram(),
      diagramCaption: "Basit (yapım eki yok), türemiş (yapım eki var), birleşik (2+ sözcük) — ayrım yapım ekine göre yapılır.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"sevgi\" sözcüğü basit midir, türemiş midir?",
        solutionLines: ["\"sev-\" fiil köküne \"-gi\" yapım eki eklenmiş."],
        answer: "Türemiştir (yapım eki var).",
      },
      miniConclusion: "Basit/türemiş ayrımı yalnız yapım ekine bakar, birleşik ise ayrı bir kategoridir. Şimdi çok ek almış ama hâlâ basit olan bir sözcük tuzağına bakalım.",
      miniChallenge: {
        question: "\"biçerdöver\" hangi yapı türündedir?",
        answer: "Birleşik sözcük (iki sözcüğün birleşmesi).",
      },
    },
    {
      step: 8,
      title: "Basit Sözcük Tuzağı",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"evlerimizden\" sözcüğü üç ek almış — bu sözcük türemiş midir?",
      rule: "Çekim eki SAYISI ne kadar çok olursa olsun, sözcükte YAPIM EKİ yoksa sözcük yine BASİTTİR; çok ek almış olmak sözcüğü türemiş yapmaz.",
      why: [
        "\"Evlerimizden\" sözcüğünde \"-ler\" (çoğul), \"-imiz\" (iyelik), \"-den\" (hâl) ekleri vardır ve üçü de ÇEKİM ekidir.",
        "Bu üç ekin hiçbiri sözcüğün anlamını (\"ev\") ya da türünü DEĞİŞTİRMEZ; yalnızca cümledeki görevini netleştirir.",
        "Yapım eki bulunmadığından, ne kadar çok çekim eki alırsa alsın, sözcük hâlâ BASİTTİR.",
      ],
      diagram: BasicWordTrapWorkedDiagram(),
      diagramCaption: "\"evlerimizden\": 3 çekim eki (çoğul+iyelik+hâl), yapım eki yok → hâlâ BASİT.",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"arkadaşlarımdan\" sözcüğü basit midir, türemiş midir?",
        solutionLines: ["\"-lar\" (çoğul), \"-ım\" (iyelik), \"-dan\" (hâl) — üçü de çekim eki."],
        answer: "Basittir (yapım eki yok).",
      },
      miniConclusion: "Çekim eki sayısı yapıyı etkilemez, yalnızca yapım eki varlığı belirler. Son olarak birleşik sözcük ile tamlamanın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "\"gözlerimden\" sözcüğü basit midir, türemiş midir?",
        answer: "Basittir (üç eki de çekim ekidir, yapım eki yok).",
      },
    },
    {
      step: 9,
      title: "Birleşik Sözcük vs Tamlama",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"hanımeli\" ile \"güzel ev\" aynı yapıda mıdır?",
      rule: "Birleşik sözcük, anlam KAYMASI yaşayarak TEK bir kavramı karşılayan ve BİTİŞİK yazılan yapıdır (hanımeli). Tamlama ise iki AYRI sözcüğün kendi anlamlarını koruyarak bir araya gelmesidir (güzel ev) ve AYRI yazılır.",
      why: [
        "\"Hanımeli\" sözcüğünde ne \"hanım\" ne de \"eli\" kelimenin asıl anlamını (bir çiçek türü) doğrudan yansıtır; anlam kaymıştır.",
        "\"Güzel ev\" ifadesinde ise her iki sözcük de kendi anlamını korur: \"güzel\" bir sıfat, \"ev\" bir isimdir, aralarında bir anlam kayması yoktur.",
        "Bu yüzden anlam kayması olan birleşmeler TEK sözcük (bitişik) sayılırken, anlam kayması olmayanlar İKİ ayrı sözcük (tamlama, ayrı) olarak kalır.",
      ],
      diagram: CompoundVsPhraseTrapDiagram(),
      diagramCaption: "hanımeli (anlam kaymış, bitişik, birleşik sözcük) vs güzel ev (anlam kaymamış, ayrı, tamlama).",
      example: {
        prompt: "\"başöğretmen\" birleşik sözcük müdür, tamlama mıdır?",
        solutionLines: ["\"Baş\" ve \"öğretmen\" birleşip yeni bir unvan/kavram oluşturmuş."],
        answer: "Birleşik sözcüktür (bitişik yazılır).",
      },
      miniConclusion: "Sözcükte Yapı konusunu tamamladın! Kök ve gövdeden yapım/çekim eki ayrımına, ek sırasından basit/türemiş/birleşik sınıflandırmasına ve birleşik sözcük-tamlama farkına kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "\"akıllı çocuk\" birleşik sözcük müdür, tamlama mıdır?",
        answer: "Tamlamadır (her iki sözcük kendi anlamını korur, ayrı yazılır).",
      },
    },
  ],
  finalSummary: [
    "Kök, anlamlı en küçük bölünemeyen parçadır; gövde kök+yapım ekidir (yeni ek alabilir).",
    "Kök türü ile türetilen sözcüğün türü farklı olabilir (göz: isim kökü → gözle-: fiil).",
    "Yapım eki anlamı/türü değiştirir, yeni sözcük türetir; çekim eki değiştirmez, yalnız görev verir.",
    "Ek sırası her zaman: kök + yapım eki(leri) + çekim eki.",
    "Basit: yapım eki yok (kitaplar). Türemiş: en az bir yapım eki var (gözlük). Birleşik: 2+ sözcük (hanımeli).",
    "Çok çekim eki almak sözcüğü türemiş yapmaz; yalnızca yapım eki varlığı yapıyı belirler.",
    "Birleşik sözcükte anlam kayması vardır ve bitişik yazılır; tamlamada anlam kayması yoktur ve ayrı yazılır.",
  ],
};
