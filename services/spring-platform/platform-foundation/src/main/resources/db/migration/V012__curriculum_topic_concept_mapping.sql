-- KPSS-OS Spring platform — Curriculum Registry: Topic <-> Concept mapping governance foundation
-- (MIGRATION_ROADMAP §M13.3, PLATFORM_ARCHITECTURE §FTA9 / §FTA10, Wave 3 W3-E).
--
-- FORWARD-ONLY. V001-V011 are NEVER edited (checksum / history stability). These tables live in the
-- EXISTING curriculum_registry schema — the mapping is Curriculum-Registry-owned data (§FTA10 "The
-- curriculum topic/version -> canonical concept(s) mapping is versioned (owned by Curriculum
-- Registry, pinned with the curriculum version)").
--
-- REQUIRED SHAPE (§M13.3 / §D2.1):  (curriculum_version_id, curriculum_topic_id) -> concept_id[]
-- A topic maps to ONE OR MORE concepts (1:N) and a concept may serve many topics (M:N). That is why the
-- link table is keyed by (mapping, topic, concept_id) and NOT by (mapping, topic).
--
-- WHAT THIS DOES NOT OWN (Knowledge Engine's, Wave 5 — §FTA10 "LOCK"):
--   * the Concept entity, its lifecycle, subject taxonomy, aliases, redirects, split/merge/deprecate;
--   * concept creation (a topic with no concept stays NEEDS_CONCEPT here, to be resolved by
--     Knowledge-Engine governance — this schema never creates a Concept);
--   * any Learning state (M19 / M20 re-keying is a later wave).
-- `concept_id` is a PLAIN UUID column. There is NO foreign key to any Concept table — none exists in
-- this schema — and NO cross-context object of any kind (§M13 datastore ownership; §D1 "a domain
-- depends on another domain's contract, never its physical schema"). The same holds for the reviewer
-- and the sealing actor: plain Supabase Auth `sub` UUIDs, never foreign keys.
--
-- VERSION BINDING / IMMUTABILITY (§M13.2 "immutable on publish", §D9 "IMMUTABLE VERSIONED SNAPSHOT"):
--   * every mapping artifact is bound to ONE curriculum_version_id (FK, same schema);
--   * everything here is APPEND-ONLY: no UPDATE and no DELETE, for anyone, on any table (triggers) and
--     the runtime role holds no such grant. There is therefore NO mutable "latest mapping" and no
--     pointer that can be repointed. A pre-effective artifact is immutable EVIDENCE; correcting it
--     means a new artifact (its id is derived from its content, so different content = a different id);
--   * a mapping becomes EFFECTIVE only through the one-way, append-only SEAL row. At most ONE seal
--     exists per curriculum_version_id (UNIQUE). After a seal, NOTHING more may be appended to that
--     artifact and NO new artifact may be created for that version: correcting an effective mapping
--     means a NEW CurriculumVersion (the canonical default) — there is no revision switch;
--   * §D9 authors the mapping WITH the curriculum version. Curriculum version v1 was published in W3-B
--     WITHOUT a mapping, so the mapping is attached AFTER publication. That is modelled EXPLICITLY as
--     the migration-compatibility attachment `post_publication_migration` (the only value today).
--     The normal semantics — a mapping born with its version — belong to a later slice.
-- The lifecycle vocabulary below (mapped / needs_concept / ambiguous, approved / rejected / resolved,
-- sealed) is this slice's own, not architecture-level canonical vocabulary. The three topic outcomes
-- are exactly the three cases §M13.3 names; nothing more is claimed.
--
-- This migration adds NO business rows. It is schema only; no real mapping is created here.

-- ---------------------------------------------------------------------------
-- Mapping artifact (header) — bound to one CurriculumVersion. Several pre-effective artifacts may
-- exist for a version (immutable evidence); only one can ever be sealed.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.topic_concept_mapping (
    id                     UUID PRIMARY KEY,
    curriculum_version_id  UUID NOT NULL REFERENCES curriculum_registry.curriculum_version(id),
    attachment             TEXT NOT NULL DEFAULT 'post_publication_migration',
    producer_label         TEXT NOT NULL,
    generated_at           TIMESTAMPTZ NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_tcm_attachment CHECK (attachment = 'post_publication_migration'),
    CONSTRAINT chk_tcm_producer_label CHECK (char_length(btrim(producer_label)) > 0),
    -- reference target for the seal's composite FK: proves a seal's version == the artifact's version
    CONSTRAINT uq_tcm_id_version UNIQUE (id, curriculum_version_id)
);

CREATE INDEX IF NOT EXISTS idx_tcm_version ON curriculum_registry.topic_concept_mapping (curriculum_version_id);

-- ---------------------------------------------------------------------------
-- Topic-side disposition — exactly ONE row per (artifact, topic). `human_resolved` marks a topic that
-- was ambiguous and was resolved by a recorded human review decision.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.topic_concept_mapping_entry (
    mapping_id           UUID NOT NULL REFERENCES curriculum_registry.topic_concept_mapping(id),
    curriculum_topic_id  UUID NOT NULL REFERENCES curriculum_registry.curriculum_topic(id),
    disposition          TEXT NOT NULL,
    human_resolved       BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (mapping_id, curriculum_topic_id),
    CONSTRAINT chk_tcm_entry_disposition CHECK (disposition IN ('mapped', 'needs_concept', 'ambiguous')),
    CONSTRAINT chk_tcm_entry_human_resolved CHECK (NOT human_resolved OR disposition = 'mapped'),
    -- reference target for the link table: a link may only hang off a topic whose disposition is 'mapped'
    CONSTRAINT uq_tcm_entry_disposition UNIQUE (mapping_id, curriculum_topic_id, disposition)
);

-- ---------------------------------------------------------------------------
-- Topic -> Concept links — the (mapping, topic, concept_id) triple is the key, so ONE topic carries MANY
-- links and duplicate links are impossible. `concept_id` is ID-ONLY: no FK. The composite FK carries the
-- constant disposition 'mapped', so a link can ONLY hang off a MAPPED topic — NEEDS_CONCEPT and AMBIGUOUS
-- topics structurally cannot carry an effective concept link.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.topic_concept_mapping_link (
    mapping_id           UUID NOT NULL,
    curriculum_topic_id  UUID NOT NULL,
    disposition          TEXT NOT NULL DEFAULT 'mapped',
    concept_id           UUID NOT NULL,
    PRIMARY KEY (mapping_id, curriculum_topic_id, concept_id),
    CONSTRAINT chk_tcm_link_only_for_mapped CHECK (disposition = 'mapped'),
    CONSTRAINT chk_tcm_link_concept_not_nil CHECK (concept_id <> '00000000-0000-0000-0000-000000000000'::uuid),
    CONSTRAINT fk_tcm_link_entry
        FOREIGN KEY (mapping_id, curriculum_topic_id, disposition)
        REFERENCES curriculum_registry.topic_concept_mapping_entry (mapping_id, curriculum_topic_id, disposition)
);

-- ---------------------------------------------------------------------------
-- Human review / audit — append-only. curriculum_topic_id NULL = an artifact-level decision
-- (approved / rejected); non-NULL = a topic-level `resolved` decision for an ambiguous topic.
-- reviewer_id is a plain Supabase Auth `sub`. NO producer != reviewer rule: none is canonical.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.topic_concept_mapping_review (
    id                   UUID PRIMARY KEY,
    mapping_id           UUID NOT NULL REFERENCES curriculum_registry.topic_concept_mapping(id),
    curriculum_topic_id  UUID,
    decision             TEXT NOT NULL,
    reviewer_id          UUID NOT NULL,
    reviewed_at          TIMESTAMPTZ NOT NULL,
    note                 TEXT,
    CONSTRAINT chk_tcm_review_decision CHECK (decision IN ('approved', 'rejected', 'resolved')),
    CONSTRAINT chk_tcm_review_scope CHECK (
        (curriculum_topic_id IS NULL AND decision IN ('approved', 'rejected'))
        OR (curriculum_topic_id IS NOT NULL AND decision = 'resolved')),
    CONSTRAINT chk_tcm_review_note_len CHECK (note IS NULL OR char_length(note) <= 2000),
    CONSTRAINT chk_tcm_review_reviewer_not_nil CHECK (reviewer_id <> '00000000-0000-0000-0000-000000000000'::uuid),
    -- (MATCH SIMPLE: skipped when curriculum_topic_id IS NULL) a topic-level decision must name a topic of THIS artifact
    CONSTRAINT fk_tcm_review_entry
        FOREIGN KEY (mapping_id, curriculum_topic_id)
        REFERENCES curriculum_registry.topic_concept_mapping_entry (mapping_id, curriculum_topic_id)
);

CREATE INDEX IF NOT EXISTS idx_tcm_review_mapping ON curriculum_registry.topic_concept_mapping_review (mapping_id);

-- ---------------------------------------------------------------------------
-- The SEAL — the one-way step that makes a mapping EFFECTIVE for its CurriculumVersion. Append-only.
-- UNIQUE(curriculum_version_id): a version has at most ONE effective mapping, forever. The recorded
-- counts and catalog label are the validation evidence; the seal gate below re-derives the counts and
-- refuses a seal whose recorded counts do not match the artifact.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.topic_concept_mapping_seal (
    mapping_id                 UUID PRIMARY KEY,
    curriculum_version_id      UUID NOT NULL UNIQUE,
    sealed_at                  TIMESTAMPTZ NOT NULL,
    sealed_by                  UUID NOT NULL,
    catalog_label              TEXT NOT NULL,
    total_topic_count          INTEGER NOT NULL,
    mapped_topic_count         INTEGER NOT NULL,
    needs_concept_topic_count  INTEGER NOT NULL,
    link_count                 INTEGER NOT NULL,
    CONSTRAINT fk_tcm_seal_mapping
        FOREIGN KEY (mapping_id, curriculum_version_id)
        REFERENCES curriculum_registry.topic_concept_mapping (id, curriculum_version_id),
    CONSTRAINT chk_tcm_seal_label CHECK (char_length(btrim(catalog_label)) > 0),
    CONSTRAINT chk_tcm_seal_actor_not_nil CHECK (sealed_by <> '00000000-0000-0000-0000-000000000000'::uuid),
    CONSTRAINT chk_tcm_seal_counts CHECK (
        total_topic_count >= 0 AND mapped_topic_count >= 0 AND needs_concept_topic_count >= 0 AND link_count >= 0
        AND mapped_topic_count + needs_concept_topic_count = total_topic_count
        AND link_count >= mapped_topic_count)
);

-- ---------------------------------------------------------------------------
-- Append-only: no UPDATE, no DELETE — ever, for anyone (defence in depth on top of the missing runtime
-- grants). Same idiom as V009 / V010 / V011.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION curriculum_registry.reject_mapping_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'curriculum_registry.% is append-only — a mapping is never rewritten (MIGRATION_ROADMAP M13.3)', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_tcm_immutable ON curriculum_registry.topic_concept_mapping;
CREATE TRIGGER trg_tcm_immutable
    BEFORE UPDATE OR DELETE ON curriculum_registry.topic_concept_mapping
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.reject_mapping_mutation();

DROP TRIGGER IF EXISTS trg_tcm_entry_immutable ON curriculum_registry.topic_concept_mapping_entry;
CREATE TRIGGER trg_tcm_entry_immutable
    BEFORE UPDATE OR DELETE ON curriculum_registry.topic_concept_mapping_entry
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.reject_mapping_mutation();

DROP TRIGGER IF EXISTS trg_tcm_link_immutable ON curriculum_registry.topic_concept_mapping_link;
CREATE TRIGGER trg_tcm_link_immutable
    BEFORE UPDATE OR DELETE ON curriculum_registry.topic_concept_mapping_link
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.reject_mapping_mutation();

DROP TRIGGER IF EXISTS trg_tcm_review_immutable ON curriculum_registry.topic_concept_mapping_review;
CREATE TRIGGER trg_tcm_review_immutable
    BEFORE UPDATE OR DELETE ON curriculum_registry.topic_concept_mapping_review
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.reject_mapping_mutation();

DROP TRIGGER IF EXISTS trg_tcm_seal_immutable ON curriculum_registry.topic_concept_mapping_seal;
CREATE TRIGGER trg_tcm_seal_immutable
    BEFORE UPDATE OR DELETE ON curriculum_registry.topic_concept_mapping_seal
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.reject_mapping_mutation();

-- ---------------------------------------------------------------------------
-- CONCURRENCY. Under READ COMMITTED the seal gate below could validate an artifact while another
-- transaction is still appending to it (a late `rejected` review, an extra link, a second artifact for the
-- same version) and then seal a state that no longer matches what it validated. Every write path of the
-- mapping therefore takes ONE transaction-level advisory lock per curriculum version — the header / entry /
-- link / review guards and the seal gate all take the same key — so a seal waits for in-flight appends,
-- and an append that starts after the seal waits and then sees it. (An advisory lock, not FOR UPDATE: row
-- locks need UPDATE privilege and the runtime role deliberately has none.)
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- A version that already has an EFFECTIVE mapping accepts NO new artifact: correcting an effective
-- mapping is a NEW CurriculumVersion, never a replacement under the same id.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION curriculum_registry.guard_mapping_insert()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    -- serialise every mapping write of one curriculum version (see the concurrency note above)
    PERFORM pg_advisory_xact_lock(hashtextextended('kpss-os:curriculum-registry:topic-concept-mapping:version:' || NEW.curriculum_version_id::text, 0));
    IF EXISTS (SELECT 1 FROM curriculum_registry.topic_concept_mapping_seal s
                WHERE s.curriculum_version_id = NEW.curriculum_version_id) THEN
        RAISE EXCEPTION
            'curriculum version % already has an effective mapping; a correction requires a NEW CurriculumVersion',
            NEW.curriculum_version_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tcm_guard_insert ON curriculum_registry.topic_concept_mapping;
CREATE TRIGGER trg_tcm_guard_insert
    BEFORE INSERT ON curriculum_registry.topic_concept_mapping
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.guard_mapping_insert();

-- ---------------------------------------------------------------------------
-- Nothing may be appended to a SEALED artifact (entries, links, reviews).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION curriculum_registry.guard_mapping_child_insert()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_version UUID;
BEGIN
    SELECT m.curriculum_version_id INTO v_version
      FROM curriculum_registry.topic_concept_mapping m WHERE m.id = NEW.mapping_id;
    IF v_version IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('kpss-os:curriculum-registry:topic-concept-mapping:version:' || v_version::text, 0));
    END IF;
    IF EXISTS (SELECT 1 FROM curriculum_registry.topic_concept_mapping_seal s WHERE s.mapping_id = NEW.mapping_id) THEN
        RAISE EXCEPTION 'mapping % is sealed (effective) and immutable — nothing may be appended', NEW.mapping_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tcm_link_guard_insert ON curriculum_registry.topic_concept_mapping_link;
CREATE TRIGGER trg_tcm_link_guard_insert
    BEFORE INSERT ON curriculum_registry.topic_concept_mapping_link
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.guard_mapping_child_insert();

DROP TRIGGER IF EXISTS trg_tcm_review_guard_insert ON curriculum_registry.topic_concept_mapping_review;
CREATE TRIGGER trg_tcm_review_guard_insert
    BEFORE INSERT ON curriculum_registry.topic_concept_mapping_review
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.guard_mapping_child_insert();

-- ---------------------------------------------------------------------------
-- An entry may not be appended to a sealed artifact AND its topic must belong to the SAME curriculum
-- version as the artifact (foreign / unrecognised topics are refused at the database).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION curriculum_registry.guard_mapping_entry_insert()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_version UUID;
BEGIN
    SELECT m.curriculum_version_id INTO v_version
      FROM curriculum_registry.topic_concept_mapping m WHERE m.id = NEW.mapping_id;
    IF v_version IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('kpss-os:curriculum-registry:topic-concept-mapping:version:' || v_version::text, 0));
    END IF;
    IF EXISTS (SELECT 1 FROM curriculum_registry.topic_concept_mapping_seal s WHERE s.mapping_id = NEW.mapping_id) THEN
        RAISE EXCEPTION 'mapping % is sealed (effective) and immutable — nothing may be appended', NEW.mapping_id;
    END IF;
    IF NOT EXISTS (
        SELECT 1
          FROM curriculum_registry.curriculum_topic t
          JOIN curriculum_registry.curriculum_subject s ON s.id = t.curriculum_subject_id
          JOIN curriculum_registry.topic_concept_mapping m ON m.id = NEW.mapping_id
         WHERE t.id = NEW.curriculum_topic_id AND s.curriculum_version_id = m.curriculum_version_id) THEN
        RAISE EXCEPTION 'topic % does not belong to the curriculum version of mapping %',
            NEW.curriculum_topic_id, NEW.mapping_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tcm_entry_guard_insert ON curriculum_registry.topic_concept_mapping_entry;
CREATE TRIGGER trg_tcm_entry_guard_insert
    BEFORE INSERT ON curriculum_registry.topic_concept_mapping_entry
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.guard_mapping_entry_insert();

-- ---------------------------------------------------------------------------
-- THE SEAL GATE — what "validated" means structurally. A seal is refused unless:
--   * every topic of the curriculum version has exactly one disposition (complete coverage);
--   * no topic is still AMBIGUOUS (an ambiguous topic is never effective until resolved);
--   * every MAPPED topic has at least one link;
--   * a human APPROVED the artifact and nobody REJECTED it;
--   * every topic flagged human_resolved has a recorded topic-level `resolved` decision;
--   * the counts recorded on the seal equal the artifact's real counts.
-- Concept existence / usability is NOT decidable here (Concept is Knowledge Engine's): the
-- application checks it against the ConceptCatalogView it is given and records that view's label.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION curriculum_registry.enforce_mapping_seal_gate()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_topics     INTEGER;
    v_entries    INTEGER;
    v_mapped     INTEGER;
    v_needs      INTEGER;
    v_ambiguous  INTEGER;
    v_unlinked   INTEGER;
    v_links      INTEGER;
    v_unreviewed INTEGER;
BEGIN
    -- wait for any in-flight append to this version, and keep later appends out until this seal commits
    PERFORM pg_advisory_xact_lock(hashtextextended('kpss-os:curriculum-registry:topic-concept-mapping:version:' || NEW.curriculum_version_id::text, 0));

    SELECT count(*) INTO v_topics
      FROM curriculum_registry.curriculum_topic t
      JOIN curriculum_registry.curriculum_subject s ON s.id = t.curriculum_subject_id
     WHERE s.curriculum_version_id = NEW.curriculum_version_id;

    SELECT count(*),
           count(*) FILTER (WHERE disposition = 'mapped'),
           count(*) FILTER (WHERE disposition = 'needs_concept'),
           count(*) FILTER (WHERE disposition = 'ambiguous')
      INTO v_entries, v_mapped, v_needs, v_ambiguous
      FROM curriculum_registry.topic_concept_mapping_entry WHERE mapping_id = NEW.mapping_id;

    IF v_entries <> v_topics THEN
        RAISE EXCEPTION 'seal refused: every topic of the curriculum version needs exactly one disposition (% of %)',
            v_entries, v_topics;
    END IF;
    IF v_ambiguous > 0 THEN
        RAISE EXCEPTION 'seal refused: % topic(s) are still ambiguous and unresolved', v_ambiguous;
    END IF;

    SELECT count(*) INTO v_unlinked
      FROM curriculum_registry.topic_concept_mapping_entry e
     WHERE e.mapping_id = NEW.mapping_id AND e.disposition = 'mapped'
       AND NOT EXISTS (SELECT 1 FROM curriculum_registry.topic_concept_mapping_link l
                        WHERE l.mapping_id = e.mapping_id AND l.curriculum_topic_id = e.curriculum_topic_id);
    IF v_unlinked > 0 THEN
        RAISE EXCEPTION 'seal refused: % mapped topic(s) have no concept link', v_unlinked;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM curriculum_registry.topic_concept_mapping_review r
                    WHERE r.mapping_id = NEW.mapping_id AND r.curriculum_topic_id IS NULL AND r.decision = 'approved') THEN
        RAISE EXCEPTION 'seal refused: no recorded human approval for mapping %', NEW.mapping_id;
    END IF;
    IF EXISTS (SELECT 1 FROM curriculum_registry.topic_concept_mapping_review r
                WHERE r.mapping_id = NEW.mapping_id AND r.curriculum_topic_id IS NULL AND r.decision = 'rejected') THEN
        RAISE EXCEPTION 'seal refused: mapping % was rejected by review', NEW.mapping_id;
    END IF;

    SELECT count(*) INTO v_unreviewed
      FROM curriculum_registry.topic_concept_mapping_entry e
     WHERE e.mapping_id = NEW.mapping_id AND e.human_resolved
       AND NOT EXISTS (SELECT 1 FROM curriculum_registry.topic_concept_mapping_review r
                        WHERE r.mapping_id = e.mapping_id AND r.curriculum_topic_id = e.curriculum_topic_id
                          AND r.decision = 'resolved');
    IF v_unreviewed > 0 THEN
        RAISE EXCEPTION 'seal refused: % human-resolved topic(s) have no recorded review decision', v_unreviewed;
    END IF;

    SELECT count(*) INTO v_links FROM curriculum_registry.topic_concept_mapping_link WHERE mapping_id = NEW.mapping_id;
    IF NEW.total_topic_count <> v_topics OR NEW.mapped_topic_count <> v_mapped
       OR NEW.needs_concept_topic_count <> v_needs OR NEW.link_count <> v_links THEN
        RAISE EXCEPTION 'seal refused: the recorded validation counts do not match the artifact';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tcm_seal_gate ON curriculum_registry.topic_concept_mapping_seal;
CREATE TRIGGER trg_tcm_seal_gate
    BEFORE INSERT ON curriculum_registry.topic_concept_mapping_seal
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.enforce_mapping_seal_gate();

-- ---------------------------------------------------------------------------
-- Runtime privilege (§M28 / §M9.6 R3): SELECT + INSERT only on every mapping table — no UPDATE, no
-- DELETE, no TRUNCATE. Conditional on the role already existing, exactly like V003 / V009 / V010 / V011.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_curriculum_registry_app') THEN
        GRANT SELECT, INSERT ON curriculum_registry.topic_concept_mapping TO kpss_curriculum_registry_app;
        GRANT SELECT, INSERT ON curriculum_registry.topic_concept_mapping_entry TO kpss_curriculum_registry_app;
        GRANT SELECT, INSERT ON curriculum_registry.topic_concept_mapping_link TO kpss_curriculum_registry_app;
        GRANT SELECT, INSERT ON curriculum_registry.topic_concept_mapping_review TO kpss_curriculum_registry_app;
        GRANT SELECT, INSERT ON curriculum_registry.topic_concept_mapping_seal TO kpss_curriculum_registry_app;
    END IF;
END
$$;
