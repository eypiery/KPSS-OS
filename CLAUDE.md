# KPSS-OS — Claude Çalışma Kuralları

Bu dosya özellikle KPSS-OS içindeki UI/UX, çalışma sayfaları, production frontend ve ilgili kalite kontrolleri için geçerlidir.

Amaç yalnızca çalışan arayüz üretmek değildir. Amaç; pedagojik olarak güçlü, premium hissettiren, uzun kullanımda yorucu olmayan, dersin doğasına göre özgünleşen ve gerçek KPSS-OS ürününe güvenli biçimde entegre edilen öğrenme deneyimleri üretmektir.

---

## 1. Ana prensip

KPSS-OS generic AI-generated SaaS dashboard gibi görünmemelidir.

Öncelikler:
- education-first UX
- güçlü bilgi hiyerarşisi
- düşük bilişsel yük
- uzun çalışma oturumlarında konfor
- özgün ama ciddi görsel dil
- net sonraki eylem
- içerik türüne uygun anlatım biçimi
- production kalitesi
- erişilebilirlik
- responsive davranış

Güzel görünen ama öğrenmeyi zorlaştıran tasarım başarısızdır.
Çalışan ama sıradan görünen, birbirinin renk değiştirmiş kopyası olan tasarım da başarısızdır.

---

## 2. Çalışma sayfaları için özel kural

Çalışma sayfaları normal uygulama ekranları gibi ele alınmayacaktır.

Dashboard, ayarlar veya veri yoğun ekranlarda mevcut KPSS-OS design system'i daha sıkı korunabilir.

Ancak `Çalışma Notlarım / workbook / lesson experience` görevlerinde:

> Mevcut çalışma sayfaları entegrasyon referansıdır; kullanıcı açıkça istemedikçe görsel referans değildir.

Eski Matematik, Türkçe, Tarih, Coğrafya veya Vatandaşlık çalışma sayfalarını otomatik olarak art direction, layout, hero, card sistemi, renk paleti, motion koreografisi veya section kompozisyonu için örnek alma.

Mevcut sayfayı yalnızca gerektiği ölçüde route, shell, auth, veri sözleşmesi, reusable infrastructure, responsive integration ve mevcut davranışları anlamak için incele.

---

## 3. Dersler birbirinin varyasyonu olmamalı

Her ders ayrı bir öğrenme dünyasıdır.

Aynı KPSS-OS ürününe ait olmaları gerekir; fakat aynı template'in renk değiştirmiş kopyaları olmamalıdır.

Olası yönler:
- Matematik → yapı, dönüşüm, ilişki, konum, problem çözme, görselleştirme
- Türkçe → metin, bağlam, anlam, vurgu, karşılaştırma, okuma ritmi
- Tarih → kronoloji, olay örgüsü, neden-sonuç, dönemsel anlatı
- Coğrafya → harita, mekân, katman, bölgesel ilişki, veri
- Vatandaşlık → kurum, süreç, hiyerarşi, yetki ilişkileri

Bunlar zorunlu şablonlar değildir. Her konu için content analizinden yeni bir yaklaşım çıkar.

---

## 4. Source of Truth ve content sadakati

Kullanıcı bir `docs/content/...` kaynağını source of truth olarak belirlediyse:
- eğitim içeriğinin tek kaynağı odur
- content'te olmayan bilgi uydurma
- internetten veya genel bilgiden yeni kural/örnek/formül/istisna ekleme
- kaynak içeriği sessizce düşürme
- tasarım uğruna content'i kaybetme

Ama content'i düz Markdown veya uzun text wall olarak ekrana dökmek de kabul edilmez.

Görev:
> Kaynağı kayıpsız koruyup daha iyi bir dijital öğrenme deneyimine dönüştürmek.

Gerekirse parser/data layer oluştur ve content-integrity testleri yaz.

---

## 5. UI/UX görevlerinde zorunlu çalışma sırası

Ciddi UI/UX production görevlerinde doğrudan kodlamaya atlama.

