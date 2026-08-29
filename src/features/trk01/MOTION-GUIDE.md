# TRK-01 Motion Sistemi — Teknik Handoff

Bu belge **motion altyapısını** anlatır. Tasarım (renk, tipografi, yerleşim,
kompozisyon) bu sistemin kapsamı dışındadır ve sana aittir. Aşağıdaki
sözleşmeye uyduğun sürece yeni Türkçe sahneleri tasarlayabilir, mevcut
sahneleri değiştirebilirsin; motion kendiliğinden çalışır.

---

## 1. Amaç

Sayfa **normal bir web sayfası gibi** kayar. İçerik viewport'a girdiğinde
kendi giriş animasyonunu başlatır ve **scroll'dan bağımsız** olarak kendi
süresinde tamamlar.

Kısacası:

```
scroll → öğe viewport'a girer → timeline tetiklenir → kendi kendine biter
```

Kullanıcı fare tekerini bıraksa bile başlamış animasyon yarıda kalmaz.

---

## 2. Native scroll nasıl korunuyor

Sistemde **hiçbir yerde** şunlar yoktur ve eklenmemelidir:

- `scroll` / `wheel` / `touchmove` olay dinleyicisi
- `requestAnimationFrame` döngüsü
- `position: sticky` ile sahne pinleme
- 200vh / 300vh yapay scrub yükseklikleri
- scroll konumundan türetilen animasyon karesi (scrub)
- smooth-scroll motoru (Lenis vb.) veya GSAP ScrollTrigger scrub

Tetikleyici olarak yalnızca **IntersectionObserver** kullanılır; o da sadece
"başla" der, animasyonun kendisi **CSS transition**'dır.

> Not: bu dosya yazılmadan önce TRK-01 tam bir scrub sistemiydi (~1125vh
> sticky sahne, her scroll karesinde 4 sahnenin inline style'ı yeniden
> yazılıyordu). Oraya geri dönme.

---

## 3. Reveal nasıl tetikleniyor

İki seviye vardır.

### Sahne seviyesi — `<TrkScene>`

```tsx
<TrkScene name="meaning" character="forensic" className="trk01-scene trk01-scene-meaning">
  …
</TrkScene>
```

Sahne kökünde şu attribute'lar oluşur:

| attribute | değer |
|---|---|
| `data-trk-scene` | sahne adı |
| `data-trk-character` | motion karakteri |
| `data-trk-state` | `idle` → `run` → (veya doğrudan `done`) |

### Öğe seviyesi — `<TrkRevealItem>`

Uzun listelerde (ör. 11 workbook kartı) her öğe **kendi** görünürlüğünde
gelsin diye kullanılır. Kendi isim alanı vardır (`data-trk-item-*`), çünkü
sahne kuralı `[data-trk-state="run"] [data-trk-motion]` herhangi bir atayı
eşler — iç içe sahne kurulamaz.

---

## 4. Play-once nasıl çalışıyor

`useSceneMotion` durumu `idle → run` yaptıktan sonra observer'ı kapatır.
`run` kalıcıdır; geri scroll edip tekrar gelindiğinde **yeniden oynamaz**,
sahne son karesinde durur.

**Hızlı scroll koruması:** bir sahne hiç görünmeden viewport'un 400 px'den
fazla üstünde kaldıysa durum `run` yerine `done` olur. `done` = animasyonsuz
son kare. Böylece kullanıcı hızlıca aşağı inip geri geldiğinde birikmiş
animasyonlar topluca patlamaz; bilgi de kaybolmaz.

---

## 5. Yeni bir elemanı animasyona ekleme

Bir `TrkScene` içindeki herhangi bir öğeye iki attribute ver:

```tsx
<h2 data-trk-motion="lift" style={step(1)}>Başlık</h2>
```

- `data-trk-motion` → hangi primitive (aşağıdaki tablo)
- `style={step(n)}` → kaçıncı kademe (`--trk-step`); gecikme
  `n × --trk-stagger` olur

