/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The legacy content version exactly as `/v1/content/version` answered it at HEAD (`getContentVersion()`); `revision` is kept unchanged (D-W6-8) and is never a cache key (C8). The additive `generationId` is NOT stored here: content-api adds it at serve time from the served generation. CLOSED.
public final class DeliveryContentVersion {
    // required — The content format version (`1.0.0` at HEAD).
    private String version;
    // required — The legacy study-content revision (`rev-` + 32-bit FNV-1a hex).
    private String revision;
    // required
    private long totalQuestions;
    // required
    private long totalTopics;

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public String getRevision() {
        return revision;
    }

    public void setRevision(String revision) {
        this.revision = revision;
    }

    public long getTotalQuestions() {
        return totalQuestions;
    }

    public void setTotalQuestions(long totalQuestions) {
        this.totalQuestions = totalQuestions;
    }

    public long getTotalTopics() {
        return totalTopics;
    }

    public void setTotalTopics(long totalTopics) {
        this.totalTopics = totalTopics;
    }
}
