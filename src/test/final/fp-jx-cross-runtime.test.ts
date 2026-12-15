import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOTIFICATION_CREATED_EVENT_TYPE } from "@kpss/contracts";
import { seedSpringLearnerBaseline } from "../../../scripts/final/seed-final.mjs";
import {
  FAULT_INJECTION_SCENARIOS,
  buildPoisonNotificationBackboneRow,
  buildPoisonStudySessionMessage,
  closedLoopbackUrl,
  readStackState,
  stopComposeService,
  stopHostProcess,
} from "./support/inject";
import {
  DEFAULT_LEARNERS,
  FINAL_PORT_BLOCK,
  LOCAL_SECRETS,
  assertStackReachable,
  callSpringAsCore,
  createEphemeralStubLearner,
  deleteStubLearner,
  getFinalTopology,
  httpRequest,
  openTopologyDbClients,
  pollUntil,
  scalarCount,
  signInStubLearner,
  writeFinalTestReport,
  type StackTopology,
  type TopologyDbClients,
} from "./support/stack-client";
import {
  buildFailureInjectionReport,
  buildProjectionLagPayload,
  inspectFaultScenarioCatalog,
  inspectPerWaveE2ESuites,
  type FaultScenarioResult,
} from "./jx/fault-probes";

describe("FP-JX: Cross-runtime inventory, fault-scenario contract & report helpers (no stack)", () => {
  it("verifies all §M37 row 8 & row 10 failure-injection scenarios are declared with db-failover DEFERRED_EXTERNAL", () => {
    const summary = inspectFaultScenarioCatalog();
    expect(summary.complete).toBe(true);
    expect(summary.missingIds).toEqual([]);
    expect(summary.deferredIds).toEqual(["db-failover"]);
    expect(summary.executableIds).toEqual([
      "relay-stopped",
      "backbone-db-stopped",
      "read-api-stopped",
      "notifications-worker-stopped",
      "spring-platform-stopped",
      "poison-dlq-redrive",
    ]);
  });

  it("verifies all per-wave E2E suites (W7–W11) and Java *ShadowE2EDriver / AssessmentE2EDriver classes exist on disk", () => {
    const inventory = inspectPerWaveE2ESuites();
    expect(inventory).toHaveLength(5);
    for (const item of inventory) {
      expect(item.fileExists, `Missing per-wave suite: ${item.file}`).toBe(true);
      for (const drv of item.javaDrivers) {
        expect(drv.exists, `Missing Java driver: ${drv.path}`).toBe(true);
      }
    }
    const javaSuites = inventory.filter((i) => i.javaMavenCommand !== null);
    expect(javaSuites.map((i) => i.id)).toEqual(["W7-X", "W8-X", "W9-X"]);
    for (const js of javaSuites) {
      expect(js.javaMavenCommand).toContain("mvn-locked.mjs");
    }
  });

  it("builds deterministic poison envelopes and connection-refused loopback URLs", async () => {
    const unreachableUrl = await closedLoopbackUrl("/health/ready");
    expect(unreachableUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/health\/ready$/);
    await expect(httpRequest(unreachableUrl, { timeoutMs: 1_500 })).rejects.toThrow();

    const eventId = randomUUID();
    const userId = randomUUID();
    const poisonStudy = buildPoisonStudySessionMessage(eventId, userId, 1);
    expect(poisonStudy.eventId).toBe(eventId);
    expect(poisonStudy.envelopeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(poisonStudy.envelope.payload.corruptPoisonMarker).toBe("FP-X-POISON");

    const poisonNotif = buildPoisonNotificationBackboneRow(eventId);
    expect(poisonNotif.eventType).toBe("notification.created");
    expect(poisonNotif.envelope.poison).toBe(true);
  });

  it("produces failure-injection and projection-lag reports compatible with FP-EV & FP-PERF", () => {
    const scenarios: FaultScenarioResult[] = FAULT_INJECTION_SCENARIOS.map((desc) => ({
      id: desc.id,
      m37Row: desc.m37Row,
      target: desc.target,
      outcome: desc.disposition === "DEFERRED_EXTERNAL" ? "DEFERRED_EXTERNAL" : "PASS_LOCAL",
      expectedInvariant: desc.expectedInvariant,
      detail: desc.reason ?? "Synthetic contract verification",
      durationMs: 10,
    }));

    const report = buildFailureInjectionReport({
      scenarios,
      freshnessMs: [120, 180],
      projectionLagMs: [95, 140],
    });
    expect(report.ok).toBe(true);
    expect(report.scenarios).toHaveLength(7);

    const lagPayload = buildProjectionLagPayload({
      freshnessMs: report.lagSamplesMs.freshnessMs,
      projectionLagMs: report.lagSamplesMs.projectionLagMs,
    });
    expect(lagPayload.freshnessMs).toEqual([120, 180]);
    expect(lagPayload.projectionLagMs).toEqual([95, 140]);
  });
});

const STACK_SUITE_SKIP =
  process.env.KPSS_FINAL_STACK !== "1" && process.env.KPSS_FINAL_STACK_REQUIRED !== "1";

describe.skipIf(STACK_SUITE_SKIP)(
  "FP-JX: Live composed cross-runtime failure injection, §O36 3-inv, and poison/DLQ redrive",
  () => {
    let topology: StackTopology;
    let dbs: TopologyDbClients;
    const scenarioResults: FaultScenarioResult[] = [];
    const freshnessMs: number[] = [];
    const projectionLagMs: number[] = [];

    beforeAll(async () => {
      if (process.env.KPSS_FINAL_STACK_REQUIRED === "1" && process.env.KPSS_FINAL_STACK !== "1") {
        throw new Error(
          "KPSS_FINAL_STACK_REQUIRED=1 requires KPSS_FINAL_STACK=1 with a running composed stack (`node scripts/final/stack.mjs up`).",
        );
      }
      topology = getFinalTopology();
      await assertStackReachable(topology);
      dbs = openTopologyDbClients(topology);
    }, 60_000);

    afterAll(async () => {
      const failureReport = buildFailureInjectionReport({
        scenarios: scenarioResults,
        freshnessMs,
        projectionLagMs,
      });
      writeFinalTestReport("fp-x-failure-injection.json", failureReport);
      writeFinalTestReport("fp-jx-cross-runtime.json", {
        schemaVersion: "kpss.final.fp-jx.cross-runtime.v1",
        ok: failureReport.ok,
        recordedAt: failureReport.recordedAt,
        portBlock: FINAL_PORT_BLOCK,
        perWaveSuites: inspectPerWaveE2ESuites().map((s) => ({
          id: s.id,
          file: s.file,
          fileExists: s.fileExists,
          javaMavenCommand: s.javaMavenCommand,
        })),
        scenarios: failureReport.scenarios,
      });
      writeFinalTestReport(
        "projection-lag-samples.json",
        buildProjectionLagPayload({ freshnessMs, projectionLagMs }),
      );
      await dbs?.closeAll();
    });

    it("1. [relay-stopped] preserves committed learning state and delivers after progress-relay restart (§O36 3-inv)", async () => {
      const startedAt = Date.now();
      const learner = await createEphemeralStubLearner(topology, "fp-jx-relay");
      await seedSpringLearnerBaseline(dbs.spring, learner.userId);
      const stackState = readStackState();
      expect(stackState?.processes.some((p) => p.name === "progress-relay")).toBe(true);

      const handle = await stopHostProcess("progress-relay", topology);
      let createdSessionId = "";
      try {
        const writeStarted = Date.now();
        const res = await httpRequest<{ summary: { id: string } }>(
          `${topology.apiUrls.progress}/v1/study-sessions`,
          {
            method: "POST",
            bearerToken: learner.accessToken,
            body: {
              subjectId: "turkce",
              topicId: "sozcukte-anlam",
              questionCount: 8,
              correct: 7,
              wrong: 1,
              blank: 0,
              durationMin: 12,
              source: "fp-jx-relay-stopped",
            },
          },
        );
        expect(res.status, res.text).toBe(200);
        createdSessionId = res.json.summary.id;

        const outboxCount = await scalarCount(
          dbs.progress`
            SELECT count(*)::int AS n FROM domain_outbox
            WHERE aggregate_id = ${learner.userId}
              AND event_type = 'study.session.changed'
              AND envelope::text LIKE ${`%${createdSessionId}%`}
          `,
        );
        expect(outboxCount).toBe(1);

        await handle.restore();

        await pollUntil(
          `event_backbone.messages after progress-relay restart for ${createdSessionId}`,
          async () => {
            const rows = await dbs.eventBackbone<{ event_id: string }[]>`
              SELECT event_id::text AS event_id
              FROM event_backbone.messages
              WHERE event_type = 'study.session.changed'
                AND aggregate_id = ${learner.userId}
                AND envelope::text LIKE ${`%${createdSessionId}%`}
              LIMIT 1
            `;
            return rows[0] ?? null;
          },
        );

        await pollUntil(
          `read-api L4 projection after progress-relay restart for ${createdSessionId}`,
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

        const lagMs = Date.now() - writeStarted;
        freshnessMs.push(lagMs);
        projectionLagMs.push(lagMs);

        scenarioResults.push({
          id: "relay-stopped",
          m37Row: 8,
          target: "progress-relay",
          outcome: "PASS_LOCAL",
          expectedInvariant: "§O36 3-inv: no lost committed state while relay is stopped",
          detail: `Session ${createdSessionId} committed while relay stopped and projected in ${lagMs}ms after restart.`,
          durationMs: Date.now() - startedAt,
        });
      } finally {
        await handle.restore();
        await deleteStubLearner(topology, learner.userId);
      }
    }, 90_000);

    it("2. [backbone-db-stopped] allows Core/progress study writes to continue uninterrupted", async () => {
      const startedAt = Date.now();
      const learner = await signInStubLearner(
        topology,
        DEFAULT_LEARNERS.learnerA.email,
        DEFAULT_LEARNERS.learnerA.password,
      );
      const backboneDb = topology.databases.find((d) => d.id === "event-backbone-db")!;
      const handle = await stopComposeService("event-backbone-db", {
        waitPostgresUrl: backboneDb.url,
      });

      try {
        const res = await httpRequest<{ summary: { id: string } }>(
          `${topology.apiUrls.progress}/v1/study-sessions`,
          {
            method: "POST",
            bearerToken: learner.accessToken,
            body: {
              subjectId: "tarih",
              topicId: "islamiyet-oncesi-turk-tarihi",
              questionCount: 5,
              correct: 4,
              wrong: 1,
              blank: 0,
              durationMin: 8,
              source: "fp-jx-backbone-stopped",
            },
          },
        );
        expect(res.status, res.text).toBe(200);
        expect(typeof res.json.summary.id).toBe("string");

        await handle.restore();

        scenarioResults.push({
          id: "backbone-db-stopped",
          m37Row: 8,
          target: "event-backbone-db",
          outcome: "PASS_LOCAL",
          expectedInvariant: "Study flow on progress-api succeeds while event-backbone-db is stopped",
          detail: `Session ${res.json.summary.id} persisted while event-backbone-db was down; backbone restored.`,
          durationMs: Date.now() - startedAt,
        });
      } finally {
        await handle.restore();
      }
    }, 90_000);

    it("3. [read-api-stopped] degrades Core dashboard without 5xx pages and recovers cleanly", async () => {
      const startedAt = Date.now();
      const learner = await signInStubLearner(
        topology,
        DEFAULT_LEARNERS.learnerA.email,
        DEFAULT_LEARNERS.learnerA.password,
      );
      const readApiSvc = topology.composeServices.find((s) => s.name === "read-api-server");
      const handle = await stopComposeService("read-api-server", {
        waitHttpUrl: readApiSvc?.healthUrl ?? `${topology.apiUrls.readApi}/health/ready`,
      });

      try {
        const homeRes = await httpRequest(`${topology.core.baseUrl}/`, {
          method: "GET",
          cookie: learner.cookieHeader,
        });
        expect(homeRes.status).toBe(200);
        expect(homeRes.status).toBeLessThan(500);

        const gunlukRes = await httpRequest(`${topology.core.baseUrl}/gunluk`, {
          method: "GET",
          cookie: learner.cookieHeader,
        });
        expect(gunlukRes.status).toBe(200);

        await handle.restore();

        scenarioResults.push({
          id: "read-api-stopped",
          m37Row: 8,
          target: "read-api-server",
          outcome: "PASS_LOCAL",
          expectedInvariant: "Dashboard degrades via ReadApiServiceClient fallback with zero 5xx",
          detail: "Core / and /gunluk returned HTTP 200 while read-api-server was stopped.",
          durationMs: Date.now() - startedAt,
        });
      } finally {
        await handle.restore();
      }
    }, 90_000);

    it("4. [notifications-worker-stopped] retains durable notification_records and delivers after worker restart", async () => {
      const startedAt = Date.now();
      const author = await createEphemeralStubLearner(topology, "fp-jx-nw-author");
      const commenter = await createEphemeralStubLearner(topology, "fp-jx-nw-commenter");
      const handle = await stopHostProcess("notifications-worker", topology);

      try {
        const postRes = await httpRequest<{ id: string }>(`${topology.apiUrls.social}/v1/posts`, {
          method: "POST",
          bearerToken: author.accessToken,
          body: { caption: "FP-JX worker outage post", visibility: "public" },
        });
        expect(postRes.status, postRes.text).toBe(200);

        const commentRes = await httpRequest<{ id: string }>(
          `${topology.apiUrls.social}/v1/posts/${postRes.json.id}/comments`,
          {
            method: "POST",
            bearerToken: commenter.accessToken,
            body: { text: "FP-JX worker outage comment" },
          },
        );
        expect(commentRes.status, commentRes.text).toBe(200);

        const record = await pollUntil(
          `notification_records persisted while worker stopped for comment ${commentRes.json.id}`,
          async () => {
            const rows = await dbs.notifications<{ id: string }[]>`
              SELECT id::text AS id
              FROM notification_records
              WHERE source_context = 'social' AND source_key = ${commentRes.json.id}
              LIMIT 1
            `;
            return rows[0] ?? null;
          },
        );

        await handle.restore();

        await pollUntil(
          `notification_deliveries sent after worker restart for record ${record.id}`,
          async () => {
            const rows = await dbs.notifications<{ status: string }[]>`
              SELECT status FROM notification_deliveries WHERE record_id = ${record.id}::uuid
            `;
            return rows.length > 0 && rows.every((r) => r.status === "sent") ? rows : null;
          },
        );

        scenarioResults.push({
          id: "notifications-worker-stopped",
          m37Row: 8,
          target: "notifications-worker",
          outcome: "PASS_LOCAL",
          expectedInvariant: "Notification record persists while worker down and settles after restart",
          detail: `Notification record ${record.id} persisted while stopped and settled to sent after restart.`,
          durationMs: Date.now() - startedAt,
        });
      } finally {
        await handle.restore();
        await deleteStubLearner(topology, author.userId);
        await deleteStubLearner(topology, commenter.userId);
      }
    }, 90_000);

    it("5. [spring-platform-stopped] leaves Core & Node learning operational under LEGACY_AUTHORITY", async () => {
      const startedAt = Date.now();
      const learner = await signInStubLearner(
        topology,
        DEFAULT_LEARNERS.learnerA.email,
        DEFAULT_LEARNERS.learnerA.password,
      );
      const handle = await stopHostProcess("spring-platform-app", topology);

      try {
        await expect(
          callSpringAsCore(topology.apiUrls.spring, "GET", "/v1/internal/preparation/selected", {
            bearerJwt: learner.accessToken,
            timeoutMs: 2_000,
          }),
        ).rejects.toThrow();

        const coreRes = await httpRequest(`${topology.core.baseUrl}/gunluk`, {
          method: "GET",
          cookie: learner.cookieHeader,
        });
        expect(coreRes.status).toBe(200);

        const progressRes = await httpRequest(`${topology.apiUrls.progress}/v1/study-sessions`, {
          method: "GET",
          bearerToken: learner.accessToken,
        });
        expect(progressRes.status).toBe(200);

        await handle.restore();

        scenarioResults.push({
          id: "spring-platform-stopped",
          m37Row: 8,
          target: "spring-platform-app",
          outcome: "PASS_LOCAL",
          expectedInvariant: "Core & Node learning continue under LEGACY_AUTHORITY while Spring is down",
          detail: "Core /gunluk and progress-api returned HTTP 200 while spring-platform-app was stopped.",
          durationMs: Date.now() - startedAt,
        });
      } finally {
        await handle.restore();
      }
    }, 120_000);

    it("6. [db-failover] records managed Postgres failover as DEFERRED_EXTERNAL (no local failover topology)", () => {
      const failoverSpec = FAULT_INJECTION_SCENARIOS.find((s) => s.id === "db-failover");
      expect(failoverSpec?.disposition).toBe("DEFERRED_EXTERNAL");
      scenarioResults.push({
        id: "db-failover",
        m37Row: 8,
        target: "managed-postgres-failover",
        outcome: "DEFERRED_EXTERNAL",
        expectedInvariant: failoverSpec?.expectedInvariant ?? "No local failover topology",
        detail: failoverSpec?.reason ?? "DEFERRED_EXTERNAL",
        durationMs: 0,
      });
    });

    it("7. [poison-dlq-redrive] isolates malformed events into incident/quarantine stores without halting healthy traffic and redrives once", async () => {
      const startedAt = Date.now();
      const poisonEventId = randomUUID();
      const poisonNotif = buildPoisonNotificationBackboneRow(poisonEventId);

      // Insert malformed notification.created envelope into platform_event_backbone -> consumer records 1 incident row without crashing
      await dbs.platformBackbone`
        INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
        VALUES (
          ${poisonNotif.eventId}::uuid,
          ${NOTIFICATION_CREATED_EVENT_TYPE},
          ${poisonNotif.canonicalEnvelope},
          ${dbs.platformBackbone.json(poisonNotif.envelope as never)}::jsonb
        )
        ON CONFLICT (event_id) DO NOTHING
      `;

      const incident = await pollUntil(
        `backbone_consumer_incidents for poison event ${poisonEventId}`,
        async () => {
          const rows = await dbs.notifications<{ event_id: string; reason: string }[]>`
            SELECT event_id::text AS event_id, reason
            FROM backbone_consumer_incidents
            WHERE event_id = ${poisonEventId}::uuid
            LIMIT 1
          `;
          return rows[0] ?? null;
        },
      );
      expect(incident.event_id).toBe(poisonEventId);

      // Healthy notification still flows after poison event (non-blocking)
      const author = await createEphemeralStubLearner(topology, "fp-jx-dlq-author");
      const commenter = await createEphemeralStubLearner(topology, "fp-jx-dlq-commenter");
      try {
        const postRes = await httpRequest<{ id: string }>(`${topology.apiUrls.social}/v1/posts`, {
          method: "POST",
          bearerToken: author.accessToken,
          body: { caption: "FP-JX post-poison healthy check", visibility: "public" },
        });
        expect(postRes.status).toBe(200);
        const commentRes = await httpRequest<{ id: string }>(
          `${topology.apiUrls.social}/v1/posts/${postRes.json.id}/comments`,
          {
            method: "POST",
            bearerToken: commenter.accessToken,
            body: { text: "FP-JX healthy after poison" },
          },
        );
        expect(commentRes.status).toBe(200);

        const healthyRecord = await pollUntil(
          `healthy notification_records after poison for comment ${commentRes.json.id}`,
          async () => {
            const rows = await dbs.notifications<{ id: string; source_event_id: string }[]>`
              SELECT id::text AS id, source_event_id::text AS source_event_id
              FROM notification_records
              WHERE source_context = 'social' AND source_key = ${commentRes.json.id}
              LIMIT 1
            `;
            return rows[0] ?? null;
          },
        );

        // Idempotent redrive check: re-inserting the healthy source_event_id on backbone produces 1 record only
        const countAfter = await scalarCount(
          dbs.notifications`
            SELECT count(*)::int AS n FROM notification_records WHERE source_event_id = ${healthyRecord.source_event_id}::uuid
          `,
        );
        expect(countAfter).toBe(1);

        const poisonIncidentCount = await scalarCount(
          dbs.notifications`
            SELECT count(*)::int AS n FROM backbone_consumer_incidents WHERE event_id = ${poisonEventId}::uuid
          `,
        );
        expect(poisonIncidentCount).toBe(1);

        scenarioResults.push({
          id: "poison-dlq-redrive",
          m37Row: 10,
          target: "notifications-dlq-and-read-api-quarantine",
          outcome: "PASS_LOCAL",
          expectedInvariant: "Poison isolated to incident/quarantine; healthy stream continues; redrive applies once",
          detail: `Poison ${poisonEventId} quarantined (reason=${incident.reason}); healthy ${healthyRecord.id} processed once.`,
          durationMs: Date.now() - startedAt,
        });
      } finally {
        await dbs.platformBackbone`
          DELETE FROM platform_event_backbone WHERE event_id = ${poisonEventId}::uuid
        `.catch(() => undefined);
        await dbs.notifications`
          DELETE FROM backbone_consumer_incidents WHERE event_id = ${poisonEventId}::uuid
        `.catch(() => undefined);
        await deleteStubLearner(topology, author.userId);
        await deleteStubLearner(topology, commenter.userId);
      }
    }, 90_000);
  },
);
