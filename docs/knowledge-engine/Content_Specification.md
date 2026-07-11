# Content Specification v1.0

> **Belge Sınıfı:** Normatif Specification (Anayasa Niteliğinde)
> **Durum:** Yürürlükte (Active)
> **Bu belgenin amacı:** Knowledge Engine, CMS, AI Authoring, Admin Panel, Search Engine, Quiz Engine ve Block Engine bileşenlerinin **tek referans kaynağıdır**.
> Bu belge bir *stil rehberi* (style guide) değildir. Bu belge, **ölçülebilir, denetlenebilir ve objektif kurallardan** oluşan bir **içerik sistemi specification'ıdır**.
>
> **Revizyon notu (v1.1):** Bu sürüm, bağımsız bir Red Team mimari incelemesinin bulgularının değerlendirilmesiyle güncellenmiştir. Kabul edilen bulgular ilgili bölümlere entegre edilmiş, reddedilen bulgular için teknik gerekçe belgenin sonundaki **CHANGELOG**'da kayıt altına alınmıştır. Sürüm 1.0 mimarisi korunmuş; yalnızca 100.000+ blok ve milyonlarca fact ölçeğinde kanıtlanmış gerçek riskleri kapatan değişiklikler yapılmıştır.

---

## Doküman Kontrol Bilgileri

| Alan | Değer |
|------|-------|
| Belge Adı | Content Specification |
| Sürüm | 1.1.0 |
| Önceki Sürüm | 1.0.0 |
| Bu Sürümün Kapsamı | Red Team mimari bulgularının değerlendirilmesi ve entegrasyonu (bkz. CHANGELOG) |
| Belge Türü | Normatif Specification |
| Kapsam | Tüm içerik üretim, saklama, doğrulama ve yayınlama süreçleri |
| Hedef Ömür | Minimum 10 yıl |
| Değişiklik Politikası | Yalnızca Governance Board onayıyla (bkz. §17) |
| Uyumluluk Zorunluluğu | Bu belgeye uymayan içerik yayınlanamaz |
| Dil | Türkçe (içerik dili), specification dili Türkçe |
| Statü | Single Source of Truth (SSoT) — Tek Doğruluk Kaynağı |

### Normatif Anahtar Kelimeler (RFC 2119 Uyarlaması)

Bu belge boyunca aşağıdaki kelimeler **teknik ve bağlayıcı** anlamda kullanılır. Bu kelimeler asla gündelik anlamıyla yorumlanamaz.

| Kelime | Anlamı | Yaptırım |
|--------|--------|----------|
| **ZORUNLU / YAPILMALIDIR (MUST)** | Kesin gerekliliktir. İstisnası yoktur. | İhlal → içerik reddedilir. |
| **YAPILMAMALIDIR (MUST NOT)** | Kesin yasaktır. | İhlal → içerik reddedilir. |
| **ÖNERİLİR (SHOULD)** | Güçlü tavsiyedir. Sapma gerekçelendirilmelidir. | Gerekçesiz sapma → review'da işaretlenir. |
| **ÖNERİLMEZ (SHOULD NOT)** | Güçlü karşı tavsiyedir. | Gerekçesiz kullanım → review'da işaretlenir. |
| **OLABİLİR (MAY)** | İzin verilen serbestliktir. | Yaptırım yoktur. |

> **Yorum kuralı:** Bir cümle hem sayısal bir eşik (ör. "maksimum 5 cümle") hem de normatif kelime içeriyorsa, sayısal eşik bağlayıcıdır ve otomatik denetime (linter) tabidir.

---

## İçindekiler

