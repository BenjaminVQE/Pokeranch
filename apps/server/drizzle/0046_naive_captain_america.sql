CREATE TABLE "arena_movesets" (
	"user_id" uuid NOT NULL,
	"species_id" integer NOT NULL,
	"attacks" jsonb NOT NULL,
	CONSTRAINT "arena_movesets_user_id_species_id_pk" PRIMARY KEY("user_id","species_id")
);
--> statement-breakpoint
ALTER TABLE "arena_movesets" ADD CONSTRAINT "arena_movesets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;