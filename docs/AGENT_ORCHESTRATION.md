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
| **Agent Canvas 1.24.0** (OpenHands, MIT) | Tarayıcı kontrol merkezi + Agent Server (agent-server 1.49.6). Claude ve Codex konuşmaları burada görünür. | `http://127.0.0.1:8000/` — yalnızca loopback |
| **Orchestrator** | Deterministik Node kodu (LLM değil): kuyruk, kilit, worktree, gate, commit | `.agent-orchestration/scripts/` |
| **Roller** | planner · implementer · tester · reviewer · spec-guardian (LLM rolleri) | `.agent-orchestration/agents/*.md` |
| **Provider'lar** | Claude Code (ACP, abonelik girişi) · Codex (ACP, abonelik girişi) · Gemini (Antigravity `agy` CLI) | `config/orchestration.json › providers` |
| **Worktree slot'ları** | Her görev kendi izole git worktree'sinde çalışır | `C:\Projects\.agent-wt\kpss\slot-N` (depo ağacının dışında, kısa yol) |
| **Entegrasyon dalı** | Başarılı görevlerin **yerel** commit'leri | `agents/integration` (hiçbir zaman push edilmez) |
| **Makine-düzeyi veri** | Canvas kurulumu, sağlayıcı adaptörleri, DPAPI ile şifreli anahtarlar | `%USERPROFILE%\.agent-orchestration\` (repo dışı) |

Orchestration kodu `chore/agent-orchestration` dalındadır ve **`C:\Projects\.agent-wt\control`** worktree'sinde durur. Komutlar oradan çalıştırılır:

```powershell
cd C:\Projects\.agent-wt\control
npm run agents:status
```

(İstersen bu dalı kendi çalışma dalına merge edebilirsin; kod kendi bulunduğu checkout'a göre çalışır ve hedef depoyu `git common dir`'den bulur.)

### Neden böyle (kısa karar kaydı)
- **Docker sandbox seçilmedi:** Agent Canvas'ın Docker yolu yalnızca `/projects` bağlar, host login'lerini göremez; Windows `node_modules` ikili dosyaları Linux'ta çalışmaz; çoklu-sandbox (Option 3) yerel Windows'ta desteklenmiyor (WSL2'de kullanıcı dağıtımı yok). Önceliğin (1) güvenlik (2) mevcut abonelik girişleri olduğundan **host üzerinde, yalnızca loopback, anahtarlı** hibrit mimari kullanıldı: izolasyon *görev başına git worktree* + *temizlenmiş ortam* + *mekanik kapsam muhafızı* ile sağlanır.
- **Agent Canvas 1.24.0 gerçeği:** README "loopback-only" dese de 1.24.0'da ingress (8000) ve static server (3001) host belirtmeden `listen` ediyor (tüm arayüzler). `scripts/canvas/loopback-only.mjs` (NODE_OPTIONS `--import`) bunu 127.0.0.1'e zorlar; her açılışta ve `agents:preflight`'ta ağdan doğrulanır.
- **Gemini = Antigravity:** Google, Gemini CLI'ı bireysel hesaplar için kapattı (`IneligibleTierError … migrate to the Antigravity suite`). Bu yüzden Canvas'ın yerleşik `gemini-cli` ACP sağlayıcısı kullanılamaz; Gemini modelleri kurulu **`agy`** CLI'ı ile (headless, stream-json) çağrılır. Bu çağrılar Canvas arayüzünde görünmez ama aynı kuyruk/gate/rapor hattından geçer.

## 2. Nasıl başlatılır

```powershell
cd C:\Projects\.agent-wt\control

