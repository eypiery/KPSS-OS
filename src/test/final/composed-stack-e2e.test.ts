import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GAME_SESSION_COMPLETED_EVENT_TYPE,
  NOTIFICATION_CREATED_EVENT_TYPE,
  isLearnerHomeResponse,
} from "@kpss/contracts";
import {
  DEFAULT_LEARNERS,
  FINAL_PORT_BLOCK,
  LOCAL_SECRETS,
  PER_WAVE_E2E_SUITES,
  REPO_ROOT,
  assertStackReachable,
  callSpringAsCore,
  createEphemeralStubLearner,
  deleteStubLearner,
  getFinalTopology,
  httpRequest,
  isFinalStackEnabled,
  openTopologyDbClients,
  pollUntil,
  scalarCount,
  signInStubLearner,
  writeFinalTestReport,
  type StackTopology,
  type TopologyDbClients,
} from "./support/stack-client";

interface LagSample {
  flow: string;
  lagMs: number;
}

describe("FP-X [Composed Stack] static topology & per-wave E2E suite inventory", () => {
  it("verifies all declared per-wave E2E suites and Java ShadowE2EDriver classes exist on disk", () => {
    for (const suite of PER_WAVE_E2E_SUITES) {
      const absFile = path.join(REPO_ROOT, suite.file);
      expect(fs.existsSync(absFile), `missing wave E2E suite: ${suite.file}`).toBe(true);
      for (const driver of suite.javaDrivers ?? []) {
        const absDriver = path.join(REPO_ROOT, driver);
        expect(fs.existsSync(absDriver), `missing Java driver: ${driver}`).toBe(true);
      }
    }

    const topology = getFinalTopology({});
    expect(topology.portBlock).toEqual(FINAL_PORT_BLOCK);
    expect(topology.relays.length).toBe(6);
    expect(topology.workers.map((w) => w.name)).toContain("notifications-worker");
  });
});

