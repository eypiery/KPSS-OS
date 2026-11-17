/**
 * W6-M — the owner-fetch PORT of the materializer (WAVE6_EXECUTION_BRIEF §2 T3, T5; §3.3 "M and S/T are independent in
 * R2"; §4 W6-M). The real adapter is `published-version-http-client.ts` (the W6-S / W6-T internal GET routes); tests
 * inject a fake. The port returns the RAW response body (`unknown`): every check of it is `verify.ts`'s job, so a fake
 * source and the HTTP adapter are verified by exactly the same code.
 *
 * Outcome vocabulary (one per fetch):
 *   - `OK`               200 with a JSON body (still unverified);
 *   - `NOT_DELIVERABLE`  KE only — the owner's projection refuses the version (422, T9): recorded as a HELD entry, never
 *                        served, NOT an incident (T5);
 *   - `NOT_FOUND`        the owner has no such version although the backbone says it was published → incident;
 *   - `INTEGRITY_FAILURE` the owner refused because its stored body does not hash to its content hash → incident;
 *   - `UNAVAILABLE`      transport failure, timeout, route not registered, credential refused, unexpected status → the
 *                        run ends with exit 5 and writes nothing (retry later).
 */

export type PublishedVersionFetchOutcome =
  | { readonly kind: "OK"; readonly body: unknown }
  | { readonly kind: "NOT_DELIVERABLE"; readonly reason: string }
  | { readonly kind: "NOT_FOUND" }
  | { readonly kind: "INTEGRITY_FAILURE"; readonly reason: string }
  | { readonly kind: "UNAVAILABLE"; readonly reason: string };

export interface PublishedVersionSource {
  /** knowledgeEngine.getContentVersionDelivery v1 for one ContentVersion id (lowercase UUID). */
  fetchKeContentVersionDelivery(contentVersionId: string): Promise<PublishedVersionFetchOutcome>;
  /** questionBank.getLearnerQuestionArtifact v1 for one QuestionVersion id (lowercase UUID). */
  fetchLearnerQuestionArtifact(questionVersionId: string): Promise<PublishedVersionFetchOutcome>;
}
