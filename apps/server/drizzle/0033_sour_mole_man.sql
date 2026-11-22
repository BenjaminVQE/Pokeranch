CREATE TABLE "raid_progress" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"day" text DEFAULT '' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"best_damage" integer DEFAULT 0 NOT NULL,
	"pity" integer DEFAULT 0 NOT NULL,
	"total_attempts" integer DEFAULT 0 NOT NULL,
	"drops" integer DEFAULT 0 NOT NULL,
	"record_damage" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "raid_progress" ADD CONSTRAINT "raid_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;