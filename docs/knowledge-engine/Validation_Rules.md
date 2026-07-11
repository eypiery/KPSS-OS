# Validation Rules

> **Belge Sınıfı:** Normatif Doğrulama Kayıt Defteri (Validation Registry / SSoT)
> **Bu belge nedir:** Knowledge Engine'in **tüm** doğrulama kurallarının tek otoritesi (SSoT). Dört ana belgedeki (Content Specification, Block Types, Editorial Guidelines, AI Authoring Contract) doğrulama kurallarını **tek yerde toplar, numaralandırır, standardize eder, seviyelere ayırır ve çakışmaları yönetir**.
> **Bu belge ne yapmaz:** **Yeni doğrulama kuralı üretmez.** Kod, JSON, regex veya implementasyon içermez. Kural içeriğini **çoğaltmaz** — normatif tanım her zaman kaynak belgede kalır; bu belge doğrulama *metadata*'sını (seviye, kategori, şiddet, sahip, çalışma sırası, kimlik) ve kanonik ID eşlemesini sağlar.

---

## Doküman Kontrol Bilgileri

| Alan | Değer |
|------|-------|
| Belge Adı | Validation Rules |
| Sürüm | 1.1.1 |
| Önceki Sürüm | 1.1.0 |
| Bu Sürümün Kapsamı | Dördüncü (Gemini) mimari denetiminin değerlendirilmesi; immutable audit ID, fiziksel-bütünlük override yasağı, iki-fazlı hybrid validation, dependency-aware short-circuit ve "Zero New Rules" öz-denetimi (bkz. §17.4) |
| Belge Türü | Normatif Doğrulama Kayıt Defteri (Validation SSoT) |
| Bağlı Anayasa Sürümü | Content Specification v1.1.0 |
| Bağlı Block Types Sürümü | Block Types v1.2.0 |
| Bağlı Editorial Sürümü | Editorial Guidelines v1.2.0 |
| Bağlı AI Contract Sürümü | AI Authoring Contract v1.1.0 |
| Kapsam | Tüm validation kurallarının konsolidasyonu, sınıflandırması ve çakışma yönetimi |
| Statü | **Validation mantığının SSoT'u.** Kural *içeriğinin* SSoT'u değildir — o, kaynak belgelere aittir. |
| Değişiklik Politikası | Yalnızca Governance Board onayıyla (anayasa §18.1) |

### Temel İlke: "Sıfır Yeni Kural" (Zero New Rules)

Bu belge **hiçbir yeni doğrulama kuralı icat etmez**. Buradaki her kural, dört kaynak belgeden birine **birebir izlenir** (traceable). Bu belgenin ürettiği tek şey **organizasyon metadata**'sıdır: kanonik ID, seviye, kategori, şiddet, sahip, çalışma sırası ve çakışma çözümü. Bir kuralın *ne olduğu* kaynak belgede tanımlıdır; bu belge *nasıl uygulandığını ve nasıl konumlandığını* standardize eder.

- **DRY:** Kural içeriği tek yerde (kaynak belge) yaşar; bu registry ona **referans** verir, onu **kopyalamaz**. Kural determinantları terse (özet) tutulur; normatif ifade kaynaktadır.
- **SSoT:** Kaynak kod (ör. `M-06`, `FRM-04`, `OC-1`, `F1`) **korunur ve yeniden adlandırılmaz**; registry bu kodları kanonik kimlik olarak kabul eder.
- **Çelişki çözümü:** Aynı kural birden çok belgede geçiyorsa (ör. "cümle ≤35 kelime"), registry ona **tek kanonik sahip** atar; diğer belgelerdeki anımlar *referans* sayılır, ayrı kural sayılmaz (bkz. §10.3).

### Determinizm Zorunluluğu

Bu registry yalnızca **deterministik, ölçülebilir ve test edilebilir** kuralları listeler. Yoruma açık bir kural bu belgeye **giremez**. Bir kaynak kural belirsizse (ör. Content Spec P-02 "İşaretle/Reddet"), registry ona **tek deterministik şiddet** atayarak belirsizliği çözer (bkz. §6.4) — bu, yeni kural üretmek değil, mevcut kuralı *standardize etmektir*. Makine tarafından tam otomatik denetlenemeyen (insan-yargısı gerektiren) kurallar ayrı bir kategori ile (Informational/Manual) işaretlenir ve "deterministik otomasyon" iddiasında bulunulmaz.

---

## İçindekiler

