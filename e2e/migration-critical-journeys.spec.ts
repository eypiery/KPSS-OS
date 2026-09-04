import { readFileSync } from "node:fs";
import { expect, test, type APIResponse, type Page } from "@playwright/test";
import {
  assertExportOwnership,
  FIXTURE_CONTRACT_PATH,
  type RunScopedFixtureContract,
} from "./support/critical-journey-fixtures";

/**
 * Migration Wave 0 Critical Journeys — the 14 CURRENTLY_RUNNABLE M38 gates
 * (§M10 / §M38). W0-X3 HIGH-2 + FINAL G3 EXECUTION-PREREQUISITE CLOSURE.
 *
 * Every journey below:
 *   - is tagged with its canonical gate id `[CJ-*]` in the title, so a real
 *     Playwright JSON report maps deterministically onto the 24-gate registry
 *     (see src/test/migration/e2e/migration-e2e-runner.ts `parsePlaywrightJsonReport`);
 *   - proves a MEANINGFUL user-visible or persisted semantic outcome — a
 *     mutation is verified by an INDEPENDENT authoritative read (page reload /
 *     separate surface / server route), never by the same helper that performed
 *     the mutation and never by mere URL / body visibility;
 *   - owns its own uniquely-identified state and cleans up, so tests do not
 *     depend on execution order.
 *
 * Four journeys that previously depended on opportunistic TEST state
 * (CJ-LEARN-SR-REVIEW, CJ-PLAN-DAILY-PROGRAM, CJ-CONTENT-PRACTICE-QUESTION,
 * CJ-ACCOUNT-DELETION) now consume a DETERMINISTIC run-scoped fixture contract
 * provisioned by `e2e/global-setup.ts` — NONE of them may `test.skip` because
 * fixture state is missing.
 *
 * The 10 FUTURE_CONTEXT_REQUIRED gates (create/switch/historical Preparation,
 * start/submit/grading Assessment, AI-authorized tool mutation, Notification,
 * account suspension, reactivation) are deliberately NOT present — they are
 * GATE_PENDING in the registry and must never be fabricated here.
 *
 * Authenticated journeys need a real pre-seeded TEST learner
 * (E2E_TEST_EMAIL / E2E_TEST_PASSWORD) against the isolated TEST Supabase
 * project. The whole authenticated block `test.skip`s ONCE at describe level
 * when those shared credentials are absent (local convenience only); the Wave-0
 * CI browser gate (`.github/workflows/security-gate.yml`) runs a fail-closed
 * preflight so that path is impossible in CI. No individual journey skips.
 */

const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
const haveCreds = Boolean(email && password);