1. [Amaç ve Kapsam](#1-amaç-ve-kapsam)
2. [Tanımlar ve Terminoloji](#2-tanımlar-ve-terminoloji)
3. [İçerik Modeli](#3-i̇çerik-modeli)
4. [Atomic Knowledge İlkesi](#4-atomic-knowledge-i̇lkesi)
5. [Learning Objective Sistemi](#5-learning-objective-sistemi)
6. [Knowledge Graph ve Canonical Knowledge](#6-knowledge-graph-ve-canonical-knowledge)
7. [Concept Registry ve Single Source of Truth](#7-concept-registry-ve-single-source-of-truth)
8. [Block System](#8-block-system)
9. [Block Lineage, Reusability ve Versiyonlama](#9-block-lineage-reusability-ve-versiyonlama)
10. [Page Composition](#10-page-composition)
11. [Pedagojik İlkeler: Knowledge Density ve Cognitive Load](#11-pedagojik-i̇lkeler-knowledge-density-ve-cognitive-load)
12. [Yapısal Gereksinimler](#12-yapısal-gereksinimler)
13. [Meta Veri Şeması](#13-meta-veri-şeması)
14. [AI Guardrails ve AI Output Contract](#14-ai-guardrails-ve-ai-output-contract)
15. [Validation Rules](#15-validation-rules)
16. [Acceptance Criteria ve Definition of Done](#16-acceptance-criteria-ve-definition-of-done)
17. [Editorial Workflow ve Review Process](#17-editorial-workflow-ve-review-process)
18. [Governance ve Ownership](#18-governance-ve-ownership)
19. [Content Lifecycle, Versiyonlama ve Deprecation Policy](#19-content-lifecycle-versiyonlama-ve-deprecation-policy)
20. [Anti-Patterns](#20-anti-patterns)
21. [Sınırlamalar](#21-sınırlamalar)
22. [Sözlük (Glossary)](#22-sözlük-glossary)
23. [İlgili Dokümanlar](#23-i̇lgili-dokümanlar)

---

## 1. Amaç ve Kapsam

### 1.1 Amaç

Bu belge, bir öğrenme platformunun tüm içeriğinin **nasıl modellendiğini, nasıl üretildiğini, nasıl doğrulandığını, nasıl saklandığını ve nasıl yaşam döngüsü boyunca yönetildiğini** tanımlayan tek normatif referanstır. Belgenin varlık nedeni, içerik üretiminin kişiye, ekibe veya araca bağımlı olmaktan çıkarılıp **kurala bağlı, tekrarlanabilir ve denetlenebilir** bir sürece dönüştürülmesidir. Bu platform bilgi *depolamaz*; bilginin öğrenilmesini *hızlandırır*, dolayısıyla her içerik kararı pedagojik bir gerekçeye dayanmak zorundadır. Bu belge tamamlandıktan sonra, yalnızca bu dosya bir insana veya bir yapay zekâ sistemine verildiğinde, aynı kalite standardında içerik üretilebilmelidir.

### 1.2 Bu Belgenin Çözdüğü Problemler

Bu belge aşağıdaki somut problemleri ortadan kaldırmak için vardır: içerik kalitesinin yazardan yazara değişmesi, aynı bilginin farklı sayfalarda çelişkili biçimde tekrar etmesi, yapay zekânın doğrulanmamış bilgi üretmesi, içeriğin yeniden kullanılamaması, ve bir içeriğin "bitti" sayılabilmesi için objektif bir ölçütün bulunmaması. Her problem için bu belgede ölçülebilir bir kural tanımlanmıştır.

### 1.3 Kapsam (In Scope)

Bu belge şunları kapsar: içerik modelinin yapısı (Atomic Knowledge, Block, Page), öğrenme hedefi sistemi, bilgi grafiği (Knowledge Graph) mantığı, kanonik bilgi ve tek doğruluk kaynağı ilkeleri, blok sisteminin tüm kuralları, sayfa kompozisyonu, pedagojik ölçütler, yapay zekâ üretimi için guardrail'ler ve çıktı sözleşmesi, doğrulama kuralları, kabul kriterleri, editoryal iş akışı, yönetişim, sürüm politikası ve anti-pattern kataloğu.

### 1.4 Kapsam Dışı (Out of Scope)

Bu belge **kod, veritabanı şeması, JSON yapısı, SQL, migration, API tasarımı veya kullanıcı arayüzü tasarımı içermez**. Bu belge yalnızca *içerik sisteminin* specification'ıdır; teknik uygulama (implementation) ayrı belgelere aittir. Belgede geçen alan adları ve yapısal tanımlar, teknik ekiplerin uygulama yaparken uyması gereken **sözleşmeyi (contract)** tarif eder, uygulamanın kendisini değil. Bir yapısal gereksinim ile onun teknik gerçeklemesi çeliştiğinde, bu belge kazanır ve uygulama düzeltilir.

### 1.5 Hedef Kitle (Bu Belgeyi Kimler Kullanır)

| Rol | Bu belgeyi neden okur |
|-----|-----------------------|
| İçerik Yazarı (Author) | Neyi nasıl yazacağını ve neyin yasak olduğunu öğrenmek için |
| Editör / Reviewer | İçeriği objektif kriterlerle denetlemek için |
| Knowledge Architect | Grafik ve kavram tutarlılığını korumak için |
| AI / Prompt Mühendisi | Guardrail ve Output Contract'ı uygulamak için |
| Yazılım Mühendisi | İçerik sözleşmesini sistemde doğru gerçeklemek için |
| Governance Board | Kuralları yönetmek ve istisnaları onaylamak için |

### 1.6 Uyumluluk İlkesi

Bu belgeye **uymayan hiçbir içerik yayınlanamaz**. Otomatik denetimden (validation) geçmeyen içerik "taslak" statüsünden çıkamaz. Bu belge ile bir başka belge çeliştiğinde, öncelik sırası şudur: (1) bu Content Specification, (2) Validation_Rules.md, (3) Block_Types.md, (4) diğer tüm belgeler. Bu sıralama bağlayıcıdır.

## 2. Tanımlar ve Terminoloji

Bu bölüm, belge boyunca kullanılan temel kavramları **bağlayıcı** biçimde tanımlar. Kapsamlı sözlük için §22'ye bakınız. Bir terim burada tanımlanmışsa, belgenin hiçbir yerinde farklı anlamda kullanılamaz.

| Terim | Tanım | Ölçülebilir Ayırt Edici Özellik |
|-------|-------|---------------------------------|
| **Atomic Knowledge (Atom Bilgi)** | Tek ve bölünemez bir öğrenme değeri taşıyan en küçük bilgi birimi. | Tek bir doğrulanabilir olguyu/ilişkiyi/işlemi ifade eder; ikiye bölündüğünde anlamını yitirir. |
| **Block (Blok)** | Bir veya daha fazla Atomic Knowledge'ı belirli bir pedagojik amaçla paketleyen, bağımsız, yeniden kullanılabilir ve versiyonlanabilir içerik birimi. | Kendi kimliği (ID), tipi, sürümü ve sahibi vardır; bir sayfaya bağımlı değildir. |
| **Page (Sayfa)** | Belirli bir Learning Objective kümesini karşılamak için Block'ların belirli bir sırayla dizilmesiyle oluşan kompozisyon. | Kendi içerik üretmez; yalnızca Block referanslarını kompoze eder. |
| **Learning Objective (Öğrenme Hedefi)** | Öğrencinin içeriği tamamladıktan sonra yapabilir hâle geleceği, ölçülebilir davranış. | Bir eylem fiiliyle ifade edilir ve bir Quiz sorusuyla test edilebilir. |
| **Concept (Kavram)** | Alan içinde adı, tanımı ve kimliği olan soyut bilgi düğümü (ör. "Ekvator", "Üçgende Açı Toplamı"). | Concept Registry'de tek bir kanonik kaydı vardır. |
| **Knowledge Graph (Bilgi Grafiği)** | Concept'ler ve Block'lar arasındaki ilişkilerin (önkoşul, ilişkili, çelişen) yönlü grafik yapısı. | Her kenar (edge) tiplenmiştir ve yönlüdür. |
| **Canonical Knowledge (Kanonik Bilgi)** | Bir olgunun platformdaki tek, resmî, doğrulanmış ifadesi. | Aynı olgu için yalnızca bir kanonik kaynak olabilir. |
| **Block Lineage (Blok Soyağacı)** | Bir Block'un kökeni, türetildiği Block'lar ve sürüm geçmişinin izlenebilir zinciri. | Her Block'un `parent` ve `version` geçmişi kayıtlıdır. |
| **Knowledge Density (Bilgi Yoğunluğu)** | Bir metindeki öğrenme değeri taşıyan cümlelerin toplam cümlelere oranı. | `değer katan cümle / toplam cümle` oranı ile ölçülür. |
| **Cognitive Load (Bilişsel Yük)** | Öğrencinin içeriği işlerken zihninde tutması gereken eşzamanlı unsur sayısı. | Aynı anda tanıtılan yeni kavram sayısı ile ölçülür. |
| **Guardrail** | Yapay zekânın içerik üretirken asla ihlal edemeyeceği kesin kısıt. | İhlali otomatik olarak çıktının reddine yol açar. |
| **Definition of Done (DoD)** | Bir içeriğin "tamamlandı" sayılabilmesi için karşılaması gereken kontrol listesi. | Tüm maddeler geçmeden içerik yayınlanamaz. |

## 3. İçerik Modeli

### 3.1 Modelin Üç Katmanı

İçerik modeli üç katmandan oluşur ve bu katmanlar **kesinlikle** birbirine karışmaz. En alttaki katman **Fact Node**'dur (kanonik atom bilgi): bölünemez, doğrulanabilir tek olgu ve platformdaki o olgunun tek yetkili kaydı (SSoT). Ortadaki katman **Block**'tur: Fact Node'ları pedagojik bir amaçla paketleyen, yeniden kullanılabilir birim. En üstteki katman **Page**'tir: Block'ları bir öğrenme hedefi etrafında kompoze eden dizilim. Bu katmanlı yapının değişmez kuralı şudur: **doğrulanabilir olgular yalnızca Fact Node seviyesinde yaşar; Block bu olguları yeniden yazmaz, referansla taşır ve pedagojik olarak sunar; Page asla kendi başına bilgi üretmez, yalnızca Block'lara referans verir.**

> **v1.1 mimari değişikliği (Red Team Bulgu #2, #3 — ACCEPT/PARTIAL).** v1.0'da "Atomic Knowledge" bir *ilke* olarak tanımlıydı ancak grafikte birinci sınıf bir varlık değildi; bu, aynı olgunun farklı Block'larda bağımsızca yeniden yazılmasını yalnızca *review disiplini* ile engelleyebiliyordu. Milyonlarca fact ve onlarca editör ölçeğinde bu, SSoT'u yapısal olarak garanti etmez. v1.1'de doğrulanabilir olgu, **Fact Node** adıyla Knowledge Graph'ta birinci sınıf düğüm hâline gelir. Böylece kopyalama-yasağı (AP-01, AP-33) insan hafızasına değil, **yapısal referans zorunluluğuna** dayanır. Kapsam sınırı §4.5'te tanımlıdır: *her cümle değil, yalnızca doğrulanabilir olgular* Fact Node olur — bu, over-engineering'i (her ifadeyi düğümleştirmeyi) önler.

```
Katman 3:  PAGE        → Block'ları kompoze eder (bilgi üretmez)
              ▲  (referans)
Katman 2:  BLOCK       → Fact Node'ları pedagojik olarak paketler (yeniden kullanılabilir, versiyonlu)
              ▲  (referans, kopya DEĞİL)
Katman 1:  FACT NODE   → Bölünemez, doğrulanabilir tek olgu (kanonik, SSoT)
```

### 3.2 Temel Birimler

Her temel birim aşağıdaki tabloda tanımlanan **kimlik, sorumluluk ve sınır** üçlüsüne sahiptir. Bir birimin sorumluluğu dışına çıkması bir anti-pattern'dir (bkz. §20).

| Birim | Sorumluluğu | Yapamayacağı (Sınırı) | Kimliği |
|-------|-------------|------------------------|---------|
| Fact Node (Atomic Knowledge) | Tek bir doğrulanabilir olguyu kanonik olarak taşımak | Birden fazla bağımsız olgu taşımak; pedagojik/yorum metni barındırmak | Global benzersiz Fact ID + Concept bağı |
| Block | Fact Node'ları pedagojik amaçla paketlemek/sunmak | Bir olguyu yeniden yazmak (kopyalamak), başka bir Block'a gömülü olmak, sayfaya bağımlı olmak | Global benzersiz Block ID + sürüm |
| Page | Block'ları hedef etrafında dizmek | Kendi metin/bilgi/olgu üretmek | Sayfa kimliği + Block referans listesi |

### 3.3 İlişkiler

İçerik birimleri arasındaki ilişkiler **tiplenmiş, yönlü ve açık** olmalıdır. Örtük (implicit) ilişki yasaktır; bir Block başka bir Block'un önkoşuluysa bu ilişki grafikte açıkça tanımlanmalıdır.

Edge (kenar) tipleri **iki katmanlı bir taksonomide** yönetilir (Red Team Bulgu #7 — PARTIAL ACCEPT). Bu iki katmanlı yapının amacı, gerçekten evrensel olan ilişkileri sabit tutarken, alana özgü değeri olan ilişkileri **kontrolsüz kenar tipi çoğalması (edge-type proliferation)** olmadan ekleyebilmektir. Kenar tipi kimlikleri lowerCamelCase yazılır.

**(a) Çekirdek Kenarlar (Core — evrensel, her zaman etkin, normatif).** Tüm alanlarda geçerlidir ve yeni kenar eklenmesi için gerekçe gerektirmez.

| Kenar Tipi | Yön | Anlamı | Örnek |
|------------|-----|--------|-------|
| `requires` (önkoşul) | A → B | A'yı anlamak için B önce öğrenilmelidir | "Kesirlerde Toplama" requires "Kesir Kavramı" |
| `relatedTo` (ilişkili) | A ↔ B | A ve B kavramsal olarak bağlıdır, sıra zorunlu değil | "Ekvator" relatedTo "Enlem" |
| `contradicts` (çelişir) | A ✗ B | A ve B aynı anda doğru içerikte bulunamaz | Çelişen iki tarih ifadesi |
| `elaborates` (detaylandırır) | A → B | A, B'nin daha derin açıklamasıdır | İspat elaborates "Çözüm Formülü" |
| `exampleOf` (örneğidir) | A → B | A, B kavramının somut örneğidir | "İstanbul'un Fethi" exampleOf "Kuşatma Savaşı" |

**(b) Genişletilmiş Kenarlar (Extended — alana özgü, Governance onaylı, ratifiye edilmiş).** Yalnızca yüksek ve kanıtlanmış değeri olduğu için standartlaştırılmıştır; ilgili alanda kullanılabilir.

| Kenar Tipi | Yön | Anlamı | Neden çekirdekle ifade edilemez |
|------------|-----|--------|----------------------------------|
| `misconception` (yaygın hata) | A → B | A, B kavramına dair yaygın/tuzak yanlış anlamayı temsil eder; içerik bunu hedefler | Çekirdekte karşılığı yok; sınav hazırlığında yüksek pedagojik değer (çeldirici/tuzak bilgisi) |
| `formulaOf` (formülüdür) | A → B | A, B kavramını hesaplayan kanonik formüldür | `relatedTo`'dan daha kesin; Matematik'te formül getirimi ve AI grounding için gerekli |

**(c) Rezerve Kenarlar (Reserved — bildirilmiş ama HENÜZ ratifiye edilmemiş).** Adları rezerve edilmiştir; ancak Governance Board ratifiye edene kadar **kullanılamaz**. Bu, gelecekte alan zenginleşince kenar adı çakışması yaşamadan genişlemeyi sağlar (extension point). Bugün implement edilmez.

| Rezerve Kenar | Olası Anlam | Ratifiye koşulu |
|---------------|-------------|-----------------|
| `strategyFor` | Bir çözüm/soru stratejisini bir soru tipine/kavrama bağlar | Sınav-hazırlık modülü devreye girdiğinde, somut kullanım kanıtıyla |
| `questionTypeFor` | Bir içeriği bir soru tipine bağlar | Quiz Engine soru-tipi taksonomisi sabitlendiğinde |

**Reddedilen öneriler (Bulgu #7 — REJECT):** `prerequisite`, `related`, `example_of`, `contradicts` önerileri mevcut çekirdek kenarların (`requires`, `relatedTo`, `exampleOf`, `contradicts`) yeniden adlandırılmasıdır; iki isim aynı anlama gelemez (SSoT ihlali), bu yüzden reddedilir. `depends_on`, `requires` ile anlamsal olarak çakışır ve iki belirsiz "bağımlılık" kenarı grafikte döngü denetimini ve öğrenme-yolu üretimini bozar; reddedilir. Snake_case adlandırma, mevcut camelCase konvansiyonuyla çeliştiği için reddedilir.

**İlişki bütünlüğü kuralı:** `requires` ilişkileri **döngü içeremez** (A requires B, B requires A yasaktır). `contradicts` ilişkisiyle bağlı iki Block aynı Page'de birlikte yayınlanamaz. Rezerve kenar kullanımı reddedilir. Bu kurallar Validation aşamasında otomatik denetlenir (bkz. §15).

## 4. Atomic Knowledge İlkesi

### 4.1 Tanım ve Gerekçe

Atomic Knowledge, platformun bilgi mimarisinin temel taşıdır. Bir bilgi birimi, **tek bir doğrulanabilir öğrenme değeri** taşıyorsa atomiktir. Atomiklik, yeniden kullanımı, bakımı ve doğrulamayı mümkün kılar: bir olgu tek bir yerde tanımlandığında, o olgu güncellendiğinde tüm platform tutarlı kalır. Atomik olmayan bilgi (birden fazla olguyu tek pakete sıkıştıran) hem yeniden kullanılamaz hem de bir kısmı yanlışlandığında tamamı bozulur.

### 4.2 Atomiklik Testi (Ölçülebilir)

Bir bilgi biriminin atomik olup olmadığı aşağıdaki testle **objektif** olarak belirlenir. Testin herhangi bir maddesi başarısız olursa birim atomik değildir ve bölünmelidir.

| # | Test Sorusu | Geçme Ölçütü |
|---|-------------|--------------|
| A1 | Kaç bağımsız olgu içeriyor? | Tam olarak **1** |
| A2 | İkiye bölündüğünde her parça hâlâ öğrenme değeri taşıyor mu? | **Hayır** (bölünürse anlam kaybolur) |
| A3 | Tek bir Learning Objective'e bağlanabiliyor mu? | **Evet** |
| A4 | Tek bir kanonik kaynağa dayanıyor mu? | **Evet** |
| A5 | Tek bir Quiz sorusuyla test edilebilir mi? | **Evet** |

### 4.3 İyi ve Kötü Örnek Karşılaştırması

| Kötü (atomik değil) | Neden kötü | İyi (atomik) |
|---------------------|------------|--------------|
| "Ekvator 0° enlemdir ve Dünya'yı iki eşit yarım küreye böler, ayrıca en uzun paraleldir." | Üç bağımsız olgu tek pakette | Üç ayrı atom: (1) Ekvator 0° enlemdir. (2) Ekvator Dünya'yı iki yarım küreye böler. (3) Ekvator en uzun paraleldir. |
| "Osmanlı 1453'te İstanbul'u fethetti ve bu Orta Çağ'ın sonu sayılır." | Olgu + yorum tek pakette | Atom 1 (olgu): 1453'te İstanbul fethedildi. Atom 2 (yorum): Bu olay Orta Çağ'ın sonu kabul edilir. |
| "Üçgenin iç açıları toplamı 180°'dir çünkü paralel doğru çizilerek ispatlanır." | Olgu + ispat tek atomda | Atom (olgu): İç açılar toplamı 180°. Ayrı Block (elaborates): ispat. |

### 4.4 Atomic Knowledge Zorunlulukları

Her Atomic Knowledge **ZORUNLU** olarak tek bir Concept'e bağlanmalıdır. Her Atomic Knowledge **ZORUNLU** olarak bir kanonik kaynağa (bkz. §6) referans vermelidir. Bir Atomic Knowledge **YAPMAMALIDIR:** birden fazla bağımsız olgu taşımak, olgu ile yorumu karıştırmak, veya kaynağı belirsiz bir iddia içermek.

### 4.5 Fact Node: Birinci Sınıf Varlık (v1.1 — Bulgu #2, PARTIAL ACCEPT)

**Karar.** Atomic Knowledge, artık yalnızca bir yazım ilkesi değil, Knowledge Graph'ta **birinci sınıf bir varlıktır**: **Fact Node**. Fact Node, tek bir doğrulanabilir olgunun platformdaki tek kanonik kaydıdır (SSoT) ve Block'lar bu olguyu yeniden yazmaz, ona **referans verir**.

**Gerekçe (teknik).** v1.0'da "kanonik kaynak" yalnızca bir *atıf* (citation) idi; aynı olgu hâlâ iki farklı Block'ta bağımsızca yazılabilir ve yalnızca review ile yakalanabilirdi. 100.000+ blok ve milyonlarca fact ölçeğinde review, kopyalamayı güvenilir biçimde yakalayamaz. Fact Node, kopyalama-yasağını (AP-01, AP-33) ve SSoT'u **yapısal** hâle getirir: bir olgu tek düğümde yaşar, düzeltme tek yerde yapılır, tüm bağımlılar (bkz. §9.4–9.5) otomatik olarak etkilenir.

**Granülerlik sınırı (over-engineering'i önleyen kural).** Fact Node maliyetlidir; bu yüzden **her cümle Fact Node olmaz**. Yalnızca **doğrulanabilir, denetlenebilir olgular** Fact Node'dur. Pedagojik/yorum/çerçeveleme metni Block içinde kalır ve düğümleştirilmez.

| Fact Node OLUR (doğrulanabilir olgu) | Fact Node OLMAZ (Block içinde kalır) |
|--------------------------------------|--------------------------------------|
| "İstanbul 29 Mayıs 1453'te fethedildi." (tarih) | "Bu fetih bir çağ kapanışı olarak yorumlanır." (yorum) |
| "Üçgenin alanı = (taban × yükseklik) / 2" (formül) | "Bu formülü hatırlamak için tabanı zemin gibi düşün." (pedagojik ipucu) |
| "Ekvator 0° enlemdir." (kanonik değer) | "Şimdi enlemleri daha yakından inceleyelim." (akış/çerçeveleme — zaten AP-09 ile yasak) |
| "Ankara Türkiye'nin başkentidir." (kanonik olgu) | Bir örneğin kurgusal anlatımı |

**Fact Node zorunlulukları.** Her Fact Node **ZORUNLU** olarak: tek bir doğrulanabilir olgu taşır, tek bir Concept'e bağlanır, bir kanonik kaynağa dayanır, kendi kimliğine ve sürümüne sahiptir (bkz. §9), ve bir sahibe (owner) sahiptir. Bir Block, içerdiği her olgu için **ZORUNLU** olarak ilgili Fact Node'a referans verir; olguyu satır içi yeniden yazmak **YASAKTIR**.

> **Not:** Bu değişiklik yeni bir *katman* eklemez; v1.0'daki üç katmanı (§3.1) korur ve yalnızca Katman 1'i somut bir grafik varlığına yükseltir. Böylece Bulgu #3'ün önerdiği **Fact → Block → Page** mimarisi, mevcut yapıyı bozmadan resmîleşmiş olur.

## 5. Learning Objective Sistemi

### 5.1 Amaç

Learning Objective (Öğrenme Hedefi), platformdaki her içeriğin **var oluş gerekçesidir**. Bir Block'un veya Page'in neden var olduğu, hangi öğrenme hedefine hizmet ettiğiyle açıklanır. Hiçbir Block, bağlı olduğu en az bir Learning Objective olmadan yayınlanamaz. Bu ilke, "içerik için içerik" üretimini imkânsız kılar: eğer bir metin herhangi bir ölçülebilir öğrenme hedefine bağlanamıyorsa, o metin dolgu içeriktir ve yasaktır.

### 5.2 Bir Learning Objective'in Zorunlu Bileşenleri

Her Learning Objective **ZORUNLU** olarak şu dört bileşeni içerir. Herhangi biri eksikse hedef geçersizdir.

| Bileşen | Açıklama | Ölçülebilir Kural |
|---------|----------|-------------------|
| Eylem Fiili | Öğrencinin yapabilir hâle geleceği gözlemlenebilir davranış | Bloom taksonomisinden ölçülebilir bir fiil olmalıdır (bkz. §5.3). "Anlamak", "bilmek", "öğrenmek" **YASAKTIR** (ölçülemez). |
| Nesne | Eylemin uygulanacağı bilgi/beceri | Tek bir Concept'e bağlanabilmelidir. |
| Koşul | Hedefin geçerli olduğu bağlam | Opsiyonel, ama varsa açık olmalıdır. |
| Ölçüt | Başarının nasıl doğrulanacağı | En az bir Quiz sorusuyla test edilebilmelidir. |

### 5.3 İzin Verilen ve Yasak Fiiller (Karar Tablosu)

| Bloom Seviyesi | İzin Verilen Fiiller (ölçülebilir) | Yasak Fiiller (ölçülemez) |
|----------------|-------------------------------------|---------------------------|
| Hatırlama | tanımlar, listeler, adlandırır, eşleştirir | bilir, hatırlar |
| Anlama | açıklar, örneklendirir, sınıflandırır, özetler | anlar, kavrar |
| Uygulama | hesaplar, çözer, uygular, gösterir | uygulayabilir (belirsiz) |
| Analiz | karşılaştırır, ayırt eder, ilişkilendirir | analiz eder (belirsiz) |
| Değerlendirme | gerekçelendirir, eleştirir, seçer | değerlendirir (belirsiz) |

### 5.4 İyi ve Kötü Learning Objective Örnekleri

| Kötü | Neden kötü | İyi |
|------|------------|-----|
| "Öğrenci kesirleri öğrenir." | "Öğrenmek" ölçülemez, nesne belirsiz | "Öğrenci, paydaları eşit iki kesri toplayarak sonucu sadeleştirir." |
| "Öğrenci tarihi anlar." | Ölçülemez, kapsamı sonsuz | "Öğrenci, İstanbul'un fethinin nedenlerini üç maddeyle listeler." |
| "Öğrenci haritayı bilir." | Test edilemez | "Öğrenci, verilen bir şehri doğru iklim kuşağıyla eşleştirir." |

### 5.5 Learning Objective — Block — Quiz Zinciri

Sistemde **kapalı bir doğrulama zinciri** vardır: her Learning Objective en az bir Block ile karşılanmalı, ve her Learning Objective en az bir Quiz sorusuyla ölçülebilmelidir. Bir Learning Objective'e bağlı Block yoksa hedef "yetim" (orphan) sayılır ve validation'da reddedilir. Bir Learning Objective'i ölçen Quiz sorusu yoksa hedef "doğrulanamaz" sayılır ve işaretlenir. Bu zincir, öğrenme–öğretme–ölçme üçgeninin bütünlüğünü garanti eder.

## 6. Knowledge Graph ve Canonical Knowledge

### 6.1 Knowledge Graph Mantığı

Platformdaki tüm bilgi, birbirine bağlı düğümlerden ve tiplenmiş kenarlardan (§3.3) oluşan bir **yönlü grafik** olarak modellenir. Grafikte üç düğüm tipi vardır: **Fact Node** (kanonik olgu, §4.5), **Concept** (kavram, §7) ve **Block** (pedagojik paket, §8). Bu grafik bir görselleştirme aracı değil, **içeriğin resmî yapısıdır**. Bir öğrencinin öğrenme yolu (learning path) bu grafik üzerinde `requires` kenarları takip edilerek üretilir. Arama motoru, öneri sistemi ve AI Authoring bu grafiği tek gerçek yapı olarak kabul eder.

Grafiğin değişmez kuralları şunlardır: her düğümün benzersiz bir kimliği vardır; her kenar tiplenmiştir ve yönlüdür; `requires` kenarları çevrimsiz (acyclic) bir alt grafik oluşturmak **ZORUNDADIR**; bağlı olmayan (izole) hiçbir Block yayınlanamaz. Bir Concept'e giden veya ondan çıkan hiçbir kenar yoksa, o Concept "yetim düğüm"dür ve incelemeye alınır.

### 6.2 Canonical Knowledge (Kanonik Bilgi)

Bir olgunun platformda **yalnızca bir tane** resmî, doğrulanmış ifadesi olabilir. Buna Canonical Knowledge denir. Örneğin "İstanbul 1453'te fethedildi" olgusu tek bir kanonik atomik bilgi olarak var olur; farklı sayfalarda bu olgu tekrar *yazılmaz*, aynı kanonik atoma *referans verilir*. Bu ilke, çelişkiyi yapısal olarak imkânsız kılar: kanonik kaynak güncellendiğinde ona referans veren her yer otomatik olarak güncel kalır.

**Kanoniklik kuralları:** Aynı olgu için ikinci bir bağımsız ifade oluşturmak **YASAKTIR** (bkz. §20, "Bilgi Kopyalama"). Bir olguyu değiştirmek yalnızca kanonik kaynağı düzenleyerek yapılır. Kanonik olmayan (türev) bir ifade, kanonik kaynağı geçersiz kılamaz.

### 6.3 Kanonik Çakışma Çözümü (Karar Tablosu)

| Durum | Karar |
|-------|-------|
| İki Block aynı olguyu farklı ifade ediyor | Biri kanonik seçilir, diğeri ona referansa dönüştürülür veya deprecate edilir. |
| İki kanonik kaynak birbiriyle çelişiyor | `contradicts` işaretlenir, Governance Board karar verir, biri geçersizleştirilir. |
| Kanonik kaynak güncellenmiş, türevler eski | Türevler otomatik "gözden geçir" statüsüne alınır (mekanizma: Stale Dependency Queue, §9.5). |
| Yeni olgu mevcut kanonikle örtüşüyor | Yeni olgu reddedilir; mevcut kanoniğe yönlendirilir (tespit: Duplicate Prevention Check, §17.6). |

### 6.4 Fact → Block → Page Mimarisi (v1.1 — Bulgu #3, ACCEPT)

Bilgi grafiğinin resmî akışı **Fact Node → Block → Page** yönündedir ve bu yön tersine çevrilemez.

```
FACT NODE  (kanonik olgu, SSoT)
   │  referanslanır (kopyalanmaz)
   ▼
BLOCK      (olguyu pedagojik olarak sunar; öğrenme hedefine bağlar)
   │  referanslanır
   ▼
PAGE       (Block'ları öğrenme hedefi etrafında kompoze eder)
```

Bu mimarinin bağlayıcı sonuçları: (1) Bir olgu değiştiğinde değişiklik yalnızca **tek Fact Node'da** yapılır; onu referanslayan tüm Block'lar ve dolaylı olarak tüm Page'ler etkilenir (fan-out yönetimi §19.6). (2) Bir Block, bir olguyu Fact Node'a bağlamadan **sunamaz** (izlenebilirlik). (3) Bir Page, ne Fact Node'a ne de ham metne doğrudan sahip olabilir; yalnızca Block referanslar. Bu, "hangi öğrenci hangi olgunun hangi sürümünü gördü" sorusunun uçtan uca cevaplanabilmesini sağlar.

## 7. Concept Registry ve Single Source of Truth

### 7.1 Single Source of Truth (SSoT) İlkesi

Her bilgi parçasının **tek bir yetkili kaynağı** vardır ve o kaynak değiştiğinde bilgi her yerde değişir. Bu belge, kuralların SSoT'udur. Concept Registry, kavramların SSoT'udur. Kanonik atomik bilgiler, olguların SSoT'udur. SSoT ilkesinin pratik sonucu şudur: hiçbir bilgi iki bağımsız yerde tutulamaz. Bir bilgi iki yerde tutulursa, ikisi kaçınılmaz olarak zamanla çelişir; bu yüzden kopyalama değil referanslama zorunludur.

### 7.2 Concept Registry (Kavram Kütüğü)

Concept Registry, platformdaki tüm kavramların tek merkezî kütüğüdür. Her kavram burada **tam olarak bir kez** tanımlanır ve benzersiz bir kimlik alır. Bir Block bir kavramdan söz ettiğinde, o kavramın adını yeniden tanımlamaz; Registry'deki kanonik kavrama referans verir. Bu, aynı kavramın ("enlem", "paralel", "enlem çizgisi") farklı adlarla farklı yerlerde çoğalmasını (terminoloji sapmasını) engeller.

### 7.3 Bir Concept Kaydının Zorunlu Alanları

| Alan | Zorunlu? | Kural |
|------|----------|-------|
| Concept ID | ZORUNLU | Global benzersiz, değişmez |
| Kanonik Ad | ZORUNLU | Platformda o kavramın tek resmî adı |
| Eş Anlamlılar (aliases) | ÖNERİLİR | Arama için; kanonik adı geçersizleştirmez |
| Kısa Tanım | ZORUNLU | Maksimum 2 cümle |
| Alan (subject) | ZORUNLU | Matematik/Tarih/Coğrafya/Vatandaşlık/Türkçe |
| Grafik İlişkileri | ZORUNLU | En az 1 tiplenmiş kenar |
| Sahip (owner) | ZORUNLU | Bir kişi/rol (bkz. §18) |

### 7.4 Terminoloji Tutarlılığı Kuralı

Bir kavram Concept Registry'de kanonik bir adla tanımlandıktan sonra, tüm içerik o kanonik adı **ZORUNLU** olarak kullanır. Eş anlamlı kullanımı yalnızca ilk tanıtımda ("enlem, diğer adıyla paralel dairesi") ve yalnızca aliases listesinde kayıtlı terimlerle **OLABİLİR**. Kayıtlı olmayan yeni bir ad uydurmak **YASAKTIR**.

### 7.5 Concept Lifecycle (Kavram Yaşam Döngüsü) — v1.1 (Bulgu #4, ACCEPT)

**Karar.** Kavramların yıllar içinde değişmesi kaçınılmazdır: adı değişir, iki kavram aslında tek çıkar, bir kavram ikiye ayrılır, müfredattan kalkar. v1.0'da bu işlemler için resmî bir yaşam döngüsü yoktu; bu, ad hoc ve **referans kıran** düzenlemelere yol açar. 100.000+ blok ölçeğinde kavram sapması en yüksek bakım maliyetlerinden biridir. Bu yüzden altı kavram operasyonu resmîleştirilir. Her operasyon **ZORUNLU** olarak referans bütünlüğünü korur: hiçbir operasyon o kavrama bağlı Block/Fact Node referanslarını kıramaz.

| Operasyon | Tanım | Referans Bütünlüğü Kuralı | Yön |
|-----------|-------|----------------------------|-----|
| **Rename** | Kanonik adı değiştirmek | Concept ID **değişmez**; yalnızca kanonik ad değişir, eski ad otomatik olarak `alias` olur. Tüm referanslar ID üzerinden olduğu için kırılmaz. | Kimlik korunur |
| **Alias** | Eş anlamlı ad eklemek/kaldırmak | Alias eklemek kanonik adı geçersizleştirmez; arama ve ilk-tanıtım için kullanılır. Kanonik ad alias olamaz. | Kimlik korunur |
| **Merge** | İki kavramın tek kavram olduğu anlaşılınca birleştirmek | Kaybeden kavram `deprecated` işaretlenir ve kazanan kavrama `redirect` verilir; kaybedene bağlı tüm referanslar kazanan ID'ye taşınır. `contradicts` çakışması varsa önce Governance çözer. | İki → bir |
| **Split** | Tek kavramın aslında iki kavram olduğu anlaşılınca ayırmak | Orijinal kavram `deprecated` edilebilir veya dar anlamıyla korunur; her bağlı referans **elle** doğru yeni kavrama atanır (otomatik atama YASAKTIR, çünkü anlam ayrımı insan kararı gerektirir). | Bir → iki |
| **Deprecate** | Kavramı kullanımdan kaldırmak | Yeni içerikte kullanımı engellenir; mevcut referanslar için geçiş süresi ve mümkünse `redirect` tanımlanır. Silinmez (§19.3 ile tutarlı). | Emeklilik |
| **Redirect** | Bir kavramı başka bir kavrana yönlendirmek | Redirect zinciri **döngüsüz** olmalıdır ve en fazla **1 sıçrama** derinliğinde çözülmelidir (A→B→C zincirleri düzleştirilir: A→C). | Yönlendirme |

**Genel Concept Lifecycle kuralları.** (1) Concept ID **hiçbir** operasyonda değişmez; kimlik değişmezliği tüm referans bütünlüğünün temelidir. (2) Her operasyon Governance kaydına (kim, ne zaman, neden) yazılır. (3) Merge/Split gibi anlam değiştiren operasyonlar, etkilenen Block'ları otomatik olarak **revalidation** kuyruğuna (§19.5) alır. (4) Redirect döngüsü ve çözülemeyen redirect, validation'da FAIL üretir (bkz. yeni kural M-09, §15.3).

**İyi/Kötü örnek.** *Kötü:* "Enlem" kavramının adını "Paralel" yapmak için kavramı silip yeni kavram oluşturmak — tüm referanslar kırılır. *Doğru:* Rename operasyonu; ID sabit kalır, "Enlem" alias'a düşer, referanslar bozulmaz.

## 8. Block System

> **Bu belgenin en kritik bölümüdür.** Blok sistemi, platformun tüm içerik mimarisinin taşıyıcı kolonudur.

### 8.1 Temel Felsefe: Sayfa Değil, Blok

Geleneksel içerik sistemlerinde sayfa, sabit bir şablonun (template) doldurulmasıyla oluşur; başlık, paragraf, görsel, alıştırma hep aynı kalıba yerleştirilir. Bu yaklaşım kısa vadede hızlıdır ama uzun vadede felakettir: içerik yeniden kullanılamaz, aynı bilgi onlarca sayfada kopyalanır, bir olgu değiştiğinde yüzlerce sayfa elle güncellenmek zorunda kalır. Bu platform **bu modeli reddeder**.

Bu platformda **sayfalar sabit şablonlardan oluşmaz**. Sayfalar; **bağımsız, yeniden kullanılabilir ve versiyonlanabilir Block'lardan** kompoze edilir. Block, içeriğin gerçek atomudur: kendi kimliği, tipi, sürümü ve sahibi olan, bir sayfaya ait olmayan, başka birçok sayfada yeniden kullanılabilen özerk bir birimdir. Bir Page yalnızca hangi Block'ların hangi sırayla görüneceğini söyleyen bir **kompozisyon reçetesidir**.

### 8.2 Bir Block'un Değişmez Nitelikleri

Her Block **ZORUNLU** olarak aşağıdaki dört niteliği taşır. Bunlardan biri eksik olan bir yapı Block değildir ve sisteme giremez.

| Nitelik | Açıklama | Neden zorunlu |
|---------|----------|---------------|
| **Bağımsızlık (Independence)** | Block, hiçbir sayfaya veya başka bir Block'a bağımlı olmadan tek başına anlamlıdır. | Yeniden kullanımın önkoşulu. |
| **Kimlik (Identity)** | Global benzersiz, değişmez bir Block ID'si vardır. | Referanslamanın ve lineage'ın önkoşulu. |
| **Sürümlenebilirlik (Versionability)** | Her değişiklik yeni bir sürüm üretir; geçmiş korunur. | İzlenebilirlik ve geri alınabilirlik. |
| **Sahiplik (Ownership)** | Her Block'un tanımlı bir sahibi (kişi/rol) vardır. | Bakım sorumluluğu. |

### 8.3 Blok Tipleri (Kategoriler)

Block'lar pedagojik işlevlerine göre tiplenir. Tip, Block'un ne yaptığını belirler ve her tipin kendine özgü validation kuralları vardır (detaylı liste `Block_Types.md`'de tutulur; aşağıdaki liste normatif kategorilerdir). Bir Block **tam olarak bir** tipe sahip **olmalıdır**.

| Blok Tipi | İşlevi | Örnek |
|-----------|--------|-------|
| `concept` | Bir kavramı tanıtır/tanımlar | "Enlem nedir?" |
| `explanation` | Bir olguyu/süreci açıklar | "Kesirler neden sadeleştirilir?" |
| `example` | Somut örnek verir | "3/6 kesrinin sadeleştirilmesi" |
| `procedure` | Adım adım işlem/yöntem | "İki kesir nasıl toplanır" |
| `formula` | Formül/kural ifade eder | "Üçgen alanı = (taban × yükseklik) / 2" |
| `definition` | Resmî tanım | "Paralelkenar: karşılıklı kenarları paralel dörtgen" |
| `comparison` | İki+ şeyi karşılaştırır | "Enlem ile boylam farkı" |
| `timeline` | Kronolojik dizi (özellikle Tarih) | "Kurtuluş Savaşı cepheleri" |
| `map_reference` | Coğrafi/mekânsal referans | "İklim kuşakları haritası" |
| `rule` | Kural/dilbilgisi kuralı (özellikle Türkçe/Vatandaşlık) | "Büyük ünlü uyumu" |
| `assessment` | Ölçme/soru bloğu | Quiz sorusu |
| `summary` | Özet/pekiştirme | Bölüm özeti |

### 8.4 Bir Block'un Zorunlu ve Opsiyonel Alanları

| Alan | Durum | Kural |
|------|-------|-------|
| Block ID | ZORUNLU | Global benzersiz, değişmez |
| Tip | ZORUNLU | §8.3 listesinden tam olarak biri |
| Sürüm | ZORUNLU | Semantik sürüm (bkz. §9) |
| Sahip | ZORUNLU | Kişi/rol |
| Bağlı Learning Objective(ler) | ZORUNLU | En az 1 |
| Bağlı Concept(ler) | ZORUNLU | En az 1 |
| Kanonik Kaynak Referansı | ZORUNLU | Olgu içeren her Block için |
| Alan (subject) | ZORUNLU | Tek bir alan |
| Durum (status) | ZORUNLU | draft/review/published/deprecated |
| Grafik İlişkileri | ZORUNLU | En az 1 tiplenmiş kenar |
| Eş anlamlı etiketler | OPSİYONEL | Arama için |
| Zorluk seviyesi | OPSİYONEL | Öneri sistemi için |
| Tahmini süre | OPSİYONEL | Öğrenme yolu planlaması için |

### 8.5 Blok Sınırları (Ne Yapamaz)

Bir Block **YAPMAMALIDIR:** başka bir Block'u içine gömmek (nesting yerine referans kullanılır), belirli bir sayfaya sabitlenmek, birden fazla bağımsız öğrenme hedefini tek pakette karıştırmak, veya kanonik kaynağı olmayan bir olgu iddia etmek. Bir Block birden fazla hedefe hizmet ediyorsa, **bölünmelidir**.

### 8.6 İyi ve Kötü Blok Örnekleri

| Kötü Block | Neden kötü | İyi Block |
|------------|------------|-----------|
| Bir "Kesirler" bloğu ki tanım + örnek + işlem + quiz'i tek pakette tutuyor | Yeniden kullanılamaz, tek hedefe bağlanamaz | Dört ayrı Block: `definition`, `example`, `procedure`, `assessment` |
| Sayfaya özel yazılmış, ID'siz "giriş paragrafı" | Kimliksiz, yeniden kullanılamaz, versiyonlanamaz | ID'li, `explanation` tipli, bağımsız Block |
| İçine başka bloğu kopyalayan Block | SSoT ihlali, lineage kırılır | Diğer bloğa `relatedTo`/`requires` referansı veren Block |

## 9. Block Lineage, Reusability ve Versiyonlama

### 9.1 Block Reusability (Yeniden Kullanılabilirlik)

Bir Block'un temel değeri, **birden çok bağlamda yeniden kullanılabilmesidir**. Aynı `formula` bloğu ("Üçgen alanı") hem bir konu anlatım sayfasında, hem bir tekrar sayfasında, hem de bir sınav hazırlık sayfasında yer alabilir; her yerde aynı kanonik içeriği taşır. Yeniden kullanım kuralı şudur: bir Block birden çok Page tarafından **referansla** kullanılabilir, ama asla **kopyalanamaz**. Bir Block güncellendiğinde, ona referans veren tüm Page'ler (sürüm politikasına göre) güncel içeriği alır.

**Yeniden kullanım eşiği (ölçülebilir):** Bir olgu iki veya daha fazla Page'de görünecekse, o olgu **ZORUNLU** olarak tek bir Block'ta tanımlanır ve referanslanır. Aynı olgunun iki ayrı Block'ta bağımsızca yazılması bir anti-pattern'dir.

### 9.2 Block Lineage (Blok Soyağacı)

Her Block'un kökeni ve türeme geçmişi **izlenebilir** olmalıdır. Lineage, bir Block'un hangi Block'tan türetildiğini (`parent`), hangi sürümlerden geçtiğini ve hangi Block'ların ondan türediğini kaydeder. Lineage'ın amacı, bir olgu yanlışlandığında veya bir kaynak değiştiğinde etkilenen tüm türevlerin **hızla bulunabilmesidir**. Lineage'sız bir sistemde bir hatanın nereye yayıldığı bilinemez; bu yüzden lineage zorunludur.

| Lineage Alanı | Anlamı |
|---------------|--------|
| `parent` | Bu Block hangi Block'tan türetildi (varsa) |
| `version history` | Bu Block'un tüm sürümlerinin zinciri |
| `derivatives` | Bu Block'tan türeyen Block'lar |
| `canonical source` | Dayandığı kanonik olgu |

### 9.3 Versiyonlama Kuralları (Semantik)

Her Block sürümü üç parçalı bir semantik sürüm taşır: **MAJOR.MINOR.PATCH**. Sürüm artışının hangi değişiklikte yapılacağı aşağıdaki karar tablosuyla **objektif** olarak belirlenir.

| Değişiklik Türü | Artırılan Parça | Örnek |
|-----------------|-----------------|-------|
| Olgunun/anlamın değişmesi, geriye dönük uyumu bozan değişiklik | MAJOR | Bir tarihin düzeltilmesi, formülün değişmesi |
| Anlamı koruyan ekleme/iyileştirme | MINOR | Yeni bir örnek eklemek, açıklamayı genişletmek |
| Yazım/biçim düzeltmesi, anlamı değiştirmeyen düzeltme | PATCH | Yazım hatası, noktalama |

**Sürüm bütünlüğü:** MAJOR sürüm değişimi, o Block'a referans veren tüm Page'lerin **gözden geçirme** statüsüne alınmasını tetikler. Yayınlanmış (published) bir sürümün içeriği **asla** yerinde değiştirilemez; her değişiklik yeni bir sürüm üretir ve eski sürüm arşivde korunur (bkz. §19).

### 9.4 Version Pinning (Sürüm Sabitleme) — v1.1 (Bulgu #1, ACCEPT)

**Karar.** v1.0, sürümleri değişmez (immutable) yapıyor ancak bir referansın (Page→Block, Block→Fact Node, Block→Concept) **hangi** sürümü gördüğünü tanımlamıyordu. Bu boşluk ölçekte kritiktir: eğer referanslar sessizce "en son sürümü" izlerse, bir MAJOR değişiklik (ör. bir tarih düzeltmesi) öğrencinin ortasında olduğu içeriğin anlamını habersiz değiştirir. Bu yüzden her referans **açık bir çözümleme moduna** sahip olmalıdır.

| Mod | Anlamı | Varsayılan / Kural |
|-----|--------|--------------------|
| **PINNED (sabit)** | Referans, hedefin **tam bir published sürümüne** kilitlenir. | **Varsayılan mod.** Fact Node ve `formula`/`definition` Block'larına yapılan referanslar **ZORUNLU** olarak PINNED'dir (doğruluk kararlılığı). |
| **TRACKING (izleyen)** | Referans, hedefin "en son published" sürümünü izler. | Yalnızca **aynı MAJOR** içinde ve yalnızca olgu-taşımayan Block'lar (ör. `summary`) için **OLABİLİR**. MAJOR sınırını izleyerek geçemez. |

**Bağlayıcı kurallar.** (1) PINNED referans, hedefin yeni sürümünü **otomatik almaz**; ancak "potansiyel bayat (stale)" olarak işaretlenir ve §9.5'teki kuyruğa girer. (2) TRACKING referans, hedefte MAJOR artışı olduğunda **otomatik takibi durdurur** ve PINNED gibi kuyruğa alınır (çünkü MAJOR, anlamı değiştirir). (3) Bir olgu (Fact Node) hiçbir koşulda TRACKING referans ile taşınamaz.

> **Over-engineering kontrolü:** Version Pinning yeni bir varlık eklemez; yalnızca zaten var olan referanslara iki-değerli bir çözümleme kuralı verir. Maliyeti düşük, değeri (sessiz anlam kaymasının önlenmesi) yüksektir → ACCEPT.

### 9.5 Stale Dependency Queue (Bayat Bağımlılık Kuyruğu) — v1.1 (Bulgu #1, ACCEPT)

**Karar.** Version Pinning "eski sürüme kilitli" referanslar üretir; bu referansların ne zaman güncelleneceğini yönetecek bir **operasyonel mekanizma** gerekir. Stale Dependency Queue, hedefinin daha yeni bir published sürümü bulunan tüm PINNED referansların Governance-sahipli iş kuyruğudur. Bu, v1.0'daki belirsiz "türevler gözden geçir statüsüne alınır" ifadesinin somut, denetlenebilir karşılığıdır.

**Kuyruk kaydının içeriği.** Her kuyruk girişi şunları taşır: referans kaynağı, hedef, sabitlenen sürüm, en son sürüm, değişim büyüklüğü (MAJOR/MINOR/PATCH) ve sorumlu owner.

**Çözümleme politikası (değişim büyüklüğüne göre — karar tablosu).**

| Değişim Büyüklüğü | Politika | Yaptırım |
|------------------|----------|----------|
| **MAJOR** (anlam/doğruluk değişti) | **Zorunlu inceleme.** Bağımlı, eski (yanlış olabilecek) doğruluğu sessizce sürdüremez. | Owner tanımlı SLA içinde incelemeli; incelenene kadar bağımlı içerik "doğrulanmamış" işaretiyle sunulur. |
| **MINOR** (anlam korundu, iyileştirme) | **Önerilen adopsiyon.** İnceleme önerilir. | SLA dışı; işaretlenir. |
| **PATCH** (biçim/yazım) | **Otomatik adopte edilebilir.** | Onay gerektirmez; log tutulur. |

**Bağlayıcı kurallar.** (1) Bir Fact Node MAJOR değişimi (doğruluk düzeltmesi) tüm bağımlılarını **zorunlu inceleme**ye eskalasyon eder; bu, yanlış bilginin canlı kalmasını (AP-28, Zombi İçerik) yapısal olarak engeller. (2) Kuyruk boşaltılmadan ilgili içerik "güncel/güvenilir" rozetini alamaz. (3) SLA değerleri Governance Board tarafından belirlenir ve bu belgede sabit sayı olarak dondurulmaz (çünkü operasyonel kapasiteyle değişir; §21.1 uygulama-ayrımı ilkesi).

## 10. Page Composition

### 10.1 Kompozisyon Mantığı

Bir Page, kendi başına içerik üretmeyen bir **kompozisyon reçetesidir**. Page, bir Learning Objective kümesini seçer, o hedeflere hizmet eden Block'ları belirli bir **pedagojik sırayla** dizer ve öğrenciye sunar. Page'in tek üretimi bu **sıralama ve seçim kararıdır**; içindeki bilginin hiçbiri Page'e ait değildir. Aynı Block farklı Page'lerde farklı sıralarda görünebilir; bu, kompozisyonun gücüdür.

### 10.2 Neden Her Alan Aynı Block Yapısını Kullanmaz

Matematik, Tarih, Coğrafya, Vatandaşlık ve Türkçe **aynı Block kompozisyonunu kullanmaz** çünkü her alanın bilgi doğası ve öğrenme mantığı farklıdır. Bir alanın bilgisi "işlem" ağırlıklıyken, diğerininki "kronoloji", bir başkasınınki "mekânsal ilişki" ağırlıklıdır. Kompozisyon, alanın bilgi doğasına uymak zorundadır; tek tip bir şablon dayatmak, bir alanın öğrenme mantığını çarpıtır. Aşağıdaki tablo, her alanın **baskın** Block tiplerini ve tipik kompozisyon iskeletini gösterir.

| Alan | Bilgi Doğası | Baskın Block Tipleri | Tipik Kompozisyon Sırası |
|------|--------------|----------------------|--------------------------|
| **Matematik** | Kavram → kural → işlem → uygulama | `definition`, `formula`, `procedure`, `example`, `assessment` | Tanım → Formül → İşlem adımları → Örnek → Alıştırma |
| **Tarih** | Kronoloji, neden-sonuç | `timeline`, `explanation`, `concept`, `comparison`, `assessment` | Bağlam → Kronoloji → Neden-sonuç → Değerlendirme |
| **Coğrafya** | Mekânsal ilişki, sistem | `concept`, `map_reference`, `comparison`, `explanation`, `assessment` | Kavram → Harita/mekân → Karşılaştırma → Sistem açıklaması |
| **Vatandaşlık** | Kural, ilke, kurum | `definition`, `rule`, `explanation`, `example`, `assessment` | Tanım → İlke/kural → Kurumsal örnek → Uygulama |
| **Türkçe** | Kural + istisna + uygulama | `rule`, `definition`, `example`, `comparison`, `assessment` | Kural → İstisna → Örnek → Karşıt örnek → Alıştırma |

### 10.3 Kompozisyon Zorunlulukları

Her Page **ZORUNLU** olarak: en az bir Learning Objective'e bağlanır, yalnızca yayınlanmış (published) veya onaylı Block'lara referans verir, ve `contradicts` ilişkisiyle bağlı iki Block'u aynı anda içermez. Bir Page **YAPMAMALIDIR:** kendi içinde ID'siz metin/bilgi barındırmak, aynı Block'u anlamsızca tekrarlamak, veya bir alanın baskın kompozisyon mantığını gerekçesiz ihlal etmek.

### 10.4 İyi ve Kötü Kompozisyon Örnekleri

| Kötü Page | Neden kötü | İyi Page |
|-----------|------------|----------|
| Matematik sayfası: 5 paragraf düz anlatım, tek blok, işlem adımı yok | Alanın işlem doğasına aykırı, yeniden kullanılamaz | Tanım + Formül + Procedure + Example + Assessment blokları sırayla |
| Tarih sayfası: kronoloji yok, sadece isim listesi | Alanın kronoloji doğasını yok sayıyor | Timeline bloğu + neden-sonuç explanation + comparison |
| Page içine gömülü açıklama paragrafı (ID'siz) | SSoT ve Block bağımsızlığı ihlali | Açıklama ayrı Block'a taşınır, referans verilir |

## 11. Pedagojik İlkeler: Knowledge Density ve Cognitive Load

### 11.1 Temel Pedagojik Aksiyom

Bu platform **bilgi depolamaz; öğrenmeyi hızlandırır**. Bu aksiyom her içerik kararının üzerinde durduğu zemindir. Bir Block'un yayınlanabilmesi için "doğru olması" yeterli değildir; aynı zamanda **öğrenmeye ölçülebilir katkı sağlaması** gerekir. Değer katmayan her cümle, öğrencinin bilişsel bütçesini tüketen bir maliyettir. Bu yüzden dolgu içerik (filler) **YASAKTIR** ve bu belge dolguyu ölçülebilir kurallarla tanımlar.

### 11.2 Knowledge Density (Bilgi Yoğunluğu) İlkesi

Knowledge Density, bir metindeki **değer katan cümlelerin** toplam cümlelere oranıdır. Bir cümle, en az bir Learning Objective'e katkı sağlıyorsa "değer katar"; hiçbir hedefe katkı sağlamayan, yalnızca geçiş/süsleme/tekrar olan cümle "dolgudur". Amaç, yoğunluğu **yüksek**, bilişsel yükü **düşük** tutmaktır — bu ikisi çelişmez, çünkü dolgunun kaldırılması hem yoğunluğu artırır hem yükü azaltır.

| Ölçüt | Kural (Ölçülebilir) |
|-------|---------------------|
| Bilgi yoğunluğu oranı | Bir Block'ta değer katan cümle oranı **≥ %80** olmalıdır. |
| Dolgu cümle sayısı | Bir Block'ta hedefe katkısız cümle sayısı **≤ 1** olmalıdır. |
| Giriş cümlesi | "Bu bölümde X'i öğreneceğiz" türü meta-cümleler **YASAKTIR**. |
| Tekrar | Aynı olgunun aynı Block içinde ikinci kez ifadesi **YASAKTIR**. |

### 11.3 Cognitive Load (Bilişsel Yük) İlkesi

Cognitive Load, öğrencinin bir içeriği işlerken zihninde **aynı anda** tutması gereken yeni unsurların sayısıdır. Çalışan bellek sınırlıdır; bu yüzden bir Block aynı anda çok sayıda yeni kavram tanıttığında öğrenme çöker. Bilişsel yük, **yeni kavramları sıralayarak** (bir seferde bir tane) ve önkoşulları (`requires`) doğru dizerek yönetilir.

| Ölçüt | Kural (Ölçülebilir) |
|-------|---------------------|
| Yeni kavram sayısı | Tek bir Block **en fazla 1 yeni Concept** tanıtabilir. |
| Eşzamanlı bilinmeyen | Bir cümlede tanımsız/önkoşulsuz terim sayısı **0** olmalıdır (her terim ya bilinir ya `requires` ile getirilmiştir). |
| Paragraf uzunluğu | Her paragraf **maksimum 5 cümle**. |
| Cümle uzunluğu | Her cümle **maksimum 25 kelime** (ÖNERİLİR); 35 kelimeyi **aşamaz** (ZORUNLU). |
| Adım sayısı | Bir `procedure` bloğunda **maksimum 7 adım**; daha fazlası bölünür. |
| İç içe koşul | Bir açıklamada **maksimum 2** iç içe koşul/istisna. |

### 11.4 "Her Cümle Değer Katmalı" Kuralı (Karar Tablosu)

Bir cümlenin tutulup tutulmayacağına aşağıdaki testle karar verilir.

| Soru | Evet ise | Hayır ise |
|------|----------|-----------|
| Bu cümle bir Learning Objective'e katkı sağlıyor mu? | Tut | Sil (dolgu) |
| Cümle silinince öğrenme değeri kayboluyor mu? | Tut | Sil (gereksiz) |
| Cümle yeni ve doğrulanabilir bilgi taşıyor mu? | Tut | Süsleme ise sil |
| Aynı bilgi zaten söylendi mi? | Sil (tekrar) | Tut |

### 11.5 İyi ve Kötü Yoğunluk Örnekleri

| Kötü (düşük yoğunluk) | İyi (yüksek yoğunluk) |
|------------------------|------------------------|
| "Şimdi çok önemli ve ilginç bir konuya geçiyoruz. Kesirler hayatımızın her yerindedir. Bu konuyu iyi öğrenmelisiniz. Kesir, bir bütünün parçasını gösterir." | "Kesir, bir bütünün eşit parçalarından kaçının alındığını gösterir." |
| "Tarih boyunca birçok önemli olay yaşanmıştır ve bunlardan biri de İstanbul'un fethidir ki bu gerçekten çok önemlidir." | "İstanbul 1453'te fethedildi; bu olay Doğu Roma İmparatorluğu'nu sona erdirdi." |

## 12. Yapısal Gereksinimler

### 12.1 Zorunlu Alanlar (Tüm İçerik Birimleri İçin)

Aşağıdaki alanlar her içerik birimi (Block) için **ZORUNLUDUR**. Herhangi biri eksikse birim validation'dan geçemez ve "draft" statüsünden çıkamaz.

| Alan | Açıklama | Denetim |
|------|----------|---------|
| Kimlik (ID) | Global benzersiz, değişmez | Otomatik |
| Tip | §8.3'ten tam olarak biri | Otomatik |
| Sürüm | Semantik sürüm (MAJOR.MINOR.PATCH) | Otomatik |
| Sahip | Kişi/rol | Otomatik |
| Durum | draft/review/published/deprecated | Otomatik |
| Alan (subject) | Tek alan | Otomatik |
| Bağlı Learning Objective | En az 1 | Otomatik |
| Bağlı Concept | En az 1 | Otomatik |
| Kanonik kaynak | Olgu içeren her birimde | Yarı otomatik |
| Grafik ilişkisi | En az 1 tiplenmiş kenar | Otomatik |

### 12.2 Opsiyonel Alanlar

Aşağıdaki alanlar **OPSİYONELDİR**; içeriğin niteliğine göre eklenir. Opsiyonel bir alan eklendiğinde, o alanın kendi kuralına uyması **ZORUNLU** hâle gelir (ör. zorluk seviyesi eklenmişse tanımlı ölçekten olmalıdır).

| Alan | Ne zaman eklenir | Kuralı |
|------|------------------|--------|
| Eş anlamlı etiketler | Arama görünürlüğü için | Concept Registry aliases ile tutarlı |
| Zorluk seviyesi | Öğrenme yolu için | Tanımlı ölçek (ör. 1–5) |
| Tahmini süre | Planlama için | Dakika cinsinden pozitif tamsayı |
| Medya referansı | Görsel/harita gerekiyorsa | Kanonik medya kütüğünden |
| Erişilebilirlik notu | Görsel/işitsel içerikte | Alternatif metin zorunlu |

### 12.3 Alan Bütünlüğü Kuralları

Zorunlu bir alanın değeri **boş, "TODO", "TBD" veya yer tutucu** olamaz. Bir alan doldurulmuşsa, doğru olduğu kanonik kaynakla desteklenmelidir. İki alan birbiriyle çelişemez (ör. `subject: Matematik` iken `type: timeline` — Tarih'e özgü — bir tutarsızlık işaretidir ve review'a düşer).

## 13. Meta Veri Şeması

> Bu bölüm meta verinin **anlamsal sözleşmesini** tanımlar; teknik format (JSON/veritabanı) kapsam dışıdır (bkz. §1.4).

### 13.1 Meta Veri Katmanları

Meta veri üç katmanda organize edilir: **Kimlik meta verisi** (birimi benzersiz tanımlar), **Pedagojik meta veri** (öğrenme değerini tanımlar), ve **Yönetişim meta verisi** (yaşam döngüsünü ve sahipliği tanımlar). Her katmanın alanları ayrı tutulur ve karıştırılmaz.

| Katman | İçerdiği Alanlar | Amacı |
|--------|------------------|-------|
| Kimlik | ID, tip, sürüm, alan | Benzersiz tanımlama ve referanslama |
| Pedagojik | Learning Objective(ler), Concept(ler), zorluk, önkoşullar, kanonik kaynak | Öğrenme değerini ve grafiği kurma |
| Yönetişim | Sahip, durum, oluşturma/güncelleme kaydı, review durumu, deprecation | Yaşam döngüsü yönetimi |

### 13.2 Meta Veri Zorunlulukları

Her meta veri alanı **tek bir anlama** sahip olmalıdır (çok amaçlı alan yasaktır). Bir alanın değeri, o alanın tanımlı değer kümesinden gelmelidir (serbest metin yalnızca açıkça izin verilen alanlarda). Yönetişim meta verisi **değiştirilemez geçmiş** (append-only) olarak tutulmalıdır: bir durum değişikliği eski kaydı silmez, yeni bir kayıt ekler.

### 13.3 Meta Veri Tutarlılık Karar Tablosu

| Çakışma | Karar |
|---------|-------|
| Zorunlu alan boş | Reddet |
| Alan değeri tanımlı kümenin dışında | Reddet |
| İki alan çelişiyor (subject vs type) | Review'a al |
| Kanonik kaynak referansı kırık | Reddet |
| Sahip alanı tanımsız bir role işaret ediyor | Reddet |

## 14. AI Guardrails ve AI Output Contract

### 14.1 Temel İlke: AI Bir Dönüştürücüdür, Kaynak Değildir

Yapay zekâ, bu platformda bir **bilgi kaynağı değil, bir dönüştürücüdür (transformer)**. AI'ın tek görevi, **verilen doğrulanmış bilgiyi** istenen forma (açıklama, örnek, özet, soru) dönüştürmektir. AI **asla** yeni olgu, tarih, formül, isim, kaynak veya iddia üretemez. Bu ilke mutlak ve istisnasızdır: eğer bir bilgi AI'a girdi olarak verilmediyse, AI o bilgiyi çıktıda kullanamaz.

### 14.2 Mutlak Guardrail'ler (Kesin Yasaklar)

Aşağıdaki guardrail'lerin herhangi birinin ihlali, çıktının **otomatik reddine** yol açar. İstisna yoktur.

| # | Guardrail | Anlamı |
|---|-----------|--------|
| G1 | **Olgu uyduramaz** | Girdide olmayan hiçbir olgu üretilemez. |
| G2 | **Kaynak değiştiremez** | Verilen kanonik kaynak dışında kaynak atfedemez/değiştiremez. |
| G3 | **Tarih değiştiremez** | Girdideki tarihler birebir korunur; yeni tarih üretilemez. |
| G4 | **Formül değiştiremez** | Girdideki formüller birebir korunur; değiştirilemez/"iyileştirilemez". |
| G5 | **İsim değiştiremez** | Kişi/yer/kurum adları birebir korunur. |
| G6 | **Sayısal değer değiştiremez** | Ölçüler, oranlar, miktarlar birebir korunur. |
| G7 | **Kanonik ifadeyi bozamaz** | Kanonik bilgi yeniden yazılırken anlamı değiştirilemez. |
| G8 | **Belirsizliği gizleyemez** | Girdi eksikse "uydurup tamamlamak" yerine eksikliği işaretlemelidir. |
| G9 | **Terminoloji uyduramaz** | Concept Registry dışında kanonik terim üretemez. |
| G10 | **Kapsam dışına çıkamaz** | İstenen Block tipinin sorumluluğu dışına çıkamaz. |

### 14.3 AI Output Contract (Çıktı Sözleşmesi)

AI'ın ürettiği her çıktı aşağıdaki **sözleşmeye** uymak zorundadır. Sözleşme, çıktının kabul edilmeden önce karşılaması gereken denetlenebilir koşullar kümesidir.

| Sözleşme Maddesi | Koşul (Ölçülebilir) |
|------------------|---------------------|
| Kaynak izlenebilirliği | Çıktıdaki her olgu, girdideki bir kanonik kaynağa geri izlenebilmelidir. |
| Sıfır halüsinasyon | Girdide olmayan hiçbir olgu çıktıda bulunmamalıdır. |
| Tip uyumu | Çıktı, istenen Block tipinin kurallarına uymalıdır. |
| Yoğunluk uyumu | Çıktı §11.2 yoğunluk eşiklerini karşılamalıdır. |
| Yük uyumu | Çıktı §11.3 bilişsel yük eşiklerini karşılamalıdır. |
| Belirsizlik bildirimi | Girdi yetersizse, çıktı bunu açıkça `INSUFFICIENT_INPUT` olarak işaretlemelidir. |
| Terminoloji uyumu | Tüm kavramlar Concept Registry kanonik adlarını kullanmalıdır. |

### 14.4 AI Girdi Sözleşmesi (Input Contract)

AI'a içerik ürettirmeden önce **ZORUNLU** olarak şu girdiler sağlanır: hedeflenen Learning Objective(ler), ilgili Concept(ler) ve kanonik tanımları, kanonik kaynak/olgular, istenen Block tipi, ve alan (subject). Bu girdiler eksikse AI **içerik üretmeyi reddetmeli** ve eksik girdiyi bildirmelidir. "Elindekiyle idare et" davranışı **YASAKTIR** çünkü bu, halüsinasyonun birincil nedenidir.

### 14.5 AI Davranış Karar Tablosu

| Durum | Doğru AI Davranışı | Yanlış AI Davranışı (Yasak) |
|-------|--------------------|------------------------------|
| Girdide tarih yok, çıktı tarih istiyor | `INSUFFICIENT_INPUT` bildir | Makul bir tarih uydur |
| İki kanonik kaynak çelişiyor | Çelişkiyi işaretle, üretme | Birini seçip diğerini yok say |
| Kavram Registry'de yok | Üretmeyi durdur, kaydı iste | Yeni terim uydur |
| Formül karmaşık görünüyor | Birebir koru | "Sadeleştirip" değiştir |
| Girdi çok kısa | Eksik olduğunu bildir | Dolguyla uzat |

### 14.6 İyi ve Kötü AI Çıktısı Örnekleri

| Kötü AI Çıktısı | Neden yasak | İyi AI Çıktısı |
|-----------------|-------------|----------------|
| "İstanbul muhtemelen 1453 civarında, belki Mayıs ayında fethedildi." | Belirsizlik uydurma, girdide kesin tarih vardı | "İstanbul 29 Mayıs 1453'te fethedildi." (girdiye birebir sadık) |
| "Üçgen alanı yaklaşık taban çarpı yükseklik kadardır." | Formülü bozdu (÷2 düştü) | "Üçgenin alanı, (taban × yükseklik) / 2 formülüyle hesaplanır." |
| Girdi yokken üretilen "tahmini" açıklama | Halüsinasyon | "INSUFFICIENT_INPUT: Kanonik kaynak sağlanmadı." |

### 14.7 AI Authoring Pipeline (Knowledge-Graph Grounded) — v1.1 (Bulgu #6, PARTIAL ACCEPT)

**Karar.** Mevcut AI Contract (§14.1–14.6) *ne* üretilebileceğini doğru tanımlar, ancak girdinin **nasıl** hazırlandığını tanımlamaz. "Girdiyi birisi sağlar" varsayımı, ölçekte en büyük halüsinasyon kaynağıdır: yanlış/eksik grounding. Fact Node grafiği artık birinci sınıf olduğundan (§4.5), grounding'in doğal ve zorunlu kaynağı **Knowledge Graph**'tır. Bu yüzden AI üretimi, sözleşme düzeyinde tanımlı **retrieval-grounded (RAG)** bir pipeline'a bağlanır.

**Reddedilen kısım (REJECT).** Red Team'in "yeni bir üretim pipeline'ı **tasarla**" önerisi, vektör indeksleri, model seçimi, chunking gibi **uygulama** detaylarını ima eder; bunlar §1.4 gereği bu belgenin **kapsamı dışıdır**. Bu belge yalnızca pipeline'ın **sözleşmesini ve zorunlu aşamalarını** normatif kılar, teknik gerçeklemesini değil.

**Zorunlu üretim aşamaları (contract-level).**

| # | Aşama | Zorunlu Kural |
|---|-------|---------------|
| 1 | **Grounding Set toplama** | AI'a girdi, **yalnızca** Knowledge Graph'tan çekilen doğrulanmış birimlerden oluşur: hedef Learning Objective(ler), ilgili Concept kanonik tanımları, ilgili **Fact Node**'lar ve ilişkili Block'lar. Grounding Set dışı bilgi kullanımı YASAKTIR. |
| 2 | **Duplicate kontrolü** | Üretimden önce §17.6 Duplicate Prevention Check çalışır; yakın-kopya varsa yeni üretim yerine mevcut birime referans verilir. |
| 3 | **Kısıtlı üretim** | AI, çıktıyı **yalnızca** Grounding Set'i dönüştürerek üretir (§14.1). Grounding Set'te olmayan hiçbir olgu çıktıda olamaz. |
| 4 | **Traceability zorunluluğu** | Çıktıdaki her olgu, Grounding Set'teki belirli bir **Fact Node'a** geri eşlenebilmelidir (eşlenemeyen olgu = halüsinasyon = otomatik ret). |
| 5 | **Sözleşme + Validation** | Çıktı, AI Output Contract (§14.3) ve üç katmanlı Validation'dan (§15) geçer. |
| 6 | **İnsan incelemesi** | §17.5 gereği bağımsız insan reviewer, traceability'yi teyit etmeden içerik yayınlanamaz. |

**Bağlayıcı ilke:** Grounding Set boşsa veya hedefi karşılamıyorsa, pipeline `INSUFFICIENT_INPUT` üretir ve durur (§14.4 ile tutarlı). "Grafikte yoksa üret" davranışı YASAKTIR; eksik olgu önce Fact Node olarak (insan onayıyla) kütüğe girmelidir. Böylece AI, grafiği **zenginleştiremez**, yalnızca grafikteki doğruyu **sunar**.

## 15. Validation Rules

### 15.1 Doğrulama Katmanları

Her içerik birimi yayınlanmadan önce **üç katmanlı** doğrulamadan geçer: **Yapısal doğrulama** (zorunlu alanlar, tipler, kimlik), **Anlamsal doğrulama** (grafik bütünlüğü, kanoniklik, terminoloji), ve **Pedagojik doğrulama** (yoğunluk, bilişsel yük, hedef bağı). Bir katmandan geçemeyen birim bir sonraki katmana ilerleyemez. Detaylı kural listesi `Validation_Rules.md`'de tutulur; aşağıdakiler normatif çekirdek kurallardır.

### 15.2 Yapısal Doğrulama Kuralları

| Kod | Kural | İhlalde |
|-----|-------|---------|
| S-01 | Tüm zorunlu alanlar dolu olmalıdır | Reddet |
| S-02 | Tip §8.3 listesinden olmalıdır | Reddet |
| S-03 | Sürüm semantik formatta olmalıdır | Reddet |
| S-04 | ID global benzersiz olmalıdır | Reddet |
| S-05 | Durum tanımlı değerlerden olmalıdır | Reddet |

### 15.3 Anlamsal Doğrulama Kuralları

| Kod | Kural | İhlalde |
|-----|-------|---------|
| M-01 | `requires` grafiği çevrimsiz (acyclic) olmalıdır | Reddet |
| M-02 | Her Block en az 1 tiplenmiş kenara sahip olmalıdır | Reddet |
| M-03 | `contradicts` bloklar aynı Page'de olamaz | Reddet |
| M-04 | Tüm kavramlar Concept Registry'de kayıtlı olmalıdır | Reddet |
| M-05 | Kanonik kaynak referansı geçerli olmalıdır | Reddet |
| M-06 | Aynı olgunun ikinci bağımsız kopyası olmamalıdır (olgular Fact Node'a referanslanır, §4.5) | Reddet |
| M-07 | Fact Node ve `formula`/`definition` referansları PINNED olmalıdır (§9.4) | Reddet |
| M-08 | Yalnızca ratifiye edilmiş Core/Extended kenar tipleri kullanılabilir; Reserved/uydurma kenar yasaktır (§3.3) | Reddet |
| M-09 | Redirect zinciri döngüsüz ve tek sıçramada çözülebilir olmalıdır (§7.5) | Reddet |
| M-10 | Yeni birim, Duplicate Prevention Check'ten (§17.6) geçmiş olmalıdır | Reddet |

### 15.4 Pedagojik Doğrulama Kuralları

| Kod | Kural | İhlalde |
|-----|-------|---------|
| P-01 | En az 1 Learning Objective bağlı olmalıdır | Reddet |
| P-02 | Bilgi yoğunluğu ≥ %80 olmalıdır | İşaretle/Reddet |
| P-03 | Tek Block en fazla 1 yeni Concept tanıtır | İşaretle |
| P-04 | Paragraf ≤ 5 cümle, cümle ≤ 35 kelime | İşaretle |
| P-05 | `procedure` ≤ 7 adım | İşaretle |
| P-06 | Yasak fiil (bilir/anlar/öğrenir) içeren LO reddedilir | Reddet |

### 15.5 Doğrulama Sonuç Durumları

Doğrulama üç sonuç üretir: **PASS** (tüm kurallar geçti, yayınlanabilir), **WARN** (ÖNERİLİR ihlalleri var, gerekçeyle geçebilir), **FAIL** (ZORUNLU ihlali var, yayınlanamaz). Bir birim FAIL aldığında, hangi kural kodlarını ihlal ettiği **açıkça** raporlanmalıdır; "geçersiz" gibi belirsiz bir sonuç yasaktır.

## 16. Acceptance Criteria ve Definition of Done

### 16.1 Acceptance Criteria (Kabul Kriterleri)

Bir içerik biriminin **kabul edilebilmesi** için aşağıdaki kriterlerin **tamamını** karşılaması gerekir. Bu kriterler bir kontrol listesidir ve kısmi karşılama kabul sayılmaz.

| # | Kabul Kriteri |
|---|---------------|
| AC-1 | Tüm zorunlu alanlar dolu ve geçerli |
| AC-2 | En az 1 Learning Objective'e bağlı ve LO ölçülebilir |
| AC-3 | Tüm olgular kanonik kaynağa izlenebilir |
| AC-4 | Grafik ilişkileri tanımlı ve çevrimsiz |
| AC-5 | Bilgi yoğunluğu ve bilişsel yük eşikleri karşılanıyor |
| AC-6 | Terminoloji Concept Registry ile tutarlı |
| AC-7 | En az 1 Quiz sorusuyla test edilebilir |
| AC-8 | Hiçbir anti-pattern (§20) içermiyor |

### 16.2 Definition of Done (DoD)

Bir içerik **ancak** aşağıdaki DoD kontrol listesinin her maddesi tamamlandığında "bitti" sayılır. DoD, kabul kriterlerinden farklı olarak **süreç** tamamlanmasını da içerir.

| # | DoD Maddesi |
|---|-------------|
| D-1 | Tüm Acceptance Criteria (§16.1) karşılandı |
| D-2 | Üç katmanlı validation (§15) PASS aldı |
| D-3 | En az bir insan reviewer onayladı (§17) |
| D-4 | Kanonik kaynaklar doğrulandı ve bağlandı |
| D-5 | Grafiğe eklendi ve izole düğüm bırakılmadı |
| D-6 | Sürüm ve lineage kaydı oluşturuldu |
| D-7 | Sahip atandı |
| D-8 | Durum `published` olarak işaretlendi |

### 16.3 "Done" ve "Neredeyse Done" Ayrımı

Bir içerik ya "done"dur ya değildir; **ara statü yoktur**. "%90 hazır", "sadece review kaldı", "birazdan bağlanacak" gibi ifadeler `draft`/`review` statüsünü ifade eder, `published` değildir. Bu netlik, yarım içeriğin yayına sızmasını önler.

## 17. Editorial Workflow ve Review Process

### 17.1 İçerik Yaşam Durumları (State Machine)

Her içerik birimi tanımlı durumlar arasında **yalnızca izin verilen geçişlerle** hareket eder. Durum atlamak (ör. draft'tan doğrudan published'a) **YASAKTIR**.

```
DRAFT ──> REVIEW ──> APPROVED ──> PUBLISHED ──> DEPRECATED ──> ARCHIVED
   ▲         │
   └─────────┘  (revizyon gerekirse geri döner)
```

| Durum | Anlamı | Çıkış koşulu |
|-------|--------|--------------|
| `draft` | Yazım aşamasında | Yazar validation'ı geçirir |
| `review` | İnceleme bekliyor | Reviewer onayı/reddi |
| `approved` | Onaylandı, yayına hazır | Yayın işlemi |
| `published` | Canlı | Deprecation kararı |
| `deprecated` | Kullanımdan kaldırılıyor | Arşivleme |
| `archived` | Salt okunur geçmiş | — |

### 17.2 Editorial Workflow Adımları

İçerik üretimi tanımlı bir sırayla ilerler: (1) **Planlama** — Learning Objective ve Concept belirlenir. (2) **Duplicate Prevention Check** — üretimden önce, aynı olgunun/bloğun zaten var olup olmadığı denetlenir (§17.6). (3) **Kaynak toplama** — kanonik kaynaklar doğrulanır ve gerekiyorsa Fact Node oluşturulur. (4) **Yazım/Üretim** — insan veya AI (guardrail + §14.7 pipeline altında) Block üretir. (5) **Öz-denetim** — yazar validation'ı çalıştırır. (6) **Review** — bağımsız reviewer denetler. (7) **Onay** — kriterler karşılanırsa approve edilir. (8) **Yayın** — grafiğe bağlanır ve published olur. Hiçbir adım atlanamaz; Duplicate Prevention Check (2) **yazımdan önce** gelmek zorundadır.

### 17.3 Review Process (İnceleme Süreci)

Her Block **ZORUNLU** olarak yazarından **bağımsız** en az bir reviewer tarafından incelenir. Yazar kendi içeriğini onaylayamaz (dört-göz ilkesi). Reviewer, aşağıdaki kontrol listesini kullanır ve her maddeyi PASS/FAIL olarak işaretler.

| # | Reviewer Kontrol Maddesi |
|---|--------------------------|
| R-1 | Tüm olgular kanonik kaynakla doğrulandı mı? |
| R-2 | Atomiklik korunuyor mu (tek olgu/Block)? |
| R-3 | Learning Objective ölçülebilir mi? |
| R-4 | Bilgi yoğunluğu ve bilişsel yük uygun mu? |
| R-5 | Terminoloji Registry ile tutarlı mı? |
| R-6 | Anti-pattern var mı? |
| R-7 | Grafik ilişkileri doğru mu? |

### 17.4 Review Karar Tablosu

| Durum | Karar |
|-------|-------|
| Tüm maddeler PASS | Approve |
| ZORUNLU ihlali (FAIL) | Reddet, draft'a döndür, gerekçe yaz |
| Yalnızca ÖNERİLİR ihlali | Koşullu onay + iyileştirme notu |
| Kaynak doğrulanamıyor | Reddet, kaynak iste |

### 17.5 AI Üretimi İçin Ek İnceleme

AI tarafından üretilen içerik, insan içeriğinden **farklı olarak ek bir katmandan** geçer: her olgunun girdiye geri izlenebilirliği (traceability) manuel olarak doğrulanır. AI çıktısı, insan reviewer onayı olmadan **asla** doğrudan yayınlanamaz. Bu, AI Output Contract'ın (§14.3) insan tarafından teyididir.

### 17.6 Duplicate Prevention Check (Kopya Önleme Kapısı) — v1.1 (Bulgu #5, PARTIAL ACCEPT)

**Karar.** SSoT ve kopyalama-yasağı (AP-01, AP-33), onlarca editörün var olan 100.000+ bloğu **hatırlamasına** dayanamaz; insan hafızası bu ölçekte güvenilir değildir. Bu yüzden, yeni bir Fact Node veya Block **oluşturulmadan önce** çalışan zorunlu bir **kopya önleme kapısı** eklenir. Kapı, yazara aynı olgu/kavram için **var olan aday birimleri** sunar ve yakın-kopya varsa yeni oluşturmayı **bloklar**; yazar ya mevcut birime referans verir ya da neden yeni birim gerektiğini **gerekçelendirir** (gerekçe Governance kaydına yazılır).

**Reddedilen kısım (REJECT).** Red Team'in "Semantic Deduplication **Engine**" ifadesi, benzerlik ölçümünün ML/algoritma **uygulamasını** ima eder; bu §1.4 gereği kapsam dışıdır. Bu belge, motorun *nasıl* çalıştığını değil, **hangi aşamada zorunlu olduğunu ve hangi kararı dayattığını** normatif kılar. Motorun teknik gerçeklemesi ayrı bir uygulama belgesine aittir.

**Kapının çalıştığı aşama.** Editorial Workflow'da **Planlama'dan sonra, Yazım'dan önce** (§17.2, adım 2). AI üretiminde ise §14.7 pipeline'ının 2. aşaması olarak. Yani kopya, **oluşturulduktan sonra yakalanmaz; oluşturulmadan önce engellenir.**

**Karar tablosu.**

| Kapı Sonucu | Karar |
|-------------|-------|
| Yakın-kopya yok | Üretime izin ver |
| Aynı olgu için mevcut Fact Node var | Yeni oluşturmayı blokla; mevcut Fact Node'a referans ver |
| Benzer ama farklı olgu (yazar iddia ediyor) | Yazar gerekçe yazar; gerekçe kayıtlıysa üretime izin, değilse blokla |
| Aynı Concept farklı adla var | Concept Registry'ye yönlendir (alias/merge, §7.5) |

**Bağlayıcı kural:** Duplicate Prevention Check'ten geçmeyen hiçbir yeni birim `draft` statüsünü geçemez (validation kuralı M-10, §15.3).

## 18. Governance ve Ownership

### 18.1 Governance Board (Yönetişim Kurulu)

Bu belgenin kurallarını yorumlama, istisna verme ve değiştirme yetkisi yalnızca **Governance Board'a** aittir. Board, çelişkileri çözer (ör. iki kanonik kaynak çeliştiğinde), kural değişikliklerini onaylar ve bu belgenin bütünlüğünü korur. Board onayı olmadan bu belge değiştirilemez; bir kişinin tek başına kural değiştirmesi **YASAKTIR**.

### 18.2 Ownership (Sahiplik) İlkesi

Platformdaki **her** varlığın (Block, Concept, Page, Learning Objective) tanımlı **tek bir sahibi** vardır. Sahip, o varlığın doğruluğundan, güncelliğinden ve bakımından sorumludur. Sahipsiz varlık **YASAKTIR**; sahip ayrılırsa sahiplik devri **ZORUNLUDUR**. Sahiplik, "kim yazdı" değil "kim sorumlu" sorusunun cevabıdır.

| Varlık | Sahip Sorumluluğu |
|--------|-------------------|
| Concept | Kanonik ad ve tanımın doğruluğu |
| Block | İçeriğin doğruluğu ve güncelliği |
| Page | Kompozisyonun pedagojik tutarlılığı |
| Learning Objective | Ölçülebilirliğin korunması |
| Bu belge | Governance Board |

### 18.3 Sorumluluk Matrisi (RACI)

| Faaliyet | Author | Reviewer | Owner | Governance Board |
|----------|--------|----------|-------|------------------|
| İçerik üretimi | R | C | A | I |
| İnceleme | C | R | A | I |
| Yayın onayı | I | R | A | I |
| Kural değişikliği | I | C | C | R/A |
| Çelişki çözümü | I | C | C | R/A |
| Deprecation kararı | I | C | R | A |

> R: Sorumlu (Responsible), A: Onaylayan (Accountable), C: Danışılan (Consulted), I: Bilgilendirilen (Informed).

### 18.4 İstisna Yönetimi

Bu belgenin bir kuralından sapmak yalnızca Governance Board'un **yazılı ve gerekçeli** istisnasıyla mümkündür. Her istisna: kapsamı, süresi ve gerekçesiyle kayıt altına alınır. Süresiz istisna verilmez; her istisnanın bir gözden geçirme tarihi olmalıdır. Kayıt altına alınmamış sapma bir ihlaldir.

### 18.5 Ölçekli Sahiplik: Domain Ownership — v1.1 (Bulgu #9, ACCEPT)

**Karar.** v1.0, sahipliği birim düzeyinde tanımlar (her Block/Concept'in bir sahibi). 100.000+ blokta yalnızca **birey** düzeyinde sahiplik, kişi ayrıldığında binlerce sahipsiz birim üretir. Bu yüzden iki katmanlı sahiplik eklenir: **Domain Owner** (alan sahibi ekip/rol) + **Unit Owner** (birim sahibi kişi).

| Katman | Kapsam | Sorumluluk |
|--------|--------|------------|
| **Domain Owner** | Bir alanın (ör. Matematik) tüm Concept/Fact/Block'ları | Terminoloji tutarlılığı, Concept Lifecycle onayı, birey sahip ayrıldığında devrin garantisi |
| **Unit Owner** | Tek bir birim | Birimin doğruluğu ve güncelliği |

**Bağlayıcı kural:** Bir Unit Owner ayrıldığında, sahiplik **otomatik olarak Domain Owner'a düşer** ve Domain Owner devri tamamlamakla yükümlüdür. Böylece "sahipsiz birim" durumu (AP-24) ölçekte de yapısal olarak imkânsızlaşır.

## 19. Content Lifecycle, Versiyonlama ve Deprecation Policy

### 19.1 Content Lifecycle (İçerik Yaşam Döngüsü)

İçerik doğar, yaşar, yaşlanır ve emekli olur. Yaşam döngüsü tanımlı aşamalardan geçer ve her aşamada belirli kurallar geçerlidir. Amaç, hiçbir içeriğin "unutulmuş" veya "sahipsiz" hâlde kalmamasıdır. Her published içerik, düzenli **yeniden doğrulama** (revalidation) döngüsüne tabidir.

| Aşama | Süre/Tetikleyici | Eylem |
|-------|------------------|-------|
| Üretim | — | Yazım + review |
| Aktif kullanım | Yayından sonra | Periyodik revalidation |
| Yeniden doğrulama | Kanonik kaynak değişiminde veya zamanlanmış | Owner içeriği tekrar doğrular |
| Deprecation | Geçerliliğini yitirdiğinde | Kullanımdan kaldırma |
| Arşiv | Deprecation'dan sonra | Salt okunur saklama |

### 19.2 Versiyonlama Politikası

Sürümleme §9.3'teki semantik kurallara uyar. Yayınlanmış bir sürüm **değişmezdir (immutable)**: içeriği düzeltilmek istenirse yeni bir sürüm üretilir, eski sürüm arşivlenir ama silinmez. Bu, geçmişe dönük izlenebilirliği ve "hangi öğrenci hangi sürümü gördü" sorusunun cevaplanabilirliğini garanti eder. Sürüm numaraları geri gitmez; her yeni sürüm öncekinden büyüktür.

### 19.3 Deprecation Policy (Kullanımdan Kaldırma Politikası)

Bir içerik yanlışlandığında, güncelliğini yitirdiğinde veya daha iyi bir kanonik ifadeyle değiştirildiğinde **deprecate** edilir. Deprecation **silme değildir**: içerik `deprecated` olarak işaretlenir, yeni Page'lerde kullanımı engellenir, ama mevcut referanslar için bir **geçiş süresi** ve **yerine geçen (replacement)** gösterilir.

| Deprecation Kuralı | Zorunluluk |
|--------------------|------------|
| Deprecate edilen her Block bir `replacement` göstermeli (varsa) | ZORUNLU |
| Deprecation gerekçesi kayıt altına alınmalı | ZORUNLU |
| Geçiş süresi tanımlanmalı | ZORUNLU |
| Deprecated içerik yeni Page'lere eklenememeli | ZORUNLU |
| Deprecated içerik hemen silinmemeli (izlenebilirlik) | ZORUNLU |
| Deprecated içeriğe referans veren Page'ler işaretlenmeli | ZORUNLU |

### 19.4 Deprecation Karar Tablosu

| Durum | Karar |
|-------|-------|
| Olgu yanlışlandı | Deprecate + doğru sürümü replacement göster |
| Daha iyi kanonik ifade bulundu | Deprecate + yeni kanoniğe yönlendir |
| Kavram artık müfredatta yok | Deprecate + arşivle, replacement yok |
| Geçici hata | Deprecate değil, PATCH sürümüyle düzelt |

### 19.5 Revalidation Cadence (Yeniden Doğrulama Ritmi) — v1.1 (Bulgu #9, ACCEPT)

**Karar.** v1.0 "periyodik revalidation" der ama ölçekte periyodu tanımlamaz; 100.000 bloğu eşit sıklıkta gözden geçirmek hem imkânsız hem gereksizdir. Bu yüzden revalidation, içeriğin **oynaklığına (volatility)** göre katmanlanır. Bilgi ne kadar hızlı eskiyorsa o kadar sık doğrulanır.

| Oynaklık Katmanı | Örnek İçerik | Revalidation Tetikleyicisi |
|------------------|--------------|-----------------------------|
| **Sabit (stable)** | Matematik formülleri, tarihî tarihler | Yalnızca kaynak/müfredat değişiminde |
| **Yavaş değişen** | Coğrafi/idari olgular | Zamanlanmış + kaynak değişiminde |
| **Hızlı değişen** | Güncel istatistik, mevzuat/vatandaşlık kuralları | Kısa zamanlı döngü + kaynak değişiminde |

**Bağlayıcı kural:** Her Fact Node bir oynaklık katmanına atanır. Katmanın tetikleyicisi gerçekleştiğinde birim otomatik olarak revalidation kuyruğuna girer; kuyrukta bekleyen içerik "güncel/güvenilir" rozetini yitirir. Somut süreler §21.1 gereği Governance tarafından belirlenir (uygulama-ayrımı).

### 19.6 Fan-Out (Yayılım) Governance — v1.1 (Bulgu #9, ACCEPT)

**Karar.** Fact Node birinci sınıf olduğundan, tek bir olgu binlerce Block/Page tarafından referanslanabilir. Bir Fact Node değiştiğinde **yayılım (fan-out)** yönetilmezse, ya sessiz anlam kayması ya da denetimsiz toplu güncelleme oluşur. Yayılım, §9.5 Stale Dependency Queue üzerinden yönetilir; ancak yüksek-fan-out değişiklikleri için ek governance eklenir.

| Değişiklik Etkisi | Governance Kuralı |
|-------------------|-------------------|
| Düşük fan-out (az bağımlı) | Standart Stale Queue akışı |
| Yüksek fan-out (çok sayıda bağımlı) Fact Node MAJOR değişimi | Governance Board onayı **ZORUNLU**; toplu inceleme planı ve Domain Owner koordinasyonu gerekir |
| Bir Fact Node'un yanlışlanması | Tüm bağımlılar zorunlu incelemeye eskale edilir; düzeltilene kadar bağımlılar "doğrulanmamış" işaretlenir |

**Bağlayıcı kural:** Yüksek-fan-out MAJOR değişiklik, tek bir editör tarafından tek başına uygulanamaz; toplu değişikliklerin sessizce yayılması (bir tür "Sessiz Düzenleme", AP-25) yasaktır.

### 19.7 Content Health Metrics (İçerik Sağlığı Ölçütleri) — v1.1 (Bulgu #9, ACCEPT)

**Karar.** 100.000+ blokta içeriğin yıllarca sağlıklı kalması, ölçülebilir sağlık göstergeleri olmadan yönetilemez. Aşağıdaki ölçütler **sürekli izlenir**; eşik ihlali Governance'a raporlanır. Bunlar denetlenebilir sistem sağlığı göstergeleridir, öznel değerlendirme değil.

| Ölçüt | Sağlık Hedefi |
|-------|---------------|
| Yetim birim sayısı (LO/kenar bağı olmayan) | 0 olmalı |
| Sahipsiz birim sayısı | 0 olmalı (Domain Ownership ile, §18.5) |
| Stale Dependency Queue'da MAJOR bekleyen | SLA aşımı olmamalı |
| Revalidation süresi geçmiş birim oranı | Governance eşiğinin altında |
| Kırık referans / çözülemeyen redirect | 0 olmalı |
| Duplicate Prevention Check bypass sayısı | 0 olmalı |

## 20. Anti-Patterns

Bu bölüm, gerçek hayatta sık karşılaşılan **içerik hatalarının** kataloğudur. Her anti-pattern; **belirtisi, neden zararlı olduğu ve doğru karşılığı** ile tanımlanır. Bir içerikte bir anti-pattern tespiti, o içeriğin reddedilmesi için yeterlidir. Bu katalog, review ve validation için bir **kontrol listesi** olarak kullanılır.

### 20.1 İçerik Modeli Anti-Patternleri

**AP-01 — Bilgi Kopyalama (Copy-Paste Knowledge).** Aynı olgunun birden çok yerde bağımsızca yazılması. *Zararı:* kaynaklar zamanla çelişir, güncelleme imkânsızlaşır. *Doğrusu:* tek kanonik Block, her yerde referans.

**AP-02 — Şişkin Blok (God Block).** Tanım, örnek, işlem ve quiz'i tek Block'a tıkıştırmak. *Zararı:* yeniden kullanılamaz, tek hedefe bağlanamaz. *Doğrusu:* her işlev ayrı Block.

**AP-03 — Sayfaya Gömülü Bilgi (Page-Embedded Content).** Page içinde ID'siz, versiyonsuz metin barındırmak. *Zararı:* Block bağımsızlığı ve SSoT ihlali. *Doğrusu:* bilgi Block'a taşınır, Page referans verir.

**AP-04 — Atomik Olmayan Bilgi (Non-Atomic Knowledge).** Birden çok bağımsız olguyu tek atoma sıkıştırmak. *Zararı:* biri yanlışlanınca hepsi bozulur. *Doğrusu:* her olgu ayrı atom.

**AP-05 — Olgu-Yorum Karışımı (Fact-Opinion Blend).** Doğrulanabilir olgu ile yorumu tek cümlede birleştirmek. *Zararı:* yorum, olgu gibi doğrulanamaz. *Doğrusu:* olgu ve yorum ayrı atomlar.

**AP-06 — Yetim Block (Orphan Block).** Hiçbir Learning Objective'e veya grafiğe bağlı olmayan Block. *Zararı:* öğrenme değeri belirsiz, keşfedilemez. *Doğrusu:* her Block en az 1 LO ve 1 kenar.

**AP-07 — Yetim Concept.** Grafikte hiçbir kenarı olmayan izole kavram. *Zararı:* öğrenme yoluna giremez. *Doğrusu:* en az 1 tiplenmiş ilişki.

### 20.2 Pedagoji Anti-Patternleri

**AP-08 — Dolgu İçerik (Filler).** "Şimdi çok önemli bir konuya geçiyoruz" türü değersiz cümleler. *Zararı:* bilişsel bütçeyi tüketir, yoğunluğu düşürür. *Doğrusu:* her cümle değer katmalı.

**AP-09 — Meta-Cümle (Signposting Overload).** "Bu bölümde X öğreneceğiz" türü öğretici olmayan yönlendirmeler. *Zararı:* yoğunluğu düşürür. *Doğrusu:* doğrudan içerikle başla.

**AP-10 — Bilişsel Aşırı Yük (Cognitive Overload).** Tek Block'ta çok sayıda yeni kavramı aynı anda tanıtmak. *Zararı:* çalışan bellek taşar, öğrenme çöker. *Doğrusu:* Block başına en fazla 1 yeni Concept.

**AP-11 — Tanımsız Terim (Undefined Term Drop).** Önkoşulu getirilmemiş terimi açıklamada kullanmak. *Zararı:* öğrenci takılır. *Doğrusu:* `requires` ile getir veya tanımla.

**AP-12 — Devasa Paragraf (Wall of Text).** 5 cümleyi aşan paragraf. *Zararı:* okunabilirlik ve yük. *Doğrusu:* maksimum 5 cümle.

**AP-13 — Sonsuz Prosedür (Endless Procedure).** 7 adımı aşan tek `procedure` bloğu. *Zararı:* takip edilemez. *Doğrusu:* alt prosedürlere böl.

**AP-14 — Ölçülemez Hedef (Vague Objective).** "Öğrenci konuyu anlar" gibi test edilemez LO. *Zararı:* başarı ölçülemez. *Doğrusu:* ölçülebilir eylem fiili.

**AP-15 — Test Edilemeyen İçerik (Untestable Content).** Hiçbir Quiz sorusuyla ölçülemeyen Block. *Zararı:* öğrenme doğrulanamaz. *Doğrusu:* her LO ölçülebilir olmalı.

**AP-16 — Gereksiz Tekrar (Redundant Repetition).** Aynı olguyu aynı Block içinde tekrar söylemek. *Zararı:* yoğunluğu düşürür. *Doğrusu:* bir kez, net söyle.

### 20.3 AI Anti-Patternleri

**AP-17 — Halüsinasyon (Fabrication).** Girdide olmayan olgu/tarih/isim uydurmak. *Zararı:* yanlış bilgi yayar. *Doğrusu:* yalnızca girdideki bilgiyi dönüştür.

**AP-18 — Kaynak Uydurma (Source Invention).** Var olmayan kaynak atfetmek. *Zararı:* sahte otorite. *Doğrusu:* yalnızca verilen kanonik kaynak.

**AP-19 — Formül Bozma (Formula Drift).** Formülü "sadeleştirip" değiştirmek. *Zararı:* matematiksel hata. *Doğrusu:* formülü birebir koru.

**AP-20 — Belirsizlik Gizleme (False Confidence).** Eksik girdiyi "makul tahminle" doldurmak. *Zararı:* uydurma. *Doğrusu:* `INSUFFICIENT_INPUT` bildir.

**AP-21 — Kapsam Kayması (Scope Creep).** İstenen Block tipinin sorumluluğu dışına çıkmak (ör. `definition` isteği içine örnek + quiz eklemek). *Zararı:* atomiklik bozulur. *Doğrusu:* tipin sınırında kal.

**AP-22 — Terminoloji Sapması (Terminology Drift).** Registry dışında eş anlamlı terim uydurmak. *Zararı:* tutarsızlık. *Doğrusu:* kanonik ad kullan.

**AP-23 — "Elindekiyle İdare Et" (Best-Effort Fabrication).** Yetersiz girdiyle yine de üretmek. *Zararı:* halüsinasyonun ana nedeni. *Doğrusu:* üretmeyi reddet, eksik bildir.

### 20.4 Yönetişim ve Yaşam Döngüsü Anti-Patternleri

**AP-24 — Sahipsiz İçerik (Ownerless Content).** Sahibi tanımsız Block/Concept. *Zararı:* bakımsız kalır. *Doğrusu:* her varlığa sahip.

**AP-25 — Sessiz Düzenleme (Silent Edit).** Yayınlanmış içeriği sürüm üretmeden yerinde değiştirmek. *Zararı:* izlenebilirlik kaybı. *Doğrusu:* yeni sürüm üret.

**AP-26 — Sürüm Atlama (State Skipping).** Draft'tan doğrudan published'a geçmek. *Zararı:* review atlanır. *Doğrusu:* tanımlı state machine.

**AP-27 — Öz-Onay (Self-Approval).** Yazarın kendi içeriğini onaylaması. *Zararı:* dört-göz ilkesi ihlali. *Doğrusu:* bağımsız reviewer.

**AP-28 — Zombi İçerik (Zombie Content).** Yanlışlanmış içeriği deprecate etmeden bırakmak. *Zararı:* yanlış bilgi canlı kalır. *Doğrusu:* deprecate + replacement.

**AP-29 — Sert Silme (Hard Delete).** Deprecated içeriği izlenebilirlik bırakmadan silmek. *Zararı:* geçmiş kaybı, kırık referanslar. *Doğrusu:* arşivle, silme.

**AP-30 — Kayıtsız İstisna (Undocumented Exception).** Kuraldan gerekçesiz/kayıtsız sapmak. *Zararı:* denetlenemez kaos. *Doğrusu:* Governance Board onaylı, kayıtlı istisna.

### 20.5 Ek Anti-Patternler

**AP-31 — Şablon Bağımlılığı (Template Lock-in).** Tüm alanları tek sabit şablona zorlamak. *Zararı:* alanların bilgi doğasını çarpıtır. *Doğrusu:* alana uygun kompozisyon.

**AP-32 — Çelişen Birlikte Yayın (Contradiction Co-publish).** `contradicts` bloklarını aynı Page'de göstermek. *Zararı:* öğrenciye çelişki sunulur. *Doğrusu:* validation engeller.

**AP-33 — Kanonik Çoğaltma (Canonical Fork).** Aynı olgu için ikinci "resmî" ifade oluşturmak. *Zararı:* SSoT çöker. *Doğrusu:* tek kanonik kaynak.

**AP-34 — Gizli Bağımlılık (Implicit Prerequisite).** Önkoşulu grafikte tanımlamadan varsaymak. *Zararı:* öğrenme yolu kırılır. *Doğrusu:* `requires` ile açık tanımla.

**AP-35 — Yer Tutucu Yayını (Placeholder Publish).** "TODO"/"TBD" içeren içeriği yayınlamak. *Zararı:* eksik içerik canlıya sızar. *Doğrusu:* tüm zorunlu alanlar dolu.

**AP-36 — Bayat Referans (Stale Reference Neglect).** Bir Fact Node MAJOR değişimi sonrası bağımlı içeriği Stale Dependency Queue'da bekletip eski/yanlış doğruluğu canlı tutmak (§9.5). *Zararı:* yanlışlanmış olgu öğrenciye sunulmaya devam eder. *Doğrusu:* MAJOR değişim zorunlu incelemeye eskale edilir, çözülene kadar "doğrulanmamış" işaretlenir.

**AP-37 — Kopya Kapısını Atlama (Dedup Bypass).** Duplicate Prevention Check'i (§17.6) atlayarak var olan bir olgu/kavram için ikinci birim oluşturmak. *Zararı:* SSoT çöker, kanonik çoğaltma (AP-33) gerçekleşir. *Doğrusu:* kapıdan geçmeyen birim `draft`'ı geçemez (M-10).

## 21. Sınırlamalar

### 21.1 Bu Belgenin Sınırları

Bu belge, içerik sisteminin **ne olması gerektiğini** tanımlar; **nasıl teknik olarak gerçekleneceğini** tanımlamaz. Bu belge kod, veritabanı, JSON, SQL, migration veya UI içermez (bkz. §1.4). Bu ayrım kasıtlıdır: teknik gerçeklemeler zamanla değişir, ama içerik sözleşmesi 10 yıl boyunca sabit kalmalıdır. Teknik ekipler bu belgeyi bir **sözleşme** olarak alır ve uygulamayı buna uydurur.

### 21.2 İçerik Üzerindeki Sınırlamalar

| Sınırlama | Kural |
|-----------|-------|
| Kaynaksız iddia | Kanonik kaynağı olmayan olgu yayınlanamaz |
| Güncel olmayan bilgi | Revalidation'dan geçmeyen içerik "güvenilir" işareti alamaz |
| Alan karışması | Bir Block yalnızca tek alana ait olabilir |
| Dil | İçerik dili Türkçe; terimler Concept Registry kanonik adlarıyla |
| Telif | Yalnızca kullanım hakkı doğrulanmış kaynaklar referanslanabilir |

### 21.3 Bilinçli Olarak Kapsam Dışı Bırakılanlar

Bu belge; puanlama algoritmalarını, öğrenci ilerleme takibini, kişiselleştirme motorunun iç mantığını, arama sıralama algoritmasını ve arayüz etkileşimlerini **tanımlamaz**. Bunlar ayrı specification'ların konusudur. Bu belge yalnızca bu sistemlerin **tükettiği içeriğin** yapısını ve kalitesini tanımlar.

### 21.4 Extension Points: Locale / Audience — v1.1 (Bulgu #8, PARTIAL ACCEPT)

**Karar.** Bugün tek hedef KPSS'tir ve **tam i18n sistemi istenmemektedir** — dolayısıyla i18n bugün implement edilmez. Ancak gelecekte (farklı sınav, seviye veya dil) mimariyi **kırmadan** genişleyebilmek için tek bir **extension point** rezerve edilir. Amaç, "gelecekte belki lazım olur" diye sistem kurmak değil; yalnızca ileride eklenmesi pahalı olacak **tek bir boyutu** şimdiden ayırmaktır.

**Rezerve edilen boyut: `scope`.** Her içerik varlığı kavramsal olarak bir `scope` (audience/locale) boyutu taşır. Bugün bu boyutun **tek ve sabit** bir değeri vardır: `KPSS / tr-TR`. Bugün hiçbir yerde yazılması, seçilmesi veya dallanması gerekmez; yalnızca mimari olarak **var olduğu kabul edilir**.

**Genişlemeyi kırmadan mümkün kılan tek kural — katman ayrımı.** Fact Node katmanı (§4.5) **locale-bağımsızdır**: bir olgu ("Üçgen alanı = (taban × yükseklik) / 2", "İstanbul 1453'te fethedildi") tüm scope'larda aynıdır. Yerelleşecek olan tek katman **Block sunumudur** (dil, örnekleme, çerçeveleme). Bu ayrım bugün de zaten geçerli olduğundan (olgu ≠ sunum), gelecekteki çok-scope'luluk **mevcut modeli değiştirmez**, yalnızca Block katmanına bir scope etiketi eklenmesini gerektirir.

| Bugün (v1.1) | Gelecekte (rezerve, implement edilmedi) |
|--------------|------------------------------------------|
| `scope` tek değer: `KPSS / tr-TR` | Birden çok `scope`; Block'lar scope'a göre çeşitlenir |
| Fact Node locale-bağımsız | Fact Node **yine** locale-bağımsız (değişmez) |
| Sunum tek dilde | Sunum scope başına yerelleşir |

**Bağlayıcı sınır:** Bu bölüm bir *gereksinim* değil, bir *genişleme sözleşmesidir*. Bugün `scope` için alan, kural veya iş akışı **eklenmez**. Yeni scope ihtiyacı doğduğunda, yeni bir sürümle yalnızca Block katmanı genişletilir; Fact/Concept/Page mimarisi ve mevcut içerik **bozulmaz**.

## 22. Sözlük (Glossary)

Bu sözlük belgedeki tüm normatif terimleri **tek yerde** tanımlar (SSoT ilkesi). Bir terim burada tanımlıysa, belgenin hiçbir yerinde farklı anlamda kullanılamaz.

| Terim | Tanım |
|-------|-------|
| **Anti-Pattern** | Yaygın olarak yapılan, zararlı ve yasaklanmış içerik hatası. |
| **Atomic Knowledge** | Tek ve bölünemez öğrenme değeri taşıyan en küçük bilgi birimi. |
| **Acceptance Criteria** | Bir içeriğin kabul edilmesi için karşılaması gereken kriterler kümesi. |
| **Block** | Bağımsız, yeniden kullanılabilir, versiyonlanabilir içerik birimi. |
| **Block Lineage** | Bir Block'un köken, türev ve sürüm geçmişinin izlenebilir zinciri. |
| **Block Reusability** | Bir Block'un birden çok Page'de referansla kullanılabilmesi. |
| **Canonical Knowledge** | Bir olgunun platformdaki tek resmî, doğrulanmış ifadesi. |
| **Cognitive Load** | Öğrencinin aynı anda zihninde tutması gereken yeni unsur sayısı. |
| **Concept** | Adı, tanımı ve kimliği olan soyut bilgi düğümü. |
| **Concept Lifecycle** | Kavramların Rename/Merge/Split/Deprecate/Redirect/Alias operasyonlarının referans-güvenli yaşam döngüsü. |
| **Concept Registry** | Tüm kavramların tek merkezî kanonik kütüğü. |
| **Content Health Metrics** | İçeriğin sağlığını ölçen, sürekli izlenen denetlenebilir göstergeler (yetim/sahipsiz/stale sayıları). |
| **Content Lifecycle** | İçeriğin üretimden arşive tüm yaşam aşamaları. |
| **Core / Extended / Reserved Edge** | Kenar tipi taksonomisinin üç katmanı: evrensel, alana özgü onaylı, ve rezerve (henüz kullanılamaz). |
| **Domain Owner** | Bir alanın tüm birimlerinden sorumlu ekip/rol; birey sahip ayrıldığında sahipliği devralır. |
| **Duplicate Prevention Check** | Yeni birim oluşturulmadan önce kopyayı yapısal olarak engelleyen zorunlu kapı. |
| **Definition of Done (DoD)** | Bir içeriğin "bitti" sayılması için gereken kontrol listesi. |
| **Deprecation** | Bir içeriği silmeden kullanımdan kaldırma işlemi. |
| **Editorial Workflow** | İçeriğin planlamadan yayına giden tanımlı süreci. |
| **Extension Point** | Mimariyi bugün genişletmeden, gelecekteki genişlemeyi kırılmadan mümkün kılan rezerve nokta (ör. `scope`). |
| **Fact Node** | Tek bir doğrulanabilir olgunun Knowledge Graph'taki birinci sınıf, kanonik düğümü (SSoT). |
| **Fan-Out** | Bir Fact Node değişiminin onu referanslayan tüm birimlere yayılması. |
| **Governance Board** | Kuralları yorumlama, değiştirme ve istisna verme yetkisine sahip kurul. |
| **Grounding Set** | AI üretiminde yalnızca Knowledge Graph'tan çekilen ve çıktıyı kısıtlayan doğrulanmış girdi kümesi. |
| **Guardrail** | AI'ın asla ihlal edemeyeceği kesin kısıt. |
| **Knowledge Density** | Değer katan cümlelerin toplam cümlelere oranı. |
| **Knowledge Graph** | Concept ve Block'ların tiplenmiş, yönlü ilişki grafiği. |
| **Learning Objective** | Öğrencinin kazanacağı ölçülebilir davranış. |
| **Ownership** | Bir varlığın doğruluk ve bakımından sorumlu tek taraf. |
| **Page** | Block'ları bir hedef etrafında kompoze eden dizilim reçetesi. |
| **Page Composition** | Block'ların pedagojik sırayla seçilip dizilmesi. |
| **Revalidation Cadence** | İçeriğin oynaklık katmanına göre yeniden doğrulanma ritmi. |
| **Single Source of Truth (SSoT)** | Her bilginin tek yetkili kaynağının olması ilkesi. |
| **Stale Dependency Queue** | Hedefinin daha yeni sürümü bulunan PINNED referansların governance-sahipli iş kuyruğu. |
| **Validation** | İçeriğin yayından önce geçtiği çok katmanlı otomatik denetim. |
| **Version Pinning** | Bir referansın hedefin tam bir sürümüne (PINNED) veya en son sürüme (TRACKING) çözümlenme kuralı. |
| **Versiyonlama** | Her değişikliğin semantik sürümle kaydedilmesi. |

## 23. İlgili Dokümanlar

Bu belge, aşağıdaki tamamlayıcı belgelerle birlikte tam bir içerik sistemi oluşturur. Çelişki durumunda öncelik sırası §1.6'da tanımlanmıştır.

- [Block_Types.md](./Block_Types.md) — Blok tiplerinin ayrıntılı kataloğu ve tip-özel validation kuralları.
- [Validation_Rules.md](./Validation_Rules.md) — Tüm doğrulama kurallarının tam ve makine-okunur listesi.

### 23.1 Belge Bakım Notu

Bu belge yaşayan bir normatif referanstır. Her değişiklik Governance Board onayından geçer (§18.1), semantik olarak sürümlenir (§9.3) ve değişiklik gerekçesiyle kayıt altına alınır. Bu belgenin kendisi, tanımladığı SSoT, versiyonlama ve governance ilkelerine tabidir.

---

## CHANGELOG

### Sürüm 1.1.0 — Red Team Mimari İncelemesi Entegrasyonu

Bu sürüm, bağımsız Red Team incelemesinin dokuz bulgusunu **mimari açıdan değerlendirir** ve yalnızca 100.000+ blok / milyonlarca fact ölçeğinde gerçek risk kapatan değişiklikleri entegre eder. Her karar teknik gerekçeye dayanır; over-engineering veya "gelecekte belki lazım olur" gerekçeli öneriler reddedilmiştir.

#### Karar Tablosu (Accept / Partial Accept / Reject)

| # | Bulgu | Karar | Tek cümlede gerekçe |
|---|-------|-------|---------------------|
| 1 | Version Pinning + Stale Dependency Queue | **ACCEPT** | Ölçekte sessiz anlam kayması ancak açık pin + bayat-kuyruk mekanizmasıyla önlenir; düşük maliyet, yüksek değer. |
| 2 | Atomic Knowledge → Fact Node (birinci sınıf varlık) | **PARTIAL ACCEPT** | Fact Node kabul; ancak yalnızca *doğrulanabilir olgular* düğümleşir — her cümle değil (granülerlik sınırı, §4.5). |
| 3 | Fact → Block → Page mimarisi | **ACCEPT** | Mevcut üç katmanı bozmadan resmîleştirir; SSoT'u ve fan-out yönetimini yapısal kılar. |
| 4 | Concept Lifecycle (Rename/Merge/Split/Deprecate/Redirect/Alias) | **ACCEPT** | Yıllar içinde kavram sapması en yüksek bakım maliyetidir; referans-güvenli operasyonlar zorunludur. |
| 5 | Semantic Deduplication Engine | **PARTIAL ACCEPT** | Kopya-önleme *kapısı* zorunlu bir workflow aşaması olarak kabul; *motor uygulaması* kapsam dışı (§1.4) → reddedildi. |
| 6 | AI: RAG + KG grounded pipeline | **PARTIAL ACCEPT** | Grounding sözleşmesi ve zorunlu aşamalar kabul; teknik pipeline *tasarımı* (vektör/model) kapsam dışı → reddedildi. |
| 7 | Genişletilmiş Edge Types | **PARTIAL ACCEPT** | `misconception` + `formulaOf` standartlaştırıldı; `strategyFor`/`questionTypeFor` rezerve; `depends_on` ve yeniden-adlandırmalar reddedildi. |
| 8 | Locale / Audience | **PARTIAL ACCEPT** | Tek `scope` extension point rezerve edildi; tam i18n bugün implement edilmedi (istenmedi). |
| 9 | Ölçekli Governance | **ACCEPT** | Domain Ownership, revalidation ritmi, fan-out yönetimi ve sağlık ölçütleri 100.000+ blokta zorunludur. |

#### Reddedilen Öneriler ve Teknik Gerekçeleri (özet)

- **`depends_on` kenarı (Bulgu #7) — REJECT.** `requires` ile anlamsal olarak çakışır; iki belirsiz "bağımlılık" kenarı, döngü denetimini ve öğrenme-yolu üretimini bozar. Bir anlamın tek kenarı olmalıdır (SSoT).
- **`prerequisite` / `related` / `example_of` yeniden-adlandırmaları (Bulgu #7) — REJECT.** Mevcut `requires` / `relatedTo` / `exampleOf` kenarlarının kopya adlarıdır; aynı anlam iki adla ifade edilemez.
- **snake_case kenar adlandırması (Bulgu #7) — REJECT.** Mevcut camelCase konvansiyonuyla çelişir; tutarsız adlandırma araç zincirini böler.
- **Semantic Deduplication *Engine* (Bulgu #5) — kısmi REJECT.** Benzerlik ölçümünün ML/algoritma uygulaması §1.4 gereği bu belgenin kapsamı dışıdır; yalnızca kapının *zorunluluğu ve kararı* normatiftir.
- **Tam RAG *pipeline tasarımı* (Bulgu #6) — kısmi REJECT.** Vektör indeksi, chunking, model seçimi uygulama detaylarıdır; belge yalnızca grounding *sözleşmesini* tanımlar.
- **Tam i18n sistemi (Bulgu #8) — REJECT (kapsam).** Bugün istenmiyor; yalnızca mimariyi kırmayacak tek bir `scope` extension point rezerve edildi, implement edilmedi.

#### Eklenen Bölümler

- §3.1 yeni mimari not + güncellenmiş katman diyagramı (Fact Node).
- §3.3 iki katmanlı **Edge taksonomisi** (Core / Extended / Reserved) + reddedilen kenarların gerekçesi.
- §4.5 **Fact Node: Birinci Sınıf Varlık** (granülerlik sınırıyla).
- §6.4 **Fact → Block → Page Mimarisi**.
- §7.5 **Concept Lifecycle** (altı operasyon + referans bütünlüğü kuralları).
- §9.4 **Version Pinning**, §9.5 **Stale Dependency Queue**.
- §14.7 **AI Authoring Pipeline (KG-grounded)**.
- §17.6 **Duplicate Prevention Check**.
- §18.5 **Domain Ownership**.
- §19.5 **Revalidation Cadence**, §19.6 **Fan-Out Governance**, §19.7 **Content Health Metrics**.
- §21.4 **Extension Points: Locale / Audience**.
- Anti-pattern **AP-36 (Bayat Referans)** ve **AP-37 (Kopya Kapısını Atlama)**.
- Validation kuralları **M-07, M-08, M-09, M-10**.
- Sözlük'e 14 yeni terim.

#### Değiştirilen Bölümler

- **Başlık/Kontrol tablosu:** Sürüm 1.0.0 → 1.1.0; revizyon notu eklendi.
- **§3.2 Temel Birimler tablosu:** "Atomic Knowledge" satırı "Fact Node" olarak netleştirildi; Block'un "olguyu yeniden yazamaz" sınırı eklendi.
- **§6.1:** Grafik düğüm tipleri Fact Node'u içerecek şekilde güncellendi.
- **§6.3:** Çakışma çözümü satırları yeni mekanizmalara (Stale Queue, Dedup Check) bağlandı.
- **§17.2 Workflow adımları:** Duplicate Prevention Check yazımdan önce zorunlu aşama olarak eklendi (7 → 8 adım).

#### Çıkarılan Bölümler

- **Hiçbir bölüm çıkarılmadı.** v1.0 yapısı ve kuralları bütünüyle korundu; tüm değişiklikler ekleme veya netleştirme niteliğindedir. "Atomic Knowledge" kavramı silinmedi; **Fact Node** olarak birinci sınıf varlığa yükseltildi ve §4 boyunca terim uyumu korundu.

#### Geriye Dönük Uyum Notu

v1.1, v1.0'a göre **geriye dönük uyumludur**: mevcut üç katmanlı model, blok sistemi, pedagojik eşikler ve governance çerçevesi değişmeden korunmuştur. Yeni mekanizmalar (Fact Node, pinning, kuyruk, dedup kapısı) mevcut kuralları gevşetmez; SSoT ve kopyalama-yasağını *insan disiplininden yapısal garantiye* taşıyarak güçlendirir.

---

*Content Specification v1.1 — Son.*






