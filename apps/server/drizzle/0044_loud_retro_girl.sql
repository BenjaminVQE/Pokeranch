CREATE TABLE "sanctuaries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"realm" smallint NOT NULL,
	"slot" smallint NOT NULL,
	"x" smallint NOT NULL,
	"y" smallint NOT NULL,
	"guild_id" uuid,
	"captured_by" uuid,
	"guardians" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"held_until" timestamp with time zone,
	"protected_until" timestamp with time zone,
	"captures" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sanctuaries" ADD CONSTRAINT "sanctuaries_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sanctuaries" ADD CONSTRAINT "sanctuaries_captured_by_users_id_fk" FOREIGN KEY ("captured_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sanctuaries_slot_idx" ON "sanctuaries" USING btree ("realm","slot");