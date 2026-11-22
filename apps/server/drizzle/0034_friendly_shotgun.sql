ALTER TABLE "raid_progress" ADD COLUMN "best_run" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "raid_progress" ADD COLUMN "best_party" jsonb DEFAULT '[]'::jsonb NOT NULL;