npm run agents:canvas:start      # bir kez (127.0.0.1:8000; ilk açılışta Python bileşenleri iner)
npm run agents:canvas:key        # API anahtarını panoya kopyalar (ekrana yazmaz) → tarayıcıda yapıştır
npm run agents:preflight         # her ön koşulu kontrol eder
npm run agents:waves             # roadmap'ten çıkarılan wave grafiği + ilerleme kanıtı
```

Gerçek iş için **sıra**:

1. `config/authorization.json` içine yetkilendirdiğin dilimi ekle (ör. `{ "wave": 4, "slice": "W4-G", … }`). Yetki yoksa **hiçbir şey planlanmaz/çalıştırılmaz** — projenin dilim-bazlı yetkilendirme yönetişimine uygun olarak.
2. `npm run agents:plan -- --wave 4 --slice W4-G` → planner (salt-okunur) görevleri `queue/proposed/<planId>.md` olarak önerir.
3. Planı oku, uygunsa `npm run agents:approve -- <planId>` (görevler kuyruğa girer; roadmap sha256'sı her göreve damgalanır).
4. `npm run agents:start` → preflight → kuyruk → dağıtım. (Gece modu = aynı döngü + gece korumaları.)
5. Sabah: `npm run agents:report` ve `npm run agents:status`.

Diğer komutlar: `agents:tasks`, `agents:unblock -- <taskId>` (insan kararı sonrası), `agents:providers -- --test`, `agents:selftest`.

> **Uyarı:** Ana checkout'ta commit edilmemiş değişiklikler (ör. W4-G çalışması) ajanlar tarafından **görülmez** — ajanlar sabitlenmiş base commit'ten çalışır. Aynı işi tekrar ürettirmemek için gerçek koşudan önce o çalışmayı commit etmeyi/kaydetmeyi sen karar ver.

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

Garanti edilenler: Canvas yalnızca 127.0.0.1 ve anahtarlı; tünel/port-forward/firewall kuralı yok; alt süreçler **allowlist'li ortam** alır (SUPABASE_*/DATABASE_URL*/token/`CLAUDE_CODE_*` sızmaz); ajanlar geliştirici checkout'unda değil izole worktree'de çalışır (gitignore'lu `.env*` dosyaları worktree'de bulunmaz); `git push`/`reset --hard`/deploy kod yolu yok; salt-okunur rollerin hiçbir şey değiştirmediği git ile kanıtlanır ve değiştirirse geri alınır.

**Kalan risk (yerel Windows'ta OS sandbox yok):** ajanlar sizin kullanıcı yetkinizle çalışır; mutlak yolla `C:\Projects\KPSS-OS\.env.local` gibi dosyaları *okuyabilirler*. Önlemler: scope guard secret-benzeri içeriği commit'e sokmaz, prompt'lar `.env` okumayı yasaklar. Önerilen sertleştirme: gece koşusunu ayrı bir standart Windows kullanıcısıyla çalıştırmak ve makinede üretim anahtarı tutmamak. Bu bilinçli olarak otomatikleştirilmedi (yönetici izni/geri dönüşü zor).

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
| Slot bozuldu | `npm run agents:uninstall` slot'ları siler; branch'ler kalır |
| Uzun yol hataları | Slot kökü kısa tutuldu (`C:\Projects\.agent-wt\kpss`); `LongPathsEnabled=0` |

## 12. Nasıl tamamen kaldırılır

```powershell
cd C:\Projects\.agent-wt\control
npm run agents:uninstall -- --yes      # Canvas durur, slot'lar silinir, %USERPROFILE%\.agent-orchestration silinir (Canvas, adaptörler, anahtarlar)
cd C:\Projects\KPSS-OS
git worktree remove C:\Projects\.agent-wt\control
git branch -D chore/agent-orchestration agents/integration   # ve agents/task/* dalları (isteğe bağlı)
git update-ref -d refs/backups/pre-agent-orchestration-<zaman>  # güvenlik snapshot'ı (isteğe bağlı)
```

Mevcut Claude/Codex/Gemini ayarların (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.codex/`, `.gemini/`, `.agents/`, MCP'ler, skill'ler) hiçbir adımda değiştirilmedi veya silinmedi.