1. [Amaç](#1-amaç)
2. [Scope](#2-scope)
3. [Validation Architecture](#3-validation-architecture)
4. [Validation Levels ve Konsolide Kural Kayıt Defteri](#4-validation-levels-ve-konsolide-kural-kayıt-defteri)
5. [Validation Lifecycle](#5-validation-lifecycle)
6. [Validation Categories](#6-validation-categories)
7. [Rule Naming Convention](#7-rule-naming-convention)
8. [Rule Specification Format](#8-rule-specification-format)
9. [Validation Execution Order](#9-validation-execution-order)
10. [Cross-Document Validation](#10-cross-document-validation)
11. [Error Reporting](#11-error-reporting)
12. [Override Policy](#12-override-policy)
13. [Governance](#13-governance)
14. [Extension Points](#14-extension-points)
15. [Future Validation](#15-future-validation)
16. [Change Management](#16-change-management)
17. [Red Team İncelemesi (Öz-Denetim)](#17-red-team-i̇ncelemesi-öz-denetim)
18. [Changelog](#18-changelog)
19. [İlgili Dokümanlar](#19-i̇lgili-dokümanlar)

---

## 1. Amaç

Bu belge, doğrulama mantığını dört ana belgeden **ayırarak tek bir otoritede toplar**. Amaç: bir içerik biriminin (Block, Page, Fact Node, Concept, AI çıktısı) hangi kuralları geçmesi gerektiğinin, hangi sırayla, hangi şiddette ve kimin sahipliğinde denetleneceğinin **tek, tutarlı ve makine-uygulanabilir** kaynağını sağlamak. Bir doğrulama motoru, bir editör veya bir AI Agent, yalnızca bu belgeyi okuyarak "bu içerik geçerli mi?" sorusunun tüm ölçütlerini ve bu ölçütlerin kaynağını bulabilmelidir.

Doğrulama kuralları dört belgeye **dağılmış** durumdadır; bu, ölçekte (100.000+ blok, çok sayıda AI Agent) üç risk yaratır: (1) aynı kuralın belgeler arası **sürüklenmesi (drift)**; (2) çakışan şiddet/uygulama; (3) motorların hangi kuralı nereden alacağının belirsizliği. Bu belge, kuralları **çoğaltmadan** tek bir sınıflandırma ve çalışma-sırası otoritesinde toplayarak bu riskleri kapatır.

## 2. Scope

### 2.1 Kapsam İçi (In Scope)

Bu belge şunları kapsar: tüm validation kurallarının kanonik ID'lerle konsolide edilmesi; kuralların seviyelere (§4), kategorilere (§6) ve yaşam döngüsü fazlarına (§5) sınıflandırılması; çalışma sırası (§9); belgeler arası doğrulama ilişkisi ve öncelik (§10); hata raporlama sözleşmesi (§11); override ve governance politikası (§12–§13).

### 2.2 Kapsam Dışı (Out of Scope)

Bu belge **kural içeriği tanımlamaz** (o kaynak belgelerde). **Kod, JSON, regex, veritabanı, pipeline veya UI implementasyonu içermez** (anayasa §1.4). Kesin eşik *değerlerinin* implementasyonu (ör. retry üst sınırı, semantic-duplicate benzerlik eşiği), motorun teknik gerçeklemesine aittir; bu belge yalnızca *hangi kuralın hangi eşik türüne tabi olduğunu* söyler (§15).

### 2.3 Doğrulanan Varlıklar

Registry aşağıdaki varlıkları doğrular: **Block** (tüm tipler), **Page** (kompozisyon), **Fact Node**, **Concept**, **Learning Objective bağı**, **kenar (edge)** ve **AI çıktısı**. Her kural, hangi varlığa uygulandığını "Owner/Scope" ile belirtir.

## 3. Validation Architecture

### 3.1 Katmanlı Doğrulama Modeli

Doğrulama, **çok katmanlı, sıralı ve kısa-devreli (fail-fast opsiyonlu)** bir mimaridir. Bir içerik, seviyeler (§4) boyunca tanımlı sırada (§9) denetlenir. Mimarinin üç değişmezi:

1. **Determinizm:** Aynı içerik + aynı registry sürümü, her çalıştırmada **aynı** sonucu (PASS/WARN/FAIL + kural kodları) verir. (Kaynak: anayasa §15; AI Contract §19.2.)
2. **İzlenebilirlik:** Her sonuç, ihlal edilen **kural kodlarını** açıkça raporlar; "geçersiz" gibi belirsiz sonuç yasaktır. (Kaynak: anayasa §15.5.)
3. **Otorite ayrımı:** Registry kuralı *çalıştırır/konumlandırır*; kuralın *içeriği* kaynak belgede kalır (SSoT).

### 3.2 Üç Denetim Düzlemi

| Düzlem | Ne yapar | Örnek seviyeler |
|--------|----------|-----------------|
| **Otomatik (Machine)** | Deterministik, tam makine-denetimi | Syntax, Structure, Semantic, Graph, Reference |
| **Yarı-otomatik (Assisted)** | Makine ön-eler, insan teyit eder | Pedagogical (kısmen), Editorial (blacklist deterministik + yargı katmanı), Reference (kaynak doğrulama) |
| **İnsan/Governance (Manual)** | İnsan-yargısı veya Governance kararı | Editorial yargı katmanı, Semantic çelişki çözümü, Governance |

Bu ayrım, "her kural %100 otomatik" yanılsamasını önler (Editorial §3.1 belirlenimcilik dürüstlüğüyle tutarlı): bir kural yalnızca gerçekten deterministik-makine-denetlenebilirse "Otomatik" işaretlenir.

### 3.3 Assisted Kuralların İki Fazlı Yürütmesi (v1.1 — RT4-03)

**Assisted (hybrid) düzlemdeki bir kural, tek kuraldır ama iki fazlı yürütülür.** Bir hybrid kuralı iki *ayrı kurala bölmek* **YAPILMAZ** — bu, kimliği parçalar, aynı endişeyi çoğaltır ve DRY/SSoT'u bozar. Bunun yerine, kuralın **yürütme modeli** iki faza ayrılır (pipeline performansı için):

| Faz | Ne yapar | Pipeline konumu | Sonuç |
|-----|----------|-----------------|-------|
| **Machine Detection** | Deterministik ön-tespit (ör. blacklist eşleşmesi, yoğunluk tahmini, semantic-benzerlik sinyali) | **Senkron** doğrulama geçişi | Bayrak/WARN üretir; **insan çözümünü beklemez** |
| **Human Resolution** | İnsan-yargısı ile bayrağın çözülmesi | **Asenkron**, Review fazında (§5) | Bayrağı PASS/FAIL'e çözer |

**3.3.1** Machine Detection **MUST NOT** senkron pipeline'ı insan çözümünü bekleyerek **bloklar**; senkron geçiş bir **WARN/bayrak** ile tamamlanır ve içerik `review` fazına bu bayrakla geçer.
**3.3.2** Human Resolution, asenkron olarak Review fazında (anayasa §17.3; Editorial §11.2 reviewer, Block Types §5.14 Soft Gate adjudication) çalışır. Bu, mevcut mimarinin **açık ifadesidir**; yeni aşama/rol/durum eklemez (§13 bürokrasi yok).
**3.3.3** İki faz **tek `VAL-####` kimliği** ve **tek kaynak kod** altında yaşar; kimlik parçalanmaz. Faz, kimliğin bir *yürütme özniteliğidir*, ayrı bir kural değildir.
**3.3.4** Performans sonucu: senkron doğrulama, hybrid kurallar yüzünden **yavaşlamaz**; ağır insan-yargısı işi review hattına devredilir.

## 4. Validation Levels ve Konsolide Kural Kayıt Defteri

Doğrulama **dokuz seviyeye** ayrılır. Seviye, bir kuralın *neyi denetlediğini* ve *çalışma sırasındaki yerini* belirler (§9). Her kural **tam olarak bir birincil seviyeye** atanır (çift-listeleme yasağı, DRY); ikincil ilgi varsa not düşülür.

> **Kayıt defteri okuma notu:** Aşağıdaki tablolarda **Kanonik ID = kaynak koddur** (yeniden adlandırılmaz). "Determinant" sütunu, kuralın *özet* denetim ölçütüdür (normatif tam tanım "Kaynak" sütunundaki belgededir — DRY). Tip-özel kurallar (DEF-*, FRM-*, TBL-* …) yüzden fazla olduğundan **aile olarak** referanslanır ve **birebir kopyalanmaz** (DRY); tam listeleri Block_Types §6–§10'dadır.

### 4.1 Seviye Tanımları

| # | Seviye | Denetlediği | Düzlem |
|---|--------|-------------|--------|
| L1 | **Syntax** | Tek bloğun temel iyi-biçimliliği: zorunlu alan varlığı, kimlik, tip/sürüm/durum formatı | Otomatik |
| L2 | **Structure** | Tip-içi yapısal kurallar: tip-özel zorunlu alanlar, nesting yasağı, plane üyeliği | Otomatik |
| L3 | **Semantic** | Anlam/kanoniklik: kanonik kaynak, çoğaltma yasağı, terminoloji, çelişki | Otomatik + Manual (çelişki) |
| L4 | **Reference** | Referans bütünlüğü: Fact Node/PINNED, supports_ref integrity/cascade, kaynak doğrulama, duplicate | Otomatik + Assisted |
| L5 | **Graph** | Grafik bütünlüğü: acyclic `requires`, izolasyon yasağı, kenar taksonomisi, plane hariç tutma | Otomatik |
| L6 | **Pedagogical** | Öğrenme değeri: LO bağı, yoğunluk, bilişsel yük eşikleri | Otomatik (eşik) + Assisted |
| L7 | **Editorial** | Ton/dil/biçim: blacklist, imla, hitap, yasaklı ifade, escape hatch | Assisted (deterministik + yargı) |
| L8 | **AI** | AI-üretim sözleşmesi: grounding, traceability, output contract, sinyaller | Otomatik + Assisted |
| L9 | **Governance** | Sahiplik, yaşam döngüsü geçişi, istisna, revalidation, deprecation, ratifikasyon | Manual/Governance |

### 4.2 L1 — Syntax (Kaynak: Content Specification §15.2)

| Kanonik ID | Determinant (özet) | Kategori | Kaynak |
|------------|--------------------|----------|--------|
| `S-01` | Tüm zorunlu alanlar dolu | Mandatory | ContentSpec §15.2 / §12.1 |
| `S-02` | Tip §3 kayıt defterinden geçerli | Mandatory | ContentSpec §15.2 / BlockTypes §3 |
| `S-03` | Sürüm semantik formatta | Mandatory | ContentSpec §15.2 / §9.3 |
| `S-04` | ID global benzersiz | Mandatory | ContentSpec §15.2 |
| `S-05` | Durum tanımlı değerlerden | Mandatory | ContentSpec §15.2 / §17.1 |

### 4.3 L2 — Structure (Kaynak: Block Types §5, §6–§10)

Yapısal seviye, bloğun **tipine göre** zorunlu alan ve yapı kurallarını denetler. Universal (tip-bağımsız) yapısal kurallar tam listelenir; **tip-özel** yapısal kurallar aile olarak referanslanır (DRY).

| Kanonik ID / Aile | Determinant (özet) | Kategori | Kaynak |
|-------------------|--------------------|----------|--------|
| `BT · PLN-01` | Meta-Content Plane bloğu bilgi bağı zorunluluğundan muaf ama düzlem-içi bağı taşır | Mandatory | BlockTypes §5.4/§5.10 |
| `BT · PLN-02` | Control Plane bloğu Data Plane bilgi kompozisyonuna düğüm olarak katılamaz | Mandatory | BlockTypes §5.10 |
| `BT · PRJ-01` | Projection Type özgün içerik/olgu/kenar taşıyamaz | Mandatory | BlockTypes §5.15 |
| `BT · PRJ-02` | Projection Type materyalize edilmez; versiyon/owner tutmaz | Mandatory | BlockTypes §5.15 |
| `BT · <tip>-**` (tip-özel yapı) | Her tipin zorunlu alan + yapı kuralları (ör. DEF-01, FRM-01/02, TBL-01/05, WEX-01/04, ASM-03, QIZ-01 …) | Mandatory | BlockTypes §6–§10 (aile referansı) |
| `BT · nesting` | Bir blok başka bloğu gömemez (referans zorunlu) | Mandatory | BlockTypes §8.5 |

> Tip-özel yapısal kod ailelerinin tam listesi Block_Types §6–§10'da her tipin "Validation Rules" başlığındadır. Registry bunları **seviyeye/şiddete atar**, içeriklerini **kopyalamaz**.

### 4.4 L3 — Semantic (Kaynak: Content Specification §15.3; Block Types §5.9)

| Kanonik ID | Determinant (özet) | Kategori | Kaynak |
|------------|--------------------|----------|--------|
| `M-03` | `contradicts` bloklar aynı Page'de olamaz | Mandatory | ContentSpec §15.3 |
| `M-04` | Tüm kavramlar Concept Registry'de kayıtlı | Mandatory | ContentSpec §15.3 / §7 |
| `M-05` | Kanonik kaynak referansı geçerli | Mandatory | ContentSpec §15.3 |
| `M-06` | Aynı olgunun ikinci bağımsız kopyası yok (olgular Fact Node'a referanslı) | Mandatory | ContentSpec §15.3 / §4.5 |
| `M-09` | Redirect zinciri döngüsüz, tek sıçramada çözülür | Mandatory | ContentSpec §15.3 / §7.5 |
| `BT · §5.9` | Canonical Fact → Fact Node zorunlu; Contextual Data düğümleştirilmez; her hücre Fact Node değil | Mandatory | BlockTypes §5.9 (TBL-03/06, CMP-03 aile) |

> Not: `M-01`, `M-02`, `M-08` grafik-bütünlüğü kuralları olduğundan **L5 Graph**'ta listelenir (çift-listeleme yapılmaz, DRY). `M-07` referans-bütünlüğü olduğundan **L4 Reference**'ta; `M-10` duplicate olduğundan **L4**'te.

### 4.5 L4 — Reference (Kaynak: Content Specification §9, §15.3, §17.6; Block Types §5.13, §5.14)

| Kanonik ID | Determinant (özet) | Kategori | Kaynak |
|------------|--------------------|----------|--------|
| `M-07` | Fact Node ve `formula`/`definition` referansları PINNED | Mandatory | ContentSpec §15.3 / §9.4 |
| `M-10` | Yeni birim Duplicate Prevention Check'ten geçmiş | Mandatory | ContentSpec §15.3 / §17.6 |
| `BT · SUP-01` | Destekleyici blok geçerli `supports_ref` taşır; devralınan LO hedefle eşleşir | Mandatory | BlockTypes §5.4/§5.13 |
| `BT · SUP-02` | `supports_ref` var olan published/approved hedefe işaret eder; cascade uygulanır | Mandatory | BlockTypes §5.13 |
| `BT · DUP-01` | Exact/canonical kopya → hard ret | Mandatory | BlockTypes §5.14 |
| `BT · DUP-02` | Semantic near-duplicate → yalnızca yapısal yakınlık sinyaliyle Soft Gate | Warning | BlockTypes §5.14 |
| `BT · DRV-01` | Derived Block (`summary`) kaynak-bağımlılık listesi taşır; kaynak MAJOR → Stale Queue (bkz. §5.2) | Mandatory | BlockTypes §5.11 |
| `BT · REF-01..04` (aile) | `reference` bloğu: kaynak kimliği tam, ≥1 Fact Node bağı, telif doğrulanmış | Mandatory | BlockTypes §6.7 |

### 4.6 L5 — Graph (Kaynak: Content Specification §15.3, §6; Block Types §3.3)

| Kanonik ID | Determinant (özet) | Kategori | Kaynak |
|------------|--------------------|----------|--------|
| `M-01` | `requires` grafiği çevrimsiz (acyclic) | Mandatory | ContentSpec §15.3 / §6.1 |
| `M-02` | Her Block en az 1 tiplenmiş kenara sahip (izolasyon yasağı) | Mandatory | ContentSpec §15.3 / §6.1 |
| `M-08` | Yalnızca ratifiye Core/Extended kenar tipleri; Reserved/uydurma yasak | Mandatory | ContentSpec §15.3 / BlockTypes §3.3 |

### 4.7 L6 — Pedagogical (Kaynak: Content Specification §11, §15.4)

| Kanonik ID | Determinant (özet) | Kategori | Kaynak |
|------------|--------------------|----------|--------|
| `P-01` | En az 1 Learning Objective bağlı | Mandatory | ContentSpec §15.4 / §5 |
| `P-02` | Bilgi yoğunluğu ≥ %80 | **Governance-pending** — interim: Mandatory/Reddet · Assisted düzlem (kaynak disjunction: "İşaretle/Reddet"; bkz. §6.4b, FV-3) | ContentSpec §15.4 / §11.2 |
| `P-03` | Tek Block en fazla 1 yeni Concept tanıtır | Warning | ContentSpec §15.4 / §11.3 |
| `P-04` | Paragraf ≤5 cümle, cümle ≤35 kelime | Mandatory (verbatim istisnası: Editorial §3.5) | ContentSpec §15.4 / §11.3 |
| `P-05` | `procedure`/`worked_example` ≤7 adım | Mandatory | ContentSpec §15.4 / §11.3 |
| `P-06` | Yasak fiil (bilir/anlar/öğrenir) içeren LO reddedilir | Mandatory | ContentSpec §15.4 / §5.3 |

### 4.8 L7 — Editorial (Kaynak: Editorial Guidelines v1.2)

Editoryal seviye **iki alt-katmanlıdır** (Editorial §3.1 belirlenimcilik ayrımı): deterministik (blacklist/sayısal) ve yargı (reviewer). Registry bu ayrımı korur.

| Kanonik ID | Determinant (özet) | Kategori | Kaynak |
|------------|--------------------|----------|--------|
| `EG · F1–F10` (aile) | Yasaklı ifade sınıfları (dolgu, öznel, abartı, hitap, belirsizleştirme, uydurma terim/kaynak, duygusal, olgu-yorum, süsleme, yanlış-pekiştirme) | Mandatory | Editorial §10 |
| `EG · BLACKLIST` (§3.4) | Editoryal Blacklist eşleşmesi = 0 (deterministik) | Mandatory | Editorial §3.4 |
| `EG · TONE` (§3.1) | Ünlem=0, cümle ≤35 kelime (deterministik) + blacklist-dışı öznellik (yargı) | Mandatory (det.) / Informational (yargı) | Editorial §3.1 |
| `EG · VOICE` (§3.2) | Kişisiz/edilgen; ikinci/birinci şahıs yok (soru-yönergesi istisnası) | Mandatory | Editorial §3.2 |
| `EG · SPELLING` (§4.1) | Pinlenmiş TDK imlası; sapma yalnızca Governance istisnası | Mandatory | Editorial §4.1 |
| `EG · TERM` (§4.2) | Kanonik terim (Concept Registry); alias yalnızca ilk tanıtım | Mandatory | Editorial §4.2 / ContentSpec §7.4 |
| `EG · ESCAPE` (§3.5) | ≤35 sınırı verbatim/kanonik (quote/olgu/formül/mevzuat) için uygulanmaz | Mandatory (kapsam) | Editorial §3.5 |
| `EG · ER-1..8` (aile) | Editoryal reviewer kontrol listesi (insan yargı katmanı) | Warning/Manual | Editorial §11.2 |
| `EG · ED-1..10` (aile) | Editoryal Definition of Done (yayın öncesi) | Mandatory (bileşik) | Editorial §12 |

### 4.9 L8 — AI (Kaynak: AI Authoring Contract v1.1)

Bu seviye yalnızca **AI-üretimi** içeriğe uygulanır (insan içeriğine değil). AI çıktısı, L1–L7'ye **ek olarak** bu seviyeyi de geçer.

| Kanonik ID | Determinant (özet) | Kategori | Kaynak |
|------------|--------------------|----------|--------|
| `AI · OC-1..10` (aile) | AI Output Contract: traceability, sıfır hallucination, tip uyumu, kanonik terim/değer, LO bağı, pedagojik eşik, duplicate, review-bekleyen | Mandatory | AIContract §26 |
| `AI · PRE-1..8` (aile) | AI pre-validation öz-kontrolü (sisteme sunmadan önce) | Mandatory | AIContract §19 |
| `AI · GROUND` (§3) | Çıktıdaki her olgu Grounding Set Fact Node'una izlenebilir | Mandatory | AIContract §3.3 |
| `AI · DERIV` (§8) | Türetilmiş değer §8'in 4 koşulunu sağlar ve "derived" işaretli | Mandatory | AIContract §8 |
| `AI · TRACE-SCOPE` (§10.6) | Fact ID yalnızca olgu-taşıyan ifadelerde zorunlu; geçiş cümlesi etiketlenmez | Mandatory | AIContract §10.6 |
| `AI · SIGNAL` (§21) | Başarısızlık kapalı sinyal kümesiyle ifade edilir (INSUFFICIENT_INPUT / UNRESOLVED_REFERENCE / CONFLICTING_FACTS / TYPE_CONSTRAINT_VIOLATION / OUT_OF_SCOPE) | Mandatory | AIContract §21–§25 |

### 4.10 L9 — Governance (Kaynak: Content Specification §17–§19; Block Types §12; tüm belgeler)

| Kanonik ID | Determinant (özet) | Kategori | Kaynak |
|------------|--------------------|----------|--------|
| `GOV · OWNER` | Her varlığın Unit/Domain Owner'ı tanımlı (sahipsiz yasak) | Mandatory | ContentSpec §18 |
| `GOV · STATE` | Yalnızca izin verilen durum geçişleri (draft→…→archived) | Mandatory | ContentSpec §17.1 |
| `GOV · REVIEW` | Bağımsız insan review; AI çıktısı için ek traceability teyidi | Mandatory | ContentSpec §17.3/§17.5 |
| `GOV · DoD` | Definition of Done tüm maddeleri geçildi | Mandatory | ContentSpec §16.2 |
| `GOV · REVAL` | Revalidation kademesi (oynaklık) uygulanır | Warning | ContentSpec §19.5 |
| `GOV · DEPRECATE` | Deprecation kuralları (replacement, geçiş, silme yok) | Mandatory | ContentSpec §19.3 |
| `GOV · RATIFY` | Yeni tip/kenar/terim yalnızca Governance ratifikasyonuyla | Mandatory | ContentSpec §18; BlockTypes §12 |
| `GOV · EXCEPTION` | Sapma yalnızca kayıtlı, gerekçeli, süreli istisnayla | Mandatory | ContentSpec §18.4 |

## 5. Validation Lifecycle

Doğrulama, içeriğin yaşam döngüsü (anayasa §17.1) boyunca **farklı fazlarda** çalışır. Her faz, o noktada zorunlu olan seviyeleri kapsar. Bir faz, önceki fazın kurallarını **kapsar** (kümülatif); geç fazda erken kural gevşetilmez.

| Faz | Çalışan seviyeler | Amaç |
|-----|-------------------|------|
| **Draft** | L1 Syntax, L2 Structure, (AI için L8) | Temel iyi-biçimlilik; taslak sisteme girebilsin |
| **Review** | L1–L7 + (AI için L8) tam | İnsan/otomatik tam denetim; onay öncesi |
| **Publish** | L1–L9 tam + `GOV · DoD` | Yayın izni; tüm Mandatory PASS zorunlu |
| **Update** | Değişen birim için L1–L9 + fan-out (Stale Queue) | Sürüm değişiminde yeniden doğrulama |
| **Deprecate** | `GOV · DEPRECATE` + referans etkisi (L4) | Kullanımdan kaldırma bütünlüğü |

**5.1** Bir içerik, ilgili fazın **tüm Mandatory** kurallarını geçmeden bir sonraki duruma **geçemez** (anayasa §17.1 state machine; hiçbir faz atlanamaz).
**5.2** `Update` fazında, bir kaynak MAJOR değişimi bağımlıları (Derived/supports_ref/worked_example) **Stale Dependency Queue**'ya alır ve onlar için Review fazı yeniden tetiklenir (anayasa §9.5; BlockTypes §5.11/§5.13).
**5.3** AI-üretimi içerik, tüm fazlarda insan içeriğiyle **aynı** kurallara **ek olarak** L8'e tabidir ve Review'da ek traceability teyidi alır (`GOV · REVIEW`; AIContract §28).

## 6. Validation Categories

Her kural **tam olarak bir kategoriye** aittir. Kategori, ihlalin **sonucunu** belirler.

| Kategori | Sonuç | Kaynak eşlemesi |
|----------|-------|------------------|
| **Mandatory** | İhlal → **FAIL**; içerik ilerleyemez/yayınlanamaz | ContentSpec §15.5 FAIL; "Reddet" |
| **Warning** | İhlal → **WARN**; bloklamaz ama işaretlenir; gerekçe/insan kararı gerekebilir | ContentSpec §15.5 WARN; Soft Gate |
| **Informational** | İhlal → **INFO**; yalnızca loglanır; insan-yargısı katmanı | Editorial yargı katmanı; log |

**6.1** **Mandatory** kurallar makine tarafından deterministik olarak PASS/FAIL verilebilir olmalıdır; verilemiyorsa kural Mandatory **olamaz** (Informational/Manual olur). Bu, "deterministik validation" ilkesinin (§Determinizm Zorunluluğu) kategori karşılığıdır.
**6.2** **Warning**, olasılıksal veya bağlam-bağımlı sinyaller içindir (ör. `BT · DUP-02` semantic near-duplicate, `P-03` yeni-kavram sayımı sınır durumları). Warning **yok sayılamaz**: ya düzeltilir ya da kayıtlı gerekçeyle geçilir (BlockTypes §5.14 Soft Gate mantığı).
**6.3** **Informational**, insan-yargısı gerektiren editoryal öznellik gibi tam-otomatik olmayan kontrollerdir; motor bunları **FAIL üretmeden** işaretler, karar reviewer'a aittir (Editorial §3.1 yargı katmanı).

### 6.4 Kaynak Şiddetinin Eşlenmesi ve Belirsizlik Yönetimi (v1.1'de düzeltildi — RT4-05)

Registry, şiddeti **kaynağın söylediğine göre** eşler; **yeni şiddet icat etmez**. İki durum ayrılır:

**(a) Faithful eşleme (belirsizlik yok).** Kaynağın tek terimi bir kategoriye deterministik olarak eşlenir — invention değildir:

| Kural | Kaynak ifade | Eşleme | Neden faithful |
|-------|--------------|--------|----------------|
| `P-03` | "İşaretle" | **Warning** | "İşaretle" = bayrak = Warning'in tanımı (§6) |
| `BT · DUP-02` | "Soft Gate" | **Warning** | Block Types §5.14 açıkça Soft Gate der |

**(b) Kaynak disjunction'ı (belirsizlik var).** Kaynak birden çok seçenek sunuyorsa (ör. Content Spec `P-02` "İşaretle **/** Reddet"), registry **kendi başına bir değer seçmez** — çünkü bu, kaynakta olmayan normatif bir karar olurdu ("Zero New Rules" ihlali). Bunun yerine registry:

1. Disjunction'ı **açıkça yüzeye çıkarır** (kaynağın iki seçeneğini de gösterir);
2. **Governance-pending** olarak işaretler (nihai karar Governance'a aittir, §13.2);
3. Yalnızca **şeffaf, kaynaktan türeyen, Governance ile geri alınabilir bir güvenli interim varsayılan** uygular: *kaynağın sunduğu daha katı seçenek* (safe-default meta-kuralı). Bu, kaynakta olmayan bir değer değildir; kaynağın *sunduğu* seçeneklerden biridir.

| Kural | Kaynak disjunction | Interim varsayılan (Governance-pending) | Meta-kural |
|-------|--------------------|------------------------------------------|-----------|
| `P-02` | "İşaretle / Reddet" (ContentSpec §15.4) | **Reddet** (safe default), **Assisted düzlem** (ölçüm FV-3 ile operasyonel değil) | Safe-default = kaynağın daha katı seçeneği; Governance daraltabilir |

**6.4.1** Interim varsayılan **registry'nin normatif kararı değildir**; kaynağın seçeneklerinden birinin *şeffaf, geri alınabilir* uygulamasıdır. Governance disjunction'ı çözdüğünde (ör. "P-02 = Warning") registry onu izler (§16). Bu, "Zero New Rules"u korur (bkz. §17.4 Authority Boundary).

## 7. Rule Naming Convention

### 7.0 İki Anahtarlı Kimlik: Immutable Audit ID + Kaynak Kod (v1.1 — RT4-01)

10 yıllık audit/uyum gereksinimi, kaynak kodların (ör. `BT · SUP-01`) **değişmez kimlik** olmadığını ortaya koyar: kaynak belge yeniden yapılandığında bir kod yeniden numaralanabilir, birleşebilir veya bölünebilir; bu durumda 2025'teki bir audit kaydının işaret ettiği kod, 2030'da farklı bir şeye karşılık gelebilir. Bu yüzden registry **iki anahtarlı** bir kimlik modeli kullanır:

| Anahtar | Rol | Değişebilir mi? | Kim kullanır |
|---------|-----|------------------|--------------|
| **Immutable Audit ID** (`VAL-####`) | Surrogate (yapay) birincil kimlik; bir kez atanır, **asla değişmez ve yeniden kullanılmaz** | **Hayır (immutable)** | **Audit logları, denetim kayıtları, override kayıtları** |
| **Kaynak Kod** (natural key, ör. `M-06`, `BT · FRM-04`) | İnsan-okunur doğal anahtar; kuralın kaynak belgedeki kimliği | Evet (kaynak refactor'unda; §16) | İnsanlar, belgeler, gezinme |

**7.0.1** Her registry girdisi **MUST** bir immutable `VAL-####` taşır. Audit/override/denetim kayıtları **MUST** `VAL-####`'ü referans alır; kaynak kodu (mutable) audit kimliği olarak **MUST NOT** kullanır.
**7.0.2** `VAL-####` ↔ kaynak-kod bağı, registry'nin sahiplendiği **versiyonlanmış eşleme kaydında** tutulur (blacklist/register deseniyle aynı, Editorial §3.4). Kaynak kod değişse bile `VAL-####` sabit kalır; yalnızca eşleme güncellenir (§16.1.1).
**7.0.3** Bu, SSoT'u **bozmaz**: `VAL-####` bir *kimlik*tir, kural *içeriği* değildir; içerik hâlâ kaynak belgededir. Ayrıca "Zero New Rules"u bozmaz: kimlik atamak organizasyon metadata'sıdır (§17.4).
**7.0.4** ID aralıkları seviyeye göre ayrılır (audit'te hızlı sınıflandırma): `VAL-1xxx` Syntax, `VAL-2xxx` Structure, `VAL-3xxx` Semantic, `VAL-4xxx` Reference, `VAL-5xxx` Graph, `VAL-6xxx` Pedagogical, `VAL-7xxx` Editorial, `VAL-8xxx` AI, `VAL-9xxx` Governance. Kesin numara ataması versiyonlanmış eşleme kaydındadır (bu belge aralık şemasını tanımlar, tek tek numarayı implementasyona/register'a bırakır — §2.2).

### 7.1 Doğal Anahtar = Kaynak Kod (Yeniden Adlandırma Yasağı)

Bir kuralın **doğal anahtarı (natural key), kaynak belgedeki koddur** ve registry tarafından **yeniden adlandırılmaz** (SSoT). Registry yeni *doğal* kod icat etmez; kaynak kodu **namespace prefix**'iyle konumlandırır. Kanonik gösterim: `<AİLE> · <kaynak-kod>` veya kaynak kod zaten prefixli ise doğrudan. (İmmutable audit kimliği için bkz. §7.0.)

| Aile Prefix | Kaynak Belge | Örnek kanonik ID |
|-------------|--------------|------------------|
| `S-###` | Content Specification (Structural) | `S-01` |
| `M-###` | Content Specification (Semantic) | `M-06` |
| `P-###` | Content Specification (Pedagogical) | `P-04` |
| `BT · <kod>` | Block Types (universal + tip-özel) | `BT · FRM-04`, `BT · SUP-02` |
| `EG · <kod>` | Editorial Guidelines | `EG · F1`, `EG · ER-3` |
| `AI · <kod>` | AI Authoring Contract | `AI · OC-1`, `AI · PRE-5` |
| `GOV · <kod>` | Governance (çok-belge) | `GOV · STATE` |

**7.1.1** Kaynak kod kendi belgesinde değişirse (Change Management, §16), registry ID'yi **izler**; registry tek taraflı yeniden adlandırma **yapmaz**.
**7.1.2** Aynı kod iki farklı belgede farklı anlam taşıyorsa (çakışma), registry ayırt edici namespace ile ayırır ve §10.3'te kaydeder. **Bilinen çakışma:** Editorial belgesinde `EG-01..12` **red-team bulgu kimlikleridir**, validation kuralı **değildir**; bu registry'deki editoryal kurallar `EG · F#`, `EG · ER-#`, `EG · ED-#` gibi kaynak-kod bazlı kimliklerle gösterilir; salt `EG-##` formu bu registry'de validation kuralı olarak **kullanılmaz** (karışıklık önlemi).

### 7.2 Seviye ≠ Prefix (İki Ayrı Boyut)

Prefix, kuralın **kaynağını/ailesini** gösterir; seviye (§4), kuralın **denetim boyutunu** gösterir. İkisi örtüşmeyebilir: ör. `M-01` (prefix: Content Spec Semantic) **L5 Graph** seviyesindedir. Bu kasıtlıdır ve kaynak kodu korumak (SSoT) ile seviyeye göre çalıştırmak (§9) arasındaki ayrımı sağlar.

## 8. Rule Specification Format

### 8.1 Standart Şablon

Registry'deki her kuralın **kanonik kaydı** aşağıdaki alanları taşır. Normatif *içerik* (Condition/Pass/Fail'in tam ifadesi) **kaynak belgede** yaşar; registry kaydı bu alanları **özet + referans** olarak tutar (DRY).

| Alan | Anlamı | Kaynağı |
|------|--------|---------|
| **Purpose** | Kuralın neyi koruduğu (tek cümle) | Registry özeti (kaynaktan türetilir) |
| **Condition** | Denetlenen ölçüt (deterministik determinant) | Kaynak belge (registry özetler) |
| **Pass** | Geçme ölçütü | Kaynak belge |
| **Fail** | İhlal sonucu | Kategori (§6) belirler |
| **Severity** | Mandatory / Warning / Informational | Registry atar (§6) |
| **Owner** | Kuralı sahiplenen belge + rol | Registry eşler |
| **Related Docs** | Kaynak ve ilgili belge/bölüm | Registry |

**8.1.1** Purpose/Condition/Pass/Fail, kaynak belgeyi **çoğaltmaz**; registry bunları *özetler ve referanslar*. Bir kuralın tam normatif ifadesini görmek için **Related Docs** takip edilir (SSoT).
**8.1.1.1 (Determinant-Kaynak Uyuşmazlığı — bakım güvencesi).** Registry'deki özet "Determinant" ile kaynak belgedeki normatif tanım arasında herhangi bir **uyuşmazlık** (drift) olursa, **kaynak belge kazanır** (§10.2 önceliği). Özet determinant yalnızca *gezinme/sınıflandırma* içindir; hiçbir zaman kaynağın yerine geçen normatif tanım değildir. Uyuşmazlık tespit edilirse Change Management (§16) ile registry düzeltilir.
**8.1.2** Severity ve Owner, registry'nin **kendi ürettiği** organizasyon metadata'sıdır (yeni kural değil).

### 8.2 Şablonun Kanonik Örneği (Referans)

Aşağıda şablonun *nasıl doldurulacağı*, mevcut bir kural üzerinde gösterilir (yeni kural değil; `M-06`'nın kanonik kaydı):

| Alan | Değer |
|------|-------|
| ID | `M-06` |
| Purpose | Aynı olgunun iki yerde bağımsız yazılmasını (SSoT ihlali) engellemek |
| Condition | Olgu içeren her ifade bir Fact Node'a referanslı; satır içi ikinci kopya yok |
| Pass | Tüm olgular Fact Node'a bağlı |
| Fail | FAIL (içerik reddedilir) |
| Severity | Mandatory |
| Owner | Content Specification §15.3 / §4.5 |
| Related Docs | BlockTypes §5.9 (Canonical Fact), AIContract §4/§10 |

> Diğer tüm kurallar aynı şablona **uyar**; registry §4 tabloları bu şablonun **özet (Determinant/Category/Owner)** görünümüdür. Tam alanlar için kaynak belgeye gidilir.

## 9. Validation Execution Order

### 9.1 Deterministik Sıra (batch + dependency-aware short-circuit)

Seviyeler **sabit ve deterministik** bir sırada çalışır. Sıra, ucuz/temel kontrolleri öne alır ve bağımlılıkları korur (ör. referans çözülmeden semantic çalışmaz). Bağımsız ihlaller **batch** raporlanır; bağımlılık kırıldığında **short-circuit zorunludur** (§9.1.4).

```
L1 Syntax → L2 Structure → L4 Reference → L5 Graph → L3 Semantic → L6 Pedagogical → L7 Editorial → L8 AI (yalnız AI çıktısı) → L9 Governance
```

**9.1.1** **Bağımlılık gerekçesi:** Reference (L4) ve Graph (L5), Semantic'ten (L3) **önce** çalışır; çünkü kanonik kaynak/kenar çözülmeden anlam denetimi güvenilir değildir. Editorial (L7), içerik olgusal olarak geçerli olduktan sonra çalışır (geçersiz olguyu editoryal düzeltmek anlamsız).
**9.1.2** **Batch (bağımsız ihlaller için):** Bağımsız kurallar arasında bir Mandatory FAIL, aynı seviyedeki **bağımsız** kalan kuralların yine çalıştırılıp **tüm** ihlallerin toplu raporlanmasını engellemez (tercih edilen; §11.2 batch reporting). Bu, düzeltme döngüsünü kısaltır.

**9.1.4 Dependency-Aware Short-Circuit (v1.1 — RT4-04) — bağımlı kurallar için ZORUNLU.** Batch reporting yalnızca **bağımsız** ihlaller içindir. Bir kuralın geçerliliği başka bir kuralın PASS'ine **bağlıysa** ve o bağımlılık FAIL ise, bağımlı kural **çalıştırılMAMALIDIR (MUST NOT)** — çünkü kırık bağımlılık üzerinde çalışmak *anlamsız ve yanıltıcı* sonuç (yanlış-pozitif/negatif) üretir.

| Kırık önkoşul | ÇalıştırılMAMALIDIR (bağımlı) | Gerekçe |
|----------------|------------------------------|---------|
| L4 Reference FAIL (ör. `UNRESOLVED_REFERENCE`) | L3 Semantic ve L5 Graph'ın **o referansa bağlı** kuralları | Referans çözülmeden anlam/grafik denetimi geçersizdir |
| L1 Syntax FAIL (ör. tipsiz/ID'siz blok) | L2–L9'un **tümü** | Temsil edilemeyen blok üzerinde denetim anlamsız |
| L2 Structure FAIL (tip alanları eksik) | O tipe özgü L3/L6/L7 kuralları | Yapı olmadan içerik denetimi geçersiz |

**9.1.4.1** Short-circuit edilen bağımlı kurallar, rapora **`not-evaluated (blocked by <VAL-####>)`** olarak yazılır (gizli PASS **YASAK**; §11.2). Bu, determinizmi **korur**: sonuç deterministiktir ("bağımlılık nedeniyle değerlendirilmedi"), tahmini değildir.
**9.1.4.2** Bağımsız ihlaller (ör. bir Syntax hatası + bağımsız bir Editorial hatası) yine **batch** raporlanır; short-circuit yalnızca **bağımlılık zinciri kırıldığında** zorunludur. Böylece performans (batch) ile doğruluk (short-circuit) birlikte korunur.

**9.1.3** **Determinizm:** Sıra ve sonuç, motor implementasyonundan **bağımsızdır**; aynı içerik + aynı registry sürümü daima aynı ihlal kümesini (FAIL + not-evaluated dâhil) verir.

### 9.2 Seviye-İçi Sıra

Bir seviye içinde kurallar **kanonik ID'ye göre** deterministik sırada değerlendirilir; sonuç sıralamadan bağımsızdır (kurallar bağımsızdır), ancak raporlama tutarlılığı için sıra sabittir.

## 10. Cross-Document Validation

### 10.1 Belge Katmanı ve Akış

Doğrulama otoritesi belgeler arasında **katmanlıdır**. Her katman bir öncekinin üzerine kurulur; hiçbir katman üstündekini gevşetemez:

```
Content Specification   (mimari, SSoT, guardrail, S/M/P)
        ↓ üzerine kurar
Block Types             (tip yapıları, plane, derived, projection, tip-özel kodlar)
        ↓ üzerine kurar
Editorial Guidelines    (ton/dil/biçim, blacklist, escape hatch)
        ↓ üzerine kurar
AI Authoring Contract   (AI-üretim sözleşmesi, sinyaller)
        ↓ konsolide eder
Validation Rules        (bu belge: hepsini tek registry'de toplar, çalıştırır)
```

**10.1.1** Bu belge akışın **en altındadır**: kural *üretmez*, üstteki dört katmanın kurallarını **çalıştırır ve konumlandırır**.

### 10.2 Öncelik (Precedence)

Çelişki hâlinde öncelik: Teknik-eksen öncelik sırası **Content Specification §1.6**'da tanımlıdır (SSoT); bu belge o sırayı çoğaltmaz, yalnızca ona atıf verir (DRY). Çelişkide üst belge kazanır ve §1.6'nın bağlayıcı sırası uygulanır. Bir alt belge üst belgeyle çelişirse üst kazanır; registry çelişkiyi §17'de raporlar ve üst-belge kararına bağlar.

### 10.3 Çoğaltılan Kuralların Yönetimi (DRY / Çakışma)

Aynı kural birden çok belgede geçtiğinde, registry ona **tek kanonik sahip** atar; diğerleri **referans** sayılır (ayrı kural **değildir**). Öne çıkan konsolidasyonlar:

| Kural içeriği | Belgelerdeki anımlar | Kanonik sahip | Referanslar (kural değil) |
|---------------|----------------------|----------------|----------------------------|
| Cümle ≤35 kelime, paragraf ≤5 cümle | ContentSpec §11.3; Editorial §3.1; AIContract OC-8 | **`P-04`** (ContentSpec) | Editorial/AIContract atıf |
| Olgu → Fact Node (çoğaltma yok) | ContentSpec §15.3; BlockTypes §5.9; AIContract §4/§10 | **`M-06`** (ContentSpec) | BT/AIContract atıf |
| Kanonik terim (Registry) | ContentSpec §7.4; Editorial §4.2; AIContract §5/§17 | **`M-04`** + `EG · TERM` | Tekil kural, çok atıf |
| Duplicate prevention | ContentSpec §17.6; BlockTypes §5.14 | **`M-10`** + `BT · DUP-01/02` | Katmanlı (hard/soft) |
| Sıfır hallucination / traceability | ContentSpec §14.3; AIContract §10/OC | **`AI · OC-1/OC-2`** | AI-özel katman |

**10.3.1** Registry, bu konsolidasyon sayesinde aynı kuralı **iki kez saymaz** (DRY); bir içerik "P-04" kuralını bir kez geçer, üç belgede ayrı ayrı değil.
**10.3.2** Bir referans (ör. Editorial'ın §3.1'de ≤35'e atfı) kanonik kuralın (`P-04`) *uygulama bağlamını* verir; kuralın kendisi tektir.

## 11. Error Reporting

### 11.1 Deterministik, Makine-Okunur Rapor

Doğrulama sonucu **her zaman** yapılandırılmış ve makine-okunur olmalıdır. "Geçersiz" gibi belirsiz sonuç **yasaktır** (anayasa §15.5). Bir sonuç raporu **MUST** şunları taşır: genel sonuç (**PASS / WARN / FAIL**), ihlal edilen **kanonik kural kodları** listesi, her ihlalin **seviyesi** ve **kategorisi**, ve ihlalin **konumu (locus)** (hangi varlık/alan). Bu belge raporun *serileştirme formatını* dayatmaz (implementasyon, §2.2); yalnızca **içerik sözleşmesini** tanımlar.

### 11.2 Batch (Toplu) Raporlama

Motor, mümkün olduğunca **tüm** ihlalleri tek geçişte toplar ve raporlar (kural başına ayrı çalıştırma yerine); bu, düzeltme döngüsünü kısaltır ve determinizmi bozmaz (§9.1.2). Erken FAIL, geç seviyelerin **kısa-devre** edilmesine izin verebilir; bu durumda rapor, denetlenmeyen seviyeleri "not-evaluated" olarak işaretler (gizli geçiş yok).

### 11.3 AI Sinyalleriyle Hizalama

AI-üretimi bağlamında, doğrulama-öncesi başarısızlıklar AI Authoring Contract'ın **kapalı sinyal kümesiyle** raporlanır (`INSUFFICIENT_INPUT`, `UNRESOLVED_REFERENCE`, `CONFLICTING_FACTS`, `TYPE_CONSTRAINT_VIOLATION`, `OUT_OF_SCOPE`; AIContract §21–§25). Registry bu sinyalleri **yeniden tanımlamaz**; yalnızca hangi validation seviyesine karşılık geldiklerini eşler:

| AI Sinyali | İlgili validation seviyesi |
|------------|-----------------------------|
| `INSUFFICIENT_INPUT` | L8 (grounding yetersiz) / L1–L2 (zorunlu girdi eksik) |
| `UNRESOLVED_REFERENCE` | L4 Reference |
| `CONFLICTING_FACTS` | L3 Semantic (çelişki) |
| `TYPE_CONSTRAINT_VIOLATION` | L2 Structure |
| `OUT_OF_SCOPE` | L9 Governance (yetki) |

### 11.4 Raporun Determinizmi

Aynı içerik + aynı registry sürümü, **bayt düzeyinde aynı ihlal kümesini** (kod + seviye + kategori) üretir. Rapor içeriği implementasyondan bağımsızdır; yalnızca serileştirme farkı olabilir (§2.2).

## 12. Override Policy

### 12.1 Genel İlke

Bir Mandatory kuralın ihlaline **override** (istisna) yalnızca **Governance-kayıtlı, gerekçeli ve süreli** bir istisnayla mümkündür (anayasa §18.4). Kayıtsız override **yasaktır** ve bir ihlaldir. Override, kuralı *silmez*; yalnızca belirli bir kapsam/süre için askıya alır ve kayda geçer.

### 12.2 Override Edilemez Kurallar (Non-Overridable)

Aşağıdaki kurallar **hiçbir koşulda** override edilemez — Governance dahi askıya alamaz.

**12.2.0 Fiziksel Bütünlük Governance'tan Bağımsızdır (v1.1 — RT4-02).** İki farklı override edilemezlik türü vardır ve karıştırılmamalıdır:

- **Fiziksel/yapısal bütünlük (physical integrity):** Bir bloğun *var olabilmesi ve motor tarafından işlenebilmesi* için gereken önkoşullar. Bunlar bir *politika seçimi değildir*; sistemin çalışabilmesinin **fiziksel koşuludur**. Governance bir politika istisnası verebilir, ama "blok benzersiz bir ID taşımalı" gibi bir önkoşulu **kaldıramaz** — çünkü bu, motorun temsil edemeyeceği bozuk veri üretir. Fiziksel bütünlük **Governance kararlarından bağımsızdır**.
- **Mutlak guardrail (absolute guardrail):** Politika olarak dahi asla gevşetilmeyen üst-guardrail'ler (ör. hallucination yasağı).

| Non-overridable | Tür | Gerekçe |
|-----------------|-----|---------|
| `S-01` (zorunlu alanlar dolu) | Fiziksel | Eksik-alan blok işlenemez |
| `S-02` (geçerli tip) | Fiziksel | Tipsiz/geçersiz-tip blok temsil edilemez |
| `S-03` (semantik sürüm formatı) | Fiziksel | Sürümsüz blok versiyonlanamaz/izlenemez |
| `S-04` (global benzersiz ID) | Fiziksel | ID çakışması referans bütünlüğünü çökertir |
| `S-05` (geçerli durum) | Fiziksel | Tanımsız durum yaşam döngüsünü kırar |
| `BT · nesting` (blok gömme yasağı) | Fiziksel | Gömülü blok kompozisyon/referans modelini bozar |
| `M-06` (olgu → Fact Node, SSoT) | Yapısal | SSoT'un yapısal temeli |
| `M-01` (acyclic requires) | Yapısal | Öğrenme-yolu üretimi çökertir (sonsuz döngü) |
| `AI · OC-2` (sıfır hallucination) | Mutlak guardrail | Bilgi bütünlüğü; AIContract §27 |
| `AI · GROUND` (grounding traceability) | Mutlak guardrail | Hallucination guardrail'i |
| `AI · DERIV` (deterministik türetim koşulları) | Mutlak guardrail | Uydurmayı türetimden ayıran sınır |
| `GOV · RATIFY` (yetkisiz tip/terim yok) | Yapısal | Governance otoritesi |

**12.2.1** Fiziksel bütünlük (L1 Syntax + fiziksel L2 kuralları) için override talebi **MUST** reddedilir; bu tür bir talep bir hata (veya OUT_OF_SCOPE) olarak raporlanır, Governance'a **gitmez** (Governance'ın yetkisinde değildir).
**12.2.2** Yalnızca **politika kuralları** (semantik-olmayan-fiziksel, pedagojik, editoryal) için Governance-kayıtlı istisna (§12.1) düşünülebilir.

### 12.3 Override Kaydı

Her override **MUST** kaydeder: hangi kural, hangi içerik/kapsam, gerekçe, onaylayan (Governance), ve **gözden geçirme tarihi** (süresiz istisna yasak; anayasa §18.4). Override kayıtları denetlenebilir olmalıdır (§13).

## 13. Governance

### 13.1 Kuralların Sahipliği

Registry **kural içeriğine sahip değildir**; her kuralın sahibi **kaynak belgesidir** (Owner alanı, §8). Registry'nin kendisinin (sınıflandırma, sıra, şiddet eşlemesi) sahibi **Governance Board'dur**. Bir kuralın *anlamını* değiştirmek kaynak belgede + Governance ile; bir kuralın *sınıflandırmasını* (seviye/şiddet) değiştirmek bu registry'de + Governance ile yapılır.

### 13.2 Şiddet ve Sınıflandırma Kararları

Bir kaynak kuralın belirsiz şiddeti (§6.4) veya seviye ataması tartışmalıysa, karar **Governance Board'a** aittir ve bu belgede kaydedilir. Editoryal yargı katmanı kuralları için otorite **Domain Owner + Governance**'tır (Editorial §11.3).

### 13.3 Denetlenebilirlik

Tüm validation sonuçları, override kayıtları ve şiddet kararları **denetlenebilir** olmalıdır (100.000+ blokta güven ve uyum için). Content health metrikleri (anayasa §19.7) bu registry'nin uygulanışını izler: Mandatory FAIL oranı, override sayısı, not-evaluated oranı.

## 14. Extension Points

Registry, mimariyi bozmadan genişleyebilir (anayasa §21.4 extension-point felsefesi). Bugün **implement edilmez**; yalnızca genişleme sözleşmesi olarak rezerve edilir (YAGNI).

| EP # | Genişleme noktası | Kural |
|------|-------------------|-------|
| VEP-1 | **Yeni validation seviyesi** | Yalnızca Governance ratifikasyonuyla; mevcut dokuz seviyeyle örtüşmemeli (NT-3 örtüşme testi ruhu) |
| VEP-2 | **Yeni kaynak-belge ailesi** | Yeni bir normatif belge eklenirse yeni prefix (`XX · <kod>`) ile registry'ye bağlanır; kuralları o belgede kalır |
| VEP-3 | **Yeni AI sinyali** | AIContract §21 kapalı kümesi Governance ile genişlerse §11.3 eşlemesi güncellenir |
| VEP-4 | **Yeni scope/locale** | Yeni `scope` (anayasa §21.4) eklenirse editoryal/dil kuralları scope'a parametrelenir; olgu-seviyesi kurallar locale-bağımsız kalır |
| VEP-5 | **Otomasyon derecesi yükseltme** | Bir Informational/Assisted kural, güvenilir otomasyon geldiğinde Governance ile Mandatory'ye yükseltilebilir |

**14.1** Genişleme **yeni kural icat etmez**; yalnızca yeni *kaynak* kuralları registry'ye bağlar veya mevcut kuralların sınıflandırmasını Governance ile günceller.

## 15. Future Validation

Aşağıdakiler bu belgenin **kapsamı dışıdır** ve gelecekte Governance/mühendislik kararı bekler (kayıt için):

- **FV-1:** Kesin eşik *değerleri* (semantic-duplicate benzerlik eşiği — BlockTypes §5.14/DUP-02; retry üst sınırı — AIContract §22.3; revalidation süreleri — anayasa §19.5). Registry *hangi kuralın eşiğe tabi olduğunu* söyler; değeri implementasyon/Governance belirler.
- **FV-2:** Editoryal yargı katmanının (blacklist-dışı öznellik) kısmen otomatikleştirilmesi. Bugün Assisted/Informational; güvenilir sınıflandırıcı gelirse VEP-5 ile yükseltilebilir.
- **FV-3:** Pedagojik yoğunluk (`P-02`) ölçümünün kesin operasyonelleştirilmesi (hangi cümle "değer katar"). Bugün ölçülebilir eşik (≥%80) tanımlı; ölçüm yöntemi implementasyon.
- **FV-4:** RAG/Agent boru hatlarında hierarchical grounding traceability denetiminin (AIContract §3.8) ölçekli uygulanması. Değişmez tanımlı; mekanizma implementasyon (AIContract OQ-6).

Bu maddeler **gelecekte kural üretme lisansı değildir**; yalnızca mevcut kuralların *eşik/otomasyon* boyutunun implementasyona bırakıldığını kaydeder.

## 16. Change Management

### 16.1 Kaynakla Senkronizasyon (Fan-Out)

Registry, dört kaynak belgeye **senkron** tutulur. Bir kaynak belgede kural eklenir/değişir/kaldırılırsa (kaynağın kendi Governance süreciyle), bu değişiklik **fan-out** (anayasa §19.6) ile registry'ye yansıtılır: ilgili satır güncellenir, seviye/şiddet yeniden atanır, çakışma yeniden denetlenir.

**16.1.1** Kaynak kod değişirse registry ID'yi **izler** (yeniden adlandırma kaynağın işidir, §7.1.1).
**16.1.2** Kaynakta bir kural **kaldırılırsa**, registry'den de kaldırılır (öksüz kural bırakılmaz); kaldırma changelog'a yazılır.
**16.1.3** İki kaynak arasında **yeni çelişki** doğarsa, registry §10.3'e kaydeder ve öncelik (§10.2) uygular; çözüm Governance'a bağlanır.

### 16.2 Registry Sürümleme

Bu belge **semantik sürümlenir**: kaynak eşlemesi/sınıflandırma değişimi → MINOR; yeni seviye/kaynak-aile → MINOR/MAJOR (etkiye göre); yazım/atıf düzeltmesi → PATCH. Registry sürümü, hangi kaynak sürümlerini konsolide ettiğini (kontrol tablosu) **her zaman** belirtir.

### 16.3 Değişmezlik ve İzlenebilirlik

Yayınlanmış bir registry sürümü **değişmezdir** (anayasa §19.2); değişiklik yeni sürüm üretir. "Hangi içerik hangi registry sürümüyle doğrulandı" sorusu cevaplanabilir olmalıdır (denetlenebilirlik, §13.3).

## 17. Red Team İncelemesi (Öz-Denetim)

Bu bölüm, belgenin **teslimden önce** kendi kendine yaptığı mimari denetimin bulgularını ve **uygulanan düzeltmeleri** kaydeder. İnceleme; çelişki, tekrar, deterministik olmayan kural, bakım maliyeti, ölçeklenebilirlik (100.000+ blok), AI Agent ve RAG açılarından yapıldı. Bulunan sorunlar teslimden önce düzeltildi.

### 17.1 Bulgu ve Düzeltme Tablosu

| # | Bulgu | Şiddet | Durum |
|---|-------|--------|-------|
| VR-01 | **Deterministik olmayan kural riski:** `P-02` (yoğunluk ≥%80) Mandatory-otomatik işaretlenmişti; ancak "değer katan cümle" ölçümü tam operasyonel değil (§15 FV-3). Otomatik determinizm iddiası ile çelişiyordu. | Yüksek | **DÜZELTİLDİ** — `P-02` kategori Mandatory kalır ama **Assisted düzleme** çekildi (§4.7/§6.4); operasyonelleşince VEP-5 ile yükseltilir. Determinizm dürüstlüğü korundu. |
| VR-02 | **Kapsam boşluğu:** Block Types `DRV-01` (Derived Block kaynak-bağımlılık) registry'de eksikti. | Orta | **DÜZELTİLDİ** — `BT · DRV-01` L4'e eklendi (§4.5); §5.2 Stale Queue ile bağlandı. |
| VR-03 | **Bakım maliyeti / drift riski:** Özet "Determinant" zamanla kaynaktan sürüklenebilir. | Orta | **DÜZELTİLDİ** — §8.1.1.1: uyuşmazlıkta **kaynak kazanır**; determinant yalnızca gezinme içindir. Change Management (§16) drift'i kapatır. |
| VR-04 | **Görünür çelişki:** Content Spec `M-01..M-10`'u tek "Semantic" katmanda listeler; registry bazılarını L4/L5'e ayırır — çelişki gibi görünebilir. | Düşük | **AÇIKLANDI (düzeltme gerekmez)** — Bu bir *çelişki değil, daha ince sınıflandırmadır* (§7.2). Kural kimliği/sahibi değişmez; yalnızca çalışma-seviyesi atanır. §17.2'de kayıtlı. |
| VR-05 | **Kod çakışması:** Editorial'ın `EG-01..12` red-team bulgu kimlikleri, editoryal validation kurallarıyla karışabilir. | Orta | **DÜZELTİLDİ (tasarımla)** — §7.1.2: registry editoryal kuralları `EG · F#`/`EG · ER-#`/`EG · ED-#` kaynak-kod bazlı gösterir; salt `EG-##` validation kuralı olarak kullanılmaz. |
| VR-06 | **"Yeni kural" sınırı:** Belirsiz şiddet çözümü (§6.4) yeni normatif karar gibi görünebilir. | Orta | **AÇIKLANDI** — Bu, kullanıcının istediği "çakışma yönetimi"dir; kaynak niyetiyle çelişmez, Governance-sahiplidir (§13.2) ve traceable'dır. Yeni *kural* değil, *sınıflandırma* kararıdır. |
| VR-07 | **Ölçeklenebilirlik (100k+):** Registry per-blok maliyet üretmemeli. | Bilgi | **DOĞRULANDI** — Registry sınıflandırmadır, per-blok saklama değil; batch raporlama (§11.2) ve fail-fast (§9.1.2) ölçeklenir. |
| VR-08 | **AI Agent / RAG:** Grounding traceability ölçekte korunmalı. | Bilgi | **DOĞRULANDI** — `AI · GROUND` + hierarchical grounding değişmezi (AIContract §3.8) FV-4 ile kayıtlı; RAG'da traceability laundering yasak. |

### 17.2 Ayrıntılı Notlar

**VR-04 (ince sınıflandırma, çelişki değil).** Content Specification §15, kuralları üç geniş katmanda (S/M/P) gruplar. Registry, aynı kuralları **çalışma seviyesine** göre daha ince ayırır (ör. `M-01` acyclic → L5 Graph; `M-07` PINNED → L4 Reference). Kural **kimliği, sahibi ve normatif içeriği değişmez**; yalnızca *hangi seviyede çalıştığı* atanır. Bu, Content Spec'in üç-katman modelinin bir **rafinasyonudur**, onunla çelişmez — çünkü Graph ve Reference, anlamsal (semantic) bütünlüğün alt-boyutlarıdır. Çift-listeleme yapılmaz (DRY): her kural tam olarak bir seviyede görünür.

**VR-06 (belirsiz şiddet = çakışma yönetimi).** Registry yeni kural icat etmez; ancak bazı kaynak kurallar belirsiz şiddet taşır (`P-02` "İşaretle/Reddet"). Kullanıcı talimatı registry'nin "çakışmaları yönetmesini" ister. Belirsizliği tek deterministik değere sabitlemek bu görevin parçasıdır; karar Governance-sahiplidir ve §6.4'te açıkça kayıtlıdır. Bu, kuralın *anlamını* değiştirmez, *uygulanabilirliğini* sağlar.

### 17.3 İnceleme Sonucu

Toplam 8 bulgu ele alındı: 4 düzeltme uygulandı (VR-01, VR-02, VR-03, VR-05), 2 açıklama/kayıt (VR-04, VR-06), 2 doğrulama (VR-07, VR-08). Düzeltmelerden sonra:
- **Çelişki yok:** Dört ana belgeyle ve belge-içi hiçbir çelişki kalmadı (VR-04 rafinasyon olarak açıklandı).
- **Tekrar yok (DRY):** Çoğaltılan kurallar tek kanonik sahibe indirgendi (§10.3); tip-özel kurallar aile-referansıyla kopyalanmadı.
- **Deterministik olmayan kural yok:** Tam-otomatik olamayan kurallar (P-02, editoryal yargı) açıkça Assisted/Informational işaretlendi; sahte determinizm iddiası yok.
- **SSoT korundu:** Kaynak kodlar yeniden adlandırılmadı; uyuşmazlıkta kaynak kazanır (§8.1.1.1).

### 17.4 Dördüncü Bağımsız Denetim (Gemini, RT4) ve Registry Authority Boundary

Bu alt bölüm, dördüncü bağımsız denetimin (Gemini) beş bulgusunu Principal Software/Knowledge Architect gözüyle değerlendirir ve uygulanan değişiklikleri kaydeder.

#### 17.4.0 Registry Authority Boundary (RT4-05 gereği — bağlayıcı sınır)

Bu **normatif sınır**, registry'nin "Zero New Rules" iddiasını korur ve §6.4.1 / §7.0.3 tarafından atıf alınır:

> **Registry, YALNIZCA organizasyon metadata'sı üretir:** immutable ID (§7.0), doğal-anahtar konumlandırma (§7.1), seviye ataması (§4), kategori *eşlemesi* (§6), çalışma sırası (§9), override *sınıflandırması* (§12) ve çakışma *kaydı* (§10.3).
> **Registry ASLA şunları üretmez:** yeni validation kuralı; yeni normatif eşik; kaynakta olmayan bir şiddet değeri.
> **Kaynak belirsiz/disjunctive olduğunda**, registry karar *vermez*; disjunction'ı **yüzeye çıkarır**, **Governance-pending** işaretler ve yalnızca **kaynağın sunduğu** seçeneklerden birini *şeffaf, geri alınabilir interim varsayılan* olarak uygular (§6.4b). Nihai karar Governance'ındır (§13.2).
> **Uyuşmazlıkta daima kaynak belge kazanır** (§8.1.1.1, §10.2).

#### 17.4.1 Decision Table

| # | Bulgu | Karar | Özet |
|---|-------|-------|------|
| RT4-01 | Rule ID: kaynak kod mu, immutable UUID mi? (10 yıl audit) | **ACCEPT** | İki-anahtar: immutable `VAL-####` (audit) + kaynak kod (natural key), §7.0. |
| RT4-02 | Override, Syntax/Structure gibi fiziksel kuralları kapsamalı mı? | **ACCEPT** | Fiziksel bütünlük Governance'tan bağımsız; S-01..05 + nesting non-overridable, §12.2. |
| RT4-03 | Hybrid validation tek kural mı, iki aşama mı? | **PARTIAL** | Tek kural/kimlik kalır; yürütme iki fazlı (Machine Detection + Human Resolution), §3.3. Kural bölme reddedildi. |
| RT4-04 | Fail-fast vs batch; kırık referansta short-circuit zorunlu mu? | **ACCEPT** | Dependency-aware short-circuit **zorunlu** (bağımlı kurallar); batch yalnızca bağımsızlar için, §9.1.4. |
| RT4-05 | "Zero New Rules" bozuluyor mu? Normatif karar üretiliyor mu? | **PARTIAL** | Tek gerçek aşım (P-02 "Mandatory" seçimi) düzeltildi → Governance-pending interim default; Authority Boundary (§17.4.0) eklendi. |

#### 17.4.2 Ayrıntılı Değerlendirme

**RT4-01 → ACCEPT.** *Gerekçe:* Kaynak kodlar 10 yıllık audit için değişmez değildir (refactor'da yeniden numaralanabilir). Immutable surrogate `VAL-####` audit kimliği + mutable kaynak kod (natural key) modeli, audit bütünlüğünü sağlar. *SSoT/Zero-New-Rules etkisi:* İhlal yok — ID kimliktir, kural içeriği değil; kimlik atamak organizasyon metadata'sıdır. *Bakım:* Düşük — versiyonlanmış eşleme kaydı; aralık şeması tanımlı, numara implementasyona bırakıldı. *Reddedilen alternatif:* Yalnızca kaynak kod — audit'te kırılgan.

**RT4-02 → ACCEPT.** *Gerekçe:* Fiziksel bütünlük (benzersiz ID, geçerli tip, zorunlu alan) bir *politika seçimi değil*, motorun çalışma önkoşuludur; Governance dahi kaldıramaz (bozuk veri üretir). §12.2'ye S-01..05 + `BT · nesting` eklendi; iki override-edilemezlik türü (fiziksel / mutlak guardrail) ayrıldı. *Çelişki:* Yok — kaynak S-kuralları zaten istisnasız "Reddet"tir; registry'nin önceki override-latitude'ü fazlaydı, şimdi kaynağa daha sadık. *Reddedilen alternatif:* Fiziksel kuralları Governance-override'a açık bırakmak — veri bütünlüğü riski.

**RT4-03 → PARTIAL.** *Gerekçe:* Hybrid kuralı iki *ayrı kurala bölmek* kimliği parçalar ve DRY/SSoT'u bozar (reddedildi). Ancak detection (senkron, makine) ile resolution (asenkron, insan) farklı pipeline aşamalarıdır (kabul). §3.3: tek kimlik, iki-fazlı yürütme; Machine Detection senkron pipeline'ı bloklamaz. *Performans:* Senkron doğrulama hybrid kurallardan yavaşlamaz; ağır iş review hattına devredilir. *Reddedilen alternatif:* İki ayrı kural/ID — fragmentasyon + çoğaltma.

**RT4-04 → ACCEPT.** *Gerekçe:* Kırık referanslı (`UNRESOLVED_REFERENCE`) bir node üzerinde Semantic/Graph çalıştırmak *yanıltıcı* sonuç üretir; bu yüzden bağımlı kurallar için short-circuit **zorunludur** (§9.1.4), opsiyonel değil. Batch yalnızca **bağımsız** ihlaller için korunur. Short-circuit edilen kural `not-evaluated (blocked by …)` raporlanır (determinizm korunur). *Reddedilen alternatif:* Her durumda batch — kırık bağımlılıkta geçersiz sonuç.

**RT4-05 → PARTIAL.** *Gerekçe:* Öz-denetim, registry'nin **tek gerçek normatif aşımını** buldu: `P-02` "İşaretle/Reddet" disjunction'ında registry kendiliğinden "Mandatory" seçmişti — kaynakta olmayan bir karar. Düzeltildi (§6.4b): registry artık disjunction'ı yüzeye çıkarır, Governance-pending işaretler, yalnızca kaynağın *sunduğu* daha katı seçeneği geri-alınabilir interim default olarak uygular. Diğer eşlemeler (P-03→Warning, DUP-02→Warning) zaten faithful'du. Authority Boundary (§17.4.0) eklendi. *Reddedilen alternatif:* "Registry hiçbir karar üretmesin" — registry'nin işlevi organizasyon metadata'sıdır; bunu üretmemek registry'yi işlevsiz kılar. Ayrım: organizasyon metadata (izinli) vs yeni normatif kural (yasak).

#### 17.4.3 Tutarlılık Doğrulaması (RT4 sonrası)

- **Content Specification:** S-01..05 non-overridable (§12.2) kaynağın istisnasız "Reddet"iyle hizalı; P-02 reframe kaynağın "İşaretle/Reddet" disjunction'ına sadık; M-06/M-01 non-overridable §14.3/§6 ile uyumlu.
- **Block Types:** `BT · nesting`/DUP/DRV/SUP eşlemeleri §5.9–§5.15 ile tutarlı; iki-fazlı hybrid §5.14 Soft Gate adjudication'ıyla hizalı.
- **Editorial Guidelines:** Machine Detection + Human Resolution, Editorial §3.1 (blacklist + reviewer) ve §11.2 ile birebir; escape hatch/blacklist eşlemeleri korundu.
- **AI Authoring Contract:** `AI · GROUND`/OC/DERIV non-overridable §27 ile; short-circuit sinyalleri (UNRESOLVED_REFERENCE) §24/§11.3 ile hizalı.
- **SSoT/DRY:** Yeni kural üretilmedi; immutable ID kimliktir, içerik değil; P-02 aşımı kaldırıldı. Çelişki bulunmadı.

## 18. Changelog

**Sürüm 1.1.0 — Dördüncü (Gemini) mimari denetiminin entegrasyonu.**

*Eklenenler:*
- §7.0 **İki-anahtarlı kimlik** (immutable `VAL-####` audit ID + kaynak kod natural key) + aralık şeması (RT4-01).
- §3.3 **Assisted kuralların iki-fazlı yürütmesi** (Machine Detection + Human Resolution) (RT4-03).
- §9.1.4 **Dependency-aware short-circuit** (bağımlı kurallar için zorunlu) + not-evaluated raporlama (RT4-04).
- §12.2.0 **Fiziksel bütünlük Governance'tan bağımsızdır** ilkesi; S-01..05 + `BT · nesting` non-overridable kümeye eklendi (RT4-02).
- §17.4.0 **Registry Authority Boundary** (Zero New Rules'un normatif sınırı) + §17.4 RT4 inceleme bölümü.

*Değiştirilenler:*
- §6.4 **yeniden yapılandırıldı** (RT4-05): faithful eşleme vs kaynak-disjunction ayrımı; `P-02` "Mandatory" registry-kararı kaldırıldı → Governance-pending interim default (kaynağın daha katı seçeneği).
- §7.1 başlığı "Kanonik Kimlik" → "Doğal Anahtar" (immutable ID §7.0'a taşındı).
- §9.1 "fail-fast opsiyonlu" → "batch + dependency-aware short-circuit"; §9.1.2/§9.1.3 güncellendi.
- Kontrol tablosu: Sürüm 1.0.0 → 1.1.0.

*Çıkarılanlar:* Registry'nin `P-02` için ürettiği tek normatif karar (RT4-05); yerini kaynağa-sadık interim default aldı. Başka kural çıkarılmadı.

**Sürüm 1.0.0 — İlk yayın (iskeletten tam Validation SSoT).**

*Eklenenler:*
- 16 ana bölüm (Amaç → Change Management) + Red Team öz-denetimi.
- **Konsolide Kural Kayıt Defteri** (§4): dört ana belgedeki tüm validation kuralları dokuz seviyede (Syntax, Structure, Semantic, Reference, Graph, Pedagogical, Editorial, AI, Governance) sınıflandırıldı; universal kurallar tam listelendi, tip-özel kurallar aile-referansıyla bağlandı (DRY).
- Validation Lifecycle (§5), Categories (§6), Naming Convention (§7), Rule Specification Format (§8), Execution Order (§9), Cross-Document Validation & precedence/çakışma yönetimi (§10), Error Reporting + AI sinyali eşlemesi (§11), Override Policy + non-overridable küme (§12), Governance (§13), Extension Points (§14), Future Validation (§15), Change Management/fan-out (§16).

*Öz-denetim düzeltmeleri (teslim öncesi):*
- VR-01: `P-02` Assisted düzleme çekildi (determinizm dürüstlüğü).
- VR-02: `BT · DRV-01` eklendi (kapsam boşluğu kapatıldı).
- VR-03: Determinant-kaynak uyuşmazlığında kaynak-kazanır güvencesi (§8.1.1.1).
- VR-05: `EG-##` kod çakışması namespace ile ayrıldı (§7.1.2).

*Tasarım kararları:*
- **Sıfır yeni kural:** Her kural dört kaynak belgeye izlenir; registry yalnızca organizasyon metadata'sı (seviye/kategori/şiddet/sıra/ID) üretir.
- **DRY/SSoT:** Kural içeriği çoğaltılmadı; kaynak kodlar korundu; çoğaltmalar tek kanonik sahibe indirgendi.
- Kod/JSON/regex/implementasyon üretilmedi; kesin eşik değerleri implementasyona bırakıldı (§15).

*Çıkarılanlar:* Yok (ilk yayın).

## 19. İlgili Dokümanlar

Teknik-eksen öncelik sırası **Content Specification §1.6**'da tanımlıdır (SSoT); bu belge o sırayı çoğaltmaz, yalnızca ona atıf verir (DRY). Çelişkide §1.6'nın bağlayıcı sırası uygulanır.

- [Content_Specification.md](./Content_Specification.md) — S/M/P kurallarının, guardrail'lerin, yaşam döngüsü ve governance'ın kaynağı.
- [Block_Types.md](./Block_Types.md) — Tip-özel ve universal (SUP/PLN/DRV/DUP/PRJ/DER) validation kodlarının kaynağı.
- [Editorial_Guidelines.md](./Editorial_Guidelines.md) — Editoryal validation kurallarının (F/ER/ED/blacklist/escape) kaynağı.
- [AI_Authoring_Contract.md](./AI_Authoring_Contract.md) — AI validation kurallarının (OC/PRE/GROUND/DERIV/sinyaller) kaynağı.

### Belge Bakım Notu

Bu belge dört kaynak belgeye **senkron** tutulur (Change Management §16 / fan-out). Kaynakta bir kural değişir/eklenir/kaldırılırsa registry Governance ile güncellenir. Registry **kural içeriğine sahip değildir**; yalnızca validation mantığının **sınıflandırma ve çalıştırma SSoT'udur**. Uyuşmazlıkta daima kaynak belge kazanır.

---


---

## Changelog (1.1.0 → 1.1.1)

- **[FIX/SSoT+DRY] SYS-05:** §19 İlgili Dokümanlar'daki çoğaltılmış öncelik listesi ((1) Content Specification, (2) Block Types, (3) Editorial Guidelines, (4) AI Authoring Contract, (5) bu belge) **kaldırıldı**; yerine Content Specification §1.6'ya **saf atıf** kondu. *Gerekçe:* Teknik-eksen öncelik sırasının SSoT'u §1.6'dır ve v1.0.0'dan beri değişmemiştir; bu belgedeki yerel kopya ondan sapmıştı. Belge zaten "üst belge kazanır" dediği için kopya **de jure hükümsüzdü** — silinmesi davranış değiştirmez, yalnızca SSoT'a döner (DRY). **Özellikle kritik:** bu belge kendini teknik-eksende **#5** ilan ediyordu; Content Spec §1.6 ise Validation Rules'ı **#2** sırasına koyar. Yani belge, SSoT'a aykırı olarak kendi önceliğini düşürüyordu.
- **[FIX/LINK] SYS-02:** Content Specification bağlantısı sürümden arındırılmış dosya adına (`Content_Specification.md`) düzeltildi.
- **[VER] 1.1.0 → 1.1.1 (PATCH):** Hiçbir normatif kural eklenmedi, kaldırılmadı veya anlamı değiştirilmedi; yalnızca hükümsüz çoğaltma temizliği.

*Validation Rules v1.1.1 — Son.*



