/**
 * W10-D — the published-plane lexical index (WAVE10 §4 W10-D "Index"):
 *  - Turkish-casefold-aware, locale-independent normalisation;
 *  - a deterministic golden ranking over a fixture generation;
 *  - 304 → no rebuild; a new ETag → exactly one build and one swap;
 *  - a mid-build failure (transient or a refusal) → generation N still served.
 */

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { keCanonicalJson } from "@kpss/contracts";

import type { ArtifactFetchResult, ContentDeliveryClient, ManifestFetchResult } from "../retrieval/content-delivery-client.js";
import { buildLexicalIndex, clampLimit, queryTerms } from "../retrieval/lexical-index.js";
import { createPublishedPlaneRetrieval } from "../retrieval/published-plane-retrieval.js";
import { foldTurkish, stemOf, tokenize } from "../retrieval/text.js";

// ---------------------------------------------------------------------------------------------------------------------
// Fixture generation
// ---------------------------------------------------------------------------------------------------------------------

const keyOf = (body: unknown): string => createHash("sha256").update(keCanonicalJson(body), "utf8").digest("hex");

interface FixtureArtifact {
  readonly artifactKind: string;
  readonly logicalKey: string;
  readonly body: unknown;
}

interface FixtureGeneration {
  readonly generationId: string;
  readonly manifest: Record<string, unknown>;
  readonly artifacts: Map<string, unknown>;
}

function topic(slug: string, title: string, subjectSlug: string, sections: [string, string][]): FixtureArtifact {
  return {
    artifactKind: "topic",
    logicalKey: slug,
    body: {
      slug,
      title,
      subjectSlug,
      subjectLabel: subjectSlug,
      itemCount: sections.length,
      sections: sections.map(([sectionTitle, rule], i) => ({ step: i + 1, title: sectionTitle, rule })),
    },
  };
}

const CATALOG: FixtureArtifact = {
  artifactKind: "catalog",
  logicalKey: "catalog",
  body: {
    contentVersion: { version: "1.0.0", revision: "rev-00000001", totalQuestions: 0, totalTopics: 3 },
    totalItems: 0,
    totalTopics: 3,
    subjects: [
      { slug: "tarih", label: "Tarih", itemCount: 0, topics: [{ slug: "trablusgarp-balkan", title: "Trablusgarp ve Balkan Savaşları", itemCount: 0 }] },
      { slug: "cografya", label: "Coğrafya", itemCount: 0, topics: [{ slug: "iklim", title: "Türkiye'nin İklimi", itemCount: 0 }] },
      { slug: "vatandaslik", label: "Vatandaşlık", itemCount: 0, topics: [{ slug: "anayasa", title: "1982 Anayasası", itemCount: 0 }] },
    ],
  },
};

const TOPICS: FixtureArtifact[] = [
  topic("anayasa", "1982 Anayasası", "vatandaslik", [
    ["Yasama", "Yasama yetkisi Türkiye Büyük Millet Meclisi'nindir ve devredilemez."],
    ["Yürütme", "Yürütme yetkisi ve görevi Cumhurbaşkanı tarafından kullanılır."],
  ]),
  topic("iklim", "Türkiye'nin İklimi", "cografya", [
    ["Akdeniz İklimi", "Yazları sıcak ve kurak, kışları ılık ve yağışlıdır."],
    ["Karadeniz İklimi", "Her mevsim yağışlıdır; yaz ile kış arasında sıcaklık farkı azdır."],
  ]),
  topic("trablusgarp-balkan", "Trablusgarp ve Balkan Savaşları", "tarih", [
    ["Trablusgarp Savaşı", "1911-1912 Trablusgarp Savaşı'nda Osmanlı İTALYA'ya karşı savaşmış ve Kuzey Afrika'daki son toprağını kaybetmiştir."],
    ["Balkan Savaşları", "I. Balkan Savaşı'nda Osmanlı Edirne'yi kaybetmiş, II. Balkan Savaşı'nda Edirne'yi geri almıştır."],
  ]),
];