`step` yardımcısı `trk01-experience.tsx` içinde tanımlıdır:

```ts
const step = (value: number) => ({ "--trk-step": value } as CSSProperties);
```

Başka hiçbir şey gerekmez — JS yazmana gerek yok.

---

## 6. Yeni bir sahne oluşturma

```tsx
<TrkScene name="ornek" character="forensic" className="trk01-scene trk01-scene-ornek">
  <div className="trk01-sticky">
    <div className="trk01-ornek-stage">
      <span className="trk01-scene-label" data-trk-motion="rise" style={step(0)}>01.4 / BAŞLIK</span>
      <h2 data-trk-motion="lift" style={step(1)}>…</h2>
      <p data-trk-motion="rise" style={step(2)}>…</p>
    </div>
  </div>
</TrkScene>
```

`.trk01-sticky` adı tarihsel; artık **pin yapmaz**, sadece ortalayan bir
kapsayıcıdır. Sahne yüksekliği içeriğine göre belirlenir.

---

## 7. Mevcut motion primitive'leri

| `data-trk-motion` | ne yapar | animasyonlanan |
|---|---|---|
| `rise` | aşağıdan 18px yükselir + belirir | `opacity`, `transform` |
| `lift` | aşağıdan 30px yükselir — büyük başlık | `opacity`, `transform` |
| `from-left` | soldan 42px içeri girer | `opacity`, `transform` |
| `from-right` | sağdan 42px içeri girer | `opacity`, `transform` |
| `word` | okuma yönünde (soldan sağa) açılır | `clip-path`, `transform` |
| `underline` | soldan sağa çizilir | `transform: scaleX` |
| `highlight` | soldan sağa süpürür | `transform: scaleX` |
| `draw` | SVG yolu bir uçtan diğerine çizilir | `stroke-dashoffset` |
| `node` | 0.72 → 1 ölçekle belirir (ağ düğümü) | `opacity`, `transform` |
| `label` | küçük yükselişle belirir | `opacity`, `transform` |
| `mask-up` | aşağıdan maskeli yükseliş — büyük tek-fikir başlıkları | `clip-path`, `transform` |
| `veil` | katman opaklığı (sahne arka planı) | `opacity` |

Öğe seviyesi için tek primitive vardır: `data-trk-item-motion` (rise
davranışı).

### `draw` kullanırken

SVG yoluna **`pathLength={1}`** vermeyi unutma:

```tsx
<path data-trk-motion="draw" style={step(4)} pathLength={1} d="M80 40 V 142 H 246" />
```

`pathLength=1` sayesinde `getTotalLength()` çağrılmaz — o çağrı zorunlu layout
tetikler ve scroll sırasında pahalıdır.

### `underline` / `highlight` kullanırken

Öğe kendi başına bir çizgi/şerit olmalı (`transform-origin: left` sistem
tarafından verilir). Metnin kendisine uygulama; metnin altına/arkasına
konumlanmış bir `<span>` veya `::after` kullan.

---

## 8. Timing ve easing tokenları

Tek kaynak: `src/features/trk01/_lib/motion-tokens.ts`.

```
TRK_EASE = cubic-bezier(0.16, 1, 0.3, 1)
```

Bounce ve elastic **yok**. Oyuncak his istemiyoruz.

| karakter | süre | kademe | nerede |
|---|---|---|---|
| `reading` | 760ms | 110ms | hero, kapanış, özet |
| `forensic` | 620ms | 95ms | delil sıralayan ızgaralar (karıştırılan bilgiler, anlam ilişkileri) |
| `structural` | 700ms | 80ms | simetrik karşılaştırma (deyim/atasözü, workbook) |
| `constellation` | 820ms | 105ms | (rezerve) ağ kurulumu — düğüm → bağlantı → etiket |
| `beat` | 520ms | 65ms | tek-fikir sahneleri — art arda çok sayıda kısa sahnede bekletmemek için hızlı |

