CREATE TABLE "battles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"ref" text NOT NULL,
	"seed" integer NOT NULL,
	"player_team" jsonb NOT NULL,
	"enemy_team" jsonb NOT NULL,
	"winner" smallint NOT NULL,
	"rewards" jsonb NOT NULL,
	"capture" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pve_progress" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"gym_badges" integer DEFAULT 0 NOT NULL,
	"tower_max_floor" integer DEFAULT 0 NOT NULL,
	"wild_wins" integer DEFAULT 0 NOT NULL,
	"captures" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pokemon_instances" ALTER COLUMN "level" SET DEFAULT 5;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "pve_team" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN "energy" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN "energy_updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "battles" ADD CONSTRAINT "battles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pve_progress" ADD CONSTRAINT "pve_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "battles_user_idx" ON "battles" USING btree ("user_id","created_at");--> statement-breakpoint
UPDATE "pokemon_instances" SET "level" = 5 WHERE "level" < 5;
