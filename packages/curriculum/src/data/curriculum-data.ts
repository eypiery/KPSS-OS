/**
 * @fileoverview Canonical curriculum identity — typed projection.
 * AUTO-GENERATED from docs/master-program/KPSS_OS_topics_v1_0.json. DO NOT EDIT MANUALLY.
 * Run: npm run curriculum:generate
 */

import type { CanonicalSubject, CanonicalTopic } from "../types.js";

export const CURRICULUM_SOURCE = "docs/master-program/KPSS_OS_topics_v1_0.json";
export const CURRICULUM_VERSION = "1.0";

export const CANONICAL_SUBJECTS: readonly CanonicalSubject[] = [
  {
    "key": "turkce",
    "name": "Türkçe",
    "category": "gy",
    "examQuestionCount": 30,
    "color": "blue",
    "sortOrder": 1
  },
  {
    "key": "matematik",
    "name": "Matematik",
    "category": "gy",
    "examQuestionCount": 30,
    "color": "violet",
    "sortOrder": 2
  },
  {
    "key": "tarih",
    "name": "Tarih",
    "category": "gk",
    "examQuestionCount": 27,
    "color": "amber",
    "sortOrder": 3
  },
  {
    "key": "cografya",
    "name": "Coğrafya",
    "category": "gk",
    "examQuestionCount": 18,
    "color": "emerald",
    "sortOrder": 4
  },
  {
    "key": "vatandaslik",
    "name": "Vatandaşlık",
    "category": "gk",
    "examQuestionCount": 9,
    "color": "rose",
    "sortOrder": 5
  },
  {
    "key": "guncel",
    "name": "Güncel Bilgiler",
    "category": "gk",
    "examQuestionCount": 6,
    "color": "cyan",
    "sortOrder": 6
  }
];