Sahne karakteri süre + kademeyi belirler; aynı primitive'ler farklı ritimle
farklı his verir. **Yeni sahne için önce mevcut bir karakteri dene**, gerçekten
gerekiyorsa `TRK_SCENE_TIMING`'e yeni bir kayıt ekle.

Mobilde (`max-width: 760px`) tek değişkenle mesafe ×0.6 ve kademe 60ms olur.

---

## 9. Hareket tercihi — kullanıcıya gösterilmez

TRK-01'de bir "Hareket" toggle'ı **yok** (v2'de kasıtlı olarak kaldırıldı —
öğrenciye motion sistemi ayarı göstermiyoruz). Motion varsayılan olarak açık;
tek fallback işletim sisteminin `prefers-reduced-motion` tercihidir ve
sessizce çalışır.

Mekanizma `use-scene-motion.ts` içindeki `useSystemReducedMotion()`:
`window.matchMedia("(prefers-reduced-motion: reduce)")` okunur, sahne durumu
buna göre doğrudan `"done"`e zorlanır (bkz. §4). Kök öğede artık `data-motion`
attribute'u YOK; `[data-motion="full"]`/`[data-motion="reduced"]` gibi
override katmanları da kaldırıldı — bunlara ihtiyaç duyan bir kullanıcı
kontrolü kalmadı.

**Azaltılmış modda hiçbir öğe `opacity: 0`'da takılı kalmamalı.** Yeni bir
primitive eklerken bu, `useSceneMotion`'ın `state`i doğrudan `"done"`e
zorlamasıyla otomatik sağlanır — ayrıca bir CSS bloğu yazmana gerek yok,
yalnızca `[data-trk-state="idle"] [data-trk-motion="..."]` başlangıç
karesini doğru tanımlaman yeterli (§5).

---

## 10. Performans kuralları

- Yalnızca `opacity`, `transform`, `clip-path`, SVG `stroke-dashoffset`
  animasyonla.
- `width`, `height`, `top`, `left`, `margin`, `padding` **asla** animasyonlama —
  hepsi layout tetikler.
- `will-change`'i kalıcı basma. Kısa ömürlü bir geçiş için katman ayırmak
  boşuna bellek tüketir.
- Sahne başına **bir** IntersectionObserver. Öğe seviyesini yalnızca uzun
  listelerde kullan.
- Tam ekran `backdrop-filter` / büyük `blur` ekleme; scroll sırasında her
  karede yeniden hesaplanır.
- Arka plan rengi geçişi gerekiyorsa `color-mix`'i her karede yeniden
  hesaplatma; bir katman koyup `opacity` geçir (01.2'deki
  `.trk01-scene-phrase::before` bunun örneğidir).

---

## 11. Yapılmaması gerekenler

