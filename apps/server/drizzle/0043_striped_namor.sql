ALTER TABLE "cities" ADD COLUMN "dojo_type" text;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "dojo_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "market_day" text;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "market_used" integer DEFAULT 0 NOT NULL;