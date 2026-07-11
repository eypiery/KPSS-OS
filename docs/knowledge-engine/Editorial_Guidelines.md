# Editorial Guidelines

> **Belge Sınıfı:** Normatif Editoryal Katman (Authoring Layer)
> **Üst Otorite:** `Content_Specification.md` (anayasa) ve `Block_Types.md v1.2`. Bu belge o iki belgeye **tabidir**, onların mimari kararlarını **yeniden tanımlamaz**, **çoğaltmaz** ve onlarla **çelişemez**.
> **Amaç:** İnsan ve AI yazarların, anayasa ve Block Types kurallarına uyan içeriği **tutarlı, ölçülebilir ve belirlenimci** biçimde nasıl yazacağını tanımlamak.

---

## Doküman Kontrol Bilgileri

| Alan | Değer |
|------|-------|
| Belge Adı | Editorial Guidelines |
| Sürüm | 1.2.1 |
| Önceki Sürüm | 1.2.0 |
| Bu Sürümün Kapsamı | Üçüncü bağımsız Red Team incelemesinin değerlendirilmesi; imla otoritesi pinning, belirlenimci nesnellik (blacklist), verbatim escape hatch ve summary uzlaştırması (bkz. §16) |
| Bağlı Anayasa Sürümü | Content Specification v1.1.0 |
| Bağlı Block Types Sürümü | Block Types v1.2.0 |
| Belge Türü | Normatif Editoryal Katman (Authoring Layer) |
| Kapsam | Editoryal ton, dil, biçim, tutarlılık, yasaklı ifadeler, editoryal iş akışı ve editoryal Definition of Done |
| Hedef Ömür | 5–10 yıl |
| Statü | Editoryal kuralların Single Source of Truth'u (SSoT). *Mimari, terim ve olgu SSoT'u değildir* — bunlar üst belgelere aittir. |
| Değişiklik Politikası | Yalnızca Governance Board onayıyla (anayasa §18.1) |

### Devralınan Otorite ve Sınır (Bu Belge Neyi Yapmaz)

Bu belge **editoryal katmandır**: içeriğin *nasıl yazıldığını* düzenler. İçeriğin *mimarisini, kimliğini, doğruluğunu ve yaşam döngüsünü* düzenlemez — bunlar üst belgelere aittir. Aşağıdaki kararlar **kesindir, yeniden açılmaz ve bu belgede yeniden tanımlanmaz**; bu belge yalnızca onlara **atıf** verir:

| Kavram | Kaynak (Otorite) | Bu belgedeki rolü |
|--------|------------------|-------------------|
| Single Source of Truth (SSoT) | Anayasa §7 | Editoryal kurallar SSoT'u çoğaltmaz; terim/olgu SSoT'una *saygı gösterir* |
| Deterministic Derivation | Block Types §5.12 | Editoryal kurallar belirlenimci matematiği yasaklamaz; ölçülebilir yazım kuralları bu ilkeyle uyumludur |
| Projection modeli | Block Types §5.15 | Projection içerik (ör. `prerequisite`) **yazılmaz**; editoryal kural üretmez |
| Plane ayrımı (Knowledge/Data ve Meta-Content/Control) | Block Types §5.10 | Editoryal kurallar düzleme göre uygulanır; ayrımı yeniden tanımlamaz |
| Block lifecycle (draft→…→archived) | Anayasa §17 | Editoryal inceleme bu iş akışına *eklenir*, onu değiştirmez |
| Editorial workflow / review | Anayasa §17 | Bu belge editoryal reviewer'ın *kontrol listesini* verir; iş akışını yeniden kurmaz |
| Canonical ownership (Unit/Domain Owner) | Anayasa §18 | Stil/terim otoritesi Domain Owner + Governance'tadır; editoryal istisnalar oraya bağlıdır |
| Derived vs Projection ayrımı | Block Types §5.11 / §5.15 | Derived (ör. `summary`) *yazılır ama yeni olgu üretmez*; Projection yazılmaz |
| Validation felsefesi | Anayasa §15 | Editoryal kurallar **denetlenebilir** olacak şekilde yazılır; öznel değil |
| Normatif anahtar kelimeler (ZORUNLU/YAPILMAMALIDIR/ÖNERİLİR/OLABİLİR) | Anayasa | Aynı bağlayıcılıkla kullanılır |

> **Çakışma çözümü.** Bu belge üst belgelerle çelişirse, **üst belge kazanır**. Teknik-eksen öncelik sırası **Content Specification §1.6**'da tanımlıdır (SSoT); bu belge o sırayı çoğaltmaz, yalnızca ona atıf verir (DRY). Çelişkide §1.6'nın bağlayıcı sırası uygulanır. Bir editoryal kuralın üst-belge kuralını gevşettiği tespit edilirse, editoryal kural **geçersizdir** ve düzeltilir.

---

## İçindekiler