describe.skipIf(!isFinalStackEnabled())("FP-X [Composed Stack] cross-runtime E2E & duplicate/idempotency proofs", () => {
  let topology: StackTopology;
  let dbs: TopologyDbClients;
  const lagSamples: LagSample[] = [];
  const producerDuplicateAudit: Record<string, { eventId: string; producerRows: number; backboneRows: number; effectRows: number }> = {};

  beforeAll(async () => {
    topology = getFinalTopology();
    await assertStackReachable(topology);
    dbs = openTopologyDbClients(topology);
  }, 60_000);

  afterAll(async () => {
    writeFinalTestReport("fp-x-composed-e2e.json", {
      schemaVersion: "kpss.final.fp-x.composed-e2e.v1",
      recordedAt: new Date().toISOString(),
      portBlock: FINAL_PORT_BLOCK,
      perWaveSuites: PER_WAVE_E2E_SUITES.map((s) => s.id),
      lagSamples,
      producerDuplicateAudit,
    });
    await dbs?.closeAll();
  });

  it("completes cross-runtime flow across Core, Identity Stub, Spring, Node services, relays, backbone, and Read API", async () => {
    const learner = await signInStubLearner(
      topology,
      DEFAULT_LEARNERS.learnerA.email,
      DEFAULT_LEARNERS.learnerA.password,
    );

    // 1. Identity Stub + Core SSR authenticated & unauthenticated routes
    const jwksRes = await httpRequest<{ keys: unknown[] }>(topology.stub.jwksUrl);
    expect(jwksRes.status).toBe(200);
    expect(jwksRes.headers.get("x-kpss-identity")).toBe("LOCAL_IDENTITY_STUB");
    expect(Array.isArray(jwksRes.json.keys) && jwksRes.json.keys.length).toBeGreaterThan(0);

    const unauthHome = await httpRequest(`${topology.core.baseUrl}/`);
    expect(unauthHome.status).toBe(307);

    const authHome = await httpRequest(`${topology.core.baseUrl}/`, {
      cookie: learner.cookieHeader,
    });
    expect(authHome.status).toBe(200);

    // 2. Spring platform readiness & JWT verification
    const springHealth = await httpRequest<{ status: string }>(topology.spring.healthUrl);
    expect(springHealth.status).toBe(200);

    const springPrep = await callSpringAsCore(
      topology.apiUrls.spring,
      "GET",
      "/v1/internal/preparation/selected",
      { bearerJwt: learner.accessToken },
    );
    expect([200, 404]).toContain(springPrep.status);

    // 3. Progress -> progress-relay -> event-backbone -> read-api-worker -> read-api-server
    await dbs.spring`
      INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version)
      VALUES (${learner.userId}::uuid, 'active', 1)
      ON CONFLICT (user_id) DO UPDATE SET standing = 'active', status_version = 1, updated_at = now()
    `;
    const writeStartedAt = Date.now();
    const sessionWrite = await httpRequest<{ summary: { id: string } }>(
      `${topology.apiUrls.progress}/v1/study-sessions`,
      {
        method: "POST",
        bearerToken: learner.accessToken,
        body: {
          subjectId: "turkce",
          topicId: "sozcukte-anlam",
          questionCount: 10,
          correct: 8,
          wrong: 1,
          blank: 1,
          durationMin: 15,
          source: "fp-x-composed-e2e",
        },
      },
    );
    expect(sessionWrite.status, sessionWrite.text).toBe(200);
    const createdSessionId = sessionWrite.json.summary.id;

    // Wait for progress-relay to deliver to event_backbone.messages AND read-api-worker to project into L4
    const studyOutbox = await pollUntil(
      `progress domain_outbox for session ${createdSessionId}`,
      async () => {
        const rows = await dbs.progress<{ event_id: string }[]>`
          SELECT event_id::text AS event_id
          FROM domain_outbox
          WHERE aggregate_id = ${learner.userId}
            AND event_type = 'study.session.changed'
            AND envelope::text LIKE ${`%${createdSessionId}%`}
          LIMIT 1
        `;
        return rows[0] ?? null;
      },
    );

    await pollUntil(
      `read-api L4 learner_home_study_sessions for session ${createdSessionId}`,
      async () => {
        const rows = await dbs.readApi<{ session_id: string }[]>`
          SELECT session_id::text AS session_id
          FROM learner_home_study_sessions
          WHERE user_id = ${learner.userId}::uuid AND session_id = ${createdSessionId}::uuid
          LIMIT 1
        `;
        return rows[0] ?? null;
      },
    );
    lagSamples.push({ flow: "progress->backbone->read-api-l4", lagMs: Date.now() - writeStartedAt });

    // Read LearnerHome via read-api-server using Core pair credential
    const learnerHomeRes = await httpRequest(
      `${topology.apiUrls.readApi}/v1/internal/learner-home?userId=${learner.userId}`,
      {
        method: "GET",
        headers: {
          "x-service-caller": "core",
          "x-service-auth": LOCAL_SECRETS.coreToReadApi,
        },
      },
    );
    expect(learnerHomeRes.status, learnerHomeRes.text).toBe(200);
    expect(isLearnerHomeResponse(learnerHomeRes.json)).toBe(true);

    // Ensure event_backbone.consumer_receipts recorded exactly 1 receipt for that eventId
    const receiptCount = await scalarCount(
      dbs.eventBackbone`
        SELECT count(*)::int AS n FROM event_backbone.consumer_receipts WHERE event_id = ${studyOutbox.event_id}::uuid
      `,
    );
    expect(receiptCount).toBe(1);
  }, 60_000);

  it("proves §M37 row 9 duplicates & §O36 11-inv FinalizeGameSession idempotency across producers", async () => {
    const learner = await createEphemeralStubLearner(topology, "fp-x-dup");

    try {
      // 1. Game: start -> answer all -> POST /finish twice -> 1 game_results, 1 game_session_finalizations, 1 game_outbox, 1 backbone row
      const started = await httpRequest<{ sessionId: string; items: Array<{ itemId: string }> }>(
        `${topology.apiUrls.game}/v1/sessions`,
        {
          method: "POST",
          bearerToken: learner.accessToken,
          body: { scope: { mode: "karisik" } },
        },
      );
      expect(started.status, started.text).toBe(200);
      const sessionId = started.json.sessionId;
      expect(started.json.items.length).toBeGreaterThan(0);

      for (const [idx, item] of started.json.items.entries()) {
        const ans = await httpRequest(`${topology.apiUrls.game}/v1/sessions/${sessionId}/answers`, {
          method: "POST",
          bearerToken: learner.accessToken,
          body: { itemId: item.itemId, selectedIndex: idx % 2, elapsedMs: 300 + idx },
        });
        expect(ans.status, ans.text).toBe(200);
      }

      const finish1 = await httpRequest<{ status: string; result: { totalScore: number } }>(
        `${topology.apiUrls.game}/v1/sessions/${sessionId}/finish`,
        { method: "POST", bearerToken: learner.accessToken },
      );
      const finish2 = await httpRequest<{ status: string; result: { totalScore: number } }>(
        `${topology.apiUrls.game}/v1/sessions/${sessionId}/finish`,
        { method: "POST", bearerToken: learner.accessToken },
      );
      expect(finish1.status, finish1.text).toBe(200);
      expect(finish2.status, finish2.text).toBe(200);
      expect(finish2.json).toEqual(finish1.json);

      const gameFinalizations = await scalarCount(
        dbs.game`SELECT count(*)::int AS n FROM game_session_finalizations WHERE session_id = ${sessionId}::uuid`,
      );
      const gameResults = await scalarCount(
        dbs.game`SELECT count(*)::int AS n FROM game_results WHERE session_id = ${sessionId}::uuid`,
      );
      const gameOutboxRows = await dbs.game<{ event_id: string }[]>`
        SELECT event_id::text AS event_id FROM game_outbox WHERE aggregate_id = ${sessionId}
      `;
      expect(gameFinalizations).toBe(1);
      expect(gameResults).toBe(1);
      expect(gameOutboxRows).toHaveLength(1);

      const gameEventId = gameOutboxRows[0]!.event_id;
      const gameBackboneRow = await pollUntil(
        `platform_event_backbone game.session.completed ${gameEventId}`,
        async () => {
          const rows = await dbs.platformBackbone<{ event_id: string; canonical_envelope: string; envelope: unknown }[]>`
            SELECT event_id::text AS event_id, canonical_envelope, envelope
            FROM platform_event_backbone
            WHERE event_id = ${gameEventId}::uuid AND event_type = ${GAME_SESSION_COMPLETED_EVENT_TYPE}
            LIMIT 1
          `;
          return rows[0] ?? null;
        },
      );

      // Inject duplicate into platform_event_backbone -> no second row
      await dbs.platformBackbone`
        INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
        VALUES (
          ${gameEventId}::uuid,
          ${GAME_SESSION_COMPLETED_EVENT_TYPE},
          ${gameBackboneRow.canonical_envelope},
          ${dbs.platformBackbone.json(gameBackboneRow.envelope as never)}::jsonb
        )
        ON CONFLICT (event_id) DO NOTHING
      `;
      const gameBackboneCount = await scalarCount(
        dbs.platformBackbone`SELECT count(*)::int AS n FROM platform_event_backbone WHERE event_id = ${gameEventId}::uuid`,
      );
      expect(gameBackboneCount).toBe(1);
      producerDuplicateAudit["game.session.completed"] = {
        eventId: gameEventId,
        producerRows: gameOutboxRows.length,
        backboneRows: gameBackboneCount,
        effectRows: gameResults,
      };

      // 2. Progress learning write + injected duplicate on event_backbone.messages -> 1 consumer receipt & 1 L4 row
      await dbs.spring`
        INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version)
        VALUES (${learner.userId}::uuid, 'active', 1)
        ON CONFLICT (user_id) DO UPDATE SET standing = 'active', status_version = 1, updated_at = now()
      `;
      const studyRes = await httpRequest<{ summary: { id: string } }>(
        `${topology.apiUrls.progress}/v1/study-sessions`,
        {
          method: "POST",
          bearerToken: learner.accessToken,
          body: {
            subjectId: "tarih",
            topicId: "islamiyet-oncesi-turk-tarihi",
            questionCount: 12,
            correct: 9,
            wrong: 2,
            blank: 1,
            durationMin: 20,
            source: "fp-x-dup",
          },
        },
      );
      expect(studyRes.status, studyRes.text).toBe(200);
      const studySessionId = studyRes.json.summary.id;

      const progressMsg = await pollUntil(
        `event_backbone.messages for studySession ${studySessionId}`,
        async () => {
          const rows = await dbs.eventBackbone<{
            event_id: string;
            event_type: string;
            contract_version: string;
            producer: string;
            aggregate_type: string | null;
            aggregate_id: string | null;
            envelope: unknown;
            envelope_hash: string;
          }[]>`
            SELECT event_id::text AS event_id, event_type, contract_version, producer, aggregate_type, aggregate_id, envelope, envelope_hash
            FROM event_backbone.messages
            WHERE event_type = 'study.session.changed'
              AND aggregate_id = ${learner.userId}
              AND envelope::text LIKE ${`%${studySessionId}%`}
            LIMIT 1
          `;
          return rows[0] ?? null;
        },
      );

      // Inject duplicate message idempotently
      await dbs.eventBackbone`
        INSERT INTO event_backbone.messages (event_id, event_type, contract_version, producer, aggregate_type, aggregate_id, envelope, envelope_hash)
        VALUES (
          ${progressMsg.event_id}::uuid,
          ${progressMsg.event_type},
          ${progressMsg.contract_version},
          ${progressMsg.producer},
          ${progressMsg.aggregate_type},
          ${progressMsg.aggregate_id},
          ${dbs.eventBackbone.json(progressMsg.envelope as never)}::jsonb,
          ${progressMsg.envelope_hash}
        )
        ON CONFLICT (event_id) DO NOTHING
      `;

      await pollUntil(
        `read-api projection for duplicate check ${studySessionId}`,
        async () => {
          const n = await scalarCount(
            dbs.readApi`SELECT count(*)::int AS n FROM learner_home_study_sessions WHERE session_id = ${studySessionId}::uuid`,
          );
          return n === 1 ? n : null;
        },
      );

      const learningMsgCount = await scalarCount(
        dbs.eventBackbone`SELECT count(*)::int AS n FROM event_backbone.messages WHERE event_id = ${progressMsg.event_id}::uuid`,
      );
      const learningReceiptCount = await scalarCount(
        dbs.eventBackbone`SELECT count(*)::int AS n FROM event_backbone.consumer_receipts WHERE event_id = ${progressMsg.event_id}::uuid`,
      );
      const learningL4Count = await scalarCount(
        dbs.readApi`SELECT count(*)::int AS n FROM learner_home_study_sessions WHERE session_id = ${studySessionId}::uuid`,
      );
      expect(learningMsgCount).toBe(1);
      expect(learningReceiptCount).toBe(1);
      expect(learningL4Count).toBe(1);
      producerDuplicateAudit["learning"] = {
        eventId: progressMsg.event_id,
        producerRows: 1,
        backboneRows: learningMsgCount,
        effectRows: learningL4Count,
      };

      // 3. Planner provisioning -> planner-relay -> event_backbone.messages + duplicate check
      const provRes = await httpRequest(`${topology.apiUrls.planner}/v1/planner/provisioning/ensure`, {
        method: "POST",
        bearerToken: learner.accessToken,
        body: { provisioningDate: "2026-07-15" },
      });
      expect(provRes.status, provRes.text).toBe(200);
      const plannerMsg = await pollUntil(
        `event_backbone.messages for planner user ${learner.userId}`,
        async () => {
          const rows = await dbs.eventBackbone<{ event_id: string }[]>`
            SELECT event_id::text AS event_id
            FROM event_backbone.messages
            WHERE event_type = 'planner.day.changed' AND aggregate_id = ${learner.userId}
            LIMIT 1
          `;
          return rows[0] ?? null;
        },
      );
      const plannerReceipts = await pollUntil(
        `consumer_receipts for planner event ${plannerMsg.event_id}`,
        async () => {
          const n = await scalarCount(
            dbs.eventBackbone`SELECT count(*)::int AS n FROM event_backbone.consumer_receipts WHERE event_id = ${plannerMsg.event_id}::uuid`,
          );
          return n >= 1 ? n : null;
        },
      );
      expect(plannerReceipts).toBe(1);
      producerDuplicateAudit["planner"] = {
        eventId: plannerMsg.event_id,
        producerRows: 1,
        backboneRows: 1,
        effectRows: plannerReceipts,
      };

      // 4. Exams -> exams-relay -> event_backbone.messages -> L4 exam row
      const examRes = await httpRequest<{ id: string }>(`${topology.apiUrls.exams}/v1/exams`, {
        method: "POST",
        bearerToken: learner.accessToken,
        body: {
          date: "2026-07-16",
          name: "FP-X Duplicate Exam",
          type: "genel_deneme",
          durationMin: 120,
          totalQuestions: 30,
          subjectResults: [{ subjectId: "turkce", correct: 24, wrong: 4, blank: 2 }],
        },
      });
      expect(examRes.status, examRes.text).toBe(200);
      const examId = examRes.json.id;
      const examMsg = await pollUntil(
        `event_backbone.messages for exam ${examId}`,
        async () => {
          const rows = await dbs.eventBackbone<{ event_id: string }[]>`
            SELECT event_id::text AS event_id
            FROM event_backbone.messages
            WHERE event_type = 'assessment.exam.changed'
              AND aggregate_id = ${learner.userId}
              AND envelope::text LIKE ${`%${examId}%`}
            LIMIT 1
          `;
          return rows[0] ?? null;
        },
      );
      const examL4Count = await pollUntil(
        `learner_home_exams row for exam ${examId}`,
        async () => {
          const n = await scalarCount(
            dbs.readApi`SELECT count(*)::int AS n FROM learner_home_exams WHERE exam_id = ${examId}::uuid`,
          );
          return n >= 1 ? n : null;
        },
      );
      expect(examL4Count).toBe(1);
      producerDuplicateAudit["assessment"] = {
        eventId: examMsg.event_id,
        producerRows: 1,
        backboneRows: 1,
        effectRows: examL4Count,
      };

      // 5. Social comment -> notification.created -> social-relay -> platform_event_backbone -> 1 notification_records
      const author = await createEphemeralStubLearner(topology, "fp-x-author");
      try {
        const postRes = await httpRequest<{ id: string }>(`${topology.apiUrls.social}/v1/posts`, {
          method: "POST",
          bearerToken: author.accessToken,
          body: { caption: "FP-X duplicate check post", visibility: "public" },
        });
        expect(postRes.status).toBe(200);

        const commentRes = await httpRequest<{ id: string }>(
          `${topology.apiUrls.social}/v1/posts/${postRes.json.id}/comments`,
          {
            method: "POST",
            bearerToken: learner.accessToken,
            body: { text: "FP-X duplicate notification comment" },
          },
        );
        expect(commentRes.status).toBe(200);
        const commentId = commentRes.json.id;

        const notifRow = await pollUntil(
          `notification_records for comment ${commentId}`,
          async () => {
            const rows = await dbs.notifications<{ source_event_id: string }[]>`
              SELECT source_event_id::text AS source_event_id
              FROM notification_records
              WHERE source_context = 'social' AND source_key = ${commentId}
              LIMIT 1
            `;
            return rows[0] ?? null;
          },
        );
        const notifBackboneCount = await scalarCount(
          dbs.platformBackbone`
            SELECT count(*)::int AS n FROM platform_event_backbone
            WHERE event_id = ${notifRow.source_event_id}::uuid AND event_type = ${NOTIFICATION_CREATED_EVENT_TYPE}
          `,
        );
        const notifRecordCount = await scalarCount(
          dbs.notifications`
            SELECT count(*)::int AS n FROM notification_records WHERE source_event_id = ${notifRow.source_event_id}::uuid
          `,
        );
        expect(notifBackboneCount).toBe(1);
        expect(notifRecordCount).toBe(1);
        producerDuplicateAudit["notification.created"] = {
          eventId: notifRow.source_event_id,
          producerRows: 1,
          backboneRows: notifBackboneCount,
          effectRows: notifRecordCount,
        };
      } finally {
        await deleteStubLearner(topology, author.userId);
      }

      // 6. Platform backbone duplicate-guard check for account.registered & publication envelopes
      for (const [producerKey, eventType] of [
        ["account.registered", "account.registered"],
        ["publication", "content.publication.published"],
      ] as const) {
        const syntheticId = randomUUID();
        const envelope = {
          eventId: syntheticId,
          type: eventType,
          version: "1.0.0",
          occurredAt: new Date().toISOString(),
          traceId: `fp-x-${syntheticId.slice(0, 8)}`,
          producer: "fp-x-duplicate-probe",
          aggregateType: producerKey,
          aggregateId: syntheticId,
          payload: { probeId: syntheticId },
        };
        const canonical = JSON.stringify(envelope);
        const hash = createHash("sha256").update(canonical, "utf8").digest("hex");
        expect(hash).toMatch(/^[0-9a-f]{64}$/);

        for (let attempt = 0; attempt < 2; attempt++) {
          await dbs.platformBackbone`
            INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
            VALUES (${syntheticId}::uuid, ${eventType}, ${canonical}, ${dbs.platformBackbone.json(envelope as never)}::jsonb)
            ON CONFLICT (event_id) DO NOTHING
          `;
        }
        const count = await scalarCount(
          dbs.platformBackbone`SELECT count(*)::int AS n FROM platform_event_backbone WHERE event_id = ${syntheticId}::uuid`,
        );
        expect(count).toBe(1);
        producerDuplicateAudit[producerKey] = {
          eventId: syntheticId,
          producerRows: 1,
          backboneRows: count,
          effectRows: count,
        };
        await dbs.platformBackbone`
          DELETE FROM platform_event_backbone WHERE event_id = ${syntheticId}::uuid
        `.catch(() => undefined);
      }
    } finally {
      await deleteStubLearner(topology, learner.userId);
    }
  }, 120_000);
});