### Aşama A — Discovery
Önce anla:
1. Kullanıcının gerçek hedefi nedir?
2. Sayfanın pedagojik problemi nedir?
3. Content türleri nelerdir?
4. Öğrenci nerede zorlanabilir?
5. Hangi bilgiler karşılaştırma, görselleştirme, progressive disclosure veya active recall ister?
6. Production entegrasyon sınırları nelerdir?

### Aşama B — Art Direction
Kod yazmadan önce en az 2, tercihen 3 olası yön düşün.

Her yön için değerlendir:
- temel görsel metafor
- bilgi ritmi
- typography
- renk/atmosfer
- interaction modeli
- motion yaklaşımı
- content'e neden uygun olduğu

Sonra en güçlü yönü seç.
İlk akla gelen tasarımı otomatik olarak uygulama.

### Aşama C — Experience Architecture
Karar ver:
- chapter yapısı
- progressive disclosure
- sticky storytelling gerekip gerekmediği
- scroll progression
- interaction noktaları
- karşılaştırma mekanikleri
- active recall
- error prevention
- özet/kapanış
- workbook modu

Her content türünü aynı component'e sıkıştırma.

### Aşama D — Visual Design
Tasarla:
- hierarchy
- typography
- whitespace
- density
- line length
- contrast
- visual rhythm
- section pacing
- surfaces
- accents

Premium = daha çok card/gradient/glow/animation değildir.
Premium = güçlü kompozisyon + kontrollü ritim + net hiyerarşi + iyi boşluk + anlamlı motion + kaliteli detaydır.

### Aşama E — Production Implementation
Tasarım yönü netleşmeden production kodunu büyütme.
Gerçek uygulamaya mevcut architecture, route ve data contract'larını koruyarak entegre et.

### Aşama F — Visual QA + Critique
İlk implementasyonu otomatik olarak final sayma.

Gerçek browser'da kontrol et ve sor:
- Generic AI UI gibi mi?
- Metin olduğundan daha ağır mı hissediliyor?
- Öğrencinin gözü nereye bakacağını biliyor mu?
- Aynı component fazla tekrar ediyor mu?
- Whitespace yeterli mi?
- Motion gerçekten öğrenmeye hizmet ediyor mu?
- Tasarım content'ten mi çıktı, generic pattern'den mi?
- Başka dersin renk değiştirmiş hali mi?
- İlk viewport merak uyandırıyor mu?
- 10–20 dakika kullanımda yorucu mu?

Gerekirse ikinci tasarım turu yap.

---


## 5.5 Zorunlu skill / MCP preflight

Ciddi UI/UX, workbook, lesson experience veya production frontend görevlerinde kısa bir preflight tamamlanmadan substantial implementasyona başlama.

Kodlamadan önce:
1. Görevle doğrudan ilgili skill'leri belirle.
2. Tasarım veya implementasyon kararı vermeden önce ilgili skill'leri gerçekten yükle/oku.
3. `21st` veya `motionsites` araştırmasının görev için gerekli olup olmadığını belirle.
4. Gerekliyse tasarım yönünü kilitlemeden önce MCP araştırmasını gerçekten yap.
5. Ciddi UI/UX işlerinde en az 2, tercihen 3 art direction değerlendir.
6. İlk kabul edilebilir yönü varsayılan olarak implement etme.
7. Hangi yönün seçildiğini ve content ile learner experience açısından neden daha güçlü olduğunu içsel olarak netleştir.

Bir skill veya MCP yalnız final raporunda adı geçtiği için “kullanılmış” sayılmaz. Etkisi tasarım kararlarında, kodda, doğrulamada veya araştırma notlarında görünür olmalıdır.

Görevle doğrudan ilgili bir skill veya MCP bilinçli olarak atlanıyorsa bunun somut, göreve özel bir nedeni olmalıdır.

---

## 6. Skill routing

Skill isimlerini final raporunda saymak yeterli değildir. Çıktıya etkileri görünür olmalıdır.

