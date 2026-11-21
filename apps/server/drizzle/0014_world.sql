CREATE TABLE "armies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"slot" smallint NOT NULL,
	"status" text DEFAULT 'home' NOT NULL,
	"from_x" double precision DEFAULT 0 NOT NULL,
	"from_y" double precision DEFAULT 0 NOT NULL,
	"to_x" double precision DEFAULT 0 NOT NULL,
	"to_y" double precision DEFAULT 0 NOT NULL,
	"depart_at" timestamp with time zone,
	"arrive_at" timestamp with time zone,
	"target_kind" text,
	"target_id" uuid,
	"next_event" text,
	"next_event_at" timestamp with time zone,
	"carried_type" text,
	"carried_amount" integer DEFAULT 0 NOT NULL,
	"gather_started_at" timestamp with time zone,
	"gather_ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "army_pokemon" (
	"instance_id" uuid PRIMARY KEY NOT NULL,
	"army_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"x" smallint NOT NULL,
	"y" smallint NOT NULL,
	"level" smallint DEFAULT 1 NOT NULL,
	"upgrade_target" smallint,
	"upgrade_ends_at" timestamp with time zone,
	"shield_until" timestamp with time zone,
	"trophies" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guild_helps" (
	"city_user_id" uuid NOT NULL,
	"target" smallint NOT NULL,
	"helper_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guild_helps_city_user_id_target_helper_id_pk" PRIMARY KEY("city_user_id","target","helper_id")
);
--> statement-breakpoint
CREATE TABLE "world_camps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slot" integer NOT NULL,
	"level" smallint NOT NULL,
	"x" smallint NOT NULL,
	"y" smallint NOT NULL,
	"respawns" integer DEFAULT 0 NOT NULL,
	"defeated_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "world_nodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slot" integer NOT NULL,
	"type" text NOT NULL,
	"level" smallint NOT NULL,
	"x" smallint NOT NULL,
	"y" smallint NOT NULL,
	"amount" integer NOT NULL,
	"gathered_by" uuid,
	"respawn_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "world_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"battle_id" integer,
	"data" jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "armies" ADD CONSTRAINT "armies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "army_pokemon" ADD CONSTRAINT "army_pokemon_instance_id_pokemon_instances_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."pokemon_instances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "army_pokemon" ADD CONSTRAINT "army_pokemon_army_id_armies_id_fk" FOREIGN KEY ("army_id") REFERENCES "public"."armies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guild_helps" ADD CONSTRAINT "guild_helps_city_user_id_users_id_fk" FOREIGN KEY ("city_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guild_helps" ADD CONSTRAINT "guild_helps_helper_id_users_id_fk" FOREIGN KEY ("helper_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "world_reports" ADD CONSTRAINT "world_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "armies_user_slot_idx" ON "armies" USING btree ("user_id","slot");--> statement-breakpoint
CREATE INDEX "armies_next_event_idx" ON "armies" USING btree ("next_event_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cities_pos_idx" ON "cities" USING btree ("x","y");--> statement-breakpoint
CREATE UNIQUE INDEX "world_camps_slot_idx" ON "world_camps" USING btree ("slot");--> statement-breakpoint
CREATE UNIQUE INDEX "world_nodes_slot_idx" ON "world_nodes" USING btree ("slot");--> statement-breakpoint
CREATE INDEX "world_reports_user_idx" ON "world_reports" USING btree ("user_id","created_at");