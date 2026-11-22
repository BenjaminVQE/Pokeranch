CREATE TABLE "form_items" (
	"user_id" uuid NOT NULL,
	"item" text NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "form_items_user_id_item_pk" PRIMARY KEY("user_id","item")
);
--> statement-breakpoint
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
CREATE TABLE "raid_progress" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"day" text DEFAULT '' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"best_damage" integer DEFAULT 0 NOT NULL,
	"best_run" text DEFAULT '' NOT NULL,
	"best_party" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pity" integer DEFAULT 0 NOT NULL,
	"total_attempts" integer DEFAULT 0 NOT NULL,
	"drops" integer DEFAULT 0 NOT NULL,
	"record_damage" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "form_items" ADD CONSTRAINT "form_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raid_progress" ADD CONSTRAINT "raid_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "raid_crystals_realm_idx" ON "raid_crystals" USING btree ("realm","ends_at");