1. [Amaç ve Kapsam](#1-amaç-ve-kapsam)
2. [Editoryal İlkeler](#2-editoryal-i̇lkeler)
3. [Ton ve Üslup](#3-ton-ve-üslup)
4. [Dil Kuralları](#4-dil-kuralları)
5. [Biçimlendirme Kuralları](#5-biçimlendirme-kuralları)
6. [Tutarlılık Kuralları](#6-tutarlılık-kuralları)
7. [Plane'e Göre Yazım (Data vs Control)](#7-planee-göre-yazım-data-vs-control)
8. [Derived ve Projection İçerik Yazımı](#8-derived-ve-projection-i̇çerik-yazımı)
9. [AI Authoring Editoryal Kuralları](#9-ai-authoring-editoryal-kuralları)
10. [Yasaklı İfadeler](#10-yasaklı-i̇fadeler)
11. [Editoryal İnceleme ve İş Akışı](#11-editoryal-i̇nceleme-ve-i̇ş-akışı)
12. [Editoryal Definition of Done (Onboarding Kontrol Listesi)](#12-editoryal-definition-of-done-onboarding-kontrol-listesi)
13. [Yönetişim ve Terminoloji Sapması Önleme](#13-yönetişim-ve-terminoloji-sapması-önleme)
14. [Red Team İncelemesi v1.1](#14-red-team-i̇ncelemesi-v11)
15. [İlgili Dokümanlar](#15-i̇lgili-dokümanlar)
16. [Red Team İncelemesi v1.2 (Üçüncü Bağımsız Denetim)](#16-red-team-i̇ncelemesi-v12-üçüncü-bağımsız-denetim)

---

## 1. Amaç ve Kapsam

### 1.1 Amaç

Bu belge, platformdaki tüm içeriğin **editoryal tutarlılığını** garanti eder. Anayasa (Content Specification) *neyin* doğru olduğunu, Block Types *hangi yapıda* sunulacağını tanımlar; bu belge ise içeriğin **nasıl yazılacağını** tanımlar: ton, dil, biçim ve tutarlılık. Amaç, 100.000+ blok ve onlarca yazar ölçeğinde, içeriğin **kim yazarsa yazsın aynı sesle, aynı standartta ve denetlenebilir biçimde** üretilmesidir. Bir insan veya AI yazar, yalnızca bu belgeyi ve üst belgeleri okuyarak uyumlu içerik yazabilmelidir.

### 1.2 Editoryal Katmanın Sınırı (Non-Goals)

Bu belge **mimari, olgu, terim veya yapı tanımlamaz**. Şunları yapmaz: yeni Block Type icat etmez; Fact Node/Concept/olgu tanımlamaz; kenar (edge) taksonomisi kurmaz; yaşam döngüsü/validation mimarisi değiştirmez; kanonik terim üretmez. Bu belge yalnızca **yazım kararlarının** (kelime seçimi, ton, biçim, tutarlılık) editoryal kurallarını verir. Bir editoryal kuralın mimari bir karara dönüştüğü tespit edilirse, o kural bu belgeden çıkarılır ve doğru üst belgeye taşınır.

### 1.3 Editoryal Kararların Denetlenebilirliği İlkesi

Anayasa §15 validation felsefesiyle tutarlı olarak, bu belgedeki her editoryal kural **denetlenebilir** olmalıdır: ya otomatik bir linter ile, ya da editoryal reviewer'ın objektif olarak PASS/FAIL verebileceği bir ölçütle. "Akıcı yaz", "ilgi çekici olsun" gibi **öznel** ve ölçülemez kurallar bu belgede **YASAKTIR**; yerlerine ölçülebilir karşılıkları konur (bkz. §3). Bu ilke, "deterministic writing" hedefinin editoryal temelidir.

## 2. Editoryal İlkeler

Aşağıdaki beş ilke, tüm editoryal kuralların üzerine kurulduğu temeldir. Bir kural bu ilkelerle çelişirse ilke kazanır.

| # | İlke | Anlamı | Kaynak uyum |
|---|------|--------|-------------|
| E1 | **Belirlenimcilik (Determinism)** | Aynı içerik girdisi, farklı yazarlarda aynı editoryal sonucu vermelidir; kurallar ölçülebilir olmalıdır. | Block Types §5.12 ruhu |
| E2 | **SSoT'a Saygı** | Terim, olgu ve kavram tek kaynaktan alınır; editoryal metin bunları yeniden tanımlamaz/çoğaltmaz. | Anayasa §7 |
| E3 | **Bilgi Yoğunluğu / Düşük Bilişsel Yük** | Her cümle değer katar; dolgu yasaktır; eşikler anayasa §11'den alınır (yeniden tanımlanmaz). | Anayasa §11 |
| E4 | **Tek Ses (Single Voice)** | Tüm platform tek, tutarlı bir editoryal sesle konuşur; yazardan yazara ton değişmez. | Bu belge §3 |
| E5 | **Minimum İstisna** | Kurallar az sayıda ve yeniden kullanılabilir olmalıdır; her istisna bakım maliyetidir ve gerekçelenip kaydedilir. | Anayasa §18.4 |

## 3. Ton ve Üslup

### 3.1 Editoryal Ses (Ölçülebilir Tanım)

Platformun editoryal sesi tek ve sabittir: **açıklayıcı, nesnel, öğretici ve saygılı**. Bu sıfatlar öznel kalmasın diye, aşağıdaki **ölçülebilir** kurallara indirgenir. Bir metin bu kuralların hepsini geçmedikçe "uygun tonda" sayılmaz.

| Kural | Ölçülebilir Ölçüt |
|-------|--------------------|
| Nesnellik (deterministik katman) | **Editoryal Blacklist**'teki (§3.4) hiçbir öznel/abartı ifade geçmez = **0** eşleşme. Bu katman makine ile birebir denetlenir. |
| Nesnellik (yargı katmanı) | Blacklist'te olmayan öznel değer yargıları için editoryal reviewer PASS/FAIL verir (§11.2 ER-1). Bu katman *otomatik determinist değildir*; insan yargısıdır ve öyle işaretlenir. |
| Öğreticilik | Her paragraf en az bir öğrenme hedefine katkı sağlar (anayasa §11.2 yoğunluk ≥%80). |
| Sadelik | Cümle uzunluğu ≤ 25 kelime (ÖNERİLİR), 35 kelimeyi **aşamaz** (ZORUNLU; anayasa §11.3). *Verbatim/kanonik içerik için istisna: §3.5.* |
| Duygusal nötrlük | Ünlem işareti kullanımı = **0** (alıntı içindekiler hariç). Makine ile denetlenebilir. |
| Abartısızlık | Editoryal Blacklist'teki pekiştirici/abartı ifadeler = **0** (§3.4). |

> **Belirlenimcilik düzeltmesi (v1.2 — RT3-02).** v1.1'de "öznel sıfat/zarf = 0" kuralı, **kendi §1.3/E1 belirlenimcilik ilkesiyle çelişiyordu**: bir sıfatın "öznel" olup olmadığını saptamak anlamsal yargı (olasılıksal NLP) gerektirir, birebir makine-denetimi değildir. Kural, iki katmana ayrılarak dürüstleştirildi: (a) **deterministik katman** — sonlu, Governance-sahipli **Editoryal Blacklist** (§3.4), linter ile birebir denetlenir; (b) **yargı katmanı** — blacklist dışı öznellik, editoryal reviewer'ın *açıkça insan-yargısı olarak işaretlenmiş* kararına bırakılır. Böylece belge, otomatik olmayan bir şeyi "otomatik determinist" gibi göstermez.

### 3.2 Kişi ve Hitap (Belirlenimci Kural)

Yazardan yazara sapmayı önlemek için hitap **tek biçimde** sabitlenir:

- Öğrenciye hitap **YAPILMAZ** (ikinci tekil/çoğul şahıs "sen/siz" ile doğrudan hitap **YASAKTIR**), çünkü ses nesnel ve içerik-merkezli kalmalıdır.
- İçerik **kişisiz/edilgen veya genel özne** ile yazılır (ör. "Kesir sadeleştirilir", "Bir üçgenin alanı … ile hesaplanır"), birinci şahıs ("ben/biz düşünüyoruz") **YASAKTIR**.
- Tek istisna: `assessment`/`quiz` yönerge cümleleri (ör. "Aşağıdakilerden hangisi…"), çünkü bunlar soru kalıbının parçasıdır (Block Types §9). Bu istisna Governance kaydına bağlıdır ve genişletilemez.

### 3.3 İyi ve Kötü Ton Örnekleri

| Kötü (kurala aykırı) | Neden | İyi (kurala uygun) |
|----------------------|-------|--------------------|
| "Şimdi çok önemli ve harika bir konuya geçiyoruz: kesirler!" | Öznel sıfat + ünlem + meta-cümle (AP-09) | "Kesir, bir bütünün eşit parçalarından kaçının alındığını gösterir." |
| "Bunu kolayca çözebilirsin, hadi deneyelim." | İkinci şahıs + öznel "kolayca" + birinci çoğul | "Bu işlem, payların toplanması ve paydanın korunmasıyla yapılır." |
| "Maalesef bu kuralın istisnaları vardır." | Duygusal "maalesef" | "Bu kuralın iki istisnası vardır." |

### 3.4 Editoryal Blacklist (Deterministik Nesnellik Katmanı)

Editoryal Blacklist, §3.1 nesnellik/abartısızlık ve §10 (F2/F3) kurallarının **tek, ortak deterministik uygulama kaynağıdır**. Aynı liste iki yerde çoğaltılmaz; her ikisi de buraya atıf verir (SSoT / çoğaltma yasağı, E2).

- **İçerik:** Yasaklı öznel/abartı ifadelerin sonlu listesi (ör. "harika", "kolayca", "basitçe", "ne yazık ki", "maalesef", "son derece", "muhteşem"). Bu belgede yalnızca **çekirdek örnekler** verilir; **tam ve bağlayıcı liste** Governance-sahipli, **versiyonlanmış** bir editoryal register'da tutulur (imla pinning'iyle aynı desen, §4.1).
- **Denetim:** Liste sonlu ve birebir eşleşmeli olduğundan linter tarafından **deterministik** kontrol edilir; makine PASS/FAIL verebilir.
- **Sınır:** Blacklist *tamlık iddia etmez* (dil açıktır); yakalayamadığı öznellik §3.1 yargı katmanına (reviewer) düşer. Blacklist'e ekleme yalnızca Governance kaydıyla yapılır (yeni bürokrasi değil; mevcut Governance register'ı).

> **Neden liste burada tam yazılmadı?** Belge, sürekli büyüyen bir kelime listesinin SSoT'u olursa hem şişer hem sürüm sürüm kayar. Terimlerin Concept Registry'ye devredilmesiyle aynı ilkeyle (§4.2), blacklist de Governance register'ına devredilir; belge yalnızca kuralı ve çekirdek örnekleri taşır (KISS).

### 3.5 Verbatim/Kanonik İçerik Escape Hatch (35 Kelime Sınırı İstisnası)

§3.1'deki ≤35 kelime **ZORUNLU** sınırı, **yazılan (authored) açıklama düzyazısına** uygulanır. Bazı içerik türleri ise *yazılmaz, birebir yeniden üretilir* ve bunların değiştirilmesi SSoT/verbatim kurallarını ihlal eder (anayasa G-kuralları; §4.3). Bu türler için sınır, cümleyi **bölmek/kısaltmak için içeriği değiştirmeyi gerektirdiğinde uygulanmaz**:

| Escape kategorisi | Kapsam | Neden |
|-------------------|--------|-------|
| Verbatim alıntı (Quote) | Bir kaynaktan birebir aktarılan metin | Alıntı değiştirilemez; kelime sayısı için yeniden yazılamaz |
| Kanonik olgu ifadesi | Fact Node'un kanonik ifadesi (§4.3) | Kanonik değer/ifade birebir korunur (anayasa G6/G7) |
| Formül/sembolik ifade | `formula` bloğunun kanonik ifadesi | Formül birebir korunur (Block Types §8.1, FRM-04) |
| Mevzuat/resmî metin | Hukuk maddesi vb. resmî kanonik metin | Değiştirilemez; yeniden ifade edilemez |

**Bağlayıcı kısıtlar (loophole önlemi):**
1. Escape hatch **yalnızca** yukarıdaki dört kapalı kategori için geçerlidir; "cümlem uzun" gerekçesiyle *authored düzyazıya* uygulanamaz.
2. Escape uygulanan içerik, ilgili bloğa (ör. `reference`, `formula`, alıntı) ait olmalı ve **verbatim** olarak işaretlenmelidir; etrafındaki authored düzyazı yine ≤35 kelimeye tabidir.
3. Bu hatch, anayasa §11.3'ü **gevşetmez**; onun kapsamını (authored düzyazı) netleştirir. Kapsam yorumunda tereddüt olursa karar Governance'a aittir ve gerekirse anayasa düzeyinde uzlaştırılır (bu belge tek taraflı üst-kural değiştirmez).

> **Gerekçe.** ≤35 kelime bir *pedagojik yoğunluk* kuralıdır (yazılan metnin bilişsel yükü). Verbatim/kanonik içerik yazılan metin değildir; ona bu kuralı dayatmak, onu *değiştirmeyi* (SSoT ihlali) zorlar. İki kural çeliştiğinde üst-kural (SSoT/verbatim) kazanır; escape hatch bu önceliğin editoryal ifadesidir.

## 4. Dil Kuralları

### 4.1 Yazım Dili ve İmla Otoritesi

İçerik dili **Türkçedir** (bugünkü tek `scope`: KPSS / tr-TR, anayasa §21.4). Yazım ve noktalamada **varsayılan temel (default baseline)** otorite TDK (Türk Dil Kurumu) yazım kurallarıdır. İmla için ayrı bir kural seti *üretilmez*, TDK'ye atıf yapılır (E2/E5).

**Pinned (versiyonlanmış) TDK — belirlenimcilik düzeltmesi (v1.2 — RT3-01).** v1.1'de "güncel TDK" **mutlak** otorite olarak konumlanmıştı. Ancak "güncel TDK" **hareketli** bir referanstır: TDK bir kuralı güncellerse, yayınlanmış (immutable, anayasa §9) içerik sessizce "yanlış" duruma düşebilir — bu, belirlenimciliği (E1) ve tekrarlanabilirliği zedeler. Bu yüzden imla otoritesi, anayasa **Version Pinning** ilkesiyle (§9.4) hizalanır: bağlayıcı olan, **pinlenmiş belirli bir TDK sürümüdür** (ör. "TDK Yazım Kılavuzu, <sürüm/yıl>"). TDK yeni sürüm yayımladığında, geçiş anayasa §9.5 Stale Dependency mantığıyla Governance tarafından planlanır; içerik otomatik/sessiz değişmez.

**Baseline + istisna (mutlak değil).** TDK **varsayılan temeldir, mutlak değildir**. TDK'nin sessiz kaldığı veya bir domain konvansiyonuyla çeliştiği durumlarda sapma mümkündür; ancak bu bir **serbest Domain Owner override'ı değildir** (bu, alandan alana imla sapması = tutarsızlık üretir). Sapma yalnızca **Governance-kayıtlı, gerekçeli, süreli istisnayla** olur (anayasa §18.4 mevcut mekanizma): Domain Owner istisnayı *önerir*, Governance *onaylar/versiyonlar*. Böylece tek-otorite tutarlılığı korunur, denetlenebilir sapmaya izin verilir; yeni bir otorite katmanı veya bürokrasi eklenmez.

| Konu | Kural |
|------|-------|
| İmla | Pinlenmiş TDK sürümü bağlayıcı **temeldir**; sapma yalnızca Governance-kayıtlı istisnayla. |
| Noktalama | Pinlenmiş TDK kuralları; süsleme amaçlı noktalama (çoklu "…!!", "??") **YASAKTIR**. |
| Kısaltma | İlk kullanımda açılır; sonra kısaltma kullanılabilir (anayasa §12.2 erişilebilirlik ile uyumlu). |
| Yabancı terim | Türkçe kanonik karşılığı Concept Registry'de varsa o kullanılır; yoksa Governance kaydıyla eklenir. |
| TDK sürüm geçişi | Yeni TDK sürümü otomatik uygulanmaz; Governance planlar (§9.5 mantığı). |

### 4.2 Terim Kullanımı (SSoT'a Devir — Çoğaltma Yasağı)

Terimlerin SSoT'u **Concept Registry**'dir (anayasa §7). Bu belge terim tanımlamaz, terim listesi tutmaz ve Terminology_Glossary'yi çoğaltmaz. Editoryal kural yalnızca **kullanım disiplinini** verir:

- Bir kavram, Concept Registry'deki **kanonik adıyla** yazılır (anayasa §7.4). Kayıtlı olmayan eş anlamlı/uydurma terim **YASAKTIR** (terminoloji sapması).
- Eş anlamlı, yalnızca **ilk tanıtımda** ve yalnızca Registry'de kayıtlı `alias` ise kullanılabilir ("enlem, diğer adıyla paralel dairesi").
- Kavram adı değiştiyse (Concept Lifecycle Rename/Merge, anayasa §7.5), editoryal metin **kanonik ada** uyar; eski adı elle "düzeltmek" için içerik çoğaltılmaz — referans/redirect üst katmanda çözülür.
- **Bu belge ile Terminology_Glossary çelişirse**, terim otoritesi Concept Registry/Terminology_Glossary'dir (çoğaltma yapılmadığı için çelişki yapısal olarak engellenir).

### 4.3 Sayı, Tarih, Birim ve Sembol Yazımı

Sayılar, tarihler, birimler ve formüller çoğu zaman **Fact Node** (kanonik olgu, Block Types §4.5/§5.9) içindedir; bu değerlerin **doğruluğu** Fact Node'un SSoT'una aittir. Editoryal kural yalnızca bu kanonik değerlerin **tutarlı yazımını** (rendering) düzenler; değeri değiştirmez:

| Konu | Kural (yazım tutarlılığı) |
|------|---------------------------|
| Sayı | TDK sayı yazımı; kanonik değer birebir korunur (değiştirme/yuvarlama **YASAK**, anayasa G6). |
| Tarih | Kanonik tarih birebir; belirsizleştirme ("1453 civarında") **YASAK** (anayasa AP-17). |
| Birim | Fact Node'daki birim birebir; birim atlanmaz (Block Types FRM-05 ruhu). |
| Formül/sembol | `formula` bloğunda kanonik ifade korunur; metinde yeniden yazılmaz, referanslanır (Block Types §8.1). |

## 5. Biçimlendirme Kuralları

### 5.1 Biçim, Render'ın Semantik Sözleşmesine Uyar

Biçimlendirme bir **görsel tasarım** değildir; Block Types §5.6 "render semantik sözleşmesi" ile uyumlu, **anlam taşıyan** yapıdır. Editoryal biçim kuralları, içeriğin sabit bir sayfa şablonuna gömülmesini önler (anayasa §8.1) ve her bloğun bağımsız/anlamlı kalmasını sağlar.

| Öğe | Editoryal Kural |
|-----|-----------------|
| Liste | Yalnızca gerçekten bağımsız/sıralı öğeler için; sıralı adım varsa `procedure`, sırasız kontrol varsa `checklist` tipine taşınır (biçim, tipin yerine geçmez). |
| Vurgu (kalın/italik) | Yalnızca anlam ayrımı için; süsleme amaçlı vurgu **YASAK**. Bir cümlede vurgulu öğe ≤ 1 (bilişsel yük). |
| Başlık | Blok içi başlık hiyerarşisi anlamı bozmaz; blok bağımsız render edilebilir kalmalıdır. |
| Görsel/alt metin | Görsel öğede alt metin zorunlu (anayasa §12.2 / Block Types DGM-01); dekoratif biçim **YASAK**. |

### 5.2 Biçim Tipin Yerine Geçemez (Kritik Kural)

Bir içeriğin **biçimi**, onun **Block Type'ının** yerine geçemez. Örneğin bir tabloyu düz metinde "elle hizalayarak" yazmak yasaktır; tablo içeriği `table` tipine aittir. Biçim, tipin sunumudur; tip, içeriğin işlevidir (Block Types §1.2). Bu kural, biçim ile mimarinin karışmasını önler.

## 6. Tutarlılık Kuralları

### 6.1 Tutarlılığın Üç Ekseni

Editoryal tutarlılık üç eksende **denetlenir**: **terim tutarlılığı** (aynı kavram her yerde kanonik adla — §4.2), **ses tutarlılığı** (tek editoryal ses — §3), ve **biçim tutarlılığı** (aynı işlev aynı biçimde — §5). Bu üç eksen, "tek ses" ilkesinin (E4) ölçülebilir hâlidir.

### 6.2 SSoT Tutarlılığı: Çoğaltma Değil Referans

Editoryal metin bir olguyu/tanımı **tekrar yazmaz**; kanonik kaynağa (Fact Node/Concept/`definition` bloğu) bırakır ve gerekiyorsa referans verir (anayasa §7 SSoT; Block Types M-06). Aynı olgunun iki blokta bağımsız yazımı hem SSoT ihlali hem editoryal tutarsızlık kaynağıdır. **Editoryal düzeyde kural:** bir cümle bir olguyu ifade ediyorsa ve o olgu başka yerde de geçiyorsa, yazım kanonik kaynağa uymalı ve ondan sapmamalıdır.

### 6.3 Tutarlılık Karar Tablosu

| Durum | Editoryal Karar |
|-------|-----------------|
| İki blok aynı kavramı farklı adla yazmış | Kanonik ada göre düzelt (§4.2); uydurma ad kaldırılır. |
| İki blok aynı olguyu farklı ifade etmiş | Kanonik kaynağa (Fact Node) göre hizala; çoğaltmayı referansa çevir (üst katman). |
| Ton bloktan bloğa değişmiş | §3 ölçütlerine göre tek sese hizala. |
| Aynı işlev farklı biçimde sunulmuş | §5 biçim kuralına göre birleştir. |

## 7. Plane'e Göre Yazım (Data vs Control)

Block Types §5.10, tipleri iki düzleme ayırır: **Data Plane (Knowledge Plane)** gerçek öğrenme içeriğini taşır; **Control Plane (Meta-Content Plane)** içerik üretimini/ölçümünü düzenler (`quiz`, `question_type`). Editoryal kurallar bu ayrımı **yeniden tanımlamaz**, ona **uyar** — çünkü iki düzlemin yazım ihtiyaçları farklıdır.

| Eksen | Data Plane (bilgi blokları) | Control Plane (`quiz`, `question_type`) |
|-------|-----------------------------|------------------------------------------|
| Ses | §3 editoryal ses tam uygulanır | §3 uygulanır; ancak yönerge cümleleri (soru kökü) izinli istisnadır (§3.2) |
| Terim | Kanonik terim zorunlu (§4.2) | Kanonik terim zorunlu; `question_type` şablonu somut olgu içermez |
| Olgu | Fact Node'a bağlı (SSoT) | `question_type` kanonik olgu taşımaz (Block Types §5.10); editoryal olgu kuralı uygulanmaz |
| Yasaklı ifade | §10 tam uygulanır | §10 uygulanır; ek olarak "tuzak/çeldirici belirsizliği" yasağı (Block Types ASM-04) |

**Kural:** Bir Control Plane bloğu (ör. `question_type` şablonu) yazılırken, editoryal olgu/terim kuralları **bloğun düzlemine göre** uygulanır; şablona somut olgu yazmak hem editoryal hem mimari hatadır (Block Types QTP-04). Editoryal kural düzlemi *belirlemez*, düzleme *uyar*.

## 8. Derived ve Projection İçerik Yazımı

Block Types iki özel içerik sınıfı tanımlar; editoryal davranış bunlarda farklıdır ve bu fark **kritiktir**.

### 8.1 Derived İçerik (ör. `summary`) — Yazılır, Ama Yeni Olgu Üretmez

Derived Block'lar (Block Types §5.11) kaynak blokların projeksiyonudur ama **materyalize edilir**: yazılır, versiyonlanır, insan reviewer'dan geçer. Editoryal kurallar:

- Derived içerik **yalnızca kaynak bloklardaki mevcut olguları** sıkıştırır; **yeni olgu, yeni tarih, yeni formül, yeni çıkarım eklemek YASAKTIR** (anayasa G1; Block Types SUM-01).
- Ton, terim ve biçim kuralları (§3–§6) tam uygulanır; özet öz olmalı, orijinali kelimesi kelimesine tekrarlamamalıdır (yoğunluk, SUM-03).
- Kaynak MAJOR değişirse özet yeniden yazılır; MINOR değişirse düşük öncelikli gözden geçirilir (Block Types §5.11 kademeli bayatlık). Editoryal reviewer bu tetiklendiğinde özeti kaynağa yeniden hizalar.

**Paraphrase ↔ Verbatim ↔ Alias uzlaştırması (v1.2 — RT3-04; AI deadlock önlemi).** İlk bakışta üç kural çelişiyormuş gibi görünür: özet "kelimesi kelimesine tekrar etmemeli" (SUM-03, paraphrase) ama kanonik değerler "birebir korunmalı" (§4.3, verbatim) ve terimler "kanonik ad" olmalı (§4.2). Çelişki **gerçek değildir**; iki farklı katmana uygulanırlar ve karıştırılmamalıdır:

| Katman | Kural | Örnek |
|--------|-------|-------|
| **Authored düzyazı / çerçeveleme** | *Paraphrase* — özet kaynağın cümlelerini kopyalamaz, sıkıştırır (SUM-03) | Kaynak: "…uzun bir kuşatmanın ardından 1453 yılında fethedilmiştir." → Özet düzyazısı yeniden kurulur |
| **Kanonik değer (olgu/tarih/formül)** | *Verbatim* — birebir korunur, asla yeniden ifade edilmez (§4.3) | "1453" özet içinde de birebir "1453"tür |
| **Kavram adı** | *Canonical* — kanonik ad kullanılır; özet bir *recap* olduğundan `alias` **tanıtılmaz** (alias yalnızca ilk tanıtımda, §4.2) | "enlem" (kanonik), özet içinde "paralel dairesi" alias'ı kullanılmaz |

**Deadlock çözümü (belirlenimci):** AI ve insan yazar için kural sırası nettir → (1) düzyazıyı paraphrase et; (2) kanonik değerleri verbatim koru; (3) terimleri kanonik adla yaz, alias kullanma. Bu üç adım aynı anda uygulanabilir; hiçbir adım diğerini engellemez, dolayısıyla **generation deadlock oluşmaz**. Kanonik değer verbatim kaldığı için SUM-03 ihlali sayılmaz (SUM-03 authored düzyazıyı hedefler, kanonik değeri değil).

### 8.2 Projection İçerik (ör. `prerequisite`) — YAZILMAZ

Projection Type'lar (Block Types §5.15) içeriği tümüyle grafikten (ör. `requires` kenarları) türetilen, **materyalize edilmeyen** görünümlerdir. Editoryal kural nettir: **Projection içerik yazılmaz.**

- Bir yazar `prerequisite` "içeriği" **üretmez**; önkoşullar `requires` kenarlarından türetilir (Block Types PRJ-01/PRJ-02).
- Bir önkoşula özgün bir hazırlık notu/uyarısı eklenecekse, o **`prerequisite` değildir**; bir `tip` veya `warning`'dir (materyalize) ve o tipin editoryal kurallarına tabidir.
- Bu ayrım, editoryal emeğin türetilebilir görünümlere harcanmasını ve SSoT çoğaltmasını önler.

## 9. AI Authoring Editoryal Kuralları

AI yazarlar, insan yazarlarla **aynı** editoryal kurallara tabidir; bu bölüm yalnızca AI'a özgü **belirlenimci uygulama** ve **kenar durumlarını** ekler. AI guardrail'lerinin ve girdi/çıktı sözleşmesinin otoritesi anayasa §14 ve `AI_Authoring_Contract`'tır; bu belge onları çoğaltmaz, editoryal katmanda somutlaştırır.

### 9.1 Belirlenimci Editoryal Uygulama

AI, bu belgedeki editoryal kuralları **ölçülebilir** oldukları için birebir uygular (E1). Öznel yorum gerektiren bir kural olmadığından (öznel kurallar §1.3 gereği yasak), aynı girdi ve aynı kurallar aynı editoryal sonucu vermelidir. AI, ton/terim/biçim kurallarını "yorumlamaz"; ölçütlere göre uygular.

### 9.2 AI Editoryal Kenar Durumları (Karar Tablosu)

| Durum | Doğru AI Davranışı | Yanlış (YASAK) |
|-------|--------------------|----------------|
| Kanonik terim Concept Registry'de yok | Üretimi durdur, terim kaydını iste (anayasa §14.5) | Uydurma terim yazmak |
| Belirlenimci hesap gerekiyor (ör. worked_example sonucu) | §5.12 koşullarıyla hesapla ve "türetilmiş" işaretle | Sonucu uydurmak *veya* meşru hesabı reddetmek |
| Ton kuralı ile kaynak metin çelişiyor (kaynak abartılı) | Editoryal sese göre nötrleştir; olguyu koru | Abartıyı aynen taşımak veya olguyu değiştirmek |
| Özet için kaynak yetersiz | `INSUFFICIENT_INPUT` bildir | Dolguyla veya yeni olguyla tamamlamak (SUM-01 ihlali) |
| Projection (`prerequisite`) içeriği istendi | Üretme; bunun türetildiğini bildir (§8.2) | `prerequisite` "yazmak" |
| Deterministic derivation ile hallüsinasyon sınırı belirsiz | Yalnızca Grounding Set + bildirilen işlemden türet; ampirik olgu türetme (§5.12/§14) | Ampirik olguyu "türetilmiş" gibi sunmak |

### 9.3 AI ve İnsan Editoryal Eşitliği

AI çıktısı, insan içeriğiyle **aynı** editoryal validation ve **aynı** bağımsız insan review'undan geçer (anayasa §17.5). AI, editoryal kuralları geçtiği için "otomatik onaylı" sayılmaz; editoryal reviewer teyidi zorunludur. Bu, "deterministic writing" hedefinin insan denetimiyle dengelenmesidir.

## 10. Yasaklı İfadeler

Bu bölüm, editoryal düzeyde **yasak** ifade sınıflarını verir. Anayasa anti-pattern kataloğunu (AP-01…AP-37) **çoğaltmaz**; ona atıf yapar ve yalnızca *editoryal-dilsel* karşılıklarını ekler. Bir ifadenin yasak olması, o içeriğin editoryal FAIL alması için yeterlidir.

| # | Yasak Sınıf | Ölçüt / Örnek | İlgili üst kural |
|---|-------------|---------------|------------------|
| F1 | **Dolgu / meta-cümle** | "Bu bölümde şunu öğreneceğiz", "çok önemli bir konu" | Anayasa AP-08/AP-09 |
| F2 | **Öznel değer yargısı** | "harika", "kolayca", "basitçe", "ne yazık ki" | §3.4 Blacklist (deterministik) + §3.1 yargı katmanı |
| F3 | **Abartı/pekiştirme** | "asla", "her zaman" (istisnası olan kuralda), "son derece" | §3.4 Blacklist; anayasa RUL-04 |
| F4 | **Doğrudan hitap / birinci şahıs** | "sen", "siz", "hadi yapalım", "bence" | §3.2 |
| F5 | **Belirsizleştirme** | "yaklaşık 1453", "genelde doğrudur", "bir çeşit" (kesin olgu varken) | Anayasa AP-17 |
| F6 | **Uydurma terim/kaynak** | Registry dışı terim; var olmayan kaynak | Anayasa §7.4 / AP-18 |
| F7 | **Duygusal/korkutucu çerçeveleme** | "maalesef", "korkunç bir hata", "dikkat etmezsen mahvolur" | §3.1; Block Types WRN-04 |
| F8 | **Olgu-yorum karışımı** | Olgu ve yorumu tek cümlede birleştirmek | Anayasa AP-05 |
| F9 | **Süsleme noktalama/emoji** | "!!!", "??", emoji, dekoratif semboller | §4.1 |
| F10 | **Yanlışı pekiştiren ifade** | Yaygın yanlışı doğru gibi sunmak (common_mistake dışında) | Block Types CMK-02 |

> **Çoğaltma önleme notu:** F1–F10, üst belgelerdeki kuralların *editoryal-dilsel yüzeyidir*; yeni yasak *icat etmez*. Bir yasak sınıfı üst belgeyle çelişirse üst belge kazanır.

## 11. Editoryal İnceleme ve İş Akışı

### 11.1 Editoryal İnceleme, Mevcut İş Akışına Eklenir

Editoryal inceleme **yeni bir iş akışı kurmaz**; anayasa §17 editoryal iş akışının (Planlama → Duplicate Check → Kaynak → Yazım → Öz-denetim → Review → Onay → Yayın) **Review adımına eklenen bir kontrol katmanıdır**. Editoryal reviewer, anayasa §17.3 reviewer'ından ayrı bir rol değildir; aynı review adımında aşağıdaki editoryal kontrol listesini de uygular. Bu, editoryal bürokrasi eklemeden (ayrı kurul, ayrı onay yok) tutarlılığı sağlar (E5).

### 11.2 Editoryal Reviewer Kontrol Listesi

| # | Editoryal Kontrol | PASS ölçütü |
|---|-------------------|-------------|
| ER-1 | Ton | §3 ölçütleri geçildi: Blacklist eşleşmesi=0 (§3.4), ünlem=0, cümle ≤35 kelime (verbatim/kanonik istisnası §3.5); blacklist-dışı öznellik reviewer yargısıyla PASS (§3.1) |
| ER-2 | Hitap | İkinci şahıs / birinci şahıs yok (§3.2), izinli istisna dışında |
| ER-3 | Terim | Tüm kavramlar Concept Registry kanonik adıyla (§4.2) |
| ER-4 | Olgu yazımı | Kanonik değerler birebir; belirsizleştirme yok (§4.3) |
| ER-5 | Biçim | Biçim tipin yerine geçmiyor (§5.2); vurgu süsleme değil |
| ER-6 | Tutarlılık | Terim/ses/biçim tek standart (§6) |
| ER-7 | Yasaklı ifade | F1–F10 yok (§10) |
| ER-8 | Plane/Derived/Projection | Düzleme uygun; derived yeni olgu içermiyor; projection yazılmamış (§7–§8) |

### 11.3 Editoryal Karar ve Sahiplik

- Editoryal FAIL, içeriği `draft`'a döndürür (anayasa §17 state machine; yeni durum eklenmez).
- **Stil/terim otoritesi Domain Owner + Governance'tadır** (anayasa §18). Bir editoryal kuralın yorumu tartışmalıysa, karar Domain Owner'a; kural değişikliği Governance Board'a aittir. Editoryal reviewer kural *uygular*, kural *değiştirmez*.
- **Editoryal istisna** yalnızca Governance'ın yazılı, gerekçeli ve süreli istisnasıyla mümkündür (anayasa §18.4); kayıtsız sapma ihlaldir.

## 12. Editoryal Definition of Done (Onboarding Kontrol Listesi)

Bir içerik, editoryal olarak **ancak** aşağıdaki kontrol listesinin tamamı geçtiğinde "editoryal olarak bitti" sayılır. Bu liste hem bir **Definition of Done** hem de yeni yazarlar için tek sayfalık **onboarding** aracıdır (düşük bilişsel yük, E5).

| # | Madde |
|---|-------|
| ED-1 | Ton §3'e uygun (ölçütler geçildi) |
| ED-2 | Hitap/kişi §3.2'ye uygun |
| ED-3 | Tüm terimler kanonik (§4.2); imla TDK'ye uygun (§4.1) |
| ED-4 | Kanonik olgular birebir yazıldı (§4.3) |
| ED-5 | Biçim tipin yerine geçmiyor (§5) |
| ED-6 | Terim/ses/biçim tutarlı (§6) |
| ED-7 | Düzleme uygun yazıldı (§7) |
| ED-8 | Derived yeni olgu içermiyor; Projection yazılmadı (§8) |
| ED-9 | F1–F10 yasaklı ifade yok (§10) |
| ED-10 | Editoryal reviewer (ER-1…8) onayı alındı (§11) |

> Bu 10 maddelik liste, anayasa §16 DoD ve Block Types §5.8 üzerine **editoryal katmanı** ekler; onları çoğaltmaz. Bir içerik hem üst DoD'leri hem bu editoryal DoD'yi geçmeden `published` olamaz.

## 13. Yönetişim ve Terminoloji Sapması Önleme

### 13.1 Ölçeklenebilirlik: 100.000+ Blokta Tutarlılık

Editoryal tutarlılık ölçekte **insan hafızasına** dayanamaz. Bu belgedeki kuralların ölçülebilir olması (E1), bunların büyük ölçüde **otomatik denetlenebilir** (linter) olmasını sağlar: cümle uzunluğu, ünlem/öznel-sıfat sayısı, kanonik-dışı terim tespiti, yasaklı ifade örüntüleri. Otomatik denetim editoryal reviewer'ın yükünü azaltır ve 100.000+ blokta tutarlılığı sürdürülebilir kılar. Editoryal kural eklerken ölçüt **her zaman denetlenebilir** olmalıdır; denetlenemeyen kural bu belgeye giremez (§1.3).

### 13.2 Terminoloji Sapması Önleme

Terminoloji sapması (aynı kavramın farklı adlarla çoğalması) en yüksek editoryal risklerden biridir. Önlem tamamen **SSoT'a devirle** sağlanır: bu belge terim tutmaz, Concept Registry kanonik adları bağlayıcıdır (§4.2), kayıtlı-olmayan terim linter'da yakalanır. Kavram yaşam döngüsü (Rename/Merge/Alias, anayasa §7.5) değiştiğinde editoryal metin kanonik ada uyar; eski adlar Registry `alias`/`redirect` ile yönetilir. Böylece sapma **yapısal olarak** engellenir, editoryal irade gücüne bırakılmaz.

### 13.3 Bu Belgenin Bakımı ve Gelecek Yönetişim Riskleri

Bu belge anayasa ve Block Types'a **senkron** tutulur: onlarda bir kural değişirse (ör. yeni bir plane, yeni bir yasak), bu belgenin ilgili atıf bölümü Governance tarafından gözden geçirilir (anayasa §19.6 fan-out). Editoryal kural sayısı **minimumda** tutulur (E5); her yeni kural için "denetlenebilir mi, çoğaltma mı, gerçekten gerekli mi (YAGNI)" testi uygulanır. Gelecekte yeni `scope` (locale/audience, anayasa §21.4) eklenirse, ton/dil kuralları scope'a göre genişletilebilir; bugün tek scope olduğundan bu **implement edilmez**, yalnızca kural yapısı buna açıktır.

## 14. Red Team İncelemesi v1.1

Bu bölüm, belgenin tam bir mimari/editoryal incelemesini kayıt altına alır. İnceleme, üst belgelerde (Content Specification v1.x, Block Types v1.2) kabul edilmiş mimari kararları **kesin** kabul etmiş; yalnızca Editorial Guidelines'ın **eksiksizliğini, iç tutarlılığını, ölçeklenebilirliğini ve gelecek dayanıklılığını** sorgulamıştır. Hiçbir üst mimari karar yeniden açılmamıştır. Her bulgu; problem, mimari etki, çözüm seçenekleri, seçilen çözüm, karar, gerekçe, ödünleşim ve uzun vadeli bakım etkisiyle verilmiştir.

### 14.1 Decision Table

| # | Bulgu | Karar | Özet gerekçe |
|---|-------|-------|--------------|
| EG-01 | Öznel ton kuralları belirlenimci değil | **ACCEPT** | Ton ölçütleri sayısal/denetlenebilir hâle getirildi (§3.1); deterministic writing sağlanır. |
| EG-02 | Editoryal belgede ayrı terim listesi tutma önerisi | **REJECT** | SSoT çoğaltması + terim sapması; Concept Registry'ye devir (§4.2). |
| EG-03 | Kişi/hitap belirsizliği (sen/siz vs kişisiz) | **ACCEPT** | Tek belirlenimci kural: kişisiz/edilgen (§3.2). |
| EG-04 | Yasaklı ifadeler ile anayasa anti-pattern çoğaltması | **PARTIAL** | Çoğaltma yerine atıf; F1–F10 yalnızca dilsel yüzey (§10). |
| EG-05 | Ayrı editoryal onay kurulu/iş akışı önerisi | **REJECT** | Editoryal bürokrasi; mevcut §17 review'a entegre (§11.1). |
| EG-06 | Projection (`prerequisite`) yazımı belirsizdi | **ACCEPT** | "Projection yazılmaz" kuralı netleştirildi (§8.2). |
| EG-07 | Plane'e göre yazım farkı eksikti | **ACCEPT** | Data/Control plane yazım tablosu eklendi (§7). |
| EG-08 | Blok başına stil metadata'sı / ton-skoru rubriği önerisi | **REJECT** | Gereksiz metadata + over-engineering; ölçülebilir kurallar yeterli. |
| EG-09 | Derived `summary` editoryal tetikleyicisi eksikti | **ACCEPT** | Kademeli bayatlığa bağlandı (§8.1). |
| EG-10 | Editoryal kuralların ölçekte denetlenebilirliği | **ACCEPT** | Denetlenebilirlik zorunluluğu + linter yaklaşımı (§1.3/§13.1). |
| EG-11 | Onboarding / bilişsel yük | **ACCEPT** | Tek sayfalık editoryal DoD kontrol listesi (§12). |
| EG-12 | Spekülatif çok-locale stil sistemi şimdi kurulsun mu | **REJECT** | YAGNI; tek scope; yapı açık, implement edilmez (§13.3). |

### 14.2 Bulgular (Ayrıntılı)

**EG-01 — Öznel ton kuralları.**
*Problem:* "Akıcı/ilgi çekici yaz" türü öznel kurallar, yazardan yazara farklı sonuç verir ve denetlenemez.
*Mimari etki:* Belirlenimci yazım (Block Types §5.12 ruhu) ve validation felsefesi (anayasa §15) ihlal edilir; AI ve insan farklı çıktı üretir.
*Çözüm seçenekleri:* (a) öznel kalsın, reviewer takdirine bırak; (b) sayısal/denetlenebilir ölçütlere indir; (c) ton kuralını tümüyle kaldır.
*Seçilen çözüm:* (b). §3.1'de ton, ölçülebilir ölçütlere (öznel sıfat=0, ünlem=0, cümle ≤35 kelime) indirgendi.
*Karar:* **ACCEPT.**
*Gerekçe:* Deterministic writing ancak ölçülebilir kuralla mümkündür; (a) tutarsızlık, (c) editoryal sesi kaybettirir.
*Ödünleşim:* Ölçütler tonun *ruhunu* tam yakalamaz; ama tutarlılık > nüans, ölçekte.
*Uzun vadeli bakım:* Düşük — ölçütler linter'a taşınabilir; reviewer yükü azalır.

**EG-02 — Ayrı terim listesi.**
*Problem:* Editoryal belgenin kendi terim/tanım listesini tutması önerildi.
*Mimari etki:* Terimlerin SSoT'u Concept Registry'dir (anayasa §7); ikinci liste **çoğaltma** ve kaçınılmaz **terim sapması** doğurur.
*Çözüm seçenekleri:* (a) editoryal terim listesi tut; (b) tümüyle Concept Registry/Terminology_Glossary'ye devret.
*Seçilen çözüm:* (b) — §4.2 yalnızca *kullanım disiplini* verir, terim tanımlamaz.
*Karar:* **REJECT** (öneri reddedildi).
*Gerekçe:* Duplicated concept + terminology drift; SSoT ilkesi bunu yasaklar.
*Ödünleşim:* Yazar iki belgeye bakar (Glossary + burası); ama tek doğruluk kaynağı korunur.
*Uzun vadeli bakım:* Yüksek pozitif — sapma yapısal olarak engellenir.

**EG-03 — Kişi/hitap belirsizliği.**
*Problem:* İskelet, hitabı tanımlamıyordu; "sen/siz" mi kişisiz mi belirsizdi → yazar sapması.
*Mimari etki:* Tek ses ilkesi (E4) ve tutarlılık zedelenir.
*Çözüm seçenekleri:* (a) ikinci şahıs; (b) kişisiz/edilgen; (c) serbest bırak.
*Seçilen çözüm:* (b) kişisiz/edilgen; tek istisna soru yönergeleri (§3.2).
*Karar:* **ACCEPT.**
*Gerekçe:* Nesnel, içerik-merkezli ses; en az istisna (E5).
*Ödünleşim:* Daha az "sıcak" ton; ama tutarlılık ve nesnellik kazanılır.
*Uzun vadeli bakım:* Düşük — tek kural, linter'la denetlenebilir (şahıs ekleri).

**EG-04 — Yasaklı ifadeler çoğaltması.**
*Problem:* §10, anayasa anti-pattern'lerini (AP-08/09/17 vb.) yeniden tanımlama riski taşıyordu.
*Mimari etki:* Duplicate guidance → iki kaynak zamanla çelişir.
*Çözüm seçenekleri:* (a) tam yeniden yaz; (b) yalnızca dilsel yüzey + üst kurala atıf; (c) bölümü kaldır.
*Seçilen çözüm:* (b) — F1–F10 üst kurala **atıf** verir, yeni yasak icat etmez.
*Karar:* **PARTIAL** (bölüm tutulur ama çoğaltmadan).
*Gerekçe:* Editoryal yazarın dilsel bir kontrol listesine ihtiyacı var; ama otorite üstte kalmalı.
*Ödünleşim:* Küçük örtüşme görünümü; atıf sütunuyla çözüldü.
*Uzun vadeli bakım:* Düşük — üst kural değişirse yalnızca atıf güncellenir.

**EG-05 — Ayrı editoryal onay kurulu.**
*Problem:* Editoryal kalite için ayrı bir "editoryal onay kurulu"/ekstra durum önerildi.
*Mimari etki:* Anayasa §17 iş akışını ve state machine'i **bozar**; editoryal bürokrasi ekler.
*Çözüm seçenekleri:* (a) ayrı kurul + ayrı durum; (b) mevcut §17 review adımına entegre kontrol listesi.
*Seçilen çözüm:* (b) — §11.1: editoryal kontrol, mevcut reviewer'ın işinin parçası; yeni rol/durum yok.
*Karar:* **REJECT** (ayrı kurul reddedildi).
*Gerekçe:* Editorial bureaucracy; mimariyi bozar; E5 (minimum istisna) ihlali.
*Ödünleşim:* Editoryal uzmanlık ayrı rol değil; ama Domain Owner otoritesi bunu telafi eder (§11.3).
*Uzun vadeli bakım:* Yüksek pozitif — tek iş akışı, daha az koordinasyon.

**EG-06 — Projection yazımı.**
*Problem:* `prerequisite` gibi Projection içeriğin "yazılıp yazılmayacağı" belirsizdi.
*Mimari etki:* Block Types §5.15 Projection modeli ihlal edilirse SSoT çoğaltma + emek israfı.
*Çözüm seçenekleri:* (a) yazılır muamelesi; (b) "yazılmaz" kuralı + özgün not gerekirse tip değiştir.
*Seçilen çözüm:* (b) — §8.2.
*Karar:* **ACCEPT.**
*Gerekçe:* Projection modeliyle tam uyum; türetilebilir içerik yazılmaz.
*Ödünleşim:* Yok; model zaten bunu gerektiriyor.
*Uzun vadeli bakım:* Düşük — kural nettir, kenar durumu (`tip`/`warning`'e taşı) tanımlı.

**EG-07 — Plane'e göre yazım.**
*Problem:* Data/Control plane yazım farkı eksikti.
*Mimari etki:* Meta-content (quiz/question_type) yazımı belirsiz; olgu kuralı yanlış uygulanabilir.
*Çözüm seçenekleri:* (a) tek kural her yere; (b) plane'e göre tablo.
*Seçilen çözüm:* (b) — §7 tablosu (ayrımı yeniden tanımlamadan, atıfla).
*Karar:* **ACCEPT.**
*Gerekçe:* Plane ayrımı zaten mimaride var; editoryal kural ona uymalı.
*Ödünleşim:* Küçük ek karmaşıklık; ama doğru davranış için gerekli.
*Uzun vadeli bakım:* Düşük — plane değişmedikçe sabit.

**EG-08 — Blok başına stil metadata / ton-skoru.**
*Problem:* Her bloğa "ton skoru", "stil etiketi" gibi metadata eklenmesi önerildi.
*Mimari etki:* Gereksiz metadata; §5.3 meta veri katmanlarını şişirir; ölçülebilir kurallar zaten yeterli.
*Çözüm seçenekleri:* (a) stil metadata ekle; (b) ölçülebilir kural + linter yeter.
*Seçilen çözüm:* (b).
*Karar:* **REJECT.**
*Gerekçe:* Over-engineering + unnecessary metadata; ton zaten §3 ölçütleriyle denetlenir.
*Ödünleşim:* "Ton analitiği" panosu olmaz; ama YAGNI ve sadelik kazanılır.
*Uzun vadeli bakım:* Yüksek pozitif — şişkin metadata bakımından kaçınıldı.

**EG-09 — Derived summary editoryal tetikleyici.**
*Problem:* Kaynak değişince özetin editoryal olarak ne zaman elden geçeceği belirsizdi.
*Mimari etki:* Bayat özet (SUM-04 riski) editoryal olarak yakalanmaz.
*Çözüm seçenekleri:* (a) yalnızca MAJOR'da; (b) Block Types §5.11 kademeli bayatlığa bağla.
*Seçilen çözüm:* (b) — §8.1: MAJOR→yeniden yaz, MINOR→düşük öncelik.
*Karar:* **ACCEPT.**
*Gerekçe:* Mevcut mekanizmanın yeniden kullanımı; yeni makine yok.
*Ödünleşim:* Yok; kademe zaten üst belgede tanımlı.
*Uzun vadeli bakım:* Düşük — üst kademe politikasına bağlı.

**EG-10 — Ölçekte denetlenebilirlik.**
*Problem:* Editoryal kurallar 100k blokta elle denetlenemez.
*Mimari etki:* Denetlenemeyen kural = fiilen yok; tutarlılık çöker.
*Çözüm seçenekleri:* (a) reviewer takdiri; (b) her kural denetlenebilir olsun + linter.
*Seçilen çözüm:* (b) — §1.3 zorunluluk + §13.1 linter yaklaşımı.
*Karar:* **ACCEPT.**
*Gerekçe:* Ölçeklenebilirlik ve determinizm için zorunlu.
*Ödünleşim:* Bazı ince nüanslar kurala dökülemez; kabul edilir.
*Uzun vadeli bakım:* Yüksek pozitif — otomasyon reviewer yükünü düşürür.

**EG-11 — Onboarding / bilişsel yük.**
*Problem:* Yeni yazar için kuralların dağınık olması öğrenmeyi zorlaştırır.
*Mimari etki:* Onboarding kalitesi düşer; tutarsız uygulama riski.
*Çözüm seçenekleri:* (a) yalnızca dağınık kurallar; (b) tek sayfalık editoryal DoD.
*Seçilen çözüm:* (b) — §12 (10 madde).
*Karar:* **ACCEPT.**
*Gerekçe:* Düşük bilişsel yük (E3/E5); tek bakışta uygulanabilir.
*Ödünleşim:* Küçük tekrar (özet niteliğinde); ama onboarding değeri yüksek ve atıflı.
*Uzun vadeli bakım:* Düşük — kurallar değişirse tek liste güncellenir.

**EG-12 — Spekülatif çok-locale stil sistemi.**
*Problem:* Gelecekteki diller için şimdiden çok-locale stil altyapısı önerildi.
*Mimari etki:* Bugün tek `scope` var (anayasa §21.4); erken soyutlama gereksiz komplekslik.
*Çözüm seçenekleri:* (a) şimdi kur; (b) yapıyı açık bırak, implement etme.
*Seçilen çözüm:* (b) — §13.3.
*Karar:* **REJECT** (şimdi kurmak reddedildi).
*Gerekçe:* YAGNI + speculative feature; anayasa extension-point felsefesiyle uyum.
*Ödünleşim:* Gelecekte ek iş; ama bugün gereksiz bakım maliyetinden kaçınılır.
*Uzun vadeli bakım:* Pozitif — erken soyutlama borcu alınmaz.

### 14.3 Changelog

**Sürüm 1.1.0 — İnceleme sonrası ilk yayın** (v1.0.0 = iskeletten ilk tam yazım baselining'i).

*Eklenenler:*
- §2 Editoryal İlkeler (E1–E5).
- §3.1 ölçülebilir ton ölçütleri; §3.2 belirlenimci hitap kuralı.
- §4.2 terim kullanımının Concept Registry'ye devri (çoğaltma yasağı); §4.3 kanonik değer yazımı.
- §5.2 "biçim tipin yerine geçemez" kuralı.
- §7 Plane'e göre yazım tablosu (Data/Control).
- §8 Derived (yazılır, yeni olgu yok) ve Projection (yazılmaz) yazım kuralları.
- §9 AI authoring editoryal kenar durumları tablosu.
- §10 yasaklı ifadeler F1–F10 (üst kurallara atıflı).
- §11 editoryal inceleme (mevcut §17 review'a entegre) + ER-1…8 kontrol listesi.
- §12 Editoryal DoD / onboarding kontrol listesi (ED-1…10).
- §13 ölçeklenebilirlik, terminoloji sapması önleme, gelecek yönetişim.
- §14 bu inceleme bölümü.

*Değiştirilenler:*
- İskeletteki tüm "TODO"/"daha sonra doldurulacaktır" bölümleri denetlenebilir, otorite-uyumlu kurallarla dolduruldu.
- Öznel ifade eğilimli taslak kurallar ölçülebilir ölçütlere indirgendi.

*Çıkarılanlar / Reddedilenler (uygulanmadı):* ayrı editoryal terim listesi (EG-02), ayrı editoryal onay kurulu (EG-05), blok başına stil metadata/ton-skoru (EG-08), spekülatif çok-locale stil sistemi (EG-12). Gerekçeleri §14.2'de.

*Çıkarılan mimari karar:* Yok. Hiçbir üst mimari karar geri alınmadı veya yeniden tanımlanmadı.

### 14.4 Reddedilen Öneriler ve Nedenleri (Özet)

| Reddedilen öneri | Neden reddedildi |
|------------------|------------------|
| Editoryal belgede ayrı terim/tanım listesi | SSoT çoğaltma + terminoloji sapması (anayasa §7). |
| Ayrı editoryal onay kurulu / yeni durum | Editoryal bürokrasi; anayasa §17 iş akışını bozar. |
| Blok başına stil metadata / ton-skoru rubriği | Gereksiz metadata + over-engineering; ölçülebilir kural yeterli. |
| Şimdi çok-locale stil altyapısı | YAGNI / speculative; tek scope, yapı açık bırakıldı. |
| Öznel ton kuralları (akıcı/ilgi çekici) | Denetlenemez; determinism ve validation felsefesine aykırı. |

### 14.5 İç Tutarlılık Doğrulaması

Son bir geçişte aşağıdakiler denetlendi ve tutarlı bulundu: (1) Bu belge hiçbir yerde terim/olgu/mimari **tanımlamıyor**, yalnızca atıf veriyor (SSoT korunur). (2) Projection (`prerequisite`) hem §8.2 hem ER-8/ED-8'de "yazılmaz" olarak tutarlı. (3) Derived (`summary`) hem §8.1 hem kontrol listelerinde "yeni olgu yok" olarak tutarlı. (4) Hitap kuralı (§3.2) ile soru-yönergesi istisnası §7 Control-plane satırıyla çelişmiyor (ikisi de aynı istisnayı işaret ediyor). (5) Yasaklı ifadeler (§10) üst anti-pattern'lerle çoğaltma değil atıf ilişkisinde. (6) Öncelik/çakışma kuralı (üst belge kazanır) belge boyunca tek yönde. Çelişki bulunmadı.

## 15. İlgili Dokümanlar

Bu belge, aşağıdaki belgelerle birlikte tam bir içerik sistemi oluşturur. Teknik-eksen öncelik sırası **Content Specification §1.6**'da tanımlıdır (SSoT); bu belge o sırayı çoğaltmaz, yalnızca ona atıf verir (DRY). Çelişkide üst belge kazanır ve §1.6'nın bağlayıcı sırası uygulanır.

- [Content_Specification.md](./Content_Specification.md) — Anayasa; mimari, SSoT, olgu, yaşam döngüsü ve validation otoritesi.
- [Block_Types.md](./Block_Types.md) — Block Type mimarisi (plane, derived, projection, deterministic derivation) otoritesi.
- [Terminology_Glossary.md](./Terminology_Glossary.md) — Terimlerin editoryal kullanım kaynağı; kanonik terim otoritesi Concept Registry'dir.
- [AI_Authoring_Contract.md](./AI_Authoring_Contract.md) — AI girdi/çıktı sözleşmesi ve guardrail otoritesi (anayasa §14 ile hizalı).

### 15.1 Belge Bakım Notu

Bu belge editoryal katmandır ve üst belgelere senkron tutulur (anayasa §19.6 fan-out). Editoryal kural sayısı minimumda tutulur (E5); her yeni kural denetlenebilirlik + çoğaltmama + YAGNI testinden geçer. Bu belgenin kendisi, tanımladığı SSoT'a saygı, minimum istisna ve denetlenebilirlik ilkelerine tabidir.

---

## 16. Red Team İncelemesi v1.2 (Üçüncü Bağımsız Denetim)

Bu bölüm, Editorial Guidelines için **üçüncü** bağımsız mimari denetimin (Gemini) beş bulgusunu Principal Software Architect gözüyle değerlendirir. Önceki incelemelerde (§14, EG-01…12) alınan doğru kararlar **gereksiz yere geri alınmamıştır**; yeni öneriler önce mevcut mimariyle (Content Specification, Block Types v1.2) uyum açısından test edilmiş, yalnızca sistemi daha sağlam, sade ve belirlenimci yapan değişiklikler uygulanmıştır. Amaç kabul sayısını artırmak değil, **mimari doğruluktur**.

### 16.1 Decision Table

| # | Bulgu | Karar | Özet gerekçe |
|---|-------|-------|--------------|
| RT3-01 | TDK mutlak SSoT mu, baseline + override + versiyonlama mı? | **PARTIAL** | TDK **pinlenmiş varsayılan temel** yapıldı (determinizm); sapma serbest override değil, Governance-kayıtlı istisna (§4.1). |
| RT3-02 | "Öznel sıfat/zarf = 0" gerçekten deterministik mi? Blacklist? | **PARTIAL** | Kural §1.3/E1 ile çelişiyordu; iki katmana ayrıldı: deterministik **Blacklist** (§3.4) + reviewer yargısı (§3.1). |
| RT3-03 | 35 kelime için verbatim/kanonik Escape Hatch gerekli mi? | **PARTIAL** | Kapalı-kategorili verbatim/kanonik escape hatch eklendi (§3.5), SSoT önceliğine dayalı; genel loophole değil. |
| RT3-04 | Summary paraphrase/verbatim/alias çelişiyor, AI deadlock var mı? | **PARTIAL** | Gerçek çelişki yok; katman ayrımı netleştirildi, deadlock'ı önleyen belirlenimci sıra eklendi (§8.1). |
| RT3-05 | Projection ("yazılmaz") yeterli mi, daha net üst-referans mı? | **REJECT** | Zaten çözülmüş: Block Types §5.15 sahibi; §8.2 zaten üst dokümana referanslı. Ek yazım = çoğaltma. |

### 16.2 Bulgular (Ayrıntılı)

**RT3-01 — TDK otoritesi.**
*Karar:* **PARTIAL.**
*Problem:* v1.1 "güncel TDK"yi mutlak otorite yapıyordu. "Güncel" hareketli referanstır; TDK güncellemesi yayınlanmış (immutable) içeriği sessizce "yanlış" yapabilir — belirlenimcilik (E1) ihlali. Ayrıca mutlak otorite, domain konvansiyonlarına yer bırakmaz.
*Prensip vs mekanizma:* Prensip (imla için tek tutarlı otorite) doğru; mekanizma (mutlak + hareketli) hem fazla katı hem belirlenimsiz.
*Çözüm seçenekleri:* (a) mutlak güncel TDK (v1.1); (b) serbest Domain Owner override; (c) **pinlenmiş TDK + Governance-kayıtlı istisna**.
*Seçilen:* (c). TDK = pinlenmiş varsayılan temel; sapma yalnızca Governance istisnasıyla (§4.1). Serbest override (b) reddedildi — alandan alana imla sapması = tutarsızlık.
*Gerekçe:* Anayasa Version Pinning (§9.4) ve exception (§18.4) mekanizmalarının yeniden kullanımı; yeni otorite katmanı yok.
*Uzun vadeli bakım:* Düşük-pozitif — TDK güncellendiğinde sessiz drift olmaz; geçiş Governance-planlı.
*Alternatif:* Salt "güncel TDK" — reddedildi (drift). Salt Domain Owner override — reddedildi (tutarsızlık).

**RT3-02 — "Öznel = 0" belirlenimciliği.**
*Karar:* **PARTIAL.**
*Problem:* "Öznel sıfat/zarf = 0" kuralı, bir sıfatın öznelliğini saptamak anlamsal yargı (olasılıksal) gerektirdiği için **makine-deterministik değil** — belgenin kendi §1.3/E1 ilkesiyle **iç çelişki**.
*Prensip vs mekanizma:* Prensip (nesnellik) doğru; mekanizma ("=0", tam otomatik determinizm iddiası) yanlış.
*Çözüm seçenekleri:* (a) olduğu gibi bırak (çelişkili); (b) yalnızca blacklist (deterministik ama eksik); (c) **iki katman: blacklist + reviewer yargısı**.
*Seçilen:* (c). §3.4 Governance-sahipli, versiyonlanmış **Editoryal Blacklist** (linter ile birebir) + §3.1 yargı katmanı (reviewer, açıkça insan-yargısı işaretli).
*Gerekçe:* Otomatik olmayan bir şeyi "determinist" gibi göstermeyi bırakır; SSoT/çoğaltma için blacklist §10 ile ortak kaynak.
*Uzun vadeli bakım:* Orta — blacklist bakımı gerekir ama sonlu, Governance-sahipli, versiyonlu; sahte determinizmden dürüsttür.
*Alternatif:* Salt blacklist — reddedildi (tamlık iddia edemez); salt reviewer — reddedildi (otomasyon kaybı, ölçeklenmez).

**RT3-03 — 35 kelime escape hatch.**
*Karar:* **PARTIAL.**
*Problem:* Verbatim alıntı, kanonik olgu, formül, mevzuat metni 35 kelimeyi aşabilir; bunları kısaltmak için değiştirmek SSoT/verbatim ihlalidir (anayasa G6/G7). Kural, çözülemez bir çelişki üretiyordu.
*Prensip vs mekanizma:* Prensip (pedagojik yoğunluk sınırı) doğru; mekanizma (istisnasız uygulama) verbatim içerikte çelişki üretir.
*Çözüm seçenekleri:* (a) genel escape hatch (loophole riski); (b) **kapalı-kategorili, SSoT'a dayalı escape hatch**; (c) istisna yok (çelişki kalır).
*Seçilen:* (b). §3.5: yalnızca dört kapalı kategori (quote/kanonik olgu/formül/mevzuat); etraftaki authored düzyazı yine ≤35; anayasa §11.3'ü gevşetmez, kapsamını netleştirir.
*Gerekçe:* ≤35 kuralı *authored düzyazıyı* hedefler; verbatim içerik yazılan metin değildir. Çelişkide üst-kural (SSoT) kazanır.
*Uzun vadeli bakım:* Düşük — kapalı kategori listesi mevcut SSoT kurallarına bağlı; yeni makine yok.
*Alternatif:* Genel "uzun cümleye izin" — reddedildi (kuralı boşaltır).

**RT3-04 — Summary paraphrase/verbatim/alias.**
*Karar:* **PARTIAL.**
*Problem:* SUM-03 (paraphrase) ile §4.3 (verbatim) ve §4.2 (canonical/alias) yüzeyde çelişiyor görünüyor; AI pipeline'ında deadlock algısı doğabilir.
*Prensip vs mekanizma:* Prensipte çelişki **yok** (kurallar farklı katmanlara uygulanır); ama belge bu uzlaşmayı açıkça yazmıyordu → mekanizma (belirsiz sıra) deadlock riski.
*Çözüm seçenekleri:* (a) "çelişki var" kabul edip kural değiştir (yanlış); (b) **katman ayrımını + belirlenimci uygulama sırasını netleştir**; (c) yok say.
*Seçilen:* (b). §8.1'e uzlaştırma tablosu + üç adımlı belirlenimci sıra (düzyazıyı paraphrase et → kanonik değeri verbatim koru → terimi kanonik yaz, alias yok).
*Gerekçe:* Gerçek mimari değişiklik yok; yalnızca netlik. Kanonik değer verbatim kaldığından SUM-03 ihlali değildir.
*Uzun vadeli bakım:* Düşük-pozitif — tekrar eden AI/insan kafa karışıklığını önler.
*Alternatif:* SUM-03'ü gevşetmek — reddedildi (kopya-özet riski, yoğunluk ihlali).

**RT3-05 — Projection ("yazılmaz") yeterliliği.**
*Karar:* **REJECT.**
*Problem (iddia):* Editoryal belgede "yazılmaz" demek yetersiz; daha net üst-referans gerekebilir.
*Değerlendirme:* Bu **zaten çözülmüş**. Mimari otorite Block Types **§5.15**'tir (prerequisite = Projection Type) ve §8.2 zaten (a) Block Types §5.15'e, (b) PRJ-01/PRJ-02'ye açıkça referans verir, (c) kenar durumunu (özgün not gerekirse `tip`/`warning`) tanımlar. §8.2 salt "yazılmaz" değildir; üst dokümana bağlı editoryal *sonuçtur*.
*Gerekçe (red):* Kullanıcı talimatı: "üst mimari dokümanla çözülmüş bulguyu açık gerekçeyle reddet." Ek açıklama yazmak, üst belgeyi **çoğaltmak** olur (E2 SSoT/çoğaltma yasağı ihlali) ve belgeyi şişirir (KISS/YAGNI).
*Uzun vadeli bakım:* Değişiklik yok — çoğaltmadan kaçınıldı; Block Types §5.15 tek otorite kalır.
*Alternatif:* Küçük bir "authority pointer" cümlesi — gereksiz; §8.2 zaten bu pointer'ı içeriyor.

### 16.3 Changelog (v1.2.0)

**Eklenenler:**
- §3.4 **Editoryal Blacklist** (deterministik nesnellik katmanı; §10 ile ortak kaynak).
- §3.5 **Verbatim/Kanonik Escape Hatch** (35 kelime istisnası, kapalı kategorili).
- §4.1 **Pinned TDK** + Governance-istisna alt kuralı ve "TDK sürüm geçişi" tablo satırı.
- §8.1 **Paraphrase ↔ Verbatim ↔ Alias uzlaştırması** tablosu ve belirlenimci uygulama sırası.
- §16 bu inceleme bölümü.

**Değiştirilenler:**
- §3.1 nesnellik/abartısızlık ölçütleri: "öznel = 0" → iki katmanlı (blacklist + reviewer yargısı); sadelik satırına verbatim istisna atfı.
- §4.1 imla otoritesi: "mutlak güncel TDK" → "pinlenmiş varsayılan temel + Governance istisnası".
- §10 F2/F3 "İlgili üst kural" sütunu: enforcement kaynağı §3.4 Blacklist'e birleştirildi (çoğaltma giderildi).
- Sürüm 1.1.0 → 1.2.0; TOC güncellendi.

**Çıkarılanlar:** Hiçbir bölüm veya kabul edilmiş karar geri alınmadı. Hiçbir üst mimari karar yeniden açılmadı.

### 16.4 Reddedilen Öneriler ve Nedenleri

| Reddedilen (alt-)öneri | Bulgu | Neden reddedildi |
|------------------------|-------|------------------|
| Projection için ek editoryal açıklama yazmak | RT3-05 | Zaten çözülmüş (Block Types §5.15 + §8.2 referansı); ek yazım = SSoT çoğaltma (E2), KISS/YAGNI ihlali. |
| TDK'yi serbest Domain Owner override'ıyla mutlaklıktan çıkarmak | RT3-01 | Alandan alana imla sapması → tutarsızlık; yerine Governance-kayıtlı istisna. |
| "Öznel = 0"ı salt reviewer yargısına çevirmek | RT3-02 | Otomasyon kaybı; 100k blokta ölçeklenmez. Blacklist deterministik tabanı korunur. |
| "Öznel = 0"ı salt blacklist'e indirip prensibi kaldırmak | RT3-02 | Blacklist tamlık iddia edemez; nesnellik prensibi reviewer katmanında yaşamalı. |
| 35 kelime için genel escape hatch | RT3-03 | Kuralı boşaltır (loophole); yalnızca kapalı verbatim/kanonik kategoriler. |
| SUM-03'ü gevşeterek "çelişkiyi" çözmek | RT3-04 | Çelişki gerçek değil; gevşetme kopya-özet ve yoğunluk ihlali üretirdi. |

### 16.5 İç Tutarlılık Doğrulaması

Kabul edilen değişiklikler sonrası tam bir tutarlılık geçişi yapıldı:
1. **Block Types v1.2 ile çelişki yok:** Escape hatch (§3.5) FRM-04/§8.1 verbatim kuralına, TDK pinning §9.4/§9.5'e, summary uzlaştırması SUM-01/03 ve §5.11'e dayanır — hiçbiri üst kuralı değiştirmez.
2. **Çoğaltma yok:** Blacklist tek kaynak (§3.4); §3.1 ve §10 F2/F3 ona atıf verir (önceki örtük çoğaltma giderildi). Terim/imla listeleri hâlâ Concept Registry/TDK register'ına devredilmiş, belgede tutulmuyor.
3. **Yeni editoryal bürokrasi yok:** Blacklist ve TDK istisnası mevcut Governance register/exception mekanizmasını kullanır; yeni kurul/rol/durum yok (§11.1 tek review adımı korunur).
4. **Belirlenimci validation korunuyor:** Sahte determinizm iddiası kaldırıldı; deterministik katman (blacklist, kelime sayısı, ünlem sayısı) net biçimde yargı katmanından ayrıldı (§3.1).
5. **SSoT korunuyor:** İmla → pinlenmiş TDK; terim → Concept Registry; olgu → Fact Node; her biri tek otorite. Escape hatch bunları *koruma* amaçlıdır (verbatim).
6. **Çapraz-referans tutarlılığı:** §3.1 → §3.4/§3.5; §10 F2/F3 → §3.4; §8.1 → §4.2/§4.3; §4.1 → §9.4/§9.5. Kırık/çelişen atıf bulunmadı.

Çelişki tespit edilmedi. Belge, üç bağımsız denetim sonrasında sağlam, sade ve hem AI hem insan editörlerce belirlenimci biçimde kullanılabilir durumdadır.

---

*Editorial Guidelines v1.2 — Son.*



---

## Changelog (1.2.0 → 1.2.1)

- **[FIX/SSoT+DRY] SYS-05:** §"Çakışma çözümü" notundaki çoğaltılmış öncelik listesi ((1) Content Specification, (2) Block_Types, (3) bu belge) **kaldırıldı**; yerine Content Specification §1.6'ya **saf atıf** kondu. *Gerekçe:* Teknik-eksen öncelik sırasının SSoT'u §1.6'dır ve v1.0.0'dan beri değişmemiştir; bu belgedeki yerel kopya ondan sapmıştı. Belge zaten "üst belge kazanır" dediği için kopya **de jure hükümsüzdü** — silinmesi davranış değiştirmez, yalnızca SSoT'a döner (DRY).
- **[FIX/LINK] SYS-02:** Content Specification bağlantısı sürümden arındırılmış dosya adına (`Content_Specification.md`) düzeltildi.
- **[VER] 1.2.0 → 1.2.1 (PATCH):** Hiçbir normatif kural eklenmedi, kaldırılmadı veya anlamı değiştirilmedi; yalnızca hükümsüz çoğaltma temizliği.
