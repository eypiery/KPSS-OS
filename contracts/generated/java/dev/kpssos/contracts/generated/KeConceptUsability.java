/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The verdict for ONE concept id. `lifecycleStatus` is present iff the concept is known.
public final class KeConceptUsability {
    // required
    private String conceptId;
    // required
    private KeConceptUsabilityVerdict usability;
    // optional — `concept.lifecycle_status`. Present iff `usability` is not `UNKNOWN`.
    private KeStatus lifecycleStatus;
    // required, nullable — The single-hop redirect target (`concept_redirect.to_concept_id`), or `null` when there is none or the concept is unknown. A caller holding a redirected id re-points to the target and asks again.
    private String redirectToConceptId;

    public String getConceptId() {
        return conceptId;
    }

    public void setConceptId(String conceptId) {
        this.conceptId = conceptId;
    }

    public KeConceptUsabilityVerdict getUsability() {
        return usability;
    }

    public void setUsability(KeConceptUsabilityVerdict usability) {
        this.usability = usability;
    }

    public KeStatus getLifecycleStatus() {
        return lifecycleStatus;
    }

    public void setLifecycleStatus(KeStatus lifecycleStatus) {
        this.lifecycleStatus = lifecycleStatus;
    }

    public String getRedirectToConceptId() {
        return redirectToConceptId;
    }

    public void setRedirectToConceptId(String redirectToConceptId) {
        this.redirectToConceptId = redirectToConceptId;
    }
}
