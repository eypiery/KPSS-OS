ALTER TABLE "social_notifications" DROP CONSTRAINT "social_notifications_source_consistency_check";--> statement-breakpoint
CREATE UNIQUE INDEX "social_notifications_post_mentioned_dedupe_idx" ON "social_notifications" USING btree ("recipient_user_id","actor_user_id","post_id") WHERE "social_notifications"."notification_type" = 'post_mentioned';--> statement-breakpoint
CREATE UNIQUE INDEX "social_notifications_comment_mentioned_dedupe_idx" ON "social_notifications" USING btree ("recipient_user_id","comment_id") WHERE "social_notifications"."notification_type" = 'comment_mentioned';--> statement-breakpoint
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_source_consistency_check" CHECK (
        case notification_type
          when 'post_liked' then post_id is not null and comment_id is null
          when 'post_commented' then post_id is not null and comment_id is not null
          when 'follow' then post_id is null and comment_id is null
          when 'follow_request' then post_id is null and comment_id is null
          when 'follow_accepted' then post_id is null and comment_id is null
          when 'post_mentioned' then post_id is not null and comment_id is null
          when 'comment_mentioned' then post_id is not null and comment_id is not null
        end
      );