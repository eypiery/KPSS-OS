> **⚠️ SUPERSEDED BY [`KPSS_OS_Architecture_v2.0.md`](./KPSS_OS_Architecture_v2.0.md) — 16 Ağustos 2026.**
> Bu dokümanın **tek kullanıcı, kayıt kapalı, kişisel-araç, gamification/social-kapsam-dışı** varsayımları artık geçersizdir. KPSS-OS çok kullanıcılı, uzun vadeli bir platform olarak yeniden konumlandırıldı. Bu doküman yalnızca **tarihsel referans** ve KPSS domain modelinin (net/hakimiyet/disiplin/SR/devir — Bölüm 3, 6, 22) kaynağı olarak değerli kalır; **canonical mimari/ürün-kapsam kaynağı artık v2.0'dır.** Yeni çalışma bu dokümandaki "tek kullanıcı" ifadelerini gerçek kabul etmemelidir.

# KPSS OS — Architecture Final v1.0 (SUPERSEDED — tarihsel referans)

| Alan | Bilgi |
|---|---|
| **Proje** | KPSS OS — Kişisel KPSS Hazırlık İşletim Sistemi *(bu tanım artık geçersiz — bkz. v2.0)* |
| **Sürüm** | Architecture Final v1.0 (Red Team RT2 turu uygulandı — Kod Öncesi) — **SUPERSEDED** |
| **Tarih** | 5 Temmuz 2026 |
| **Kullanıcı** | *(v1 varsayımı — artık geçersiz)* Tek kullanıcı (Eyüp) — KPSS Önlisans 2026, hedef 90+ puan |
| **Durum** | **Superseded — bkz. `KPSS_OS_Architecture_v2.0.md`.** Bu doküman yeni işler için onay/uygulama kaynağı değildir |
| **Tek Amaç** | *(v1 varsayımı — artık geçersiz)* "Tek bir kullanıcının KPSS puanını maksimize etmek." |
| **Temel** | KPSS_OS_SDD_v1.md + RT2-01…22 bulgularının uygulanmış hâli |

---

## İçindekiler

**FAZ 1 — YAZILIM TASARIM DOKÜMANI**
1. Giriş
2. Ürün Vizyonu ve Tasarım Felsefesi
3. KPSS Alan Modeli (Domain Model)
4. Kapsam Dışı ve Reddedilen Özellikler
5. Modül Haritası
6. Modül Detayları
7. Fonksiyonel Olmayan Gereksinimler

**FAZ 2 — VERİTABANI TASARIMI**
8. Veritabanı Tasarım İlkeleri
9. Enum ve Taksonomi Tanımları
10. Tablo Tasarımları
11. İlişkiler, İndeksler, Constraint'ler ve Trigger'lar
12. Veritabanı Güvenliği (RLS)

**FAZ 3 — UI/UX TASARIMI**
13. Tasarım Dili ve Görsel Sistem
14. Bilgi Mimarisi ve Navigasyon
15. Ekran Tasarımları
16. Etkileşim ve Motion
17. 2-Tık Kuralı Haritası

**FAZ 4 — MİMARİ**
18. Genel Sistem Mimarisi
19. Dizin Yapısı ve Katmanlar
20. Veri Akışı ve State Yönetimi
21. Arka Plan İşleri (Cron) ve Yedekleme
22. Insight Engine Mimarisi
23. Güvenlik, Performans ve Hata Yönetimi

**FAZ 5 — UYGULAMA YOL HARİTASI**
24. MVP Tanımı ve Öncelik Matrisi
25. Sprint Planı ve Takvim
26. Test Stratejisi ve Kabul Kriterleri
27. Riskler ve Azaltma Stratejileri
28. Kapanış ve Sonraki Adım

---
---

# FAZ 1 — YAZILIM TASARIM DOKÜMANI

---

## 1. Giriş

### 1.1 Amaç

Bu doküman, **KPSS OS** adlı kişisel sınav hazırlık uygulamasının eksiksiz yazılım tasarımını tanımlar. Uygulamanın var olma nedeni tektir: **15 Temmuz – 4 Ekim 2026 tarihleri arasında yürütülecek 82 günlük KPSS master programını kusursuz uygulatmak ve sınav netini maksimize etmek.**

Uygulama bir "görev takipçisi" değildir. Görev takibi yalnızca bir alt bileşendir. KPSS OS; çalışma programı, aralıklı tekrar (spaced repetition), yanlış analizi, deneme analitiği ve davranışsal disiplin ölçümünü **tek bir kapalı geri besleme döngüsünde** birleştiren bir karar destek sistemidir:

```
Çalış → Kaydet → Ölç → Analiz Et → Zayıflığı Bul → Programı Yönlendir → Çalış
```

### 1.2 Kapsam

Doküman beş fazı kapsar: ürün tasarımı, veritabanı tasarımı, UI/UX, teknik mimari ve uygulama yol haritası. Tüm kararlar gerekçeleriyle birlikte verilmiştir. Bu doküman onaylandığında doğrudan implementasyona geçilebilir; kod aşamasında yeni tasarım kararı alınması gerekmez.

### 1.3 Tek Kullanıcı İlkesi

Bu uygulama **yalnızca bir kişi** içindir. Bu ilke tasarımın her katmanını sadeleştirir:

| Alan | Çok kullanıcılı sistemde | KPSS OS'ta |
|---|---|---|
| Kayıt / Onboarding | Kayıt akışı, e-posta doğrulama, plan seçimi | Yok. Tek hesap önceden oluşturulur, kayıt kapalıdır |
| Yetkilendirme | Roller, izinler, takımlar | Tek rol: sahip |
| Ayarlar | Kullanıcı bazlı tercih matrisi | Tek satırlık `settings` tablosu |
| Ölçeklenme | Sharding, cache katmanları | Gereksiz; ücretsiz Supabase + Vercel katmanı yeterli |
| Ürün kararları | A/B test, genelleştirme | Tek kişinin gerçek çalışma alışkanlığına göre optimize edilir |

Tek kullanıcılı olması güvenliğin ihmal edileceği anlamına gelmez (bkz. Bölüm 12 ve 23); yalnızca **karmaşıklığın** sıfırlanacağı anlamına gelir. Not: Tek kullanıcı, cron'un **service-role** ile çalışması gerçeğini değiştirmez; `auth.uid()` konvansiyonunun cron'da geçersiz olması bu tasarımın kritik bir kısıtıdır (bkz. 8.3, 21).

### 1.4 Tanımlar ve Kısaltmalar

| Terim | Anlamı |
|---|---|
| **Net** | Doğru − (Yanlış ÷ 4). KPSS'nin temel performans birimi |
| **GY / GK** | Genel Yetenek (Türkçe, Matematik) / Genel Kültür (Tarih, Coğrafya, Vatandaşlık, Güncel) |
| **SR** | Spaced Repetition — 1/3/7/14/30 gün merdivenli aralıklı tekrar |
| **Yanlış Defteri** | Yanlış yapılan her sorunun sebep–sonuç analiziyle kaydedildiği modül |
| **Deneme** | Gerçek sınav formatında çözülen tam veya branş bazlı mock exam |
| **Master Program** | Denetimden geçmiş, onaylı `KPSS_2026_MASTER_PROGRAMI_REVIZE_v3` (82 günlük plan) |
| **Devir (Carry-over)** | Tamamlanmayan görevin ertesi güne otomatik aktarılması |
| **Taper** | Sınav öncesi son haftada yükün bilinçli azaltıldığı faz |
| **app_today()** | `(now() AT TIME ZONE 'Europe/Istanbul')::date` — sistemin tek "bugün" tanımı (RT2-03) |
| **RSC** | React Server Components |
| **RLS** | Row Level Security (PostgreSQL satır seviyesi güvenlik) |

### 1.5 Varsayımlar ve Kısıtlar

Tasarım aşağıdaki açık varsayımlara dayanır. Herhangi biri değişirse yalnızca `settings` tablosu ve seed verisi güncellenir; mimari etkilenmez.

| # | Varsayım | Gerekçe / Not |
|---|---|---|
| V1 | Sınav tarihi **4 Ekim 2026** kabul edilmiştir; Ayarlar'dan değiştirilebilir | Master program 4 Ekim'de sonlanmaktadır. ÖSYM takviminde değişiklik olursa geri sayım ve taper fazı otomatik kayar |
| V2 | Program **15 Temmuz – 4 Ekim** arasını kapsar: 81 tam çalışma günü + 1 sınav günü = 82 takvim günü | v3 master programın denetlenmiş takvimi |
| V3 | Ders soru dağılımı yaklaşık ÖSYM ağırlıklarıyla seed edilir (Bölüm 3.1) ve Ayarlar'dan düzenlenebilir | ÖSYM kılavuzu esas alınır; sistem ağırlıkları sabit kodlamaz |
| V4 | Uygulama ağırlıklı olarak masaüstü tarayıcıda, ikincil olarak mobil tarayıcıda kullanılacaktır | Native uygulama kapsam dışıdır; responsive web yeterlidir. Mobil etkileşimler cihazdan bağımsız tanımlanır (RT2-22) |
| V5 | Geliştirici = kullanıcı. Geliştirmeye harcanan her saat, çalışmadan çalınan saattir | Yol haritası bu nedenle acımasızca MVP odaklıdır (Bölüm 24–25) |
| V6 | Master programın veri kaynağı v3 dokümanıdır; uygulamaya JSON seed olarak aktarılır | Tek doğruluk kaynağı (single source of truth) ilkesi |
| V7 | Puan–net dönüşümü yıla ve standart sapmaya bağlı değiştiği için sistem **puan tahmini yapmaz**, hedefi "hedef net" olarak izler | Yanlış kesinlik, doğru belirsizlikten kötüdür. Hedef net Ayarlar'da tanımlanır |
| V8 | Barındırma **Vercel Hobby + Supabase Free** katmanıdır; bu katmanların gerçek sınırları (cron jitter/retry-yokluğu, otomatik-yedek yokluğu, 7-gün inaktivite duraklaması) tasarıma açıkça işlenmiştir | RT2-01, RT2-02: platform vaadine değil, kendi kontrolümüzdeki mekanizmalara güvenilir |

> **Değerlendirme:** Giriş bölümü uygulamanın tek amacını, tek kullanıcı ilkesini ve tüm varsayımları netleştirdi. V8 ile ücretsiz katmanların gerçek sınırları baştan kabul edildi. Bir sonraki bölüm, her özellik kararını süzecek olan tasarım felsefesini ve "Çekirdek Soru"yu tanımlar.

---

## 2. Ürün Vizyonu ve Tasarım Felsefesi

### 2.1 Çekirdek Soru

Her özellik, her ekran, her buton şu tek sorudan geçmek zorundadır:

> **"Bu özellik kullanıcının KPSS puanını doğrudan veya dolaylı olarak artırıyor mu?"**

Cevap "hayır" veya "belki" ise özellik tasarımdan çıkarılır. "Dolaylı katkı" yalnızca üç kanaldan kabul edilir:

1. **Bilgi kanalı** — daha doğru çalışma kararı verdiriyor mu? (ör. zayıf konu tespiti)
2. **Davranış kanalı** — programa uyumu ve sürekliliği artırıyor mu? (ör. disiplin skoru, devir mekanizması, dinlenme günü)
3. **Sürtünme kanalı** — veri girişini o kadar kolaylaştırıyor mu ki ölçüm hiç aksamıyor? (ör. 2-tık hızlı giriş)

### 2.2 Beş Tasarım İlkesi

| İlke | Anlamı | Somut sonucu |
|---|---|---|
| **1. Ölçülmeyen şey yönetilemez** | Her çözülen soru, her tekrar, her deneme kayda girer | Hızlı giriş 10 saniyeden kısa sürmeli; yoksa ölçüm çöker |
| **2. Uygulama karar verir, kullanıcı uygular** | "Bugün ne çalışsam?" sorusu sabah uygulama açıldığında zaten cevaplanmıştır | Dashboard bir rapor ekranı değil, **emir ekranıdır** |
| **3. Sürtünme puan düşmanıdır** | Veri girişindeki her fazla saniye, sistemin terk edilme riskidir | 2-tık kuralı (Bölüm 17), klavye kısayolları, akıllı ön-doldurma, **hızlı geri-al (undo)** |
| **4. Geçmiş değil, gelecek** | İstatistik "ne oldu" değil "şimdi ne yapmalı" üretmek için vardır | Her grafik bir aksiyona bağlanır; salt süs grafiği yoktur |
| **5. Program kutsaldır ama esnektir** | v3 master program omurgadır; sapmalar silinmez, devredilir ve görünür kılınır | Devir + buffer + **dinlenme günü ilanı** sapmayı emer, gizlemez |

**Yanlış veri = yanlış karar (RT2-04 ilkesi):** "Ölçülmeyen şey yönetilemez" ilkesinin karşı yüzü şudur: *yanlış ölçülen şey yanlış yönetilir.* Bu nedenle hızlı-ve-onaysız giriş, **her zaman geri-alınabilir ve düzeltilebilir** olmak zorundadır. Düzeltme akışı bir "nice-to-have" değil, ölçüm bütünlüğünün ayrılmaz parçasıdır.

### 2.3 Kuzey Yıldızı Metriği (North Star)

Sistemin başarısı tek metrikle ölçülür: **deneme net ortalamasının haftalık trendi.** Tüm modüller bu metriği yukarı itmek için vardır. İkincil metrikler: disiplin skoru (davranış) ve tekrar tamamlama oranı (kalıcılık).

> **Değerlendirme:** Felsefe netleşti: emir veren dashboard, sürtünmesiz *ama düzeltilebilir* ölçüm, aksiyona bağlı analitik. Bir sonraki bölüm, bu felsefenin üzerine kurulacağı KPSS'ye özgü alan kurallarını sabitler.

---

## 3. KPSS Alan Modeli (Domain Model)

Yazılımın "iş mantığı" KPSS'nin kendisidir. Aşağıdaki kurallar kodda tek bir `domain/` katmanında yaşayacak ve birim testlerle korunacaktır.

### 3.1 Sınav Yapısı ve Ders Ağırlıkları

