# KPSS OS — 82 Günlük Görev Dağıtım Tasarımı v1.0

| Alan | Bilgi |
|---|---|
| **Amaç** | 82 günün, kilitli 104 konuya ve faz yapısına **nasıl bağlanacağının** kural modeli |
| **Girdiler (kilitli)** | Konu Listesi v1.0 (104 konu) · Veri Modeli v1.1 · Architecture Final v1.0 (faz/ağırlık/SR) |
| **Kapsam** | YALNIZCA dağıtım TASARIMI: kurallar, matrisler, hacim bantları, gün arketipleri, şema eşleme |
| **Bu belge DEĞİLDİR** | 82 günün içeriği · seed · kod · JSON export — hiçbiri **üretilmedi** |
| **Sonraki adım** | Bu tasarım onaylanınca 82 günün somut görevleri yazılır (yine seed değil) |
| **Durum** | İnceleme bekliyor |

---

## 1. Tasarım İlkeleri (mimariden türer)

1. **Program kutsal ama esnek (İlke 5):** dağıtım deterministik bir omurgadır; sapma silinmez, devir/buffer/dinlenme ile emilir.
2. **Faz-yapılıdır (3.5, RT2-08):** herhangi bir 14-günlük pencere sınav ağırlığından **bilinçle** sapabilir; kontrol **program-geneli** yapılır (±6 puan) ve R7 **kümülatif plan hedefine** göre ölçer.
3. **Konu-bitirme Temel'e aittir (3.5):** `is_completed` false→true geçişleri Temel fazında yoğunlaşır; her geçiş runtime'da konu-SR zincirini tetikler (`trg_topic_create_sr`).
4. **SR merdiveni sabittir (6.7):** 1/3/7/14/30. Seed SR maddesi üretmez; yalnızca her aktif güne bir `tekrar` bloğu koyar; maddeler runtime'da birikir, tavan `daily_review_cap`.
5. **Sürdürülebilirlik (3.4 gerekçesi, v3 denetimi):** fazla soru bonus vermez; hacim rampası aşırı yüklenmeyi değil, programa uyumu ödüllendirir.
6. **v3 denetimi korunur:** Tarih az-çalışma / Matematik fazla-ağırlık bulgusu düzeltilir (bkz. 4).

---

## 2. Takvim İskeleti

82 takvim günü = 81 çalışma günü + 1 sınav günü. Faz gün sayıları sabit (mimari 3.5):

| Faz | Gün aralığı | Takvim günü | Karakter |
|---|---|---|---|
| Temel | 15 Tem – 23 Ağu | 40 | Konu bitirme + zorunlu GK kotaları |
| Gelişim | 24 Ağu – 13 Eyl | 21 | Soru hacmi artışı + branş denemeleri |
| Deneme | 14 Eyl – 27 Eyl | 14 | Genel deneme yoğunluğu + analiz |
| Taper | 28 Eyl – 3 Eki | 6 | Yük azaltma + kritik tekrar + yanlış turu |
| Sınav | 4 Eki | 1 | Görev yok; "başarılar" |
| **Toplam** | | **82** | |

### 2.1 Buffer Günü Kadansı (tasarım parametresi)

Buffer günleri **boştur** (K8) ve devir/SR borcunu emer. Kadans, yoğun fazlarda tükenmeyi önlemek için tanımlanır:

| Faz | Önerilen buffer | Gerekçe |
|---|---|---|
| Temel (40) | 5 | ~8 günde 1; konu yükü en ağır burada |
| Gelişim (21) | 3 | ~7 günde 1; hacim rampası |
| Deneme (14) | 0–1 | Analiz günleri doğal tampon |
| Taper (6) | 0 | Zaten hafif |
| **Toplam buffer** | **~8–9** | Aktif çalışma günü ≈ 72–73 |

> Buffer gün *numaraları* 82 gün yazılırken sabitlenecek; bu tasarım yalnızca kadansı ve toplamı belirler. **Karar 3 (bkz. 12).**

### 2.2 Dinlenme Günü (seed dışı)

Seed dinlenme günü yazmaz (K7). Planlı toparlanma = buffer. `is_rest_day` yalnızca runtime'da `declareRestDay` ile doğar (hastalık/kriz). Bu tasarım dinlenme günü **planlamaz**.

---

## 3. Faz × Görev Tipi Yoğunluk Matrisi

● yoğun · ◐ orta · ○ az · — yok

| Görev tipi | Temel | Gelişim | Deneme | Taper |
|---|:---:|:---:|:---:|:---:|
| `konu_calisma` | ● | ○ (kalan/zayıf) | — | — |
| `soru_cozumu` | ◐ | ● | ◐ | ○ |
| `tekrar` | ◐ (artan) | ● | ● | ● (kritik) |
| `deneme` | — | ◐ (branş) | ● (genel) | ○ (1 kontrol) |
| `deneme_analizi` | — | ◐ | ● | ○ |
| `yanlis_analizi` | ○ | ◐ | ● | ● (yanlış defteri turu) |

