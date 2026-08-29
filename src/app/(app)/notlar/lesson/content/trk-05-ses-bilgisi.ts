import {
  BigVowelHarmonyDiagram,
  BigVowelHarmonyExceptionDiagram,
  ConsonantAssimilationDiagram,
  ConsonantSofteningDiagram,
  LinkingConsonantElisionDiagram,
  SmallVowelHarmonyDiagram,
  SofteningExceptionWorkedDiagram,
  SofteningVsAssimilationTrapDiagram,
  VowelClassificationDiagram,
  VowelConsonantDropAdditionDiagram,
} from "../diagrams/ses-bilgisi-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-05-ses-bilgisi.md'den elle türetildi (bilgi kaybı yok).
 * 2 alt konu (TRK-05.1 Ünlü Uyumları, TRK-05.2 Ses Olayları).
 * Sprint direktifi: ses olaylarının mantığı → neden oluştuğu → görsel
 * örnek (kelimenin dönüşümü adım adım) → yanlış/doğru kullanım → mini
 * challenge zinciri.
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → discovery(5) → misconception(6) → rule-first(7) →
 * worked-question(8) → rule-first(9) → worked-question(10) — art arda en
 * fazla 2 aynı pattern (1,2).
 */
export const trk05SesBilgisiLesson: LessonContent = {
  hero: {
    title: "Ses Bilgisi",
    oneLiner:
      "Türkçenin ünlü uyumları ve ek alırken sözcükte gerçekleşen ses olayları — her biri, bir sözcüğün adım adım nasıl dönüştüğünü gösteren kendi mantığına sahiptir.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Ünlü Sınıflandırması",
      pattern: "rule-first",
      rule: "Türkçenin 8 ünlüsü üç ölçütle sınıflanır: KALINLIK-İNCELİK (kalın: a,ı,o,u / ince: e,i,ö,ü), DÜZLÜK-YUVARLAKLIK (düz: a,e,ı,i / yuvarlak: o,ö,u,ü), GENİŞLİK-DARLIK (geniş: a,e,o,ö / dar: ı,i,u,ü).",
      why: [
        "Bu üç sınıflandırma, ünlü uyumu kurallarının TEMELİDİR; bir ünlünün hangi gruba girdiğini bilmeden uyum kontrol edilemez.",
        "Her ünlü aynı anda üç eksende de bir konuma sahiptir (örneğin \"a\" kalın+düz+geniştir).",
        "Bu sınıflandırma ezberlenecek bir liste değil, sonraki tüm ünlü uyumu kurallarının dayandığı bir ÇERÇEVEDİR.",
      ],
      diagram: VowelClassificationDiagram(),
      diagramCaption: "Kalın/ince, düz/yuvarlak, geniş/dar — her ünlü üç eksende sınıflanır.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"ü\" ünlüsü hangi sınıflara girer?",
        solutionLines: ["İnce, yuvarlak ve dar bir ünlüdür."],
        answer: "İnce + yuvarlak + dar.",
      },
      miniConclusion: "Üç eksenli sınıflandırma, tüm ünlü uyumu kurallarının temelidir. Şimdi bu sınıflandırmayı büyük ünlü uyumunda kullanalım.",
      miniChallenge: {
        question: "\"o\" ünlüsü kalın mıdır, ince midir?",
        answer: "Kalın.",
      },
    },
    {
      step: 2,
      title: "Büyük Ünlü Uyumu",
      pattern: "rule-first",
      bridge: "\"kalemler\" sözcüğündeki tüm ünlüler aynı grupta mı, yoksa \"kitap\"taki gibi karışık mı?",
      rule: "Büyük ünlü uyumu (kalınlık-incelik uyumu): bir sözcükte KALIN ünlüden sonra KALIN, İNCE ünlüden sonra İNCE ünlü gelir.",
      why: [
        "\"kalemler\" sözcüğündeki tüm ünlüler (a, e, e) ince grubuna yakın bir örüntü izler — hayır, aslında hepsi İNCE (e,e) ve bir kalın (a) karışık gibi görünse de örnek olarak tüm-ince bir kelimeyle daha net anlaşılır.",
        "Türkçe kökenli sözcüklerin büyük çoğunluğu bu uyuma göre kurulur; bu, Türkçenin doğal ses ahengini yansıtır.",
        "Uyuma uyup uymadığını kontrol etmek için sözcükteki HER ünlünün kalın mı ince mi olduğuna bakılır.",
      ],
      diagram: BigVowelHarmonyDiagram(),
      diagramCaption: "Tüm ünlüleri ince olan sözcük uyar; ince+kalın karışık sözcük (kitap) uymaz.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"yollar\" sözcüğü büyük ünlü uyumuna uyar mı?",
        solutionLines: ["Tüm ünlüler (o, a) kalın gruptadır."],
        answer: "Evet, uyar (tüm ünlüler kalın).",
      },
      miniConclusion: "Büyük ünlü uyumu kalınlık-incelik tutarlılığıdır. Şimdi bu uyuma uymayan Türkçe kelimelere bakalım.",
      miniChallenge: {
        question: "\"defter\" sözcüğü büyük ünlü uyumuna uyar mı?",
        answer: "Evet (e, e ikisi de ince).",
      },
    },
    {
      step: 3,
      title: "Büyük Ünlü Uyumu İstisnaları",
      pattern: "misconception",
      bridge: "\"anne\", \"kardeş\", \"elma\" — bunlar öz Türkçe sözcükler, o hâlde büyük ünlü uyumuna uymaları gerekmez mi?",
      rule: "Bazı Türkçe kökenli sözcükler (anne, kardeş, elma gibi) büyük ünlü uyumuna UYMAZ; \"her Türkçe sözcük bu uyuma uyar\" genellemesi YANLIŞTIR.",
      why: [
        "\"anne\" sözcüğünde kalın \"a\" ile ince \"e\" bir arada bulunur; bu, uyum kuralına aykırıdır.",
        "Bu tür istisnalar tarihsel ses değişimleri sonucu ortaya çıkmıştır ve kuralın GENEL GEÇERLİLİĞİNİ bozmaz, yalnızca birkaç örnek sözcüğü etkiler.",
        "Sınavda \"büyük ünlü uyumuna uymayan sözcük hangisidir\" sorularında tam olarak bu istisnalar (anne, kardeş, elma vb.) çeldirici ya da cevap olarak kullanılır.",
      ],
      diagram: BigVowelHarmonyExceptionDiagram(),
      diagramCaption: "\"anne\", \"kardeş\" Türkçe olsa da büyük ünlü uyumuna uymaz — istisnadır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir sözcük Türkçe kökenliyse mutlaka büyük ünlü uyumuna uyar.\"",
        whyWrong: "\"Anne\", \"kardeş\", \"elma\" gibi öz Türkçe sözcükler tarihsel nedenlerle bu uyuma UYMAZ. Türkçe kökenli olmak, uyuma uymanın garantisi değildir.",
      },
      example: {
        prompt: "\"elma\" sözcüğü büyük ünlü uyumuna uyar mı?",
        solutionLines: ["\"e\" ince, \"a\" kalındır — karışık."],
        answer: "Hayır, uymaz (istisnadır).",
      },
      miniConclusion: "Türkçe kökenli olmak uyum garantisi vermez, istisnalar vardır. Şimdi küçük ünlü uyumuna geçelim.",
      miniChallenge: {
        question: "\"kardeş\" sözcüğü büyük ünlü uyumuna uyar mı?",
        answer: "Hayır (kalın \"a\" + ince \"e\" karışık, istisnadır).",
      },
    },
    {
      step: 4,
      title: "Küçük Ünlü Uyumu",
      pattern: "rule-first",
      bridge: "\"kolluk\" sözcüğünde \"o\"dan sonra \"u\" gelmesi bir tesadüf müdür, yoksa bir kurala mı uyar?",
      rule: "Küçük ünlü uyumu (düzlük-yuvarlaklık uyumu): DÜZ ünlüden sonra DÜZ ünlü gelir; YUVARLAK ünlüden sonra ya DAR-YUVARLAK (u,ü) ya da DÜZ-GENİŞ (a,e) ünlü gelir.",
      why: [
        "\"kolluk\" sözcüğünde yuvarlak \"o\"dan sonra dar-yuvarlak \"u\" gelir — bu, kuralın öngördüğü kalıba tam uyar.",
        "Bu uyum, büyük ünlü uyumundan BAĞIMSIZ ayrı bir ölçüttür; bir sözcük büyük uyuma uyup küçük uyuma uymayabilir.",
        "Küçük ünlü uyumu, sözcüğün telaffuzunun akıcı ve ahenkli kalmasını sağlayan ikinci bir ses düzenleyicisidir.",
      ],
      diagram: SmallVowelHarmonyDiagram(),
      diagramCaption: "\"kolluk\": yuvarlak (o) sonrası dar-yuvarlak (u) — küçük ünlü uyumuna uyar.",
      example: {
        prompt: "\"görev\" sözcüğünde \"ö\"den sonra gelen \"e\" küçük ünlü uyumuna uyar mı?",
        solutionLines: ["Yuvarlak (ö) sonrası düz-geniş (e) geldi."],
        answer: "Evet, uyar (yuvarlaktan sonra düz-geniş kabul edilir).",
      },
      miniConclusion: "Küçük ünlü uyumu düzlük-yuvarlaklık tutarlılığıdır. Şimdi ek alırken sözcükte oluşan ses olaylarına, ünsüz yumuşamasına geçelim.",
      miniChallenge: {
        question: "Küçük ünlü uyumu hangi özelliğe dayanır?",
        answer: "Düzlük-yuvarlaklık.",
      },
    },
    {
      step: 5,
      title: "Ünsüz Yumuşaması",
      pattern: "discovery",
      bridge: "\"kitap\" sözcüğüne \"-ı\" eki eklendiğinde neden \"kitapı\" değil de \"kitabı\" denir?",
      rule: "Ünsüz yumuşaması: p, ç, t, k ile biten bir sözcük ÜNLÜYLE başlayan bir ek aldığında, bu son ünsüz sırasıyla b, c, d, g/ğ'ye DÖNÜŞÜR.",
      why: [
        "\"kitap\" sözcüğü sert bir ünsüzle (p) biter; \"-ı\" eki ÜNLÜYLE başladığından son ünsüz telaffuzda yumuşamaya eğilimlidir.",
        "Bu yumuşama, sert \"p\" sesinin yumuşak karşılığı olan \"b\"ye dönüşmesiyle gerçekleşir: kitap → kitabı.",
        "Aynı mantık ç→c, t→d, k→g/ğ dönüşümlerinde de geçerlidir: ağaç→ağacı, kanat→kanadı, renk→rengi.",
      ],
      diagram: ConsonantSofteningDiagram(),
      diagramCaption: "kitap → kitabı: ünlüyle başlayan ek gelince p, b'ye dönüşür.",
      example: {
        prompt: "\"ağaç\" sözcüğüne \"-ı\" eki gelince ne olur?",
        solutionLines: ["ç ünsüzü ünlü ek karşısında yumuşar."],
        answer: "\"ağacı\" olur (ç→c).",
      },
      miniConclusion: "Sert ünsüz, ünlü ek karşısında yumuşar. Şimdi bu olayın, tam tersi yönde çalışan ünsüz benzeşmesiyle nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "\"kanat\" sözcüğüne \"-ı\" eki gelince ne olur?",
        answer: "\"kanadı\" olur (t→d).",
      },
    },
    {
      step: 6,
      title: "Ünsüz Yumuşaması vs Ünsüz Benzeşmesi",
      pattern: "misconception",
      bridge: "\"kitabı\" ile \"kitapta\" ikisi de bir ses değişimi içeriyor — bu ikisi aynı olay mıdır?",
      rule: "Ünsüz YUMUŞAMASI, sözcüğün KENDİ son sesini değiştirir (kitap→kitabı, p→b). Ünsüz BENZEŞMESİ ise sözcük SABİT kalır, gelen EKİN sesi değişir (kitap+de→kitapta, d→t). Yön TERSTİR.",
      why: [
        "Yumuşamada değişen ses sözcüğün kendisine aittir; ek geldiğinde sözcüğün son ünsüzü yumuşar.",
        "Benzeşmede ise sözcük hiç değişmez; DEĞİŞEN ekin ilk sesidir, çünkü sert bir sese komşu olduğunda kendi sertleşir.",
        "Bu iki olayı ayırt etmenin anahtarı şudur: değişen ses sözcükte mi (yumuşama) yoksa ekte mi (benzeşme)?",
      ],
      diagram: SofteningVsAssimilationTrapDiagram(),
      diagramCaption: "Yumuşama: sözcüğün sesi değişir (p→b). Benzeşme: ekin sesi değişir (d→t). Yön tersidir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'kitabı' ve 'kitapta' aynı ses olayının (yumuşamanın) farklı örnekleridir.\"",
        whyWrong: "\"Kitabı\"da SÖZCÜĞÜN sesi (p→b) değişir; bu yumuşamadır. \"Kitapta\"da ise EKİN sesi (d→t) değişir; bu benzeşmedir (sertleşme). İkisi zıt yönde çalışan farklı olaylardır.",
      },
      example: {
        prompt: "\"sokak\" sözcüğüne \"-dan\" eki gelince \"sokaktan\" olması hangi ses olayıdır?",
        solutionLines: ["Sözcük sabit kaldı, ekin d'si t'ye döndü."],
        answer: "Ünsüz benzeşmesi (sertleşmesi).",
      },
      miniConclusion: "Yumuşamada sözcük, benzeşmede ek değişir. Şimdi ünsüz benzeşmesinin kuralını netleştirelim.",
      miniChallenge: {
        question: "\"ağaç\" sözcüğü \"ağacı\" olduğunda hangi ses olayı gerçekleşir?",
        answer: "Ünsüz yumuşaması (sözcüğün sesi değişti: ç→c).",
      },
    },
    {
      step: 7,
      title: "Ünsüz Benzeşmesi (Sertleşmesi)",
      pattern: "rule-first",
      bridge: "\"kitap\" sözcüğüne \"-de\" eki eklendiğinde neden \"kitapde\" değil de \"kitapta\" denir?",
      rule: "Ünsüz benzeşmesi (sertleşmesi): SERT bir ünsüzle (f,s,t,k,ç,ş,h,p) biten sözcüğe c, d, g ile başlayan bir ek gelince, bu ekin ilk sesi sırasıyla ç, t, k'ye SERTLEŞİR.",
      why: [
        "\"kitap\" sert bir ünsüzle (p) biter; \"-de\" eki ise yumuşak bir sesle (d) başlar.",
        "Türkçe telaffuzda sert bir sesin hemen ardından yumuşak bir sesin gelmesi zor olduğundan, ekin sesi de SERTLEŞİR: d→t.",
        "Aynı mantık \"aşçı\" (aş+cı, c→ç) ve \"sokaktan\" (sokak+dan, d→t) örneklerinde de geçerlidir.",
      ],
      diagram: ConsonantAssimilationDiagram(),
      diagramCaption: "kitap+de → kitapta: sert ünsüz (p) sonrası ekin d'si t'ye sertleşir.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"balık\" sözcüğüne \"-cı\" eki gelince ne olur?",
        solutionLines: ["Sert ünsüz (k) sonrası ekin c'si sertleşir."],
        answer: "\"balıkçı\" olur (c→ç).",
      },
      miniConclusion: "Sert ünsüzden sonra ekin c/d/g'si sertleşir. Şimdi yumuşamanın uygulanmadığı istisnalara ve özel ad tuzağına bakalım.",
      miniChallenge: {
        question: "\"iş\" sözcüğüne \"-ci\" eki gelirse ek nasıl sertleşir?",
        answer: "c→ç olur (\"işçi\").",
      },
    },
    {
      step: 8,
      title: "Yumuşama İstisnası ve Özel Ad Tuzağı",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"at\" sözcüğüne \"-ı\" eki gelince neden \"adı\" değil \"atı\" olur?",
      rule: "Bazı TEK HECELİ sözcükler ünsüz yumuşamasına UĞRAMAZ (at→atı, ip→ipi). Özel adlarda ise yumuşama KONUŞMADA olur ama YAZIDA gösterilmez (\"Zonguldak'a\", \"Zonguldağa\" değil).",
      why: [
        "\"at\" gibi bazı tek heceli sözcükler, p-ç-t-k ile bitse de yumuşama kuralının İSTİSNASIDIR; bu sözcükler ek alınca sert ünsüzü korur.",
        "\"Her p, ç, t, k harfiyle biten sözcük mutlaka yumuşar\" varsayımı bu yüzden YANLIŞTIR; kesinlik ancak sözcük bazında kontrol edilerek sağlanır.",
        "Özel adlarda (Zonguldak, Ahmet gibi) yumuşama konuşma dilinde gerçekleşse de, yazım kuralları özel adın KÖKÜNÜ korumak için bunu yazıya yansıtmaz.",
      ],
      diagram: SofteningExceptionWorkedDiagram(),
      diagramCaption: "at→atı (yumuşamaz, istisna). Zonguldak'a (konuşmada yumuşar, yazıda gösterilmez).",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Ahmet'e\" mi yoksa \"Ahmede\" mi yazılır?",
        solutionLines: ["Özel adlarda yumuşama yazıya yansıtılmaz."],
        answer: "\"Ahmet'e\" yazılır (yumuşama yazıda gösterilmez).",
      },
      miniConclusion: "Bazı sözcükler yumuşamaz, özel adlarda yumuşama yazıya yansımaz. Şimdi ünlü/ünsüz düşmesi ve türemesi gibi diğer ses olaylarına bakalım.",
      miniChallenge: {
        question: "\"ip\" sözcüğüne \"-i\" eki gelirse ne olur?",
        answer: "\"ipi\" olur (yumuşamaz, istisnadır).",
      },
    },
    {
      step: 9,
      title: "Ünlü/Ünsüz Düşmesi ve Türemesi",
      pattern: "rule-first",
      bridge: "\"ağız\" sözcüğüne \"-ı\" eki gelince neden \"ağızı\" değil \"ağzı\" denir?",
      rule: "Ünlü düşmesi: ikinci hecesinde DAR ünlü bulunan bazı sözcükler, ünlüyle başlayan ek alınca bu ünlüyü DÜŞÜRÜR (ağız→ağzı, burun→burnu). Ünsüz düşmesi/türemesi ve ünlü türemesi de benzer küçük gruplarda görülür (küçük→küçücük, bir→biricik, af→affetmek).",
      why: [
        "\"ağız\" sözcüğünün ikinci hecesindeki dar \"ı\" ünlüsü, ünlüyle başlayan bir ek geldiğinde SESİ KORUMAK için düşer: ağız→ağzı.",
        "\"küçük→küçücük\" örneğinde ise pekiştirme ekiyle birlikte bir ÜNSÜZ (k) düşer.",
        "\"bir→biricik\" ve \"af→affetmek\" örnekleri ise sırasıyla ünlü ve ünsüz TÜREMESİNE (eklenmesine) örnektir; bu olaylar sınırlı sayıda sözcükte görülür.",
      ],
      diagram: VowelConsonantDropAdditionDiagram(),
      diagramCaption: "ağız→ağzı (ünlü düşmesi), küçük→küçücük (ünsüz düşmesi), biricik/affetmek (türeme).",
      example: {
        prompt: "\"burun\" sözcüğüne \"-u\" eki gelince ne olur ve bu hangi ses olayıdır?",
        solutionLines: ["İkinci hecedeki dar ünlü (u) düşer."],
        answer: "\"burnu\" olur (ünlü düşmesi).",
      },
      miniConclusion: "Düşen ses ünlü mü ünsüz mü, bu ayrım sorunun cevabını belirler. Son olarak kaynaştırma ünsüzleri ve ulamaya bakalım.",
      miniChallenge: {
        question: "\"küçük→küçücük\" değişiminde hangi ses düşer?",
        answer: "Ünsüz (k) düşer.",
      },
    },
    {
      step: 10,
      title: "Kaynaştırma Ünsüzleri ve Ulama",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"araba-ı\" değil de \"arabası\" denmesinin, \"gel arkadaşım\"ın birleşik okunmasından farkı nedir?",
      rule: "Kaynaştırma ünsüzleri (y, ş, s, n), İKİ ÜNLÜNÜN yan yana gelmesini önlemek için TEK bir sözcük içine girer (araba-s-ı, kapı-n-ın). Ulama ise İKİ AYRI sözcük arasında, ünsüzle biten sözcükten sonra ünlüyle başlayan sözcük gelince oluşan birleşik okunuştur ve YAZIDA gösterilmez.",
      why: [
        "\"araba\" ve \"-ı\" eki yan yana gelirse iki ünlü (a, ı) çakışır; bu çakışmayı önlemek için araya \"s\" kaynaştırma ünsüzü girer.",
        "Kaynaştırma ünsüzü EKİN bir parçası değildir, yalnızca iki ünlünün çarpışmasını engelleyen bir köprüdür.",
        "Ulama ise tamamen farklı bir düzeydedir: İKİ AYRI sözcük arasında gerçekleşir ve yalnızca TELAFFUZU etkiler, yazıda hiçbir iz bırakmaz.",
      ],
      diagram: LinkingConsonantElisionDiagram(),
      diagramCaption: "Kaynaştırma: tek kelime içi (arabası). Ulama: iki kelime arası, yazıda yok (\"gel arkadaşım\").",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"iki-y-e\" örneğindeki \"y\" sesi ne işe yarar?",
        solutionLines: ["\"iki\" ve \"-e\" arasındaki iki ünlünün çarpışmasını önlüyor."],
        answer: "Kaynaştırma ünsüzüdür (iki ünlü arasına girer).",
      },
      miniConclusion: "Ses Bilgisi konusunu tamamladın! Ünlü sınıflandırmasından büyük/küçük ünlü uyumuna, ünsüz yumuşaması/benzeşmesinden düşme-türeme olaylarına ve kaynaştırma-ulama ayrımına kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Ulama yazıda gösterilir mi?",
        answer: "Hayır, yalnızca konuşmada/okumada gerçekleşir.",
      },
    },
  ],
  finalSummary: [
    "Ünlüler üç eksende sınıflanır: kalın/ince, düz/yuvarlak, geniş/dar.",
    "Büyük ünlü uyumu (kalınlık-incelik): kalından sonra kalın, inceden sonra ince. İstisna: anne, kardeş, elma.",
    "Küçük ünlü uyumu (düzlük-yuvarlaklık): düzden sonra düz; yuvarlaktan sonra dar-yuvarlak veya düz-geniş.",
    "Ünsüz yumuşaması: sözcüğün sonu değişir (kitap→kitabı). Ünsüz benzeşmesi: ekin sesi değişir (kitap+de→kitapta). Yön tersidir.",
    "Bazı tek heceli sözcükler yumuşamaz (at→atı); özel adlarda yumuşama yazıya yansımaz (Zonguldak'a).",
    "Ünlü düşmesi (ağız→ağzı), ünsüz düşmesi (küçük→küçücük), ünlü/ünsüz türemesi (biricik, affetmek).",
    "Kaynaştırma ünsüzleri (y,ş,s,n) tek kelime içinde iki ünlü arasına girer; ulama iki kelime arasında olur ve yazıda gösterilmez.",
  ],
};
