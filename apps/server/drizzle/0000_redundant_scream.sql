CREATE TABLE "balls_inventory" (
	"user_id" uuid NOT NULL,
	"ball_type" text NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "balls_inventory_user_id_ball_type_pk" PRIMARY KEY("user_id","ball_type")
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"content" text NOT NULL,
	"type" text DEFAULT 'message' NOT NULL,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "claimed_rewards" (
	"user_id" uuid NOT NULL,
	"reward_key" text NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "claimed_rewards_user_id_reward_key_pk" PRIMARY KEY("user_id","reward_key")
);
--> statement-breakpoint
CREATE TABLE "gacha_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"ball_type" text NOT NULL,
	"species_id" smallint NOT NULL,
	"is_shiny" boolean NOT NULL,
	"rarity" text NOT NULL,
	"result_instance_id" uuid,
	"rng_audit" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gacha_pity" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"counter" integer DEFAULT 0 NOT NULL,
	"total_opened" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"response" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
CREATE TABLE "pokedex_entries" (
	"user_id" uuid NOT NULL,
	"species_id" smallint NOT NULL,
	"seen" boolean DEFAULT true NOT NULL,
	"caught" boolean DEFAULT false NOT NULL,
	"caught_shiny" boolean DEFAULT false NOT NULL,
	"is_new" boolean DEFAULT true NOT NULL,
	"first_caught_at" timestamp with time zone,
	CONSTRAINT "pokedex_entries_user_id_species_id_pk" PRIMARY KEY("user_id","species_id")
);
--> statement-breakpoint
CREATE TABLE "pokemon_instances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"species_id" smallint NOT NULL,
	"stars" smallint DEFAULT 1 NOT NULL,
	"is_shiny" boolean DEFAULT false NOT NULL,
	"level" smallint DEFAULT 1 NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"nickname" text,
	"locked" boolean DEFAULT false NOT NULL,
	"is_new" boolean DEFAULT true NOT NULL,
	"obtained_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"discord_id" text NOT NULL,
	"pseudo" text NOT NULL,
	"avatar" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"pokedollars" bigint DEFAULT 0 NOT NULL,
	"baies" bigint DEFAULT 0 NOT NULL,
	"last_daily_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "balls_inventory" ADD CONSTRAINT "balls_inventory_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claimed_rewards" ADD CONSTRAINT "claimed_rewards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gacha_logs" ADD CONSTRAINT "gacha_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gacha_pity" ADD CONSTRAINT "gacha_pity_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pokedex_entries" ADD CONSTRAINT "pokedex_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pokemon_instances" ADD CONSTRAINT "pokemon_instances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_messages_created_idx" ON "chat_messages" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "gacha_logs_user_idx" ON "gacha_logs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "pokemon_instances_user_idx" ON "pokemon_instances" USING btree ("user_id","species_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_discord_id_idx" ON "users" USING btree ("discord_id");