### `ui-ux-pro-max`
Ciddi UI/UX görevlerinde kullan.
Değerlendir: hierarchy, spacing, typography, color, responsive, accessibility, cognitive load, information density, long-session comfort, interaction clarity.

### `frontend-design`
Özgün art direction ve composition için kullan.
- generic AI/SaaS görünümünden kaçın
- content'ten görsel metafor çıkar
- güçlü typography/layout kullan
- cards/badges/gradients/glassmorphism'e varsayılan çözüm olarak yaslanma
- ilk template fikrini sorgula

### `design`
Kompozisyon, görsel ritim, storytelling ve bütünsel estetik için kullan.

### `ui-styling`
Final polish için kullan: typography, spacing, surfaces, separators, contrast, hover/focus, states, micro-details.

### `brand`
Ders veya deneyim için özgün ama KPSS-OS ailesine ait kimlik gerektiğinde kullan.
Brand yalnız logo değildir; ton, renk, ritim ve ürün karakteridir.

### `design-system`
Gerçekten reusable primitive/token/pattern gerekiyorsa kullan.
Tek konu için gereksiz global abstraction üretme.

### `frontend-app-builder`
Tasarımı production frontend'e dönüştürürken kullan.
- architecture'ı koru
- işlevi tasarım uğruna bozma
- yalnız uygun existing componentleri reuse et
- reuse tasarımı zayıflatıyorsa yeni component oluştur
- gereksiz dependency ekleme
- responsive davranışı koru

> “Var olan componentleri mümkün olduğunca reuse et” mutlak kural değildir.

### `frontend-testing-debugging`
Frontend değişikliğinden sonra kullan.
Kontrol et: render, console, interactions, responsive, overflow, keyboard, touch targets, accessibility, animation regressions.

### `security-best-practices`
Auth, user data, API, Supabase, server action, route handler, form, secret veya third-party content'e dokunulduğunda kullan.
Sadece CSS için zorla kullanma.

### `coding-standards`
Kod/refactor sırasında uygula: readability, naming, small functions, KISS, DRY, YAGNI, minimal abstraction, project-pattern consistency.


### `backend-patterns`
Backend architecture ve server-side implementasyon işlerinde kullan. Özellikle API tasarımı, server action, route handler, service boundary, data access, error handling, validation, Supabase/Postgres entegrasyonu ve backend flow görevlerinde devreye al.
- mevcut proje architecture ve data contract'larını koru
- ad-hoc logic yerine net service/data boundary tercih et
- server-only sorumlulukları server tarafında tut
- gereksiz abstraction veya framework değişimi yapma
- auth, user data, secret veya trust boundary varsa `security-best-practices` ile birlikte kullan

### `tdd-workflow`
Yeni davranış, bug fix, regression veya refactor görevlerinde otomatik test değişikliği gerçekten koruyorsa kullan.
- önce beklenen davranışı ve failure mode'u netleştir
- pratik olduğunda önce en küçük ilgili testi ekle veya güncelle
- RED → GREEN → REFACTOR akışını izle
- iterasyon sırasında geniş alakasız test suite yerine targeted unit/integration testleri tercih et
- sırf TDD kullanılmış görünsün diye anlamsız test yazma
- implementasyon sonrası ilgili testleri çalıştır; görev dışı blocker'ları ayrı raporla

### `banner-design`
Hero gerçekten pedagojik hedefi destekliyorsa kullan.
Sırf skill var diye dev landing-page hero üretme.

### `slides`
Workbook görevi için slide artifact üretme.
Ancak storytelling, pacing, visual sequencing ve information staging ilkeleri işe yarıyorsa bunlardan yararlan.

---

## 7. 21st.dev MCP

21st.dev sadece “component gerektiğinde son çare” değildir.

Şu alanlarda aktif araştır:
- interaction pattern
- progressive disclosure
- chapter navigation
- text-focused interaction
- comparison
- tabs / segmented controls
- flashcards
- annotation
- progress
- reading experience
- learning workflow

