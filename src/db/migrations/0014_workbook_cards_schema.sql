CREATE TABLE "workbook_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"topic_id" uuid NOT NULL,
	"question_face" text NOT NULL,
	"answer_face" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workbook_cards" ADD CONSTRAINT "workbook_cards_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workbook_cards_user_topic_idx" ON "workbook_cards" USING btree ("user_id","topic_id");