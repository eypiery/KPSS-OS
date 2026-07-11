# Block Types

> **Belge Sınıfı:** Normatif Alt-Specification (Block Type Kataloğu)
> **Üst Otorite:** `Content_Specification.md` (bu sistemin **anayasası**). Bu belge o anayasaya tabidir, kurallarını **tekrar yazmaz** ve onunla **çelişemez**. Çelişki hâlinde anayasa kazanır (bkz. anayasa §1.6).
> **Amaç:** Knowledge Engine'de kullanılacak tüm Block Type'ları, 100.000+ bilgi bloğunu ve 5–10 yıllık bakımı destekleyecek düzeyde, eksiksiz ve denetlenebilir biçimde tanımlamak.

---

## Doküman Kontrol Bilgileri

| Alan | Değer |
|------|-------|
| Belge Adı | Block Types |
| Sürüm | 1.2.0 |
| Önceki Sürüm | 1.1.0 |
| Bu Sürümün Kapsamı | Üçüncü bağımsız Red Team incelemesinin değerlendirilmesi; referential integrity, Projection Type ve alert-fatigue iyileştirmelerinin entegrasyonu (bkz. §17) |
| Bağlı Anayasa Sürümü | Content Specification v1.1.0 |
| Belge Türü | Normatif Alt-Specification |
| Kapsam | Her Block Type'ın tam teknik spesifikasyonu (Purpose → Definition of Done) |
| Hedef Ömür | 5–10 yıl |
| Statü | Block Type kimliklerinin ve kurallarının Single Source of Truth'u (SSoT) |
| Değişiklik Politikası | Yalnızca Governance Board onayıyla (anayasa §18.1) |

### Anayasadan Devralınan Kurallar (Tekrarlanmaz)

Bu belge aşağıdaki anayasa kavramlarını **olduğu gibi** devralır ve yeniden tanımlamaz. Her Block Type spesifikasyonu bu kavramların üzerine kurulur:

| Devralınan Kavram | Kaynak | Bu belgedeki kullanımı |
|-------------------|--------|------------------------|
| Normatif anahtar kelimeler (ZORUNLU / YAPILMAMALIDIR / ÖNERİLİR / OLABİLİR) | Anayasa §Doküman Kontrol | Aynı bağlayıcılıkla kullanılır |
| Fact Node (birinci sınıf olgu düğümü) | Anayasa §4.5 | Olgu içeren her blok Fact Node'a **referans** verir, olguyu yeniden yazmaz |
| Fact → Block → Page mimarisi | Anayasa §6.4 | Her Block Type bu katmanda "Block" rolündedir |
| Edge taksonomisi (Core / Extended / Reserved) | Anayasa §3.3 | "Relations with Other Blocks" başlığında yalnızca ratifiye kenarlar kullanılır |
| Learning Objective sistemi | Anayasa §5 | Her blok ≥1 ölçülebilir LO'ya bağlanır |
| Knowledge Density / Cognitive Load eşikleri | Anayasa §11 | Her blok bu eşiklere uyar (paragraf ≤5 cümle, cümle ≤35 kelime, blok başına ≤1 yeni kavram, procedure ≤7 adım) |
| Validation katmanları ve S/M/P kuralları | Anayasa §15 | Tip-özel kurallar bunlara **eklenir**, bunları geçersizleştirmez |
| AI Guardrails + Output/Input Contract + KG-grounded pipeline | Anayasa §14 | "AI Generation Rules" başlığı bunları somutlaştırır |
| Version Pinning / Stale Dependency Queue | Anayasa §9.4–9.5 | Referans çözümleme kuralları devralınır |
| Duplicate Prevention Check | Anayasa §17.6 | Her blok üretiminden önce çalışır |
| Editorial Workflow / Review / State machine | Anayasa §17 | "Editorial Rules" ve "Definition of Done" bunlara dayanır |
| Concept Lifecycle | Anayasa §7.5 | Blokların Concept referansları bu döngüye tabidir |
| `scope` extension point (bugün: KPSS / tr-TR) | Anayasa §21.4 | Tüm bloklar tek scope'ta yaşar; tip tanımları scope-bağımsızdır |

---

## İçindekiler

