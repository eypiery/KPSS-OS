import {
  CopulaDiagram,
  FinalVerbAnalysisWorkedDiagram,
  NarrativeMoodsDiagram,
  NarrativeVsWishTrapDiagram,
  PassiveVsReflexiveTrapDiagram,
  VerbalNounIntroDiagram,
  VerbalNounTypesDiagram,
  VerbVsVerbalNounTrapDiagram,
  VoiceObjectDiagram,
  VoiceSubjectDiagram,
  WishMoodsDiagram,
} from "../diagrams/fiiller-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-10-fiiller.md'den elle türetildi (bilgi kaybı yok).
 * 4 alt konu (Kip ve Kişi, Ek Fiil, Fiilimsiler, Fiilde Çatı). 11 bölümle
 * işlendi. Pattern sırası: rule-first(1) → rule-first(2) →
 * misconception(3) → rule-first(4) → discovery(5) → rule-first(6) →
 * misconception(7) → rule-first(8) → misconception(9) → rule-first(10) →
 * worked-question(11) — art arda en fazla 2 aynı pattern (1,2).
 */
export const trk10FiillerLesson: LessonContent = {
  hero: {
    title: "Fiiller",
    oneLiner:
      "Fiil yalnızca \"ne yaptı\" değildir — kipiyle ZAMANI, çatısıyla ÖZNE-NESNE ilişkisini, fiilimsileriyle başka sözcük türlerine dönüşme gücünü taşır.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Haber Kipleri: Zaman Bildiren Kipler",
      pattern: "rule-first",
      rule: "Haber (bildirme) kipleri, eylemin NE ZAMAN gerçekleştiğini bildirir. Beş türü vardır: di'li geçmiş (geldi), miş'li geçmiş (gelmiş), şimdiki zaman (geliyor), gelecek zaman (gelecek), geniş zaman (gelir).",
      why: [
        "Her haber kipi, konuşma anına göre eylemin zaman içindeki yerini kesin olarak belirtir.",
        "di'li geçmiş görülen/kesin bilinen bir geçmişi, miş'li geçmiş ise başkasından duyulan/sonradan fark edilen bir geçmişi anlatır.",
        "Bu beş kip birbirinin yerine geçmez; her biri farklı bir zaman bilgisi taşır.",
      ],
      diagram: NarrativeMoodsDiagram(),
      diagramCaption: "di'li, miş'li, şimdiki, gelecek, geniş — beşi de eylemin NE ZAMAN olduğunu bildirir.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Dün pazara gitmiş.\" cümlesindeki kip nedir?",
        solutionLines: ["Konuşan olayı görmemiş, başkasından duymuş veya sonradan fark etmiş."],
        answer: "Miş'li geçmiş zaman (haber kipi).",
      },
      miniConclusion: "Haber kipleri zaman bildirir. Şimdi zaman bildirmeyen, dilek bildiren kiplere bakalım.",
      miniChallenge: {
        question: "\"Yarın gelecek.\" cümlesindeki kip nedir?",
        answer: "Gelecek zaman (haber kipi).",
      },
    },
    {
      step: 2,
      title: "Dilek Kipleri: Tasarı Bildiren Kipler",
      pattern: "rule-first",
      bridge: "\"Gelse.\" cümlesinde eylem gerçekleşti mi, ne zaman oldu?",
      rule: "Dilek (tasarlama) kipleri ZAMAN bildirmez, bir TASARI/DUYGU bildirir. Dört türü vardır: istek (gele), şart/dilek-şart (gelse), gereklilik (gelmeli), emir (gel — kişi eki dışında ek almaz).",
      why: [
        "\"Gelse\" cümlesine \"ne zaman geldi?\" diye sorulamaz, çünkü eylem henüz gerçekleşmemiştir; bu bir şart/dilektir.",
        "Gereklilik kipi bir zorunluluğu (gelmeli = gelmesi gerekir), emir kipi ise doğrudan bir buyruğu bildirir.",
        "Dilek kipleri kişiye göre çekimlenir ama zaman ekleri almaz; bu, haber kiplerinden en temel farklarıdır.",
      ],
      diagram: WishMoodsDiagram(),
      diagramCaption: "İstek, şart, gereklilik, emir — dördü de ZAMAN değil bir TASARI bildirir.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Erken yatmalısın.\" cümlesindeki kip nedir?",
        solutionLines: ["Bir zorunluluk/öneri bildiriyor, zaman bildirmiyor."],
        answer: "Gereklilik kipi (dilek kipi).",
      },
      miniConclusion: "Dilek kipleri zaman değil tasarı bildirir. Şimdi bu iki kip grubunun nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "\"Keşke gelse.\" cümlesindeki \"gelse\" hangi kiptir?",
        answer: "Dilek-şart kipi.",
      },
    },
    {
      step: 3,
      title: "Haber Kipi vs Dilek Kipi Karışıklığı",
      pattern: "misconception",
      bridge: "\"Geldi.\" ile \"Gelse.\" ikisi de fiil çekimi — aynı kip grubunda mı?",
      rule: "Bir kipin haber mi dilek mi olduğunu anlamanın testi: cümleye \"NE ZAMAN oldu?\" sorusu makul bir cevapla sorulabiliyorsa HABER kipidir; sorulamıyorsa (henüz gerçekleşmediği için) DİLEK kipidir.",
      why: [
        "\"Geldi.\" cümlesine \"ne zaman geldi?\" sorusu anlamlı bir cevap alır (dün, biraz önce) — bu HABER kipidir.",
        "\"Gelse.\" cümlesine aynı soru sorulamaz, çünkü eylem henüz gerçekleşmiş bir olay değil, bir tasarıdır — bu DİLEK kipidir.",
        "Bu karışıklık en çok gereklilik ve şart kiplerinin gelecek zamanla karıştırılmasında ortaya çıkar; ikisi de gelecekle ilgili görünse de gereklilik/şart ZAMAN değil TASARI bildirir.",
      ],
      diagram: NarrativeVsWishTrapDiagram(),
      diagramCaption: "\"Geldi.\" (zaman var → haber) vs \"Gelse.\" (zaman yok → dilek).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'Gelmeli' ve 'gelecek' ikisi de ileriye dönük olduğu için aynı kip grubundadır.\"",
        whyWrong: "\"Gelecek\" kesin bir ZAMAN bildirir (haber kipi); \"gelmeli\" ise bir ZORUNLULUK/TASARI bildirir, zaman belirtmez (dilek kipi). İkisi farklı kip gruplarındandır.",
      },
      example: {
        prompt: "\"Sınava girmeli.\" ile \"Sınava girecek.\" aynı kip grubunda mıdır?",
        solutionLines: ["Biri zorunluluk (tasarı), diğeri kesin zaman bildiriyor."],
        answer: "Hayır — \"girmeli\" dilek (gereklilik), \"girecek\" haber (gelecek zaman) kipidir.",
      },
      miniConclusion: "\"Ne zaman oldu?\" sorusu haber kipini, cevapsızlığı dilek kipini gösterir. Şimdi isimleri yükleme dönüştüren ek fiile bakalım.",
      miniChallenge: {
        question: "\"Ders çalışmalıyım.\" cümlesindeki kip haber midir dilek midir?",
        answer: "Dilek kipi (gereklilik) — zaman değil zorunluluk bildiriyor.",
      },
    },
    {
      step: 4,
      title: "Ek Fiil: İki Görev",
      pattern: "rule-first",
      bridge: "\"Öğrenciyim.\" ve \"Geliyordu.\" cümlelerinde \"-im\" ve \"-du\" hangi işi yapıyor?",
      rule: "Ek fiil (\"i-\" fiili: -imiş, -idi, -ise, -dir) iki görev üstlenir: (1) İSİMLERİ YÜKLEM yapar (öğrenci + yim → öğrenciyim), (2) basit çekimli bir fiili BİRLEŞİK ZAMANLI yapar (geliyor + du → geliyordu).",
      why: [
        "\"Öğrenci\" tek başına bir isimdir, yüklem olamaz; ek fiil eklenince (\"öğrenciyim\") isim yükleme dönüşür.",
        "\"Geliyor\" zaten çekimli bir fiildir (şimdiki zaman); üzerine ek fiilin geçmiş biçimi (-di) eklenince \"geliyordu\" (hikâye birleşik zamanı) oluşur.",
        "Ek fiilin dört biçimi vardır: -di (hikâye), -miş (rivayet), -se (şart), -dir (ki, pekiştirme/tahmin) — bunlar basit zamanlı fiile eklenince birleşik zaman oluşturur.",
      ],
      diagram: CopulaDiagram(),
      diagramCaption: "öğrenciyim (isim → yüklem) ve geliyordu (basit fiil → birleşik zaman) — ek fiilin iki görevi.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Yorgundur artık.\" cümlesindeki \"-dir\" ek fiili hangi görevdedir?",
        solutionLines: ["\"Yorgun\" bir sıfat/isim, ek fiil onu yükleme (tahmin bildirerek) dönüştürüyor."],
        answer: "İsmi (sıfatı) yüklem yapma görevi.",
      },
      miniConclusion: "Ek fiil isimleri yükleme, basit fiili birleşik zamana çevirir. Şimdi fiilden türeyip yüklem OLAMAYAN bir sözcük grubuna, fiilimsiye geçelim.",
      miniChallenge: {
        question: "\"Koşuyormuş.\" cümlesindeki \"-muş\" hangi ek fiil biçimidir?",
        answer: "Rivayet birleşik zamanı yapan ek fiil (-miş).",
      },
    },
    {
      step: 5,
      title: "Fiilimsi Keşfi: Yüklem Olamayan Fiil Türevi",
      pattern: "discovery",
      bridge: "\"Gelen adam gitti.\" cümlesinde \"gelen\" cümlenin yüklemi midir?",
      rule: "\"Gelen\" fiilden türemiştir ama cümlenin yüklemi DEĞİLDİR — yüklem \"gitti\"dir. \"Gelen\", \"adam\"ı nitelemek için kullanılan bir FİİLİMSİdir: fiilden türer, isim/sıfat/zarf gibi görev yapar, ama YÜKLEM OLAMAZ ve kip-kişi eki ALAMAZ.",
      why: [
        "Cümlenin gerçek yüklemi her zaman kip ve kişi eki taşıyan sözcüktür; \"gitti\" bunu karşılar, \"gelen\" karşılamaz.",
        "\"Gelen\" sözcüğüne \"gelen-di\" ya da \"gelen-im\" gibi bir kip-kişi eki eklenemez; bu, onun fiilimsi olduğunun kanıtıdır.",
        "Fiilimsiler fiil kökünden türedikleri için fiil ANLAMINI taşırlar ama cümle içinde isim, sıfat ya da zarf gibi GÖREV yaparlar.",
      ],
      diagram: VerbalNounIntroDiagram(),
      diagramCaption: "\"gelen adam\": yüklem \"gitti\"dir, \"gelen\" fiilimsidir — kip-kişi eki alamaz.",
      example: {
        prompt: "\"Koşan çocuk düştü.\" cümlesinde yüklem hangisidir, \"koşan\" mı \"düştü\" mü?",
        solutionLines: ["Kip-kişi eki taşıyan sözcük yüklemdir; \"koşan\" bunu taşımaz."],
        answer: "\"Düştü\" yüklemdir; \"koşan\" fiilimsidir.",
      },
      miniConclusion: "Fiilimsi fiilden türer ama yüklem olamaz. Şimdi fiilimsilerin üç türüne bakalım.",
      miniChallenge: {
        question: "Bir sözcüğün fiilimsi olduğunu hangi test gösterir?",
        answer: "Kip-kişi eki alamaması ve yüklem olamaması.",
      },
    },
    {
      step: 6,
      title: "Fiilimsi Türleri",
      pattern: "rule-first",
      bridge: "\"koşmak\", \"gelen\", \"koşarak\" — üçü de fiilden türedi ama farklı görevlerde.",
      rule: "Fiilimsinin üç türü vardır: İSİM-FİİL isim gibi davranır (-mek/-ma/-ış: koşmak, gelme, gidiş); SIFAT-FİİL (ortaç) isim gibi bir varlığı niteler (-en/-ecek/-dik/-miş/-r/-mez: gelen, okunacak); ZARF-FİİL (ulaç) fiili zarf gibi etkiler (-ip/-erek/-ince/-ken/-meden/-dikçe: koşarak, görünce).",
      why: [
        "İsim-fiil ekleri (-mek/-ma/-ış), fiili doğrudan bir İSİM olarak kullanılabilir hâle getirir: \"Koşmak sağlıklıdır.\"",
        "Sıfat-fiil ekleri, fiili bir varlığı NİTELEYEN sıfat gibi kullanır: \"gelen adam\", \"okunacak kitap\".",
        "Zarf-fiil ekleri, fiili başka bir fiile bağlı ZARF gibi kullanır: \"Koşarak geldi\" (nasıl geldi?).",
      ],
      diagram: VerbalNounTypesDiagram(),
      diagramCaption: "İsim-fiil (-mek/-ma/-ış), sıfat-fiil (-en/-ecek/-dik/-miş), zarf-fiil (-ip/-erek/-ince).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Yazmadan konuşma.\" cümlesindeki \"yazmadan\" hangi fiilimsi türüdür?",
        solutionLines: ["\"Konuşma\" fiiline bağlı, \"nasıl/ne zaman\" bildiriyor."],
        answer: "Zarf-fiil (-madan).",
      },
      miniConclusion: "İsim-fiil isim gibi, sıfat-fiil sıfat gibi, zarf-fiil zarf gibi davranır. Şimdi fiil ile fiilimsinin en sık karıştırıldığı noktaya bakalım.",
      miniChallenge: {
        question: "\"Okunacak kitap\" ifadesindeki \"okunacak\" hangi fiilimsi türüdür?",
        answer: "Sıfat-fiil (-ecek).",
      },
    },
    {
      step: 7,
      title: "Fiil vs Fiilimsi ve -ma Ekinin Tuzağı",
      pattern: "misconception",
      bridge: "\"Geldi.\" ile \"gelince\" ikisi de fiilden türedi; ikisi de fiil midir?",
      rule: "\"Geldi\" kip-kişi eki taşıdığı için gerçek bir FİİLDİR ve yüklem olabilir. \"Gelince, gelen\" gibi sözcükler ise kip-kişi eki ALAMADIĞI için FİİLİMSİDİR. Ayrıca \"-ma/-me\" eki İKİ farklı görevde bulunabilir: isim-fiil (\"gelme\" = gelmek, isim) ya da olumsuzluk eki (\"gelme!\" = gelmemesi için emir) — bu ikisi karıştırılmamalıdır.",
      why: [
        "\"Geldi\" hem kip (di'li geçmiş) hem kişi eki taşır ve tek başına yüklem olabilir; bu onu FİİL yapar.",
        "\"Gelince/gelen\" hiçbir kip-kişi eki taşımaz ve yüklem olamaz; bu onları FİİLİMSİ yapar.",
        "\"Erken gelme bize yeter\" (isim-fiil, \"gelme\" = gelmen) ile \"Erken gelme!\" (olumsuz emir, \"gel-me\" = gelmemeni istiyorum) aynı yazılsa da tamamen farklı yapılardır; ayrım cümledeki ANLAMA bakılarak yapılır.",
      ],
      diagram: VerbVsVerbalNounTrapDiagram(),
      diagramCaption: "\"Geldi\" (fiil, kip-kişi eki var) vs \"gelince/gelen\" (fiilimsi) vs \"gelme\" (isim-fiil ≠ olumsuz emir).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Fiilden türeyen her sözcük fiildir, çünkü fiil köküne dayanır.\"",
        whyWrong: "Fiil kökünden türese de kip-kişi eki alamayan ve yüklem olamayan sözcükler (gelen, gelince, gelmek) FİİLİMSİDİR, fiil değildir. Yalnız kip-kişi eki taşıyan ve yüklem olabilen sözcük gerçek fiildir.",
      },
      example: {
        prompt: "\"Sabah erken kalkma bana zor geliyor.\" cümlesindeki \"kalkma\" isim-fiil midir olumsuz emir midir?",
        solutionLines: ["\"Zor geliyor\" ifadesinin öznesi olarak kullanılmış, bir eylemi isimlendiriyor."],
        answer: "İsim-fiil (\"kalkmak\" anlamında, öznedir).",
      },
      miniConclusion: "Fiil kip-kişi eki taşır ve yüklem olur; fiilimsi olamaz. -ma eki bağlama göre isim-fiil ya da olumsuzluktur. Şimdi fiilin özne ile ilişkisini belirleyen çatıya geçelim.",
      miniChallenge: {
        question: "\"Yavaş yürüme, geç kalırız.\" cümlesindeki \"yürüme\" isim-fiil midir olumsuzluk mudur?",
        answer: "Olumsuzluk eki (\"yürüme!\" = yavaş yürümemeni istiyorum, emir kipi olumsuzu).",
      },
    },
    {
      step: 8,
      title: "Çatı: Özne-Yüklem İlişkisi",
      pattern: "rule-first",
      bridge: "\"yazdı\", \"yazıldı\", \"yıkandı\", \"bakıştılar\" — özne ile yüklem arasındaki ilişki her birinde aynı mı?",
      rule: "Fiil çatısının özne yönü dört türe ayrılır: ETKEN (özne işi kendi yapar: yazdı), EDİLGEN (özne işi yapan belli değildir, işten etkilenir: yazıldı), DÖNÜŞLÜ (özne işi kendine yapar: yıkandı), İŞTEŞ (özne işi başkasıyla birlikte/karşılıklı yapar: bakıştılar).",
      why: [
        "Etken çatıda özne bizzat İŞİ YAPANDIR: \"Ali mektubu yazdı.\"",
        "Edilgen çatıda özne işi yapan değil, işten ETKİLENENDİR ve işi yapan çoğu zaman belirtilmez: \"Mektup yazıldı.\"",
        "Dönüşlü çatıda özne işi hem yapar hem kendisi etkilenir: \"Çocuk yıkandı\" (kendini yıkadı); işteş çatıda ise özne işi bir başkasıyla karşılıklı yapar: \"Bakıştılar.\"",
      ],
      diagram: VoiceSubjectDiagram(),
      diagramCaption: "Etken (yazdı), edilgen (yazıldı), dönüşlü (yıkandı), işteş (bakıştılar) — özne-yüklem ilişkisi.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Mektuplaştılar.\" cümlesindeki çatı nedir?",
        solutionLines: ["Özne, işi bir başkasıyla karşılıklı yapıyor."],
        answer: "İşteş çatı.",
      },
      miniConclusion: "Çatının özne yönü işi kimin yaptığını gösterir. Şimdi en sık karıştırılan iki çatıya, edilgen ve dönüşlüye bakalım.",
      miniChallenge: {
        question: "\"Kapı açıldı.\" cümlesindeki çatı nedir?",
        answer: "Edilgen çatı (işi yapan belirtilmemiş).",
      },
    },
    {
      step: 9,
      title: "Edilgen vs Dönüşlü Çatı Karışıklığı",
      pattern: "misconception",
      bridge: "\"Çamaşır yıkandı.\" ile \"Çocuk yıkandı.\" ikisinde de aynı ek (-in) var — aynı çatı mıdır?",
      rule: "Edilgen ve dönüşlü çatı AYNI EKİ (-in/-il gibi) alabilir; ikisi ekle değil, ANLAMLA ayrılır. Edilgen: özneye işi YAPAN belirsiz/başkasıdır (Çamaşır yıkandı → biri yıkadı). Dönüşlü: özne işi KENDİNE yapar (Çocuk yıkandı → kendini yıkadı).",
      why: [
        "\"Çamaşır\" kendi kendini yıkayamayacağı için \"çamaşır yıkandı\" cümlesinde işi yapan mutlaka BAŞKA biridir — bu EDİLGENDİR.",
        "\"Çocuk\" kendi kendini yıkayabileceği için \"çocuk yıkandı\" cümlesinde özne hem işi yapan hem işten etkilenendir — bu DÖNÜŞLÜDÜR.",
        "Bu yüzden \"-in/-il\" ekini görünce hemen edilgen dememeli, önce \"özne işi kendine mi yapıyor, başkası mı yapıyor?\" sorusu sorulmalıdır.",
      ],
      diagram: PassiveVsReflexiveTrapDiagram(),
      diagramCaption: "\"Çamaşır yıkandı\" (edilgen: biri yıkadı) vs \"Çocuk yıkandı\" (dönüşlü: kendini yıkadı).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'-in/-il' eki gördüğüm her fiil edilgen çatılıdır.\"",
        whyWrong: "Bu ek hem edilgen (Çamaşır yıkandı) hem dönüşlü (Çocuk yıkandı) çatı yapabilir. Ayrım ekte değil, öznenin işi kendine mi yoksa başkası mı yaptığı ANLAMINDADIR.",
      },
      example: {
        prompt: "\"Yeni köprü yapıldı.\" ile \"Kedi gerinip yıkandı.\" aynı çatı mıdır?",
        solutionLines: ["Köprü kendini yapamaz (başkası yapar); kedi kendini yıkar."],
        answer: "Hayır — \"yapıldı\" edilgen, \"yıkandı\" (kedi için) dönüşlü çatıdır.",
      },
      miniConclusion: "Aynı ek edilgen de dönüşlü de olabilir; ayrım anlamdadır. Şimdi çatının nesneyle ilişkisine geçelim.",
      miniChallenge: {
        question: "\"Saçları tarandı.\" cümlesi kendi saçını mı tarıyor, başkası mı tarıyor belirsizse hangi çatıdır?",
        answer: "Edilgen çatı (işi yapan belirsiz/başkası).",
      },
    },
    {
      step: 10,
      title: "Çatı: Nesne-Yüklem İlişkisi",
      pattern: "rule-first",
      bridge: "\"kitabı okudu\", \"uyudu\", \"koşturdu\" — fiillerin nesne alma durumu aynı mı?",
      rule: "Fiil çatısının nesne yönü üçe ayrılır: GEÇİŞLİ fiil nesne alır (\"kitabı\" okudu), GEÇİŞSİZ fiil nesne almaz (uyudu), ETTİRGEN/OLDURGAN çatı ise -dir/-t ekiyle bir fiile YENİ bir nesne ya da özne ekler (koştur-, yazdır-) — işi başkasına yaptırma anlamı katar.",
      why: [
        "Geçişli fiiller \"neyi/kimi?\" sorusuna cevap verir: \"Kitabı okudu\" (neyi okudu? kitabı).",
        "Geçişsiz fiiller bu soruya cevap vermez: \"Uyudu\" (neyi uyudu? sorulamaz).",
        "Ettirgen/oldurgan çatı, özne işi kendisi yapmaz, BAŞKASINA YAPTIRIR: \"Çocuğu koşturdu\" (çocuğu koşmaya zorladı/sağladı) — bu ek genellikle geçişsiz bir fiili geçişli hâle getirir.",
      ],
      diagram: VoiceObjectDiagram(),
      diagramCaption: "Geçişli (kitabı okudu), geçişsiz (uyudu), ettirgen (koşturdu) — nesne-yüklem ilişkisi.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Öğretmen öğrenciye şiiri ezberletti.\" cümlesindeki çatı nedir?",
        solutionLines: ["Özne, işi kendisi yapmıyor, öğrenciye YAPTIRIYOR."],
        answer: "Ettirgen çatı (-t eki).",
      },
      miniConclusion: "Ettirgen/oldurgan çatı işi başkasına yaptırma anlamı katar. Şimdi tüm fiil kavramlarını bir cümlede birlikte test edelim.",
      miniChallenge: {
        question: "\"Bebeği uyuttu.\" cümlesindeki çatı nedir?",
        answer: "Oldurgan/ettirgen çatı (\"uyu-\" geçişsiz fiiline -t eklenmiş, işi başkasına yaptırma).",
      },
    },
    {
      step: 11,
      title: "Genel Fiil Analizi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Koşarak gelen çocuk kapıyı açtırdı.\" cümlesinde kip, fiilimsi ve çatı bir arada nasıl bulunur?",
      rule: "Bir cümlede kip, fiilimsi ve çatı AYNI ANDA test edilebilir; önce cümlenin GERÇEK YÜKLEMİ (kip-kişi eki taşıyan sözcük) bulunur, sonra diğer fiil türevleri (fiilimsiler) ve çatı ekleri ayrı ayrı incelenir.",
      why: [
        "\"Koşarak\" bir zarf-fiildir (-erek); \"koşmak\" fiiline bağlıdır, yüklem değildir.",
        "\"Gelen\" bir sıfat-fiildir (-en); \"çocuk\"u niteler, yüklem değildir.",
        "\"Açtırdı\" ise kip-kişi eki (di'li geçmiş) taşıyan tek sözcüktür — bu cümlenin GERÇEK YÜKLEMİDİR; ayrıca ettirgen çatı (-tır) taşır (özne kapıyı kendisi açmamış, açtırmıştır).",
      ],
      diagram: FinalVerbAnalysisWorkedDiagram(),
      diagramCaption: "koşarak (zarf-fiil) + gelen (sıfat-fiil) + açtırdı (yüklem: ettirgen çatı + di'li geçmiş).",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Gülerek anlatılan bu olay herkesi şaşırtmış.\" cümlesinde gerçek yüklem hangisidir?",
        solutionLines: ["Kip-kişi eki taşıyan tek sözcük aranır; \"gülerek\" ve \"anlatılan\" fiilimsidir."],
        answer: "\"Şaşırtmış\" (miş'li geçmiş, ettirgen çatı) — gerçek yüklem budur.",
      },
      miniConclusion: "Fiiller konusunu tamamladın! Zaman bildiren haber kiplerinden tasarı bildiren dilek kiplerine, ek fiilin iki görevinden fiilimsinin üç türüne, özne çatısından nesne çatısına kadar tüm zinciri kurdun — her adımda aynı soru geçerliydi: bu sözcük gerçekten YÜKLEM mi, yoksa fiilin başka bir türevi mi?",
      miniChallenge: {
        question: "\"Yorularak eve döndü.\" cümlesinde gerçek yüklem hangisidir?",
        answer: "\"Döndü\" (yüklem); \"yorularak\" bir zarf-fiildir.",
      },
    },
  ],
  finalSummary: [
    "Haber kipleri (di'li, miş'li, şimdiki, gelecek, geniş) zaman bildirir; dilek kipleri (istek, şart, gereklilik, emir) tasarı bildirir, zaman bildirmez.",
    "\"Ne zaman oldu?\" sorusu anlamlı cevap alıyorsa haber, alamıyorsa dilek kipidir.",
    "Ek fiil ismi yüklem yapar (öğrenciyim) veya basit fiili birleşik zamana çevirir (geliyordu).",
    "Fiilimsi fiilden türer ama yüklem olamaz, kip-kişi eki alamaz: isim-fiil (koşmak), sıfat-fiil (gelen), zarf-fiil (koşarak).",
    "\"-ma/-me\" eki bağlama göre isim-fiil (gelme = gelmek) ya da olumsuzluk eki (gelme! = gelmemesi için) olabilir.",
    "Çatının özne yönü: etken (yazdı), edilgen (yazıldı), dönüşlü (yıkandı), işteş (bakıştılar); edilgen ve dönüşlü aynı eki alabilir, ayrım anlamdadır.",
    "Çatının nesne yönü: geçişli (kitabı okudu), geçişsiz (uyudu), ettirgen/oldurgan (koşturdu — işi başkasına yaptırma).",
    "Bir cümlede kip, fiilimsi ve çatı birlikte test edilebilir; önce kip-kişi eki taşıyan gerçek yüklem bulunmalıdır.",
  ],
};
