ALTER TABLE "fact_node_version" DROP CONSTRAINT "fact_node_version_fact_node_id_fact_node_id_fk";
--> statement-breakpoint
ALTER TABLE "block_version" DROP CONSTRAINT "block_version_block_id_block_id_fk";
--> statement-breakpoint
ALTER TABLE "fact_node_version" ADD CONSTRAINT "fact_node_version_fact_node_id_fact_node_id_fk" FOREIGN KEY ("fact_node_id") REFERENCES "public"."fact_node"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_version" ADD CONSTRAINT "block_version_block_id_block_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."block"("id") ON DELETE restrict ON UPDATE no action;