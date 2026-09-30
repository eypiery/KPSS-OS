/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Deliberately carries NO field. The subject of the query is the authenticated caller — the verified end-user principal (`sub`), established by the runtime's authentication, never by a client-supplied value. There is no user identifier, owner identifier, token or selector here, so there is no impersonation surface and nothing a caller could spoof. The object is deliberately CLOSED (`additionalProperties: false`): it is an EXACT-EMPTY request, so ANY property — not merely a banned name — makes it invalid. This is an explicit, narrow exception to the repository's open-schema (tolerant-reader) default, justified by the security invariant that a selected-Preparation request carries no client-controlled selector; a future field here is a deliberate contract change, never an additive one.
public final class GetSelectedPreparationRequest {

}