function generation(sequence: number, artifacts: readonly FixtureArtifact[]): FixtureGeneration {
  const sorted = [...artifacts].sort((a, b) =>
    a.artifactKind === b.artifactKind ? (a.logicalKey < b.logicalKey ? -1 : 1) : a.artifactKind < b.artifactKind ? -1 : 1,
  );
  const entries = sorted.map((a) => ({
    artifactKind: a.artifactKind,
    logicalKey: a.logicalKey,
    visibility: "public",
    artifactKey: keyOf(a.body),
    sourceVersionId: null,
    sourcePublishSequence: null,
    sourceContentHash: null,
    projectionVersion: null,
    status: "READY",
    heldReason: null,
  }));
  const generationId = `g${sequence}-${keyOf(entries).slice(0, 12)}`;
  const manifest = {
    generationId,
    generationSequence: sequence,
    createdAt: "1970-01-01T00:00:00.000Z",
    origin: "STUDY_CONTENT_BASELINE",
    studyContentRevision: "rev-00000001",
    entries,
  };
  return { generationId, manifest, artifacts: new Map(sorted.map((a) => [keyOf(a.body), a.body])) };
}

/** An in-process ContentDeliveryClient over a switchable fixture generation; honours If-None-Match like W6-F. */
class FakeDeliveryClient implements ContentDeliveryClient {
  readonly manifestCalls: (string | null)[] = [];
  readonly artifactCalls: string[] = [];
  down = false;
  /** Artifact keys answered `unavailable` (a transient mid-build failure). */
  readonly unavailableKeys = new Set<string>();
  /** Artifact keys whose body is replaced (a tampered artifact). */
  readonly tampered = new Map<string, unknown>();

  constructor(public current: FixtureGeneration) {}

  async getManifest(ifNoneMatch: string | null): Promise<ManifestFetchResult> {
    this.manifestCalls.push(ifNoneMatch);
    if (this.down) return { kind: "unavailable", reason: "network" };
    const etag = `"${this.current.generationId}"`;
    if (ifNoneMatch === etag) return { kind: "not_modified" };
    return { kind: "manifest", etag, body: structuredClone(this.current.manifest) };
  }

  async getArtifact(artifactKey: string): Promise<ArtifactFetchResult> {
    this.artifactCalls.push(artifactKey);
    if (this.down || this.unavailableKeys.has(artifactKey)) return { kind: "unavailable", reason: "network" };
    if (this.tampered.has(artifactKey)) return { kind: "artifact", body: structuredClone(this.tampered.get(artifactKey)) };
    const body = this.current.artifacts.get(artifactKey);
    if (body === undefined) return { kind: "unavailable", reason: "status" };
    return { kind: "artifact", body: structuredClone(body) };
  }
}

const G1 = generation(1, [CATALOG, ...TOPICS]);
const G2_EXTRA = topic("iklim-tipleri", "İklim Tipleri", "cografya", [["Karasal İklim", "Yazları sıcak ve kurak, kışları soğuk ve kar yağışlıdır."]]);
const G2 = generation(2, [CATALOG, ...TOPICS, G2_EXTRA]);

// ---------------------------------------------------------------------------------------------------------------------

describe("W10-D text normalisation (Turkish casefold, locale-independent)", () => {
  it("folds the dotted / dotless capitals and the Turkish letters to one key", () => {
    expect(foldTurkish("İTALYA")).toBe("italya");
    expect(foldTurkish("ITALYA")).toBe("italya");
    expect(foldTurkish("Italya")).toBe(foldTurkish("italya"));
    expect(foldTurkish("ISPARTA")).toBe(foldTurkish("ısparta"));
    expect(foldTurkish("Işık ŞEHİR Güneş Öğün Çağ")).toBe("isik sehir gunes ogun cag");
    // plain toLowerCase would leave a combining dot on İ; the fold never does
    expect(foldTurkish("İ")).toBe("i");
    expect(foldTurkish("İ").length).toBe(1);
  });

  it("tokenises on non-letters, splits apostrophe suffixes and drops stop words and 1-char tokens", () => {
    expect(tokenize("Trablusgarp Savaşı'nda ve I. Balkan Savaşı")).toEqual(["trablusgarp", "savasi", "nda", "balkan", "savasi"]);
    expect(tokenize("bu bir ve")).toEqual([]);
    expect(stemOf("savaslari")).toBe("savas");
    expect(stemOf("ab")).toBeNull();
  });

  it("bounds the query terms and the limit", () => {
    expect(queryTerms("balkan balkan Balkan BALKAN")).toEqual(["balkan"]);
    expect(queryTerms(Array.from({ length: 100 }, (_, i) => `kelime${i}`).join(" "))).toHaveLength(32);
    expect(clampLimit(0)).toBe(0);
    expect(clampLimit(-3)).toBe(0);
    expect(clampLimit(2.5)).toBe(0);
    expect(clampLimit(999)).toBe(20);
  });
});

