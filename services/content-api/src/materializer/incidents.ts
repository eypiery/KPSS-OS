/**
 * W6-M — materializer incident records (WAVE6_EXECUTION_BRIEF §2 T4: "Incidents go to `<root>/incidents/<iso>-<kind>.json`;
 * on any incident the run halts with exit 3 and seals nothing").
 *
 * A record names WHAT failed and WHERE (event type / event id / version id / JSON paths / codes); it never carries an
 * artifact body, an owner response, a credential or a URL. File name: `<iso>-<kind>.json` where `<iso>` is the UTC
 * detection time with `:` replaced by `-` (a `:` is not a valid Windows file-name character), plus a numeric suffix when
 * the name is taken. Files are created exclusively (`wx`), never overwritten.
 */

import { mkdir, open } from "node:fs/promises";
import path from "node:path";

export const INCIDENTS_DIR_NAME = "incidents" as const;
export const MATERIALIZER_INCIDENT_VERSION = "content-delivery.materializer-incident.v1" as const;

export const MATERIALIZER_INCIDENT_KINDS = [
  "CURRENT_GENERATION_INVALID",
  "ENVELOPE_INVALID",
  "BACKBONE_TRANSACTION_TOO_LARGE",
  "VERSION_CONFLICT",
  "OWNER_NOT_FOUND",
  "OWNER_INTEGRITY_FAILURE",
  "RESPONSE_INVALID",
  "IDENTITY_MISMATCH",
  "CONTENT_HASH_MISMATCH",
  "DELIVERY_HASH_MISMATCH",
  "LEAK_SCAN_HIT",
  "VISIBILITY_VIOLATION",
  "READY_DEMOTED",
  "SEAL_FAILED",
] as const;
export type MaterializerIncidentKind = (typeof MATERIALIZER_INCIDENT_KINDS)[number];

export interface MaterializerIncident {
  readonly kind: MaterializerIncidentKind;
  readonly detail: string;
  readonly eventType?: string | null;
  readonly eventId?: string | null;
  readonly versionId?: string | null;
}

export interface MaterializerIncidentRecord extends Required<MaterializerIncident> {
  readonly incidentVersion: typeof MATERIALIZER_INCIDENT_VERSION;
  readonly detectedAt: string;
  /** The generation the run started from (null when it could not be determined). */
  readonly currentGenerationId: string | null;
}

export class MaterializerIncidentError extends Error {
  constructor(readonly incident: MaterializerIncident) {
    super(`${incident.kind}: ${incident.detail}`);
    this.name = "MaterializerIncidentError";
  }
}

/** Writes one incident record under `<root>/incidents/`; returns its path. */
export async function writeIncident(
  root: string,
  incident: MaterializerIncident,
  currentGenerationId: string | null,
  now: Date = new Date(),
): Promise<string> {
  const dir = path.join(root, INCIDENTS_DIR_NAME);
  await mkdir(dir, { recursive: true });
  const record: MaterializerIncidentRecord = {
    incidentVersion: MATERIALIZER_INCIDENT_VERSION,
    kind: incident.kind,
    detectedAt: now.toISOString(),
    currentGenerationId,
    eventType: incident.eventType ?? null,
    eventId: incident.eventId ?? null,
    versionId: incident.versionId ?? null,
    detail: incident.detail.slice(0, 2_000),
  };
  const stem = `${now.toISOString().replace(/:/g, "-")}-${incident.kind}`;
  for (let attempt = 0; attempt < 1_000; attempt++) {
    const file = path.join(dir, attempt === 0 ? `${stem}.json` : `${stem}-${attempt}.json`);
    try {
      const handle = await open(file, "wx");
      try {
        await handle.writeFile(`${JSON.stringify(record, null, 2)}\n`, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      return file;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
  }
  throw new Error("could not allocate an incident file name");
}
