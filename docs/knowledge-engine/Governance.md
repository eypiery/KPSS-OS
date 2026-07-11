# Governance

> **Belge Sınıfı:** Yönetişim Anayasası (Process & Authority Constitution)
> **Bu belge nedir:** Knowledge Engine'in **sürecini, yetkisini ve karar mekanizmasını** tanımlar — sistemin uzun yıllar (10+), çok editörlü, çok reviewer'lı, AI-agent'lı bir ortamda **nasıl yönetileceğini**.
> **Bu belge ne DEĞİLDİR:** İçerik yazmayı öğretmez; Block Type tanımlamaz; Validation Rule üretmez; AI sözleşmesi değildir. **Hiçbir teknik kuralı sahiplenmez.** Teknik doğrular ilgili normatif belgelerde kalır (SSoT).

---

## Doküman Kontrol Bilgileri

| Alan | Değer |
|------|-------|
| Belge Adı | Governance |
| Sürüm | 1.3.0 |
| Önceki Sürüm | 1.2.0 |
| Bu Sürümün Kapsamı | Sistem-bütünü tutarlılık denetiminin (SYS turu) sonuçlandırılması. **İki düzeltme:** (SYS-01) Review Workflow yönetilen belge setine eklendi (7 → 8 belge); (SYS-04) §12.2 ↔ §22.1.2 dairesel atfı kırıldı, sürüm-uyum kaydının SSoT'u belge başlıklarındaki pin satırları olarak netleştirildi. Yeni yetki, mekanizma veya artefakt eklenmedi. |
| Önceki Kapsam (v1.2) | Çapraz-belge Red Team (Gemini) turunun değerlendirilmesi. **Tek düzeltme:** §Precedence teknik-eksen sıralamasının çoğaltılmış (ve Content Spec §1.6 ile çelişecek biçimde sürüklenmiş) listesi kaldırıldı; yerini SSoT'a saf atıf aldı (RT-XD-01). Diğer altı bulgu REJECT (bkz. Çapraz-Belge Red Team Değerlendirmesi). |
| Önceki Kapsam (v1.1) | İkinci (Gemini) mimari denetiminin değerlendirilmesi; RACI accountability düzeltmesi, non-overridable çoğaltma temizliği, prosedürel deadlock tie-break, independent/coordinated release ayrımı, downstream-impact hand-off (bkz. Red Team İncelemesi v1.1). |
| Belge Türü | Yönetişim Anayasası (Process/Authority) |
| Kapsam | Süreç, yetki, karar mekanizması, değişiklik yönetimi |
| Yönettiği Belge Seti | Aşağıdaki **yedi normatif belge** (§21) |
| Statü | **Sürecin SSoT'u.** Teknik kuralların SSoT'u **değildir**. |
| Değişiklik Politikası | Yalnızca Governance Board onayıyla (bu belge §11 RFC süreci) |

### Normatif Anahtar Kelimeler (RFC 2119)

Bu belge boyunca **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT**, **MAY** kelimeleri RFC 2119 anlamıyla ve **bağlayıcı** kullanılır.

### Yönetilen Normatif Belge Seti (Six Sources of Truth)

Bu anayasa aşağıdaki altı belgeyi **yönetir** ama **içeriğini yeniden yazmaz**. Her teknik doğrunun sahibi kendi belgesidir:

| # | Belge | Sahiplendiği teknik doğru (SSoT) |
|---|-------|-----------------------------------|
| 1 | Content Specification | Mimari, Fact Node, Concept Registry, Knowledge Graph, guardrail, yaşam döngüsü |
| 2 | Block Types | Block Type mimarisi, plane, derived, projection, deterministic derivation |
| 3 | Editorial Guidelines | Editoryal ton/dil/biçim, blacklist, escape hatch |
| 4 | AI Authoring Contract | AI üretim sözleşmesi, grounding, sinyaller |
| 5 | Validation Rules | Tüm doğrulama kurallarının konsolide registry'si |
| 6 | Terminology Glossary | Yüzey terim ↔ Concept ID leksik indeksi |

### Temel İlke: Governance Süreci Yönetir, İçeriği Değil

> **Governance, "kim, ne zaman, nasıl karar verir"i yönetir; "teknik olarak ne doğrudur"u yönetmez.**

Governance Board **MUST NOT** bir teknik kuralı kendi otoritesiyle *yazar, değiştirir veya geçersizleştirir*. Board yalnızca, o kuralı sahiplenen normatif belgenin **değişme sürecini** yönetir (§11 RFC, §24 ADR). Teknik doğru daima ilgili belgede kalır (SSoT); bu belge onu **çoğaltmaz** (DRY).

### Öncelik ve Çakışma (Precedence) — İki Eksen

Çakışma iki eksende çözülür ve karıştırılmaz:

| Eksen | Çakışma türü | Kazanan | Kaynak |
|-------|--------------|---------|--------|
| **Teknik eksen** | İki normatif belge teknik olarak çelişir | Öncelik sırası **Content Spec §1.6**'da tanımlıdır (SSoT). Bu belge o sırayı **çoğaltmaz**, yalnızca ona **atıf** verir (DRY); teknik-eksen çakışması §1.6'nın bağlayıcı sırasıyla çözülür. | Content Spec §1.6 |
| **Süreç ekseni** | Bir sürecin/yetkinin nasıl işleyeceği belirsiz/çelişkili | **Bu belge (Governance)** | Bu belge |

> **v1.2 notu (RT-XD-01).** Bu satırın önceki sürümü teknik-eksen sırasını **enumerasyonla çoğaltıyordu** ((1) Content Spec → (2) Block Types → … → (5) Validation Rules → …). Bu çoğaltma hem Governance'ın kendi "yalnızca atıf, çoğaltma değil" ilkesini (bkz. bu belgenin girişi ve §DR-1/DR-8) ihlal ediyor, hem de kaynağı olarak gösterdiği **Content Spec §1.6 ile çelişecek biçimde sürüklenmişti** (Validation Rules ve Block Types'ın göreli sırası §1.6'nın tersineydi). Çoğaltma kaldırıldı; SSoT tek yerde (§1.6) kalır ve drift yapısal olarak imkânsızlaşır. **Content Spec §1.6 değiştirilmedi** — SSoT odur; sürüklenmiş kopyayı SSoT'un üzerine yazmak SSoT'u tersine çevirmek olurdu.

**Kesişim kuralı:** Governance **MUST NOT** teknik çakışmayı süreç yetkisiyle *lehine çevirir*; yalnızca teknik-eksen önceliğinin **uygulanacağı süreci** işletir. Yani Board bir teknik anlaşmazlıkta "şu belge kazansın" diye oy kullanamaz; teknik öncelik zaten sabittir, Board yalnızca kararın *nasıl uygulanacağını* yönetir.

---

## İçindekiler

