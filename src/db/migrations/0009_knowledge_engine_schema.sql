CREATE TYPE "public"."block_plane" AS ENUM('knowledge', 'meta_content');--> statement-breakpoint
CREATE TYPE "public"."concept_lifecycle_op" AS ENUM('rename', 'alias', 'merge', 'split', 'deprecate', 'redirect');--> statement-breakpoint
CREATE TYPE "public"."duplicate_check_outcome" AS ENUM('none', 'exact', 'semantic_soft_gate', 'concept_alias');--> statement-breakpoint
CREATE TYPE "public"."edge_taxonomy_tier" AS ENUM('core', 'extended');--> statement-breakpoint
CREATE TYPE "public"."ke_status" AS ENUM('draft', 'review', 'approved', 'published', 'deprecated', 'archived');--> statement-breakpoint
CREATE TYPE "public"."ke_subject" AS ENUM('matematik', 'tarih', 'cografya', 'vatandaslik', 'turkce');--> statement-breakpoint
CREATE TYPE "public"."resolution_mode" AS ENUM('pinned', 'tracking');--> statement-breakpoint
CREATE TYPE "public"."review_outcome" AS ENUM('approve', 'rework', 'reject');--> statement-breakpoint
CREATE TYPE "public"."rfc_stage" AS ENUM('draft', 'review', 'consistency_check', 'decision', 'adr', 'apply_fan_out', 'release');--> statement-breakpoint
CREATE TYPE "public"."validation_result_kind" AS ENUM('pass', 'warn', 'fail', 'not_evaluated');--> statement-breakpoint
CREATE TYPE "public"."volatility_tier" AS ENUM('stable', 'slow', 'fast');--> statement-breakpoint
CREATE TYPE "public"."glossary_entry_role" AS ENUM('canonical', 'alias');--> statement-breakpoint
CREATE TYPE "public"."change_magnitude" AS ENUM('major', 'minor', 'patch');--> statement-breakpoint
CREATE TYPE "public"."validation_category" AS ENUM('mandatory', 'warning', 'informational');--> statement-breakpoint
CREATE TYPE "public"."validation_level" AS ENUM('L1_SYNTAX', 'L2_STRUCTURE', 'L3_SEMANTIC', 'L4_REFERENCE', 'L5_GRAPH', 'L6_PEDAGOGICAL', 'L7_EDITORIAL', 'L8_AI', 'L9_GOVERNANCE');--> statement-breakpoint
CREATE TABLE "concept" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit_owner_id" uuid NOT NULL,
	"domain_owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"canonical_name" text NOT NULL,
	"short_definition" text NOT NULL,
	"subject" "ke_subject" NOT NULL,
	"lifecycle_status" "ke_status" NOT NULL,
	CONSTRAINT "concept_canonical_name_subject_key" UNIQUE("canonical_name","subject")
);
--> statement-breakpoint
CREATE TABLE "concept_alias" (
	"concept_id" uuid NOT NULL,
	"alias" text NOT NULL,
	CONSTRAINT "concept_alias_concept_id_alias_key" UNIQUE("concept_id","alias")
);
--> statement-breakpoint
CREATE TABLE "concept_lifecycle_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"concept_id" uuid NOT NULL,
	"op" "concept_lifecycle_op" NOT NULL,
	"payload" jsonb NOT NULL,
	"actor" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "concept_redirect" (
	"from_concept_id" uuid PRIMARY KEY NOT NULL,
	"to_concept_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "glossary_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"surface_term" text NOT NULL,
	"concept_ref" uuid NOT NULL,
	"role" "glossary_entry_role" NOT NULL,
	"scope" text DEFAULT 'KPSS/tr-TR' NOT NULL,
	"subject_context" "ke_subject" NOT NULL,
	CONSTRAINT "glossary_entry_surface_term_scope_subject_context_key" UNIQUE("surface_term","scope","subject_context")
);
--> statement-breakpoint
CREATE TABLE "fact_node" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit_owner_id" uuid NOT NULL,
	"domain_owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"concept_id" uuid NOT NULL,
	"volatility_tier" "volatility_tier" NOT NULL,
	"latest_published_version" text,
	CONSTRAINT "fact_node_latest_published_version_format_check" CHECK ("fact_node"."latest_published_version" IS NULL OR "fact_node"."latest_published_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);
--> statement-breakpoint
CREATE TABLE "fact_node_version" (
	"fact_node_id" uuid NOT NULL,
	"version" text NOT NULL,
	"canonical_value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fact_node_version_fact_node_id_version_key" UNIQUE("fact_node_id","version"),
	CONSTRAINT "fact_node_version_version_format_check" CHECK ("fact_node_version"."version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);
--> statement-breakpoint
CREATE TABLE "block" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit_owner_id" uuid NOT NULL,
	"domain_owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"type" text NOT NULL,
	"plane" "block_plane" NOT NULL,
	"subject" "ke_subject" NOT NULL,
	"status" "ke_status" NOT NULL,
	"scope" text DEFAULT 'KPSS/tr-TR' NOT NULL,
	"latest_published_version" text,
	"supports_ref" uuid,
	CONSTRAINT "block_type_ratified_check" CHECK ("block"."type" in ('definition', 'concept', 'explanation', 'rule', 'formula', 'comparison', 'example', 'timeline', 'map_reference', 'procedure', 'assessment', 'summary', 'reference', 'table', 'diagram', 'decision_tree', 'flow', 'visual_note', 'checklist', 'worked_example', 'strategy', 'memory_technique', 'tip', 'quiz', 'question_type', 'prerequisite', 'warning', 'common_mistake')),
	CONSTRAINT "block_latest_published_version_format_check" CHECK ("block"."latest_published_version" IS NULL OR "block"."latest_published_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);
--> statement-breakpoint
CREATE TABLE "block_concept" (
	"block_id" uuid NOT NULL,
	"concept_id" uuid NOT NULL,
	CONSTRAINT "block_concept_block_id_concept_id_pk" PRIMARY KEY("block_id","concept_id")
);
--> statement-breakpoint
CREATE TABLE "block_fact_ref" (
	"block_id" uuid NOT NULL,
	"fact_node_id" uuid NOT NULL,
	"resolution_mode" "resolution_mode" DEFAULT 'pinned' NOT NULL,
	CONSTRAINT "block_fact_ref_block_id_fact_node_id_pk" PRIMARY KEY("block_id","fact_node_id")
);
--> statement-breakpoint
CREATE TABLE "block_learning_objective" (
	"block_id" uuid NOT NULL,
	"learning_objective_id" uuid NOT NULL,
	CONSTRAINT "block_learning_objective_block_id_learning_objective_id_pk" PRIMARY KEY("block_id","learning_objective_id")
);
--> statement-breakpoint
CREATE TABLE "block_version" (
	"block_id" uuid NOT NULL,
	"version" text NOT NULL,
	"body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "block_version_block_id_version_key" UNIQUE("block_id","version"),
	CONSTRAINT "block_version_version_format_check" CHECK ("block_version"."version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);
--> statement-breakpoint
CREATE TABLE "learning_objective" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit_owner_id" uuid NOT NULL,
	"domain_owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"action_verb" text NOT NULL,
	"concept_id" uuid NOT NULL,
	"condition" text,
	"criterion" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "edge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	"edge_type" text NOT NULL,
	"taxonomy_tier" "edge_taxonomy_tier" NOT NULL,
	CONSTRAINT "edge_from_id_to_id_edge_type_key" UNIQUE("from_id","to_id","edge_type"),
	CONSTRAINT "edge_type_ratified_check" CHECK ("edge"."edge_type" in ('requires', 'relatedTo', 'contradicts', 'elaborates', 'exampleOf', 'misconception', 'formulaOf'))
);
--> statement-breakpoint
CREATE TABLE "page" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit_owner_id" uuid NOT NULL,
	"domain_owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "ke_status" NOT NULL,
	"scope" text DEFAULT 'KPSS/tr-TR' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_block" (
	"page_id" uuid NOT NULL,
	"block_id" uuid NOT NULL,
	"block_version" text NOT NULL,
	"position" smallint NOT NULL,
	"resolution_mode" "resolution_mode" NOT NULL,
	CONSTRAINT "page_block_page_id_position_pk" PRIMARY KEY("page_id","position"),
	CONSTRAINT "page_block_page_id_position_key" UNIQUE("page_id","position"),
	CONSTRAINT "page_block_block_version_format_check" CHECK ("page_block"."block_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
	CONSTRAINT "page_block_position_check" CHECK ("page_block"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "page_learning_objective" (
	"page_id" uuid NOT NULL,
	"learning_objective_id" uuid NOT NULL,
	CONSTRAINT "page_learning_objective_page_id_learning_objective_id_pk" PRIMARY KEY("page_id","learning_objective_id")
);
--> statement-breakpoint
CREATE TABLE "quiz_assessment" (
	"quiz_block_id" uuid NOT NULL,
	"assessment_block_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	CONSTRAINT "quiz_assessment_quiz_block_id_assessment_block_id_pk" PRIMARY KEY("quiz_block_id","assessment_block_id"),
	CONSTRAINT "quiz_assessment_position_check" CHECK ("quiz_assessment"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "derived_source" (
	"derived_block_id" uuid NOT NULL,
	"source_block_id" uuid NOT NULL,
	CONSTRAINT "derived_source_derived_block_id_source_block_id_pk" PRIMARY KEY("derived_block_id","source_block_id")
);
--> statement-breakpoint
CREATE TABLE "content_health_metric" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"orphan_count" integer NOT NULL,
	"ownerless_count" integer NOT NULL,
	"stale_count" integer NOT NULL,
	"broken_ref_count" integer NOT NULL,
	"measured_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "duplicate_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"outcome" "duplicate_check_outcome" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stale_dependency_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref_source" text NOT NULL,
	"target" text NOT NULL,
	"pinned_version" text NOT NULL,
	"latest_version" text NOT NULL,
	"change_magnitude" "change_magnitude" NOT NULL,
	"owner_id" uuid NOT NULL,
	"sla_state" text NOT NULL,
	CONSTRAINT "stale_dependency_queue_pinned_version_format_check" CHECK ("stale_dependency_queue"."pinned_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
	CONSTRAINT "stale_dependency_queue_latest_version_format_check" CHECK ("stale_dependency_queue"."latest_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);
--> statement-breakpoint
CREATE TABLE "validation_result" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_ref" text NOT NULL,
	"version" text NOT NULL,
	"overall" "validation_result_kind" NOT NULL,
	"violated_codes" text[] NOT NULL,
	"loci" text[] NOT NULL,
	"registry_version" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "validation_rule" (
	"val_id" text PRIMARY KEY NOT NULL,
	"source_code" text NOT NULL,
	"level" "validation_level" NOT NULL,
	"category" "validation_category" NOT NULL,
	"overridable" boolean NOT NULL,
	CONSTRAINT "validation_rule_val_id_format_check" CHECK ("validation_rule"."val_id" ~ '^VAL-[1-9][0-9]{3}$')
);
--> statement-breakpoint
CREATE TABLE "review_record" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_ref" text NOT NULL,
	"content_version" text NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"outcome" "review_outcome" NOT NULL,
	"violated_codes" text[] NOT NULL,
	"rule_versions" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_record_content_version_format_check" CHECK ("review_record"."content_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);
--> statement-breakpoint
CREATE TABLE "adr" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfc_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_ref" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exception_record" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule" text NOT NULL,
	"scope" text NOT NULL,
	"reason" text NOT NULL,
	"approver_id" uuid NOT NULL,
	"review_date" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "override_record" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule" text NOT NULL,
	"scope" text NOT NULL,
	"reason" text NOT NULL,
	"approver_id" uuid NOT NULL,
	"review_date" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rfc" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stage" "rfc_stage" NOT NULL,
	"proposed_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "concept_alias" ADD CONSTRAINT "concept_alias_concept_id_concept_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."concept"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "concept_lifecycle_event" ADD CONSTRAINT "concept_lifecycle_event_concept_id_concept_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."concept"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "concept_redirect" ADD CONSTRAINT "concept_redirect_from_concept_id_concept_id_fk" FOREIGN KEY ("from_concept_id") REFERENCES "public"."concept"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "concept_redirect" ADD CONSTRAINT "concept_redirect_to_concept_id_concept_id_fk" FOREIGN KEY ("to_concept_id") REFERENCES "public"."concept"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "glossary_entry" ADD CONSTRAINT "glossary_entry_concept_ref_concept_id_fk" FOREIGN KEY ("concept_ref") REFERENCES "public"."concept"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_node" ADD CONSTRAINT "fact_node_concept_id_concept_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."concept"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_node_version" ADD CONSTRAINT "fact_node_version_fact_node_id_fact_node_id_fk" FOREIGN KEY ("fact_node_id") REFERENCES "public"."fact_node"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block" ADD CONSTRAINT "block_supports_ref_block_id_fk" FOREIGN KEY ("supports_ref") REFERENCES "public"."block"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_concept" ADD CONSTRAINT "block_concept_block_id_block_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_concept" ADD CONSTRAINT "block_concept_concept_id_concept_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."concept"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_fact_ref" ADD CONSTRAINT "block_fact_ref_block_id_block_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_fact_ref" ADD CONSTRAINT "block_fact_ref_fact_node_id_fact_node_id_fk" FOREIGN KEY ("fact_node_id") REFERENCES "public"."fact_node"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_learning_objective" ADD CONSTRAINT "block_learning_objective_block_id_block_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_learning_objective" ADD CONSTRAINT "block_learning_objective_learning_objective_id_learning_objective_id_fk" FOREIGN KEY ("learning_objective_id") REFERENCES "public"."learning_objective"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_version" ADD CONSTRAINT "block_version_block_id_block_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_objective" ADD CONSTRAINT "learning_objective_concept_id_concept_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."concept"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_block" ADD CONSTRAINT "page_block_page_id_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_block" ADD CONSTRAINT "page_block_block_id_block_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."block"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_learning_objective" ADD CONSTRAINT "page_learning_objective_page_id_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_learning_objective" ADD CONSTRAINT "page_learning_objective_learning_objective_id_learning_objective_id_fk" FOREIGN KEY ("learning_objective_id") REFERENCES "public"."learning_objective"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_assessment" ADD CONSTRAINT "quiz_assessment_quiz_block_id_block_id_fk" FOREIGN KEY ("quiz_block_id") REFERENCES "public"."block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_assessment" ADD CONSTRAINT "quiz_assessment_assessment_block_id_block_id_fk" FOREIGN KEY ("assessment_block_id") REFERENCES "public"."block"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "derived_source" ADD CONSTRAINT "derived_source_derived_block_id_block_id_fk" FOREIGN KEY ("derived_block_id") REFERENCES "public"."block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "derived_source" ADD CONSTRAINT "derived_source_source_block_id_block_id_fk" FOREIGN KEY ("source_block_id") REFERENCES "public"."block"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adr" ADD CONSTRAINT "adr_rfc_id_rfc_id_fk" FOREIGN KEY ("rfc_id") REFERENCES "public"."rfc"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_rule_ref_validation_rule_val_id_fk" FOREIGN KEY ("rule_ref") REFERENCES "public"."validation_rule"("val_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exception_record" ADD CONSTRAINT "exception_record_rule_validation_rule_val_id_fk" FOREIGN KEY ("rule") REFERENCES "public"."validation_rule"("val_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "override_record" ADD CONSTRAINT "override_record_rule_validation_rule_val_id_fk" FOREIGN KEY ("rule") REFERENCES "public"."validation_rule"("val_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "concept_lifecycle_event_concept_id_idx" ON "concept_lifecycle_event" USING btree ("concept_id");--> statement-breakpoint
CREATE INDEX "fact_node_concept_id_idx" ON "fact_node" USING btree ("concept_id");--> statement-breakpoint
CREATE INDEX "fact_node_volatility_tier_idx" ON "fact_node" USING btree ("volatility_tier");--> statement-breakpoint
CREATE INDEX "block_type_idx" ON "block" USING btree ("type");--> statement-breakpoint
CREATE INDEX "block_status_idx" ON "block" USING btree ("status");--> statement-breakpoint
CREATE INDEX "block_subject_status_idx" ON "block" USING btree ("subject","status");--> statement-breakpoint
CREATE INDEX "block_concept_concept_id_idx" ON "block_concept" USING btree ("concept_id");--> statement-breakpoint
CREATE INDEX "block_fact_ref_fact_node_id_idx" ON "block_fact_ref" USING btree ("fact_node_id");--> statement-breakpoint
CREATE INDEX "edge_from_id_edge_type_idx" ON "edge" USING btree ("from_id","edge_type");--> statement-breakpoint
CREATE INDEX "edge_to_id_edge_type_idx" ON "edge" USING btree ("to_id","edge_type");--> statement-breakpoint
CREATE INDEX "stale_dependency_queue_magnitude_owner_idx" ON "stale_dependency_queue" USING btree ("change_magnitude","owner_id");