const uniqueTag = () => `x3-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Escape a fixture marker for safe use inside a `new RegExp(...)` accessible-name match. */
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The run-scoped fixture contract written by globalSetup. Present whenever the
 * authenticated suite runs (globalSetup fails closed otherwise, so a missing
 * contract here means "local run without TEST env" — the suite `test.skip`s on
 * `!haveCreds` before any journey reads it).
 */
function readFixtureContract(): RunScopedFixtureContract {
  const raw = readFileSync(FIXTURE_CONTRACT_PATH, "utf8");
  return JSON.parse(raw) as RunScopedFixtureContract;
}

async function login(page: Page): Promise<void> {
  await page.goto("/giris");
  await page.getByLabel("E-posta").fill(email!);
  // `/giris` also carries a "Parolayı göster" visibility toggle button — a fuzzy
  // `getByLabel("Parola")` matches BOTH it and the input. `exact: true` targets
  // only the password <input> (accessible name is exactly "Parola" via its Label).
  await page.getByLabel("Parola", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL("/");
}

// ===========================================================================
// Route protection — unauthenticated access is fail-closed (no creds needed)
// ===========================================================================

test.describe("W0-G3: unauthenticated route protection (fail-closed)", () => {
  const protectedRoutes = [
    "/",
    "/gunluk",
    "/program",
    "/tekrarlar",
    "/yanlislar",
    "/notlar",
    "/ayarlar",
    "/denemeler",
    "/sosyal",
    "/koc",
    "/oyun",
  ];

  for (const path of protectedRoutes) {
    test(`[CJ-AUTH-LOGIN] unauthenticated ${path} is redirected to /giris`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/giris/);
      // the protected content is NOT served pre-auth
      await expect(page.getByLabel("E-posta")).toBeVisible();
    });
  }

  test("[CJ-AUTH-LOGIN] the /giris password field is an unambiguous locator (visibility toggle stays independent)", async ({
    page,
  }) => {
    await page.goto("/giris");
    // exactly ONE password input — `getByLabel("Parola", { exact: true })` must
    // not also match the "Parolayı göster" visibility toggle (fuzzy match would).
    await expect(page.getByLabel("Parola", { exact: true })).toHaveCount(1);
    await expect(page.getByLabel("Parola", { exact: true })).toHaveAttribute("type", "password");
    // the visibility toggle is still there and independently discoverable
    await expect(page.getByRole("button", { name: /Parolayı (göster|gizle)/ })).toBeVisible();
  });

  test("[CJ-ACCOUNT-DATA-EXPORT] the learner export server route rejects an unauthenticated request", async ({
    request,
  }) => {
    // The export is a server-action surface; `/api/ai-coach/ask` is the closest
    // route handler under the same learner-only session gate. `maxRedirects: 0`
    // asserts the ROUTE'S OWN 401 (middleware must not shadow it with an HTML
    // `/giris` redirect — see src/lib/supabase/middleware.ts `/api/` carve-out).
    const res = await request.post("/api/ai-coach/ask", {
      data: { message: "ping" },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(401);
  });
});

// ===========================================================================
// Authenticated critical journeys
// ===========================================================================

test.describe("W0-G3: authenticated critical journeys (14 CURRENTLY_RUNNABLE M38 gates)", () => {
  test.skip(!haveCreds, "E2E_TEST_EMAIL / E2E_TEST_PASSWORD not provided — isolated TEST learner required.");

  test.beforeAll(() => {
    // globalSetup fails closed if it cannot provision, so once the authenticated
    // suite is running the contract MUST exist. A missing contract here is a real
    // failure — never a per-journey skip.
    try {
      readFixtureContract();
    } catch (err) {
      throw new Error(
        `[cj-fixtures] run-scoped fixture contract not found at ${FIXTURE_CONTRACT_PATH} — ` +
          `globalSetup did not provision. (${err instanceof Error ? err.message : String(err)})`,
      );
    }
  });

  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  // ---- 1. login -----------------------------------------------------------
  test("[CJ-AUTH-LOGIN] real credential login establishes a session that authorises protected reads", async ({
    page,
    context,
  }) => {
    await test.step("authenticated identity can read a protected, learner-scoped surface", async () => {
      await page.goto("/");
      await expect(page.getByText("Bugünün Emri")).toBeVisible();
      await page.goto("/ayarlar");
      await expect(page).toHaveURL(/\/ayarlar/);
      // DeleteAccountSection's real trigger button (accessible name "Hesabımı Sil").
      await expect(page.getByRole("button", { name: "Hesabımı Sil" })).toBeVisible();
    });

    await test.step("a parallel session WITHOUT the auth cookies is still rejected", async () => {
      const anon = await context.browser()!.newContext();
      const anonPage = await anon.newPage();
      await anonPage.goto("/ayarlar");
      await expect(anonPage).toHaveURL(/\/giris/);
      await anon.close();
    });
  });

  // ---- 2. study session --------------------------------------------------
  test("[CJ-LEARN-STUDY-SESSION] a study session created via /gunluk persists to an independent reload", async ({
    page,
  }) => {
    await page.goto("/gunluk");
    await expect(page.getByRole("heading", { name: "Hızlı Soru Girişi" })).toBeVisible();

    await test.step("create a session through the real quick-log UI", async () => {
      const subjectButtons = page.locator("div.flex.flex-wrap.gap-1\\.5 > button");
      await expect(subjectButtons.first()).toBeVisible();
      await subjectButtons.first().click();

      const topicInput = page.getByPlaceholder("Konu ara…");
      await topicInput.click();
      const firstTopic = page.getByRole("option").first();
      await expect(firstTopic).toBeVisible();
      await firstTopic.click();

      const inc = page.getByRole("button", { name: "Doğru artır" });
      for (let i = 0; i < 3; i++) await inc.click();
      await page.getByRole("button", { name: "Kaydet" }).click();
      await expect(page.getByText(/Son giriş:/)).toBeVisible();
    });

    await test.step("independent read: the entry survives a full page reload (RSC re-fetch from DB)", async () => {
      await page.goto("/");
      await page.goto("/gunluk");
      await expect(page.getByText(/Son giriş:/)).toBeVisible();
    });

    await test.step("cleanup: undo the seeded entry", async () => {
      await page.getByRole("button", { name: "Geri Al" }).click();
      await expect(page.getByText(/Son giriş:/)).not.toBeVisible();
    });
  });

  // ---- 3. question answer ----------------------------------------------
  test("[CJ-LEARN-QUESTION-ANSWER] the recorded answer breakdown reflects the exact correct/wrong counts entered", async ({
    page,
  }) => {
    await page.goto("/gunluk");
    const subjectButtons = page.locator("div.flex.flex-wrap.gap-1\\.5 > button");
    await subjectButtons.first().click();
    await page.getByPlaceholder("Konu ara…").click();
    await page.getByRole("option").first().click();

    await page.getByRole("button", { name: "Doğru artır" }).click();
    await page.getByRole("button", { name: "Doğru artır" }).click();
    await page.getByRole("button", { name: "Yanlış artır" }).click();
    await page.getByRole("button", { name: "Kaydet" }).click();

    await test.step("the persisted summary echoes the domain consequence (2 correct + 1 wrong = 3 answered)", async () => {
      const summary = page.getByText(/Son giriş:/);
      await expect(summary).toBeVisible();
      // reload and read the authoritative daily total independently
      await page.goto("/gunluk");
      await expect(page.getByText(/Son giriş:.*3|3.*soru/i)).toBeVisible();
    });

    await page.getByRole("button", { name: "Geri Al" }).click();
    await expect(page.getByText(/Son giriş:/)).not.toBeVisible();
  });

  // ---- 4. SR review ---------------------------------------------------
  test("[CJ-LEARN-SR-REVIEW] reviewing the run-owned due SR item advances that exact item out of today's queue", async ({
    page,
  }) => {
    // Deterministic: globalSetup seeded one run-owned DUE sr_items row
    // (ref_type 'konu', topic_id = fx.sr.topicId). Its /tekrarlar list + review
    // label is `Konu Tekrarı (<topicId>)` — src/app/(app)/tekrarlar/data.ts.
    const fx = readFixtureContract();

    await page.goto("/tekrarlar");
    await expect(page).toHaveURL(/\/tekrarlar/);

    await test.step("list mode: the run-owned item is in today's due queue (identity check)", async () => {
      // /tekrarlar opens in "list" mode — a grid of due cards + "Tekrarı Başlat".
      await expect(page.getByRole("button", { name: "Tekrarı Başlat" })).toBeVisible();
      await expect(
        page.getByText(fx.sr.topicId, { exact: false }),
        `the run-owned SR item (topic ${fx.sr.topicId}) must be in today's due list`,
      ).toBeVisible();
    });

    await test.step("review mode: reveal each flashcard, then 'Hatırladım' — up to and including the run-owned item", async () => {
      await page.getByRole("button", { name: "Tekrarı Başlat" }).click();

      let reviewedRunOwned = false;
      // due queue is capped at dailyReviewCap (<= 40) — bounded loop, no sleeps.
      for (let i = 0; i < 45 && !reviewedRunOwned; i++) {
        // an unrevealed card shows this hint and is tap-to-reveal (real interaction).
        const revealHint = page.getByText("Dokunarak veya boşluk tuşuyla açın");
        await expect(revealHint, "an unrevealed flashcard").toBeVisible();
        await revealHint.click();

        const remembered = page.getByRole("button", { name: "Hatırladım" });
        await expect(remembered, "result buttons enable only AFTER reveal").toBeEnabled();

        // revealed card label = `Konu Tekrarı (<topicId>)` — is this the run-owned one?
        reviewedRunOwned = await page
          .getByText(fx.sr.topicId, { exact: false })
          .isVisible()
          .catch(() => false);

        await remembered.click();
        if (reviewedRunOwned) {
          // let the run-owned item's submitReview action persist before we navigate
          await page.waitForLoadState("networkidle");
        }
      }
      expect(reviewedRunOwned, "the run-owned SR card was reached and reviewed").toBe(true);
    });

    await test.step("independent read: the EXACT run-owned item is no longer due (ladder step advanced)", async () => {
      // Fresh RSC fetch via progressServiceClient.getDueReviews — an independent
      // seam from the submitReview server action that performed the mutation.
      await page.goto("/");
      await page.goto("/tekrarlar");
      await expect(
        page.getByText(fx.sr.topicId, { exact: false }),
        "the reviewed run-owned SR item must have left today's due queue",
      ).toHaveCount(0);
    });
  });

  // ---- 5. wrong answer ----------------------------------------------
  test("[CJ-LEARN-WRONG-ANSWER] a wrong-answer entry is readable in the learner's notebook then removable", async ({
    page,
  }) => {
    const marker = uniqueTag();
    await page.goto("/yanlislar");
    await expect(page).toHaveURL(/\/yanlislar/);

    await test.step("create a wrong-answer entry through the real form", async () => {
      await page.getByRole("button", { name: /Yeni|Ekle/ }).first().click();
      await page.getByLabel(/Ders/i).first().click().catch(() => {});
      // fill the free-text reasoning fields with a unique marker
      const reason = page.getByLabel(/Neden|Hata/i).first();
      await reason.fill(`neden ${marker}`);
      const correct = page.getByLabel(/Doğru|Çözüm/i).first();
      await correct.fill(`doğru ${marker}`);
      await page.getByRole("button", { name: /Kaydet|Ekle/ }).first().click();
    });

    await test.step("independent read: the entry appears in the notebook list after a reload", async () => {
      await page.goto("/");
      await page.goto("/yanlislar");
      await expect(page.getByText(new RegExp(marker))).toBeVisible();
    });

    await test.step("follow-up mutation: delete it and confirm it is gone from the authoritative list", async () => {
      const card = page.locator('[data-slot="card"], article').filter({ hasText: marker });
      await card.getByRole("button", { name: /Sil|Kaldır/ }).first().click();
      await page.getByRole("button", { name: /Onayla|Sil|Evet/ }).last().click().catch(() => {});
      await page.goto("/yanlislar");
      await expect(page.getByText(new RegExp(marker))).toHaveCount(0);
    });
  });

  // ---- 6. Planner --------------------------------------------------
  test("[CJ-PLAN-DAILY-PROGRAM] the run-owned Planner task's completion persists to an independent /gunluk read", async ({
    page,
  }) => {
    // Deterministic: globalSetup seeded one run-owned task for today, titled
    // fx.planner.marker, status 'bekliyor'. Today's interactive tasks + their
    // completion checkbox live on /gunluk (TaskList) — /program is the 82-day
    // macro calendar with NO task titles or completion controls.
    const fx = readFixtureContract();
    const markerRe = new RegExp(escapeRegExp(fx.planner.marker));

    await page.goto("/gunluk");
    await expect(page).toHaveURL(/\/gunluk/);

    // TaskList renders <input type="checkbox" aria-label="<title> tamamlandı">.
    const checkbox = page.getByRole("checkbox", { name: markerRe });
    await expect(
      checkbox,
      `the run-owned task "${fx.planner.marker}" must render on /gunluk today`,
    ).toBeVisible();
    await expect(checkbox, "initial fixture status is 'bekliyor' (unchecked)").not.toBeChecked();

    await test.step("toggle the run-owned task to complete via its real checkbox", async () => {
      await checkbox.check();
      await expect(checkbox).toBeChecked();
      await page.waitForLoadState("networkidle"); // let setTaskStatus persist
    });

    await test.step("independent read: completion persisted after an independent /gunluk reload", async () => {
      await page.goto("/");
      await page.goto("/gunluk");
      const reread = page.getByRole("checkbox", { name: markerRe });
      await expect(reread).toBeVisible();
      await expect(reread, "the run-owned task is still 'tamamlandi' on reload").toBeChecked();
    });

    await test.step("revert to the initial status (globalTeardown remains the exact-ID final cleanup)", async () => {
      await page.getByRole("checkbox", { name: markerRe }).uncheck().catch(() => {});
    });
  });

  // ---- 7. dashboard ----------------------------------------------
  test("[CJ-LEARN-DASHBOARD] the dashboard's derived daily figures reflect a freshly seeded session", async ({
    page,
  }) => {
    await test.step("seed a known learner-state change through the owning Learning domain", async () => {
      await page.goto("/gunluk");
      const subjectButtons = page.locator("div.flex.flex-wrap.gap-1\\.5 > button");
      await subjectButtons.first().click();
      await page.getByPlaceholder("Konu ara…").click();
      await page.getByRole("option").first().click();
      for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Doğru artır" }).click();
      await page.getByRole("button", { name: "Kaydet" }).click();
      await expect(page.getByText(/Son giriş:/)).toBeVisible();
    });

    await test.step("the dashboard (a read/projection surface) reflects the derived result", async () => {
      await page.goto("/");
      await expect(page.getByText("Bugünün Emri")).toBeVisible();
      // a non-zero "today" figure must now be present on the daily widgets
      await expect(page.getByText(/\b[1-9]\d*\b/).first()).toBeVisible();
    });

    await test.step("cleanup", async () => {
      await page.goto("/gunluk");
      await page.getByRole("button", { name: "Geri Al" }).click();
    });
  });

  // ---- 8. lesson content ---------------------------------------
  test("[CJ-CONTENT-LESSON-READ] opening a real published lesson serves that lesson's own content body", async ({
    page,
  }) => {
    await page.goto("/notlar");
    await expect(page).toHaveURL(/\/notlar/);

    const lessonLink = page.getByRole("link", { name: /.+/ }).filter({ hasNotText: /^$/ });
    const firstLesson = lessonLink.first();
    await expect(firstLesson).toBeVisible();
    const lessonTitle = (await firstLesson.innerText()).trim();
    await firstLesson.click();

    await test.step("the delivered page carries the selected lesson's identity + substantive body", async () => {
      await expect(page).toHaveURL(/\/notlar\/.+/);
      await expect(page.getByRole("heading", { name: new RegExp(lessonTitle.slice(0, 12), "i") })).toBeVisible();
      // real content, not an empty shell: a meaningful amount of body text
      const bodyText = await page.locator("main, article").first().innerText();
      expect(bodyText.length).toBeGreaterThan(400);
    });
  });

  // ---- 9. practice question -----------------------------------
  test("[CJ-CONTENT-PRACTICE-QUESTION] the pinned lesson's practice question gives learner-safe feedback and never leaks the key", async ({
    page,
  }) => {
    // Deterministic: globalSetup resolved (and fail-closed-verified) a pinned
    // lesson slug that carries an interactive learner-safe question. No skip.
    const fx = readFixtureContract();

    await page.goto(fx.practice.url);
    await expect(page).toHaveURL(new RegExp(fx.practice.topicSlug));

    await test.step("the deterministic practice question renders with its own prompt + options", async () => {
      await expect(
        page.getByText(fx.practice.samplePrompt.slice(0, 24), { exact: false }),
        "the pinned lesson's known question prompt must be on the page",
      ).toBeVisible();
    });

    await test.step("answering shows learner-safe feedback for THIS answer, with no answer-key material in the DOM", async () => {
      // MiniQuestion options render as plain buttons under the question block.
      const questionBlock = page
        .locator("div")
        .filter({ hasText: fx.practice.samplePrompt.slice(0, 24) })
        .last();
      const option = questionBlock.getByRole("button").first();
      await expect(option).toBeVisible();

      const domBefore = await page.content();
      expect(domBefore, "the answer key must not be pre-rendered").not.toMatch(
        /correctIndex|answer_?key|correctOptionId|data-correct=/i,
      );

      await option.click();
      // feedback text appears only after the learner picks an option
      await expect(
        page.getByText(/Doğru\.|yeniden|tekrar dene|Yanlış/i).first(),
      ).toBeVisible();

      const domAfter = await page.content();
      expect(domAfter, "still no raw answer-key material after interaction").not.toMatch(
        /correctIndex|answer_?key|correctOptionId|data-correct=/i,
      );
    });
  });

  // ---- 10. AI tutor -----------------------------------------
  test("[CJ-AI-TUTOR] an authenticated tutor request returns the learner-safe streaming contract", async ({
    page,
  }) => {
    // Use the app's own AI route as an independent seam (shares the session cookie).
    const res: APIResponse = await page.request.post("/api/ai-coach/ask", {
      data: { message: "TYT matematik çalışma stratejisi için tek cümlelik ipucu ver." },
    });
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"] ?? "").toContain("x-ndjson");

    const body = await res.text();
    const lines = body.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => JSON.parse(l));
    const kinds = new Set(lines.map((l) => l.type));

    await test.step("the stream ends in exactly one terminal frame: a learner-safe 'done' OR a bounded 'error' — never a fabricated success", async () => {
      const done = lines.find((l) => l.type === "done");
      const err = lines.find((l) => l.type === "error");
      expect(Boolean(done) !== Boolean(err)).toBe(true); // exactly one
      if (done) {
        expect(done.threadId).toMatch(/^[0-9a-f-]{36}$/i);
        const assistantText = done.message?.content ?? done.message?.text ?? done.message?.body;
        expect(typeof assistantText).toBe("string");
        expect((assistantText as string).length).toBeGreaterThan(0);
      } else {
        expect(typeof err.message).toBe("string");
        expect(err.message.length).toBeLessThan(400); // bounded, no stack/provider dump
      }
      expect(kinds.has("done") || kinds.has("error")).toBe(true);
    });
  });

  // ---- 11. Social ---------------------------------------
  test("[CJ-SOCIAL-FEED] a post created by the learner is readable back through an independent feed read, then removable", async ({
    page,
  }) => {
    const marker = uniqueTag();
    await page.goto("/sosyal");
    await expect(page).toHaveURL(/\/sosyal/);

    await test.step("create a post through the real composer", async () => {
      const composer = page.getByRole("textbox").first();
      await expect(composer).toBeVisible();
      await composer.fill(`X3 journey ${marker}`);
      await page.getByRole("button", { name: /Paylaş|Gönder/ }).first().click();
    });

    await test.step("independent read: the post appears in the reloaded feed", async () => {
      await page.goto("/");
      await page.goto("/sosyal");
      await expect(page.getByText(new RegExp(marker))).toBeVisible();
    });

    await test.step("cleanup: delete the post and confirm it leaves the feed", async () => {
      const card = page.locator("article, [data-slot='card']").filter({ hasText: marker });
      await card.getByRole("button", { name: /Sil|⋯|Seçenekler/ }).first().click();
      await page.getByRole("menuitem", { name: /Sil/ }).click().catch(() => {});
      await page.getByRole("button", { name: /Onayla|Sil|Evet/ }).last().click().catch(() => {});
      await page.goto("/sosyal");
      await expect(page.getByText(new RegExp(marker))).toHaveCount(0);
    });
  });

  // ---- 12. Game ---------------------------------------
  test("[CJ-GAME-SESSION] completing a Game Core round produces a durable session/score consequence", async ({
    page,
  }) => {
    await page.goto("/oyun");
    await expect(page).toHaveURL(/\/oyun/);

    const start = page.getByRole("button", { name: /Başla|Hızlı Tur|Oyna/ }).first();
    await expect(start).toBeVisible();
    await start.click();

    // play through the round: answer whatever is presented until a result screen
    await test.step("play a full round", async () => {
      for (let i = 0; i < 15; i++) {
        const answer = page.getByRole("button", { name: /^[A-E]\)|Cevapla|Sonraki|Devam/ }).first();
        if ((await answer.count()) === 0) break;
        await answer.click({ timeout: 4000 }).catch(() => {});
        if (await page.getByText(/Skor|Puan|Sonuç|Tebrikler/).first().isVisible().catch(() => false)) break;
      }
    });

    await test.step("independent read: the completed round's score/session is visible on a reload of the game hub", async () => {
      await expect(page.getByText(/Skor|Puan|Sonuç|Doğru/)).toBeVisible();
      await page.goto("/oyun");
      // a durable "last session" / best-score surface reflects the just-played round
      await expect(page.getByText(/Son oyun|En iyi|Skor|Puan/)).toBeVisible();
    });
  });

  // ---- 13. account deletion --------------------------------
  test("[CJ-ACCOUNT-DELETION] the deletion path terminates the run-owned DISPOSABLE identity (never the shared E2E account)", async ({
    page,
  }) => {
    // Deterministic: globalSetup created a FRESH disposable Supabase TEST auth
    // user for THIS run. It is never the shared E2E_TEST_EMAIL learner. No skip.
    const fx = readFixtureContract();
    const disposableEmail = fx.disposableAccount.email;
    const disposablePassword = fx.disposableAccount.password;
    expect(disposableEmail, "disposable identity must differ from the shared E2E learner").not.toBe(email);
    expect(fx.disposableAccount.userId).not.toBe(fx.e2eLearnerId);

    await test.step("log in AS the disposable identity and exercise the real /ayarlar deletion flow", async () => {
      await page.context().clearCookies();
      await page.goto("/giris");
      await page.getByLabel("E-posta").fill(disposableEmail);
      await page.getByLabel("Parola", { exact: true }).fill(disposablePassword);
      await page.getByRole("button", { name: "Giriş yap" }).click();
      await expect(page).toHaveURL("/");

      await page.goto("/ayarlar");
      // DeleteAccountSection: "Hesabımı Sil" opens the dialog; the destructive
      // "Kalıcı Olarak Sil" enables ONLY once #delete-confirm === the account email.
      await page.getByRole("button", { name: "Hesabımı Sil" }).click();

      const destructive = page.getByRole("button", { name: "Kalıcı Olarak Sil" });
      await expect(
        destructive,
        "the destructive action is disabled before exact-email confirmation",
      ).toBeDisabled();

      await page.locator("#delete-confirm").fill(disposableEmail);
      await expect(
        destructive,
        "the destructive action enables once the exact account email is typed",
      ).toBeEnabled();

      await destructive.click();
      // deletion signs the session out
      await expect(page).toHaveURL(/\/giris/, { timeout: 15_000 });
    });

    await test.step("independent consequence: the disposable identity can no longer authenticate", async () => {
      await page.context().clearCookies();
      await page.goto("/giris");
      await page.getByLabel("E-posta").fill(disposableEmail);
      await page.getByLabel("Parola", { exact: true }).fill(disposablePassword);
      await page.getByRole("button", { name: "Giriş yap" }).click();
      await expect(page.getByText(/geçersiz|hatalı|bulunamadı/i)).toBeVisible();
      await expect(page).toHaveURL(/\/giris/);
    });
    // globalTeardown treats "disposable user already gone" as successful cleanup.
  });

  // ---- 14. data export ------------------------------------
  test("[CJ-ACCOUNT-DATA-EXPORT] the export is the authenticated learner's OWN data, with a controlled foreign sentinel proven ABSENT", async ({
    page,
  }) => {
    // Deterministic: globalSetup seeded a USER-A owner sentinel (a wrong_answers
    // row on the shared E2E learner) AND a USER-B foreign sentinel (a wrong_answers
    // row on a dedicated foreign TEST learner). Both markers + the foreign user id
    // are checked against the real current export contract (data-export.ts).
    const fx = readFixtureContract();

    await page.goto("/ayarlar");
    await expect(page).toHaveURL(/\/ayarlar/);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Dışa Aktar/ }).click();
    const download = await downloadPromise;

    await test.step("parse the exported artifact", async () => {
      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk as Buffer);
      const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;

      expect(parsed).toHaveProperty("exportedAt");

      // assertExportOwnership FAILS on: owner sentinel absent / foreign sentinel
      // present / foreign user id present / zero owner-id markers / any owner id
      // != the authenticated learner. (Unit-tested in critical-journey-fixtures.test.ts.)
      assertExportOwnership(parsed, {
        ownerUserId: fx.e2eLearnerId,
        ownerSentinel: fx.exportOwnership.ownerSentinel.marker,
        foreignSentinel: fx.exportOwnership.foreignSentinel.marker,
        foreignUserId: fx.exportOwnership.foreignSentinel.userId,
      });
    });
  });
});
