/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The insight strip: the first `aktif` insight by severity (kritik > uyari > bilgi), then most recent (dashboard `ActiveInsight`).
public final class LearnerHomeActiveInsight {
    // required — The insight id.
    private String id;
    // required — The display title (the `insight.changed` bound).
    private String title;
    // required — The display body (the `insight.changed` bound).
    private String body;
    // required — The insight severity.
    private InsightSeverity severity;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getBody() {
        return body;
    }

    public void setBody(String body) {
        this.body = body;
    }

    public InsightSeverity getSeverity() {
        return severity;
    }

    public void setSeverity(InsightSeverity severity) {
        this.severity = severity;
    }
}
