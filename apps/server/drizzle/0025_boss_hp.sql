CREATE TABLE "boss_damage" (
	"event_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"damage" integer DEFAULT 0 NOT NULL,
	"attacks" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "boss_damage_event_id_user_id_pk" PRIMARY KEY("event_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "boss_events" ADD COLUMN "hp" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "boss_events" ADD COLUMN "max_hp" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "boss_damage" ADD CONSTRAINT "boss_damage_event_id_boss_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."boss_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boss_damage" ADD CONSTRAINT "boss_damage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;