export const CANONICAL_TOPICS: readonly CanonicalTopic[] = [
  {
    "subjectKey": "turkce",
    "key": "sozcukte-anlam",
    "name": "Sözcükte Anlam",
    "sortOrder": 1
  },
  {
    "subjectKey": "turkce",
    "key": "soz-obeklerinde-anlam",
    "name": "Söz Öbeklerinde Anlam (Deyim - Atasözü)",
    "sortOrder": 2
  },
  {
    "subjectKey": "turkce",
    "key": "cumlede-anlam",
    "name": "Cümlede Anlam",
    "sortOrder": 3
  },
  {
    "subjectKey": "turkce",
    "key": "paragraf",
    "name": "Paragraf (Anlam ve Yapı)",
    "sortOrder": 4
  },
  {
    "subjectKey": "turkce",
    "key": "anlatim-bicimleri",
    "name": "Anlatım Biçimleri ve Düşünceyi Geliştirme Yolları",
    "sortOrder": 5
  },
  {
    "subjectKey": "turkce",
    "key": "ses-bilgisi",
    "name": "Ses Bilgisi",
    "sortOrder": 6
  },
  {
    "subjectKey": "turkce",
    "key": "yazim-kurallari",
    "name": "Yazım Kuralları",
    "sortOrder": 7
  },
  {
    "subjectKey": "turkce",
    "key": "noktalama-isaretleri",
    "name": "Noktalama İşaretleri",
    "sortOrder": 8
  },
  {
    "subjectKey": "turkce",
    "key": "sozcukte-yapi",
    "name": "Sözcükte Yapı (Kök - Ek)",
    "sortOrder": 9
  },
  {
    "subjectKey": "turkce",
    "key": "sozcuk-turleri",
    "name": "Sözcük Türleri",
    "sortOrder": 10
  },
  {
    "subjectKey": "turkce",
    "key": "fiiller",
    "name": "Fiiller (Kip - Kişi - Çatı - Ek Fiil)",
    "sortOrder": 11
  },
  {
    "subjectKey": "turkce",
    "key": "fiilimsiler",
    "name": "Fiilimsiler",
    "sortOrder": 12
  },
  {
    "subjectKey": "turkce",
    "key": "cumlenin-ogeleri",
    "name": "Cümlenin Ögeleri",
    "sortOrder": 13
  },
  {
    "subjectKey": "turkce",
    "key": "cumle-turleri",
    "name": "Cümle Türleri",
    "sortOrder": 14
  },
  {
    "subjectKey": "turkce",
    "key": "anlatim-bozukluklari",
    "name": "Anlatım Bozuklukları",
    "sortOrder": 15
  },
  {
    "subjectKey": "matematik",
    "key": "temel-kavramlar",
    "name": "Temel Kavramlar",
    "sortOrder": 1
  },
  {
    "subjectKey": "matematik",
    "key": "sayi-basamaklari",
    "name": "Sayı Basamakları ve Çözümleme",
    "sortOrder": 2
  },
  {
    "subjectKey": "matematik",
    "key": "bolme-bolunebilme",
    "name": "Bölme ve Bölünebilme Kuralları",
    "sortOrder": 3
  },
  {
    "subjectKey": "matematik",
    "key": "asal-carpanlar-faktoriyel",
    "name": "Asal Çarpanlar ve Faktöriyel",
    "sortOrder": 4
  },
  {
    "subjectKey": "matematik",
    "key": "ebob-ekok",
    "name": "EBOB - EKOK",
    "sortOrder": 5
  },
  {
    "subjectKey": "matematik",
    "key": "rasyonel-sayilar",
    "name": "Rasyonel Sayılar ve Ondalık Sayılar",
    "sortOrder": 6
  },
  {
    "subjectKey": "matematik",
    "key": "basit-esitsizlikler",
    "name": "Basit Eşitsizlikler",
    "sortOrder": 7
  },
  {
    "subjectKey": "matematik",
    "key": "mutlak-deger",
    "name": "Mutlak Değer",
    "sortOrder": 8
  },
  {
    "subjectKey": "matematik",
    "key": "uslu-sayilar",
    "name": "Üslü Sayılar",
    "sortOrder": 9
  },
  {
    "subjectKey": "matematik",
    "key": "koklu-sayilar",
    "name": "Köklü Sayılar",
    "sortOrder": 10
  },
  {
    "subjectKey": "matematik",
    "key": "carpanlara-ayirma",
    "name": "Çarpanlara Ayırma ve Özdeşlikler",
    "sortOrder": 11
  },
  {
    "subjectKey": "matematik",
    "key": "oran-oranti",
    "name": "Oran - Orantı",
    "sortOrder": 12
  },
  {
    "subjectKey": "matematik",
    "key": "denklem-cozme",
    "name": "Birinci Dereceden Denklemler",
    "sortOrder": 13
  },
  {
    "subjectKey": "matematik",
    "key": "sayi-problemleri",
    "name": "Sayı Problemleri",
    "sortOrder": 14
  },
  {
    "subjectKey": "matematik",
    "key": "kesir-problemleri",
    "name": "Kesir Problemleri",
    "sortOrder": 15
  },
  {
    "subjectKey": "matematik",
    "key": "yas-problemleri",
    "name": "Yaş Problemleri",
    "sortOrder": 16
  },
  {
    "subjectKey": "matematik",
    "key": "isci-havuz-problemleri",
    "name": "İşçi - Havuz Problemleri",
    "sortOrder": 17
  },
  {
    "subjectKey": "matematik",
    "key": "hareket-problemleri",
    "name": "Hareket Problemleri",
    "sortOrder": 18
  },
  {
    "subjectKey": "matematik",
    "key": "yuzde-problemleri",
    "name": "Yüzde Problemleri",
    "sortOrder": 19
  },
  {
    "subjectKey": "matematik",
    "key": "kar-zarar-problemleri",
    "name": "Kâr - Zarar Problemleri",
    "sortOrder": 20
  },
  {
    "subjectKey": "matematik",
    "key": "faiz-problemleri",
    "name": "Faiz Problemleri",
    "sortOrder": 21
  },
  {
    "subjectKey": "matematik",
    "key": "karisim-problemleri",
    "name": "Karışım Problemleri",
    "sortOrder": 22
  },
  {
    "subjectKey": "matematik",
    "key": "grafik-tablo-problemleri",
    "name": "Grafik ve Tablo Problemleri",
    "sortOrder": 23
  },
  {
    "subjectKey": "matematik",
    "key": "kumeler",
    "name": "Kümeler",
    "sortOrder": 24
  },
  {
    "subjectKey": "matematik",
    "key": "fonksiyonlar",
    "name": "Fonksiyonlar",
    "sortOrder": 25
  },
  {
    "subjectKey": "matematik",
    "key": "islem-modulo",
    "name": "İşlem ve Modüler Aritmetik",
    "sortOrder": 26
  },
  {
    "subjectKey": "matematik",
    "key": "permutasyon-kombinasyon",
    "name": "Permütasyon - Kombinasyon",
    "sortOrder": 27
  },
  {
    "subjectKey": "matematik",
    "key": "olasilik",
    "name": "Olasılık",
    "sortOrder": 28
  },
  {
    "subjectKey": "matematik",
    "key": "sayisal-mantik",
    "name": "Sayısal Mantık ve Örüntü",
    "sortOrder": 29
  },
  {
    "subjectKey": "matematik",
    "key": "acilar",
    "name": "Açılar (Doğruda ve Üçgende)",
    "sortOrder": 30
  },
  {
    "subjectKey": "matematik",
    "key": "ucgenler",
    "name": "Üçgenler",
    "sortOrder": 31
  },
  {
    "subjectKey": "matematik",
    "key": "dortgenler-cokgenler",
    "name": "Dörtgenler ve Çokgenler",
    "sortOrder": 32
  },
  {
    "subjectKey": "matematik",
    "key": "cember-daire",
    "name": "Çember ve Daire",
    "sortOrder": 33
  },
  {
    "subjectKey": "matematik",
    "key": "analitik-geometri",
    "name": "Analitik Geometri",
    "sortOrder": 34
  },
  {
    "subjectKey": "matematik",
    "key": "kati-cisimler",
    "name": "Katı Cisimler",
    "sortOrder": 35
  },
  {
    "subjectKey": "tarih",
    "key": "islamiyet-oncesi-turk-tarihi",
    "name": "İslamiyet Öncesi Türk Tarihi",
    "sortOrder": 1
  },
  {
    "subjectKey": "tarih",
    "key": "ilk-turk-devletlerinde-kultur",
    "name": "İlk Türk Devletlerinde Kültür ve Medeniyet",
    "sortOrder": 2
  },
  {
    "subjectKey": "tarih",
    "key": "islam-tarihi",
    "name": "İslam Tarihi ve Uygarlığı",
    "sortOrder": 3
  },
  {
    "subjectKey": "tarih",
    "key": "ilk-turk-islam-devletleri",
    "name": "İlk Türk-İslam Devletleri",
    "sortOrder": 4
  },
  {
    "subjectKey": "tarih",
    "key": "turkiye-selcuklu-beylikler",
    "name": "Türkiye Selçukluları ve Beylikler",
    "sortOrder": 5
  },
  {
    "subjectKey": "tarih",
    "key": "osmanli-kurulus",
    "name": "Osmanlı Kuruluş Dönemi",
    "sortOrder": 6
  },
  {
    "subjectKey": "tarih",
    "key": "osmanli-yukselme",
    "name": "Osmanlı Yükselme Dönemi",
    "sortOrder": 7
  },
  {
    "subjectKey": "tarih",
    "key": "osmanli-duraklama",
    "name": "Osmanlı Duraklama Dönemi",
    "sortOrder": 8
  },
  {
    "subjectKey": "tarih",
    "key": "osmanli-gerileme",
    "name": "Osmanlı Gerileme Dönemi",
    "sortOrder": 9
  },
  {
    "subjectKey": "tarih",
    "key": "osmanli-dagilma",
    "name": "Osmanlı Dağılma Dönemi",
    "sortOrder": 10
  },
  {
    "subjectKey": "tarih",
    "key": "osmanli-kultur-medeniyet",
    "name": "Osmanlı Kültür ve Medeniyeti",
    "sortOrder": 11
  },
  {
    "subjectKey": "tarih",
    "key": "birinci-dunya-savasi",
    "name": "I. Dünya Savaşı ve Osmanlı",
    "sortOrder": 12
  },
  {
    "subjectKey": "tarih",
    "key": "kurtulus-savasi-hazirlik",
    "name": "Kurtuluş Savaşı Hazırlık Dönemi",
    "sortOrder": 13
  },
  {
    "subjectKey": "tarih",
    "key": "birinci-tbmm",
    "name": "I. TBMM Dönemi",
    "sortOrder": 14
  },
  {
    "subjectKey": "tarih",
    "key": "kurtulus-savasi-cepheler",
    "name": "Kurtuluş Savaşı Cepheleri",
    "sortOrder": 15
  },
  {
    "subjectKey": "tarih",
    "key": "mudanya-lozan",
    "name": "Mudanya Ateşkesi ve Lozan Antlaşması",
    "sortOrder": 16
  },
  {
    "subjectKey": "tarih",
    "key": "inkilaplar",
    "name": "Atatürk Dönemi İnkılapları",
    "sortOrder": 17
  },
  {
    "subjectKey": "tarih",
    "key": "ataturk-ilkeleri",
    "name": "Atatürk İlkeleri",
    "sortOrder": 18
  },
  {
    "subjectKey": "tarih",
    "key": "ataturk-donemi-ic-politika",
    "name": "Atatürk Dönemi İç Politika",
    "sortOrder": 19
  },
  {
    "subjectKey": "tarih",
    "key": "ataturk-donemi-dis-politika",
    "name": "Atatürk Dönemi Dış Politika",
    "sortOrder": 20
  },
  {
    "subjectKey": "tarih",
    "key": "cagdas-turk-dunya-tarihi",
    "name": "Çağdaş Türk ve Dünya Tarihi",
    "sortOrder": 21
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyenin-cografi-konumu",
    "name": "Türkiye'nin Coğrafi Konumu",
    "sortOrder": 1
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyenin-yer-sekilleri",
    "name": "Türkiye'nin Yer Şekilleri (Jeomorfoloji)",
    "sortOrder": 2
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyenin-iklimi",
    "name": "Türkiye'nin İklimi",
    "sortOrder": 3
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyenin-bitki-ortusu",
    "name": "Türkiye'nin Bitki Örtüsü",
    "sortOrder": 4
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyenin-su-kaynaklari",
    "name": "Türkiye'nin Su Kaynakları",
    "sortOrder": 5
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-topraklar",
    "name": "Türkiye'de Topraklar",
    "sortOrder": 6
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-nufus",
    "name": "Türkiye'de Nüfus",
    "sortOrder": 7
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-yerlesme-goc",
    "name": "Türkiye'de Yerleşme ve Göç",
    "sortOrder": 8
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-tarim",
    "name": "Türkiye'de Tarım",
    "sortOrder": 9
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-hayvancilik",
    "name": "Türkiye'de Hayvancılık",
    "sortOrder": 10
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-madenler-enerji",
    "name": "Türkiye'de Madenler ve Enerji Kaynakları",
    "sortOrder": 11
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-sanayi",
    "name": "Türkiye'de Sanayi",
    "sortOrder": 12
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-ulasim",
    "name": "Türkiye'de Ulaşım",
    "sortOrder": 13
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-ticaret",
    "name": "Türkiye'de Ticaret",
    "sortOrder": 14
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyede-turizm",
    "name": "Türkiye'de Turizm",
    "sortOrder": 15
  },
  {
    "subjectKey": "cografya",
    "key": "turkiyenin-cografi-bolgeleri",
    "name": "Türkiye'nin Coğrafi Bölgeleri",
    "sortOrder": 16
  },
  {
    "subjectKey": "vatandaslik",
    "key": "hukukun-temel-kavramlari",
    "name": "Hukukun Temel Kavramları",
    "sortOrder": 1
  },
  {
    "subjectKey": "vatandaslik",
    "key": "devlet-ve-hukumet-sistemleri",
    "name": "Devlet Biçimleri ve Hükümet Sistemleri",
    "sortOrder": 2
  },
  {
    "subjectKey": "vatandaslik",
    "key": "anayasa-hukuku-giris",
    "name": "Anayasa Hukukuna Giriş",
    "sortOrder": 3
  },
  {
    "subjectKey": "vatandaslik",
    "key": "turk-anayasa-tarihi",
    "name": "Türk Anayasa Tarihi",
    "sortOrder": 4
  },
  {
    "subjectKey": "vatandaslik",
    "key": "temel-ilkeler",
    "name": "1982 Anayasası Temel İlkeleri",
    "sortOrder": 5
  },
  {
    "subjectKey": "vatandaslik",
    "key": "temel-haklar-odevler",
    "name": "Temel Hak ve Ödevler",
    "sortOrder": 6
  },
  {
    "subjectKey": "vatandaslik",
    "key": "yasama",
    "name": "Yasama (TBMM)",
    "sortOrder": 7
  },
  {
    "subjectKey": "vatandaslik",
    "key": "yurutme",
    "name": "Yürütme (Cumhurbaşkanlığı Sistemi)",
    "sortOrder": 8
  },
  {
    "subjectKey": "vatandaslik",
    "key": "yargi",
    "name": "Yargı",
    "sortOrder": 9
  },
  {
    "subjectKey": "vatandaslik",
    "key": "idare-hukuku",
    "name": "İdare Hukuku ve İdari Teşkilat",
    "sortOrder": 10
  },
  {
    "subjectKey": "vatandaslik",
    "key": "guncel-anayasa-degisiklikleri",
    "name": "Güncel Anayasa Değişiklikleri",
    "sortOrder": 11
  },
  {
    "subjectKey": "guncel",
    "key": "ulusal-guncel-olaylar",
    "name": "Ulusal Güncel Olaylar (Türkiye Gündemi)",
    "sortOrder": 1
  },
  {
    "subjectKey": "guncel",
    "key": "uluslararasi-guncel-olaylar",
    "name": "Uluslararası Güncel Olaylar",
    "sortOrder": 2
  },
  {
    "subjectKey": "guncel",
    "key": "kurum-ve-kuruluslar",
    "name": "Kurum ve Kuruluşlar (Örgütler, Başkentler, Para)",
    "sortOrder": 3
  },
  {
    "subjectKey": "guncel",
    "key": "bilim-teknoloji-uzay",
    "name": "Bilim, Teknoloji ve Uzay",
    "sortOrder": 4
  },
  {
    "subjectKey": "guncel",
    "key": "kultur-sanat-spor",
    "name": "Kültür, Sanat ve Spor",
    "sortOrder": 5
  },
  {
    "subjectKey": "guncel",
    "key": "onemli-gunler-mevzuat",
    "name": "Önemli Gün/Yıllar ve Mevzuat Değişiklikleri",
    "sortOrder": 6
  }
];
