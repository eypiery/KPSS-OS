/**
 * W6-F — the version-keyed delivery routes (WAVE6_EXECUTION_BRIEF §4 W6-F, roadmap §M16 step 3; §2 T1, T2, T5, T6; §1
 * C8, C14, C15; D-W6-13). Registered by W6-D's `routes/index.ts` as `registerDeliveryRoutes(server, { generations })`.
 *
 *   GET /v1/content/manifest                          Class B — the PUBLIC projection of the served manifest: only READY
 *                                                     public entries (no secure entry, no HELD entry, no backbone cursor);
 *                                                     ETag `"<generationId>"`.
 *   GET /v1/content/artifacts/:artifactKey            Class D — one READY public artifact, its exact canonical bytes
 *                                                     (sha256 of the body = the key); ETag `"sha256-<key>"`. Secure
 *                                                     (`secure_game_pool`, `learner_question`), HELD, unknown or malformed
 *                                                     keys → the SAME 404 `no-store` (never 403; no oracle).
 *   GET /v1/content/content-versions/:contentVersionId Class B — the READY public `ke_content_version` artifact of that
 *                                                     KE content version in the served generation; ETag
 *                                                     `"sha256-<artifactKey>"`.
 *
 * No question-version route exists in Wave 6 (D-W6-13): `learner_question` entries are secure, so their keys answer 404
 * like any secure key. Every route reads only A's `GenerationStoreSource`; `current()` null → 503 `no-store` (never an
 * empty manifest). Headers per the one cache policy (`delivery/http/cache-policy.ts`), returned as Web `Response`s.
 *
 * Imports: the store port types, the store's canonical-JSON helper and the cache policy only — no backbone, Spring, Core
 * or database client (`delivery-routes.test.ts` pins this statically).
 */

import type { HttpServer, RequestContext } from "@kpss/service-core";
import { canonicalText } from "../delivery/artifact-key.js";
import type {
  DeliveryRouteDeps,
  GenerationStoreSource,
  GenerationStoreView,
  RegisterDeliveryRoutes,
} from "../delivery/generation-store.js";
import type { DeliveryManifestEntry, DeliveryManifestOrigin } from "../delivery/model.js";
import {
  CACHE_CONTROL_IMMUTABLE,
  CACHE_CONTROL_REVALIDATE,
  artifactEtag,
  conditionalTextResponse,
  generationEtag,
  noStoreNotFoundResponse,
  noStoreUnavailableResponse,
} from "../delivery/http/cache-policy.js";

/** The exact route templates this module registers (W6-D's `content-api.test.ts` `DELIVERY_ROUTES`). */
export const DELIVERY_ROUTE_PATHS = {
  manifest: "/v1/content/manifest",
  artifact: "/v1/content/artifacts/:artifactKey",
  contentVersion: "/v1/content/content-versions/:contentVersionId",
} as const;

/** The public projection of a sealed manifest served by `GET /v1/content/manifest`. */
export interface PublicDeliveryManifest {
  generationId: string;
  generationSequence: number;
  createdAt: string;
  origin: DeliveryManifestOrigin;
  studyContentRevision: string | null;
  /** READY public entries only, in manifest order (artifactKind, logicalKey); each a valid `DeliveryManifestEntry`. */
  entries: DeliveryManifestEntry[];
}

const ARTIFACT_NOT_FOUND = "Artefakt bulunamadı.";
const CONTENT_VERSION_NOT_FOUND = "İçerik sürümü bulunamadı.";

function isServablePublicEntry(entry: Readonly<DeliveryManifestEntry>): boolean {
  return entry.visibility === "public" && entry.status === "READY" && entry.artifactKey !== null;
}

/** The public manifest projection of a view (pure). */
export function projectPublicManifest(view: GenerationStoreView): PublicDeliveryManifest {
  const entries: DeliveryManifestEntry[] = [];
  for (const entry of view.manifest.entries) {
    if (!isServablePublicEntry(entry)) continue;
    // listed only when the store would actually serve the key as public (never a key the artifact route 404s)
    const artifact = view.getArtifact(entry.artifactKey!);
    if (!artifact || artifact.visibility !== "public") continue;
    entries.push({ ...entry });
  }
  return {
    generationId: view.generationId,
    generationSequence: view.generationSequence,
    createdAt: view.manifest.createdAt,
    origin: view.manifest.origin,
    studyContentRevision: view.manifest.sources.studyContentRevision,
    entries,
  };
}

/** Canonical text of each view's projection, computed once per loaded generation (views are immutable). */
const manifestTextCache = new WeakMap<GenerationStoreView, string>();

function publicManifestText(view: GenerationStoreView): string {
  let text = manifestTextCache.get(view);
  if (text === undefined) {
    text = canonicalText(projectPublicManifest(view));
    manifestTextCache.set(view, text);
  }
  return text;
}

function ifNoneMatch(ctx: RequestContext): string | string[] | undefined {
  return ctx.req.headers["if-none-match"];
}

function withView(generations: GenerationStoreSource, handle: (view: GenerationStoreView, ctx: RequestContext) => Response) {
  return (ctx: RequestContext): Response => {
    const view = generations.current();
    if (!view) return noStoreUnavailableResponse();
    return handle(view, ctx);
  };
}

/** A's seam (`RegisterDeliveryRoutes`, delivery/generation-store.ts), typed against it so a signature drift fails typecheck. */
export const registerDeliveryRoutes: RegisterDeliveryRoutes = (server: HttpServer, deps: DeliveryRouteDeps): void => {
  const { generations } = deps;

  server.get(
    DELIVERY_ROUTE_PATHS.manifest,
    withView(generations, (view, ctx) =>
      conditionalTextResponse(ifNoneMatch(ctx), publicManifestText(view), CACHE_CONTROL_REVALIDATE, generationEtag(view.generationId)),
    ),
  );

  server.get(
    DELIVERY_ROUTE_PATHS.artifact,
    withView(generations, (view, ctx) => {
      const artifact = view.getArtifact(ctx.params?.artifactKey ?? "");
      if (!artifact || artifact.visibility !== "public") return noStoreNotFoundResponse(ARTIFACT_NOT_FOUND);
      return conditionalTextResponse(ifNoneMatch(ctx), artifact.canonicalText, CACHE_CONTROL_IMMUTABLE, artifactEtag(artifact.artifactKey));
    }),
  );

  server.get(
    DELIVERY_ROUTE_PATHS.contentVersion,
    withView(generations, (view, ctx) => {
      const resolved = view.resolve("ke_content_version", ctx.params?.contentVersionId ?? "");
      if (!resolved || !isServablePublicEntry(resolved.entry) || resolved.artifact.visibility !== "public") {
        return noStoreNotFoundResponse(CONTENT_VERSION_NOT_FOUND);
      }
      const { artifact } = resolved;
      return conditionalTextResponse(ifNoneMatch(ctx), artifact.canonicalText, CACHE_CONTROL_REVALIDATE, artifactEtag(artifact.artifactKey));
    }),
  );
};
