ALTER TABLE "cities" ADD COLUMN "research" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "research_tech" text;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "research_ends_at" timestamp with time zone;