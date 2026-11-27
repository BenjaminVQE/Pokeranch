CREATE TABLE "world_quests" (
	"user_id" uuid NOT NULL,
	"day" text NOT NULL,
	"quests" jsonb NOT NULL,
	CONSTRAINT "world_quests_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "world_quests" ADD CONSTRAINT "world_quests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;