1. [Genel Bakış](#1-genel-bakış)
2. [Okuma Kılavuzu ve Konvansiyonlar](#2-okuma-kılavuzu-ve-konvansiyonlar)
3. [Blok Tipi Kayıt Defteri (Registry)](#3-blok-tipi-kayıt-defteri-registry)
4. [Blok Aileleri (Kategoriler)](#4-blok-aileleri-kategoriler)
5. [Ortak Blok Sözleşmesi (Shared Block Contract)](#5-ortak-blok-sözleşmesi-shared-block-contract)
6. [Açıklayıcı Bloklar (Expository Family)](#6-açıklayıcı-bloklar-expository-family)
7. [Yapısal Bloklar (Structured Family)](#7-yapısal-bloklar-structured-family)
8. [Uygulamalı Bloklar (Applied Family)](#8-uygulamalı-bloklar-applied-family)
9. [Ölçme Blokları (Assessment Family)](#9-ölçme-blokları-assessment-family)
10. [Yönlendirici Bloklar (Guidance Family)](#10-yönlendirici-bloklar-guidance-family)
11. [Bloklar Arası İlişki Matrisi](#11-bloklar-arası-i̇lişki-matrisi)
12. [Yeni Blok Tipi Ekleme Yönetişimi](#12-yeni-blok-tipi-ekleme-yönetişimi)
13. [Red Team Öz-İncelemesi (v1.0)](#13-red-team-öz-i̇ncelemesi)
14. [İlgili Dokümanlar](#14-i̇lgili-dokümanlar)
15. [Red Team İncelemesi v1.1 (Gemini Bulguları)](#15-red-team-i̇ncelemesi-v11-gemini-bulguları)
16. [Glossary Deltası (v1.1)](#16-glossary-deltası-v11de-eklenen-terimler)
17. [Red Team İncelemesi v1.2 (Üçüncü İnceleme)](#17-red-team-i̇ncelemesi-v12-üçüncü-i̇nceleme)

---

## 1. Genel Bakış

### 1.1 Bu Belgenin İşlevi

Anayasa (§8.3), Block Type'ların normatif **kategorilerini** tanımlar ve ayrıntılı kataloğu bu belgeye devreder: *"detaylı liste `Block_Types.md`'de tutulur."* Bu belge o görevi yerine getirir: her Block Type için, üretimden yayına kadar tüm yaşam döngüsünü kapsayan **eksiksiz teknik spesifikasyon** sağlar. Bir yazar, editör veya AI, yalnızca bu belgeyi ve anayasayı okuyarak, herhangi bir Block Type'ı doğru üretebilmeli, doğrulayabilmeli ve "bitti" sayabilmelidir.

### 1.2 Bir Block Type Nedir

Block Type, bir bloğun **ne yaptığını** belirleyen pedagojik işlev sınıfıdır. Tip; bloğun zorunlu alanlarını, doğrulama kurallarını, render davranışını, arama indekslemesini ve diğer bloklarla kurabileceği ilişkileri belirler. Anayasa gereği (§8.4) her blok **tam olarak bir** tipe sahiptir. Tip, bloğun *biçimi* değil *işlevidir*: aynı bilgi farklı tiplerde sunulamaz; her tip belirli bir öğrenme işlevine hizmet eder.

### 1.3 Kapsam Dışı (Non-Goals)

Bu belge, anayasa §1.4 ve §21.1 ile tutarlı olarak, **kod, veritabanı şeması, API, JSON örneği, migration veya UI tasarımı içermez**. "Rendering Rules" bir arayüz tasarımı değil, render'ın uyması gereken **semantik sözleşmedir**. "Search Index Rules" bir arama motoru implementasyonu değil, indekslemenin uyması gereken **kurallardır**. Bu belge yalnızca **Block Type mimarisini** tanımlar.

## 2. Okuma Kılavuzu ve Konvansiyonlar

### 2.1 Blok Tipi Kimlik Konvansiyonu

Her Block Type'ın makine-okunur bir kimliği (type id) vardır. Type id'ler **snake_case**'dir (anayasa §8.3'teki `map_reference` konvansiyonuyla tutarlı). Örnek: `worked_example`, `decision_tree`. Kenar (edge) tipleri ise anayasa §3.3 gereği **lowerCamelCase**'dir (`relatedTo`, `formulaOf`); iki konvansiyon karıştırılmaz.

### 2.2 Her Blok İçin Zorunlu 20 Başlıklı Şablon

Bu belgedeki her Block Type spesifikasyonu, **istisnasız** aşağıdaki 20 başlığı bu sırayla içerir. Bir başlığın içeriği Ortak Blok Sözleşmesi'nden (§5) devralınıyorsa, "Ortak Sözleşme §5'i devralır; ek olarak: …" denir ve yalnızca **tipe özgü farklar** yazılır. Bu, kuralların gereksiz tekrarını önler (anayasa DRY / SSoT ilkesi).

| # | Başlık | Ne tanımlar |
|---|--------|-------------|
| 1 | Purpose | Bloğun tek cümlelik varlık nedeni |
| 2 | Learning Objective | Hangi tür ölçülebilir LO'ya hizmet eder |
| 3 | When to Use | Bu tipin doğru olduğu durumlar |
| 4 | When NOT to Use | Bu tipin yanlış olduğu, başka tipe yönlendiren durumlar |
| 5 | Required Fields | Ortak sözleşmeye ek, tipe özgü zorunlu alanlar |
| 6 | Optional Fields | Tipe özgü opsiyonel alanlar |
| 7 | Metadata | Tipe özgü meta veri |
| 8 | Validation Rules | Tipe özgü doğrulama kuralları (tip önekli kod) |
| 9 | Pedagogical Rules | Bu tipe özgü pedagojik kısıtlar |
| 10 | AI Generation Rules | AI'ın bu tipi üretirken uyacağı ek kurallar |
| 11 | Editorial Rules | İnsan yazar/editör için ek kurallar |
| 12 | Accessibility Rules | Erişilebilirlik gereksinimleri |
| 13 | Rendering Rules | Render'ın uyacağı semantik sözleşme |
| 14 | Search Index Rules | Aramanın bu tipi nasıl indeksleyeceği |
| 15 | Relations with Other Blocks | İzin verilen/beklenen kenarlar |
| 16 | Common Mistakes | Sık yapılan somut hatalar |
| 17 | Anti-patterns | Anayasa AP kataloğuna ek, tipe özgü anti-pattern'ler |
| 18 | Good Example | Doğru içerik örneği (kod değil, içerik) |
| 19 | Bad Example | Yanlış örnek ve nedeni |
| 20 | Definition of Done | Bu tipin "bitti" ölçütleri |

### 2.3 Validation Kod Öneki Konvansiyonu

Tipe özgü doğrulama kuralları, tip kısaltmasıyla öneklenir (ör. `DEF-01` = definition, `FRM-01` = formula, `TBL-01` = table). Bu kodlar anayasa §15'teki evrensel S/M/P kurallarına **eklenir**; onları geçersizleştiremez. Bir blok, hem evrensel hem tip-özel tüm kuralları geçmeden `published` olamaz.

## 3. Blok Tipi Kayıt Defteri (Registry)

Aşağıdaki tablo, sistemdeki **tüm** ratifiye Block Type'ların tek kanonik kaydıdır. "Statü" sütunu: **Core** = anayasa §8.3'ten devralınan evrensel tip; **Extended** = bu belgede profesyonel gerekçeyle ratifiye edilen tip; **Reserved** = adı ayrılmış ama henüz kullanılamayan tip (Governance ratifiye edene dek).

| Type ID | Görünen Ad | Statü | Aile | Tek cümlelik amaç |
|---------|------------|-------|------|-------------------|
| `definition` | Definition | Core | Expository | Bir terimin kanonik, resmî tanımını verir |
| `concept` | Concept | Core | Expository | Bir kavramı tanıtır ve zihinsel model kurar |
| `explanation` | Explanation | Core | Expository | Bir olguyu/süreci "neden/nasıl" ekseninde açıklar |
| `rule` | Rule | Core | Expository | Bir kuralı ve kapsamını ifade eder |
| `formula` | Formula | Core | Expository | Bir kavramı hesaplayan kanonik formülü verir |
| `comparison` | Comparison | Core | Expository | İki+ öğeyi tanımlı boyutlarda karşılaştırır |
| `example` | Example | Core | Expository | Bir kavramın/kategorinin somut bir örneğini (instance) sunar |
| `reference` | Reference | Extended | Expository | Kanonik bir kaynağa/otoriteye atıf sağlar |
| `table` | Table | Extended | Structured | İlişkisel veriyi satır/sütun olarak sunar |
| `timeline` | Timeline | Core | Structured | Olayları kronolojik sırada dizer |
| `diagram` | Diagram | Extended | Structured | Yapısal/ilişkisel görseli metinle sunar |
| `decision_tree` | Decision Tree | Extended | Structured | Koşullu karar dallarını sunar |
| `flow` | Flow | Extended | Structured | Yönlü bir süreç akışını sunar |
| `visual_note` | Visual Note | Extended | Structured | Görsel bir öğeye bağlı kısa açıklama notu |
| `checklist` | Checklist | Extended | Structured | Sırasız/zorunlu kontrol maddelerini listeler |
| `map_reference` | Map Reference | Core | Structured | Coğrafi/mekânsal referans sağlar |
| `worked_example` | Worked Example | Extended | Applied | Bir problemi adım adım çözerek gösterir |
| `procedure` | Procedure | Core | Applied | Genel bir yöntemi adım adım tanımlar |
| `strategy` | Strategy | Extended | Applied | Bir problem sınıfı için çözüm stratejisi verir |
| `memory_technique` | Memory Technique | Extended | Applied | Hatırlamayı kolaylaştıran teknik sunar |
| `tip` | Tip | Extended | Applied | Kısa, uygulanabilir pratik ipucu verir |
| `assessment` | Assessment | Core | Assessment | Genel ölçme birimi (soru) |
| `quiz` | Quiz | Extended | Assessment | Birden çok assessment'ı ölçme oturumu olarak toplar |
| `question_type` | Question Type | Extended | Assessment | Bir soru tipini/kalıbını tanımlar (şablon) |
| `prerequisite` | Prerequisite | Extended · **Projection** | Guidance | `requires` kenarlarından türetilen görünüm (materyalize edilmez, §5.15) |
| `warning` | Warning | Extended | Guidance | Kritik risk/uyarı bilgisini öne çıkarır |
| `common_mistake` | Common Mistake | Extended | Guidance | Yaygın yanlışı ve düzeltmesini hedefler |
| `summary` | Summary | Core | Guidance | Bir bilgi kümesini pekiştirici özet olarak toplar |

**Rezerve tipler (henüz kullanılamaz):** `interactive_widget`, `simulation`, `audio_note`. Bunlar gelecekte medya/etkileşim modülleri ratifiye edildiğinde tanımlanacaktır (anayasa §3.3 rezerve mantığı ile tutarlı). Bugün üretimde kullanımları validation'da reddedilir.

> **Anayasa ile uyum notu:** Anayasa §8.3'teki 12 çekirdek tipin **tamamı** bu kayıt defterinde **Core** statüsüyle korunmuştur: `concept`, `explanation`, `example`, `procedure`, `formula`, `definition`, `comparison`, `timeline`, `map_reference`, `rule`, `assessment`, `summary`. Çekirdek `example` tipi, tek bir somut *instance* (örnek olgu/durum) sunar ve anayasadaki `exampleOf` kenarıyla ilgili kavrama/kategoriye bağlanır. Bu, adım adım *çözülmüş problem* sunan `worked_example` (Extended) tipinden ayrıdır: `example` "neyin örneği" gösterir, `worked_example` "nasıl çözülür" gösterir. İki tipin ayrımı NT-3 (örtüşme yok) testinden geçer (§12.1). Bu ayrıntılandırma bu belgeyle ratifiye edilmiştir.

## 4. Blok Aileleri (Kategoriler)

Block Type'lar beş **aile** altında toplanır. Aile, tiplerin ortak pedagojik doğasını ve ortak varsayılan kurallarını belirler. Aile üyeliği, anayasa §10.2'deki alan-kompozisyon mantığıyla birlikte, bir sayfada hangi tiplerin baskın olacağını yönlendirir.

| Aile | Pedagojik Doğa | İçerdiği Tipler | Baskın olduğu alanlar (anayasa §10.2) |
|------|----------------|-----------------|----------------------------------------|
| **Expository** (Açıklayıcı) | Bilgiyi sunar, tanımlar, gerekçelendirir | definition, concept, explanation, rule, formula, comparison, example, reference | Tümü |
| **Structured** (Yapısal) | Bilgiyi mekânsal/ilişkisel/kronolojik yapıda düzenler | table, timeline, diagram, decision_tree, flow, visual_note, checklist, map_reference | Coğrafya, Tarih, Matematik |
| **Applied** (Uygulamalı) | Bilgiyi işleme/çözüme dönüştürür | worked_example, procedure, strategy, memory_technique, tip | Matematik, Türkçe |
| **Assessment** (Ölçme) | Öğrenmeyi ölçer | assessment, quiz, question_type | Tümü |
| **Guidance** (Yönlendirici) | Öğrenmeyi yönlendirir, uyarır, pekiştirir | prerequisite, warning, common_mistake, summary | Tümü |

**Aile değişmez kuralı:** Bir Block Type **tam olarak bir** aileye aittir. Aile, tipin varsayılan erişilebilirlik ve render tabanını belirler; tip bu tabanı yalnızca genişletebilir, gevşetemez.

## 5. Ortak Blok Sözleşmesi (Shared Block Contract)

Bu bölüm, **tüm** Block Type'ların istisnasız uyduğu ortak sözleşmedir. Her tip spesifikasyonu bunu devralır; tipler yalnızca **ek** kural tanımlar, bu tabanı gevşetemez. Bu sözleşme, anayasadaki kuralların blok düzeyindeki toplu ifadesidir ve onlarla çelişmez.

### 5.1 Evrensel Zorunlu Alanlar (Tüm Bloklar)

Anayasa §8.4'ten devralınır; burada tam liste referans için verilir. Her blok **ZORUNLU** olarak taşır: Block ID (global benzersiz, değişmez), Tip (§3 kayıt defterinden tam olarak biri), Sürüm (semantik, anayasa §9.3), Sahip (Unit Owner; ayrıldığında Domain Owner'a düşer, anayasa §18.5), Durum (draft/review/approved/published/deprecated/archived), Alan/subject (tek alan), `scope` (bugün sabit: KPSS / tr-TR), ≥1 Learning Objective, ≥1 Concept referansı, olgu içeriyorsa ilgili **Fact Node** referansı (PINNED; anayasa §9.4), ve ≥1 tiplenmiş kenar.

**LO bağı ve destekleyici bloklar (kural — v1.1'de güçlendirildi, §15/RT2-06; v1.2 not).** Anayasa §5.1 ve P-01 gereği **istisnasız her (materyalize) blok** en az bir Learning Objective'e bağlanır. Bazı tipler (`reference`, `tip`, `warning`, `visual_note`, `summary`) doğrudan yeni bir öğrenme davranışı *üretmez*; bunlar **destekleyici bloklardır** ve LO'yu **devralır (inherited LO)**. (**v1.2 istisnası:** `prerequisite` artık materyalize bir blok değil, bir **Projection Type**'tır — §5.15; kendi `supports_ref`/LO bağı beklenmez, çünkü görünüm zaten kaynak `requires` kenarlarından türer.) v1.0'da bu devralma *örtüktü* ("hizmet ettiği içeriğin LO'su"); bu, denetlenemez ve doğrulanamazdı. v1.1'de devralma **açık bir zorunlu alanla** somutlaştırılır:

- Her destekleyici blok **ZORUNLU** olarak bir `supports_ref` alanı taşır: LO'sunu devraldığı hedef bloğa (veya doğrudan LO'ya) açık referans.
- Devralınan LO, `supports_ref` hedefinin LO'larından biriyle **birebir eşleşmelidir** (uydurma/uyumsuz LO yasak).

Bu, LO mirasını *örtük sezgiden* **açık, doğrulanabilir bir bağa** taşır. **Neden yeni bir Knowledge Graph kenarı değil?** Anayasa §3.3 kenar taksonomisi sabittir ve Bulgu #2 (meta-content graph pollution) gereği bilgi grafiğine gereksiz kenar eklemekten kaçınılır; bu yüzden `supports_ref` bir **blok alanıdır** (binding field), yeni bir grafik kenar tipi değildir. Böylece hem açıklık/denetlenebilirlik sağlanır hem grafik kirliliği önlenir. LO'suz veya `supports_ref`'i geçersiz destekleyici blok reddedilir (bkz. `SUP-01`, §5.4'e ek).

### 5.2 Evrensel Opsiyonel Alanlar

Zorluk seviyesi (tanımlı ölçek), tahmini süre (dakika, pozitif tamsayı), eş anlamlı etiketler (Concept Registry aliases ile tutarlı), medya referansı (kanonik medya kütüğünden). Bir opsiyonel alan eklendiğinde kendi kuralına uyması **ZORUNLU** olur (anayasa §12.2).

### 5.3 Evrensel Meta Veri

Anayasa §13 üç katmanına uyar: **Kimlik** (id, tip, sürüm, alan, scope), **Pedagojik** (LO'lar, Concept'ler, Fact Node'lar, zorluk, önkoşul kenarları), **Yönetişim** (owner, durum, append-only değişiklik geçmişi, review durumu, revalidation katmanı — anayasa §19.5). Meta veri katmanları karıştırılamaz.

### 5.4 Evrensel Validation Tabanı

Her blok, anayasa §15'teki tüm ilgili S (yapısal), M (anlamsal) ve P (pedagojik) kurallarını geçmek **ZORUNDADIR**. Öne çıkan taban: tüm zorunlu alanlar dolu (S-01); tip geçerli (S-02); ≥1 LO (P-01); olgular Fact Node'a referanslı, satır içi yeniden yazılmamış (M-06); yalnızca ratifiye kenar tipleri (M-08); yoğunluk ≥%80 (P-02); paragraf ≤5 cümle, cümle ≤35 kelime (P-04); Duplicate Prevention Check geçilmiş (M-10). Tip-özel kurallar bunlara eklenir.

**v1.1 evrensel (çapraz-kesen) validation kuralları:** `SUP-01` Destekleyici bloklar geçerli bir `supports_ref` taşımalı ve devralınan LO hedefin bir LO'suyla eşleşmeli (§5.13). `PLN-01` Meta-Content Plane blokları (`quiz`, `question_type`) Knowledge Plane bilgi bağı/sorgusu zorunluluğundan muaftır ama düzlem-içi bağını taşımalı (§5.10). `DRV-01` Derived Block'lar (`summary`) kaynak-bağımlılık listesini taşımalı; kaynak MAJOR değişiminde Stale Queue'ya girmeli (§5.11). `DUP-01` Exact/canonical kopya → hard ret; semantic near-duplicate → Soft Gate + zorunlu tahkim (§5.14). `DER-01` AI türetilmiş değerler §5.12'nin dört koşulunu sağlamalı ve "türetilmiş" işaretini taşımalı.

**v1.2 evrensel (çapraz-kesen) validation kuralları:** `SUP-02` `supports_ref` var olan `published`/`approved` hedefe işaret etmeli; hedef `deprecated` olduğunda kaynak Stale Queue'ya girmeli (referential integrity + cascade, §5.13). `PLN-02` Control Plane (Meta-Content) blokları Data Plane bilgi kompozisyonuna bilgi düğümü olarak katılamaz (§5.10). `DUP-02` Semantic Soft Gate yalnızca benzerlik + ≥1 yapısal yakınlık sinyali (aynı Concept/LO veya graph komşuluğu) birlikteyken tetiklenir (§5.14, alert-fatigue önlemi). `PRJ-01` Projection Type özgün içerik/olgu/kenar taşıyamaz. `PRJ-02` Projection Type materyalize edilmez; saklanan versiyon/owner tutmaz, kaynağıyla tutarlı türetilir (§5.15).

### 5.5 Evrensel Erişilebilirlik Tabanı

Her blok **ZORUNLU** olarak: anlamı yalnızca renge/konuma dayandırmaz; görsel bir öğe içeriyorsa eşdeğer bir **alternatif metin** taşır (anayasa §12.2); okunabilir bir mantıksal sıraya sahiptir; kısaltma ve sembolleri ilk kullanımda açar. Bu taban gevşetilemez; tipler yalnızca ek gereksinim koyabilir (ör. `diagram` daha katı alt metin ister).

### 5.6 Evrensel Render Tabanı (Semantik Sözleşme)

Render bir UI tasarımı değildir; buradaki kurallar **anlamın** korunmasını garanti eder. Her blok: sabit bir sayfa şablonuna gömülemez (anayasa §8.1), bağımsız olarak render edilebilir olmalıdır; başlık hiyerarşisi anlamı bozmamalı; olgular Fact Node'un kanonik ifadesinden sapmadan gösterilmelidir. Render, bloğun tipini anlamsal olarak ayırt edilebilir kılmalıdır (ör. bir `warning` görsel olarak sıradan metinden ayrışmalı) ama bu ayrım yalnızca renge dayanamaz (§5.5).

### 5.7 Evrensel Arama İndeksleme Tabanı

Her blok: bağlı Concept'lerin **kanonik adlarıyla** ve kayıtlı aliaslarıyla indekslenir (anayasa §7.4); olgular Fact Node kimliğiyle indekslenir (aynı olgu tek kez, M-06); `deprecated` bloklar yeni aramalarda öne çıkarılmaz (anayasa §19.3). Uydurma/serbest anahtar kelime eklemek **YASAKTIR** (terminoloji sapması, anayasa §7.4).

### 5.8 Evrensel Definition of Done Tabanı

Anayasa §16.2 DoD'sini devralır: tüm Acceptance Criteria karşılandı; üç katmanlı validation PASS; bağımsız insan reviewer onayı; kanonik kaynaklar/Fact Node'lar bağlı; grafiğe eklendi, izole düğüm yok; sürüm ve lineage kaydı oluştu; owner atandı; durum `published`. Her tipin DoD'si buna **ek** tip-özel maddeler getirir.

> **v1.1 eki:** Aşağıdaki §5.9–§5.14, ikinci Red Team incelemesinde (§15) kabul edilen çapraz-kesen kurallardır. Bunlar tüm ilgili tipler için Ortak Sözleşme'nin parçasıdır ve anayasayla çelişmez; anayasadaki kavramları blok düzeyinde *ayrıntılandırır*.

### 5.9 Canonical Fact vs Contextual Data (Fact Node Fragmentasyon Sınırı)

Anayasa §4.5, yalnızca *doğrulanabilir, kanonik, yeniden kullanılabilir* olguların Fact Node olacağını söyler — her cümle değil. v1.1 bu sınırı, yapısal bloklardaki (table, comparison, timeline) hücre/alan verisi için **denetlenebilir** kılar. Bir blok içindeki her veri parçası iki sınıftan birine girer:

| Sınıf | Tanım | Fact Node? | Örnek |
|-------|-------|------------|-------|
| **Canonical Fact** | Bağımsız doğrulanabilir, birden çok bağlamda yeniden kullanılabilen, kanonik olgu | **Fact Node'a referans ZORUNLU** (M-06) | "Ekvator 0° enlemdir" (bir tablo hücresinde de geçse) |
| **Contextual Data** | Yalnızca bu bloğun bağlamında anlamlı, bağımsız yeniden kullanılmayan, türev/betimleyici/yerel sunum verisi | Fact Node **gerekmez**; ama kaynağa izlenebilir olmalı ve **yeni kanonik olgu ilan edemez** | Bir tablo hücresindeki "yıl boyu sıcak" betimlemesi; yalnızca o karşılaştırmaya ait bir etiket |

**Kural.** Bir veri parçası, blok dışında bağımsız olarak yeniden kullanılıyor/doğrulanıyorsa Canonical Fact'tır ve **Fact Node'a referans vermek ZORUNLUDUR**. Aksi hâlde Contextual Data'dır ve blok içinde kalır. **Her hücreyi Fact Node yapmak YASAKTIR** (mikro-fragmentasyon; grafik şişmesi ve sahte SSoT). Contextual Data, yeni bir Canonical Fact *ilan edemez*; kanonik bir olgu ifade ediyorsa zaten Canonical Fact'tır ve Fact Node'a bağlanır. **Önemli:** Contextual Data yeni bir *varlık türü değildir* (over-engineering değil); yalnızca "Fact Node'a yükseltilmeyen blok-yerel içerik" anlamına gelir.

### 5.10 Block Plane: Knowledge Plane vs Meta-Content Plane (Graph Pollution Önlemi)

Tüm Block Type'lar bilgi taşımaz. Bazıları **meta-content**tir: bilgi değil, bilgi üretimini/ölçümünü *düzenleyen* şablon veya kompozisyon artefaktı. Bunları Knowledge Graph'ın bilgi düzlemine koymak, öğrenme-yolu üretimi, fact fan-out, revalidation ve dedup sorgularını **kirletir** (bu artefaktlar bilgi gibi işlenir). v1.1, tipleri iki düzleme ayırır:

| Düzlem | Tanım | Üyeler | Grafik davranışı |
|--------|-------|--------|------------------|
| **Knowledge Plane** | Kanonik bilgi taşıyan/sunan veya ölçen bloklar | Expository, Structured, Applied, Guidance ailelerinin tümü + `assessment` | `requires` öğrenme yolu, Fact fan-out, revalidation ve bilgi araması bu düzlemde çalışır |
| **Meta-Content Plane** | Bilgi taşımayan; şablon veya kompozisyon artefaktı | `question_type` (şablon), `quiz` (kompozisyon) | Öğrenme yolundan, Fact fan-out'undan ve bilgi aramasından **hariç**; kendi meta-ilişkilerinde yaşar |

**Kural.** Meta-Content Plane blokları: (1) Knowledge Graph bilgi sorgularına (learning path, fact fan-out) **dâhil edilmez**; (2) Fact Node/Concept bilgi bağlarını Knowledge Plane bloklarıyla aynı biçimde taşımak zorunda değildir (ör. `question_type` kanonik olgu içermez); (3) öğrenci-bilgi aramasına değil, yazar/editör aramasına açıktır. **Bu, ayrı bir grafik veya sistem değildir** (over-engineering değil); yalnızca tip üzerindeki bir *düzlem etiketidir* ve motor bu etikete göre bloğu bilgi sorgularının dışında tutar. Anayasa §6.1'in "izole Block yasağı" kuralı, meta-content bloklarında **kendi düzlemindeki** kompozisyon/şablon bağıyla karşılanır.

**Control Plane / Data Plane netleştirmesi (v1.2 — RT3-01).** İki düzlem, altyapı terminolojisiyle sırasıyla **Data Plane** (Knowledge Plane — gerçek öğrenme içeriğini taşır) ve **Control Plane** (Meta-Content Plane — içeriğin üretimini/ölçümünü *düzenler*) olarak da adlandırılır. Üçüncü Red Team, `quiz`/`question_type`'ın Block Type olarak kalıp kalmayacağını sordu. **Karar: Block Type olarak kalırlar (PARTIAL).** Mimari ilke: **birleşik yaşam döngüsü, ayrılmış düzlemler.** Gerekçe — `quiz` ve `question_type` de tıpkı diğer bloklar gibi versiyonlanır, sahiplenilir (owner), review'dan geçer, `draft→published` durum makinesini izler ve validation'a tabidir. Bu yaşam döngüsü makinesi zaten Block soyutlamasında yaşar; onları ayrı bir alt-sisteme taşımak **bu makineyi ikinci kez inşa etmek** demektir — daha fazla kod, daha fazla bakım, ikili göç maliyeti (mevcut quiz'lerin taşınması). YAGNI ve "mevcut mimariyi bozma" ilkeleri gereği doğru çözüm: **tek yaşam döngüsü (Block) + düzlem etiketiyle ayrılmış rol**. Düzlem etiketi, graph pollution'ı zaten önler (§5.10 kuralı); ayrı bir Control Plane *alt-sistemi* gereksiz komplekslik olur.

**`PLN-02`** Control Plane (Meta-Content) blokları Data Plane knowledge composition'ına (Fact→Block→Page bilgi akışı, anayasa §6.4) bir *bilgi düğümü* olarak katılamaz; yalnızca kendi düzleminde (assessment kompozisyonu / şablon) yaşar.

### 5.11 Derived Blocks (Türetilmiş Bloklar)

Bazı bloklar özünde başka blokların **projeksiyonudur** (ör. `summary`). Bu bloklar **Derived Block**tır: içeriği kaynak bloklardan türer. v1.1 kuralı: Derived Block'lar **materyalize** edilir (statik olarak yazılır, versiyonlanır, insan reviewer'dan geçer) — *çalışma anında dinamik üretilmez*. Ancak kaynak bağımlılıkları **açıkça izlenir**: bir kaynak blok MAJOR değişirse, Derived Block otomatik olarak **Stale Dependency Queue**'ya (anayasa §9.5) girer ve yeniden türetim + yeniden inceleme gerektirir.

**Neden dinamik değil?** Çalışma-anında dinamik üretim (a) insan incelemesini (anayasa §17.5) atlar, (b) determinizmi ve versiyonlamayı bozar, (c) implementasyondur (kapsam dışı, §1.3). Derived-but-materialized model, bayat özet riskini mevcut stale-queue mekanizmasıyla kapatır — **yeni makine gerektirmeden**.

**Kademeli bayatlık — MAJOR + MINOR (v1.2 — RT3-05, ACCEPT).** İlk sürüm yalnızca kaynak **MAJOR** değişiminde Derived Block'u stale yapıyordu. Ancak bir kaynağın **MINOR** değişimi (ör. yeni bir anahtar nokta ekleyen bir genişletme) türevi *eksik* bırakabilir. Anayasa §9.5 Stale Dependency Queue **zaten kademeli** bir politika tanımlar; Derived Block'lar bu kademelere birebir bağlanır:

| Kaynak değişimi | Derived Block etkisi |
|-----------------|----------------------|
| **MAJOR** | **Zorunlu** yeniden türetim + yeniden inceleme (bloklayıcı) |
| **MINOR** | **Düşük öncelikli, bloklamayan** review önerisi (§9.5 MINOR kademesi); türev yayında kalır ama "gözden geçir" işaretlenir |
| **PATCH** | Eylem yok (biçim/yazım; anlamı etkilemez) |

**Neden MINOR zorunlu değil?** MINOR'ı bloklayıcı yapmak, özetlerin çoğu MINOR'da geçerli kaldığı için **kendi alert fatigue'ini** üretir ve §9.5 "MINOR = önerilir, zorunlu değil" politikasıyla çelişir. Doğru denge: MINOR → düşük öncelikli, yok-sayılamayan-ama-bloklamayan review. Bu, mevcut §9.5 kademelerinin **yeniden kullanımıdır** — yeni makine yok.

### 5.12 Deterministic Derivation (AI İçin Belirlenimci Çıkarım İzni)

Anayasa §14 guardrail'leri **olgu uydurmayı** yasaklar (G1). Ancak **belirlenimci, bağımsız doğrulanabilir çıkarım** (aritmetik hesap, mantıksal gerektirme) olgu uydurmak *değildir*: sonuç, girdi olgularından zorunlu olarak *türer* ve tekrar hesaplanarak doğrulanabilir. v1.0 sözleşmesi bunu örtük olarak yasaklayarak `worked_example` gibi temel bir kullanımı imkânsızlaştırıyordu.

**Kural (izin + sınır).** AI, aşağıdaki **dört koşulun tamamı** sağlandığında türetme yapabilir: (1) **Belirlenimci** — aynı girdiler her zaman aynı sonucu verir; (2) **Doğrulanabilir** — sonuç bağımsız olarak yeniden hesaplanabilir; (3) **Gerektirilen** — sonuç yalnızca Grounding Set olgularından + açıkça bildirilen işlemden (aritmetik/mantıksal) türer; (4) **İşaretli** — türetilmiş değer, kaynağı (hangi olgular + hangi işlem) ile birlikte *türetilmiş* olarak işaretlenir. AI **hiçbir koşulda** ampirik/olgusal içeriği (tarih, isim, kaynak, ölçüm) "türetilmiş" gibi sunamaz — bunlar yalnızca Grounding Set'ten gelir (G1/G3/G5/G6 aynen geçerli). Bu izin, halüsinasyon guardrail'lerini gevşetmez; yalnızca **belirlenimci matematiği** meşrulaştırır.

### 5.13 Explicit Support Binding (`supports_ref`) — Referential Integrity ve Cascade

Destekleyici blokların LO devralması §5.1'deki açık `supports_ref` alanıyla yapılır: `supports_ref` **zorunlu** alandır (ilgili destekleyici tiplerde), devralınan LO hedefin LO'suyla eşleşmelidir, ve bu bir **binding field**'dır — yeni bir Knowledge Graph kenarı değildir (§5.10 anti-pollution ile tutarlı).

**Field mi, gerçek Graph Edge mi? (v1.2 — RT3-02, PARTIAL.)** Üçüncü Red Team, `supports_ref`'in gerçek bir Graph Edge olması gerekip gerekmediğini (referential integrity, cascade, performans, KG) sordu. **Karar: alan olarak kalır, ancak edge'in sağladığı bütünlük garantileri sözleşmeye eklenir.** Gerekçe:

- **Knowledge Graph kenarı YAPILMAZ (REJECT).** `supports_ref` bir *bilgi ilişkisi* değildir (olgu↔olgu / kavram↔kavram değil); bir `warning`'in bir bilgi bloğunu *desteklemesidir* — Control Plane ilişkisi. Onu anayasa §3.3 knowledge-edge taksonomisine sokmak (a) anayasa değişikliği gerektirir (yetki dışı), (b) RT2-02'de kapatılan **graph pollution**'ı yeniden açar (bilgi grafiği non-knowledge kenarlarla dolar), (c) öğrenme-yolu/fan-out sorgularını kirletir. Bu yüzden reddedilir.
- **Ama integrity + cascade eklenir (ACCEPT).** Bir alan olması, onu "denetimsiz serbest referans" yapmaz. `supports_ref` **referential integrity** ve **cascade** kısıtlarıyla tanımlı bir *tipli referanstır*:

| Olay (hedefte) | Cascade davranışı (`supports_ref` kaynağında) |
|----------------|-----------------------------------------------|
| Hedef mevcut değil / `draft` | `supports_ref` geçersiz → `SUP-02` FAIL (dangling referans yasak) |
| Hedef `deprecated` | Kaynak destekleyici blok otomatik **review**'a alınır (Stale Dependency Queue, anayasa §9.5); geçiş süresince `replacement`'a yönlendirilir |
| Hedef merge/redirect edildi | `supports_ref` redirect'i izler (anayasa §7.5 redirect mantığı, tek sıçrama) |
| Hedefin LO'su değişti (MAJOR) | Devralınan LO artık eşleşmeyebilir → kaynak Stale Queue'ya girer, `SUP-01` yeniden denetlenir |

- **Performans notu:** Alanın fiziksel gösterimi (indeks, edge tablosu vb.) bir **implementasyon** kararıdır (§1.3, kapsam dışı). Spec, gösterimden bağımsız olarak integrity + cascade'i **zorunlu** kılar; motor bunu hangi fiziksel yapıyla sağladığına serbestçe karar verir. Böylece "edge performansı" argümanı, mimari kirlilik maliyeti ödemeden karşılanır.

**`SUP-02`** `supports_ref` var olan, `published`/`approved` bir hedefe işaret etmeli; dangling/`draft` hedef FAIL. Hedef `deprecated` olduğunda kaynak blok Stale Queue'ya girmeli.

### 5.14 İki Katmanlı Kopya Modeli: Hard Validation vs Soft Gate

Anayasa §17.6 Duplicate Prevention Check'i devralınır; v1.1 onu blok düzeyinde **iki katmana** ayırır, çünkü kopya sinyalinin doğası farklıdır:

| Katman | Sinyal | Yaptırım |
|--------|--------|----------|
| **Exact / Canonical Duplicate** | Aynı Fact Node'a veya aynı kanonik içeriğe **kesin** eşleşme | **Hard Validation** — otomatik ret (M-06/M-10). Kesin olduğu için yanlış-pozitif riski yoktur. |
| **Semantic Near-Duplicate** | Anlamsal benzerlik (olasılıksal skor) | **Soft Gate** — sessiz oluşturmayı **bloklar** (yok sayılamaz), ancak otomatik reddetmez; **zorunlu insan tahkimi** gerektirir: ya mevcut birime referans, ya da gerekçe kaydı ile yeni birim. |

**Gerekçe.** Anlamsal benzerlik *olasılıksaldır*; 100.000+ blokta buna dayalı **hard otomatik ret**, meşru biçimde farklı içeriği bloklayan **yanlış-pozitiflere** yol açar. Salt yok-sayılabilir uyarı ise kopyaların sızmasına izin verir. Doğru kurumsal örüntü: **bloklayan ama insan kararıyla çözülen Soft Gate**. Bu, anayasa §17.6'nın tarif ettiği davranışla (referans ver *veya* gerekçelendir) tutarlıdır; M-10 "kapıdan geçme" zorunluluğu korunur, ancak "geçme" tahkimle de sağlanabilir.

**Alert Fatigue önlemi — yapısal yakınlık filtreleri (v1.2 — RT3-04, ACCEPT).** 100.000 blokta yalnızca metinsel benzerliğe bakan bir Soft Gate **çok fazla tahkim** üretir → editörler yorulur, kapıyı yok saymaya başlar (**alert fatigue**) → kapı işlevini yitirir. Bu yüzden Soft Gate, salt benzerlik skoruyla **tetiklenmez**; benzerlik **en az bir yapısal yakınlık sinyaliyle birlikte** görülmelidir:

| Filtre | Gate tetiklenir mi? |
|--------|---------------------|
| Aday, mevcut blokla **aynı Concept'e** bağlı | Evet (yüksek çakışma olasılığı) |
| Aday, **aynı/örtüşen Learning Objective**'i hedefliyor | Evet |
| Aday, mevcut bloğa **graph yakınlığında** (`requires`/`relatedTo` komşuluğu, ≤ tanımlı hop) | Evet |
| Yalnızca metinsel benzerlik, hiçbir yapısal sinyal yok | **Hayır** — düşük öncelikli log; gate tetiklenmez |

**Gerekçe.** Farklı Concept/LO'ya hizmet eden iki blok, metinsel olarak benzese de **meşru biçimde farklıdır** (ör. iki alanda "enlem" bağlamı); bunları gate'lemek yanlış-pozitiftir. Yapısal yakınlık filtresi, gate'i yalnızca *gerçekten çakışma riski olan* adaylara daraltır; alert fatigue düşer, kopya koruması korunur. **Alternatif (reddedildi):** yalnızca benzerlik eşiğini yükseltmek — bu, benzer-ama-farklı içerikte hâlâ tetiklenir; yapısal filtre daha kesindir. **`DUP-02`** Semantic Soft Gate yalnızca benzerlik + ≥1 yapısal yakınlık sinyali birlikteyken tetiklenir; salt metinsel benzerlik loglanır ama gate'lemez.

### 5.15 Projection Types (Materyalize Edilmeyen Türler) — v1.2 (RT3-03)

Bazı katalog girdileri, **saklanan bir blok değildir**: içerikleri tümüyle grafikteki mevcut veriden *hesaplanabilir* bir **görünümdür (projection)**. Bunları versiyonlu, sahiplenilen, saklanan bloklar olarak materyalize etmek **veri çoğaltması ve SSoT ihlali** üretir.

**Kural.** Bir katalog girdisi, içeriğinin **tamamı** başka bir SSoT'tan (ör. `requires` kenarları) türetilebiliyorsa ve **hiç** özgün içerik taşımıyorsa, o bir **Projection Type**tir. Projection Type'lar:

1. **Materyalize edilmez** — saklanan, versiyonlanan bir blok kaydı oluşturmaz; render/sorgu anında kaynaktan hesaplanır.
2. **Kendi yaşam döngüsü yoktur** (draft/published, owner, versiyon *yoktur*) — çünkü içeriğin SSoT'u kaynaktır (ör. `requires` kenarları ve onların Governance'ı).
3. **Yeni bilgi/olgu/kenar üretemez** — yalnızca var olanı sunar.
4. **DoD'si**, kaynaktan sadık ve tutarlı türetimdir (blok yayını değil).

**Neden ayrı bir kavram?** Aksi hâlde, 100.000+ blokta her sayfa için bir "önkoşul bloğu" saklanır; bu, `requires` kenarlarındaki bilgiyi ikinci bir yerde **çoğaltır** (kenarlar değişince blok bayatlar → SSoT çöker) ve veritabanını gereksiz şişirir. Türetilebilen şey **saklanmaz** (YAGNI + SSoT). **Bu yeni bir alt-sistem değildir**; yalnızca "bu tür saklanmaz, hesaplanır" diyen bir sınıflandırmadır.

**Bugünkü tek Projection Type: `prerequisite`** (§10.1). Gelecekte tümüyle türetilebilir başka görünümler çıkarsa (ör. otomatik "ilgili konular" listesi), Governance onayıyla Projection Type olarak eklenebilir. Materyalize blok tipleriyle karıştırılmaz.

**`PRJ-01`** Bir Projection Type özgün içerik/olgu/kenar taşıyamaz; taşıyorsa yanlış sınıflandırılmıştır ve materyalize bir tipe (ör. `tip`/`warning`/`explanation`) dönüştürülmelidir. **`PRJ-02`** Projection Type için saklanan versiyon/owner/durum alanları **beklenmez**; kaynağıyla her zaman tutarlı olmalıdır (türetim anında).

## 6. Açıklayıcı Bloklar (Expository Family)

Bu ailenin tüm üyeleri Ortak Blok Sözleşmesi'ni (§5) devralır. Aşağıda her tip için yalnızca tipe özgü farklar yazılır.

### 6.1 `definition` — Definition

**Purpose.** Bir terimin/kavramın tek, kanonik, resmî tanımını verir; okuyucunun terimi kesin sınırlarıyla ayırt etmesini sağlar.

**Learning Objective.** "Hatırlama/Anlama" düzeyi LO'lara hizmet eder (örn. "tanımlar", "adlandırır"). Tek bir Concept'in kanonik tanımını taşır.

**When to Use.** Bir Concept ilk kez tanıtılırken; bir terimin sınırları quiz'de ölçülecekse; başka blokların dayandığı ortak terim gerektiğinde.

**When NOT to Use.** Terim yerine bir *süreç* anlatılacaksa → `explanation`/`procedure`. Bir *kural* ifade edilecekse → `rule`. Tanım + örnek + işlem birlikte isteniyorsa bölünmelidir (God Block, AP-02).

**Required Fields.** Ortak §5.1'e ek: `term` (tanımlanan Concept'in kanonik adı, Concept Registry'ye bağlı), `canonical_definition` (Fact Node referansı — tanım bir kanonik olgudur), `genus_differentia` (bağlı olduğu üst küme + ayırt edici özellik) alanlarının anlamı doldurulmalıdır.

**Optional Fields.** Karşıt terim (`contrastsWith`), kısa etimoloji notu, alan-içi bağlam.

**Metadata.** Pedagojik katmanda tek Concept, tek Fact Node zorunlu; zorluk opsiyonel.

**Validation Rules.** `DEF-01` Tam olarak 1 Concept'e bağlı olmalı. `DEF-02` Tanım metni ≤3 cümle olmalı (bilişsel yük). `DEF-03` Döngüsel tanım yasak (terim kendisiyle tanımlanamaz). `DEF-04` Tanım bir Fact Node'a bağlı olmalı; satır içi kanon yazımı yasak (M-06). `DEF-05` Örnek/işlem içeremez.

**Pedagogical Rules.** Tek kavram, tek tanım; yeni kavram sayısı ≤1 (P-03). Tanım öz ve ayırt edici olmalı, dolgu içermemeli.

**AI Generation Rules.** Grounding Set'te ilgili Fact Node yoksa `INSUFFICIENT_INPUT` (anayasa §14.7). Tanımı "iyileştirmek" için anlam değiştirmek yasak (G7). Yeni terim uydurmak yasak (G9).

**Editorial Rules.** Kanonik ad Concept Registry ile birebir; alias yalnızca ilk tanıtımda (anayasa §7.4). Tanım Domain Owner onayı gerektirir (terminoloji otoritesi).

**Accessibility Rules.** §5.5 tabanı; ek olarak sembol/kısaltma ilk kullanımda açılır.

**Rendering Rules.** Terim görsel olarak vurgulanır; tanım gövdesi tek, ayrık birim olarak render edilir; sabit şablona gömülmez.

**Search Index Rules.** Terimin kanonik adı ve aliasları yüksek ağırlıkla indekslenir; tanım Fact Node kimliğiyle bağlanır.

**Relations with Other Blocks.** Beklenen: `elaborates`→ (bir explanation onu detaylandırır), `exampleOf`← (worked_example ona örnek verir), `contradicts` (yalnızca çelişki tespitinde). `requires` ile önkoşul kavramlara bağlanır.

**Common Mistakes.** Tanıma örnek gömmek; iki kavramı tek tanımda birleştirmek; belirsiz/çevirisel tanım ("X, X demektir").

**Anti-patterns.** *DEF-AP1 — Circular Definition:* terimi kendisiyle tanımlamak. *DEF-AP2 — Overloaded Definition:* birden çok kavramı tek tanıma sıkıştırmak (AP-04 türevi).

**Good Example.** "Paralelkenar: karşılıklı kenarları hem paralel hem eşit uzunlukta olan dörtgen." (üst küme: dörtgen; ayırt edici: karşılıklı kenarların paralel ve eşit olması.)

**Bad Example.** "Paralelkenar, paralelkenar şeklindeki dörtgendir ve alanı taban çarpı yüksekliktir." (döngüsel + tanıma formül/işlem gömülü — DEF-01/DEF-05 ihlali.)

**Definition of Done.** §5.8 tabanı + DEF-01…05 PASS + Domain Owner terminoloji onayı + tek Fact Node bağı doğrulandı.

### 6.2 `concept` — Concept

**Purpose.** Bir kavramı tanıtır, zihinsel model kurar ve öğrenciyi kavramın "ne olduğu ve neden önemli olduğu" ile tanıştırır. `definition`den farkı: tanım *sınır* çizer, concept *anlam ve bağlam* kurar.

**Learning Objective.** "Anlama" düzeyi (örn. "açıklar", "örneklendirir", "sınıflandırır").

**When to Use.** Yeni bir kavramın sezgisel kavranışı gerektiğinde; bir konu kümesinin giriş bloğu olarak.

**When NOT to Use.** Yalnızca resmî sınır gerekiyorsa → `definition`. Süreç/işlem gerekiyorsa → `procedure`. Karşılaştırma gerekiyorsa → `comparison`.

**Required Fields.** §5.1'e ek: `primary_concept` (tek Concept), `mental_model` (kurulan sezgisel çerçeve), en az bir bağlam cümlesi.

**Optional Fields.** Analoji notu, yaygın önyargı işareti (`misconception` kenarına aday), görsel referans.

**Metadata.** Tek `primary_concept`; ek kavramlar yalnızca `relatedTo` ile referanslanır, tanıtılmaz.

**Validation Rules.** `CON-01` Tam olarak 1 birincil Concept. `CON-02` Blok başına ≤1 yeni kavram (P-03). `CON-03` Resmî tanımı tekrar etmez; `definition` bloğuna `elaborates`/`relatedTo` ile bağlanır. `CON-04` Analoji varsa yanıltıcı olmamalı (editör onayı).

**Pedagogical Rules.** Bilişsel yük düşük; önce sezgi, sonra kesinlik. İkinci bir kavram tanıtılamaz.

**AI Generation Rules.** Analoji yalnızca Grounding Set'teki olgularla tutarlıysa üretilir; uydurma analoji yasak. Kavram Registry'de yoksa üretimi durdur (§14.5).

**Editorial Rules.** Birincil Concept Domain Owner onayı; analoji kültürel/olgusal olarak doğrulanır.

**Accessibility Rules.** §5.5; analoji metni görsel olmayan okuyucu için de anlamlı olmalı.

**Rendering Rules.** Giriş bloğu olarak öne çıkar; ayrık birim; sabit şablona gömülmez.

**Search Index Rules.** Birincil Concept kanonik adı yüksek ağırlık; analoji terimleri indekslenmez (arama gürültüsü).

**Relations with Other Blocks.** `relatedTo` (ilişkili kavramlar), `elaborates`→`definition`, `requires` (önkoşul kavramlar), `misconception`→ (Extended, ilgili yaygın hata).

**Common Mistakes.** Concept'i gizli tanıma çevirmek; iki kavramı birlikte tanıtmak; analojiyi olgu gibi sunmak.

**Anti-patterns.** *CON-AP1 — Definition-in-Disguise:* concept'i resmî tanımın kopyası yapmak (SSoT ihlali). *CON-AP2 — Concept Overload:* tek blokta birden çok kavram.

**Good Example.** "Enlem, bir noktanın Ekvator'a olan açısal uzaklığını kuzey–güney ekseninde tarif eder; haritada 'yatay' konumu belirler." (sezgi + bağlam, tek kavram.)

**Bad Example.** "Enlem ve boylam, koordinat sistemidir; enlem 0–90°, boylam 0–180°'dir ve GPS bunları kullanır." (iki kavram + olgu yığını → CON-01/CON-02 ihlali.)

**Definition of Done.** §5.8 + CON-01…04 PASS + tek kavram doğrulandı + ilgili `definition` bloğuna kenar kuruldu.

### 6.3 `explanation` — Explanation

**Purpose.** Bir olgu, ilişki veya süreci "neden" ve "nasıl" ekseninde açıklar; öğrencinin neden-sonuç bağını kurmasını sağlar.

**Learning Objective.** "Anlama/Analiz" düzeyi (örn. "açıklar", "ilişkilendirir", "gerekçelendirir").

**When to Use.** Bir olgunun nedeni/mekanizması öğretilecekse; bir kuralın *neden* geçerli olduğu anlatılacaksa (kuralın kendisi `rule`'da kalır).

**When NOT to Use.** Adım adım *yapılış* → `procedure`. Tek örnekle gösterim → `worked_example`. Resmî tanım → `definition`.

**Required Fields.** §5.1'e ek: `explains` (hedef Concept/Fact Node), `causal_chain` (neden-sonuç bağının açık ifadesi).

**Optional Fields.** Karşı-örnek notu, sınır koşulu, ilgili `formula` referansı.

**Metadata.** Açıkladığı Fact Node'lar PINNED referanslı; çıkarımlar (yorum) Block içinde kalır (anayasa §4.5 sınırı).

**Validation Rules.** `EXP-01` En az bir açık neden-sonuç bağı içermeli. `EXP-02` Kullandığı her olgu Fact Node'a bağlı (M-06). `EXP-03` Paragraf ≤5 cümle, iç içe koşul ≤2 (anayasa §11.3). `EXP-04` Olgu ile yorum aynı cümlede karışamaz (AP-05).

**Pedagogical Rules.** Yeni kavram ≤1; açıklama önkoşulları `requires` ile getirilmiş olmalı; tanımsız terim bırakılamaz (AP-11).

**AI Generation Rules.** Neden-sonuç yalnızca Grounding Set'teki olgulardan türetilir; olmayan nedensellik uydurulamaz (G1). Belirsizse `INSUFFICIENT_INPUT`.

**Editorial Rules.** Nedensellik iddiaları kaynağa dayanmalı; "çünkü" ile bağlanan her iddia doğrulanır.

**Accessibility Rules.** §5.5; uzun açıklama mantıksal alt birimlere ayrılır.

**Rendering Rules.** Akış korunur; adım/koşul yapısı görsel olarak izlenebilir ama renge bağımlı değil.

**Search Index Rules.** Açıkladığı Concept + Fact Node ile indekslenir; "neden X" tipi sorgulara bağlanır.

**Relations with Other Blocks.** `elaborates`→(`definition`/`rule`/`formula`), `requires` (önkoşullar), `relatedTo`.

**Common Mistakes.** Açıklama yerine tanım/olgu listesi vermek; nedensellik atlamak; olgu-yorum karışımı.

**Anti-patterns.** *EXP-AP1 — Assertion Without Cause:* "böyledir" deyip nedeni atlamak. *EXP-AP2 — Fact Dump:* neden-sonuç yerine olgu yığını.

**Good Example.** "Kesir sadeleştirilir çünkü pay ve payda ortak bölene bölündüğünde kesrin değeri değişmez; bu, aynı oranı daha küçük sayılarla ifade etmeyi sağlar." (açık nedensellik.)

**Bad Example.** "Kesirler sadeleştirilir. Sadeleştirme önemlidir. 4/8 = 1/2." (nedensellik yok, olgu yığını → EXP-01 ihlali.)

**Definition of Done.** §5.8 + EXP-01…04 PASS + tüm olgular Fact Node'a bağlı + nedensellik editör onaylı.

### 6.4 `rule` — Rule

**Purpose.** Bir kuralı, kapsamını ve istisnalarını kesin biçimde ifade eder (özellikle Türkçe dilbilgisi ve Vatandaşlık).

**Learning Objective.** "Hatırlama/Uygulama" (örn. "uygular", "listeler", "ayırt eder").

**When to Use.** Bir dilbilgisi/hukuk/matematik kuralı öğretilecekse; kuralın istisnalarıyla birlikte kesin ifadesi gerekliyse.

**When NOT to Use.** Kuralın *nedeni* → `explanation`. Kuralın *uygulanışı* adım adım → `procedure`. Hesap kuralı formülse → `formula`.

**Required Fields.** §5.1'e ek: `rule_statement` (kanonik kural ifadesi; Fact Node), `scope_conditions` (kuralın geçerli olduğu koşullar), `exceptions` (istisnalar listesi; boşsa açıkça "istisna yok").

**Optional Fields.** İstisna örneği referansı, ilgili kurala `relatedTo`.

**Metadata.** Kural ve her istisnası ayrı Fact Node olabilir; hepsi PINNED.

**Validation Rules.** `RUL-01` Kapsam koşulları açık olmalı. `RUL-02` İstisnalar sayılı ve ≤2 iç içe koşul (§11.3). `RUL-03` Kural Fact Node'a bağlı. `RUL-04` "Her zaman/asla" ifadeleri istisna varsa yasak (yanlış mutlaklık).

**Pedagogical Rules.** Önce kural, sonra istisna; istisna sayısı çoksa çoklu `rule` bloğuna bölünür (bilişsel yük).

**AI Generation Rules.** İstisnaları uydurmak veya atlamak yasak; yalnızca Grounding Set'teki istisnalar. Kural metni birebir korunur (G7).

**Editorial Rules.** Kural ve istisnalar mevzuat/dilbilgisi otoritesine (Domain Owner) doğrulatılır.

**Accessibility Rules.** §5.5; kural ve istisna görsel olarak ayrışır ama yalnızca renge dayanmaz.

**Rendering Rules.** Kural ana ifade olarak öne çıkar; istisnalar ayrı, ikincil ama görünür.

**Search Index Rules.** Kural adı + ilgili Concept indekslenir; istisnalar da aranabilir.

**Relations with Other Blocks.** `elaborates`←`explanation` (nedenini açıklar), `exampleOf`←`worked_example`, `relatedTo` (bağlı kurallar), `contradicts` (çelişen kural tespiti).

**Common Mistakes.** İstisnaları atlamak; kuralı nedeniyle karıştırmak; mutlaklık iddiası ("istisnasız").

**Anti-patterns.** *RUL-AP1 — Exception Blindness:* istisnayı gizlemek. *RUL-AP2 — Rule+Reason Merge:* kuralı `explanation` içeriğiyle birleştirmek.

**Good Example.** "Büyük ünlü uyumu: bir sözcükte kalın ünlüyü kalın, ince ünlüyü ince ünlü izler. İstisna: birleşik ve bazı alıntı sözcükler (ör. 'kitap')."

**Bad Example.** "Büyük ünlü uyumu her zaman geçerlidir ve Türkçenin en önemli kuralıdır." (istisna gizlenmiş + mutlaklık → RUL-01/RUL-04 ihlali.)

**Definition of Done.** §5.8 + RUL-01…04 PASS + istisnalar Domain Owner onaylı + kapsam koşulları eksiksiz.

### 6.5 `formula` — Formula

**Purpose.** Bir kavramı hesaplayan kanonik formülü ve değişkenlerini kesin biçimde verir (özellikle Matematik).

**Learning Objective.** "Uygulama" (örn. "hesaplar", "uygular").

**When to Use.** Bir niceliğin hesaplanması gerektiğinde; bir kavramın matematiksel ifadesi kanonikse.

**When NOT to Use.** Formülün *türetilişi* → `explanation`/`worked_example`. Formülün *adımlı uygulanışı* → `procedure`. Sözel kural → `rule`.

**Required Fields.** §5.1'e ek: `formula_expression` (kanonik ifade; **Fact Node**, `formulaOf` kenarıyla ilgili Concept'e bağlı), `variables` (her değişkenin adı ve anlamı), `units` (varsa birimler).

**Optional Fields.** Geçerlilik koşulu, alternatif eşdeğer form, ilgili `worked_example` referansı.

**Metadata.** Formül tek Fact Node; `formulaOf` (Extended kenar, anayasa §3.3) ile Concept'e bağlanır. Referanslar PINNED **ZORUNLU** (M-07).

**Validation Rules.** `FRM-01` Tüm değişkenler tanımlı olmalı (tanımsız sembol yasak). `FRM-02` `formulaOf` kenarı zorunlu. `FRM-03` Formül Fact Node'a bağlı ve PINNED (M-07). `FRM-04` Formül "sadeleştirilerek" değiştirilemez (G4). `FRM-05` Birim tutarlılığı doğrulanmış olmalı.

**Pedagogical Rules.** Bir blokta tek formül; değişken sayısı çoksa açıklama ayrı `explanation`a taşınır.

**AI Generation Rules.** Formülü birebir korur (G4/G6); değişken adı/sayı değiştirmez. Grounding Set'te formül Fact Node yoksa üretmez. **(v1.1)** `formula`, sembolik ifadenin **SSoT'udur**; `worked_example` bunu yeniden yazmaz, `variable_binding` ile referanslar (§8.1 Symbolic Binding). Formülün değişken kümesi değiştiğinde bağlı worked_example'lar Stale Queue'ya girer.

**Editorial Rules.** Formül Domain Owner (Matematik) tarafından doğrulanır; birim ve geçerlilik koşulu kontrol edilir.

**Accessibility Rules.** §5.5; matematiksel ifade için metinsel/okunabilir eşdeğer sağlanır (ör. "taban çarpı yükseklik bölü iki"), yalnızca görsel sembole güvenilmez.

**Rendering Rules.** Formül ayrık, net render; sembollerin okunabilir metin karşılığı erişilebilir; kanonik ifadeden sapma yok.

**Search Index Rules.** İlgili Concept + `formulaOf` bağı indekslenir ("üçgen alanı formülü" tipi sorgu).

**Relations with Other Blocks.** `formulaOf`→Concept (zorunlu), `exampleOf`←`worked_example`, `elaborates`←`explanation` (türetme), `requires` (önkoşul kavram).

**Common Mistakes.** Değişkeni tanımsız bırakmak; formülü "kolaylaştırmak"; birim atlamak; formüle örnek gömmek.

**Anti-patterns.** *FRM-AP1 — Naked Formula:* değişkenleri tanımlamadan formül vermek. *FRM-AP2 — Formula Drift:* formülü değiştirmek (anayasa AP-19).

**Good Example.** "Üçgenin alanı: A = (a × h) / 2. Burada a = taban uzunluğu, h = tabana ait yükseklik. Birim: alan birimi (ör. cm²)."

**Bad Example.** "Alan yaklaşık taban çarpı yüksekliktir." (÷2 düşmüş = formül bozma + değişken tanımsız → FRM-01/FRM-04 ihlali.)

**Definition of Done.** §5.8 + FRM-01…05 PASS + `formulaOf` kenarı kurulu + PINNED referans + Domain Owner onayı.

### 6.6 `comparison` — Comparison

**Purpose.** İki veya daha fazla öğeyi, **önceden tanımlı boyutlar** üzerinden sistematik karşılaştırır.

**Learning Objective.** "Analiz" (örn. "karşılaştırır", "ayırt eder").

**When to Use.** İki kavram/olay/nesne arasındaki fark ve benzerlikler öğrenme hedefiyse (örn. enlem–boylam, iki savaş cephesi).

**When NOT to Use.** Tek öğe tanıtımı → `concept`/`definition`. Kronolojik dizi → `timeline`. Karar dalı → `decision_tree`.

**Required Fields.** §5.1'e ek: `compared_items` (≥2, her biri Concept referansı), `dimensions` (karşılaştırma boyutları), boyut × öğe hücrelerinin olgu değerleri (Fact Node'a bağlı).

**Optional Fields.** Sonuç/çıkarım notu (yorum, Block içinde), görsel karşılaştırma referansı.

**Metadata.** Her hücre olgusu Fact Node'a bağlı; karşılaştırılan Concept'ler `relatedTo` ile bağlı.

**Validation Rules.** `CMP-01` ≥2 öğe ve ≥1 ortak boyut. `CMP-02` Tüm öğeler aynı boyutlarda karşılaştırılmalı (asimetrik karşılaştırma yasak). `CMP-03` **(v1.1 — §5.9)** Canonical Fact hücreleri Fact Node'a bağlı; Contextual Data (yalnızca bu karşılaştırmaya özgü betimleyici hücreler) düğümleştirilmez. `CMP-04` Karşılaştırılan öğeler gerçekten karşılaştırılabilir olmalı (kategori hatası yasak).

**Pedagogical Rules.** Boyut sayısı yönetilebilir olmalı; çok boyut bilişsel yükü artırır (öğe×boyut hücre sayısı makul).

**AI Generation Rules.** Hücre değerleri yalnızca Grounding Set'ten; eksik hücreyi uydurmak yasak (boşsa `INSUFFICIENT_INPUT`).

**Editorial Rules.** Boyutların adil ve tarafsız seçildiği doğrulanır (yanlı karşılaştırma yasak).

**Accessibility Rules.** §5.5; karşılaştırma yapısı doğrusal okumada da (satır satır) anlamlı olmalı; yalnızca tabloya bağımlı olmamalı.

**Rendering Rules.** Karşılaştırma ızgarası olarak render edilebilir; ancak yapı erişilebilir metne çözülebilmeli; renk tek ayırt edici olamaz.

**Search Index Rules.** Karşılaştırılan Concept'ler ve boyutlar indekslenir ("X ile Y farkı").

**Relations with Other Blocks.** `relatedTo` (karşılaştırılan Concept'ler), `requires` (öğelerin tanımları), `elaborates`.

**Common Mistakes.** Öğeleri farklı boyutlarda karşılaştırmak; karşılaştırılamaz kategorileri karşılaştırmak; sonucu olgu gibi sunmak.

**Anti-patterns.** *CMP-AP1 — Apples-to-Oranges:* kategori uyuşmazlığı. *CMP-AP2 — Biased Dimensions:* bir öğeyi kayıran boyut seçimi.

**Good Example.** "Enlem vs. Boylam — Referans: Ekvator vs. Başlangıç meridyeni; Yön: kuzey-güney vs. doğu-batı; Aralık: 0–90° vs. 0–180°." (aynı boyutlar, simetrik.)

**Bad Example.** "Enlem önemlidir, boylam ise 180 dereceye kadar gider." (asimetrik + boyutsuz → CMP-01/CMP-02 ihlali.)

**Definition of Done.** §5.8 + CMP-01…04 PASS + simetrik boyutlar doğrulandı + hücre olguları Fact Node'a bağlı.

### 6.7 `reference` — Reference

**Purpose.** Kanonik bir kaynağa/otoriteye (mevzuat maddesi, resmî belge, birincil kaynak) yapısal atıf sağlar; içeriğin doğrulanabilirliğini destekler.

**Learning Objective.** Doğrudan bir öğrenme davranışı üretmez; **destekleyici** bloktur. Yine de bağlı olduğu bir LO'yu destekler (§5.1 gereği ≥1 LO bağı; buraya "kaynağı doğrular" LO'su ile bağlanır).

**When to Use.** Bir olgunun kanonik kaynağını öğrenciye/denetçiye göstermek gerektiğinde; mevzuat/tarihî birincil kaynağa atıf gerektiğinde.

**When NOT to Use.** Kaynağın *içeriğini* öğretmek istiyorsak → uygun expository tip. İç blok bağlantısı için → kenar (edge), `reference` bloğu değil.

**Required Fields.** §5.1'e ek: `source_identity` (kaynağın kanonik kimliği: ad, yayıncı/otorite, tarih), `cited_fact_nodes` (bu kaynağın desteklediği Fact Node'lar).

**Optional Fields.** Sayfa/madde konumu, erişim notu.

**Metadata.** Kaynak kanonik medya/kaynak kütüğüne bağlı; telif/kullanım hakkı doğrulanmış (anayasa §21.2).

**Validation Rules.** `REF-01` Kaynak kimliği eksiksiz (ad + otorite + tarih). `REF-02` En az bir Fact Node'a bağlı olmalı (yetim referans yasak). `REF-03` Telif/kullanım hakkı doğrulanmış olmalı. `REF-04` Kaynak erişilemez/geçersizse `deprecated` işaretlenir.

**Pedagogical Rules.** Referans öğretici içerik taşımaz; olgu iddiası içeremez (olgu Fact Node'da yaşar).

**AI Generation Rules.** **Kaynak uydurmak kesinlikle yasak (G2, AP-18).** AI yalnızca Grounding Set'te verilen kaynağı biçimlendirir; yeni kaynak atfedemez.

**Editorial Rules.** Kaynak insan reviewer tarafından **birebir** doğrulanır; doğrulanamayan kaynak yayınlanamaz.

**Accessibility Rules.** §5.5; kaynak kimliği tam metin olarak erişilebilir.

**Rendering Rules.** Atıf, ilişkili olduğu olgu/blokla görsel olarak ilişkilendirilir; ayrık ve doğrulanabilir.

**Search Index Rules.** Kaynak adı ve otorite indekslenir; ama kaynak, olgunun kendisi olarak indekslenmez (SSoT: olgu Fact Node'da).

**Relations with Other Blocks.** `relatedTo`/destekleme bağı ile Fact Node ve ilgili expository bloklara bağlanır.

**Common Mistakes.** Kaynağı olgu gibi kullanmak; yetim referans; doğrulanmamış kaynak.

**Anti-patterns.** *REF-AP1 — Phantom Source:* var olmayan/uydurma kaynak (AP-18). *REF-AP2 — Orphan Citation:* hiçbir olguya bağlı olmayan atıf.

**Good Example.** "Kaynak: T.C. Anayasası, Madde 2 (1982). Desteklediği olgu: 'Türkiye Cumhuriyeti demokratik, laik ve sosyal bir hukuk devletidir.'" (kaynak + bağlı Fact Node.)

**Bad Example.** "Bazı kaynaklara göre bu böyledir." (kaynak kimliği yok, yetim → REF-01/REF-02 ihlali.)

**Definition of Done.** §5.8 + REF-01…04 PASS + kaynak insan reviewer'ca doğrulandı + telif hakkı teyitli + ≥1 Fact Node bağı.

### 6.8 `example` — Example

**Purpose.** Bir kavramın veya kategorinin tek bir somut **örneğini (instance)** sunar; soyut kavramı gerçek bir vakayla somutlaştırır. `worked_example`den farkı: `example` "neyin örneği olduğunu" gösterir (çözüm adımı yoktur), `worked_example` bir problemi adım adım çözer.

**Learning Objective.** "Anlama" (örn. "örneklendirir", "sınıflandırır").

**When to Use.** Bir kavram/kategori somut bir örnekle pekiştirilecekse ve gösterilecek şey bir *çözüm süreci değil, bir örnek olgu/durum* ise (ör. "İstanbul'un Fethi, bir kuşatma savaşı örneğidir").

**When NOT to Use.** Adım adım problem çözümü → `worked_example`. Genel yöntem → `procedure`. Kavramın kendisi → `concept`/`definition`. Karşılaştırma → `comparison`.

**Required Fields.** §5.1'e ek: `illustrated_concept` (örneklediği Concept/kategori), `instance` (somut örnek; olgusalsa Fact Node bağı), `exampleOf_edge` (örneklediği kavrama `exampleOf` kenarı, anayasa §3.3 Core).

**Optional Fields.** Örneğin neden tipik/temsili olduğu notu, karşıt (non-örnek) işareti.

**Metadata.** Örnek olgu Fact Node'a bağlı; `exampleOf` kenarı zorunlu; örneklenen Concept Registry'ye bağlı.

**Validation Rules.** `EXM-01` `exampleOf` kenarı zorunlu (yetim örnek yasak). `EXM-02` Örnek gerçekten kategorinin bir üyesi olmalı (yanlış örnek yasak). `EXM-03` Örnek olgu ise Fact Node'a bağlı (M-06). `EXM-04` Çözüm adımı/işlem içeremez (o `worked_example`). `EXM-05` Tek örnek/tek kategori (çoklu kategori karışımı yasak).

**Pedagogical Rules.** Örnek temsili ve açık olmalı; yeni kavram tanıtmaz (örneklenen kavram önce `requires`/mevcut olmalı). Aşırı istisnai örnek kavramı çarpıtır; tipik örnek seçilir.

**AI Generation Rules.** Örneği yalnızca Grounding Set'ten seçer; örnek uydurmaz; örneğin kategoriye ait olduğunu olgudan doğrular (G1). Örnek olguyu Fact Node'dan alır, yeniden yazmaz.

**Editorial Rules.** Örneğin kategoriye gerçekten ait olduğu ve temsili olduğu Domain Owner'ca doğrulanır.

**Accessibility Rules.** §5.5; örnek metinle bağımsız anlaşılır; görsele bağlıysa alt metin.

**Rendering Rules.** Örnek, örneklediği kavramla ilişkili ama ayrık render; sabit şablona gömülmez.

**Search Index Rules.** Örneklenen Concept + örnek Fact Node indekslenir; örnek, kategorinin kanonik tanımı olarak indekslenmez (SSoT).

**Relations with Other Blocks.** `exampleOf`→Concept/kategori (zorunlu), `relatedTo`, `requires` (örneklenen kavram).

**Common Mistakes.** Örneğe çözüm adımı gömmek (worked_example ile karıştırmak); kategoriye ait olmayan/atipik örnek; `exampleOf` kenarını atlamak; örneği tanımın yerine koymak.

**Anti-patterns.** *EXM-AP1 — Solution Creep:* örneğe adım adım çözüm eklemek (yanlış tip). *EXM-AP2 — Atypical Example:* kavramı yanıltıcı biçimde temsil eden istisnai örnek. *EXM-AP3 — Orphan Example:* `exampleOf` kenarı olmayan örnek.

**Good Example.** "İstanbul'un Fethi (1453), bir *kuşatma savaşı* örneğidir: uzun süreli kuşatma, sur aşımı ve teslim dinamiklerini barındırır." (`exampleOf`→'kuşatma savaşı', olgu Fact Node'a bağlı, çözüm adımı yok.)

**Bad Example.** "Kuşatma savaşı örneği: önce surları kuşat, sonra topla döv, sonra gir…" (kavramın örneği değil, adım adım süreç → EXM-04 ihlali; bu `procedure`/`worked_example`.)

**Definition of Done.** §5.8 + EXM-01…05 PASS + `exampleOf` kenarı kurulu + örneğin kategoriye aidiyeti doğrulandı + örnek olgu Fact Node'a bağlı.

## 7. Yapısal Bloklar (Structured Family)

Structured aile üyeleri bilgiyi mekânsal/ilişkisel/kronolojik yapıda düzenler. Ortak ek risk: **yapı, bilginin yerini alamaz** — her yapısal blok, taşıdığı olgular için Fact Node'lara bağlıdır ve yapı yalnızca *sunum düzenidir*. Hepsi §5'i devralır.

### 7.1 `table` — Table

**Purpose.** İlişkisel/çok boyutlu veriyi satır ve sütun olarak, taranabilir biçimde sunar.

**Learning Objective.** "Hatırlama/Analiz" (örn. "eşleştirir", "sınıflandırır", "karşılaştırır").

**When to Use.** Aynı boyutlarda çok sayıda öğe listelenip taranacaksa; yapılandırılmış veri karşılaştırması gerektiğinde.

**When NOT to Use.** Yalnızca 2 öğe karşılaştırması → `comparison`. Kronoloji → `timeline`. Süreç → `flow`. Sırasız kontrol maddeleri → `checklist`.

**Required Fields.** §5.1'e ek: `columns` (sütun tanımları), `rows` (satır verileri), `caption` (tablonun ne gösterdiği). Hücreler §5.9'a göre sınıflanır: **Canonical Fact** hücreleri Fact Node'a referans verir; **Contextual Data** hücreleri blok içinde kalır.

**Optional Fields.** Sıralama anahtarı, birim satırı, kaynak referansı.

**Metadata.** Tablo bir olgu/veri *kümesini* sunar, yeni kanonik olgu üretmez. Canonical Fact hücreleri Fact Node'a bağlıdır; Contextual Data hücreleri kaynağa izlenebilir olmalı ama düğümleştirilmez (§5.9, mikro-fragmentasyon önlemi).

**Validation Rules.** `TBL-01` Her satır tüm sütunlarda tutarlı (eksik/kaçık hücre yasak veya açıkça "veri yok"). `TBL-02` Caption zorunlu. `TBL-03` **(v1.1 revize — §5.9)** Yalnızca **Canonical Fact** hücreleri Fact Node'a referans verir (M-06); **Contextual Data** hücreleri düğümleştirilmez. Her hücreyi Fact Node yapmak YASAKTIR (mikro-fragmentasyon). `TBL-04` Tek hücrelik/tek satırlık "tablo" yasak (yanlış tip; başka tipe yönlendir). `TBL-05` Sütun başlıkları anlamlı ve benzersiz. `TBL-06` Bir Contextual Data hücresi yeni bir kanonik olgu *ilan edemez*; kanonik olgu ise Canonical Fact olarak Fact Node'a bağlanır.

**Pedagogical Rules.** Tablo bir öğrenme hedefine hizmet etmeli; "veri için veri" yasak (dolgu). Boyut/satır sayısı bilişsel olarak taranabilir olmalı.

**AI Generation Rules.** Hücreleri Grounding Set'ten doldurur; boş hücreyi uydurmaz. Sütun uydurarak veri şişirmek yasak.

**Editorial Rules.** Tablo tutarlılığı ve caption doğruluğu kontrol edilir.

**Accessibility Rules.** §5.5 + **katı**: her tablo başlık satırı/sütunu semantik olarak işaretlenmeli; ekran okuyucu için satır-sütun ilişkisi korunmalı; tablo doğrusal okumada da anlamlı özet taşımalı (caption).

**Rendering Rules.** Satır/sütun ilişkisi semantik olarak render edilir; yalnızca görsel hizalamaya güvenilmez; küçük ekranda yapı bozulmadan yeniden akışa girebilmeli.

**Search Index Rules.** Caption + sütun başlıkları + hücre Concept/Fact Node'ları indekslenir.

**Relations with Other Blocks.** `relatedTo`, `elaborates`←`explanation`, `exampleOf`.

**Common Mistakes.** Caption'sız tablo; düzensiz hücreler; tabloyu tek öğe için kullanmak; olguları hücreye satır içi yazıp Fact Node'a bağlamamak.

**Anti-patterns.** *TBL-AP1 — Layout Table:* veriyi değil, görsel yerleşimi taşıyan sahte tablo. *TBL-AP2 — Orphan Data:* Fact Node'a bağlı olmayan hücre olguları.

**Good Example.** "İklim kuşakları (Caption). Sütunlar: Kuşak | Enlem aralığı | Belirgin özellik. Satırlar: Tropikal | 0–23,5° | yıl boyu sıcak … " (tutarlı, caption'lı, hücreler Fact Node'a bağlı.)

**Bad Example.** Başlıksız, bazı hücreleri boş, tek satırı olan "tablo". (TBL-01/02/04 ihlali.)

**Definition of Done.** §5.8 + TBL-01…05 PASS + erişilebilir başlık işaretlemesi + tüm hücre olguları Fact Node'a bağlı.

### 7.2 `timeline` — Timeline

**Purpose.** Olayları kronolojik sırada dizerek zamansal ilişkiyi görünür kılar (özellikle Tarih).

**Learning Objective.** "Hatırlama/Analiz" (örn. "sıralar", "ilişkilendirir").

**When to Use.** Olayların *sırası* öğrenme hedefiyse; neden-sonuğun zaman ekseninde izlenmesi gerektiğinde.

**When NOT to Use.** Tek olay açıklaması → `explanation`. Sırasız liste → `checklist`. Süreç adımları (zaman değil mantık sırası) → `procedure`/`flow`.

**Required Fields.** §5.1'e ek: `events` (her biri: kanonik tarih + olay, **Fact Node** bağı), kronolojik `order`.

**Optional Fields.** Dönem/çağ etiketi, neden-sonuç işareti, harita referansı.

**Validation Rules.** `TML-01` En az 2 olay. `TML-02` Her olay bir tarih Fact Node'una bağlı; tarih uydurma yasak (G3). `TML-03` Kronolojik sıra tutarlı (çelişen tarih sırası yasak). `TML-04` Tarihler kanonik ifadeden sapmaz.

**Pedagogical Rules.** Olay sayısı taranabilir olmalı; aşırı yoğun timeline alt-dönemlere bölünür (bilişsel yük).

**AI Generation Rules.** Tarihleri birebir korur (G3/G6); eksik tarihi uydurmaz. Sıralamayı olgudan türetir, tahmin etmez.

**Editorial Rules.** Tarihler Domain Owner (Tarih) tarafından doğrulanır.

**Accessibility Rules.** §5.5; kronoloji doğrusal metinde de okunabilir; yön/sıra yalnızca görsele bağlı değil.

**Rendering Rules.** Zaman ekseni semantik sırayı korur; olaylar ayrık; sıra renkten bağımsız anlaşılır.

**Search Index Rules.** Olay Concept'leri + tarih Fact Node'ları indekslenir.

**Relations with Other Blocks.** `elaborates`←`explanation` (neden-sonuç), `relatedTo`, `requires`.

**Common Mistakes.** Tarih uydurmak/yaklaştırmak; sırayı bozmak; timeline'ı neden-sonuç açıklamasıyla karıştırmak.

**Anti-patterns.** *TML-AP1 — Fuzzy Dating:* "1453 civarında" gibi belirsizleştirme (anayasa AP-17/iyi örnek). *TML-AP2 — Order Drift:* olguya aykırı sıralama.

**Good Example.** "1919 – Kurtuluş Savaşı'nın başlaması → 1920 – TBMM'nin açılması → 1922 – Büyük Taarruz → 1923 – Cumhuriyet'in ilanı." (kesin tarihler, doğru sıra, her olay Fact Node'a bağlı.)

**Bad Example.** "1920'lerde bir ara Cumhuriyet ilan edildi, ondan önce de savaş vardı." (belirsiz tarih + bozuk sıra → TML-02/TML-03 ihlali.)

**Definition of Done.** §5.8 + TML-01…04 PASS + tarihler Domain Owner onaylı + her olay Fact Node'a bağlı.

### 7.3 `diagram` — Diagram

**Purpose.** Yapısal/ilişkisel bir görseli (şema, yapı çizimi) **metinsel eşdeğeriyle birlikte** sunar; görsel öğrenmeyi destekler.

**Learning Objective.** "Anlama/Analiz" (örn. "gösterir", "ilişkilendirir").

**When to Use.** İlişki/yapı görselle daha iyi kavranıyorsa (ör. bir sistemin bileşenleri).

**When NOT to Use.** Süreç akışı → `flow`. Karar dalı → `decision_tree`. Coğrafi konum → `map_reference`. Tek görsele kısa not → `visual_note`.

**Required Fields.** §5.1'e ek: `visual_ref` (kanonik medya kütüğünden görsel), `alt_text` (**tam** metinsel eşdeğer), `described_elements` (görseldeki öğelerin Concept/Fact Node bağları).

**Optional Fields.** Etiketli bölge açıklamaları.

**Validation Rules.** `DGM-01` `alt_text` zorunlu ve görselin öğrenme değerini eşdeğer taşımalı (dekoratif alt metin yasak). `DGM-02` Görseldeki olgular Fact Node'a bağlı. `DGM-03` Görsel telif/kullanım hakkı doğrulanmış. `DGM-04` Görsel, metin olmadan anlam taşıyorsa alt metin bunu kapsamalı.

**Pedagogical Rules.** Görsel öğrenme değeri katmalı; dekoratif görsel yasak (dolgu). Yeni kavram ≤1.

**AI Generation Rules.** AI görsel *üretmez*; yalnızca Grounding Set'teki görsele **alt metin ve açıklama** üretebilir ve bu metin görselle tutarlı olmalı (uydurma öğe yasak).

**Editorial Rules.** Alt metnin görseli sadık temsil ettiği doğrulanır.

**Accessibility Rules.** §5.5 + **en katı**: alt metin görselin tüm öğrenme değerini içermeli; renk/şekil ayrımı metinle de ifade edilmeli; görsel olmadan blok yine de öğretmeli.

**Rendering Rules.** Görsel + alt metin birlikte sunulur; görsel yüklenemezse alt metin öğrenmeyi sürdürür.

**Search Index Rules.** `described_elements` Concept'leri + caption indekslenir; görselin kendisi olgu olarak indekslenmez.

**Relations with Other Blocks.** `elaborates`←`explanation`, `relatedTo`, `exampleOf`.

**Common Mistakes.** Zayıf/dekoratif alt metin; görseldeki olguyu Fact Node'a bağlamamak; telifsiz görsel.

**Anti-patterns.** *DGM-AP1 — Text-in-Image Trap:* öğrenme değerini yalnızca görsele gömüp metinsiz bırakmak (erişilebilirlik ihlali). *DGM-AP2 — Decorative Fill:* öğretmeyen süs görsel.

**Good Example.** Bir hücre şeması + alt metin: "Şema, hücrenin çekirdek, sitoplazma ve zar bileşenlerini ve bunların konumsal ilişkisini gösterir; çekirdek merkezdedir…" (tam eşdeğer.)

**Bad Example.** Görselin alt metni: "resim." (DGM-01 ihlali; öğrenme değeri erişilemez.)

**Definition of Done.** §5.8 + DGM-01…04 PASS + tam alt metin doğrulandı + görsel telifi teyitli.

### 7.4 `decision_tree` — Decision Tree

**Purpose.** Koşullu kararları dallanan bir yapıda sunar; öğrencinin "eğer… ise… değilse…" mantığını izlemesini sağlar.

**Learning Objective.** "Uygulama/Analiz" (örn. "seçer", "karar verir").

**When to Use.** Bir sonuç bir dizi koşula bağlıysa (ör. bir soru tipini tanıma, bir kuralın hangi durumda uygulanacağı).

**When NOT to Use.** Doğrusal süreç → `flow`/`procedure`. Karşılaştırma → `comparison`. Tek kural → `rule`.

**Required Fields.** §5.1'e ek: `root_question`, `branches` (her biri: koşul + sonuç/alt dal), terminal `outcomes`.

**Optional Fields.** Her dala örnek referansı.

**Validation Rules.** `DTR-01` Her dal karşılıklı dışlayan ve kapsayıcı koşullara sahip olmalı (belirsiz/örtüşen dal yasak). `DTR-02` Her yol bir terminal sonuca ulaşmalı (çıkmaz dal yasak). `DTR-03` İç içe derinlik ≤ makul sınır (bilişsel yük; anayasa §11.3 ruhu). `DTR-04` Koşullardaki olgular/kurallar Fact Node/`rule` bloğuna bağlı.

**Pedagogical Rules.** Dal sayısı ve derinliği yönetilebilir olmalı; karmaşık ağaç alt ağaçlara bölünür.

**AI Generation Rules.** Dal koşullarını yalnızca Grounding Set'teki kural/olgulardan türetir; koşul veya sonuç uydurmaz.

**Editorial Rules.** Dalların bütünlüğü (dışlayıcılık + kapsayıcılık) test edilir.

**Accessibility Rules.** §5.5; ağaç yapısı doğrusal metinde de izlenebilir olmalı ("Eğer A ise → …; değilse → …"); yön yalnızca görselden çıkmamalı.

**Rendering Rules.** Dal yapısı ve karar noktaları semantik olarak render; her yol izlenebilir; renk tek ayırt edici değil.

**Search Index Rules.** Kök soru + karar Concept'leri indekslenir.

**Relations with Other Blocks.** `requires`, `relatedTo`, `strategyFor` (Reserved — henüz kullanılamaz), `elaborates`←`rule`.

**Common Mistakes.** Örtüşen dallar; çıkmaz dal; aşırı derinlik; koşulu kurala bağlamamak.

**Anti-patterns.** *DTR-AP1 — Overlapping Branches:* aynı girdinin birden çok dala uyması. *DTR-AP2 — Dead End:* sonuca ulaşmayan yol.

**Good Example.** "Sözcük büyük ünlü uyumuna uyar mı? → Evet: kural geçerli. → Hayır: alıntı/birleşik mi? → Evet: istisna. → Hayır: hata." (dışlayıcı, kapsayıcı, terminal sonuçlu.)

**Bad Example.** "Kalınsa böyle, bazen inceyse şöyle, genelde…" (belirsiz, örtüşen, terminalsiz → DTR-01/DTR-02 ihlali.)

**Definition of Done.** §5.8 + DTR-01…04 PASS + dal bütünlüğü test edildi + koşullar Fact Node/`rule`'a bağlı.

### 7.5 `flow` — Flow

**Purpose.** Yönlü bir süreç akışını (aşamalar ve geçişler) sunar; `procedure`den farkı: flow *sistem/süreç akışını* modeller, procedure *öğrencinin izleyeceği adımları* verir.

**Learning Objective.** "Anlama/Uygulama" (örn. "gösterir", "izler").

**When to Use.** Bir sürecin aşamaları ve aralarındaki yönlü geçişler öğrenme hedefiyse (ör. bir yasal sürecin işleyişi).

**When NOT to Use.** Öğrencinin uygulayacağı işlem → `procedure`. Koşullu dallanma baskınsa → `decision_tree`. Kronoloji → `timeline`.

**Required Fields.** §5.1'e ek: `stages` (aşamalar), `transitions` (yönlü geçişler), `start` ve `end` noktaları.

**Optional Fields.** Aşama başına kısa açıklama referansı, geri dönüş (loop) işareti.

**Validation Rules.** `FLW-01` Tanımlı bir başlangıç ve en az bir bitiş olmalı. `FLW-02` Her aşamanın en az bir giriş/çıkış geçişi olmalı (yetim aşama yasak). `FLW-03` Sonsuz döngü açıkça işaretlenmeli veya yasak. `FLW-04` Aşamalardaki olgular Fact Node'a bağlı.

**Pedagogical Rules.** Aşama sayısı taranabilir; karmaşık akış alt akışlara bölünür.

**AI Generation Rules.** Aşama ve geçişleri Grounding Set'ten türetir; geçiş uydurmaz.

**Editorial Rules.** Akış bütünlüğü (bağlı, başlangıç/bitişli) doğrulanır.

**Accessibility Rules.** §5.5; akış doğrusal metinde de anlaşılır ("Aşama 1 → Aşama 2 …").

**Rendering Rules.** Yön ve sıra semantik korunur; geçişler izlenebilir; renk tek gösterge değil.

**Search Index Rules.** Süreç Concept'i + aşama Concept'leri indekslenir.

**Relations with Other Blocks.** `elaborates`←`explanation`, `relatedTo`, `requires`.

**Common Mistakes.** Flow'u procedure ile karıştırmak; yetim aşama; başlangıç/bitiş belirsizliği.

**Anti-patterns.** *FLW-AP1 — Procedure Masquerade:* öğrenci adımlarını flow gibi sunmak (yanlış tip). *FLW-AP2 — Floating Stage:* bağlantısız aşama.

**Good Example.** "Kanun teklifi süreci: Teklif → Komisyon incelemesi → Genel Kurul görüşmesi → Oylama → (Kabul) Yayım / (Ret) Süreç sonu." (başlangıç, yönlü geçişler, iki bitiş.)

**Bad Example.** "Önce bir şeyler olur, sonra kanun çıkar." (aşama/geçiş yok → FLW-01/FLW-02 ihlali.)

**Definition of Done.** §5.8 + FLW-01…04 PASS + akış bağlılığı doğrulandı + olgular Fact Node'a bağlı.

### 7.6 `visual_note` — Visual Note

**Purpose.** Bir görsel öğeye bağlı **kısa** açıklama/etiket notu sunar; görselin belirli bir noktasını vurgular. `diagram`den farkı: visual_note tek bir noktaya odaklı kısa nottur, tam şema değil.

**Learning Objective.** "Hatırlama/Anlama" (destekleyici, kısa).

**When to Use.** Bir görselin tek bir öğesine dikkat çekmek gerektiğinde; kısa bağlamsal etiket için.

**When NOT to Use.** Tam yapı görseli → `diagram`. Uzun açıklama → `explanation`. Uyarı → `warning`.

**Required Fields.** §5.1'e ek: `anchor_visual_ref` (bağlı görsel), `note_text` (kısa not), `alt_text`.

**Optional Fields.** Vurgulanan bölge işareti.

**Validation Rules.** `VNT-01` Not ≤2 cümle (kısa olmalı). `VNT-02` Bağlı bir görsel olmadan var olamaz. `VNT-03` Alt metin zorunlu. `VNT-04` Olgu içeriyorsa Fact Node'a bağlı.

**Pedagogical Rules.** Tek odak; birden çok fikir tek visual_note'a sığdırılamaz.

**AI Generation Rules.** Yalnızca Grounding Set görseliyle tutarlı kısa not; uydurma etiket yasak.

**Editorial Rules.** Notun görselle tutarlılığı doğrulanır.

**Accessibility Rules.** §5.5; not ve bağlı görsel öğe metinle ilişkilendirilir.

**Rendering Rules.** Not, bağlı görselle ilişkili biçimde ama ayrık olarak render; görsel yoksa not yine anlamlı olmalı.

**Search Index Rules.** Not Concept'i indekslenir; kısa olduğundan düşük ağırlık.

**Relations with Other Blocks.** `relatedTo`→`diagram`/`map_reference`, `elaborates`.

**Common Mistakes.** Notu uzatıp explanation'a dönüştürmek; görselsiz visual_note; çok fikir sığdırmak.

**Anti-patterns.** *VNT-AP1 — Note Bloat:* kısa not sınırını aşmak. *VNT-AP2 — Anchorless Note:* bağlı görseli olmayan not.

**Good Example.** Bir harita üzerinde: "Bu nokta Ekvator'un Afrika'yı kestiği yerdir." (kısa, tek odak, görsele bağlı.)

**Bad Example.** Görsele bağlı olmayan, beş cümlelik bir "not". (VNT-01/VNT-02 ihlali.)

**Definition of Done.** §5.8 + VNT-01…04 PASS + bağlı görsel doğrulandı + alt metin var.

### 7.7 `checklist` — Checklist

**Purpose.** Sırası zorunlu olmayan (veya tamamlanması gereken) kontrol maddelerini listeler; öğrencinin bir şeyi eksiksiz yapmasını/kontrol etmesini sağlar.

**Learning Objective.** "Uygulama" (örn. "kontrol eder", "uygular", "eksiksiz tamamlar").

**When to Use.** Bir görev/kontrol için tamamlanması gereken bağımsız maddeler varsa; sıralı adım *gerekmiyorsa*.

**When NOT to Use.** Sıralı adımlar zorunluysa → `procedure`. Karar dalı → `decision_tree`. Kural ifadesi → `rule`.

**Required Fields.** §5.1'e ek: `items` (kontrol maddeleri; her biri tamamlanabilir/kontrol edilebilir), `completion_criterion` (tümü mü, bir alt küme mi).

**Optional Fields.** Madde başına örnek/açıklama referansı.

**Validation Rules.** `CHK-01` En az 2 madde. `CHK-02` Maddeler bağımsız (birinin diğerini gerektirmesi = yanlış tip; `procedure`). `CHK-03` Her madde tek ve kontrol edilebilir. `CHK-04` Tamamlanma ölçütü açık.

**Pedagogical Rules.** Madde sayısı taranabilir; her madde tek eylem; dolgu madde yasak.

**AI Generation Rules.** Maddeleri Grounding Set'ten türetir; madde uydurmaz; sıra ima etmez.

**Editorial Rules.** Maddelerin bağımsızlığı ve eksiksizliği doğrulanır.

**Accessibility Rules.** §5.5; her madde bağımsız okunabilir; tamamlanma durumu yalnızca renge dayanmaz.

**Rendering Rules.** Maddeler ayrık, işaretlenebilir birimler; sıra ima edilmez (numaralandırma yerine işaret).

**Search Index Rules.** Madde Concept'leri indekslenir.

**Relations with Other Blocks.** `relatedTo`, `elaborates`←`procedure` (sıralı karşılığı varsa).

**Common Mistakes.** Sıralı adımları checklist yapmak; bağımlı maddeler; belirsiz tamamlanma ölçütü.

**Anti-patterns.** *CHK-AP1 — Ordered-as-Unordered:* sıra zorunluyken checklist kullanmak. *CHK-AP2 — Vague Item:* kontrol edilemez madde ("iyi çalış").

**Good Example.** "Kompozisyon teslim öncesi kontrol: [ ] Giriş-gelişme-sonuç var; [ ] Paragraflar konu cümlesiyle başlıyor; [ ] Yazım denetimi yapıldı." (bağımsız, kontrol edilebilir maddeler.)

**Bad Example.** "[ ] Önce planı yap [ ] Sonra yaz [ ] En son kontrol et." (sıralı → `procedure` olmalı; CHK-02 ihlali.)

**Definition of Done.** §5.8 + CHK-01…04 PASS + madde bağımsızlığı doğrulandı + tamamlanma ölçütü net.

### 7.8 `map_reference` — Map Reference

**Purpose.** Coğrafi/mekânsal bir referansı (konum, bölge, mekânsal ilişki) sunar (özellikle Coğrafya).

**Learning Objective.** "Hatırlama/Analiz" (örn. "konumlandırır", "eşleştirir", "ilişkilendirir").

**When to Use.** Bir olgunun mekânsal konumu/ilişkisi öğrenme hedefiyse.

**When NOT to Use.** Genel görsel şema → `diagram`. Tek nokta notu → `visual_note`. Kronoloji → `timeline`.

**Required Fields.** §5.1'e ek: `spatial_ref` (kanonik harita/mekân referansı), `located_elements` (konumlanan Concept/Fact Node'lar), `alt_text` (mekânsal ilişkinin metinsel eşdeğeri).

**Optional Fields.** Ölçek/yön notu, ilgili iklim/idari veri referansı.

**Validation Rules.** `MAP-01` Alt metin mekânsal ilişkiyi eşdeğer taşımalı. `MAP-02` Konumlanan olgular Fact Node'a bağlı. `MAP-03` Harita telif/kullanım hakkı doğrulanmış. `MAP-04` Mekânsal iddialar kanonik coğrafi olguyla tutarlı.

**Pedagogical Rules.** Mekânsal öğrenme değeri katmalı; dekoratif harita yasak. Yeni kavram ≤1.

**AI Generation Rules.** AI harita üretmez; yalnızca verilen mekânsal referansa tutarlı alt metin/açıklama üretir; konum uydurmaz (G1).

**Editorial Rules.** Coğrafi doğruluk Domain Owner (Coğrafya) tarafından doğrulanır.

**Accessibility Rules.** §5.5 + katı: mekânsal ilişki metinle tam ifade edilmeli; harita olmadan da öğretmeli.

**Rendering Rules.** Mekânsal referans + alt metin birlikte; harita yüklenemezse alt metin öğrenmeyi sürdürür.

**Search Index Rules.** Konumlanan yer/Concept + Fact Node indekslenir.

**Relations with Other Blocks.** `relatedTo`, `elaborates`←`explanation`, `exampleOf`.

**Common Mistakes.** Zayıf alt metin; konumu Fact Node'a bağlamamak; telifsiz harita; dekoratif kullanım.

**Anti-patterns.** *MAP-AP1 — Decorative Map:* öğretmeyen harita. *MAP-AP2 — Spatial Drift:* kanonik coğrafyadan sapan konum iddiası.

**Good Example.** "Harita, Türkiye'nin üç tarafının denizlerle çevrili olduğunu gösterir; kuzeyde Karadeniz, batıda Ege, güneyde Akdeniz yer alır." (mekânsal ilişki metinle eşdeğer, olgular Fact Node'a bağlı.)

**Bad Example.** Alt metni "harita" olan, konumları belirsiz bir görsel. (MAP-01/MAP-02 ihlali.)

**Definition of Done.** §5.8 + MAP-01…04 PASS + coğrafi doğruluk onaylı + tam alt metin + harita telifi teyitli.

## 8. Uygulamalı Bloklar (Applied Family)

Applied aile üyeleri bilgiyi işleme/çözüme dönüştürür. Ortak risk: çözüm adımlarındaki her olgu/formül yine Fact Node/`formula` bloğuna bağlıdır; adımlar olgu *üretmez*, uygular. Hepsi §5'i devralır.

### 8.1 `worked_example` — Worked Example

**Purpose.** Belirli bir problemi adım adım çözerek, bir yöntemin somut uygulanışını gösterir. `procedure`den farkı: procedure *genel yöntemi*, worked_example *tek bir somut problemin çözümünü* verir.

**Learning Objective.** "Uygulama" (örn. "çözer", "hesaplar", "uygular").

**When to Use.** Bir yöntem/formül somut bir örnekle pekiştirilecekse; öğrencinin "nasıl uygulandığını" görmesi gerektiğinde.

**When NOT to Use.** Genel yöntem (soyut) → `procedure`. Tek olgu örneği → `exampleOf` kenarı. Ölçme → `assessment`.

**Required Fields.** §5.1'e ek: `problem_statement`, `solution_steps` (adımlar), `applied_refs` (kullanılan `formula`/`rule`/`procedure` referansları), `variable_binding` (**v1.1** — kullanılan formülün her sembolik değişkenini somut değere eşleyen bağ), `final_answer`.

**Optional Fields.** Alternatif çözüm notu, sık hata işareti (`common_mistake` bağı).

**Symbolic Binding (v1.1 — §15/RT2-03).** Bir worked_example, `formula`'yı **yeniden yazmaz**; formülün Fact Node'una PINNED referans verir (anayasa §9.4) *ve* `variable_binding` ile formülün bildirilmiş her değişkenini somut değere eşler. Bu, formül ile örnek arasındaki bağı **açık ve drift-denetlenebilir** kılar: formül MAJOR değişirse (ör. değişken adı/yapısı değişir), binding artık eşleşmez ve `WEX-05` FAIL üretir; ayrıca örnek Stale Dependency Queue'ya girer. **Dürüst mimari not:** bu, tam *sembolik SSoT* (bir bilgisayar cebiri sistemi) değildir — o hem gereksiz hem kapsam dışıdır (§1.3, YAGNI). Bunun yerine "referanslı + açık değişken bağı" modeli, sessiz kopyalamayı önler ve bağı denetlenebilir kılar.

**`variable_binding` sadeliği (v1.2 — RT3-06, PARTIAL/sadeleştirme).** Üçüncü Red Team, `variable_binding`'e değişken başına `direction` / `input`-`output` / `derived` metadata'sı eklenip eklenmemesi gerektiğini sordu. **Karar: eklenmez — gereksiz komplekslik (reddedildi).** `variable_binding`, **yalnızca** değişken→somut değer eşlemesidir (minimal map). Gerekçe: bir değişkenin girdi mi çıktı mı olduğu (**direction**), formülün *yapısında* zaten bellidir (ör. `A = a×h/2`'de `A` çıktı, `a,h` girdidir) ve formül bu yapının **SSoT'udur** (§6.5). Direction'ı binding'de yeniden bildirmek (a) formülle çoğaltma → SSoT ihlali riski, (b) drift kaynağı, (c) YAGNI ihlalidir. Ayrıca **`derived` işareti** binding'de değil, §5.12'nin gerektirdiği yerde — yani *hesaplanan sonuç değerinde* — yaşar; her değişkene `derived` bayrağı dağıtmak gereksizdir. Böylece `variable_binding` sade kalır; direction formülden **çıkarsanır**, derived-işareti yalnızca §5.12 sonucunda taşınır.

**Validation Rules.** `WEX-01` Her çözüm adımı bir öncekinden mantıksal olarak izlenmeli (adım atlama yasak). `WEX-02` Kullanılan formül/kural referansla bağlı, satır içi yeniden yazılmamış (M-06). `WEX-03` Nihai cevap olgusal/hesapsal olarak doğru ve gösterilen adımlardan çıkmalı. `WEX-04` Adım sayısı ≤7 (anayasa §11.3 procedure sınırıyla uyumlu); daha fazlaysa bölünür. `WEX-05` **(v1.1)** `variable_binding`, referanslanan formülün *tüm* bildirilmiş değişkenlerini kapsamalı ve formülle eşleşmeli; eşleşmezse FAIL.

**Pedagogical Rules.** Her adım tek işlem; adımlar arasında gizli sıçrama olmamalı; kullanılan her formül önceden `requires` ile getirilmeli.

**AI Generation Rules.** Adımları yalnızca Grounding Set'teki formül/kurallardan türetir; **belirlenimci, doğrulanabilir hesap türetimine izinlidir (§5.12)**: verilen formül + `variable_binding` değerlerinden nihai cevabı *hesaplayabilir* (bu halüsinasyon değildir; sonuç yeniden hesaplanarak doğrulanır). Türetilmiş değerleri "türetilmiş" olarak işaretler (§5.12 koşulu 4). Ampirik olgu (tarih/isim/ölçüm) *türetemez*; bunlar Grounding Set'ten gelir. Formülü değiştirmez (G4).

**Editorial Rules.** Çözümün matematiksel/olgusal doğruluğu Domain Owner tarafından adım adım doğrulanır.

**Accessibility Rules.** §5.5; adım sırası doğrusal metinde net; semboller okunabilir metinle desteklenir.

**Rendering Rules.** Adımlar ayrık ve sıralı; her adım izlenebilir; nihai cevap belirgin.

**Search Index Rules.** Uygulanan Concept/`formula` indekslenir; örneğin kendine özgü sayıları indekslenmez.

**Relations with Other Blocks.** `exampleOf`→(`formula`/`rule`/`procedure`), `requires`, `relatedTo`, `common_mistake` bağı.

**Common Mistakes.** Adım atlamak; formülü satır içi yazmak; sonucu adımlardan bağımsız vermek; 7 adımı aşmak.

**Anti-patterns.** *WEX-AP1 — Magic Step:* açıklanmayan sıçrama. *WEX-AP2 — Inline Formula Copy:* formülü Fact Node yerine bloğa kopyalamak (SSoT ihlali).

**Good Example.** "Problem: taban 6 cm, yükseklik 4 cm olan üçgenin alanı? Adım 1: formülü uygula (A = a×h/2, bkz. formül bloğu). Adım 2: A = 6×4/2. Adım 3: A = 12 cm²." (adımlar izlenebilir, formül referanslı.)

**Bad Example.** "6 ve 4 verilmiş, cevap 12." (adım yok, formül bağı yok → WEX-01/WEX-02 ihlali.)

**Definition of Done.** §5.8 + WEX-01…04 PASS + çözüm adım adım doğrulandı + kullanılan formül/kural referanslı.

### 8.2 `procedure` — Procedure

**Purpose.** Genel bir yöntemi/işlemi, herhangi bir örneğe bağlı olmadan, adım adım tanımlar.

**Learning Objective.** "Uygulama" (örn. "uygular", "gösterir", "yürütür").

**When to Use.** Tekrarlanabilir bir yöntem öğretilecekse (ör. iki kesir nasıl toplanır).

**When NOT to Use.** Somut örnek → `worked_example`. Koşullu dallanma baskınsa → `decision_tree`. Sistem akışı → `flow`. Sırasız maddeler → `checklist`.

**Required Fields.** §5.1'e ek: `steps` (sıralı adımlar), `preconditions` (başlangıç koşulları), `postcondition` (sonuç durumu).

**Optional Fields.** Adım başına ipucu (`tip` bağı), sık hata (`common_mistake` bağı).

**Validation Rules.** `PRC-01` Adımlar sıralı ve her biri tek eylem. `PRC-02` Adım sayısı ≤7 (anayasa §11.3, P-05); fazlaysa alt prosedürlere bölünür. `PRC-03` Ön/son koşullar açık. `PRC-04` Adımlardaki olgular/formüller referansla bağlı.

**Pedagogical Rules.** Tek yöntem; adım atlama yok; her adım gözlemlenebilir eylem.

**AI Generation Rules.** Adımları Grounding Set'ten türetir; adım uydurmaz/atlamaz; sırayı olgudan alır.

**Editorial Rules.** Yöntemin doğruluğu ve eksiksizliği Domain Owner'ca doğrulanır.

**Accessibility Rules.** §5.5; adım sırası metinle net; numaralandırma anlamı taşır.

**Rendering Rules.** Sıralı, numaralı adımlar; her adım ayrık; sıra korunur.

**Search Index Rules.** Yöntem Concept'i indekslenir ("nasıl X yapılır").

**Relations with Other Blocks.** `exampleOf`←`worked_example`, `elaborates`←`explanation`, `requires`, `relatedTo`.

**Common Mistakes.** 7 adımı aşmak; sıralı-sırasız karışımı; ön koşulu atlamak; somut örnekle karıştırmak.

**Anti-patterns.** *PRC-AP1 — Endless Procedure:* 7 adımı aşmak (anayasa AP-13). *PRC-AP2 — Example Leak:* prosedüre somut sayı gömmek (worked_example olmalı).

**Good Example.** "Paydaları eşit iki kesir toplama — Ön koşul: paydalar eşit. Adım 1: payları topla. Adım 2: payda aynı kalır. Adım 3: sonucu sadeleştir. Son koşul: sadeleştirilmiş kesir." (genel, ≤7 adım.)

**Bad Example.** "1/4 + 2/4 için 1+2=3 yaz, 4 kalır, 3/4." (somut örnek → `worked_example` olmalı; PRC-AP2.)

**Definition of Done.** §5.8 + PRC-01…04 PASS + ≤7 adım + ön/son koşul net + Domain Owner onayı.

### 8.3 `strategy` — Strategy

**Purpose.** Bir problem *sınıfı* için genel bir çözüm/yaklaşım stratejisi sunar; `procedure`den farkı: procedure kesin adımlar verir, strategy *hangi durumda hangi yaklaşımın* seçileceğine dair üst-akıl yürütme verir (özellikle sınav hazırlığı).

**Learning Objective.** "Uygulama/Analiz/Değerlendirme" (örn. "seçer", "gerekçelendirir", "uygular").

**When to Use.** Bir soru sınıfına yaklaşımın öğretilmesi gerektiğinde (ör. paragraf sorularında ana fikir bulma stratejisi).

**When NOT to Use.** Kesin adımlı yöntem → `procedure`. Koşullu karar ağacı → `decision_tree`. Kısa ipucu → `tip`.

**Required Fields.** §5.1'e ek: `problem_class` (hedef problem sınıfı), `strategy_steps_or_heuristics`, `applicability_conditions` (ne zaman işe yarar / yaramaz).

**Optional Fields.** Örnek uygulama referansı (`worked_example`), sınır durumu.

**Validation Rules.** `STR-01` Hedef problem sınıfı açık tanımlı. `STR-02` Uygulanabilirlik koşulları belirtilmeli (her yerde işe yarar iddiası yasak). `STR-03` Strateji, dayandığı kural/olgulara bağlı. `STR-04` "Kesin çözer" garantisi verilemez (heuristik doğası korunur).

**Pedagogical Rules.** Strateji, önkoşul yöntem/kavramlar (`requires`) olmadan öğretilemez; bilişsel yük yönetilir.

**AI Generation Rules.** Stratejiyi Grounding Set'teki yöntem/olgulardan türetir; "sihirli kısayol" uydurmaz; sınırlarını gizlemez (G8).

**Editorial Rules.** Stratejinin gerçekten işe yaradığı ve sınırları Domain Owner'ca doğrulanır.

**Accessibility Rules.** §5.5; strateji doğrusal metinde izlenebilir.

**Rendering Rules.** Strateji ve uygulanabilirlik koşulları ayrık, izlenebilir.

**Search Index Rules.** Problem sınıfı + ilgili Concept indekslenir. (Not: `strategyFor` kenarı Reserved; ratifiye edilene dek kullanılmaz.)

**Relations with Other Blocks.** `relatedTo`, `requires`, `exampleOf`←`worked_example`, `elaborates`. (`strategyFor` Reserved — kullanılamaz.)

**Common Mistakes.** Stratejiyi kesin prosedür gibi sunmak; sınırlarını gizlemek; her soruya uyar iddiası.

**Anti-patterns.** *STR-AP1 — Silver Bullet:* sınırsız işe yarar iddiası. *STR-AP2 — Procedure Confusion:* kesin adımı strateji sanmak.

**Good Example.** "Paragrafta ana fikir stratejisi — Uygulanabilir: açıklayıcı paragraflarda. Yaklaşım: son cümleyi ve tekrarlanan kavramı tara; seçenekleri paragrafın kapsamıyla eşle. Sınır: öyküleyici paragraflarda daha az güvenilir." (sınıf + koşul + sınır açık.)

**Bad Example.** "Her soruda ilk şıkkı ele; genelde doğru olur." (temelsiz, sınırsız, kurala bağsız → STR-02/STR-03 ihlali.)

**Definition of Done.** §5.8 + STR-01…04 PASS + uygulanabilirlik sınırları doğrulandı + dayandığı yöntem/kurala bağlı.

### 8.4 `memory_technique` — Memory Technique

**Purpose.** Bir bilgi kümesinin hatırlanmasını kolaylaştıran teknik (akronim, çağrışım, gruplama) sunar. Öğrenmeyi *hatırlama* boyutunda destekler.

**Learning Objective.** "Hatırlama" (örn. "hatırlar", "listeler" — hedef bilginin geri çağrılması).

**When to Use.** Sıralı/listeli bir olgu kümesinin hatırlanması hedefse ve teknik gerçekten yardımcıysa.

**When NOT to Use.** Kavramsal anlama → `concept`/`explanation`. Hesap → `formula`. Teknik yanıltıcıysa hiç kullanma.

**Required Fields.** §5.1'e ek: `target_facts` (hatırlanacak Fact Node'lar), `technique` (akronim/çağrışım), `mapping` (teknik ↔ hedef bilgi eşlemesi).

**Optional Fields.** Kullanım notu.

**Validation Rules.** `MEM-01` Hedef bilgi Fact Node'lara bağlı. `MEM-02` Teknik ile hedef bilgi arasındaki eşleme doğru ve tam. `MEM-03` Teknik yanlış bilgi kodlamamalı (yanıltıcı mnemonik yasak). `MEM-04` Teknik, olgunun kendisini değiştirmemeli.

**Pedagogical Rules.** Teknik gerçek yük azaltmalı; zorlama/karmaşık mnemonik yasak (yük artırır). Olgunun yerini almaz, erişimini kolaylaştırır.

**AI Generation Rules.** Mnemonik yalnızca Grounding Set olgularıyla tutarlı olmalı; yanlış çağrışım üretmek yasak; olgu değiştirmez.

**Editorial Rules.** Eşlemenin doğruluğu ve kültürel uygunluğu doğrulanır.

**Accessibility Rules.** §5.5; teknik yalnızca görsel/işitsel bir kanala kilitlenmez, metinle de anlaşılır.

**Rendering Rules.** Teknik ve hedef bilgi eşlemesi birlikte, ayrık sunulur.

**Search Index Rules.** Hedef Concept/Fact Node indekslenir; mnemonik ifadesi düşük ağırlıkla.

**Relations with Other Blocks.** `relatedTo`→hedef bilgiyi taşıyan bloklar, `requires`.

**Common Mistakes.** Yanlış kodlayan mnemonik; olgu yerine geçen teknik; aşırı karmaşık teknik.

**Anti-patterns.** *MEM-AP1 — False Mnemonic:* yanlış bilgi kodlayan teknik. *MEM-AP2 — Fact Replacement:* tekniği olgunun kendisi yerine koymak.

**Good Example.** "Gökkuşağı renk sırası için baş harf çağrışımı; her harf sıradaki rengin Fact Node'una eşlenir." (doğru, tam eşleme, olgu Fact Node'da.)

**Bad Example.** Yanlış sıra üreten veya olguyu çarpıtan bir akronim. (MEM-02/MEM-03 ihlali.)

**Definition of Done.** §5.8 + MEM-01…04 PASS + eşleme doğruluğu doğrulandı + hedef Fact Node'lar bağlı.

### 8.5 `tip` — Tip

**Purpose.** Kısa, uygulanabilir, bağlama özgü tek bir pratik ipucu verir.

**Learning Objective.** Destekleyici; bağlı olduğu bir uygulama LO'sunu güçlendirir.

**When to Use.** Bir yöntem/kavramın uygulanışını kolaylaştıran kısa bir pratik nokta varsa.

**When NOT to Use.** Uzun açıklama → `explanation`. Kritik risk → `warning`. Strateji → `strategy`. Yaygın hata → `common_mistake`.

**Required Fields.** §5.1'e ek: `tip_text` (kısa), `context_ref` (bağlı olduğu blok/kavram).

**Optional Fields.** Örnek referansı.

**Validation Rules.** `TIP-01` ≤2 cümle. `TIP-02` Bir bağlama (`context_ref`) bağlı olmalı; serbest yüzen ipucu yasak. `TIP-03` Olgu iddiası içeriyorsa Fact Node'a bağlı. `TIP-04` Kritik güvenlik/hata bilgisi içeremez (o `warning`/`common_mistake`).

**Pedagogical Rules.** Tek fikir; kısa; gerçek değer katmalı (dolgu ipucu yasak).

**AI Generation Rules.** İpucu yalnızca Grounding Set'le tutarlı; uydurma "kısayol" yasak.

**Editorial Rules.** İpucunun doğru ve zararsız olduğu doğrulanır.

**Accessibility Rules.** §5.5; kısa ve bağımsız okunabilir.

**Rendering Rules.** İpucu, bağlı olduğu içerikle ilişkili ama ayrık; sıradan metinden ayrışır (renge tek bağlı değil).

**Search Index Rules.** Bağlı Concept indekslenir; düşük ağırlık.

**Relations with Other Blocks.** `relatedTo`→bağlı blok, `elaborates`.

**Common Mistakes.** İpucunu uzatmak; bağlamsız ipucu; kritik uyarıyı tip olarak vermek.

**Anti-patterns.** *TIP-AP1 — Floating Tip:* bağlamsız ipucu. *TIP-AP2 — Warning-as-Tip:* kritik uyarıyı hafif ipucu gibi sunmak.

**Good Example.** "İpucu: Kesir toplarken önce paydaların eşit olup olmadığını kontrol et." (kısa, bağlama bağlı, uygulanabilir.)

**Bad Example.** Beş cümlelik, hiçbir bloğa bağlı olmayan genel "tavsiye". (TIP-01/TIP-02 ihlali.)

**Definition of Done.** §5.8 + TIP-01…04 PASS + bağlam bağı kurulu + kısa ve doğru.

## 9. Ölçme Blokları (Assessment Family)

Assessment aile üyeleri öğrenmeyi ölçer. Ortak kural: her ölçme bloğu, ölçtüğü **Learning Objective'e** bağlıdır (anayasa §5.5 kapalı zincir); doğru cevap olgusalsa Fact Node'a bağlıdır. Hepsi §5'i devralır.

### 9.1 `assessment` — Assessment

**Purpose.** Tek bir öğrenme hedefini ölçen genel soru birimidir (anayasa §8.3 çekirdek ölçme tipi).

**Learning Objective.** Ölçtüğü LO ile birebir eşlenir; LO'yu *test edilebilir* kılar (anayasa §5.5).

**When to Use.** Bir LO'nun kazanılıp kazanılmadığı ölçülecekse.

**When NOT to Use.** Öğretim → ilgili expository/applied tip. Çok soruluk oturum → `quiz`. Soru kalıbı tanımı → `question_type`.

**Required Fields.** §5.1'e ek: `stem` (soru kökü), `measured_lo` (ölçülen LO), `correct_answer` (doğru cevap; olgusalsa Fact Node bağı), `answer_rationale` (neden doğru).

**Optional Fields.** Çeldiriciler (`misconception` kenarına bağlı olabilir), zorluk, çözüm referansı (`worked_example`).

**Validation Rules.** `ASM-01` Tam olarak 1 LO ölçmeli. `ASM-02` Doğru cevap olgusalsa Fact Node'a bağlı; cevap uydurma yasak. `ASM-03` Soru kökü tek ve net (belirsiz/çift soru yasak). `ASM-04` Çeldiriciler makul ve tuzak-olmayan (kandırma amaçlı belirsizlik yasak). `ASM-05` Cevabın gerekçesi doğrulanabilir.

**Pedagogical Rules.** Soru, ölçtüğü LO'nun bilişsel düzeyine uygun olmalı; öğretilmemiş içeriği ölçemez (`requires` ile bağlı olmalı).

**AI Generation Rules.** Soru ve doğru cevabı yalnızca Grounding Set'ten türetir; cevap veya çeldirici uydurmaz; doğru cevabı olgudan alır (G1). **(v1.1 — §5.12)** Doğru cevap belirlenimci bir hesabın sonucuysa (ör. bir formülün uygulanması), AI bunu §5.12 koşullarıyla *hesaplayabilir* ve "türetilmiş" olarak işaretler; ampirik cevaplar (tarih/isim) türetilemez, Grounding Set'ten alınır.

**Editorial Rules.** Cevabın doğruluğu ve tek doğru cevap olduğu Domain Owner'ca doğrulanır.

**Accessibility Rules.** §5.5; soru ve seçenekler metinle tam ifade edilir; cevaplama yalnızca görsele/renge bağlı olamaz.

**Rendering Rules.** Soru kökü ve seçenekler ayrık; doğru cevap öğrenciye üretim anında gösterilmez ama sistemde bağlıdır.

**Search Index Rules.** Ölçülen Concept/LO indekslenir; doğru cevap öğrenci aramasına sızmamalı.

**Relations with Other Blocks.** `measures`→LO (kavramsal), `requires` (ölçtüğü içeriğin önkoşulu), `misconception`→ (çeldirici bağı), `exampleOf`.

**Common Mistakes.** Birden çok LO ölçmek; belirsiz kök; tuzak çeldirici; öğretilmemişi sormak.

**Anti-patterns.** *ASM-AP1 — Double-Barreled Question:* tek soruda iki şey sormak. *ASM-AP2 — Trick Distractor:* kandırmaca amaçlı belirsiz çeldirici.

**Good Example.** "Kök: Ekvator'un enlem değeri kaçtır? Doğru: 0° (Fact Node'a bağlı). Gerekçe: Ekvator, enlemin başlangıç dairesidir." (tek LO, olgusal cevap, gerekçeli.)

**Bad Example.** "Ekvator nedir ve neden önemlidir, kaç derecedir?" (üç soru bir arada → ASM-01/ASM-03 ihlali.)

**Definition of Done.** §5.8 + ASM-01…05 PASS + tek LO ölçümü + cevap Fact Node'a bağlı + Domain Owner doğrulaması.

### 9.2 `quiz` — Quiz

**Purpose.** Birden çok `assessment` bloğunu, bir ölçme oturumu olarak **kompoze eden** birimdir. `quiz` kendi soru içeriğini üretmez; assessment'ları referanslar (Page'in bloğu kompoze etmesi gibi).

**Plane (v1.1 — §5.10, RT2-02).** `quiz` bir **Meta-Content Plane** bloğudur: kanonik bilgi taşımaz, bir *kompozisyon artefaktıdır*. Knowledge Graph bilgi sorgularına (öğrenme yolu, Fact fan-out, revalidation) **dâhil edilmez**; öğrenci-bilgi aramasında bir "bilgi" olarak dönmez. Anayasa §6.1 izole-blok yasağı, `quiz` için **kendi düzlemindeki** kompozisyon bağıyla (referanslanan assessment'lar) karşılanır.

**Learning Objective.** Bir LO *kümesini* ölçer; içerdiği assessment'ların LO'larının birleşimidir. (Kendi LO üretmez; kapsadığı assessment'ların LO'larını *toplar*.)

**When to Use.** Bir konu kümesi bütünsel olarak ölçülecekse.

**When NOT to Use.** Tek LO ölçümü → `assessment`. Soru kalıbı → `question_type`.

**Required Fields.** §5.1'e ek: `assessment_refs` (referanslanan assessment blokları; ≥2), `coverage` (kapsanan LO kümesi), `scoring_policy` (nasıl puanlanır — kural, algoritma değil).

**Optional Fields.** Süre önerisi, zorluk dağılımı.

**Validation Rules.** `QIZ-01` ≥2 assessment referansı; kendi soru içeriği üretmez (kompozisyon kuralı). `QIZ-02` Yalnızca `published` assessment'lara referans. `QIZ-03` `contradicts` bağlı iki assessment aynı quiz'de olamaz (anayasa §3.3/§10.3). `QIZ-04` Kapsanan LO'lar açıkça listelenmeli. `QIZ-05` **(v1.1)** Meta-Content Plane kuralı (PLN-01): `quiz` Knowledge Plane bilgi sorgularına dâhil edilmemeli; öğrenme yolu/Fact fan-out'una girmemeli.

**Pedagogical Rules.** Quiz, öğretilmiş LO'ları ölçer; kapsam dışı soru içeremez; zorluk dengeli olmalı.

**AI Generation Rules.** AI quiz için yeni soru *üretmez*; yalnızca var olan assessment'ları seçer/dizer ve Duplicate Prevention'a tabidir.

**Editorial Rules.** Kapsam ve puanlama politikası tutarlılığı doğrulanır.

**Accessibility Rules.** §5.5; oturum yapısı ve ilerleme metinle izlenebilir.

**Rendering Rules.** Sorular sırayla sunulur; quiz kendi içerik üretmediğinden referansladığı bloklar render edilir.

**Search Index Rules.** Kapsanan Concept/LO kümesi indekslenir.

**Relations with Other Blocks.** `composedOf` (kavramsal; assessment referansları), `relatedTo`.

**Common Mistakes.** Quiz'e satır içi soru gömmek; kapsam dışı soru; çelişen soruları birlikte koymak.

**Anti-patterns.** *QIZ-AP1 — Inline Questions:* quiz'i kendi soru üreten bir bloğa çevirmek (kompozisyon ihlali, anayasa AP-03 ruhu). *QIZ-AP2 — Scope Mismatch:* öğretilmemiş LO'yu ölçmek.

**Good Example.** "Coğrafya – Enlem/Boylam quiz'i: 5 published assessment referansı; kapsanan LO'lar açıkça listeli; puanlama: her doğru 1 puan." (kompozisyon, referanslı.)

**Bad Example.** İçine doğrudan 5 soru yazılmış "quiz". (QIZ-01 ihlali; sorular assessment olmalı.)

**Definition of Done.** §5.8 + QIZ-01…04 PASS + yalnızca published assessment referansları + kapsam listesi + çelişki denetimi.

### 9.3 `question_type` — Question Type

**Purpose.** Bir soru *kalıbını/tipini* (yapı, ölçtüğü beceri, kurallar) tanımlar; içerik değil **şablon** bloğudur. Assessment'lar bu tipe uygun üretilir.

**Plane (v1.1 — §5.10, RT2-02).** `question_type` bir **Meta-Content Plane** bloğudur — aslında bir *authoring template/şema* artefaktıdır, kanonik bilgi taşımaz. Knowledge Graph bilgi sorgularına **dâhil edilmez** ve Knowledge Plane bloklarının Fact Node/Concept bilgi bağı zorunluluğundan muaftır (kanonik olgu içermez). Yalnızca yazar/editör aracıdır; öğrenci-bilgi grafiğinde yaşamaz. Bu ayrım, meta-content'in bilgi grafiğini kirletmesini (RT2-02) yapısal olarak önler.

**Learning Objective.** Doğrudan öğrenciye ölçme yapmaz; assessment üretimini standartlaştırır. Bağlı olduğu meta-LO: "bu tip beceriyi ölç". (Knowledge Plane LO bağı değil, meta-bağdır — §5.10.)

**When to Use.** Tekrarlayan bir soru kalıbı standartlaştırılacaksa (ör. "boşluk doldurma", "paragrafta ana fikir").

**When NOT to Use.** Somut soru → `assessment`. Ölçme oturumu → `quiz`.

**Required Fields.** §5.1'e ek: `pattern_name`, `structure` (kalıbın yapısı), `measured_skill`, `authoring_rules` (bu tipte soru yazma kuralları).

**Optional Fields.** Örnek assessment referansı, tipik çeldirici mantığı.

**Validation Rules.** `QTP-01` Kalıp adı benzersiz. `QTP-02` Ölçtüğü beceri açık. `QTP-03` Yazım kuralları çelişkisiz ve anayasa §5/§11 ile uyumlu. `QTP-04` Şablon somut olgu içermez (o assessment'a aittir). `QTP-05` **(v1.1)** Meta-Content Plane kuralı (PLN-01): Knowledge Plane bilgi bağı/sorgusuna dâhil edilmez; kanonik olgu taşımaz.

**Pedagogical Rules.** Kalıp, ölçtüğü beceriye uygun bilişsel düzeyi tanımlamalı.

**AI Generation Rules.** AI bu tipi *tanımlamaz* (insan/Governance işi); yalnızca tanımlı tipe uygun assessment *üretir*. (Not: `questionTypeFor` kenarı Reserved; kullanılamaz.)

**Editorial Rules.** Yeni question_type Governance ratifikasyonu gerektirir (soru taksonomisi otoritesi).

**Accessibility Rules.** §5.5; kalıp yazım kuralları erişilebilirlik gereksinimini de içermeli.

**Rendering Rules.** Şablon öğrenciye render edilmez; yalnızca yazım/üretim aracıdır.

**Search Index Rules.** Kalıp adı yazar/editör aramasına açık; öğrenci aramasına kapalı.

**Relations with Other Blocks.** Assessment'lar bu tipe uyar (kavramsal). (`questionTypeFor` Reserved — kullanılamaz.)

**Common Mistakes.** Şablona somut olgu koymak; ölçtüğü beceriyi belirsiz bırakmak; Governance onayı olmadan tip eklemek.

**Anti-patterns.** *QTP-AP1 — Concrete-in-Template:* şablona gerçek soru gömmek. *QTP-AP2 — Unratified Type:* onaysız yeni tip.

**Good Example.** "Kalıp: 'Paragrafta ana fikir'. Ölçtüğü beceri: bir metnin merkez fikrini seçme. Yazım kuralı: paragraf tek fikirli, seçenekler kapsam-eşli olmalı." (şablon, olgu içermez.)

**Bad Example.** Şablon içinde belirli bir paragraf ve cevabı barındıran "question_type". (QTP-04 ihlali; bu bir assessment'tır.)

**Definition of Done.** §5.8 + QTP-01…04 PASS + Governance ratifikasyonu + yazım kuralları anayasa ile uyumlu.

## 10. Yönlendirici Bloklar (Guidance Family)

Guidance aile üyeleri öğrenmeyi yönlendirir, uyarır ve pekiştirir. Ortak kural: bu bloklar genellikle **öğretici içerik üretmez**; var olan bilgiyi/ilişkiyi öne çıkarır ya da özetler ve olguları Fact Node'a bağlı tutar. Hepsi §5'i devralır.

### 10.1 `prerequisite` — Prerequisite

> **Tür sınıfı: Projection Type (v1.2 — RT3-03).** `prerequisite`, materyalize edilen bir blok **değildir**; grafiğin `requires` kenarlarından **hesaplanan bir görünümdür** (§5.15). Saklanmaz, versiyonlanmaz, kendi owner'ı yoktur — çünkü önkoşulların SSoT'u `requires` kenarlarıdır. Aşağıdaki spesifikasyon, bu görünümün türetim sözleşmesini tanımlar (blok yayın sözleşmesini değil). **Neden değişti?** v1.0/v1.1'de prerequisite saklanan bir blok gibi ele alınıyordu; bu, `requires` kenar verisini ikinci bir yerde çoğaltıp SSoT ihlali ve veritabanı şişmesi riski doğuruyordu (RT3-03). Düzeltilmiştir.

**Purpose.** Bir öğrenme biriminin önkoşullarını (`requires` kenarlarını) öğrenciye **sunum** olarak yüzeye çıkarır. Yeni bilgi taşımaz; grafikteki mevcut `requires` ilişkilerini görünür kılan **türetilmiş görünümdür**.

**Learning Objective.** Doğrudan yeni LO üretmez; öğrenciyi önkoşul LO'lara yönlendirir (görünüm; §5.15 gereği kendi LO'su/`supports_ref`'i beklenmez).

**When to Use.** Bir konuya başlamadan önce gerekli ön bilginin öğrenciye gösterilmesi gerektiğinde (render-anı görünümü).

**When NOT to Use.** Önkoşulu *öğretmek* → ilgili expository bloklar. Önkoşul ilişkisini *kurmak* → `requires` kenarı (blok değil, kenar). Önkoşula özgün bir hazırlık notu/uyarısı eklenecekse → o bir `tip`/`warning`'dir (materyalize), `prerequisite` değildir.

**Required Fields.** Projection olduğundan §5.1 saklanan-blok alanları (versiyon/owner/durum) **beklenmez**. Türetim girdisi: kaynak öğrenme biriminin `requires` kenar kümesi (grafikten okunur, alan olarak *çoğaltılmaz*).

**Optional Fields.** Yok. (Özgün "hazırlık notu" eklenecekse `tip`/`warning`'e taşınır — `PRJ-01`.)

**Validation Rules.** `PRQ-01` Yalnızca var olan `requires` kenarlarını yansıtmalı; yeni önkoşul *icat edemez*. `PRQ-02` Kendi olgu/öğretim/özgün içeriği üretemez (`PRJ-01`). `PRQ-03` Yansıttığı hedefler `published`/geçerli olmalı. `PRQ-04` Döngüsel önkoşul yansıtamaz (anayasa M-01 acyclic). `PRQ-05` **(v1.2)** Materyalize edilmez; saklanan versiyon/owner tutmaz (`PRJ-02`); her zaman kaynak `requires` kümesiyle tutarlı türetilmelidir.

**Pedagogical Rules.** Önkoşul listesi taranabilir; öğrenciyi boğmadan gerçek önkoşulları göstermeli.

**AI Generation Rules.** AI önkoşul *uydurmaz*; yalnızca grafikteki `requires` kenarlarını sunum diline çevirir.

**Editorial Rules.** Yansıtılan önkoşulların grafikle birebir tutarlı olduğu doğrulanır.

**Accessibility Rules.** §5.5; önkoşul listesi bağımsız okunabilir.

**Rendering Rules.** Önkoşullar giriş konumunda; her biri ilgili içeriğe bağlanabilir.

**Search Index Rules.** Önkoşul Concept'leri indekslenir (düşük ağırlık; asıl içerik başka blokta).

**Relations with Other Blocks.** `requires` kenarlarının sunumu; yeni kenar üretmez.

**Common Mistakes.** Önkoşulu icat etmek; önkoşulu bu blokta öğretmeye çalışmak; grafikle tutarsız liste.

**Anti-patterns.** *PRQ-AP1 — Invented Prerequisite:* grafikte olmayan önkoşul uydurmak. *PRQ-AP2 — Teaching Prerequisite:* önkoşulu burada öğretmek (SSoT ihlali).

**Good Example.** "Bu konuya başlamadan önce: 'Kesir Kavramı' ve 'Sadeleştirme' bloklarını tamamlayın." (grafikteki `requires` yansıması.)

**Bad Example.** Prerequisite bloğunun içinde kesir kavramını baştan anlatmak. (PRQ-02/PRQ-AP2 ihlali.)

**Definition of Done.** (Projection türetim sözleşmesi — blok yayını değil) PRQ-01…05 PASS + kaynak `requires` kümesiyle birebir tutarlılık + özgün içerik/versiyon/owner üretilmedi (`PRJ-01`/`PRJ-02`).

### 10.2 `warning` — Warning

**Purpose.** Kritik bir risk, sık düşülen ciddi hata veya dikkat gerektiren istisnayı **öne çıkarır**; öğrencinin gözden kaçırmaması gereken noktayı vurgular.

**Learning Objective.** Destekleyici; bağlı olduğu içeriğin doğru uygulanmasını korur.

**When to Use.** Bir hatanın sonucu ciddi/yaygınsa ve vurgulanması gerekiyorsa.

**When NOT to Use.** Sıradan ipucu → `tip`. Yaygın kavram yanılgısı (öğretim hedefli) → `common_mistake`. Uzun açıklama → `explanation`.

**Required Fields.** §5.1'e ek: `warning_text` (kritik nokta), `context_ref` (neye dair uyarı), `risk` (ne olur eğer dikkat edilmezse).

**Optional Fields.** Doğru davranış referansı.

**Validation Rules.** `WRN-01` Gerçekten kritik bir risk içermeli (önemsiz uyarı = gürültü, yasak). `WRN-02` Bir bağlama bağlı olmalı. `WRN-03` Olgu iddiası Fact Node'a bağlı. `WRN-04` Abartı/korkutma yasak; risk gerçekçi ifade edilmeli.

**Pedagogical Rules.** Nadir ve anlamlı kullanılmalı; her yerde warning = warning körlüğü. Tek kritik nokta.

**AI Generation Rules.** Uyarıyı Grounding Set'teki gerçek riskten türetir; risk uydurmaz/abartmaz.

**Editorial Rules.** Riskin gerçekliği ve önemi doğrulanır; gereksiz uyarılar kaldırılır.

**Accessibility Rules.** §5.5; uyarı yalnızca renk/ikon ile değil, metinle de "uyarı" olarak ayırt edilebilir olmalı.

**Rendering Rules.** Görsel olarak belirgin ayrışır; ancak ayrım renge tek bağlı olamaz (metinsel işaret zorunlu).

**Search Index Rules.** Bağlı Concept + risk indekslenir.

**Relations with Other Blocks.** `relatedTo`→bağlı içerik, `elaborates`.

**Common Mistakes.** Önemsiz şeyi uyarı yapmak; abartmak; bağlamsız uyarı; aşırı kullanım.

**Anti-patterns.** *WRN-AP1 — Warning Fatigue:* aşırı/önemsiz uyarı. *WRN-AP2 — Fear Framing:* korkutucu abartı.

**Good Example.** "Uyarı: Kesir bölmede ikinci kesrin tersini almadan çarparsanız sonuç yanlış olur." (kritik, bağlamlı, gerçekçi.)

**Bad Example.** "Uyarı: Bu konu çok önemlidir, dikkatli olun!" (önemsiz/bağlamsız → WRN-01/WRN-02 ihlali.)

**Definition of Done.** §5.8 + WRN-01…04 PASS + riskin gerçekliği doğrulandı + bağlam bağı kurulu.

### 10.3 `common_mistake` — Common Mistake

**Purpose.** Bir kavram/işlemde **yaygın** bir yanlış anlamayı veya hatayı, doğrusuyla birlikte hedefler; öğrencinin tuzağa düşmesini önler. `misconception` kenarıyla ilgili kavrama bağlanır (anayasa §3.3 Extended).

**Learning Objective.** "Analiz/Değerlendirme" (örn. "ayırt eder", "hatayı fark eder ve düzeltir").

**When to Use.** Belirli bir yanlış, öğrenciler arasında yaygın ve öğretim değeri taşıyorsa (özellikle sınav çeldiricileri).

**When NOT to Use.** Kritik anlık risk → `warning`. Doğru bilgiyi öğretmek → ilgili expository. Nadir/tekil hata → hiç kullanma (dolgu).

**Required Fields.** §5.1'e ek: `wrong_belief` (yaygın yanlış), `why_wrong` (neden yanlış — Fact Node'a bağlı), `correct_version` (doğrusu — Fact Node'a bağlı), `misconception_edge` (ilgili kavrama `misconception` kenarı).

**Optional Fields.** Yanlışın neden cazip olduğu notu, ilgili çeldirici assessment referansı.

**Validation Rules.** `CMK-01` Yanlış gerçekten yaygın olmalı (tekil hata değil). `CMK-02` Doğrusu Fact Node'a bağlı; yanlış olgu olarak sunulmamalı (açıkça "bu yanlış"). `CMK-03` `misconception` kenarı kurulmalı. `CMK-04` Yanlış ve doğru açıkça ayrışmalı (karışıklık yaratmamalı).

**Pedagogical Rules.** Yanlış, doğruyu gölgede bırakmadan sunulmalı; doğru vurgulu olmalı. Yanlış hiçbir koşulda öğrenciye olgu gibi kodlanmamalı.

**AI Generation Rules.** Yaygın yanlışı Grounding Set/`misconception` verisinden alır; yanlış uydurmaz; doğruyu Fact Node'dan alır (G1). Yanlışı doğru gibi ifade etmez (G8).

**Editorial Rules.** Yanlışın yaygınlığı ve doğrunun kesinliği doğrulanır.

**Accessibility Rules.** §5.5; yanlış/doğru ayrımı yalnızca renge değil, açık metne dayanmalı ("Yanlış: … / Doğru: …").

**Rendering Rules.** Yanlış ve doğru görsel olarak net ayrışır; doğru daha belirgin; ayrım metinsel.

**Search Index Rules.** İlgili Concept + `misconception` bağı indekslenir; yanlış ifade, doğru olgu olarak indekslenmez.

**Relations with Other Blocks.** `misconception`→Concept (zorunlu), `relatedTo`, `elaborates`←`explanation`, çeldirici için `assessment` bağı.

**Common Mistakes.** Yanlışı olgu gibi bırakmak; tekil hatayı yaygın sanmak; doğruyu belirsiz bırakmak; `misconception` kenarını atlamak.

**Anti-patterns.** *CMK-AP1 — Misconception Reinforcement:* yanlışı vurgulayıp doğruyu gölgede bırakmak (yanlışı pekiştirme). *CMK-AP2 — Rare-as-Common:* nadir hatayı yaygın gibi sunmak.

**Good Example.** "Yaygın yanlış: 'Ekvator en soğuk bölgedir.' Neden yanlış: Ekvator düşük enlemde, yıl boyu sıcaktır (Fact Node). Doğru: Ekvator en sıcak kuşaktadır." (yanlış açıkça işaretli, doğru Fact Node'a bağlı, misconception kenarı kurulu.)

**Bad Example.** "Bazıları Ekvator soğuktur der." (doğru belirsiz, yanlış işaretsiz, kenar yok → CMK-02/CMK-03 ihlali.)

**Definition of Done.** §5.8 + CMK-01…04 PASS + `misconception` kenarı kurulu + doğru Fact Node'a bağlı + yaygınlık doğrulandı.

### 10.4 `summary` — Summary

**Purpose.** Bir bilgi kümesini (bir sayfa/konu) pekiştirici, öz bir kapanış olarak toplar; yeni bilgi *üretmez*, mevcut olguları/kavramları özetler.

**Derived Block (v1.1 — §5.11, RT2-04).** `summary` bir **Derived Block**tır: içeriği kaynak blokların projeksiyonudur. Model: **materyalize edilmiş türev** — statik yazılır, versiyonlanır ve insan reviewer'dan geçer; ancak `summarized_refs` üzerinden kaynak bağımlılıkları açıkça izlenir. Bir kaynak blok MAJOR değişirse, `summary` otomatik olarak **Stale Dependency Queue**'ya (anayasa §9.5) girer ve yeniden türetim + yeniden inceleme gerektirir. **Çalışma-anında dinamik üretilmez** (insan incelemesini atlar, determinizmi/versiyonlamayı bozar, kapsam dışıdır — §5.11).

**Learning Objective.** "Anlama" pekiştirme; kapsadığı LO'ları özetler.

**When to Use.** Bir konu/sayfanın sonunda pekiştirme gerektiğinde.

**When NOT to Use.** Yeni bilgi/olgu eklenecekse → ilgili öğretim tipi (özet yeni olgu içermez). Karşılaştırma → `comparison`.

**Required Fields.** §5.1'e ek: `summarized_refs` (özetlenen bloklar/kavramlar), `key_points` (öz noktalar — hepsi mevcut Fact Node/Concept'e bağlı).

**Optional Fields.** Sonraki adım önerisi (`requires`/`relatedTo` ile ilgili sonraki konu).

**Validation Rules.** `SUM-01` Yeni olgu içeremez (her nokta mevcut Fact Node/blok kaynağına izlenmeli). `SUM-02` Özetlenen içeriğe referans vermeli. `SUM-03` Öz olmalı; orijinali tekrar etmemeli (yoğunluk). `SUM-04` Özetlenen içerikle çelişemez. `SUM-05` **(v1.1 — DRV-01; v1.2 kademeli)** `summarized_refs` kaynak-bağımlılık listesi eksiksiz olmalı; kaynak **MAJOR** değişiminde zorunlu yeniden türetim, **MINOR** değişiminde düşük öncelikli (bloklamayan) review işareti (§5.11 kademeli bayatlık).

**Pedagogical Rules.** Yalnızca en yüksek değerli noktalar; dolgu yok; öğrenme yükünü hafifletmeli.

**AI Generation Rules.** Yalnızca özetlenen bloklardaki olguları sıkıştırır; yeni olgu/çıkarım eklemez (G1); özetlerken olgu değiştirmez (G7).

**Editorial Rules.** Özetin kapsamı ve sadakati doğrulanır; yeni iddia içermediği kontrol edilir.

**Accessibility Rules.** §5.5; öz noktalar bağımsız okunabilir.

**Rendering Rules.** Kapanış konumunda; öz noktalar ayrık; özetlenen içeriğe bağlanabilir.

**Search Index Rules.** Kapsanan Concept'ler indekslenir; özet, olgu SSoT'u olarak indekslenmez (asıl olgu kaynak blokta).

**Relations with Other Blocks.** `summarizes` (kavramsal; özetlenen bloklar), `relatedTo`, `requires` (sonraki konu için).

**Common Mistakes.** Özete yeni olgu eklemek; orijinali kelimesi kelimesine tekrar; kaynak referansı vermemek.

**Anti-patterns.** *SUM-AP1 — New-Info Summary:* özette yeni bilgi tanıtmak. *SUM-AP2 — Verbatim Repeat:* özet yerine kopya (yoğunluk ihlali).

**Good Example.** "Özet: Enlem Ekvator'a uzaklığı (0–90°), boylam başlangıç meridyenine uzaklığı (0–180°) ölçer; birlikte konum belirler." (mevcut olguların özeti, yeni bilgi yok.)

**Bad Example.** Özet bölümünde ilk kez bir formül veya yeni tarih tanıtmak. (SUM-01 ihlali.)

**Definition of Done.** §5.8 + SUM-01…04 PASS + yeni olgu içermediği doğrulandı + özetlenen içeriğe referanslı.

## 11. Bloklar Arası İlişki Matrisi

Bu matris, blok tipleri arasında **tipik ve izin verilen** kenar ilişkilerini özetler. Kenarlar anayasa §3.3 taksonomisine tabidir: yalnızca **Core** (`requires`, `relatedTo`, `contradicts`, `elaborates`, `exampleOf`) ve ratifiye **Extended** (`misconception`, `formulaOf`) kenarlar kullanılabilir; **Reserved** kenarlar (`strategyFor`, `questionTypeFor`) kullanılamaz. Matris bir zorunluluk değil, **rehber**dir; her spesifik ilişki yine grafik bütünlüğü kurallarına (acyclic `requires`, çelişki denetimi) tabidir.

### 11.1 Sık Kullanılan Kenar Örüntüleri

| Kaynak Tip | Kenar | Hedef Tip | Anlam |
|------------|-------|-----------|-------|
| `explanation` | `elaborates` | `definition` / `rule` / `formula` | Bir tanımı/kuralı/formülü nedeniyle açıklar |
| `worked_example` | `exampleOf` | `formula` / `procedure` / `rule` | Genel yöntemin somut uygulaması |
| `formula` | `formulaOf` | (Concept) | Formülün hesapladığı kavram |
| `common_mistake` | `misconception` | (Concept) | Kavrama dair yaygın yanlış |
| `concept` / `explanation` | `requires` | (önkoşul Concept/Block) | Öğrenme sırası bağı |
| `comparison` | `relatedTo` | karşılaştırılan `concept`ler | Karşılaştırma bağı |
| `prerequisite` | (yansıtır) `requires` | mevcut bloklar | Grafik önkoşullarının sunumu |
| `summary` | `summarizes`* | özetlenen bloklar | Pekiştirme (*kavramsal bağ; kenar tipi değil, kompozisyon) |
| `quiz` | `composedOf`* | `assessment`lar | Ölçme oturumu kompozisyonu |
| `assessment` | `misconception` | çeldirici Concept | Çeldiricinin dayandığı yanılgı |

> `summarizes` ve `composedOf` birer *kompozisyon bağıdır*, anayasa §3.3'teki normatif **kenar tipi değildir**; Page'in Block'ları kompoze etmesiyle aynı sınıftadır. Bu ayrım kasıtlıdır (Red Team #RT-04 ile netleştirildi, §13).

### 11.2 Yasak/Riskli İlişkiler

| Örüntü | Neden yasak/riskli |
|--------|--------------------|
| Herhangi bir blok → başka bir bloğu **içine gömme** | Anayasa §8.5: nesting yerine referans. |
| `contradicts` bağlı iki blok aynı Page'de | Anayasa §3.3/§10.3: çelişki birlikte yayınlanamaz. |
| `requires` döngüsü (A→B→A) | Anayasa M-01: acyclic zorunlu. |
| Reserved kenar kullanımı (`strategyFor`, `questionTypeFor`) | Anayasa §3.3: ratifiye edilene dek yasak (M-08). |
| Aynı olguyu iki blokta bağımsız yazma | Anayasa M-06/AP-01: Fact Node referansı zorunlu. |

## 12. Yeni Blok Tipi Ekleme Yönetişimi

Bu belge yaşayan bir kayıt defteridir; yeni Block Type ihtiyacı zamanla doğabilir. Ancak **kontrolsüz tip çoğalması** (type proliferation), 100.000+ blokta bakım felaketidir. Bu yüzden yeni tip ekleme, anayasa §18 governance ve §3.3 rezerve mantığıyla tutarlı, katı bir sürece bağlanır.

### 12.1 Yeni Tip Kabul Testi (hepsi ZORUNLU)

| # | Test | Geçme ölçütü |
|---|------|--------------|
| NT-1 | **Ayırt edici işlev** | Mevcut hiçbir tiple ifade edilemeyen benzersiz pedagojik işlev var mı? |
| NT-2 | **Yeniden kullanım kanıtı** | Gerçek, tekrarlayan bir üretim ihtiyacı belgelenmiş mi? (varsayımsal değil) |
| NT-3 | **Örtüşme yok** | Mevcut bir tipin alt kümesi/yeniden adı değil mi? (örtüşürse reddedilir) |
| NT-4 | **Tam 20-başlık spesifikasyonu** | §2.2 şablonu eksiksiz doldurulabiliyor mu? |
| NT-5 | **Anayasa uyumu** | Fact Node, kenar taksonomisi, validation, pedagoji eşikleriyle çelişmiyor mu? |
| NT-6 | **Aile üyeliği** | Beş aileden tam birine oturuyor mu? |

### 12.2 Ekleme Süreci

Yeni tip önce **Reserved** olarak kayıt defterine (§3) eklenir (ad rezervasyonu). Governance Board, NT-1…6 testini ve tam 20-başlık taslağını inceler. Onaylanırsa tip **Extended** statüsüne yükseltilir ve kullanılabilir olur. Onaylanana dek Reserved tipin üretimde kullanımı validation'da reddedilir (anayasa §3.3 mantığı). Reddedilen öneri için teknik gerekçe kayıt altına alınır.

### 12.3 Tip Kullanımdan Kaldırma (Deprecation)

Bir Block Type artık gerekmiyorsa, anayasa §19.3 deprecation politikasıyla emekliye ayrılır: tip `deprecated` işaretlenir, yeni bloklarda kullanımı engellenir, mevcut bloklar için bir geçiş/replacement tip gösterilir, ve tip **silinmez** (izlenebilirlik). Var olan bloklar toplu olarak yeni tipe taşınacaksa fan-out governance (anayasa §19.6) uygulanır.

## 13. Red Team Öz-İncelemesi

Bu bölüm, belgenin kendi kendine yaptığı bağımsız incelemenin bulgularını ve uygulanan düzeltmeleri şeffaf biçimde kaydeder. Amaç: anayasayla (Content Specification v1.1) çelişkileri, iç tutarsızlıkları ve eksikleri yayından önce bulup kapatmaktır. Her bulgu için karar ve sonuç belirtilmiştir.

### 13.1 Bulgu Tablosu

| # | Bulgu | Şiddet | Karar | Sonuç |
|---|-------|--------|-------|-------|
| RT-01 | **Eksik çekirdek tip:** İlk taslakta anayasa §8.3'ün 12 çekirdek tipinden `example`, kayıt defterinde yer almıyordu; `worked_example`/`exampleOf` içine "çözülüyordu". Bu, anayasadaki bir Core tipi fiilen kaldırıyordu (çelişki). | Yüksek | **DÜZELTİLDİ** | `example` Core tip olarak kayıt defterine (§3) ve tam spesifikasyonla (§6.8) geri eklendi; `worked_example`den NT-3 örtüşme testiyle ayrıştırıldı. |
| RT-02 | **LO zorunluluğu gerilimi:** Anayasa §5.1/P-01 her bloğa ≥1 LO şart koşar; ancak `reference`, `tip`, `prerequisite`, `warning`, `visual_note`, `summary` doğrudan LO üretmez. İlk taslak bunu muğlak bırakıyordu (potansiyel çelişki). | Yüksek | **DÜZELTİLDİ** | §5.1'e "destekleyici bloklar devralınan LO (inherited LO) ile bağlanır" kuralı eklendi; kural gevşetilmeden korundu, istisna yaratılmadı. |
| RT-03 | **Reserved kenar sızıntısı:** `strategy`, `decision_tree`, `question_type` spesifikasyonları `strategyFor`/`questionTypeFor` kenarlarını anıyordu; bunlar anayasa §3.3'te Reserved (kullanılamaz). | Orta | **DÜZELTİLDİ (tasarımla)** | Her anımda açıkça "Reserved — kullanılamaz" ibaresi bırakıldı; ilişki matrisi (§11) ve M-08 ile tutarlı. Kullanım yasağı korunur. |
| RT-04 | **Kenar-olmayan bağların kenar sanılması riski:** `measures`, `summarizes`, `composedOf` ifadeleri anayasa §3.3 normatif kenar taksonomisinde yoktur; kenar sanılırsa M-08 ihlali doğar. | Orta | **DÜZELTİLDİ** | §11.1 altına açık not eklendi: bunlar *kompozisyon/alan bağıdır*, kenar tipi değildir (Page'in Block kompoze etmesiyle aynı sınıf). |
| RT-05 | **`quiz` kompozisyon katmanı belirsizliği:** Bir Block'un başka Block'ları (assessment) kompoze etmesi, anayasa §3.1'deki "kompozisyon Page katmanıdır" ilkesiyle gerilimli görünebilir. | Orta | **KABUL + GEREKÇE** | `quiz`, kendi bilgi/olgu üretmeyen, yalnızca **referansla** kompoze eden bir "bileşik ölçme bloğudur" (nesting değil, §8.5 uyumlu). Page'den farkı: yeniden kullanılabilir bir ölçme birimidir. Çelişki değil; QIZ-01 bu sınırı zorunlu kılar. |
| RT-06 | **`worked_example` adım sınırı:** ≤7 adım kuralı anayasada `procedure`'e özgüdür (P-05); worked_example'a uygulanması bir *ekleme*dir. | Düşük | **KABUL (ekleme)** | Bu, anayasayı gevşetmeyen, sıkılaştıran meşru bir tip-özel kuraldır (WEX-04); §2.2 "tipler ek kural koyabilir, taban gevşetemez" ilkesiyle uyumlu. Korunur. |
| RT-07 | **`prerequisite` bloğu vs `requires` kenarı çakışması:** Prerequisite'in yeni önkoşul "icat etme" riski SSoT'u bozabilir. | Orta | **DÜZELTİLDİ (kuralla)** | PRQ-01/PRQ-02: prerequisite yalnızca grafikteki mevcut `requires` kenarlarını *yansıtır*, yeni önkoşul veya içerik üretemez. Sunum katmanı olarak sınırlandırıldı. |
| RT-08 | **`common_mistake`/`warning` yanlış-bilgi kodlama riski:** Yanlışı öne çıkaran bloklar, yanlışı olgu gibi pekiştirebilir (anayasa G8 ihlali). | Yüksek | **DÜZELTİLDİ (kuralla)** | CMK-02/CMK-AP1 ve WRN-04: yanlış açıkça işaretlenir, doğru Fact Node'a bağlanır ve vurgulanır; yanlış hiçbir koşulda olgu gibi indekslenmez (§5.7). |
| RT-09 | **Erişilebilirlik tutarlılığı:** Görsel tipler (`diagram`, `map_reference`, `visual_note`) arasında alt metin katılığı farklıydı. | Düşük | **DÜZELTİLDİ** | Üçünde de "alt metin görselin tüm öğrenme değerini taşımalı; görselsiz de öğretmeli" katı gereksinimi standartlaştırıldı (DGM-01, MAP-01, VNT-03). |
| RT-10 | **Kapsam sızıntısı:** "Rendering Rules" ve "Search Index Rules" başlıklarının UI/motor implementasyonuna kayma riski (anayasa §1.4/§21.1 ihlali). | Orta | **DÜZELTİLDİ (çerçeveyle)** | §1.3 ve §5.6/§5.7'de bu başlıkların *semantik sözleşme* olduğu, tasarım/implementasyon olmadığı açıkça sınırlandı. |

### 13.2 İncelenip Değişiklik Gerektirmeyen Noktalar

Aşağıdaki noktalar incelendi ve anayasayla uyumlu bulundu; değişiklik yapılmadı: (1) Snake_case type id vs camelCase edge id ayrımı (anayasa §3.3/§8.3 ile tutarlı). (2) Tip-özel validation kod öneklerinin evrensel S/M/P kurallarına *eklenmesi*, geçersizleştirmemesi (§2.3). (3) Fact Node referans zorunluluğunun tüm olgu-taşıyan tiplerde tekrarı (SSoT, M-06). (4) Beş aile modeli ile anayasa §10.2 alan-kompozisyonunun uyumu.

### 13.3 Kalan Bilinen Sınırlar (Kapsam Dışı, Kayıt İçin)

Bu belge bilinçli olarak şunları **tanımlamaz** (gelecekteki belgelere bırakılmıştır): rezerve medya/etkileşim tiplerinin (`interactive_widget`, `simulation`, `audio_note`) tam spesifikasyonu; tip-özel render'ın görsel tasarımı; arama sıralama algoritması. Bunlar kapsam dışıdır (anayasa §1.4/§21.3) ve eksiklik değil, sınır kararıdır.

### 13.4 İnceleme Sonucu

İnceleme sonunda: 1 yüksek şiddetli çelişki (RT-01, eksik çekirdek tip) ve 1 yüksek şiddetli gerilim (RT-02, LO zorunluluğu) dâhil **10 bulgu** ele alındı; 6'sı düzeltmeyle kapatıldı, 4'ü gerekçeyle kabul/onaylandı. Belge, incelemeden sonra anayasa v1.1 ile **çelişkisiz** kabul edilmektedir.

## 14. İlgili Dokümanlar

Bu belge, aşağıdaki belgelerle birlikte tam bir içerik sistemi oluşturur. Çelişki hâlinde öncelik sırası anayasa §1.6'da tanımlıdır (önce Content Specification).

- [Content_Specification.md](./Content_Specification.md) — Bu sistemin anayasası; tüm kuralların üst otoritesi.
- [Validation_Rules.md](./Validation_Rules.md) — Bu belgedeki tip-özel kodların (DEF-, FRM-, TBL- …) ve evrensel S/M/P kurallarının makine-okunur tam listesi.

### 14.1 Belge Bakım Notu

Bu belge anayasaya tabidir ve onunla senkron tutulur: anayasa sürümü değiştiğinde (ör. yeni bir kenar tipi ratifiye edilirse), bu belge fan-out governance (anayasa §19.6) ile gözden geçirilir. Her Block Type kaydı, Domain Owner sahipliğindedir (anayasa §18.5). Bu belgenin kendisi, tanımladığı governance, versiyonlama ve SSoT ilkelerine tabidir.

---

## 15. Red Team İncelemesi v1.1 (Gemini Bulguları)

Bu bölüm, ikinci bağımsız Red Team (Gemini) incelemesinin yedi bulgusunu **mimari açıdan** değerlendirir. Hiçbir öneri körü körüne kabul edilmemiştir; her bulgu için ACCEPT / PARTIAL / REJECT kararı ve teknik gerekçe verilmiş, yalnızca 5–10 yıllık ölçekte gerçek değer üreten değişiklikler uygulanmıştır. Over-engineering (YAGNI ihlali) oluşturan yorumlar açıkça reddedilmiştir.

### 15.1 Karar Tablosu (Decision Table)

| # | Bulgu | Karar | Tek cümlelik gerekçe |
|---|-------|-------|----------------------|
| RT2-01 | Fact Node Micro-Fragmentation (her hücre Fact Node mu?) | **ACCEPT** | Canonical Fact / Contextual Data ayrımı, grafik şişmesini ve sahte SSoT'u önler; anayasa §4.5 granülerlik sınırının blok düzeyinde denetlenebilir hâlidir. |
| RT2-02 | Meta-Content Graph Pollution (quiz/question_type KG'de mi?) | **PARTIAL** | Bilgi taşımayan `quiz`/`question_type` **Meta-Content Plane**'e taşındı ve bilgi sorgularından hariç tutuldu; ancak ayrı bir grafik/sistem kurulmadı (over-engineering reddi). |
| RT2-03 | Symbolic Variable Binding (worked_example ↔ formula SSoT) | **PARTIAL** | Açık `variable_binding` ile referanslı + drift-denetlenebilir bağ kuruldu; tam sembolik SSoT (CAS) reddedildi (gereksiz + kapsam dışı). |
| RT2-04 | Dynamic Summary (statik mi türev mi?) | **PARTIAL** | `summary` **Derived Block** (materyalize + bağımlılık izlemeli) yapıldı; çalışma-anında dinamik üretim reddedildi (inceleme/determinizm/versiyon ihlali). |
| RT2-05 | AI Deterministic Reasoning (matematiksel çıkarım yasağı) | **ACCEPT** | Belirlenimci, doğrulanabilir türetime açık izin (§5.12) eklendi; halüsinasyon guardrail'leri gevşetilmeden temel bir kullanım (worked_example) mümkün kılındı. |
| RT2-06 | Inherited LO (yeterli mi, açık edge mi?) | **PARTIAL** | Örtük miras, açık `supports_ref` **binding field**'ına yükseltildi; yeni bir **Knowledge Graph kenarı** eklenmedi (RT2-02 anti-pollution ve anayasa §3.3 ile tutarlı). |
| RT2-07 | Duplicate Validation (Hard mı Soft Gate mi?) | **PARTIAL** | İki katmanlı model: exact/canonical → Hard ret; semantic near-duplicate → **Soft Gate + zorunlu insan tahkimi**; olasılıksal sinyalde hard otomatik ret reddedildi (yanlış-pozitif). |

### 15.2 Bulgu Bazında Mimari Analiz

**RT2-01 — Fact Node Micro-Fragmentation → ACCEPT.** İlk sürümde `TBL-03`/`CMP-03` "hücre olguları Fact Node'a bağlı" diyordu; bu, milyonlarca tablo hücresini birer Fact Node'a dönüştürerek **grafik şişmesi** ve yeniden kullanılmayan sahte SSoT düğümleri üretir. Anayasa §4.5 zaten "her cümle değil, yalnızca doğrulanabilir kanonik olgular Fact Node" der. §5.9 ile **Canonical Fact** (bağımsız, yeniden kullanılabilir → Fact Node zorunlu) ve **Contextual Data** (blok-yerel, betimleyici → düğümleştirilmez) ayrımı getirildi. Contextual Data yeni bir *varlık türü değildir*; yalnızca "yükseltilmeyen içerik" demektir (YAGNI korunur).

**RT2-02 — Meta-Content Graph Pollution → PARTIAL.** `quiz` (kompozisyon artefaktı) ve `question_type` (şablon/şema) kanonik bilgi taşımaz; bunları Knowledge Graph bilgi düzleminde tutmak öğrenme-yolu, fan-out ve dedup sorgularını kirletir. §5.10 ile **Block Plane** (Knowledge / Meta-Content) etiketi eklendi ve bu ikisi Meta-Content Plane'e alınarak bilgi sorgularından hariç tutuldu. **Reddedilen kısım:** ayrı bir meta-graph veya paralel sistem kurmak — bu over-engineering olurdu; bunun yerine tip üzerinde tek bir *düzlem etiketi* yeterlidir.

**RT2-03 — Symbolic Variable Binding → PARTIAL.** v1.0'da worked_example, formülü referanslıyordu ama değişken bağı örtüktü; formül değişkeni değişirse örnek sessizce bozulurdu — yani gerçekte "referanslı kopyalama" yapıyorduk. §8.1'e zorunlu `variable_binding` alanı ve `WEX-05` eklendi: formülün her değişkeni açıkça somut değere eşlenir; formül MAJOR değişince bağ kırılır ve FAIL/Stale Queue tetiklenir. **Reddedilen kısım:** tam sembolik SSoT / bilgisayar cebiri motoru — hem kapsam dışı (§1.3) hem YAGNI; "referans + açık binding" drift'i denetlemeye yeter.

**RT2-04 — Dynamic Summary → PARTIAL.** Statik summary, kaynak değişince bayatlar (SUM-04 riski). §5.11 ile summary bir **Derived Block** olarak sınıflandı: materyalize (statik + versiyonlu + insan-incelemeli) ama kaynak-bağımlılığı izlenen; kaynak MAJOR değişince Stale Dependency Queue'ya girer (`SUM-05`). **Reddedilen kısım:** çalışma-anında dinamik/otomatik üretilen summary — insan incelemesini (anayasa §17.5) atlar, determinizm ve versiyonlamayı bozar, implementasyondur.

**RT2-05 — AI Deterministic Reasoning → ACCEPT.** v1.0 sözleşmesi "yeni içerik üretme" yasağını, belirlenimci matematiği de kapsayacak şekilde aşırı geniş uyguluyordu; bu, worked_example ve hesaplı assessment cevaplarını imkânsızlaştırırdı. Oysa `A=a×h/2, a=6, h=4 → 12` bir *uydurma değil*, girdilerden **gerektirilen ve yeniden doğrulanabilir** bir sonuçtur. §5.12 ile dört koşullu (belirlenimci + doğrulanabilir + gerektirilen + işaretli) **Deterministic Derivation** izni eklendi. Ampirik olgular (tarih/isim/kaynak) hâlâ türetilemez (G1/G3/G5/G6 aynen geçerli); guardrail gevşetilmedi.

**RT2-06 — Inherited Learning Objective → PARTIAL.** v1.0'daki örtük LO mirası ("hizmet ettiği içeriğin LO'su") denetlenemezdi. §5.1/§5.13 ile açık `supports_ref` **binding field**'ı ve `SUP-01` eklendi: destekleyici blok, LO'sunu devraldığı hedefi açıkça gösterir ve devralınan LO hedefin LO'suyla eşleşmelidir. **Reddedilen kısım:** yeni bir Knowledge Graph kenar tipi (ör. `supports`) eklemek — bu anayasa §3.3 kenar taksonomisini değiştirmeyi gerektirir (yetkimiz dışında) ve RT2-02'nin önlemeye çalıştığı grafik kirliliğini artırır; bu yüzden kenar değil, blok alanı seçildi.

**RT2-07 — Duplicate Validation → PARTIAL.** Semantik benzerlik *olasılıksaldır*; 100.000+ blokta buna dayalı hard otomatik ret, meşru içeriği bloklayan yanlış-pozitiflere yol açar. §5.14 ile iki katman getirildi: **exact/canonical duplicate → Hard Validation** (kesin, yanlış-pozitif yok); **semantic near-duplicate → Soft Gate** (sessiz oluşturmayı bloklar ama otomatik reddetmez; zorunlu insan tahkimi + gerekçe kaydı). Bu, anayasa §17.6'nın tarif ettiği davranışla tutarlıdır. **Reddedilen kısımlar:** semantik dedup'ı hard otomatik ret yapmak (yanlış-pozitif) ve salt yok-sayılabilir uyarı yapmak (kopya sızar).

### 15.3 Yapılan Değişiklikler (Changelog v1.1.0)

**Eklenen bölümler/kurallar:**

- §5.9 **Canonical Fact vs Contextual Data** (fragmentasyon sınırı).
- §5.10 **Block Plane** (Knowledge / Meta-Content) sınıflandırması.
- §5.11 **Derived Blocks** modeli.
- §5.12 **Deterministic Derivation** (AI türetim izni + dört koşul).
- §5.13 **Explicit Support Binding** (`supports_ref`).
- §5.14 **İki katmanlı kopya modeli** (Hard / Soft Gate).
- Yeni evrensel validation kuralları: `SUP-01`, `PLN-01`, `DRV-01`, `DUP-01`, `DER-01` (§5.4).
- Yeni tip-özel validation kuralları: `TBL-06`, `WEX-05`, `QIZ-05`, `QTP-05`, `SUM-05`.
- §8.1'e **Symbolic Binding** alt bölümü ve `variable_binding` zorunlu alanı.
- §15 bu inceleme bölümü; §16 glossary deltası; TOC ve sürüm güncellemeleri.

**Revize edilen kurallar:**

- §5.1 destekleyici blok LO mirası: örtük → açık `supports_ref`.
- `TBL-03` ve `CMP-03`: "her hücre Fact Node" → yalnızca Canonical Fact hücreleri.
- `worked_example` AI ve validation kuralları: belirlenimci türetim izni + variable_binding.
- `quiz` ve `question_type`: Meta-Content Plane etiketi ve muafiyetleri.
- `summary`: Derived Block statüsü ve bağımlılık izleme.
- `assessment` ve `formula` AI kuralları: deterministic derivation / symbolic binding notları.

**Çıkarılan bölümler:** Hiçbir blok tipi veya bölüm çıkarılmadı. v1.0 mimarisi (28 tip, 5 aile, 20-başlık şablon, Ortak Sözleşme) bütünüyle korundu; tüm değişiklikler ekleme veya sıkılaştırma niteliğindedir ve geriye dönük uyumludur.

### 15.4 Reddedilen Öneriler ve Nedenleri

| Reddedilen (alt-)öneri | Bağlı bulgu | Neden reddedildi |
|------------------------|-------------|------------------|
| Her tablo/karşılaştırma hücresini Fact Node yapmak | RT2-01 | Mikro-fragmentasyon: grafik şişer, yeniden kullanılmayan sahte SSoT düğümleri; anayasa §4.5 ile çelişir. |
| Meta-content için ayrı bir graph/paralel sistem kurmak | RT2-02 | Over-engineering; tek bir düzlem etiketi (§5.10) sorunu YAGNI'ye uygun çözer. |
| Tam sembolik SSoT / bilgisayar cebiri (CAS) motoru | RT2-03 | Kapsam dışı (§1.3, implementasyon) ve gereksiz; açık `variable_binding` drift denetimi için yeterli. |
| Çalışma-anında dinamik/otomatik summary üretimi | RT2-04 | İnsan incelemesini atlar, determinizm/versiyonlamayı bozar; materyalize türev daha güvenli. |
| AI'a tüm "yeni içerik" üretimini yasaklamayı sürdürmek | RT2-05 | Belirlenimci matematiği de yasaklayarak worked_example'ı imkânsızlaştırır; yanlış geniş kısıt. |
| Destekleyici LO için yeni bir KG kenar tipi (`supports`) | RT2-06 | Anayasa §3.3 taksonomisini değiştirmeyi gerektirir + grafik kirliliği artırır; binding field yeterli. |
| Semantic duplicate'i hard otomatik ret yapmak | RT2-07 | Olasılıksal sinyal → yanlış-pozitif; 100.000+ blokta meşru içeriği bloklar. |
| Semantic duplicate'i yok-sayılabilir soft uyarı yapmak | RT2-07 | Kopyaların sızmasına izin verir; SSoT'u korumaz. |

### 15.5 İnceleme Sonucu

Yedi bulgunun tamamı ele alındı: 2 ACCEPT, 5 PARTIAL, 0 tam REJECT — ancak beş PARTIAL kararında over-engineered alt-öneriler açık teknik gerekçelerle reddedildi. Uygulanan değişiklikler anayasa v1.1 ile **çelişkisizdir**, mevcut mimariyi (28 tip, 5 aile, Ortak Sözleşme) bozmaz ve geriye dönük uyumludur. Belge, bu incelemeden sonra enterprise seviyesinde ve 5–10 yıllık ömür için uygun kabul edilmektedir.

## 16. Glossary Deltası (v1.1'de Eklenen Terimler)

Aşağıdaki terimler bu sürümde tanımlanmıştır. Anayasa sözlüğüyle (Content Specification §22) çelişmez; onu blok düzeyinde genişletir.

| Terim | Tanım |
|-------|-------|
| **Canonical Fact** | Bağımsız doğrulanabilir, yeniden kullanılabilir kanonik olgu; Fact Node'a referans zorunludur (§5.9). |
| **Contextual Data** | Yalnızca bir bloğun bağlamında anlamlı, düğümleştirilmeyen blok-yerel veri; yeni kanonik olgu ilan edemez (§5.9). |
| **Block Plane** | Bir Block Type'ın Knowledge Plane mı Meta-Content Plane mı olduğunu belirten sınıflandırma (§5.10). |
| **Knowledge Plane** | Kanonik bilgi taşıyan/sunan/ölçen blokların düzlemi; öğrenme yolu ve Fact fan-out burada çalışır (§5.10). |
| **Meta-Content Plane** | Bilgi taşımayan şablon/kompozisyon bloklarının (`quiz`, `question_type`) düzlemi; bilgi sorgularından hariç (§5.10). |
| **Derived Block** | İçeriği başka blokların projeksiyonu olan, materyalize edilmiş ve kaynak-bağımlılığı izlenen blok (ör. `summary`) (§5.11). |
| **Deterministic Derivation** | AI'ın, Grounding Set olgularından belirlenimci ve doğrulanabilir biçimde hesapla türettiği, "türetilmiş" işaretli değer (§5.12). |
| **Support Binding (`supports_ref`)** | Destekleyici bloğun LO'sunu devraldığı hedefi gösteren açık zorunlu alan; grafik kenarı değildir (§5.13). |
| **Hard Validation (kopya)** | Exact/canonical kopyada otomatik ret uygulayan katman (§5.14). |
| **Soft Gate (kopya)** | Semantic near-duplicate'te sessiz oluşturmayı bloklayan ama insan tahkimiyle çözülen katman (§5.14). |
| **Variable Binding** | Bir worked_example'ın, referanslanan formülün sembolik değişkenlerini somut değerlere eşleyen açık bağı (§8.1). |

---

## 17. Red Team İncelemesi v1.2 (Üçüncü İnceleme)

Bu bölüm, üçüncü bağımsız Red Team incelemesinin altı bulgusunu **Principal Software Architect** gözüyle değerlendirir. İlk iki incelemede kabul edilen mimari kararlar (Plane ayrımı, `supports_ref` field'ı, Derived Block, Deterministic Derivation, iki katmanlı kopya) **gereksiz yere geri alınmamıştır**; yeni öneriler önce mevcut mimariyle uyum açısından test edilmiş, yalnızca uzun vadede gerçek değer üreten ve sadeliği koruyan değişiklikler uygulanmıştır. Bir bulgu (RT3-06) **komplekslik azaltma** yönündeydi ve bu ruhla kabul edildi.

### 17.1 Decision Table

| # | Bulgu | Karar | Gerçek maliyet | Bakım maliyeti |
|---|-------|-------|----------------|-----------------|
| RT3-01 | Control Plane vs Data Plane (`quiz`/`question_type` Block Type mı?) | **PARTIAL** | Düşük — yalnızca kavramsal netleştirme + `PLN-02` | Düşük — tek düzlem etiketi; ayrı alt-sistem yok |
| RT3-02 | `supports_ref`: field mi, Graph Edge mi? | **PARTIAL** | Orta — integrity + cascade kuralları + `SUP-02` | Düşük — mevcut Stale Queue yeniden kullanıldı |
| RT3-03 | `prerequisite`: gerçek Block mı, UI Projection mı? | **ACCEPT** | Orta — yeni Projection Type kavramı + spec revizyonu | **Negatif (tasarruf)** — 100k saklanan blok ve sync yükü ortadan kalkar |
| RT3-04 | Semantic Duplicate Soft Gate → alert fatigue? | **ACCEPT** | Düşük — yapısal yakınlık filtreleri + `DUP-02` | Düşük — mevcut Concept/LO/graph verisi kullanılır |
| RT3-05 | Derived Summary: yalnızca MAJOR mı? | **ACCEPT** | Düşük — MINOR düşük-öncelik kademesi | Düşük — anayasa §9.5 kademeleri yeniden kullanıldı |
| RT3-06 | `variable_binding` direction/io/derived metadata gerekli mi? | **PARTIAL (reddet-komplekslik)** | Sıfır — alan sade bırakıldı | **Negatif (tasarruf)** — çoğaltma ve drift önlendi |

### 17.2 Bulgu Bazında Mimari Analiz

**RT3-01 — Control Plane vs Data Plane → PARTIAL.** `quiz`/`question_type`'ı Block Type olmaktan çıkarıp ayrı bir katmana taşımak *cazip görünür* ama pahalıdır: versiyonlama, ownership, review, durum makinesi ve validation zaten Block soyutlamasında yaşar; ayrı alt-sistem bu makineyi **ikinci kez inşa etmek** (kod + göç + bakım) demektir. Graph pollution zaten §5.10 düzlem etiketiyle çözülmüştür. Karar: **birleşik yaşam döngüsü (Block) + düzlem etiketiyle ayrılmış rol.** Control/Data Plane terminolojisi netleştirildi, `PLN-02` eklendi. *Alternatif (reddedildi):* ayrı Control Plane alt-sistemi — over-engineering. **Mevcut mimari korundu, güçlendirildi.**

**RT3-02 — `supports_ref` field vs Graph Edge → PARTIAL.** Gerçek KG kenarı yapmak (a) anayasa §3.3 değişikliği (yetki dışı), (b) RT2-02'de kapatılan graph pollution'ı yeniden açar, (c) öğrenme-yolu sorgularını kirletir → **REJECT**. Ancak Red Team'in altındaki gerçek endişe (referential integrity, cascade) meşrudur → **ACCEPT**: `supports_ref` artık integrity + cascade kısıtlı *tipli referanstır* (dangling yasak `SUP-02`; hedef deprecate→Stale Queue; merge→redirect izler). Performans/fiziksel gösterim implementasyondur (§1.3); spec gösterimden bağımsız integrity'yi zorunlu kılar. *Alternatif:* Control-Plane edge taksonomisi kurmak — tek ilişki için gereksiz makine (YAGNI), reddedildi.

**RT3-03 — `prerequisite` Projection → ACCEPT.** En yüksek değerli bulgu. `prerequisite` içeriğinin *tamamı* `requires` kenarlarından türetilebilir; onu saklanan, versiyonlu bir blok yapmak kenar verisini **ikinci bir yerde çoğaltır** (SSoT ihlali: kenarlar değişince blok bayatlar) ve 100k ölçekte veritabanını şişirir. §5.15 **Projection Type** kavramı eklendi: türetilebilen saklanmaz, render/sorgu anında hesaplanır; versiyon/owner/lifecycle taşımaz. Bu, komplekslik **ekleyen** değil **azaltan** bir düzeltmedir (bir blok tipi daha az saklanır). *Alternatif:* prerequisite'i olduğu gibi bırakmak — SSoT çoğaltma ve bloat kalıcı olurdu; reddedildi.

**RT3-04 — Semantic Soft Gate alert fatigue → ACCEPT.** 100k blokta salt metinsel benzerlik çok fazla tahkim → editör yorgunluğu → kapı yok sayılır. §5.14'e **yapısal yakınlık filtreleri** (aynı Concept, aynı/örtüşen LO, graph komşuluğu) eklendi; gate yalnızca benzerlik + ≥1 yapısal sinyal birlikteyken tetiklenir (`DUP-02`). *Alternatif (reddedildi):* yalnızca benzerlik eşiğini yükseltmek — benzer-ama-farklı içerikte hâlâ tetiklenir; yapısal filtre daha kesin. Mevcut Concept/LO/graph verisi kullanıldığından **yeni makine yok**.

**RT3-05 — Derived Summary MAJOR-only → ACCEPT.** Yalnızca MAJOR yetersizdi; anahtar nokta ekleyen bir MINOR, özeti eksik bırakabilir. Anayasa §9.5 zaten kademeli (MAJOR zorunlu / MINOR önerilir / PATCH yok); §5.11 ve `SUM-05` bu kademelere bağlandı: MINOR → **düşük öncelikli, bloklamayan** review. *Alternatif (reddedildi):* MINOR'ı zorunlu/bloklayıcı yapmak — kendi alert fatigue'ini üretir ve §9.5 ile çelişir. **Yeni makine yok**, mevcut kademeler yeniden kullanıldı.

**RT3-06 — `variable_binding` metadata → PARTIAL (komplekslik reddi).** Bu bulgu *daha fazla değil, daha az* komplekslik istiyordu ve haklıydı. Değişken `direction`/input-output, formülün **yapısında zaten bellidir** ve formül bunun SSoT'udur; binding'de yeniden bildirmek çoğaltma + drift + YAGNI ihlalidir. `derived` işareti ise §5.12 gereği yalnızca *hesaplanan sonuçta* yaşar, her değişkende değil. Karar: `variable_binding` **sade değer-eşlemesi** olarak kalır; direction formülden çıkarsanır. **Komplekslik eklenmedi, netleştirildi.**

### 17.3 Changelog (v1.2.0)

**Eklenenler:**

- §5.15 **Projection Types** (materyalize edilmeyen türler) + `PRJ-01`, `PRJ-02`.
- §5.10'a **Control Plane / Data Plane** netleştirmesi + "birleşik yaşam döngüsü, ayrılmış düzlemler" ilkesi + `PLN-02`.
- §5.13'e **referential integrity + cascade** tablosu + `SUP-02`.
- §5.14'e **yapısal yakınlık filtreleri** (alert-fatigue önlemi) + `DUP-02`.
- §5.11'e **kademeli bayatlık** (MAJOR/MINOR/PATCH) tablosu.
- §8.1'e **`variable_binding` sadeliği** notu (metadata reddi).
- §5.4 v1.2 çapraz-kesen validation kuralları indeksi.
- §17 bu inceleme bölümü; §17.5 glossary deltası; TOC/sürüm güncellemeleri.

**Değiştirilenler:**

- `prerequisite` (§10.1 + registry): saklanan blok → **Projection Type**; alanları/DoD'si türetim sözleşmesine göre revize edildi; `PRQ-05` eklendi.
- `SUM-05`: MAJOR-only → MAJOR (zorunlu) + MINOR (düşük öncelik) kademesi.
- Registry: `prerequisite` satırı "Extended · Projection" olarak işaretlendi.

**Çıkarılanlar:** Hiçbir blok tipi veya kabul edilmiş mimari karar geri alınmadı. `prerequisite` kaldırılmadı; yalnızca *materyalize blok* sınıfından *projection* sınıfına taşındı (SSoT çoğaltmasını gidermek için). Tüm değişiklikler geriye dönük uyumlu ve sadeleştirme yönündedir.

### 17.4 Reddedilen Öneriler ve Nedenleri

| Reddedilen (alt-)öneri | Bulgu | Neden reddedildi |
|------------------------|-------|------------------|
| `quiz`/`question_type`'ı Block olmaktan çıkarıp ayrı alt-sisteme taşımak | RT3-01 | Yaşam döngüsü makinesini ikinci kez inşa etmek; kod + göç + bakım maliyeti; düzlem etiketi zaten yeterli (YAGNI). |
| `supports_ref`'i Knowledge Graph kenarı yapmak | RT3-02 | Anayasa §3.3 değişikliği (yetki dışı) + graph pollution (RT2-02 ile çelişir); field + integrity yeterli. |
| `supports_ref` için ayrı Control-Plane edge taksonomisi | RT3-02 | Tek ilişki için yeni graph makinesi; over-engineering. |
| `prerequisite`'i saklanan blok olarak bırakmak | RT3-03 | SSoT çoğaltma (`requires` kenarlarıyla) + 100k ölçekte veritabanı şişmesi. |
| Semantic Soft Gate'i yalnızca eşik yükselterek çözmek | RT3-04 | Benzer-ama-farklı içerikte hâlâ tetiklenir; yapısal filtre daha kesin. |
| Derived Summary MINOR'ı zorunlu/bloklayıcı review yapmak | RT3-05 | Kendi alert fatigue'ini üretir; §9.5 "MINOR = önerilir" ile çelişir. |
| `variable_binding`'e direction/input-output/derived metadata eklemek | RT3-06 | Formül yapısıyla çoğaltma + drift + YAGNI ihlali; direction formülden çıkarsanır. |

### 17.5 Glossary Deltası (v1.2'de Eklenen Terimler)

| Terim | Tanım |
|-------|-------|
| **Data Plane** | Knowledge Plane'in altyapı terminolojisiyle adı; gerçek öğrenme içeriğini taşıyan düzlem (§5.10). |
| **Control Plane** | Meta-Content Plane'in altyapı terminolojisiyle adı; içerik üretimini/ölçümünü düzenleyen düzlem (`quiz`, `question_type`) (§5.10). |
| **Projection Type** | İçeriği tümüyle grafikten türetilebilen, materyalize edilmeyen (saklanmayan/versiyonlanmayan) katalog türü; bugün: `prerequisite` (§5.15). |
| **Referential Integrity (supports_ref)** | `supports_ref`'in var olan geçerli bir hedefe işaret etme ve dangling olmama garantisi (§5.13). |
| **Cascade (supports_ref)** | Hedef deprecate/merge/redirect olduğunda kaynak destekleyici bloğun otomatik review/redirect davranışı (§5.13). |
| **Structural Proximity Filter** | Semantic Soft Gate'in yalnızca aynı Concept/LO veya graph komşuluğu varken tetiklenmesini sağlayan alert-fatigue önlemi (§5.14). |
| **Kademeli Bayatlık (Tiered Staleness)** | Derived Block'ların kaynak değişimine MAJOR (zorunlu) / MINOR (düşük öncelik) / PATCH (yok) kademeleriyle tepki vermesi (§5.11). |

### 17.6 İnceleme Sonucu

Altı bulgu ele alındı: 3 ACCEPT, 3 PARTIAL, 0 tam REJECT — fakat üç PARTIAL kararında over-engineered alt-öneriler (ayrı alt-sistem, KG kenarı, edge taksonomisi, metadata şişmesi) açık teknik gerekçeyle reddedildi. Uygulanan değişiklikler ilk iki incelemenin mimari kararlarını **korur**, anayasa v1.1 ile çelişmez ve iki noktada (Projection, variable_binding) sistemi **sadeleştirir**. Belge, en sağlam, en sade ve en uzun ömürlü hâline bir adım daha yaklaştırılmıştır.

---

*Block Types v1.2 — Son.*




