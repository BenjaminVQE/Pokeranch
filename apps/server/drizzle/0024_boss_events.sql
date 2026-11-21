CREATE TABLE "boss_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"x" smallint NOT NULL,
	"y" smallint NOT NULL,
	"seed" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "boss_events_status_idx" ON "boss_events" USING btree ("status","ends_at");--> statement-breakpoint
ALTER TABLE "world_camps" DROP COLUMN "boss";