describe("W10-D lexical index — golden ranking", () => {
  async function readyPort() {
    const port = createPublishedPlaneRetrieval({ client: new FakeDeliveryClient(G1), pollMs: 60_000 });
    expect((await port.refresh()).kind).toBe("swapped");
    return port;
  }

  const snippetsOf = async (port: Awaited<ReturnType<typeof readyPort>>, text: string, limit = 3) => {
    const result = await port.search({ text, limit });
    expect(result.degraded).toBeUndefined();
    return result.hits!.map((h) => h.snippet.split(":")[0]);
  };

  it("pins the ranking of fixed queries (deterministic across runs)", async () => {
    const port = await readyPort();
    const golden: Record<string, string[]> = {
      "İtalya ile savaş": [
        "Trablusgarp ve Balkan Savaşları — Trablusgarp Savaşı",
        "Trablusgarp ve Balkan Savaşları — Balkan Savaşları",
        "Tarih",
      ],
      "balkan savasi edirne": [
        "Trablusgarp ve Balkan Savaşları — Balkan Savaşları",
        "Trablusgarp ve Balkan Savaşları — Trablusgarp Savaşı",
        "Tarih",
      ],
      "AKDENİZ iklimi yağış": [
        "Türkiye'nin İklimi — Akdeniz İklimi",
        "Türkiye'nin İklimi — Karadeniz İklimi",
        "Coğrafya",
      ],
      "yasama yetkisi kimindir": [
        "1982 Anayasası — Yasama",
        "1982 Anayasası — Yürütme",
      ],
    };
    for (const [query, expected] of Object.entries(golden)) {
      expect(await snippetsOf(port, query), query).toEqual(expected);
      // a second run answers identically
      expect(await snippetsOf(port, query), query).toEqual(expected);
    }
  });

  it("the casefold makes upper / lower / ASCII-typed queries rank identically", async () => {
    const port = await readyPort();
    const a = await port.search({ text: "TRABLUSGARP SAVAŞI", limit: 5 });
    const b = await port.search({ text: "trablusgarp savasi", limit: 5 });
    expect(a).toEqual(b);
    expect(a.hits!.length).toBeGreaterThan(0);
  });

  it("hits carry the generation and the artifact key; snippets are bounded; no match → no hits", async () => {
    const port = await readyPort();
    const result = await port.search({ text: "anayasa", limit: 20 });
    for (const hit of result.hits!) {
      expect(hit.generationId).toBe(G1.generationId);
      expect(G1.artifacts.has(hit.artifactKey)).toBe(true);
      expect(hit.snippet.length).toBeLessThanOrEqual(600);
    }
    expect(await port.search({ text: "zzzz qqqq", limit: 3 })).toEqual({ hits: [] });
    expect(await port.search({ text: "anayasa", limit: 0 })).toEqual({ hits: [] });
  });

  it("documents keep subject / topic / kind metadata and the metadata filters bite", () => {
    const index = buildLexicalIndex(
      "g9-000000000000",
      [
        { artifactKey: "a".repeat(64), artifactKind: "topic", subject: "tarih", topic: "t1", text: "Osmanlı savaş" },
        { artifactKey: "b".repeat(64), artifactKind: "catalog", subject: "cografya", topic: null, text: "savaş haritası" },
        { artifactKey: "c".repeat(64), artifactKind: "topic", subject: "tarih", topic: "t2", text: "   " },
      ],
      3,
    );
    expect(index.documentCount).toBe(2);
    expect(index.documents.map((d) => [d.subject, d.topic, d.artifactKind])).toEqual([
      ["tarih", "t1", "topic"],
      ["cografya", null, "catalog"],
    ]);
    expect(index.search({ text: "savaş", limit: 5 })).toHaveLength(2);
    expect(index.search({ text: "savaş", limit: 5, subject: "tarih" }).map((h) => h.document.topic)).toEqual(["t1"]);
    expect(index.search({ text: "savaş", limit: 5, artifactKind: "catalog" }).map((h) => h.document.subject)).toEqual(["cografya"]);
  });
});