KPSS Önlisans GY-GK oturumu: **120 soru, 130 dakika.** Seed edilecek yaklaşık dağılım (V3 varsayımı — Ayarlar'dan düzenlenebilir):

| Ders | Kategori | Soru | Sınav Ağırlığı | Uygulamadaki renk kodu |
|---|---|---|---|---|
| Türkçe | GY | 30 | %25 | `blue` |
| Matematik | GY | 30 | %25 | `violet` |
| Tarih | GK | 27 | %22,5 | `amber` |
| Coğrafya | GK | 18 | %15 | `emerald` |
| Vatandaşlık | GK | 9 | %7,5 | `rose` |
| Güncel Bilgiler | GK | 6 | %5 | `cyan` |

**Kritik tasarım kuralı (RT2-08 ile revize):** Analitik motoru bu ağırlıkları iki farklı amaçla kullanır ve ikisini **karıştırmaz**:
- **Nihai hedef ağırlıkları:** Programın *tamamı boyunca* çalışma dağılımının varması gereken referans (sınav ağırlıkları). v3 programı bu referansa program-geneli ±6 puan içinde doğrulanmıştır.
- **Kümülatif plan hedefi:** Programın *o güne kadar* öngördüğü kümülatif ders dağılımı. Faz-yapılı program (Temel fazda konu-bitirme mantığıyla dersleri yığınlı işler) nedeniyle herhangi bir 14-günlük pencere sınav ağırlığından bilinçli olarak sapar.

Ağırlık-sapması uyarısı (R7) **kümülatif plan hedefine** göre ölçülür, çıplak sınav ağırlığına göre değil: "plan seni bugüne kadar %X Tarih dedi, sen %Y yaptın." Bu, aracın kendi doğrulanmış programını sabote etmesini engeller (bkz. 6.4, 22/R7).

### 3.2 Net Formülü

```
net = doğru − (yanlış ÷ 4)
```

- Boş cevap neti etkilemez ancak ayrı izlenir (boş oranı, risk iştahı analizinin girdisidir).
- Net hesabı veritabanında **generated column** olarak tutulur (Bölüm 10.11); uygulama katmanında asla elle hesaplanmaz. Tek doğruluk kaynağı ilkesi.

### 3.3 Konu Hakimiyet Skoru (Mastery Score)

Her konu için 0–100 arası tek bir skor üretilir. Formül (nightly cron'da hesaplanır):

```
hakimiyet = w_s × son50SoruDogrulukYüzdesi
          + w_r × srSeviyePuanı            (merdiven: 1→20, 3→40, 7→60, 14→80, 30/kalıcı→100)
          + w_d × sonDenemeKonuNormPerf    (bkz. aşağıda)
```

**Deneme bileşeni normalize edilir (RT2-11):** `sonDenemeKonuNormPerf = 100 × correct / (correct + wrong)` — yani o konuda o denemede *kaç soru sorulduğuna* göre normalize edilir. "4 yanlış" tek başına anlamsızdır; 40 sorudan 4 yanlış (güçlü) ile 4 sorudan 4 yanlış (çökmüş) artık farklı skor üretir.

**Ağırlıkların eksik-veriye göre yeniden dağıtımı:** Varsayılan ağırlıklar `w_s=0.50, w_r=0.30, w_d=0.20`. Eğer konunun deneme kırılımı hiç girilmemişse (`correct+wrong = 0`), deneme bileşeni **100 varsayılmaz**; ağırlığı `w_s` ve `w_r`'ye oranlı dağıtılır (`w_s=0.625, w_r=0.375`). Böylece "veri yok" yapay olarak "mükemmel" sayılmaz.

**Gerekçe:** Tek boyutlu "doğruluk yüzdesi" yanıltıcıdır; taze çözülmüş kolay sorular skoru şişirir. Hakimiyet skoru doğruluk + kalıcılık + sınav koşulu performansını birleştirir. Eşikler: `<40 zayıf`, `40–70 gelişiyor`, `>70 güçlü`. `mastery_components` jsonb'i her hesapta bileşen dökümünü saklar (şeffaflık + yeniden-türetilebilirlik).

### 3.4 Disiplin Skoru

Günlük, 0–100:

```
disiplin = 0.50 × görevTamamlamaOranı
         + 0.30 × soruHedefiGerçekleşmeOranı (üst sınır %100; fazla soru bonus vermez)
         + 0.20 × tekrarTamamlamaOranı
```

**Sıfır-payda kuralı (RT2-13):** Planlanan görev sayısı **0** ise (buffer günü, ilan edilen dinlenme günü, sınav günü) disiplin hesaplanmaz. O gün **nötr**dür: `discipline_score = null`, seri (streak) kırılmaz ve devam eder. Bölme-sıfıra durumu asla NaN üretmez; snapshot bu günleri `is_rest_day`/buffer bayrağıyla işaretler. Kullanıcı, programın *izin verdiği* dinlenme için cezalandırılmaz (ilke 5).

**Gerekçe:** Fazla soru çözmenin bonus vermemesi bilinçlidir — "hedefi aş" değil "programa uy" davranışı ödüllendirilir; aşırı yüklenme ertesi günü çökertir (v3 denetiminde sürdürülebilirlik kritik bulguydu).

### 3.5 Takvim ve Fazlar

| Faz | Tarih aralığı | Karakter |
|---|---|---|
| **Temel** | 15 Tem – 23 Ağu | Konu bitirme + zorunlu GK soru kotaları |
| **Gelişim** | 24 Ağu – 13 Eyl | Soru hacmi artışı, branş denemeleri |
| **Deneme** | 14 Eyl – 27 Eyl | Genel deneme yoğunluğu + analiz günleri |
| **Taper** | 28 Eyl – 3 Eki | Yük azaltma, kritik tekrarlar, yanlış defteri turu |
| **Sınav** | 4 Eki | Sınav günü — uygulama sadece "başarılar" der |

Geri sayım her ekranın başlığında yaşar: `Sınava N gün` (N = `settings.exam_date − app_today()`).

> **Değerlendirme:** Alan modeli; net, hakimiyet ve disiplin olmak üzere üç hesaplanabilir çekirdek metrik tanımladı. Hakimiyetin deneme bileşeni normalize edildi, disiplinin sıfır-payda davranışı tanımlandı, ağırlık-sapması faz-farkında hâle getirildi. Sonraki bölüm reddedilen özellikleri belgeler.

---

## 4. Kapsam Dışı ve Reddedilen Özellikler

Her satır Çekirdek Soru'ya (Bölüm 2.1) verilmiş bir "hayır" cevabıdır:

| Reddedilen özellik | Reddetme gerekçesi |
|---|---|
| Çoklu kullanıcı, kayıt akışı, paylaşım | Tek kullanıcı ilkesine aykırı; sıfır puan katkısı |
| Oyunlaştırma (rozet, avatar, seviye, puan dükkânı) | Dışsal motivasyon kısa ömürlüdür; disiplin skoru ve seri yeterli içsel geri bildirimi verir |
| Pomodoro / odak müziği / ambiyans | Çalışma yöntemi REHBERİ dokümanında tanımlı; uygulama yöntem koçu değil ölçüm sistemidir |
| Sosyal karşılaştırma, liderlik tablosu | Karşılaştırılacak ikinci kullanıcı yok |
| ~~Ders çalışma içeriği (konu anlatımı, soru bankası)~~ — **kısmen tersine çevrildi (S5 — bkz. 6.14)** | Orijinal gerekçe (5 Temmuz): içerik kaynakları o an fiziksel/harici varsayılmıştı. **Amendman:** proje ilerledikçe `docs/content/` altında production-kalite çalışma notları (5 ders, 800+ kart) bizzat üretildi ve projenin bir parçası hâline geldi; "konu anlatımı yok" kararı yalnızca bu **zaten var olan dosyaların salt-okunur görüntülenmesi** için dar kapsamlı tersine çevrildi. Soru bankası, içerik üretim/düzenleme arayüzü, editör araçları kapsam dışı kalmaya devam eder — uygulama hâlâ içerik ÜRETMEZ/YÖNETMEZ, yalnızca `docs/content/`'i (tek doğruluk kaynağı) render eder |
| Native mobil uygulama | Responsive web %95'ini karşılar; geliştirme süresi V5 kısıtını ihlal eder |
| Offline-first mimari | Tek kullanıcı, evde/yurtta internet erişimi var; senkronizasyon karmaşıklığı bedelini ödemez |
| Not defteri / genel amaçlı notlar | Sınırsız not çukuru dikkat dağıtır; notlar yalnızca gün ve yanlış kaydı bağlamında var olur |
| Puan tahmin motoru | V7: yanlış kesinlik zararlıdır; hedef net izlenir |
| Bildirim / e-posta hatırlatıcıları (MVP'de) | Kullanıcı uygulamayı her sabah zaten açacak; sonradan eklenebilir (Could) |
| Çoklu sınav desteği (ALES, DGS...) | Odak dağıtır; KPSS 2026 bittiğinde uygulamanın görevi biter |
| **Enterprise denetim izi (before/after diff)** | **RT2-17:** Tek kullanıcı kendi değişikliğine hesap vermez; erozyon görünürlüğü için hafif `edited_at` + `edit_note` yeterli |
| **Ayrı `reports` materyalizasyonu + generic renderer** | **RT2-16:** Rapor `daily_metrics`'ten okuma anında türetilebilir; ayrı tablo + cron-writer gereksiz makine |
| **Komut paleti (⌘K) — MVP'de** | **RT2-19:** 8-öğe navigasyonda geliştirici refleksi; Could'a alındı |
| **JS animasyon kütüphanesi (Framer Motion)** | **RT2-19:** "Sıfıra yakın istemci JS" iddiasıyla çelişir; CSS transition yeterli |

> **Değerlendirme:** Kapsam bilinçli olarak daraltıldı; RT2 turunda dört ek "hayır" eklendi (audit trail, reports materyalizasyonu, komut paleti, JS animasyon). Kalan her şey puana hizmet ediyor.

---

## 5. Modül Haritası

**14 modül** (KPI bağımsız modülden çıkarıldı — RT2-15; **Çalışma Notlarım S5'te eklendi — bkz. Bölüm 4 amendmanı, 6.14**), üç işlevsel kuşağa ayrılır. Ok yönü veri akışını gösterir. Çalışma Notlarım diğer üç kuşaktan hiçbirine veri akıtmaz/almaz (bilinçli olarak izole — 6.14); referans/destek niteliğinde bağımsız bir modül olarak konumlanır (Ayarlar'a benzer biçimde):

```
┌─────────────────────── YÜRÜTME KUŞAĞI ───────────────────────┐
│  Çalışma Programı → Günlük Görevler → Günlük Çalışma          │
│                     Aralıklı Tekrar → Yanlış Defteri          │
│                     Deneme Merkezi                            │
└──────────────────────────────┬────────────────────────────────┘
                               │ (ham veri)
┌─────────────────────── ANALİZ KUŞAĞI ─────────────────────────┐
│  Deneme Analizi   İstatistik   Raporlar (türetilmiş)         │
│              Dersler / Konular (hakimiyet)                    │
└──────────────────────────────┬────────────────────────────────┘
                               │ (içgörü + emir)
┌─────────────────────── KOMUTA KUŞAĞI ─────────────────────────┐
│                      Dashboard (KPI göstergeleri buraya gömülü)│
│                      Ayarlar (destek)                         │
└───────────────────────────────────────────────────────────────┘
```

| # | Modül | Tek cümlelik görev | Puan katkı kanalı |
|---|---|---|---|
| 1 | Dashboard | Sabah açıldığında günün emrini verir + hafta özeti/disiplin göstergeleri | Bilgi + Davranış |
| 2 | Günlük Çalışma | Günün yürütme ekranı; görev + hızlı giriş + tekrar | Sürtünme |
| 3 | Çalışma Programı | 82 günlük master programın canlı hâli + dinlenme/kaydırma | Davranış |
| 4 | Dersler | Ders bazlı sağlık kartları | Bilgi |
| 5 | Konular | Konu bazlı hakimiyet ve zayıflık haritası | Bilgi |
| 6 | Günlük Görevler | Görev durumu + otomatik devir | Davranış |
| 7 | Aralıklı Tekrar | 1/3/7/14/30 tekrar motoru; hiçbir tekrar kaçmaz | Bilgi (kalıcılık) |
| 8 | Yanlış Defteri | Her yanlışın sebep analizi ve çözülme takibi | Bilgi |
| 9 | Deneme Merkezi | Tüm denemelerin kaydı | Bilgi |
| 10 | Deneme Analizi | Deneme sonrası otomatik teşhis raporu | Bilgi |
| 11 | İstatistik | Trend grafikleri (hepsi aksiyona bağlı) | Bilgi |
| 12 | Raporlar | Türetilmiş haftalık + deneme + faz raporları | Bilgi |
| 13 | Ayarlar | Sınav tarihi, hedefler, ağırlıklar, yedekleme | Destek |
| 14 | Çalışma Notlarım | `docs/content/` markdown çalışma notlarını okunabilir biçimde sunar | Bilgi (destek — bkz. 6.14) |

**KPI nereye gitti (RT2-15):** Disiplin/streak/oran göstergeleri artık ayrı bir modül değil; Dashboard'ın "Hafta Özeti" widget'ında ve türetilmiş haftalık raporda yaşar. Hepsi zaten `daily_metrics`'ten türetiliyordu; üç ayrı analitik yüzey tek kullanıcı için lükstü.

> **Değerlendirme:** Modüller 13'e indi, KPI komuta kuşağına gömüldü, Raporlar türetilmiş yüzeye dönüştü. Sıradaki bölüm her modülü tek tek tanımlar.

---

## 6. Modül Detayları

### 6.1 Dashboard (Komuta Ekranı)

**Amaç:** Kullanıcı sabah uygulamayı açtığında 5 saniye içinde "bugün ne yapacağım ve neye dikkat edeceğim" sorusuna cevap almalıdır. Dashboard bir özet ekranı değil, **emir ekranıdır.**

**Kapsam ve çalışma mantığı:** Altı çekirdek soruya karşılık gelen widget'lar (RT2-19: Düşen+Yükselen tek "Trend" widget'ında birleşti):

| Soru | Widget | Veri kaynağı | Davranış |
|---|---|---|---|
| Bugün ne çalışmalıyım? | **Bugünün Emri** kartı (hero) | `tasks` (bugünün program günü) | Görevler öncelik sırasıyla; tık → Günlük Çalışma |
| Bugün ne tekrar etmeliyim? | **Tekrar Kuyruğu** kartı | `sr_items` (next_review ≤ app_today) | "Tekrarı Başlat" → tam ekran tekrar akışı |
| Neyi unutuyorum? | **Unutma Riski** listesi | Vadesi geçmiş SR + hakimiyeti düşen konular | En riskli 3 konu, her biri tek tıkla tekrar başlatır |
| Trend nasıl? | **Trend** widget'ı (düşen+yükselen tek kart) | Son 3 deneme + son 14 gün doğruluk | Kırmızı/yeşil oklar + mini sparkline; tık → ders detayı |
| Kaç gün kaldı? | **Geri sayım** (başlık çubuğu) | `settings.exam_date` − app_today() | Her sayfada sabit: "Sınava N gün" + faz etiketi |
| Ne kadar disiplinliyim + hafta durumu? | **Disiplin Halkası + Hafta Özeti** | `daily_metrics` | 0–100 halka + 7 günlük seri + haftalık soru/görev/tekrar KPI'ları |

**Hafta Özeti (eski KPI modülünün yeni evi):** Görev tamamlama, soru hedefi gerçekleşme, tekrar tamamlama, devir oranı ve seri; bu tek widget'ta özetlenir. Derin döküm türetilmiş haftalık rapordadır.

Ek olarak tek satırlık **Aktif İçgörü** şeridi: Insight Engine'in en yüksek öncelikli aktif içgörüsü. Kapatılana veya çözülene kadar görünür.

**Tasarım kararı:** Dashboard'da grafik yoğunluğu bilinçli olarak düşüktür. Derin analiz İstatistik modülünün işidir; Dashboard yalnızca *bugün aksiyon gerektiren* bilgiyi gösterir. Hedef süre: <30 saniye.

---

### 6.2 Günlük Çalışma (Yürütme Ekranı)

**Amaç:** Günün tamamının tek ekrandan yürütülmesi. Kullanıcı gün boyunca en çok bu ekranda yaşar.

**Kapsam:** Üç sütunlu (mobilde sekmeli) yerleşim:

1. **Görevler** — bugünün görev listesi; durum değiştirme tek tık. Devreden görevler `↩ Devir` rozetiyle işaretli (kaynağı görünür, suçluluk değil şeffaflık).
2. **Hızlı Soru Girişi (Quick Log)** — günün en kritik bileşeni. Ders (bugünün planından ön-seçili) → konu (autocomplete) → Doğru/Yanlış/Boş stepper'ları → kaynak (son kullanılan hatırlanır) → Kaydet. Hedef: **10 saniyenin altında giriş.** Kayıt anında görev ilerlemesine ve günlük hedefe işlenir (optimistic update). `date` alanı `app_today()` ile yazılır (RT2-03).
3. **Bugünün Tekrarları** — SR kuyruğundaki maddeler; "Tekrarı Başlat" tam ekran akışı açar (bkz. 6.7).

**Hızlı geri-al + düzeltme (RT2-04, Must):** Quick Log kaydı sonrası ekranda kalıcı bir **"Son giriş: [özet] · Geri Al · Düzenle"** satırı belirir. *Geri Al* son kaydı siler (5–10 sn'lik pencere, en sık kaza bunu yakalar). *Düzenle* aynı formu dolu açar; kaydet güncellemeyi yazar. Her `study_session` ayrıca listede tek tıkla düzenlenebilir/silinebilir (tek kullanıcı, RLS zaten koruyor; gerçek silme burada doğru tercih). Düzeltme yapıldığında ilgili günün `daily_metrics` snapshot'ı **yeniden türetilir** (bkz. 8.1, 21).

**Oturum süresi girişi:** Kronometre dayatılmaz. Quick Log'da opsiyonel "süre (dk)" alanı vardır. **Gerekçe:** Zorunlu kronometre sürtünme yaratır ve unutulduğunda veri kirliliği üretir; soru sayısı + doğruluk zaten birincil sinyaldir.

**Gün sonu kapanışı (RT2-02, RT2-03, RT2-06 ile revize):** Gece kapanışı iki yoldan garanti edilir ve **telafi birincildir**: (a) nightly cron *en geç tetikleyici* olarak gece penceresinde çalışır (Hobby jitter'ı nedeniyle kesin saat yoktur), (b) her sabah ilk sayfa yüklemesinde idempotent telafi "dün kapandı mı?" kontrolü yapar ve gerekiyorsa kapanışın *hafif* adımlarını çalıştırır. Kullanıcının "günü kapat" düğmesine basması gerekmez. "Gün" kavramı cron'un çalıştığı an değil, `app_today()`'in döndürdüğü değerdir.

---

### 6.3 Çalışma Programı

**Amaç:** Onaylı 82 günlük v3 master programın uygulamadaki canlı, tek doğruluk kaynağı hâli.

**İçe aktarma:** v3 dokümanı bir defalık script ile yapılandırılmış JSON'a çevrilir ve `program_days` + `tasks` tablolarına seed edilir. Her gün şunları taşır: görevler, tekrar blokları, soru hedefleri (ders bazında), faz etiketi, buffer/deneme günü işaretleri, gün notu.

**Görünümler:**
- **Takvim görünümü:** 82 günlük ısı haritası; her hücre tamamlanma yüzdesine göre renklenir. Geçmiş sapmalar bir bakışta görünür.
- **Liste görünümü:** Faza göre gruplu; her gün genişletilebilir satır.
- **Gün detayı:** O günün tam dökümü + devir zinciri ("bu görev 12 Ağu'dan devretti").

**Değiştirilebilirlik ve erozyon görünürlüğü (RT2-17):** Program günleri düzenlenebilir (hayat olur). Her düzenleme ağır bir before/after audit trail üretmez; bunun yerine `program_days.edited_at` set edilir ve kısa `edit_note` istenir. Düzenlenen gün listede/takvimde **"düzenlendi" rozeti** taşır — erozyonu görünür kılmak için bu hafif görünürlük yeterlidir. Buffer günleri devir yükünü emmek için boş tutulur; sistem buffer günlere proaktif görev atamaz.

**Dinlenme günü ilanı + program kaydırma (RT2-21, yeni):**
- **Dinlenme günü ilan et (Must):** Seçili gün için tek aksiyon. O günün planlı görevleri **devir-tavanına çarpmadan** ertesi güne toplu taşınır; gün `is_rest_day = true` olur (nötr: disiplin hesaplanmaz, streak kırılmaz — 3.4). Bu, 1–2 günlük hastalık/krizde devir-çöküşünü önleyen çekirdek esneklik aracıdır.
- **Program kaydırma (Should):** Seçili günden itibaren kalan planı N gün öteleme. Sınav tarihi sabit kalır; taper otomatik yeniden hizalanır (V1 mantığı içeride kullanılır). Çok-günlük kesintiler için.

**Gerekçe:** Tek esneklik aracı olarak devir çok kısa ufukludur (tavan ≤ 2); çok-günlük kesinti tüm görevleri toplu iptale zorlar ve terk riskini besler. Dinlenme/kaydırma bu kanalı açar.

---

### 6.4 Dersler

**Amaç:** Altı dersin her biri için tek bakışta "sağlık durumu" sunmak.

**Ders kartı içeriği:** İlerleme (bitirilen konu / toplam konu), toplam çözülen soru, doğruluk yüzdesi (genel + son 14 gün), açık yanlış sayısı, zayıf konular (hakimiyet <40), güçlü konular (>70), son 5 deneme net trendi (sparkline), çalışma geçmişi (günlük soru hacmi mini grafiği).

**Ağırlık uyum göstergesi (RT2-08 ile revize):** Her ders kartında `çalışma payı vs kümülatif plan hedefi` çubuğu. Kıyas tabanı çıplak sınav ağırlığı **değil**, programın o güne kadar öngördüğü kümülatif hedeftir. Böylece Temel fazda konu-bitirme mantığıyla oluşan *tasarım-gereği* yığılmalar yanlış "kritik" alarm üretmez. Sapma yalnızca planın kendi hedefinden saparsa uyarı verir. **Gerekçe:** v3 denetiminin en kritik bulgusu (Tarih az / Matematik fazla) hâlâ yazılımın görevi; ama araç, doğrulanmış programı sabote etmemeli.

---

### 6.5 Konular

**Amaç:** Zayıflığın gerçek adresi ders değil konudur; bu modül konu seviyesinde hakimiyet haritasıdır.

**Kapsam:** Ders → konu hiyerarşisi. Her konu satırı: hakimiyet skoru (0–100, Bölüm 3.3), çözülen soru, doğruluk, açık yanlış sayısı, SR adımı, son çalışılma tarihi. Sıralama varsayılanı: **hakimiyet artan** (en zayıf en üstte).

**Konu tamamlama akışı (RT2-09):** Bir konu `is_completed` false→true olduğunda, `trg_topic_create_sr` trigger'ı otomatik olarak bir **konu SR maddesi** açar (ref_type='konu', step 1, next_review = yarın). Bu, yanlış→SR ile simetriktir ve konu-bazlı aralıklı tekrarın (unutma eğrisine karşı asıl koruma) kesinlikle oluşmasını garanti eder. Aynı konu için zaten aktif madde varsa tekrar oluşturmaz (idempotent — bkz. 11.3, 11 kısıtlar).

**Filtreler:** Zayıf / gelişiyor / güçlü, uzun süredir dokunulmamış (>14 gün), açık yanlışı olanlar. Konu detay sayfası: hakimiyet bileşen dökümü, o konunun yanlış defteri kayıtları, SR geçmişi, çalışma zaman çizelgesi ve tek tık aksiyonlar.

---

### 6.6 Günlük Görevler

**Amaç:** Görev yaşam döngüsünün ve devir mekanizmasının yönetimi.

**Görev tipleri:** `konu_calisma`, `soru_cozumu`, `tekrar`, `deneme`, `deneme_analizi`, `yanlis_analizi`.

**Durum makinesi:**

```
bekliyor ──tamamla──▶ tamamlandi
   │ (gece kapanışı, gün bitti)
   └────▶ devredildi ──▶ (ertesi günde yeni kopya: bekliyor, devir işaretli)
   └────▶ iptal (yalnızca kullanıcı kararıyla, gerekçe notu zorunlu)
```

**Devir kuralları:** (1) Devreden görev ertesi günün listesinde **en üstte** yer alır. (2) Bir görev en fazla 2 kez devredebilir; üçüncü sabah Insight Engine "bu görev tıkanmış — böl veya iptal et" uyarısı üretir. (3) `soru_cozumu` görevleri kısmi tamamlanabilir: gerçekleşen soru (bağlı session'ların SUM'ı, RT2-05) hedefin altındaysa kalan devreder.

**Devir tekilliği (RT2-06):** Devir işlemi, hedef güne kopya eklerken `unique(user_id, carried_from_task_id, program_day_id)` kısıtıyla korunur. Cron bir adımda timeout'a girip telafi yeniden koşsa bile **çift devir kopyası oluşamaz** (koşullu ekleme: "bu kaynak görev için bu güne kopya var mı?").

**İlerleme türevi (RT2-05):** `completed_questions` kalıcı bir kolon değildir; bağlı `study_sessions`'ın `SUM(question_count)`'ından okuma anında türetilir. Otomatik-tamamlanma da bu türev üzerinden server action içinde kontrol edilir. Böylece action ile cron arasında çift-yazım tutarsızlığı yapısal olarak imkânsızdır.

**Dinlenme günü etkileşimi:** Dinlenme ilan edilen günün görevleri devir mekanizmasından *bağımsız*, tavan-muaf toplu taşınır (6.3).

**Gerekçe:** Sonsuz devir, programın sessiz çöküşüdür; sistem bunu görünür kılar ve sınırlar. Çok-günlük kesinti ise devir değil, dinlenme/kaydırma kanalıyla emilir.

---

### 6.7 Aralıklı Tekrar (SR Motoru)

**Amaç:** "Hiçbir tekrar kaçmaz" garantisi. Öğrenilen bilginin unutma eğrisine karşı korunması, netin en ucuz artırma yoludur.

**Model kararı — sabit merdiven (1/3/7/14/30), SM-2 değil:**

| Kriter | Sabit merdiven (seçilen) | SM-2 (alternatif) |
|---|---|---|
| Öngörülebilirlik | Yüksek — günlük yük planlanabilir | Düşük — aralıklar dinamik |
| 82 günlük ufka uyum | Mükemmel (30 gün son adım, taper'a denk) | 82 günü aşabilir (anlamsız) |
| Uygulama karmaşıklığı | Trivial, %100 test edilebilir | Ease factor kalibrasyonu gerekir |
| Program dokümanıyla uyum | REHBERİ'yle birebir | Programdan sapar |

**Madde kaynakları (ikisi de artık tanımlı):** (a) Konu tamamlandığında `trg_topic_create_sr` konu maddesi açar (RT2-09, 6.5); (b) yanlış kaydı girildiğinde `trg_wa_create_sr` yanlış maddesi açar (11.3).

**Değerlendirme geçişleri (tekrar akışında tek tuş/tek dokunuş):**

| Sonuç | Kısayol | Geçiş |
|---|---|---|
| Hatırladım | tap "Hatırladım" / `3` | Sonraki adım (1→3→7→14→30→kalıcı) |
| Kısmen | tap "Kısmen" / `2` | Aynı adım, +2 gün sonra tekrar |
| Unuttum | tap "Unuttum" / `1` | Adım 1'e sıfırla + Insight sinyali |

**Yük yönetimi ve starvation'a karşı koruma (RT2-12):**
- Günlük tekrar tavanı `settings.daily_review_cap` (varsayılan 40). Taşarsa öncelik = `kümülatif plan ağırlığı × gecikme gün sayısı × (yanlış maddesi ise ×1.5)`. Vadesi geçenler her zaman öne alınır.
- **Borç geri-beslemesi:** Vadesi geçmiş SR borcu bir eşiği (varsayılan >15) aşarsa, sistem en yakın buffer güne otomatik bir **"tekrar temizleme bloğu"** görevi atar (buffer zaten devir/borç emmek için var — proaktif-görev-atanmaz kuralına bilinçli tek istisna). Bu, tavanın "borcu ötelemekle" diverjansa yol açmasını engeller: throughput'u periyodik olarak artırır.
- Çözülen (`cozuldu`) ve kalıcılaşan (`kalici`) maddeler kuyruktan çıkar (11.3), inflow'u doğal olarak düşürür.
- R4 içgörüsü borcu erken uyarır (22).

**Gerekçe:** Tavansız kuyruk bir hafta ihmalde 150 maddeye şişer ve terk edilir; önceliklendirilmiş tavan + buffer geri-beslemesi hem psikolojik yükü sınırlar hem de "hiçbir tekrar kaçmaz" garantisini yük altında ayakta tutar.

---

### 6.8 Yanlış Defteri

**Amaç:** Yanlış, en değerli veridir. Her yanlışın *neden* yapıldığını yapılandırılmış şekilde kaydetmek ve çözülene kadar takip etmek.

**Kayıt alanları:** ders + konu (zorunlu), kaynak, zorluk (`kolay/orta/zor`), **hata nedeni** (zorunlu, tek seçim): `bilgi_eksigi`, `dikkat_hatasi`, `yorum_hatasi`, `islem_hatasi`, `sure_baskisi`, `isaretleme_hatasi` — ve **doğru düşünce** (serbest metin), etiketler, arama. **Fotoğraf opsiyoneldir ve MVP-sonrası eklenir (RT2-14):** çekirdek yanlış döngüsü metinle tam çalışır; foto Should/Could kalemidir (bkz. 24).

**Düzenleme/silme (RT2-04):** Her yanlış kaydı düzenlenebilir ve silinebilir (tek kullanıcı, gerçek silme). Bir kaza kaydı (yanlış ders/konu/neden) düzeltilebilir; düzeltme ilgili türev metrikleri (hata-nedeni dağılımı, hakimiyet) yeniden hesaplanabilir kılar.

**Gerekçe (hata nedeni taksonomisi):** "Yanlış yaptım" bilgisi işlenemez; "dikkat hatası yaptım" bilgisi işlenebilir. Nedenlerin dağılımı Insight Engine'in en güçlü sinyalidir.

**Çözülme kuralı (RT2-10 ile revize):** Bir yanlış kaydı, SR akışında **üst üste 2 kez "hatırladım"** aldığında otomatik `cozuldu` olur. `kismen` ve `unuttum` sonuçları sayacı **sıfırlar** (gerçek "ardışık" semantiği — böylece `hatırladım→kısmen→hatırladım` yanlışlıkla çözüldü saymaz). Elle "çözüldü" işaretlemek yoktur. **Gerekçe:** Kayıt, kendini kandırmayı zorlaştırır — çözülmüşlük tek bir beyanla değil, **iki olumlu ardışık tekrarla** işaretlenir. (Not: bu bir öz-değerlendirme sinyalidir, mutlak objektif kanıt değil; "iki olumlu tekrar" ifadesi bilinçli olarak seçilmiştir.)

---

### 6.9 Deneme Merkezi

**Amaç:** Her denemenin eksiksiz ve karşılaştırılabilir kaydı.

**Deneme tipleri:** `genel_deneme` (120 soru), `gy_brans`, `gk_brans`, `konu_denemesi`.

**Giriş akışı (hedef <2 dakika):** Ad/yayınevi + tarih + tip + süre → ders bazında Doğru/Yanlış/Boş stepper'ları (net otomatik) → opsiyonel adım: konu bazlı kırılım (ders seç → konu listesinden **doğru + yanlış** sayısı gir, RT2-11) → kaydet → otomatik olarak Deneme Analizi sayfasına yönlendirme + `deneme_analizi` görevi o güne eklenir.

**Konu kırılımı normalize edilir (RT2-11):** Konu satırında yalnızca yanlış değil, **doğru sayısı** da alınır (veya konudan çıkan toplam soru). Böylece hakimiyet formülünün deneme bileşeni normalize edilebilir (3.3). Kırılım girmek hâlâ opsiyoneldir; girilmezse analiz "konu kırılımı eksik" rozeti gösterir ve hakimiyet ağırlığı yeniden dağıtılır.

**Gerekçe:** Zorunlu kılmak girişi 10 dakikaya çıkarır ve terk edilir; opsiyonel bırakıp eksikliği rozetle göstermek doğru dengedir.

---

### 6.10 Deneme Analizi

**Amaç:** Deneme verisini teşhise çevirmek. "Kaç net?" değil, "**neden** bu net ve **şimdi ne yapmalı**?"

**Otomatik analiz içeriği:** (1) Önceki denemelerle karşılaştırma — ders bazında net değişim okları; (2) hedef net açığı — toplam ve ders bazında; (3) boş/yanlış dengesi — risk analizi; (4) süre analizi (girildiyse); (5) konu ısı haritası (normalize kırılım girildiyse); (6) **aksiyon bloğu** — Insight Engine'in ürettiği 3 somut emir.

Her genel deneme sonrası bu analiz **türetilmiş bir deneme raporu** olarak `/analiz/rapor/deneme/[examId]` RSC sayfasında okunabilir (ayrı tablo yok — RT2-16; kaynak `exams` + `exam_subject_results` + `exam_topic_results`).

---

### 6.11 İstatistik

**Amaç:** Trendleri görünür kılmak — yalnızca karar değiştirebilecek grafiklerle.

| Grafik (Recharts, dynamic import) | Tip | Cevapladığı soru |
|---|---|---|
| Deneme net trendi (ders filtreli) | LineChart | Kuzey Yıldızı: netler yükseliyor mu? |
| Günlük soru hacmi | AreaChart (stacked) | Hacim hedefte mi, dağılım dengeli mi? |
| Ders doğruluk karşılaştırma (son 14 vs önceki 14) | BarChart (grouped) | Hangi ders düşüşte/yükselişte? |
| Çalışma ısı takvimi | Heatmap | Süreklilik nasıl? Boş gün var mı? |
| Hata nedeni dağılımı | PieChart | Yanlışlarım bilgiden mi dikkatten mi? |
| Ağırlık uyumu (plan-kümülatife karşı) | Bar | Çalışma payı plan hedefine uyuyor mu? |

**Kural:** Her grafiğin altında tek satır otomatik yorum + gerekiyorsa aksiyon linki. Yorumsuz grafik süse dönüşür ve Çekirdek Soru'yu geçemez. İstatistik yüzeyi, eski KPI göstergelerinin yerini almaz; davranışsal göstergeler Dashboard "Hafta Özeti"nde ve raporda yaşar (RT2-15).

---

### 6.12 Raporlar (Türetilmiş)

**Amaç:** Dağınık veriyi periyodik, okunabilir karar belgelerine dönüştürmek — **ayrı tablo veya generic renderer olmadan** (RT2-16).

**Rapor tipleri (hepsi okuma anında RSC olarak türetilir):**
1. **Haftalık rapor** — `/analiz/rapor/hafta/[isoHafta]`: `daily_metrics` + `exams` üzerinden hesaplanır. Haftanın KPI'ları, ders bazlı ilerleme, en iyi/en kötü 3 konu, açılan/çözülen yanlışlar, gelecek haftanın program önizlemesi ve odak önerileri.
2. **Deneme raporu** — `/analiz/rapor/deneme/[examId]`: 6.10 çıktısının kalıcı URL'i.
3. **Faz kapanış raporu** — `/analiz/rapor/faz/[faz]`: faz hedefleri vs gerçekleşme; faz bitince Dashboard'da tek bir "faz kapandı" bildirimi belirir.

**Gerekçe (RT2-16):** Rapor, `daily_metrics` snapshot'ının üstünde bir *görünüm*dür; materyalize etmek gereksiz makinedir (fazladan tablo + cron-writer + render katmanı). Türetme, weekly cron ihtiyacını tümüyle ortadan kaldırır (bkz. 21) ve RT2-07 risk yüzeyini küçültür. PDF dışa aktarım MVP dışıdır (Could).

---

### 6.13 Ayarlar

**Amaç:** Sistemin tüm ayarlanabilir parametrelerini tek yerde tutmak — ve başka hiçbir şeyi.

**Kapsam:** Sınav tarihi (V1), hedef net (toplam + ders bazlı), günlük soru hedefi varsayılanları, ders sınav ağırlıkları (V3), SR günlük tavanı (varsayılan 40), SR borç eşiği (varsayılan 15), tema (dark varsayılan / light), **veri yedekleme** — tek tık JSON dışa/içe aktarım (tüm tablolar; Storage foto senkronu ayrı, bkz. 21). Şifre değiştirme.

### 6.14 Çalışma Notlarım (S5 eklendi — Bölüm 4 amendmanı)

**Amaç:** `docs/content/` altında üretilmiş, production-kalite KPSS çalışma notlarını (Ham Not → Çalışma Notu → Konu Özeti → Workbook Kartları → Karıştırılan Bilgiler → Dikkat Edilecek Noktalar) uygulama içinden okunabilir kılmak. Bu modül içerik ÜRETMEZ/DÜZENLEMEZ; yalnızca zaten var olan `.md` dosyalarını render eder — `docs/content/` tek doğruluk kaynağı olarak kalır, uygulama hiçbir içeriği kopyalamaz/hardcode etmez.

**Kapsam:** Ders Listesi (`/notlar` — `docs/content/` altındaki her klasör bir ders) → Konu Listesi (`/notlar/[ders]` — klasördeki `.md` dosyaları, INDEX.md hariç, dosya adı sırasıyla) → Konu Sayfası (`/notlar/[ders]/[konu]` — markdown eksiksiz render + önceki/sonraki gezinme). Okuma ilerlemesi (son açılan ders/konu + scroll pozisyonu) yalnızca istemci tarafında (`localStorage`) tutulur — Bölüm 20 ilkesiyle simetrik ("sunucu verisi istemciye kopyalanmaz"), burada tam tersi de geçerlidir: bu saf istemci UI tercihi sunucuya/`settings`e taşınmaz.

**Bilinçli olarak yapılmayanlar (bu sprint):** Workbook/SR/Yanlış Defteri/Dashboard entegrasyonu (S5 kapsamı dışı — ileride bir konudan doğrudan Workbook kartı oluşturma gibi köprüler ayrı bir sprintte, gerçek ihtiyaç netleştiğinde eklenir; şimdiden placeholder/dead-UI eklenmedi — YAGNI). Arama, not alma/anotasyon, içerik düzenleme arayüzü — bunların hiçbiri istenmedi ve Bölüm 4'ün "not defteri" reddi (genel amaçlı, serbest not alma) bu modülde hâlâ geçerlidir; Çalışma Notlarım salt-okunurdur.

**Gerekçe (RT2 tarzı Red Team notu, S5):** Dizin taraması (hardcode dosya listesi yok) + `outputFileTracingIncludes` (Bölüm 23.2 ile aynı ruhla: sıfıra yakın istemci JS, react-markdown bir Server Component içinde render edilir) ile hem "içerik değişirse otomatik yansır" hem "gereksiz JS bundle'ı büyütülmez" ilkeleri birlikte korunur. Path traversal'a karşı slug doğrulaması (yalnızca `[a-zA-Z0-9_-]+`) uygulanır — kullanıcıdan gelen route param'ları asla doğrudan dosya sistemine geçirilmez.

> **Değerlendirme:** 14 modül amaç–kapsam–mantık üçlüsüyle tanımlandı (S5'te Çalışma Notlarım eklendi). RT2 turunda: konu SR oluşturma tanımlandı, çözülme mantığı tutarlılaştırıldı, düzeltme/undo eklendi, foto MVP-sonrasına indi, KPI Dashboard'a gömüldü, raporlar türetilmişe çevrildi, dinlenme/kaydırma eklendi. Sıradaki bölüm kalite çıtasını belirler.

---

## 7. Fonksiyonel Olmayan Gereksinimler

| Kategori | Gereksinim | Hedef |
|---|---|---|
| **Performans** | Dashboard ilk yükleme (LCP) | < 1,5 sn |
| | Quick Log kayıt (algılanan) | < 100 ms (optimistic update) |
| | Sayfa geçişleri | < 300 ms (RSC + prefetch) |
| **Güvenilirlik** | Veri kaybı toleransı | Düşük — **GitHub Actions nightly `pg_dump` + Storage senkronu (harici depo)** + tek-tık JSON dışa aktarım (RT2-01) |
| | Cron işlerinin idempotent olması | **Adım-seviyesinde** idempotent; aynı gece iki kez veya kısmi-timeout sonrası telafi çalışsa veri bozulmaz (RT2-06) |
| | Gün sınırı doğruluğu | Tüm tarih yazımları `app_today()` (TRT) üzerinden; gece verisi doğru güne düşer (RT2-03) |
| **Kullanılabilirlik** | Önemli aksiyonlar | ≤ 2 tık (Bölüm 17'de kanıtlanır) |
| | Düzeltilebilirlik | Her hızlı giriş geri-alınabilir/düzenlenebilir (RT2-04) |
| | Klavye + dokunmatik | Tekrar akışı ve Quick Log hem klavye hem dokunmatikle tam kullanılabilir (RT2-22) |
| | Responsive | 375 px (telefon) – 1440 px (masaüstü) |
| **Erişilebilirlik** | Kontrast | Dark temada WCAG AA |
| **Bakım** | Domain mantığı | Saf fonksiyonlar, %100 birim test (net, SR geçişleri, disiplin, hakimiyet, devir, R1–R8) |
| **Süreklilik** | 82 gün kesintisiz | Vercel + Supabase; nightly ping 7-gün inaktivite duraklamasını önler (RT2-01/V8) |

> **Değerlendirme:** Kalite çıtası ölçülebilir hedeflerle sabitlendi; "sıfır veri kaybı" sloganı, ücretsiz katmanda gerçekten elde edilebilir bir yedek stratejisiyle değiştirildi. Faz 1 tamam. Faz 2 veri modelini tasarlar.

---
---

# FAZ 2 — VERİTABANI TASARIMI

---

## 8. Veritabanı Tasarım İlkeleri

1. **3NF normalizasyon, pragmatik denormalizasyon:** Tüm işlem verisi normalize edilir. Tek istisna `daily_metrics` — bilinçli bir snapshot tablosudur. **Değişmezlik iki ayrı kavramdır (RT2-04):** (a) *formül-değişmezliği* — bir günün snapshot'ı, formül sonradan değişse bile o günkü formülle donmuş kalır; (b) *ham-veri-türevliği* — o günün ham kayıtları düzeltilir/silinirse ilgili günün snapshot'ı deterministik olarak **yeniden üretilir**. Snapshot "dondurulmuş rapor" değil, "ham veriden yeniden-türetilebilir görünüm"dür. Bu ikisi karıştırılmaz.
2. **Hesap veritabanında yaşar:** `net` gibi türetilmiş değerler generated column'dur. `completed_questions` gibi çift-yazıma açık türevler ise **hiç saklanmaz**, okuma anında `SUM`'dan türetilir (RT2-05).
3. **Her tabloda `user_id` — ama cron istisnası açıktır (RT2-07):** Her tablo `user_id uuid not null` taşır. Kullanıcı-bağlamlı server action'larda default `auth.uid()` kullanılabilir. **Cron/service-role yazımlarında `auth.uid()` NULL döner**; bu nedenle cron INSERT'lerinde `user_id = env.OWNER_USER_ID` **açıkça** verilir, asla default'a güvenilmez. RLS her tabloda uygulanır (Bölüm 12).
4. **Soft delete yok:** Silme gerçektir. Kullanıcı-tetikli düzeltme/silme akışları (study_sessions, wrong_answers) gerçek DELETE kullanır; kritik durum tabloları (`tasks`, `insights`) durum değişimi kullanır (`iptal`, `arsiv`).
5. **Zaman ve gün (RT2-03):** Tüm tablolarda `created_at`/`updated_at` (`timestamptz`). **Tüm `date` yazımları `app_today()` = `(now() AT TIME ZONE 'Europe/Istanbul')::date` üzerinden yapılır; çıplak `now()::date` / `CURRENT_DATE` yasaktır.** İlgili tabloların `date` default'ları bu ifadeye bağlanır. "Gün", cron'un çalıştığı an değil bu fonksiyonun döndürdüğü değerdir.
6. **Enum vs taksonomi ayrımı (RT2-18):** *Durum makineleri* (sonlu, kararlı: `task_status`, `sr_status`, `wa_status`, `insight_status`...) native PostgreSQL enum'dur. *İçerik-taksonomileri* (82 gün boyunca evrilebilecek: `mistake_reason`, `insight_type`) `text` + `check` kısıtıyla tutulur; değer eklemek/çıkarmak migration değil, tek satır check güncellemesidir — Eylül feature-freeze'inde deploy riski doğurmaz.
7. **Sabit taksonomi tabloları (RT2-20):** `subjects` seed'den sonra **sabittir, silinmez**. jsonb snapshot'larda subject_id'ye anahtarlı alanların (`per_subject`, `target_nets`, `mastery_components`) referans bütünlüğü bu kuralla garanti edilir (FK olmadan yetim anahtar oluşmaz).

## 9. Enum ve Taksonomi Tanımları

**Native enum'lar (durum makineleri):**

| Enum | Değerler | Kullanım |
|---|---|---|
| `subject_category` | `gy`, `gk` | subjects |
| `program_phase` | `temel`, `gelisim`, `deneme`, `taper`, `sinav` | program_days |
| `task_type` | `konu_calisma`, `soru_cozumu`, `tekrar`, `deneme`, `deneme_analizi`, `yanlis_analizi` | tasks |
| `task_status` | `bekliyor`, `tamamlandi`, `devredildi`, `iptal` | tasks |
| `difficulty` | `kolay`, `orta`, `zor` | wrong_answers |
| `wa_status` | `acik`, `cozuldu` | wrong_answers |
| `sr_ref_type` | `konu`, `yanlis` | sr_items |
| `sr_status` | `aktif`, `kalici`, `donduruldu` | sr_items |
| `review_result` | `unuttum`, `kismen`, `hatirladim` | sr_reviews |
| `exam_type` | `genel_deneme`, `gy_brans`, `gk_brans`, `konu_denemesi` | exams |
| `insight_severity` | `bilgi`, `uyari`, `kritik` | insights |
| `insight_status` | `aktif`, `okundu`, `cozuldu`, `arsiv` | insights |

**Taksonomiler (`text` + `check` — RT2-18):**

| Alan | İzin verilen değerler (check) | Kullanım |
|---|---|---|
| `mistake_reason` | `bilgi_eksigi`, `dikkat_hatasi`, `yorum_hatasi`, `islem_hatasi`, `sure_baskisi`, `isaretleme_hatasi` | wrong_answers |
| `insight_type` | `zayif_konu`, `dusus_trendi`, `yukselis_trendi`, `tekrar_birikimi`, `davranissal`, `sure_yonetimi`, `agirlik_sapmasi`, `devir_tikanmasi` | insights |

**Sayısal kısıt (enum değil):** `sr_step` → `smallint check in (1,3,7,14,30)`.

**Kaldırılan enum (RT2-16):** `report_type` — `reports` tablosu tümüyle kaldırıldığı için gereksiz.

## 10. Tablo Tasarımları

Toplam **14 tablo.** (`reports` ve `program_revisions` kaldırıldı — RT2-16, RT2-17.) Ortak kolonlar her tabloda tekrarlanmaz: `id uuid pk default gen_random_uuid()`, `user_id uuid not null` (default `auth.uid()`; cron'da açıkça `OWNER_USER_ID`), `created_at timestamptz default now()`, `updated_at timestamptz default now()`.

### 10.1 `settings` — Sistem Ayarları (tek satır)

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| exam_date | date | not null | Sınav tarihi (varsayılan 2026-10-04) |
| target_net_total | numeric(5,2) | not null | Hedef toplam net |
| target_nets | jsonb | not null | Ders bazlı hedef netler `{subject_id: net}` |
| daily_review_cap | smallint | default 40, check 10–100 | Günlük SR tavanı |
| sr_debt_threshold | smallint | default 15, check ≥ 0 | Buffer'a tekrar bloğu atama eşiği (6.7) |
| theme | text | default 'dark' | Tema tercihi |
| **Kısıt** | | `unique(user_id)` | Kullanıcı başına tek satır |

### 10.2 `subjects` — Dersler (seed sonrası sabit — 8/7)

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| name | text | not null, unique(user_id, name) | Ders adı |
| category | subject_category | not null | GY / GK |
| exam_question_count | smallint | not null, check > 0 | Sınavdaki soru sayısı |
| color | text | not null | UI renk anahtarı |
| sort_order | smallint | not null | Görüntüleme sırası |

### 10.3 `topics` — Konular

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| subject_id | uuid | fk → subjects, not null, on delete cascade | Bağlı ders |
| name | text | not null, unique(subject_id, name) | Konu adı |
| sort_order | smallint | not null | Program sırası |
| is_completed | boolean | default false | Konu anlatımı bitti mi (trg_topic_create_sr tetikleyicisi) |
| mastery_score | smallint | default 0, check 0–100 | Nightly cron yazar (3.3) |
| mastery_components | jsonb | | Skor bileşen dökümü (yeniden-türetilebilirlik) |

### 10.4 `program_days` — Program Günleri (82 satır seed)

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| date | date | not null, unique(user_id, date), default app_today() | Takvim günü (TRT) |
| day_number | smallint | not null, check 1–82 | Program günü numarası |
| phase | program_phase | not null | Faz etiketi |
| is_buffer | boolean | default false | Buffer günü mü (proaktif görev atanmaz) |
| is_exam_day | boolean | default false | Deneme günü mü |
| is_rest_day | boolean | default false | Kullanıcı dinlenme ilan etti mi (nötr gün — RT2-13/21) |
| note | text | | Gün notu |
| edited_at | timestamptz | | Kullanıcı düzenlemesi anı (erozyon görünürlüğü — RT2-17) |
| edit_note | text | | Kısa düzenleme gerekçesi |
| closed_at | timestamptz | | Gece kapanışının günü mühürlediği an (idempotency anahtarı) |

### 10.5 `tasks` — Görevler

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| program_day_id | uuid | fk → program_days, not null | Ait olduğu gün |
| subject_id | uuid | fk → subjects | İlgili ders (deneme görevlerinde null olabilir) |
| topic_id | uuid | fk → topics | İlgili konu (opsiyonel) |
| type | task_type | not null | Görev tipi |
| title | text | not null | Görev başlığı |
| target_questions | smallint | check ≥ 0 | Hedef soru sayısı (soru_cozumu için) |
| status | task_status | default 'bekliyor' | Durum makinesi (6.6) |
| carried_from_task_id | uuid | fk → tasks (self) | Devir zinciri |
| carry_count | smallint | default 0, check ≤ 2 | Devir sayısı sınırı |
| sort_order | smallint | not null | Gün içi öncelik |
| completed_at | timestamptz | | Trigger'la set edilir |
| cancel_note | text | check: status='iptal' ise not null | İptal gerekçesi zorunlu |
| **Kaldırıldı** | | | `completed_questions` — artık bağlı session'ların `SUM`'ından türetilir (RT2-05) |
| **Kısıt** | | `unique(user_id, carried_from_task_id, program_day_id)` (partial: carried_from_task_id not null) | Çift devir kopyasını engeller (RT2-06) |

### 10.6 `study_sessions` — Çalışma Kayıtları (Quick Log)

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| date | date | not null, default app_today() | Çalışma günü (TRT — RT2-03) |
| subject_id | uuid | fk → subjects, not null | Ders |
| topic_id | uuid | fk → topics | Konu (soru çözümünde Zod'da zorunlu) |
| task_id | uuid | fk → tasks | Bağlı görev (ilerleme buradan türetilir) |
| question_count | smallint | not null, check ≥ 0 | Çözülen soru |
| correct | smallint | check ≥ 0 | Doğru |
| wrong | smallint | check ≥ 0 | Yanlış |
| blank | smallint | check ≥ 0 | Boş |
| duration_min | smallint | check ≥ 0 | Opsiyonel süre |
| source | text | | Kaynak (UI'da son değer hatırlanır) |
| note | text | | Opsiyonel not |
| **Kısıt** | | check: correct + wrong + blank = question_count | Veri bütünlüğü |

*Not:* Kayıtlar kullanıcı tarafından düzenlenebilir/silinebilir (RT2-04); değişiklik ilgili günün snapshot'ını yeniden ürettirir (8.1, 21).

### 10.7 `wrong_answers` — Yanlış Defteri

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| subject_id | uuid | fk → subjects, not null | Ders |
| topic_id | uuid | fk → topics, not null | Konu (zorunlu) |
| photo_path | text | | Storage yolu — **opsiyonel, MVP-sonrası (RT2-14)** |
| source | text | | Soru kaynağı |
| difficulty | difficulty | not null default 'orta' | Zorluk |
| mistake_reason | text | not null, check (9. taksonomi) | Hata nedeni (RT2-18) |
| correct_reasoning | text | not null | "Doğrusu nasıl düşünülmeliydi" |
| tags | text[] | default '{}' | Serbest etiketler |
| status | wa_status | default 'acik' | Çözülme (yalnızca SR kanıtıyla değişir) |
| consecutive_correct | smallint | default 0 | Ardışık "hatırladım" sayacı (2 → cozuldu) |
| exam_id | uuid | fk → exams | Denemeden geldiyse bağlantı |

### 10.8 `sr_items` — Aralıklı Tekrar Maddeleri

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| ref_type | sr_ref_type | not null | konu / yanlis |
| topic_id | uuid | fk → topics | ref_type='konu' ise dolu |
| wrong_answer_id | uuid | fk → wrong_answers, unique | ref_type='yanlis' ise dolu |
| current_step | smallint | not null default 1, check in (1,3,7,14,30) | Merdiven adımı |
| next_review_date | date | not null | Sonraki tekrar günü (app_today tabanlı) |
| status | sr_status | default 'aktif' | aktif / kalici / donduruldu |
| lapse_count | smallint | default 0 | "Unuttum" sayısı |
| **Kısıt 1** | | XOR: (konu AND topic_id NOT NULL AND wrong_answer_id NULL) OR (yanlis AND wrong_answer_id NOT NULL AND topic_id NULL) | Referans bütünlüğü |
| **Kısıt 2** | | `unique(user_id, topic_id) where ref_type='konu' and status='aktif'` | Aktif konu maddesi tekilliği (RT2-09) |

### 10.9 `sr_reviews` — Tekrar Geçmişi

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| sr_item_id | uuid | fk → sr_items, not null, on delete cascade | Madde |
| reviewed_at | timestamptz | not null default now() | Tekrar anı |
| result | review_result | not null | unuttum / kismen / hatirladim |
| step_before | smallint | not null | Geçiş öncesi adım |
| step_after | smallint | not null | Geçiş sonrası adım |

### 10.10 `exams` — Denemeler

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| date | date | not null, default app_today() | Deneme tarihi |
| name | text | not null | Deneme adı |
| publisher | text | | Yayınevi |
| type | exam_type | not null | Deneme tipi |
| duration_min | smallint | check > 0 | Kullanılan süre |
| total_questions | smallint | not null | Toplam soru |
| note | text | | Serbest not |

### 10.11 `exam_subject_results` — Deneme Ders Sonuçları

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| exam_id | uuid | fk → exams, not null, on delete cascade | Deneme |
| subject_id | uuid | fk → subjects, not null | Ders |
| correct | smallint | not null, check ≥ 0 | Doğru |
| wrong | smallint | not null, check ≥ 0 | Yanlış |
| blank | smallint | not null, check ≥ 0 | Boş |
| **net** | numeric(5,2) | **GENERATED ALWAYS AS (correct − wrong/4.0) STORED** | Net — tek doğruluk kaynağı |
| **Kısıt** | | unique(exam_id, subject_id) | Ders başına tek satır |

### 10.12 `exam_topic_results` — Deneme Konu Kırılımı (opsiyonel giriş)

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| exam_id | uuid | fk → exams, not null, on delete cascade | Deneme |
| topic_id | uuid | fk → topics, not null | Konu |
| correct_count | smallint | default 0, check ≥ 0 | Konudaki doğru (RT2-11 — normalizasyon paydası) |
| wrong_count | smallint | default 0 | Konudaki yanlış |
| blank_count | smallint | default 0 | Konudaki boş |
| **Kısıt** | | unique(exam_id, topic_id) | Konu başına tek satır |

### 10.13 `insights` — İçgörüler

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| type | text | not null, check (9. taksonomi) | Kural kaynağı (RT2-18) |
| severity | insight_severity | not null | bilgi / uyari / kritik |
| title | text | not null | Tek cümlelik teşhis |
| body | text | not null | Açıklama + önerilen aksiyon |
| subject_id | uuid | fk → subjects | İlgili ders |
| topic_id | uuid | fk → topics | İlgili konu |
| status | insight_status | default 'aktif' | Yaşam döngüsü |
| rule_key | text | not null | Üreten kural (R1..R8) |
| dedupe_key | text | not null, unique(user_id, dedupe_key) | Tekrar üretim engeli |

### 10.14 `daily_metrics` — Günlük Metrik Snapshot'ları (yeniden-türetilebilir)

| Kolon | Tip | Kısıt | Açıklama |
|---|---|---|---|
| date | date | not null, unique(user_id, date) | Gün (app_today) |
| total_questions / total_correct / total_wrong / total_blank | smallint | not null default 0 | Gün toplamları |
| per_subject | jsonb | not null | Ders kırılımı `{subject_id: {q,c,w,b}}` |
| study_minutes | smallint | default 0 | Süreler toplamı |
| tasks_total / tasks_completed / tasks_carried | smallint | not null default 0 | Görev sayıları |
| reviews_due / reviews_done | smallint | not null default 0 | SR sayıları |
| is_neutral_day | boolean | not null default false | Buffer/dinlenme/sınav → disiplin hesaplanmaz (RT2-13) |
| discipline_score | smallint | **nullable**, check 0–100 | 3.4 formülü; nötr günde `null` |
| streak | smallint | not null | O gün itibarıyla seri (nötr gün kırmaz) |

*Not:* Bu snapshot bir günün ham kayıtlarından (`study_sessions`, `tasks`, `sr_reviews`) deterministik olarak **yeniden üretilebilir**. Ham veri düzeltilince ilgili gün `upsert on conflict (user_id, date)` ile tazelenir (8.1, RT2-04/06).

### 10.15 (Kaldırıldı) `reports`

RT2-16: Rapor `daily_metrics` + `exams`'ten okuma anında türetilir (6.12); ayrı tablo, jsonb `content` ve generic renderer kaldırıldı.

### 10.16 (Kaldırıldı) `program_revisions`

RT2-17: Enterprise before/after audit trail kaldırıldı; erozyon görünürlüğü `program_days.edited_at` + `edit_note` ile sağlanır (10.4).

## 11. İlişkiler, İndeksler, Constraint'ler ve Trigger'lar

### 11.1 İlişki Diyagramı

```
settings (1) ─── auth.users (1)
subjects (1) ──< topics (N)                          [subjects seed-sabit]
subjects (1) ──< study_sessions (N) >── (1) topics
program_days (1) ──< tasks (N) ──< tasks (devir zinciri, self-ref)
tasks (1) ──< study_sessions (N)                     [completed_questions = SUM türevi]
topics (1) ──< wrong_answers (N) >── (1) exams (ops.)
wrong_answers (1) ──1 sr_items ── topics (1) [XOR]
sr_items (1) ──< sr_reviews (N)
exams (1) ──< exam_subject_results (N)
exams (1) ──< exam_topic_results (N)                 [correct_count normalizasyonu]
insights >── subjects / topics (ops.)
daily_metrics  [ham kayıtlardan yeniden-türetilebilir snapshot]
```

### 11.2 İndeksler

| İndeks | Tablo | Gerekçe |
|---|---|---|
| `(user_id, next_review_date) WHERE status='aktif'` | sr_items | Günlük tekrar kuyruğu — en sıcak sorgu; partial |
| `(user_id, date)` | study_sessions, daily_metrics, program_days, exams | Tarih bazlı tüm okumalar |
| `(subject_id, date)` | study_sessions | Ders trend grafikleri |
| `(task_id)` | study_sessions | `completed_questions` SUM türevi (RT2-05) |
| `(user_id, status) WHERE status='acik'` | wrong_answers | Açık yanlış listesi; partial |
| `(program_day_id, status)` | tasks | Gün ekranı görev listesi |
| `(user_id, status, created_at DESC)` | insights | Aktif içgörü şeridi |
| `(exam_id)` | exam_subject_results, exam_topic_results | Deneme detay okuması |

**Ertelenen (RT2-20):** `GIN(tags)` MVP'den çıkarıldı; birkaç yüz satırda seq scan zaten anlıktır. Etiket araması gerçekten yavaşlarsa sonradan eklenir.

### 11.3 Trigger'lar

| Trigger | Tablo / Olay | Görev |
|---|---|---|
| `trg_set_updated_at` | Tüm tablolar / BEFORE UPDATE | `updated_at = now()` |
| `trg_wa_create_sr` | wrong_answers / AFTER INSERT | Otomatik `sr_items` (yanlis, step 1, next_review = app_today+1). Yanlış→tekrar zinciri elle kurulmaz |
| `trg_topic_create_sr` | topics / AFTER UPDATE | `is_completed` false→true olduğunda `sr_items` (konu, step 1, next_review = app_today+1); aktif konu maddesi zaten varsa oluşturmaz (idempotent — 10.8/Kısıt 2). **RT2-09** |
| `trg_task_completed_at` | tasks / BEFORE UPDATE | status → 'tamamlandi' olunca `completed_at = now()`; geri alınırsa null |
| `trg_wa_resolve` | sr_reviews / AFTER INSERT | ref_type='yanlis' ise: `hatirladim` → `consecutive_correct + 1` (2'ye ulaşınca wa `cozuldu`); **`kismen` VE `unuttum` → sayacı sıfırla** (gerçek ardışıklık); `unuttum` ayrıca wa'yı `acik` yapar. **RT2-10** |

**Bilinçli olarak trigger yapılmayanlar:** SR adım geçişi, disiplin/hakimiyet hesabı, devir işlemi ve snapshot yeniden-türetimi trigger değil, **test edilebilir uygulama kodudur** (server action + cron). Trigger yalnızca *veri bütünlüğü refleksleri* içindir.

> **Değerlendirme:** 14 tablo, ayrıştırılmış enum/taksonomi ve bütünlük refleksleri tanımlandı. RT2 turunda: cron user_id istisnası, app_today defaultları, devir tekilliği, konu-SR trigger'ı, çözülme sayacı düzeltmesi, correct_count, snapshot yeniden-türevi ve GIN ertelemesi işlendi. Kalan tek katman güvenlik.

---

## 12. Veritabanı Güvenliği (RLS)

1. **Kayıt kapalı:** Supabase Auth'ta signup devre dışı; tek hesap elle oluşturulur. E-posta + güçlü parola.
2. **RLS her tabloda açık:** Tek politika şablonu tüm tablolara uygulanır:

```sql
create policy "owner_all" on <tablo>
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());
```

3. **Cron ve RLS (RT2-07):** Cron **service-role** ile çalışır (RLS bypass). Bu bağlamda `auth.uid()` NULL'dur; cron kodu her INSERT/UPDATE'te `user_id = env.OWNER_USER_ID` set eder. Service-role anahtarı yalnızca cron rotalarındadır ve istemciye asla sızmaz.
4. **Storage (foto MVP-sonrası — RT2-14):** Foto özelliği devreye girdiğinde `wrong-answer-photos` bucket'ı **private**; erişim yalnızca kısa ömürlü signed URL ile. Boyut ≤ 5 MB, MIME `image/*`, istemcide sıkıştırma (hedef ≤ 300 KB). MVP'de foto yolu boş kalabilir; çekirdek yanlış döngüsü foto olmadan tam çalışır.
5. **Bağlantı katmanları:** Drizzle, Supabase pooled Postgres bağlantısını kullanır ve yalnızca sunucuda çalışır (`server-only`).

> **Değerlendirme:** Savunma iki katmanlı (uygulama + RLS); cron'un service-role gerçeği ve `auth.uid()` NULL istisnası açıkça ele alındı. Faz 2 tamam. Faz 3 arayüzü tasarlar.

---
---

# FAZ 3 — UI/UX TASARIMI

---

## 13. Tasarım Dili ve Görsel Sistem

**Hedef estetik:** Apple kalitesi = süsleme değil, **disiplinli sadelik.** Az renk, bol boşluk, güçlü tipografik hiyerarşi, anlamlı hareket. Uygulama günde 5–10 kez açılacak; göz yormamak işlevsel bir gerekliliktir.

### 13.1 Renk Sistemi (Dark-First)

| Token | Dark (varsayılan) | Kullanım |
|---|---|---|
| `background` | zinc-950 (#09090b) | Sayfa zemini |
| `card` | zinc-900 (#18181b) | Kart zemini; gölge yerine 1px `zinc-800` border |
| `foreground` | zinc-50 | Birincil metin |
| `muted-foreground` | zinc-400 | İkincil metin |
| `primary` | indigo-500 | Tek vurgu rengi |
| `success / warning / danger` | emerald-500 / amber-500 / rose-500 | Yalnızca anlam taşıyan durumlar |
| Ders renkleri | Bölüm 3.1 tablosu | Grafikler ve ders rozetleri; başka yerde kullanılmaz |

**Kural:** Renk süs değil bilgidir. Light tema aynı token setinin terslenmiş hâlidir.

### 13.2 Tipografi ve Boşluk

- **Font:** Geist Sans (Vercel varsayılanı — sıfır ek yük, mükemmel Türkçe desteği). Sayısal veriler için `tabular-nums`.
- **Ölçek:** 30/24/18 px başlıklar, 14 px gövde, 12 px yardımcı. Sayısal hero değerleri 36–48 px.
- **Boşluk:** 8 px taban ızgarası; kart iç boşluğu 20–24 px; köşe yarıçapı 12 px (kart), 8 px (buton/girdi).
- **shadcn/ui** bileşen tabanıdır: Button, Card, Dialog, Sheet, Tabs, Popover, Badge, Progress. (`Command`/komut paleti MVP'de kullanılmaz — Could, RT2-19.) Özel bileşenler yalnızca: DisiplinHalkası, HızlıGirişStepper'ı, IsıTakvimi, TekrarKartı.

## 14. Bilgi Mimarisi ve Navigasyon

### 14.1 Navigasyon Yapısı

```
Masaüstü: Sol sidebar (daraltılabilir)          Mobil: Alt tab bar (5 öğe)
├── Dashboard                                    ├── Dashboard
├── Günlük Çalışma        ◄ günün %80'i burada   ├── Günlük
├── Program                                      ├── (+) Hızlı Giriş  ◄ merkez FAB
├── Tekrarlar (rozet: bekleyen sayı)             ├── Tekrarlar
├── Yanlış Defteri                               └── Daha Fazla (sheet)
├── Denemeler
├── Çalışma Notlarım          ◄ S5 eklendi (Bölüm 4/6.14)
├── Analiz ▾ (Dersler, Konular, İstatistik, Raporlar)
└── Ayarlar
```

14 modül **9 navigasyon öğesine** sıkıştırıldı (S5 öncesi: 13 modül/8 öğe): Konular ders detayında da yaşar; Deneme Analizi deneme kaydının detayıdır; Görevler Günlük Çalışma'nın parçasıdır; **KPI göstergeleri Dashboard + Rapor'da** (ayrı öğe yok — RT2-15). **Gerekçe:** Navigasyon zihinsel modele göre kurulur, şemaya göre değil. Mobilde "Notlar" alt tab bar'daki 5 sabit yuvaya sığmadığından "Daha Fazla" sheet'inde yaşar (Bölüm 14.1 mobil düzeni değişmedi).

### 14.2 Global Öğeler

- **Üst çubuk (her sayfada):** `Sınava N gün · Faz: Deneme` + bugünkü disiplin mini halkası + Aktif İçgörü rozeti.
- **Global FAB (+):** Masaüstünde sağ altta, mobilde tab bar merkezinde. Menüsü: Soru Girişi / Yanlış Ekle / Deneme Ekle — üç veri giriş kapısı her yerden 2 tık.
- **Komut paleti (⌘K):** MVP-dışı (Could, RT2-19). FAB + 8-öğe navigasyon, tek kullanıcı için yeterli erişim sağlar.

## 15. Ekran Tasarımları

### 15.1 Dashboard

```
┌─ Üst çubuk: Sınava 92 gün · Faz: Temel · Disiplin ⭘78 ─────────────┐
┌─ Aktif İçgörü şeridi (varsa, amber zemin, kapatılabilir) ──────────┐
┌──────────────────────────────┬─────────────────────────────────────┐
│ BUGÜNÜN EMRİ (6 kol)         │ TEKRAR KUYRUĞU (6 kol)              │
│ 5 görev, öncelik sıralı      │ 12 madde bekliyor [Tekrarı Başlat]  │
│ [Güne Başla →]               │ 3'ü vadesi geçmiş (rose vurgu)      │
├──────────────┬───────────────┼──────────────────┬──────────────────┤
│ UNUTMA RİSKİ │ TREND         │ HAFTA ÖZETİ      │ DİSİPLİN         │
│ 3 konu       │ Tarih↘ Coğ↗   │ soru/görev/tekr. │ ⭘ + 7g seri      │
└──────────────┴───────────────┴──────────────────┴──────────────────┘
```

Düşen+Yükselen tek "Trend" kartında birleşti (RT2-19); "Hafta Özeti" eski KPI göstergelerini taşır (RT2-15). Mobilde aynı kartlar tek kolon.

### 15.2 Günlük Çalışma

Sol: görev listesi (checkbox + ilerleme çubukları [SUM türevi], devir rozetleri). Orta: Quick Log kartı — ders segmenti (bugünün planı ön-seçili), konu autocomplete, üç büyük stepper (D/Y/B, 44 px dokunmatik hedef), kaynak (son değer hatırlı), Kaydet (Enter). **Kayıt sonrası: "Son giriş: Matematik/Türev · 20 soru · Geri Al · Düzenle" satırı** (RT2-04). Sağ: bugünün tekrar özeti + günlük hedef çubukları. Form sıfırlanır ama ders/kaynak kalır (seri giriş < 40 sn).

### 15.3 Tekrar Akışı (Tam Ekran)

Dikkat dağıtıcı her şey gizlenir. Ortada tek kart: konu adı veya (foto varsa) yanlış görseli + "doğru düşünce" — **önce gizli; karta tap/tıklama ile açılır, boşluk tuşu yalnızca masaüstü kısayoludur** (RT2-22). Altta üç dokunmatik-dostu buton: Unuttum (1) / Kısmen (2) / Hatırladım (3). Üstte ilerleme: `7 / 12`. Kart geçişi 150 ms CSS slide. Oturum sonu özeti + Dashboard'a dönüş. **Hedef: 12 maddelik oturum < 5 dk.**

### 15.4 Yanlış Defteri

Üstte filtre çubuğu (ders, konu, neden, durum, etiket, arama). Kayıtlar kompakt kart ızgarası: (foto varsa küçük önizleme), konu, neden rozeti, durum. **Ekleme akışı (FAB → Yanlış Ekle):** tek dialog — ders+konu → neden (6 büyük buton, dropdown değil) → doğru düşünce → Kaydet. (Foto alanı MVP-sonrası — RT2-14.) Her kayıt **düzenlenebilir/silinebilir** (RT2-04). Hedef < 30 sn (metin-only).

### 15.5 Deneme Merkezi + Analiz

Deneme listesi: tarih, ad, tip, toplam net (büyük), mini ders kırılımı. **Ekleme:** tek sayfa form — meta üstte, altı ders satırı (D/Y/B stepper + otomatik net) — toplam net canlı; opsiyonel konu kırılımında **doğru+yanlış** girilir (RT2-11). Kaydet → Analiz sayfası (türetilmiş, kalıcı URL): hero net + hedef açığı, karşılaştırma tablosu, konu ısı haritası (normalize kırılım varsa) ve **Aksiyon Bloğu** (3 emir).

### 15.6 İstatistik / Raporlar

İstatistik: 6.11'deki 6 grafik, ikili kolon; her grafiğin altında tek satır otomatik yorum. Raporlar: türetilmiş RSC sayfaları (haftalık/deneme/faz) — ters kronolojik liste; detay okuma anında `daily_metrics`/`exams`'ten hesaplanır (RT2-16). (Ayrı KPI ekranı yok — RT2-15.)

> **Değerlendirme:** Üç veri-giriş ekranının hepsinde süre hedefi tanımlı (10 sn / 30 sn / 2 dk); tekrar akışı dokunmatikte de tam tanımlı; düzeltme/undo her giriş yüzeyinde. Faz 4 teknik iskeleti tanımlar.

## 16. Etkileşim ve Motion

Motion **CSS transition + skeleton** ile yapılır; JS animasyon kütüphanesi (Framer Motion) kullanılmaz — "sıfıra yakın istemci JS" performans iddiasıyla tutarlılık (RT2-19, 23.2).

| Bağlam | CSS efekti | Süre / Gerekçe |
|---|---|---|
| Sayfa geçişleri | Fade + 8px yukarı kayma | 200 ms — algılanan hız |
| Görev tamamlama | Checkbox + satırın yumuşak sönmesi | 250 ms — tek "ödül" efekti |
| Tekrar kartı geçişi | Yatay slide (transform) | 150 ms — ritim hissi |
| Disiplin halkası | SVG stroke-dashoffset dolum | 600 ms, günde 1 kez |
| Stepper değişimi | Sayının scale-pulse'ı | 100 ms — kaydedildi hissi |
| İçgörü şeridi | Yükseklik/opacity geçişi | 200 ms |

**Kural:** `prefers-reduced-motion` desteklenir; hiçbir efekt 600 ms'yi geçmez; loading'de spinner değil skeleton.

## 17. 2-Tık Kuralı Haritası

| Aksiyon | Yol | Tık |
|---|---|---|
| Soru çözümü girişi | FAB → form (Enter) | **2** |
| Yanlış ekleme | FAB → Yanlış Ekle | **2** |
| Son girişi geri alma | Günlük Çalışma → "Geri Al" | **1** |
| Girişi düzeltme | Günlük Çalışma → "Düzenle" | **2** |
| Tekrara başlama | Dashboard → "Tekrarı Başlat" | **2** |
| Görev tamamlama | Günlük Çalışma → checkbox | **1–2** |
| Deneme ekleme | FAB → Deneme Ekle | **2** |
| Dinlenme günü ilan etme | Program → gün → "Dinlenme İlan Et" | **2** |
| Bugünkü programı görme | Uygulamayı aç (Dashboard'da) | **1** |
| Zayıf konuları görme | Analiz → Konular | **2** |
| Deneme analizini görme | Deneme kaydında otomatik yönlendirme | **0** |

> **Değerlendirme:** UI/UX; dark-first sistem, 8 öğelik navigasyon, CSS-only motion, düzeltme/undo yüzeyleri ve kanıtlanmış 2-tık haritasıyla tamamlandı. Faz 4 teknik iskeleti tanımlar.

---
---

# FAZ 4 — MİMARİ

---

## 18. Genel Sistem Mimarisi

```
┌────────────────────────── VERCEL (Hobby) ─────────────────────────┐
│  Next.js 15 (App Router)                                          │
│  OKUMA: React Server Components ──► Drizzle ─┐                    │
│  YAZMA: Server Actions (Zod doğrulamalı) ────┤                    │
│  CRON:  /api/cron/nightly  (yalnızca gece)   ┤  (weekly kaldırıldı│
│         Hobby jitter'lı + telafi birincil    │   — rapor türetilir)│
│  İstemci: Zustand (UI state) + TanStack Query│                    │
└──────────────────────────────────────────────┼────────────────────┘
                                               ▼
┌────────────────────────── SUPABASE (Free) ────────────────────────┐
│  PostgreSQL (RLS açık) · Auth (signup kapalı)                     │
│  Storage: wrong-answer-photos (private, signed URL) [MVP-sonrası] │
└──────────────────────────────┬────────────────────────────────────┘
                               ▼
┌──────────────────── GITHUB ACTIONS (yedek + canlı tutma) ─────────┐
│  Nightly: pg_dump → sıkıştır → harici artifact/depo               │
│           + Storage foto senkronu + DB ping (7-gün duraklama önle) │
└────────────────────────────────────────────────────────────────────┘
```

**Üç temel mimari karar:**

1. **Okumalar RSC'de:** Dashboard, listeler, analiz ve **raporlar** sunucuda Drizzle ile sorgulanır ve HTML olarak iner. Raporlar ayrı tabloda materyalize edilmez, okuma anında türetilir (RT2-16).
2. **Yazmalar Server Action'da:** Her mutasyon `Zod parse → domain fonksiyonu → Drizzle transaction → revalidatePath`. API route katmanı (cron hariç) yoktur.
3. **Etkileşim adaları TanStack Query'de:** Quick Log, tekrar akışı ve deneme formu istemci bileşenidir; optimistic update + hata geri alma sağlar. Zustand yalnızca UI durumu tutar; sunucu verisi Zustand'a kopyalanmaz.

## 19. Dizin Yapısı ve Katmanlar

```
src/
├── app/
│   ├── (auth)/giris/
│   ├── (app)/                        # Korumalı (middleware auth)
│   │   ├── page.tsx                  # Dashboard
│   │   ├── gunluk/                   # Günlük Çalışma (undo/düzelt dahil)
│   │   ├── program/                  # Program + dinlenme/kaydırma
│   │   ├── tekrarlar/                # SR kuyruğu + tam ekran akış
│   │   ├── yanlislar/                # Yanlış Defteri (metin-only MVP)
│   │   ├── denemeler/[id]/analiz/
│   │   ├── analiz/                   # Dersler, Konular, İstatistik, Raporlar(türetilmiş)
│   │   │   └── rapor/{hafta,deneme,faz}/[key]/   # RSC rapor sayfaları (tablosuz)
│   │   ├── notlar/[ders]/[konu]/     # S5 — docs/content/ runtime okuma, DB'siz
│   │   └── ayarlar/
│   └── api/cron/nightly/route.ts     # tek cron (weekly yok)
├── domain/                           # ★ Saf iş mantığı — framework'süz, %100 test
│   ├── net.ts
│   ├── sr.ts                         # Merdiven geçiş + çözülme sayacı (kismen sıfırlar)
│   ├── mastery.ts                    # Normalize deneme bileşeni + ağırlık yeniden dağıtımı
│   ├── discipline.ts                 # Sıfır-payda nötr gün mantığı
│   ├── carryover.ts                  # Devir + tekillik + dinlenme taşıma
│   ├── report.ts                     # daily_metrics'ten rapor türetme
│   └── insight-rules.ts              # R1–R8 (R7 faz-farkında)
├── actions/
├── db/
│   ├── functions/app_today.sql       # (now() AT TIME ZONE 'Europe/Istanbul')::date
│   └── seed/master-program-v3.json
├── components/  ├── lib/  └── stores/
```

**Katman kuralı:** `domain/` hiçbir şeyi import edemez (React/Drizzle/next yok). Actions ve cron domain'i çağırır; asla tersi değil.

## 20. Veri Akışı ve State Yönetimi

**Quick Log kaydı (uçtan uca):**

```
1. İstemci: form → Zod → TanStack mutation
2. Optimistic: günlük hedef + görev ilerleme çubuğu anında güncellenir
3. Server Action: Zod parse → transaction:
     a. study_sessions INSERT (date = app_today())
     b. bağlı task varsa: SUM(question_count) hesapla → hedefe ulaştıysa
        status='tamamlandi' (trigger completed_at yazar)
        [completed_questions KOLONU YOK — SUM'dan türetilir, RT2-05]
4. revalidatePath('/gunluk', '/')
5. "Son giriş · Geri Al · Düzenle" satırı belirir (RT2-04)
6. Hata → optimistic geri alınır + toast (form değerleri korunur)
```

**Düzeltme/silme akışı:** study_sessions veya wrong_answers düzenlenir/silinirse → transaction sonrası ilgili günün `daily_metrics` snapshot'ı `report.ts`/`discipline.ts` ile **yeniden türetilir ve upsert edilir** (8.1).

Tekrar akışı istisnası: geçişler yerelde biriktirilir, her karttan sonra tekil action ile yazılır (ağ hatasında kuyruklanır) — ritim ağa kurban edilmez.

## 21. Arka Plan İşleri (Cron) ve Yedekleme

### 21.1 Tek Cron: Gece Kapanışı

| İş | Zamanlama | Adımlar (her biri ayrı idempotent) |
|---|---|---|
| **Gece kapanışı** `/api/cron/nightly` | Gece penceresi (Hobby: saat-içi jitter, kesin saat garanti edilmez — RT2-02) | 1) Devir (koşullu: `unique(carried_from_task_id, program_day_id)` — çift kopya yok) → 2) `daily_metrics` upsert on conflict(date) → 3) hakimiyet (ağır adım) → 4) SR kuyruğu önceliklendirme + borç eşiği aşılırsa buffer'a tekrar bloğu → 5) Insight R1–R8 → 6) `program_days.closed_at` mühürle |

**Tasarım kuralları:**
1. **Adım-seviyesi idempotency (RT2-06):** Her adım kendi başına idempotent (devirde tekillik kısıtı, snapshot'ta upsert, mühürde koşul). Job 4. adımda 30 sn timeout'a girse bile telafi çift devir üretmez.
2. **Telafi birincildir (RT2-02):** Cron *en geç tetikleyici*dir. Her sabah ilk sayfa yüklemesinde "dün kapandı mı?" kontrolü kapanışın **yalnızca hafif adımlarını** (devir, snapshot, mühür) idempotent çalıştırır. **Ağır hakimiyet hesabı telafi kritik-yolundan çıkarılır**; bir sonraki gerçek cron'a bırakılır (kötü LCP + timeout riskini önler).
3. **user_id (RT2-07):** Tüm cron INSERT/UPDATE'leri `user_id = env.OWNER_USER_ID` ile yazar.
4. **Gün tanımı (RT2-03):** Kapatılan "dün", cron'un çalıştığı an değil `app_today() − 1`'dir.
5. **Güvenlik:** `CRON_SECRET` header doğrulaması olmadan çalışmaz.

**Weekly cron kaldırıldı (RT2-16):** Haftalık/faz raporları türetilmiş RSC sayfalarıdır (6.12); yazılacak bir şey olmadığı için kaçabilecek bir haftalık cron da yoktur. "Rapor sessizce üretilmedi" hata modu yapısal olarak elenmiştir.

### 21.2 Yedekleme (GitHub Actions — RT2-01)

| İş | Zamanlama | Görev |
|---|---|---|
| **Nightly yedek + canlı tutma** | Her gece (GitHub Actions cron — Vercel Hobby'den bağımsız) | `pg_dump` → sıkıştır → harici artifact/depo (restore-edilebilir SQL); Storage foto senkronu (ayrı); hafif DB ping (7-gün inaktivite duraklamasını önler) |

Ek olarak Ayarlar'dan tek-tık JSON dışa/içe aktarım (kullanıcı-tetikli anlık yedek). "Sıfır veri kaybı" sloganı yerine: *kendi kontrolümüzdeki, gerçekten restore-edilebilir günlük yedek.*

## 22. Insight Engine Mimarisi

**Karar:** Kural tabanlı çekirdek + opsiyonel LLM anlatı katmanı (MVP dışı). Tespit deterministik TS/SQL kurallarıyla; LLM yalnızca ifadeyi insanileştirir.

| Kural | Koşul (nightly) | İçgörü | Şiddet |
|---|---|---|---|
| R1 Zayıf konu | Konuda son 50 soruda doğruluk < %60 (min 20) | "X'te hedefli set" + tek tık görev | uyari |
| R2 Düşüş | Derste son 3 genel deneme neti ardışık düşüşte | "Y'de 3 denemedir düşüş" | kritik |
| R3 Yükseliş | Derste son 3 deneme neti ardışık artışta | Pozitif pekiştirme | bilgi |
| R4 Tekrar birikimi | Vadesi geçmiş SR > 10 | "Tekrar borcu birikiyor" | uyari |
| R5 Davranışsal | Derste son 14 gün yanlışlarında tek neden ≥ %50 (min 8) | Nedene özel tavsiye | uyari |
| R6 Süre | Son 2 genel denemede süre aşımı/dengesizliği | "Süre stratejini gözden geçir" | uyari |
| **R7 Ağırlık sapması (RT2-08)** | Çalışma payı, **programın o güne kadarki kümülatif hedefinden** > 6 puan sapıyorsa | "Plan seni %X dedi, %Y yaptın" | **Temel fazda `bilgi`; Gelişim'den sonra `uyari`; yalnızca kalıcı büyük sapmada `kritik`** |
| R8 Devir tıkanması | Görev 2. kez devretti | "Görevi böl veya iptal et" | uyari |

**R7 gerekçesi (RT2-08):** Referans, çıplak sınav ağırlığı değil kümülatif plan hedefidir; ölçüm penceresi 14-gün değil "plana-kadar"dır; Temel fazda `kritik` kapalıdır. Böylece araç, v3 doğrulanmış programını "kritik" alarmla sabote etmez (ilke 5) ve alarm körlüğü oluşmaz.

**Yaşam döngüsü:** Her kural deterministik `dedupe_key` üretir (ör. `R1:topic:{id}:2026-W34`). Koşul kalkınca içgörü otomatik `cozuldu`; kullanıcı `okundu`/`arsiv` yapabilir. Dashboard şeridi yalnızca en yüksek şiddetli aktif içgörüyü gösterir.

## 23. Güvenlik, Performans ve Hata Yönetimi

### 23.1 Güvenlik Katmanları

| Katman | Önlem |
|---|---|
| Kimlik | Supabase Auth, signup kapalı, güçlü parola, oturum çerezleri httpOnly/secure |
| Yetki | Middleware ile `(app)` korunur; RLS ikinci hat |
| Girdi | Her server action Zod ile parse eder; ham FormData asla DB'ye dokunmaz |
| Sırlar | `DATABASE_URL`, `SUPABASE_SERVICE_ROLE`, `CRON_SECRET`, `OWNER_USER_ID` yalnızca Vercel/Actions env; `NEXT_PUBLIC_` sadece anon key'de |
| Depolama | (Foto devredeyken) private bucket + signed URL, MIME/boyut kısıtı |
| **Yedek (RT2-01)** | **GitHub Actions nightly `pg_dump` + Storage senkronu (harici, restore-edilebilir)** + tek-tık JSON dışa aktarım; nightly ping 7-gün duraklamayı önler |

### 23.2 Performans Stratejileri

RSC ile sıfıra yakın istemci JS (grafik sayfaları hariç). **JS animasyon kütüphanesi yok; CSS transition** (RT2-19 — bu, "sıfıra yakın istemci JS" iddiasıyla tam tutarlı). Recharts yalnızca analiz rotalarında dynamic import; sıcak sorgular indeksli (11.2); `next/image` + skeleton'lar; Dashboard sorguları tek RSC'de paralel `Promise.all`. Ağır hakimiyet hesabı yalnızca gerçek cron'da (telafi yolunda değil).

### 23.3 Hata Yönetimi

- Server action'lar tiplenmiş sonuç döner: `{ ok: true, data } | { ok: false, error }`.
- Mutasyon hatasında optimistic geri alma + form korunması + **son-giriş undo** (veri asla kaybolmaz).
- Cron hataları adım bazlı loglanır; bir adımın hatası diğerlerini durdurmaz (her adım kendi try/catch + idempotent); telafi güvenlik ağıdır.
- Global `error.tsx` + `not-found.tsx`.

> **Değerlendirme:** Mimari; RSC-okuma / action-yazma / tek-idempotent-cron üçgeni, türetilmiş raporlar, harici yedek, faz-farkında içgörü motoru ve app_today gün tanımıyla tamamlandı. Faz 5, 11 günlük yolu planlar.

---
---

# FAZ 5 — UYGULAMA YOL HARİTASI

---

## 24. MVP Tanımı ve Öncelik Matrisi

**Acımasız gerçek (V5):** Program 15 Temmuz'da başlıyor; ~10 gün var ve geliştirici aynı zamanda öğrenci. Tek hedef: **15 Temmuz sabahı, günün programını gösteren, çalışmayı kaydeden ve düzeltilebilir bir uygulama.** Mükemmellik sonradan, uygulama kullanılırken inşa edilir.

**MUST daraltıldı (RT2-14):** Foto pipeline'ı en pahalı, çekirdek döngüye en az katkılı parçaydı; MUST'tan çıkarıldı. Kurtulan bütçe RT2-04 (düzeltme/undo) ve RT2-09 (konu SR) gibi çekirdek eksiklere kaydırıldı.

| MoSCoW | Kapsam |
|---|---|
| **Must (15 Tem'e kadar)** | Auth + tek hesap; şema + seed (v3 program); `app_today()` fonksiyonu; Dashboard v1 (Bugünün Emri + geri sayım + tekrar kuyruğu + Hafta Özeti); Günlük Çalışma + Quick Log **+ undo/düzenle/sil**; görev durumları + gece devri (tekillik kısıtlı); **konu SR (trg_topic_create_sr) + yanlış SR** + tam ekran akış + geçişler (kismen-sıfırlar); **Yanlış Defteri metin-only** (foto YOK); nightly cron (adım-idempotent + telafi + OWNER_USER_ID); **GitHub Actions nightly pg_dump + ping**; dinlenme günü ilanı |
| **Should (Temel faz içinde)** | Deneme Merkezi + analiz (normalize kırılım); Dersler/Konular + hakimiyet; Insight R1–R4 + **R7 faz-farkında**; İstatistik ilk 3 grafik; disiplin skoru; program kaydırma (çok-günlük); **Yanlış Defteri foto** |
| **Could (Gelişim fazına kadar)** | Insight R5–R8; türetilmiş faz/haftalık rapor sayfaları; ısı takvimi; komut paleti; light tema; PDF dışa aktarım |
| **Won't (asla)** | Bölüm 4'teki reddedilenler + LLM anlatı + `reports` tablosu + `program_revisions` audit trail + JS animasyon kütüphanesi |

**Gerekçe:** Must seti, geri besleme döngüsünün minimum *ama bütünlüğü korunmuş* kapalı hâlidir: program emreder → giriş ölçer *(ve düzeltilebilir)* → SR korur *(konu + yanlış)* → devir/dinlenme disipline eder → gerçek yedek veriyi korur.

## 25. Sprint Planı ve Takvim

| Sprint | Tarih | Teslimat | Çıkış kriteri |
|---|---|---|---|
| **S0 — İskelet** | 5–6 Tem | Repo, Next.js 15 + Tailwind + shadcn, Supabase projesi, Drizzle şema + migration, `app_today()`, RLS, auth + middleware, tema token'ları, GitHub Actions yedek iskeleti | Giriş yapılabiliyor; boş kabuk deploy'da; ilk pg_dump alınıyor |
| **S1 — Program & Yürütme** | 7–10 Tem | v3 → JSON script + seed, Program ekranları + dinlenme ilanı, Günlük Çalışma + Quick Log **+ undo/düzelt/sil**, görev durum makinesi | Bugünün görevleri görünüyor; giriş < 10 sn; yanlış giriş geri-alınabiliyor |
| **S2 — Hafıza & Komuta** | 11–14 Tem | SR motoru + tam ekran akış (konu+yanlış SR, kismen-sıfırlar), Yanlış Defteri **metin-only** + trigger'lar, nightly cron (adım-idempotent + telafi), Dashboard v1 | **15 Tem sabahı canlı** — Must tamam; **foto olmadan yanlış döngüsü tam çalışıyor**; iki kez çalışan cron tek sonuç veriyor |
| **S3 — Ölçüm** | 15–24 Tem | Deneme Merkezi + Analiz (normalize kırılım), Dersler/Konular + hakimiyet, disiplin (günde ≤ 1,5 sa geliştirme) | İlk denemeler tam analizle kaydediliyor |
| **S4 — Zekâ** | 25 Tem – 9 Ağu | Insight R1–R8 (R7 faz-farkında), İstatistik grafikleri, türetilmiş raporlar, foto (Should) | Dashboard içgörü üretiyor; raporlar türetiliyor |
| **S5 — Cila** | Ağustos, boş vakit | Could kalemleri, hata düzeltmeleri | Eylül'de geliştirme **durur** |

**S3 sonrası altın kural:** Geliştirme yalnızca buffer/dinlenme alanlarında. Eylül feature-freeze — enum yerine text+check seçimi (RT2-18) sayesinde taksonomi ayarı bile deploy riski olmadan yapılabilir.

## 26. Test Stratejisi ve Kabul Kriterleri

### 26.1 Test Piramidi

| Seviye | Araç | Kapsam |
|---|---|---|
| Birim (**zorunlu, %100**) | Vitest | `domain/` tamamı: net; SR geçiş makinesi (tüm sonuç×adım + **kismen-sıfırlama** senaryosu); devir kuralları (2 sınır); disiplin (**sıfır-payda nötr gün**); hakimiyet (**normalize + eksik-veri yeniden dağıtımı**); R1–R8 (**R7 faz-farkında**); rapor türetme |
| Entegrasyon | Vitest + test DB | Quick log transaction'ı (**SUM türevi, çift-say yok**); deneme kaydı; trigger'lar (yanlış→SR, **konu→SR**, çözülme); **cron INSERT'leri doğru OWNER_USER_ID ile**; **nightly idempotency (iki kez + kısmi-timeout sonrası tek sonuç, çift devir yok)**; düzeltme sonrası snapshot yeniden-türevi |
| E2E (4 mutlu yol) | Playwright | Giriş→Dashboard, Quick Log **+ undo**, tekrar oturumu, deneme→analiz |

**Gerekçe:** Test bütçesi matematiğin ve bütünlüğün doğruluğuna harcanır — yanlış net, kaçan SR, çift devir veya zehirlenen snapshot uygulamanın varlık sebebini yok eder.

### 26.2 Definition of Done

1. Domain mantığı birim testli, 2. Zod şeması istemci+sunucu, 3. **Mobil (375 px) ve masaüstünde kontrol — tekrar akışının tap-ile-açılması dahil (RT2-22)**, 4. Dark kontrast, 5. Boş/hata/yükleme durumları, 6. İlgili 2-tık kuralı geçerli, 7. **Veri girişi ise: undo/düzelt/sil çalışıyor ve snapshot yeniden-türetiliyor (RT2-04)**.

## 27. Riskler ve Azaltma Stratejileri

| # | Risk | Olasılık | Etki | Azaltma |
|---|---|---|---|---|
| R-1 | Geliştirmenin çalışma süresini yemesi | Yüksek | Kritik | S3+ günlük 1,5 sa tavanı; Eylül freeze; **daraltılmış Must (foto çıktı — RT2-14)** |
| R-2 | Kapsam kayması | Yüksek | Yüksek | Çekirdek Soru + Bölüm 4 sözleşmedir; yeni fikirler "sınav sonrası" |
| R-3 | Veri girişinin terk edilmesi | Orta | Kritik | 10 sn Quick Log S1'de kronometreyle doğrulanır; metin-only yanlış girişi |
| R-4 | **Veri kaybı** | Düşük | Kritik | **GitHub Actions nightly pg_dump + Storage senkronu (restore-edilebilir) + JSON export (RT2-01)**; kritik mutasyonlar transaction'lı |
| R-5 | **SR kuyruğu şişip bunaltması / starvation** | Orta | Yüksek | 40 tavan + önceliklendirme + **borç eşiğinde buffer'a tekrar bloğu (RT2-12)**; R4 erken uyarır |
| R-6 | **Cron aksaması / kısmi-timeout ile bozuk gün** | Orta | Orta | **Adım-idempotent cron + telafi birincil + devir tekilliği (RT2-02/06)**; ağır adım telafi-dışı |
| R-7 | v3 → JSON dönüşüm hatası | Orta | Yüksek | Script sayısal doğrulamalar (gün=82, görev toplamları, ders kotaları v3 ile karşılaştırma) + seed önizleme |
| R-8 | **Gün sınırı / TRT hatası** | Orta | Yüksek | **Tüm date yazımları `app_today()`; çıplak now()::date yasak (RT2-03)**; birim test |
| R-9 | **Aracın doğrulanmış programı sabote etmesi** | Orta | Yüksek | **R7 faz-farkında (kümülatif plan hedefi, Temel'de kritik kapalı — RT2-08)** |

## 28. Kapanış ve Sonraki Adım

Bu doküman KPSS OS'un tüm tasarım kararlarını gerekçeleriyle sabitledi ve RT2 turunun yedi bloklayıcısı ile diğer 15 bulgusunu tek tutarlı mimaride çözdü. Sistem tek döngüye hizmet ediyor: *program emreder → sürtünmesiz ama düzeltilebilir ölçüm → deterministik analiz → hedefli düzeltme.*

**Kod öncesi çözülen 7 bloklayıcı (RT2 kapanış listesi):**
1. RT2-01 — Gerçek yedek: GitHub Actions pg_dump + ping (Must).
2. RT2-04 — Düzenle/sil + undo + yeniden-türetilebilir snapshot (Must).
3. RT2-07 — Cron'da `OWNER_USER_ID` (default auth.uid() yasak).
4. RT2-03 — `app_today()` ile TRT gün sınırı.
5. RT2-06 — Adım-idempotent cron + devir tekilliği.
6. RT2-08 — R7 faz-farkında (program sabotajı önlendi).
7. RT2-09 — `trg_topic_create_sr` (konu SR tanımlandı).

**Onay bekleyen kararlar (kod öncesi son kontrol):**
1. SR modeli: sabit merdiven — 6.7
2. Yanlış çözülme: 2 ardışık olumlu tekrar (kismen sıfırlar) — 6.8
3. Devir sınırı 2 + dinlenme/kaydırma esnekliği — 6.3/6.6
4. Puan tahmini yok, hedef net var — V7
5. Daraltılmış Must (foto Should) + 15 Temmuz canlı hedefi — 24–25
6. Yedek stratejisi: GitHub Actions (platform vaadi değil) — 21.2

Bu kararlar onaylandığında **S0 başlar.** Tek satır kod, bu onaydan önce yazılmayacak.

---

*KPSS OS — Architecture Final v1.0 · 5 Temmuz 2026. RT2 turu (RT2-01…22) uygulanmış, çelişkileri giderilmiş tek mimari. "İyi bir mimarinin sınavı, iyi gününde değil, en kötü gününde ne yaptığıdır."*
