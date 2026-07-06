# KPSS OS — Konu Listesi (topics) v1.0

| Alan | Bilgi |
|---|---|
| **Amaç** | `topics` tablosuna seed'lenecek tam konu listesi (ders→konu hiyerarşisi) |
| **Kaynak** | Architecture Final v1.0 (Böl. 3.1 / 10.3) + ÖSYM/MEB KPSS Önlisans 2026 GY-GK müfredatı |
| **Makine dosyası** | `KPSS_OS_topics_v1_0.json` (seed'e doğrudan girecek `subjects` + `topics`) |
| **Kapsam** | YALNIZCA konu listesi. 82 gün planı, `tasks`, seed **üretilmedi**. |
| **Toplam** | **104 konu** / 6 ders |
| **Durum** | ✅ **KİLİTLENDİ (v1.0 final)** — 4 granülerlik kararı onaylandı; liste bundan sonra değişmeyecek |

---

## 1. ÖSYM 2026 Uyum Notları

- **Ders dağılımı doğrulandı** (web + mimari Böl. 3.1 birebir): Türkçe 30, Matematik 30, Tarih 27, Coğrafya 18, Vatandaşlık 9, Güncel 6 = **120 soru / 130 dk**. GY = Türkçe + Matematik (60); GK = Tarih + Coğrafya + Vatandaşlık + Güncel (60).
- **Matematik = Matematik + Geometri (kritik karar):** ÖSYM, matematiği "Matematik (~26) + Geometri (~4)" alt bölümlerine ayırır. Mimarideki **sabit 6-ders modeli** Geometri'yi ayrı ders saymaz; bu yüzden geometri konuları (`acilar`, `ucgenler`, `dortgenler-cokgenler`, `cember-daire`, `analitik-geometri`, `kati-cisimler`) `matematik` dersi **içinde konu** olarak yer alır. Yeni ders/tablo eklenmedi (K10).
- **Güncel Bilgiler geniş kategorilerdir:** Bu ders her yıl değişir; 6 konu, sabit içerik değil **kategori başlığıdır** (ulusal/uluslararası olaylar, kurumlar, bilim-teknoloji, kültür-sanat-spor, önemli gün/mevzuat). İçerik sınav dönemi yaklaştıkça günlük görevlerle beslenir.
- **Granülerlik ağırlıkla orantılı:** En çok soru gelen ve en çok alt-beceri barındıran dersler (Matematik 35, Tarih 21) daha granüler; küçük ağırlıklı Güncel (6) ve Vatandaşlık (11) daha derli toplu. Bu, hakimiyet haritasının (6.5) zayıflığı doğru adreslemesini sağlar.

---

## 2. Konu Dağılımı Özeti

| Ders | Sınav sorusu | Sınav ağırlığı | Konu sayısı |
|---|---|---|---|
| Türkçe | 30 | %25 | 15 |
| Matematik (Geometri dahil) | 30 | %25 | 35 |
| Tarih | 27 | %22,5 | 21 |
| Coğrafya | 18 | %15 | 16 |
| Vatandaşlık | 9 | %7,5 | 11 |
| Güncel Bilgiler | 6 | %5 | 6 |
| **Toplam** | **120** | **%100** | **104** |

---

## 3. Türkçe (15 konu)

1. Sözcükte Anlam
2. Söz Öbeklerinde Anlam (Deyim - Atasözü)
3. Cümlede Anlam
4. Paragraf (Anlam ve Yapı)
5. Anlatım Biçimleri ve Düşünceyi Geliştirme Yolları
6. Ses Bilgisi
7. Yazım Kuralları
8. Noktalama İşaretleri
9. Sözcükte Yapı (Kök - Ek)
10. Sözcük Türleri
11. Fiiller (Kip - Kişi - Çatı - Ek Fiil)
12. Fiilimsiler
13. Cümlenin Ögeleri
14. Cümle Türleri
15. Anlatım Bozuklukları

> Paragraf, sınavda en yüksek paya sahip başlıktır; hakimiyet takibinde ayrı konu olarak tutulması bilinçlidir.

## 4. Matematik (35 konu — Geometri dahil)

**Temel Matematik (1–13):** Temel Kavramlar · Sayı Basamakları ve Çözümleme · Bölme ve Bölünebilme Kuralları · Asal Çarpanlar ve Faktöriyel · EBOB - EKOK · Rasyonel Sayılar ve Ondalık Sayılar · Basit Eşitsizlikler · Mutlak Değer · Üslü Sayılar · Köklü Sayılar · Çarpanlara Ayırma ve Özdeşlikler · Oran - Orantı · Birinci Dereceden Denklemler

**Problemler (14–23):** Sayı · Kesir · Yaş · İşçi-Havuz · Hareket · Yüzde · Kâr-Zarar · Faiz · Karışım · Grafik ve Tablo Problemleri

**İleri Konular (24–29):** Kümeler · Fonksiyonlar · İşlem ve Modüler Aritmetik · Permütasyon - Kombinasyon · Olasılık · Sayısal Mantık ve Örüntü

**Geometri (30–35):** Açılar (Doğruda ve Üçgende) · Üçgenler · Dörtgenler ve Çokgenler · Çember ve Daire · Analitik Geometri · Katı Cisimler

> Problemler ayrı konulara bölündü çünkü her problem tipi ayrı bir beceridir; SR ve hakimiyet sinyali tip bazında anlamlı olur.

## 5. Tarih (21 konu)

1. İslamiyet Öncesi Türk Tarihi
2. İlk Türk Devletlerinde Kültür ve Medeniyet
3. İslam Tarihi ve Uygarlığı
4. İlk Türk-İslam Devletleri
5. Türkiye Selçukluları ve Beylikler
6. Osmanlı Kuruluş Dönemi
7. Osmanlı Yükselme Dönemi
8. Osmanlı Duraklama Dönemi
9. Osmanlı Gerileme Dönemi
10. Osmanlı Dağılma Dönemi
11. Osmanlı Kültür ve Medeniyeti
12. I. Dünya Savaşı ve Osmanlı
13. Kurtuluş Savaşı Hazırlık Dönemi
14. I. TBMM Dönemi
15. Kurtuluş Savaşı Cepheleri
16. Mudanya Ateşkesi ve Lozan Antlaşması
17. Atatürk Dönemi İnkılapları
18. Atatürk İlkeleri
19. Atatürk Dönemi İç Politika
20. Atatürk Dönemi Dış Politika
21. Çağdaş Türk ve Dünya Tarihi

> v3 denetiminin kritik bulgusu "Tarih az çalışılıyor" idi; 21 konuya bölünmesi, GK ağırlığının doğru dağıtılmasını kolaylaştırır.

## 6. Coğrafya (16 konu)

1. Türkiye'nin Coğrafi Konumu
2. Türkiye'nin Yer Şekilleri (Jeomorfoloji)
3. Türkiye'nin İklimi
4. Türkiye'nin Bitki Örtüsü
5. Türkiye'nin Su Kaynakları
6. Türkiye'de Topraklar
7. Türkiye'de Nüfus
8. Türkiye'de Yerleşme ve Göç
9. Türkiye'de Tarım
10. Türkiye'de Hayvancılık
11. Türkiye'de Madenler ve Enerji Kaynakları
12. Türkiye'de Sanayi
13. Türkiye'de Ulaşım
14. Türkiye'de Ticaret
15. Türkiye'de Turizm
16. Türkiye'nin Coğrafi Bölgeleri

## 7. Vatandaşlık (11 konu)

1. Hukukun Temel Kavramları
2. Devlet Biçimleri ve Hükümet Sistemleri
3. Anayasa Hukukuna Giriş
4. Türk Anayasa Tarihi
5. 1982 Anayasası Temel İlkeleri
6. Temel Hak ve Ödevler
7. Yasama (TBMM)
8. Yürütme (Cumhurbaşkanlığı Sistemi)
9. Yargı
10. İdare Hukuku ve İdari Teşkilat
11. Güncel Anayasa Değişiklikleri

> "Cumhurbaşkanlığı sistemi" güncel yürütme yapısıdır; `guncel-anayasa-degisiklikleri` konusu son mevzuat değişikliklerini ayrı izlemek için tutuldu.

## 8. Güncel Bilgiler (6 konu — kategori başlıkları)

1. Ulusal Güncel Olaylar (Türkiye Gündemi)
2. Uluslararası Güncel Olaylar
3. Kurum ve Kuruluşlar (Örgütler, Başkentler, Para Birimleri)
4. Bilim, Teknoloji ve Uzay
5. Kültür, Sanat ve Spor
6. Önemli Gün/Yıllar ve Mevzuat Değişiklikleri

> Bu 6 başlık, 6 soruluk derse birebir denk. İçerik dönemseldir; hakimiyet burada "güncel takip disiplini" olarak ölçülür.

---

## 9. Doğrulama (otomatik geçti)

- JSON geçerli; **104 konu**.
- Ders başına: Türkçe 15 · Matematik 35 · Tarih 21 · Coğrafya 16 · Vatandaşlık 11 · Güncel 6.
- `(subject, key)` çiftleri benzersiz.
- `sort_order` her derste 1..n kesintisiz.
- Tüm `subject` slug'ları `subjects` referansında mevcut (yetim yok).

---

## 10. Granülerlik Kararları (ÇÖZÜLDÜ — kilitli)

Dört tercih onaylandı; liste bu kararlarla kilitlendi:

1. ✅ **Matematik problem tipleri ayrı konu kalır** (10 tip ayrı) → Matematik 35.
2. ✅ **Türkçe `anlatim-bicimleri` ayrı konu kalır** → Türkçe 15.
3. ✅ **Coğrafya `iklim` + `bitki-ortusu` ayrı konu kalır** → Coğrafya 16.
4. ✅ **Güncel Bilgiler kategori bazlı kalır** (6 başlık).

Liste `master-program-v3.json`'ın `topics` bloğudur ve **değişmeyecektir**. Sonraki adım (ayrı belge): 82 günün `konu_calisma`/`soru_cozumu` görevlerini bu konu slug'larına bağlayan görev dağıtım tasarımı.

---

*KPSS OS — Konu Listesi v1.0 · Kaynak: Architecture Final v1.0 + ÖSYM/MEB KPSS Önlisans 2026 müfredatı. Bu belge yalnızca konu listesidir; 82 gün planı ve seed içermez.*