---

## 4. Ders Soru Payı Hedefleri (program-geneli)

`soru_cozumu` + deneme sorularının **program-geneli** ders dağılımı hedefi. Sınav ağırlığına ±6 puan içinde kalır (RT2-08) ve v3 denetimini düzeltir:

| Ders | Sınav ağırlığı | **Hedef pratik payı** | Sapma | Denetim notu |
|---|:---:|:---:|:---:|---|
| Türkçe | %25 | %25 | 0 | — |
| Matematik | %25 | %24 | −1 | v3: fazla ağırlıklıydı → hafif düşür |
| Tarih | %22,5 | %22 | −0,5 | v3: az çalışılıyordu (~%17) → ağırlığına çek |
| Coğrafya | %15 | %15 | 0 | — |
| Vatandaşlık | %7,5 | %8 | +0,5 | Tam-net dersi; hafif artır |
| Güncel | %5 | %6 | +1 | Süreklilik payı |
| **Toplam** | %100 | **%100** | — | Hepsi ±6 içinde ✓ |

**Kümülatif plan hedefi (R7 referansı):** Yukarıdaki paylar programın *sonunda* varılacak referanstır. Faz-yapısı nedeniyle *ara* değerler bilinçle sapar:
- **Temel:** konu-bitirme mantığıyla dersler yığınlı işlenir → kümülatif pay sınav ağırlığından sapar (bu **normaldir**; R7 Temel'de `kritik` üretmez).
- **Gelişim → Deneme:** hacim dengeli dağıtılır → kümülatif pay hedefe **yakınsar**.
- **Taper:** yeni büyük sapma yaratılmaz; kritik tekrar ağırlıklı.

> Somut günlük ders-soru sayıları 82 gün yazılırken atanır; **bu tasarım yalnızca hedef payları ve tolerans bandını sabitler.** Seed doğrulaması gerçekleşen payı bu hedefle karşılaştırır (±6).

---

## 5. Günlük Soru Hacmi Rampası (faz bazlı bantlar)

Aktif gün başına `soru_cozumu`(+deneme) soru bandı. "Phased daily volumes" ilkesi + Taper azaltması:

| Faz | Günlük soru bandı | Yapı |
|---|:---:|---|
| Temel | 60–120 | Konu ağırlıklı; pratik konuyu pekiştirir |
| Gelişim | 120–200 | Hacim artışı; aralıklı pratik + branş deneme |
| Deneme | 150–250 | Genel deneme (~120) + hedefli pratik + analiz |
| Taper | 40–100 (azalan) | Güven tazeleme + kritik tekrar; **yük düşer** |
| Sınav | 0 | — |

> Bantlar tasarım parametresidir; gün içi ders kırılımı Böl. 4 hedeflerine ve o günün konu odağına göre yazım aşamasında belirlenir.

---

## 6. Konu-Bitirme Dağıtım Modeli (`konu_calisma`)

### 6.1 Tamamlanabilir konu kümesi

104 konunun tamamı `konu_calisma` ile "bitirilmez". Süreklilik dersleri istisnadır:

| Küme | Konu | konu_calisma alır mı? |
|---|---|---|
| İçerik konuları | Türkçe 15 + Matematik 35 + Tarih 21 + Coğrafya 16 + Vatandaşlık 11 = **98** | ✅ Evet (Temel'de bir kez tamamlanır) |
| Süreklilik konuları | Güncel Bilgiler **6** | ❌ Hayır (sürekli izlenir; `is_completed` runtime'da hiç true olmayabilir) |

**Tamamlanabilir konu = 98.** (Karar 1 — bkz. 12: `guncel-anayasa-degisiklikleri` içerik sayılıp konu_calisma alır; Güncel'in 6 kategorisi almaz.)

### 6.2 Tempo ve sekanslama

- 98 tamamlanabilir konu, Temel'in ~35 aktif gününe (40 − ~5 buffer) yayılır → **günde ~2–3 `konu_calisma`**.
- **Ders rotasyonu, kalan konu sayısına göre ağırlıklıdır:** yoğun dersler (Matematik 35, Tarih 21) Temel boyunca istikrarlı ilerler; hiçbir ders sona yığılmaz.
- **Konu içi sıra:** `topics.sort_order` (müfredat sırası) korunur — bir dersin konuları kendi mantıksal sırasında bitirilir; dersler arası **interleaving** yapılır (aynı gün farklı derslerden konular).
- Her `konu_calisma`, aynı/ertesi gün bir `soru_cozumu` ile pekiştirilir (öğren → uygula zinciri).

### 6.3 Şemaya bağlama

```
konu_calisma → tasks{ type:"konu_calisma", subject:<slug>, topic:<slug>,
                      title:"<Konu adı> — konu bitirme",
                      plan_meta:{ review_kind:"aktif_hatirlama" } }
```
Kullanıcı bu görevi tamamlayıp konuyu `is_completed=true` yaptığında konu-SR maddesi runtime'da doğar.

---

## 7. Soru Çözümü Dağıtım Modeli (`soru_cozumu`)

- **Aralıklı pratik:** bir konu bitirildikten sonra yalnızca o gün değil, ilerleyen fazlarda tekrar `soru_cozumu` hedefi olarak döner (unutma eğrisine karşı).
- **Zayıflık-öncelikli (Gelişim'den itibaren):** pratik payı, hakimiyeti düşük konulara kaydırılır — ama bu **runtime kararı** değil, tasarımda "zayıf-konu bloğu" olarak yer tutar; gerçek zayıflık verisi biriktikçe yazım aşamasında yönlendirilir.
- **Ders hedefi:** her `soru_cozumu` görevi `subject` + `target_questions` taşır; günün ders kırılımı Böl. 4/5'e uyar.

```
soru_cozumu → tasks{ type:"soru_cozumu", subject:<slug>, topic:<slug|null>,
                     title:"<Konu/Ders> — N soru", target_questions:N }
```

> Günün ders-soru toplamı ayrı alan olarak tutulmaz; bu görevlerin `target_questions` toplamından türetilir (K3). Kümülatif plan hedefi (R7) buradan hesaplanır.

---

## 8. Tekrar / SR Bloğu Dağıtımı (`tekrar`)

- **Her aktif güne 1 `tekrar` bloğu** ("günün SR tekrarları"). Buffer/dinlenme/sınav günü hariç.
- **Mini vs tam:** Temel başında maddeler az → `plan_meta.review_kind:"mini"`; konular biriktikçe ve Gelişim'den itibaren → `"tam"`.
- **Aktif hatırlama:** SR akışı zaten aktif-hatırlamadır; ayrıca `konu_calisma` görevleri `aktif_hatirlama` etiketlidir (Böl. 6.3). Böylece "active recall" ve "mini tekrar" ayrı tip olmadan, `plan_meta` ile yakalanır (Veri Modeli Karar A).
- **Borç yönetimi:** vadesi geçmiş SR borcu eşiği aşarsa (runtime, `sr_debt_threshold`) en yakın buffer güne "tekrar temizleme bloğu" runtime'da atanır (6.7). Tasarım bunu **buffer günleri boş bırakarak** mümkün kılar; seed proaktif atamaz.

```
tekrar → tasks{ type:"tekrar", title:"Günün SR tekrarları",
                plan_meta:{ review_kind:"mini"|"tam" } }
```

---

## 9. Deneme Kadansı (`deneme` + `deneme_analizi` + `yanlis_analizi`)

| Faz | Deneme tipi (plan) | Kadans | Eşlik eden görevler |
|---|---|---|---|
| Gelişim | Branş (GY / GK) | ~5 günde 1 | `deneme_analizi` (aynı/ertesi gün) |
| Deneme | Genel (120 soru) | ~2 günde 1 | `deneme_analizi` + `yanlis_analizi` |
| Taper | 1 kontrol denemesi (faz başı) | 1 kez | Hafif analiz |

- **Deneme günü işareti:** `deneme` görevi olan gün `program_days.is_exam_day=true` (Veri Modeli Karar C). Gerçek sınav günü (4 Eki) `is_exam_day=false`, `phase="sinav"`, görevsiz.
- **Deneme sonucu seed'de yoktur:** `exams`/`exam_subject_results`/`exam_topic_results` runtime'da doğar. Seed yalnızca denemenin **yapılacağını** planlar.
- **Analiz → aksiyon:** her `deneme_analizi` görevi, denemeden çıkan yanlışların Yanlış Defteri'ne aktarımını ve zayıf konuların pratik kuyruğuna girmesini tetikler (runtime).

```
deneme         → tasks{ type:"deneme", title:"Genel Deneme (120 soru, 130 dk)" }   + is_exam_day:true
deneme_analizi → tasks{ type:"deneme_analizi", title:"Deneme analizi + yanlış aktarımı" }
yanlis_analizi → tasks{ type:"yanlis_analizi", subject:<slug|null>, title:"Yanlış defteri turu" }
```

---

## 10. Gün Arketipleri (şablon — içerik DEĞİL)

Her faz için **tipik gün deseni**. Somut konu slug'ları ve sayılar yazım aşamasında doldurulur.

**Temel — aktif gün**
- 2–3 × `konu_calisma` (farklı derslerden, `aktif_hatirlama`)
- 2 × `soru_cozumu` (bugün/dün bitirilen konulardan)
- 1 × `tekrar` (`mini` → dolarak `tam`)
- (haftada ~1) `yanlis_analizi`
- Soru: 60–120

**Temel — buffer günü**
- `tasks: []` · `is_buffer:true` (devir/SR borcu emer)

**Gelişim — aktif gün**
- 0–1 × `konu_calisma` (yalnız kalan/zayıf)
- 3–4 × `soru_cozumu` (hacim ↑, zayıf-konu ağırlıklı)
- 1 × `tekrar` (`tam`)
- (~5 günde 1) `deneme` (branş) + `deneme_analizi`
- Soru: 120–200

**Deneme — deneme günü**
- 1 × `deneme` (genel, `is_exam_day:true`)
- 1 × `deneme_analizi` + 1 × `yanlis_analizi`
- 1 × `tekrar` (kısa)
- Soru: ~120 (+az pratik)

**Deneme — ara gün**
- 2–3 × `soru_cozumu` (analiz çıktısına göre zayıf konular)
- 1 × `tekrar` · (varsa) `deneme_analizi`
- Soru: 100–160

**Taper — gün**
- 1 × `tekrar` (kritik SR / kalıcılaştırma)
- 1 × `yanlis_analizi` (yanlış defteri turu)
- 1 × `soru_cozumu` (az, güven tazeleme)
- `konu_calisma` yok; ağır deneme yok
- Soru: 40–100 (azalan)

**Sınav günü**
- `tasks: []` · `phase:"sinav"` · uygulama "başarılar" der

---

## 11. Doğrulama Kancaları (bu tasarımdan türeyen seed kontrolleri)

Seed script (S1) bu tasarımın sağlamlığını şu kontrollerle doğrular (R-7):

1. **Gün sayısı = 82;** faz gün sayıları Böl. 2 ile eşleşir.
2. **Konu kapsaması:** 98 tamamlanabilir konunun her biri Temel'de **tam olarak 1** `konu_calisma` alır (eksik/çift yok). Güncel'in 6 konusu `konu_calisma` almaz.
3. **Ders payı:** program-geneli gerçekleşen ders-soru payı, Böl. 4 hedefinden **≤6 puan** sapar.
4. **Buffer boş:** `is_buffer=true ⟹ tasks=[]`; buffer sayısı Böl. 2.1 aralığında.
5. **Deneme tutarlılığı:** `deneme` görevi olan gün ⟺ `is_exam_day=true`; gerçek sınav günü hariç.
6. **Tekrar kapsaması:** her aktif günde ≥1 `tekrar` bloğu.
7. **Hacim bandı:** her günün soru toplamı, fazının Böl. 5 bandında.
8. **Soru hedefi kuralı:** yalnız `soru_cozumu` `target_questions` taşır (>0); diğer tipler taşımaz.

---

## 12. Onay Bekleyen Tasarım Kararları

| # | Karar | Öneri | Etkilediği |
|---|---|---|---|
| **1** | Tamamlanabilir konu = 98 (Güncel'in 6'sı `konu_calisma` almaz; `guncel-anayasa-degisiklikleri` alır) | Evet | 6.1, 11.2 |
| **2** | Konu-bitirme yalnız Temel'de; taşarsa Gelişim başına küçük kuyruk | Evet | 6.2 |
| **3** | Buffer ≈ 8–9 (Temel 5 / Gelişim 3 / Deneme 0–1 / Taper 0) | Evet | 2.1 |
| **4** | Ders payı hedefleri: T25 / M24 / Tar22 / C15 / V8 / G6 (±6 içinde, v3 düzeltmesi) | Evet | 4 |
| **5** | Hacim bantları: 60–120 / 120–200 / 150–250 / 40–100↓ | Evet | 5 |
| **6** | Deneme kadansı: Gelişim ~5g branş; Deneme ~2g genel; Taper 1 kontrol | Evet | 9 |
| **7** | Her `konu_calisma` = `aktif_hatirlama`; `tekrar` = mini→tam | Evet | 6.3, 8 |

---

## 13. Sonraki Adım

Bu tasarım onaylanınca (12'deki 1–7), **82 günün somut görev listesi** yazılır: her güne konu slug'ları, ders-soru sayıları, buffer/deneme işaretleri ve notlar atanır — Böl. 10 arketiplerine ve Böl. 4/5 hedeflerine uyarak. **O adım da hâlâ seed/kod/JSON export değildir**; yapılandırılmış gün-görev tablosudur. Seed üretimi ondan sonra, ayrı bir gate'tir.

---

*KPSS OS — 82 Günlük Görev Dağıtım Tasarımı v1.0. Girdiler kilitli: Konu Listesi v1.0 (104 konu) + Veri Modeli v1.1 + Architecture Final v1.0. Bu belge dağıtım kural modelidir; 82 gün içeriği, seed, kod veya JSON export içermez.*
