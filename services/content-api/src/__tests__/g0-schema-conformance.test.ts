import { beforeAll, describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import {
  isDeliveryCatalogArtifact,
  isDeliveryManifest,
  isDeliveryPointer,
  isDeliverySecureGamePoolArtifact,
  isDeliveryTopicArtifact,
} from "@kpss/contracts";
import { loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import type { GenerationStoreView } from "../delivery/generation-store.js";
import type { DeliveryManifest, DeliveryPointer } from "../delivery/model.js";
import { BAKED_GENERATIONS_DIR, MANIFEST_FILE_NAME, POINTER_FILE_NAME } from "../delivery/pointer.js";

/**
 * W6-D (WAVE6_EXECUTION_BRIEF §4 W6-D "Tests") — after the `model.ts` hand-off (the store model is now re-exports of the
 * generated `@kpss/contracts` types), the committed g0 still conforms to the REGISTERED `content-delivery.v1` schema:
 * the manifest, the pointer, every manifest entry and every artifact (public and secure) validate under Ajv, and the
 * strict runtime predicates of `content-delivery-contracts.ts` (which also check the entry order) accept them.
 */

const SCHEMA_ID = "https://contracts.kpss-os.dev/schema/shared/content-delivery.v1.json";
const G0_DIR = path.join(BAKED_GENERATIONS_DIR, "000000");
const ARTIFACT_DEF = {
  catalog: "DeliveryCatalogArtifact",
  topic: "DeliveryTopicArtifact",
  secure_game_pool: "DeliverySecureGamePoolArtifact",
  ke_content_version: "KeContentVersionDeliveryArtifact",
  learner_question: "LearnerQuestionDeliveryArtifact",
} as const;
const PREDICATE: Partial<Record<keyof typeof ARTIFACT_DEF, (v: unknown) => boolean>> = {
  catalog: isDeliveryCatalogArtifact,
  topic: isDeliveryTopicArtifact,
  secure_game_pool: isDeliverySecureGamePoolArtifact,
};

type Validate = ((v: unknown) => boolean) & { errors?: unknown };

describe("W6-D g0 schema conformance (content-delivery.v1, after the model.ts hand-off)", () => {
  let get: (def: string) => Validate;
  let view: GenerationStoreView;
  let manifest: DeliveryManifest;
  let pointer: DeliveryPointer;

  beforeAll(async () => {
    const reg = (await loadRegistry()) as { modules: Array<{ id: string; doc: object }> };
    expect(reg.modules.some((m) => m.id === SCHEMA_ID), "content-delivery.v1 is registered (W6-C)").toBe(true);
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    for (const mod of reg.modules) ajv.addSchema(mod.doc);
    get = (def: string) => {
      const v = ajv.getSchema(`${SCHEMA_ID}#/$defs/${def}`) as Validate | undefined;
      if (!v) throw new Error(`content-delivery.v1 has no $defs/${def}`);
      return v;
    };
    view = (await loadCurrentGeneration(BAKED_GENERATIONS_DIR)).view;
    manifest = JSON.parse(await readFile(path.join(G0_DIR, MANIFEST_FILE_NAME), "utf8")) as DeliveryManifest;
    pointer = JSON.parse(await readFile(path.join(BAKED_GENERATIONS_DIR, POINTER_FILE_NAME), "utf8")) as DeliveryPointer;
  });

  const expectValid = (validate: Validate, value: unknown, what: string) => {
    expect(validate(value), `${what}: ${JSON.stringify(validate.errors)}`).toBe(true);
  };

  it("the manifest and the pointer validate (Ajv + the strict runtime predicates)", () => {
    expectValid(get("DeliveryManifest"), manifest, MANIFEST_FILE_NAME);
    expectValid(get("DeliveryPointer"), pointer, POINTER_FILE_NAME);
    expect(isDeliveryManifest(manifest)).toBe(true);
    expect(isDeliveryPointer(pointer)).toBe(true);
    expect(pointer.generationSequence).toBe(0);
    expect(manifest.origin).toBe("STUDY_CONTENT_BASELINE");
  });

  it("every manifest entry and every artifact it names (public and secure) validate", async () => {
    let artifacts = 0;
    for (const entry of manifest.entries) {
      expectValid(get("DeliveryManifestEntry"), entry, `entry ${entry.artifactKind}/${entry.logicalKey}`);
      expect(entry.status, entry.logicalKey).toBe("READY");
      const folder = entry.visibility === "public" ? "artifacts" : "secure";
      const body = JSON.parse(await readFile(path.join(G0_DIR, folder, `${entry.artifactKey}.json`), "utf8")) as unknown;
      expectValid(get(ARTIFACT_DEF[entry.artifactKind]), body, `${entry.artifactKind} ${entry.logicalKey}`);
      const predicate = PREDICATE[entry.artifactKind];
      expect(predicate, `a runtime predicate exists for ${entry.artifactKind}`).toBeDefined();
      expect(predicate!(body), `${entry.artifactKind} ${entry.logicalKey} runtime predicate`).toBe(true);
      // the loaded (verified) store view serves the same bytes
      expect(view.getArtifact(entry.artifactKey!)?.body).toEqual(body);
      artifacts += 1;
    }
    // g0 = 1 catalog + 64 topics + 1 secure pool; every file on disk is named by the manifest
    expect(artifacts).toBe(66);
    const onDisk = (await readdir(path.join(G0_DIR, "artifacts"))).length + (await readdir(path.join(G0_DIR, "secure"))).length;
    expect(onDisk).toBe(66);
  });

  it("the schema bites on a shape drift (extra member, secure kind made public)", () => {
    const pool = manifest.entries.find((e) => e.artifactKind === "secure_game_pool")!;
    expect(get("DeliveryManifestEntry")({ ...pool, visibility: "public" })).toBe(false);
    expect(get("DeliveryPointer")({ ...pointer, extra: true })).toBe(false);
    expect(get("DeliveryManifest")({ ...manifest, generationId: view.generationId })).toBe(false);
  });
});
