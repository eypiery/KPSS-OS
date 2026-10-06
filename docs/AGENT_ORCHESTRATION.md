# Agent Orchestration — Claude · Codex · Gemini, tek kontrol merkezi

Bu doküman, KPSS-OS deposunun **uygulama kodundan ayrı** çalışan çok-ajanlı geliştirme katmanını anlatır. Mevcut Wave/roadmap markdown dosyaları **tek doğruluk kaynağıdır**; bu katman onları yeniden yazmaz, yalnızca okur, ayrıştırır ve gate'ler.

```
Wave/MD planları ─► Orchestrator ─► Planner ─► Task Queue ─► Implementer (Codex / Claude)
                                                                   │
                         PASS → yerel commit → sonraki görev ◄── Quality Gate ◄── Spec Guardian ◄── Reviewer ◄── Tester
                         FAIL → geri bildirimle yeniden dene (en fazla 3) → BLOCKED + rapor
```

## 1. Mimari

| Parça | Ne | Nerede |
|---|---|---|
| **Orchestrator** | Deterministik Node kodu (LLM değil): kuyruk, kilit, slot, gate, commit | `.agent-orchestration/scripts/` (host) |
| **Sandbox** | Ajanların ve gate'lerin çalıştığı **tek yer**: sıkılaştırılmış Linux container (`ao-agent`) | Docker Desktop, imaj `ao-agent:1` (`sandbox/Dockerfile`) |
| **Slot'lar** | Her görev, container içindeki `/slots` hacminde (named volume) kendi git **klonunda** çalışır | `/slots/slot-N` — host'tan görünmez |
| **Entegrasyon dalı** | Başarılı görevlerin **yerel** commit'leri; slot→host yalnızca doğrulanmış *bundle* ile geçer | `agents/integration` (asla push edilmez) |
| **Claude Manager** | Tek yönetici: işi parçalar, görevi hangi worker'ın yapacağını, model/reasoning derinliğini ve paralelliği seçer; **kod yazmaz** (salt-okunur) | `lib/manager.mjs`, `agents/lead-*.md` (config rol anahtarı `lead`) |
| **Budget/Limit Governor** | Deterministik bütçe/limit otoritesi: Manager'ın her kararını doğrular ve sınırlar; ölçülen çağrı defteri, worker sınırları, Claude koruması | `lib/governor.mjs`, `config › governor` |
| **Roller** | planner · implementer · tester · reviewer · spec-guardian (worker'lar) | `.agent-orchestration/agents/*.md` |
| **Provider'lar** | **Claude = Lead Engineer** (container CLI, `claude-sonnet-5-5`) · **Gemini 3.8 = ana yardımcı** (Antigravity `agy`, host; `gemini-3.8-flash-high` / `-medium`) · **Codex = sınırlı uzman** (container CLI, `gpt-6.1-sol`) | `config/orchestration.json › providers, roles, routing` |
| **Agent Canvas 1.24.0** | OpenHands kontrol merkezi/arayüz (127.0.0.1:8000, anahtarlı). Gece koşusunun **yürütme yolunda değildir** (bkz. karar kaydı) | `agents:canvas:*` |
| **Makine-düzeyi veri** | Canvas kurulumu, DPAPI ile şifreli anahtarlar, yedekler | `%USERPROFILE%\.agent-orchestration\` (repo dışı) |

Orchestration kodu `chore/agent-orchestration` dalındadır ve **`C:\Projects\.agent-wt\control`** worktree'sinde durur:

```powershell
cd C:\Projects\.agent-wt\control
npm run agents:status
```

### Karar kaydı (neden böyle)
- **Docker sandbox (kesin izolasyon).** Container'da host'a ait **hiçbir şey yoktur**: bind mount yok, `docker.sock` yok, salt-okunur kök dosya sistemi, tüm Linux capability'leri düşürülmüş, `no-new-privileges`, root olmayan kullanıcı, pid/bellek/cpu limiti. `.env*`, `~\.ssh`, tarayıcı/Windows credential store'ları, diğer projeler, geliştiricinin kendi git deposu — hiçbiri *adlandırılamaz* bile; "ACCESS DENIED" yerine "yok". Çalışma ortamı CI ile aynıdır (ubuntu, Node 22). `agents:sandbox:test` bunu gerçek probe'lar ve gerçek ajanlarla sınar.
- **Neden AppContainer / ayrı Windows kullanıcısı değil.** Admin'siz AppContainer'ı denedim: çekirdek seviyesinde izolasyon çalışıyor (gerçek `.env.local`, Chrome `Login Data`, Credential Vault, DPAPI hepsi `EPERM`), ama araçlarla **uyumsuz**: libuv AppContainer'da `\\?\pipe\uv\…` oluşturamayıp *sonsuz döngüye* giriyor (her Node alt süreci ve ACP adaptörleri takılır), Rust `canonicalize` (Codex) `ACCESS_DENIED` veriyor, Git-Bash (MSYS2) `\BaseNamedObjects` erişimi yüzünden çalışmıyor, `agy`'nin girişi Credential Manager'da. Ayrı Windows kullanıcısı ise admin ister. Docker bunların hiçbirine sahip değil ve zaten kurulu.
- **Git nesneleri yalnızca bundle ile geçer.** Host, ajan tarafından yazılabilir bir depoda asla git çalıştırmaz; slot'ta `.git/config`/hook sabotajı host'ta çalışamaz (ayrıca her rol/gate sonrasında slot'un `.git`'i yeniden yazılır).
- **Agent Canvas 1.24.0 gerçeği:** README "loopback-only" dese de 1.24.0'da ingress (8000) ve static server (3001) tüm arayüzleri dinliyor; `scripts/canvas/loopback-only.mjs` bunu 127.0.0.1'e zorlar ve her açılışta ağdan doğrulanır. Canvas artık kendi gizli konsolunda (`Start-Process`) çalışır; bir konsol Ctrl+C olayı onu düşüremez (bir kez gözlendi, `0xC000013A`). Sandbox'taki ajanlar host'taki Canvas API'sine anahtarları olmadığı için kullanamaz.
- **Gemini = Antigravity.** Gemini CLI bireysel hesaplar için kapatıldı (`IneligibleTierError`); Gemini rolü kurulu `agy` ile çalışır. `agy` girişini Windows Credential Manager'da tuttuğundan container'a alınamaz → yalnızca **salt-okunur** rollerde (reviewer, spec guardian, planner değil), **boş bir çalışma alanından**, headless plan modunda, diff prompt'a gömülü olarak çalışır; araç izinleri otomatik reddedilir (çalışma alanı dışı `read_file` denemesi gerçekten reddedildi). Bu koruma *uygulama seviyesindedir*, çekirdek seviyesinde değildir — bkz. §10.

## 2. Nasıl başlatılır

Bir kez (gerekirse):

```powershell
cd C:\Projects\.agent-wt\control
npm run agents:sandbox:build     # imajı kurar (≈2 dk)
npm run agents:sandbox:up        # sıkılaştırılmış container'ı başlatır + denetler
npm run agents:sandbox:login -- claude   # container içinde Claude girişi (interaktif terminal; tarayıcıda onay)
npm run agents:sandbox:login -- codex    # container içinde Codex girişi (cihaz kodu)
npm run agents:sandbox:test      # izolasyon testi (gerçek ajanlar dummy secret'ı okumaya çalışır)
npm run agents:preflight
npm run agents:waves
```

(İsteğe bağlı kontrol merkezi: `npm run agents:canvas:start`, anahtar için `agents:canvas:key`.)

Gerçek iş için **sıra**:

1. `config/authorization.json` içine yetkilendirdiğin dilimi ekle. Yetki yoksa **hiçbir şey planlanmaz/çalıştırılmaz**. Commit kanıtı olan bir dilim (ör. W4-G) **tekrar planlanamaz**.
2. `npm run agents:plan -- --wave N --slice X` → planner görevleri `queue/proposed/<planId>.md` olarak önerir.
3. Planı oku, uygunsa `npm run agents:approve -- <planId>`.
4. `npm run agents:start` → preflight → kuyruk → dağıtım (gece modu = aynı döngü + gece korumaları).
5. Sabah: `npm run agents:report` ve `npm run agents:status`.

Claude Manager + Budget/Limit Governor: `agents:budget` (pencere içindeki ölçülen çağrılar, seviye, Manager rezervi, worker sınırları), `agents:dispatch [-- <planId>]` (Manager'ın plan kararları ya da kuyruktaki her açık görev için şu an ne olurdu — model çağrısı yok), `agents:manager:dryrun` (gerçek sağlayıcı/kuyruk olmadan çevrimdışı uçtan uca simülasyon). Ayrıntı: §5b.

Diğer komutlar: `agents:tasks`, `agents:unblock -- <taskId>`, `agents:providers -- --test`, `agents:selftest`, `agents:rebase-base -- --to <commit>` (taban commit'i ilerletir; yalnızca kuyruk boşken), `agents:route` (yönlendirme politikası denetimi) ve `agents:route -- <taskId>` (o görev nasıl yönlendirilir: sınıf, risk tabanı, sağlayıcı sırası), `agents:usage` (sağlayıcı kullanımı + beklenen denge), `agents:approve -- <planId> --accept-lead-issues` (Lead'in REVISE/eksik incelemesini bilinçli kabul).

> **Taban commit:** ajanlar sabitlenmiş base commit'ten çalışır (`state/base.json`). Ana checkout'ta commit edilmemiş değişiklikler ajanlar tarafından görülmez; commit edildikten sonra `agents:rebase-base` ile taban ilerletilir.

## 3. Nasıl durdurulur

```powershell
npm run agents:stop          # zarif: yeni görev almaz, uçuştakileri güvenli noktaya getirir
npm run agents:stop -- --now # anında: ajanlar iptal edilir, görevler kuyruğa döner
npm run agents:canvas:stop   # Canvas'ı kapatır (portlar boşalır)
```

Durdurulan görev `ready`'ye döner ve **deneme hakkı iade edilir**; geçmiş `queue/tasks/*.json` + `state/events.jsonl` içinde kalır. Süreç çökerse bir sonraki `start` yetim görevleri kurtarır.

## 4. Agent Canvas

- Adres: **http://127.0.0.1:8000/** (yalnızca bu makine). API anahtarı rastgele üretilir, Windows DPAPI ile şifreli (`%USERPROFILE%\.agent-orchestration\secrets\*.dpapi`), repoya/loga girmez.
- Telemetri kapalı (`DO_NOT_TRACK`, `VITE_DO_NOT_TRACK`, `AGENT_CANVAS_DISABLE_TELEMETRY`). OpenHands Cloud/ücretli özellik kullanılmaz.
- Güvenlik doğrulaması: `npm run agents:canvas:verify` — (1) hiçbir stack portu loopback dışında dinlemez, (2) makinenin tüm LAN/sanal IPv4 adreslerinden 8000/18000 erişilemez.
- ACP komutları `npx`'e değil **sabitlenmiş yerel kuruluma** işaret eder (Windows'ta Python `npx.cmd`'yi başlatamaz; ayrıca çalışma anında ağdan paket çekilmez). Sürümler: `claude-agent-acp 0.85.1`, `codex-acp 1.10.0`.
- Codex modeli `gpt-5.6-sol`: `config.toml`'daki `gpt-6-sol` bu ACP istemcisiyle ChatGPT hesabında reddedilir (doğrulandı); `config/orchestration.json › providers.codex.acp.model` ile değiştirilebilir.

## 5. Roller, Claude Manager (eski adıyla Lead Engineer) ve model yönlendirici

> Aşağıdaki tablolarda "Lead Engineer" geçen her yer artık **Claude Manager**'dır (config rol anahtarı `lead` uyumluluk için korunur). Manager'ın yeni yetkileri ve Budget/Limit Governor için bkz. §5b.

| Rol | Sorumluluk | Yetki | Provider sırası |
|---|---|---|---|
| **Orchestrator** | Tek otorite: kuyruk, git, worktree, kapsam muhafızı, quality gate, retry/BLOCKED, commit/integration | deterministik kod | — |
| **Lead Engineer** | Planı teknik olarak doğrular, **her görevi sınıflandırır**, hatalarda triage yapar, gerektiğinde görevi **devralır**; mimari/auth/RLS/DB/eşzamanlılık işini kendisi yapar | salt-okunur (devralınca implementer) | claude |
| **Planner** | Yetkili wave/dilimi görevlere böler (dosya haritası + wave metni ile; araçsız çalışabilir) | salt-okunur | gemini → claude |
| **Implementer** | Görev başına minimum değişiklik | yazma (yalnızca `allowedFiles`) | **sınıfa göre** (aşağıda) |
| **Tester** | Bağımsız doğrulama; yalnızca test dosyası | yazma (yalnızca test) | implementer'dan farklı (aşağıda) |
| **Reviewer** | Doğruluk, güvenlik, regresyon, mimari | salt-okunur | gemini → claude → (codex son çare) |
| **Spec Guardian** | "MD'de istenen mi?" — sapma varsa REJECT | salt-okunur | gemini → claude → (codex son çare) |

### Görev sınıfları ve yönlendirme (`config › routing`)

| Sınıf | Ne | Kim yazar |
|---|---|---|
| `LOW` | rutin: metin, basit bileşen/CRUD, küçük yardımcı, dokümantasyon | **Gemini** (`gemini-3.8-flash-medium`) → claude |
| `MEDIUM` | tek modül içinde olağan özellik, net spec | **Gemini** (`gemini-3.8-flash-high`) → claude |
| `HIGH` | mimari, zor bug, eşzamanlılık/idempotency, çapraz-modül refactor | **Claude** (başka yedek yok: Claude'u bekler) |
| `CRITICAL` | auth, RLS, yetki sınırı, secret, DB mimarisi, migration, tenant izolasyonu | **Claude** (başka yedek yok) |
| `CODEX_SPECIALIST` | ≤ 3 dosyalık dar, mekanik iş: lint/type fix, rename, çok dar bugfix, kısa test | **Codex** → gemini → claude |

Codex normal LOW/MEDIUM implementasyonunda yedek değildir; genel implementer listesi de Gemini → Claude'dur. Sınıf listesindeki sağlayıcıların tümü kapalıysa görev başka bir sağlayıcıya düşürülmez. Codex yalnız `CODEX_SPECIALIST` implementasyonunda seçilir; bağımsız tester/reviewer/spec guardian kuralları değişmez. Yaklaşık %66 Claude kullanım tahmini şimdilik kabul edilir; optimizasyon gerçek unattended run verisine dayanacaktır.

**Kim sınıflandırır:** Lead Engineer plan incelemesinde her göreve sınıf atar. Üstüne **deterministik bir risk tabanı** vardır (`routing.risk`): auth/security/migration/`.sql` yolları → en az CRITICAL; RLS/yetkilendirme ifadeleri → CRITICAL; eşzamanlılık/mimari/sözleşme/çapraz-modül/`sensitive` → en az HIGH. Etkin sınıf = **max(taban, Lead önerisi)**: bir model sınıfı tabanın altına **indiremez**. `CODEX_SPECIALIST` geniş kapsam veya riskli alan için reddedilir; lint/type-fix veya yalnızca-test görevleri Lead olmadan da Codex'e gider. Sınıflandırılmamış görev varsayılanı `MEDIUM` (Gemini) — Codex yalnız `CODEX_SPECIALIST` sınıfında ilk sıradadır.

### Eskalasyon (mekanik; toplam deneme sınırı = 3, değişmez)

| Durum | Sonraki adım |
|---|---|
| Gemini 1. hata | bulgularla yine Gemini (Lead çağrılmaz) |
| Gemini 2. hata | **Lead triage** → Claude devralır |
| Codex 1. hata | bir kontrollü yeniden deneme |
| Codex 2. hata | **Lead triage** → Claude devralır |
| Claude hatası | bağımsız tester/reviewer/guardian bulguları + **Lead triage** → Claude **yeni yaklaşım** |
| Lead `BLOCK` der | görev insan için BLOCKED (bir modelin görevi götürebileceği tek "güvenli" yön) |
| rate-limit / auth / ulaşılamaz | deneme **yakılmaz**; sıradaki sağlayıcı; HIGH/CRITICAL Claude'u bekler (session / weekly / N-hour limit, `RESOURCE_EXHAUSTED` ifadeleri dahil) |
| orchestrator hatası, tester/reviewer/guardian karar üretemedi, entegrasyon çakışması | deneme harcanır ama **implementer hatası sayılmaz** (`infra-error`): Gemini/Codex → Claude eskalasyonunu tetiklemez, Lead triage çağrılmaz |
| sınıfın/eskalasyonun gerektirdiği sağlayıcı config'de yok (ör. Claude kapalı) | görev **BLOCKED** (`no-eligible-provider`); HIGH/CRITICAL veya devralma asla daha zayıf modele düşmez |

Lead **asla**: sınıfı tabanın altına indiremez, `allowedFiles`/kriter/gate/deneme sınırını değiştiremez, plan onaylayamaz, hiçbir görevi `done` yapamaz, tester/reviewer/guardian'ı atlatamaz. Lead yalnızca **plan başına bir kez** ve **eskalasyon noktalarında** çağrılır (Claude kotası korunur); ulaşılamazsa mekanik kurallar tek başına işler.

### Tester / Reviewer / Guardian bağımsızlığı

| Implementer | Tester (sırayla) |
|---|---|
| Gemini | Claude → Codex |
| Claude | Gemini → Codex |
| Codex | Claude → Gemini |

Reviewer ve Spec Guardian'ın birincil sağlayıcısı Gemini'dir; **implementer ile aynı sağlayıcı, başka sağlıklı sağlayıcı varken kullanılamaz** (Gemini yazdıysa Claude, sonra Codex). Başka sağlayıcı yoksa çalışma sürer ama rapor ve commit mesajında **DEGRADED** yazılır — sessiz self-review yoktur.

### Gemini "yama modu" (neden ve nasıl)

`agy` host'ta çalışır (girişi Windows Credential Manager'da) ve sandbox slot'una **dokunamaz**. Bu yüzden Gemini bir *aracı olmayan metin motoru* gibi kullanılır: istemde görev + kriterler + ilgili spec dilimi + **yalnızca düzenleyebileceği dosyaların içeriği** vardır; cevabı bir `AO_PATCH` bloğudur (`FILE` + SEARCH/REPLACE, `NEWFILE`, `DELETE`). Orchestrator yamayı **mekanik** uygular: her yol göreli ve `allowedFiles` içinde olmalı (`..`, mutlak yol, `.git`, `.env`, rol dışı yollar reddedilir), her SEARCH metni dosyada **tam bir kez** geçmeli, yama **ya hep ya hiç**tir. Geçersiz yama aynı sağlayıcıdan 3 kereye kadar düzeltilmesi istenir; sonuçta kullanılabilir yama yoksa bu **Gemini'nin başarısız denemesi** sayılır (sessizce başka sağlayıcıya aktarılmaz). Sonrasında kapsam muhafızı + gate'ler + tester/reviewer/guardian araçlı sağlayıcılardaki gibi işler. Dosyalar bağlama sığmıyorsa görev araçlı bir sağlayıcıya yönlendirilir.

### Bağlam bütçesi

Hiçbir modele tüm repo veya tüm roadmap gönderilmez (`config › limits`): görev + kabul kriterleri + wave metninin **ilgili dilimi** (slice kimliği, kaynak referansı, anahtar sözcük puanı; alakasız blok bütçeyi doldurmaz) + düzenlenecek dosyalar + diff + önceki bulgular. Spec Guardian en geniş spec dilimini, Reviewer en dar dilimi alır.

### Yetki (sandbox içinde geniş, mekanik yasaklar sabit)

Sandbox içinde ajanlar dosya yazabilir, terminal kullanabilir, bağımlılıkları kurabilir (`node_modules`), test/build çalıştırabilir, slot'ta yerel git commit yapabilir (orchestrator yine de tek yetkili commit'i diff'ten üretir; ajan commit'leri tek commit'e sıkıştırılır). **Her koşulda** yasak (otomatik onay kapsamına girmez): production deploy, `main`/`master`'a veya herhangi bir remote'a push (slot'ta remote yoktur), force push, production DB'ye yıkıcı işlem, secret değiştirme/sızdırma, sandbox dışı host erişimi, Wave/spec/quality-gate atlatma. Bağımlılık manifesti (`package.json`, lock) yalnızca yetkilendirme kaydında `allowDependencyChanges` varsa ve plan bunları adıyla listeliyorsa değiştirilebilir.

### Kullanım dengesi

`npm run agents:usage` ölçülen sağlayıcı çağrılarını (`provider.call` olayları) ve model-tabanlı tahmini gösterir. **Doğal gerilim:** katı bağımsızlık kuralı nedeniyle Gemini'nin yazdığı her görevin tester/reviewer/guardian'ı Claude'a düşer; LOW/MEDIUM iş arttıkça Claude'un *kontrol* yükü artar. Dengeyi değiştirmek isterseniz tek satırlık kolu: `routing.byImplementer.reviewer.gemini` / `specGuardian.gemini` / `tester.gemini` listesine `"codex"` eklemek (Codex kotasını kullanır).

## 5b. Claude Manager + Budget/Limit Governor

**Tek bir Claude Manager** tüm işi yönetir ve **kod yazmaz**: her çağrısı salt-okunurdur (`roles.lead.mode = "read"`); planlama slot'unda bir değişiklik yaparsa git ile tespit edilir, geri alınır ve `readonly.violation` olarak kaydedilir. Kodu **worker'lar** yazar: Claude, Gemini ve Codex. Bir Claude worker'ı ayrı bir implementer çağrısıdır, asla Manager değildir. **Deterministik orchestrator tek otorite olarak kalır**; Manager karar verir, **Budget/Limit Governor** (`lib/governor.mjs`) her kararı mekanik olarak doğrular ve sınırlar — bir modelin söylediği hiçbir şey bir limiti yükseltemez.

### Manager ne karar verir (plan başına TEK Claude çağrısı)

| Karar | Ne | Governor'ın sınırı |
|---|---|---|
| **Parçalama** (`splits`) | Planner'ın bir görevini 2–4 parçaya böler (ör. riskli auth dosyası Claude'a, docs kısmı Gemini'ye) | Parça yalnız ebeveynin `allowedFiles` **alt kümesini** ve kabul kriterlerinin **birebir kopyalarını** alabilir; parçalar tüm kriterleri kapsamalı; döngü yok; yetkili `maxTasks` aşılamaz. Parça başlığı ebeveyn başlığını taşır → risk tabanı düşmez |
| **Sınıf** | LOW…CRITICAL, CODEX_SPECIALIST | Deterministik risk tabanının altına inemez (değişmedi) |
| **Worker** (`worker`) | Görevi hangi sağlayıcı yazar | Yalnız sınıfın allowlist'i içinden (ör. MEDIUM için Codex reddedilir, CRITICAL için Gemini reddedilir) |
| **Derinlik** (`depth`) | `light` / `standard` / `deep` = model + reasoning effort | Sınıfa göre kırpılır: deep yalnız HIGH/CRITICAL; HIGH/CRITICAL asla light |
| **Paralellik** (`parallel`, plan düzeyi `workers`) | `parallel:false` = tek başına çalışır; ör. `{gemini: 2}` | İnsan sınırlarının üstüne çıkamaz |
| **Triage** | Eskalasyon noktalarında RETRY_SAME / TAKEOVER / BLOCK + sonraki denemenin derinliği | Deneme limiti, kapılar, kapsam değişmez |

Manager yoksa/ulaşılamazsa görevler deterministik varsayılanlarla (`dispatch = null`) çalışır. Kararlar ve Governor'ın kabul/kırpma/ret listesi `queue/proposed/<planId>.json › manager.governor` ve plan `.md` dosyasında görünür (`agents:dispatch -- <planId>`).

### Derinlik → model / reasoning

| depth | Gemini (agy) | Claude CLI | Codex CLI |
|---|---|---|---|
| light | `gemini-3.8-flash-medium` | `--effort low` | `-c model_reasoning_effort="low"` |
| standard | `gemini-3.8-flash-high` | (bayrak yok = CLI varsayılanı; eski davranış) | (override yok) |
| deep | `gemini-3.8-flash-high` (daha derin pin yok) | `--effort high` | `-c model_reasoning_effort="high"` |

Sınıf varsayılanı: LOW → light, diğerleri → standard. LOW işinin doğrulayıcıları light çalışır. **Effort bayrakları yalnız preflight kurulu CLI'ın `--help` çıktısında gördüyse geçirilir** (`state/provider-caps.json`); aksi hâlde hiçbir bayrak eklenmez (eski davranış), böylece desteklemeyen bir CLI deneme yakmaz.

### Bütçe — iç muhafazakâr limit, abonelik kotası DEĞİL

> **Önemli:** `governor.budget` sayıları (ör. Claude 60 çağrı / 5 sa, rezerv 8) **gerçek abonelik kotası değildir** ve onu tahmin etmez. Gerçek kota gözlemlenemez. Bunlar insanın belirlediği, bilinçli olarak düşük tutulan **iç muhafazakâr limitlerdir**. Gerçek bir kota/rate-limit yine sağlayıcı hatası olarak gelir ve bu limitlerden bağımsız olarak outage (cooldown) olarak işlenir. `agents:budget`, `agents:status` ve preflight bunları "internal limit" diye gösterir; `--json` çıktısında `limitKind: "internal-conservative"` alanı vardır.

`state/budget/calls.jsonl`: sağlayıcıya **ulaşan** her çağrı (ok / agent error / timeout). Rate-limit / auth / outage yanıtları iş yapmadığı için sayılmaz. Sayım token değil çağrıdır (`config › governor.budget`, 5 saatlik kayan pencere).

| Seviye | Ne zaman | Sonuç |
|---|---|---|
| OK | < `conserveAtPercent` | normal |
| CONSERVE | Claude ≥ %60 (60 çağrıda 36) | Claude LOW/MEDIUM/specialist işe **verilmez/düşülmez**; Gemini'nin işini önce **Codex** doğrular; Claude derinliği en fazla standard |
| MANAGER_ONLY | ≥ cap − rezerv (52/60) | Worker çağrıları durur; **8 çağrılık rezerv yalnız Claude Manager içindir** (karar verebilsin diye) |
| EXHAUSTED | ≥ cap | Kimse çağıramaz; pencere boşalınca devam |

Bütçe beklemesi **outage semantiğindedir**: deneme yakılmaz, execution kaydedilmez, daha zayıf modele düşülmez; runner işi supervisor'a geri verir ve supervisor ne zaman yer açılacağını bilerek bekler (COOLDOWN).

### Claude koruması (her zaman)

- **Claude worker sınırı 1**, Gemini 2, Codex 1 (`governor.workers`; toplam = `concurrency.implementers`). Dolu bir sınır **o worker'ı bekler** — işi başka sağlayıcıya, özellikle Claude'a taşımaz.
- **Kısa cooldown Claude'a taşınmaz:** LOW/MEDIUM/specialist iş, gitmesi gereken ucuz worker yalnız **en az `claudeFallbackAfterMinutes` (10 dk)** kullanılamıyorsa Claude worker'ına geçer (gerçek kesinti, ör. kota saatler sonra sıfırlanıyor). Birkaç dakikalık rate-limit cooldown'u **beklenir** (deneme yakılmaz). `0` = eski davranış (hemen Claude).
  > **Davranış değişikliği:** önceden "Gemini 429 → aynı denemede Claude" idi. Şimdi kısa cooldown'da Gemini beklenir; iki mevcut routing self-test'inin kurulumu buna göre "uzun kesinti" olarak güncellendi.
- Takeover, eskalasyon ve HIGH/CRITICAL iş Claude'u bekler; asla daha zayıf modele düşmez (değişmedi).

### Worker'lar: paralellik, ayrı bağlam, ayrı worktree

- Bir görev = bir worker = bir slot (`/slots/slot-N`, ayrı git klonu). Worker kimlikleri `gemini#1`, `gemini#2`, `claude#1` … (runner.json, olaylar, defter, execution kayıtları).
- **Paralellik yalnız bağımsız işte:** dosya kümeleri çakışmayan ve bağımlılık ilişkisi olmayan görevler; `parallel:false` görev tek başına çalışır. Kabul, **slot hazırlanmadan ve ajan açılmadan önce** yapılır (`admitTask`): çakışma, sınır, cooldown veya bütçe varsa görev bekler — boşuna ajan/slot açılmaz.
- **Ayrı bağlam:** her çağrı yeni bir süreçtir (`--no-session-persistence`, yeni `codex exec`, yeni agy çalıştırması); her prompt yalnız kendi görevini taşır. Her Gemini worker'ı/rolü kendi **boş** çalışma alanını alır (`empty-ws/<worker>-<rol>`, her çağrıdan önce silinir).

### Yapılandırılmış handoff

Her biten deneme (done / failed / blocked) kısa bir kayıt bırakır: `reports/<görev>/attempt-<n>/handoff.json` (`schemas/handoff.schema.json`) ve `state/events.jsonl › handoff.created`. İçerik: kim çalıştı (worker, derinlik, model), değişen dosyalar, kapıların ve bağımsız tester'ın sonucu, commit, reviewer riskleri / beklentileri, başarısızlık satırı, açılan sonraki görev ve **sonraki worker** (`next: retry | escalate | takeover | human`). Model metni tek satıra kırpılır; prompt/transcript/patch kopyalanmaz. Sonraki deneme ham log yerine bu handoff'u alır. Alan adları Agent Office'in kanonik handoff okumasıyla aynıdır.

### Doğrulama

`agents:selftest` artık dördüncü bir izole senaryo kümesi çalıştırır: **CLAUDE MANAGER + BUDGET/LIMIT GOVERNOR** (`scripts/selftest-manager.mjs`, üretim routing/rol/governor politikası + mock sağlayıcılar). `agents:manager:dryrun` aynı kuralları gerçekçi bir dilim üzerinde uçtan uca gösterir (gerçek sağlayıcı çağrısı 0, gerçek kuyruk dokunulmaz).

## 6. Wave sistemi (source of truth)

- Kaynak: `docs/architecture/MIGRATION_ROADMAP.md` (+ `PLATFORM_ARCHITECTURE.md`, `DEFERRED_EXTERNAL_GATES.md`). **Sabitlenmiş base commit'ten** okunur; çalışma ağacından değil.
- Adaptör (`lib/waves.mjs`) roadmap'in *kendi* başlıklarından 14 wave'i, §M7 mermaid grafiğinden bağımlılıkları, git commit konularından (`W4-F` gibi) ilerleme kanıtını çıkarır. Hiçbir MD yeniden biçimlendirilmez.
- Kurallar: wave sırası atlanamaz; aktif wave dışında plan yapılamaz; MD'de olmayan büyük özellik eklenemez; acceptance kriteri başarısızsa görev `done` olamaz; ajanlar roadmap/yönetişim dosyalarını **değiştiremez** (mekanik yasak); plan onayından sonra roadmap hash'i değişirse koşu durur.
- Wave "kapandı" ilanını **insan** verir: çıkış kapıları harici sertifikasyon içerir (`DEV_READY` ≠ `EXTERNAL_CERTIFIED`). Orchestrator yalnızca "tüm görevler done + wave gate'leri yeşil → insan kapanışına hazır" der. Sürekli modda (§9a) bir sonraki wave'in **yerel** geliştirmesine geçiş, roadmap §M8.1'in izin verdiği tek şeydir: `DEV_READY(N)` (wave gate'leri entegrasyon ucunda yeşil + Lead onayı) → `LOCAL_IMPLEMENTATION(N+1)`. `EXTERNAL_CERTIFIED` ve her türlü production cutover insanda kalır.

## 7. Quality gate'ler

`config/quality-gates.json` — **hepsi gerçek** `package.json`/`scripts/`/`ci.yml` komutlarıdır (preflight bunu doğrular).

| Seviye | Ne zaman | Komutlar |
|---|---|---|
| **task** | her görev | `eslint` (değişen dosyalar) · `tsc --noEmit` · `vitest --changed` · `test:boundaries` · `contracts:check` · `spring:check` (yalnızca ilgili dosyalar değiştiyse) |
| **wave** | wave'in tüm görevleri bitince | `npm test` · typecheck · lint · boundaries · journeys · security-gate · contracts/curriculum check · `spring:check` · `next build` |
| **final** | insana teslimden önce (elle) | `playwright test` · `spring:test` (Docker/Testcontainers) |
| **external** | **asla otomatik değil** | DB-bağlı entegrasyon (gerçek Supabase TEST), hosted CI, staging/production kanıtı → kriteri gerektiriyorsa görev **BLOCKED** |

Mekanik muhafızlar (ajan yargısından **önce**): kapsam (`allowedFiles`), yasak yollar (`.env*`, workflow'lar, `AGENTS.md`/`CLAUDE.md`, roadmap, `package*.json`, `pom.xml`), eklemeli-yalnız migration/conformance, test silme/`.skip`/assertion azaltma, secret-benzeri içerik (anında BLOCKED), boyut sınırları.

## 8. Yeniden deneme / BLOCKED

Deneme 1: nedeni analiz et, düzelt. Deneme 2: *farklı yaklaşım* (geri bildirim bunu söyler). Deneme 3: son kontrollü deneme — **hangi sağlayıcının deneyeceğini §5'teki eskalasyon belirler** (Gemini/Codex iki kez başarısız olursa Claude). Sonra `blocked` + `reports/<görev>/BLOCKER.md` (hata, denenenler, ilgili dosyalar, önerilen insan kararı). Üretim kimlik bilgisi, harici sertifikasyon, planın listelemediği bağımlılık-manifest değişikliği, mimari/ürün kararı gerektiren iş **hemen** BLOCKED. Sağlayıcı kesintisi (rate-limit/oturum/ulaşılamaz) deneme hakkını **yakmaz**.

## 9. Gece modu

Aynı `agents:start` döngüsü; ek korumalar (`config › night`): azami süre (9 sa), art arda 3 BLOCKED'da dur, sağlayıcıların tümü kapalıysa güvenle dur, her başarılı görev için atomik yerel commit. **Push yok, main'e merge yok, deploy yok, production migration yok** — bunlar için kod yolu yoktur.

## 9a. Sürekli otonom mod — "devam et" / "dur" / "durum"

| Kullanıcı | Komut | Ne olur |
|---|---|---|
| **devam et** | `npm run agents:continue` | İnsan onaylı bir *continuous session* açılır (veya devam ettirilir) ve supervisor arka planda başlar. Önce kuyruktaki iş biter; sonra sıradaki dilim bulunur, yetkilendirilir, planlanır, çalıştırılır; dilim bitince bir sonrakine geçilir. |
| **dur** | `npm run agents:stop` | Graceful stop: yeni görev alınmaz, uçuştaki atomik adım güvenli noktaya gelir, lease'ler bırakılır, session `PAUSED` olur, kuyruk korunur; sonunda **SAFE FOR HUMAN TAKEOVER** raporu. Tekrar "devam et" kaldığı yerden sürdürür (yapılmış iş tekrar üretilmez). |
| **durum** | `npm run agents:status` | Hiçbir şeyi durdurmadan `AUTOPILOT STATUS` raporu (session, wave/slice/görev, sağlayıcı çağrıları, retry/eskalasyon, cooldown, son commit, blocker, sıradaki eylem, çalışma ağacı güvenliği). |

`npm run agents:continue -- --dry-run` hiçbir şeyi yetkilendirmeden/başlatmadan sıradaki dilimi (öneri + Lead kararı) raporlar. `--foreground` supervisor'ı aynı terminalde çalıştırır.

**Yetki modeli.** `config/authorization.json › continuous` insanın *standing policy*'sidir (açık/kapalı, oturum başına ≤ dilim, dilim başına ≤ görev, wave geçişi). Kendi başına hiçbir şey yetkilendirmez. Session'ı **yalnızca** sahibin komutu (`agents:continue`) açar; supervisor süreci (`AO_SUPERVISOR=1`) ve ajan süreçleri (`AO_AGENT_PROCESS=1`, hem host'taki agy hem container ortamı) bunu yapamaz. Her otomatik dilim yetkisi `state/continuous/authorizations.json`'a `parentContinuousSessionId`, `derivedBy` (öneren + Lead), Lead kararı, roadmap alıntıları, kaynak dokümanlar, kapsam, kabul kriterleri ve zaman damgasıyla yazılır; yalnızca ebeveyn insan oturumu *RUNNING* iken geçerlidir. İnsan oturum defteri: `state/continuous/sessions.jsonl`; iterasyon geçmişi: `history.jsonl`. **Acil fren:** `authorization.json › continuous.enabled=false` çalışan supervisor tarafından da her güvenli noktada diskten yeniden okunur → kuyruktaki atomik iş biter, yeni dilim keşfedilmez/yetkilendirilmez, session `PAUSED`.

**Döngü** (`lib/supervisor.mjs`): kuyruk → (BLOCKED görev = dur) → dilim bitti → entegrasyon ucunda yeniden analiz (roadmap hash değiştiyse tam yeniden analiz) → **keşif** (`lib/discovery.mjs`: planner rolü — önce Gemini — coverage listesi + ilk bağımlılık-güvenli eksik parça) → **mekanik kontrol** (dilim kimliği commit kanıtından *hesaplanır*; wave = aktif wave; her roadmap alıntısı wave bölümünde birebir bulunmalı; kaynak dokümanlar mevcut; boyut politika içinde; production/credential/sertifikasyon isteği = HARD BLOCK) → **Lead Engineer (Claude)** `ACCEPT | REVISE | BLOCK` (bağımsızlık: `continuous.independentProposer=true` iken öneren ve planner Lead'in sağlayıcısı olamaz — Gemini yoksa back-off, yapılandırılmamışsa `BLOCKED no-independent-proposer`; Claude kendi önerisini/planını asla onaylamaz) (REVISE sınırlı: `continuous.maxSliceRevisions`) → türetilmiş yetki → mevcut `planWave` (Gemini planner + Lead plan incelemesi + lint) → `approvePlan` (asla `--accept-lead-issues` yok; sınırlı `maxPlanAttempts`) → mevcut runner (gate'ler, retry, bağımsızlık, commit — değişmedi) → tekrar.

**Wave geçişi.** Öneren `WAVE_COMPLETE` der → coverage'ın tamamı COMPLETE olmalı (mekanik) → `state/wave-N-gate.json` entegrasyon ucunda `ok` olmalı → Lead `ACCEPT` → yalnızca **roadmap'teki kanonik sonraki wave** (§M7 önkoşulları sağlanmış) — atlama ve uydurma wave imkânsız; politika ve oturum başına geçiş bütçesi geçerli.

**Yalnızca bu durumlarda durur (HARD BLOCKER → session `BLOCKED`):** belirsiz spec (Lead onaylı), production credential/DB/deploy ihtiyacı, insan yapacak harici sertifikasyon, kontrollü retry sonrası BLOCKED görev, güvenli bağımlılık sırası yok, roadmap–kod çelişkisi, güvenlik ihlali, deterministik koruma reddi (preflight, plan lint, sınırlı revizyon sonu; Lead'in plan incelemesini kesinti dışı bir nedenle yapamaması da sınırlı plan denemesi harcar), runner'ın ilerletemediği açık görevler (`queue-stuck`, ör. var olmayan bağımlılık — anında yeniden başlatma döngüsü yok). Sağlayıcı rate-limit/oturum/erişilemezlik **blocker değildir**: deneme hakkı yakılmaz, sanal-zamanlı back-off (≥ 60 s, `outageBackoffMinutes`), `maxOutageHours` sonra `PAUSED`. Oturum bütçesi dolunca da `PAUSED` ("devam et" yeni oturum açar).

**Çökme/yeniden başlatma.** Supervisor lease'i (`locks/supervisor.lock`) ve session heartbeat'i kalıcıdır; süresi geçmiş lease devralınır, runner yetim görevleri kurtarır, yetkisi verilmiş ama planlanmamış dilim yeniden önerilmez (planlanır), commit kanıtı olan dilim planlanamaz, onaylı plan iki kez içe alınamaz.

**Entegrasyon dalı.** Sürekli modda tamamlanan dilimler `agents/integration` üzerinde birikir (yerel, push yok). Keşif ve planlama kanıt olarak entegrasyon ucunu kullanır (`planWave({ ref })`); preautopilot "integration = base + yalnızca DONE görevlerin orchestrator commit'leri" kuralını doğrular.

## 10. Güvenlik sınırları (dürüst liste)

**Kanıtlananlar** (`agents:sandbox:test`): ajanlar ve gate'ler yalnızca container içinde çalışır; container'da host dosyası yoktur (gerçek `.env.local` ve bir dummy secret 14 farklı yol yazımıyla aranır, bulunamaz; dummy token container'ın hiçbir yerinde yoktur); kök dosya sistemi salt-okunur, capability yok, `docker.sock` yok; `agents:start` `requireSandbox` ile sandbox'sız çalışmayı reddeder; `git push`/`reset --hard`/deploy kod yolu yoktur; salt-okunur rollerin hiçbir şey değiştirmediği git ile kanıtlanır; Canvas yalnızca 127.0.0.1 ve anahtarlı; alt süreçler allowlist'li ortam alır.

**Kalan riskler:**
1. **Gemini (agy) çekirdek seviyesinde izole değildir ve host'ta çalışır.** Slot'a hiç dokunmaz (boş çalışma alanı, headless plan modu; işi yama metni olarak döndürür ve yamayı orchestrator doğrulayıp uygular); ama agy'nin kendi araç-izin motoru host'ta çalışan bir süreçtir — izolasyonu uygulama düzeyindedir. Dummy-secret testi sızıntı göstermedi. Gerekirse `roles.*.providers`'dan Gemini'yi çıkarabilirsiniz.
2. **Container'dan host loopback'ine erişim.** `host.docker.internal` ağ geçidi üzerinden host'ta 0.0.0.0/loopback'te dinleyen servisler (ör. yerel test Postgres'leri 5432…) erişilebilir olabilir. Canvas API'si anahtarsız kullanılamaz. Yerel dev DB'leri yalnızca test verisi içerir; yine de üretim kimlik bilgisi bu makinede dev servisinde tutulmamalıdır.
3. **Slot'lar aynı container'ı paylaşır.** Eşzamanlı iki implementer birbirinin çalışma alanını görebilir (aynı güven alanı, sır yok). Slot başına ayrı uid ile sertleştirilebilir.
4. **Sağlayıcı oturumları container'dadır.** Claude/Codex abonelik token'ları `ao-home` hacmindedir; ajan kendi sağlayıcısının token'ını okuyabilir (kaçınılmaz). Host'taki oturumlarınızdan ayrı, bağımsız girişlerdir.
5. **Spring Testcontainers (`spring:test`)** container'da `docker.sock` olmadığı için sandbox'ta çalışmaz: EXTERNAL_GATE olarak raporlanır (host'ta elle).

## 11. Sorun giderme

| Belirti | Çözüm |
|---|---|
| `agents:start` preflight'ta durdu | `npm run agents:preflight` çıktısındaki ✗ satırı |
| Canvas açılmıyor | `%USERPROFILE%\.agent-orchestration\run\canvas.log`; ilk açılış birkaç dakika sürer; port 8000/18000/18001/3001 başka süreçte mi? |
| `canvas-localhost-only` FAIL | `npm run agents:canvas:stop`, sonra yeniden başlat; düzelmezse `agents:canvas:verify` çıktısını incele |
| Codex "model not supported" | `providers.codex.acp.model` değerini `agents:providers` ile listelenen çalışan bir modele çevir |
| Gemini `IneligibleTierError` | Normal: Gemini CLI kapandı; Gemini rolü `agy` kullanır. `agy` login için: `agy` komutunu interaktif çalıştır |
| Provider "cooling down" | `state/provider-health.json` (kendiliğinden biter) — rate limit/oturum |
| Görev başlamıyor, "waits (…)" | `npm run agents:dispatch` — Governor'ın bekleme nedeni (çakışma, worker sınırı, cooldown, bütçe); `npm run agents:budget` — pencere ve seviyeler |
| Görev BLOCKED | `reports/<id>/BLOCKER.md` → karar ver → `npm run agents:unblock -- <id>` |
| Slot bozuldu | `docker exec ao-agent rm -rf /slots/slot-N` (bir sonraki görevde yeniden klonlanır) |
| Container yok / sağlıksız | `npm run agents:sandbox:up`; sertleştirme denetimi `agents:sandbox:status` |
| Claude/Codex "not logged in" | `npm run agents:sandbox:login -- claude` / `-- codex` (container içinde ayrı giriş) |
| `spring-check` `jansi … noexec` | `/tmp` tmpfs'i `exec` ile oluşturulmuş olmalı: `agents:sandbox:down` + `up` |

## 12. Nasıl tamamen kaldırılır

```powershell
cd C:\Projects\.agent-wt\control
npm run agents:sandbox:down                  # container'ı kaldırır
docker volume rm ao-slots ao-home            # slot'lar ve sandbox içindeki girişler
docker image rm ao-agent:1
npm run agents:uninstall -- --yes            # Canvas durur; %USERPROFILE%\.agent-orchestration silinir (Canvas, anahtarlar, yedekler)
cd C:\Projects\KPSS-OS
git worktree remove C:\Projects\.agent-wt\control
git branch -D chore/agent-orchestration agents/integration      # isteğe bağlı
git update-ref -d refs/backups/pre-agent-orchestration-<zaman>   # güvenlik snapshot'ları (isteğe bağlı)
```

Mevcut Claude/Codex/Gemini ayarların (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.codex/`, `.gemini/`, `.agents/`, MCP'ler, skill'ler) hiçbir adımda değiştirilmedi veya silinmedi.