Kurallar:
- kullanıcıdan component seçmesini isteme
- birden fazla alternatifi karşılaştır
- en uygun pattern'i seç
- körlemesine kopyalama
- KPSS-OS ve ders art direction'ına adapte et
- gereksiz dependency ekleme

---

## 8. MotionSites MCP

Çalışma sayfası ve learning-flow görevlerinde aktif değerlendir.

Araştır:
- scroll storytelling
- section transitions
- sticky scenes
- progressive reveal
- motion choreography
- scroll-linked atmosphere
- progress feedback
- visual focus guidance

Motion:
- dikkati yönlendirmeli
- sıradaki fikri görünür kılmalı
- kavramsal dönüşümü göstermeli
- ilerleme hissi vermeli
- sahneler arasında ritim kurmalı

Kaçın:
- scroll-jacking
- sürekli loop
- aşırı parallax
- her kartı oynatma
- okunurken gereksiz hareket eden metin
- uzun bekleten transition
- gösteriş amaçlı motion

---

## 9. Scroll ve motion standardı

Workbook sayfaları varsayılan olarak düz uzun belge gibi hissettirilmemelidir.

Content uygunsa değerlendir:
- chapter progression
- sticky storytelling
- active section navigation
- scroll progress
- contextual reveal
- controlled background/atmosphere transitions
- interactive diagrams
- text emphasis transitions
- active recall stages

Hepsini aynı anda kullanmak zorunda değilsin.
En güçlü deneyimi üreten en küçük kombinasyonu seç.

Uygun olduğunda hard-cut renk blokları yerine yumuşak atmosfer geçişleri kullan.

---

## 10. Metin yoğunluğu kuralı

Özellikle Türkçe, Tarih ve Vatandaşlıkta:

> Content uzun olabilir; ekran uzun görünmek zorunda değildir.

Kullan:
- progressive disclosure
- short visual chunks
- contextual focus
- highlight
- comparison
- staged reveal
- whitespace
- kontrollü line length
- section pacing

Bir viewport'a gereksiz şekilde 5–10 paragraf yığma.
Metin miktarını azaltmadan algılanan yükü azalt.

---

## 11. Generic AI UI anti-pattern listesi

Bunları varsayılan çözüm yapma:
- her şeyi rounded card içine koymak
- aynı card'ı onlarca kez tekrar etmek
- her yerde badge
- mor/mavi neon
- anlamsız gradient
- gereksiz glassmorphism
- dev SaaS hero
- generic 3-column feature grid
- gereksiz KPI cards
- rastgele background blobs/glows
- her section'da aynı two-column layout
- her content türünü accordion yapmak
- sadece Markdown'ı kutulara bölmek

Gerektiğinde kullanılabilir; ama varsayılan tasarım dili değildir.

---

## 12. Motion kontrollerini kullanıcıya gösterme

Kullanıcı açıkça istemedikçe workbook sayfasında:
- Sistem
- Hareketli
- Azaltılmış
- motion/debug toggle

gösterme.

Premium motion normal deneyimin parçası olabilir.
Accessibility için `prefers-reduced-motion` desteğini arka planda uygula.

---

## 13. Responsive

Desktop tasarımını mobilde küçültmek yeterli değildir.

Desktop:
- daha zengin composition
- sticky
- daha güçlü motion
- geniş visual staging

Tablet:
- yeniden akış
- kontrollü sticky/motion

Mobile:
- sade composition
- gerekirse sticky kaldır
- daha az motion
- tek net akış
- yeterli touch targets

---

## 14. Accessibility

Kontrol et:
- semantic structure
- heading hierarchy
- keyboard navigation
- focus-visible
- contrast
- ARIA yalnız gerektiğinde
- touch targets
- reduced motion
- animation olmadan da content erişilebilirliği

Animation-end event bir bilginin erişilebilir olması için zorunlu olmamalıdır.

---

## 15. Production entegrasyonu

Production görevinde:
- demo route oluşturma
- iframe kullanma
- ayrı app oluşturma
- design-lab'de bırakma
- gerçek `/notlar/...` akışına entegre et

