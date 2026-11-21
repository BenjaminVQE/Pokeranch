CREATE TABLE "rallies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" uuid NOT NULL,
	"host_user_id" uuid NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"status" text DEFAULT 'gathering' NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"arrive_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rally_members" (
	"rally_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"army_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rally_members_rally_id_user_id_pk" PRIMARY KEY("rally_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "world_camps" ADD COLUMN "boss" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rallies" ADD CONSTRAINT "rallies_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rallies" ADD CONSTRAINT "rallies_host_user_id_users_id_fk" FOREIGN KEY ("host_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rally_members" ADD CONSTRAINT "rally_members_rally_id_rallies_id_fk" FOREIGN KEY ("rally_id") REFERENCES "public"."rallies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rally_members" ADD CONSTRAINT "rally_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rally_members" ADD CONSTRAINT "rally_members_army_id_armies_id_fk" FOREIGN KEY ("army_id") REFERENCES "public"."armies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rallies_guild_idx" ON "rallies" USING btree ("guild_id","status");--> statement-breakpoint
CREATE INDEX "rallies_start_idx" ON "rallies" USING btree ("status","start_at");