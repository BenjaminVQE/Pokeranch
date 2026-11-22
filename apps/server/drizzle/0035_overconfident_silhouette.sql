CREATE TABLE "raid_crystals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"realm" smallint DEFAULT 0 NOT NULL,
	"x" smallint NOT NULL,
	"y" smallint NOT NULL,
	"species_id" smallint NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "raid_crystals_realm_idx" ON "raid_crystals" USING btree ("realm","ends_at");