Kapsam dışındaki ders veya ekranları değiştirme.

Başka agent aynı repo üzerinde çalışıyorsa:
- `git reset --hard` kullanma
- kapsam dışı dosyaları revert etme
- başka agent'ın uncommitted değişikliklerini silme
- gereksiz global refactor yapma

---

## 16. Browser visual QA standardı

Ciddi workbook redesign görevlerinde mümkünse gerçek browser kontrolü yap.

Yaklaşık:
- desktop: 1920×900
- tablet: 768×1024
- mobile: 390×844

Kontrol et:
- first viewport
- scroll progression
- active chapter
- motion
- content density
- text readability
- overflow
- interactions
- keyboard
- console
- reduced motion

Sonra en az bir görsel eleştiri turu yap.
“Teknik olarak çalışıyor” ile “tasarım olarak başarılı”yı karıştırma.

---

## 17. Validation

Göreve uygun ölçüde çalıştır:
- targeted lint
- typecheck
- related tests
- production build

Repo genelinde görev dışı eski hata varsa:
1. hatanın senin değişikliğinden gelmediğini doğrula
2. görev dışı dosyayı düzeltme
3. kendi dosyalarının targeted validation'ını tamamla
4. final raporda blocker'ı açıkça yaz

---

## 18. Final rapor

UI/UX production görevi tamamlandığında kısa ve somut rapor ver:
1. Değişen dosyalar
2. Art direction
3. Content → experience dönüşümü
4. Kullanılan skill'lerin somut etkileri
5. 21st.dev araştırması
6. MotionSites araştırması
7. Responsive sonucu
8. Accessibility sonucu
9. Browser visual QA sonucu
10. Lint/typecheck/test/build sonucu
11. Bilinen blocker veya sorun

Skill isimlerini yalnızca listelemek yeterli değildir.

---

## 19. Son karar filtresi

Bir workbook sayfasını tamamlamadan önce sor:
- Tasarım dersin doğasından mı çıktı?
- Başka dersin renk değiştirmiş hali mi?
- Öğrenci ilk 5 saniyede ne yapacağını anlıyor mu?
- Metin olduğundan daha ağır mı görünüyor?
- Motion gerçekten işe yarıyor mu?
- Content kaybı var mı?
- Generic AI component kokusu var mı?
- Tasarım 20 dakika kullanımda yorucu mu?
- Mobile gerçekten tasarlanmış mı?
- Production entegrasyonu temiz mi?

Bunlardan biri ciddi biçimde başarısızsa işi final sayma.

## Agent orchestration — "devam et" / "dur" / "durum"

Bu üç ifade, kullanıcının mesajı **yalnızca** bu ifadeden oluşuyorsa ve konuşmada yarım kalmış başka bir iş yoksa, `C:\Projects\.agent-wt\control` içindeki orchestrator komutlarıdır (ayrıntı: `docs/AGENT_ORCHESTRATION.md` §9a):

- **devam et** → `npm run agents:continue` (insan onaylı continuous session'ı aç/devam ettir; supervisor arka planda çalışır). Ardından `agents:status` çıktısını kısaca raporla.
- **dur** → `npm run agents:stop` (graceful stop; SAFE FOR HUMAN TAKEOVER raporunu ilet).
- **durum** → `npm run agents:status` (hiçbir şeyi durdurmaz).

Konuşmada senin yarım kalmış başka bir görevin varken gelen "devam et" o görevi sürdürmek anlamına gelebilir: emin değilsen tek soru sor. Bu komutlar asla push / merge / deploy yapmaz; `authorization.json` veya roadmap'i değiştirmez; continuous session'ı yalnızca kullanıcının bu açık komutu açar.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- One canonical repo: Claude Code, Codex and Antigravity all operate from this same checkout (`C:\Projects\KPSS-OS`) and read the one local graph at `graphify-out/graph.json`. No AI-specific worktrees. `graphify update .` runs here.
