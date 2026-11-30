CREATE TABLE "arena_wallets" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"tokens" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "arena_wallets" ADD CONSTRAINT "arena_wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;