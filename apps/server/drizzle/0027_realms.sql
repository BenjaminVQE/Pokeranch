DROP INDEX "cities_pos_idx";--> statement-breakpoint
DROP INDEX "world_camps_slot_idx";--> statement-breakpoint
DROP INDEX "world_nodes_slot_idx";--> statement-breakpoint
ALTER TABLE "boss_events" ADD COLUMN "realm" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "realm" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "moved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "world_camps" ADD COLUMN "realm" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "world_nodes" ADD COLUMN "realm" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "cities_pos_idx" ON "cities" USING btree ("realm","x","y");--> statement-breakpoint
CREATE UNIQUE INDEX "world_camps_slot_idx" ON "world_camps" USING btree ("realm","slot");--> statement-breakpoint
CREATE UNIQUE INDEX "world_nodes_slot_idx" ON "world_nodes" USING btree ("realm","slot");