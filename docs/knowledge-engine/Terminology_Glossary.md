# Terminology Glossary

> **Belge Sınıfı:** Normatif Leksik İndeks Spesifikasyonu (Lexical Index Spec)
> **Tek cümlelik kimlik:** Bu belge, **isimleri yönetir — anlamları değil.** Yüzey terimlerini (ve alias'ları) Concept Registry'deki **kanonik Concept kimliklerine** eşleyen, **tamamen leksik** bir indekstir.
> **Kritik sınır:** Bu belge Concept Registry **değildir**, Knowledge Graph **değildir**, Fact Node deposu **değildir**, semantic/vector arama **değildir**. Bunların hiçbirinin görevini üstlenmez; üstlenirse SSoT kırılır.

---

## Doküman Kontrol Bilgileri

| Alan | Değer |
|------|-------|
| Belge Adı | Terminology Glossary |
| Sürüm | 1.1.1 |
| Önceki Sürüm | 1.1.0 |
| Bu Sürümün Kapsamı | İkinci (Gemini) mimari denetiminin değerlendirilmesi; `lifecycle_status` ve `redirect_target` alanlarının Registry'ye devredilerek kaldırılması (DRY/SSoT sertleştirmesi). Bkz. §12.3. |
| Belge Türü | Normatif Leksik İndeks Spesifikasyonu |
| Bağlı Anayasa Sürümü | Content Specification v1.1.0 |
| Bağlı Belgeler | Block Types v1.2.0, Editorial Guidelines v1.2.0, AI Authoring Contract v1.1.0, Validation Rules v1.1.0 |
| Kapsam | Yüzey-terim ↔ Concept ID leksik eşlemesinin **modeli ve kuralları** (veri değil) |
| Statü | **Terimlerin (isimlerin) leksik indeksi.** Kavramların/anlamların SSoT'u **değildir** — o Concept Registry'dir (anayasa §7). |
| Değişiklik Politikası | Yalnızca Governance Board onayıyla (anayasa §18.1) |

### Temel İlke: "Names, Not Meanings"

Bu belgenin **tek işlevi**, insan-okunur bir *yüzey terimin* (ör. "enlem", "paralel dairesi") hangi **kanonik Concept'e** (ör. `concept:enlem`) karşılık geldiğini söylemektir. Terimlerin **anlamı, tanımı, ilişkileri ve olguları** bu belgede **YAŞAMAZ**; onlar sırasıyla Concept Registry (anayasa §7), Knowledge Graph (anayasa §6) ve Fact Node (anayasa §4.5) katmanlarına aittir. Bu ayrım mutlaktır: ihlali, bu sistemin en temel garantisini (SSoT) kırar.

### Kaynak Otorite ve Sınır (Bu Belge Neyi Yeniden Yazmaz)

| Kavram | Otorite | Bu belgedeki rolü |
|--------|---------|-------------------|
| Concept kimliği, kanonik ad, tanım | Concept Registry (anayasa §7) | Glossary yalnızca Concept ID'ye **referans** verir; tanım/anlam **taşımaz** |
| Concept Lifecycle (Rename/Merge/Split/Deprecate/Redirect/Alias) | Anayasa §7.5 | Glossary alias/redirect davranışını **oradan devralır**, yeniden tanımlamaz |
| Kavramlar arası ilişki | Knowledge Graph (anayasa §6, §3.3) | Glossary ilişki **tutmaz** |
| Olgular | Fact Node (anayasa §4.5) | Glossary olgu **tutmaz** |
| Terminoloji kullanım disiplini | Editorial §4.2 | Glossary o kuralın **veri kaynağıdır**, kuralı değil |
| Terim doğrulama | Validation `M-04`, `EG · TERM` | Glossary o doğrulamanın **girdisidir**, doğrulayıcı değil |
| Version Pinning / scope | Anayasa §9.4 / §21.4 | Glossary eşlemeleri scope-etiketli ve sürümlüdür |

> **Çelişki çözümü:** Bu belge Concept Registry ile çelişirse, **Concept Registry kazanır** (anayasa §1.6 önceliği). Glossary asla bir kavramın anlamı için otorite değildir.

---

## İçindekiler

1. [Amaç](#1-amaç)
2. [Scope ve Non-Goals](#2-scope-ve-non-goals)
3. [Rol Ayrımı (Sorumluluk Matrisi)](#3-rol-ayrımı-sorumluluk-matrisi)
4. [Glossary Girdi Modeli](#4-glossary-girdi-modeli)
5. [Terim ↔ Concept Bağı ve Eşadlılık (Homonymy)](#5-terim--concept-bağı-ve-eşadlılık-homonymy)
6. [Alias Yönetişimi (Zincir, Redirect, Merge, Deprecate)](#6-alias-yönetişimi-zincir-redirect-merge-deprecate)
7. [Locale / Scope / i18n Genişleme Noktası](#7-locale--scope--i18n-genişleme-noktası)
8. [AI ve Terminoloji Zorlama Sınırı](#8-ai-ve-terminoloji-zorlama-sınırı)
9. [Search / RAG / Vector Sınırı](#9-search--rag--vector-sınırı)
10. [Ölçek: Spesifikasyon vs Veri Ayrımı](#10-ölçek-spesifikasyon-vs-veri-ayrımı)
11. [Governance, Lifecycle, Change Management](#11-governance-lifecycle-change-management)
12. [Mimari İnceleme (Red Team Bulguları)](#12-mimari-i̇nceleme-red-team-bulguları)
13. [Changelog](#13-changelog)
14. [İlgili Dokümanlar](#14-i̇lgili-dokümanlar)

---

## 1. Amaç

Bu belge, sistemin **leksik katmanını** tanımlar: insanların ve AI'ın kullandığı *yüzey terimlerin* hangi kanonik kavrama karşılık geldiğinin tek, deterministik eşlemesi. Amaç, "aynı kavramın farklı adlarla çoğalmasını" (terminoloji sapması, Editorial §13.2) **önlemek için gereken veriyi** sağlamak — bu veriyi *kavramın kendisiyle karıştırmadan*. Glossary olmadan, terminoloji tutarlılığı yazarların hafızasına kalır; bu 100.000+ blok ve onlarca editörde çöker. Glossary'nin *yanlış* tasarımı (anlam yönetmeye başlaması) ise daha da tehlikelidir: Concept Registry ile ikinci bir anlam kaynağı yaratıp SSoT'u kırar. Bu belge, glossary'yi **yapısal olarak** ikinci role kaymayacak biçimde sınırlar.

## 2. Scope ve Non-Goals

### 2.1 Kapsam İçi (In Scope)

Yüzey-terim ↔ Concept ID eşlemesinin **modeli**; alias'ın leksik davranışı (Concept Lifecycle'a bağlı); eşadlılık (homonymy) çözümü; scope/locale etiketleme modeli; glossary'nin arama/AI/validation katmanlarına **veri sağlama** sınırı; ölçek için spesifikasyon-veri ayrımı.

### 2.2 Kapsam Dışı — Non-Goals (Bu Belgenin ASLA Yapmadığı)

Bu belge **YAPMAZ** ve **içermez**:
- Kavram **tanımı/anlamı** (o Concept Registry'nindir; `MUST NOT` glossary'de).
- Kavramlar arası **ilişki/kenar** (o Knowledge Graph'ındır).
- **Olgu** (o Fact Node'undur).
- **Semantic/anlamsal benzerlik** veya vector arama (o retrieval katmanınındır).
- Terim kullanımını **zorlama/enforcement** (o Validation + AI Contract'ındır; glossary yalnızca veri sağlar).
- **Kod, JSON, vektör, implementasyon** (bu bir spesifikasyondur; gerçek eşleme verisi ayrı bir indeks deposundadır, §10).

## 3. Rol Ayrımı (Sorumluluk Matrisi)

Bu bölüm, glossary'nin komşu katmanlarla **çakışmamasını** garanti eder. Her katmanın **tek** sorumluluğu vardır; glossary en incedir.

| Katman | Tek Sorumluluğu | Glossary ile ilişkisi | Glossary bunu YAPARSA |
|--------|-----------------|------------------------|------------------------|
| **Terminology Glossary** (bu belge) | Yüzey terim/alias → **Concept ID** leksik eşlemesi | — | — |
| **Concept Registry** (anayasa §7) | Kavramın **kimliği, kanonik adı, tanımı** (SSoT) | Glossary buraya **referans** verir | ❌ Anlam çoğaltma → SSoT kırılır |
| **Knowledge Graph** (anayasa §6, §3.3) | Kavram/olgu **ilişkileri** (kenarlar) | Glossary ilişki tutmaz | ❌ İkinci ilişki deposu → drift |
| **Fact Node** (anayasa §4.5) | Kanonik **olgular** | Glossary olgu tutmaz | ❌ Olgu çoğaltma → SSoT kırılır |
| **Semantic Search / RAG / Vector** | Anlamsal **benzerlik/retrieval** | Glossary leksik indeks sağlar; benzerlik yapmaz | ❌ Olasılıksal eşleme → deterministik indeks bozulur |

**3.1** Glossary **MUST** yalnızca leksik eşleme tutar (terim string + Concept ID + leksik metadata). Yukarıdaki diğer katmanların hiçbirinin verisini **MUST NOT** kopyalar (DRY/SSoT).
**3.2** Bir kavramın **kanonik adı** bile glossary'de *saklanan bir gerçek değildir*; Concept Registry'den **okunur** (SSoT). Glossary yalnızca "hangi yüzey formu bu Concept'e işaret eder" bilgisini tutar.
**3.3** Glossary, komşu katmanlara **girdi/veri** sağlar; onların **kararını vermez** (§8, §9).

## 4. Glossary Girdi Modeli

### 4.1 Bir Glossary Girdisinin İZİN VERİLEN Alanları

Bir glossary girdisi **yalnızca** şunları taşır (hepsi leksik/kimlik; hiçbiri anlam değil):

| Alan | Anlamı | Not |
|------|--------|-----|
| `surface_term` | İnsan-okunur yüzey form (ör. "paralel dairesi") | Leksik string |
| `concept_ref` | İşaret ettiği kanonik **Concept ID** | Concept Registry'ye referans (SSoT) |
| `role` | `canonical` \| `alias` | Kanonik ad mı, alias mı |
| `scope` | Geçerli olduğu scope (bugün: `KPSS / tr-TR`) | anayasa §21.4 |
| `subject_context` | Eşadlılık çözümü için alan bağlamı (ör. Matematik) | §5 |

> **v1.1 sadeleştirmesi (RT2-02, RT2-03 — DRY/SSoT).** `lifecycle_status` ve `redirect_target` alanları girdi modelinden **kaldırılmıştır**. Bunlar Concept Lifecycle durumudur (anayasa §7.5) ve **Concept Registry'nin SSoT'una** aittir. Glossary bunları **saklamaz**, çözümleme anında Registry'den **okur**. Böylece "Registry'de deprecate ama glossary'de active" gibi drift **yapısal olarak** imkânsızlaşır. (Gerekçe: §12.3.)

### 4.2 YASAK Alanlar (MUST NOT)

Bir glossary girdisi **MUST NOT** içerir: tanım, açıklama, anlam, örnek, kavramlar arası ilişki, olgu, tarih, formül, ya da herhangi bir **anlam-taşıyan** içerik. Bunlar Concept Registry / Knowledge Graph / Fact Node'a aittir. Bu yasak, glossary'nin "anlam yönetmeye" kaymasını (SSoT ihlali) **yapısal olarak** engeller.

**4.2.1** Bir editör veya AI, glossary girdisine bir "kısa tanım" eklemek isterse: bu, Concept Registry'nin kanonik tanımına (`definition` bloğu / Concept kaydı) aittir; glossary'ye **MUST NOT** yazılır. Glossary yalnızca o Concept'e **işaret eder**.

### 4.3 DRY Kuralı

Glossary, Concept Registry'de var olan hiçbir alanı (kanonik ad, tanım, **lifecycle durumu, redirect hedefi**) **çoğaltmaz**; `concept_ref` üzerinden okur. Böylece kanonik ad/lifecycle/redirect değişse bile (Concept Lifecycle, §6) glossary'de düzeltilecek bir kopya **yoktur** — tek kaynak Registry'dir. v1.1'de `lifecycle_status`/`redirect_target` alanları bu ilke gereği kaldırıldı (§4.1 notu).

## 5. Terim ↔ Concept Bağı ve Eşadlılık (Homonymy)

### 5.1 Değişmez: (Scope + Subject) İçinde Tek Concept

Bir yüzey terimi **global olarak** tek bir Concept'e ait *değildir* — bu, gerçek dilin doğasına aykırı olur ve sistemi kırar (bkz. §12 F-04). Bunun yerine:

> **Değişmez kural:** Bir `(surface_term, scope, subject_context)` üçlüsü **tam olarak bir** Concept ID'ye çözülür. Aynı `surface_term`, farklı `subject_context`'lerde **farklı** Concept'lere çözülebilir (meşru eşadlılık/polysemy).

**Örnek (kavramsal, veri değil):** "kök" yüzey formu Matematik bağlamında bir Concept'e, Türkçe (dilbilgisi) bağlamında başka bir Concept'e çözülür. İkisi de meşrudur; çözüm bağlamla (subject) deterministiktir.

### 5.2 Tehlike: Anlamın Concept'ler Arası Kayması

Asıl mimari tehlike eşadlılık değil, **aynı anlamın farklı Concept'lere kaymasıdır** (Q4). Bunu önleyen şey glossary değil, **Concept Registry + Duplicate Prevention** (anayasa §17.6) ve `M-04`/`M-06` (Validation)'dır. Glossary bu değişmeze **uyar**: bir yüzey formu, ait olduğu Concept'i keyfî değiştiremez; değişiklik yalnızca Concept Lifecycle (§6) operasyonuyla olur.

**5.2.1** Bir terimin `concept_ref`'i **MUST NOT** doğrudan (Lifecycle operasyonu olmadan) değiştirilir. Bir terimi başka bir Concept'e taşımak = Merge/Redirect (§6) = Governance kaydı gerektirir.
**5.2.2** İki farklı yüzey formu aynı Concept'e işaret edebilir (alias); ama bir yüzey formu `(scope, subject)` içinde iki Concept'e **MUST NOT** işaret eder (belirsizlik yasağı).

### 5.3 Çözümleme Deterministiktir (List + RAG Disambiguation Reddedildi — RT2-01)

Homonym çözümü **deterministik** kalır ve **`(surface_term, scope, subject_context)` → tam olarak bir Concept ID** üretir. Glossary'nin bir `List<ConceptID>` döndürüp disambiguation'ı Semantic/RAG katmanına bırakması **reddedilmiştir** (§12.3, RT2-01):

- **Determinizm kaybı:** Disambiguation'ı olasılıksal RAG'a bırakmak, terim çözümünü **belirlenimsiz** yapar; bu, sistemin çekirdek belirlenimcilik garantisini (AIContract, Validation) kırar.
- **Katman terslenmesi:** Deterministik leksik katmanın, olasılıksal retrieval katmanına *bağımlı* hâle gelmesi §9'daki (F-07) sınırı ihlal eder ve grounding izlenebilirliğini zayıflatır.

**5.3.1** `(scope, subject)` içinde bile hâlâ belirsizlik varsa (nadir intra-subject homonym), bu bir **çözümleme değil, bir belirsizlik hatasıdır**: authoring anında daha özgül bir bağlamla veya ayrık kanonik terimle **deterministik** çözülür ya da Governance'a işaretlenir. **RAG'a devredilmez.**

## 6. Alias Yönetişimi (Zincir, Redirect, Merge, Deprecate)

Alias davranışının otoritesi **Concept Lifecycle**'dır (anayasa §7.5); glossary onu **devralır**, yeniden tanımlamaz. Bu, 10 yıl sonra alias'ların kontrolden çıkmasını (Q3) **yapısal olarak** engeller.

### 6.1 Alias Değişmezleri

| # | Kural | Kaynak |
|---|-------|--------|
| A1 | Alias **tek sıçramada** kanonik Concept'e çözülür; **alias → alias zinciri MUST NOT** (zincir yasağı) | anayasa §7.5 redirect tek-sıçrama |
| A2 | Redirect grafiği **çevrimsiz (acyclic)** olmalı | anayasa §7.5 / Validation `M-09` |
| A3 | Bir Concept `Merge` edildiğinde, kaybeden Concept'in tüm yüzey formları kazanan Concept'e **redirect** olur (tek sıçrama) | anayasa §7.5 Merge |
| A4 | `Deprecated` alias **silinmez**; deprecation durumu **Registry'de** işaretlenir (glossary saklamaz, okur — §4.1 v1.1), yeni içerikte kullanılamaz, eski referanslar için çözülebilir kalır | anayasa §19.3 (silme yok) |
| A5 | Yeni alias eklemek/kaldırmak yalnızca **Governance kaydıyla** | anayasa §18.4 |
| A6 | Kanonik ad **alias olamaz**; alias **kanonik olamaz** (rol karışması yasağı) | Editorial §4.2 |

### 6.2 10-Yıl Güvenliği (Alias Kontrolden Çıkar mı?)

Alias'lar kontrolden **çıkmaz**, çünkü: (a) zincir yasağı (A1) + acyclic (A2) çözümü daima **O(1), tek sıçrama** tutar; (b) tüm mutasyonlar Concept Lifecycle operasyonudur ve Governance-kayıtlıdır (A5); (c) hiçbir şey silinmez, izlenebilirlik korunur (A4). Böylece "10 yıl sonra kimse alias'ın neyi işaret ettiğini bilmiyor" senaryosu oluşmaz.

### 6.3 Redirect / Merge / Split / Deprecate Eşlemesi (Concept Lifecycle → Glossary)

| Concept Lifecycle op (anayasa §7.5) | Glossary etkisi |
|-------------------------------------|-----------------|
| **Rename** | Concept ID sabit; eski kanonik ad `alias`'a düşer; glossary `concept_ref` **değişmez** (ID sabit) |
| **Merge** | Kaybeden Concept'in yüzey formları kazanan ID'ye redirect (tek sıçrama; **Registry-yönetimli**, glossary okur) |
| **Split** | Her yüzey formu **elle** doğru yeni Concept'e atanır (otomatik atama **MUST NOT**; anlam ayrımı insan kararı) |
| **Deprecate** | İlgili yüzey formlarının deprecation durumu **Registry'de** işaretlenir (glossary okur); yeni içerikte kullanılamaz |
| **Redirect** | Redirect **yalnızca Registry tarafından** yönetilir (anayasa §7.5); glossary `redirect_target` **saklamaz**. Çözümleme: glossary `concept_ref`'i verir, redirect (tek sıçrama, acyclic) Registry'den okunur (RT2-03) |
| **Alias** | Yeni alias `role=alias` ile eklenir; kanonik adı geçersizleştirmez |

## 7. Locale / Scope / i18n Genişleme Noktası

### 7.1 Model: Terim Yerel, Concept Yerel-Bağımsız

Çok-dil/audience için doğru mimari zaten anayasada rezerve edilmiştir (`scope` extension point, §21.4). Glossary bu modele uyar; **bugün i18n implement etmez** (YAGNI), yalnızca kırılmayacak biçimde yapılanır:

> **Değişmez:** **Concept ID yerel-bağımsızdır (locale-neutral)**; bir kavram tüm scope'larda aynı kimliktir. **Yüzey terim, o Concept'in scope'a bağlı yerel formudur.** Yani bir Concept'in birden çok scope'ta birden çok yüzey formu olabilir; ama hepsi **aynı** Concept ID'ye çözülür.

**7.1.1** Her glossary girdisi bir `scope` taşır (bugün sabit: `KPSS / tr-TR`). Yeni bir scope (locale/audience) eklendiğinde, aynı Concept ID için yeni scope'lu yüzey formları eklenir; **mevcut yapı değişmez** (extension point).
**7.1.2** Olgular (Fact Node) yerel-bağımsızdır (Block Types §5.9 / AIContract §3.8 ruhu); glossary yalnızca *sunum terimini* scope'lar, olguyu değil.
**7.1.3** Bu model, i18n'i **kırmadan** mümkün kılar: gelecekte `en-US` scope eklenirse, `concept:enlem` için `surface_term="latitude", scope="…/en-US"` eklenir; Concept ID ve tüm ilişkiler/olgular sabit kalır.

### 7.2 Scope Fallback (Parent Scope) — Bilinçli Olarak YOK (RT2-04)

Bir scope-fallback (parent scope) mekanizması — bir terim `scope` içinde bulunamazsa üst/varsayılan scope'a düşme — **bu belgede sağlanmaz ve gerekli değildir**:

- **Bugün gereksiz:** Tek scope (`KPSS / tr-TR`) vardır; fallback'in düşeceği bir üst scope yoktur.
- **YAGNI / KISS:** Fallback, henüz var olmayan çok-scope i18n için erken makine kurmaktır; §21.4 extension point'i **implement etmeden** rezerve etme ilkesiyle çelişir.
- **Mimari olarak riskli:** Sessiz cross-locale fallback, yanlış-audience çözümü üretebilir (ör. `en-US`'te eksik bir terimin sessizce tr-TR karşılığına düşmesi). **Eksik scope'lu terim, doldurulması gereken açık bir boşluktur** (explicit gap), sessizce çözülecek bir durum değil.

**7.2.1** Çok-scope ihtiyacı gerçekten doğduğunda, fallback *gerekip gerekmediği* o noktada bir **Governance kararıdır**; varsayılan tutum "fallback yok, eksik terim = açık boşluk"tur. Bugün ekleme yapılmaz.

## 8. AI ve Terminoloji Zorlama Sınırı

### 8.1 Glossary Zorlayıcı Değildir; Veri Sağlayıcıdır

Bir AI Agent aynı kavramı başka ifadeyle üretmeye çalışırsa (Q6), bunu **glossary tek başına engelleyemez** — glossary pasif bir eşlemedir, generation'ı denetlemez. Gerçek guardrail dağıtıktır:

| Katman | Rolü (terim zorlama) |
|--------|----------------------|
| **Glossary** | Alias → kanonik eşlemesini **veri olarak** sağlar |
| **AI Authoring Contract** (§5/§17) | AI'ın kanonik terim kullanmasını **zorunlu kılar** (MUST) |
| **Validation** (`M-04`, `EG · TERM`) | Kanonik-olmayan/Registry-dışı terimi **yakalar/reddeder** |
| **Human Review** (Editorial §11.2) | Kalan sapmayı **yargıyla** çözer |

**8.1.1** Glossary **MUST NOT** "terim zorlayıcı" olarak konumlanır; o, yukarıdaki zorlayıcıların **girdisidir**.
**8.1.2 Kayıtlı alias vs yeni paraphrase (dürüst sınır).** Glossary yalnızca **kayıtlı** alias'ları tanır. AI **yeni** bir ifade (kayıtlı olmayan paraphrase) üretirse, glossary bunu **doğrudan yakalayamaz**; yakalama şu yolla olur: (a) ifade Registry'de olmayan bir kavrama işaret ediyorsa `M-04` reddeder; (b) mevcut bir kavramın yeni yüzey formu ise, insan review yakalar ve — meşruysa — Governance onayıyla **alias olarak eklenir**. Glossary bir **semantic-equivalence motoru değildir**; keyfî paraphrase'i çözmek anlamsal aramaya/insana aittir (§9). Bu sınırı aşmak (glossary'yi anlam-eşleyici sanmak) bir mimari hatadır.

## 9. Search / RAG / Vector Sınırı

### 9.1 Tamamlayıcı, Örtüşmez

Glossary (leksik, deterministik) ile Semantic Search / RAG / Vector (anlamsal, olasılıksal) **farklı sorumluluk alanlarındadır** ve **örtüşmemelidir** (Q7):

| Sistem | Doğası | Görevi |
|--------|--------|--------|
| **Glossary** | Leksik, deterministik, O(1) lookup | "Bu yüzey form hangi Concept?" |
| **Semantic/Vector Search** | Anlamsal, olasılıksal | "Bu sorguya *benzer* içerik ne?" |
| **RAG** | Retrieval + generation | Grounding Set'i toplar (AIContract §3) |

**9.1.1** Vector benzerliği **MUST NOT** glossary'ye otomatik alias **yazar**; olasılıksal sinyal, küratörlü/deterministik alias setini kirletir (drift). Vector arama yalnızca insana **aday alias önerebilir**; kayıt Governance kararıyla olur (§6 A5).
**9.1.2** Glossary **MUST NOT** anlamsal benzerlik/arama yapmaya çalışır; o retrieval katmanınındır. Glossary anlamsal aramaya **girdi** (kanonik terim genişletme) sağlayabilir, ama onun **yerine geçmez**.
**9.1.3** RAG grounding'i (AIContract §3.8) **Fact Node/Concept**'e izlenir; glossary yalnızca terim çözümü sağlar, grounding otoritesi değildir.

## 10. Ölçek: Spesifikasyon vs Veri Ayrımı

### 10.1 Bu Belge Spesifikasyondur; Girdiler Veridir

100.000+ blok ve 1.000.000+ Fact Node ölçeğinde (Q9), **bu markdown belgesi glossary VERİSİNİ tutmaz** — modelini ve kurallarını tutar. Gerçek yüzey-terim ↔ Concept ID eşlemesi, Governance-sahipli, **versiyonlanmış bir indeks deposunda** yaşar (Editorial blacklist register'ı ve Validation `VAL-####` register'ıyla aynı desen).

**10.1.1** Binlerce/milyonlarca terim girdisi bir markdown dosyasında tutulmaz (merge çakışması, sorgulanamazlık, drift). Bu ayrım **MUST**'tır: belge = kural, indeks = veri.
**10.1.2** Terim çözümü tasarım gereği **O(1) lookup**'tır (indeks); ölçekte darboğaz oluşturmaz. Tek-sıçrama alias (§6 A1) çözümü sabit-zaman tutar.
**10.1.3** Editör deneyimi: yeni terim/alias ekleme, indeks üzerinde Governance-akışıyla yapılır; belge (kural) nadiren değişir. AI: kanonik terim çözümünü indeksten O(1) alır.
**10.1.4 Ölçek darboğazı analizi (dürüst):** Darboğaz riski glossary'de **değil**, onu *yanlış kullanmakta*dır — ör. glossary'yi anlamsal aramaya zorlamak (§9) veya veriyi belgeye gömmek (§10.1). Doğru kullanımda (leksik indeks) glossary ölçeğin en ucuz katmanıdır.

## 11. Governance, Lifecycle, Change Management

**11.1** Glossary girdilerinin (indeks verisi) sahibi, ilgili **Domain Owner + Governance**'tır (anayasa §18; Editorial §11.3). Bir kavramın kanonik adının otoritesi Concept Registry'dedir; glossary yalnızca yüzey eşlemesini yönetir.
**11.2** Tüm alias/redirect/deprecate mutasyonları **Concept Lifecycle** (anayasa §7.5) operasyonlarıdır ve Governance-kayıtlıdır; glossary bağımsız mutasyon **MUST NOT** yapar.
**11.3** Concept Registry'de bir kavram değişince (Rename/Merge/Split/Deprecate), fan-out (anayasa §19.6) ile glossary indeksi güncellenir; glossary **kaynağı izler**, kaynak olmaz.
**11.4** Bu belge (spesifikasyon) semantik sürümlenir; indeks verisi ayrı versiyonlanır (§10). "Hangi içerik hangi terim-çözümüyle üretildi" Version Pinning (anayasa §9.4) ile izlenebilir.

## 12. Mimari İnceleme (Red Team Bulguları)

Bu bölüm, belgenin **onaylanması için değil**, 100.000+ blok / 1.000.000+ Fact Node / 10 yıllık yaşam döngüsünde sistemi **kıracak** mimari hataları bulmak için yapılan acımasız incelemedir. İnceleme, iskeletin (boş glossary) *mimari rolü* üzerinden yapıldı; bulunan her kırılma noktası, yukarıdaki §1–§11 kurallarıyla **yapısal olarak** kapatıldı. Her bulgu ilgili kullanıcı sorusunu (Q#) kapsar.

> **En önemli tespit:** İskelet hâlde glossary **tanımsızdı**, ama diğer beş belge onu bir "terim otoritesi" olarak *zaten referanslıyordu* (Editorial §4.2). Tanımsız-ama-otoriteli bir bileşen, bu setteki **en büyük tek kırılma riskiydi**: glossary sessizce Concept Registry'nin işini üstlenip SSoT'u eritebilirdi. Aşağıdaki bulgular bunu ve ilişkili riskleri kapatır.

---

**F-01 — Tanımsız-Ama-Otoriteli Glossary (Ownership Ambiguity)**
- **Priority:** Critical
- **Category:** SSoT / Ownership
- **Problem:** Editorial §4.2 terim otoritesini "Concept Registry/Terminology_Glossary" olarak *ikili* gösteriyor; glossary tanımsız olduğundan hangisinin otorite olduğu belirsiz.
- **Why it matters:** İkili otorite → editör/AI hangi kaynağa güveneceğini bilemez → terim sapması ve çelişki.
- **Long-term impact:** 10 yılda iki "terim gerçeği" birbirinden uzaklaşır; SSoT erir.
- **Recommendation:** Glossary'yi **Concept Registry'ye tabi, tamamen leksik bir projeksiyon** olarak tanımla; anlam otoritesi **yalnızca** Registry (§Kaynak Otorite tablosu, §3).
- **Expected benefit:** Tek anlam otoritesi; ikili-otorite belirsizliği yapısal olarak biter.
- **Decision:** **ACCEPT** (uygulandı: front matter + §3).

**F-02 — Anlam Sızması (Meaning Creep → SSoT İhlali)** — *Q1, Q8*
- **Priority:** Critical
- **Category:** SSoT / DRY
- **Problem:** Geleneksel bir glossary "terim + **tanım**" tutar. Bu mimaride tanım Concept Registry/Fact Node'a aittir. Glossary tanım tutarsa **ikinci anlam kaynağı** doğar.
- **Why it matters:** İki anlam kaynağı kaçınılmaz olarak çelişir (SSoT'un tam ihlali).
- **Long-term impact:** Registry ile glossary tanımları saatler/yıllar içinde ayrışır; hangisinin doğru olduğu bilinemez.
- **Recommendation:** Glossary **hiçbir anlam/tanım/ilişki/olgu tutmaz**; yalnızca terim → Concept ID (§4.2 YASAK alanlar). "Names, not meanings."
- **Expected benefit:** Anlam yönetimi tek katmanda (Registry); glossary anlam yönetemeyeceği için SSoT **yapısal olarak** korunur.
- **Decision:** **ACCEPT** (uygulandı: §4.2).

**F-03 — Rol Karışması (Glossary / Registry / KG / Fact Node)** — *Q2*
- **Priority:** High
- **Category:** Architecture / Separation of Concerns
- **Problem:** Glossary'nin görevi tanımsızken kolayca Registry (anlam), KG (ilişki) veya Fact Node (olgu) işine kayabilir.
- **Why it matters:** Örtüşen sorumluluklar çoğaltma, drift ve belirsiz sahiplik üretir.
- **Long-term impact:** Katmanlar birbirine karışınca hiçbir değişiklik güvenle yapılamaz; bakım felç olur.
- **Recommendation:** Katı **sorumluluk matrisi** (§3): glossary en ince katman; ilişki/anlam/olgu/benzerlik **MUST NOT**.
- **Expected benefit:** Her katman tek sorumluluk; değişiklikler izole ve güvenli.
- **Decision:** **ACCEPT** (uygulandı: §3).

**F-04 — Eşadlılık / Anlam Kayması (One-Term-One-Concept yanılgısı)** — *Q4*
- **Priority:** High
- **Category:** Knowledge Modeling
- **Problem:** "Her terim tek Concept'e bağlı" varsayımı gerçek dile aykırıdır (eşadlılık: "kök" Matematik vs Türkçe). Naif model ya homonymi kıramaz ya da anlamı yanlış Concept'e bağlar.
- **Why it matters:** Yanlış eşleme → yanlış grounding → yanlış içerik/quiz.
- **Long-term impact:** Alanlar büyüdükçe eşadlı çakışmalar artar; sessiz yanlış-eşlemeler birikir.
- **Recommendation:** Anahtar `(surface_term, scope, subject_context)`; global tek-Concept **değil**, bağlam-içi tek-Concept (§5). Asıl tehlike (anlamın Concept'ler arası kayması) yalnızca Concept Lifecycle ile değişir (§5.2).
- **Expected benefit:** Meşru eşadlılık desteklenir; anlam kayması Lifecycle-dışı **MUST NOT**.
- **Decision:** **ACCEPT** (uygulandı: §5).

**F-05 — Alias Kontrolden Çıkması (10-Yıl)** — *Q3*
- **Priority:** High
- **Category:** Lifecycle / Governance
- **Problem:** Kısıtsız alias → alias→alias zincirleri, döngüler, öksüz/deprecated karmaşası.
- **Why it matters:** Çözülemeyen/çevrimli alias, terim çözümünü belirsiz ve yavaş yapar.
- **Long-term impact:** 10 yılda "bu alias neydi?" cevaplanamaz; leksik katman çöker.
- **Recommendation:** Alias'ı **Concept Lifecycle**'a (anayasa §7.5) bağla: tek-sıçrama (zincir yasağı), acyclic, silme-yok, Governance-kayıtlı (§6 A1–A6).
- **Expected benefit:** Alias çözümü daima O(1); izlenebilir; kontrolden çıkamaz.
- **Decision:** **ACCEPT** (uygulandı: §6 — yeni mekanizma değil, mevcut Lifecycle'ın devralınması).

**F-06 — AI Paraphrase'i Glossary Engelleyemez** — *Q6*
- **Priority:** High
- **Category:** AI / Enforcement Boundary
- **Problem:** Glossary'nin AI'ın paraphrase üretimini engellediği sanılabilir; oysa glossary pasif bir eşlemedir, generation denetlemez.
- **Why it matters:** Yanlış beklenti → gerçek guardrail (AI Contract + Validation) ihmal edilir → sapma sızar.
- **Long-term impact:** "Glossary hallederdi" varsayımıyla enforcement zayıflar; terminoloji sapması birikir.
- **Recommendation:** Glossary'yi **veri sağlayıcı** olarak sınırla; zorlama AI Contract §5/§17 + Validation `M-04`/`EG · TERM` + insan review'da (§8). Kayıtlı-alias vs yeni-paraphrase sınırını dürüstçe belirt (§8.1.2).
- **Expected benefit:** Doğru katmanda enforcement; glossary'ye yapamayacağı iş yüklenmez.
- **Decision:** **ACCEPT** (uygulandı: §8).

**F-07 — Search / RAG / Vector Sorumluluk Örtüşmesi** — *Q7*
- **Priority:** High
- **Category:** Architecture / Retrieval
- **Problem:** Glossary (leksik/deterministik) ile vector/RAG (anlamsal/olasılıksal) karıştırılırsa; ya glossary anlamsal aramaya zorlanır ya da vector benzerliği otomatik alias yazıp küratörlü seti kirletir.
- **Why it matters:** Olasılıksal sinyalin deterministik indekse sızması drift ve yanlış-pozitif üretir.
- **Long-term impact:** Alias seti gürültüyle dolar; leksik determinizm bozulur; arama güvenilmez olur.
- **Recommendation:** Katı sınır (§9): glossary anlamsal arama **yapmaz**; vector **otomatik alias yazmaz** (yalnızca insana aday önerir, Governance kaydeder).
- **Expected benefit:** Deterministik leksik katman temiz kalır; retrieval tamamlayıcı olur, örtüşmez.
- **Decision:** **PARTIAL ACCEPT** — Örtüşme *iddiası* reddedildi (sistemler tamamlayıcıdır, doğaları farklı); ancak *yanlış kullanım* riski gerçek olduğundan sınır kuralları eklendi (§9.1.1–9.1.3).

**F-08 — Ölçekte Spesifikasyon/Veri Karışması** — *Q9*
- **Priority:** Medium
- **Category:** Scalability / Maintainability
- **Problem:** Glossary verisini (binlerce/milyonlarca terim) bu markdown'da tutmak; merge çakışması, sorgulanamazlık, drift.
- **Why it matters:** Markdown veri deposu ölçekte kullanılamaz; editör/AI/arama tıkanır.
- **Long-term impact:** Belge şişer, çatallanır; terim çözümü yavaşlar; bakım imkânsızlaşır.
- **Recommendation:** Belge = **kural/model**; girdiler = ayrı **versiyonlanmış indeks deposu** (§10). Çözüm O(1) lookup.
- **Expected benefit:** Ölçek darboğazı oluşmaz; glossary ölçeğin en ucuz katmanı olur.
- **Decision:** **ACCEPT** (uygulandı: §10).

**F-09 — Locale/i18n'in Mimariyi Kırma Riski** — *Q5*
- **Priority:** Medium
- **Category:** Future-Proofing / i18n
- **Problem:** Glossary bugünden tr-TR'ye sabitlenirse, gelecekte locale eklemek yapıyı kırar; erken tam-i18n ise over-engineering.
- **Why it matters:** İki uç da zararlı: ya gelecekte kırılır ya bugün gereksiz karmaşıklık.
- **Long-term impact:** Yanlış model, çok-dil geçişini pahalı/kırıcı yapar.
- **Recommendation:** `scope` extension point (anayasa §21.4): Concept ID **yerel-bağımsız**, yüzey terim **scope'lu**; bugün implement etme, yapıyı aç (§7).
- **Expected benefit:** Gelecekte locale, Concept/ilişki/olgu katmanını **kırmadan** eklenir; bugün YAGNI korunur.
- **Decision:** **PARTIAL ACCEPT** — Model eklendi (rezerve), tam i18n **implement edilmedi**.

**F-10 — DRY: Kanonik Ad/Tanım Çoğaltması**
- **Priority:** Medium
- **Category:** DRY / SSoT
- **Problem:** Glossary kanonik adı/tanımı Registry'den kopyalarsa iki kopya doğar; Rename'de biri güncellenmez.
- **Why it matters:** Kopya, kaçınılmaz drift kaynağıdır.
- **Long-term impact:** Registry ile glossary adları ayrışır; hangi ad doğru bilinemez.
- **Recommendation:** Glossary yalnızca `concept_ref` tutar; kanonik ad/tanım Registry'den **okunur**, kopyalanmaz (§4.3).
- **Expected benefit:** Rename tek yerde; glossary'de düzeltilecek kopya yok.
- **Decision:** **ACCEPT** (uygulandı: §4.3).

### 12.1 Karar Özeti

| Bulgu | Q | Priority | Karar |
|-------|---|----------|-------|
| F-01 Tanımsız-otoriteli glossary | — | Critical | ACCEPT |
| F-02 Anlam sızması (SSoT) | Q1, Q8 | Critical | ACCEPT |
| F-03 Rol karışması | Q2 | High | ACCEPT |
| F-04 Eşadlılık / anlam kayması | Q4 | High | ACCEPT |
| F-05 Alias 10-yıl kontrolü | Q3 | High | ACCEPT |
| F-06 AI paraphrase sınırı | Q6 | High | ACCEPT |
| F-07 Search/RAG/Vector sınırı | Q7 | High | PARTIAL |
| F-08 Ölçek: spec/veri ayrımı | Q9 | Medium | ACCEPT |
| F-09 Locale/i18n | Q5 | Medium | PARTIAL |
| F-10 DRY: ad/tanım çoğaltma | — | Medium | ACCEPT |

### 12.2 Genel Sonuç (Acımasız Değerlendirme)

**En kritik iki kırılma** (F-01, F-02) aynı köke iner: **glossary anlam yönetmeye başlarsa SSoT çöker.** Bu belge, glossary'yi *yapısal olarak* anlam yönetemeyecek biçimde sınırlayarak (yalnızca `surface_term → concept_ref`, anlam alanları YASAK) bu kökü kapatır. Kullanıcının 8. sorusunun cevabı nettir: **glossary yalnızca isim yönetir, anlam yönetmez; dolayısıyla SSoT bozulmaz** — ama ancak §4.2 YASAK alanları ve §3 rol ayrımı **uygulandığı** için. Naif bir glossary (tanım tutan) bu setteki en sinsi SSoT-yıkıcısı olurdu; bu belge onu engeller. Diğer bulgular (alias, eşadlılık, ölçek, i18n, AI, RAG) ikincil kırılma noktalarını kapatır ve hiçbiri yeni mimari icat etmez — hepsi mevcut Concept Registry / Concept Lifecycle / scope / Validation mimarisini **devralır**.

### 12.3 İkinci Mimari Denetim (Gemini, RT2) — v1.1

Bu alt bölüm, ikinci bağımsız denetimin (Gemini) dört bulgusunu değerlendirir. Bulgular körü körüne kabul edilmedi; her biri SSoT/DRY/Knowledge Graph/Concept Registry otoritesi/YAGNI/KISS/geriye-dönük-uyum ilkeleriyle test edildi. Sonuç: **2 ACCEPT, 2 REJECT** — kabul edilen ikisi glossary'yi *daha ince* (daha saf leksik) yaparken, reddedilen ikisi determinizmi bozar veya YAGNI'yi ihlal ederdi.

#### 12.3.1 Decision Table

| # | Bulgu | Karar | Tek cümlelik gerekçe |
|---|-------|-------|----------------------|
| RT2-01 | Homonym'de `subject_context` yerine `List<ConceptID>` + disambiguation'ı Semantic/RAG'a bırak | **REJECT** | Terim çözümünü olasılıksal yapar; belirlenimciliği ve katman ayrımını (§9/F-07) kırar. |
| RT2-02 | `lifecycle_status` alanını Glossary'den kaldır, yalnızca Registry'den oku | **ACCEPT** | Lifecycle durumu Registry'nin SSoT'udur; alan çoğaltmaydı → DRY/SSoT ihlali riski kaldırıldı. |
| RT2-03 | `redirect_target` alanını kaldır, redirect'i yalnızca Registry yönetsin | **ACCEPT** | Redirect Concept Lifecycle'a (Registry) aittir; alan çoğaltmaydı → kaldırıldı. |
| RT2-04 | Scope fallback (parent scope) mekanizması | **REJECT** | Tek scope'ta gereksiz; erken i18n = YAGNI/KISS ihlali; sessiz fallback yanlış-audience riski. |

#### 12.3.2 Ayrıntılı Teknik Gerekçeler

**RT2-01 → REJECT.** *Gerekçe:* Sistemin çekirdeği **deterministik** terim çözümüdür. `List<ConceptID>` döndürüp disambiguation'ı olasılıksal RAG'a bırakmak, çözümü belirlenimsiz yapar ve deterministik-leksik katmanı olasılıksal-retrieval katmanına *bağımlı* kılar — bu tam olarak §9/F-07'de yasakladığım katman terslenmesidir. `subject_context` ise anlam değil, sistemde zaten var olan **yapısal** bir boyuttur (her bloğun `subject`'i); onunla çözüm deterministik ve öz-yeterlidir. *Mimari etki:* Öneri grounding izlenebilirliğini ve belirlenimciliği zayıflatırdı. *Alternatif (kabul edilen):* `(term, scope, subject)` deterministik çözüm korunur; intra-subject artık belirsizlik varsa bu bir *hata*dır, authoring'de deterministik çözülür (§5.3), RAG'a devredilmez. *Geriye uyum:* Değişiklik yok (mevcut model korundu).

**RT2-02 → ACCEPT.** *Gerekçe:* Bir kavramın/alias'ın lifecycle durumu (active/deprecated) Concept Lifecycle'ın (anayasa §7.5) parçasıdır ve Concept Registry'nin **SSoT'una** aittir. Glossary'de `lifecycle_status` saklamak, Registry durumunu **çoğaltmak** demekti (kendi §4.3 DRY kuralımın ve F-10'un ihlali) ve "Registry'de deprecate ama glossary'de active" drift'i üretebilirdi. *Uygulama:* Alan kaldırıldı; glossary durumu çözümleme anında Registry'den **okur** (§4.1 notu, §6.1 A4, §6.3). *Mimari etki:* DRY/SSoT güçlendi; drift kaynağı yapısal olarak yok edildi. *Geriye uyum:* Alan hiç üretimde değildi (v1.0.0 yeni yayındı); tam uyumlu.

**RT2-03 → ACCEPT.** *Gerekçe:* Redirect bir Concept Lifecycle operasyonudur ve Registry'ye aittir. Glossary'de `redirect_target` saklamak Registry redirect durumunu çoğaltırdı (drift). Doğru mekanik: glossary `concept_ref`'i verir; redirect (tek sıçrama, acyclic) **Registry'den okunur**; merge'de glossary mutasyonu bile gerekmez (daha az fan-out). *Uygulama:* Alan kaldırıldı; §6.3 Redirect/Merge satırları Registry-yönetimli olarak güncellendi. *Mimari etki:* Concept Registry tek redirect otoritesi; DRY korundu. *Geriye uyum:* Tam uyumlu (alan üretimde değildi).

**RT2-04 → REJECT.** *Gerekçe:* Scope fallback bugün **anlamsızdır** (tek scope). Şimdi eklemek, henüz var olmayan çok-scope i18n için erken makine kurmaktır (YAGNI/KISS ihlali; §21.4 "rezerve et, implement etme" ilkesiyle çelişir). Ayrıca sessiz cross-locale fallback **yanlış-audience** çözümü üretebilir; eksik scope'lu terim doldurulması gereken *açık boşluk*tur, sessizce çözülmemeli. *Uygulama:* §7.2 ile fallback'in bilinçli olarak sağlanmadığı kaydedildi; gerçek ihtiyaç doğarsa Governance kararı. *Mimari etki:* Kapsam genişlemedi; leksik katman ince kaldı.

#### 12.3.3 Reddedilen Öneriler (Özet)

| Reddedilen | Neden |
|------------|-------|
| Homonym'i `List<ConceptID>` + RAG disambiguation ile çözmek (RT2-01) | Belirlenimcilik kaybı + katman terslenmesi (§9/F-07); grounding zayıflar. |
| Scope fallback (parent scope) eklemek (RT2-04) | YAGNI/KISS; tek scope'ta gereksiz; sessiz fallback yanlış-audience üretir. |

#### 12.3.4 Tutarlılık Doğrulaması (RT2 sonrası)

- **Concept Registry tek ontolojik otorite:** RT2-02/03 lifecycle+redirect'i tamamen Registry'ye devrederek bu ilkeyi **güçlendirdi**.
- **SSoT/DRY:** İki çoğaltma alanı (lifecycle_status, redirect_target) kaldırıldı; kalan alanların hiçbiri Registry'yi çoğaltmıyor.
- **Knowledge Graph bozulmadı:** Glossary hâlâ ilişki tutmuyor; redirect/lifecycle Registry/Lifecycle katmanında.
- **Determinizm:** RT2-01 reddi, terim çözümünü deterministik tuttu.
- **Geriye dönük uyum:** Kaldırılan alanlar üretimde olmayan (v1.0.0) çoğaltma alanlarıydı; uyum tam.
- **Yeni özellik/kapsam yok:** İki ACCEPT *alan kaldırma* (sadeleştirme); iki REJECT *ekleme yapmama*. Kapsam genişlemedi.

## 13. Changelog

**Sürüm 1.1.0 — İkinci (Gemini) mimari denetiminin entegrasyonu (DRY/SSoT sertleştirmesi).**

*Değiştirilenler:*
- §4.1 girdi modelinden `lifecycle_status` (RT2-02) ve `redirect_target` (RT2-03) **kaldırıldı**; bu durumlar Concept Registry'den okunur (saklanmaz).
- §4.3 DRY kuralı lifecycle/redirect'i de kapsayacak şekilde genişletildi.
- §6.1 A4, §6.3 (Merge/Deprecate/Redirect satırları): durum/redirect Registry-yönetimli olarak güncellendi.
- §5.3 eklendi: çözümleme deterministik; List+RAG disambiguation reddi (RT2-01).
- §7.2 eklendi: scope fallback bilinçli olarak yok (RT2-04).
- §12.3 eklendi: RT2 decision table + gerekçeler + reddedilenler + tutarlılık doğrulaması.
- Kontrol tablosu: Sürüm 1.0.0 → 1.1.0.

*Çıkarılanlar:* `lifecycle_status`, `redirect_target` alanları (çoğaltma; Registry SSoT'una devredildi). Hiçbir kural/mimari geri alınmadı; değişiklikler DRY/SSoT sadeleştirmesidir ve geriye dönük uyumludur.

**Sürüm 1.0.0 — İskeletten mimari-incelemeyle-sertleştirilmiş ilk yayın.**

*Bağlam:* Yüklenen dosya boş iskeletti; ancak diğer beş belge onu "terim otoritesi" olarak referanslıyordu. Bu sürüm, glossary'yi **acımasız bir mimari inceleme** (§12) rehberliğinde, sistemi kırmayacak biçimde tanımlar.

*Eklenenler:*
- "Names, Not Meanings" temel ilkesi; Concept Registry'ye tabiyet; kaynak-otorite tablosu.
- §3 rol ayrımı (Glossary/Registry/KG/Fact Node/RAG sorumluluk matrisi).
- §4 girdi modeli (izin verilen alanlar + **YASAK anlam alanları**).
- §5 `(term, scope, subject)` bağı ve eşadlılık.
- §6 alias yönetişimi (Concept Lifecycle'a bağlı; tek-sıçrama, acyclic, silme-yok).
- §7 locale/scope extension point (rezerve, implement edilmedi).
- §8 AI enforcement sınırı (glossary veri sağlar, zorlamaz).
- §9 Search/RAG/Vector sınırı (tamamlayıcı, örtüşmez; otomatik-alias yazma yasağı).
- §10 spesifikasyon/veri ayrımı (ölçek).
- §11 governance/lifecycle/change management.
- §12 Mimari İnceleme (10 bulgu, 8 ACCEPT / 2 PARTIAL) + karar özeti.

*Tasarım kararları:*
- **Yeni özellik/mimari icat edilmedi:** Alias, lifecycle, scope, doğrulama — hepsi mevcut belgelerden devralındı.
- **SSoT/DRY korundu:** Glossary anlam/tanım/ilişki/olgu tutmaz; kanonik ad Registry'den okunur.
- Glossary VERİSİ bu belgede tutulmaz (spec ≠ veri); belge kuralı tanımlar.

*Çıkarılanlar:* Yok (ilk yayın).

## 14. İlgili Dokümanlar

Teknik-eksen öncelik sırası **Content Specification §1.6**'da tanımlıdır (SSoT); bu belge o sırayı çoğaltmaz, yalnızca ona atıf verir (DRY). Çelişkide §1.6'nın bağlayıcı sırası uygulanır.

- [Content_Specification.md](./Content_Specification.md) — Concept Registry (§7, SSoT), Concept Lifecycle (§7.5), Fact Node (§4.5), Knowledge Graph (§6), scope (§21.4) otoritesi.
- [Block_Types.md](./Block_Types.md) — Canonical Fact / Contextual Data ayrımı (§5.9), Fact Node granülerliği.
- [Editorial_Guidelines.md](./Editorial_Guidelines.md) — Terminoloji kullanım disiplini (§4.2), terminoloji sapması önleme (§13.2).
- [AI_Authoring_Contract.md](./AI_Authoring_Contract.md) — Kanonik terim kullanımı (§5/§17), grounding (§3).
- [Validation_Rules.md](./Validation_Rules.md) — Terim doğrulama (`M-04`, `EG · TERM`), Concept Lifecycle doğrulama (`M-09`).

### Belge Bakım Notu

Bu belge, Concept Registry'ye **tabidir ve onu izler** (fan-out, anayasa §19.6). Glossary hiçbir zaman bir kavramın *anlamı* için otorite değildir; yalnızca *isimlerinin* leksik indeksidir. Uyuşmazlıkta daima Concept Registry kazanır.

---


---

## Changelog (1.1.0 → 1.1.1)

- **[FIX/SSoT+DRY] SYS-05:** §14 İlgili Dokümanlar'daki çoğaltılmış öncelik listesi ((1) Content Specification … (6) bu belge) **kaldırıldı**; yerine Content Specification §1.6'ya **saf atıf** kondu. *Gerekçe:* Teknik-eksen öncelik sırasının SSoT'u §1.6'dır ve v1.0.0'dan beri değişmemiştir; bu belgedeki yerel kopya ondan sapmıştı. Belge zaten "üst belge kazanır" dediği için kopya **de jure hükümsüzdü** — silinmesi davranış değiştirmez, yalnızca SSoT'a döner (DRY).
- **[FIX/LINK] SYS-02:** Content Specification bağlantısı sürümden arındırılmış dosya adına (`Content_Specification.md`) düzeltildi.
- **[VER] 1.1.0 → 1.1.1 (PATCH):** Hiçbir normatif kural eklenmedi, kaldırılmadı veya anlamı değiştirilmedi; yalnızca hükümsüz çoğaltma temizliği.

*Terminology Glossary v1.1.1 — Son.*


