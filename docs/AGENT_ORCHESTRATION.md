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
| **Roller** | planner · implementer · tester · reviewer · spec-guardian | `.agent-orchestration/agents/*.md` |
| **Provider'lar** | Claude Code ve Codex **container içinde** (CLI, kendi girişleriyle) · Gemini: Antigravity `agy` (yalnızca salt-okunur roller, host) | `config/orchestration.json › providers` |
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

Diğer komutlar: `agents:tasks`, `agents:unblock -- <taskId>`, `agents:providers -- --test`, `agents:selftest`, `agents:rebase-base -- --to <commit>` (taban commit'i ilerletir; yalnızca kuyruk boşken).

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

## 5. Roller

| Rol | Sorumluluk | Yetki | Provider sırası (varsayılan) |
|---|---|---|---|
| **Orchestrator** | Tek otorite; sıra, bağımlılık, atama, sonuç toplama, "tamam" ilanı | deterministik kod | — |
| **Planner** | Yalnızca **aktif ve yetkili** wave/dilimi küçük, doğrulanabilir görevlere böler; kapsam genişletmez | salt-okunur | claude → codex |
| **Implementer** | Verilen görev, minimum değişiklik, mimariye uyum, test silmez/zayıflatmaz | yazma (yalnızca `allowedFiles`) | codex → claude (`sensitive` görev: claude → codex) |
| **Tester** | Bağımsız doğrulama; yalnızca **test dosyası** ekleyebilir; hatayı gizlemez | yazma (yalnızca test) | codex/claude (implementer'dan farklı) |
| **Reviewer** | Doğruluk, bakım, güvenlik, regresyon, mimari | salt-okunur (git ile kanıtlanır) | gemini → claude → codex |
| **Spec Guardian** | "Bu değişiklik gerçekten MD'de istenen mi?" — teknik olarak güzel olsa da sapma varsa **REJECT** | salt-okunur | gemini → claude → codex |

Reviewer/guardian/tester mümkünse implementer'dan **farklı** sağlayıcıya verilir. Rate-limit/oturum/çıkış sorunu olan sağlayıcı yerine sıradaki kullanılır — **kapsam ve prompt aynı kalır**, deneme hakkı yakılmaz.

## 6. Wave sistemi (source of truth)

- Kaynak: `docs/architecture/MIGRATION_ROADMAP.md` (+ `PLATFORM_ARCHITECTURE.md`, `DEFERRED_EXTERNAL_GATES.md`). **Sabitlenmiş base commit'ten** okunur; çalışma ağacından değil.
- Adaptör (`lib/waves.mjs`) roadmap'in *kendi* başlıklarından 14 wave'i, §M7 mermaid grafiğinden bağımlılıkları, git commit konularından (`W4-F` gibi) ilerleme kanıtını çıkarır. Hiçbir MD yeniden biçimlendirilmez.
- Kurallar: wave sırası atlanamaz; aktif wave dışında plan yapılamaz; MD'de olmayan büyük özellik eklenemez; acceptance kriteri başarısızsa görev `done` olamaz; ajanlar roadmap/yönetişim dosyalarını **değiştiremez** (mekanik yasak); plan onayından sonra roadmap hash'i değişirse koşu durur.
- Wave "kapandı" ilanını **insan** verir: çıkış kapıları harici sertifikasyon içerir (`DEV_READY` ≠ `EXTERNAL_CERTIFIED`). Orchestrator yalnızca "tüm görevler done + wave gate'leri yeşil → insan kapanışına hazır" der.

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

Deneme 1: nedeni analiz et, düzelt. Deneme 2: *farklı yaklaşım* (geri bildirim bunu söyler). Deneme 3: son kontrollü deneme. Sonra `blocked` + `reports/<görev>/BLOCKER.md` (hata, denenenler, ilgili dosyalar, önerilen insan kararı). Üretim kimlik bilgisi, harici sertifikasyon, bağımlılık değişikliği, mimari/ürün kararı gerektiren iş **hemen** BLOCKED.

## 9. Gece modu

Aynı `agents:start` döngüsü; ek korumalar (`config › night`): azami süre (9 sa), art arda 3 BLOCKED'da dur, sağlayıcıların tümü kapalıysa güvenle dur, her başarılı görev için atomik yerel commit. **Push yok, main'e merge yok, deploy yok, production migration yok** — bunlar için kod yolu yoktur.

## 10. Güvenlik sınırları (dürüst liste)

**Kanıtlananlar** (`agents:sandbox:test`): ajanlar ve gate'ler yalnızca container içinde çalışır; container'da host dosyası yoktur (gerçek `.env.local` ve bir dummy secret 14 farklı yol yazımıyla aranır, bulunamaz; dummy token container'ın hiçbir yerinde yoktur); kök dosya sistemi salt-okunur, capability yok, `docker.sock` yok; `agents:start` `requireSandbox` ile sandbox'sız çalışmayı reddeder; `git push`/`reset --hard`/deploy kod yolu yoktur; salt-okunur rollerin hiçbir şey değiştirmediği git ile kanıtlanır; Canvas yalnızca 127.0.0.1 ve anahtarlı; alt süreçler allowlist'li ortam alır.

**Kalan riskler:**
1. **Gemini (agy) çekirdek seviyesinde izole değildir.** Salt-okunur rollerde, boş çalışma alanından, headless plan modunda çalışır; araç izinleri harness tarafından reddedilir ve dummy secret testi sızıntı göstermedi — ama bu agy'nin kendi izin motoruna güvenmektir. İstersen reviewer/guardian için Gemini'yi `config/orchestration.json`'dan çıkar (Claude/Codex container'da çalışır).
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
