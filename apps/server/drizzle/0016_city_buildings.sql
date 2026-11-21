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
	"cx" smallint NOT NULL,
	"cy" smallint NOT NULL,
	"upgrade_target" smallint,
	"upgrade_ends_at" timestamp with time zone,
	"stored" double precision DEFAULT 0 NOT NULL,
	"accrued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guild_helps" (
	"work_id" uuid NOT NULL,
	"target" smallint NOT NULL,
	"helper_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guild_helps_work_id_target_helper_id_pk" PRIMARY KEY("work_id","target","helper_id")
);
--> statement-breakpoint
ALTER TABLE "building_pokemon" ADD CONSTRAINT "building_pokemon_instance_id_pokemon_instances_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."pokemon_instances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "building_pokemon" ADD CONSTRAINT "building_pokemon_building_id_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."buildings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guild_helps" ADD CONSTRAINT "guild_helps_helper_id_users_id_fk" FOREIGN KEY ("helper_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "buildings_user_idx" ON "buildings" USING btree ("user_id");