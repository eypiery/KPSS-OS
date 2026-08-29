import {
  CauseEffectDiagram,
  CauseVsPurposeTrapDiagram,
  CertaintyVsProbabilityDiagram,
  ConditionComparisonDiagram,
  DefiniteInferenceWorkedDiagram,
  EmotionAttitudeDiagram,
  ImpliedMeaningDiagram,
  NumericSubjectiveTrapDiagram,
  ObjectiveSubjectiveDiagram,
} from "../diagrams/cumlede-anlam-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-02-cumlede-anlam.md'den elle türetildi (bilgi kaybı yok).
 * 3 alt konu (TRK-02.1 Cümle Yorumlama ve Kesin Yargı, TRK-02.2 Cümleler
 * Arası Anlam İlişkileri, TRK-02.3 Örtülü Anlam).
 * Pattern sırası: rule-first(1) → misconception(2) → rule-first(3) →
 * discovery(4) → misconception(5) → rule-first(6) → rule-first(7) →
 * worked-question(8) → worked-question(9) — art arda en fazla 2 aynı
 * pattern (6,7 ve 8,9).
 */
export const trk02CumledeAnlamLesson: LessonContent = {
  hero: {
    title: "Cümlede Anlam",
    oneLiner:
      "Bir cümlenin verdiği iletiyi kavramak, paragrafın ön becerisidir. Kanıtlanabilir mi, kesin mi, sezdirilen mi? — tek tek bu sorularla ayrıştırılır.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Nesnel vs Öznel Cümle",
      pattern: "rule-first",
      rule: "Nesnel cümle KANITLANABİLİR, herkesçe doğrulanabilir bilgi taşır. Öznel cümle ise KİŞİSEL görüş bildirir, doğruluğu kişiden kişiye değişir.",
      why: [
        "\"Su 100°C'de kaynar\" ifadesi herkesin aynı deneyle doğrulayabileceği bir bilgidir — nesneldir.",
        "\"En güzel mevsim ilkbahardır\" ifadesi ise bir zevk/tercih meselesidir; başka biri sonbaharı daha güzel bulabilir — özneldir.",
        "Tek ayırt edici soru: bu bilgi kanıtlanabilir mi, yoksa kişiden kişiye mi değişir?",
      ],
      diagram: ObjectiveSubjectiveDiagram(),
      diagramCaption: "Nesnel: kanıtlanabilir (su 100°C'de kaynar). Öznel: kişisel görüş (en güzel mevsim).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Bu kitap 300 sayfadan oluşuyor.\" cümlesi nesnel midir, öznel midir?",
        solutionLines: ["Sayfa sayısı ölçülebilir, herkes sayıp doğrulayabilir."],
        answer: "Nesnel.",
      },
      miniConclusion: "Kanıtlanabilirlik nesnel-öznel ayrımının tek ölçütüdür. Şimdi bir cümlede sayı geçmesinin onu otomatik olarak nesnel yapmadığına bakalım.",
      miniChallenge: {
        question: "\"Bu resim gerçekten çok etkileyici.\" cümlesi nesnel midir?",
        answer: "Hayır, özneldir (\"etkileyici\" kişisel bir değerlendirmedir).",
      },
    },
    {
      step: 2,
      title: "Sayısal Veri İçeren Cümle Tuzağı",
      pattern: "misconception",
      bridge: "\"Film 120 dakika sürdü ama çok sıkıcıydı\" cümlesinde bir rakam var — bu cümleyi nesnel yapar mı?",
      rule: "Bir cümlede SAYISAL VERİ bulunması, cümlenin TAMAMINI nesnel yapmaz; değerlendirme kısmı öznelse cümle ÖZNEL sayılır.",
      why: [
        "\"120 dakika\" ifadesi ölçülebilir olduğundan tek başına nesneldir.",
        "Ama aynı cümledeki \"çok sıkıcıydı\" bir kişisel değerlendirmedir ve bu, cümlenin genel niteliğini belirler.",
        "Bir cümle hem nesnel hem öznel bilgi taşıyabilir; sınav sorusu genellikle cümlenin BASKIN (asıl vurgulanan) yargısına bakar.",
      ],
      diagram: NumericSubjectiveTrapDiagram(),
      diagramCaption: "120 dakika (nesnel) + çok sıkıcıydı (öznel) — değerlendirme varsa cümle özneldir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Cümlede bir sayı/rakam geçiyorsa bu cümle kesinlikle nesneldir.\"",
        whyWrong: "Sayısal veri yalnızca o kısmı nesnel yapar. Cümlede ayrıca kişisel bir değerlendirme (\"sıkıcı\", \"güzel\", \"etkileyici\") varsa, cümlenin genel yargısı özneldir.",
      },
      example: {
        prompt: "\"Yarışa 40 sporcu katıldı ve gerçekten heyecanlı bir yarıştı.\" cümlesi nesnel midir?",
        solutionLines: ["40 sporcu ölçülebilir ama 'heyecanlı' kişisel bir değerlendirmedir."],
        answer: "Hayır, özneldir (değerlendirme kısmı baskındır).",
      },
      miniConclusion: "Sayı geçmesi tek başına nesnellik garantisi vermez. Şimdi bir cümlenin ne kadar KESİN bilgi taşıdığına bakalım.",
      miniChallenge: {
        question: "\"Toplantı 2 saat sürdü.\" cümlesi nesnel midir?",
        answer: "Evet — yalnızca ölçülebilir bilgi var, değerlendirme yok.",
      },
    },
    {
      step: 3,
      title: "Kesinlik: Kesin Yargı vs Olasılık",
      pattern: "rule-first",
      bridge: "\"Sınavı kazandı\" ile \"Sınavı kazanmış olmalı\" aynı kesinlikte midir?",
      rule: "Kesin yargı, cümleden hiçbir KUŞKUYA yer bırakmadan çıkarılan bilgidir. \"-meli/-malı\", \"olabilir\", \"sanırım\", \"galiba\" gibi ifadeler cümleyi OLASILIK/TAHMİNE çevirir.",
      why: [
        "\"Sınavı kazandı\" doğrudan, kesin bir bilgi verir — kazandığından şüphe yoktur.",
        "\"Sınavı kazanmış olmalı\" ise konuşanın bir TAHMİNİDİR; kazandığı kesin değil, yalnızca olası görülüyor.",
        "Bu ayrım, \"cümleden kesin olarak ne çıkarılır\" tipi sorularda belirleyicidir.",
      ],
      diagram: CertaintyVsProbabilityDiagram(),
      diagramCaption: "\"Kazandı\" → kesin. \"Kazanmış olmalı\" → olasılık (-malı, olabilir, sanırım, galiba).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Bu ödevi sen yapmış olabilirsin.\" cümlesi kesin bir yargı mıdır?",
        solutionLines: ["\"olabilirsin\" ifadesi bir olasılık bildiriyor."],
        answer: "Hayır, olasılık/tahmin bildirir.",
      },
      miniConclusion: "Olasılık ifadeleri kesinliği ortadan kaldırır. Şimdi cümleler arasındaki neden-sonuç ilişkisine bakalım.",
      miniChallenge: {
        question: "\"Yarın yağmur yağacak galiba.\" cümlesi kesin bir yargı mıdır?",
        answer: "Hayır, \"galiba\" tahmin/olasılık bildiriyor.",
      },
    },
    {
      step: 4,
      title: "Neden-Sonuç İlişkisi",
      pattern: "discovery",
      bridge: "\"Yağmur yağdığı için maç ertelendi\" cümlesinde hangi olay önce gerçekleşti, hangisi bunun bir sonucu?",
      rule: "Neden-sonuç ilişkisinde bir NEDEN (zaten GERÇEKLEŞMİŞ bir olay) ile bunun doğurduğu bir SONUÇ vardır; ipucu genellikle \"-dığı için\", \"-den dolayı\" ekleridir.",
      why: [
        "\"Yağmur yağdı\" cümlede geçmiş zamanda, GERÇEKLEŞMİŞ bir olay olarak sunulur — bu nedendir.",
        "\"Maç ertelendi\" ise bu nedenin doğurduğu bir SONUÇTUR.",
        "\"-dığı için\" bağlacı bu iki olayı neden-sonuç ilişkisiyle birbirine bağlar; neden her zaman önce gerçekleşmiş olmalıdır.",
      ],
      diagram: CauseEffectDiagram(),
      diagramCaption: "Yağmur yağdı (gerçekleşmiş neden) → maç ertelendi (sonuç). İpucu: \"-dığı için\".",
      example: {
        prompt: "\"Yolun kapalı olmasından dolayı geç kaldık.\" cümlesinde hangi anlam ilişkisi vardır?",
        solutionLines: ["\"-dan dolayı\" ifadesi gerçekleşmiş bir nedeni sonuca bağlıyor."],
        answer: "Neden-sonuç ilişkisi.",
      },
      miniConclusion: "Neden-sonuçta neden zaten gerçekleşmiştir. Şimdi bununla sık karıştırılan amaç-sonuç ilişkisine bakalım.",
      miniChallenge: {
        question: "\"Geç kalmasından dolayı özür diledi.\" cümlesinde hangi ilişki vardır?",
        answer: "Neden-sonuç ilişkisi.",
      },
    },
    {
      step: 5,
      title: "Neden-Sonuç vs Amaç-Sonuç Karışıklığı",
      pattern: "misconception",
      bridge: "\"Sınavı kazanmak için çok çalıştı\" cümlesinde de \"için\" var — bu da neden-sonuç mudur?",
      rule: "\"-dığı için\" (neden GERÇEKLEŞMİŞ) ile \"-mek için\" (amaç HENÜZ GERÇEKLEŞMEMİŞ) FARKLI ilişkilerdir; \"için\" sözcüğünün kendisi değil, EKLENDİĞİ fiilin biçimi ilişkiyi belirler.",
      why: [
        "\"Sınavı kazanmak için çalıştı\" cümlesinde \"kazanmak\" bir AMAÇTIR; çalışmanın sonucunda gerçekten kazanıp kazanmadığı cümlede belirtilmez.",
        "Bu, \"yağmur yağdığı için\" gibi zaten gerçekleşmiş bir nedenden temelde farklıdır.",
        "\"Kazandı\" çıkarımını yapmak bu cümlede bir HATADIR — amaç, sonucun gerçekleştiğini garanti etmez.",
      ],
      diagram: CauseVsPurposeTrapDiagram(),
      diagramCaption: "\"-dığı için\" (olmuş) → neden-sonuç. \"-mek için\" (henüz olmamış) → amaç-sonuç.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'Sınavı kazanmak için çok çalıştı' cümlesinden kişinin sınavı kazandığı kesin olarak çıkarılır.\"",
        whyWrong: "\"Kazanmak için\" bir AMAÇ bildirir; bu amacın gerçekleşip gerçekleşmediği cümlede belirtilmemiştir. Amaç-sonuç cümlelerinde amacın gerçekleştiği çıkarımı YANLIŞTIR.",
      },
      example: {
        prompt: "\"Erken uyanmak için alarm kurdu.\" cümlesinden kişinin erken uyandığı kesin olarak çıkarılabilir mi?",
        solutionLines: ["\"Uyanmak için\" bir amaçtır, gerçekleştiği garanti değildir."],
        answer: "Hayır, çıkarılamaz (yalnızca amacı bildirilmiştir).",
      },
      miniConclusion: "Amaç-sonuç cümlelerinde amacın gerçekleştiği varsayılamaz. Şimdi koşul ve karşılaştırma ilişkilerine bakalım.",
      miniChallenge: {
        question: "\"Ödülü kazanmak için yarıştı.\" cümlesinden ödülü kazandığı çıkarılabilir mi?",
        answer: "Hayır, yalnızca amacı (kazanmak) bildirilmiştir.",
      },
    },
    {
      step: 6,
      title: "Koşul ve Karşılaştırma İlişkileri",
      pattern: "rule-first",
      bridge: "\"Erken kalkarsan yetişirsin\" ile \"Bu, ondan daha hızlı\" cümleleri nasıl bir ilişki kurar?",
      rule: "Koşul (şart) ilişkisinde bir ŞARTIN sağlanması gerekir (\"-se/-sa\", \"-dıkça\"). Karşılaştırmada ise iki öge bir yönden KIYASLANIR (\"daha\", \"en\", \"göre\", \"kadar\").",
      why: [
        "\"Erken kalkarsan yetişirsin\" cümlesinde yetişme, erken kalkma ŞARTINA bağlıdır; şart sağlanmazsa sonuç da gerçekleşmez.",
        "\"Bu, ondan daha hızlı\" cümlesinde ise iki nesne doğrudan birbiriyle KIYASLANIR, bir şart söz konusu değildir.",
        "Bu iki ilişki farklı sorulsa da, ikisi de cümleler arasında/içinde bağlaç veya ek ipuçlarıyla tanınır.",
      ],
      diagram: ConditionComparisonDiagram(),
      diagramCaption: "Koşul: \"-se/-dıkça\" (şart). Karşılaştırma: \"daha/en/göre/kadar\" (kıyas).",
      example: {
        prompt: "\"Bu yıl geçen yıla göre daha çok kitap okudum.\" cümlesinde hangi ilişki vardır?",
        solutionLines: ["\"göre\" ve \"daha\" iki dönemi kıyaslıyor."],
        answer: "Karşılaştırma ilişkisi.",
      },
      miniConclusion: "Koşul bir şarta bağlıdır, karşılaştırma iki ögeyi kıyaslar. Şimdi cümlede doğrudan söylenmeyen örtülü anlama bakalım.",
      miniChallenge: {
        question: "\"Vakit buldukça kitap okur.\" cümlesinde hangi ilişki vardır?",
        answer: "Koşul (şart) ilişkisi.",
      },
    },
    {
      step: 7,
      title: "Örtülü (Dolaylı) Anlam",
      pattern: "rule-first",
      bridge: "\"Bugün de mi geç kaldın?\" cümlesi yalnızca bugünkü geç kalmayı mı anlatıyor?",
      rule: "Örtülü (dolaylı) anlam, cümlede DOĞRUDAN söylenmeyen ama SEZDİRİLEN iletidir.",
      why: [
        "Cümlenin yüzeyinde yalnızca bugünkü bir geç kalma sorusu vardır.",
        "Ama \"de mi\" ifadesi (\"yine mi\", \"bu kez de mi\" anlamında), konuşanın bunun İLK SEFER olmadığını düşündüğünü sezdirir.",
        "Bu ek bilgi cümlede açıkça YAZILMAMIŞTIR; okuyucunun cümlenin tonundan çıkarması gereken bir iletidir.",
      ],
      diagram: ImpliedMeaningDiagram(),
      diagramCaption: "\"Bugün de mi geç kaldın?\" → görünen: bugünkü soru. Örtülü: daha önce de geç kalmış.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Bu sınavda da mı aynı hatayı yaptın?\" cümlesi örtülü olarak neyi bildirir?",
        solutionLines: ["\"da mı\" ifadesi tekrarlanan bir durumu sezdiriyor."],
        answer: "Kişinin bu hatayı DAHA ÖNCE de yaptığını.",
      },
      miniConclusion: "Örtülü anlam sezdirilir, açıkça söylenmez. Şimdi bu ayrımı gerçek bir KPSS sorusunda, \"kesinlikle çıkarılır\" testinde uygulayalım.",
      miniChallenge: {
        question: "\"Yine mi unuttun?\" cümlesi örtülü olarak neyi sezdirir?",
        answer: "Kişinin daha önce de unuttuğunu.",
      },
    },
    {
      step: 8,
      title: "Cümleden Kesinlikle Çıkarılabilir mi?",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Ali, üç yıldır çalıştığı bu işten istifa etti.\" cümlesinden kesin olarak neler çıkarılabilir?",
      rule: "\"Cümleden kesinlikle çıkarılır\" tipi sorularda yalnızca AÇIKÇA söylenen bilgi kabul edilir; sezdirilen, yorumlanan veya varsayılan hiçbir bilgi KESİN sayılmaz.",
      why: [
        "Cümlede açıkça söylenenler: Ali'nin bu işte üç yıl çalıştığı ve istifa ettiğidir — bunlar kesindir.",
        "\"İşten memnun değildi\" gibi bir yorum ise cümlede YOKTUR; bu, okuyucunun kendi çıkarımıdır, cümlenin verdiği bilgi değildir.",
        "Bu tip sorularda en sık yapılan hata, mantıklı görünen ama METİNDE YAZMAYAN bir yorumu \"kesin\" sanmaktır.",
      ],
      diagram: DefiniteInferenceWorkedDiagram(),
      diagramCaption: "Kesin: iş 3 yıl sürmüş, istifa etmiş. Kesin değil: \"memnun değildi\" (bu bir yorumdur).",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Sabah erkenden yola çıkan otobüs, öğleden önce şehre ulaştı.\" cümlesinden kesin olarak ne çıkarılır?",
        solutionLines: ["Yalnızca açıkça söylenenler: sabah erken çıkış ve öğleden önce varış."],
        answer: "Otobüs sabah erken saatte yola çıkmış ve öğleden önce şehre ulaşmıştır.",
      },
      miniConclusion: "Kesin çıkarım yalnızca açıkça yazılana dayanır. Son olarak sitem, pişmanlık gibi duygu bildiren cümlelerin nasıl ayırt edildiğine bakalım.",
      miniChallenge: {
        question: "\"Kitabı okuyup masaya bıraktı.\" cümlesinden kişinin kitabı beğendiği kesin olarak çıkarılabilir mi?",
        answer: "Hayır — cümlede yalnızca okuma ve bırakma eylemleri var, beğeni belirtilmemiş.",
      },
    },
    {
      step: 9,
      title: "Duygu ve Tutum Bildiren Cümleler",
      pattern: "worked-question",
      bridge: "\"Hiç mi aramazsın?\" ile \"Keşke gelmeseydim.\" cümleleri aynı duyguyu mu taşır?",
      rule: "Duygu/tutum bildiren cümleler birbirine yakın görünse de FARKLI duyguları taşır: SİTEM karşıdakinin davranışından duyulan gücenmedir, PİŞMANLIK kişinin kendi geçmiş kararına üzülmesidir, ÖNERİ ise bir tavsiyedir.",
      why: [
        "\"Hiç mi aramazsın?\" cümlesi, karşıdaki kişinin davranışına (aramamasına) yönelik bir gücenmeyi, yani SİTEMİ anlatır.",
        "\"Keşke gelmeseydim\" cümlesi ise kişinin KENDİ geçmiş kararına duyduğu üzüntüyü, yani PİŞMANLIĞI anlatır.",
        "Bu duygular birbirine yakın göründüğünden (ikisi de olumsuz bir duygu içerir), hangi duygunun kime yönelik olduğuna (kendine mi, karşısındakine mi) bakmak ayrımı netleştirir.",
      ],
      diagram: EmotionAttitudeDiagram(),
      diagramCaption: "Sitem: karşıdakine gücenme. Pişmanlık: kendi kararına üzülme. Öneri: tavsiye.",
      example: {
        prompt: "\"Bu işi daha dikkatli yapsan iyi olur.\" cümlesi hangi duygu/tutumu bildirir?",
        solutionLines: ["Karşıdakine bir davranış değişikliği tavsiye ediliyor."],
        answer: "Öneri.",
      },
      miniConclusion: "Cümlede Anlam konusunu tamamladın! Nesnel-öznel ayrımından kesinliğe, cümleler arası anlam ilişkilerinden örtülü anlama ve duygu/tutum cümlelerine kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "\"Keşke daha erken başlasaydım.\" cümlesi hangi duyguyu bildirir?",
        answer: "Pişmanlık (kendi geçmiş kararına üzülme).",
      },
    },
  ],
  finalSummary: [
    "Nesnel cümle kanıtlanabilir; öznel cümle kişisel görüş bildirir (kanıtlanamaz).",
    "Cümlede sayı geçmesi onu otomatik nesnel yapmaz; değerlendirme varsa cümle özneldir.",
    "Kesin yargı kuşku bırakmaz; \"-meli/olabilir/sanırım/galiba\" olasılık/tahmin bildirir.",
    "Neden-sonuçta neden gerçekleşmiştir (\"-dığı için\"); amaç-sonuçta amaç henüz gerçekleşmemiştir (\"-mek için\").",
    "Koşulda bir şart sağlanmalıdır (\"-se/-dıkça\"); karşılaştırmada iki öge kıyaslanır (\"daha/en/göre/kadar\").",
    "Örtülü anlam doğrudan söylenmez, sezdirilir (\"bugün de mi\" → daha önce de olmuş).",
    "\"Kesinlikle çıkarılır\" sorularında yalnızca açıkça söylenen kabul edilir, yorum/sezdirilen kabul edilmez.",
    "Sitem karşıdakine gücenme, pişmanlık kendi kararına üzülme, öneri ise bir tavsiyedir.",
  ],
};
