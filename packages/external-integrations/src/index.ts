/**
 * @kpss/external-integrations — provider-neutral External Integrations boundary library (W11-I, WAVE11 §4).
 *
 * `node:*` only; no database, no network beyond `ssrfSafeFetch`, and no runtime consumer in the repository.
 * Live OAuth / webhook round trips and production key custody are deferred gates
 * (`W11-EXT-OAUTH-WEBHOOK-LIVE`, `W11-EXT-CREDENTIAL-KMS`).
 */

export * from "./ip-policy.js";
export * from "./ssrf-safe-fetch.js";
export * from "./webhook-verifier.js";
export * from "./oauth-state.js";
export * from "./credential-envelope.js";
export * from "./provider-adapter.js";
export * from "./mock-provider.js";
