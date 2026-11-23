CREATE TABLE "usage_daily" (
	"day" text NOT NULL,
	"feature" text NOT NULL,
	"user_id" uuid NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "usage_daily_day_feature_user_id_pk" PRIMARY KEY("day","feature","user_id")
);
--> statement-breakpoint
ALTER TABLE "usage_daily" ADD CONSTRAINT "usage_daily_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usage_daily_day_idx" ON "usage_daily" USING btree ("day");