/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One immutable scoring policy. CLOSED: a field added later is a deliberate contract change (a new versioned file). The cross-field rules JSON Schema cannot express — `policyHash` equals the hash of the content and `id` equals the deterministic identity — are checked by the hand-written predicates (`hasExamScoringPolicyIntegrity`) and by the Spring record (W9-K).
public final class ExamScoringPolicy {
    // required — The deterministic policy id (lowercase canonical UUID): UUID v3 of `kpss-os:exam-catalog:v1:scoring-policy:<examVersionId>:<policyHash>`.
    private String id;
    // required — The Exam Catalog ExamVersion this policy scores (lowercase canonical UUID; 1:1, UNIQUE in V022).
    private String examVersionId;
    // required
    private ExamScoringRuleKind ruleKind;
    // required — How many wrong answers cancel one correct answer (SMALLINT, CHECK > 0). KPSS v1: 4.
    private long wrongAnswersPerDeduction;
    // required — The decimal scale of every net (always 2: the legacy `NUMERIC(5,2)` net, V022 CHECK = 2).
    private long netScale;
    // required — sha256 (lowercase hex) of the RFC 8785 canonical JSON of `{examVersionId, netScale, provenance, ruleKind, wrongAnswersPerDeduction}`.
    private String policyHash;
    // required — Where the rule comes from, verbatim (1-500 characters, the V022 CHECK). KPSS v1: `legacy:services/exams-api/src/domain/net-calculator.ts + src/domain/net.ts`.
    private String provenance;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getExamVersionId() {
        return examVersionId;
    }

    public void setExamVersionId(String examVersionId) {
        this.examVersionId = examVersionId;
    }

    public ExamScoringRuleKind getRuleKind() {
        return ruleKind;
    }

    public void setRuleKind(ExamScoringRuleKind ruleKind) {
        this.ruleKind = ruleKind;
    }

    public long getWrongAnswersPerDeduction() {
        return wrongAnswersPerDeduction;
    }

    public void setWrongAnswersPerDeduction(long wrongAnswersPerDeduction) {
        this.wrongAnswersPerDeduction = wrongAnswersPerDeduction;
    }

    public long getNetScale() {
        return netScale;
    }

    public void setNetScale(long netScale) {
        this.netScale = netScale;
    }

    public String getPolicyHash() {
        return policyHash;
    }

    public void setPolicyHash(String policyHash) {
        this.policyHash = policyHash;
    }

    public String getProvenance() {
        return provenance;
    }

    public void setProvenance(String provenance) {
        this.provenance = provenance;
    }
}
