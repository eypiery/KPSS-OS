import {
  BogazlarJeopolitikDiscoveryDiagram,
  BoylamSonuclariMapDiagram,
  EnlemSonuclariDiscoveryDiagram,
  EnlemVsBoylamTrapDiagram,
  FinalLocationMapWorkedDiagram,
  KaraVsDenizKomsusuTrapDiagram,
  KomsularMapDiagram,
  LocationOverviewMapDiagram,
  MatematikKonumMapDiagram,
  OzelKonumMapDiagram,
} from "../diagrams/cog-01-turkiyenin-cografi-konumu-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-01-turkiyenin-cografi-konumu.md'den elle türetildi (bilgi kaybı yok).
 * Premium Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: her
 * bölüm gerçek bir Türkiye haritası parçası üzerinden anlatılır, "why"
 * metinleri kısa tutulur. Sayfa başı `overviewDiagram` 30 saniyede konum,
 * kıtalar, boğazlar ve komşuları tek bakışta gösterir.
 * Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * misconception(4) → rule-first(5) → discovery(6) → rule-first(7) →
 * misconception(8) → worked-question(9) — art arda en fazla 2 aynı pattern.
 */
export const cog01TurkiyeninCografiKonumuLesson: LessonContent = {
  hero: {
    title: "Türkiye'nin Coğrafi Konumu",
    oneLiner: "Haritaya bak: enlem-boylam bir konumu, üç kıta ve üç deniz ise değerini anlatır.",
    importance: "Yüksek",
  },
  overviewDiagram: LocationOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Matematik (Mutlak) Konum: Enlem ve Boylam",
      pattern: "rule-first",
      rule: "Türkiye 36°-42° KUZEY enlemleri ile 26°-45° DOĞU boylamları arasında yer alır.",
      why: [
        "Enlem kuzey-güney, boylam doğu-batı konumunu gösterir.",
        "Bu iki değer haritada bir kutu gibi Türkiye'yi çerçeveler.",
      ],
      diagram: MatematikKonumMapDiagram(),
      diagramCaption: "36°-42°K enlemleri ile 26°-45°D boylamları arasında.",
      badges: ["temel-kural"],
      example: {
        prompt: "Türkiye hangi enlemler arasında yer alır?",
        solutionLines: ["Bu değer kuzey-güney konumunu gösterir."],
        answer: "36°-42° Kuzey enlemleri arasında.",
      },
      miniConclusion: "Enlem-boylam Türkiye'yi haritada konumlar. Şimdi enlemin sonuçlarına bakalım.",
      miniChallenge: {
        question: "Türkiye hangi boylamlar arasında yer alır?",
        answer: "26°-45° Doğu boylamları arasında.",
      },
    },
    {
      step: 2,
      title: "Keşif: Orta Kuşakta Olmak Ne Kazandırır?",
      pattern: "discovery",
      bridge: "36°-42°K, dünyanın orta kuşağına denk gelir — bu Türkiye'ye ne kazandırır?",
      rule: "Orta kuşakta yer aldığı için Türkiye'de DÖRT MEVSİM yaşanır ve güneş ışınları hiçbir zaman tam dik açıyla gelmez.",
      why: [
        "Orta kuşak, kutup ile ekvator arası ılıman kuşaktır.",
        "Bu yüzden yıl içinde belirgin mevsim geçişleri görülür.",
      ],
      diagram: EnlemSonuclariDiscoveryDiagram(),
      diagramCaption: "36°-42°K → orta kuşak → dört mevsim.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Enlemin Türkiye'ye kazandırdığı temel sonuç nedir?",
        solutionLines: ["Bu sonuç mevsimlerle ilgilidir."],
        answer: "Dört mevsimin belirgin biçimde yaşanması.",
      },
      miniConclusion: "Enlem sonucu: dört mevsim. Şimdi boylamın sonucuna, yerel saate bakalım.",
      miniChallenge: {
        question: "Türkiye hangi kuşakta yer alır?",
        answer: "Orta kuşakta.",
      },
    },
    {
      step: 3,
      title: "Boylam Sonucu: Yerel Saat Farkı",
      pattern: "rule-first",
      bridge: "Haritanın doğusu ile batısı arasında 19° fark var — bu saat açısından ne anlama gelir?",
      rule: "Boylamlar arasındaki her 1° fark 4 DAKİKA yerel saat farkı doğurur; DOĞUDAKİ yerler güneşi daha ÖNCE görür.",
      why: [
        "19° fark × 4 dakika = 76 dakika doğu-batı saat farkı.",
        "Doğu ileridedir; bu yön sık ters kurulur.",
      ],
      diagram: BoylamSonuclariMapDiagram(),
      diagramCaption: "19° × 4 dk = 76 dakika — doğu batıdan önde.",
      badges: ["en-cok-karistirilan"],
      example: {
        prompt: "Türkiye'nin en doğusu ile en batısı arasındaki yerel saat farkı kaç dakikadır?",
        solutionLines: ["Fark 19° × 4 dakika işlemiyle bulunur."],
        answer: "Yaklaşık 76 dakika.",
      },
      miniConclusion: "1° = 4 dakika, doğu daha önde. Şimdi bu iki sonucun nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Doğudaki bir yer batıdaki bir yere göre güneşi nasıl görür?",
        answer: "Daha önce görür.",
      },
    },
    {
      step: 4,
      title: "Enlem Sonuçları vs Boylam Sonuçları",
      pattern: "misconception",
      bridge: "İkisi de 'konum sonucu' diye tek başlıkta karıştırılır — aynı şey mi?",
      rule: "ENLEM sonucu İKLİM/mevsimle, BOYLAM sonucu ise YEREL SAAT ile ilgilidir; bu iki sonuç birbirinin yerine KULLANILAMAZ.",
      why: [
        "Enlem kuzey-güney; boylam doğu-batı yönünü ölçer.",
        "Sınavda bu iki sonuç kasıtlı olarak yer değiştirilir.",
      ],
      diagram: EnlemVsBoylamTrapDiagram(),
      diagramCaption: "Enlem→iklim/mevsim, Boylam→yerel saat.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Boylam farkı iklimi, enlem farkı ise yerel saati belirler.\"",
        whyWrong: "Doğrusu tam tersidir: ENLEM (kuzey-güney konum) iklim ve mevsim sonuçlarını, BOYLAM (doğu-batı konum) ise yerel saat farkını belirler. İki kavram sık yer değiştirilir.",
      },
      example: {
        prompt: "Yerel saat farkını hangi konum belirler?",
        solutionLines: ["Bu konum doğu-batı yönünü ölçer."],
        answer: "Boylam.",
      },
      miniConclusion: "Enlem→iklim, boylam→saat; karıştırılmamalı. Şimdi özel konuma, kıtalar ve denizlere bakalım.",
      miniChallenge: {
        question: "İklim ve mevsim sonuçlarını hangi konum belirler?",
        answer: "Enlem.",
      },
    },
    {
      step: 5,
      title: "Özel (Göreceli) Konum: Üç Kıta, Üç Deniz",
      pattern: "rule-first",
      bridge: "Haritada Türkiye'yi çevreleyen üç deniz ve üç kıtanın kesişimine bak.",
      rule: "Türkiye ASYA, AVRUPA ve AFRİKA kıtalarının kavşağında yer alır; kuzeyde Karadeniz, batıda Ege, güneyde Akdeniz olmak üzere ÜÇ TARAFI denizle çevrilidir.",
      why: [
        "Üç kıtaya yakınlık ticaret ve kültür kavşağı yaratır.",
        "Üç tarafın deniz olması ulaşım ve iklim çeşitliliği sağlar.",
      ],
      diagram: OzelKonumMapDiagram(),
      diagramCaption: "Asya + Avrupa + Afrika kavşağı, üç tarafı deniz.",
      badges: ["temel-kural"],
      example: {
        prompt: "Türkiye'nin üç tarafını çevreleyen denizler hangileridir?",
        solutionLines: ["Kuzey, batı ve güney kıyıları farklı denizlere açılır."],
        answer: "Karadeniz (kuzey), Ege (batı), Akdeniz (güney).",
      },
      miniConclusion: "Üç kıta kavşağı + üç tarafı deniz. Şimdi bu denizleri birbirine bağlayan boğazların önemine bakalım.",
      miniChallenge: {
        question: "Türkiye hangi üç kıtanın kavşağındadır?",
        answer: "Asya, Avrupa ve Afrika.",
      },
    },
    {
      step: 6,
      title: "Keşif: Boğazlar Neden Bu Kadar Değerli?",
      pattern: "discovery",
      bridge: "Haritada Karadeniz'i Akdeniz'e bağlayan tek dar geçide bak — burası neden kritik?",
      rule: "İSTANBUL ve ÇANAKKALE BOĞAZLARI, Karadeniz'i Akdeniz'e bağlayan TEK deniz yoludur; bu yüzden enerji ve ticaret taşımacılığında stratejik ÖNEME sahiptir.",
      why: [
        "Karadeniz'e kıyısı olan ülkelerin denizyoluyla dünyaya açılan tek kapısıdır.",
        "Bu darlık Türkiye'ye önemli bir jeopolitik denetim gücü verir.",
      ],
      diagram: BogazlarJeopolitikDiscoveryDiagram(),
      diagramCaption: "Boğazlar → Karadeniz↔Akdeniz tek geçidi → jeopolitik değer.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Boğazların stratejik önemi neden kaynaklanır?",
        solutionLines: ["Bu önem tek bir geçit olmasından kaynaklanır."],
        answer: "Karadeniz'i Akdeniz'e bağlayan tek deniz yolu olmalarından.",
      },
      miniConclusion: "Boğazlar Türkiye'ye jeopolitik değer katar. Şimdi kara ve deniz komşularına bakalım.",
      miniChallenge: {
        question: "Boğazlar hangi iki denizi birbirine bağlar?",
        answer: "Karadeniz ile Akdeniz'i.",
      },
    },
    {
      step: 7,
      title: "Sınırlar ve Komşular",
      pattern: "rule-first",
      bridge: "Haritanın kenarlarındaki 8 komşu ülkeyi işaretleyelim.",
      rule: "Türkiye'nin batıda Yunanistan-Bulgaristan; doğuda Gürcistan-Ermenistan-Azerbaycan(Nahçıvan)-İran; güneyde Irak-Suriye olmak üzere TOPLAM 8 kara komşusu vardır.",
      why: [
        "Sınır komşuları harita üzerinde yön yönüyle gruplanır.",
        "Bu liste KPSS'de en çok sorulan coğrafya bilgilerinden biridir.",
      ],
      diagram: KomsularMapDiagram(),
      diagramCaption: "8 komşu: batı, doğu ve güney sınırında.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin güneydeki kara komşuları hangileridir?",
        solutionLines: ["Bu iki ülke güney sınırında yer alır."],
        answer: "Irak ve Suriye.",
      },
      miniConclusion: "8 kara komşusu var. Şimdi 'kara komşusu' ile 'deniz komşusu' ayrımına bakalım.",
      miniChallenge: {
        question: "Türkiye'nin toplam kaç kara komşusu vardır?",
        answer: "8.",
      },
    },
    {
      step: 8,
      title: "Kara Komşusu vs Deniz Komşusu",
      pattern: "misconception",
      bridge: "Yunanistan hem kara hem deniz komşusu olabilir mi?",
      rule: "Bir ülke AYNI ANDA hem KARA komşusu hem DENİZ (kıyıdaş) komşusu olabilir; Yunanistan bunun en açık örneğidir.",
      why: [
        "Yunanistan Trakya'da kara sınırı, Ege'de kıyı komşuluğu taşır.",
        "İran gibi bazı komşularsa yalnızca kara komşusudur.",
      ],
      diagram: KaraVsDenizKomsusuTrapDiagram(),
      diagramCaption: "Yunanistan: hem kara hem deniz komşusu.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir ülke ya kara komşusudur ya da deniz komşusudur, ikisi birden olamaz.\"",
        whyWrong: "Yunanistan örneği bunun yanlış olduğunu gösterir: Trakya'da KARA sınırı, Ege'de ise KIYIDAŞLIK (deniz komşuluğu) vardır — aynı ülke iki komşuluk türünü birden taşıyabilir.",
      },
      example: {
        prompt: "Türkiye'nin hem kara hem deniz komşusu olan ülkesi hangisidir?",
        solutionLines: ["Bu ülke hem Trakya'da sınır hem Ege'de kıyıdaştır."],
        answer: "Yunanistan.",
      },
      miniConclusion: "Kara ve deniz komşuluğu bir arada olabilir. Şimdi tüm konumu ve jeopolitik değeri birlikte test edelim.",
      miniChallenge: {
        question: "İran, Türkiye'nin yalnızca hangi tür komşusudur?",
        answer: "Yalnızca kara komşusu.",
      },
    },
    {
      step: 9,
      title: "Genel Konum ve Jeopolitik Değer Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Konum bilgisiyle yerel saat hesabı yapabilir misin?",
      rule: "Türkiye'nin JEOPOLİTİK ÖNEMİ; matematik konumu, üç kıta-üç deniz konumu, boğazları ve komşu sayısının BİRLİKTE değerlendirilmesinden doğar.",
      why: [
        "Yerel saat sorularında boylam farkı × 4 dakika kullanılır.",
        "Jeopolitik önem tek bir etkenle değil, konumun bütünüyle açıklanır.",
      ],
      diagram: FinalLocationMapWorkedDiagram(),
      diagramCaption: "19° × 4 dk = 76 dakika; konum + boğazlar = jeopolitik değer.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Türkiye'nin en doğusu (45°D) ile en batısı (26°D) arasındaki yerel saat farkı nedir?",
        solutionLines: ["Fark boylam farkı ile 4 dakikanın çarpımıdır.", "19° × 4 dakika işlemi kurulur."],
        answer: "76 dakika (doğu daha önde).",
      },
      miniConclusion: "Türkiye'nin Coğrafi Konumu konusunu tamamladın! Haritadaki enlem-boylam, kıtalar, denizler ve komşuların birlikte konumun değerini oluşturduğunu gördün.",
      miniChallenge: {
        question: "Boğazlar Türkiye'ye ne tür bir değer katar?",
        answer: "Jeopolitik/stratejik değer.",
      },
    },
  ],
  finalSummary: [
    "Türkiye 36°-42°K enlemleri ile 26°-45°D boylamları arasında yer alır; enlem iklim-mevsim, boylam ise yerel saat sonucu doğurur.",
    "19° boylam farkı × 4 dakika = 76 dakika doğu-batı yerel saat farkı; doğudaki yer güneşi daha önce görür.",
    "Türkiye Asya-Avrupa-Afrika kıtalarının kavşağında, üç tarafı (Karadeniz-Ege-Akdeniz) denizle çevrili bir konumdadır.",
    "İstanbul ve Çanakkale Boğazları Karadeniz'i Akdeniz'e bağlayan tek yol olduğu için yüksek jeopolitik değer taşır.",
    "8 kara komşusu vardır (batıda Yunanistan-Bulgaristan, doğuda Gürcistan-Ermenistan-Azerbaycan-İran, güneyde Irak-Suriye); bir ülke hem kara hem deniz komşusu olabilir (örn. Yunanistan).",
  ],
};
