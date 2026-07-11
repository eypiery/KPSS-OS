# Review Workflow

> **Belge Sınıfı:** Operasyonel Süreç Belgesi (İçerik İnceleme Yaşam Döngüsü)
> **Bu belge nedir:** Bir içerik biriminin (Block/Page) **ilk taslaktan yayına kadar** hangi review aşamalarından geçtiğini tanımlar.
> **Bu belge ne DEĞİLDİR:** İçerik yazmayı öğretmez; Block Type tanımlamaz; Validation Rule üretmez; Governance'ın yerine geçmez; AI Contract değildir. **Yeni kural üretmez** — yalnızca ilgili normatif belgelerde tanımlı kurallara göre yapılan **inceleme sürecini orkestre eder.**

---

## Doküman Kontrol Bilgileri

| Alan | Değer |
|------|-------|
| Belge Adı | Review Workflow |
| Sürüm | 1.1.1 |
| Önceki Sürüm | 1.1.0 |
| Bu Sürümün Kapsamı | Red Team (Gemini) bulgularının entegrasyonu: deterministik consistency'nin insan review'dan çıkarılması, Source Defect eskalasyonu, AI sinyallerinin Entry hard-gate'i, rework infinite-loop referansı (bkz. Red Team Değerlendirmesi). |
| Bağlı Anayasa Sürümü | Content Specification v1.1.0 |
| Bağlı Block Types Sürümü | Block Types v1.2.0 |
| Bağlı Editorial Sürümü | Editorial Guidelines v1.2.0 |
| Bağlı AI Contract Sürümü | AI Authoring Contract v1.1.0 |
| Bağlı Validation Sürümü | Validation Rules v1.1.0 |
| Belge Türü | Operasyonel Süreç (Review Lifecycle) |
| Kapsam | Tek içerik biriminin review yaşam döngüsü (draft → published) |
| Statü | Review **sürecinin** referans belgesi. Teknik doğruların SSoT'u **değildir**. |
| Değişiklik Politikası | Governance RFC süreci (Governance §11) |

### Normatif Anahtar Kelimeler (RFC 2119)

Bu belge boyunca **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT**, **MAY** kelimeleri RFC 2119 anlamıyla ve **bağlayıcı** kullanılır.

### Devralınan Otorite ve Sınır (Bu Belge Neyi Yapmaz)

Bu belge, review sürecini tanımlarken aşağıdaki belgelerin kurallarını **yeniden yazmaz, çoğaltmaz ve onlarla çelişemez**; yalnızca **atıf** verir:

| Alan | Otorite (SSoT) | Bu belgedeki rolü |
|------|-----------------|-------------------|
| Yaşam döngüsü durumları / state machine | Content Spec §17.1 | Review durumları bunlara **atıf** verir (§5) |
| Reviewer kontrol listesi | Content Spec §17.3; Editorial §11.2 | Checklist **referanslanır**, yeniden yazılmaz (§10) |
| Acceptance Criteria / Definition of Done | Content Spec §16 | Exit Criteria bunlara bağlanır (§9) |
| Validation kuralları (S/M/P/BT/EG/AI) | Validation Rules | Review, validation sonucunu **kullanır**, kural üretmez |
| Editoryal kurallar | Editorial Guidelines | Editorial Review bunlara göre değerlendirir (§12) |
| Pedagojik eşikler / LO | Content Spec §5, §11 | Pedagogical Review bunlara göre (§13) |
| AI üretim/traceability | AI Authoring Contract §28, §19–§20 | AI Review bunları teyit eder (§14) |
| Escalation / Exception / Audit / Quality Gate | Governance §14–§20 | Review bunlara **yönlendirir**, kendi üretmez |

> **Çakışma çözümü.** Bu belge herhangi bir normatif belgeyle çelişirse **o belge kazanır**. Teknik-eksen öncelik sırası **Content Specification §1.6**'da tanımlıdır (SSoT); bu belge o sırayı çoğaltmaz, yalnızca ona atıf verir (DRY). Çelişkide §1.6'nın bağlayıcı sırası uygulanır. Süreç/yetki-ekseninde Governance otoritedir. Bu belge yeni yetki eklemez.

### Temel İlke: Review Değerlendirir, Gerçeği Değiştirmez

> **Review yapan kişi teknik doğruların sahibi değildir. Review yalnızca ilgili normatif belgelerde tanımlanan kurallara göre değerlendirme yapar. Review sonucu hiçbir zaman teknik gerçeği değiştiremez.**

Bir reviewer içeriği **reddedebilir** (kurallara uymuyorsa) ama bir olgunun doğru/yanlış olduğuna **karar veremez** — olgu doğruluğu Fact Node/Concept Registry SSoT'una aittir (Content Spec §4.5, §7). Review bir **kalite kapısıdır**, bir **doğruluk otoritesi değil**.

---

## İçindekiler