describe("W10-D poll and swap", () => {
  it("304 → no rebuild: the second refresh sends the ETag, gets not_modified and fetches no artifact", async () => {
    const client = new FakeDeliveryClient(G1);
    const port = createPublishedPlaneRetrieval({ client, pollMs: 60_000 });
    expect(await port.refresh()).toMatchObject({ kind: "swapped", generationId: G1.generationId, artifactCount: 4 });
    const fetched = client.artifactCalls.length;
    expect(fetched).toBe(4);
    expect(await port.refresh()).toEqual({ kind: "not_modified" });
    expect(await port.refresh()).toEqual({ kind: "not_modified" });
    expect(client.manifestCalls).toEqual([null, `"${G1.generationId}"`, `"${G1.generationId}"`]);
    expect(client.artifactCalls.length).toBe(fetched);
    expect(port.status()).toMatchObject({ state: "RETRIEVAL_INDEX_READY", generationId: G1.generationId });
  });

  it("a new ETag → exactly one build and one swap; the new generation's content becomes searchable", async () => {
    const client = new FakeDeliveryClient(G1);
    const port = createPublishedPlaneRetrieval({ client, pollMs: 60_000 });
    await port.refresh();
    expect((await port.search({ text: "karasal", limit: 3 })).hits).toEqual([]);
    client.current = G2;
    const before = client.artifactCalls.length;
    const [first, joined] = await Promise.all([port.refresh(), port.refresh()]); // single-flight: one build
    expect(first).toMatchObject({ kind: "swapped", generationId: G2.generationId, artifactCount: 5 });
    expect(joined).toBe(first);
    expect(client.artifactCalls.length - before).toBe(5);
    expect(await port.refresh()).toEqual({ kind: "not_modified" });
    const hits = (await port.search({ text: "karasal", limit: 3 })).hits!;
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ generationId: G2.generationId, artifactKey: keyOf(G2_EXTRA.body) });
  });

  it("a mid-build transient failure → N still served, retried on the next poll, then swapped", async () => {
    const client = new FakeDeliveryClient(G1);
    const port = createPublishedPlaneRetrieval({ client, pollMs: 60_000 });
    await port.refresh();
    client.current = G2;
    client.unavailableKeys.add(keyOf(G2_EXTRA.body));
    expect(await port.refresh()).toEqual({ kind: "unavailable" });
    const during = await port.search({ text: "balkan", limit: 3 });
    expect(during.hits!.length).toBeGreaterThan(0);
    for (const hit of during.hits!) expect(hit.generationId).toBe(G1.generationId);
    expect(port.status()).toMatchObject({ state: "RETRIEVAL_INDEX_READY", generationId: G1.generationId, lastIncident: null });
    // not decided: the next poll re-requests G2 (sends G1's ETag, not G2's) and completes it
    client.unavailableKeys.clear();
    expect(await port.refresh()).toMatchObject({ kind: "swapped", generationId: G2.generationId });
    expect(client.manifestCalls.slice(-2)).toEqual([`"${G1.generationId}"`, `"${G1.generationId}"`]);
  });

  it("a mid-build refusal (tampered artifact) → N still served, one incident, the refused ETag not retried", async () => {
    const client = new FakeDeliveryClient(G1);
    const incidents: unknown[] = [];
    const port = createPublishedPlaneRetrieval({ client, pollMs: 60_000, onIncident: (i) => incidents.push(i) });
    await port.refresh();
    client.current = G2;
    const extraKey = keyOf(G2_EXTRA.body);
    client.tampered.set(extraKey, { ...(G2_EXTRA.body as object), title: "değiştirilmiş" });
    expect(await port.refresh()).toEqual({ kind: "refused", generationId: G2.generationId, code: "ARTIFACT_HASH_MISMATCH" });
    expect(incidents).toEqual([{ code: "ARTIFACT_HASH_MISMATCH", generationId: G2.generationId, artifactKey: extraKey }]);
    expect(port.status()).toMatchObject({ generationId: G1.generationId, lastIncident: incidents[0] });
    expect((await port.search({ text: "balkan", limit: 1 })).hits![0].generationId).toBe(G1.generationId);
    const fetched = client.artifactCalls.length;
    expect(await port.refresh()).toEqual({ kind: "not_modified" });
    expect(client.artifactCalls.length).toBe(fetched);
    expect(incidents).toHaveLength(1);
  });

  it("start() refreshes once and polls on the interval; stop() ends polling; constructing makes no request", async () => {
    const client = new FakeDeliveryClient(G1);
    const port = createPublishedPlaneRetrieval({ client, pollMs: 25 });
    expect(client.manifestCalls).toHaveLength(0);
    port.start();
    port.start(); // idempotent
    await new Promise((resolve) => setTimeout(resolve, 250));
    port.stop();
    const calls = client.manifestCalls.length;
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(port.status().state).toBe("RETRIEVAL_INDEX_READY");
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(client.manifestCalls.length).toBe(calls);
  });
});
