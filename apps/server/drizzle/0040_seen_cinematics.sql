ALTER TABLE "users" ADD COLUMN "seen_cinematics" text[] DEFAULT '{}' NOT NULL;
--> statement-breakpoint
-- Players who already exist know about the fusion: only the awakening cinematic (a new feature) is left to show them
UPDATE "users" SET "seen_cinematics" = ARRAY['fusion'];