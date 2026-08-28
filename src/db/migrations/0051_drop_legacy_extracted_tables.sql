-- Migration 0051: Drop legacy extracted domain tables and daily_metrics
-- PRELAUNCH-CORE-PHYSICAL-CLEANUP-IMPLEMENT-A
-- NO CASCADE — Strict topological drop order

-- BATCH 1: Leaf tables with zero incoming foreign keys
DROP TABLE IF EXISTS "social_post_likes";
--> statement-breakpoint
DROP TABLE IF EXISTS "social_post_bookmarks";
--> statement-breakpoint
DROP TABLE IF EXISTS "social_reports";
--> statement-breakpoint
DROP TABLE IF EXISTS "social_notifications";
--> statement-breakpoint
DROP TABLE IF EXISTS "social_mentions";
--> statement-breakpoint
DROP TABLE IF EXISTS "social_post_comments";
--> statement-breakpoint
DROP TABLE IF EXISTS "ai_coach_messages";
--> statement-breakpoint
DROP TABLE IF EXISTS "ai_coach_usage";
--> statement-breakpoint
DROP TABLE IF EXISTS "ai_coach_rate_limits";
--> statement-breakpoint
DROP TABLE IF EXISTS "ai_coach_threads";
--> statement-breakpoint
DROP TABLE IF EXISTS "insights";
--> statement-breakpoint
DROP TABLE IF EXISTS "settings";
--> statement-breakpoint
DROP TABLE IF EXISTS "sr_reviews";
--> statement-breakpoint
DROP TABLE IF EXISTS "exam_subject_results";
--> statement-breakpoint
DROP TABLE IF EXISTS "exam_topic_results";
--> statement-breakpoint

-- BATCH 2: Central join & hub tables (removes cross-table policies & unblocks parents)
DROP TABLE IF EXISTS "social_posts";
--> statement-breakpoint
DROP TABLE IF EXISTS "sr_items";
--> statement-breakpoint
DROP TABLE IF EXISTS "wrong_answers";
--> statement-breakpoint

-- BATCH 3: Core study progression, planner hierarchy, and unblocked social dimensions
DROP TABLE IF EXISTS "social_follows";
--> statement-breakpoint
DROP TABLE IF EXISTS "social_blocks";
--> statement-breakpoint
DROP TABLE IF EXISTS "social_profiles";
--> statement-breakpoint
DROP TABLE IF EXISTS "daily_metrics";
--> statement-breakpoint
DROP TABLE IF EXISTS "user_topic_progress";
--> statement-breakpoint
DROP TABLE IF EXISTS "study_sessions";
--> statement-breakpoint
DROP TABLE IF EXISTS "exams";
--> statement-breakpoint
DROP TABLE IF EXISTS "tasks";
--> statement-breakpoint
DROP TABLE IF EXISTS "program_days";
