/**
 * @fileoverview Authoritative canonical study lessons data — the pure data
 * projection (zero JSX/React) of the interactive lesson experience, consumed by
 * `@kpss/study-content` (`catalog.ts`, question pool, content version).
 *
 * Committed canonical source. The former `scripts/generate-study-content.ts`
 * regenerator was orphaned (its `src/app/(app)/notlar` authored registry was
 * never merged into the integration branch) and removed in
 * ROOT-TYPECHECK-BUILD-BASELINE-CLOSE-A. Edit deliberately and keep
 * `content-drift.test.ts` (counts / id stability / version hash) green.
 */

import type { PlayableLesson } from "../types.js";

export const CANONICAL_PLAYABLE_LESSONS: PlayableLesson[] = [
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-02-cumlede-anlam",
    "topicTitle": "Cümlede Anlam",
    "sections": [
      {
        "step": 1,
        "title": "Nesnel vs Öznel Cümle",
        "rule": "Nesnel cümle KANITLANABİLİR, herkesçe doğrulanabilir bilgi taşır. Öznel cümle ise KİŞİSEL görüş bildirir, doğruluğu kişiden kişiye değişir.",
        "challenge": {
          "question": "\"Bu resim gerçekten çok etkileyici.\" cümlesi nesnel midir?",
          "answer": "Hayır, özneldir (\"etkileyici\" kişisel bir değerlendirmedir)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Sayısal Veri İçeren Cümle Tuzağı",
        "rule": "Bir cümlede SAYISAL VERİ bulunması, cümlenin TAMAMINI nesnel yapmaz; değerlendirme kısmı öznelse cümle ÖZNEL sayılır.",
        "challenge": {
          "question": "\"Toplantı 2 saat sürdü.\" cümlesi nesnel midir?",
          "answer": "Evet — yalnızca ölçülebilir bilgi var, değerlendirme yok."
        },
        "whyWrong": "Sayısal veri yalnızca o kısmı nesnel yapar. Cümlede ayrıca kişisel bir değerlendirme (\"sıkıcı\", \"güzel\", \"etkileyici\") varsa, cümlenin genel yargısı özneldir."
      },
      {
        "step": 3,
        "title": "Kesinlik: Kesin Yargı vs Olasılık",
        "rule": "Kesin yargı, cümleden hiçbir KUŞKUYA yer bırakmadan çıkarılan bilgidir. \"-meli/-malı\", \"olabilir\", \"sanırım\", \"galiba\" gibi ifadeler cümleyi OLASILIK/TAHMİNE çevirir.",
        "challenge": {
          "question": "\"Yarın yağmur yağacak galiba.\" cümlesi kesin bir yargı mıdır?",
          "answer": "Hayır, \"galiba\" tahmin/olasılık bildiriyor."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Neden-Sonuç İlişkisi",
        "rule": "Neden-sonuç ilişkisinde bir NEDEN (zaten GERÇEKLEŞMİŞ bir olay) ile bunun doğurduğu bir SONUÇ vardır; ipucu genellikle \"-dığı için\", \"-den dolayı\" ekleridir.",
        "challenge": {
          "question": "\"Geç kalmasından dolayı özür diledi.\" cümlesinde hangi ilişki vardır?",
          "answer": "Neden-sonuç ilişkisi."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Neden-Sonuç vs Amaç-Sonuç Karışıklığı",
        "rule": "\"-dığı için\" (neden GERÇEKLEŞMİŞ) ile \"-mek için\" (amaç HENÜZ GERÇEKLEŞMEMİŞ) FARKLI ilişkilerdir; \"için\" sözcüğünün kendisi değil, EKLENDİĞİ fiilin biçimi ilişkiyi belirler.",
        "challenge": {
          "question": "\"Ödülü kazanmak için yarıştı.\" cümlesinden ödülü kazandığı çıkarılabilir mi?",
          "answer": "Hayır, yalnızca amacı (kazanmak) bildirilmiştir."
        },
        "whyWrong": "\"Kazanmak için\" bir AMAÇ bildirir; bu amacın gerçekleşip gerçekleşmediği cümlede belirtilmemiştir. Amaç-sonuç cümlelerinde amacın gerçekleştiği çıkarımı YANLIŞTIR."
      },
      {
        "step": 6,
        "title": "Koşul ve Karşılaştırma İlişkileri",
        "rule": "Koşul (şart) ilişkisinde bir ŞARTIN sağlanması gerekir (\"-se/-sa\", \"-dıkça\"). Karşılaştırmada ise iki öge bir yönden KIYASLANIR (\"daha\", \"en\", \"göre\", \"kadar\").",
        "challenge": {
          "question": "\"Vakit buldukça kitap okur.\" cümlesinde hangi ilişki vardır?",
          "answer": "Koşul (şart) ilişkisi."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Örtülü (Dolaylı) Anlam",
        "rule": "Örtülü (dolaylı) anlam, cümlede DOĞRUDAN söylenmeyen ama SEZDİRİLEN iletidir.",
        "challenge": {
          "question": "\"Yine mi unuttun?\" cümlesi örtülü olarak neyi sezdirir?",
          "answer": "Kişinin daha önce de unuttuğunu."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Cümleden Kesinlikle Çıkarılabilir mi?",
        "rule": "\"Cümleden kesinlikle çıkarılır\" tipi sorularda yalnızca AÇIKÇA söylenen bilgi kabul edilir; sezdirilen, yorumlanan veya varsayılan hiçbir bilgi KESİN sayılmaz.",
        "challenge": {
          "question": "\"Kitabı okuyup masaya bıraktı.\" cümlesinden kişinin kitabı beğendiği kesin olarak çıkarılabilir mi?",
          "answer": "Hayır — cümlede yalnızca okuma ve bırakma eylemleri var, beğeni belirtilmemiş."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Duygu ve Tutum Bildiren Cümleler",
        "rule": "Duygu/tutum bildiren cümleler birbirine yakın görünse de FARKLI duyguları taşır: SİTEM karşıdakinin davranışından duyulan gücenmedir, PİŞMANLIK kişinin kendi geçmiş kararına üzülmesidir, ÖNERİ ise bir tavsiyedir.",
        "challenge": {
          "question": "\"Keşke daha erken başlasaydım.\" cümlesi hangi duyguyu bildirir?",
          "answer": "Pişmanlık (kendi geçmiş kararına üzülme)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-03-paragraf",
    "topicTitle": "Paragraf",
    "sections": [
      {
        "step": 1,
        "title": "Konu vs Ana Düşünce",
        "rule": "Konu, paragrafın NE HAKKINDA olduğudur (genel çerçeve). Ana düşünce ise paragrafın vermek istediği temel YARGI/iletidir ve çoğu zaman çıkarım gerektirir.",
        "challenge": {
          "question": "\"Ne anlatılıyor?\" sorusu konuyu mu ana düşünceyi mi hedefler?",
          "answer": "Konuyu."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Konu-Ana Düşünce Karışıklığı",
        "rule": "Aynı KONUYA sahip iki paragrafın ana düşünceleri TAMAMEN FARKLI, hatta ZIT olabilir; konu sabit bir çerçeve, ana düşünce ise yazarın o çerçeveye getirdiği ÖZGÜN yargıdır.",
        "challenge": {
          "question": "Konu tek başına ana düşünceyi verir mi?",
          "answer": "Hayır — ana düşünce, konu hakkındaki yargıdan (paragrafın tamamından) çıkarılır."
        },
        "whyWrong": "Konu yalnızca genel çerçevedir. Ana düşünce, yazarın o çerçeve hakkındaki ÖZGÜN yargısıdır ve aynı konuda yazan iki kişi tamamen farklı, hatta zıt yargılara ulaşabilir."
      },
      {
        "step": 3,
        "title": "Başlık ve Yardımcı Düşünce",
        "rule": "Başlık, paragrafın en kısa özetidir; ana düşünceyi/konuyu YANSITIR. Yardımcı düşünceler ise ana düşünceyi DESTEKLEYEN ara bilgilerdir — \"değinilmemiştir/çıkarılamaz\" soruları bunları hedefler.",
        "challenge": {
          "question": "\"Değinilmemiştir\" sorusu paragrafın hangi ögesini hedefler?",
          "answer": "Yardımcı düşünceleri (metinde yer almayan seçenek aranır)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "\"Değinilmemiştir/Çıkarılamaz\" Sorusu",
        "rule": "Bu tip sorularda ölçüt DOĞRULUK ya da MANTIK değil, METİNDE GEÇME'dir; dört şıktan metinde YER ALMAYAN tek seçenek doğru cevaptır.",
        "challenge": {
          "question": "\"Değinilmemiştir\" sorularında hangi ölçüt esastır: doğruluk mu, metinde geçme mi?",
          "answer": "Metinde geçme."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Paragraf Yapısı: Giriş-Gelişme-Sonuç",
        "rule": "Paragraf üç bölümden oluşur: GİRİŞ (konuya başlayan, önceki bir cümleye bağlı olmayan cümle), GELİŞME (konuyu açan, örnekleyen cümleler), SONUÇ (özetleyen/bağlayan cümle).",
        "challenge": {
          "question": "Paragrafın hangi bölümü konuyu örnekler ve açar?",
          "answer": "Gelişme bölümü."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Giriş Cümlesini Tanıma",
        "rule": "Giriş cümlesi kendinden önceki bir cümleye BAĞLI DEĞİLDİR; genellikle BAĞLAÇSIZ ve ZAMİRSİZDİR (\"bu, o, ancak, bunun için\" ile BAŞLAMAZ).",
        "challenge": {
          "question": "\"Çünkü herkes aynı fikirde değildi.\" cümlesi giriş cümlesi olabilir mi?",
          "answer": "Hayır, \"çünkü\" bir öncesine bağlıdır."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Cümlelerden Paragraf Oluşturma",
        "rule": "Sıralama sorularında önce BAĞIMSIZ (giriş adayı) cümle bulunur, sonra her cümledeki zamir/bağlaç HANGİ cümleye işaret ettiği takip edilerek zincir kurulur.",
        "challenge": {
          "question": "Sıralama sorularında hangi cümle her zaman en başa gelir?",
          "answer": "Bağımsız (zamirsiz/bağlaçsız) giriş cümlesi."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Akışı Bozan Cümle ve İkiye Bölme",
        "rule": "Paragrafın akışını bozan cümle, KONUDAN KOPAN cümledir ve paragraftan ÇIKARILIR. İkiye bölme sorusunda ise paragraf, konunun DEĞİŞTİĞİ cümleden itibaren iki parçaya ayrılır.",
        "challenge": {
          "question": "İkiye bölme sorusunda paragraf hangi noktadan ayrılır?",
          "answer": "Konunun/düşüncenin değiştiği cümleden."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Akışı Bozan Cümle Tuzağı",
        "rule": "Akışı bozan cümle \"YANLIŞ\" bir bilgi taşıyan cümle DEĞİLDİR; doğru bir bilgi de konu dışına çıkıyorsa akışı bozar. Ölçüt doğruluk değil, KONU BÜTÜNLÜĞÜDÜR.",
        "challenge": {
          "question": "Akışı bozan cümle her zaman yanlış bir bilgi mi içerir?",
          "answer": "Hayır — doğru bir bilgi de konu dışıysa akışı bozar."
        },
        "whyWrong": "Akışı bozan cümle mutlaka yanlış bir bilgi taşımaz; tamamen doğru bir cümle de KONUDAN KOPMUŞSA akışı bozar. Ölçüt doğruluk değil, paragrafın konu bütünlüğüne uyup uymadığıdır."
      },
      {
        "step": 10,
        "title": "Anlatım Biçimleri",
        "rule": "Dört temel anlatım biçimi vardır: AÇIKLAMA (bilgi verme), TARTIŞMA (bir görüşü çürütme/savunma), BETİMLEME (görsel tasvir), ÖYKÜLEME (olayı zaman akışında anlatma).",
        "challenge": {
          "question": "Bir olayı zaman sırasıyla anlatan paragraf hangi anlatım biçimindedir?",
          "answer": "Öyküleme."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Betimleme vs Öyküleme Karışıklığı",
        "rule": "Betimlemede SIFATLAR (renk, biçim, doku) yoğundur ve görüntü DURAĞANDIR. Öykülemede ise FİİLLER ve zaman ifadeleri baskındır, bir HAREKET/olay akışı vardır.",
        "challenge": {
          "question": "\"Odanın duvarları soluk sarıydı, pencereler tozluydu.\" cümlesi hangi anlatım biçimidir?",
          "answer": "Betimleme (sıfatlar baskın, durağan görüntü)."
        },
        "whyWrong": "Görsel ayrıntı bulunması tek başına betimleme yapmaz. Hangi ögenin BASKIN olduğuna bakılır: sıfatlarla durağan bir görüntü mü çiziliyor (betimleme), yoksa fiillerle bir olay mı ilerletiliyor (öyküleme)?"
      },
      {
        "step": 12,
        "title": "Düşünceyi Geliştirme Yolları ve Okuma Stratejisi",
        "rule": "Düşünceyi geliştirme yolları (tanımlama, örnekleme, karşılaştırma, tanık gösterme, sayısal veri, benzetme) bir görüşü güçlendirmenin teknikleridir. Boşluk sorularında ise okuma stratejisi şudur: ÖNCESİNİ ve SONRASINI oku, ikisini BAĞLAYAN cümleyi seç — baştan sona ezbere okumak yerine bağlamı hedefle.",
        "challenge": {
          "question": "Boşluk doldurma sorularında metnin tamamını mı, yoksa boşluğun çevresini mi dikkatle okumak yeterlidir?",
          "answer": "Boşluğun öncesi ve sonrası (bağlamı) — baştan sona ezbere okumaya gerek yoktur."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-04-sozel-mantik",
    "topicTitle": "Sözel Mantık",
    "sections": [
      {
        "step": 1,
        "title": "Sözel Mantığın Doğası",
        "rule": "Sözel mantık, verilen sözel koşullardan (öncüllerden) KESİN sonuçlara ulaşmayı gerektiren bir soru grubudur; ezberlenecek bir formülü yoktur.",
        "challenge": {
          "question": "Sözel mantık sorularını çözmenin anahtarı ezber midir?",
          "answer": "Hayır, sistematik akıl yürütme ve düzenli gösterimdir."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Evrensel Çözüm Stratejisi",
        "rule": "Evrensel strateji dört adımdır: (1) koşulları SEMBOL/TABLO/ŞEMA ile göster, (2) KESİN (tek olasılıklı) ipucundan başla, (3) OLUMSUZ ipuçlarıyla ele, (4) kalan tek olasılık cevaptır.",
        "challenge": {
          "question": "Evrensel stratejinin ilk adımı nedir?",
          "answer": "Koşulları sembol/tablo/şema ile görselleştirmek."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Sıralama Soruları",
        "rule": "Sıralama sorularında kişi/nesneler bir EKSEN üzerinde konumlandırılır; her koşul bu eksende bir kısıt olarak işaretlenir.",
        "challenge": {
          "question": "\"A, B'den daha ağır; B, C'den daha ağır\" ipuçlarından en hafif kimdir?",
          "answer": "C (en hafif)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Sıralama Yönü Karışıklığı",
        "rule": "Sıralama ifadelerinin (\"önünde\", \"önce\") yönü SORUNUN BAŞINDA netleştirilmeli ve tüm koşullara AYNI yön kabulüyle uygulanmalıdır; yarı yolda yön değiştirmek sıralamayı TERSİNE çevirir.",
        "challenge": {
          "question": "Sıralama sorularında yön ne zaman belirlenmelidir?",
          "answer": "Sorunun en başında, ve tüm koşullarda aynı kalmalıdır."
        },
        "whyWrong": "Yön (\"ön\" hangi taraf) bağlama göre değişebilir. Sorunun başında bu yön netleştirilip TÜM koşullara aynı kabulle uygulanmazsa, sıralama yarı yolda tersine dönebilir."
      },
      {
        "step": 5,
        "title": "Eşleştirme Sorusu",
        "rule": "Eşleştirme sorularında kişi-özellik ilişkileri bir TABLOYA dökülür; kesin ipucundan başlanıp koşullar tek tek uygulanarak çelişen hücreler ELENİR.",
        "challenge": {
          "question": "Eşleştirme sorularında ilk adım ne olmalıdır?",
          "answer": "Kişi-özellik ilişkilerini bir tabloya dökmek."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Olumlu vs Olumsuz İpucu",
        "rule": "Olumlu ipucu (\"X doktordur\") DOĞRUDAN bir yerleşim verir. Olumsuz ipucu (\"X doktor değildir\") ise yerleştirme yapmaz, yalnızca bir olasılığı ELER.",
        "challenge": {
          "question": "\"Y, kırmızı arabaya sahip değildir\" ipucu ne işe yarar?",
          "answer": "Yalnızca kırmızı araba olasılığını eler, Y'nin gerçek arabasını söylemez."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "\"Kesinlikle Doğrudur\" vs \"Olabilir\"",
        "rule": "\"Kesinlikle doğrudur\": ifade TÜM olası dizilimlerde geçerlidir. \"Olabilir\": ifade EN AZ BİR dizilimde geçerlidir. Bu ayrım hangi sorunun sorulduğuna göre cevabı tamamen değiştirir.",
        "challenge": {
          "question": "Bir ifade yalnızca olası dizilimlerin birinde doğruysa bu ifade ne olarak adlandırılır?",
          "answer": "\"Olabilir\" (kesin değildir)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Kesin Doğru Tuzağı",
        "rule": "Bir ifadenin \"kesinlikle doğru\" olduğunu söylemek için TÜM olası dizilimler kontrol edilmelidir; TEK bir KARŞI dizilim bile bu iddiayı ÇÜRÜTMEYE yeter.",
        "challenge": {
          "question": "Bir ifadeyi çürütmek için kaç karşı örnek yeterlidir?",
          "answer": "Bir tane (tek bir karşı dizilim)."
        },
        "whyWrong": "Yalnızca birkaç dizilime bakmak yeterli değildir. Kontrol edilmeyen bir dizilimde ifade yanlış çıkabilir; \"kesinlikle doğru\" demeden önce TÜM olası dizilimler taranmalıdır."
      },
      {
        "step": 9,
        "title": "Kan Bağı Sorusu",
        "rule": "Kan bağı (akrabalık) sorularında ilişkiler bir AİLE AĞACI şeklinde adım adım çizilir; her akrabalık ifadesi ağaca bir düğüm/bağlantı olarak eklenir.",
        "challenge": {
          "question": "\"Babamın oğlu (ben değilim)\" kimdir?",
          "answer": "Erkek kardeşim."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Gruplama, Konumlandırma ve Zaman Yönetimi",
        "rule": "Gruplama ve konumlandırma sorularında düzen bir ŞEKLE (masa, oda, kat planı) dökülür. Soru uzun sürüyorsa, ŞIKLAR sırayla koşullara sokularak test edilir; çelişki çıkaran şık ELENİR.",
        "challenge": {
          "question": "Bir soru çok uzun sürüyorsa hangi alternatif strateji denenir?",
          "answer": "Şıkları sırayla koşullarda test edip çelişeni elemek."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-05-ses-bilgisi",
    "topicTitle": "Ses Bilgisi",
    "sections": [
      {
        "step": 1,
        "title": "Ünlü Sınıflandırması",
        "rule": "Türkçenin 8 ünlüsü üç ölçütle sınıflanır: KALINLIK-İNCELİK (kalın: a,ı,o,u / ince: e,i,ö,ü), DÜZLÜK-YUVARLAKLIK (düz: a,e,ı,i / yuvarlak: o,ö,u,ü), GENİŞLİK-DARLIK (geniş: a,e,o,ö / dar: ı,i,u,ü).",
        "challenge": {
          "question": "\"o\" ünlüsü kalın mıdır, ince midir?",
          "answer": "Kalın."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Büyük Ünlü Uyumu",
        "rule": "Büyük ünlü uyumu (kalınlık-incelik uyumu): bir sözcükte KALIN ünlüden sonra KALIN, İNCE ünlüden sonra İNCE ünlü gelir.",
        "challenge": {
          "question": "\"defter\" sözcüğü büyük ünlü uyumuna uyar mı?",
          "answer": "Evet (e, e ikisi de ince)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Büyük Ünlü Uyumu İstisnaları",
        "rule": "Bazı Türkçe kökenli sözcükler (anne, kardeş, elma gibi) büyük ünlü uyumuna UYMAZ; \"her Türkçe sözcük bu uyuma uyar\" genellemesi YANLIŞTIR.",
        "challenge": {
          "question": "\"kardeş\" sözcüğü büyük ünlü uyumuna uyar mı?",
          "answer": "Hayır (kalın \"a\" + ince \"e\" karışık, istisnadır)."
        },
        "whyWrong": "\"Anne\", \"kardeş\", \"elma\" gibi öz Türkçe sözcükler tarihsel nedenlerle bu uyuma UYMAZ. Türkçe kökenli olmak, uyuma uymanın garantisi değildir."
      },
      {
        "step": 4,
        "title": "Küçük Ünlü Uyumu",
        "rule": "Küçük ünlü uyumu (düzlük-yuvarlaklık uyumu): DÜZ ünlüden sonra DÜZ ünlü gelir; YUVARLAK ünlüden sonra ya DAR-YUVARLAK (u,ü) ya da DÜZ-GENİŞ (a,e) ünlü gelir.",
        "challenge": {
          "question": "Küçük ünlü uyumu hangi özelliğe dayanır?",
          "answer": "Düzlük-yuvarlaklık."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Ünsüz Yumuşaması",
        "rule": "Ünsüz yumuşaması: p, ç, t, k ile biten bir sözcük ÜNLÜYLE başlayan bir ek aldığında, bu son ünsüz sırasıyla b, c, d, g/ğ'ye DÖNÜŞÜR.",
        "challenge": {
          "question": "\"kanat\" sözcüğüne \"-ı\" eki gelince ne olur?",
          "answer": "\"kanadı\" olur (t→d)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Ünsüz Yumuşaması vs Ünsüz Benzeşmesi",
        "rule": "Ünsüz YUMUŞAMASI, sözcüğün KENDİ son sesini değiştirir (kitap→kitabı, p→b). Ünsüz BENZEŞMESİ ise sözcük SABİT kalır, gelen EKİN sesi değişir (kitap+de→kitapta, d→t). Yön TERSTİR.",
        "challenge": {
          "question": "\"ağaç\" sözcüğü \"ağacı\" olduğunda hangi ses olayı gerçekleşir?",
          "answer": "Ünsüz yumuşaması (sözcüğün sesi değişti: ç→c)."
        },
        "whyWrong": "\"Kitabı\"da SÖZCÜĞÜN sesi (p→b) değişir; bu yumuşamadır. \"Kitapta\"da ise EKİN sesi (d→t) değişir; bu benzeşmedir (sertleşme). İkisi zıt yönde çalışan farklı olaylardır."
      },
      {
        "step": 7,
        "title": "Ünsüz Benzeşmesi (Sertleşmesi)",
        "rule": "Ünsüz benzeşmesi (sertleşmesi): SERT bir ünsüzle (f,s,t,k,ç,ş,h,p) biten sözcüğe c, d, g ile başlayan bir ek gelince, bu ekin ilk sesi sırasıyla ç, t, k'ye SERTLEŞİR.",
        "challenge": {
          "question": "\"iş\" sözcüğüne \"-ci\" eki gelirse ek nasıl sertleşir?",
          "answer": "c→ç olur (\"işçi\")."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Yumuşama İstisnası ve Özel Ad Tuzağı",
        "rule": "Bazı TEK HECELİ sözcükler ünsüz yumuşamasına UĞRAMAZ (at→atı, ip→ipi). Özel adlarda ise yumuşama KONUŞMADA olur ama YAZIDA gösterilmez (\"Zonguldak'a\", \"Zonguldağa\" değil).",
        "challenge": {
          "question": "\"ip\" sözcüğüne \"-i\" eki gelirse ne olur?",
          "answer": "\"ipi\" olur (yumuşamaz, istisnadır)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Ünlü/Ünsüz Düşmesi ve Türemesi",
        "rule": "Ünlü düşmesi: ikinci hecesinde DAR ünlü bulunan bazı sözcükler, ünlüyle başlayan ek alınca bu ünlüyü DÜŞÜRÜR (ağız→ağzı, burun→burnu). Ünsüz düşmesi/türemesi ve ünlü türemesi de benzer küçük gruplarda görülür (küçük→küçücük, bir→biricik, af→affetmek).",
        "challenge": {
          "question": "\"küçük→küçücük\" değişiminde hangi ses düşer?",
          "answer": "Ünsüz (k) düşer."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Kaynaştırma Ünsüzleri ve Ulama",
        "rule": "Kaynaştırma ünsüzleri (y, ş, s, n), İKİ ÜNLÜNÜN yan yana gelmesini önlemek için TEK bir sözcük içine girer (araba-s-ı, kapı-n-ın). Ulama ise İKİ AYRI sözcük arasında, ünsüzle biten sözcükten sonra ünlüyle başlayan sözcük gelince oluşan birleşik okunuştur ve YAZIDA gösterilmez.",
        "challenge": {
          "question": "Ulama yazıda gösterilir mi?",
          "answer": "Hayır, yalnızca konuşmada/okumada gerçekleşir."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-06-yazim-kurallari",
    "topicTitle": "Yazım Kuralları",
    "sections": [
      {
        "step": 1,
        "title": "Büyük Harf Kullanımı",
        "rule": "Cümle başı ve ÖZEL ADLAR büyük harfle başlar (Ahmet, Ankara, Türkçe). Özel ada gelen ÇEKİM eki kesme işaretiyle ayrılır (Ankara'da, Ahmet'in).",
        "challenge": {
          "question": "\"ankara'da\" ifadesindeki eksik nedir?",
          "answer": "\"Ankara\" büyük harfle başlamalıydı: \"Ankara'da\"."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Özel Ad Ekleri Tuzağı",
        "rule": "\"Türk'çe\" YANLIŞTIR. Doğrusu \"Türkçe\"dir — çünkü \"-çe\" bir YAPIM ekidir (yeni bir sözcük türetir) ve yapım ekleri kesme İLE AYRILMAZ; yalnızca ÇEKİM ekleri (Ankara'da gibi) kesme alır.",
        "challenge": {
          "question": "\"İstanbul'lu\" mu \"İstanbullu\" mu doğrudur?",
          "answer": "\"İstanbullu\" doğrudur (yapım eki, kesme yok)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "\"de/da\" Bağlaç mı Ek mi?",
        "rule": "Sözcük cümleden ÇIKARILDIĞINDA anlam BOZULMUYORSA \"de/da\" BAĞLAÇTIR (ayrı yazılır). Anlam BOZULUYORSA bulunma durumu EKİDİR (bitişik yazılır).",
        "challenge": {
          "question": "\"Sınıfta\" sözcüğündeki \"-ta\" bağlaç mıdır, ek midir?",
          "answer": "Ek (bitişik yazılır; çıkarılırsa \"sınıf\" kalır, konum bilgisi kaybolur)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "\"de/da\" Kesme İşareti ve Benzeşme Tuzağı",
        "rule": "İkisi de YANLIŞTIR. Bağlaç \"de/da\" KESME İŞARETİYLE AYRILMAZ (\"Ali de geldi\" doğrudur) ve ASLA \"te/ta\" OLMAZ (\"kitap da güzel\" doğrudur, sertleşmez).",
        "challenge": {
          "question": "\"Çocuk ta geldi.\" yazımı doğru mudur?",
          "answer": "Hayır, doğrusu \"Çocuk da geldi\"dir (bağlaç sertleşmez)."
        },
        "whyWrong": "Bağlaç \"de/da\" bir EK DEĞİLDİR, bağımsız bir sözcüktür. Bu yüzden ne kesme işareti alır ne de ünsüz benzeşmesine (sertleşmeye) uğrar; her zaman \"de\" veya \"da\" biçiminde, ayrı ve kesmesiz yazılır."
      },
      {
        "step": 5,
        "title": "\"de/da\" Ayrımını Cümlede Uygulama",
        "rule": "Aynı cümlede birden fazla \"de/da\" geçebilir ve her biri AYRI AYRI test edilmelidir; biri bağlaç biri ek olabilir.",
        "challenge": {
          "question": "\"Sen de kitapta yazdıklarını okudun mu?\" cümlesindeki iki \"de/da\"dan hangisi ayrı yazılır?",
          "answer": "\"Sen de\" ayrı yazılır (bağlaç); \"kitapta\" bitişik yazılır (ek)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "\"ki\" Bağlaç mı Ek mi?",
        "rule": "Bağlaç olan \"ki\" AYRI yazılır (\"Duydum ki gelmişsin\"). İlgi zamiri/sıfat yapan \"-ki\" ise BİTİŞİK yazılır (seninki, akşamki).",
        "challenge": {
          "question": "\"Öyle yoruldum ki uyuyakaldım.\" cümlesindeki \"ki\" nasıl yazılır?",
          "answer": "Ayrı yazılır (bağlaçtır, iki yargıyı bağlıyor)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Kalıplaşmış \"ki\"ler İstisnası",
        "rule": "\"Çünkü, belki, sanki, halbuki, mademki, oysaki\" KALIPLAŞMIŞ birleşik sözcüklerdir ve her zaman BİTİŞİK yazılır; bu, \"bağlaç ki ayrı yazılır\" kuralının İSTİSNASIDIR.",
        "challenge": {
          "question": "\"Halbuki\" ayrı mı bitişik mi yazılır?",
          "answer": "Bitişik (kalıplaşmış istisna)."
        },
        "whyWrong": "\"Çünkü\" ve benzerleri (belki, sanki, halbuki, mademki, oysaki) KALIPLAŞMIŞ birleşik sözcüklerdir; bağlaç \"ki\" kuralının kapsamına GİRMEZLER ve her zaman bitişik yazılırlar."
      },
      {
        "step": 8,
        "title": "Soru Eki \"mi\"",
        "rule": "Soru eki \"mi/mı/mu/mü\" HER ZAMAN AYRI yazılır ve kendinden ÖNCEKİ sözcüğün ünlüsüne uyar; ama kendinden SONRAKİ kişi ekiyle BİTİŞİR (\"Gelecek misin?\").",
        "challenge": {
          "question": "\"Yorulduun mu\" mu yoksa \"yorgun musun\" mu doğru yazımdır?",
          "answer": "\"Yorgun musun\" (mi ayrı, sonraki kişi ekiyle bitişik)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Birleşik Sözcükler",
        "rule": "SES OLAYI (düşme, türeme) veya ANLAM KAYMASI olan birleşik sözcükler BİTİŞİK yazılır (kahvaltı, hissetmek). Böyle bir değişim yoksa sözcükler AYRI yazılır (yardım etmek, terk etmek).",
        "challenge": {
          "question": "\"Terk etmek\" ayrı mı bitişik mi yazılır?",
          "answer": "Ayrı (ses olayı yok, anlam kayması yok)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Genel Yazım Testi",
        "rule": "Bir cümlede BİRDEN FAZLA yazım kuralı aynı anda test edilebilir; her sözcük kendi kuralına göre AYRI AYRI kontrol edilmelidir.",
        "challenge": {
          "question": "\"Sizin ki de mi bozuldu?\" cümlesinde \"-ki\" ve \"de\" nasıl yazılmalıdır?",
          "answer": "\"Sizinki de mi bozuldu?\" (\"-ki\" ek olduğundan bitişik, \"de\" bağlaç olduğundan ayrı)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-07-noktalama-isaretleri",
    "topicTitle": "Noktalama İşaretleri",
    "sections": [
      {
        "step": 1,
        "title": "Virgülün Temel İşlevi",
        "rule": "Virgül, bir cümlede EŞ GÖREVLİ (sıralı) ögeleri ve sıralı cümleleri birbirinden AYIRIR.",
        "challenge": {
          "question": "\"Kalem defter ve silgi getir.\" cümlesine virgül nereye eklenmelidir?",
          "answer": "\"Kalem, defter ve silgi getir.\" (kalem'den sonra)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Virgül Anlam Karışıklığını Önler",
        "rule": "Virgül, cümledeki ÖZNEYİ veya ANLAM BİRİMİNİ netleştirerek olası KARIŞIKLIĞI önler; virgülün varlığı/yokluğu anlamı tamamen DEĞİŞTİREBİLİR.",
        "challenge": {
          "question": "\"Genç, adama seslendi.\" ile \"Genç adama seslendi.\" cümleleri aynı mıdır?",
          "answer": "Hayır — biri özne (genç biri), diğeri tamlamadır (genç adam)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "\"ki/de-da/mi\" Öncesi Virgül Tuzağı",
        "rule": "\"ki\", \"de/da\" ve \"mi\" bağlaçlarından/eklerinden ÖNCE virgül KONMAZ; bu, virgül sorularının en sık test edilen çeldiricisidir.",
        "challenge": {
          "question": "\"Geldin, mi?\" cümlesindeki virgül doğru mudur?",
          "answer": "Hayır, doğrusu \"Geldin mi?\"dir (virgülsüz)."
        },
        "whyWrong": "\"Ki, de/da, mi\" bağlaçları/ekleri özel bir kategoridir; bunlardan ÖNCE virgül KONMAZ. Bu kural yalnızca bu üçlü için geçerlidir, \"ama/fakat\" gibi diğer bağlaçlarla karıştırılmamalıdır."
      },
      {
        "step": 4,
        "title": "Noktalı Virgülün İki Kullanımı",
        "rule": "Noktalı virgül iki durumda kullanılır: (1) kendi içinde VİRGÜLLE ayrılmış GRUPLARI birbirinden ayırmak, (2) anlamca birbirine BAĞLI bağımsız cümleleri ayırmak.",
        "challenge": {
          "question": "\"Hava soğudu; herkes içeri girdi.\" cümlesinde noktalı virgül ne işe yarar?",
          "answer": "İki bağımsız ama anlamca bağlı cümleyi ayırır."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Virgül vs Noktalı Virgül Karışıklığı",
        "rule": "Virgül EŞ GÖREVLİ ögeleri (tek cümle içinde) ayırırken, noktalı virgül BAĞIMSIZ CÜMLELERİ ya da virgülle ayrılmış GRUPLARI ayırır; ikisi FARKLI SEVİYEDE çalışır.",
        "challenge": {
          "question": "Virgül mü noktalı virgül mü tek bir cümle içindeki eş görevli ögeleri ayırır?",
          "answer": "Virgül."
        },
        "whyWrong": "Virgül tek bir cümle içindeki ögeleri ayırırken, noktalı virgül bağımsız CÜMLELERİ ya da virgüllü GRUPLARI ayırır. Bu ikisi farklı gramer seviyelerinde çalışır ve birbirinin yerine geçmez."
      },
      {
        "step": 6,
        "title": "İki Nokta ve Üç Nokta",
        "rule": "İki nokta (:), kendisinden SONRA bir AÇIKLAMA, ÖRNEK ya da ALINTI geleceğini gösterir. Üç nokta (...) ise TAMAMLANMAMIŞ bir cümleyi veya sürüp giden bir anlatımı gösterir.",
        "challenge": {
          "question": "\"Eğer zamanında gelseydi...\" cümlesinde üç nokta ne anlatır?",
          "answer": "Cümlenin tamamlanmadığını, sözün yarıda bırakıldığını."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Kesme İşareti: Çekim Eki vs Yapım Eki",
        "rule": "Kesme işareti, özel adlara, kısaltmalara ve sayılara gelen ÇEKİM eklerini ayırır (İstanbul'da, TDK'nin, 2026'da). YAPIM ekleri kesme İLE AYRILMAZ (Türkçe, Avrupalı).",
        "challenge": {
          "question": "\"2026'da\" ifadesindeki kesme işareti hangi ekibi ayırır?",
          "answer": "Sayıya gelen çekim ekini."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Tırnak, Soru İşareti, Ünlem",
        "rule": "Tırnak işareti, başkasından AKTARILAN sözü, eser adını veya özellikle VURGULANAN sözü gösterir. Soru işareti, soru ANLAMI taşıyan cümlenin sonuna konur. Ünlem ise sevinç, korku, heyecan veya SESLENME bildirir.",
        "challenge": {
          "question": "\"Aman ne kadar geç kaldın!\" cümlesinde hangi işaret kullanılmalıdır?",
          "answer": "Ünlem işareti (!) — şaşkınlık/tepki bildiriyor."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Genel Noktalama Testi",
        "rule": "Bir cümlede BİRDEN FAZLA noktalama kuralı aynı anda test edilebilir; her işaret kendi kuralına göre AYRI AYRI kontrol edilmelidir.",
        "challenge": {
          "question": "\"Sen de mi Brütüs!\" cümlesinde hangi işaretler bir arada kullanılır?",
          "answer": "Ünlem (!) — şaşkınlık/hayal kırıklığı bildiriyor."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-08-sozcukte-yapi",
    "topicTitle": "Sözcükte Yapı",
    "sections": [
      {
        "step": 1,
        "title": "Kök ve Gövde",
        "rule": "Kök, bir sözcüğün anlamlı en küçük, BÖLÜNEMEYEN parçasıdır (\"gözlük\"te \"göz\"). Gövde ise köke yapım eki eklenerek oluşan ve üzerine YENİ ekler alabilen biçimdir.",
        "challenge": {
          "question": "\"sevgi\" sözcüğünde kök hangisidir?",
          "answer": "\"sev-\" (fiil kökü)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Kök Türü vs Sözcük Türü Karışıklığı",
        "rule": "Kökün türü (isim/fiil), ondan TÜREYEN sözcüğün türüyle AYNI olmak ZORUNDA DEĞİLDİR; \"göz\" (isim kökü) → \"gözle-\" (FİİL sözcük) olabilir.",
        "challenge": {
          "question": "\"su\" (isim kökü) sözcüğünden türeyen \"sula-\" hangi türdedir?",
          "answer": "Fiildir (sulamak)."
        },
        "whyWrong": "Yapım ekleri kökün TÜRÜNÜ değiştirebilir. \"Göz\" bir isim köküdür, ama \"gözle-\" gibi bir yapım ekiyle fiil hâline gelebilir. Kök türü ile türetilen sözcüğün türü FARKLI olabilir."
      },
      {
        "step": 3,
        "title": "Yapım Eki",
        "rule": "Yapım eki, sözcüğün ANLAMINI veya TÜRÜNÜ değiştirerek YENİ bir sözcük türetir; kökten HEMEN sonra gelir.",
        "challenge": {
          "question": "\"göz\" sözcüğünden \"-cü\" ekiyle türeyen \"gözcü\" ne anlama gelir?",
          "answer": "Gözetleme/nöbet tutma işiyle uğraşan kişi (yeni bir kavram)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Çekim Eki",
        "rule": "Çekim eki, sözcüğün ANLAMINI veya TÜRÜNÜ DEĞİŞTİRMEZ; yalnızca cümledeki GÖREVİNİ veya İLİŞKİSİNİ belirler (çokluk, hâl, iyelik, kişi, kip ekleri).",
        "challenge": {
          "question": "\"geldi\" sözcüğündeki \"-di\" eki hangi tür bir ektir?",
          "answer": "Çekim eki (zaman/kip eki)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Yapım Eki vs Çekim Eki Karışıklığı",
        "rule": "\"-lık\" bir YAPIM ekidir (kitap→kitaplık: yeni bir kavram, raf). \"-lar\" bir ÇEKİM ekidir (kitap→kitaplar: hâlâ kitap, yalnızca çoğul). Yapı belirlerken YALNIZ yapım ekine bakılır.",
        "challenge": {
          "question": "\"evim\" sözcüğündeki \"-im\" eki yapım mıdır çekim midir?",
          "answer": "Çekim eki (iyelik, anlam değişmedi)."
        },
        "whyWrong": "Eklerin GÖRÜNÜŞÜ değil İŞLEVİ önemlidir. \"-lık\" anlamı/türü değiştirip yeni bir sözcük (kitaplık) türetir — yapım ekidir. \"-lar\" ise anlamı değiştirmez, yalnızca çokluk bildirir — çekim ekidir."
      },
      {
        "step": 6,
        "title": "Ek Sırası",
        "rule": "Bir sözcükte ekler daima şu sırada dizilir: KÖK + YAPIM EKİ (yapım ekleri) + ÇEKİM EKİ (çekim ekleri). Yapım eki, çekim ekinden ÖNCE gelir.",
        "challenge": {
          "question": "\"öğretmenlerimiz\" sözcüğünde yapım eki hangisidir?",
          "answer": "\"-men\" (öğret- fiilinden öğretmen isim yapan yapım eki)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Sözcük Yapısı Sınıflandırması",
        "rule": "Basit sözcük, yapım eki İÇERMEZ (kitaplar, evde). Türemiş sözcük, en az bir YAPIM eki içerir (gözlük, sevgi). Birleşik sözcük, İKİ veya daha çok sözcüğün birleşmesiyle oluşur (hanımeli, biçerdöver).",
        "challenge": {
          "question": "\"biçerdöver\" hangi yapı türündedir?",
          "answer": "Birleşik sözcük (iki sözcüğün birleşmesi)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Basit Sözcük Tuzağı",
        "rule": "Çekim eki SAYISI ne kadar çok olursa olsun, sözcükte YAPIM EKİ yoksa sözcük yine BASİTTİR; çok ek almış olmak sözcüğü türemiş yapmaz.",
        "challenge": {
          "question": "\"gözlerimden\" sözcüğü basit midir, türemiş midir?",
          "answer": "Basittir (üç eki de çekim ekidir, yapım eki yok)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Birleşik Sözcük vs Tamlama",
        "rule": "Birleşik sözcük, anlam KAYMASI yaşayarak TEK bir kavramı karşılayan ve BİTİŞİK yazılan yapıdır (hanımeli). Tamlama ise iki AYRI sözcüğün kendi anlamlarını koruyarak bir araya gelmesidir (güzel ev) ve AYRI yazılır.",
        "challenge": {
          "question": "\"akıllı çocuk\" birleşik sözcük müdür, tamlama mıdır?",
          "answer": "Tamlamadır (her iki sözcük kendi anlamını korur, ayrı yazılır)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-09-sozcuk-turleri",
    "topicTitle": "Sözcük Türleri",
    "sections": [
      {
        "step": 1,
        "title": "Temel İlke: Tür Cümledeki Göreve Göre Belirlenir",
        "rule": "Bir sözcüğün türü CÜMLEDEKİ GÖREVİNE göre belirlenir; AYNI sözcük farklı cümlelerde FARKLI türde olabilir.",
        "challenge": {
          "question": "Bir sözcüğün türünü belirlemek için nereye bakılır?",
          "answer": "Cümledeki görevine."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "İsim ve İsim Tamlamaları",
        "rule": "İsim tamlamalarında ek durumu üç türü ayırır: BELİRTİLİ (her iki öge de ek alır: evin kapısı), BELİRTİSİZ (yalnız tamlanan ek alır: ev kapısı), TAKISIZ (ikisi de eksizdir: demir kapı).",
        "challenge": {
          "question": "\"Kapı kolu\" hangi tamlama türüdür?",
          "answer": "Belirtisiz isim tamlaması (yalnız \"kol-u\" ek almış)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Takısız İsim Tamlaması vs Sıfat Tamlaması",
        "rule": "Takısız isim tamlaması \"NEYDEN yapılmış?\" sorusuna cevap verir (demir kapı). Sıfat tamlaması ise \"NASIL bir?\" sorusuna cevap verir (güzel kapı). İkisi de eksiz görünse de FARKLI yapılardır.",
        "challenge": {
          "question": "\"Taş bina\" hangi tamlama türüdür?",
          "answer": "Takısız isim tamlaması (\"neyden yapılmış\" sorusuna cevap veriyor)."
        },
        "whyWrong": "Görünüşleri benzese de \"demir\" bir isim/madde, \"güzel\" ise bir niteliktir. \"Demir kapı\" takısız İSİM tamlamasıdır (neyden yapılmış); \"güzel kapı\" bir SIFAT tamlamasıdır (nasıl bir)."
      },
      {
        "step": 4,
        "title": "Sıfat Türleri",
        "rule": "Sıfatlar isimden ÖNCE gelir ve iki grupta toplanır: NİTELEME sıfatı \"nasıl?\" sorusuna cevap verir (güzel ev); BELİRTME sıfatları ise işaret (bu ev), sayı (üç kalem), belgisiz (bazı insan) ve soru (hangi kitap) sıfatlarıdır.",
        "challenge": {
          "question": "\"Bazı öğrenciler geldi.\" cümlesindeki \"bazı\" hangi sıfat türüdür?",
          "answer": "Belgisiz sıfat."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Adlaşmış Sıfat",
        "rule": "Bir sıfat, nitelediği isim CÜMLEDEN DÜŞÜP tek başına kullanıldığında, isim gibi davranmaya başlar; buna ADLAŞMIŞ SIFAT denir (\"Küçük ağladı\").",
        "challenge": {
          "question": "\"Güzeller güzeliydi.\" cümlesindeki \"güzeller\" nedir?",
          "answer": "Adlaşmış sıfat (nitelediği isim düşmüş)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Zamir Türleri",
        "rule": "Zamir, İSMİN YERİNİ tutan ve TEK BAŞINA kullanılan sözcüktür. Beş türü vardır: kişi (ben, o, biz), işaret (bu, şu — tek başına), belgisiz (herkes, kimse), soru (kim, ne) ve ilgi zamiri (-ki: seninki).",
        "challenge": {
          "question": "\"Bu, benim en sevdiğim kitap.\" cümlesindeki \"bu\" hangi zamir türüdür?",
          "answer": "İşaret zamiri (tek başına kullanılmış)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "İşaret Sıfatı vs İşaret Zamiri",
        "rule": "\"Bu/şu/o\" bir İSİMLE BİRLİKTE kullanılırsa İŞARET SIFATIDIR (bu ev). TEK BAŞINA, ismin yerine kullanılırsa İŞARET ZAMİRİDİR (bu benim). Bu, en sık sorulan tür ayrımıdır.",
        "challenge": {
          "question": "\"Şu masayı temizle.\" cümlesindeki \"şu\" hangi türdür?",
          "answer": "İşaret sıfatı (isimle birlikte kullanılmış)."
        },
        "whyWrong": "Bu sözcükler bir İSİMLE BİRLİKTE kullanıldığında (bu ev) İŞARET SIFATI olur; yalnızca TEK BAŞINA kullanıldıklarında (bu benim) İŞARET ZAMİRİ sayılırlar. Görev, konuma göre değişir."
      },
      {
        "step": 8,
        "title": "Zarf Türleri",
        "rule": "Zarf (belirteç), FİİLİ, sıfatı ya da başka bir zarfı ETKİLER. Dört ana türü vardır: durum (nasıl: hızlı koştu), zaman (ne zaman: dün geldi), yer-yön (nereye: içeri girdi), miktar (ne kadar: çok yedi).",
        "challenge": {
          "question": "\"Yukarı çıktı.\" cümlesindeki \"yukarı\" hangi zarf türüdür?",
          "answer": "Yer-yön zarfı."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Sıfat vs Zarf Karışıklığı",
        "rule": "Aynı sözcük İSMİ nitelerse SIFATTIR (hızlı araba); FİİLİ etkilerse ZARFTIR (hızlı koştu). Tür, sözcüğün YANINDAKİ ögeye (isim mi fiil mi) bakılarak belirlenir.",
        "challenge": {
          "question": "\"Güzel resim yaptı.\" cümlesindeki \"güzel\" sıfat mıdır zarf mıdır?",
          "answer": "Zarf (\"yapmak\" fiiline bağlı: nasıl yaptı? güzel yaptı)."
        },
        "whyWrong": "\"Hızlı\" bir isme bağlıysa (hızlı araba) sıfattır, ama bir fiile bağlıysa (hızlı koştu) zarftır. Sözcüğün türü sabit değildir; yanındaki ögeye göre değişir."
      },
      {
        "step": 10,
        "title": "Edat vs Bağlaç Ayrımı",
        "rule": "Edat, TEK BAŞINA anlamı olmayan ve çıkarıldığında cümleyi BOZAN sözcüktür (gibi, kadar, için, ile). Bağlaç ise sözcük/cümleleri bağlayan ve çıkarıldığında anlamı BOZMAYAN sözcüktür (ve, ama, çünkü, de, ki).",
        "challenge": {
          "question": "\"Çünkü hava çok soğuktu.\" cümlesindeki \"çünkü\" edat mıdır bağlaç mıdır?",
          "answer": "Bağlaç (iki yargıyı/cümleyi birbirine bağlıyor)."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Genel Sözcük Türü Testi",
        "rule": "Bir cümlede BİRDEN FAZLA sözcük türü aynı anda test edilebilir; her sözcük kendi CÜMLE İÇİ görevine göre AYRI AYRI belirlenmelidir.",
        "challenge": {
          "question": "\"Eyvah, geç kaldık!\" cümlesindeki \"eyvah\" hangi sözcük türüdür?",
          "answer": "Ünlem (bir tedirginlik/pişmanlık bildiriyor)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-10-fiiller",
    "topicTitle": "Fiiller",
    "sections": [
      {
        "step": 1,
        "title": "Haber Kipleri: Zaman Bildiren Kipler",
        "rule": "Haber (bildirme) kipleri, eylemin NE ZAMAN gerçekleştiğini bildirir. Beş türü vardır: di'li geçmiş (geldi), miş'li geçmiş (gelmiş), şimdiki zaman (geliyor), gelecek zaman (gelecek), geniş zaman (gelir).",
        "challenge": {
          "question": "\"Yarın gelecek.\" cümlesindeki kip nedir?",
          "answer": "Gelecek zaman (haber kipi)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Dilek Kipleri: Tasarı Bildiren Kipler",
        "rule": "Dilek (tasarlama) kipleri ZAMAN bildirmez, bir TASARI/DUYGU bildirir. Dört türü vardır: istek (gele), şart/dilek-şart (gelse), gereklilik (gelmeli), emir (gel — kişi eki dışında ek almaz).",
        "challenge": {
          "question": "\"Keşke gelse.\" cümlesindeki \"gelse\" hangi kiptir?",
          "answer": "Dilek-şart kipi."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Haber Kipi vs Dilek Kipi Karışıklığı",
        "rule": "Bir kipin haber mi dilek mi olduğunu anlamanın testi: cümleye \"NE ZAMAN oldu?\" sorusu makul bir cevapla sorulabiliyorsa HABER kipidir; sorulamıyorsa (henüz gerçekleşmediği için) DİLEK kipidir.",
        "challenge": {
          "question": "\"Ders çalışmalıyım.\" cümlesindeki kip haber midir dilek midir?",
          "answer": "Dilek kipi (gereklilik) — zaman değil zorunluluk bildiriyor."
        },
        "whyWrong": "\"Gelecek\" kesin bir ZAMAN bildirir (haber kipi); \"gelmeli\" ise bir ZORUNLULUK/TASARI bildirir, zaman belirtmez (dilek kipi). İkisi farklı kip gruplarındandır."
      },
      {
        "step": 4,
        "title": "Ek Fiil: İki Görev",
        "rule": "Ek fiil (\"i-\" fiili: -imiş, -idi, -ise, -dir) iki görev üstlenir: (1) İSİMLERİ YÜKLEM yapar (öğrenci + yim → öğrenciyim), (2) basit çekimli bir fiili BİRLEŞİK ZAMANLI yapar (geliyor + du → geliyordu).",
        "challenge": {
          "question": "\"Koşuyormuş.\" cümlesindeki \"-muş\" hangi ek fiil biçimidir?",
          "answer": "Rivayet birleşik zamanı yapan ek fiil (-miş)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Fiilimsi Keşfi: Yüklem Olamayan Fiil Türevi",
        "rule": "\"Gelen\" fiilden türemiştir ama cümlenin yüklemi DEĞİLDİR — yüklem \"gitti\"dir. \"Gelen\", \"adam\"ı nitelemek için kullanılan bir FİİLİMSİdir: fiilden türer, isim/sıfat/zarf gibi görev yapar, ama YÜKLEM OLAMAZ ve kip-kişi eki ALAMAZ.",
        "challenge": {
          "question": "Bir sözcüğün fiilimsi olduğunu hangi test gösterir?",
          "answer": "Kip-kişi eki alamaması ve yüklem olamaması."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Fiilimsi Türleri",
        "rule": "Fiilimsinin üç türü vardır: İSİM-FİİL isim gibi davranır (-mek/-ma/-ış: koşmak, gelme, gidiş); SIFAT-FİİL (ortaç) isim gibi bir varlığı niteler (-en/-ecek/-dik/-miş/-r/-mez: gelen, okunacak); ZARF-FİİL (ulaç) fiili zarf gibi etkiler (-ip/-erek/-ince/-ken/-meden/-dikçe: koşarak, görünce).",
        "challenge": {
          "question": "\"Okunacak kitap\" ifadesindeki \"okunacak\" hangi fiilimsi türüdür?",
          "answer": "Sıfat-fiil (-ecek)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Fiil vs Fiilimsi ve -ma Ekinin Tuzağı",
        "rule": "\"Geldi\" kip-kişi eki taşıdığı için gerçek bir FİİLDİR ve yüklem olabilir. \"Gelince, gelen\" gibi sözcükler ise kip-kişi eki ALAMADIĞI için FİİLİMSİDİR. Ayrıca \"-ma/-me\" eki İKİ farklı görevde bulunabilir: isim-fiil (\"gelme\" = gelmek, isim) ya da olumsuzluk eki (\"gelme!\" = gelmemesi için emir) — bu ikisi karıştırılmamalıdır.",
        "challenge": {
          "question": "\"Yavaş yürüme, geç kalırız.\" cümlesindeki \"yürüme\" isim-fiil midir olumsuzluk mudur?",
          "answer": "Olumsuzluk eki (\"yürüme!\" = yavaş yürümemeni istiyorum, emir kipi olumsuzu)."
        },
        "whyWrong": "Fiil kökünden türese de kip-kişi eki alamayan ve yüklem olamayan sözcükler (gelen, gelince, gelmek) FİİLİMSİDİR, fiil değildir. Yalnız kip-kişi eki taşıyan ve yüklem olabilen sözcük gerçek fiildir."
      },
      {
        "step": 8,
        "title": "Çatı: Özne-Yüklem İlişkisi",
        "rule": "Fiil çatısının özne yönü dört türe ayrılır: ETKEN (özne işi kendi yapar: yazdı), EDİLGEN (özne işi yapan belli değildir, işten etkilenir: yazıldı), DÖNÜŞLÜ (özne işi kendine yapar: yıkandı), İŞTEŞ (özne işi başkasıyla birlikte/karşılıklı yapar: bakıştılar).",
        "challenge": {
          "question": "\"Kapı açıldı.\" cümlesindeki çatı nedir?",
          "answer": "Edilgen çatı (işi yapan belirtilmemiş)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Edilgen vs Dönüşlü Çatı Karışıklığı",
        "rule": "Edilgen ve dönüşlü çatı AYNI EKİ (-in/-il gibi) alabilir; ikisi ekle değil, ANLAMLA ayrılır. Edilgen: özneye işi YAPAN belirsiz/başkasıdır (Çamaşır yıkandı → biri yıkadı). Dönüşlü: özne işi KENDİNE yapar (Çocuk yıkandı → kendini yıkadı).",
        "challenge": {
          "question": "\"Saçları tarandı.\" cümlesi kendi saçını mı tarıyor, başkası mı tarıyor belirsizse hangi çatıdır?",
          "answer": "Edilgen çatı (işi yapan belirsiz/başkası)."
        },
        "whyWrong": "Bu ek hem edilgen (Çamaşır yıkandı) hem dönüşlü (Çocuk yıkandı) çatı yapabilir. Ayrım ekte değil, öznenin işi kendine mi yoksa başkası mı yaptığı ANLAMINDADIR."
      },
      {
        "step": 10,
        "title": "Çatı: Nesne-Yüklem İlişkisi",
        "rule": "Fiil çatısının nesne yönü üçe ayrılır: GEÇİŞLİ fiil nesne alır (\"kitabı\" okudu), GEÇİŞSİZ fiil nesne almaz (uyudu), ETTİRGEN/OLDURGAN çatı ise -dir/-t ekiyle bir fiile YENİ bir nesne ya da özne ekler (koştur-, yazdır-) — işi başkasına yaptırma anlamı katar.",
        "challenge": {
          "question": "\"Bebeği uyuttu.\" cümlesindeki çatı nedir?",
          "answer": "Oldurgan/ettirgen çatı (\"uyu-\" geçişsiz fiiline -t eklenmiş, işi başkasına yaptırma)."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Genel Fiil Analizi",
        "rule": "Bir cümlede kip, fiilimsi ve çatı AYNI ANDA test edilebilir; önce cümlenin GERÇEK YÜKLEMİ (kip-kişi eki taşıyan sözcük) bulunur, sonra diğer fiil türevleri (fiilimsiler) ve çatı ekleri ayrı ayrı incelenir.",
        "challenge": {
          "question": "\"Yorularak eve döndü.\" cümlesinde gerçek yüklem hangisidir?",
          "answer": "\"Döndü\" (yüklem); \"yorularak\" bir zarf-fiildir."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-11-cumlenin-ogeleri",
    "topicTitle": "Cümlenin Ögeleri",
    "sections": [
      {
        "step": 1,
        "title": "Yüklem: Öge Bulmanın Başlangıç Noktası",
        "rule": "YÜKLEM, cümlenin iş/oluş/durumu ya da yargıyı bildiren TEMEL ögesidir; fiil ya da ek fiil almış bir isim olabilir. Öge bulmaya HER ZAMAN yüklemden başlanır.",
        "challenge": {
          "question": "Öge bulmaya hangi ögeden başlanır?",
          "answer": "Yüklemden."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Özne Türleri: Gerçek, Sözde, Gizli",
        "rule": "Özneyi bulmak için yükleme \"kim/ne yaptı, kim/ne oldu?\" sorulur. Üç türü vardır: GERÇEK özne işi bizzat yapar (Ali geldi); SÖZDE özne edilgen fiilde işi yapan değil işten ETKİLENENDİR (Cam kırıldı); GİZLİ özne cümlede yazılmaz, yüklemin kişi ekinden anlaşılır (Geldik → biz).",
        "challenge": {
          "question": "\"Bahçede çiçekler sulandı.\" cümlesindeki özne türü nedir?",
          "answer": "Sözde özne (edilgen çatı — çiçekler işi yapmıyor, işten etkileniyor)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Gerçek Özne vs Sözde Özne",
        "rule": "Sözde özne YALNIZCA edilgen çatılı fiillerde aranır; etken çatılı bir cümlede özne her zaman gerçek öznedir. Bir cümlenin çatısına bakılmadan sözde özne aranamaz.",
        "challenge": {
          "question": "\"Öğretmen dersi anlattı.\" cümlesindeki özne gerçek midir sözde midir?",
          "answer": "Gerçek özne (etken çatı — öğretmen işi bizzat yapıyor)."
        },
        "whyWrong": "Edilgen çatılı bir fiilde özne işi yapan değil, işten ETKİLENENDİR (Cam kırıldı → camı biri kırmıştır). Bu, gerçek öznelik ile temelde farklıdır ve yalnızca edilgen çatıda ortaya çıkar."
      },
      {
        "step": 4,
        "title": "Nesne Türleri: Belirtili ve Belirtisiz",
        "rule": "NESNE, yüklemin bildirdiği işten etkilenen ögedir; yalnız GEÇİŞLİ fiillerde bulunur. BELİRTİLİ nesne belirtme (-i) hâl ekini alır ve \"neyi/kimi?\" sorusuna cevap verir (Kitabı okudu). BELİRTİSİZ nesne hâl eki almaz ve \"ne?\" sorusuna cevap verir (Kitap okudu).",
        "challenge": {
          "question": "\"Elmayı yedi.\" cümlesindeki nesne türü nedir?",
          "answer": "Belirtili nesne (-yı eki almış)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: \"Ne\" Sorusu Özneye mi Nesneye mi Gider?",
        "rule": "Belirtisiz nesne de \"ne?\" sorusuna cevap verdiğinden özneyle karışabilir; ayrımı yapan şey sorunun YÜKLEME nasıl bağlandığıdır: \"ne yaptı/ne oldu?\" cevabı ÖZNEyi, \"neyi/ne?\" (bir işi geçişli fiile bağlayan) cevabı NESNEyi verir.",
        "challenge": {
          "question": "\"Pasta kesildi.\" cümlesindeki \"pasta\" hangi ögedir?",
          "answer": "Özne (sözde özne — edilgen çatı, \"kesilmek\" geçişsiz kullanılmış)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Dolaylı Tümleç: Yönelme, Bulunma, Ayrılma",
        "rule": "DOLAYLI TÜMLEÇ, yönelme (-e), bulunma (-de) ya da ayrılma (-den) hâl eki alan ögedir; \"kime, nerede, nereden, kimden?\" sorularına cevap verir.",
        "challenge": {
          "question": "\"Kardeşimden haber aldım.\" cümlesindeki \"kardeşimden\" hangi ögedir?",
          "answer": "Dolaylı tümleç (-den ayrılma eki, \"kimden?\")."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Zarf Tümleci vs Dolaylı Tümleç",
        "rule": "\"-e/-de/-den\" ekli her öge dolaylı tümleç DEĞİLDİR; ek SEBEP bildiriyorsa (niçin? sorusuna cevap veriyorsa) bu bir ZARF TÜMLECİDİR, dolaylı tümleç değil. Ayrımı ekin kendisi değil, sorduğu SORU TÜRÜ belirler.",
        "challenge": {
          "question": "\"Korkudan bağırdı.\" cümlesindeki \"korkudan\" hangi ögedir?",
          "answer": "Zarf tümleci (\"niçin bağırdı?\" — sebep bildiriyor)."
        },
        "whyWrong": "\"-den\" eki sebep de bildirebilir (Soğuktan üşüdü → niçin üşüdü?). Bu durumda öge yer/kaynak değil SEBEP bildirdiği için ZARF TÜMLECİDİR; ekin kendisi değil sorduğu soru türü ögeyi belirler."
      },
      {
        "step": 8,
        "title": "Edat Tümleci ve Öge Bölünmezliği İlkesi",
        "rule": "EDAT (İLGEÇ) TÜMLECİ, edatla kurulan ve araç/birliktelik/amaç bildiren ögedir (Kalemle yazdı, Seninle geldi). Ayrıca bir ÖGE birden çok sözcükten oluşabilir ama BÖLÜNMEZ — bir tamlama tek ögedir (\"kırmızı arabayı\" tek nesne ögesidir).",
        "challenge": {
          "question": "\"Seninle konuşmak istiyorum.\" cümlesindeki \"seninle\" hangi ögedir?",
          "answer": "Edat tümleci (birliktelik: \"kiminle?\")."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Ara Söz Öge Sayılır mı?",
        "rule": "Virgülle ayrılan ARA SÖZ/AÇIKLAMA, cümlenin öge yapısına DAHİL DEĞİLDİR; bu bir cümle dışı unsurdur ve çıkarıldığında cümlenin öge sayısı değişmez.",
        "challenge": {
          "question": "\"Öğretmenimiz, yani en sevdiğimiz hoca, geldi.\" cümlesinde kaç öge vardır (ara söz hariç)?",
          "answer": "İki: özne (öğretmenimiz) ve yüklem (geldi)."
        },
        "whyWrong": "Virgülle ayrılan ara söz/açıklamalar cümlenin ASIL yapısına değil, bir ögeyi açıklamaya hizmet eder; cümle dışı unsur sayılır ve öge olarak sayılmaz. Öge yapısı ara söz çıkarılınca da aynı kalır."
      },
      {
        "step": 10,
        "title": "Genel Öge Analizi",
        "rule": "Bir cümlede tüm öge türleri BİR ARADA test edilebilir; yöntem her zaman aynıdır: önce yüklem bulunur, sonra yükleme sırasıyla \"kim/ne, neyi/ne, kime/nerede/nereden, nasıl/ne zaman\" soruları sorulur.",
        "challenge": {
          "question": "\"Küçük kardeşim bahçede topla neşeyle oynuyor.\" cümlesinde yüklem hangisidir?",
          "answer": "\"Oynuyor\" — yargıyı bildiren temel öge."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-12-cumle-turleri",
    "topicTitle": "Cümle Türleri",
    "sections": [
      {
        "step": 1,
        "title": "Yüklemine Göre Cümleler: Fiil ve İsim Cümlesi",
        "rule": "Yüklemine göre cümleler ikiye ayrılır: FİİL CÜMLESİ yüklemi çekimli bir fiildir (Çocuk uyudu). İSİM CÜMLESİ yüklemi ek fiil almış bir isim/isim soyludur (O, öğretmendir).",
        "challenge": {
          "question": "\"Yarın toplantı var.\" cümlesi hangi türdür?",
          "answer": "İsim cümlesi (\"var\" isim soylu bir yüklem)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Yüklemin Yerine Göre Cümleler",
        "rule": "Yüklemin cümledeki konumuna göre üç tür vardır: KURALLI (düz) cümlede yüklem SONDADIR (Ali okula gitti). DEVRİK cümlede yüklem sonda DEĞİLDİR (Gitti Ali okula). EKSİLTİLİ cümlede yüklem HİÇ YOKTUR, bağlam ya da üç noktayla tamamlanır (Bahçede güzel çiçekler...).",
        "challenge": {
          "question": "\"İçeri girdi aceleyle.\" cümlesi kurallı mıdır devrik midir?",
          "answer": "Devrik (yüklem \"girdi\" sonda değil, \"aceleyle\" sözcüğünden önce gelmiş)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Devrik vs Eksiltili Cümle",
        "rule": "Devrik cümlede yüklem VARDIR, yalnızca sonda değildir. Eksiltili cümlede ise yüklem HİÇ YOKTUR. Bu, ikisi arasındaki tek ve kesin ayrımdır.",
        "challenge": {
          "question": "\"Okudu kitabı dün.\" cümlesi devrik midir eksiltili midir?",
          "answer": "Devrik (\"okudu\" yüklemi var ama başta)."
        },
        "whyWrong": "Söz diziminden sapma iki farklı nedenle olabilir: yüklemin yeri değişmiştir (devrik) ya da yüklem tamamen EKSİKTİR (eksiltili). Yüklemin var olup olmadığı bakılmadan bu ikisi ayırt edilemez."
      },
      {
        "step": 4,
        "title": "Anlamına Göre Cümleler",
        "rule": "Anlamına göre cümleler dört türdür: OLUMLU (yargı gerçekleşmiş: Geldi), OLUMSUZ (yargı gerçekleşmemiş: Gelmedi), SORU (Geldi mi?), ÜNLEM (duygu/heyecan: Ne güzel gün!). Önemli bir ayrıntı: bir cümle BİÇİMCE olumlu ama ANLAMCA olumsuz olabilir.",
        "challenge": {
          "question": "\"Yağmur hiç durmayacak sanki!\" cümlesi biçimce olumlu mudur olumsuz mudur?",
          "answer": "Biçimce olumsuz (\"durmayacak\" olumsuzluk eki taşıyor) ve anlamca da olumsuzluğu pekiştiriyor."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Yapısına Göre: Basit Cümle",
        "rule": "Yapısına göre sınıflama KPSS'de EN SIK sorulan ölçüttür. BASİT CÜMLE tek yüklem içerir ve hiçbir YAN CÜMLECİK (fiilimsi) barındırmaz (Çocuklar bahçede oynuyor).",
        "challenge": {
          "question": "Basit cümlenin en ayırt edici özelliği nedir?",
          "answer": "Tek yüklemi vardır ve yan cümlecik (fiilimsi) içermez."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Fiilimsi Varsa Cümle Ne Olur?",
        "rule": "\"Koşarak geldi\" cümlesinde \"koşarak\" bir zarf-fiildir (fiilimsi) ve kendi başına bir YAN CÜMLECİK kurar. Tek yüklem olsa da fiilimsi bulunduğu için bu cümle BASİT DEĞİLDİR — BİRLEŞİK bir cümledir (girişik birleşik).",
        "challenge": {
          "question": "\"Ağlayarak anlattı.\" cümlesi basit midir birleşik midir?",
          "answer": "Birleşik (\"ağlayarak\" fiilimsisi yan cümlecik kuruyor)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Birleşik Cümle Türleri",
        "rule": "Birleşik cümle bir TEMEL cümle ve en az bir YAN CÜMLECİKTEN oluşur. Dört türü vardır: GİRİŞİK (fiilimsiyle: Koşarak geldi), ŞARTLI (-se ekiyle: Çalışırsan kazanırsın), İÇ İÇE (bir cümle diğerinin içinde: Ali \"gel\" dedi), Kİ'Lİ (bağlaç \"ki\" ile: Duydum ki gelmiş).",
        "challenge": {
          "question": "\"Erken kalkarsan kahvaltı yapabilirsin.\" cümlesi hangi birleşik cümle türüdür?",
          "answer": "Şartlı birleşik cümle (-arsan şart eki)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Basit vs Birleşik Karışıklığı",
        "rule": "Cümle UZUNLUĞU yapı türünü BELİRLEMEZ. Tek ölçüt fiilimsi (yan cümlecik) varlığıdır: uzun bir cümle fiilimsi yoksa BASİTTİR; kısa bir cümle fiilimsi içeriyorsa BİRLEŞİKTİR.",
        "challenge": {
          "question": "\"Bu sabah çok erken, üstelik de soğuk havada evden çıktım.\" cümlesi basit midir birleşik midir?",
          "answer": "Basit (uzun olsa da hiçbir fiilimsi içermiyor)."
        },
        "whyWrong": "Yapı türünü öge sayısı ya da uzunluk değil, FİİLİMSİ varlığı belirler. Uzun bir cümle fiilimsisizse basit, kısa bir cümle fiilimsiliyse birleşiktir."
      },
      {
        "step": 9,
        "title": "Sıralı ve Bağlı Cümle",
        "rule": "SIRALI CÜMLE, tek başına anlamlı/bağımsız cümlelerin virgül ya da noktalı virgülle bağlanmasıyla kurulur (Kalktı, giyindi, çıktı). BAĞLI CÜMLE ise cümlelerin bir bağlaçla (ve, ama, çünkü) bağlanmasıyla kurulur (Geldi ama görmedi).",
        "challenge": {
          "question": "\"Kitabı aldı, okudu, geri verdi.\" cümlesi hangi türdür?",
          "answer": "Sıralı cümle (bağımsız yargılar virgülle bağlanmış)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Sıralı/Bağlı vs Birleşik Cümle",
        "rule": "Sıralı/bağlı cümlede birleştirilen HER parça TEK BAŞINA bağımsız bir yargıdır. Birleşik cümlede ise yan cümlecik (fiilimsi/şart/ki) TEK BAŞINA bir yargı bildirmez, TEMEL cümleye BAĞIMLIDIR.",
        "challenge": {
          "question": "\"Yağmur yağıyordu, sokaklar boştu.\" cümlesi sıralı mıdır birleşik midir?",
          "answer": "Sıralı cümle (iki bağımsız yargı virgülle bağlanmış)."
        },
        "whyWrong": "Birden fazla fiil içermek tek başına sıralı cümle yapmaz. Eğer fiillerden biri (fiilimsi gibi) tek başına bağımsız bir yargı bildiremiyorsa, cümle sıralı değil BİRLEŞİKTİR."
      },
      {
        "step": 11,
        "title": "Genel Cümle Türü Analizi",
        "rule": "Bir cümle DÖRT ölçüte göre AYNI ANDA sınıflandırılabilir; her ölçüt kendi sorusuyla BAĞIMSIZ olarak incelenir ve birbirini etkilemez.",
        "challenge": {
          "question": "\"Gülerek anlattığı hikâye herkesi güldürdü.\" cümlesi yapısına göre nedir?",
          "answer": "Birleşik cümle (\"gülerek\" ve \"anlattığı\" fiilimsileri yan cümlecik kuruyor)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "turkce",
    "subjectLabel": "Türkçe",
    "topicSlug": "TRK-13-anlatim-bozukluklari",
    "topicTitle": "Anlatım Bozuklukları",
    "sections": [
      {
        "step": 1,
        "title": "İki Ana Bozukluk Grubu",
        "rule": "Anlatım bozukluğu, bir cümlenin ANLAM ya da YAPI bakımından kusurlu olmasıdır. İki ana grup vardır: ANLAMA DAYALI bozukluklar (gereksiz sözcük, çelişki, belirsizlik, mantık hatası) ve YAPIYA DAYALI bozukluklar (özne-yüklem uyumu, öge/ek eksikliği, çatı uyuşmazlığı).",
        "challenge": {
          "question": "Anlatım bozuklukları temelde hangi iki gruba ayrılır?",
          "answer": "Anlama dayalı ve yapıya (dil bilgisine) dayalı bozukluklar."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Gereksiz Sözcük Kullanımı",
        "rule": "GEREKSİZ SÖZCÜK KULLANIMI, aynı anlamı veren iki sözcüğün birlikte kullanılmasıdır. \"Yaklaşık 5 kadar\", \"geri iade etmek\", \"art arda sıralamak\", \"sonuçta neticede\" bu bozukluğun tipik örnekleridir.",
        "challenge": {
          "question": "\"Sonuçta neticede kazandık.\" cümlesindeki bozukluk nedir?",
          "answer": "Gereksiz sözcük kullanımı (\"sonuçta\" ve \"neticede\" aynı anlamda)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Gereksiz Sözcük vs Anlamca Çelişki",
        "rule": "Gereksiz sözcük EŞ ANLAMLI iki ifadenin bir aradalığıdır (geri + iade). Anlamca çelişki ise ZIT/UYUŞMAZ iki anlamın bir aradalığıdır: \"kesinlikle\" (kesinlik) ile \"sanıyorum\" (belirsizlik) birbiriyle ÇELİŞİR.",
        "challenge": {
          "question": "\"Az çok biliyorum.\" ifadesindeki \"az çok\" gereksiz midir çelişkili midir?",
          "answer": "Bu kalıplaşmış bir ifadedir (\"kısmen\" anlamında); iki sözcük burada zıt değil, birlikte yeni bir anlam oluşturur — bozukluk değildir."
        },
        "whyWrong": "İki sözcük AYNI anlamı taşıyorsa gereksizdir (geri iade); ama ZIT/uyuşmaz anlamlar taşıyorsa bu farklı bir bozukluktur — anlamca ÇELİŞKİ. İkisinin düzeltme yolu da farklıdır: birinde fazlalık atılır, diğerinde çelişen sözcüklerden biri değiştirilir."
      },
      {
        "step": 4,
        "title": "Anlam Belirsizliği",
        "rule": "ANLAM BELİRSİZLİĞİ, bir cümlenin BİRDEN FAZLA yoruma açık olmasıdır. \"Ayşe annesini çok özlediğini söyledi\" cümlesinde özleyenin Ayşe mi yoksa annesi mi olduğu belli değildir.",
        "challenge": {
          "question": "\"Öğretmenin öğrencisine kızdığını duydum.\" cümlesinde ne belirsizdir?",
          "answer": "Kızan kişinin kesin olarak kim olduğu (öğretmenin kendisi mi, başka biri mi) net değildir; iyelik yapısı belirsizliğe yol açar."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: Mantık ve Sıralama Hatası",
        "rule": "Bir olayda ÖLÜM her zaman YARALANMADAN sonra gelir; bu yüzden \"ölen ve yaralananlar\" ifadesi gerçek olay sırasına AYKIRIDIR. Bu tür bozukluklara MANTIK/SIRALAMA HATASI denir.",
        "challenge": {
          "question": "\"Doğan ve büyüyen çocuklar mutluydu.\" cümlesinde mantık hatası var mıdır?",
          "answer": "Hayır — doğma büyümeden önce gelir, sıralama gerçek olay akışına uygundur."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Anlam Belirsizliği vs Mantık Hatası",
        "rule": "ANLAM BELİRSİZLİĞİ bir cümlenin BİRDEN ÇOK yoruma açık olmasıdır (kim özledi, netleşmiyor). MANTIK HATASI ise cümlenin TEK bir gerçekliği yanlış sırada/biçimde anlatmasıdır (önce ölüm, sonra yaralanma denilmesi gibi).",
        "challenge": {
          "question": "\"Yaralanan ve ölen sayısı belirsiz.\" cümlesinde mantık hatası var mıdır?",
          "answer": "Hayır — sıralama gerçek olay akışına (önce yaralanma, sonra ölüm) uygundur."
        },
        "whyWrong": "Belirsizlik BİRDEN FAZLA olası yorum barındırır (kim yaptı belirsiz); mantık hatası ise TEK bir yorumu vardır ama bu yorum gerçek dünyayla/olay sırasıyla ÇELİŞİR. İkisi farklı testlerle ayırt edilir."
      },
      {
        "step": 7,
        "title": "Özne-Yüklem Uyumsuzluğu",
        "rule": "ÖZNE-YÜKLEM UYUMSUZLUĞU, öznenin TEKİL/ÇOĞUL ya da KİŞİ bakımından yükleme uymamasıdır. \"Ben ve sen\" özneyle bir araya gelen kişiler her zaman \"BİZ\" sayılır ve yüklem buna göre ÇOĞUL 1. kişi çekimlenmelidir.",
        "challenge": {
          "question": "\"Çocuklar bahçede oynadı.\" cümlesinde özne-yüklem uyumu var mıdır?",
          "answer": "Evet — çoğul özneye (çocuklar) tekil yüklem (oynadı) Türkçede kabul edilebilir bir kullanımdır, uyumsuzluk yoktur."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Nesne/Tümleç Eksikliği",
        "rule": "NESNE/TÜMLEÇ EKSİKLİĞİ, ORTAK bir ögenin FARKLI ÇATI/EK gerektiren iki (veya daha fazla) yüklemle birlikte kullanılmasından doğar. \"Sevmek\" belirtili nesne (-i) ister, \"saygı duymak\" ise dolaylı tümleç (-e) ister; tek bir öge ikisine birden uyamaz.",
        "challenge": {
          "question": "\"Arkadaşını aradı ve yardım etti.\" cümlesindeki bozukluk nedir?",
          "answer": "Nesne/tümleç eksikliği — \"aramak\" -i, \"yardım etmek\" -e ister (doğrusu: \"...ona yardım etti\")."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Özne-Yüklem Uyumu vs Öge Eksikliği",
        "rule": "Özne-yüklem uyumsuzluğu KİŞİ/SAYI sorunudur (özne çoğul, yüklem tekil gibi). Öge eksikliği ise ÇATI/EK sorunudur (bir ögenin iki farklı yükleme aynı anda uymaması). İkisi de yapıya dayalıdır ama farklı noktada bozulur.",
        "challenge": {
          "question": "\"Çocuklar sınıfa girdiler ve oturdular.\" cümlesinde özne-yüklem uyumu mu öge eksikliği mi test edilir?",
          "answer": "Özne-yüklem uyumu (tek özne, çoğul yüklemlerle uyumlu çekimlenmiş — bozukluk yok)."
        },
        "whyWrong": "Özne-yüklem uyumsuzluğu TEK yüklemli cümlelerde kişi/sayı sorunudur. Öge eksikliği ise BİRDEN FAZLA yüklemli cümlelerde ortak bir ögenin çatı/ek uyumsuzluğudur. Yüklem sayısına bakılmadan bu ikisi karıştırılabilir."
      },
      {
        "step": 10,
        "title": "Ek/Yüklem Eksikliği ve Çatı Uyuşmazlığı",
        "rule": "EK/YÜKLEM EKSİKLİĞİ, öge eksikliğinin bir başka görünümüdür: bir öge yalnızca İLK yükleme uyan ekle bırakılmış, İKİNCİ yüklemin gerektirdiği ek unutulmuştur. Aynı mantık TAMLAMA ve ÇATI (geçişli-geçişsiz, etken-edilgen) uyuşmazlıklarında da geçerlidir.",
        "challenge": {
          "question": "\"Kitabı okudum ve beğendim.\" cümlesinde ek eksikliği var mıdır?",
          "answer": "Hayır — \"okumak\" ve \"beğenmek\" ikisi de -i (kitabı) ister, ortak öge her iki yükleme de uyuyor."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Genel Bozukluk Tespiti",
        "rule": "Bir cümlede BİRDEN FAZLA bozukluk türü AYNI ANDA bulunabilir; her biri kendi testiyle (kaç yüklem var, ortak öge uyuyor mu, gereksiz/çelişen sözcük var mı) ayrı ayrı tespit edilmelidir.",
        "challenge": {
          "question": "\"O ve ben, geri iade edilen kitabı okudum.\" cümlesindeki bozuklukları bul.",
          "answer": "Özne-yüklem uyumsuzluğu (doğrusu: okuduk) ve gereksiz sözcük kullanımı (geri iade → yalnız \"iade\" yeterli)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-03-bolme-bolunebilme",
    "topicTitle": "Bölme ve Bölünebilme",
    "sections": [
      {
        "step": 1,
        "title": "Bölme Algoritması",
        "rule": "Bölünen = Bölen × Bölüm + Kalan (A = B×b + k), ve kalan HER ZAMAN bölenden küçüktür: 0 ≤ k < B.",
        "challenge": {
          "question": "0 sayısı 7'ye bölünürse bölüm ve kalan nedir?",
          "answer": "Bölüm 0, kalan 0 (0/n=0, n≠0)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Kalanın Sınırı",
        "rule": "Bir sayı B'ye bölündüğünde alınabilecek en büyük kalan, B−1'dir.",
        "challenge": {
          "question": "Bir sayı 12'ye bölündüğünde kalan en çok kaç olabilir?",
          "answer": "11."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "2, 5, 10 Kuralı",
        "rule": "2 ile bölünme: son rakam çift (0,2,4,6,8). 5 ile: son rakam 0 veya 5. 10 ile: son rakam 0.",
        "challenge": {
          "question": "970 sayısı 2'ye, 5'e ve 10'a bölünür mü?",
          "answer": "Üçüne de bölünür (son rakam 0)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "4 ve 8 Kuralı",
        "rule": "4 ile bölünme: son İKİ basamağın oluşturduğu sayı 4'ün katı olmalı. 8 ile: son ÜÇ basamak 8'in katı olmalı.",
        "challenge": {
          "question": "234 sayısı 4'e bölünür mü (son iki basamağa bak)?",
          "answer": "Hayır — 34, 4'ün katı değildir."
        },
        "whyWrong": "Çiftlik yalnızca 2'ye bölünmeyi garanti eder. 4'e bölünme için son İKİ basamağın (14) 4'ün katı olması gerekir — 14, 4'ün katı değildir, bu yüzden 14 çift olduğu hâlde 4'e bölünmez."
      },
      {
        "step": 5,
        "title": "3 ve 9 Kuralı",
        "rule": "3 ile bölünme: rakamları toplamı 3'ün katı olmalı. 9 ile: rakamları toplamı 9'un katı olmalı. Kalan da rakam toplamının kalanına eşittir.",
        "challenge": {
          "question": "Rakam toplamı 15 olan bir sayı 3'e bölünür mü, 9'a bölünür mü?",
          "answer": "Yalnızca 3'e (15, 3'ün katı ama 9'un katı değil)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "6 Kuralı",
        "rule": "6 ile bölünme: sayı HEM 2'ye HEM 3'e bölünmelidir.",
        "challenge": {
          "question": "18 sayısı 6'ya bölünür mü?",
          "answer": "Evet (çift ve rakam toplamı 9, 3'ün katı)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "11 Kuralı",
        "rule": "11 ile bölünme: sağdan başlayarak rakamlara dönüşümlü +,−,+,− işaretleri verilir; işaretli toplam 11'in katıysa sayı 11'e bölünür.",
        "challenge": {
          "question": "121 sayısında sağdan işaretli toplam kaçtır (1−2+1)?",
          "answer": "0 — 0 da 11'in katı sayıldığından 121, 11'e bölünür."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Bileşik Bölene Bölünme",
        "rule": "n=a×b ve EBOB(a,b)=1 (a,b aralarında asal) ise: n'e bölünme = a'ya VE b'ye bölünme demektir.",
        "challenge": {
          "question": "18=2×9 parçalaması geçerli midir (EBOB(2,9) kaçtır)?",
          "answer": "Evet, geçerli — EBOB(2,9)=1 (aralarında asal)."
        },
        "whyWrong": "2 ve 6 aralarında asal değildir (EBOB(2,6)=2). Bileşik bölen kontrolünde yalnızca ARALARINDA ASAL çarpanlar kullanılabilir — 12 için doğru parçalama 3×4'tür."
      },
      {
        "step": 9,
        "title": "Hazır Sonuçlar",
        "rule": "Ardışık iki tam sayının çarpımı daima 2'ye, ardışık üç tam sayının çarpımı daima 6'ya bölünür.",
        "challenge": {
          "question": "4×5 (ardışık iki sayı) çarpımı 2'ye bölünür mü?",
          "answer": "Evet — ardışık iki sayının çarpımı daima 2'ye bölünür."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-04-ebob-ekok",
    "topicTitle": "EBOB - EKOK",
    "sections": [
      {
        "step": 1,
        "title": "EBOB ve EKOK Tanımı",
        "rule": "EBOB, sayıları birlikte bölen en büyük doğal sayıdır. EKOK, sayıların ortak katlarının en küçüğüdür.",
        "challenge": {
          "question": "Aralarında asal iki sayının EBOB'u kaçtır?",
          "answer": "1."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Asal Çarpanlarla Hesaplama",
        "rule": "Sayılar asal çarpanlarına ayrılır: EBOB = ortak asal çarpanların KÜÇÜK üsleri; EKOK = tüm asal çarpanların BÜYÜK üsleri.",
        "challenge": {
          "question": "20=2²×5 ve 8=2³ ise EBOB kaçtır?",
          "answer": "4 (ortak asal 2'nin küçük üssü: 2²=4)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "EBOB × EKOK = Çarpım İlişkisi",
        "rule": "İki sayı için: EBOB × EKOK = sayıların çarpımı. Bu özellik ÜÇ ve daha çok sayıda GEÇERLİ DEĞİLDİR.",
        "challenge": {
          "question": "Bu özellik 3 sayı için de kullanılabilir mi?",
          "answer": "Hayır — yalnızca iki sayı için geçerlidir."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Sınır İlişkileri",
        "rule": "EBOB, sayıların küçüğünden büyük OLAMAZ. EKOK, sayıların büyüğünden küçük OLAMAZ.",
        "challenge": {
          "question": "İki sayının EKOK'u, büyük sayılarından küçük olabilir mi?",
          "answer": "Hayır — EKOK en az büyük sayı kadardır."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Problem Sinyalleri: EBOB mü, EKOK mü?",
        "rule": "\"Eşit parçalara ayırma, en büyük boyutta paketleme, hiç artmadan bölme\" → EBOB. \"Birlikte tekrar, aynı anda çakışma, yeniden buluşma\" → EKOK.",
        "challenge": {
          "question": "'İki koşucu aynı anda başlayıp tekrar aynı noktada buluşuyor' problemi EBOB mü EKOK mü?",
          "answer": "EKOK (buluşma/çakışma sinyali)."
        },
        "whyWrong": "'Birlikte' kelimesi burada 'tekrar buluşma/çakışma' anlamına gelir, bu EKOK sinyalidir. EBOB, parçalama/bölme sorularında kullanılır."
      },
      {
        "step": 6,
        "title": "Kalanlı ve Fark Tipi Problemler",
        "rule": "Hangi sayıya bölünürse bölünsün k kalanını veren sayılar = EKOK×t + k. Her bölende k eksik kalan sayılar = EKOK×t − k.",
        "challenge": {
          "question": "3'e ve 4'e bölününce her ikisinde de 1 eksik kalan en küçük sayı kaçtır?",
          "answer": "11 (EKOK(3,4)=12, 12×1−1=11)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Kesir Kalıpları",
        "rule": "İki kesri de TAM SAYI yapan en küçük kesir = EKOK(paydalar)/EBOB(paylar). İki kesri de TAM BÖLEN en büyük kesir = EBOB(paylar)/EKOK(paydalar).",
        "challenge": {
          "question": "1/2 ve 1/3 kesirlerini tam sayı yapan en küçük kesrin paydası kaçtır (EKOK(2,3))?",
          "answer": "6."
        },
        "whyWrong": "Tam sayı YAPAN kesirde paydaya EKOK, paya EBOB yazılır (ters çevrildiğinde: EKOK(payda)/EBOB(pay)) — EBOB'u paydaların yerine kullanmak yön hatasıdır."
      },
      {
        "step": 8,
        "title": "EBOB'u Verilen Sayı Problemleri",
        "rule": "EBOB'u verilen iki sayı x=EBOB×m, y=EBOB×n biçiminde yazılır (m, n aralarında asaldır).",
        "challenge": {
          "question": "x=5m, y=5n ifadesinde m ve n hangi özelliği taşımalıdır?",
          "answer": "Aralarında asal olmalıdır (EBOB(m,n)=1)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-05-rasyonel-sayilar",
    "topicTitle": "Rasyonel Sayılar (Kesirler)",
    "sections": [
      {
        "step": 1,
        "title": "Rasyonel Sayı ve Kesir Türleri",
        "rule": "Rasyonel sayı, a/b biçiminde yazılabilen (a,b tam sayı, b≠0) her sayıdır. Basit kesrin değeri 1'den küçük, bileşik kesrinki 1 ve üstündür; tam sayılı kesir a b/c = (ac+b)/c ile bileşiğe çevrilir.",
        "challenge": {
          "question": "7/3 bileşik kesrini tam sayılı kesre çevirirsen ne olur?",
          "answer": "2 1/3 (7=3×2+1)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Kesirlerde Dört İşlem",
        "rule": "Toplama/çıkarmada paydalar EKOK'ta eşitlenir. Çarpmada pay×pay, payda×payda çarpılır (önce sadeleştirmek hız kazandırır). Bölmede ikinci kesir ters çevrilip çarpılır.",
        "challenge": {
          "question": "1/4 + 1/3 işleminin sonucu nedir (EKOK=12)?",
          "answer": "7/12 (3/12+4/12)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Sıralama: Payda veya Pay Eşitken",
        "rule": "Paydalar eşitse payı büyük olan kesir büyüktür. Paylar eşitse paydası KÜÇÜK olan kesir büyüktür.",
        "challenge": {
          "question": "3/5 ile 4/5'ten hangisi büyüktür (paydalar eşit)?",
          "answer": "4/5 (payı büyük olan)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "1'e Yakınlık Kuralı",
        "rule": "Pay-payda farkı eşit olan pozitif basit kesirlerde, payı (ve paydası) büyük olan kesir 1'e daha yakındır, dolayısıyla daha büyüktür: 3/4 < 4/5 < 5/6.",
        "challenge": {
          "question": "7/8 ile 3/4'ten hangisi 1'e daha yakındır?",
          "answer": "7/8 (pay-payda farkı 1, daha büyük değerler)."
        },
        "whyWrong": "Bu kural yalnızca PAY SABİTKEN geçerlidir. Burada hem pay hem payda birlikte büyüyor ve farkları sabit (1) kalıyor — bu durumda büyüyen kesir 1'e yaklaşır ve BÜYÜR, küçülmez."
      },
      {
        "step": 5,
        "title": "Negatif Kesirlerde Sıralama",
        "rule": "Negatif kesirlerde büyüklük sıralaması, pozitifteki sıranın TAM TERSİNE döner.",
        "challenge": {
          "question": "−1/2 ile −1/3'ten hangisi büyüktür?",
          "answer": "−1/3 (mutlak değerce küçük olan negatif, değerce büyüktür)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Devirli Ondalığın Kesre Çevrimi",
        "rule": "Devirli ondalığı kesre çevirme: (sayının tamamı − devretmeyen kısım) / (devreden hane kadar 9, devretmeyen hane kadar 0).",
        "challenge": {
          "question": "0,7̄ (7 devirli) hangi kesre eşittir?",
          "answer": "7/9."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Rasyonel Sayıların Yoğunluğu",
        "rule": "İki farklı rasyonel sayı arasında DAİMA sonsuz sayıda başka rasyonel sayı vardır (örneğin ikisinin aritmetik ortalaması).",
        "challenge": {
          "question": "İki farklı rasyonel sayı arasında kaç rasyonel sayı vardır?",
          "answer": "Sonsuz."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-06-basit-esitsizlikler",
    "topicTitle": "Basit Eşitsizlikler",
    "sections": [
      {
        "step": 1,
        "title": "Eşitsizlik ve Temel Yön Kuralı",
        "rule": "Eşitsizliğin iki tarafına aynı sayı eklenir/çıkarılırsa yön DEĞİŞMEZ.",
        "challenge": {
          "question": "x < 7 eşitsizliğinin iki tarafından 2 çıkarılırsa yön değişir mi?",
          "answer": "Hayır, değişmez (x−2 < 5)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Çarpma ve Bölmede Yön Değişimi",
        "rule": "Pozitif sayıyla çarpma/bölme yönü KORUR. NEGATİF sayıyla çarpma/bölme yönü DEĞİŞTİRİR.",
        "challenge": {
          "question": "x < 5 eşitsizliğinin iki tarafı −1 ile çarpılırsa ne olur?",
          "answer": "−x > −5 (yön döner)."
        },
        "whyWrong": "Negatif sayıyla çarpım/bölümde eşitsizliğin YÖNÜ değişir. Doğrusu −x < −3'tür — işareti çevirmeyi unutmak en klasik hatadır."
      },
      {
        "step": 3,
        "title": "Taraf Tarafa Toplama ve Çıkarma",
        "rule": "Aynı yönlü eşitsizlikler taraf tarafa TOPLANABİLİR. Taraf tarafa ÇIKARILAMAZ — çıkarma gerekiyorsa ikinci eşitsizlik −1 ile çarpılıp yönü çevrilir, sonra toplanır.",
        "challenge": {
          "question": "1 < x < 4 ve 2 < y < 6 ise x + y hangi aralıktadır?",
          "answer": "3 < x+y < 10."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Çarpım Aralığı",
        "rule": "Çarpım aralığı bulmak için uç değerlerin DÖRT çarpımı da hesaplanır; en küçüğü alt sınır, en büyüğü üst sınır olur.",
        "challenge": {
          "question": "x∈(1,2), y∈(3,5) ise x·y'nin en büyük değeri kaçtır?",
          "answer": "10 (2×5)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Kare Alma ve 0 Sınırı",
        "rule": "Bir aralık 0'ı içeriyorsa, o aralıktaki sayıların KARESİ için alt sınır 0'DIR (uçların karesi değil).",
        "challenge": {
          "question": "x∈(2,5) (0 içermiyor) ise x²'nin alt sınırı kaçtır?",
          "answer": "4 (2²) — burada 0 yoktur, alt sınır uçtan gelir."
        },
        "whyWrong": "Aralık 0'ı içerdiği için x=0 da mümkündür ve x²=0 olur. Alt sınır 4 DEĞİL, 0'dır: x²∈[0,9)."
      },
      {
        "step": 6,
        "title": "Aralık Gösterimi ve Tam Sayı Sayma",
        "rule": "(a,b) uçları HARİÇ tutar, [a,b] uçları DAHİL eder. a<x<b aralığında (uçlar tam sayıyken) tam sayı adedi b−a−1'dir.",
        "challenge": {
          "question": "5 ≤ x ≤ 8 aralığında kaç tam sayı vardır (uçlar dahil)?",
          "answer": "4 (5,6,7,8)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Ters Çevirmede Yön Dönüşü",
        "rule": "Pozitif sayılarda: 0 < x < y ise 1/x > 1/y'dir — ters alma yönü DÖNDÜRÜR.",
        "challenge": {
          "question": "0 < x < 10 ise 1/x, 1/10'dan büyük müdür küçük müdür?",
          "answer": "Büyüktür (ters alma yönü döndürür)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-07-mutlak-deger",
    "topicTitle": "Mutlak Değer",
    "sections": [
      {
        "step": 1,
        "title": "Mutlak Değer Tanımı",
        "rule": "|x|, x'in 0'a olan uzaklığıdır: x≥0 ise |x|=x, x<0 ise |x|=−x. Mutlak değer asla negatif olmaz.",
        "challenge": {
          "question": "|0| kaçtır?",
          "answer": "0 (0, kendisine 0 uzaklıktadır)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Temel Özellikler: Dağılım",
        "rule": "Mutlak değer ÇARPMA ve BÖLMEYE dağılır (|xy|=|x||y|); ama TOPLAMAYA dağılmaz: |x+y| ≤ |x|+|y| (üçgen eşitsizliği).",
        "challenge": {
          "question": "|10/(−2)| değeri nedir?",
          "answer": "5 (|10|/|−2|=10/2)."
        },
        "whyWrong": "Bu yalnızca eşitsizliktir (≤), eşitlik değil. x ve y farklı işaretliyken |x+y|, |x|+|y|'den kesinlikle küçük çıkar (3 ve −5 örneğinde 2≠8)."
      },
      {
        "step": 3,
        "title": "Kök-Kare İlişkisi",
        "rule": "√(x²) = |x| — x'in kendisi DEĞİL. x negatifken bu fark kritik hâle gelir.",
        "challenge": {
          "question": "x=4 iken √(x²) kaçtır?",
          "answer": "4 (bu durumda x zaten pozitif olduğundan |x|=x)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Mutlak Değerli Denklem Çözümü",
        "rule": "|ifade| = a: a>0 ise ifade=a VEYA ifade=−a (iki çözüm); a=0 ise tek çözüm; a<0 ise ÇÖZÜM YOKTUR.",
        "challenge": {
          "question": "|x| = −3 denkleminin çözümü nedir?",
          "answer": "Çözüm yoktur (mutlak değer negatife eşit olamaz)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "|x−a|=b: Uzaklık Yorumu",
        "rule": "|x−a| = b (b>0) denklemi, x=a+b VEYA x=a−b çözümlerini verir — geometrik olarak a'ya uzaklığı b olan iki noktadır.",
        "challenge": {
          "question": "|x−5| = 3 denkleminin çözümleri nelerdir?",
          "answer": "x=8 veya x=2."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Mutlak Değerli Eşitsizlik",
        "rule": "|x| < a (a>0) → −a < x < a (İÇ bölge). |x| > a → x < −a VEYA x > a (DIŞ bölge, iki kol).",
        "challenge": {
          "question": "|x| > 2 eşitsizliğinin çözüm kümesi nedir?",
          "answer": "x < −2 veya x > 2 (dış bölge)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "İşaret Analizi",
        "rule": "Mutlak değerin içi NEGATİFSE, dışarı TERS işaretle çıkar: x<3 iken |x−3| = 3−x (−(x−3) değil, doğrudan 3−x).",
        "challenge": {
          "question": "x > 5 iken |x−5| ifadesi nasıl açılır?",
          "answer": "x−5 (içi pozitif olduğundan işaret değişmez)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Sıfır Toplamı ve Minimum Mesafe",
        "rule": "|A|+|B|=0 ancak ve ancak A=0 VE B=0 iken sağlanır. |x−p|+|x−q| toplamının minimum değeri, p ile q arasındaki uzaklıktır.",
        "challenge": {
          "question": "|A|+|B|=0 ise A ve B ne olmalıdır?",
          "answer": "İkisi de 0 olmalıdır."
        },
        "whyWrong": "Deneme yapmaya gerek yoktur — minimum değer doğrudan iki noktanın (3 ve −2) arasındaki uzaklığa eşittir (burada 5), x bu iki nokta arasındaki HERHANGİ bir değer olduğunda bu minimum sağlanır."
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-08-uslu-sayilar",
    "topicTitle": "Üslü Sayılar",
    "sections": [
      {
        "step": 1,
        "title": "Üs Kavramı ve Temel Değerler",
        "rule": "aⁿ = a·a·...·a (n tane a çarpımı); a taban, n üstür. a⁰=1 (a≠0), a¹=a.",
        "challenge": {
          "question": "4⁰ kaçtır?",
          "answer": "1 (taban sıfır olmadığı sürece her sayının 0. kuvveti 1'dir)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Çarpma Kuralı",
        "rule": "aᵐ·aⁿ = aᵐ⁺ⁿ — aynı tabanlı çarpımda üsler TOPLANIR.",
        "challenge": {
          "question": "2² · 2³ kaç eder (üslü biçimde)?",
          "answer": "2⁵."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Bölme Kuralı",
        "rule": "aᵐ/aⁿ = aᵐ⁻ⁿ (a≠0) — aynı tabanlı bölmede üsler ÇIKARILIR.",
        "challenge": {
          "question": "5⁷ / 5³ kaç eder (üslü biçimde)?",
          "answer": "5⁴."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Kuvvetin Kuvveti ve Dağılma",
        "rule": "(aᵐ)ⁿ = aᵐ·ⁿ (üsler ÇARPILIR). (a·b)ⁿ = aⁿ·bⁿ ve (a/b)ⁿ = aⁿ/bⁿ (üs, çarpım/bölümün her iki tarafına dağılır).",
        "challenge": {
          "question": "(3²)³ ifadesi neye eşittir (üslü biçimde)?",
          "answer": "3⁶."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Toplama İstisnası",
        "rule": "Üs kuralları yalnızca ÇARPMA/BÖLME içindir; TOPLAMADA aynı üslü terimler ortak paranteze alınır: 2ⁿ+2ⁿ = 2·2ⁿ = 2ⁿ⁺¹.",
        "challenge": {
          "question": "5ⁿ+5ⁿ ifadesi üslü biçimde neye eşittir?",
          "answer": "2·5ⁿ (5ⁿ⁺¹ değil, çünkü katsayı 2'dir)."
        },
        "whyWrong": "Üs kuralı yalnızca çarpma içindir. Toplamada ortak parantez alınır: 2ⁿ+2ⁿ=2·2ⁿ=2ⁿ⁺¹, 2²ⁿ değil."
      },
      {
        "step": 6,
        "title": "Sıfır ve Negatif Üs",
        "rule": "a⁰ = 1 (a≠0). a⁻ⁿ = 1/aⁿ (a≠0) — negatif üs SAYIYI değil, ÜSSÜ ters çevirir.",
        "challenge": {
          "question": "2⁻⁴ kaçtır?",
          "answer": "1/16 (1/2⁴)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "İşaret Ayrımı",
        "rule": "(−a)ⁿ: n çiftse SONUÇ POZİTİF, n tekse NEGATİF. −aⁿ (parantezsiz) ise üs yalnız a'ya işler, sonuç DAİMA −(aⁿ)'dir.",
        "challenge": {
          "question": "−2² kaçtır?",
          "answer": "−4 (üs yalnız 2'ye işler, sonra eksi eklenir)."
        },
        "whyWrong": "Parantez olmadan üs yalnızca 2'ye işler: −2⁴=−(2⁴)=−16. Parantezli (−2)⁴ ise tabanı −2 alır ve 16 verir."
      },
      {
        "step": 8,
        "title": "Üslü Denklem",
        "rule": "aˣ = aʸ (a≠0, a≠1, a≠−1) ise x=y'dir. Taban bilinmiyorsa a=0, a=1, a=−1 özel durumları AYRICA kontrol edilir.",
        "challenge": {
          "question": "3^x = 3⁷ denkleminin çözümü nedir?",
          "answer": "x=7."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Karşılaştırma",
        "rule": "Farklı tabanlı üslü sayıları karşılaştırmak için üsleri ORTAK BÖLENDE eşitle, sonra tabanları karşılaştır.",
        "challenge": {
          "question": "2⁶ ile 4³'ten hangisi büyüktür?",
          "answer": "Eşittir: 4³=(2²)³=2⁶."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Birler Basamağı Periyodu",
        "rule": "Kuvvetlerin birler basamağı PERİYODİKTİR (2,3,7,8 → periyot 4; 4,9 → periyot 2). Üs, periyoda bölünür; kalana karşılık gelen rakam okunur (kalan 0 ise dizinin SON elemanı).",
        "challenge": {
          "question": "3¹⁰ sayısının birler basamağı kaçtır?",
          "answer": "9 (3'ün periyodu 3,9,7,1; 10÷4 kalanı 2 → dizinin 2. elemanı)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-09-koklu-sayilar",
    "topicTitle": "Köklü Sayılar",
    "sections": [
      {
        "step": 1,
        "title": "Kök Tanımı ve Kısıtlar",
        "rule": "√a (a≥0): karesi a olan negatif olmayan sayı. ⁿ√a: n çiftse a≥0 gerekir, n tekse a her reel sayı olabilir.",
        "challenge": {
          "question": "³√(−27) kaçtır?",
          "answer": "−3 (tek dereceli kök negatiften alınabilir)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Çarpma ve Bölme Kök Altında Birleşir",
        "rule": "√a·√b = √(ab) (a,b≥0). √a/√b = √(a/b) (b>0) — çarpma ve bölmede kökler TEK kök altında birleşir.",
        "challenge": {
          "question": "√5 · √5 kaç eder?",
          "answer": "5 (√25)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Toplama ve Çıkarma İstisnası",
        "rule": "Toplama/çıkarmada yalnız KÖK İÇİ AYNI olan terimler birleşir: 2√3+5√3=7√3. Kök içleri farklıysa (√2+√3 gibi) birleştirilemez.",
        "challenge": {
          "question": "3√5+2√5 neye eşittir?",
          "answer": "5√5."
        },
        "whyWrong": "Kök yalnız çarpma/bölmeye dağılır. Farklı kök içleri birleştirilemez; √2+√3 sadece yaklaşık bir sayısal değerdir, √5 değildir."
      },
      {
        "step": 4,
        "title": "Kök Dışına Çıkarma ve İçeri Alma",
        "rule": "Kök dışına çıkarma: içteki tam kare çarpan ayrılıp dışarı alınır (√48=√(16·3)=4√3). İçeri alma: katsayının karesi alınıp içeri sokulur (5√2=√50).",
        "challenge": {
          "question": "√18 sadeleştirilmiş biçimiyle nedir?",
          "answer": "3√2 (18=9·2)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Karşılaştırma",
        "rule": "Farklı köklü ifadeleri karşılaştırmak için katsayı kök içine alınır (a√b=√(a²b)), sonra kök içleri karşılaştırılır.",
        "challenge": {
          "question": "4√3 kaç kök içine alınmış biçimdedir?",
          "answer": "√48 (4²·3=48)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Kesirli Üs Köprüsü",
        "rule": "ⁿ√(aᵐ) = a^(m/n) — kök derecesi payda, kök içindeki üs pay olur. √a = a^(1/2).",
        "challenge": {
          "question": "√a hangi kesirli üsle yazılır?",
          "answer": "a^(1/2)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Payda Rasyonelleştirme",
        "rule": "Tek terimli payda: pay ve payda aynı kökle çarpılır (1/√a=√a/a). İki terimli payda: EŞLENİKLE çarpılır — (√a−√b)(√a+√b)=a−b.",
        "challenge": {
          "question": "1/√3 ifadesinin rasyonelleştirilmiş biçimi nedir?",
          "answer": "√3/3."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Eşlenik İşareti Tuzağı",
        "rule": "Eşlenik, paydadaki TERS işaretle çarpılan terimdir: √a−√b'nin eşleniği √a+√b'dir, kendisi DEĞİLDİR.",
        "challenge": {
          "question": "√7+√2'nin eşleniği nedir?",
          "answer": "√7−√2 (işaret ters çevrilir)."
        },
        "whyWrong": "Aynı işaretle çarpmak iki kare toplamına değil, ifadenin karesine götürür ve kök kaybolmaz. Köksüzleştirme yalnızca TERS işaretli eşlenikle olur."
      },
      {
        "step": 9,
        "title": "Tam Kareye Tamamlama",
        "rule": "√x'in tam sayı olması için x TAM KARE olmalıdır; eksik olan asal çarpan tamamlanarak en küçük k bulunur.",
        "challenge": {
          "question": "√(18k) ifadesini tam sayı yapan en küçük pozitif k kaçtır?",
          "answer": "2 (18=2·3²; eksik çarpan 2, 18·2=36=6²)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-10-carpanlara-ayirma",
    "topicTitle": "Çarpanlara Ayırma ve Özdeşlikler",
    "sections": [
      {
        "step": 1,
        "title": "Ortak Çarpan Parantezi",
        "rule": "ab + ac = a(b + c) — her terimde ortak olan çarpan parantezine alınır.",
        "challenge": {
          "question": "4a + 4b ifadesinin ortak çarpanı nedir?",
          "answer": "4 — 4(a+b)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Gruplandırma",
        "rule": "Dört terimli ifade ikişerli gruplanır, her grup kendi ortak çarpanına ayrılır, ortaya çıkan ortak parantez tekrar dışarı alınır: ax+ay+bx+by=(a+b)(x+y).",
        "challenge": {
          "question": "ax+bx+ay+by ifadesi gruplandırmayla nasıl ayrılır?",
          "answer": "x(a+b)+y(a+b) = (a+b)(x+y)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Tam Kare Açılımı",
        "rule": "(a+b)² = a² + 2ab + b². (a−b)² = a² − 2ab + b² — ortadaki terim (2ab) asla unutulmamalıdır.",
        "challenge": {
          "question": "(x−3)² ifadesinin açılımı nedir?",
          "answer": "x²−6x+9."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Eksik Orta Terim Hatası",
        "rule": "(a+b)² açılırken ortadaki terim (2ab) MUTLAKA yazılmalıdır; (a+b)²=a²+b² yazmak temel bir açılım hatasıdır.",
        "challenge": {
          "question": "(x+1)² açılımında orta terim nedir?",
          "answer": "2x (2·x·1)."
        },
        "whyWrong": "Kare alma toplama içindeki her terime tek tek dağılmaz. (a+b)(a+b) açıldığında mutlaka 2ab çapraz terimi ortaya çıkar ve toplama eklenir."
      },
      {
        "step": 5,
        "title": "İki Kare Farkı",
        "rule": "a² − b² = (a − b)(a + b) — iki terimin ikisi de tam kareyse ve aralarında ÇIKARMA varsa bu özdeşlik uygulanır.",
        "challenge": {
          "question": "x²−16 ifadesi çarpanlarına nasıl ayrılır?",
          "answer": "(x−4)(x+4)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "İki Kare Toplamı Tuzağı",
        "rule": "a² + b² reel katsayılarla ÇARPANLARA AYRILAMAZ; ama (a+b)² − 2ab veya (a−b)² + 2ab biçiminde yeniden yazılabilir (değer hesabı için).",
        "challenge": {
          "question": "a−b=4 ve ab=5 ise a²+b² kaçtır?",
          "answer": "26 — (a−b)²+2ab = 16+10."
        },
        "whyWrong": "(a+b)(a−b) açılımı a²−b² verir, a²+b² değil. Toplam biçiminde çapraz terimler götürülemediğinden reel çarpanlara ayrılamaz."
      },
      {
        "step": 7,
        "title": "Küp Özdeşlikleri",
        "rule": "a³ − b³ = (a − b)(a² + ab + b²). a³ + b³ = (a + b)(a² − ab + b²) — ilk çarpanın işareti, ikinci çarpanın orta teriminin TERSİDİR.",
        "challenge": {
          "question": "x³ + 27 ifadesi çarpanlarına nasıl ayrılır?",
          "answer": "(x+3)(x²−3x+9)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Toplam-Çarpım Yöntemi",
        "rule": "x² + bx + c = (x+m)(x+n) biçiminde ayrılır; burada m·n = c ve m+n = b'dir (toplam-çarpım yöntemi).",
        "challenge": {
          "question": "x² − 7x + 12 ifadesi çarpanlarına nasıl ayrılır?",
          "answer": "(x−3)(x−4) (çarpımı 12, toplamı −7 olan −3 ve −4)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Simetrik Kalıplar ve Hızlı Hesap",
        "rule": "a + 1/a = k verilirse a² + 1/a² = k² − 2 bulunur (kare alınca fazladan gelen 2 çıkarılır). Aynı özdeşlikler büyük sayıları hızlı çarpmakta da kullanılır: 99² = (100−1)² = 9801.",
        "challenge": {
          "question": "47² − 37² işlemi özdeşlikle nasıl hızlı hesaplanır?",
          "answer": "(47−37)(47+37) = 10·84 = 840."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-11-oran-oranti",
    "topicTitle": "Oran ve Orantı",
    "sections": [
      {
        "step": 1,
        "title": "Oran Tanımı ve İçler-Dışlar",
        "rule": "Oran, aynı birimden iki çokluğun bölümüdür (a/b) ve BİRİMSİZDİR. Orantı, iki oranın eşitliğidir: a/b=c/d ⇔ a·d=b·c (içler-dışlar çarpımı).",
        "challenge": {
          "question": "3/x = 9/12 orantısında x kaçtır?",
          "answer": "4 (3·12=9·x → x=4)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Orantı Sabiti Tekniği",
        "rule": "a/3 = b/5 = k dersek, her iki oran da aynı k sabitine eşit olur: a=3k, b=5k. Bu, oranı işlem yapılabilir gerçek değere çevirir.",
        "challenge": {
          "question": "a/6 = b/11 = k ise a ve b nasıl yazılır?",
          "answer": "a=6k, b=11k."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Oran vs Gerçek Değer Tuzağı",
        "rule": "Oranlar GERÇEK DEĞER DEĞİLDİR; '2/7 oranındaki sayılar' denince bunlar 2k ve 7k biçimindedir, k belirlenmeden kesin değerleri bilinemez.",
        "challenge": {
          "question": "Oranı 1/4 olan iki sayının farkı 9 ise büyük sayı kaçtır?",
          "answer": "12 — 4k−k=9 → k=3 → büyük sayı 4k=12."
        },
        "whyWrong": "Oran yalnızca büyüklük ilişkisini verir. Sayılar 2k ve 7k biçimindedir; k'yı belirleyecek ek bir bilgi (toplam, fark vb.) olmadan kesin değer bulunamaz."
      },
      {
        "step": 4,
        "title": "Orantı Sabitiyle Problem Çözümü",
        "rule": "Çözüm şablonu: (1) oranı k ile gerçek değere çevir, (2) verilen toplam/fark denklemini kur, (3) k'yi bul, (4) istenen değeri k ile hesapla.",
        "challenge": {
          "question": "a/2=b/3=k ve a+b=15 ise b kaçtır?",
          "answer": "9 (2k+3k=15 → k=3 → b=3k=9)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Toplama Özelliği",
        "rule": "a/b = c/d = k ise (a+c)/(b+d) = k'dır (paydalar toplamı 0 değilse) — paylar kendi aralarında, paydalar kendi aralarında toplanır.",
        "challenge": {
          "question": "1/3 = 4/12 = k ise (1+4)/(3+12) kaçtır?",
          "answer": "5/15 = 1/3 = k."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Doğru Orantı ve Ters Orantı",
        "rule": "Doğru orantı: BÖLÜM sabittir, y=k·x (biri artarken diğeri aynı oranda artar). Ters orantı: ÇARPIM sabittir, x·y=k (biri artarken diğeri aynı oranda azalır).",
        "challenge": {
          "question": "Kumbaradaki paranın miktarı ile gün sayısı arasında (her gün sabit miktar eklenirse) nasıl bir orantı vardır?",
          "answer": "Doğru orantı (bölüm sabit: günlük ekleme miktarı)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Ters Orantı Problemi",
        "rule": "İşçi sayısı ile bitirme süresi ters orantılıdır; işçi×gün çarpımı (toplam iş) sabit kalır: 4·6 = 8·x.",
        "challenge": {
          "question": "6 musluk bir havuzu 4 saatte dolduruyorsa 3 musluk kaç saatte doldurur?",
          "answer": "8 saat (6·4=3·x → x=8)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Karma Orantı Pay-Payda Yerleşimi",
        "rule": "a, b ile DOĞRU ve c ile TERS orantılıysa: doğru orantılı çokluk (b) PAYA, ters orantılı çokluk (c) PAYDAYA yazılır → a·c/b sabittir.",
        "challenge": {
          "question": "x, y ile ters ve z ile doğru orantılıysa hangi ifade sabittir?",
          "answer": "x·y/z sabittir (z paya, y paydaya yazılır)."
        },
        "whyWrong": "Yerleşim rastgele değildir: doğru orantılı çokluk PAYA, ters orantılı çokluk PAYDAYA yazılır. a·b/c yazmak (b ve c'yi ters yerleştirmek) sonucu tersine çevirir."
      },
      {
        "step": 9,
        "title": "Ters Orantılı Paylaşım",
        "rule": "Bir büyüklüğe TERS orantılı paylaştırma yapılırken önce verilen sayıların TERSLERİ alınır; bu tersler artık DOĞRU orantı gibi paylaştırılır.",
        "challenge": {
          "question": "60, 1/2 ve 1/3 ile ters orantılı olarak paylaştırılırsa büyük pay kaçtır?",
          "answer": "36 (tersler 2:3, 2k+3k=60 → k=12, büyük pay 3k=36)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-12-birinci-dereceden-denklemler",
    "topicTitle": "Birinci Dereceden Denklemler",
    "sections": [
      {
        "step": 1,
        "title": "Denklem ve Eşitliğin Korunumu",
        "rule": "ax + b = 0 (a≠0) biçimindeki denklemin çözümü x=−b/a'dır. Eşitlik korunur: iki tarafa aynı sayı eklenebilir/çıkarılabilir, iki taraf aynı (sıfırdan farklı) sayıyla çarpılabilir/bölünebilir.",
        "challenge": {
          "question": "5x − 10 = 0 denkleminin çözümü nedir?",
          "answer": "x=2."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Çözüm Şablonu",
        "rule": "Çözüm şablonu dört adımdır: (1) payda varsa EKOK ile kurtul, (2) parantezleri aç, (3) x'liler bir tarafa sabitler diğer tarafa (işaret değiştirerek), (4) katsayıya böl.",
        "challenge": {
          "question": "2x + 3 = 11 denkleminin çözümü nedir?",
          "answer": "x=4."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Kesirli Denklem Çözümü",
        "rule": "Paydalı denklemde ilk adım, paydaların EKOK'u ile İKİ TARAFI da çarpıp kesirlerden kurtulmaktır.",
        "challenge": {
          "question": "x/4 + x/2 = 9 denkleminin çözümü nedir?",
          "answer": "x=12 (EKOK 4 ile çarp: x+2x=36 → 3x=36)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Taraf Değiştirme vs Bölme Karışıklığı",
        "rule": "TOPLANAN/ÇIKARILAN bir terim karşıya İŞARET DEĞİŞTİREREK geçer; ÇARPAN bir sayı ise karşıya BÖLÜNEREK geçer (işaret değişmez).",
        "challenge": {
          "question": "7x=21 denkleminde x kaçtır?",
          "answer": "x=3 (21, 7'ye bölünür)."
        },
        "whyWrong": "3, x'i ÇARPAN bir katsayıdır; toplanan bir terim değildir. Katsayılar karşıya işaret değiştirerek değil, BÖLÜNEREK geçer: x=15/3=5."
      },
      {
        "step": 5,
        "title": "Çözüm Sayısı Analizi",
        "rule": "ax=b biçiminde: a≠0 ise TEK çözüm (x=b/a) vardır; a=0 ve b≠0 ise ÇÖZÜM YOKTUR; a=0 ve b=0 ise SONSUZ çözüm vardır (her x).",
        "challenge": {
          "question": "0·x = 7 denkleminin kaç çözümü vardır?",
          "answer": "Hiç (0, 7'ye eşit olamaz — çözümsüz)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Çözümsüz vs Sonsuz Çözüm",
        "rule": "0=b (b≠0) İMKANSIZ bir ifadedir → ÇÖZÜM YOKTUR. 0=0 ise HER ZAMAN doğrudur → SONSUZ çözüm vardır. İkisi de a=0 durumudur, b'nin sıfır olup olmaması sonucu ayırır.",
        "challenge": {
          "question": "3x+1=3x+4 denkleminin çözüm kümesi nedir?",
          "answer": "Boş küme — sadeleşince 1=4 (imkansız), çözüm yok."
        },
        "whyWrong": "a=0 çıkması tek başına yeterli değildir. Sağ taraf da sıfırsa (0=0) denklem her x için doğrudur, yani sonsuz çözüm vardır — çözümsüzlük yalnız b≠0 iken geçerlidir."
      },
      {
        "step": 7,
        "title": "İki Bilinmeyenli Sistem: Yok Etme",
        "rule": "Yok etme yönteminde bir bilinmeyenin katsayıları eşitlenir (ya da zaten eşitse), denklemler taraf tarafa TOPLANIR ya da ÇIKARILIR ki o bilinmeyen yok olsun.",
        "challenge": {
          "question": "2x+y=8 ve x−y=1 sisteminde denklemleri toplarsak hangi bilinmeyen kalır?",
          "answer": "Yalnızca x kalır (y'ler birbirini götürür): 3x=9."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Sözel Çeviri Sıralama Tuzağı",
        "rule": "\"3 katının 5 fazlası\" = 3x+5 (önce katla, sonra ekle). \"5 fazlasının 3 katı\" = 3(x+5) (önce ekle, sonra katla) — Türkçe okunuş sırası çeviriyi belirler.",
        "challenge": {
          "question": "\"Bir sayının yarısının 2 eksiği\" ifadesi nasıl yazılır?",
          "answer": "x/2 − 2 (önce yarısı alınır, sonra 2 çıkarılır)."
        },
        "whyWrong": "\"5 fazlasının 3 katı\" önce toplama sonra çarpma gerektirir: 3(x+5)=3x+15. Bu, 3x+5'ten farklı bir ifadedir — okunuş sırası parantezin yerini belirler."
      },
      {
        "step": 9,
        "title": "Denklemi Ölçekleme",
        "rule": "KPSS'de çoğu zaman x'in kendisi değil, x'i içeren bir İFADENİN değeri sorulur; denklemin tamamı uygun bir sayıyla çarpılarak/bölünerek istenen ifadeye doğrudan ulaşılabilir.",
        "challenge": {
          "question": "3x−1=8 ise 6x−2 kaçtır?",
          "answer": "16 (denklemin tamamı 2 ile çarpılır: 2·8=16)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-13-problemler",
    "topicTitle": "Problemler",
    "sections": [
      {
        "step": 1,
        "title": "Ortak Problem Şablonu",
        "rule": "Her problem tipi aynı dört adımı izler: (1) bilinmeyeni seç, (2) sözel ifadeyi denkleme çevir, (3) denklemi çöz, (4) SORULAN değere dön.",
        "challenge": {
          "question": "Bir problemde bulunan x değeri her zaman sorunun cevabı mıdır?",
          "answer": "Hayır — çoğu zaman istenen, x'ten türetilen başka bir değerdir."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Sayı Problemleri",
        "rule": "Sayı problemleri doğrudan çeviridir; ardışık sayı sorularında ORTANCA sayı bilinmeyen seçilirse işlem kısalır.",
        "challenge": {
          "question": "Ardışık iki sayının toplamı 25 ise büyük sayı kaçtır?",
          "answer": "13 (n+(n+1)=25 → n=12, büyük=13)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Kesir Problemleri",
        "rule": "'Kalanının' kelimesi görülünce, kesir BÜTÜNE değil KALANA uygulanır; bütün x alınır (veya paydaların EKOK'u).",
        "challenge": {
          "question": "Bir havuzun yarısı dolu; kalanının 1/4'ü daha doldurulursa havuz kaçta kaça çıkar?",
          "answer": "5/8 (1/2 + (1/2)(1/4) = 1/2+1/8)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Yaş Problemleri",
        "rule": "İki kişinin yaş FARKI zamanla DEĞİŞMEZ; yaş ORANI zamanla değişir. 't yıl önce/sonra' ifadesi HERKESE aynı t kadar işlenir.",
        "challenge": {
          "question": "İki kardeşin yaş farkı 6'dır. 5 yıl sonra bu fark kaç olur?",
          "answer": "Yine 6 (fark asla değişmez)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Yüzde Problemleri",
        "rule": "Yüzde değişimler ÇARPAN modeliyle işlenir: %x artış → ×(1+x/100), %x azalış → ×(1−x/100). ARDIŞIK yüzdeler ÇARPILIR, toplanmaz.",
        "challenge": {
          "question": "%25 artışın çarpan karşılığı nedir?",
          "answer": "×1,25 (1+25/100)."
        },
        "whyWrong": "İkinci zam ilk zamdan sonraki YENİ fiyata uygulanır. Çarpanlar (1,1 ve 1,1) çarpılmalıdır: 1,1×1,1=1,21, yani gerçek artış %21'dir."
      },
      {
        "step": 6,
        "title": "Kâr-Zarar Problemleri",
        "rule": "Satış = Maliyet(1 ± yüzde/100). Yüzde kâr/zarar AKSİ belirtilmedikçe MALİYET üzerinden hesaplanır; 'satış üzerinden' denirse taban değişir.",
        "challenge": {
          "question": "Maliyeti 150 TL olan ürün %10 zararla satılırsa satış fiyatı kaç TL'dir?",
          "answer": "135 TL (150×0,90)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Faiz Problemleri",
        "rule": "Basit faiz: F = A·n·t/100 (A anapara, n yıllık faiz oranı %, t yıl). Süre AY cinsindense payda 1200 olur: F = A·n·t/1200.",
        "challenge": {
          "question": "10000 TL anapara %10 yıllık faizle 6 ay bekletilirse faiz getirisi kaç TL'dir?",
          "answer": "500 TL (10000·10·6/1200)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Karışım Problemleri",
        "rule": "Karışım oranı daima MADDE/TOPLAM'dır. Karışımlar birleştirilirken MADDE miktarları toplanır; su eklemek madde miktarını DEĞİŞTİRMEZ, yalnızca toplamı artırır.",
        "challenge": {
          "question": "%40 tuzlu 50 gram karışıma 50 gram daha su eklenirse yeni oran yüzde kaçtır?",
          "answer": "%20 (tuz 20g sabit, toplam 100g'a çıktı: 20/100)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Hareket Problemleri",
        "rule": "Ortalama hız = TOPLAM yol / TOPLAM zaman'dır — hızların aritmetik ortalaması ALINMAZ. Birbirine doğru hareket → hızlar TOPLANIR (V1+V2); kovalama (aynı yön) → hızlar ÇIKARILIR (V1−V2).",
        "challenge": {
          "question": "Birbirine doğru hareket eden 80 km/s ve 60 km/s hızındaki iki araç hangi hızla yaklaşır?",
          "answer": "140 km/s (V1+V2)."
        },
        "whyWrong": "Bu hesap gidiş ve dönüşte GEÇEN SÜRELERİN farklı olduğunu göz ardı eder. Doğru yöntem toplam yolu toplam zamana bölmektir; sonuç genelde iki hızın aritmetik ortalamasından farklı çıkar (burada 48 km/s)."
      },
      {
        "step": 10,
        "title": "İşçi-Havuz Problemleri",
        "rule": "Bir işi t saatte bitiren birim zamanda işin 1/t'sini yapar. Birlikte çalışan a ve b sürelerindeki işçiler için 1/a + 1/b = 1/T (T: birlikte bitirme süresi). Boşaltan musluk NEGATİF katılır: 1/a − 1/b.",
        "challenge": {
          "question": "Bir işi 4 saatte biten işçi ile 4 saatte biten başka bir işçi birlikte çalışırsa iş kaç saatte biter?",
          "answer": "2 saat (1/4+1/4=1/2 → T=2)."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Ortalama Problemleri",
        "rule": "Ortalama = toplam/adet, bu yüzden toplam = ortalama × adet'tir. Ortalama soruları ORTALAMALARLA değil TOPLAMLARLA çözülür; ortalaması o olan gruba o değerinde bir eleman eklenirse ortalama DEĞİŞMEZ.",
        "challenge": {
          "question": "8 sayının ortalaması 20'dir. Toplamları kaçtır?",
          "answer": "160 (8×20)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-14-kumeler",
    "topicTitle": "Kümeler",
    "sections": [
      {
        "step": 1,
        "title": "Küme Tanımı ve Alt Küme İlişkisi",
        "rule": "Küme, iyi tanımlanmış nesneler topluluğudur; s(A) eleman sayısını gösterir. A'nın her elemanı B'de ise A⊆B (A, B'nin alt kümesidir). Boş küme (∅) her kümenin alt kümesidir.",
        "challenge": {
          "question": "∅, her kümenin alt kümesi midir?",
          "answer": "Evet, her zaman."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Alt Küme Sayısı Formülü",
        "rule": "n elemanlı bir kümenin alt küme sayısı 2ⁿ'dir (her eleman için 'alınır/alınmaz' iki seçenek vardır).",
        "challenge": {
          "question": "4 elemanlı bir kümenin kaç alt kümesi vardır?",
          "answer": "16 (2⁴)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Alt Küme vs Öz Alt Küme",
        "rule": "Alt küme sayısı 2ⁿ, kümenin KENDİSİNİ de içerir. Öz alt küme sayısı 2ⁿ−1'dir — yalnızca kümenin kendisi hariç tutulur, boş küme yine dahildir.",
        "challenge": {
          "question": "Boş küme öz alt küme sayılır mı?",
          "answer": "Evet — yalnızca kümenin kendisi öz alt küme sayılmaz."
        },
        "whyWrong": "Öz alt küme tanımında yalnızca kümenin KENDİSİ dışlanır. Boş küme (∅) öz alt kümedir ve sayıma dahildir; çıkarılan tek eleman kümenin kendisidir."
      },
      {
        "step": 4,
        "title": "Küme İşlemleri",
        "rule": "Birleşim A∪B: A VEYA B'de olan elemanlar. Kesişim A∩B: hem A HEM B'de olanlar. Fark A\\B: A'da olup B'de OLMAYANLAR. Tümleyen A': evrensel kümede olup A'da OLMAYANLAR.",
        "challenge": {
          "question": "A={1,2,3}, B={2,3,4} ise A∩B nedir?",
          "answer": "{2,3}."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "De Morgan Kuralları",
        "rule": "De Morgan kuralları: (A∪B)' = A'∩B' ve (A∩B)' = A'∪B' — tümleyen alınınca ∪ ile ∩ YER DEĞİŞTİRİR.",
        "challenge": {
          "question": "(A∪B)' ifadesi De Morgan ile nasıl yazılır?",
          "answer": "A'∩B'."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Eleman Sayısı Formülü",
        "rule": "s(A∪B) = s(A) + s(B) − s(A∩B) — kesişimdeki elemanlar hem s(A) hem s(B)'de sayıldığından bir kez ÇIKARILIR.",
        "challenge": {
          "question": "A ve B ayrık kümelerse (A∩B=∅) s(A∪B) nedir?",
          "answer": "s(A)+s(B) (çıkarılacak terim yok)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Birleşim Formülünde İşaret Hatası",
        "rule": "s(A∪B) formülünde kesişim TERİMİ ÇIKARILIR, eklenmez: s(A∪B)=s(A)+s(B)−s(A∩B). Kesişimi eklemek, o bölgeyi üç kez saymak anlamına gelir.",
        "challenge": {
          "question": "s(A)=8, s(B)=6, s(A∩B)=2 ise s(A∪B) kaçtır?",
          "answer": "12 (8+6−2)."
        },
        "whyWrong": "Kesişim zaten s(A) ve s(B)'nin her ikisinde de sayılmıştır. Onu bir kez daha eklemek üç kata çıkarır; doğru işlem kesişimi bir kez ÇIKARMAKTIR."
      },
      {
        "step": 8,
        "title": "Üç Küme Formülü",
        "rule": "s(A∪B∪C) = s(A)+s(B)+s(C) − s(A∩B) − s(A∩C) − s(B∩C) + s(A∩B∩C) — tekliler toplanır, ikili kesişimler çıkarılır, üçlü kesişim geri eklenir.",
        "challenge": {
          "question": "Üç küme ayrıksa (hiç kesişim yoksa) s(A∪B∪C) nedir?",
          "answer": "s(A)+s(B)+s(C) (tüm kesişim terimleri sıfır)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Venn Bölge Dili",
        "rule": "\"Yalnız A\" = s(A)−s(A∩B). \"En az biri\" = s(A∪B). \"Hiçbiri\" = evrensel−s(A∪B). \"Tam olarak biri\" = s(A∪B)−s(A∩B).",
        "challenge": {
          "question": "\"Tam olarak biri\" ifadesi hangi formülle bulunur?",
          "answer": "s(A∪B)−s(A∩B) (yalnız A ile yalnız B'nin toplamı)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-15-permutasyon-kombinasyon-olasilik",
    "topicTitle": "Permütasyon, Kombinasyon ve Olasılık",
    "sections": [
      {
        "step": 1,
        "title": "Sayma İlkeleri",
        "rule": "Toplama ilkesi: bir iş 'YA A YA B' yoluyla yapılıyorsa toplam yol sayısı a+b'dir (ayrık seçenekler). Çarpma ilkesi: bir iş 'ÖNCE A SONRA B' adımıyla yapılıyorsa toplam yol sayısı a×b'dir (ardışık adımlar).",
        "challenge": {
          "question": "3 gömlek ve 2 pantolonla kaç farklı kombin yapılır?",
          "answer": "6 (3×2, ardışık seçim)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Permütasyon Temeli",
        "rule": "n elemanın tümünün sıralanış sayısı n!'dir. n elemandan r tanesinin sıralı seçimi (permütasyonu) P(n,r) = n!/(n−r)!'dir.",
        "challenge": {
          "question": "4 kişinin tamamı düz bir sırada kaç farklı şekilde dizilir?",
          "answer": "24 (4!)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Dairesel vs Düz Permütasyon",
        "rule": "Düz sırada n! kullanılır; ancak DAİRESEL (yuvarlak masa) permütasyonda bir kişi SABİTLENİR ve (n−1)! kullanılır.",
        "challenge": {
          "question": "4 kişi yuvarlak bir masaya kaç farklı şekilde oturabilir?",
          "answer": "6 ((4−1)!=3!)."
        },
        "whyWrong": "Yuvarlak masada dönüşle elde edilen aynı düzenler (A-B-C-D-E ile B-C-D-E-A) TEK bir oturma sayılır. Bu yüzden bir kişi sabitlenip yalnızca (n−1)! hesaplanır, n! değil."
      },
      {
        "step": 4,
        "title": "Tekrarlı Permütasyon",
        "rule": "Aynı elemanların tekrar ettiği bir dizide, toplam sıralama sayısı n!'yi tekrar eden grupların faktöriyellerine BÖLEREK bulunur: n!/(a!·b!...).",
        "challenge": {
          "question": "\"ATA\" kelimesinin harfleri kaç farklı şekilde dizilir?",
          "answer": "3 (3!/2!, iki A tekrarlı)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Kombinasyon ve Permütasyon İlişkisi",
        "rule": "n elemandan r'li SIRASIZ seçim (kombinasyon): C(n,r) = n!/(r!(n−r)!). Permütasyon ile kombinasyon şu şekilde bağlıdır: P(n,r) = C(n,r) × r! (seçim × sıralama).",
        "challenge": {
          "question": "C(6,2) kaçtır?",
          "answer": "15 (6!/(2!·4!))."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Permütasyon vs Kombinasyon Kararı",
        "rule": "Karar tek ölçüte dayanır: SIRA/ROL önemli mi? Önemliyse (başkan-yardımcı, şifre, koltuk) PERMÜTASYON; önemsizse (komisyon, ekip, grup) KOMBİNASYON kullanılır.",
        "challenge": {
          "question": "4 kişiden 2 kişilik (rolsüz) bir ekip kaç farklı şekilde kurulur?",
          "answer": "6 (C(4,2)=4!/(2!·2!))."
        },
        "whyWrong": "Komisyonda roller aynıdır (P(5,2)/2!=10 farklı komisyon), başkan-yardımcıda roller farklıdır (P(5,2)=20 farklı atama). Kombinasyon sonucu, permütasyon sonucunun r! kat AZIDIR."
      },
      {
        "step": 7,
        "title": "Olasılık Tanımı",
        "rule": "P(E) = istenen durum sayısı / tüm durum sayısı. Olasılık daima 0 ile 1 arasındadır: imkânsız olay 0, kesin olay 1'dir.",
        "challenge": {
          "question": "Bir zarın atılmasında 7 gelme olasılığı kaçtır?",
          "answer": "0 (imkânsız olay, zarda 7 yok)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Ayrık ve Bağımsız Olaylar",
        "rule": "Ayrık (bağdaşmaz) olaylarda P(A∪B) = P(A)+P(B) (ikisi AYNI ANDA gerçekleşemez). Bağımsız olaylarda P(A∩B) = P(A)×P(B) (biri diğerini ETKİLEMEZ).",
        "challenge": {
          "question": "İki zarın (bağımsız) ikisinin de 6 gelme olasılığı kaçtır?",
          "answer": "1/36 (1/6×1/6)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Tümleyen ile 'En Az Bir' Tekniği",
        "rule": "'En az bir' geçen sorularda doğrudan saymak yerine TÜMLEYEN kullanılır: P(en az bir) = 1 − P(hiçbiri).",
        "challenge": {
          "question": "Bir madeni para 2 kez atıldığında en az bir yazı gelme olasılığı kaçtır?",
          "answer": "3/4 (1−(1/2)²=1−1/4)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "İadeli vs İadesiz Çekim",
        "rule": "İADELİ çekimde her çekimden sonra torbaya geri konur, toplam durum sayısı SABİT kalır. İADESİZ çekimde ise her çekimden sonra toplam durum sayısı 1 AZALIR.",
        "challenge": {
          "question": "8 kişilik bir torbadan iade edilmeden 3 kişi seçilirse üçüncü seçimde kaç kişi kalmıştır (seçimden önce)?",
          "answer": "6 kişi (8−2, ilk iki seçim torbadan çıkmıştır)."
        },
        "whyWrong": "İadesiz çekimde ilk çekilen nesne torbada kalmadığından, ikinci çekimde toplam nesne sayısı 1 AZALMIŞTIR. Paydayı sabit tutmak, iadeli ve iadesiz çekimi karıştırmaktır."
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-16-sayi-dizileri-oruntuler",
    "topicTitle": "Sayı Dizileri ve Örüntüler",
    "sections": [
      {
        "step": 1,
        "title": "Örüntü Türünü Tanıma",
        "rule": "Ardışık terimler arasındaki FARK sabitse dizi ARİTMETİKTİR; ORAN sabitse dizi GEOMETRİKTİR. Fark bile sabit değilse (örn. kare sayılar) ikinci farklara bakılır.",
        "challenge": {
          "question": "1, 3, 9, 27, ... dizisi hangi türdendir?",
          "answer": "Geometrik (ortak oran r=3)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Aritmetik Dizi Genel Terimi",
        "rule": "Aritmetik dizide genel terim aₙ = a₁ + (n−1)·d'dir (a₁: ilk terim, d: ortak fark).",
        "challenge": {
          "question": "İlk terimi 2, ortak farkı 4 olan dizinin 6. terimi kaçtır?",
          "answer": "22 (2+5·4)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "(n−1) Çarpanı Tuzağı",
        "rule": "aₙ = a₁ + (n−1)·d formülünde (n−1) ZORUNLUDUR; n kullanmak (aₙ=a₁+n·d) ilk terime FAZLADAN bir d ekler ve tüm dizide hata yapar.",
        "challenge": {
          "question": "aₙ=a₁+(n−1)d formülünde n=1 iken (n−1) kaçtır?",
          "answer": "0 (ilk terime d hiç eklenmez)."
        },
        "whyWrong": "Bu formül ilk terime (n=1 için) fazladan bir d ekler. Doğru formül aₙ=a₁+(n−1)d'dir; ilk terimde (n−1)=0 olduğundan hiç d eklenmez."
      },
      {
        "step": 4,
        "title": "Aritmetik Dizi Toplamı",
        "rule": "Aritmetik dizide ilk n terimin toplamı Sₙ = n·(a₁+aₙ)/2'dir — terim SAYISI çarpı uç değerlerin ORTALAMASI.",
        "challenge": {
          "question": "İlk terimi 1, son terimi 9 olan 5 terimli bir dizinin toplamı kaçtır?",
          "answer": "25 (5·(1+9)/2)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Geometrik Örüntü",
        "rule": "Geometrik örüntüde ardışık terimler arası ORAN sabittir (ortak oran r); genel terim aₙ = a₁·r^(n−1)'dir.",
        "challenge": {
          "question": "İlk terimi 5, ortak oranı 3 olan dizinin 3. terimi kaçtır?",
          "answer": "45 (5·3²)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Kare Tabanlı Örüntü",
        "rule": "İlk farklar SABİT DEĞİLSE dizi aritmetik DEĞİLDİR; farkların kendisi bir örüntü oluşturuyorsa İKİNCİ farklara bakılır. 1,4,9,16 dizisinde ikinci farklar sabittir (2), kural n²'dir.",
        "challenge": {
          "question": "1, 4, 9, 16 dizisinin 5. terimi kaçtır?",
          "answer": "25 (5²)."
        },
        "whyWrong": "Farklar sabit olmasa da kendi aralarında bir örüntü (ikinci fark) oluşturabilir. Burada ikinci farklar sabit (2) olduğundan dizi kare tabanlıdır: kural n²'dir."
      },
      {
        "step": 7,
        "title": "Şekil Örüntüsü",
        "rule": "Şekil örüntülerinde n. adımdaki nesne sayısı n cinsinden bir kurala bağlanır; artış her adımda SABİTSE kural an+b (doğrusal) biçimindedir.",
        "challenge": {
          "question": "Kuralı 3n−1 olan bir örüntüde 4. adımda kaç nesne vardır?",
          "answer": "11 (3·4−1)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "İki Yönlü Sorular",
        "rule": "\"n. terim kaçtır\" sorularında kural, verilen n değeriyle hesaplanır. \"Bu sayı kaçıncı terimdir\" sorularında ise kural o sayıya EŞİTLENİR ve n için çözülür.",
        "challenge": {
          "question": "Genel terimi aₙ=2n+3 olan dizide 4. terim kaçtır?",
          "answer": "11 (2·4+3)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-17-tablo-grafik-yorumlama",
    "topicTitle": "Tablo ve Grafik Yorumlama",
    "sections": [
      {
        "step": 1,
        "title": "Grafik Türleri ve Amaçları",
        "rule": "Tablo kesin değerleri ve çapraz okumayı, çubuk grafik kategori karşılaştırmasını, çizgi grafik zaman içindeki trendi, daire grafik ise parça-bütün oranını gösterir.",
        "challenge": {
          "question": "Bir sınıftaki not dağılımının parça-bütün oranını göstermek için hangi grafik uygundur?",
          "answer": "Daire (pasta) grafik."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Daire Grafik Köprüsü",
        "rule": "Tüm daire 360° ve %100'e karşılık gelir; bu yüzden %1 = 3,6°'dir. Bir dilimin merkez açısı = yüzdesi × 3,6.",
        "challenge": {
          "question": "Merkez açısı 180° olan dilim, bütünün yüzde kaçıdır?",
          "answer": "%50 (yarım daire)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Yüzde vs Derece Tuzağı",
        "rule": "Yüzde ile derece BİRBİRİNE EŞİT DEĞİLDİR; %25 = 25° yazmak yanlıştır. Doğrusu %25 × 3,6 = 90°'dir.",
        "challenge": {
          "question": "Merkez açısı 36° olan dilim, bütünün yüzde kaçıdır?",
          "answer": "%10 (36/3,6)."
        },
        "whyWrong": "Yüzde 100 birimlik, derece 360 birimlik bir ölçektir. Doğru çeviri %25×3,6=90° işlemiyle yapılır; sayıları doğrudan eşitlemek 3,6 kat küçük bir açı verir."
      },
      {
        "step": 4,
        "title": "Dilim Değeri Hesabı",
        "rule": "Bir dilimin gerçek (sayısal) değerini bulmak İKİ ADIM gerektirir: (1) açıdan/verilen bilgiden yüzdeyi bul, (2) bu yüzdeyi TOPLAM ile çarp.",
        "challenge": {
          "question": "Toplam 400 kişilik bir grupta %25'lik dilimin gerçek değeri kaçtır?",
          "answer": "100 kişi (400×0,25)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Artış Oranı Formülü",
        "rule": "Artış oranı = (yeni değer − eski değer) / eski değer × 100.",
        "challenge": {
          "question": "Bir değer 50'den 60'a çıkarsa artış yüzde kaçtır?",
          "answer": "%20 ((60−50)/50×100)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Artış Oranının Tabanı",
        "rule": "Artış oranında değişim miktarı daima ESKİ (başlangıç) değere bölünür; YENİ değere bölmek farklı ve YANLIŞ bir sonuç verir.",
        "challenge": {
          "question": "Bir değer 40'tan 50'ye çıkarsa artış oranı yüzde kaçtır?",
          "answer": "%25 ((50−40)/40×100)."
        },
        "whyWrong": "Artış oranı BAŞLANGIÇ noktasına göre ölçülür, bu yüzden payda her zaman ESKİ değerdir. Yeni değere bölmek, tamamen farklı (ve yanlış) bir oran verir."
      },
      {
        "step": 7,
        "title": "Yüzde Puan vs Yüzde Artış",
        "rule": "İki yüzde değeri arasındaki FARK 'yüzde puan' ile ifade edilir (25−20=5 puan); bu farkın başlangıç değerine oranı ise 'yüzde ARTIŞ'tır ((5/20)×100=%25).",
        "challenge": {
          "question": "Bir oran %10'dan %15'e çıkarsa yüzde puan farkı kaçtır?",
          "answer": "5 puan (15−10)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Tablo Okuma ve Eksik Değer Bulma",
        "rule": "Tablolarda verilmeyen bir hücre değeri, ilgili TOPLAM satırı/sütunundan bilinen değerler ÇIKARILARAK bulunur.",
        "challenge": {
          "question": "Bir tabloda P=15, R=25, toplam=50 ise eksik değer Q kaçtır?",
          "answer": "10 (50−(15+25))."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Eksen Ölçeği ve Kesikli Eksen Tuzağı",
        "rule": "Eksen ölçeği mutlaka okunmalıdır: KESİKLİ veya sıfırdan başlamayan eksende çubukların görsel oranı gerçek değer oranını YANSITMAZ. Çizgi grafikte de dik eğim büyük değer değil, hızlı DEĞİŞİM anlamına gelir.",
        "challenge": {
          "question": "Çizgi grafikte çok dik bir eğim neyi gösterir?",
          "answer": "Hızlı bir değişimi (artış veya azalış), tek başına büyük bir değeri değil."
        },
        "whyWrong": "Eksen sıfırdan başlamıyorsa (kesikli eksen), görsel uzunluk oranı gerçek sayısal oranı YANSITMAZ. Karşılaştırma her zaman eksendeki sayısal değerlerle yapılmalıdır."
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-18-fonksiyonlar-islem",
    "topicTitle": "Fonksiyonlar ve İşlem",
    "sections": [
      {
        "step": 1,
        "title": "Fonksiyon Tanımı ve Görüntü Hesabı",
        "rule": "Fonksiyon, tanım kümesindeki her elemanı değer kümesinin TEK bir elemanına eşleyen bağıntıdır. f(a) değeri, kuralda x yerine a yazılarak hesaplanır.",
        "challenge": {
          "question": "f(x) = x + 7 ise f(3) kaçtır?",
          "answer": "10."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Fonksiyon vs Bağıntı",
        "rule": "Bir girdiye BİRDEN FAZLA çıktı karşılık geliyorsa bu bir BAĞINTIDIR, FONKSİYON DEĞİLDİR. Fonksiyon olmak için her girdinin tam olarak bir çıktısı olmalıdır.",
        "challenge": {
          "question": "Her x değeri tek bir y'ye gidiyorsa bu bir fonksiyon mudur?",
          "answer": "Evet."
        },
        "whyWrong": "Fonksiyon olmak için her x değerinin TEK bir y görüntüsü olmalıdır. Bir x, birden fazla y'ye gidiyorsa bu yalnızca bir bağıntıdır, fonksiyon değildir."
      },
      {
        "step": 3,
        "title": "Katsayı Bulma",
        "rule": "f(x) = ax + b tipinde a ve b'yi bulmak için İKİ KOŞUL (iki farklı f değeri) gerekir; bu iki denklem birlikte çözülerek a ve b elde edilir.",
        "challenge": {
          "question": "f(x)=ax+b, f(0)=2 ise b kaçtır?",
          "answer": "2 (f(0)=b)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Bileşke Fonksiyon",
        "rule": "(f∘g)(x) = f(g(x)) — İÇTEN dışa uygulanır: önce g hesaplanır, çıkan sonuç f'e girdi olarak verilir.",
        "challenge": {
          "question": "f(x)=x², g(x)=x+2 ise (f∘g)(1) kaçtır?",
          "answer": "9 (önce g(1)=3, sonra f(3)=9)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "f∘g vs g∘f Sıra Tuzağı",
        "rule": "Genel olarak f∘g ≠ g∘f'dir — bileşkede SIRA sonucu değiştirir; hangi fonksiyonun içte hangisinin dışta olduğu net şekilde ayırt edilmelidir.",
        "challenge": {
          "question": "f(x)=x+3, g(x)=x² ise (f∘g)(2) kaçtır?",
          "answer": "7 (önce g(2)=4, sonra f(4)=7)."
        },
        "whyWrong": "Bileşke işlemi sıraya bağımlıdır: hangi fonksiyonun önce (içte), hangisinin sonra (dışta) uygulandığı sonucu değiştirir. f∘g ile g∘f genellikle FARKLI sonuçlar verir."
      },
      {
        "step": 6,
        "title": "Tanımlı İşlem ve Değişme Özelliği",
        "rule": "Tanımlı (özel) işlemde, sembolün kuralı VERİLDİĞİ GİBİ uygulanır. Kuralın değişme özelliği (a∗b=b∗a) olup olmadığı, kuralın simetrik olup olmadığına bakılarak anlaşılır.",
        "challenge": {
          "question": "a∗b = 2a−b tanımlıysa 5∗3 kaçtır?",
          "answer": "7 (2·5−3)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Kaydırmalı Görüntü Tuzağı",
        "rule": "f(x+1) hesaplanırken, kuraldaki x yerine TÜMÜYLE (x+1) yazılır: f(x+1)=(x+1)²+3. Yalnızca sonuca 1 eklemek (f(x)+1) FARKLI ve YANLIŞ bir ifadedir.",
        "challenge": {
          "question": "f(x)=3x ise f(x+1) ifadesi nedir?",
          "answer": "3x+3 (3(x+1))."
        },
        "whyWrong": "f(x+1), kuraldaki x yerine TÜMÜYLE (x+1) yazmayı gerektirir. f(x)+1 ise f'in sonucuna sonradan 1 eklemektir; bu iki işlem genellikle farklı sonuçlar verir."
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-19-dogruda-acilar",
    "topicTitle": "Doğruda ve Açılar",
    "sections": [
      {
        "step": 1,
        "title": "Açı Türleri",
        "rule": "Açı, bir noktadan çıkan iki ışının oluşturduğu şekildir ve derece ile ölçülür. Dar açı 0°–90° arası, dik açı tam 90°, geniş açı 90°–180° arası, doğru açı 180°, tam açı 360°'dir.",
        "challenge": {
          "question": "180° ölçüsündeki bir açı hangi türdendir?",
          "answer": "Doğru açı."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Tümler ve Bütünler Açılar",
        "rule": "Ölçüleri toplamı 90° olan iki açıya TÜMLER açılar denir. Ölçüleri toplamı 180° olan iki açıya BÜTÜNLER açılar denir.",
        "challenge": {
          "question": "Bir açının ölçüsü 20° ise tümler açısı kaçtır?",
          "answer": "70° (90−20)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Tümler vs Bütünler Karışıklığı",
        "rule": "Tümler açı sorulduğunda 90°'DEN, bütünler açı sorulduğunda 180°'DEN çıkarılır; bu iki işlemin karıştırılması en klasik açı hatasıdır.",
        "challenge": {
          "question": "50° ölçüsündeki bir açının bütünler açısı kaçtır?",
          "answer": "130° (180−50)."
        },
        "whyWrong": "Tümler açı 90°'den, bütünler açı 180°'den hesaplanır. 40° için tümler 50°, bütünler ise 140°'dir — bu iki değer birbirinden tamamen farklıdır, karıştırılmamalıdır."
      },
      {
        "step": 4,
        "title": "Ters Açılar ve Komşu Açılar",
        "rule": "İki doğru kesiştiğinde oluşan karşılıklı (TERS) açılar birbirine EŞİTTİR. Ortak kenarı paylaşan KOMŞU açılar ise bir doğru üzerinde olduklarından BÜTÜNLERDİR (toplam 180°).",
        "challenge": {
          "question": "İki doğru kesişiyor, bir açı 110° ise komşu açısı kaç derecedir?",
          "answer": "70° (180−110)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Paralel Doğrular ve Kesen",
        "rule": "Paralel iki doğru bir kesenle kesildiğinde: YÖNDEŞ açılar (F biçimi) EŞİTTİR, İÇ/DIŞ TERS açılar (Z biçimi) EŞİTTİR, İÇ YAN açılar (kesenin aynı tarafında, paralellerin arasında) BÜTÜNLERDİR (180°).",
        "challenge": {
          "question": "Paralel iki doğruda bir iç ters açı 80° ise diğeri kaç derecedir?",
          "answer": "80° (iç ters açılar eşittir)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Yöndeş vs İç Yan Karışıklığı",
        "rule": "Yöndeş açılar EŞİTTİR; iç yan açılar ise BÜTÜNLERDİR (180°). Bu iki farklı ilişkiyi karıştırıp ikisine de 'eşittir' ya da ikisine de '180°' dememek gerekir.",
        "challenge": {
          "question": "Paralel iki doğruda bir yöndeş açı 55° ise diğeri kaç derecedir?",
          "answer": "55° (yöndeş açılar eşittir)."
        },
        "whyWrong": "Yalnızca yöndeş ve iç/dış ters açı çiftleri eşittir. İç yan açılar (paralellerin arasında, kesenin aynı tarafında) EŞİT DEĞİL, BÜTÜNLERDİR (toplamı 180°)."
      },
      {
        "step": 7,
        "title": "Zigzag Kuralı",
        "rule": "Paralel doğrular arasındaki kırık çizgi sorularında, KIRILMA NOKTASINDAN paralellere bir yardımcı paralel çizilir; açılar bu yeni paralel üzerinden taşınır (zigzag kuralı: bir yöndeki açılar toplamı diğer yöndeki açılar toplamına eşittir).",
        "challenge": {
          "question": "Zigzag kuralında kırılma noktasından ne çizilir?",
          "answer": "Verilen paralellere bir yardımcı paralel doğru."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Açıortay vs Kenarortay",
        "rule": "Açıortay bir AÇIYI iki eş parçaya böler. Kenarortay ise (üçgende) bir KENARI iki eş parçaya böler — bu ikisi FARKLI kavramlardır ve birbirinin yerine geçmez.",
        "challenge": {
          "question": "Bir üçgende bir köşeden karşı kenarın orta noktasına çizilen doğru parçasının adı nedir?",
          "answer": "Kenarortay."
        },
        "whyWrong": "Açıortay yalnızca AÇIYI iki eşit parçaya böler; karşı kenarı eşit parçalara bölmesi gerekmez (bu ancak özel durumlarda, örneğin ikizkenar üçgende, gerçekleşir). Kenarı eşit bölen doğru parçası kenarortaydır."
      },
      {
        "step": 9,
        "title": "Saat Probleminde Açı",
        "rule": "Yelkovan dakikada 6° döner (360°/60 dakika); akrep ise dakikada 0,5° döner (360°/720 dakika, çünkü 12 saatte bir tam tur atar). İki ibre arasındaki açı, hız FARKI kullanılarak hesaplanır.",
        "challenge": {
          "question": "Saat tam 6:00'da akrep ile yelkovan arasındaki açı kaç derecedir?",
          "answer": "180° (6 saat dilimi × 30°, doğru açı)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-20-ucgenler",
    "topicTitle": "Üçgenler",
    "sections": [
      {
        "step": 1,
        "title": "Üçgenin Temel Elemanları",
        "rule": "Bir üçgenin 3 köşesi ve 3 kenarı vardır. Köşeler büyük harfle (A, B, C), her köşenin TAM KARŞISINDAKİ kenar ise o köşenin küçük harfiyle gösterilir (a, b, c).",
        "challenge": {
          "question": "C köşesinin karşısındaki kenar hangi harfle gösterilir?",
          "answer": "c (küçük harf)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "İç Açılar Toplamı (180°)",
        "rule": "Bir üçgenin üç iç açısının toplamı HER ZAMAN 180°'dir: α + β + γ = 180°.",
        "challenge": {
          "question": "Bir üçgende iki açı 90° ve 45°'dir. Üçüncü açı kaçtır?",
          "answer": "45° (180−90−45)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Dış Açı Kuralı",
        "rule": "Bir dış açı, kendisine KOMŞU OLMAYAN diğer iki iç açının toplamına eşittir.",
        "challenge": {
          "question": "İç açılar 80° ve 60° ise, bunlara uzak dış açı kaçtır?",
          "answer": "140° (80+60)."
        },
        "whyWrong": "Dış açı, kendisine KOMŞU olan iç açının kendisi değildir — onunla birlikte 180° tamamlar. Dış açının değeri, ona UZAK olan iki iç açının (50°+70°=120°) toplamıdır."
      },
      {
        "step": 4,
        "title": "Büyük Açı ↔ Büyük Kenar",
        "rule": "Bir üçgende, açısı büyük olan köşenin karşısındaki kenar da büyüktür (ve tam tersi).",
        "challenge": {
          "question": "Bir üçgende en küçük açı 30° ise, en kısa kenar hangi açının karşısındadır?",
          "answer": "30°'nin karşısındaki kenar."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Üçgen Eşitsizliği",
        "rule": "Bir kenar, diğer iki kenarın farkının mutlak değerinden BÜYÜK, toplamından KÜÇÜK olmalıdır: |b−c| < a < b+c.",
        "challenge": {
          "question": "Kenarları 4 ve 10 olan üçgende üçüncü kenar x için hangi aralık geçerlidir?",
          "answer": "6 < x < 14."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Üçgen Türleri",
        "rule": "Üçgenler KENARLARINA göre (eşkenar / ikizkenar / çeşitkenar) ve AÇILARINA göre (dar / dik / geniş) sınıflandırılır.",
        "challenge": {
          "question": "Üç açısı da 60° olan bir üçgen, kenarlarına göre hangi türdendir?",
          "answer": "Eşkenar üçgen."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Dik Üçgen ve Pisagor Teoremi",
        "rule": "Dik üçgende, dik açının karşısındaki en uzun kenara HİPOTENÜS denir ve a² + b² = c² (Pisagor Teoremi) geçerlidir.",
        "challenge": {
          "question": "a=6, b=8 ise hipotenüs c kaçtır?",
          "answer": "10 (6-8-10, 3-4-5'in 2 katı)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Özel Dik Üçgenler (30-60-90 ve 45-45-90)",
        "rule": "45-45-90 üçgeninde iki dik kenar eşittir (x, x), hipotenüs x√2'dir. 30-60-90 üçgeninde kenarlar x, x√3, 2x'tir (30° karşısı en kısa kenar, hipotenüsün yarısı).",
        "challenge": {
          "question": "30-60-90 üçgeninde hipotenüs 10 ise en kısa kenar kaçtır?",
          "answer": "5 (hipotenüsün yarısı)."
        },
        "whyWrong": "En kısa kenar her zaman EN KÜÇÜK açının (30°) karşısındadır, açının 90°'ye 'yakınlığıyla' ilgisi yoktur. Küçük açı → küçük kenar kuralı (Kural 4) burada da geçerlidir."
      },
      {
        "step": 9,
        "title": "Alan",
        "rule": "Üçgenin alanı = (taban × yükseklik) / 2.",
        "challenge": {
          "question": "Taban 10, yükseklik 6 olan üçgenin alanı kaçtır?",
          "answer": "30 (10×6/2)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Benzerlik",
        "rule": "İki açısı eşit (AA) olan iki üçgen BENZERDİR: kenarları k oranıyla, ALANLARI ise k² oranıyla büyür.",
        "challenge": {
          "question": "Benzerlik oranı k=2 olan üçgenlerde küçüğün alanı 5 ise büyüğünün alanı kaçtır?",
          "answer": "20 (5×2²)."
        },
        "whyWrong": "Alan, ikisi de k kat büyüyen taban VE yükseklikten oluşur (taban×yükseklik/2) — bu yüzden alan k değil, k² kat büyür."
      },
      {
        "step": 11,
        "title": "Kenarortay ve Ağırlık Merkezi",
        "rule": "Kenarortay, bir köşeyi karşı kenarın TAM ORTASINA birleştiren doğrudur. Üç kenarortay, ağırlık merkezinde köşeden başlayarak 2:1 oranında kesişir.",
        "challenge": {
          "question": "Kenarortayın köşeden ağırlık merkezine (G) uzaklığı 6 cm ise, G'den orta noktaya uzaklığı kaçtır?",
          "answer": "3 cm (2:1 oranı)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-21-dortgenler-cokgenler",
    "topicTitle": "Dörtgenler ve Çokgenler",
    "sections": [
      {
        "step": 1,
        "title": "Çokgen İç Açı Toplamı",
        "rule": "n kenarlı dışbükey bir çokgenin iç açıları toplamı (n−2)·180°'dir. Her dörtgenin iç açıları toplamı da bu formülden 360° çıkar.",
        "challenge": {
          "question": "Bir yedigenin iç açıları toplamı kaç derecedir?",
          "answer": "900° ((7−2)·180)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Dış Açı Toplamı Sabitliği",
        "rule": "Herhangi bir dışbükey çokgenin dış açıları toplamı KENAR SAYISINDAN BAĞIMSIZ olarak DAİMA 360°'dir.",
        "challenge": {
          "question": "Bir üçgenin dış açıları toplamı kaç derecedir?",
          "answer": "360° (her çokgende sabit)."
        },
        "whyWrong": "Dış açı toplamı her zaman 360°'de sabittir; kenar sayısından etkilenmez. Yalnızca iç açı toplamı (n−2)·180° formülüyle kenar sayısına bağlı olarak değişir."
      },
      {
        "step": 3,
        "title": "Düzgün Çokgende İç/Dış Açı ve Köşegen Sayısı",
        "rule": "Düzgün n-genin bir iç açısı (n−2)·180/n, bir dış açısı 360/n'dir. Köşegen sayısı ise n(n−3)/2 formülüyle bulunur.",
        "challenge": {
          "question": "Düzgün bir beşgenin bir dış açısı kaç derecedir?",
          "answer": "72° (360/5)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Paralelkenar ve Dikdörtgen",
        "rule": "Paralelkenarda karşılıklı kenarlar paralel ve eşittir, karşılıklı açılar eştir, köşegenler BİRBİRİNİ ORTALAR (alan=taban×yükseklik). Dikdörtgen ise tüm açıları 90° olan ve köşegenleri EŞİT olan özel bir paralelkenardır (alan=uzun kenar×kısa kenar).",
        "challenge": {
          "question": "Kenarları 6 cm ve 4 cm olan bir dikdörtgenin alanı kaç cm²'dir?",
          "answer": "24 cm² (6×4)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Kare ve Eşkenar Dörtgen",
        "rule": "Kare: tüm kenarlar eşit VE tüm açılar 90°'dir (alan=kenar², köşegen=kenar·√2). Eşkenar dörtgen (rombus): tüm kenarlar eşittir ama açılar 90° OLMAK ZORUNDA DEĞİLDİR (alan=köşegenlerin çarpımı/2).",
        "challenge": {
          "question": "Kenarı 5 cm olan bir karenin köşegeni kaç cm'dir?",
          "answer": "5√2 cm."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Köşegen Özellikleri: Eşit vs Dik",
        "rule": "Köşegenleri EŞİT olan dörtgenler: dikdörtgen ve kare. Köşegenleri DİK kesişen dörtgenler: eşkenar dörtgen, kare ve deltoid. Kare TEK BAŞINA hem eşit hem dik köşegen özelliğini taşır.",
        "challenge": {
          "question": "Bir dikdörtgenin köşegenleri her zaman dik midir?",
          "answer": "Hayır, (kare olmadıkça) dik kesişmez."
        },
        "whyWrong": "Diklik ve eşitlik bağımsız özelliklerdir. Eşkenar dörtgende köşegenler diktir ama genellikle eşit DEĞİLDİR; yalnızca karede her iki özellik birlikte bulunur."
      },
      {
        "step": 7,
        "title": "Yamuk Alanı",
        "rule": "Yamukta yalnızca BİR ÇİFT kenar paralel'dir. Alan = (a+c)·h/2 (a ve c: paralel kenarlar, h: bu kenarlara olan dik uzaklık — yükseklik).",
        "challenge": {
          "question": "Paralel kenarları 4 cm ve 8 cm, yüksekliği 3 cm olan bir yamuğun alanı kaç cm²'dir?",
          "answer": "18 cm² ((4+8)×3/2)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Deltoid",
        "rule": "Deltoid: iki çift ARDIŞIK (komşu) kenarı eşit olan dörtgendir. Köşegenleri dik kesişir; alanı köşegenlerin çarpımının yarısıdır (eşkenar dörtgen ve kare ile aynı alan mantığı).",
        "challenge": {
          "question": "Deltoidde eşit kenarlar karşılıklı mıdır, ardışık mıdır?",
          "answer": "Ardışık (komşu) kenarlardır."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Dörtgen Hiyerarşisi",
        "rule": "Kare, HEM dikdörtgen HEM eşkenar dörtgendir; ikisi de paralelkenardır. Hiyerarşi özelden genele okunur: kare ⊂ (dikdörtgen ∩ eşkenar dörtgen) ⊂ paralelkenar.",
        "challenge": {
          "question": "\"Her eşkenar dörtgen karedir\" önermesi doğru mudur?",
          "answer": "Hayır — eşkenar dörtgenin açıları 90° olmak zorunda değildir."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-22-cember-daire",
    "topicTitle": "Çember ve Daire",
    "sections": [
      {
        "step": 1,
        "title": "Çember vs Daire ve Temel Ölçüler",
        "rule": "Çember, merkeze eşit uzaklıktaki noktalar kümesidir (yalnızca KENAR, uzunluk). Daire ise çemberin içiyle birlikte DOLU bölgedir (alan). Çevre=2πr, alan=πr² (r: yarıçap, çap=2r).",
        "challenge": {
          "question": "Yarıçapı 4 cm olan bir çemberin çevresi kaç cm'dir (π=3)?",
          "answer": "24 cm (2·3·4)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Çevre vs Alan Karışıklığı",
        "rule": "Çevre (2πr) bir UZUNLUKTUR (r'nin 1. kuvveti); alan (πr²) bir ALANDIR (r'nin 2. kuvveti). Bu iki formülü karıştırmak BOYUT HATASINA yol açar.",
        "challenge": {
          "question": "Yarıçapı 2 cm olan bir dairenin alanı kaç cm²'dir (π=3)?",
          "answer": "12 cm² (3·2²)."
        },
        "whyWrong": "Çevre 2πr, alan πr²'dir — ikisi farklı formüllerdir ve farklı büyüklükleri (uzunluk vs alan) ölçer. r'nin kuvveti (1 veya 2) bu ayrımın anahtarıdır."
      },
      {
        "step": 3,
        "title": "Merkez Açı",
        "rule": "Merkez açı, köşesi çemberin MERKEZİNDE olan açıdır ve gördüğü yayın ölçüsüne EŞİTTİR.",
        "challenge": {
          "question": "Bir yayın ölçüsü 100° ise bu yayı gören merkez açı kaç derecedir?",
          "answer": "100°."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Çevre Açı",
        "rule": "Çevre açı, köşesi çember üzerinde olan açıdır ve gördüğü yayın YARISINA eşittir.",
        "challenge": {
          "question": "Bir yayın ölçüsü 60° ise bu yayı gören çevre açı kaç derecedir?",
          "answer": "30° (60/2)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Merkez Açı vs Çevre Açı Karışıklığı",
        "rule": "Aynı yayı gören merkez açı, çevre açının 2 KATIDIR (merkez açı=yay, çevre açı=yay/2); ikisini EŞİT saymak temel bir hatadır.",
        "challenge": {
          "question": "Bir çevre açı 25° ise aynı yayı gören merkez açı kaç derecedir?",
          "answer": "50° (25×2)."
        },
        "whyWrong": "Merkez açı yayın tamamına, çevre açı ise yayın yarısına eşittir. Aynı yayı görseler de köşelerinin konumu (merkez vs çember üzeri) farklı olduğundan ölçüleri de 2 kat farklıdır."
      },
      {
        "step": 6,
        "title": "Thales Teoremi",
        "rule": "Çapı gören çevre açı HER ZAMAN 90°'dir (Thales bağıntısı) — çünkü çap, çemberin yarısını (180°'lik yayı) oluşturur ve çevre açı bu yayın yarısına (90°) eşittir.",
        "challenge": {
          "question": "Çapı gören bir çevre açı kaç derecedir?",
          "answer": "90° (her zaman, Thales)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Yay Uzunluğu ve Dilim Alanı",
        "rule": "Yay uzunluğu = 2πr·(α/360). Daire dilimi (sektör) alanı = πr²·(α/360) (α: merkez açı, derece cinsinden).",
        "challenge": {
          "question": "Yarıçapı 9 cm olan bir çemberde merkez açısı 40° olan yayın uzunluğu kaçtır (π=3)?",
          "answer": "6 cm (2·3·9·(40/360))."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Teğet Özellikleri",
        "rule": "Teğet, değme noktasındaki yarıçapa DİKTİR (90°). Bir dış noktadan çembere çizilen iki teğetin uzunlukları birbirine EŞİTTİR.",
        "challenge": {
          "question": "Teğet ile değme noktasındaki yarıçap arasındaki açı kaç derecedir?",
          "answer": "90° (her zaman dik)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "İki Teğet Uzunluğu Problemi",
        "rule": "Bir dış noktadan çembere çizilen iki teğet uzunluğu EŞİT olduğundan, bu eşitlik bilinmeyen bir uzunluğu bulmak için doğrudan bir denklem kurar.",
        "challenge": {
          "question": "Bir dış noktadan çembere çizilen iki teğetten biri 15 cm ise diğeri kaç cm'dir?",
          "answer": "15 cm (iki teğet her zaman eşittir)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-23-analitik-geometri",
    "topicTitle": "Analitik Geometri",
    "sections": [
      {
        "step": 1,
        "title": "Koordinat Düzlemi ve Kadranlar",
        "rule": "Koordinat düzlemi yatay (x) ve dikey (y) eksenlerinden oluşur, kesişim noktası orijindir O(0,0). Bir nokta A(x,y) sıralı ikilisiyle gösterilir; düzlem dört kadrana ayrılır: I(+,+), II(−,+), III(−,−), IV(+,−).",
        "challenge": {
          "question": "B(−2,5) noktası hangi kadrandadır?",
          "answer": "II. kadran (x negatif, y pozitif)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Kadran İşaretleri Karışıklığı",
        "rule": "II. kadran: x NEGATİF, y POZİTİF (sol üst). IV. kadran: x POZİTİF, y NEGATİF (sağ alt). Bu ikisi birbirinin TERSİDİR.",
        "challenge": {
          "question": "D(6,3) noktası hangi kadrandadır?",
          "answer": "I. kadran (x ve y ikisi de pozitif)."
        },
        "whyWrong": "II. kadran x NEGATİF, y POZİTİF'tir (sol üst). Anlatılan işaretler (x pozitif, y negatif) aslında IV. kadranın işaretleridir; ikisi ters karıştırılmıştır."
      },
      {
        "step": 3,
        "title": "İki Nokta Arası Uzaklık ve Orta Nokta",
        "rule": "A(x₁,y₁), B(x₂,y₂) için uzaklık |AB| = √((x₂−x₁)² + (y₂−y₁)²) (Pisagor'un koordinat hâli). Orta nokta = ((x₁+x₂)/2, (y₁+y₂)/2) (koordinatların ayrı ayrı ortalaması).",
        "challenge": {
          "question": "A(0,0) ve B(3,4) noktaları arasındaki uzaklık kaçtır?",
          "answer": "5 (√(3²+4²)=√25)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Doğrunun Eğimi",
        "rule": "Doğrunun eğimi m = (y₂−y₁)/(x₂−x₁) = Δy/Δx'tir; bu, doğrunun x ekseniyle yaptığı açının tanjantına (tanα) eşittir.",
        "challenge": {
          "question": "A(0,1) ve B(2,5) noktalarından geçen doğrunun eğimi kaçtır?",
          "answer": "2 ((5−1)/(2−0))."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Eğim 0 vs Tanımsız",
        "rule": "Yatay bir doğrunun eğimi 0'dır (Δy=0). Dikey bir doğrunun eğimi TANIMSIZDIR (Δx=0, payda sıfır olur). Bu iki durum birbirinin YERİNE KULLANILAMAZ.",
        "challenge": {
          "question": "y=3 doğrusunun (yatay bir doğru) eğimi nedir?",
          "answer": "0."
        },
        "whyWrong": "Yatay doğrunun eğimi 0'dır ama dikey doğrunun eğimi TANIMSIZDIR (formülün paydası sıfır olur). Bu iki durum ters ezberlenirse hangi doğrunun hangi eğime sahip olduğu karışır."
      },
      {
        "step": 6,
        "title": "Paralel ve Dik Doğrular",
        "rule": "Paralel doğruların eğimleri EŞİTTİR (m₁=m₂). Dik doğruların eğimlerinin çarpımı −1'dir (m₁·m₂=−1, yani biri diğerinin negatif tersidir).",
        "challenge": {
          "question": "Eğimi 3 olan bir doğruya paralel olan doğrunun eğimi kaçtır?",
          "answer": "3 (paralel doğrularda eğimler eşittir)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Doğru Denklemi ve Eksen Kesimleri",
        "rule": "Doğru denklemi genellikle y=mx+n biçiminde yazılır (m: eğim, n: y eksenini kestiği nokta). x eksenini kestiği nokta y=0 yazılarak, y eksenini kestiği nokta x=0 yazılarak bulunur.",
        "challenge": {
          "question": "y=2x+3 doğrusu y eksenini hangi noktada keser?",
          "answer": "(0,3) (n=3)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Ters Çözüm Teknikleri",
        "rule": "Orta nokta ve bir uç biliniyorsa, diğer uç = 2·(orta nokta) − (bilinen uç) formülüyle bulunur. Benzer şekilde bir doğruya dik olan doğrunun eğimi, verilen eğimin negatif tersi (−1/m) alınarak bulunur.",
        "challenge": {
          "question": "Eğimi 4 olan bir doğruya dik olan doğrunun eğimi kaçtır?",
          "answer": "−1/4 (negatif ters)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-24-kati-cisimler",
    "topicTitle": "Katı Cisimler",
    "sections": [
      {
        "step": 1,
        "title": "Genel Hacim Mantığı",
        "rule": "Prizma ve silindirin hacmi TABAN ALANI × YÜKSEKLİK'tir. Piramit ve koninin hacmi ise aynı taban ve yükseklikteki prizma/silindirin ÜÇTE BİRİDİR (taban alanı × yükseklik / 3).",
        "challenge": {
          "question": "Taban alanı 9 cm², yüksekliği 6 cm olan bir koninin hacmi kaç cm³'tür?",
          "answer": "18 cm³ (9×6/3)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Dikdörtgenler Prizması ve Küp",
        "rule": "Dikdörtgenler prizması (kenarları a,b,c): Hacim=a·b·c, Yüzey alanı=2(ab+bc+ac), cisim köşegeni=√(a²+b²+c²). Küp (kenar a), tüm kenarları eşit özel bir prizmadır: Hacim=a³, Yüzey alanı=6a², köşegen=a√3.",
        "challenge": {
          "question": "Kenarı 3 cm olan bir küpün hacmi kaç cm³'tür?",
          "answer": "27 cm³ (3³)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Küp Köşegeni vs Kare Köşegeni",
        "rule": "Kare köşegeni (İKİ boyutlu, düz yüzey) = a√2. Küp köşegeni (ÜÇ boyutlu, cismin içinden geçen) = a√3. Bu iki köşegen FARKLI formüllere sahiptir.",
        "challenge": {
          "question": "Kenarı 2 cm olan bir karenin köşegeni kaç cm'dir?",
          "answer": "2√2 cm (küp köşegeni değil, düz kare köşegeni)."
        },
        "whyWrong": "Küpün yüzeyindeki bir KARENİN köşegeni a√2'dir, ama küpün İÇİNDEN geçen (bir köşeden karşı köşeye) cisim köşegeni a√3'tür — üçüncü boyut (yükseklik) hesaba katılmalıdır."
      },
      {
        "step": 4,
        "title": "Silindir",
        "rule": "Silindir (taban yarıçapı r, yükseklik h): Hacim=πr²h (taban alanı πr² × yükseklik). Yanal alan=2πrh. Toplam yüzey alanı=2πrh+2πr² (yanal alan + iki taban dairesi).",
        "challenge": {
          "question": "Taban yarıçapı 2 cm, yüksekliği 4 cm olan bir silindirin hacmi kaçtır (π=3)?",
          "answer": "48 cm³ (3·2²·4)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Koni",
        "rule": "Koni (taban yarıçapı r, yükseklik h, ana doğru l): Hacim=πr²h/3 (aynı taban/yükseklikteki silindirin üçte biri). Ana doğru l=√(r²+h²). Yanal alan=πrl.",
        "challenge": {
          "question": "Taban yarıçapı 6 cm, yüksekliği 8 cm olan bir koninin ana doğrusu kaçtır?",
          "answer": "10 cm (√(6²+8²)=√100)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Koni Yüksekliği vs Ana Doğrusu",
        "rule": "Hacim formülünde (πr²h/3) YÜKSEKLİK (h, tabana DİK uzaklık) kullanılır. Yanal alan formülünde (πrl) ANA DOĞRU (l, tepe noktasından taban çemberine EĞİK uzaklık) kullanılır. Bu ikisi birbirinin yerine KULLANILAMAZ.",
        "challenge": {
          "question": "Taban yarıçapı 3 cm, ana doğrusu 5 cm olan bir koninin yüksekliği kaçtır?",
          "answer": "4 cm (√(5²−3²)=√16)."
        },
        "whyWrong": "Hacimde tabana DİK olan yükseklik (h) kullanılır; yanal alanda ise EĞİK olan ana doğru (l) kullanılır. Bu ikisi farklı uzunluklardır (l>h) ve birbirinin yerine geçmez."
      },
      {
        "step": 7,
        "title": "Küre",
        "rule": "Küre (yarıçap r): Hacim=4πr³/3. Yüzey alanı=4πr².",
        "challenge": {
          "question": "Yarıçapı 3 cm olan bir kürenin hacmi kaçtır (π=3)?",
          "answer": "108 cm³ (4·3·3³/3)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Küre Hacmi vs Yüzey Alanı",
        "rule": "Küre hacminde r'NİN KÜPÜ (r³) kullanılır, katsayı 4/3'tür. Küre yüzey alanında r'NİN KARESİ (r²) kullanılır, katsayı yalnızca 4'tür. Üs ve katsayı ikisi de FARKLIDIR.",
        "challenge": {
          "question": "Yarıçapı 2 cm olan bir kürenin yüzey alanı kaçtır (π=3)?",
          "answer": "48 cm² (4·3·2²)."
        },
        "whyWrong": "Yüzey alanı 4πr²'dir ama hacim 4πr³/3'tür — üs (r² değil r³) ve katsayı (4 değil 4/3) ikisi de farklıdır. Hacim üç boyutlu, yüzey alanı iki boyutlu bir ölçüdür."
      },
      {
        "step": 9,
        "title": "Yarıçap Büyüdükçe Hacim ve Alan",
        "rule": "Yarıçap 2 katına çıkarsa, hacim (r³'e bağlı olduğundan) 2³=8 KATINA, yüzey alanı (r²'ye bağlı olduğundan) 2²=4 KATINA çıkar.",
        "challenge": {
          "question": "Yarıçapı 2 katına çıkan bir kürenin yüzey alanı kaç katına çıkar?",
          "answer": "4 katına (2²)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-25-moduler-aritmetik",
    "topicTitle": "Modüler Aritmetik",
    "sections": [
      {
        "step": 1,
        "title": "Modüler Aritmetik Tanımı ve Kalan Aralığı",
        "rule": "a ≡ b (mod m), a ile b'nin m'ye bölümünden kalanlarının AYNI olduğu anlamına gelir (a−b, m'ye tam bölünür). Kalan daima 0 ≤ kalan < m aralığındadır.",
        "challenge": {
          "question": "23 sayısının 7'ye göre kalanı kaçtır?",
          "answer": "2 (23=7·3+2)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Negatif Sayıda Kalan",
        "rule": "Negatif bir sayının moddaki kalanı DAİMA POZİTİF alınır: −7 mod 5 = 3, çünkü −7 = 5·(−2) + 3'tür.",
        "challenge": {
          "question": "−9 sayısının 4'e göre kalanı kaçtır?",
          "answer": "3 (−9=4·(−3)+3)."
        },
        "whyWrong": "Modüler aritmetikte kalan HER ZAMAN pozitiftir (0 ile m−1 arasında). −7=5·(−2)+3 yazılarak doğru kalan (3) bulunur; negatif bir kalan modülün tanımına aykırıdır."
      },
      {
        "step": 3,
        "title": "Toplama ve Çarpmada Mod İndirgeme",
        "rule": "(a+b) mod m = ((a mod m)+(b mod m)) mod m. (a×b) mod m = ((a mod m)×(b mod m)) mod m — her sayı işlem yapılmadan ÖNCE mod'a indirgenebilir.",
        "challenge": {
          "question": "(14+19) sayısının 6'ya göre kalanı kaçtır?",
          "answer": "3 (14 mod 6=2, 19 mod 6=1, 2+1=3)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Üslü İfadelerde Periyot",
        "rule": "Büyük üslü ifadelerde önce TABAN mod'a indirgenir, sonra üssün PERİYODU bulunur — bu, MAT-08'deki birler basamağı periyodu mantığının aynısıdır.",
        "challenge": {
          "question": "2⁵ sayısının 3'e göre kalanı kaçtır?",
          "answer": "2 (2⁵=32, 32=3·10+2)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Gün Problemi",
        "rule": "Gün problemlerinde toplam ilerleme (n gün), haftanın 7 günlük periyoduna göre (mod 7) küçültülür; kalan kadar bugünden ileri sayılır.",
        "challenge": {
          "question": "Bugün Salı ise 30 gün sonra hangi gündür?",
          "answer": "Perşembe (30 mod 7=2, Salı'dan 2 gün ileri)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Mod 7 vs Mod 12 Seçimi",
        "rule": "Modül, problemin DEVİR uzunluğuna göre seçilir: gün problemlerinde mod 7 (haftanın 7 günü), saat problemlerinde mod 12 (veya 24) kullanılır. Bu ikisi birbirinin yerine KULLANILAMAZ.",
        "challenge": {
          "question": "Saat tam 10:00 iken 30 saat sonra saat kaç olur (12 saatlik kadran)?",
          "answer": "4:00 (30 mod 12=6, 10+6=16→16−12=4)."
        },
        "whyWrong": "Modül, problemin kendi devir uzunluğuna göre seçilir. Gün problemlerinde 7 (hafta), saat problemlerinde 12 veya 24 (saat kadranı) kullanılır — modül sabit değildir, probleme göre değişir."
      },
      {
        "step": 7,
        "title": "9'a/3'e Bölme Kısayolu",
        "rule": "Bir sayının 9'a (veya 3'e) bölümünden kalanı, o sayının RAKAMLARI TOPLAMININ 9'a (veya 3'e) göre kalanına EŞİTTİR (MAT-03 bağlantısı).",
        "challenge": {
          "question": "1234 sayısının 3'e göre kalanı kaçtır?",
          "answer": "1 (rakamlar toplamı 1+2+3+4=10, 10'un 3'e göre kalanı 1)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Kalan Sıfır Tuzağı",
        "rule": "Kalan 0 çıktığında (tam bölünme), devirli problem BAŞLANGIÇ noktasına geri döner — 'hiç ilerleme olmadı' değil, 'tam bir devir tamamlandı' anlamına gelir.",
        "challenge": {
          "question": "Bugün Çarşamba ise 28 gün sonra hangi gündür?",
          "answer": "Yine Çarşamba (28 mod 7=0, tam devir)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-26-sayisal-mantik",
    "topicTitle": "Sayısal Mantık",
    "sections": [
      {
        "step": 1,
        "title": "Sayısal Mantığın Doğası",
        "rule": "Sayısal mantık ezber formülle değil, SİSTEMATİK AKIL YÜRÜTMEYLE çözülen bir soru grubudur; başarı düzenli gösterim ve sistematik elemeye dayanır.",
        "challenge": {
          "question": "Sayısal mantık sorularında ezberlenecek bir formül var mıdır?",
          "answer": "Hayır, yöntem (sistematik akıl yürütme) esastır."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Evrensel Çözüm Stratejisi",
        "rule": "Evrensel strateji dört adımdır: (1) verilenleri DÜZENLİ göster (tablo/liste/şekil), (2) KESİN (tek olasılıklı) bilgiden başla, (3) koşulları tek tek uygulayıp çelişeni ELE, (4) kalan tek olasılık cevaptır.",
        "challenge": {
          "question": "Evrensel stratejinin ilk adımı nedir?",
          "answer": "Verilenleri düzenli bir tabloya/listeye/şekle dökmek."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Örüntü Tamamlamada Kural Arama Sırası",
        "rule": "Örüntü kuralı ararken sıra izlenir: önce ARDIŞIK FARKLAR, sonra ÇARPIM/ORAN, sonra KARMA (fark+çarpım birlikte), en son BASAMAK İŞLEMLERİ denenir.",
        "challenge": {
          "question": "Bir sayı örüntüsünde kural ararken ilk denenmesi gereken nedir?",
          "answer": "Ardışık farklar (aritmetik kural)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Tek Kural Varsayımı Tuzağı",
        "rule": "Bir örüntü BİRDEN ÇOK kurala uyabilir; yalnızca üç terimle bir kuralı KESİNLEŞTİRMEK risklidir. Kural, EN AZ dört terimle doğrulanmalıdır.",
        "challenge": {
          "question": "Bir örüntü kuralını kesinleştirmek için en az kaç terim gereklidir?",
          "answer": "Dört (yalnızca üç terim yeterli değildir)."
        },
        "whyWrong": "Üç terim, bir kuralı kesinleştirmeye yetmez. Aynı üç terim (2,4,8) örneğin '+2, +4, +6...' gibi artan farklı bir kurala da uyabilir (bu durumda sonraki terim 8+8=16 değil, farklı çıkabilir). Kural, dördüncü bir terimle veya soru bağlamıyla doğrulanmalıdır."
      },
      {
        "step": 5,
        "title": "Rakam/İşlem Bulmacaları",
        "rule": "Rakam bulmacalarında BASAMAK ve İŞLEM kısıtlarından (elde alma, birler/onlar basamağı) yola çıkılarak bilinmeyen rakamlar sırayla çözülür.",
        "challenge": {
          "question": "3A + 2B = 71 işleminde birler basamağı A+B'nin sonucu 1 ile bitiyorsa, elde var mıdır?",
          "answer": "Evet, A+B toplamı 11 veya daha büyükse elde 1 vardır."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Mantıksal Sıralama ve Eşleştirme",
        "rule": "Sıralama/eşleştirme sorularında verilenler bir TABLOYA dökülür; kesin ipucundan başlanıp koşullar tek tek uygulanarak çelişen hücreler ELENİR.",
        "challenge": {
          "question": "Sıralama sorularında ilk adım ne olmalıdır?",
          "answer": "Verilenleri bir tabloya dökmek."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Sıralama Yönü Karışıklığı",
        "rule": "\"A, B'NİN ÖNÜNDE\" konumsal bir ifadedir (A, B'den daha ileride/yukarıda bir sırada). \"A, B'DEN ÖNCE\" ise genellikle ZAMANSAL bir ifadedir (A daha erken gerçekleşti). Bu iki ifade türü baştan netleştirilmelidir.",
        "challenge": {
          "question": "\"A, B'den önce bitirdi\" ifadesi genellikle neyi anlatır?",
          "answer": "Zamansal sırayı (A, B'den daha erken bitirdi)."
        },
        "whyWrong": "Bu ifadeler bağlama göre farklı yönler ifade edebilir (konum vs zaman). Soru metnindeki tanım baştan sabitlenmeden bu ifadeleri aynı kabul etmek, sıralamayı ters kurmaya yol açabilir."
      },
      {
        "step": 8,
        "title": "Terazi/Denklik ve Kurallı İşlem",
        "rule": "Terazi/denklik problemlerinde nesneler arası ağırlık ilişkileri EŞİTLİK (denklem) olarak yazılıp zincirleme çözülür. Kurallı (tanımlı) işlem sorularında ise verilen sembol kuralı, işlem sırasına ve parantez önceliğine uyularak AYNEN uygulanır.",
        "challenge": {
          "question": "1 kutu 4 topa, 1 top 5 miskete eşitse, 1 kutu kaç misket eder?",
          "answer": "20 misket (4×5)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "\"Her Zaman/Asla\" İfadelerinin Çürütülmesi",
        "rule": "\"Her zaman/asla/kesinlikle\" içeren iddialar, TEK bir KARŞI ÖRNEKLE çürütülebilir; bu tür ifadelerin doğruluğu çoğu durumda değil, İSTİSNASIZ tüm durumlarda geçerli olmalıdır.",
        "challenge": {
          "question": "\"Ardışık iki sayının çarpımı her zaman çifttir\" iddiası doğru mudur?",
          "answer": "Evet, doğrudur (ardışık iki sayıdan biri mutlaka çifttir, karşı örnek yoktur)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Zaman Yönetimi: Şıklardan Geri Gitme",
        "rule": "Soru uzun sürüyorsa, ŞIKLARDAN GERİ GİDİLİR: her seçenek sırayla verilen koşullara sokulur, çelişki çıkaran şıklar elenir; tüm koşulları sağlayan tek şık cevaptır.",
        "challenge": {
          "question": "Bir soru çok uzun sürüyorsa hangi alternatif strateji denenir?",
          "answer": "Şıklardan geri giderek her birini koşullarda test etmek."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "matematik",
    "subjectLabel": "Matematik",
    "topicSlug": "MAT-27-sekil-yetenegi",
    "topicTitle": "Şekil Yeteneği",
    "sections": [
      {
        "step": 1,
        "title": "Şekil Yeteneğinin Doğası",
        "rule": "Şekil yeteneği, şekillerin DÖNÜŞÜM, sıralama ve ilişki kurallarını çözen görsel-uzamsal bir muhakeme grubudur; ezberlenecek bir formülü yoktur. Yöntem, DEĞİŞEN ÖZELLİĞİ izole etmek ve eleme yapmaktır.",
        "challenge": {
          "question": "Şekil yeteneği soruları hangi beceriyi ölçer?",
          "answer": "Görsel-uzamsal muhakeneyi (şekilleri zihinde döndürme, yansıtma, ilişkilendirme)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Şekil Örüntüsü Tamamlama",
        "rule": "Şekil örüntülerinde BİRDEN ÇOK özellik AYNI ANDA değişebilir (dönme, renk/dolgu, eleman sayısı, konum). Her özellik AYRI bir dizi gibi izlenip sonra birleştirilir.",
        "challenge": {
          "question": "Bir örüntüde şeklin hem boyutu büyüyor hem rengi koyulaşıyorsa, kaç ayrı dizi izlenmelidir?",
          "answer": "İki (boyut dizisi ve renk dizisi ayrı ayrı)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Tek Özellik Tuzağı",
        "rule": "Örüntüde 'EN BARİZ' tek değişimi yakalayıp diğer eş zamanlı değişimleri gözden kaçırmak EN SIK yapılan hatadır; her özellik AYRI kontrol edilmelidir.",
        "challenge": {
          "question": "Bir örüntüde yalnızca bir özelliği kontrol etmek neden risklidir?",
          "answer": "Çünkü birden fazla özellik aynı anda değişmiş olabilir."
        },
        "whyWrong": "Dönme tek değişen özellik olmayabilir; renk, dolgu veya eleman sayısı da aynı anda değişmiş olabilir. Yalnızca dönme açısına bakıp diğer detayları kontrol etmemek, çeldiricilerle dolu bir şıkkı seçmeye yol açar."
      },
      {
        "step": 4,
        "title": "Döndürme",
        "rule": "Döndürme (rotasyon) sorularında bir REFERANS ELEMAN (nokta, ok, işaret) seçilip bu eleman adım adım TAKİP EDİLİR; şeklin kendisi aynı yönlü kalır, yalnızca konumu döner.",
        "challenge": {
          "question": "Döndürme sorularında yön karışıklığını önlemenin yolu nedir?",
          "answer": "Bir referans eleman (ok/işaret) seçip onu adım adım takip etmek."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Döndürme vs Yansıma Karışıklığı",
        "rule": "Döndürmede (rotasyon) şekil AYNI YÖNLÜ çevrilir (el yönü korunur); yansımada (simetri) ise AYNA GÖRÜNTÜSÜ (TERS, el yönü değişmiş) oluşur. Bu ikisi FARKLI dönüşümlerdir.",
        "challenge": {
          "question": "Bir şekli döndürerek onun ayna görüntüsünü elde edebilir misin?",
          "answer": "Hayır — döndürme el yönünü değiştirmez, yalnızca yansıma değiştirir."
        },
        "whyWrong": "Döndürme, şeklin el yönünü asla değiştirmez — ne kadar döndürülürse döndürülsün. Ayna görüntüsü yalnızca bir YANSIMA (simetri) işlemiyle elde edilir; bu, döndürmeden tamamen farklı bir dönüşümdür."
      },
      {
        "step": 6,
        "title": "Katlama ve Delme",
        "rule": "Katlama-delme sorularında kat GERİYE AÇILIR ve her katlama EKSENİNDE delikler SİMETRİK olarak yansıtılır — her katlama ekseni delik sayısını ikiye katlar.",
        "challenge": {
          "question": "Bir kağıt iki kez katlanıp bir kez delinirse, açıldığında en fazla kaç delik oluşabilir?",
          "answer": "4 delik (her katlama deliği ikiye katlar: 2×2)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Küp Açılımı: Komşu ve Karşılıklı Yüzler",
        "rule": "Açık şekilde (net) KARŞILIKLI yüzler ARALARINDA BİR YÜZ olacak biçimde durur (bir yüz arayla). BİTİŞİK (komşu) yüzler kapalı küpte ORTAK KENAR paylaşır; karşılıklı yüzler ASLA komşu olmaz.",
        "challenge": {
          "question": "Küp net'inde bir yüz arayla duran iki yüz, kapalı küpte nasıl bir ilişkidedir?",
          "answer": "Karşılıklıdır (birbirine bakan yüzlerdir)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Küp Açılımında Desen Yönü Tuzağı",
        "rule": "Küp açılımı sorularında yalnızca HANGİ yüzlerin komşu/karşılıklı olduğu değil, her yüzdeki DESENİN YÖNÜ (dönük olup olmadığı) da kontrol edilmelidir; doğru yüzde YANLIŞ yönlü desen klasik bir çeldiricidir.",
        "challenge": {
          "question": "Küp açılımı sorularında yüz konumu doğru olması tek başına yeterli midir?",
          "answer": "Hayır, desenin yönü de ayrıca kontrol edilmelidir."
        },
        "whyWrong": "Yüzlerin konumu doğru olsa da, üzerlerindeki desenin YÖNÜ yanlış olabilir. Küp açılımı sorularında hem 'hangi yüzler nerede' hem 'her yüzdeki desen nasıl dönük' ayrı ayrı kontrol edilmelidir."
      },
      {
        "step": 9,
        "title": "Gruptan Farklı Olanı Bulma",
        "rule": "Parça birleştirme ve 'gruptan farklı olanı bulma' sorularında parçaların genellikle DÖNDÜRÜLEBİLECEĞİ (ama YANSITILAMAYACAĞI) kısıtı geçerlidir; bu kısıt okunmadan yapılan eşleştirme yanlış çıkabilir.",
        "challenge": {
          "question": "Parça birleştirme sorularında parçalar genellikle yansıtılabilir mi?",
          "answer": "Hayır, genellikle yalnızca döndürülebilirler (kısıt soruda belirtilir)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Genel Strateji",
        "rule": "Genel strateji üç adımdır: (1) bir REFERANS NOKTA seç (işaretli köşe, ok, belirgin yüz), (2) bu referansı ADIM ADIM takip et, (3) EMİN OLUNAN bir özellikten hareketle çelişen şıkları ELE.",
        "challenge": {
          "question": "Şekil yeteneği sorularında genel strateji üç adımdan hangisiyle başlar?",
          "answer": "Bir referans nokta/eleman seçmekle."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-01-islamiyet-oncesi-turk-tarihi",
    "topicTitle": "İslamiyet Öncesi Türk Tarihi",
    "sections": [
      {
        "step": 1,
        "title": "Asya Hun Devleti: İlk Teşkilatlı Türk Devleti",
        "rule": "Asya (Büyük) Hun Devleti, bilinen İLK TEŞKİLATLI Türk devletidir. En güçlü hükümdarı Mete Han, onluk sistemle İLK DÜZENLİ Türk ordusunu kurmuştur.",
        "challenge": {
          "question": "Bilinen ilk teşkilatlı Türk devleti hangisidir?",
          "answer": "Asya (Büyük) Hun Devleti."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Kavimler Göçü: Bir Çağın Kapanışı",
        "rule": "375 yılında Avrupa (Batı) Hunlarının baskısıyla başlayan Kavimler Göçü, Roma İmparatorluğu'nu ikiye ayırmış, Avrupa'nın etnik yapısını değiştirmiş ve İLK ÇAĞ'ı kapatıp ORTA ÇAĞ'ı açmıştır.",
        "challenge": {
          "question": "Kavimler Göçü hangi yılda olmuş ve hangi çağı kapatmıştır?",
          "answer": "375; İlk Çağ'ı kapatıp Orta Çağ'ı açmıştır."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Asya Hun vs Avrupa Hun",
        "rule": "Asya (Büyük) Hun Devleti ile Avrupa (Batı) Hun Devleti FARKLI devletlerdir. Asya Hun'un hükümdarı Mete Han'dır; Kavimler Göçü'nü başlatan ve en ünlü hükümdarı Attila olan devlet ise Avrupa Hun'dur.",
        "challenge": {
          "question": "Mete Han hangi Hun devletinin hükümdarıdır?",
          "answer": "Asya (Büyük) Hun Devleti."
        },
        "whyWrong": "Asya Hun (Mete Han, Orta Asya, ilk teşkilatlı devlet) ile Avrupa Hun (Attila, Avrupa, Kavimler Göçü) tarihsel olarak FARKLI devletlerdir; biri diğerinin batıya göç eden koludur, ama ayrı bir siyasi varlıktır."
      },
      {
        "step": 4,
        "title": "I. Kök Türk Devleti: Türk Adını İlk Kullanan Devlet",
        "rule": "I. Kök Türk (Göktürk) Devleti, \"Türk\" adını DEVLET ADI olarak İLK kullanan Türk devletidir. Bumin Kağan tarafından kurulmuştur.",
        "challenge": {
          "question": "I. Kök Türk Devleti'ni kim kurmuştur?",
          "answer": "Bumin Kağan."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: Orhun Yazıtları Hangi Döneme Ait?",
        "rule": "Orhun (Göktürk) Yazıtları, I. Kök Türk değil, II. KÖK TÜRK döneminden (Bilge Kağan, Kültigin, Tonyukuk) kalmıştır. Türklerin İLK YAZILI belgeleridir.",
        "challenge": {
          "question": "Orhun Yazıtları I. Kök Türk mü yoksa II. Kök Türk dönemine mi aittir?",
          "answer": "II. Kök Türk dönemine (Bilge Kağan, Kültigin, Tonyukuk)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "İlk Teşkilatlı Devlet vs Türk Adını İlk Kullanan Devlet",
        "rule": "Asya Hun (İLK TEŞKİLATLI devlet) ile Kök Türk (\"TÜRK\" ADINI İLK kullanan devlet) FARKLI \"ilk\"lerdir. Soru hangi \"ilk\"i sorduğunu netleştirmeden ikisi birbirinin yerine kullanılamaz.",
        "challenge": {
          "question": "\"İlk düzenli Türk ordusu hangi devlette kurulmuştur?\" sorusunun cevabı nedir?",
          "answer": "Asya Hun Devleti (Mete Han, onluk sistem)."
        },
        "whyWrong": "Soru \"teşkilatlı olma\" açısından soruyorsa cevap Asya Hun'dur; \"Türk adını kullanma\" açısından soruyorsa cevap Kök Türk'tür. İki farklı ölçüt, iki farklı doğru cevap üretir."
      },
      {
        "step": 7,
        "title": "Uygurlar: Yerleşik Hayata Geçen İlk Türk Topluluğu",
        "rule": "Uygurlar, konargöçer yaşamdan YERLEŞİK hayata geçen İLK Türk topluluğudur. Matbaa ve kâğıdı kullanmışlar, 18 harfli kendi alfabelerini oluşturmuşlardır.",
        "challenge": {
          "question": "Uygurların kültür alanındaki iki önemli katkısı nedir?",
          "answer": "Matbaa ve kâğıdı kullanmaları; 18 harfli kendi alfabelerini oluşturmaları."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Devlet Yönetimi ve Ordu",
        "rule": "İslamiyet öncesi Türk devletlerinde yönetim KAĞAN ve KUT anlayışına (yönetme yetkisinin Gök Tanrı'dan geldiği inancı) dayanır; KURULTAY danışma meclisidir. Ordu ise Mete Han'ın ONLUK SİSTEMİNE ve ORDU-MİLLET anlayışına dayanır.",
        "challenge": {
          "question": "Türklerde yönetme yetkisinin Gök Tanrı'dan geldiği inanışına ne denir?",
          "answer": "Kut anlayışı."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Göktürk Alfabesi vs Uygur Alfabesi",
        "rule": "Göktürk alfabesi ile Uygur alfabesi FARKLI alfabelerdir. Orhun Yazıtları GÖKTÜRK alfabesiyle yazılmıştır; Uygur alfabesi ise Uygurların kendi döneminde geliştirdiği 18 harfli AYRI bir alfabedir.",
        "challenge": {
          "question": "Orhun Yazıtları hangi alfabeyle yazılmıştır?",
          "answer": "Göktürk alfabesiyle."
        },
        "whyWrong": "Orhun Yazıtları GÖKTÜRK alfabesiyle, II. Kök Türk döneminde yazılmıştır. Uygur alfabesi ayrı, daha sonraki bir dönemde geliştirilen 18 harfli bir yazı sistemidir; ikisi karıştırılmamalıdır."
      },
      {
        "step": 10,
        "title": "Din, Yazı ve Takvim",
        "rule": "İslamiyet öncesi Türkler temelde GÖK TANRI (Tengri) inancına sahipti; ölümden sonra yaşam inancı KURGAN (mezar) ve BALBAL (mezar taşı) geleneğini doğurdu. Zaman ölçümünde 12 HAYVANLI TÜRK TAKVİMİ kullanıldı. Ancak Türkler tek bir dine bağlı kalmadı; Budizm, Manihaizm, Musevilik gibi pek çok dini de benimsedi.",
        "challenge": {
          "question": "İslamiyet öncesi Türklerin mezarlarına ve mezar taşlarına ne ad verilir?",
          "answer": "Kurgan (mezar) ve balbal (mezar taşı)."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Genel 'İlk'ler Testi",
        "rule": "Bu dönemin \"ilk\"leri KRONOLOJİK bir sıra izler ve her biri FARKLI bir alanın (devlet yapısı, tarihsel kırılma, adlandırma, yaşam biçimi) \"ilk\"idir; birbirinin yerine kullanılmaz.",
        "challenge": {
          "question": "Yerleşik hayata geçen ilk Türk topluluğu hangisidir?",
          "answer": "Uygurlar."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-02-ilk-turk-islam-devletleri",
    "topicTitle": "İlk Türk-İslam Devletleri",
    "sections": [
      {
        "step": 1,
        "title": "Talas Savaşı (751): Dönüm Noktası",
        "rule": "751'deki Talas Savaşı, Araplar (Abbasiler) ile Çinliler arasında yaşanmıştır; Karluk Türklerinin Arapların yanında yer alması Arap zaferini sağlamış ve TÜRK-İSLAM YAKINLAŞMASINI başlatmıştır.",
        "challenge": {
          "question": "Talas Savaşı (751) kimler arasında olmuştur?",
          "answer": "Araplar (Abbasiler) ile Çinliler arasında."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Karahanlılar: İlk Müslüman Türk Devleti",
        "rule": "Karahanlılar (840), İLK MÜSLÜMAN Türk devletidir. Türkçeyi resmî dil olarak kullanmışlar; Kutadgu Bilig ve Divan-ı Lugati't-Türk gibi İLK Türk-İslam eserleri bu dönemde yazılmıştır.",
        "challenge": {
          "question": "İlk Müslüman Türk devleti hangisidir?",
          "answer": "Karahanlılar (840)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "İlk Müslüman Topluluk vs İlk Müslüman Devlet",
        "rule": "Karluklar İSLAMİYETİ KABUL EDEN İLK TÜRK TOPLULUĞUDUR; bir devlet değil, bir Türk boyudur. Karahanlılar ise İLK MÜSLÜMAN TÜRK DEVLETİDİR — örgütlü bir siyasi yapı.",
        "challenge": {
          "question": "İslamiyeti kabul eden ilk Türk topluluğu hangisidir?",
          "answer": "Karluklar."
        },
        "whyWrong": "İslamiyeti kabul eden ilk Türk TOPLULUĞU Karluklardır; ilk Müslüman Türk DEVLETİ ise daha sonra kurulan Karahanlılardır. Topluluk olmak ile devlet kurmak farklı aşamalardır."
      },
      {
        "step": 4,
        "title": "Gazneliler: Sultan Unvanını İlk Kullanan",
        "rule": "Gazneliler, Alp Tekin tarafından kurulmuştur. En güçlü hükümdarı Gazneli Mahmut, \"SULTAN\" unvanını kullanan İLK Türk hükümdarıdır; Hindistan'a düzenlediği seferlerle İslamiyeti bu bölgeye yaymıştır.",
        "challenge": {
          "question": "Gazneli Devleti'ni kim kurmuştur?",
          "answer": "Alp Tekin."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: Büyük Selçuklu Nasıl Kuruldu?",
        "rule": "Büyük Selçuklu Devleti, Tuğrul Bey'in 1040'taki DANDANAKAN SAVAŞI'nda Gaznelileri yenmesiyle kurulmuştur. Devlet, Melikşah döneminde en geniş sınırlarına ulaşmıştır.",
        "challenge": {
          "question": "Büyük Selçuklu Devleti'nin en geniş sınırlara ulaştığı dönem hangi hükümdara aittir?",
          "answer": "Melikşah dönemi."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Dandanakan (1040) vs Malazgirt (1071)",
        "rule": "Dandanakan (1040) Büyük Selçuklu Devleti'ni KURAR (Gaznelilere karşı); Malazgirt (1071) ise Anadolu'nun kapılarını Türklere AÇAR (Bizans'a karşı). İkisi FARKLI sonuçlar doğurmuştur.",
        "challenge": {
          "question": "Dandanakan Savaşı hangi devlete karşı kazanılmıştır?",
          "answer": "Gaznelilere karşı."
        },
        "whyWrong": "Dandanakan (1040) Gaznelilere karşı kazanılmış ve Büyük Selçuklu'yu KURMUŞTUR; Malazgirt (1071) ise Bizans'a karşı kazanılmış ve Anadolu'yu Türklere AÇMIŞTIR. Sonuçları temelde farklıdır."
      },
      {
        "step": 7,
        "title": "Malazgirt Savaşı: Anadolu'nun Kapıları Açıldı",
        "rule": "1071 Malazgirt Savaşı'nda Alparslan, Bizans'ı yenerek ANADOLU'NUN KAPILARINI Türklere açmıştır; Anadolu'nun Türkleşmesi bu tarihle başlamıştır.",
        "challenge": {
          "question": "Malazgirt Savaşı kimler arasında olmuştur?",
          "answer": "Alparslan (Selçuklu) ile Bizans arasında."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Nizamülmülk: Nizamiye Medreseleri ve Siyasetname",
        "rule": "Nizamülmülk, Selçuklu veziri olarak NİZAMİYE MEDRESELERİNİ kurmuş, ayrıca SİYASETNAME adlı eseri yazmıştır. Bu iki katkı AYNI KİŞİYLE ilişkilidir.",
        "challenge": {
          "question": "Siyasetname adlı eserin yazarı kimdir?",
          "answer": "Nizamülmülk."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Kutadgu Bilig vs Divan-ı Lugati't-Türk",
        "rule": "Kutadgu Bilig, YUSUF HAS HACİP tarafından yazılmış ilk siyasetname türü eserdir. Divan-ı Lugati't-Türk ise KAŞGARLI MAHMUT tarafından yazılmış İLK TÜRKÇE SÖZLÜK/ANSİKLOPEDİDİR.",
        "challenge": {
          "question": "Kutadgu Bilig'in yazarı kimdir?",
          "answer": "Yusuf Has Hacip."
        },
        "whyWrong": "Kutadgu Bilig'in yazarı Yusuf Has Hacip'tir ve bir siyasetnamedir; Divan-ı Lugati't-Türk'ün yazarı ise Kaşgarlı Mahmut'tur ve ilk Türkçe sözlüktür. İki eser hem yazar hem tür bakımından farklıdır."
      },
      {
        "step": 10,
        "title": "Devlet ve Kültür Yapısı",
        "rule": "İlk Türk-İslam devletlerinde yönetici SULTAN unvanını taşır; toprak ve askerlik İKTA SİSTEMİYLE, devlet işleri DİVAN TEŞKİLATIYLA yürütülür. Eğitim ise MEDRESELER üzerinden verilir — bu yapı İslami-Türk sentezidir.",
        "challenge": {
          "question": "Devlet işlerinin farklı birimlerce yürütüldüğü merkezi yapıya ne denir?",
          "answer": "Divan teşkilatı."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Genel Eser-Yazar-Devlet Eşleştirme Testi",
        "rule": "Bu dönemin tüm \"ilk\"leri ve olayları KRONOLOJİK bir zincir oluşturur: her tarih AYRI bir devlete/olaya işaret eder ve birbirinin yerine kullanılamaz.",
        "challenge": {
          "question": "Büyük Selçuklu Devleti'ni kim, hangi savaşla kurmuştur?",
          "answer": "Tuğrul Bey, Dandanakan Savaşı (1040) ile."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-03-turkiye-selcuklu-beylikler",
    "topicTitle": "Türkiye Selçuklu Devleti ve Beylikler",
    "sections": [
      {
        "step": 1,
        "title": "Anadolu'nun Türkleşmesi: İki Aşama",
        "rule": "Anadolu'nun Türkleşmesi İKİ AŞAMADA gerçekleşmiştir: 1071 Malazgirt Savaşı Anadolu'nun KAPISINI açmış (ilk beylikler: Danişmentli, Saltuklu, Mengücekli, Artuklu), 1176 Miryokefalon Savaşı ise Anadolu'yu KESİN Türk yurdu yapmıştır.",
        "challenge": {
          "question": "Anadolu'nun kesin Türk yurdu olduğunu kabul ettiren savaş hangisidir?",
          "answer": "Miryokefalon Savaşı (1176)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Malazgirt vs Miryokefalon",
        "rule": "Malazgirt (1071) Anadolu'nun kapısını AÇAR; Miryokefalon (1176) ise bu açılışı KESİNLEŞTİRİR. Biri BAŞLANGIÇ, diğeri KALICILIK aşamasıdır.",
        "challenge": {
          "question": "Malazgirt ile Miryokefalon savaşlarının Anadolu açısından farkı nedir?",
          "answer": "Malazgirt kapıyı açmış (Türkleşme başlamış), Miryokefalon kesin Türk yurdu yapmıştır (kesinleşmiş)."
        },
        "whyWrong": "Malazgirt (1071) yalnızca Anadolu'nun KAPISINI açmıştır; kesin Türk yurdu oluşu 1176'daki Miryokefalon Savaşı'yla gerçekleşmiştir. İkisi Türkleşmenin farklı aşamalarıdır."
      },
      {
        "step": 3,
        "title": "Türkiye Selçuklu Devleti: Kuruluş ve Parlak Dönem",
        "rule": "Türkiye (Anadolu) Selçuklu Devleti'ni Süleyman Şah (Kutalmışoğlu) kurmuştur; başkent önce İZNİK, sonra KONYA olmuştur. Devletin en parlak dönemi I. ALÂEDDİN KEYKUBAD zamanıdır.",
        "challenge": {
          "question": "Türkiye Selçuklusunun en parlak dönemi hangi hükümdar zamanıdır?",
          "answer": "I. Alâeddin Keykubad."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Ekonomi ve Ticaret",
        "rule": "Türkiye Selçuklusu, KERVANSARAYLARLA ticaret yollarını güvenli hâle getirmiş, Sinop-Antalya limanlarıyla İLK DENİZ TİCARETİNİ başlatmış ve tüccarların zararını devletin karşıladığı bir tür KERVAN SİGORTASI uygulamıştır.",
        "challenge": {
          "question": "Türkiye Selçuklusunun ilk deniz ticaretine başladığı limanlar hangileridir?",
          "answer": "Sinop ve Antalya."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: Kösedağ Savaşı'nın Sonucu Nedir?",
        "rule": "1243 Kösedağ Savaşı'nda Moğollar (İlhanlılar), Türkiye Selçuklusunu yenmiştir; bu yenilgiyle devlet MOĞOL EGEMENLİĞİNE girmiş, DAĞILMA sürecine girmiş ve Anadolu'da yeniden BEYLİKLER dönemi başlamıştır.",
        "challenge": {
          "question": "Kösedağ Savaşı (1243) kimler arasında olmuş ve sonucu ne olmuştur?",
          "answer": "Moğollar (İlhanlılar) ile Türkiye Selçuklusu arasında; Selçuklu Moğol egemenliğine girip dağılma sürecine girmiştir."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Kösedağ vs Malazgirt",
        "rule": "Malazgirt (1071, Bizans'a karşı) Anadolu'yu Türklere AÇAN bir zaferdir; Kösedağ (1243, Moğollara karşı) ise Türkiye Selçuklusunu DAĞITAN bir yenilgidir. Sonuçları TAM TERSİDİR.",
        "challenge": {
          "question": "Kösedağ Savaşı'nda Türkiye Selçuklusunu kim yenmiştir?",
          "answer": "Moğollar (İlhanlılar)."
        },
        "whyWrong": "Kösedağ (1243) bir YENİLGİDİR; Türkiye Selçuklusunu Moğol egemenliğine sokmuş ve devletin dağılmasına yol açmıştır. Anadolu'yu açan zafer Malazgirt'tir (1071), Kösedağ değil."
      },
      {
        "step": 7,
        "title": "Anadolu Beylikleri (II. Beylikler Dönemi)",
        "rule": "Kösedağ sonrası Osmanlılar, Karamanoğulları, Germiyanoğulları, Aydınoğulları gibi beylikler kurulmuştur. OSMANLI BEYLİĞİ, bu beyliklerden biriyken zamanla büyüyüp bir devlete/imparatorluğa dönüşmüştür.",
        "challenge": {
          "question": "Kösedağ sonrası kurulan beyliklerden ikisini say.",
          "answer": "Örnek: Karamanoğulları ve Germiyanoğulları (veya Osmanlı, Aydınoğulları)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Karamanoğlu Türkçe Kararı vs Karahanlı Türkçe Kullanımı",
        "rule": "Karamanoğlu Mehmet Bey, 1277'de Türkçeyi resmî dil İLAN ETMİŞTİR; bu, Karahanlıların (840 civarı) Türkçeyi resmî dil olarak KULLANMASINDAN farklı, AYRI bir dönem ve devlete ait karardır.",
        "challenge": {
          "question": "Türkçeyi resmî dil ilan eden Karamanoğlu beyinin adı nedir?",
          "answer": "Karamanoğlu Mehmet Bey (1277)."
        },
        "whyWrong": "Türkçe, çok daha önce Karahanlılar döneminde de resmî dil olarak kullanılmıştır. Karamanoğlu Mehmet Bey'in 1277'deki kararı, Anadolu Beylikleri döneminde alınmış AYRI bir karardır; \"ilk\" unvanı Karahanlılara aittir."
      },
      {
        "step": 9,
        "title": "Genel Kronoloji Testi",
        "rule": "Bu konunun tüm olayları KRONOLOJİK bir zincir oluşturur: her tarih Anadolu'nun Türkleşme sürecinde FARKLI bir aşamayı temsil eder.",
        "challenge": {
          "question": "Türkiye Selçuklusu hangi savaşla dağılma sürecine girmiştir?",
          "answer": "Kösedağ Savaşı (1243)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-04-osmanli-kurulus-yukselme",
    "topicTitle": "Osmanlı Devleti Kuruluş ve Yükselme Dönemi",
    "sections": [
      {
        "step": 1,
        "title": "Osman Bey ve Orhan Bey: Kuruluşun İlk Adımları",
        "rule": "Osman Bey, devleti SÖĞÜT merkezli olarak kurmuştur. Oğlu Orhan Bey, BURSA'yı başkent yapmış, ÇİMPE KALESİ ile Rumeli'ye (Avrupa'ya) İLK ADIMI atmış ve İZNİK'te İLK MEDRESEYİ, ayrıca İLK DÜZENLİ ORDUYU (yaya-müsellem) kurmuştur.",
        "challenge": {
          "question": "Osmanlı Devleti'nin ilk başkenti neresidir, ilk merkezi neresidir?",
          "answer": "Söğüt (Osman Bey merkezi); Bursa ilk gerçek başkenttir (Orhan Bey)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "I. Murat: Yeniçeri Ocağı ve I. Kosova",
        "rule": "I. Murat (Hüdavendigâr) döneminde YENİÇERİ OCAĞI ve DEVŞİRME sistemi teşkilatlanmıştır. 1389 I. KOSOVA SAVAŞI'nda Sırplara karşı zafer kazanılmış, ancak I. Murat savaş meydanında ŞEHİT olmuştur.",
        "challenge": {
          "question": "Yeniçeri Ocağı hangi padişah döneminde teşkilatlanmıştır?",
          "answer": "I. Murat döneminde."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Keşif: Yıldırım Bayezid'in İki Kaderi",
        "rule": "Yıldırım Bayezid, 1396'da NİĞBOLU'da Haçlıları yenmiştir; ancak 1402'de ANKARA SAVAŞI'nda Timur'a yenilmiş, bu yenilgi devleti FETRET DEVRİ'NE (1402-1413, taht kavgaları) sürüklemiştir.",
        "challenge": {
          "question": "Niğbolu Zaferi (1396) hangi güce karşı kazanılmıştır?",
          "answer": "Haçlılara karşı."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Niğbolu vs Ankara Savaşı",
        "rule": "Niğbolu (1396) Haçlılara karşı kazanılan bir ZAFERDİR; Ankara Savaşı (1402) ise Timur'a karşı alınan bir YENİLGİDİR. Aynı padişah döneminde olsalar da sonuçları TAM TERSİDİR.",
        "challenge": {
          "question": "Ankara Savaşı'nda Osmanlı'yı kim yenmiştir?",
          "answer": "Timur."
        },
        "whyWrong": "Niğbolu Haçlılara karşı kazanılan bir ZAFERDİR; Ankara Savaşı ise Timur'a karşı alınan bir YENİLGİDİR ve Fetret Devri'ni başlatmıştır. Rakip ve sonuç bakımından ikisi tamamen farklıdır."
      },
      {
        "step": 5,
        "title": "I. Mehmet: Fetret Devrini Bitiren \"İkinci Kurucu\"",
        "rule": "I. Mehmet (Çelebi), Fetret Devri'ni (1402-1413) sona erdirerek devleti YENİDEN BİRLEŞTİRMİŞTİR; bu nedenle \"İKİNCİ KURUCU\" olarak anılır.",
        "challenge": {
          "question": "\"İkinci kurucu\" olarak anılan padişah kimdir?",
          "answer": "I. Mehmet (Çelebi)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "II. Murat: Varna ve II. Kosova",
        "rule": "II. Murat, VARNA (1444) ve II. KOSOVA (1448) zaferleriyle Haçlılara karşı Balkanlarda Osmanlı üstünlüğünü pekiştirmiştir.",
        "challenge": {
          "question": "Varna Savaşı hangi yılda kazanılmıştır?",
          "answer": "1444."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "I. Kosova vs II. Kosova",
        "rule": "I. KOSOVA (1389), I. MURAT dönemine aittir ve bu savaşta padişah şehit olmuştur. II. KOSOVA (1448) ise II. MURAT dönemine aittir ve Balkan üstünlüğünü pekiştirmiştir.",
        "challenge": {
          "question": "II. Kosova Savaşı hangi padişah döneminde kazanılmıştır?",
          "answer": "II. Murat döneminde (1448)."
        },
        "whyWrong": "I. Kosova (1389) I. Murat dönemine, II. Kosova (1448) ise II. Murat dönemine aittir; aralarında yaklaşık 60 yıl ve farklı bir padişah kuşağı vardır. İki ayrı savaştır."
      },
      {
        "step": 8,
        "title": "Fatih Sultan Mehmet: İstanbul'un Fethi",
        "rule": "1453'te Fatih Sultan Mehmet (II. Mehmet), İSTANBUL'U FETHETMİŞTİR; bu olayla BİZANS sona ermiş, İstanbul başkent olmuş ve ORTA ÇAĞ KAPANIP YENİ ÇAĞ AÇILMIŞTIR.",
        "challenge": {
          "question": "İstanbul'un fethi hangi yılda, hangi padişah tarafından gerçekleştirilmiştir?",
          "answer": "1453, Fatih Sultan Mehmet (II. Mehmet)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Yavuz Sultan Selim: Doğu Seferleri ve Halifelik",
        "rule": "Yavuz Sultan Selim, ÇALDIRAN'da (1514) Safevileri, MERCİDABIK (1516) ve RİDANİYE'DE (1517) Memlûkleri yenmiştir. Mısır seferiyle HALİFELİK OSMANLI'YA GEÇMİŞ, kutsal emanetler İstanbul'a getirilmiştir.",
        "challenge": {
          "question": "Çaldıran Savaşı hangi devlete karşı kazanılmıştır?",
          "answer": "Safevi Devleti'ne (İran) karşı."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Halifeliğin Geçişi vs Kaldırılması",
        "rule": "1517'de halifelik Osmanlı'ya GEÇMİŞTİR (Yavuz Sultan Selim, bir KAZANIM); 1924'te ise halifelik KALDIRILMIŞTIR (TBMM kararıyla, bir İNKILAP). İkisi TAM TERSİ yönde olaylardır.",
        "challenge": {
          "question": "Halifelik Osmanlı'ya hangi yılda geçmiştir?",
          "answer": "1517."
        },
        "whyWrong": "Halifelik 1517'de Yavuz Sultan Selim döneminde Osmanlı'ya GEÇMİŞ; 1924'te ise Türkiye Büyük Millet Meclisi kararıyla KALDIRILMIŞTIR. Aralarında yaklaşık 400 yıl vardır ve tamamen farklı siyasi bağlamlara aittir."
      },
      {
        "step": 11,
        "title": "Kanuni Sultan Süleyman: En Geniş Sınırlar",
        "rule": "Kanuni Sultan Süleyman, en uzun saltanatı sürmüştür. MOHAÇ (1526) ile Macaristan'a üstünlük sağlamış, PREVEZE (1538, Barbaros) ile Akdeniz'de egemen olmuş; devlet EN GENİŞ SINIRLARINA ulaşmıştır.",
        "challenge": {
          "question": "Mohaç Meydan Muharebesi (1526) hangi padişah döneminde, kime karşı kazanılmıştır?",
          "answer": "Kanuni Sultan Süleyman; Macaristan'a karşı."
        },
        "whyWrong": null
      },
      {
        "step": 12,
        "title": "İlk Kapitülasyon vs Kapitülasyonların Kaldırılması",
        "rule": "1535'te Kanuni döneminde Fransa'ya verilen İLK KAPİTÜLASYON, SÜRELİ ve dostluk amaçlıydı. Ancak zamanla SÜREKLİ hâle gelen bu ayrıcalıklar devlete zarar vermiş, 1923'te LOZAN'DA KALDIRILMIŞTIR.",
        "challenge": {
          "question": "Kapitülasyonlar hangi antlaşmayla tamamen kaldırılmıştır?",
          "answer": "1923 Lozan Antlaşması."
        },
        "whyWrong": "1535'teki ilk kapitülasyon SÜRELİ ve dostluk amaçlıydı, zararlı değildi. Zamanla SÜREKLİ hâle gelmesi devlete zarar vermeye başlamış ve ancak 1923'te Lozan'da kaldırılabilmiştir — aradan dört yüzyıla yakın süre geçmiştir."
      },
      {
        "step": 13,
        "title": "Genel Padişah-Olay Eşleştirme Testi",
        "rule": "Kuruluş ve Yükselme dönemi KRONOLOJİK bir zincirdir; her padişah bir öncekinin bıraktığı yerden devam eder ve her olay FARKLI bir padişaha aittir.",
        "challenge": {
          "question": "Osmanlı Devleti en geniş sınırlarına hangi padişah döneminde ulaşmıştır?",
          "answer": "Kanuni Sultan Süleyman döneminde."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-05-osmanli-kultur-uygarlik",
    "topicTitle": "Osmanlı Kültür ve Uygarlığı",
    "sections": [
      {
        "step": 1,
        "title": "Divan-ı Hümayun ve Üyeleri",
        "rule": "Divan-ı Hümayun, Osmanlı'nın EN YÜKSEK yönetim ve danışma organıdır; başkanlığını önce PADİŞAH, sonra SADRAZAM yapmıştır. Üyeleri arasında Sadrazam (padişah vekili), Kazasker (askerî-hukuk davaları), Defterdar (maliye), Nişancı (tapu-tuğra) ve Kaptan-ı Derya (donanma) bulunur.",
        "challenge": {
          "question": "Divan'da tapu-kadastro işlerini yürüten ve fermanlara tuğra çeken üye kimdir?",
          "answer": "Nişancı."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Kazasker vs Şeyhülislam",
        "rule": "Kazasker, askerî ve hukuk-eğitim davalarına bakan bir DİVAN ÜYESİDİR. Şeyhülislam ise fetva veren en yüksek dinî makamdır ama Divan'ın ASIL ÜYESİ DEĞİLDİR — yalnızca gerektiğinde danışılır.",
        "challenge": {
          "question": "Şeyhülislam'ın temel görevi nedir?",
          "answer": "Dinî-hukuki konularda fetva vermek."
        },
        "whyWrong": "Şeyhülislam, dinî-hukuki konularda fetva veren en yüksek makamdır ama Divan-ı Hümayun'un ASIL ÜYESİ değildir; yalnızca gerektiğinde görüşüne başvurulur. Divan üyesi olan Kazasker'dir."
      },
      {
        "step": 3,
        "title": "Taşra Yönetimi",
        "rule": "Taşra yönetimi EYALET → SANCAK → KAZA → KÖY sıralamasıyla örgütlenmiştir. Eyaleti BEYLERBEYİ, sancağı SANCAK BEYİ yönetir; kaza düzeyinde KADI adalet, belediye ve yerel yönetim görevlerini BİR ARADA yürütür.",
        "challenge": {
          "question": "Eyaleti kim yönetir?",
          "answer": "Beylerbeyi."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Ordu Yapısı: Kapıkulu vs Eyalet Askerleri",
        "rule": "Osmanlı ordusu iki temel gruptan oluşur: KAPIKULU ASKERLERİ (Yeniçeri, Cebeci, Topçu, Sipahi — devşirme kökenli, MERKEZDE) ve EYALET ASKERLERİ (Tımarlı Sipahiler — toprak karşılığı asker yetiştiren, TAŞRADA).",
        "challenge": {
          "question": "Devşirme sistemi nedir?",
          "answer": "Hristiyan çocuklarının seçilip eğitilerek devlet/askerî hizmete (özellikle Kapıkulu'na) alınmasıdır."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Kapıkulu vs Tımarlı Sipahi: Maaş Meselesi",
        "rule": "Kapıkulu askerleri hazineden MAAŞLI ödenir; Tımarlı Sipahiler ise MAAŞ ALMAZ, kendilerine tahsis edilen toprağın gelirinden geçinir ve bu gelirle asker besler.",
        "challenge": {
          "question": "Tımarlı Sipahi geçimini nereden sağlar?",
          "answer": "Kendisine verilen toprağın (tımarın) gelirinden."
        },
        "whyWrong": "Tımarlı Sipahiler maaş ALMAZ; kendilerine verilen toprağın (tımarın) gelirinden geçinir ve bu gelirle asker yetiştirirler. Maaşlı olan yalnızca Kapıkulu askerleridir."
      },
      {
        "step": 6,
        "title": "Keşif: Tımar Sisteminin Zinciri",
        "rule": "Tımar sisteminde toprak geliri sipahiye verilir; bu gelir hem ASKER BESLENMESİNİ hem ÜRETİMİN SÜREKLİLİĞİNİ hem de GÜVENLİĞİ bir arada sağlar. Bu zincir bozulduğunda üçü BİRLİKTE zayıflar.",
        "challenge": {
          "question": "Tımar sisteminin bozulması Osmanlı için ne anlama gelir?",
          "answer": "Asker, üretim ve güvenlik zincirinin birlikte zayıflaması — gerilemede etkili bir faktördür."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Toprak Sistemi: Has-Zeamet-Tımar",
        "rule": "Dirlik toprakları gelirine göre üçe ayrılır: HAS (en yüksek gelir, üst yöneticiler), ZEAMET (orta gelir) ve TIMAR (en küçük gelir, sipahi). Bu toprakların çoğu MİRİ (devletin) arazidir.",
        "challenge": {
          "question": "Dirlik topraklarının çoğunluğu kime aittir?",
          "answer": "Devlete (miri arazi)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Nişancı vs Defterdar",
        "rule": "Nişancı, TAPU-KADASTRO işlerini yürütür ve fermanlara TUĞRA çeker; Defterdar ise MALİYE ve HAZİNEDEN sorumludur. Biri belge/toprak kaydı, diğeri devletin parasıyla ilgilenir.",
        "challenge": {
          "question": "Devletin gelir-gider işlerinden sorumlu Divan üyesi kimdir?",
          "answer": "Defterdar."
        },
        "whyWrong": "Nişancı'nın görevi tapu-kadastro işleri ve fermanlara tuğra çekmektir; maliye ve hazineden sorumlu olan DEFTERDAR'dır. İki görev birbirinden tamamen ayrıdır."
      },
      {
        "step": 9,
        "title": "Eğitim ve Hukuk",
        "rule": "Eğitimde temel kurum MEDRESE'dir; yönetici ve devşirme kökenli devlet adamlarını yetiştiren saray okulu ise ENDERUN'dur. Hukukta ŞER'İ HUKUK (dinî) ile ÖRFİ HUKUK (padişah/kanun) BİR ARADA uygulanır.",
        "challenge": {
          "question": "Osmanlı'da temel eğitim kurumu hangisidir?",
          "answer": "Medrese."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Ekonomi ve Millet Sistemi",
        "rule": "Osmanlı ekonomisinde TARIM esastır; esnaf LONCA teşkilatlarıyla, fiyatlar NARH ile denetlenir; İpek ve Baharat yolları önemlidir. Gayrimüslimler ise MİLLET SİSTEMİ içinde dinî topluluklar hâlinde örgütlenip iç işlerinde serbest bırakılmıştır.",
        "challenge": {
          "question": "Osmanlı'da gayrimüslimlerin dinî topluluklar hâlinde örgütlendiği sisteme ne ad verilir?",
          "answer": "Millet sistemi."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Millet Sistemi vs Eşit Vatandaşlık",
        "rule": "Millet sistemi gayrimüslimlere yalnızca İÇ İŞLERİNDE (dinî, aile, miras) serbestlik tanır; bu bir EŞİT VATANDAŞLIK değildir. Eşit vatandaşlık kavramı çok daha sonra, TANZİMAT ve ISLAHAT Fermanlarıyla gündeme gelmiştir.",
        "challenge": {
          "question": "Millet sistemi gayrimüslimlere hangi alanda serbestlik tanır?",
          "answer": "İç işlerinde (dinî, aile, miras gibi)."
        },
        "whyWrong": "Millet sistemi yalnızca dinî toplulukların İÇ İŞLERİNDE serbestliğini sağlar; genel hukuki eşitlik anlamına gelmez. Eşit vatandaşlık kavramı çok daha sonra, Tanzimat ve Islahat Fermanlarıyla (bkz. TAR-07) gündeme gelmiştir."
      },
      {
        "step": 12,
        "title": "Genel Kurum-Görev Eşleştirme Testi",
        "rule": "Osmanlı kurumları birbirinden BAĞIMSIZ, TEK bir göreve karşılık gelir; bir kurumun görevini bir başkasına atfetmek en sık yapılan hatadır.",
        "challenge": {
          "question": "Kaptan-ı Derya'nın görevi nedir?",
          "answer": "Donanmayı yönetmek."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-06-osmanli-duraklama-gerileme",
    "topicTitle": "Osmanlı Duraklama ve Gerileme Dönemi (XVII-XVIII. yy)",
    "sections": [
      {
        "step": 1,
        "title": "Duraklamanın Başlangıcı: İç Sorunlar",
        "rule": "Duraklama Dönemi'nin başlangıcı genellikle SOKULLU MEHMET PAŞA'NIN ÖLÜMÜ (1579) kabul edilir. Bu dönemde CELALİ İSYANLARI (Anadolu'da), Yeniçeri/Kapıkulu isyanları, TIMAR SİSTEMİNİN BOZULMASI ve saray kadınlarının yönetime etkisi gibi iç sorunlar yaşanmıştır.",
        "challenge": {
          "question": "Duraklama Dönemi'nin başlangıcı hangi olayla ilişkilendirilir?",
          "answer": "Sokullu Mehmet Paşa'nın ölümü (1579)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "II. Osman: Yeniçerilerce Öldürülen İlk Padişah",
        "rule": "II. Osman (Genç Osman), Yeniçeri Ocağını kaldırmak istemiştir; bu girişim sonucunda 1622'de YENİÇERİLER TARAFINDAN ÖLDÜRÜLEN İLK PADİŞAH olmuştur.",
        "challenge": {
          "question": "II. Osman hangi kurumu kaldırmak istemiştir?",
          "answer": "Yeniçeri Ocağı."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "II. Osman vs III. Selim",
        "rule": "II. Osman (1622, XVII. yy) Yeniçeri Ocağını kaldırmaya çalışırken ÖLDÜRÜLMÜŞTÜR. III. Selim ise (XVIII. yy sonu) yeni bir ordu (Nizam-ı Cedit) kurarken Kabakçı Mustafa İsyanı ile TAHTTAN İNDİRİLMİŞTİR — öldürülmemiştir.",
        "challenge": {
          "question": "III. Selim'i tahttan indiren isyan hangisidir?",
          "answer": "Kabakçı Mustafa İsyanı."
        },
        "whyWrong": "II. Osman XVII. yüzyılda (1622) Yeniçeri Ocağını kaldırmaya çalışırken ÖLDÜRÜLMÜŞTÜR. III. Selim ise XVIII. yüzyıl sonunda Nizam-ı Cedit'i kurarken Kabakçı Mustafa İsyanı ile ayrı bir olayda TAHTTAN İNDİRİLMİŞTİR. Farklı yüzyıl, farklı isyan, farklı sonuç."
      },
      {
        "step": 4,
        "title": "IV. Murat: Otorite ve Koçi Bey Risalesi",
        "rule": "IV. Murat, SERT TEDBİRLERLE devlet otoritesini yeniden sağlamış, Bağdat'ı geri almıştır. Devletin bozulma nedenlerini anlatan KOÇİ BEY RİSALESİ bu padişaha sunulmuştur.",
        "challenge": {
          "question": "IV. Murat hangi şehri geri almıştır?",
          "answer": "Bağdat."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: Karlofça Neden Dönüm Noktası?",
        "rule": "1683'teki II. VİYANA KUŞATMASI'nın başarısızlığı sonrası imzalanan 1699 KARLOFÇA ANTLAŞMASI'yla Osmanlı İLK KEZ büyük ölçüde toprak kaybetmiştir; bu, Osmanlı'nın Batı karşısında GERİLEMEYE geçtiğinin belgesidir.",
        "challenge": {
          "question": "Karlofça Antlaşması'ndan önceki başarısız kuşatma hangisidir?",
          "answer": "II. Viyana Kuşatması (1683)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Karlofça vs Küçük Kaynarca",
        "rule": "Karlofça (1699) Osmanlı'nın İLK BÜYÜK toprak kaybı ve gerilemeye GEÇİŞ belgesidir; Küçük Kaynarca (1774) ise Rusya ile imzalanan, Osmanlı'nın kabul ettiği EN AĞIR antlaşmalardan biridir ve Kırım sürecini başlatır.",
        "challenge": {
          "question": "Karlofça Antlaşması hangi yılda imzalanmıştır?",
          "answer": "1699."
        },
        "whyWrong": "Karlofça (1699) esas olarak Avusturya başta olmak üzere birkaç Avrupa devletiyle imzalanmıştır ve gerilemenin BAŞLANGICIDIR. Küçük Kaynarca (1774) ise RUSYA ile imzalanmıştır ve Kırım'ın kaybına giden süreci başlatan, çok daha ağır bir antlaşmadır."
      },
      {
        "step": 7,
        "title": "Lale Devri: Batı'ya Yöneliş",
        "rule": "Lale Devri'nde (1718-1730, III. Ahmet — Nevşehirli Damat İbrahim Paşa) İLK MATBAA (İbrahim Müteferrika), ilk itfaiye ve çiçek aşısı gibi yenilikler getirilmiş, Batı'ya yöneliş başlamıştır. Dönem PATRONA HALİL İSYANI ile son bulmuştur.",
        "challenge": {
          "question": "Lale Devri hangi isyanla sona ermiştir?",
          "answer": "Patrona Halil İsyanı."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Küçük Kaynarca Antlaşması: En Ağır Sonuçlar",
        "rule": "1774 Küçük Kaynarca Antlaşması ile Kırım'a görünüşte bağımsızlık verilmiş ama bölge FİİLEN RUS ETKİSİNE girmiş; Rusya'ya kapitülasyon ve ORTODOKSLARIN KORUYUCULUĞU hakkı tanınmıştır.",
        "challenge": {
          "question": "Küçük Kaynarca Antlaşması'nda Rusya'ya hangi dinî grubun koruyuculuğu verilmiştir?",
          "answer": "Ortodokslar."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Kabakçı Mustafa vs Patrona Halil",
        "rule": "Patrona Halil İsyanı (1730), Lale Devri'ni (III. Ahmet dönemi) bitirmiştir. Kabakçı Mustafa İsyanı (1807) ise III. Selim'i ve Nizam-ı Cedit'i hedef alarak padişahı TAHTTAN İNDİRMİŞTİR. İKİ AYRI isyan, iki ayrı dönemdir.",
        "challenge": {
          "question": "Patrona Halil İsyanı hangi dönemi sona erdirmiştir?",
          "answer": "Lale Devri'ni (1718-1730)."
        },
        "whyWrong": "Patrona Halil İsyanı (1730) Lale Devri'ni ve III. Ahmet'in saltanatını sona erdirmiştir. Kabakçı Mustafa İsyanı (1807) ise yaklaşık 77 yıl sonra III. Selim'i ve Nizam-ı Cedit ordusunu hedef almıştır. İki ayrı isyan, iki ayrı padişah ve dönemdir."
      },
      {
        "step": 10,
        "title": "III. Selim: Nizam-ı Cedit ve Islahatların Ortak Özelliği",
        "rule": "III. Selim, NİZAM-I CEDİT (yeni düzen) adıyla Batı tarzı bir ordu ve ıslahat programı başlatmış, ancak Kabakçı Mustafa İsyanı ile tahttan indirilmiştir. XVII-XVIII. yy ıslahatlarının ortak özelliği KİŞİYE/KUVVETE dayalı olması, KÖKLÜ olmamasıdır.",
        "challenge": {
          "question": "III. Selim'in kurduğu yeni ordunun adı nedir?",
          "answer": "Nizam-ı Cedit."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Genel Islahat-Antlaşma Eşleştirme Testi",
        "rule": "Duraklama ve Gerileme Dönemi KRONOLOJİK bir zincirdir; her padişah, her antlaşma ve her isyan FARKLI bir olaya işaret eder ve birbirinin yerine kullanılamaz.",
        "challenge": {
          "question": "Osmanlı'nın Batı karşısında gerilemeye geçtiğinin belgesi sayılan antlaşma hangisidir?",
          "answer": "Karlofça Antlaşması (1699)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-07-osmanli-dagilma",
    "topicTitle": "Osmanlı Dağılma Dönemi (XIX. yy)",
    "sections": [
      {
        "step": 1,
        "title": "II. Mahmut Islahatları: Yeniçeri Ocağının Kaldırılması",
        "rule": "II. Mahmut, 1826'da VAKA-İ HAYRİYE (\"Hayırlı Olay\") ile Yeniçeri Ocağını KALDIRMIŞ, yerine ASAKİR-İ MANSURE-İ MUHAMMEDİYE adlı yeni bir ordu kurmuştur.",
        "challenge": {
          "question": "Yeniçeri Ocağının yerine kurulan ordunun adı nedir?",
          "answer": "Asakir-i Mansure-i Muhammediye."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "II. Mahmut'un Diğer Islahatları",
        "rule": "II. Mahmut, Divan yerine NAZIRLIKLARI (bakanlıklar) kurmuş; İLK RESMÎ GAZETE (Takvim-i Vekayi) ve İLK NÜFUS SAYIMINI başlatmış; MÜSADEREYİ (mala el koyma) kaldırmış ve devleti MERKEZİLEŞTİRMİŞTİR.",
        "challenge": {
          "question": "II. Mahmut döneminde kaldırılan, mala el koyma uygulaması nedir?",
          "answer": "Müsadere."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "II. Mahmut vs III. Selim",
        "rule": "III. Selim, Nizam-ı Cedit'i kurarken Kabakçı Mustafa İsyanı ile TAHTTAN İNDİRİLMİŞTİR. II. Mahmut ise Yeniçeriyi kaldırırken BAŞARILI olmuş, tahtında kalmıştır. Aynı hedef, TERS sonuç.",
        "challenge": {
          "question": "Nizam-ı Cedit'i kuran padişah kimdir?",
          "answer": "III. Selim."
        },
        "whyWrong": "III. Selim'in Nizam-ı Cedit girişimi Kabakçı Mustafa İsyanı ile SONA ERMİŞ, kendisi tahttan indirilmiştir. II. Mahmut'un Yeniçeriyi kaldırma girişimi (1826) ise BAŞARILI olmuş ve kalıcı bir sonuç doğurmuştur. İkisi ters sonuçlanmıştır."
      },
      {
        "step": 4,
        "title": "Tanzimat Fermanı (1839)",
        "rule": "1839'da Sultan Abdülmecit döneminde, Sadrazam MUSTAFA REŞİT PAŞA'nın öncülüğünde TANZİMAT FERMANI (Gülhane Hatt-ı Hümayunu) ilan edilmiştir. Padişah kendi yetkisini İLK KEZ kanunla sınırlamış; can, mal, namus güvenliği ve kanun önünde eşitlik TÜM TEBAAYA tanınmıştır.",
        "challenge": {
          "question": "Tanzimat Fermanı'nı hangi sadrazam ilan etmiştir?",
          "answer": "Mustafa Reşit Paşa."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: Islahat Fermanı Neden Farklı Bir Amaçla Çıktı?",
        "rule": "Kırım Savaşı sonrası Avrupa devletlerinin baskısıyla, 1856'da ISLAHAT FERMANI ilan edilmiştir; bu ferman özellikle GAYRIMÜSLİMLERE yönelik olup Müslüman-gayrimüslim TAM EŞİTLİĞİ derinleştirmiştir (memurluk, askerlik-bedelli, okul açma hakkı).",
        "challenge": {
          "question": "Islahat Fermanı hangi savaşın sonrasında ilan edilmiştir?",
          "answer": "Kırım Savaşı."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Tanzimat vs Islahat",
        "rule": "Tanzimat (1839) TÜM TEBAAYA yönelik GENEL bir ferman olup İÇ ıslahat iradesiyle çıkmıştır. Islahat (1856) ise özellikle GAYRIMÜSLİMLERE yönelik olup Kırım Savaşı sonrası DIŞ (Avrupa) baskısıyla çıkmıştır.",
        "challenge": {
          "question": "Islahat Fermanı hangi hakları gayrimüslimlere tanımıştır?",
          "answer": "Devlet memurluğu, askerlik (bedelli) ve okul açma hakkı."
        },
        "whyWrong": "Tanzimat (1839) TÜM tebaaya yönelik GENEL bir fermandır ve İÇ ıslahat iradesiyle çıkmıştır. Islahat (1856) ise özellikle GAYRIMÜSLİMLERE yöneliktir ve Kırım Savaşı sonrası Avrupa'nın DIŞ baskısıyla ilan edilmiştir. Kapsam ve neden bakımından farklıdırlar."
      },
      {
        "step": 7,
        "title": "I. Meşrutiyet (1876)",
        "rule": "1876'da II. Abdülhamit döneminde İLK OSMANLI ANAYASASI olan KANUN-İ ESASİ ilan edilmiş, MECLİS-İ MEBUSAN (ilk parlamento) açılmıştır. Ancak 1877-78 OSMANLI-RUS SAVAŞI (93 Harbi) bahanesiyle meclis kapatılmış, İSTİBDAT (baskı) dönemi başlamıştır.",
        "challenge": {
          "question": "I. Meşrutiyet'te açılan ilk Osmanlı parlamentosu hangisidir?",
          "answer": "Meclis-i Mebusan."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "II. Meşrutiyet (1908)",
        "rule": "1908'de İTTİHAT VE TERAKKİ CEMİYETİ'nin baskısıyla II. Abdülhamit anayasayı YENİDEN yürürlüğe koymuş, meclis tekrar açılmıştır (II. Meşrutiyet). 1909'daki 31 MART OLAYI sonrası II. Abdülhamit TAHTTAN İNDİRİLMİŞTİR.",
        "challenge": {
          "question": "II. Meşrutiyet hangi yılda, hangi örgütün baskısıyla ilan edilmiştir?",
          "answer": "1908; İttihat ve Terakki Cemiyeti baskısıyla."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "I. Meşrutiyet vs II. Meşrutiyet",
        "rule": "I. Meşrutiyet (1876) Kanun-i Esasi'nin İLK KEZ ilan edildiği dönemdir; II. Meşrutiyet (1908) ise bu anayasanın İttihat-Terakki baskısıyla YENİDEN yürürlüğe girdiği dönemdir. Aralarında 32 yıl vardır.",
        "challenge": {
          "question": "I. Meşrutiyet hangi savaş bahanesiyle sona ermiştir?",
          "answer": "1877-78 Osmanlı-Rus Savaşı (93 Harbi)."
        },
        "whyWrong": "I. Meşrutiyet (1876) Kanun-i Esasi'nin İLK ilanıdır; II. Meşrutiyet (1908) ise aynı anayasanın İttihat-Terakki baskısıyla YENİDEN yürürlüğe girmesidir. Aralarında 32 yıllık bir istibdat dönemi vardır."
      },
      {
        "step": 10,
        "title": "Fikir Akımları: Dağılmayı Önleme Çabaları",
        "rule": "Osmanlı'yı dağılmaktan kurtarmak için OSMANLICILIK, İSLAMCILIK (Ümmetçilik), TÜRKÇÜLÜK (Milliyetçilik), BATICILIK ve Adem-i Merkeziyetçilik gibi fikir akımları geliştirilmiştir.",
        "challenge": {
          "question": "İleride Millî Mücadele'nin fikrî temellerinden biri olan akım hangisidir?",
          "answer": "Türkçülük (Milliyetçilik)."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Kanun-i Esasi vs 1921 Teşkilat-ı Esasiye",
        "rule": "Kanun-i Esasi (1876) İLK OSMANLI ANAYASASIDIR; padişahlık devam ederken ilan edilmiştir. 1921 Teşkilat-ı Esasiye ise İLK TÜRK (Millî Mücadele dönemi) ANAYASASIDIR; TBMM tarafından hazırlanmıştır.",
        "challenge": {
          "question": "İlk Osmanlı anayasası hangisidir?",
          "answer": "Kanun-i Esasi (1876)."
        },
        "whyWrong": "Kanun-i Esasi (1876) OSMANLI DEVLETİ'nin ilk anayasasıdır. 1921 Teşkilat-ı Esasiye ise TBMM'nin hazırladığı, yeni kurulan TÜRK devletinin (Millî Mücadele döneminin) ilk anayasasıdır. İki ayrı devlete ait iki ayrı belgedir."
      },
      {
        "step": 12,
        "title": "Genel Ferman-Meşrutiyet Eşleştirme Testi",
        "rule": "Dağılma Dönemi'nin tüm olayları KRONOLOJİK bir zincirdir; her ferman ve her meşrutiyet FARKLI bir kapsama, nedene ve sonuca sahiptir.",
        "challenge": {
          "question": "Islahat Fermanı'nı Tanzimat'tan ayıran temel özellik nedir?",
          "answer": "Gayrimüslimlere özel yönelmesi ve dış (Avrupa) baskıyla çıkması."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-08-yirminci-yuzyil-basinda-osmanli",
    "topicTitle": "XX. Yüzyıl Başında Osmanlı",
    "sections": [
      {
        "step": 1,
        "title": "Trablusgarp Savaşı: Kuzey Afrika'nın Kaybı",
        "rule": "1911-1912 Trablusgarp Savaşı'nda Osmanlı İTALYA'ya karşı savaşmış ve Kuzey Afrika'daki SON toprağını (Trablusgarp/Libya) kaybetmiştir. Savaş, Balkan Savaşı çıkınca aceleyle USİ ANTLAŞMASI ile bitirilmiştir.",
        "challenge": {
          "question": "Trablusgarp Savaşı'nı sona erdiren antlaşma hangisidir?",
          "answer": "Uşi Antlaşması."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Balkan Savaşları'nın İki Aşaması",
        "rule": "I. BALKAN SAVAŞI'nda Osmanlı, Balkan devletlerine (Yunanistan, Bulgaristan, Sırbistan, Karadağ) karşı YENİLMİŞ ve Edirne dahil toprakların çoğunu kaybetmiştir. II. BALKAN SAVAŞI'nda ise Balkan devletleri KENDİ ARALARINDA savaşmış, bu karışıklıktan yararlanan Osmanlı Edirne'yi GERİ ALMIŞTIR.",
        "challenge": {
          "question": "II. Balkan Savaşı kimler arasında yaşanmıştır?",
          "answer": "Balkan devletlerinin kendi aralarında."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "I. Balkan vs II. Balkan Savaşı",
        "rule": "I. Balkan Savaşı OSMANLI ile Balkan devletleri arasındadır ve Edirne KAYBEDİLMİŞTİR. II. Balkan Savaşı ise Balkan devletlerinin KENDİ ARASINDADIR ve bu sırada Osmanlı Edirne'yi GERİ ALMIŞTIR.",
        "challenge": {
          "question": "I. Balkan Savaşı'nda Osmanlı'ya karşı savaşan devletlerden ikisini say.",
          "answer": "Örnek: Yunanistan ve Bulgaristan (veya Sırbistan, Karadağ)."
        },
        "whyWrong": "I. Balkan Savaşı Osmanlı ile Balkan devletleri arasındadır (Osmanlı yenilmiştir). II. Balkan Savaşı ise Balkan devletlerinin KENDİ ARASINDADIR; Osmanlı bu savaşta taraf değildir, yalnızca ortaya çıkan fırsattan yararlanarak Edirne'yi geri almıştır."
      },
      {
        "step": 4,
        "title": "I. Dünya Savaşı'na Giriş",
        "rule": "Osmanlı, I. Dünya Savaşı'na (1914-1918) ALMANYA'nın yanında, İTTİFAK DEVLETLERİ saflarında girmiştir. Bu tercih, savaşın SONUCUNU belirleyen kritik bir karardır.",
        "challenge": {
          "question": "İttifak Devletleri I. Dünya Savaşı'nı kazandı mı, kaybetti mi?",
          "answer": "Kaybetti."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Cephe Türleri: Taarruz, Savunma, Yardım",
        "rule": "Osmanlı cepheleri üçe ayrılır: TAARRUZ cepheleri (Kafkas-Ruslara karşı, Kanal-İngiltere/Mısır'a karşı), SAVUNMA cepheleri (Çanakkale, Irak, Filistin-Suriye, Hicaz-Yemen) ve YARDIM cepheleri (Galiçya, Makedonya, Romanya — müttefiklere destek).",
        "challenge": {
          "question": "Kafkas Cephesi'nde ağır kayıpla sonuçlanan harekât hangisidir?",
          "answer": "Sarıkamış Harekâtı."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Taarruz vs Savunma Cephesi",
        "rule": "Kafkas ve Kanal cepheleri TAARRUZ cepheleridir; Osmanlı burada SALDIRIYA geçmiştir. Çanakkale ve Irak ise SAVUNMA cepheleridir; Osmanlı burada kendi topraklarını KORUMUŞTUR.",
        "challenge": {
          "question": "Kanal Cephesi hangi ülkeye karşı bir taarruz cephesidir?",
          "answer": "İngiltere'ye (Mısır'a) karşı."
        },
        "whyWrong": "Çanakkale bir SAVUNMA cephesidir; Osmanlı burada İtilaf donanmasının İstanbul'a ulaşmasını ENGELLEMEYE çalışmıştır. Kafkas ise bir TAARRUZ cephesidir; Osmanlı burada Rusya'ya karşı SALDIRIYA geçmiştir. Yön (saldırı/koruma) cephe türünü belirler."
      },
      {
        "step": 7,
        "title": "Çanakkale Cephesi: Büyük Zafer",
        "rule": "Çanakkale Cephesi, İtilaf donanmasına karşı kazanılan BÜYÜK BİR SAVUNMA ZAFERİDİR. Mustafa Kemal, bu cephede ANAFARTALAR'daki başarısıyla öne çıkmıştır.",
        "challenge": {
          "question": "Çanakkale Cephesi'nde Mustafa Kemal hangi bölgede öne çıkmıştır?",
          "answer": "Anafartalar."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Mondros Ateşkes Antlaşması",
        "rule": "30 Ekim 1918'de imzalanan MONDROS ATEŞKES ANTLAŞMASI ile Osmanlı FİİLEN TESLİM olmuştur; ordular terhis edilmiş, boğazlar açılmış ve özellikle 7. MADDE ile İtilaf Devletleri'ne istediği yeri işgal etme hakkı tanınmıştır.",
        "challenge": {
          "question": "Mondros'un işgallere zemin hazırlayan maddesi kaçıncı maddedir?",
          "answer": "7. madde."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Mondros vs Sevr",
        "rule": "Mondros (1918) bir ATEŞKES antlaşmasıdır; savaşı durdurur ve teslimi belgeler. Sevr (1920) ise bir BARIŞ (paylaşım) TASARISIDIR; Osmanlı topraklarının kalıcı olarak paylaşılmasını öngörür.",
        "challenge": {
          "question": "Mondros Ateşkes Antlaşması hangi tarihte imzalanmıştır?",
          "answer": "30 Ekim 1918."
        },
        "whyWrong": "Mondros (1918) yalnızca bir ATEŞKESTİR, savaşı durdurur. Sevr (1920) ise toprakların kalıcı PAYLAŞIMINI öngören bir barış tasarısıdır. İki belge farklı tarihlerde imzalanmış, farklı hukuki niteliğe sahiptir."
      },
      {
        "step": 10,
        "title": "Keşif: İzmir'in İşgali Neden Bir Kıvılcım?",
        "rule": "15 MAYIS 1919'da YUNANİSTAN, İzmir'i işgal etmiştir. Bu işgal, halkın ilk örgütlü tepkisini doğurarak MİLLÎ MÜCADELE'NİN KIVILCIMI olmuştur.",
        "challenge": {
          "question": "İzmir'in işgalinin Millî Mücadele açısından önemi nedir?",
          "answer": "Millî Mücadele'nin (silahlı direnişin) kıvılcımı/başlangıç etkeni olmuştur."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Cemiyetler: Millî (Yararlı) vs Zararlı",
        "rule": "MİLLÎ (YARARLI) CEMİYETLER, işgale karşı bölgesel direniş amacıyla kurulmuştur (Redd-i İlhak, Müdafaa-i Hukuk). ZARARLI CEMİYETLER ise ya azınlık amaçlı (Mavri Mira, Pontus) ya da Millî Mücadele KARŞITIdır (İngiliz Muhipleri).",
        "challenge": {
          "question": "Redd-i İlhak ve Müdafaa-i Hukuk hangi tür cemiyetlerdendir?",
          "answer": "Millî (yararlı) cemiyetler."
        },
        "whyWrong": null
      },
      {
        "step": 12,
        "title": "İzmir İşgali vs Samsun'a Çıkış",
        "rule": "15 Mayıs 1919 İZMİR'İN İŞGALİ Millî Mücadele'nin KIVILCIMIDIR (bir tepki uyandırmıştır). 19 Mayıs 1919 MUSTAFA KEMAL'İN SAMSUN'A ÇIKIŞI ise Millî Mücadele'nin ÖRGÜTLÜ BAŞLANGICI kabul edilir (bkz. TAR-09).",
        "challenge": {
          "question": "İzmir'in işgali ile Samsun'a çıkış arasında kaç gün vardır?",
          "answer": "4 gün (15 Mayıs → 19 Mayıs)."
        },
        "whyWrong": "İzmir'in işgali (15 Mayıs 1919) halkta tepki uyandıran bir KIVILCIMDIR. Mustafa Kemal'in Samsun'a çıkışı (19 Mayıs 1919) ise Millî Mücadele'nin ÖRGÜTLÜ, planlı BAŞLANGICI olarak kabul edilir. Aralarında yalnızca 4 gün olsa da anlamları farklıdır."
      },
      {
        "step": 13,
        "title": "Genel Savaş-Cephe-Cemiyet Eşleştirme Testi",
        "rule": "XX. yüzyıl başındaki tüm olaylar KRONOLOJİK bir zincirdir; her savaş, her antlaşma ve her cemiyet FARKLI bir aşamaya işaret eder.",
        "challenge": {
          "question": "Osmanlı'nın I. Dünya Savaşı'ndaki en büyük savunma zaferi hangisidir?",
          "answer": "Çanakkale Cephesi."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-09-kurtulus-savasi-hazirlik",
    "topicTitle": "Kurtuluş Savaşı Hazırlık Dönemi",
    "sections": [
      {
        "step": 1,
        "title": "Mustafa Kemal'in Samsun'a Çıkışı",
        "rule": "19 Mayıs 1919'da Mustafa Kemal'in Samsun'a çıkışı, Millî Mücadele'nin FİİLÎ BAŞLANGICIDIR. Görünürde 9. Ordu Müfettişi olarak ASAYİŞİ sağlamakla görevlendirilmiş, gerçekte ise TEŞKİLATLANMAYA öncülük etmiştir.",
        "challenge": {
          "question": "Mustafa Kemal Samsun'a hangi görevle gönderilmiştir?",
          "answer": "9. Ordu Müfettişi olarak (görünürde asayişi sağlamak için)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Genelgeler: Havza ve Amasya",
        "rule": "HAVZA GENELGESİ (28 Mayıs 1919) işgalleri protesto eden MİTİNGLER çağrısı yapmıştır. AMASYA GENELGESİ (22 Haziran 1919) ise Millî Mücadele'nin AMAÇ, GEREKÇE ve YÖNTEMİNİN İLK KEZ açıklandığı belgedir.",
        "challenge": {
          "question": "Millî Mücadele'nin gerekçe, yöntem ve amacının ilk kez açıklandığı belge hangisidir?",
          "answer": "Amasya Genelgesi (22 Haziran 1919)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Havza vs Amasya Genelgesi",
        "rule": "Havza Genelgesi yalnızca bir MİTİNG ÇAĞRISIDIR; tepki göstermeyi amaçlar. Amasya Genelgesi ise Millî Mücadele'nin AMAÇ VE YÖNTEMİNİ belirleyen stratejik bir PROGRAM belgesidir.",
        "challenge": {
          "question": "Amasya Genelgesi hangi kongrenin toplanmasına karar vermiştir?",
          "answer": "Sivas Kongresi."
        },
        "whyWrong": "Havza Genelgesi yalnızca protesto mitingleri çağrısıdır. Amasya Genelgesi ise Millî Mücadele'nin AMAÇ, GEREKÇE ve YÖNTEMİNİ ilk kez açıklayan, çok daha kapsamlı stratejik bir belgedir."
      },
      {
        "step": 4,
        "title": "Keşif: Erzurum Kongresi Neden Özel?",
        "rule": "Erzurum Kongresi (23 Temmuz - 7 Ağustos 1919) BÖLGESEL olarak toplanmıştır, ama \"vatan bir bütündür, bölünemez\" gibi ULUSAL nitelikte kararlar almıştır.",
        "challenge": {
          "question": "Erzurum Kongresi hangi tarihler arasında toplanmıştır?",
          "answer": "23 Temmuz - 7 Ağustos 1919."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Erzurum Kongresi Kararları",
        "rule": "Erzurum Kongresi'nde \"Millî sınırlar içinde vatan bir bütündür, bölünemez\" ve \"MANDA VE HİMAYE KABUL EDİLEMEZ\" ilkeleri benimsenmiş; ulusal iradeyi temsil edecek TEMSİL HEYETİ (Heyet-i Temsiliye) oluşturulmuş ve Mustafa Kemal başkan seçilmiştir.",
        "challenge": {
          "question": "Temsil Heyeti ilk kez hangi kongrede oluşturulmuştur?",
          "answer": "Erzurum Kongresi'nde."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Sivas Kongresi: Ulusal Birleşme",
        "rule": "Sivas Kongresi (4-11 Eylül 1919) doğrudan ULUSAL bir kongredir; tüm millî cemiyetler \"ANADOLU VE RUMELİ MÜDAFAA-İ HUKUK CEMİYETİ\" adı altında BİRLEŞTİRİLMİŞ, manda-himaye KESİN olarak reddedilmiş ve Temsil Heyeti artık TÜM YURDU temsil eder hâle gelmiştir.",
        "challenge": {
          "question": "Sivas Kongresi hangi tarihler arasında toplanmıştır?",
          "answer": "4-11 Eylül 1919."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Erzurum vs Sivas Kongresi",
        "rule": "Erzurum Kongresi BÖLGESEL toplanmıştır ve Temsil Heyeti'ni İLK KEZ kurmuştur (bölgesel kapsamla). Sivas Kongresi ise ULUSAL toplanmıştır ve Temsil Heyeti'nin yetkisini TÜM YURDA genişletmiştir.",
        "challenge": {
          "question": "Sivas Kongresi'nde Temsil Heyeti'nin kapsamı nasıl değişmiştir?",
          "answer": "Bölgesel kapsamdan tüm yurdu temsil eder hâle genişlemiştir."
        },
        "whyWrong": "Erzurum Kongresi BÖLGESEL olarak toplanmıştır (doğu illeri); Sivas Kongresi ise baştan itibaren ULUSAL olarak toplanmıştır (tüm yurttan delegeler). Temsil Heyeti Erzurum'da bölgesel yetkiyle kurulmuş, Sivas'ta tüm yurdu temsil eder hâle gelmiştir."
      },
      {
        "step": 8,
        "title": "Misak-ı Millî ve Son Osmanlı Mebusan Meclisi",
        "rule": "Ocak 1920'de İstanbul'da toplanan SON OSMANLI MEBUSAN MECLİSİ, 28 Ocak 1920'de MİSAK-I MİLLÎ (Millî Ant) kararlarını kabul etmiştir; bu belge ULUSAL SINIRLARIN ve BAĞIMSIZLIĞIN temel şartlarını ortaya koyar.",
        "challenge": {
          "question": "Misak-ı Millî nedir?",
          "answer": "Ulusal sınırların ve bağımsızlığın temel şartlarını ortaya koyan belge (Millî Ant)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Keşif: Misak-ı Millî'nin Sonucu Ne Oldu?",
        "rule": "Misak-ı Millî'nin kabulü üzerine İtilaf Devletleri, 16 Mart 1920'de İSTANBUL'U RESMEN İŞGAL ETMİŞ ve meclisi kapatmıştır. Bu gelişme, TBMM'NİN AÇILIŞINI HIZLANDIRMIŞTIR.",
        "challenge": {
          "question": "İstanbul hangi tarihte resmen işgal edilmiştir?",
          "answer": "16 Mart 1920."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "TBMM'nin Açılışı",
        "rule": "23 Nisan 1920'de Ankara'da TBMM (Türkiye Büyük Millet Meclisi) açılmıştır; bu meclis ULUSAL EGEMENLİĞE dayanır — \"Egemenlik kayıtsız şartsız milletindir.\" TBMM'ye karşı çıkan ayaklanmalar HIYANET-İ VATANİYE KANUNU ve İSTİKLAL MAHKEMELERİ ile bastırılmıştır.",
        "challenge": {
          "question": "TBMM hangi tarihte, nerede açılmıştır?",
          "answer": "23 Nisan 1920; Ankara'da."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Samsun'a Çıkış vs TBMM'nin Açılışı",
        "rule": "19 Mayıs 1919 (Samsun'a çıkış) Millî Mücadele'nin FİİLÎ BAŞLANGICIDIR — henüz bir meclis yoktur. 23 Nisan 1920 (TBMM'nin açılışı) ise bu mücadelenin KURUMSALLAŞTIĞI, resmî bir meclise kavuştuğu aşamadır.",
        "challenge": {
          "question": "19 Mayıs 1919 ile 23 Nisan 1920 arasında kaç ay vardır?",
          "answer": "Yaklaşık 11 ay."
        },
        "whyWrong": "19 Mayıs 1919, Millî Mücadele'nin FİİLÎ (henüz kurumsallaşmamış) başlangıcıdır. 23 Nisan 1920 ise bu mücadelenin ulusal egemenliğe dayanan RESMÎ bir meclise (TBMM) kavuştuğu tarihtir. Aralarında 11 aylık bir süreç ve birçok ara aşama vardır."
      },
      {
        "step": 12,
        "title": "Genel Genelge-Kongre-Meclis Eşleştirme Testi",
        "rule": "Kurtuluş Savaşı Hazırlık Dönemi KRONOLOJİK bir zincirdir; her genelge, her kongre ve Misak-ı Millî, TBMM'nin açılışına giden yolun FARKLI bir basamağıdır.",
        "challenge": {
          "question": "TBMM'ye karşı çıkan ayaklanmalar hangi kanun ve mahkemelerle bastırılmıştır?",
          "answer": "Hıyanet-i Vataniye Kanunu ve İstiklal Mahkemeleri."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-10-kurtulus-savasi-muharebeler",
    "topicTitle": "Kurtuluş Savaşı: Muharebeler ve Antlaşmalar",
    "sections": [
      {
        "step": 1,
        "title": "Üç Cephe: Doğu, Güney, Batı",
        "rule": "Kurtuluş Savaşı üç cephede yürütülmüştür: DOĞU (Kâzım Karabekir komutasında Ermenilere karşı), GÜNEY (Fransa ve Ermenilere karşı, düzenli ordu değil HALK DİRENİŞİ — Kuvâ-yı Milliye) ve BATI (Yunanistan'a karşı, ASIL cephe, DÜZENLİ ORDUNUN kurulduğu cephe).",
        "challenge": {
          "question": "Güney Cephesi'nde düzenli ordu yerine hangi direniş gücü etkili olmuştur?",
          "answer": "Kuvâ-yı Milliye (halk direnişi — Antep, Maraş, Urfa)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Gümrü Antlaşması: TBMM'nin İlk Antlaşması",
        "rule": "3 Aralık 1920'de imzalanan GÜMRÜ ANTLAŞMASI, TBMM'nin İLK SİYASİ/ASKERÎ BAŞARISI ve İLK ANTLAŞMASIDIR. Ermenistan, Misak-ı Millî'yi tanımış; doğu sınırı güvence altına alınmıştır.",
        "challenge": {
          "question": "Gümrü Antlaşması'nda Ermenistan neyi tanımıştır?",
          "answer": "Misak-ı Millî'yi."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Gümrü vs Ankara Antlaşması",
        "rule": "Gümrü Antlaşması DOĞU Cephesi'nde, ERMENİSTAN ile imzalanmıştır (TBMM'nin ilk antlaşması). Ankara Antlaşması ise GÜNEY Cephesi'nde, FRANSA ile imzalanmış ve Fransa'nın bölgeden çekilmesini sağlamıştır.",
        "challenge": {
          "question": "Ankara Antlaşması hangi cephede, hangi devletle imzalanmıştır?",
          "answer": "Güney Cephesi'nde, Fransa ile."
        },
        "whyWrong": "Gümrü Antlaşması DOĞU Cephesi'nde ERMENİSTAN ile imzalanmıştır ve TBMM'nin İLK antlaşmasıdır. Ankara Antlaşması ise GÜNEY Cephesi'nde FRANSA ile imzalanmıştır ve Fransa'nın bölgeden çekilmesini sağlamıştır. Cephe ve taraf devlet bakımından farklıdırlar."
      },
      {
        "step": 4,
        "title": "I. İnönü Muharebesi: Düzenli Ordunun İlk Zaferi",
        "rule": "I. İnönü Muharebesi (6-10 Ocak 1921), DÜZENLİ ORDUNUN İLK ZAFERİDİR. Bu dönemde 1921 ANAYASASI (Teşkilat-ı Esasiye) ve İSTİKLAL MARŞI (12 Mart 1921) kabul edilmiştir.",
        "challenge": {
          "question": "Kurtuluş Savaşı'nda düzenli ordunun ilk zaferi hangi muharebedir?",
          "answer": "I. İnönü Muharebesi (Ocak 1921)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "II. İnönü Muharebesi: Yunan Taarruzu Püskürtüldü",
        "rule": "II. İnönü Muharebesi (23 Mart - 1 Nisan 1921) ile Yunan taarruzu YENİDEN PÜSKÜRTÜLMÜŞ, düzenli ordu daha da GÜÇ KAZANMIŞTIR.",
        "challenge": {
          "question": "II. İnönü Muharebesi hangi tarihler arasında yaşanmıştır?",
          "answer": "23 Mart - 1 Nisan 1921."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "I. İnönü vs II. İnönü",
        "rule": "I. İnönü hem İLK ASKERÎ ZAFER hem de 1921 ANAYASASI ve İSTİKLAL MARŞI'nın kabul edildiği dönemdir. II. İnönü ise YALNIZCA ASKERÎ bir sonuç doğurmuş, Yunan taarruzunu püskürtmüştür.",
        "challenge": {
          "question": "II. İnönü Muharebesi'nin katkısı yalnızca hangi alandadır?",
          "answer": "Askerî alanda (Yunan taarruzunun püskürtülmesi)."
        },
        "whyWrong": "1921 Anayasası (Teşkilat-ı Esasiye) ve İstiklal Marşı (12 Mart 1921), I. İNÖNÜ Muharebesi (Ocak 1921) dönemine aittir. II. İnönü (Mart-Nisan 1921) ise yalnızca askerî bir sonuç (Yunan taarruzunun püskürtülmesi) doğurmuştur."
      },
      {
        "step": 7,
        "title": "Keşif: Kütahya-Eskişehir Sonrası Ne Değişti?",
        "rule": "Temmuz 1921'deki KÜTAHYA-ESKİŞEHİR MUHAREBELERİ'nde Yunanlar üstün gelmiş, ordu Sakarya'nın doğusuna çekilmiştir (geçici yenilgi). Bunun üzerine MUSTAFA KEMAL BAŞKOMUTAN yapılmış (5 Ağustos 1921) ve TEKÂLİF-İ MİLLİYE emirleri yayımlanmıştır.",
        "challenge": {
          "question": "Mustafa Kemal hangi tarihte başkomutan yapılmıştır?",
          "answer": "5 Ağustos 1921."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Sakarya Meydan Muharebesi: Son Savunma Zaferi",
        "rule": "Sakarya Meydan Muharebesi (23 Ağustos - 13 Eylül 1921), \"HATTI MÜDAFAA YOKTUR, SATHI MÜDAFAA VARDIR\" anlayışıyla kazanılan büyük bir SAVUNMA zaferidir; 1683'ten beri süren geri çekilme SONA ERMİŞ, Mustafa Kemal'e \"GAZİ\" ve \"MAREŞAL\" unvanları verilmiştir.",
        "challenge": {
          "question": "\"Hattı müdafaa yoktur, sathı müdafaa vardır\" sözü hangi muharebeye aittir?",
          "answer": "Sakarya Meydan Muharebesi."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Sakarya vs Büyük Taarruz",
        "rule": "Sakarya, geri çekilmeyi durduran SON SAVUNMA zaferidir; Yunan ordusunu durdurmuş ama Anadolu'dan ATMAMIŞTIR. Büyük Taarruz ise İLK BÜYÜK SALDIRI ve KESİN zaferdir; Yunan ordusunu Anadolu'dan tamamen çıkarmıştır.",
        "challenge": {
          "question": "Sakarya Zaferi'nden sonra ordu Anadolu'yu tamamen mi kurtarmıştır?",
          "answer": "Hayır — yalnızca geri çekilmeyi durdurmuştur; kesin kurtuluş Büyük Taarruz'ladır."
        },
        "whyWrong": "Sakarya bir SAVUNMA zaferidir; Yunan taarruzunu durdurmuş ama düşmanı Anadolu'dan çıkarmamıştır. Yunan ordusunun Anadolu'yu tamamen terk etmesi, bir yıl sonraki Büyük Taarruz (1922) ile gerçekleşmiştir."
      },
      {
        "step": 10,
        "title": "Büyük Taarruz: Kesin Zafer",
        "rule": "Büyük Taarruz / Başkomutanlık Meydan Muharebesi (26-30 Ağustos 1922) ile KESİN SALDIRIYA geçilmiş; 30 Ağustos'ta DUMLUPINAR'da kesin zafer kazanılmış, 9 Eylül'de İZMİR'E girilmiş ve Yunan ordusu Anadolu'yu tamamen terk etmiştir.",
        "challenge": {
          "question": "İzmir'e hangi tarihte girilmiştir?",
          "answer": "9 Eylül 1922."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Mudanya Ateşkesi ve Lozan Barışı",
        "rule": "11 Ekim 1922'deki MUDANYA ATEŞKES ANTLAŞMASI ile silahlı çatışma bitmiş, İstanbul ve Doğu Trakya savaşsız geri alınmıştır. 24 Temmuz 1923'teki LOZAN BARIŞ ANTLAŞMASI ise Kurtuluş Savaşı'nı RESMEN bitiren, yeni Türk devletini uluslararası alanda tanıtan barıştır; KAPİTÜLASYONLAR kaldırılmıştır.",
        "challenge": {
          "question": "Silahlı çatışmayı sona erdiren ve İstanbul ile Doğu Trakya'yı savaşsız geri kazandıran ateşkes hangisidir?",
          "answer": "Mudanya Ateşkes Antlaşması (11 Ekim 1922)."
        },
        "whyWrong": null
      },
      {
        "step": 12,
        "title": "Mudanya vs Lozan",
        "rule": "Mudanya bir ATEŞKESTİR; yalnızca silahlı çatışmayı durdurur. Lozan ise bir BARIŞ ANTLAŞMASIDIR; savaşı hukuken KESİN olarak bitirir ve yeni devletin uluslararası tanınmasını sağlar.",
        "challenge": {
          "question": "Mudanya Ateşkes Antlaşması hangi tarihte imzalanmıştır?",
          "answer": "11 Ekim 1922."
        },
        "whyWrong": "Mudanya (1922) yalnızca bir ATEŞKESTİR; silahlı çatışmayı durdurur ama savaşı hukuken bitirmez. Kurtuluş Savaşı'nı RESMEN bitiren ve yeni Türk devletini uluslararası alanda tanıtan belge, 1923'teki LOZAN Barış Antlaşması'dır."
      },
      {
        "step": 13,
        "title": "Genel Muharebe-Antlaşma Eşleştirme Testi",
        "rule": "Kurtuluş Savaşı'nın muharebe ve antlaşma zinciri KRONOLOJİKTİR; her muharebe bir öncekinin doğal devamı, her antlaşma bir öncekinin diplomatik kazanımıdır.",
        "challenge": {
          "question": "Kurtuluş Savaşı'nı resmen bitiren antlaşma hangisidir?",
          "answer": "Lozan Barış Antlaşması (24 Temmuz 1923)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-11-ataturk-inkilaplari",
    "topicTitle": "Atatürk İnkılapları",
    "sections": [
      {
        "step": 1,
        "title": "Siyasi İnkılapların İlk İki Adımı",
        "rule": "1 Kasım 1922'de SALTANAT KALDIRILMIŞ, saltanat ile halifelik birbirinden ayrılarak ulusal egemenlik güçlenmiştir. 29 Ekim 1923'te ise CUMHURİYET İLAN EDİLMİŞ; Mustafa Kemal ilk cumhurbaşkanı, İsmet İnönü ilk başbakan olmuştur.",
        "challenge": {
          "question": "Saltanat hangi tarihte kaldırılmıştır?",
          "answer": "1 Kasım 1922."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Halifeliğin Kaldırılması",
        "rule": "3 Mart 1924'te HALİFELİK KALDIRILMIŞTIR; bu, LAİKLİĞE geçişin en önemli adımlarından biridir. AYNI GÜN Tevhid-i Tedrisat Kanunu kabul edilmiş ve Şer'iye-Evkaf Vekâleti kaldırılmıştır.",
        "challenge": {
          "question": "Öğretim birliğini sağlayan kanun hangisidir ve hangi tarihte kabul edilmiştir?",
          "answer": "Tevhid-i Tedrisat Kanunu; 3 Mart 1924."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Saltanat vs Halifelik",
        "rule": "SALTANAT (siyasi yönetim yetkisi) 1 KASIM 1922'de kaldırılmıştır. HALİFELİK (dinî liderlik) ise bundan yaklaşık 16 ay SONRA, 3 MART 1924'te kaldırılmıştır. İki AYRI olay, iki AYRI yıl.",
        "challenge": {
          "question": "Saltanatın ve halifeliğin kaldırılması arasında yaklaşık kaç ay vardır?",
          "answer": "Yaklaşık 16 ay."
        },
        "whyWrong": "Saltanat 1 KASIM 1922'de kaldırılmıştır; halifelik ise bundan yaklaşık 16 ay sonra, 3 MART 1924'te kaldırılmıştır. İkisi ayrı tarihlerde alınan, farklı kapsamlı (siyasi/dinî) iki ayrı karardır."
      },
      {
        "step": 4,
        "title": "Keşif: Çok Partili Denemeler Neden Başarısız Oldu?",
        "rule": "TERAKKİPERVER CUMHURİYET FIRKASI (1924), ilk muhalefet partisi olarak kurulmuş ama ŞEYH SAİT İSYANI sonrası KAPATILMIŞTIR. SERBEST CUMHURİYET FIRKASI (1930) ise ikinci deneme olmuş, o da KISA SÜRDE kapanmıştır.",
        "challenge": {
          "question": "Serbest Cumhuriyet Fırkası hangi yılda kurulmuştur?",
          "answer": "1930."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Hukuk İnkılapları: Türk Medeni Kanunu",
        "rule": "1926'da kabul edilen TÜRK MEDENİ KANUNU, İSVİÇRE'DEN uyarlanmıştır; KADIN-ERKEK EŞİTLİĞİNİ, tek eşliliği, resmî nikâhı ve miras/boşanma/tanıklıkta eşitliği getirerek LAİK HUKUK düzenini kurmuştur.",
        "challenge": {
          "question": "Medeni Kanun'un kadın hakları açısından getirdiği temel yenilik nedir?",
          "answer": "Kadın-erkek eşitliği (evlilik, boşanma, miras, tanıklıkta)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Eğitim-Kültür İnkılapları: Tevhid-i Tedrisat ve Harf İnkılabı",
        "rule": "Tevhid-i Tedrisat Kanunu (1924) ÖĞRETİM BİRLİĞİNİ sağlamış, tüm okulları Millî Eğitim'e bağlamıştır. Harf İnkılabı (1 Kasım 1928) ile ise LATİN ESASLI yeni Türk alfabesine geçilmiş; Millet Mektepleri ile okuma-yazma seferberliği başlatılmıştır.",
        "challenge": {
          "question": "Latin esaslı yeni Türk alfabesine geçişi halka öğreten kurum/kampanya nedir?",
          "answer": "Millet Mektepleri."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Tevhid-i Tedrisat vs Harf İnkılabı",
        "rule": "Tevhid-i Tedrisat (1924) okulların ÖRGÜTSEL BİRLİĞİYLE (tek çatı altında toplanması) ilgilidir. Harf İnkılabı (1928) ise YAZI SİSTEMİNİN (alfabenin) değişmesiyle ilgilidir. Aralarında 4 yıl vardır.",
        "challenge": {
          "question": "Tevhid-i Tedrisat Kanunu'nun temel işlevi nedir?",
          "answer": "Tüm okulları Millî Eğitim'e bağlayarak öğretim birliğini sağlamak."
        },
        "whyWrong": "Tevhid-i Tedrisat Kanunu 1924'te ÖĞRETİM BİRLİĞİNİ sağlamıştır; Harf İnkılabı ise 1928'de YENİ ALFABEYE geçişi sağlamıştır. Aralarında 4 yıl ve tamamen farklı bir konu (kurumsal yapı/yazı sistemi) vardır."
      },
      {
        "step": 8,
        "title": "Türk Tarih Kurumu ve Türk Dil Kurumu",
        "rule": "TÜRK TARİH KURUMU 1931'de, TÜRK DİL KURUMU ise 1932'de kurulmuştur. 1933'te ise Darülfünun kapatılarak yerine İSTANBUL ÜNİVERSİTESİ (üniversite reformu) kurulmuştur.",
        "challenge": {
          "question": "Darülfünun'un yerine hangi üniversite kurulmuştur?",
          "answer": "İstanbul Üniversitesi (1933)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "TTK vs TDK",
        "rule": "TÜRK TARİH KURUMU 1931'de kurulmuştur; Türk Dil Kurumu ise bundan BİR YIL SONRA, 1932'de kurulmuştur. Sıra: ÖNCE Tarih, SONRA Dil.",
        "challenge": {
          "question": "Türk Dil Kurumu hangi yılda kurulmuştur?",
          "answer": "1932."
        },
        "whyWrong": "Sıralama tam tersidir: Türk Tarih Kurumu 1931'de, Türk Dil Kurumu ise bir yıl sonra, 1932'de kurulmuştur. \"Tarih önce, Dil sonra\" biçiminde ezberlenmelidir."
      },
      {
        "step": 10,
        "title": "Toplumsal İnkılaplar",
        "rule": "1925'te ŞAPKA KANUNU çıkarılmış ve TEKKE-ZAVİYELER kapatılmıştır. 1934'te ise SOYADI KANUNU kabul edilmiş; Mustafa Kemal'e \"ATATÜRK\" soyadı verilmiştir.",
        "challenge": {
          "question": "Şapka Kanunu ve tekke-zaviyelerin kapatılması hangi yılda gerçekleşmiştir?",
          "answer": "1925."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Keşif: Kadın Hakları Aşamalı Geldi",
        "rule": "Kadın hakları TEK BİR TARİHTE değil, AŞAMALI olarak verilmiştir: 1926 Medeni Kanun (HUKUKİ eşitlik) → 1930 belediye seçimi → 1933 muhtarlık → 5 ARALIK 1934 milletvekili seçme-seçilme (SİYASİ hak).",
        "challenge": {
          "question": "Kadınlar hangi tarihte belediye seçimlerine katılma hakkı kazanmıştır?",
          "answer": "1930."
        },
        "whyWrong": null
      },
      {
        "step": 12,
        "title": "Genel İnkılap-Alan-Tarih Eşleştirme Testi",
        "rule": "Atatürk İnkılapları hem KRONOLOJİK hem de ALANSAL bir zincirdir; her inkılap belirli bir tarihe VE belirli bir alana (siyasi/hukuk/eğitim/toplumsal) aittir.",
        "challenge": {
          "question": "Yeni Türk devletinin ekonomik yol haritasını belirleyen 1923 kongresi hangisidir?",
          "answer": "İzmir İktisat Kongresi."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-12-ataturk-ilkeleri",
    "topicTitle": "Atatürk İlkeleri ve Atatürkçülük",
    "sections": [
      {
        "step": 1,
        "title": "Altı Temel İlke: Genel Bakış",
        "rule": "Atatürk'ün ALTI TEMEL İLKESİ (6 ok) şunlardır: Cumhuriyetçilik, Milliyetçilik, Halkçılık, Devletçilik, Laiklik ve İnkılapçılık. Bu ilkeler CUMHURİYET HALK PARTİSİ'nin simgesidir ve 1937'DE ANAYASAYA girmiştir.",
        "challenge": {
          "question": "Atatürk ilkeleri hangi yılda anayasaya girmiştir?",
          "answer": "1937."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Cumhuriyetçilik ve Milliyetçilik",
        "rule": "CUMHURİYETÇİLİK, egemenliğin MİLLETE ait olmasını ve cumhuriyet yönetimini esas alır (cumhuriyetin ilanı, TBMM buna dayanır). MİLLİYETÇİLİK ise IRK değil ORTAK VATAN-KÜLTÜR-DİL temelinde ulus birliğini savunur (TDK, TTK, Misak-ı Millî buna dayanır).",
        "challenge": {
          "question": "Türk Dil Kurumu ve Türk Tarih Kurumu hangi ilkeyle ilişkilendirilir?",
          "answer": "Milliyetçilik."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Halkçılık vs Milliyetçilik",
        "rule": "HALKÇILIK, toplumun İÇİNDE sınıf ve ayrıcalık farkını reddeden bir EŞİTLİK ilkesidir. MİLLİYETÇİLİK ise topluma DIŞARIDAN (diğer uluslara karşı) bakan bir ORTAK KİMLİK/BİRLİK ilkesidir.",
        "challenge": {
          "question": "Halkçılık ilkesinin özü nedir?",
          "answer": "Halkın eşitliği; sınıf ve ayrıcalığın reddi."
        },
        "whyWrong": "Halkçılık toplum İÇİNDEKİ bireyler arası eşitliği (sınıfsızlık) savunur. Milliyetçilik ise ulusun DIŞA karşı ortak kimliğini ve bağımsızlığını savunur. Biri iç eşitlik, diğeri dış birlik eksenlidir; farklı ilkelerdir."
      },
      {
        "step": 4,
        "title": "Halkçılık: Eşitlik ve Sınıfsızlık",
        "rule": "HALKÇILIK, halkın eşitliğini ve sınıf/ayrıcalık reddini savunur; herkesin yönetime katılabilmesini esas alır. MEDENİ KANUN, kadın hakları, AŞARIN KALDIRILMASI ve Soyadı Kanunu bu ilkeye dayanır.",
        "challenge": {
          "question": "Lakap ve unvanların kaldırılması hangi ilkeyle ilişkilidir?",
          "answer": "Halkçılık."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Devletçilik: Ekonomide Devletin Öncü Rolü",
        "rule": "DEVLETÇİLİK, özellikle ÖZEL SERMAYENİN YETERSİZ kaldığı alanlarda devletin ekonomide ÖNCÜ ve DÜZENLEYİCİ rol üstlenmesidir. BEŞ YILLIK SANAYİ PLANI, KİT'ler (Kamu İktisadi Teşekkülleri) ve devlet bankaları bu ilkeye dayanır.",
        "challenge": {
          "question": "KİT nedir?",
          "answer": "Kamu İktisadi Teşekkülü — devletin sahibi olduğu üretim/işletme kuruluşu."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Devletçilik vs Halkçılık",
        "rule": "DEVLETÇİLİK, EKONOMİK alanda devletin rolünü tanımlar (üretim, yatırım, planlama). HALKÇILIK ise TOPLUMSAL alanda bireyler arası eşitliği tanımlar (sınıfsızlık, ayrıcalık reddi).",
        "challenge": {
          "question": "Devletçilik ilkesinin temel alanı nedir?",
          "answer": "Ekonomi (devletin üretim/yatırımdaki öncü rolü)."
        },
        "whyWrong": "Devletçilik EKONOMİK bir ilkedir; devletin üretim ve yatırımdaki rolünü tanımlar (Beş Yıllık Plan, KİT). Halkçılık ise TOPLUMSAL bir ilkedir; bireyler arası eşitliği ve sınıfsızlığı tanımlar (Medeni Kanun, kadın hakları). Farklı alanlara aittirler."
      },
      {
        "step": 7,
        "title": "Keşif: Halifeliğin Kaldırılması Hangi İlkeyle İlişkili?",
        "rule": "Halifeliğin kaldırılması, bir YÖNETİM BİÇİMİ değişikliği değil, DİN İLE DEVLETİN AYRILMASIDIR. Bu yüzden Cumhuriyetçilik değil, LAİKLİK ilkesiyle ilişkilidir.",
        "challenge": {
          "question": "Cumhuriyetin ilanı hangi ilkeyle, halifeliğin kaldırılması hangi ilkeyle ilişkilidir?",
          "answer": "Cumhuriyetin ilanı Cumhuriyetçilik, halifeliğin kaldırılması Laiklik ile ilişkilidir."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Laiklik: Din-Devlet Ayrımı",
        "rule": "LAİKLİK, din ve devlet işlerinin AYRILMASINI, din-vicdan özgürlüğünü ve AKIL-BİLİM esasını savunur. Halifeliğin kaldırılması, Tevhid-i Tedrisat, Medeni Kanun, tekke-zaviyelerin kapatılması ve 1928'de \"devletin dini İslam'dır\" ibaresinin anayasadan çıkarılması bu ilkeye dayanır.",
        "challenge": {
          "question": "Halifeliğin kaldırılması ve Tevhid-i Tedrisat hangi ilkeyle ilişkilidir?",
          "answer": "Laiklik."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "İnkılapçılık: Sürekli Yenilenme",
        "rule": "İNKILAPÇILIK (Devrimcilik), çağın gereklerine göre SÜREKLİ YENİLENMEYİ, atılan adımların KORUNMASINI ve GELİŞTİRİLMESİNİ ifade eder. Tek bir inkılaba değil, TÜM inkılapların sürekliliğine bağlıdır.",
        "challenge": {
          "question": "İnkılapçılık ilkesi tek bir inkılaba mı yoksa tüm inkılaplara mı bağlıdır?",
          "answer": "Tüm inkılaplara (sürekliliklerine)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Temel İlke vs Bütünleyici İlke",
        "rule": "6 ok (Cumhuriyetçilik...İnkılapçılık) TEMEL ilkelerdir ve 1937'de ANAYASAYA girmiştir. Millî egemenlik, millî bağımsızlık, \"Yurtta sulh cihanda sulh\", çağdaşlaşma gibi ilkeler ise BÜTÜNLEYİCİ ilkelerdir; temel ilkeleri DESTEKLER ama anayasadaki 6 ok'a dahil DEĞİLDİR.",
        "challenge": {
          "question": "Millî egemenlik hangi temel ilkeyi bütünler?",
          "answer": "Cumhuriyetçiliği."
        },
        "whyWrong": "\"Yurtta sulh cihanda sulh\" bir BÜTÜNLEYİCİ ilkedir (barışçılık); altı temel ilkeye (6 ok: Cumhuriyetçilik, Milliyetçilik, Halkçılık, Devletçilik, Laiklik, İnkılapçılık) DAHİL DEĞİLDİR. Bütünleyici ilkeler temel ilkeleri destekler ama anayasadaki 6 ok'un bir parçası değildir."
      },
      {
        "step": 11,
        "title": "Genel İnkılap-İlke Eşleştirme Testi",
        "rule": "Her inkılap BİR VEYA BİRDEN FAZLA ilkenin somut yansımasıdır; soru \"en çok/öncelikle hangisi\" derse BASKIN ilke seçilmelidir.",
        "challenge": {
          "question": "Altı ok hangi partinin simgesidir?",
          "answer": "Cumhuriyet Halk Partisi'nin (CHP)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-13-ataturk-donemi-ic-dis-politika",
    "topicTitle": "Atatürk Dönemi İç ve Dış Politika",
    "sections": [
      {
        "step": 1,
        "title": "Çok Partili Hayat Denemeleri",
        "rule": "Atatürk döneminde çok partili hayata iki kez geçilmeye çalışılmıştır: TERAKKİPERVER CUMHURİYET FIRKASI (1924, Kâzım Karabekir-Rauf Orbay), İLK muhalefet partisidir. SERBEST CUMHURİYET FIRKASI (1930, Fethi Okyar) ise İKİNCİ denemedir.",
        "challenge": {
          "question": "İlk muhalefet partisi hangisidir?",
          "answer": "Terakkiperver Cumhuriyet Fırkası (1924)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Şeyh Sait İsyanı ve Menemen Olayı",
        "rule": "ŞEYH SAİT İSYANI (1925), rejime ve laikliğe karşı İLK BÜYÜK ayaklanmadır (Doğu'da); bunun üzerine TAKRİR-İ SÜKÛN KANUNU çıkarılmıştır. MENEMEN OLAYI (1930) ise laiklik karşıtı bir başka ayaklanmadır; bu olayda Kubilay şehit edilmiştir.",
        "challenge": {
          "question": "Menemen Olayı'nda kim şehit edilmiştir?",
          "answer": "Kubilay."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Terakkiperver vs Serbest Cumhuriyet",
        "rule": "Terakkiperver Cumhuriyet Fırkası, Şeyh Sait İsyanı sonrası Takrir-i Sükûn Kanunu ile RESMEN KAPATILMIŞTIR. Serbest Cumhuriyet Fırkası ise rejim karşıtlarının toplanma zemini hâline gelince KENDİ KENDİNİ FESHETMİŞTİR.",
        "challenge": {
          "question": "Terakkiperver Cumhuriyet Fırkası hangi kanunla kapatılmıştır?",
          "answer": "Takrir-i Sükûn Kanunu."
        },
        "whyWrong": "Terakkiperver Cumhuriyet Fırkası, Takrir-i Sükûn Kanunu ile RESMEN KAPATILMIŞTIR. Serbest Cumhuriyet Fırkası ise rejim karşıtı unsurların toplanması üzerine KENDİ KARARIYLA FESHEDİLMİŞTİR. Sona eriş biçimleri farklıdır."
      },
      {
        "step": 4,
        "title": "Dış Politikanın Temel İlkesi ve Musul Sorunu",
        "rule": "Dönemin dış politika ilkesi \"YURTTA SULH, CİHANDA SULH\"tur (tam bağımsızlık, barışçılık, Misak-ı Millî). Lozan'dan kalan MUSUL SORUNU, İngiltere ile yapılan görüşmeler sonucu 1926'da Musul'un IRAK'A (İngiliz mandası) bırakılmasıyla sonuçlanmıştır.",
        "challenge": {
          "question": "Atatürk dönemi dış politikasının temel ilkesi nedir?",
          "answer": "\"Yurtta sulh, cihanda sulh\" (barışçılık, tam bağımsızlık)."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: Boğazlar Sorunu Nasıl Çözüldü?",
        "rule": "1936'da imzalanan MONTRÖ BOĞAZLAR SÖZLEŞMESİ ile Türkiye, Boğazlar üzerinde TAM EGEMENLİK ve denetim hakkı kazanmıştır; bu, dönemin en BÜYÜK DİPLOMATİK BAŞARILARINDAN biridir.",
        "challenge": {
          "question": "Boğazlar sorunu hangi sözleşmeyle, hangi yılda Türkiye lehine çözülmüştür?",
          "answer": "Montrö Boğazlar Sözleşmesi; 1936."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Montrö vs Lozan",
        "rule": "Lozan (1923) Boğazlar'da Türkiye'nin egemenliğini SINIRLAMIŞ, uluslararası bir denetim komisyonu kurmuştu. Montrö (1936) ise bu SINIRLAMAYI KALDIRARAK Türkiye'ye tam egemenlik kazandırmıştır. Montrö, Lozan'ı Türkiye lehine GÜNCELLEYEN bir belgedir.",
        "challenge": {
          "question": "Montrö Boğazlar Sözleşmesi hangi antlaşmadaki bir hükmü değiştirmiştir?",
          "answer": "Lozan Barış Antlaşması'ndaki (1923) Boğazlar hükmünü."
        },
        "whyWrong": "Montrö (1936), doğrudan Lozan'daki (1923) Boğazlar hükmünü DEĞİŞTİRMEK için imzalanmıştır. Lozan'ın getirdiği uluslararası denetim ve sınırlamayı kaldırarak Türkiye'ye tam egemenlik kazandırmıştır; bu yüzden birbirinden bağımsız değil, birbirine bağlı iki belgedir."
      },
      {
        "step": 7,
        "title": "Hatay Sorunu",
        "rule": "Hatay Sorunu FRANSA (Suriye mandası) ile yürütülmüştür. Hatay önce BAĞIMSIZ BİR DEVLET olmuş (1938), ardından 1939'da TÜRKİYE'YE KATILMIŞTIR.",
        "challenge": {
          "question": "Hatay Sorunu hangi devletle yürütülmüştür?",
          "answer": "Fransa (Suriye mandası) ile."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Hatay'ın Bağımsızlığı vs Türkiye'ye Katılması",
        "rule": "Hatay'ın BAĞIMSIZ DEVLET olması (1938) Atatürk HAYATTAYKEN gerçekleşmiştir. Ancak Hatay'ın TÜRKİYE'YE KATILMASI (1939), Atatürk'ün ÖLÜMÜNDEN SONRA gerçekleşmiştir. \"Atatürk döneminde katıldı\" ifadesi YANLIŞTIR.",
        "challenge": {
          "question": "Hatay hangi yılda bağımsız bir devlet olmuştur?",
          "answer": "1938."
        },
        "whyWrong": "1938'de gerçekleşen, Hatay'ın BAĞIMSIZ BİR DEVLET olmasıdır (Atatürk hayattayken). Hatay'ın Türkiye'ye fiilen KATILMASI ise 1939'da, Atatürk'ün ÖLÜMÜNDEN SONRA gerçekleşmiştir. Süreç Atatürk döneminde başlamış ama sonuçlanması ondan sonradır."
      },
      {
        "step": 9,
        "title": "Paktlar: Balkan Antantı ve Sadabat Paktı",
        "rule": "1932'de Milletler Cemiyeti'ne girilmiştir. BALKAN ANTANTI (1934, Türkiye-Yunanistan-Romanya-Yugoslavya) BATI sınırı güvenliğini; SADABAT PAKTI (1937, Türkiye-İran-Irak-Afganistan) ise DOĞU sınırı güvenliğini sağlamıştır.",
        "challenge": {
          "question": "Türkiye Milletler Cemiyeti'ne hangi yılda girmiştir?",
          "answer": "1932."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Balkan Antantı vs Sadabat Paktı",
        "rule": "Balkan Antantı (1934) TÜRKİYE'NİN BATISINDAKİ (Yunanistan, Romanya, Yugoslavya) güvenliği sağlar. Sadabat Paktı (1937) ise TÜRKİYE'NİN DOĞUSUNDAKİ (İran, Irak, Afganistan) güvenliği sağlar. Farklı yön, farklı üye devletler.",
        "challenge": {
          "question": "Balkan Antantı hangi yılda imzalanmıştır?",
          "answer": "1934."
        },
        "whyWrong": "Balkan Antantı (1934) Türkiye'nin BATISINDAKİ devletlerle (Yunanistan, Romanya, Yugoslavya); Sadabat Paktı (1937) ise Türkiye'nin DOĞUSUNDAKİ devletlerle (İran, Irak, Afganistan) imzalanmıştır. Coğrafi yön ve üye devletler tamamen farklıdır."
      },
      {
        "step": 11,
        "title": "Genel İç-Dış Politika Eşleştirme Testi",
        "rule": "Atatürk dönemi iç ve dış politikası KRONOLOJİK bir zincirdir; her isyan, her sorun ve her pakt FARKLI bir tarihe ve amaca aittir.",
        "challenge": {
          "question": "Hangi antlaşma Boğazlar'da Türkiye'ye tam egemenlik kazandırmıştır?",
          "answer": "Montrö Boğazlar Sözleşmesi (1936)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "tarih",
    "subjectLabel": "Tarih",
    "topicSlug": "TAR-14-cagdas-turk-dunya-tarihi",
    "topicTitle": "Çağdaş Türk ve Dünya Tarihi",
    "sections": [
      {
        "step": 1,
        "title": "II. Dünya Savaşı ve Bloklar",
        "rule": "II. DÜNYA SAVAŞI (1939-1945), MİHVER DEVLETLERİ (Almanya, İtalya, Japonya) ile MÜTTEFİKLER (İngiltere, Fransa, SSCB, ABD) arasında yaşanmıştır.",
        "challenge": {
          "question": "II. Dünya Savaşı hangi yıllar arasında yaşanmıştır?",
          "answer": "1939-1945."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Türkiye'nin Tarafsızlığı ve BM Kurucu Üyeliği",
        "rule": "Türkiye, İSMET İNÖNÜ döneminde savaşın büyük bölümünde TARAFSIZ kalmıştır. Savaşın sonuna doğru (ŞUBAT 1945) Almanya ve Japonya'ya SEMBOLİK olarak savaş ilan etmiş, ardından BİRLEŞMİŞ MİLLETLER'in KURUCU üyelerinden olmuştur (1945).",
        "challenge": {
          "question": "Türkiye Birleşmiş Milletler'e ne şekilde katılmıştır?",
          "answer": "Kurucu üye olarak (1945)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Tarafsızlık vs Sembolik Savaş İlanı",
        "rule": "Türkiye savaşın büyük bölümünde TARAFSIZ kalmış, FİİLEN SAVAŞA GİRMEMİŞTİR. Şubat 1945'teki ilan yalnızca SEMBOLİKTİR; amacı BM kurucu üyeliğidir, gerçek bir askeri çatışma yaşanmamıştır.",
        "challenge": {
          "question": "Türkiye II. Dünya Savaşı boyunca genel olarak hangi tutumu benimsemiştir?",
          "answer": "Büyük ölçüde tarafsız kalmış, fiilen savaşa girmemiştir."
        },
        "whyWrong": "Türkiye bu ilandan sonra da FİİLEN SAVAŞA GİRMEMİŞTİR; ilan tamamen SEMBOLİKTİR ve tek amacı Birleşmiş Milletler'e kurucu üye olabilmektir. Türkiye savaşın büyük bölümünde olduğu gibi bu dönemde de gerçek bir çatışmaya taraf olmamıştır."
      },
      {
        "step": 4,
        "title": "Soğuk Savaş ve Türkiye'nin Batı'ya Yaklaşması",
        "rule": "SOĞUK SAVAŞ, II. Dünya Savaşı sonrası ABD (BATI BLOKU) ile SSCB (DOĞU BLOKU) arasında, doğrudan SICAK ÇATIŞMAYA dönüşmeyen bir rekabet/gerginlik dönemidir. SSCB'nin Türkiye'den Boğazlarda üs ve doğu illerinde toprak talep etmesi, Türkiye'yi BATI BLOKU'na yaklaştırmıştır.",
        "challenge": {
          "question": "Soğuk Savaş nedir?",
          "answer": "II. Dünya Savaşı sonrası ABD ile SSCB blokları arasındaki, sıcak çatışmaya dönüşmeyen rekabet/gerginlik dönemidir."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Keşif: ABD Türkiye'ye Nasıl Destek Verdi?",
        "rule": "1947'de TRUMAN DOKTRİNİ ilan edilmiş, aynı yıl (1947-48) MARSHALL PLANI uygulamaya konmuştur. Bu iki girişimle ABD, Türkiye ve Yunanistan'a askerî-ekonomik yardım sağlamıştır.",
        "challenge": {
          "question": "Marshall Planı hangi yıllarda uygulanmıştır?",
          "answer": "1947-48."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Truman Doktrini vs Marshall Planı",
        "rule": "TRUMAN DOKTRİNİ, ASKERÎ-SİYASİ bir destek/doktrindir. MARSHALL PLANI ise EKONOMİK bir yardım planıdır. İkisi de aynı yıl (1947) ilan edilmiş olsa da NİTELİKLERİ farklıdır.",
        "challenge": {
          "question": "Truman Doktrini hangi nitelikte bir destektir?",
          "answer": "Askerî-siyasi."
        },
        "whyWrong": "Truman Doktrini ASKERÎ-SİYASİ bir destek ilkesidir; Marshall Planı ise EKONOMİK bir yardım programıdır. İkisi de 1947'de ABD tarafından Türkiye ve Yunanistan'a yönelik olarak devreye alınmış olsa da, nitelikleri (askerî-siyasi vs ekonomik) birbirinden farklıdır."
      },
      {
        "step": 7,
        "title": "Kore Savaşı ve NATO Üyeliği",
        "rule": "Türkiye'nin KORE SAVAŞI'na asker göndermesi (1950), NATO'ya ÜYELİĞİNİ (1952) KOLAYLAŞTIRMIŞTIR. Türkiye böylece Batı Bloku (ABD-NATO) içinde yer almıştır.",
        "challenge": {
          "question": "Türkiye NATO'ya hangi yılda üye olmuştur?",
          "answer": "1952."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "BM Kurucu Üyeliği vs NATO Üyeliği",
        "rule": "Türkiye BM'ye (1945) KURUCU üye olarak, II. Dünya Savaşı'nın sonunda katılmıştır. NATO'ya (1952) ise SONRADAN üye olmuştur; bu, Soğuk Savaş döneminde ve Kore Savaşı katkısıyla gerçekleşmiştir.",
        "challenge": {
          "question": "BM (1945, kurucu üye) vs NATO (1952, sonradan üye) — Türkiye'nin katılım biçimi hangi örgütte kurucu üye şeklindedir?",
          "answer": "BM'de."
        },
        "whyWrong": "Türkiye BM'YE (1945) KURUCU üye olarak katılmıştır; NATO'YA (1952) ise SONRADAN, Kore Savaşı katkısıyla üye olmuştur. İki örgüte katılım biçimi ve tarihi birbirinden tamamen farklıdır."
      },
      {
        "step": 9,
        "title": "Yumuşama, SSCB'nin Dağılması ve Küreselleşme",
        "rule": "YUMUŞAMA (Détente), blokların gerginliğinin azaldığı dönemdir. 1991'DE SSCB'NİN DAĞILMASI, Soğuk Savaş'ı sona erdirmiş ve Orta Asya'da BAĞIMSIZ TÜRK CUMHURİYETLERİ'nin (Azerbaycan, Kazakistan, Kırgızistan, Özbekistan, Türkmenistan) ortaya çıkmasına yol açmıştır. KÜRESELLEŞME ise ekonomik-kültürel bütünleşmeyi ifade eder.",
        "challenge": {
          "question": "Soğuk Savaş hangi olayla sona ermiştir?",
          "answer": "SSCB'nin dağılmasıyla (1991)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Genel Çağdaş Tarih Eşleştirme Testi",
        "rule": "Çağdaş Türk ve Dünya Tarihi, DÖNEM-OLAY-ÖRGÜT eşleştirmeleriyle sınanan KRONOLOJİK bir zincirdir; her örgüt ve olay FARKLI bir tarihe ve amaca aittir.",
        "challenge": {
          "question": "Türkiye'yi Batı Bloku'na yaklaştıran temel etken nedir?",
          "answer": "SSCB'nin Türkiye'den Boğazlarda üs ve doğu illerinde toprak talep etmesi."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-01-turkiyenin-cografi-konumu",
    "topicTitle": "Türkiye'nin Coğrafi Konumu",
    "sections": [
      {
        "step": 1,
        "title": "Matematik (Mutlak) Konum: Enlem ve Boylam",
        "rule": "Türkiye 36°-42° KUZEY enlemleri ile 26°-45° DOĞU boylamları arasında yer alır.",
        "challenge": {
          "question": "Türkiye hangi boylamlar arasında yer alır?",
          "answer": "26°-45° Doğu boylamları arasında."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Orta Kuşakta Olmak Ne Kazandırır?",
        "rule": "Orta kuşakta yer aldığı için Türkiye'de DÖRT MEVSİM yaşanır ve güneş ışınları hiçbir zaman tam dik açıyla gelmez.",
        "challenge": {
          "question": "Türkiye hangi kuşakta yer alır?",
          "answer": "Orta kuşakta."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Boylam Sonucu: Yerel Saat Farkı",
        "rule": "Boylamlar arasındaki her 1° fark 4 DAKİKA yerel saat farkı doğurur; DOĞUDAKİ yerler güneşi daha ÖNCE görür.",
        "challenge": {
          "question": "Doğudaki bir yer batıdaki bir yere göre güneşi nasıl görür?",
          "answer": "Daha önce görür."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Enlem Sonuçları vs Boylam Sonuçları",
        "rule": "ENLEM sonucu İKLİM/mevsimle, BOYLAM sonucu ise YEREL SAAT ile ilgilidir; bu iki sonuç birbirinin yerine KULLANILAMAZ.",
        "challenge": {
          "question": "İklim ve mevsim sonuçlarını hangi konum belirler?",
          "answer": "Enlem."
        },
        "whyWrong": "Doğrusu tam tersidir: ENLEM (kuzey-güney konum) iklim ve mevsim sonuçlarını, BOYLAM (doğu-batı konum) ise yerel saat farkını belirler. İki kavram sık yer değiştirilir."
      },
      {
        "step": 5,
        "title": "Özel (Göreceli) Konum: Üç Kıta, Üç Deniz",
        "rule": "Türkiye ASYA, AVRUPA ve AFRİKA kıtalarının kavşağında yer alır; kuzeyde Karadeniz, batıda Ege, güneyde Akdeniz olmak üzere ÜÇ TARAFI denizle çevrilidir.",
        "challenge": {
          "question": "Türkiye hangi üç kıtanın kavşağındadır?",
          "answer": "Asya, Avrupa ve Afrika."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Boğazlar Neden Bu Kadar Değerli?",
        "rule": "İSTANBUL ve ÇANAKKALE BOĞAZLARI, Karadeniz'i Akdeniz'e bağlayan TEK deniz yoludur; bu yüzden enerji ve ticaret taşımacılığında stratejik ÖNEME sahiptir.",
        "challenge": {
          "question": "Boğazlar hangi iki denizi birbirine bağlar?",
          "answer": "Karadeniz ile Akdeniz'i."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Sınırlar ve Komşular",
        "rule": "Türkiye'nin batıda Yunanistan-Bulgaristan; doğuda Gürcistan-Ermenistan-Azerbaycan(Nahçıvan)-İran; güneyde Irak-Suriye olmak üzere TOPLAM 8 kara komşusu vardır.",
        "challenge": {
          "question": "Türkiye'nin toplam kaç kara komşusu vardır?",
          "answer": "8."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Kara Komşusu vs Deniz Komşusu",
        "rule": "Bir ülke AYNI ANDA hem KARA komşusu hem DENİZ (kıyıdaş) komşusu olabilir; Yunanistan bunun en açık örneğidir.",
        "challenge": {
          "question": "İran, Türkiye'nin yalnızca hangi tür komşusudur?",
          "answer": "Yalnızca kara komşusu."
        },
        "whyWrong": "Yunanistan örneği bunun yanlış olduğunu gösterir: Trakya'da KARA sınırı, Ege'de ise KIYIDAŞLIK (deniz komşuluğu) vardır — aynı ülke iki komşuluk türünü birden taşıyabilir."
      },
      {
        "step": 9,
        "title": "Genel Konum ve Jeopolitik Değer Testi",
        "rule": "Türkiye'nin JEOPOLİTİK ÖNEMİ; matematik konumu, üç kıta-üç deniz konumu, boğazları ve komşu sayısının BİRLİKTE değerlendirilmesinden doğar.",
        "challenge": {
          "question": "Boğazlar Türkiye'ye ne tür bir değer katar?",
          "answer": "Jeopolitik/stratejik değer."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-02-jeolojik-olusum-ic-kuvvetler",
    "topicTitle": "Türkiye'nin Jeolojik Oluşumu ve İç Kuvvetler",
    "sections": [
      {
        "step": 1,
        "title": "İç Kuvvetlerin Dört Türü",
        "rule": "İÇ KUVVETLER'in kaynağı yerin içindeki magmadır ve genellikle YAPICIDIR: orojenez (dağ), epirojenez (kıta), volkanizma (volkanik arazi), deprem (ani kırılma).",
        "challenge": {
          "question": "İç kuvvetlerin genel etkisi nedir?",
          "answer": "Yapıcıdır; yer şekillerini oluşturur/yükseltir."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Türkiye Neden Bu Kadar Dağlık?",
        "rule": "Türkiye ALP-HİMALAYA KIVRIM KUŞAĞI'nda yer alan GENÇ bir arazidir; bu yüzden dağlık, yüksek, engebeli ve deprem riski yüksektir.",
        "challenge": {
          "question": "Türkiye hangi kıvrım kuşağında yer alır?",
          "answer": "Alp-Himalaya kıvrım kuşağında."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Volkanik Dağlar",
        "rule": "VOLKANİZMA, magmanın yüzeye çıkmasıyla oluşur; Türkiye'nin başlıca volkanik dağları AĞRI, NEMRUT, ERCİYES, SÜPHAN ve HASAN DAĞI'dır.",
        "challenge": {
          "question": "Volkanizma neyle oluşur?",
          "answer": "Magmanın yüzeye çıkmasıyla."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Volkanik Dağ vs Kıvrım Dağ",
        "rule": "VOLKANİK DAĞLAR (Ağrı, Erciyes) magmanın yüzeye çıkmasıyla; KIVRIM DAĞLARI (Toroslar, Kuzey Anadolu Dağları) tabakaların sıkışıp kıvrılmasıyla oluşur.",
        "challenge": {
          "question": "Ağrı Dağı hangi tür dağdır?",
          "answer": "Volkanik dağ."
        },
        "whyWrong": "Türkiye'deki dağların BÜYÜK ÇOĞUNLUĞU (Toroslar, Kuzey Anadolu Dağları) Alp-Himalaya orojenezi ile oluşmuş KIVRIM dağlarıdır; Ağrı, Erciyes gibi yalnızca belirli zirveler volkanik kökenlidir."
      },
      {
        "step": 5,
        "title": "Fay Hatları: KAF ve DAF",
        "rule": "Türkiye'nin başlıca fay hatları KUZEY ANADOLU FAYI (KAF, en aktif) ve DOĞU ANADOLU FAYI'dır (DAF); ülkenin büyük bölümü 1. ve 2. derece deprem bölgesidir.",
        "challenge": {
          "question": "Türkiye topraklarının büyük bölümü kaçıncı derece deprem bölgesidir?",
          "answer": "1. ve 2. derece deprem bölgesi."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: KAF Neden En Aktif Fay?",
        "rule": "KAF sürekli enerji biriktirip aniden boşalttığı için Türkiye'nin EN AKTİF ve en sık deprem üreten fay hattıdır.",
        "challenge": {
          "question": "KAF hangi bölgeden başlayarak doğuya uzanır?",
          "answer": "Marmara bölgesinden."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "İç Kuvvet vs Dış Kuvvet",
        "rule": "İÇ KUVVETLER yer şekillerini genellikle YÜKSELTİR/oluşturur (yapıcı); DIŞ KUVVETLER ise var olan yer şekillerini AŞINDIRIR (yıkıcı).",
        "challenge": {
          "question": "Dış kuvvetlerin genel etkisi nedir?",
          "answer": "Yıkıcıdır; yer şekillerini aşındırır."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Orojenez vs Epirojenez",
        "rule": "OROJENEZ dar bir alanda DAĞ oluştururken, EPİROJENEZ geniş bir KITA parçasının yükselmesi/alçalmasıdır.",
        "challenge": {
          "question": "Hangi iç kuvvet dağ oluşumuna yol açar?",
          "answer": "Orojenez."
        },
        "whyWrong": "OROJENEZ dar bir hat boyunca dağ oluşturur (Toroslar gibi); EPİROJENEZ ise çok daha geniş bir kara parçasının tümünün yükselmesi/alçalmasıdır ve deniz ilerlemesi/gerilemesine yol açar. Ölçekleri ve sonuçları farklıdır."
      },
      {
        "step": 9,
        "title": "Keşif: Epirojenez Haritada — Eski Bir Vadi Neden Deniz Altında?",
        "rule": "ANADOLU epirojenik olarak YÜKSELİRKEN bazı kıyı kesimleri epirojenik ÇÖKME ile deniz suları altında kalmıştır; İSTANBUL BOĞAZI ve HALİÇ, eski bir akarsu vadisinin epirojenik çökme sonucu sular altında kalmasıyla oluşmuş RIA KIYI TİPİNİN somut örneğidir.",
        "challenge": {
          "question": "Ria kıyı tipi nasıl oluşur?",
          "answer": "Eski bir akarsu vadisinin epirojenik çökme ile deniz suları altında kalmasıyla."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Genel Deprem Kuşağı Testi",
        "rule": "Türkiye'nin YÜKSEK DEPREM RİSKİ; Alp-Himalaya kuşağında yer alması, KAF/DAF fay hatları ve genç arazi yapısının BİRLİKTE sonucudur.",
        "challenge": {
          "question": "İç kuvvetlerin dördünü sırala.",
          "answer": "Orojenez, epirojenez, volkanizma, deprem."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-03-dis-kuvvetler-yer-sekilleri",
    "topicTitle": "Dış Kuvvetler ve Türkiye'nin Yer Şekilleri",
    "sections": [
      {
        "step": 1,
        "title": "Dış Kuvvetlerin Beş Türü",
        "rule": "DIŞ KUVVETLER'in kaynağı güneş enerjisi/atmosferdir ve genellikle YIKICIDIR: akarsu, rüzgâr, buzul, dalga, karstik süreçler (yer altı suyu).",
        "challenge": {
          "question": "Dış kuvvetlerin genel etkisi nedir?",
          "answer": "Yıkıcıdır; aşındırır ve biriktirir."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Türkiye'de En Etkili Dış Kuvvet Hangisi?",
        "rule": "AKARSULAR Türkiye'nin en etkili ve en yaygın dış kuvvetidir; VADİ, DELTA, birikinti ovası ve MENDERES oluştururlar.",
        "challenge": {
          "question": "Akarsuların oluşturduğu şekillerden ikisini say.",
          "answer": "Vadi ve delta (menderes, birikinti ovası da doğru)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Akarsu Şekilleri: Aşındırma ve Biriktirme",
        "rule": "AKARSU dağlık/eğimli yukarı çığırda AŞINDIRIR (dar-derin kanyon vadisi); düz, kıyıya yakın aşağı çığırda BİRİKTİRİR (delta ovası).",
        "challenge": {
          "question": "Köprülü Kanyon hangi sürecin sonucudur?",
          "answer": "Akarsu aşındırması."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Türkiye'nin Dağları",
        "rule": "Dağlar Türkiye'de KIYIYA PARALEL uzanır: Karadeniz kıyısı boyunca KUZEY ANADOLU DAĞLARI, Akdeniz kıyısı boyunca TOROS DAĞLARI; en yüksek nokta AĞRI DAĞI'dır (5137 m).",
        "challenge": {
          "question": "Toros Dağları hangi kıyı boyunca uzanır?",
          "answer": "Akdeniz kıyısı boyunca."
        },
        "whyWrong": null
      },
      {
        "step": 5,
        "title": "Delta Ovası vs İç Ova",
        "rule": "DELTA OVALARI (Çukurova, Bafra, Çarşamba) akarsuların denize döküldüğü KIYIDA; İÇ OVALAR (Konya) ise kıyıdan uzak KARADA oluşur.",
        "challenge": {
          "question": "Konya Ovası hangi tür ovadır?",
          "answer": "İç ova."
        },
        "whyWrong": "Konya Ovası bir İÇ OVADIR; kıyıdan uzakta, kara içinde yer alır. DELTA OVALARI (Çukurova, Bafra, Çarşamba) ise akarsuların denize döküldüğü kıyı kesiminde oluşur. Düzlük olmaları ikisini aynı tür yapmaz."
      },
      {
        "step": 6,
        "title": "Platolar ve Yükselti",
        "rule": "PLATOLAR, akarsularla yarılmış geniş düzlüklerdir (İç Anadolu, Doğu Anadolu'da yaygın); Türkiye'nin YÜKSELTİSİ BATIDAN DOĞUYA doğru ARTAR.",
        "challenge": {
          "question": "Platolar Türkiye'nin hangi bölgelerinde yaygındır?",
          "answer": "İç Anadolu ve Doğu Anadolu'da."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Keşif: Toroslar'da Neden Mağaralar Var?",
        "rule": "KALKER (kireçtaşı) alanlarında yer altı suyu kayacı ERİTİR; bu KARSTİK süreç MAĞARA, OBRUK, DOLİN ve POLYE oluşturur (özellikle Akdeniz-Toroslar).",
        "challenge": {
          "question": "Karstik süreç hangi bölgede en belirgindir?",
          "answer": "Akdeniz-Toroslar bölgesinde."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Rüzgâr Şekilleri: Kurak İç Kesimin İzi",
        "rule": "RÜZGÂR yalnızca KURAK, bitki örtüsü ZAYIF alanlarda etkilidir; aşındırma ve biriktirme (KUMUL) şekilleri oluşturur — İç Anadolu'nun en kurak kesimi (Konya-Karapınar) Türkiye'nin en bilinen örneğidir.",
        "challenge": {
          "question": "Karapınar hangi bölgede yer alır ve neden rüzgâr burada etkilidir?",
          "answer": "İç Anadolu'da; kurak iklim ve zayıf bitki örtüsü nedeniyle."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Keşif: Buzul Şekilleri Neden Yalnızca En Yüksek Zirvelerde?",
        "rule": "BUZUL yalnızca kar sınırının üzerindeki EN YÜKSEK zirvelerde (Kaçkar Dağları, 3932 m) etkilidir; erimesiyle SİRK GÖLÜ gibi buzul şekilleri bırakır.",
        "challenge": {
          "question": "Sirk gölü hangi kuvvetin sonucudur?",
          "answer": "Buzul (dış kuvvet)."
        },
        "whyWrong": null
      },
      {
        "step": 10,
        "title": "Erozyon: Nedenler ve Önlemler",
        "rule": "EROZYON (toprak aşınması) Türkiye'nin ciddi bir çevre sorunudur; NEDENLERİ eğim, aşırı otlatma, yanlış tarım ve bitki tahribidir; ÖNLEMLERİ ağaçlandırma, teraslama ve nöbetleşe ekimdir.",
        "challenge": {
          "question": "Erozyonu artıran insan kaynaklı bir neden söyle.",
          "answer": "Aşırı otlatma (yanlış tarım, bitki tahribi de doğru)."
        },
        "whyWrong": null
      },
      {
        "step": 11,
        "title": "Karstik Şekil vs Volkanik Şekil",
        "rule": "KARSTİK ŞEKİLLER (mağara, obruk) kalkerin yer altı suyuyla ERİMESİYLE (dış kuvvet) oluşurken, VOLKANİK ŞEKİLLER (Ağrı, Erciyes) magmanın yüzeye çıkmasıyla (iç kuvvet) oluşur.",
        "challenge": {
          "question": "Ağrı Dağı hangi kuvvetin sonucudur?",
          "answer": "İç kuvvet (volkanizma)."
        },
        "whyWrong": "Mağaralar (karstik şekil) yer altı SUYUNUN kalkeri eritmesiyle oluşan bir DIŞ KUVVET sonucudur. Volkanik dağlar ise MAGMANIN yüzeye çıkmasıyla oluşan bir İÇ KUVVET sonucudur. Kaynakları ve kategorileri tamamen farklıdır."
      },
      {
        "step": 12,
        "title": "Keşif: Aynı Yerde Hem İç Hem Dış Kuvvet — Peribacaları",
        "rule": "KAPADOKYA'da (Ürgüp-Göreme) PERİBACALARI, önce volkanik püskürmenin bıraktığı yumuşak TÜF tabakasının, sonra su/rüzgâr AŞINDIRMASIYLA farklı sertlikte oyulmasıyla oluşur — İÇ KUVVET (volkanizma) + DIŞ KUVVET (aşındırma) BİRLİKTE.",
        "challenge": {
          "question": "Peribacalarını oluşturan yumuşak kayaç türü nedir?",
          "answer": "Volkanik tüf."
        },
        "whyWrong": null
      },
      {
        "step": 13,
        "title": "Genel Yer Şekilleri Testi",
        "rule": "Türkiye'nin yer şekilleri BİRLİKTE okunur: kıyıya paralel dağlar (Kuzey Anadolu, Toroslar), kıyıda delta ovaları, içeride platolar, Toroslar'da karstik şekiller, Kapadokya'da iç+dış kuvvet sentezi.",
        "challenge": {
          "question": "Türkiye'nin en yüksek noktası nedir?",
          "answer": "Ağrı Dağı (5137 m)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-04-turkiyenin-su-varligi",
    "topicTitle": "Türkiye'nin Su Varlığı",
    "sections": [
      {
        "step": 1,
        "title": "Akarsu Havzaları",
        "rule": "Türkiye akarsuları döküldükleri denize göre havzalara ayrılır: KARADENİZ (Kızılırmak, Yeşilırmak, Sakarya), AKDENİZ (Seyhan, Ceyhan), EGE (Gediz, Büyük Menderes), MARMARA (Susurluk).",
        "challenge": {
          "question": "Kızılırmak hangi havzada yer alır?",
          "answer": "Karadeniz havzası."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Türkiye İçindeki En Uzun Akarsu Hangisi?",
        "rule": "KIZILIRMAK, Türkiye sınırları içinde doğup yine Türkiye içinden Karadeniz'e dökülen EN UZUN akarsudur (~1355 km).",
        "challenge": {
          "question": "Kızılırmak hangi denize dökülür?",
          "answer": "Karadeniz'e."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Fırat ve Dicle: Sınır Aşan Sular",
        "rule": "FIRAT ve DİCLE, Türkiye'de doğup ülke SINIRLARI DIŞINA (Basra Körfezi'ne) akan SINIR AŞAN sulardır.",
        "challenge": {
          "question": "Sınır aşan su ne demektir?",
          "answer": "Türkiye'de doğup başka ülkeye akan su."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Kızılırmak vs Fırat: 'En Uzun' Hangisi?",
        "rule": "KIZILIRMAK Türkiye SINIRLARI İÇİNDE en uzun akarsudur; FIRAT ise TOPLAM uzunlukta daha uzundur ama büyük bölümü sınır dışındadır.",
        "challenge": {
          "question": "Toplam uzunlukta hangi ırmak daha uzundur?",
          "answer": "Fırat."
        },
        "whyWrong": "Toplam uzunlukta Fırat daha uzun olsa da büyük bölümü Türkiye SINIRLARI DIŞINDADIR. 'Türkiye sınırları içinde doğup içinde dökülen en uzun akarsu' tanımına uyan KIZILIRMAK'tır; bu, KPSS'de sorulan standart tanımdır."
      },
      {
        "step": 5,
        "title": "Göllerin Oluşum Tipleri",
        "rule": "Göller oluşumuna göre beşe ayrılır: TEKTONİK (İznik, Beyşehir, Eğirdir), VOLKANİK (Nemrut, Meke), KARSTİK (Kestel, Salda), SET (Tortum, Sera), BARAJ/yapay (Atatürk, Keban).",
        "challenge": {
          "question": "Nemrut Gölü hangi tip göldür?",
          "answer": "Volkanik (kaldera) göl."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Göller Haritada: Beş Tip, Beş Gerçek Göl",
        "rule": "Her göl oluşum tipinin haritada sabit bir konumu vardır: İZNİK (tektonik), MEKE (volkanik/maar, Karapınar), SALDA (karstik), TORTUM (set), ATATÜRK BARAJI (yapay).",
        "challenge": {
          "question": "Atatürk Barajı hangi oluşum tipine girer?",
          "answer": "Yapay (baraj) göl."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Keşif: Van Gölü'nün Üç Özelliği",
        "rule": "VAN GÖLÜ Türkiye'nin EN BÜYÜK gölüdür (~3713 km²); SODALIDIR ve suyunu denize ulaştıramayan KAPALI HAVZADA yer alır.",
        "challenge": {
          "question": "Kapalı havza ne demektir?",
          "answer": "Suyunu denize ulaştıramayan havza."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Kıyı Tipleri: Enine ve Boyuna",
        "rule": "EGE kıyıları ENİNE'dir (dağlar kıyıya DİK, girintili-çıkıntılı, koy-körfez bol); AKDENİZ-KARADENİZ kıyıları BOYUNA'dır (dağlar kıyıya PARALEL, düz).",
        "challenge": {
          "question": "Akdeniz kıyıları hangi tiptir?",
          "answer": "Boyuna (düz) kıyı."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Tektonik Göl vs Volkanik Göl",
        "rule": "TEKTONİK GÖLLER (İznik, Beyşehir) yer kabuğunun ÇÖKMESİYLE; VOLKANİK GÖLLER (Nemrut, Meke) krater/kaldera ÇUKURUNDA oluşur.",
        "challenge": {
          "question": "Meke Gölü hangi tip göldür?",
          "answer": "Volkanik göl."
        },
        "whyWrong": "İZNİK bir TEKTONİK göldür; yer kabuğunun geniş bir alanda çökmesiyle oluşmuştur. NEMRUT ise bir VOLKANİK göldür; bir yanardağın krater/kaldera çukurunda oluşmuştur. Çukurlaşma kaynakları tamamen farklıdır."
      },
      {
        "step": 10,
        "title": "Genel Su Varlığı Testi",
        "rule": "Türkiye'nin su varlığı BİRLİKTE okunur: havza→döküldüğü deniz, göl oluşum tipi→örnek göl, dağın yönü→kıyı tipi.",
        "challenge": {
          "question": "Van Gölü kaç km²'dir?",
          "answer": "Yaklaşık 3713 km²."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-05-iklim-bitki-ortusu",
    "topicTitle": "Türkiye'de İklim ve Bitki Örtüsü",
    "sections": [
      {
        "step": 1,
        "title": "İklim Elemanları: Nem Kıyıdan İçeri Nasıl Azalır?",
        "rule": "Sıcaklık YÜKSELTİ ve ENLEM arttıkça azalır; yağış ise DENİZDEN uzaklaştıkça azalır.",
        "challenge": {
          "question": "Denizden uzaklaştıkça yağış nasıl değişir?",
          "answer": "Azalır."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Karadeniz Kıyısında Ne Yetişir?",
        "rule": "KARADENİZ İKLİMİ her mevsim yağışlıdır (kurak mevsim YOK); doğal bitki örtüsü ORMANDIR.",
        "challenge": {
          "question": "Karadeniz ikliminde kurak bir mevsim var mıdır?",
          "answer": "Hayır, her mevsim yağışlıdır."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Keşif: Akdeniz-Ege Kıyısında Ne Yetişir?",
        "rule": "AKDENİZ İKLİMİ yazın sıcak-kurak, kışın ılık-yağışlıdır; doğal bitki örtüsü MAKİ (+ kızılçam ormanları)dır.",
        "challenge": {
          "question": "Akdeniz iklimi hangi kıyılarda görülür?",
          "answer": "Akdeniz, Ege ve Güney Marmara kıyılarında."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Maki vs Bozkır",
        "rule": "MAKİ (Akdeniz, çalı, kışı ılık-yağışlı) ile BOZKIR (karasal, ot, kışı soğuk-karlı) FARKLI bitki örtüleridir.",
        "challenge": {
          "question": "Maki bir çalı mıdır, ot mudur?",
          "answer": "Çalıdır."
        },
        "whyWrong": "Maki AKDENİZ ikliminin (kışı ılık-yağışlı) çalısıdır; bozkır ise KARASAL iklimin (kışı soğuk-karlı) otudur. İkisi de kuraklığa dayanıklı olsa da farklı iklimlere, farklı bitki türlerine (çalı/ot) aittir."
      },
      {
        "step": 5,
        "title": "Karasal İklim: İç Kesimlerin Bozkırı",
        "rule": "KARASAL İKLİM yazın sıcak-kurak, kışın soğuk-karlıdır; İç Anadolu ve Doğu Anadolu'da görülür; doğal bitki örtüsü BOZKIRDIR (step).",
        "challenge": {
          "question": "Karasal iklim Türkiye'nin hangi bölgelerinde görülür?",
          "answer": "İç Anadolu ve Doğu Anadolu'da."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Marmara: Geçiş İklimi",
        "rule": "MARMARA İKLİMİ, Karadeniz, Akdeniz ve karasal iklimler ARASINDA bir GEÇİŞ özelliği gösterir.",
        "challenge": {
          "question": "Marmara iklimi hangi iklimler arasında geçiş gösterir?",
          "answer": "Karadeniz, Akdeniz ve karasal iklimler arasında."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Karadeniz vs Akdeniz: Yağış Ritmi",
        "rule": "KARADENİZ her mevsim yağışlıdır (yaz dahil); AKDENİZ ise yazın KURAKTIR, yağış kışa toplanır.",
        "challenge": {
          "question": "Hangi iklimde yaz ayları da yağışlıdır?",
          "answer": "Karadeniz iklimi."
        },
        "whyWrong": "Karadeniz ikliminde YAZ DA YAĞIŞLIDIR (kurak mevsim yok). Akdeniz ikliminde ise YAZ KURAKTIR, yağış kışa toplanır. Ayırt eden şey kıyı olmaları değil, yazın yağışlı mı kurak mı olduğudur."
      },
      {
        "step": 8,
        "title": "Türkiye İklimini Etkileyen Faktörler",
        "rule": "Türkiye iklimini MATEMATİK KONUM (orta kuşak), ÖZEL KONUM (üç tarafı deniz), YÜKSELTİ (doğuya artar) ve DAĞLARIN KIYIYA PARALEL UZANIŞI birlikte belirler.",
        "challenge": {
          "question": "Yükselti doğuya doğru nasıl değişir?",
          "answer": "Artar (bu yüzden doğuda sıcaklık daha düşüktür)."
        },
        "whyWrong": null
      },
      {
        "step": 9,
        "title": "Genel Harita ve Yağış Grafiği Testi",
        "rule": "İklim-bitki örtüsü eşleştirmesi bu konunun ÇEKİRDEĞİDİR: Karadeniz→orman, Akdeniz→maki, karasal→bozkır, Marmara→geçiş.",
        "challenge": {
          "question": "Hangi iklim tipi 'geçiş' özelliği gösterir?",
          "answer": "Marmara iklimi."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-06-turkiyede-nufus",
    "topicTitle": "Türkiye'de Nüfus",
    "sections": [
      {
        "step": 1,
        "title": "Nüfus Dağılışını Etkileyen Faktörler",
        "rule": "Nüfusun dağılışını DOĞAL faktörler (iklim, yer şekli, su, toprak) ve BEŞERÎ faktörler (sanayi, ticaret, ulaşım, turizm) birlikte belirler.",
        "challenge": {
          "question": "Beşerî faktörlerden ikisini say.",
          "answer": "Sanayi ve ticaret (ulaşım, turizm de doğru)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Marmara Neden En Yoğun Bölge?",
        "rule": "MARMARA, sanayi, ticaret ve ulaşımın en gelişmiş olduğu bölge olduğu için Türkiye'nin EN YOĞUN nüfuslu bölgesidir.",
        "challenge": {
          "question": "Marmara'nın yoğunluğu doğal mı, beşerî mi bir nedendir?",
          "answer": "Beşerî."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Seyrek Nüfuslu Bölgeler",
        "rule": "DOĞU ANADOLU'nun yüksek-engebeli kesimleri ve TUZ GÖLÜ çevresindeki kurak alanlar, olumsuz doğal koşullar nedeniyle SEYREK nüfusludur.",
        "challenge": {
          "question": "Tuz Gölü çevresi neden seyrek nüfusludur?",
          "answer": "Kurak olması nedeniyle."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Doğal Faktör vs Beşerî Faktör",
        "rule": "DOĞAL FAKTÖRLER (iklim, yer şekli, su, toprak) insan dışı koşullardır; BEŞERÎ FAKTÖRLER (sanayi, ticaret, ulaşım) insan faaliyetinin sonucudur — ikisi FARKLI kategoridir.",
        "challenge": {
          "question": "İklim hangi faktör grubuna girer?",
          "answer": "Doğal faktörler."
        },
        "whyWrong": "Nüfus dağılışını YALNIZCA doğal faktörler değil, BEŞERÎ faktörler de belirler. Örneğin Marmara'nın yoğunluğu iklimden çok sanayi ve ticaretten (beşerî) kaynaklanır; iklimi benzer başka bir bölge, ekonomik gelişmişliği düşükse çok daha seyrek nüfuslu olabilir."
      },
      {
        "step": 5,
        "title": "Nüfus Piramidi Yorumu",
        "rule": "GENİŞ TABANLI piramit yüksek doğum oranını ve fazla GENÇ nüfusu (gelişmekte olan); DARALAN TABAN ise düşen doğum oranını ve YAŞLANMAYI gösterir.",
        "challenge": {
          "question": "Geniş tabanlı piramit hangi tür ülkelerde görülür?",
          "answer": "Gelişmekte olan (genç nüfuslu) ülkelerde."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Gelişmişlik Sektörel Dağılımı Nasıl Değiştirir?",
        "rule": "Gelişmişlik arttıkça çalışan nüfusun TARIM payı AZALIR, HİZMET sektörü payı ARTAR.",
        "challenge": {
          "question": "Gelişmiş ülkelerde hangi sektörün payı yüksektir?",
          "answer": "Hizmet sektörü."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Nüfus Politikaları Dönemleri",
        "rule": "Nüfus politikası dönem dönem DEĞİŞMİŞTİR: ilk yıllarda ARTIRICI (savaş sonrası azlık), sonra DÜŞÜRÜCÜ (planlama), günümüzde yaşlanma kaygısıyla yeniden ARTIRICI yönelim.",
        "challenge": {
          "question": "Günümüzde nüfus politikası hangi yöne evrilmiştir?",
          "answer": "Yeniden artırıcı yöne (yaşlanma/azalma kaygısıyla)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Nüfus Artış Hızı vs Doğal Artış",
        "rule": "DOĞAL ARTIŞ yalnızca DOĞUM-ÖLÜM farkıdır; NÜFUS ARTIŞ HIZI ise doğal artışa GÖÇÜ de ekler.",
        "challenge": {
          "question": "Doğal artış neyi kapsamaz?",
          "answer": "Göçü kapsamaz."
        },
        "whyWrong": "DOĞAL ARTIŞ yalnızca doğum ve ölüm oranları arasındaki farktır. NÜFUS ARTIŞ HIZI ise bu doğal artışa GÖÇÜ (net göç) de ekler. Göç alan bir bölgede artış hızı doğal artıştan daha yüksek olabilir; bu yüzden ikisi aynı sayı değildir."
      },
      {
        "step": 9,
        "title": "Genel Nüfus Dağılışı Testi",
        "rule": "Türkiye'de nüfus dağılışı DOĞAL ve BEŞERÎ etkenlerin BİRLİKTE sonucudur; yaş yapısı ve politika ise bu dağılımın zaman içindeki değişimini tamamlar.",
        "challenge": {
          "question": "Nüfus sayımını hangi kurum yürütür?",
          "answer": "TÜİK (adrese dayalı nüfus kayıt sistemi - ADNKS)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-07-yerlesme-ve-goc",
    "topicTitle": "Türkiye'de Yerleşme ve Göç",
    "sections": [
      {
        "step": 1,
        "title": "Kır ve Kent Yerleşmesi",
        "rule": "KIR yerleşmeleri tarım-hayvancılıkla geçinen, nüfusu az yerleşmelerdir; KENT yerleşmeleri tarım DIŞI (sanayi-ticaret-hizmet) ekonomiye sahip, nüfusu fazla yerleşmelerdir.",
        "challenge": {
          "question": "Kır yerleşmesinin temel geçim kaynağı nedir?",
          "answer": "Tarım ve hayvancılık."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Su Kır Yerleşmesini Nasıl Şekillendirir?",
        "rule": "Suyun AZ olduğu düz alanlarda (İç Anadolu) yerleşme TOPLU; suyun BOL ve arazinin engebeli olduğu yerlerde (Karadeniz) yerleşme DAĞINIKTIR.",
        "challenge": {
          "question": "Karadeniz'de kır yerleşmesi neden dağınıktır?",
          "answer": "Su bol ve arazi engebeli olduğu için."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "İç Göçün Yönü",
        "rule": "İç göç genellikle KIRDAN KENTE ve DOĞUDAN BATIYA (az gelişmişten gelişmişe, sanayi bölgelerine) doğru gerçekleşir.",
        "challenge": {
          "question": "Göçün yönünü belirleyen temel etken nedir?",
          "answer": "Bölgeler arası gelişmişlik farkı (iş imkânı)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Toplu Yerleşme vs Dağınık Yerleşme",
        "rule": "TOPLU yerleşme SU AZ ve düz alanlarda; DAĞINIK yerleşme SU BOL ve engebeli alanlarda görülür — yön SIKÇA TERS kurulur.",
        "challenge": {
          "question": "Karadeniz'de yerleşme neden dağınıktır?",
          "answer": "Su bol ve arazi engebeli olduğu için."
        },
        "whyWrong": "Tam tersidir: su BOL olduğunda herkesin ayrı ayrı su kaynağına erişimi olur ve yerleşme DAĞINIK olur (Karadeniz). Su AZ olduğunda ise insanlar mecburen tek kaynağın çevresinde TOPLANIR (İç Anadolu). Yön sık ters kurulur."
      },
      {
        "step": 5,
        "title": "İç Göçün Nedenleri ve Sonuçları",
        "rule": "İç göçün NEDENLERİ iş, eğitim, sağlık, tarımda makineleşme ve toprak yetersizliğidir; SONUÇLARI kentte gecekondu-işsizlik, kırda nüfus azalmasıdır.",
        "challenge": {
          "question": "İç göçün kırsaldaki sonucu nedir?",
          "answer": "Nüfus azalması ve tarımsal iş gücü kaybı."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Mevsimlik Göç Neden Kalıcı Değil?",
        "rule": "MEVSİMLİK GÖÇ, tarım/inşaat/turizm için yapılan GEÇİCİ (DÖNÜŞLÜ) bir yer değiştirmedir; kalıcı göçten farklıdır.",
        "challenge": {
          "question": "Mevsimlik göç hangi işler için yapılır?",
          "answer": "Tarım, inşaat veya turizm için."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Dış Göç ve Beyin Göçü",
        "rule": "DIŞ GÖÇ ülkeler arası göçtür; Türkiye'den 1960'LARDA Avrupa'ya yoğun İŞÇİ GÖÇÜ yaşanmıştır. BEYİN GÖÇÜ ise nitelikli/eğitimli insanların yurt dışına gitmesidir (ülke için kayıp).",
        "challenge": {
          "question": "Beyin göçü neden ülke için bir kayıptır?",
          "answer": "Nitelikli/eğitimli işgücünü ülke dışına kaybettirdiği için."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Kentleşme vs Çarpık Kentleşme",
        "rule": "SAĞLIKLI kentleşme SANAYİLEŞMEYLE BİRLİKTE yürür; sanayileşme olmadan hızlı göç alan kentlerde ÇARPIK kentleşme (gecekondulaşma) ortaya çıkar.",
        "challenge": {
          "question": "Sağlıklı kentleşme neyle birlikte yürümelidir?",
          "answer": "Sanayileşmeyle."
        },
        "whyWrong": "Nüfus artışı tek başına sağlıklı gelişmeyi göstermez. SANAYİLEŞME olmadan hızlı göç alan kentlerde ÇARPIK KENTLEŞME (gecekondulaşma, işsizlik, altyapı sorunları) ortaya çıkar. Sağlıklı kentleşme, nüfus artışının sanayileşmeyle birlikte yürümesini gerektirir."
      },
      {
        "step": 9,
        "title": "Genel Yerleşme ve Göç Testi",
        "rule": "Yerleşme ve göç BİRLİKTE okunur: yerleşme tipi suya bağlıdır (toplu/dağınık), göç yönü ekonomik gelişmişliğe bağlıdır (doğu→batı, kır→kent).",
        "challenge": {
          "question": "İç göçün en önemli itici nedeni nedir?",
          "answer": "İş olanağı (ekonomik neden)."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-08-tarim-ve-hayvancilik",
    "topicTitle": "Türkiye'de Tarım ve Hayvancılık",
    "sections": [
      {
        "step": 1,
        "title": "Tarımı Etkileyen Faktörler",
        "rule": "Tarımı DOĞAL faktörler (iklim, toprak, su, eğim) ve BEŞERÎ faktörler (sulama, gübreleme, makineleşme, tohum ıslahı) birlikte etkiler; sulama/seracılık iklimin sınırlayıcı etkisini AŞABİLİR.",
        "challenge": {
          "question": "Beşerî faktörlerden ikisini say.",
          "answer": "Sulama ve makineleşme (gübre, tohum ıslahı da doğru)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Çay ve Fındık Aynı Kıyıda Neden Ayrışır?",
        "rule": "ÇAY en bol yağış isteyen üründür ve DOĞU KARADENİZ'de (Rize ve çevresi) yetişir; FINDIK ise Karadeniz kıyılarında (Giresun, Ordu çevresi) yaygındır.",
        "challenge": {
          "question": "Fındık üretimi hangi bölgede yoğunlaşmıştır?",
          "answer": "Karadeniz kıyılarında (Giresun, Ordu çevresi)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Akdeniz İklimi Ürünleri",
        "rule": "ZEYTİN, İNCİR, ÜZÜM ve TURUNÇGİLLER Akdeniz ikliminin ürünleridir; EGE ve AKDENİZ kıyılarında yetişirler.",
        "challenge": {
          "question": "Turunçgiller nerede yetişir?",
          "answer": "Ege ve Akdeniz kıyılarında."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Muz vs Turunçgiller",
        "rule": "MUZ, kışı EN ILIK olan yerleri ister ve yalnızca ANAMUR çevresinde yetişir; TURUNÇGİLLER ise daha GENİŞ bir Akdeniz kıyı şeridinde yetişebilir.",
        "challenge": {
          "question": "Turunçgiller ile muzdan hangisi daha geniş alanda yetişir?",
          "answer": "Turunçgiller."
        },
        "whyWrong": "MUZ, turunçgillerden DAHA SICAK bir kış ister; bu yüzden yalnızca Akdeniz'in en sıcak kıyı kesiminde (Anamur çevresi) yetişir. TURUNÇGİLLER ise daha soğuğa dayanıklı olduğu için tüm Akdeniz kıyısında yetişebilir. Sıcaklık eşiği farklıdır."
      },
      {
        "step": 5,
        "title": "Pamuk vs Buğday",
        "rule": "PAMUK yüksek sıcaklık ve SULAMA ister; Çukurova, GAP ve Ege'de yetişir. BUĞDAY ise fazla su istemez, KARASAL iklime uyar; İç Anadolu ağırlıklı geniş alanlarda yetişir.",
        "challenge": {
          "question": "Pamuğun yetişmesi için gerekli temel koşullar nelerdir?",
          "answer": "Yüksek sıcaklık ve sulama."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Sulama İklimin Sınırını Nasıl Aşar?",
        "rule": "SULAMA PROJELERİ (GAP gibi) doğal su eksikliğini giderir; bu sayede pamuk gibi ürünler DOĞAL İKLİMİ DIŞINDA da yetiştirilebilir.",
        "challenge": {
          "question": "Sulama olmadan pamuk hangi tür bölgede yetişemez?",
          "answer": "Kurak, susuz bölgelerde."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Hayvancılık Türleri",
        "rule": "BÜYÜKBAŞ (sığır) bol otlak isteyen Karadeniz ve Doğu Anadolu'da; KÜÇÜKBAŞ (koyun-keçi) bozkır alanları olan İç ve Doğu Anadolu'da; KÜMES hayvancılığı tüketim merkezlerine yakın Marmara ve Ege'de yaygındır.",
        "challenge": {
          "question": "Kümes hayvancılığı neden Marmara ve Ege'de gelişmiştir?",
          "answer": "Tüketim merkezlerine (büyük şehirlere) yakın olması nedeniyle."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Büyükbaş vs Küçükbaş Hayvancılık",
        "rule": "BÜYÜKBAŞ hayvancılık bol OTLAK/yem (nemli-yeşil alan) isterken, KÜÇÜKBAŞ hayvancılık BOZKIR (kurak-otsu alan) gerektirir.",
        "challenge": {
          "question": "Büyükbaş hayvancılık hangi tür alanı gerektirir?",
          "answer": "Bol otlak/yem (nemli-yeşil alan)."
        },
        "whyWrong": "BÜYÜKBAŞ hayvancılık (sığır) bol ve nemli OTLAK gerektirdiği için Karadeniz ve Doğu Anadolu'nun yeşil meralarında yapılır. KÜÇÜKBAŞ hayvancılık (koyun-keçi) ise kurak BOZKIR alanlarına dayanabildiği için İç ve Doğu Anadolu'da yaygındır. Bitki örtüsü ihtiyaçları farklıdır."
      },
      {
        "step": 9,
        "title": "Genel Ürün-Bölge Testi",
        "rule": "Ürün-bölge eşleştirmesi ekonomik coğrafyanın EN KLASİK soru tipidir: her ürünün iklim isteği (sıcaklık/yağış) bölgesini belirler.",
        "challenge": {
          "question": "Türkiye'nin ürün çeşitliliğinin temel nedeni nedir?",
          "answer": "İklim çeşitliliği."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-09-madenler-enerji",
    "topicTitle": "Türkiye'de Madenler ve Enerji Kaynakları",
    "sections": [
      {
        "step": 1,
        "title": "Bor Madeni",
        "rule": "Türkiye BOR rezervleri bakımından dünyada çok zengindir; başlıca BALIKESİR (Bigadiç), ESKİŞEHİR ve KÜTAHYA çevresinden çıkarılır.",
        "challenge": {
          "question": "Bor madeninin en bilinen çıkarım ilçesi neresidir?",
          "answer": "Bigadiç (Balıkesir)."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Krom Nerede Yoğunlaşır?",
        "rule": "KROM madeninin Türkiye'deki en önemli çıkarım alanı ELAZIĞ'dır (Guleman/Alacakaya); ayrıca Eskişehir ve Sivas'ta da bulunur.",
        "challenge": {
          "question": "Krom hangi diğer illerde de bulunur?",
          "answer": "Eskişehir ve Sivas'ta."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Demir, Bakır ve Taş Kömürü",
        "rule": "DEMİR en çok Doğu Anadolu'da (Sivas-Divriği); BAKIR Karadeniz'de (Artvin-Murgul, Kastamonu-Küre); TAŞ KÖMÜRÜ ise yalnızca ZONGULDAK havzasında önemli miktarda bulunur.",
        "challenge": {
          "question": "Demir madeni en çok hangi bölgeden çıkarılır?",
          "answer": "Doğu Anadolu'dan (Sivas-Divriği)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Taş Kömürü vs Linyit",
        "rule": "TAŞ KÖMÜRÜ yalnızca ZONGULDAK'ta önemli miktarda bulunur ve demir-çelik sanayisinde kullanılır; LİNYİT ise ÇOK SAYIDA alanda bulunur ve TERMİK SANTRALLERDE yakılır.",
        "challenge": {
          "question": "Taş kömürü hangi sanayide kullanılır?",
          "answer": "Demir-çelik sanayisinde."
        },
        "whyWrong": "TAŞ KÖMÜRÜ yalnızca ZONGULDAK'ta önemli miktarda bulunan, yüksek kalorili ve demir-çelik sanayisinde kullanılan bir kömür türüdür. LİNYİT ise Afşin-Elbistan, Soma gibi ÇOK SAYIDA alanda bulunan, düşük kalorili ve TERMİK SANTRALLERDE kullanılan farklı bir kömür türüdür."
      },
      {
        "step": 5,
        "title": "Enerji Kaynakları: Fosil ve Yenilenebilir",
        "rule": "FOSİL (yenilenemeyen) kaynaklar kömür, petrol ve doğal gazdır (Türkiye petrol-doğal gazda dışa bağımlı); YENİLENEBİLİR kaynaklar hidroelektrik, jeotermal (Ege), rüzgâr ve güneştir (Güneydoğu-İç Anadolu).",
        "challenge": {
          "question": "Türkiye hangi enerji kaynaklarında dışa bağımlıdır?",
          "answer": "Petrol ve doğal gazda."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Türkiye Neden Yenilenebilire Yönelir?",
        "rule": "Türkiye'nin yeterli PETROL ve DOĞAL GAZ rezervi olmadığı için bu kaynaklarda DIŞA BAĞIMLIDIR; bu durum YENİLENEBİLİR kaynaklara yönelimi önemli kılar.",
        "challenge": {
          "question": "Türkiye'nin dışa bağımlı olduğu iki fosil kaynak nedir?",
          "answer": "Petrol ve doğal gaz."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Santraller",
        "rule": "TERMİK santraller LİNYİT havzalarına yakın; HİDROELEKTRİK (HES) santraller akarsu BARAJLARINDA (Fırat'ta Atatürk, Keban); JEOTERMAL santraller Denizli ve Aydın (EGE) gibi illerde kurulur.",
        "challenge": {
          "question": "Jeotermal santraller Türkiye'de en çok hangi bölgede yoğunlaşır?",
          "answer": "Ege (Denizli, Aydın çevresi)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Termik Santral vs HES",
        "rule": "TERMİK santraller KÖMÜR/LİNYİT/doğal gaz yakarak; HES (Hidroelektrik) ise AKARSU'nun akış enerjisiyle elektrik üretir — kaynakları tamamen farklıdır.",
        "challenge": {
          "question": "Atatürk ve Keban santralleri hangi akarsu üzerindedir?",
          "answer": "Fırat üzerinde."
        },
        "whyWrong": "TERMİK santraller KÖMÜR, LİNYİT ya da doğal gaz gibi yanıcı fosil kaynakları YAKARAK elektrik üretir. HES ise akarsuyun baraj üzerinden düşürülen suyunun mekanik enerjisiyle çalışır; hiçbir yanma süreci yoktur. İkisi tamamen farklı enerji kaynağı kategorisindedir."
      },
      {
        "step": 9,
        "title": "Genel Maden ve Enerji Testi",
        "rule": "Maden-yer eşleştirmesi (bor-Balıkesir, krom-Elazığ, taş kömürü-Zonguldak) ve enerji kaynağı-konum ilişkisi (HES-Fırat, jeotermal-Ege) KPSS'nin en klasik ezber-eşleştirme sorularıdır.",
        "challenge": {
          "question": "Türkiye'nin dünyada çok zengin olduğu maden hangisidir?",
          "answer": "Bor."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-10-turkiyede-sanayi",
    "topicTitle": "Türkiye'de Sanayi",
    "sections": [
      {
        "step": 1,
        "title": "Sanayiyi Etkileyen Faktörler",
        "rule": "Sanayinin kuruluş yerini HAM MADDE, enerji, sermaye, iş gücü, PAZAR, ulaşım ve devlet teşvikleri belirler; ağır sanayi/gıda ham maddeye, tüketim sanayisi pazara yakın kurulur.",
        "challenge": {
          "question": "Tüketim sanayisi neden pazara yakın kurulur?",
          "answer": "Ürünün hızlı ve ekonomik biçimde tüketiciye ulaşması için."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Demir-Çelik Neden Karabük-Ereğli'de?",
        "rule": "Türkiye'nin İLK demir-çelik sanayisi KARABÜK'te (1937, devletçilik dönemi) kurulmuştur; EREĞLİ ise Zonguldak'ın TAŞ KÖMÜRÜNE yakınlığı sayesinde demir-çelik merkezi olmuştur.",
        "challenge": {
          "question": "Ereğli demir-çelik sanayisi hangi kaynağa yakınlığından güç alır?",
          "answer": "Zonguldak taş kömürüne yakınlığından."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Tekstil ve Otomotiv Merkezleri",
        "rule": "TEKSTİL sanayisi İstanbul, Bursa, Denizli, Gaziantep ve Adana'da; OTOMOTİV sanayisi ise Bursa, Kocaeli ve Sakarya'da (Marmara) yoğunlaşmıştır.",
        "challenge": {
          "question": "Tekstil sanayisinin merkezlerinden ikisini say.",
          "answer": "İstanbul ve Bursa (Denizli, Gaziantep, Adana da doğru)."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Ham Maddeye Yakın vs Pazara Yakın Sanayi",
        "rule": "AĞIR SANAYİ (demir-çelik) ve GIDA sanayisi HAM MADDEYE yakın kurulur; TÜKETİM sanayisi (tekstil, otomotiv gibi ürünlerin bir kısmı) ise PAZARA yakın kurulur.",
        "challenge": {
          "question": "Ağır sanayi genellikle neye yakın kurulur?",
          "answer": "Ham maddeye (ve enerjiye)."
        },
        "whyWrong": "Sanayi kuruluş yeri tek bir mantığa bağlı değildir. AĞIR SANAYİ (demir-çelik) ve GIDA sanayisi HAM MADDEYE yakın kurulurken, tüketime yönelik sanayiler PAZARA (büyük şehirlere, tüketim merkezlerine) yakın kurulur. İki farklı kuruluş mantığı vardır."
      },
      {
        "step": 5,
        "title": "Sanayinin Gelişimi",
        "rule": "Sanayi ilk yıllarda DEVLETÇİLİK ilkesiyle (1934 Birinci Beş Yıllık Sanayi Planı, KİT'ler, Karabük demir-çelik) gelişmiş; sonraki dönemde ÖZEL SEKTÖR ve teşviklerle büyümüştür.",
        "challenge": {
          "question": "Devletçilik döneminde kurulan KİT'lere örnek ver.",
          "answer": "Sümerbank veya Etibank."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Marmara Neden En Gelişmiş Sanayi Bölgesi?",
        "rule": "MARMARA Bölgesi, sermaye, iş gücü, ulaşım ve pazar avantajlarını BİR ARADA taşıdığı için Türkiye'nin EN GELİŞMİŞ sanayi bölgesidir.",
        "challenge": {
          "question": "Marmara'yı sanayi bölgesi olarak güçlü kılan dört avantajdan ikisini say.",
          "answer": "Sermaye ve pazar (iş gücü, ulaşım da doğru)."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Petrokimya ve Gıda Sanayisi",
        "rule": "PETROKİMYA/rafineri tesisleri İzmit, İzmir ve Kırıkkale'de yoğunlaşır; GIDA sanayisi ise ham maddesi (tarım) her bölgede bulunduğu için TÜM BÖLGELERE yayılmıştır.",
        "challenge": {
          "question": "Gıda sanayisi neden hemen her bölgeye yayılmıştır?",
          "answer": "Ham maddesi (tarım ürünleri) her bölgede üretildiği için."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Sanayi Kolu vs Sanayi Bölgesi",
        "rule": "SANAYİ KOLU bir ÜRÜN TÜRÜNÜ (tekstil, demir-çelik, otomotiv); SANAYİ BÖLGESİ ise bir COĞRAFİ ALANI (Marmara, Ege, Akdeniz) ifade eder — bu iki kavram FARKLI düzeydedir.",
        "challenge": {
          "question": "Ege bir sanayi kolu mudur, sanayi bölgesi mi?",
          "answer": "Sanayi bölgesi."
        },
        "whyWrong": "MARMARA bir SANAYİ BÖLGESİDİR (coğrafi bir alan); TEKSTİL, OTOMOTİV, DEMİR-ÇELİK gibi kavramlar ise SANAYİ KOLUDUR (ürün türü). Marmara bölgesinde hem tekstil hem otomotiv hem de petrokimya kolu bir arada bulunur; bölge ile kol farklı sınıflandırma düzeyleridir."
      },
      {
        "step": 9,
        "title": "Genel Sanayi Kolu-Merkez Testi",
        "rule": "Sanayi kolu-merkez eşleştirmesi (tekstil→Marmara, demir-çelik→Karabük/Ereğli, otomotiv→Bursa/Kocaeli, petrokimya→İzmit/Kırıkkale) KPSS'nin düzenli sorduğu klasik eşleştirmedir.",
        "challenge": {
          "question": "Türkiye'nin en gelişmiş sanayi bölgesi hangisidir?",
          "answer": "Marmara Bölgesi."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-11-ulasim-ticaret-turizm",
    "topicTitle": "Türkiye'de Ulaşım, Ticaret ve Turizm",
    "sections": [
      {
        "step": 1,
        "title": "Ulaşım Türleri",
        "rule": "KARA yolu en yaygın ve ESNEK; DEMİR yolu ağır yükte ucuz ama esnek değil; DENİZ yolu en UCUZ ve dış ticarette önemli; HAVA yolu en HIZLI ama en pahalıdır.",
        "challenge": {
          "question": "Türkiye'de en yaygın ulaşım türü hangisidir?",
          "answer": "Kara yolu."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Engebe Ulaşımı Nasıl Etkiler?",
        "rule": "Türkiye'nin ENGEBELİ-DAĞLIK yapısı kara ve demir yolu maliyetini ARTIRIR; tünel ve viyadük gibi pahalı yapılar gerektirir.",
        "challenge": {
          "question": "Ulaşımı etkileyen en önemli doğal faktör nedir?",
          "answer": "Yer şekilleri (engebe)."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Deniz ve Kış Turizmi",
        "rule": "DENİZ turizmi yazın Akdeniz-Ege kıyılarında; KIŞ turizmi ise Uludağ, Palandöken ve Erciyes gibi yüksek dağlarda yapılır.",
        "challenge": {
          "question": "Deniz turizmi hangi kıyılarda yoğunlaşır?",
          "answer": "Akdeniz ve Ege kıyılarında."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Kara Yolu vs Deniz Yolu",
        "rule": "KARA yolu en YAYGIN ve ESNEK ulaşım türüdür (her noktaya ulaşır); DENİZ yolu ise en UCUZ türdür ama LİMAN/kıyı gerektirdiği için esnek değildir.",
        "challenge": {
          "question": "Deniz yolunun kurulabilmesi için ne gereklidir?",
          "answer": "Liman/kıyı."
        },
        "whyWrong": "Kara yolu en YAYGIN ve ESNEK türdür ama en UCUZ tür DENİZ YOLUDUR. Deniz yolu özellikle dış ticarette maliyet avantajı sağlar; ancak liman ve kıyıya bağımlı olduğu için kara yolu kadar esnek değildir. 'Yaygın' ile 'ucuz' farklı özelliklerdir."
      },
      {
        "step": 5,
        "title": "Kültür Turizmi",
        "rule": "KÜLTÜR (tarihî-kültürel) turizmi Kapadokya, Efes, Pamukkale ve İstanbul gibi antik kent ve tarihî doku zengini yerlerde yoğunlaşır.",
        "challenge": {
          "question": "İstanbul hangi turizm türü için önemlidir?",
          "answer": "Kültür (tarihî-kültürel) turizmi."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Dış Ticaret Açığı Neden Oluşur?",
        "rule": "Türkiye'nin YÜKSEK petrol-doğal gaz İTHALATI, İHRACATTAN fazla olduğu için DIŞ TİCARET AÇIĞI oluşur; enerji bu açığın en etkili kalemidir.",
        "challenge": {
          "question": "Dış ticaret açığı ne demektir?",
          "answer": "İthalatın ihracattan fazla olması."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "İhracat vs İthalat Kalemleri",
        "rule": "Türkiye'nin başlıca İHRACAT (satış) kalemleri tekstil, otomotiv, gıda ve tarım ürünleridir; İTHALAT (alış) kalemleri ise petrol, doğal gaz, makine ve ileri teknoloji ürünleridir.",
        "challenge": {
          "question": "Türkiye'nin başlıca ithalat kalemlerine örnek ver.",
          "answer": "Petrol, doğal gaz (makine, teknoloji de doğru)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Doğal Turizm Değeri vs Kültürel Turizm Değeri",
        "rule": "DOĞAL turizm değerleri (deniz-güneş-kum, termal kaynaklar) doğa kaynaklıdır; KÜLTÜREL turizm değerleri (antik kentler, Kapadokya, İstanbul) tarihî mirasa dayanır — ikisi FARKLI kategoridir.",
        "challenge": {
          "question": "Kapadokya hangi kategoriye girer?",
          "answer": "Kültürel (tarihî-kültürel) turizm değeri."
        },
        "whyWrong": "Turizm değerleri tek kategoride değildir. DOĞAL değerler (Akdeniz-Ege kıyısı, termal kaynaklar) doğa kaynaklıyken, KÜLTÜREL değerler (Kapadokya, Efes, Pamukkale'nin travertenleri dışındaki tarihî dokusu, İstanbul) tarihî-kültürel mirasa dayanır. İkisi ayrı turizm türü kategorisidir."
      },
      {
        "step": 9,
        "title": "Genel Turizm Değeri-Yer Testi",
        "rule": "Turizm değeri-yer eşleştirmesi (deniz→Akdeniz/Ege, kültür→Kapadokya/Efes, kış→Uludağ/Palandöken) KPSS'nin düzenli sorduğu klasik eşleştirmedir.",
        "challenge": {
          "question": "Türkiye turizminin en önemli sorunu nedir?",
          "answer": "Yaz-deniz turizmi ağırlıklı olması nedeniyle mevsimlik yoğunlaşma."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-12-cografi-bolgeler",
    "topicTitle": "Türkiye'nin Coğrafi Bölgeleri",
    "sections": [
      {
        "step": 1,
        "title": "Bölge Sistemi: 1941 Coğrafya Kongresi",
        "rule": "Türkiye 1941 Coğrafya Kongresi'nde YEDİ coğrafi bölgeye ayrılmıştır; BÖLGE (geniş) ile BÖLÜM (bölge içi alt birim) farklı düzeydir ve bölge sınırları İL sınırlarıyla tam ÖRTÜŞMEZ.",
        "challenge": {
          "question": "Bölge ile bölüm arasındaki fark nedir?",
          "answer": "Bölge geniş bir birimdir; bölüm bölge içindeki alt birimdir."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Karadeniz ve Marmara Nasıl Ayrışır?",
        "rule": "KARADENİZ Bölgesi her mevsim yağışlı ve ormanlıktır (çay-fındık); MARMARA Bölgesi ise en gelişmiş SANAYİ ve en yoğun NÜFUSA sahip bölgedir.",
        "challenge": {
          "question": "En yoğun nüfusa ve en gelişmiş sanayiye sahip bölge hangisidir?",
          "answer": "Marmara Bölgesi."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Ege ve Akdeniz Bölgeleri",
        "rule": "EGE Bölgesi zeytin-incir-üzüm-tütünle ve GİRİNTİLİ ÇIKINTILI kıyısıyla; AKDENİZ Bölgesi turunçgil-muz-pamukla, Toroslar ve Çukurova ile öne çıkar.",
        "challenge": {
          "question": "Çukurova hangi bölgede yer alır?",
          "answer": "Akdeniz Bölgesi."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Ege vs Akdeniz",
        "rule": "EGE ve AKDENİZ aynı iklime (Akdeniz iklimi) sahip olsa da FARKLI bölgelerdir; Ege'nin kıyısı GİRİNTİLİ, Akdeniz'in kıyısı DÜZDÜR — dağların kıyıyla açısı bu farkı yaratır.",
        "challenge": {
          "question": "Ege ve Akdeniz hangi ortak iklime sahiptir?",
          "answer": "Akdeniz iklimi."
        },
        "whyWrong": "Ege ve Akdeniz Bölgeleri her ikisi de AKDENİZ İKLİMİNE sahiptir ancak FARKLI coğrafi bölgelerdir. Ege'de dağlar kıyıya DİK uzandığı için kıyı GİRİNTİLİ ÇIKINTILIDIR (koy-körfez bol); Akdeniz'de dağlar (Toroslar) kıyıya PARALEL uzandığı için kıyı DÜZDÜR. İklim benzerliği bölge sınırını belirlemez."
      },
      {
        "step": 5,
        "title": "İç Anadolu Bölgesi",
        "rule": "İÇ ANADOLU Bölgesi karasal iklimlidir, bozkır (step) örtülüdür, BUĞDAY (tahıl) ambarıdır ve Türkiye'nin EN AZ yağış alan bölgesidir.",
        "challenge": {
          "question": "İç Anadolu Bölgesi hangi tarım ürünü ve bitki örtüsüyle öne çıkar?",
          "answer": "Buğday (tahıl) ve bozkır (step)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Doğu Anadolu ile Güneydoğu Anadolu Nasıl Ayrışır?",
        "rule": "DOĞU ANADOLU en YÜKSEK, en SOĞUK ve yüzölçümü en BÜYÜK bölgedir; GÜNEYDOĞU ANADOLU ise yüzölçümü en KÜÇÜK bölge olup en SICAK yazlara ve GAP projesine sahiptir.",
        "challenge": {
          "question": "Ortalama yükseltisi en fazla olan bölge hangisidir?",
          "answer": "Doğu Anadolu Bölgesi."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Bölgesel Üstünlükler (\"En\"ler)",
        "rule": "Bölgesel üstünlükler haritada SABİTTİR: en çok yağış Karadeniz, en az yağış İç Anadolu, en yoğun nüfus/sanayi Marmara, en büyük alan Doğu Anadolu, en küçük alan Güneydoğu Anadolu'dur.",
        "challenge": {
          "question": "En çok ve en az yağış alan bölgeler hangileridir?",
          "answer": "En çok: Karadeniz; en az: İç Anadolu."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "En Büyük Alan vs En Küçük Alan",
        "rule": "Yüzölçümü EN BÜYÜK bölge DOĞU ANADOLU'dur (aynı zamanda en yüksek); yüzölçümü EN KÜÇÜK bölge ise GÜNEYDOĞU ANADOLU'dur (aynı zamanda en sıcak yazlara sahiptir).",
        "challenge": {
          "question": "Yüzölçümü en büyük coğrafi bölge hangisidir?",
          "answer": "Doğu Anadolu Bölgesi."
        },
        "whyWrong": "Bir bölgenin önemli bir projeye (GAP) sahip olması yüzölçümüyle ilgili değildir. Yüzölçümü EN BÜYÜK bölge DOĞU ANADOLU'dur; GÜNEYDOĞU ANADOLU ise yüzölçümü EN KÜÇÜK bölgedir. İsim benzerliği ('Anadolu', 'doğu') bu ikisinin sık karıştırılmasına yol açar."
      },
      {
        "step": 9,
        "title": "Genel Yedi Bölge Testi",
        "rule": "Bölgesel sentez sorusu tüm coğrafya konularının (iklim, tarım, nüfus, maden, yer şekli) BİLEŞKESİDİR; her bölge kendine özgü bir 'en' ve ayırt edici özellik taşır.",
        "challenge": {
          "question": "Türkiye kaç coğrafi bölgeye ayrılmıştır?",
          "answer": "7."
        },
        "whyWrong": null
      }
    ]
  },
  {
    "subjectSlug": "cografya",
    "subjectLabel": "Coğrafya",
    "topicSlug": "COG-13-dogal-afetler-cevre",
    "topicTitle": "Türkiye'de Doğal Afetler ve Çevre Sorunları",
    "sections": [
      {
        "step": 1,
        "title": "Deprem: En Yıkıcı Afet",
        "rule": "DEPREM Türkiye'nin en yıkıcı doğal afetidir; ülke Alp-Himalaya deprem kuşağında, başlıca KUZEY ANADOLU (KAF) ve DOĞU ANADOLU (DAF) fay hatları üzerindedir; afet yönetiminden AFAD sorumludur.",
        "challenge": {
          "question": "Depreme karşı temel önlemlerden biri nedir?",
          "answer": "Yapı denetimi/deprem yönetmeliğine uygun inşaat."
        },
        "whyWrong": null
      },
      {
        "step": 2,
        "title": "Keşif: Heyelan Neden Karadeniz'de Yoğunlaşır?",
        "rule": "HEYELAN, eğim + bol yağış + killi (uygun) zeminin BİR ARADA bulunduğu yerlerde oluşur; bu üç koşul Karadeniz'de bulunduğu için heyelan en çok bu bölgede görülür.",
        "challenge": {
          "question": "Heyelan en çok hangi bölgede görülür?",
          "answer": "Karadeniz Bölgesi."
        },
        "whyWrong": null
      },
      {
        "step": 3,
        "title": "Çığ ve Sel/Taşkın",
        "rule": "ÇIĞ, karla kaplı DİK yamaçlarda (özellikle Doğu Anadolu) oluşur; SEL/TAŞKIN ise aşırı yağış ve akarsu taşmasıyla düz/vadi tabanı yerleşimlerinde görülür.",
        "challenge": {
          "question": "Sel/taşkının temel nedeni nedir?",
          "answer": "Aşırı yağış ve akarsuların taşması."
        },
        "whyWrong": null
      },
      {
        "step": 4,
        "title": "Heyelan vs Çığ",
        "rule": "HEYELAN toprak/kaya kütlesinin eğim+YAĞIŞ+zemin koşuluyla (Karadeniz) kaymasıdır; ÇIĞ ise KAR kütlesinin dik yamaçta (Doğu Anadolu) kaymasıdır — ikisi FARKLI afet ve FARKLI bölgeye aittir.",
        "challenge": {
          "question": "Çığın oluşması için hangi malzeme gereklidir?",
          "answer": "Kar örtüsü."
        },
        "whyWrong": "Heyelan ve çığ ikisi de bir KÜTLE HAREKETİ olsa da farklı afetlerdir. HEYELAN toprak/kaya kütlesinin eğim+bol yağış+killi zemin koşuluyla (en çok Karadeniz) kaymasıdır. ÇIĞ ise KAR kütlesinin dik yamaçta (en çok Doğu Anadolu) kaymasıdır. Malzemeleri ve bölgeleri farklıdır."
      },
      {
        "step": 5,
        "title": "Çevre Sorunları",
        "rule": "Başlıca çevre sorunları HAVA kirliliği (fosil yakıt, sanayi, trafik), SU kirliliği (atık), TOPRAK kirliliği (yanlış tarım), KÜRESEL ISINMA (sera gazları) ve ORMANSIZLAŞMADIR (yangın, kaçak kesim).",
        "challenge": {
          "question": "Erozyona karşı alınan bir önlem nedir?",
          "answer": "Ağaçlandırma (geri dönüşüm, arıtma, koruma alanı da doğru)."
        },
        "whyWrong": null
      },
      {
        "step": 6,
        "title": "Keşif: Küresel Isınma Nasıl Bir Zincir Etkisi Yaratır?",
        "rule": "SERA GAZLARININ atmosferde birikmesi KÜRESEL ISINMAYA yol açar; bu da KURAKLIK ve DÜZENSİZ YAĞIŞ gibi iklimsel sonuçlar doğurur.",
        "challenge": {
          "question": "Küresel ısınmanın temel nedeni nedir?",
          "answer": "Sera gazları."
        },
        "whyWrong": null
      },
      {
        "step": 7,
        "title": "Afet-Bölge Eşleştirmesi",
        "rule": "Afet-bölge eşleştirmesi SABİTTİR: DEPREM fay hatları boyunca, HEYELAN en çok Karadeniz'de, ÇIĞ en çok Doğu Anadolu'da görülür; yönetimden AFAD sorumludur.",
        "challenge": {
          "question": "Deprem hangi hatlar boyunca yoğunlaşır?",
          "answer": "Fay hatları boyunca (KAF-DAF)."
        },
        "whyWrong": null
      },
      {
        "step": 8,
        "title": "Doğal Afet vs Çevre Sorunu",
        "rule": "DOĞAL AFETLER (deprem, çığ, heyelan) insan etkisi olmadan da DOĞA kaynaklı oluşabilirken; ÇEVRE SORUNLARI (hava kirliliği, küresel ısınma) İNSAN faaliyetiyle ortaya çıkar veya artar — ikisi FARKLI kategoridir.",
        "challenge": {
          "question": "Çığ doğal afet midir, çevre sorunu mudur?",
          "answer": "Doğal afettir."
        },
        "whyWrong": "DEPREM bir DOĞAL AFETTİR; insan faaliyeti olmasa da yer kabuğu hareketleriyle oluşur. HAVA KİRLİLİĞİ ise bir ÇEVRE SORUNUDUR; fosil yakıt, sanayi ve trafik gibi İNSAN faaliyetleriyle ortaya çıkar ve artar. Kaynakları temelden farklıdır."
      },
      {
        "step": 9,
        "title": "Genel Afet-Çevre Testi",
        "rule": "Afet-bölge eşleştirmesi (deprem-fay hattı, heyelan-Karadeniz, çığ-Doğu Anadolu) ile doğal afet/çevre sorunu ayrımı BİRLİKTE değerlendirilir.",
        "challenge": {
          "question": "Deprem doğal afet midir, çevre sorunu mudur?",
          "answer": "Doğal afettir."
        },
        "whyWrong": null
      }
    ]
  }
];