1. [Purpose](#1-purpose)
2. [Scope](#2-scope)
3. [Review Philosophy](#3-review-philosophy)
4. [Review Lifecycle](#4-review-lifecycle)
5. [Review States](#5-review-states)
6. [Review Roles](#6-review-roles)
7. [Review Responsibilities](#7-review-responsibilities)
8. [Entry Criteria](#8-entry-criteria)
9. [Exit Criteria](#9-exit-criteria)
10. [Review Checklist](#10-review-checklist)
11. [Technical Review](#11-technical-review)
12. [Editorial Review](#12-editorial-review)
13. [Pedagogical Review](#13-pedagogical-review)
14. [AI Review](#14-ai-review)
15. [Cross Document Consistency Review](#15-cross-document-consistency-review)
16. [Quality Gates](#16-quality-gates)
17. [Review Outcomes](#17-review-outcomes)
18. [Rework Process](#18-rework-process)
19. [Approval Process](#19-approval-process)
20. [Rejection Process](#20-rejection-process)
21. [Escalation](#21-escalation)
22. [Exception Handling](#22-exception-handling)
23. [Review Metrics](#23-review-metrics)
24. [Audit Trail](#24-audit-trail)
25. [Continuous Improvement](#25-continuous-improvement)
26. [Future Extensions](#26-future-extensions)
27. [Changelog Policy](#27-changelog-policy)
- [Decision Record](#decision-record)
- [Design Rationale](#design-rationale)
- [Open Questions](#open-questions)
- [Extension Points](#extension-points)
- [Red Team Değerlendirmesi (Gemini)](#red-team-değerlendirmesi-gemini)
- [Changelog](#changelog)
- [İlgili Dokümanlar](#i̇lgili-dokümanlar)

---

## 1. Purpose

Bu belge, bir içerik biriminin **taslaktan yayına** giden yolda geçtiği **review yaşam döngüsünü** tanımlar: hangi aşamalar, hangi sırayla, kimin tarafından, hangi giriş/çıkış ölçütleriyle. Amaç, review'ı kişiye bağımlı olmaktan çıkarıp **tekrarlanabilir, denetlenebilir ve deterministik** bir sürece dönüştürmektir — 100.000+ blok, çok editör, çok reviewer ve AI Agent ölçeğinde. Review'ın *ne değerlendireceği* (kurallar) normatif belgelerdedir; bu belge *nasıl değerlendirileceğini* (süreç) tanımlar.

## 2. Scope

### 2.1 Kapsam İçi (In Scope)

Tek bir içerik biriminin (Block, Page) review yaşam döngüsü: durumlar, roller, giriş/çıkış ölçütleri, review boyutları (teknik/editoryal/pedagojik/AI/tutarlılık), kalite kapıları, sonuçlar (onay/ret/rework), eskalasyon ve istisna **yönlendirmesi**, metrikler, audit izi, sürekli iyileştirme.

### 2.2 Kapsam Dışı — Non-Goals

Bu belge **MUST NOT**: içerik yazmayı öğretir; Block Type/Fact Node/Concept tanımlar; Validation Rule üretir; Governance yetki/karar kuralı yazar; AI üretim sözleşmesi koyar; kod/JSON/örnek içerik içerir. Belge/RFC review'ı (normatif belgelerin değişimi) **Governance §11**'e aittir; **bu belge yalnızca içerik review'ını kapsar.**

## 3. Review Philosophy

### 3.1 İlkeler

| # | İlke | Anlamı |
|---|------|--------|
| RP-1 | **Kural-temelli, kişi-temelli değil** | Review, normatif belgelerdeki kurallara göre yapılır; reviewer kişisel tercihine göre değerlendirmez |
| RP-2 | **Değerlendirir, gerçeği değiştirmez** | Review içeriği reddedebilir; olgu doğruluğunu değiştiremez (SSoT: Fact Node/Registry) |
| RP-3 | **Dört-göz (bağımsızlık)** | Yazar kendi içeriğini onaylayamaz; en az bir bağımsız reviewer **MUST** (Content Spec §17.3) |
| RP-4 | **Otomasyon + insan yargısı** | Deterministik kurallar makine ile (validation), yargı gerektirenler insan ile denetlenir (Validation §3.3) |
| RP-5 | **İzlenebilirlik** | Her review kararı kayıtlı ve denetlenebilir (§24) |
| RP-6 | **Deterministik sonuç** | Aynı içerik + aynı kural sürümü, aynı review sonucunu vermeli |

### 3.2 Review, Validation'ın Yerine Geçmez

Otomatik **validation** (Validation Rules) ile insan **review** birbirini tamamlar, biri diğerinin yerine geçmez: validation deterministik kuralları makine ile denetler (Machine Detection); review, otomasyonun kapsayamadığı yargı katmanını ve traceability teyidini insan ile sağlar (Human Resolution, Validation §3.3). Review **MUST** validation sonucunu **kullanır**; validation'ı taklit etmez veya geçersiz saymaz.

## 4. Review Lifecycle

### 4.1 Genel Akış

Bir içerik birimi, review yaşam döngüsünde tanımlı durumlar arasında **yalnızca izin verilen geçişlerle** ilerler (state machine otoritesi: Content Spec §17.1). Review süreci şu iskelette işler:

```
DRAFT → (Entry Criteria §8) → IN REVIEW
   → [Otomatik: Validation (Validation §5,§9)]
   → [İnsan (yalnızca judgement): Technical §11 · Editorial §12 · Pedagogical §13 · (AI ise) AI §14]
   → [İçerik-tutarlılık (M-03…M-07): DETERMINISTIK, otomatik Validation ile — ayrı insan pass'i YOK, §15]
   → Quality Gates (§16)
   → Outcome (§17): APPROVE (§19) | REWORK (§18) | REJECT (§20)
   → (Exit Criteria §9) → APPROVED → PUBLISHED
```

**4.1.1** Hiçbir aşama **MUST NOT** atlanır; giriş ölçütü (§8) karşılanmadan içerik review'a **MUST NOT** alınır, çıkış ölçütü (§9) karşılanmadan **MUST NOT** onaylanır.
**4.1.2** Review yaşam döngüsü, Content Spec §17 editoryal iş akışını ve Validation §5 yaşam döngüsünü **operasyonel olarak somutlaştırır**; onları **yeniden tanımlamaz**.

### 4.2 AI-Üretimi İçerik İçin Ek Katman

AI-üretimi içerik, insan içeriğiyle **aynı** yaşam döngüsünden geçer **ve ek olarak** AI Review katmanına (§14) tabidir (AI Contract §28: AI çıktısı insan review'undan **muaf değildir**).

## 5. Review States

Review durumları, Content Spec §17.1 state machine'inin **review'a ilişkin** alt kümesidir. Bu belge yeni durum **icat etmez**; mevcut durumları review perspektifinden açıklar.

| Durum | Anlamı (review perspektifi) | Kaynak |
|-------|------------------------------|--------|
| `draft` | Yazımda; henüz review'a hazır değil | Content Spec §17.1 |
| `in_review` (review) | Review sürecinde | Content Spec §17.1 |
| `approved` | Review geçti; yayına hazır | Content Spec §17.1 |
| `published` | Yayında | Content Spec §17.1 |
| `deprecated` / `archived` | Yayın sonrası; review kapsamı dışı | Content Spec §17.1, §19 |

**5.1** Durum geçişleri **MUST** Content Spec §17.1'e uyar; review süreci durum atlatamaz (ör. `draft` → `published` doğrudan geçiş **MUST NOT**).
**5.2** Bir REWORK (§18) durumu ayrı bir state değildir; içeriğin `draft`'a **geri dönüşüdür** (Content Spec §17.1).

## 6. Review Roles

Review rolleri, Governance §4'te tanımlı rollerin **review sürecindeki** görünümüdür; bu belge yeni rol **icat etmez**.

| Rol | Review'daki görevi | Kaynak |
|-----|--------------------|--------|
| **Author / AI Agent (Producer)** | İçeriği üretir, review'a sunar; kendi içeriğini **onaylayamaz** | Governance §4; AI Contract §28 |
| **Reviewer** | Bağımsız değerlendirir (teknik+editoryal+pedagojik); PASS/FAIL kararı | Content Spec §17.3; Editorial §11.2 |
| **Domain Owner** | Terminoloji/alan tutarlılığı otoritesi; ihtilafta danışılan | Content Spec §18.5; Editorial §11.3 |
| **Knowledge Architect** | Grafik/kavram tutarlılığı incelemesi (gerektiğinde) | Content Spec §6, §7 |
| **Governance Board** | Eskalasyon (§21) ve istisna (§22) mercii | Governance §14, §15 |
| **Auditor** | Review izinin bağımsız denetimi | Governance §20 |

**6.1** Reviewer, incelediği içeriğin Author'undan **MUST** bağımsız olmalıdır (dört-göz; Content Spec §17.3). Aynı kişi bir içeriğin hem Author'u hem tek Reviewer'ı **MUST NOT** olur.
**6.2** AI Agent bir üretici roldür; **MUST NOT** reviewer, onaylayıcı veya karar mercii olur (AI Contract §2, §28).

## 7. Review Responsibilities

| Rol | Sorumluluk (MUST) | Tabi olduğu otorite |
|-----|--------------------|----------------------|
| Author/AI | Entry Criteria (§8) karşılanmış içerik sunmak; öz-denetim | Content Spec §17.2; AI Contract §19 |
| Reviewer | İçeriği yalnızca normatif kurallara göre değerlendirmek; kişisel tercih dayatmamak | Content Spec §17.3; Editorial §11 |
| Domain Owner | Terminoloji/alan ihtilafını çözmek | Editorial §11.3 |
| Knowledge Architect | Grafik/kavram bütünlüğünü teyit etmek | Content Spec §6, §7 |
| Governance Board | Eskalasyon/istisna kararı vermek | Governance §14, §15 |
| Auditor | Review kararlarının izlenebilirliğini denetlemek | Governance §20 |

**7.1** Hiçbir rol, review sırasında bir **teknik gerçeği değiştiremez** (RP-2); yalnızca içeriğin kurallara uyup uymadığını değerlendirir.
**7.2** Reviewer bir kuralın *kendisiyle* aynı fikirde değilse, bunu review'da **MUST NOT** dayatır; kural değişikliği yalnızca Governance RFC'sine (Governance §11) taşınır.

## 8. Entry Criteria

Bir içerik **review'a alınmadan önce** aşağıdakiler **MUST** karşılanmalıdır. Karşılanmayan içerik `in_review`'a **MUST NOT** geçer (kaynağa geri döner).

| # | Entry Criterion | Kaynak |
|---|-----------------|--------|
| EN-1 | Tüm zorunlu alanlar dolu; temel iyi-biçimlilik (Syntax/Structure) geçti | Validation §4.2–§4.3 (S-*, BT-*) |
| EN-2 | Yazar öz-denetimi (validation) çalıştırıldı; bariz FAIL yok | Content Spec §17.2; Validation §5 (Draft fazı) |
| EN-3 | ≥1 Learning Objective ve ≥1 Concept bağı mevcut | Content Spec §5; Validation `P-01`, `M-04` |
| EN-4 | Olgular Fact Node'a bağlı (satır içi kopya yok) | Validation `M-06` |
| EN-5 | Duplicate Prevention Check geçildi | Content Spec §17.6; Validation `M-10` |
| EN-6 | (AI içerik) AI pre-validation (§19 AI Contract) geçildi; traceability bağları hazır | AI Contract §19; §14 |
| EN-7 | **(AI içerik) Çıktı bir başarı içeriğidir — bir başarısızlık sinyali DEĞİLDİR** | AI Contract §21 |

**8.1** Entry Criteria bir **kapıdır**: eksik içeriğin review süresini boşa harcamasını önler. Reviewer, Entry Criteria karşılanmadan detaylı review'a **MUST NOT** başlar.

**8.2 AI başarısızlık sinyalleri için hard gate (v1.1 — RT-03).** Bir AI çıktısı, kapalı sinyal kümesinden (INSUFFICIENT_INPUT, UNRESOLVED_REFERENCE, CONFLICTING_FACTS, TYPE_CONSTRAINT_VIOLATION, OUT_OF_SCOPE; AI Contract §21) biriyse, bu **üretilmiş bir içerik değildir**. Bu sinyaller review kuyruğuna **MUST NOT** girer; `EN-7` **hard gate** olarak Entry'de bloklar. Sinyal, review'a değil, girdi/sahip tarafına yönlendirilir (AI Contract §22.2: girdi-kaynaklı hatada retry AI'da değil, girdi düzeltmesinde). **Review yalnızca başarıyla üretilmiş içerik üzerinde çalışır.**

## 9. Exit Criteria

Bir içerik **review'dan çıkıp `approved` olabilmek için** aşağıdakiler **MUST** karşılanmalıdır. Bunlar Content Spec §16 (Acceptance Criteria / DoD), Editorial §12 (Editorial DoD) ve Validation'a **atıf** verir; yeniden tanımlanmaz.

| # | Exit Criterion | Kaynak |
|---|----------------|--------|
| EX-1 | Üç katmanlı validation **PASS** (tüm Mandatory) | Validation §5 (Review fazı), §6 |
| EX-2 | Tüm Acceptance Criteria karşılandı | Content Spec §16.1 (AC-1…8) |
| EX-3 | Definition of Done tamamlandı | Content Spec §16.2 (D-1…8) |
| EX-4 | Editoryal DoD karşılandı | Editorial §12 (ED-1…10) |
| EX-5 | Bağımsız insan reviewer onayı alındı | Content Spec §17.3 |
| EX-6 | (AI içerik) traceability insan tarafından teyit edildi | AI Contract §28 |
| EX-7 | İçerik-tutarlılık kuralları (M-03…M-07) **otomatik validation** ile doğrulandı (EX-1 kapsamında; ayrı manuel kontrol değil) | Validation §4.4–§4.6; §15 |

**9.1** Exit Criteria'nın herhangi biri karşılanmıyorsa içerik **MUST NOT** onaylanır; sonuç REWORK (§18) veya REJECT (§20) olur.
**9.2** "Neredeyse hazır", "%90 tamam" gibi ara durum **yoktur**; ya tüm Exit Criteria geçer (approve) ya geçmez (Content Spec §16.3).

## 10. Review Checklist

Review checklist, mevcut normatif kontrol listelerinin **operasyonel birleşimidir**; **yeni madde icat etmez**, hepsi kaynağa **atıf** verir (DRY).

| Boyut | Kontrol listesi kaynağı | Bu belgedeki bölüm |
|-------|--------------------------|--------------------|
| Teknik | Content Spec §17.3 (R-1…R-7); Validation S/M/P/BT | §11 |
| Editoryal | Editorial §11.2 (ER-1…ER-8) | §12 |
| Pedagojik | Content Spec §5, §11 (P-*) | §13 |
| AI | AI Contract §28, §10.6, §19–§20 | §14 |
| ~~Tutarlılık (insan)~~ → **Deterministik, otomatik** | Validation `M-03…M-07` (§4.4–§4.6) | §11 (referans); §15 |

**10.1** Reviewer **MUST** ilgili checklist'lerin **kaynak** sürümüne göre değerlendirir; bu belgedeki özet, kaynağın yerine **MUST NOT** geçer (uyuşmazlıkta kaynak kazanır).
**10.2** Her checklist maddesi için sonuç **PASS/FAIL** (deterministik) veya **yargı-gerektiren** olarak işaretlenir (Validation §3.3 iki-faz modeliyle uyumlu).

## 11. Technical Review

### 11.1 Amaç ve Sınır

Technical Review, içeriğin **yapısal, anlamsal, grafik ve referans** doğruluğunu ilgili kurallara göre değerlendirir. Reviewer **MUST** yalnızca Content Spec / Block Types / Validation kurallarına göre karar verir; kendi teknik görüşünü **MUST NOT** kural yerine koyar.

**11.1.1** Technical Review, Content Spec §17.3 reviewer kontrol listesini (R-1…R-7: kanonik kaynak, atomiklik, LO ölçülebilirliği, terim, grafik) ve Validation S/M/P/BT kurallarını **kullanır**.
**11.1.2** Reviewer bir olgunun *doğruluğunu* değil, olgunun **kanonik kaynağa (Fact Node) bağlı ve ondan sapmasız** olduğunu doğrular (RP-2). Kanonik doğruluk Content Spec §4.5/§7'ye aittir.
**11.1.2.1 (v1.1 — RT-02)** Reviewer, içeriğin dayandığı **kanonik kaynağın** (Fact Node veya Concept Registry kaydının) **kendisinin hatalı** olduğunu tespit ederse, bunu **MUST NOT** değiştirir (RP-2). Bunun yerine bir **Source Defect** eskalasyonu (§21.2) oluşturur ve ilgili Fact/Document Owner'a yönlendirir; kaynak düzeltilene kadar ilgili review **bloklanır**.
**11.1.3** Deterministik teknik kurallar (ör. acyclic `requires`, PINNED referans) otomatik validation ile ön-denetlenir; Technical Review bunların **teyidini ve otomasyonun kapsamadığı** kısmı yapar.
**11.1.4 (v1.1 — RT-01)** İçerik-tutarlılık kuralları `M-03, M-04, M-05, M-06, M-07` **deterministiktir** ve otomatik Validation (§4.4–§4.6) tarafından doğrulanır. Bunlar insan reviewer tarafından **MUST NOT** ikinci kez manuel kontrol edilir (gereksiz çift-denetim; RP-4 ile çelişir). Technical Review bu kuralları yalnızca **referans seviyesinde** ele alır (validation sonucuna güvenir); insan review yalnızca **judgement gerektiren** konularla sınırlıdır.

## 12. Editorial Review

### 12.1 Amaç ve Sınır

Editorial Review, içeriğin **ton, dil, biçim ve terminoloji** uyumunu Editorial Guidelines'a göre değerlendirir. İki katmanlıdır (Editorial §3.1; Validation §3.3):

| Katman | Ne | Nasıl |
|--------|-----|-------|
| **Deterministik** | Blacklist, ünlem/kelime sayımı, kanonik terim | Otomatik (Machine Detection) ön-denetlenir; reviewer teyit eder |
| **Yargı** | Blacklist-dışı öznellik, akış | İnsan reviewer yargısı (Human Resolution) |

**12.1.1** Editorial Review **MUST** Editorial §11.2 (ER-1…ER-8) kontrol listesini kullanır; yeni editoryal kural **MUST NOT** üretir.
**12.1.2** Reviewer editoryal yargı katmanında karar verirken kişisel üslup tercihini **MUST NOT** dayatır; yalnızca Editorial kurallarının ölçütlerini uygular.

## 13. Pedagogical Review

### 13.1 Amaç ve Sınır

Pedagogical Review, içeriğin **öğrenme değerini** Content Spec §5 (Learning Objective) ve §11 (Knowledge Density / Cognitive Load) ölçütlerine göre değerlendirir.

**13.1.1** Pedagogical Review **MUST** doğrular: içerik ≥1 ölçülebilir LO'ya hizmet ediyor mu (P-01); yoğunluk ≥%80 mü (P-02); bilişsel yük eşikleri (blok başına ≤1 yeni kavram, cümle ≤35 kelime, procedure ≤7 adım) karşılanıyor mu (P-03…P-05). Bu ölçütlerin **sahibi** Content Spec §11'dir; review yalnızca **uygular**.
**13.1.2** P-02 gibi kısmen yargı gerektiren ölçütler, Validation §6.4 sınıflandırmasıyla uyumlu (Assisted) değerlendirilir; reviewer makine ön-elemesini teyit eder.
**13.1.3** Pedagogical Review dolgu içeriği (Content Spec §11 / AP-08) işaretler; ancak "bu cümle değer katıyor mu" nihai yargısı normatif ölçüte (§11.2) göre verilir, kişisel görüşe göre değil.

## 14. AI Review

### 14.1 Amaç ve Sınır (Ek Katman)

AI-üretimi içerik için, insan review'una **ek** bir katmandır (AI Contract §28: AI çıktısı insan review'undan muaf değildir). AI Review **yeni AI kuralı üretmez**; AI Contract'ın uyumunu teyit eder.

**14.1.1** AI Review **MUST** teyit eder: çıktıdaki her olgu Grounding Set Fact Node'una **izlenebilir** (AI Contract §3.3, OC-1); sıfır hallucination (OC-2); türetilmiş değerler §5.12 koşullarıyla ve "derived" işaretli (OC-6); kanonik terim/değer (OC-4). Bu teyit **insan** tarafından yapılır (§28); AI kendini onaylayamaz.
**14.1.2** Fact ID izlenebilirliği **olgu-taşıyan** ifadelerde denetlenir; pedagojik geçiş cümleleri için Fact ID beklenmez (AI Contract §10.6). Reviewer bu kapsamı **MUST** doğru uygular (her cümleye değil).
**14.1.3 (v1.1 — RT-03)** AI çıktısı bir başarısızlık sinyaliyse (`INSUFFICIENT_INPUT` vb.), bu içerik **değildir** ve review kuyruğuna **hiç girmez** — Entry'de `EN-7` hard gate ile bloklanır (§8.2). Dolayısıyla review, sinyalleri **işlemez**; onlar üretim öncesi/girdi tarafında (AI Contract §21–§22) çözülür. Bu, review kapasitesini yalnızca **başarıyla üretilmiş içeriğe** ayırır.

## 15. Cross Document Consistency Review

### 15.1 İçerik Tutarlılığı Deterministiktir — Ayrı Bir İnsan Pass'i Değildir (v1.1 — RT-01)

İçeriğin kanonik kaynaklarla tutarlılığı — terimlerin Concept Registry ile, olguların Fact Node ile, ilişkilerin Knowledge Graph ile uyumu — **deterministik** olarak tanımlıdır ve **otomatik Validation** tarafından doğrulanır. Bu yüzden **ayrı bir manuel "Cross Document Consistency Review" katmanı yoktur**; bu kontroller insan reviewer tarafından **MUST NOT** ikinci kez elle yapılır (RP-4: deterministik → makine, judgement → insan).

**15.1.1** Bu tutarlılık, aşağıdaki **deterministik** validation kurallarıyla sağlanır (otorite: Validation Rules; bu belge kural üretmez): `M-04`/`EG · TERM` (kanonik terim), `M-06` (olgu → Fact Node, sapmasız), `M-03` (`contradicts` aynı Page'de değil), `M-05`/`M-07` (referans çözümü/PINNED). Hepsi Validation §4.4–§4.6'da yaşar.
**15.1.2** Review süreci bu kuralların **sonucunu kullanır** (Validation Gate, §16); onları yeniden **MUST NOT** doğrular ve yeni tutarlılık kuralı **MUST NOT** üretir.
**15.1.3** *Judgement* gerektiren tutarlılık (ör. bir terimin doğru *anlamda* mı kullanıldığı — tam deterministik değil) Technical Review'ın (§11) referans-seviyesi kapsamındadır; ayrı bir review katmanı değildir.
**15.1.4** **Not:** Belge setinin (yedi normatif belge) kendi arasındaki tutarlılığı bu belgenin değil, **Governance §22**'nin kapsamındadır. Bu bölüm yalnızca *içerik* tutarlılığının deterministik doğrulandığını netleştirir.

## 16. Quality Gates

### 16.1 Review Kapıları

Review süreci, Governance §18 ve Validation §18'de tanımlı **kalite kapılarını** operasyonel olarak uygular. Kapı **ölçütleri** teknik belgelerdedir; bu belge kapının **review akışındaki yerini** tanımlar.

| Kapı | Ölçüt sahibi | Review akışındaki konum |
|------|--------------|--------------------------|
| Validation Gate | Validation Rules (Mandatory PASS) | Review girişinde + çıkışında |
| Review Gate | Content Spec §17.3; Editorial §11.2 | Bağımsız insan review |
| DoD Gate | Content Spec §16.2; Editorial §12 | Exit Criteria (§9) |
| AI Traceability Gate | AI Contract §28 | AI içerik için (§14) |
| İçerik-tutarlılık (deterministik) | Validation `M-03…M-07` (§4.4–§4.6) | **Validation Gate kapsamında** — ayrı insan kapısı değil (§15) |

**16.1.1** Herhangi bir **Mandatory** kapı FAIL ise içerik **MUST NOT** ilerler (Validation §6). Reviewer bir Mandatory kapıyı **MUST NOT** by-pass eder; by-pass yalnızca Governance istisnasıyla (§22) ve non-overridable hariç mümkündür.
**16.1.2** Kapı ölçütünü değiştirmek review'ın yetkisinde **değildir**; yalnızca ilgili belgenin RFC'siyle (Governance §11) olur.

## 17. Review Outcomes

### 17.1 Üç Sonuç

Bir review turu **MUST** üç sonuçtan birini üretir. Sonuçlar Content Spec §17.4 ve Validation §6 (PASS/WARN/FAIL) ile hizalıdır.

| Sonuç | Anlamı | Sonraki adım |
|-------|--------|--------------|
| **APPROVE** | Tüm Exit Criteria (§9) geçti | Approval (§19) → `approved` |
| **REWORK** | Düzeltilebilir ihlal(ler); içerik geri döner | Rework (§18) → `draft` |
| **REJECT** | Temel/çözülemez uygunsuzluk | Rejection (§20) |

**17.1.1** Sonuç **MUST** ihlal edilen **kural kodlarını** açıkça belirtir (Validation §11 error reporting ile hizalı); "geçersiz" gibi belirsiz sonuç **MUST NOT** verilir.
**17.1.2** Sadece **WARN** (ÖNERİLİR ihlali) varsa, sonuç koşullu APPROVE **MAY** olur (gerekçe kaydıyla); ancak **FAIL/Mandatory** varsa APPROVE **MUST NOT**.
**17.1.3 (v1.1 — RT-02)** Bir **Source Defect** (§21.2) bu üç içerik-sonucundan **biri değildir**: içerik hatalı olmayabilir, *kaynak* hatalıdır. Bu durumda review üç sonuçtan birini vermek yerine **bloklanır** (askıya alınır) ve Source Defect eskalasyonu açılır; sonuç, kaynak Owner düzeltmeyi uyguladıktan sonra verilir.

## 18. Rework Process

### 18.1 Düzeltme Döngüsü

REWORK, içeriğin **`draft`'a geri dönmesidir** (yeni durum değil; Content Spec §17.1). Author/AI düzeltip yeniden sunar.

**18.1.1** Rework talebi **MUST**: ihlal edilen kural kodlarını, gerekçeyi ve gerekli düzeltmeyi **açıkça** belirtir (belirsiz "düzelt" **MUST NOT**).
**18.1.2** Düzeltilen içerik **MUST** Entry Criteria (§8) ve tüm review boyutlarından **yeniden** geçer; kısmi/atlanmış review **MUST NOT**.
**18.1.3** Rework, teknik gerçeği **değiştirmek** için kullanılamaz (RP-2); yalnızca içeriğin kurallara uyumunu artırır.
**18.1.4** (AI içerik) Bir içerik review'a girdikten (`EN-7` geçtikten) sonra, ihlalinin kök nedeni **girdi yetersizliğine** dayanıyorsa, rework AI üretimine değil, **girdi/sahip** tarafına yönlendirilir (AI Contract §22.2). *Not:* Ham başarısızlık sinyalleri zaten Entry'de bloklanır ve review'a hiç girmez (§8.2, RT-03); bu madde review içinde keşfedilen girdi-kaynaklı yetersizliği kapsar.

**18.1.5 Sonsuz rework/retry riski (v1.1 — RT-04, PARTIAL).** AI rework döngüleri **sonsuz tekrar** riski taşır; bu belge bu riski **kabul eder**. Ancak Review Workflow bir **retry sayısı veya politikası tanımlamaz** — retry limiti **AI Authoring Contract'ın otoritesindedir (AI Contract §22.3: retry sonlu ve tanımlı bir üst sınıra tabidir)**. Bu belge yalnızca o sözleşmeye **referans verir**; kendi sayısal retry politikasını **MUST NOT** tanımlar. Rework, ilgili sözleşmenin retry sınırına tabi kalır.

## 19. Approval Process

### 19.1 Onay

APPROVE, içeriğin tüm Exit Criteria'yı (§9) geçtiğinin **bağımsız insan** teyididir.

**19.1.1** Onay **MUST** bağımsız bir reviewer tarafından verilir; Author kendi içeriğini **MUST NOT** onaylar (dört-göz; Content Spec §17.3).
**19.1.2** AI Agent **MUST NOT** onay verir veya ima eder; AI çıktısının onayı daima insana aittir (AI Contract §28).
**19.1.3** Onay kaydı **MUST**: onaylayan, tarih, geçilen kural sürümleri (Version Pinning, Content Spec §9.4) ve sonuç bağlarını içerir (audit §24).
**19.1.4** Onaydan sonra `approved` → `published` geçişi, release/yayın süreç kurallarına (Governance §17) tabidir; review süreci onayla biter.

## 20. Rejection Process

### 20.1 Ret

REJECT, içerikte **temel veya çözülemez** bir uygunsuzluk (ör. kanonik kaynağı olmayan olgu, hallucination, non-overridable ihlali) bulunduğunda verilir.

**20.1.1** Ret **MUST**: ihlal edilen kural kodlarını ve nedeni açıkça kaydeder; içerik `draft`'a döner veya (temelden hatalıysa) yeniden tasarım gerektirir.
**20.1.2** Ret bir **kişisel** karar **MUST NOT** olur; yalnızca normatif kural ihlaline dayanır (RP-1). Reviewer "beğenmedim" gerekçesiyle **MUST NOT** reddeder.
**20.1.3** AI çıktısında hallucination (AI Contract OC-2) veya izlenemeyen olgu (§3.3) tespiti **MUST** ret nedenidir; bu, override edilemez (non-overridable, Validation §12.2 / Governance §14.2).

## 21. Escalation

### 21.1 Eskalasyon Yönlendirmesi

Review sırasında çözülemeyen anlaşmazlık (ör. reviewer ↔ Author, iki reviewer, terim ihtilafı) **MUST** Governance §15 eskalasyon zincirine yönlendirilir. Bu belge yeni eskalasyon mekanizması **icat etmez**.

**21.1.1** **Teknik** anlaşmazlık teknik-eksen önceliğiyle (Content Spec §1.6) çözülür; reviewer/Board teknik tarafı **seçmez** (Governance §3.1.2, §15.2 prosedürel tie-break: status quo prevails).
**21.1.2** **Terim/alan** ihtilafı önce Domain Owner'a (Editorial §11.3), çözülmezse Board'a taşınır.
**21.1.3** Her eskalasyon **MUST** kayıtlıdır (Governance §15.1.3; audit §24).

### 21.2 Source Defect Eskalasyonu (v1.1 — RT-02)

Bir reviewer, içeriğin dayandığı **kanonik kaynağın** (Fact Node / Concept Registry kaydı) **hatalı** olduğunu tespit ederse:

**21.2.1** Reviewer kaynağı **MUST NOT** değiştirir (RP-2; teknik gerçeği review değiştiremez). Bir olgunun/kavramın doğruluğu, kaynağın **Owner'ına** (Fact Owner / Concept Domain Owner) ve kendi düzeltme kanalına (Fact Node için Content Spec §9.5 versiyonlama/Stale Queue; kavram için Concept Lifecycle §7.5) aittir.
**21.2.2** Reviewer bir **Source Defect** eskalasyonu **MUST** oluşturur: hangi kaynak, tespit edilen kusur, ve etkilenen içerik. Bu, Governance §15 eskalasyon zincirinin bir türüdür (yeni mekanizma değil); ilgili **Fact/Document Owner**'a yönlendirilir.
**21.2.3** Source Defect açıkken, ilgili içeriğin review'ı **bloklanır (askıya alınır)** — içerik REWORK/REJECT edilmez (içerik hatalı olmayabilir; *kaynak* hatalıdır). Bu bir **yeni durum icat etmez** (Content Spec §17.1); içerik `in_review`'da kalır, review süreci kaynak düzeltilene kadar ilerlemez.
**21.2.4** Kaynak Owner düzeltmeyi kendi kanalıyla uyguladıktan sonra (yeni sürüm/lifecycle op), etkilenen içerik güncel kaynağa göre yeniden review'a alınır (fan-out/Stale Queue, Content Spec §9.5/§19.6).

## 22. Exception Handling

### 22.1 İstisna Yönlendirmesi (Review İstisna Vermez)

Bir kuraldan sapma gerekiyorsa, review **MUST NOT** kendisi istisna verir; talebi **Governance §14** istisna sürecine yönlendirir. Reviewer'ın istisna yetkisi **yoktur**.

**22.1.1** İstisna yalnızca Governance Board'un **yazılı, gerekçeli, süreli** kararıyla verilir (Governance §14; Content Spec §18.4).
**22.1.2** Non-overridable kurallara (Validation §12.2, AI Contract §27) **hiçbir** istisna verilemez; böyle bir talep **MUST** reddedilir ve uygunsuzluk olarak kaydedilir (Governance §14.2).
**22.1.3** Onaylanmış bir istisna varsa, review o istisnanın **kapsam ve süresi** içinde değerlendirir; istisna dışına çıkan içerik yine FAIL alır.

## 23. Review Metrics

### 23.1 Ölçülen (Denetlenebilir) Göstergeler

Review süreci, ölçekte sürdürülebilirlik için **denetlenebilir metriklerle** izlenir. Bu metrikler süreç sağlığını gösterir; **teknik doğruyu değil**.

| Metrik | Ne gösterir |
|--------|-------------|
| İlk-geçiş oranı (first-pass yield) | Rework'süz onaylanan içerik oranı |
| Ortalama review turu sayısı | Rework döngüsü verimliliği |
| Rejection nedeni dağılımı | En sık ihlal edilen kural sınıfları |
| AI içerik traceability-fail oranı | AI üretim kalitesi/guardrail sağlığı |
| Mandatory-FAIL dağılımı (kural kodu bazında) | Sistemik kalite sorunları |
| Escalation/exception sıklığı | Süreç sürtünmesi |

**23.1.1** Metrikler **MUST** Content health metrikleri (Content Spec §19.7) ve audit (Governance §20) ile hizalı toplanır; review yeni metrik-otoritesi **icat etmez**.
**23.1.2** Metrikler bireyleri değil **süreci** değerlendirmek için kullanılır; ceza/performans aracı olarak kullanımı review bağımsızlığını (RP-3) bozar ve **SHOULD NOT** yapılır.

## 24. Audit Trail

### 24.1 İzlenebilirlik

Her review kararı **MUST** denetlenebilir bir iz bırakır. Audit otoritesi Governance §20'dir; bu belge review izinin **içeriğini** tanımlar.

**24.1.1** Review kaydı **MUST** içerir: incelenen içerik + sürümü, reviewer, tarih, sonuç (APPROVE/REWORK/REJECT), ihlal edilen kural kodları, ve kullanılan kural sürümleri (immutable `VAL-####` audit ID'leri, Validation §7.0).
**24.1.2** Review kayıtları **değişmezdir** (append-only); geçmiş karar silinmez/yeniden yazılmaz (Governance §20; Content Spec §19.2).
**24.1.3** "Hangi içerik, hangi kural sürümüyle, kim tarafından onaylandı" 10 yıl sonra da cevaplanabilmelidir (Version Pinning, Content Spec §9.4).

## 25. Continuous Improvement

### 25.1 Sürecin İyileştirilmesi (Kuralın Değil)

Review **sürecinin** iyileştirilmesi bu belgenin kapsamındadır; ancak review **teknik kuralları iyileştiremez** — kural iyileştirmesi ilgili belgenin RFC'sine (Governance §11) aittir.

**25.1.1** Review metriklerinden (§23) çıkan **süreç** iyileştirmeleri (ör. checklist sırası, otomasyon oranı) bu belgenin RFC'siyle güncellenir.
**25.1.2** Metrikler sık bir **kural** ihlali gösteriyorsa (ör. bir validation kuralı sürekli FAIL üretiyor), bu bir **sinyaldir**; kuralın kendisinin gözden geçirilmesi ilgili belgenin Owner'ına + Governance RFC'sine **MUST** yönlendirilir (review kuralı değiştiremez).
**25.1.3** Sürekli iyileştirme, review bağımsızlığını (RP-3) ve non-overridable sınırları **MUST NOT** gevşetir.

## 26. Future Extensions

Bu belge, review sürecini gelecekte **mimariyi bozmadan** genişletebilir; bugün **implement edilmez** (YAGNI/KISS; Governance §26).

| EP # | Genişleme noktası | Bugünkü durum |
|------|-------------------|----------------|
| REP-1 | Yeni review boyutu (ör. erişilebilirlik ayrı katman) | Ölçüt ilgili teknik belgede tanımlanırsa RFC ile |
| REP-2 | Otomasyon oranının artması (yargı → makine) | Validation VEP-5 ile hizalı; güvenilir sınıflandırıcı gelince |
| REP-3 | Çok-scope/locale review | Rezerve; yalnızca gerçek ihtiyaçta (Content Spec §21.4) |
| REP-4 | AI-Agent çok-adımlı review orkestrasyonu | AI Contract EP-5 / Governance OQ-6 ile bağlı |

**26.1** Genişleme **MUST NOT** yeni teknik kural/validation/block type icat eder; yalnızca **süreç** genişletir ve ölçütü ilgili belgeye bırakır.

## 27. Changelog Policy

**27.1** Bu belge **MUST** bir changelog tutar (Governance §27 ile hizalı): sürüm, eklenenler/değiştirilenler/çıkarılanlar, ve (varsa) hangi RFC/ADR'den geldiği.
**27.2** Changelog **değişmez geçmiştir** (append-only); geçmiş kayıt silinmez.
**27.3** Bir sürüm yükseltmesi changelog girdisi **olmadan MUST NOT** yayınlanır.

---

## Decision Record

| DR # | Karar | Gerekçe |
|------|-------|---------|
| DR-1 | Review süreci orkestre eder; teknik kural **üretmez** | SSoT: kurallar normatif belgelerde kalır; bu belge atıf verir |
| DR-2 | Review gerçeği **değiştiremez**, yalnızca değerlendirir | Olgu doğruluğu Fact Node/Registry SSoT'una ait (RP-2) |
| DR-3 | Otomatik validation + insan review birbirini tamamlar | Validation §3.3 iki-faz (Machine Detection / Human Resolution) |
| DR-4 | AI içerik insan review'dan **muaf değil** + ek AI katmanı | AI Contract §28 |
| DR-5 | Review istisna vermez; Governance'a yönlendirir | Yetki ayrımı (Governance §14) |
| DR-6 | Eskalasyon/audit/quality-gate **Governance'a atıf** | Governance'ın yerine geçmeme; DRY |
| DR-7 | Entry/Exit Criteria mevcut AC/DoD'a bağlı | Content Spec §16; yeni ölçüt icat edilmedi |
| DR-8 | Sonuç deterministik ve kural-kodlu | Validation §11 error reporting ile hizalı |

## Design Rationale

**Neden ayrı bir Review Workflow belgesi?** Review'a ilişkin kurallar Content Spec §17, Editorial §11, Validation §5 ve AI Contract §28'e **dağılmış** durumdadır. Bu belge onları **çoğaltmadan**, bir içerik biriminin gözünden **operasyonel bir yaşam döngüsüne** dizer. Değeri orkestrasyondur — yeni kural değil.

**Neden review gerçeği değiştiremez?** Bir reviewer'ın bir olguyu doğru/yanlış ilan edebilmesi, olgu SSoT'unu (Fact Node/Concept Registry) ve dört-göz ilkesini çökertirdi. Review bir **kalite kapısıdır**; doğruluk otoritesi kaynak katmanındadır.

**Neden her şey atıf, çoğaltma değil?** Review checklist'lerini burada yeniden yazmak, kaynak checklist (Content Spec §17.3, Editorial §11.2) değişince drift üretirdi. Bu belge yalnızca kaynağa işaret eder; uyuşmazlıkta kaynak kazanır.

**Neden istisna/eskalasyon Governance'a devrediliyor?** Review operasyonel bir süreçtir; yetki/karar mercii değildir. İstisna ve eskalasyon **yetki** kararlarıdır ve Governance'a aittir (SoC).

## Open Questions

- **OQ-1:** Review turu üst sınırı ve SLA'ları (operasyon; Governance OQ-1 ile hizalı).
- **OQ-2:** Otomasyon/insan-yargı oranının zamanla artırılması (Validation VEP-5 / REP-2).
- **OQ-3:** Review metriklerinin kesin eşik/hedef değerleri (operasyon; §23).
- **OQ-4:** Çok-adımlı AI-Agent review orkestrasyonu (AI Contract EP-5; REP-4).
- **OQ-5:** Erişilebilirlik review'unun ayrı bir boyut olup olmaması (REP-1; ölçüt Content Spec §12.2'de).

## Extension Points

| EP # | Nokta | Durum |
|------|-------|-------|
| REP-1 | Yeni review boyutu | RFC; ölçüt teknik belgede |
| REP-2 | Otomasyon oranı artışı | Rezerve; güvenilir otomasyonla |
| REP-3 | Çok-scope/locale review | Rezerve; gerçek ihtiyaçta |
| REP-4 | AI-Agent çok-adım review | Rezerve; AI Contract EP-5 ile |

## Red Team Değerlendirmesi (Gemini)

Bu bölüm, uygulanan Red Team bulgularının mimari değerlendirmesini kaydeder. Dört bulgu da bağımsız olarak doğrulandı; hepsi belgenin **kendi felsefesini** (RP-2: review gerçeği değiştirmez; RP-4: deterministik → makine, judgement → insan) güçlendirdiği için kabul edildi. RT-04, sayısal politika otoritesini AI Contract'ta bıraktığı için **PARTIAL** olarak uygulandı.

### Decision Table

| # | Bulgu (özet) | Karar | Uygulama | Reddedilen kısım |
|---|--------------|-------|----------|-------------------|
| RT-01 | Deterministik consistency (M-03…M-07) insan tarafından ikinci kez kontrol edilmesin | **ACCEPT** | §15 insan-review katmanı kaldırıldı → deterministik/otomatik (§4.1, §9 EX-7, §10, §11.1.4, §16) | — |
| RT-02 | Reviewer kaynak hatasını değiştirmesin; Source Defect eskalasyonu açsın | **ACCEPT** | §21.2 Source Defect eskalasyonu; §11.1.2.1, §17.1.3 | — |
| RT-03 | AI başarısızlık sinyalleri review'a hiç girmesin; Entry hard gate | **ACCEPT** | §8.2 + EN-7 hard gate; §14.1.3 yeniden çerçevelendi | — |
| RT-04 | Sonsuz rework riski kabul edilsin ama retry politikası tanımlanmasın | **PARTIAL** | §18.1.5 risk kabulü + AI Contract §22.3 referansı | **Retry sayısı/politikası tanımlamak** (AI Contract otoritesi) |

### Ayrıntılı Gerekçeler

**RT-01 → ACCEPT.** İçerik-tutarlılık kuralları `M-03…M-07` **deterministiktir** ve otomatik Validation ile doğrulanır. Bunları insan reviewer'a ikinci kez elle yaptırmak, belgenin kendi RP-4 ilkesiyle (deterministik → makine) çelişiyor ve review kapasitesini boşa harcıyordu. §15, bir insan-review katmanı olmaktan çıkarılıp bu kontrollerin Validation Gate kapsamında olduğunu netleştiren bir bölüme indirgendi; insan review yalnızca judgement'a odaklandı. *SSoT/DRY:* Güçlendi (çift-denetim kaldırıldı; kurallar Validation'da kalır). *Yeni özellik/scope:* Yok (aksine sadeleştirme).

**RT-02 → ACCEPT.** RP-2 "review gerçeği değiştiremez" der; ama reviewer *kanonik kaynağın kendisinin* hatalı olduğunu keşfederse ne yapacağı tanımsızdı — bir boşluk. §21.2 **Source Defect** eskalasyonu ekledi: reviewer kaynağı değiştirmez, kusuru Fact/Document Owner'a yönlendirir, review bloklanır. *Otorite:* Çalınmadı — düzeltme kaynağın Owner'ına ve kendi kanalına (Content Spec §9.5 / Concept Lifecycle §7.5) bırakıldı. *Yeni durum:* İcat edilmedi (içerik `in_review`'da kalır; §21.2.3). *Yeni mekanizma:* Yok (mevcut Governance §15 eskalasyonunun bir türü).

**RT-03 → ACCEPT.** AI başarısızlık sinyalleri (INSUFFICIENT_INPUT vb.) **içerik değildir**; bunları review kuyruğuna sokmak, "başarıyla üretilmiş içeriği değerlendirme" amacıyla çelişir ve kapasite israfıdır. §8.2 + `EN-7` ile Entry'de **hard gate** kondu: sinyaller review'a hiç girmez, girdi/sahip tarafına yönlendirilir (AI Contract §22.2). §14.1.3 buna göre yeniden çerçevelendi (review sinyal işlemez). *AI Contract otoritesi:* Korundu (sinyal tanımı/işleme AI Contract'ta).

**RT-04 → PARTIAL.** AI rework döngülerinin **sonsuz tekrar** riski gerçektir; §18.1.5 bu riski **kabul eder**. Ancak — bu bulgunun PARTIAL olmasının nedeni — Review Workflow bir **retry sayısı/politikası tanımlamaz**; bu **AI Authoring Contract §22.3'ün otoritesidir**. Bu belge yalnızca o sözleşmeye **referans verir**. *Reddedilen kısım:* Kendi retry limitini/sayısal politikasını tanımlamak — bu başka belgenin otoritesini çalmak ve SSoT'u bozmak olurdu.

### Tutarlılık Doğrulaması (RT sonrası)

- **RP-2 / RP-4 güçlendi:** RT-01 (deterministik → makine) ve RT-02 (kaynağı değiştirme, eskale et) belgenin kendi ilkelerini pekiştirdi.
- **SSoT/DRY:** Deterministik consistency çift-denetimi kaldırıldı; retry sayısı AI Contract'ta bırakıldı; hiçbir kural çoğaltılmadı.
- **Otorite çalınmadı:** Kaynak düzeltmesi Owner'a, retry limiti AI Contract'a, sinyal işleme AI Contract'a bırakıldı.
- **Yeni özellik/scope/durum yok:** Değişiklikler kaldırma (RT-01), eskalasyon türü (RT-02), entry gate (RT-03), referans (RT-04) — hiçbiri yeni mimari eklemedi.
- **Geriye uyum:** Tam (v1.0.0 yeni yayındı; hiçbir kural geri alınmadı, yalnızca netleştirme/sadeleştirme).

## Changelog

**Sürüm 1.1.0 — Red Team (Gemini) bulgularının entegrasyonu.**

*Değiştirilenler:*
- §4.1 akış, §9 EX-7, §10 checklist, §16 gates: deterministik içerik-tutarlılık (M-03…M-07) insan review katmanından çıkarıldı, otomatik Validation'a bırakıldı (RT-01).
- §11.1.4 eklendi: M-03…M-07 manuel ikinci-kontrol yasağı (RT-01).
- §15 **yeniden çerçevelendi**: "Cross Document Consistency Review" insan katmanı → deterministik/otomatik netleştirmesi (RT-01).
- §8.2 + `EN-7` eklendi: AI başarısızlık sinyalleri için Entry hard gate (RT-03); §14.1.3 yeniden çerçevelendi.
- §21.2 eklendi: **Source Defect** eskalasyonu (RT-02); §11.1.2.1 ve §17.1.3 referansları.
- §18.1.5 eklendi: sonsuz rework riski kabulü + AI Contract §22.3 referansı (RT-04, PARTIAL); §18.1.4 RT-03 ile uzlaştırıldı.
- Kontrol tablosu: Sürüm 1.0.0 → 1.1.0.

*Eklenenler:* Red Team Değerlendirmesi bölümü (decision table + gerekçeler + reddedilen kısım + tutarlılık doğrulaması).

*Çıkarılanlar:* Ayrı bir manuel "Cross Document Consistency Review" **insan katmanı** (RT-01; deterministik validation'a devredildi). Hiçbir teknik kural/otorite geri alınmadı; değişiklikler sadeleştirme + eksik-durum tanımlama + referanstır.

**Sürüm 1.0.0 — İlk yayın (İçerik İnceleme Yaşam Döngüsü).**

*Eklenenler:* 27 bölüm (Purpose → Changelog Policy): review felsefesi, yaşam döngüsü, durumlar (Content Spec §17.1'e atıf), roller/sorumluluklar, entry/exit criteria (Content Spec §16'ya atıf), review checklist (kaynak checklist'lere atıf), dört review boyutu (teknik/editoryal/pedagojik/AI), içerik-düzeyi consistency review, quality gates, sonuçlar/rework/onay/ret, escalation ve exception yönlendirmesi (Governance'a atıf), metrikler, audit izi, sürekli iyileştirme, gelecek genişlemeler; ayrıca Decision Record, Design Rationale, Open Questions, Extension Points.

*Tasarım kararları:* Hiçbir teknik kural/validation/block-type/governance kuralı çoğaltılmadı; yalnızca altı normatif belge + Governance'a atıf verildi (SSoT/DRY). RFC 2119 dili kullanıldı. Review gerçeği değiştiremez ilkesi (RP-2) belge boyunca korundu. Kod/JSON/örnek içerik üretilmedi.

*Çıkarılanlar:* Yok (ilk yayın).

## İlgili Dokümanlar

**Öncelik (çakışmada üst kazanır):** Teknik-eksen öncelik sırası **Content Specification §1.6**'da tanımlıdır (SSoT); bu belge o sırayı çoğaltmaz, yalnızca ona atıf verir (DRY). Çelişkide üst belge kazanır ve §1.6'nın bağlayıcı sırası uygulanır. Süreç/yetki-ekseninde **Governance** otoritedir. Bu belge (Review Workflow) bunları **operasyonel olarak uygular**, yeni otorite eklemez.

- [Content_Specification.md](./Content_Specification.md) — Editoryal iş akışı/state machine §17, Acceptance/DoD §16, LO §5, density §11.
- [Block_Types.md](./Block_Types.md) — Tip-özel DoD ve kurallar.
- [Editorial_Guidelines.md](./Editorial_Guidelines.md) — Editoryal review checklist §11.2, editoryal DoD §12.
- [AI_Authoring_Contract.md](./AI_Authoring_Contract.md) — Human review boundary §28, pre/post-validation §19–§20.
- [Validation_Rules.md](./Validation_Rules.md) — Validation lifecycle §5, kategoriler §6, quality gates §18, iki-faz §3.3.
- [Governance.md](./Governance.md) — Roller §4, escalation §15, exception §14, audit §20, quality gates §18.

### Belge Bakım Notu

Bu belge, review sürecini normatif belgelere **senkron** tutar (Governance §22 fan-out). Review hiçbir zaman bir teknik kuralın *içeriği* veya bir olgunun *doğruluğu* için otorite değildir; yalnızca içeriğin, ilgili belgelerdeki kurallara **uyup uymadığını** değerlendiren süreçtir. Bu belge, tanımladığı bağımsızlık, SSoT'a saygı ve non-overridable sınırlara **kendisi de tabidir**.

---

## Changelog (v1.1.0 → v1.1.1)

- **[FIX/SSoT+DRY] SYS-05:** §"Devralınan Otorite ve Sınır" içindeki **Çakışma çözümü** notundaki çoğaltılmış teknik-eksen enumerasyonu (Content Spec → Block Types → Editorial → AI Contract → Validation → Glossary) **kaldırıldı**; yerine Content Spec §1.6'ya **saf atıf** kondu. *Gerekçe:* Enumerasyon §1.6 ile çelişiyordu (§1.6: Validation #2, Block Types #3). Bu belge zaten "üst belge kazanır" dediği için yerel kopya **de jure hükümsüzdü**; silinmesi davranış değiştirmez, yalnızca SSoT'a döner. Süreç/yetki-ekseninde Governance otoritesi korundu.
- **[FIX/PIN] SYS-03:** Doküman-kontrol tablosuna **sürüm pinleri** eklendi (Content Spec, Block Types, Editorial, AI Contract, Validation). *Gerekçe:* Bu belgenin Entry/Exit kriterleri diğer belgelerin kural ID'lerine bağlıdır (EN-1 → S-*/BT-*, EN-3 → P-01/M-04, EN-7 → AI sinyalleri); pin olmadan Governance §22.1.2'nin sürüm-uyum güncellemesi bu belge için tetiklenemiyordu. Yeni kural değil, mevcut konvansiyonun eksik uygulaması.
- **[FIX/LINK] SYS-02:** Content Specification bağlantısı sürümden arındırılmış dosya adına (`Content_Specification.md`) düzeltildi.
- **[VER] 1.1.0 → 1.1.1 (PATCH):** Hiçbir normatif review kuralı, durum, gate veya yetki değişmedi; hükümsüz çoğaltma temizliği + metadata.

---

*Review Workflow v1.1.1 — Son.*

