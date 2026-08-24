CREATE TABLE "governance_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" text NOT NULL,
	"entity_ref" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"actor_role" "ke_role" NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