1. Scroll konumunu animasyon karesine bağlama (scrub).
2. `position: sticky` + uzun `min-height` ile sahne pinleme.
   **Dar istisna:** hero'daki "GÖZ sabit kalsın" anchor'ı `position: sticky`
   kullanır (bkz. §13) — ama bu STICKY, SCRUB DEĞİL. Yükseklik sınırlı ve
   sabittir (320dvh, scroll'a göre büyümez), animasyon karesi scroll
   pozisyonundan TÜRETİLMEZ — yalnızca 3 ayrı IntersectionObserver
   tetikleyicisi hangi bağlam panelinin `data-active` olduğuna karar verir.
   Bu deseni yeni bir "sahne pinleme" gerekçesiyle çoğaltma; yalnızca
   "sabit anchor + değişen bağlam" ihtiyacı gerçekten varsa kullan.
3. `wheel` olayını yakalayıp sayfayı kendi kodunla kaydırma.
4. Her scroll olayında `setState` çağırma.
5. Sahne bileşenlerinin içine ayrı ayrı `useEffect` + inline style yazma —
   motion markup'a kilitlenir, genişletilemez hâle gelir.
6. Animasyonu tasarımın **anlamına** bağlama: bir bilgi yalnızca animasyon
   oynadığında görünüyorsa, Azaltılmış modda o bilgi kaybolur.

---

## 12. Yeni bir Türkçe tasarımı yaparken

1. Tasarımını normal belge akışında kur. Sahne yüksekliği içeriğe göre olsun.
2. Sahneyi `<TrkScene>` ile sar, uygun `character`'ı seç.
3. Öğelere `data-trk-motion` + `style={step(n)}` ver. Hiyerarşiye uy:

   - **PRIMARY** (`lift`, `word`, `draw`) → ana kelime, ana cümle, büyük
     başlık, semantik ilişki
   - **SECONDARY** (`rise`, `underline`, `node`) → kanıt, annotation, ilişki
     etiketi
   - **TERTIARY** (`label`) → meta, numara, yardımcı açıklama

4. Bir sahnede toplam kademe **~350–600 ms**'yi geçmesin; kullanıcıyı bekletme.
   Kademe sayısı artıyorsa öğeleri aynı `step` değerinde grupla.
5. Her şeyi oynatma. Bir sahnede 6–8 hareketli öğe üst sınır olarak iyi bir
   ölçüdür.
6. Bitince Azaltılmış modda sayfayı bir kez gez: hiçbir şey kaybolmamalı.

---

## 13. Sürekli gözlemci deseni (rail etiketi + hero anchor)

`useSceneMotion` **tek seferlik** bir gözlemcidir (`idle→run`, sonra kapanır).
Sayfada bundan FARKLI, **sürekli çalışan** iki gözlemci daha var —
`trk01-experience.tsx` içindeki `useActiveIntersection`:

1. **Bölüm etiketi** (`.trk01-section-label`) — 8 ana bölümün kökünü izler,
   hangisi viewport merkezine yakınsa onun adını basar. Dot-rail'in yerini
   aldı.
2. **Hero bağlam anchor'ı** — hero runway'indeki 3 görünmez tetikleyiciyi
   izler, hangisi merkezdeyse GÖZ'ün yanındaki bağlam paneli ona crossfade
   eder (`data-active` + `opacity`/`transform`, CSS transition — yine yalnızca
   `opacity`/`transform`, yine scroll'dan animasyon karesi türetilmez).

Bu iki gözlemci **geri scroll'da da güncellenir** (tek seferlik değildir) —
bu bilinçli bir farktır: rail/anchor bir "durum göstergesi", `TrkScene` ise
bir "giriş animasyonu". Yeni bir sürekli gözlemci eklerken aynı deseni
(`rootMargin: "-45% 0px -45% 0px", threshold: 0`) kullan; sahne başına birden
fazla `IntersectionObserver` kurmaktan kaçınmak için mevcut `useActiveIntersection`'ı
genişlet, yeni bir hook yazma.

## Dosya haritası

```
src/features/trk01/
├── MOTION-GUIDE.md              ← bu dosya
├── _lib/
│   ├── motion-tokens.ts         ← süre / kademe / easing / eşik değerleri
│   └── use-scene-motion.ts      ← IntersectionObserver + play-once + skip + sistem reduced-motion
└── _components/
    ├── trk-scene.tsx            ← sahne sarmalayıcı
    └── trk-reveal-item.tsx      ← liste öğesi sarmalayıcı
```

CSS motion katmanı `src/app/globals.css` içinde, mevcut `.trk01-*` tasarım
kurallarının hemen ardındadır ("TRK-01 MOTION KATMANI" başlığı).

> COG-01'de aynı prensiplerin bir başka uygulaması vardır
> (`src/features/cog01/`). İki feature **bilerek** birbirinden bağımsızdır;
> oradan import etme. Üçüncü bir ders bu desene ihtiyaç duyduğunda ortak bir
> `src/lib/motion` primitive'ine çıkarmak doğru olur.
