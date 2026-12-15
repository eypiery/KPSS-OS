#!/usr/bin/env node
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { assertSafeCoreBootstrapTarget } from "./core-db-bootstrap.mjs";
import {
  FINAL_PORT_BLOCK,
  LOCAL_SECRETS,
  REPO_ROOT,
  assertLoopbackUrl,
} from "./stack-topology.mjs";

export const DEFAULT_LEARNERS = Object.freeze({
  learnerA: {
    id: LOCAL_SECRETS.ownerUserId,
    email: "aday1@kpss.local",
    password: "KpssFinal!2026A",
    displayName: "Aday Bir",
  },
  learnerB: {
    id: "22222222-2222-4222-8222-222222222222",
    email: "aday2@kpss.local",
    password: "KpssFinal!2026B",
    displayName: "Aday Iki",
  },
});

export const SEED_ROUTES_OUTPUT_PATH = path.join(REPO_ROOT, ".final-stack", "seed-routes.json");

async function fetchJsonOrThrow(url, init, label) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${label} failed (${res.status}): ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function ensureStubLearner({ stubUrl, serviceRoleToken, learner, reset }) {
  const adminHeaders = {
    "content-type": "application/json",
    authorization: `Bearer ${serviceRoleToken}`,
    apikey: serviceRoleToken,
  };

  if (reset) {
    await fetch(`${stubUrl}/auth/v1/admin/users/${learner.id}`, {
      method: "DELETE",
      headers: adminHeaders,
    }).catch(() => {});
  }

  const existing = await fetch(`${stubUrl}/auth/v1/admin/users/${learner.id}`, {
    method: "GET",
    headers: adminHeaders,
  });

  if (existing.status === 404) {
    await fetchJsonOrThrow(
      `${stubUrl}/auth/v1/admin/users`,
      {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          id: learner.id,
          email: learner.email,
          password: learner.password,
          email_confirm: true,
          user_metadata: { display_name: learner.displayName },
        }),
      },
      `admin createUser(${learner.email})`,
    );
  } else if (!existing.ok) {
    throw new Error(`admin getUser(${learner.id}) failed: ${existing.status}`);
  }

  const session = await fetchJsonOrThrow(
    `${stubUrl}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: LOCAL_SECRETS.anonKey,
      },
      body: JSON.stringify({ email: learner.email, password: learner.password }),
    },
    `signIn(${learner.email})`,
  );

  return {
    ...learner,
    accessToken: session.access_token,
  };
}

async function seedCoreCatalog(coreDbUrl) {
  const topicsJsonPath = path.join(REPO_ROOT, "docs", "master-program", "KPSS_OS_topics_v1_0.json");
  const catalog = JSON.parse(fs.readFileSync(topicsJsonPath, "utf8"));

  const sql = postgres(coreDbUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const subjectIdByKey = new Map();
    for (const s of catalog.subjects) {
      await sql`
        INSERT INTO public.subjects (name, category, exam_question_count, color, sort_order)
        VALUES (${s.name}, ${s.category}, ${s.exam_question_count}, ${s.color}, ${s.sort_order})
        ON CONFLICT (name) DO NOTHING
      `;
      const [row] = await sql`
        SELECT id FROM public.subjects WHERE name = ${s.name} LIMIT 1
      `;
      if (row?.id) subjectIdByKey.set(s.key, String(row.id));
    }

    for (const t of catalog.topics) {
      const subjectId = subjectIdByKey.get(t.subject);
      if (!subjectId) continue;
      await sql`
        INSERT INTO public.topics (subject_id, name, sort_order)
        VALUES (${subjectId}::uuid, ${t.name}, ${t.sort_order})
        ON CONFLICT (subject_id, name) DO NOTHING
      `;
    }
  } finally {
    await sql.end({ timeout: 3 });
  }
}

async function seedServiceFixturesForLearner({ learner, apiUrls }) {
  const authHeaders = {
    "content-type": "application/json",
    authorization: `Bearer ${learner.accessToken}`,
  };

  // 1. Settings defaults
  await fetchJsonOrThrow(
    `${apiUrls.settings}/v1/settings/default`,
    { method: "POST", headers: authHeaders, body: JSON.stringify({}) },
    `settings default(${learner.email})`,
  );

  // 2. Planner 82-day program
  await fetchJsonOrThrow(
    `${apiUrls.planner}/v1/planner/provisioning/ensure`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ provisioningDate: "2026-07-15" }),
    },
    `planner provision(${learner.email})`,
  );

  // 3. Progress study session (populates /analiz/konular/[id])
  await fetchJsonOrThrow(
    `${apiUrls.progress}/v1/study-sessions`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        subjectId: "turkce",
        topicId: "sozcukte-anlam",
        questionCount: 20,
        correct: 16,
        wrong: 3,
        blank: 1,
        durationMin: 25,
        source: "seed-final",
      }),
    },
    `progress study-session(${learner.email})`,
  );

  // 4. Exams (populates /denemeler/[id]/analiz & /denemeler/[id]/duzenle)
  const existingExams = await fetchJsonOrThrow(
    `${apiUrls.exams}/v1/exams?limit=1`,
    { method: "GET", headers: authHeaders },
    `exams list(${learner.email})`,
  );
  let examId = existingExams?.items?.[0]?.id;
  if (!examId) {
    const createdExam = await fetchJsonOrThrow(
      `${apiUrls.exams}/v1/exams`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          date: "2026-07-15",
          name: "Final Phase Ornek Deneme 1",
          type: "genel_deneme",
          durationMin: 120,
          totalQuestions: 120,
          subjectResults: [
            { subjectId: "turkce", correct: 24, wrong: 4, blank: 2 },
            { subjectId: "matematik", correct: 22, wrong: 5, blank: 3 },
            { subjectId: "tarih", correct: 20, wrong: 5, blank: 2 },
            { subjectId: "cografya", correct: 14, wrong: 2, blank: 2 },
            { subjectId: "vatandaslik", correct: 7, wrong: 1, blank: 1 },
            { subjectId: "guncel", correct: 4, wrong: 1, blank: 1 },
          ],
          topicResults: [
            { topicId: "sozcukte-anlam", correctCount: 4, wrongCount: 1, blankCount: 0 },
          ],
        }),
      },
      `exams create(${learner.email})`,
    );
    examId = createdExam.id;
  }

  // 5. Social profile + post (populates /sosyal/profil/[username] & /sosyal/gonderi/[id])
  const profile = await fetchJsonOrThrow(
    `${apiUrls.social}/v1/profiles/me`,
    {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({
        displayName: learner.displayName,
        bio: "Final Phase test adayi",
      }),
    },
    `social profile(${learner.email})`,
  );

  const feed = await fetchJsonOrThrow(
    `${apiUrls.social}/v1/feed/users/${learner.id}?limit=1`,
    { method: "GET", headers: authHeaders },
    `social user posts(${learner.email})`,
  );
  let postId = feed?.items?.[0]?.id;
  if (!postId) {
    const createdPost = await fetchJsonOrThrow(
      `${apiUrls.social}/v1/posts`,
      {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          caption: "KPSS calisma gunlugu — ilk deneme tamamlandi.",
          visibility: "public",
        }),
      },
      `social post(${learner.email})`,
    );
    postId = createdPost.id;
  }

  return {
    examId,
    postId,
    username: profile.username,
  };
}

const DEFAULT_EXAM_VERSION_ID = "c82f749e-1497-3b9b-b450-a541160f4f3f";
const DEFAULT_CURRICULUM_VERSION_ID = "eca4be84-ec50-3637-b097-af5146bcec10";
const DEFAULT_MIGRATED_FROM = "kpss-single-user-v1";

export function deterministicBaselinePreparationId(userId) {
  const name = `kpss-os:preparation:v1:baseline:user:${String(userId).toLowerCase()}:exam:kpss:curriculum:v1`;
  const buf = createHash("md5").update(name, "utf8").digest();
  buf[6] = (buf[6] & 0x0f) | 0x30;
  buf[8] = (buf[8] & 0x3f) | 0x80;
  const hex = buf.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export async function seedSpringLearnerBaseline(sql, userId) {
  await sql`
    INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version)
    VALUES (${userId}::uuid, 'active', 1)
    ON CONFLICT (user_id) DO UPDATE SET standing = 'active', status_version = 1, updated_at = now()
  `;

  const prepId = deterministicBaselinePreparationId(userId);
  await sql`
    INSERT INTO preparation.preparation (
      id, user_id, exam_version_id, curriculum_version_id, origin, migrated_at, migrated_from
    )
    VALUES (
      ${prepId}::uuid,
      ${userId}::uuid,
      ${DEFAULT_EXAM_VERSION_ID}::uuid,
      ${DEFAULT_CURRICULUM_VERSION_ID}::uuid,
      'migration_baseline',
      now(),
      ${DEFAULT_MIGRATED_FROM}
    )
    ON CONFLICT DO NOTHING
  `;
  await sql`
    INSERT INTO preparation.legacy_user_preparation_map (
      user_id, preparation_id, origin, migrated_from, migrated_at
    )
    VALUES (
      ${userId}::uuid,
      ${prepId}::uuid,
      'migration_baseline',
      ${DEFAULT_MIGRATED_FROM},
      now()
    )
    ON CONFLICT (user_id) DO NOTHING
  `;
  await sql`
    INSERT INTO preparation.selected_preparation (user_id, preparation_id)
    VALUES (${userId}::uuid, ${prepId}::uuid)
    ON CONFLICT (user_id) DO NOTHING
  `;
}

async function seedSpringAccountStandings(springDbUrl, learnerIds) {
  assertLoopbackUrl(springDbUrl, "spring-db");
  const sql = postgres(springDbUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    for (const userId of learnerIds) {
      await seedSpringLearnerBaseline(sql, userId);
    }
  } finally {
    await sql.end({ timeout: 3 });
  }
}

export async function seedFinalEnvironment(options = {}) {
  const env = options.env ?? process.env;
  if (env.KPSS_FINAL_LOCAL !== "1") {
    throw new Error("SEED_FINAL_DISABLED: KPSS_FINAL_LOCAL=1 is required to run seed-final");
  }

  const coreDbUrl = assertSafeCoreBootstrapTarget(
    options.coreDbUrl ??
      env.KPSS_FINAL_CORE_DB_URL ??
      `postgresql://postgres:kpss_final_core_password@127.0.0.1:${FINAL_PORT_BLOCK.coreDb}/kpss_core_db`,
  );
  const springDbUrl = assertLoopbackUrl(
    options.springDbUrl ??
      env.KPSS_FINAL_SPRING_DB_URL ??
      `postgresql://kpss:kpss_spring_password@127.0.0.1:${FINAL_PORT_BLOCK.springDb}/kpss_platform`,
    "spring-db",
  );
  const stubUrl = assertLoopbackUrl(
    options.stubUrl ??
      env.KPSS_FINAL_SUPABASE_URL ??
      `http://127.0.0.1:${FINAL_PORT_BLOCK.identityStub}`,
    "identity-stub URL",
  );
  const serviceRoleToken =
    options.serviceRoleToken ??
    env.KPSS_FINAL_STUB_SERVICE_ROLE_TOKEN ??
    LOCAL_SECRETS.serviceRoleToken;

  const apiUrls = {
    settings: assertLoopbackUrl(env.SETTINGS_API_BASE_URL ?? "http://127.0.0.1:3008", "settings-api"),
    planner: assertLoopbackUrl(env.PLANNER_API_BASE_URL ?? "http://127.0.0.1:3009", "planner-api"),
    exams: assertLoopbackUrl(env.EXAMS_API_BASE_URL ?? "http://127.0.0.1:3007", "exams-api"),
    social: assertLoopbackUrl(env.SOCIAL_API_BASE_URL ?? "http://127.0.0.1:3003", "social-api"),
    progress: assertLoopbackUrl(env.PROGRESS_API_BASE_URL ?? "http://127.0.0.1:3005", "progress-api"),
  };

  await seedCoreCatalog(coreDbUrl);
  await seedSpringAccountStandings(springDbUrl, [
    DEFAULT_LEARNERS.learnerA.id,
    DEFAULT_LEARNERS.learnerB.id,
  ]);

  const learnerA = await ensureStubLearner({
    stubUrl,
    serviceRoleToken,
    learner: DEFAULT_LEARNERS.learnerA,
    reset: Boolean(options.reset),
  });
  const learnerB = await ensureStubLearner({
    stubUrl,
    serviceRoleToken,
    learner: DEFAULT_LEARNERS.learnerB,
    reset: Boolean(options.reset),
  });

  const primaryFixtures = await seedServiceFixturesForLearner({ learner: learnerA, apiUrls });
  await seedServiceFixturesForLearner({ learner: learnerB, apiUrls });

  const manifest = {
    seededAt: new Date().toISOString(),
    learners: {
      learnerA: {
        id: learnerA.id,
        email: learnerA.email,
        password: learnerA.password,
        username: primaryFixtures.username,
      },
      learnerB: {
        id: learnerB.id,
        email: learnerB.email,
        password: learnerB.password,
      },
    },
    routeParams: {
      konularId: "sozcukte-anlam",
      faz: "temel",
      isoHafta: "2026-W29",
      examId: primaryFixtures.examId,
      dersSlug: "cografya",
      konuSlug: "turkiyenin-cografi-konumu",
      notlarDers: "cografya",
      notlarKonu: "COG-01-turkiyenin-cografi-konumu",
      dayNumber: "1",
      postId: primaryFixtures.postId,
      username: primaryFixtures.username,
    },
  };

  const outputPath = options.outputPath ?? SEED_ROUTES_OUTPUT_PATH;
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(manifest, null, 2), "utf8");
  return manifest;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const manifest = await seedFinalEnvironment({ reset: args.has("--reset") });
  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[seed-final] FAILED: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
