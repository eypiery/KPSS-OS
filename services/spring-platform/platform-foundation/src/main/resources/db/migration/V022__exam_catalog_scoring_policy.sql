-- KPSS-OS Spring platform — Exam Catalog scoring policy
-- (Wave 9 W9-K; WAVE9_EXECUTION_BRIEF T2a, owner decision D-W9-1; MIGRATION_ROADMAP §M22.2).
--
-- FORWARD-ONLY. Earlier migrations are NEVER edited. This migration touches schema `exam_catalog` only.
--
-- The scoring configuration of an exam version lives in Exam Catalog, but NOT on `exam_version` itself: a published
-- ExamVersion is immutable, and adding a column to it would mutate every published version. The policy is therefore
-- its own immutable row, 1:1 with `exam_version_id`, insert-only:
--   * `rule_kind` is a closed list (today only NET_WRONG_PENALTY: net = correct - wrong / wrong_answers_per_deduction,
--     blank counts 0);
--   * `net_scale` is fixed at 2 (the legacy NUMERIC(5,2) net);
--   * `policy_hash` = sha256(JCS(policy without id / hash)), lowercase hex, computed by the application;
--   * `provenance` names where the rule came from (the two legacy formula copies for KPSS v1).
--
-- HARD INVARIANTS enforced here:
--   * the only foreign key stays inside `exam_catalog` (policy -> exam_version); no cross-context reference;
--   * a registered policy is IMMUTABLE: a BEFORE UPDATE OR DELETE trigger (the V010 function) rejects any change,
--     even for the migration owner;
--   * the runtime role gets SELECT + INSERT only (no UPDATE / DELETE), the V010 grant pattern.
--
-- This migration adds NO business rows. Registering the KPSS v1 policy is an explicit, idempotent operator step
-- (off by default), never migration DML.

CREATE TABLE IF NOT EXISTS exam_catalog.exam_scoring_policy (
    id                          UUID PRIMARY KEY,
    exam_version_id             UUID NOT NULL REFERENCES exam_catalog.exam_version(id),
    rule_kind                   TEXT NOT NULL,
    wrong_answers_per_deduction SMALLINT NOT NULL,
    net_scale                   SMALLINT NOT NULL,
    policy_hash                 TEXT NOT NULL,
    provenance                  TEXT NOT NULL,
    registered_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_exam_scoring_policy_exam_version UNIQUE (exam_version_id),
    CONSTRAINT chk_exam_scoring_policy_rule_kind CHECK (rule_kind IN ('NET_WRONG_PENALTY')),
    CONSTRAINT chk_exam_scoring_policy_wrong_answers_per_deduction CHECK (wrong_answers_per_deduction > 0),
    CONSTRAINT chk_exam_scoring_policy_net_scale CHECK (net_scale = 2),
    CONSTRAINT chk_exam_scoring_policy_hash CHECK (policy_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_exam_scoring_policy_provenance CHECK (char_length(provenance) BETWEEN 1 AND 500)
);

-- Immutable once registered (defence in depth on top of the application boundary and the grants below).
DROP TRIGGER IF EXISTS trg_exam_scoring_policy_immutable ON exam_catalog.exam_scoring_policy;
CREATE TRIGGER trg_exam_scoring_policy_immutable
    BEFORE UPDATE OR DELETE ON exam_catalog.exam_scoring_policy
    FOR EACH ROW EXECUTE FUNCTION exam_catalog.reject_exam_catalog_mutation();

-- Runtime privilege: SELECT + INSERT only. Conditional on the role already existing, exactly like V010.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_exam_catalog_app') THEN
        GRANT SELECT, INSERT ON exam_catalog.exam_scoring_policy TO kpss_exam_catalog_app;
    END IF;
END
$$;
