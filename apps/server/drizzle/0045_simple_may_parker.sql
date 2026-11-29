CREATE TABLE "arena_scores" (
	"user_id" uuid NOT NULL,
	"week" text NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"day" text DEFAULT '' NOT NULL,
	"attacked" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"podium" boolean DEFAULT false NOT NULL,
	"closed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "arena_scores_user_id_week_pk" PRIMARY KEY("user_id","week")
);
--> statement-breakpoint
CREATE TABLE "arena_teams" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"team" jsonb NOT NULL,
	"partner_instance_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "arena_teams_user_id_kind_pk" PRIMARY KEY("user_id","kind")
);
--> statement-breakpoint
ALTER TABLE "arena_scores" ADD CONSTRAINT "arena_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arena_teams" ADD CONSTRAINT "arena_teams_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "arena_scores_week_idx" ON "arena_scores" USING btree ("week","points");