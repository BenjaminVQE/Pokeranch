CREATE TABLE "building_pokemon" (
	"instance_id" uuid PRIMARY KEY NOT NULL,
	"building_id" uuid NOT NULL,
	"placed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "buildings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"level" smallint DEFAULT 0 NOT NULL,
	"x" smallint NOT NULL,
	"y" smallint NOT NULL,
	"upgrade_target" smallint,
	"upgrade_ends_at" timestamp with time zone,
	"stored" double precision DEFAULT 0 NOT NULL,
	"accrued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ranches" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"trophies" integer DEFAULT 0 NOT NULL,
	"shield_until" timestamp with time zone,
	"layout_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "building_pokemon" ADD CONSTRAINT "building_pokemon_instance_id_pokemon_instances_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."pokemon_instances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "building_pokemon" ADD CONSTRAINT "building_pokemon_building_id_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."buildings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_user_id_ranches_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."ranches"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ranches" ADD CONSTRAINT "ranches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "buildings_user_idx" ON "buildings" USING btree ("user_id");