1. [Amaç](#1-amaç)
2. [Kapsam](#2-kapsam)
3. [Yetki Modeli](#3-yetki-modeli)
4. [Roller](#4-roller)
5. [Sorumluluklar](#5-sorumluluklar)
6. [RACI Matrisi](#6-raci-matrisi)
7. [Decision Authority](#7-decision-authority)
8. [Ownership Model](#8-ownership-model)
9. [Domain Ownership](#9-domain-ownership)
10. [Change Management](#10-change-management)
11. [RFC Süreci](#11-rfc-süreci)
12. [Versioning Policy](#12-versioning-policy)
13. [Deprecation Policy](#13-deprecation-policy)
14. [Exception Management](#14-exception-management)
15. [Escalation Process](#15-escalation-process)
16. [Review Cadence](#16-review-cadence)
17. [Release Governance](#17-release-governance)
18. [Quality Gates](#18-quality-gates)
19. [Risk Management](#19-risk-management)
20. [Audit Process](#20-audit-process)
21. [Documentation Governance](#21-documentation-governance)
22. [Cross Document Consistency](#22-cross-document-consistency)
23. [Breaking Change Policy](#23-breaking-change-policy)
24. [ADR (Architecture Decision Record) Yönetimi](#24-adr-architecture-decision-record-yönetimi)
25. [Extension Policy](#25-extension-policy)
26. [Future Scope Rules](#26-future-scope-rules)
27. [Changelog Policy](#27-changelog-policy)
- [Decision Record](#decision-record)
- [Design Rationale](#design-rationale)
- [Open Questions](#open-questions)
- [Extension Points](#extension-points)
- [Red Team İncelemesi v1.1 (Gemini Denetimi)](#red-team-i̇ncelemesi-v11-gemini-denetimi)
- [Changelog](#changelog)
- [İlgili Dokümanlar](#i̇lgili-dokümanlar)

---

## 1. Amaç

Bu belge, altı normatif belgeden oluşan bir bilgi sisteminin **10+ yıl boyunca, çok sayıda editör, reviewer ve AI Agent ile** tutarlı ve denetlenebilir biçimde yönetilebilmesini sağlar. Teknik belgeler *neyin doğru olduğunu* tanımlar; bu belge *bu doğruların kim tarafından, hangi süreçle değiştirileceğini, kimin neye karar vereceğini ve anlaşmazlıkların nasıl çözüleceğini* tanımlar. Amaç, sistemi **kişiye bağımlı olmaktan** çıkarıp **sürece bağlı** kılmak: bir kurucu ekip ayrılsa bile, yalnızca bu belge + altı normatif belge okunarak sistem güvenle yönetilebilmelidir.

## 2. Kapsam

### 2.1 Kapsam İçi (In Scope)

Roller, sorumluluklar, karar yetkisi; değişiklik yönetimi (RFC, ADR, versioning, deprecation, breaking change); istisna ve eskalasyon; inceleme ritmi, release yönetimi, kalite kapıları; risk, audit, dokümantasyon yönetişimi ve belgeler-arası tutarlılık süreci; genişleme ve gelecek-kapsam yönetişimi.

### 2.2 Kapsam Dışı — Non-Goals (Bu Belgenin ASLA Yapmadığı)

Bu belge **MUST NOT**: içerik yazmayı öğretir; Block Type/Fact Node/Concept tanımlar; Validation Rule üretir; AI üretim kuralı yazar; ton/dil/terim kuralı koyar; kod/JSON/örnek içerik içerir. Bunların tümü ilgili normatif belgelere aittir; bu belge onlara **atıf** verir, içeriklerini **çoğaltmaz** (DRY/SSoT).

## 3. Yetki Modeli

### 3.1 İki Katmanlı Yetki

| Katman | Yetki | Sahibi | Örnek |
|--------|-------|--------|-------|
| **Teknik doğruluk** | Bir kuralın *ne olduğu* | İlgili normatif belge + o belgenin Owner'ı | "Cümle ≤35 kelime" → Content Spec §11.3 |
| **Süreç ve karar** | Bir kuralın *nasıl/kim tarafından değiştirileceği* | Governance Board (bu belge) | RFC onayı, release kararı |

**3.1.1** Governance Board **MUST** yalnızca ikinci katmanda (süreç/karar) otoritedir.
**3.1.2** Governance Board **MUST NOT** bir teknik kuralın doğruluğu hakkında son sözü söyler; teknik doğruluk, ilgili belgenin Owner'ı ve o belgenin normatif metniyle belirlenir.
**3.1.3** Board'un teknik konudaki tek rolü, **anlaşmazlığı çözecek süreci işletmek** ve teknik-eksen önceliğini (§Precedence) uygulatmaktır.

### 3.2 Yetkinin Kaynağı ve Sınırı

Governance Board'un yetkisi **bu belgeden** gelir ve bu belgeyle sınırlıdır. Board **MUST NOT** bu belgede tanımlı olmayan bir yetkiyi kendine atfeder; yeni yetki yalnızca bu belgenin RFC süreciyle (§11) eklenir.

## 4. Roller

Roller **görevlerle** tanımlanır, kişilerle değil; bir kişi birden çok rol taşıyabilir, ancak **çıkar çatışması** yaratan roller (ör. bir içeriğin hem Author'u hem tek Reviewer'ı) aynı kişide birleşemez (dört-göz ilkesi, Content Spec §17.3).

| Rol | Tanım | Kaynak |
|-----|-------|--------|
| **Author** | İçerik üreten insan | Content Spec §17 |
| **AI Agent (Producer)** | İçerik üreten AI; insan-review'dan muaf değildir | AI Contract §28 |
| **Reviewer** | Bağımsız inceleyen; teknik+editoryal denetim | Content Spec §17.3; Editorial §11 |
| **Unit Owner** | Tek bir varlığın (Block/Concept/Fact Node) sorumlusu | Content Spec §18.5 |
| **Domain Owner** | Bir alanın (ör. Matematik) tüm varlıklarının sorumlusu | Content Spec §18.5 |
| **Knowledge Architect** | Grafik/kavram tutarlılığının koruyucusu | Content Spec §1.5 |
| **Document Owner** | Altı normatif belgeden birinin sahibi | Bu belge §21 |
| **Release Manager** | Koordineli sürüm yayınından sorumlu | Bu belge §17 |
| **Auditor** | Denetim ve uygunluk incelemesi yapan bağımsız rol | Bu belge §20 |
| **Governance Board** | Süreç/yetki otoritesi; RFC/ADR/istisna onayı | Content Spec §18.1 |

**4.1** Her rol **MUST** tanımlı ve atanmış olmalıdır; **sahipsiz rol yasaktır** (Content Spec §18.2 ruhu).
**4.2** AI Agent bir **roldür ama yetki sahibi değildir**: üretebilir, ama onaylayamaz, karar veremez, istisna alamaz (AI Contract §2, §28).

## 5. Sorumluluklar

Her rolün sorumluluğu, **hangi belgenin** otoritesine tabi olduğuyla birlikte tanımlanır. Governance yeni sorumluluk *icat etmez*; mevcut belgelerdeki sorumlulukları **süreç düzeyinde bağlar**.

| Rol | Temel Sorumluluk (MUST) | Tabi olduğu otorite |
|-----|--------------------------|----------------------|
| Author | Kurallara uygun içerik üretmek; öz-denetim | Content Spec, Editorial, (AI ise) AI Contract |
| AI Agent | Grounding'e sadık, deterministik üretim; sinyalle durma | AI Contract |
| Reviewer | Bağımsız teknik+editoryal denetim; PASS/FAIL kararı | Validation Rules, Editorial |
| Unit Owner | Varlığın doğruluğu/güncelliği | Content Spec §18 |
| Domain Owner | Alan tutarlılığı, terminoloji otoritesi, devir garantisi | Content Spec §18.5, Editorial §11.3 |
| Knowledge Architect | Grafik/kavram bütünlüğü | Content Spec §6, §7 |
| Document Owner | Belgenin doğruluğu, güncelliği, changelog'u | Bu belge §21, §27 |
| Release Manager | Koordineli, geçerli sürüm yayını | Bu belge §17 |
| Auditor | Bağımsız uygunluk/denetim | Bu belge §20 |
| Governance Board | Süreç/yetki/istisna kararları; teknik doğruya karışmama | Bu belge |

## 6. RACI Matrisi

Bu matris, **süreç faaliyetleri** için sorumluluğu tanımlar. Content Spec §18.3 RACI'sini *içerik üretim* düzeyinde bırakır; bu matris onu **süreç/yönetişim** düzeyinde tamamlar (çoğaltmaz).

> R = Responsible (yürüten), A = Accountable (hesap veren, tek), C = Consulted (danışılan), I = Informed (bilgilendirilen).

| Faaliyet | Author/AI | Reviewer | Domain Owner | Document Owner | Release Mgr | Governance Board |
|----------|-----------|----------|--------------|-----------------|-------------|-------------------|
| İçerik üretimi | R | C | A | I | I | I |
| İçerik review/onay | I | R | A | I | I | I |
| **Normatif belge içerik değişikliği** (teknik) | I | C | C | **A** (R) | I | C |
| **RFC/merge süreç ratifikasyonu** (kapı) | I | C | C | C | I | **A** (R) |
| **ADR içeriği** (teknik karar gerekçesi) | I | C | C | **A** (R) | I | C |
| Sürüm yükseltme (versioning — süreç kapısı) | I | I | C | C | C | A |
| Release (yayın kapısı) | I | I | C | C | R | A |
| Deprecation *onayı* (süreç kapısı) | I | C | R | C | I | A |
| Breaking change *onayı* (süreç kapısı) | I | C | C | C | C | R/A |
| İstisna (exception) onayı | I | C | C | I | I | R/A |
| Eskalasyon (süreç) çözümü | I | C | C | C | I | R/A |
| Audit | I | I | C | C | I | A (Auditor R) |

**6.1** Her faaliyetin **tam olarak bir A** (Accountable) rolü olmalıdır (belirsiz hesap-verebilirlik yasak).
**6.2 İçerik vs Süreç accountability ayrımı (v1.1 — RT2-01).** Bir normatif belge değişikliğinin **teknik içeriği** (yeni kuralın ne dediği) ve **süreç ratifikasyonu** (RFC/consistency kapısından geçip birleştirilebilir mi) **iki ayrı faaliyettir**. Teknik içeriğin ve ADR gerekçesinin **A'sı ilgili Document Owner'dır** (§3.1.2: Board teknik doğruyu sahiplenmez); RFC/merge/release *süreç kapısının* A'sı **Governance Board'dur**. Böylece Board asla teknik içeriğin accountable'ı olmaz; yalnızca sürecin. Bu, v1.0'daki "RFC içerik değişikliği A=Board" tutarsızlığını (§6.2 ile çelişiyordu) giderir.

## 7. Decision Authority

### 7.1 Karar Türleri ve Yetki Eşlemesi

Kararlar türlerine göre farklı yetkilere bağlanır. Governance **MUST** her kararı doğru türe ve otoriteye yönlendirir.

| Karar türü | Kim karar verir | Governance'ın rolü |
|------------|-----------------|--------------------|
| **Teknik kural içeriği** (ör. bir eşik değeri) | İlgili Document Owner + RFC (§11) | Süreci işletir; içeriğe karışmaz |
| **Teknik çakışma çözümü** | Teknik-eksen önceliği (§Precedence) belirler | Öncelik uygulanır; Board oy vermez |
| **Süreç/yetki değişikliği** | Governance Board (bu belge RFC'si) | Karar sahibi |
| **Release / versioning** | Release Manager + Board onayı | Karar sahibi |
| **İstisna (exception)** | Governance Board (§14) | Karar sahibi; non-overridable'ları veremez |
| **Deprecation / breaking change** | Domain/Document Owner öneri + Board onayı | Karar sahibi |
| **İçerik kabul/ret** | Reviewer (§Validation) | Karışmaz |

**7.1.1** Bir karar hangi türe girdiği belirsizse, **süreç kararı** varsayılır ve Governance Board sınıflandırır; ancak sınıflandırma sonucu **teknik** çıkarsa, karar ilgili Document Owner'a **MUST** devredilir.
**7.1.2** Governance Board bir teknik kararı **MUST NOT** kendi lehine sonuçlandırır; yalnızca kararın alınacağı süreci ve otoriteyi belirler.

## 8. Ownership Model

### 8.1 Sahipsizlik Yasağı

Platformdaki **her** varlığın (Block, Concept, Fact Node, Page, ve **her normatif belgenin**) tanımlı bir sahibi **MUST** vardır (Content Spec §18.2). **Sahipsiz varlık/belge yasaktır.** Governance bu ilkeyi *süreç düzeyinde* garantiler; teknik ownership kuralları Content Spec §18'de kalır (çoğaltılmaz).

### 8.2 Sahiplik Devri

Bir sahip ayrıldığında, sahiplik **MUST** devredilir; devir tamamlanana kadar sorumluluk üst katmana (Unit Owner → Domain Owner → Board) **otomatik** düşer (Content Spec §18.5). Governance, devir sürecinin **tamamlanmasını** denetler; devir kaydı audit'e (§20) tabidir.

### 8.3 Belge Sahipliği

Altı normatif belgenin **her biri MUST** bir Document Owner'a sahiptir (§21). Document Owner, belgenin teknik doğruluğundan ve güncelliğinden hesap verir; ancak belgenin *değişme süreci* Governance'a (RFC §11) tabidir.

## 9. Domain Ownership

### 9.1 Alan Sahipliği

Her **alan** (ör. Matematik, Tarih, Coğrafya, Vatandaşlık, Türkçe) bir **Domain Owner**'a sahiptir (Content Spec §18.5). Domain Owner, o alanın terminoloji tutarlılığından, Concept Lifecycle onaylarından ve birey sahip ayrıldığında devir garantisinden sorumludur. Governance yeni domain kuralı *icat etmez*; §18.5'i süreç düzeyinde bağlar.

### 9.2 Domain Owner'ın Yetki Sınırı

Domain Owner, kendi alanında **teknik doğruluk** ve **terminoloji** otoritesidir (Editorial §11.3); ancak platform-geneli süreç/yetki değişiklikleri **MUST** Governance Board'a aittir. İki alan çakışırsa (ör. eşadlı terim), çözüm Domain Owner'lar + Board eskalasyonuyla (§15) yapılır.

## 10. Change Management

### 10.1 Değişikliğin Tek Kapısı: RFC

Herhangi bir normatif belgeye yapılan **her** değişiklik **MUST** RFC sürecinden (§11) geçer. Doğrudan, kayıtsız değişiklik **MUST NOT** yapılır (Content Spec §18.4 kayıtsız-sapma-yasağı ruhu). Bu, "sessiz düzenleme"yi (Content Spec AP-25) yönetişim düzeyinde de yasaklar.

### 10.2 Fan-Out (Yayılım) Zorunluluğu

Bir belgedeki değişiklik başka belgeleri etkiliyorsa (ör. yeni bir kenar tipi → Validation registry), değişiklik **MUST** fan-out (Content Spec §19.6) ile etkilenen belgelere yansıtılır ve **belgeler-arası tutarlılık** (§22) yeniden doğrulanır. Governance, fan-out'un **tamamlanmasını** RFC kapanışının koşulu yapar.

### 10.3 Downstream-Impact Hand-Off (Execution Layer) — v1.1 (RT2-05)

Normatif belgeler, bir **execution layer** tarafından operasyonel hâle getirilir (system prompt, guardrail gerçeklemesi, runtime configuration vb.). Bu katman **implementasyondur** ve bu belgenin yönettiği yedi-belgelik setin **dışındadır** (§2.2; Content Spec §1.4). Governance bu artefaktları **yönetmez** — aksi Separation of Concerns ve scope ihlali olurdu (bkz. RT2-05 reddi).

Ancak spec↔implementasyon **drift'ini** önlemek için hafif bir **hand-off** eklenir:

**10.3.1** Bir normatif değişiklik operasyonel etkiye sahipse (ör. AI Contract guardrail'i, Validation kuralı değişimi), değişiklik **SHOULD** ilgili **implementation owner**'lara *drift ihtimali* olarak bildirilir; bu owner'lar execution layer'ı **bağımsız olarak** kendi süreçleriyle gözden geçirir.
**10.3.2** Bu bir **bildirim/devir (hand-off)** noktasıdır; execution layer artefaktları fan-out'un **yönetilen hedefi DEĞİLDİR** ve bu belgenin scope'una **girmez**. Governance yalnızca sınırdaki hand-off'un yapılmasını süreç olarak tanımlar; artefaktın doğruluğu implementasyon/mühendislik sürecine aittir.
**10.3.3** Bu, "spec değişti ama kimse implementasyonu güncellemedi" drift'ini görünür kılar — yeni bir yönetilen katman eklemeden (KISS/scope korunur).

### 10.4 Değişiklik İzlenebilirliği

Her değişiklik **MUST** izlenebilir olmalıdır: RFC kimliği, ADR (§24), etkilenen belgeler, sürüm etkisi ve onaylayan. Değişmezlik ve izlenebilirlik, audit (§20) ve Version Pinning (Content Spec §9.4) ile desteklenir.

## 11. RFC Süreci

### 11.1 RFC Nedir

RFC (Request for Change), bir normatif belgeye önerilen değişikliğin **resmî, kayıtlı ve incelenebilir** teklifidir. Governance'ın değişiklik yönetiminin **çekirdek mekanizmasıdır**.

### 11.2 RFC Aşamaları (MUST sırayla)

| # | Aşama | Zorunluluk |
|---|-------|------------|
| 1 | **Draft** | Öneren RFC'yi yazar: problem, önerilen değişiklik, etkilenen belge(ler), sürüm etkisi, geriye-uyum |
| 2 | **Review** | İlgili Document Owner + Domain Owner + (etkilenense) diğer belge Owner'ları inceler |
| 3 | **Consistency Check** | Belgeler-arası tutarlılık (§22) ve teknik-eksen öncelik denetimi |
| 4 | **Decision** | Governance Board **ACCEPT / PARTIAL / REJECT** kararı verir; gerekçe kayıtlı |
| 5 | **ADR** | Kabul edilen karar bir ADR'ye (§24) yazılır |
| 6 | **Apply + Fan-Out** | Değişiklik uygulanır, fan-out (§10.2) tamamlanır, sürüm yükseltilir (§12) |
| 7 | **Release** | Değişiklik release governance (§17) ile yayınlanır |

**11.2.1** Hiçbir aşama **MUST NOT** atlanır; teknik değişiklikte Document Owner onayı, süreç değişikliğinde Board onayı **zorunludur**.
**11.2.2** RFC kararı **teknik** bir kural içeriğini değiştiriyorsa, Board **MUST** kararı ilgili Document Owner'ın teknik onayına bağlar (Board içeriğe tek başına karar vermez, §3.1.2).

### 11.3 Quorum ve Zaman

RFC kararı için Governance Board **SHOULD** tanımlı bir quorum ile toplanır; quorum ve süre (SLA) kesin **değerleri** bu belgede sabitlenmez — bunlar Board'un işleyiş kararıdır (§Open Questions OQ-1) ve implementasyona/operasyona bırakılır. Ancak **kayıt, gerekçe ve izlenebilirlik MUST**'tır.

### 11.4 Acil Değişiklik (Emergency RFC)

Güvenlik/bütünlük tehdidi gibi acil durumlarda hızlandırılmış bir RFC **MAY** kullanılır; ancak (a) yine kayıtlıdır, (b) sonradan tam review **MUST** yapılır, (c) hiçbir non-overridable kuralı (Validation §12.2) gevşetemez.

## 12. Versioning Policy

### 12.1 Semantik Sürümleme (Governance Katmanı)

Her normatif belge **MUST** semantik sürümlenir (MAJOR.MINOR.PATCH). **Semver artış ölçütleri her belgenin kendi normatif metnindedir** (ör. Content Spec §9.3, Block Types §12, Validation §16.2); Governance bunları **yeniden tanımlamaz** — yalnızca **tutarlı uygulanmasını** ve doğru sürümün yükseltilmesini yönetir.

| Artış | Governance yorumu (süreç) | Teknik ölçüt sahibi |
|-------|----------------------------|----------------------|
| **MAJOR** | Geriye-uyumu bozan; breaking change süreci (§23) tetiklenir | İlgili belge |
| **MINOR** | Geriye-uyumlu ekleme; standart RFC | İlgili belge |
| **PATCH** | Anlamı değiştirmeyen düzeltme; hafif RFC | İlgili belge |

**12.1.1** Sürüm yükseltme kararı **MUST** RFC'ye (§11) ve doğru artış tipine bağlıdır; sürüm atlama/geri gitme **MUST NOT**.
**12.1.2** Yayınlanmış bir sürüm **değişmezdir (immutable)**; değişiklik yeni sürüm üretir (Content Spec §19.2). "Hangi içerik hangi belge sürümüyle üretildi/doğrulandı" izlenebilir olmalıdır (Version Pinning, Content Spec §9.4; Validation §16.3).

### 12.2 Belge Seti Sürüm Uyumu

Belgeler birbirine bağımlı olduğundan (bir belge diğerinin sürümüne atıf verir — ör. Validation "Block Types v1.2.0"a bağlı), Governance **MUST** bir belge sürümü yükselince bağımlı belgelerin **sürüm pinlerini** güncelletir. Sürüm uyumunun kaydı **ayrı bir artefakt değildir**: her belgenin kendi doküman-kontrol tablosundaki "Bağlı … Sürümü" pinleri bu kaydın SSoT'udur (§22.1.2). Uyumsuz sürüm kombinasyonu yayınlanamaz.

## 13. Deprecation Policy

### 13.1 Süreç, Teknik Kural Değil

Deprecation'ın **teknik kuralları** ilgili belgelerdedir (Content Spec §19.3: silme-yok, replacement, geçiş süresi; Block Types §12.3 tip deprecation). Governance bunları **çoğaltmaz**; yalnızca **deprecation kararının süreç ve yetkisini** yönetir.

### 13.2 Deprecation Süreci (MUST)

| # | Adım | Sorumlu |
|---|------|---------|
| 1 | Deprecation önerisi (gerekçe + replacement + geçiş planı) | Domain/Document Owner |
| 2 | Etki analizi (fan-out, bağımlılar) | Owner + Knowledge Architect |
| 3 | Board onayı | Governance Board |
| 4 | Duyuru + geçiş süresi ilanı | Release Manager |
| 5 | İzleme (deprecated kullanım metriği) | Auditor |

**13.2.1** Deprecation kararı **MUST** Board onaylı ve kayıtlıdır (ADR §24).
**13.2.2** Deprecated bir varlık/kural **MUST NOT** silinir (izlenebilirlik); teknik kural Content Spec §19.3'te kalır.
**13.2.3** Bir non-overridable kuralın (Validation §12.2) deprecation'ı **MUST NOT** yapılır bir istisna olarak; ancak ilgili belgenin RFC'siyle (yeni sürüm) kaldırılması ayrı bir teknik karardır ve teknik-eksen sürecine tabidir.

## 14. Exception Management

### 14.1 İstisnanın Süreci

Bir kuraldan sapma (exception) **yalnızca** Governance Board'un **yazılı, gerekçeli ve süreli** istisnasıyla mümkündür (Content Spec §18.4). Governance, istisnanın **teknik içeriğini** değil, **verilme sürecini** yönetir.

**14.1.1** Her istisna **MUST** kaydeder: hangi kural, kapsam, gerekçe, onaylayan, ve **gözden geçirme tarihi**. Süresiz istisna **MUST NOT** verilir.
**14.1.2** İstisna kayıtları **MUST** denetlenebilir (§20) ve Review Cadence'te (§16) yeniden değerlendirilir.

### 14.2 İstisna Verilemez Kurallar (Non-Overridable)

Governance Board **MUST NOT**, ilgili normatif belgeler tarafından **non-overridable** olarak sınıflandırılmış hiçbir kurala istisna verir; bunlar teknik-mutlaktır ve süreç yetkisiyle askıya alınamaz.

**14.2.0 Non-overridable kümesinin SSoT'u (v1.1 — RT2-03).** Hangi kuralların non-overridable olduğunun **tek yetkili tanımı (SSoT)** ilgili normatif belgelerdedir: **Validation Rules §12.2** (fiziksel bütünlük + mutlak guardrail konsolidasyonu) ve **AI Authoring Contract §27** (mutlak yasaklar). Bu belge, bu kümeyi **listelemez/örneklemez** — çünkü örneklemek, kümenin SSoT'unu çoğaltmak (DRY ihlali) ve Validation §12.2 değişince drift üretmek olurdu. Governance yalnızca **süreç kuralını** koyar: *"Board, o belgelerin non-overridable işaretlediği hiçbir şeye istisna veremez."* Küme değişirse Governance kuralı otomatik olarak güncel kalır (referans, kopya değil).

**14.2.1** Non-overridable bir kurala istisna talebi **MUST** reddedilir ve talebin kendisi bir uygunsuzluk olarak kaydedilir (§20). Bu, "Governance her şeyi override edebilir" yanılgısını kapatır.

## 15. Escalation Process

### 15.1 Eskalasyon Zinciri

Anlaşmazlıklar **MUST** tanımlı bir zincirde yükselir; her seviye çözemezse bir üste taşınır:

```
Author/AI ⇄ Reviewer
      ↓ (çözülemezse)
Unit Owner → Domain Owner
      ↓ (çözülemezse)
Knowledge Architect / Document Owner
      ↓ (çözülemezse)
Governance Board  → (nihai süreç kararı)
```

**15.1.1** **Teknik** anlaşmazlıklar, teknik-eksen önceliğiyle (§Precedence) çözülür; Board yalnızca sürecin işlemesini sağlar, teknik tarafı **seçmez** (§3.1.2).
**15.1.2** **Süreç/yetki** anlaşmazlıklarında **nihai karar Governance Board'undur**.
**15.1.3** Her eskalasyon **MUST** kayıtlıdır (kim, ne zaman, neden yükseltti, sonuç); kayıt audit'e (§20) tabidir.

### 15.2 Deadlock Çözümü

**15.2.1 Prosedürel tie-break (teknik tie-break DEĞİL) — v1.1 (RT2-02).** İki Document/Domain Owner **teknik** bir konuda anlaşamazsa ve bu bir belge-vs-belge çakışması değilse (yani §Precedence doğrudan çözmüyorsa), çözüm **prosedüreldir, teknik değildir**:

- **Güvenli varsayılan (status quo prevails):** Uzmanlar konsensüse varana kadar **değişiklik ilerlemez**; mevcut yayınlanmış durum korunur. Konsensüssüz bir değişiklik bir risktir; muhafazakâr varsayılan sistemi korur.
- **Çözüm yolu:** Anlaşmazlık, tarafların bir **RFC** (§11) ile somut öneri + gerekçe sunmasıyla ilerler; karar yine ilgili Document Owner'ın teknik accountability'si (§6.2) ve gerekiyorsa teknik-eksen önceliğiyle (§Precedence) alınır.
- **Board'un rolü:** Board **prosedürü** işletir (status quo'yu uygular, RFC'yi ister, kaydı tutar); teknik tarafın *hangisinin doğru olduğuna* **MUST NOT** karar verir (§3.1.2).

**15.2.2 Teknik arbiter reddedildi.** Deadlock için Board'a teknik-hakem yetkisi vermek veya yeni bir "teknik tahkim" rolü eklemek **reddedilmiştir**: (a) Board'un teknik doğruyu seçmesi §3.1.2/SSoT'u ihlal eder; (b) yeni rol scope büyütmedir (YAGNI/KISS). Prosedürel güvenli-varsayılan, yeni yetki/rol eklemeden deadlock'u çözer.

**15.2.3** Deadlock ve çözümü **MUST** kaydedilir (audit §20). Board'un iç oylama deadlock'u için kesin tie-break işleyiş ayrıntısı Board kararıdır (§Open Questions OQ-2); ancak **varsayılan daima status quo**'dur (güvenli).

## 16. Review Cadence

### 16.1 Periyodik İncelemeler

Sistem, insan hafızasına değil **düzenli ritme** dayanmalıdır. Aşağıdaki incelemeler **MUST** periyodik yapılır; kesin süreler Board tarafından belirlenir (implementasyon/operasyon, §Open Questions):

| İnceleme | Kapsam | Kaynak |
|----------|--------|--------|
| **İçerik revalidation** | Oynaklık katmanına göre içerik | Content Spec §19.5 |
| **Belge review** | Altı normatif belge + bu belge güncelliği | §21 |
| **İstisna review** | Aktif istisnaların gözden geçirilmesi | §14 |
| **Risk review** | Risk register (§19) güncellemesi | §19 |
| **Consistency review** | Belgeler-arası tutarlılık (§22) | §22 |

**16.1.1** Revalidation'ın **teknik ölçütleri** Content Spec §19.5'tedir; Governance yalnızca **ritmi ve tamamlanmayı** yönetir (çoğaltmaz).

## 17. Release Governance

### 17.1 Independent vs Coordinated Release (v1.1 — RT2-04)

Her değişiklik koordineli (lockstep) release gerektirmez; bu, gereksiz kuplaj ve darboğaz üretir. Release türü, değişikliğin **fan-out kapsamına** (§10.2) göre **deterministik** belirlenir:

| Release türü | Ne zaman | Koşul |
|--------------|----------|-------|
| **Independent Release** | Değişiklik **tek belgeyle** sınırlı, fan-out **boş** ve sürüm-uyum matrisi (§12.2) etkilenmiyor | Tek belge bağımsız yayınlanabilir |
| **Coordinated Release** | Değişiklik **belgeler-arası fan-out** üretiyor veya sürüm-uyum matrisini etkiliyor | Etkilenen belgeler **birlikte** yayınlanır (zorunlu) |

**17.1.0** Release türü **MUST** fan-out analiziyle (§10.2) belirlenir: fan-out boş **ve** hiçbir cross-document bağımlılık/uyum-matrisi değişmiyorsa Independent Release **MAY**; aksi hâlde Coordinated Release **MUST**. Bu ayrım yeni makine eklemez; mevcut fan-out/consistency mekanizmasını release kararına bağlar (KISS). Şüphe hâlinde varsayılan **Coordinated**'dır (güvenli).

Her iki türde de Release Manager **MUST**: sürüm uyum matrisini (§12.2) doğrular, tüm Quality Gate'lerin (§18) geçtiğini teyit eder, ve Board onayıyla yayınlar.

**17.1.1** Bir release **MUST NOT** yayınlanır eğer: herhangi bir Mandatory Quality Gate FAIL ise; belgeler-arası tutarlılık (§22) bozuksa; veya uyumsuz sürüm kombinasyonu varsa.
**17.1.2** Her release **MUST** bir **release kaydı** üretir: dahil edilen RFC/ADR'ler, sürüm değişimleri, breaking change durumu, geriye-uyum notu.

### 17.2 Geri Alma (Rollback)

Bir release sonrası kritik bir bütünlük sorunu tespit edilirse, **rollback** süreci **MUST** tanımlıdır: önceki değişmez sürüme dönüş, sorunun ADR'de kaydı, ve düzeltme RFC'si. Rollback, non-overridable kuralları **MUST NOT** gevşetir.

## 18. Quality Gates

### 18.1 Kapılar Süreçtir; Ölçüt Teknik Belgededir

Quality Gate, bir değişikliğin/içeriğin ilerlemeden önce geçmesi **zorunlu** kontrol noktalarıdır. Governance **kapı sürecini** tanımlar; **kapı ölçütleri** teknik belgelere aittir (çoğaltılmaz).

| Kapı | Ölçüt sahibi (teknik) | Governance rolü |
|------|------------------------|------------------|
| **Validation Gate** | Validation Rules (S/M/P/BT/EG/AI, PASS gerekli) | Kapının çalıştırılması + FAIL'de durdurma |
| **Review Gate** | Content Spec §17.3, Editorial §11.2 | Bağımsız review zorunluluğu |
| **Consistency Gate** | Bu belge §22 | Belgeler-arası tutarlılık |
| **Definition of Done Gate** | Content Spec §16.2, Editorial §12 | DoD tamamlanması |
| **AI Traceability Gate** (AI içerik) | AI Contract §28, §10.6 | İnsan traceability teyidi |

**18.1.1** Herhangi bir **Mandatory** kapı FAIL ise, içerik/değişiklik **MUST NOT** ilerler (Validation §6 kategorileri). Governance kapıyı **atlatamaz**; kapı ölçütünü değiştirmek ancak ilgili belgenin RFC'siyle olur.
**18.1.2** Governance Board bir Quality Gate'i **MUST NOT** kendi kararıyla by-pass eder; by-pass yalnızca ilgili teknik belgenin kuralı (ve varsa istisna §14, non-overridable hariç) çerçevesinde mümkündür.

## 19. Risk Management

### 19.1 Risk Register

Governance **MUST** bir **risk register** tutar: mimari, süreç, ölçek ve operasyonel riskler; her risk için sahip, olasılık/etki, ve azaltma planı. Risk register Review Cadence'te (§16) güncellenir.

### 19.2 Risk Sınıfları

| Sınıf | Örnek | Sahip |
|-------|-------|-------|
| **Mimari risk** | SSoT erozyonu, çoğaltma drift'i | Knowledge Architect + Board |
| **Süreç riski** | RFC atlanması, kayıtsız değişiklik | Board |
| **Ölçek riski** | 100k+ blok / 1M+ Fact Node darboğazı | Domain Owner + Board |
| **AI riski** | Guardrail zayıflaması, hallucination sızması | AI Contract Owner + Board |
| **Operasyonel risk** | Sahip ayrılması, bilgi kaybı | Domain Owner + Board |

**19.2.1** Governance, risklerin **teknik çözümünü** üretmez (o ilgili belgelerin işidir); riskin **görünürlüğünü, sahipliğini ve karar sürecini** yönetir.
**19.2.2** SSoT/DRY erozyonu **kritik mimari risk** sayılır ve her RFC'de (§11.2 Consistency Check) proaktif denetlenir.

## 20. Audit Process

### 20.1 Denetlenebilirlik Zorunluluğu

Sistem, 10+ yıl boyunca **denetlenebilir** olmalıdır. Auditor **MUST** bağımsız bir roldür (denetlediği süreci yürütmeyen). Audit kapsamı:

| Denetlenen | Kaynak |
|------------|--------|
| İstisna kayıtları (kural, süre, gerekçe) | §14; Content Spec §18.4 |
| Override kayıtları | Validation §12.3 |
| RFC/ADR bütünlüğü | §11, §24 |
| Sürüm/release izlenebilirliği | §12, §17 |
| Sahiplik (sahipsiz varlık = bulgu) | §8; Content Spec §18.5 |
| Content health metrikleri | Content Spec §19.7 |
| Immutable audit ID kullanımı | Validation §7.0 |

**20.1.1** Audit bulguları **MUST** kaydedilir ve düzeltme için ilgili sahibe atanır; kritik bulgular Board'a eskale edilir (§15).
**20.1.2** Audit, teknik doğruyu **yeniden yargılamaz**; yalnızca **sürece uyumu** denetler (governance kapsamı).

## 21. Documentation Governance

### 21.1 Yönetilen Belge Seti

Bu anayasa, aşağıdaki **sekiz belgeyi** (yedi normatif + bu belge) bir **yönetilen set** olarak ele alır. Her belgenin bir Document Owner'ı **MUST** vardır (§8.3).

| # | Belge | Rolü | Owner sorumluluğu |
|---|-------|------|--------------------|
| 1 | Content Specification | Anayasa (mimari SSoT) | Mimari doğruluk |
| 2 | Block Types | Tip mimarisi | Tip doğruluğu |
| 3 | Editorial Guidelines | Editoryal katman | Editoryal tutarlılık |
| 4 | AI Authoring Contract | AI sözleşmesi | AI guardrail bütünlüğü |
| 5 | Validation Rules | Doğrulama registry'si | Kural konsolidasyonu |
| 6 | Terminology Glossary | Leksik indeks | Terim eşleme bütünlüğü |
| 7 | Review Workflow | Operasyonel review süreci | Review yaşam döngüsü bütünlüğü |
| 8 | Governance (bu belge) | Süreç anayasası | Süreç/yetki bütünlüğü |

**21.1.1** Her belge **MUST**: semantik sürümlü, changelog'lu (§27), Document Owner'lı ve bu belgenin RFC sürecine tabidir.
**21.1.2** Yeni bir normatif belge sete **MUST** yalnızca RFC + ADR ile eklenir (§25); eklendiğinde precedence sırasına (§Precedence) yerleştirilir.

## 22. Cross Document Consistency

### 22.1 Tutarlılık Değişmezi

Sekiz belge **MUST** her zaman iç tutarlı olmalıdır: bir belgedeki kavram/atıf, diğerinde çelişmemeli; çoğaltma olmamalı (DRY); her teknik doğru tek belgede (SSoT) yaşamalı.

**22.1.1** Her RFC (§11.2 adım 3) bir **Consistency Check** içerir: değişiklik hiçbir başka belgeyle çelişki, çoğaltma veya kırık atıf üretmemelidir.
**22.1.2** Bir belge sürümü yükselince, ona atıf veren belgelerin **sürüm pinleri** (doküman-kontrol tablosundaki "Bağlı … Sürümü" satırları) güncellenir; kırık/eskimiş atıf bir tutarlılık bulgusudur. Bu pin kümesi, sürüm uyumunun tek kaydıdır (§12.2); ayrı bir uyum-matrisi artefaktı **MUST NOT** oluşturulur (DRY).
**22.1.3** Tutarlılık ihlali tespit edilirse, teknik-eksen önceliğiyle (§Precedence) çözülür ve düzeltme fan-out (§10.2) ile yayılır.

### 22.2 Çoğaltma (Duplication) Yasağı — Yönetişim Düzeyi

Governance **MUST** bir kuralın iki belgede *tanımlanmasını* engeller; bir kavram bir belgede tanımlanır, diğerleri **atıf** verir (DRY). Çoğaltma tespiti bir audit (§20) ve consistency (§22) kontrolüdür. Bu belge de bu kurala uyar: hiçbir teknik kuralı çoğaltmaz.

## 23. Breaking Change Policy

### 23.1 Breaking Change Tanımı ve Süreci

Geriye-uyumu bozan (MAJOR) değişiklik bir **breaking change**'dir. Teknik "neyin breaking olduğu" ilgili belgenin semver ölçütündedir (§12.1); Governance **süreci** yönetir.

**23.1.1** Bir breaking change **MUST**: (a) MAJOR sürümle işaretlenir; (b) bir **migration planı** ve **geçiş süresi** taşır; (c) etkilenen içerik/bağımlılar için fan-out (§10.2) ve Stale Dependency (Content Spec §9.5) tetikler; (d) Board onayı + ADR (§24) gerektirir; (e) release governance (§17) ile duyurulur.
**23.1.2** Breaking change **MUST NOT** sessizce (RFC/ADR olmadan) yapılır.
**23.1.3** Geriye-uyum **SHOULD** mümkün olduğunca korunur; breaking change yalnızca daha güvenli/doğru mimari için ve gerekçeli yapılır (KISS/YAGNI ile tutarlı).

## 24. ADR (Architecture Decision Record) Yönetimi

### 24.1 ADR Nedir

ADR, kabul edilen bir mimari/süreç kararının **değişmez, kayıtlı** gerekçesidir. Her kabul edilen RFC (§11) **MUST** bir ADR üretir. ADR'ler, "neden böyle karar verildi" sorusunun 10 yıl sonra da cevaplanabilmesini sağlar.

**24.1.1** Bir ADR **MUST** içerir: karar, bağlam, değerlendirilen alternatifler, karar (ACCEPT/PARTIAL/REJECT), gerekçe, etkilenen belge(ler) ve sürüm, ve reddedilen alternatiflerin nedeni.
**24.1.2** ADR'ler **değişmezdir (immutable)**; bir karar değişirse **yeni** bir ADR yazılır ve eskisi "superseded" işaretlenir (silinmez — izlenebilirlik).
**24.1.3** ADR'ler, normatif belgelerin `Decision Record` bölümleriyle **uyumludur**; Governance bu belgelerdeki mevcut karar kayıtlarını (ör. AI Contract Decision Record, Block Types Red Team bölümleri) **ADR ekosisteminin parçası** sayar ve çoğaltmaz.

## 25. Extension Policy

### 25.1 Genişleme Yalnızca Ratifikasyonla

Sistem, mimariyi bozmadan genişleyebilir; ancak **kontrolsüz genişleme** (tip/kenar/belge çoğalması) uzun-vadeli bakım riskidir. Her genişleme **MUST** ilgili belgenin genişleme kuralına + Governance ratifikasyonuna tabidir.

| Genişleme türü | Teknik kural sahibi | Governance rolü |
|----------------|----------------------|------------------|
| Yeni Block Type | Block Types §12 (NT testleri) | RFC + ratifikasyon |
| Yeni kenar tipi | Content Spec §3.3 (Reserved) | RFC + ratifikasyon |
| Yeni validation seviyesi/aile | Validation §14 (VEP) | RFC + ratifikasyon |
| Yeni AI sinyali/reasoning | AI Contract §29 (EP) | RFC + ratifikasyon |
| Yeni scope/locale | Content Spec §21.4 | RFC + ratifikasyon |
| Yeni normatif belge | Bu belge §21 | RFC + ADR + precedence yerleştirme |

**25.1.1** Genişleme **MUST NOT** yeni *teknik doğru* icat eder biçimde bu belgede yapılır; Governance yalnızca **ratifikasyon sürecini** işletir, kuralı ilgili belge tanımlar.
**25.1.2** Ratifiye edilmemiş (Reserved) bir genişleme **MUST NOT** üretimde kullanılır (Content Spec §3.3, Block Types §3 ruhu).

## 26. Future Scope Rules

### 26.1 YAGNI / KISS Disiplini

Gelecek kapsam (ör. çok-locale, yeni audience) **MUST** "rezerve et, implement etme" ilkesiyle yönetilir (Content Spec §21.4 extension-point felsefesi). Governance, spekülatif özellik eklemeyi **MUST NOT** onaylar; bir genişleme yalnızca **gerçek, belgelenmiş ihtiyaç** doğduğunda RFC'ye girer.

**26.1.1** "Gelecekte belki lazım olur" gerekçeli değişiklikler **MUST** reddedilir (YAGNI); her yeni kuralın bakım maliyeti vardır.
**26.1.2** Rezerve edilmiş genişleme noktaları (§25) **MUST NOT** erken implement edilir; yapı açık bırakılır, makine kurulmaz.
**26.1.3** Future scope kararları da audit'e (§20) ve Review Cadence'e (§16) tabidir; rezerve noktalar düzenli gözden geçirilir.

## 27. Changelog Policy

### 27.1 Her Belge Changelog Tutar

Yedi belgenin **her biri MUST** bir changelog tutar. Changelog **MUST** kaydeder: sürüm, eklenenler/değiştirilenler/çıkarılanlar, ve (varsa) hangi RFC/ADR/red-team incelemesinden geldiği.

**27.1.1** Changelog **değişmez geçmiştir** (append-only ruhu); geçmiş kayıt silinmez/yeniden yazılmaz.
**27.1.2** Bir sürüm yükseltmesi changelog girdisi **olmadan MUST NOT** yayınlanır (§18 DoD Gate).
**27.1.3** Governance, changelog'ların **varlığını ve tutarlılığını** denetler (§20); changelog *içeriğinin teknik doğruluğu* ilgili Document Owner'a aittir.

---

## Decision Record

Bu belgeyi tasarlarken alınan bağlayıcı kararlar:

| DR # | Karar | Gerekçe |
|------|-------|---------|
| DR-1 | Governance süreç/yetki yönetir; teknik doğruyu **yönetmez** | SSoT: teknik doğru ilgili belgede kalır; Governance onu çoğaltmaz |
| DR-2 | İki-eksen precedence (teknik / süreç) | Board'un teknik çakışmayı fiyatla çözmesini engeller (§3.1.2) |
| DR-3 | Değişikliğin tek kapısı RFC; her kabul ADR üretir | Kayıtsız/sessiz değişiklik yasağı; 10-yıl izlenebilirlik |
| DR-4 | Non-overridable kurallara Board dahi istisna veremez | Fiziksel bütünlük + mutlak guardrail'ler süreçten bağımsız (§14.2) |
| DR-5 | Quality Gate'ler süreçtir; ölçüt teknik belgede | DRY: Governance kapıyı çalıştırır, ölçütü çoğaltmaz |
| DR-6 | AI Agent üretir ama yetki sahibi değildir | AI Contract §28 insan-review sınırıyla hizalı |
| DR-7 | Genişleme yalnızca ratifikasyonla; YAGNI/KISS | Kontrolsüz tip/belge çoğalmasını önler |
| DR-8 | Bu belge hiçbir teknik kuralı çoğaltmaz, yalnızca atıf verir | DRY/SSoT'un governance düzeyinde garantisi |

## Design Rationale

**Neden "süreç anayasası", teknik anayasa değil?** Teknik doğrular altı belgede zaten SSoT ile yaşıyor. Onları burada tekrar etmek kaçınılmaz drift ve SSoT ihlali üretirdi. Bu belgenin değeri, o belgeleri **10 yıl boyunca tutarlı yönetecek süreci** tanımlamaktır — teknik içeriği değil.

**Neden Board teknik doğruya karışmıyor?** Bir yönetişim kurulunun teknik gerçeği oylamayla belirlemesi, uzmanlık otoritesini (Document/Domain Owner) ve SSoT'u zayıflatır. Board'un rolü *tarafsız süreç işleticisidir*; teknik taraf, önceliğe ve uzmana bırakılır. Bu ayrım, büyük ekiplerde güç yoğunlaşmasını ve keyfî kararı önler.

**Neden RFC + ADR ikilisi?** RFC değişimin *önerisi ve incelemesi*; ADR kabul edilen kararın *değişmez gerekçesidir*. İkisi birlikte, "ne değişti ve neden" sorularını 10 yıl sonra da cevaplar; kurumsal hafızayı kişilerden bağımsız kılar.

**Neden non-overridable küme?** "Governance her şeyi askıya alabilir" varsayımı tehlikelidir: fiziksel bütünlük ve mutlak guardrail'ler *politika değil, çalışma önkoşuludur*. Bunları süreçten bağımsız tutmak sistemin tabanını korur.

**Neden bu kadar çok "atıf, çoğaltma değil"?** Yönetişim belgeleri, teknik kuralları özetlemeye başladığında en sinsi SSoT-yıkıcısı olur (iki gerçek kaynağı → drift). Bu belge, disiplinli biçimde yalnızca atıf verir.

## Open Questions

Aşağıdakiler **kapsam dışıdır** ve Board işleyiş/operasyon kararı bekler (bu belge bunları *çözmez*, kaydeder):

- **OQ-1:** RFC quorum sayısı ve karar SLA'sı (Board işleyiş kararı; §11.3).
- **OQ-2:** Board deadlock tie-break mekanizmasının kesin kuralı (§15.2).
- **OQ-3:** Review Cadence periyotlarının kesin değerleri (§16; Content Spec §19.5 ile hizalı).
- **OQ-4:** Release sıklığı ve sürüm-uyum matrisinin operasyonel biçimi (§12.2, §17).
- **OQ-5:** ADR/RFC deposunun operasyonel yeri ve formatı (implementasyon; bu belge kapsam dışı).
- **OQ-6:** AI Agent'ların çoklu-adım orkestrasyonunda yönetişim rolünün ayrıntısı (AI Contract EP-5 ile bağlı).

## Extension Points

| EP # | Genişleme noktası | Bugünkü durum |
|------|-------------------|----------------|
| GEP-1 | Yeni rol (ör. compliance officer) | RFC + bu belge güncellemesiyle |
| GEP-2 | Yeni normatif belge (sete katılım) | RFC + ADR + precedence yerleştirme (§21, §25) |
| GEP-3 | Yeni Quality Gate | RFC; ölçüt ilgili teknik belgede tanımlanır |
| GEP-4 | Otomatik consistency/audit araçları | Operasyon; bu belge süreci tanımlar, aracı değil |
| GEP-5 | Çok-locale yönetişim genişlemesi | Rezerve; yalnızca gerçek ihtiyaçta (§26) |

## Red Team İncelemesi v1.1 (Gemini Denetimi)

Bu bölüm, ikinci bağımsız denetimin (Gemini) beş bulgusunu Principal/Enterprise/Knowledge Architect gözüyle değerlendirir. Öneriler körü körüne kabul edilmedi; her biri "Governance süreç sahibidir, teknik doğruların sahibi değildir", SSoT, DRY, SoC, YAGNI/KISS ve geriye-uyum ilkeleriyle test edildi. İki bulgu (RT2-01, RT2-03) belgenin **kendi iç tutarsızlığını/DRY-slip'ini** yakaladı ve düzeltildi.

### Decision Table

| # | Bulgu | Karar | Tek cümlelik gerekçe |
|---|-------|-------|----------------------|
| RT2-01 | RFC/ADR'de "Accountable" Board yerine Document Owner olmalı | **ACCEPT** | v1.0 RACI (A=Board) kendi §6.2/§3.1.2'siyle çelişiyordu; teknik içeriğin A'sı Document Owner; süreç kapısının A'sı Board olarak ayrıştırıldı. |
| RT2-02 | Owner'lar arası teknik deadlock için teknik tie-break mekanizması | **PARTIAL** | Prosedürel güvenli-varsayılan (status quo) eklendi; **teknik** arbiter/yeni rol reddedildi (§3.1.2/SSoT + YAGNI). |
| RT2-03 | Non-overridable kuralların Governance'ta örneklenmesi DRY/SSoT ihlali mi | **ACCEPT** | Örnekler kaldırıldı; küme Validation §12.2 / AI §27'ye referanslandı — çoğaltma/drift giderildi. |
| RT2-04 | Independent vs Coordinated Release ayrımı | **PARTIAL** | Ayrım eklendi ama fan-out/consistency ile sıkı sınırlandı; serbest independent release değil. |
| RT2-05 | Fan-out'a AI Execution Layer (prompt/guardrail/runtime) dahil edilmeli mi | **PARTIAL** | Execution layer'ı yönetilen fan-out hedefi yapmak reddedildi (SoC/scope); yalnızca hafif downstream hand-off eklendi. |

### Ayrıntılı Teknik Gerekçeler

**RT2-01 → ACCEPT.** v1.0 RACI'sinde "Normatif belge değişikliği (RFC)" ve "ADR yazımı" için A=Governance Board idi; oysa §6.2 ve §3.1.2 "teknik doğruluk kararlarında A Document Owner'dır, Board değil" diyordu — bir **iç çelişki**. Normatif belge içerik değişikliği özünde teknik-doğruluk kararıdır. Düzeltme: teknik içeriğin ve ADR gerekçesinin A'sı **Document Owner**; RFC/merge/release **süreç kapısının** A'sı **Board** (ayrı faaliyet). Böylece Board asla teknik içeriğin accountable'ı olmaz, ama süreç otoritesini korur. *Etki:* İç tutarlılık sağlandı; "Governance süreç sahibi, teknik sahibi değil" ilkesi RACI'de de somutlaştı. *Geriye uyum:* Tam (v1.0 yeni yayındı).

**RT2-02 → PARTIAL.** §Precedence, *belge-vs-belge* çakışmasını çözer; ama iki Owner'ın *aynı konuda teknik olarak anlaşamaması* (belge çelişkisi olmayan) durumunu doğrudan çözmez — gerçek bir boşluk. **Reddedilen kısım:** Board'a teknik-hakem yetkisi vermek veya yeni "teknik tahkim" rolü — bu §3.1.2/SSoT'u ihlal eder (Board teknik doğruyu seçemez) ve scope büyütür (yeni rol). **Kabul edilen kısım:** **prosedürel** tie-break — konsensüse kadar **status quo prevails** (değişiklik ilerlemez), çözüm RFC + Document Owner accountability + gerekiyorsa precedence ile. Board yalnızca prosedürü işletir. *Etki:* Deadlock artık sonsuza kilitlenmez; yine de Board teknik tarafı seçmez. *Yeni özellik yok* (yeni rol/mekanizma değil, güvenli-varsayılan kuralı).

**RT2-03 → ACCEPT.** §14.2, non-overridable kuralları örnekliyordu (benzersiz ID, sıfır hallucination…). Bu kümenin SSoT'u **Validation §12.2 / AI §27**'dir; örneklemek onu **çoğaltır** (DRY ihlali) ve Validation §12.2 değişince Governance drift eder — bu, belgenin kendi §22.2 "hiçbir teknik kuralı çoğaltmaz" ilkesinin ihlaliydi. Düzeltme: örnekler kaldırıldı; §14.2 yalnızca **süreç kuralını** ("Board, o belgelerin non-overridable işaretlediği hiçbir şeye istisna veremez") + **referansı** taşır. *Etki:* DRY/SSoT güçlendi; küme değişse Governance otomatik güncel kalır. *Geriye uyum:* Tam (kural anlamı değişmedi, yalnızca çoğaltma kaldırıldı).

**RT2-04 → PARTIAL.** v1.0 "her değişiklik koordineli release" diyordu; bu, tek-belge PATCH'lerini bile lockstep'e zorlayıp gereksiz kuplaj/darboğaz üretir. **Kabul:** Independent/Coordinated ayrımı — fan-out boş **ve** uyum-matrisi etkilenmiyorsa Independent Release **MAY**; aksi hâlde Coordinated **MUST**. **Sınırlama (reddedilen aşırılık):** serbest/keyfî independent release değil; tür **deterministik** olarak fan-out (§10.2) ile belirlenir, şüphede varsayılan Coordinated. *Yeni makine yok* (mevcut fan-out/consistency'ye bağlandı; KISS). *Etki:* Gereksiz lockstep kalktı; tutarlılık garantisi korundu.

**RT2-05 → PARTIAL.** Execution layer (system prompt, guardrail gerçeklemesi, runtime config) **implementasyondur** ve yedi-belgelik setin dışındadır (§2.2; Content Spec §1.4). **Reddedilen kısım:** Bunu yönetilen fan-out hedefi yapmak — Governance'ı implementasyon yöneticisine dönüştürür (SoC ihlali) ve scope büyütür. **Kabul edilen kısım:** spec↔implementasyon drift'ini görünür kılan hafif **downstream hand-off** (§10.3): normatif değişiklik operasyonel etkiliyse implementation owner'lara *bildirim* yapılır (SHOULD); artefaktı Governance yönetmez. *Etki:* Drift görünürlüğü kazanıldı, SoC/scope korundu. *Yeni yönetilen katman yok.*

### Reddedilen Öneriler (Özet)

| Reddedilen (alt-)öneri | Bulgu | Neden reddedildi |
|------------------------|-------|------------------|
| Board'a teknik-hakem yetkisi / yeni teknik-tahkim rolü | RT2-02 | §3.1.2/SSoT ihlali (Board teknik doğruyu seçemez) + scope büyütme (YAGNI). |
| Serbest/keyfî Independent Release | RT2-04 | Fan-out'lu değişiklikte tutarlılık kırılır; tür deterministik olarak fan-out'a bağlı olmalı. |
| Execution layer'ı yönetilen fan-out hedefi yapmak | RT2-05 | SoC ihlali (implementasyon Governance'a girer) + scope büyütme; hand-off yeterli. |

### Tutarlılık Doğrulaması (RT2 sonrası)

- **Governance süreç sahibi kalır:** RT2-01 RACI düzeltmesi ve RT2-02 prosedürel tie-break, Board'un teknik doğruyu sahiplenmemesini **güçlendirdi**.
- **SSoT/DRY:** RT2-03 non-overridable çoğaltması kaldırıldı; belge artık hiçbir teknik kural kümesini örneklemiyor.
- **SoC/scope:** RT2-05 execution layer'ı scope'a sokmadı; yalnızca sınır hand-off'u eklendi.
- **KISS/YAGNI:** RT2-04/05'te yeni makine/rol eklenmedi; mevcut fan-out/consistency yeniden kullanıldı.
- **Geriye uyum:** Tüm değişiklikler geriye-uyumlu (iç çelişki düzeltme + çoğaltma temizliği + refinement); hiçbir yetki/kural geri alınmadı.
- **İç çelişki:** RACI ↔ §6.2 çelişkisi giderildi; başka çelişki bulunmadı.

## Changelog

**Sürüm 1.1.0 — İkinci (Gemini) mimari denetiminin entegrasyonu.**

*Değiştirilenler:*
- §6 RACI: teknik içerik/ADR A'sı Board → **Document Owner**; ayrı **RFC/merge süreç ratifikasyonu** satırı (A=Board); §6.2 içerik-vs-süreç accountability ayrımı netleştirildi (RT2-01; iç çelişki düzeltildi).
- §14.2: non-overridable **örnekleri kaldırıldı**, Validation §12.2 / AI §27'ye referanslandı; §14.2.0 SSoT notu eklendi (RT2-03; DRY/SSoT).
- §15.2: **prosedürel deadlock tie-break** (status quo prevails) eklendi; teknik arbiter reddi (§15.2.2) (RT2-02).
- §17.1: **Independent vs Coordinated Release** ayrımı, fan-out ile deterministik sınırlandırılmış (RT2-04).
- §10.3: **downstream-impact hand-off** (execution layer bildirimi) eklendi; execution layer scope-dışı tutuldu (RT2-05).
- Kontrol tablosu: Sürüm 1.0.0 → 1.1.0.

*Eklenenler:* Red Team İncelemesi v1.1 bölümü (decision table + gerekçeler + reddedilenler + tutarlılık doğrulaması).

*Çıkarılanlar:* §14.2'deki non-overridable kural örnekleri (çoğaltma; SSoT Validation §12.2'ye devredildi). Hiçbir yetki/süreç kuralı geri alınmadı; değişiklikler iç-çelişki düzeltme + DRY temizliği + geriye-uyumlu refinement'tır.

**Sürüm 1.0.0 — İskeletten ilk yayın (Yönetişim Anayasası).**

*Eklenenler:* 27 normatif bölüm (Amaç → Changelog Policy): yetki modeli (iki-eksen), roller/sorumluluklar/RACI, decision authority, ownership/domain ownership, change management, RFC süreci, versioning/deprecation/breaking-change politikaları, exception/escalation, review cadence, release governance, quality gates, risk/audit, documentation governance, cross-document consistency, ADR yönetimi, extension/future-scope kuralları, changelog policy; ayrıca Decision Record, Design Rationale, Open Questions, Extension Points.

*Tasarım kararları:* Governance yalnızca **süreç/yetki** yönetir; hiçbir teknik kural çoğaltılmadı, yalnızca altı normatif belgeye atıf verildi (SSoT/DRY). RFC 2119 normatif dili kullanıldı. Yeni mimari/özellik icat edilmedi. Kod/JSON/örnek içerik üretilmedi.

*Çıkarılanlar:* Yok (ilk yayın).

## İlgili Dokümanlar

**Teknik-eksen öncelik sırası** **Content Specification §1.6**'da tanımlıdır (SSoT); bu belge onu çoğaltmaz, yalnızca atıf verir (v1.2 / RT-XD-01). **Süreç-ekseninde** bu belge (Governance) otoritedir (§Precedence).

- [Content_Specification.md](./Content_Specification.md) — Mimari SSoT; ownership §18, lifecycle §19, precedence §1.6, exceptions §18.4.
- [Block_Types.md](./Block_Types.md) — Tip mimarisi; yeni tip governance §12.
- [Editorial_Guidelines.md](./Editorial_Guidelines.md) — Editoryal katman; ownership/otorite §11.3.
- [AI_Authoring_Contract.md](./AI_Authoring_Contract.md) — AI sözleşmesi; human review boundary §28.
- [Validation_Rules.md](./Validation_Rules.md) — Doğrulama registry'si; override policy §12, audit §13.
- [Terminology_Glossary.md](./Terminology_Glossary.md) — Leksik indeks; Concept Registry'ye tabi.
- [Review_Workflow.md](./Review_Workflow.md) — Review yaşam döngüsü; Entry/Exit kriterleri, rework, eskalasyon yönlendirmesi.

### Belge Bakım Notu

Bu belge, yönettiği yedi belgeye **senkron** tutulur (§22 fan-out). Governance hiçbir zaman bir teknik kuralın *içeriği* için otorite değildir; yalnızca o kuralın *değişme sürecinin* otoritesidir. Bu belgenin kendisi, tanımladığı RFC/ADR sürecine, SSoT'a saygıya ve non-overridable sınırlara **kendisi de tabidir**.

---

## Çapraz-Belge Red Team Değerlendirmesi (Gemini — Çapraz-Belge Turu, v1.2)

Bu bölüm, Gemini'nin **çapraz-belge (cross-document)** Red Team turunun yalnızca **bu belgeyi ilgilendiren** bulgularını Principal/Enterprise/Knowledge Architect gözüyle değerlendirir. Turun tamamı (7 bulgu) ayrı bir çözümleme raporunda ele alınmıştır; burada Governance'ı doğrudan etkileyen bulgu(lar) kayıt altına alınır. Hiçbir öneri "Gemini söylediği için" kabul edilmemiştir; her biri SSoT, DRY, SoC, "Governance teknik doğruyu sahiplenmez", YAGNI/KISS ve geriye-uyum ilkeleriyle bağımsızca test edilmiştir.

### Decision Table

| ID | Bulgu (özet) | Bu belgeye etkisi | Karar |
|----|--------------|-------------------|-------|
| RT-XD-01 | Precedence çelişkisi: Content Spec §1.6 (Validation #2, Block Types #3) ile Governance §Precedence (Block Types #2, Validation #5) teknik-eksende çelişiyor | **Doğrudan** | **PARTIAL** |
| RT-XD-07 | `P-02` "Governance-pending" iken Mandatory/Reddet uygulanması Governance §10.1'i baypas eder mi | Dolaylı (asıl otorite: Validation Rules) | **REJECT** |

*(RT-XD-02…06 bu belgeyi değiştirmez; asıl otoriteleri Content Spec / Block Types / Review Workflow / AI Contract / Terminology Glossary'dir. Tümü çözümleme raporunda REJECT.)*

### Teknik Analiz

**RT-XD-01 → PARTIAL.** *Problem doğru:* Governance §Precedence "Teknik eksen" satırı, kaynağı olarak **Content Spec §1.6**'yı gösterirken §1.6 ile **çelişiyordu** — §1.6 sırası (1) Content Spec → (2) **Validation Rules** → (3) **Block Types** → (4) diğerleri iken, Governance (2) Block Types … (5) Validation Rules diyordu (Validation ↔ Block Types ters). Bu aynı zamanda bir **DRY-drift**tir: Governance, yalnızca **atıf** vermesi gereken bir sırayı **çoğaltmış** ve kopya sürüklenmişti (bu belgenin kendi girişi ve §DR-1/DR-8: "hiçbir teknik doğruyu çoğaltmaz, yalnızca atıf verir").
**Kabul edilen kısım:** Çoğaltılmış enumerasyon **kaldırıldı**; satır artık **Content Spec §1.6'ya saf atıf** verir. Böylece çelişki kökten çözülür ve drift yapısal olarak imkânsızlaşır (tek kaynak §1.6).
**Reddedilen kısım:** Gemini'nin ikinci önerisi — *"Content Spec §1.6'yı 6-belgelik hiyerarşiyi yansıtacak biçimde güncelle"* — **REJECT**. Gerekçe: (a) **SSoT tersine çevrilemez.** Her iki belge de §1.6'yı *kaynak* kabul eder; sürüklenmiş kopyayı (Governance sırasını) SSoT'un (§1.6) üzerine yazmak, drifti otorite yapmak ve SSoT'u kırmak olurdu. (b) **YAGNI/KISS.** §1.6'nın kasıtlı "(4) diğer tüm belgeler" catch-all'unu katı bir 6-belgelik toplam sıraya dönüştürmek, bugün çözülmesi gerekmeyen (Editorial ↔ AI ↔ Terminology) sıralamaları zorla üretir; alt-belge çakışmaları için **§15.2.1 prosedürel tie-break (status quo prevails)** zaten güvenli-varsayılan sağlar. (c) Validation-vs-Block Types'ın esas sırası **Content Spec'in tasarım kararıdır**; bir Red Team düzeltme turu onu sessizce yeniden tasarlayamaz. *Sonuç:* Çelişki, otoritenin doğru tarafında (Governance'ın çoğaltması) düzeltildi; SSoT (§1.6) dokunulmadan korundu.

**RT-XD-07 → REJECT.** Gemini, `P-02`'nin "Governance-pending" iken Mandatory/Reddet uygulanmasını Governance §10.1 (Değişikliğin Tek Kapısı: RFC) baypası sayar. *Reddi teknik:* `P-02` **yeni/ratifiye-edilmemiş bir kural değildir** — anayasal bir kuraldır (Content Spec §15.4). Governance-pending olan, kuralın *varlığı* değil, kaynağın **kendi sunduğu şiddet disjunction'ının** ("İşaretle/Reddet") nihai çözümüdür. Validation Rules §6.4b/§17.4.0, kaynağın *sunduğu daha katı seçeneği* şeffaf ve **geri-alınabilir interim varsayılan** olarak uygular; nihai karar Governance'ındır (Validation §13.2). Bu, §10.1 anlamında bir **değişiklik/yeni kural** değildir; dolayısıyla RFC kapısı baypas edilmemiştir. Ayrıntı ve Gemini'nin önerdiği (daha kötü) "Informational" düşürmesinin reddi çözümleme raporundadır. *Bu belgede değişiklik yok.*

### Yapılan Değişiklikler

- §Precedence "Teknik eksen" satırındaki **çoğaltılmış enumerasyon kaldırıldı**; yerine Content Spec §1.6'ya **saf atıf** kondu (RT-XD-01). İki-eksen yapısı ve tüm iç `§Precedence` atıfları korundu (yalnızca *sıralama metni* değişti; hiçbir iç referans kırılmadı).
- Doküman kontrol tablosunda sürüm **1.1.0 → 1.2.0** (MINOR) ve kapsam notu güncellendi.
- Kısa bir **v1.2 notu** §Precedence altına eklendi (kaldırmanın gerekçesi + §1.6'nın dokunulmadığı).

### Reddedilen Öneriler

- **Content Spec §1.6'yı Governance sırasına göre yeniden yazmak (RT-XD-01 ikinci kısım)** — SSoT'u tersine çevirir; YAGNI ihlali. Reddedildi.
- **P-02'yi Informational/Log-only'ye düşürmek (RT-XD-07)** — kaynağın en zayıf sunduğu seçeneğin (İşaretle=Warning) *altında* bir şiddet enjekte eder; "Zero New Rules" / Authority Boundary ihlali. Reddedildi (asıl otorite Validation Rules).

### Cross-Document Consistency Doğrulaması

- **Content Spec §1.6:** Değiştirilmedi; precedence SSoT'u odur. Governance artık ona **atıf** verir, çelişki ortadan kalktı.
- **§Precedence iç atıfları** (§3.1.3, §6.2, §14.2.0, §15.1.1, §15.2.1, §21.1.2, §22.1.1 vb.): Hepsi "teknik-eksen önceliği uygulanır" kavramına atıf yapar; enumerasyona bağlı değildi — **kırılmadı**.
- **Alt-belge sıralaması (Editorial/AI/Terminology):** §1.6 "(4) diğer tüm belgeler" + §15.2.1 prosedürel tie-break ile çözülür; boşluk yok.
- **Yeni özellik/mekanizma/scope:** Yok. Değişiklik yalnızca **kaldırma + atıf**tır (drift temizliği).

### Changelog (v1.2.0 → v1.3.0)

- **[FIX/OWNERSHIP] SYS-01:** **Review Workflow**, yönetilen belge setine eklendi (§21.1, satır 7). Set 7 → **8 belge** (yedi normatif + bu belge); §22.1 tutarlılık değişmezi, header "Yönettiği Belge Seti" alanı ve Belge Bakım Notu buna göre güncellendi; §İlgili Dokümanlar'a Review_Workflow.md eklendi. *Gerekçe:* Review Workflow kendi doküman-kontrol tablosunda Governance §11 RFC sürecine tabi olduğunu beyan ediyordu, ancak §21.1 tablosunda yer almadığı için **Document Owner'ı yoktu** — §8.3/§21.1.1'in "her belgenin bir Owner'ı MUST vardır" kuralı fiilen ihlal ediliyordu. Yeni yetki/mekanizma eklenmedi; eksik satır tamamlandı. Review Workflow **teknik-eksen precedence'a yerleştirilmedi** (teknik SSoT değildir; Content Spec §1.6 "(4) diğer tüm belgeler" kapsamındadır).
- **[FIX/DRY] SYS-04:** §12.2 ↔ §22.1.2 arasındaki **dairesel atıf** ("uyum matrisi (§22)" ↔ "uyum matrisi (§12.2)") kırıldı. Sürüm uyumunun kaydının **belge başlıklarındaki pin satırları** olduğu açıkça belirtildi; ayrı bir uyum-matrisi artefaktı yaratılması **MUST NOT** ile yasaklandı. *Gerekçe:* İki bölüm birbirini işaret ediyor, hiçbiri artefaktı tanımlamıyordu; bu boşluk ileride ayrı bir "compatibility matrix" belgesi icat edilmesine (yeni artefakt → DRY ihlali) davetiye çıkarıyordu. Yeni mekanizma eklenmedi; mevcut pin konvansiyonu SSoT olarak adlandırıldı.
- **[VER] Sürüm 1.2.0 → 1.3.0 (MINOR):** Geriye-uyumlu; hiçbir mevcut kuralın anlamı değişmedi. Yönetilen setin **kapsamı genişledi** (yeni belge yönetim altına alındı) → PATCH değil MINOR.

### Changelog (v1.1.0 → v1.2.0)

- **[FIX/DRY] RT-XD-01:** §Precedence teknik-eksen sırasının çoğaltılmış ve sürüklenmiş enumerasyonu kaldırıldı → Content Spec §1.6'ya saf atıf. Content Spec §1.6'nın SSoT'u ile çelişki giderildi.
- **[FIX/DRY] RT-XD-01:** §İlgili Dokümanlar başlığındaki **ikinci (aynı şekilde sürüklenmiş) enumerasyon** da kaldırıldı → Content Spec §1.6'ya atıf. Belge içinde artık tek bir precedence ifadesi yok; yalnızca atıf var.
- **[DOC] RT-XD-01:** §Precedence altına v1.2 gerekçe notu eklendi.
- **[VER] Sürüm 1.1.0 → 1.2.0 (MINOR):** Geriye-uyumlu; hiçbir süreç/yetki kuralı anlamı değişmedi, yalnızca çoğaltma temizlendi.

---

*Governance v1.3.0 — Son.*

