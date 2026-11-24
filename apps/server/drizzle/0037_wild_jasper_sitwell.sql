ALTER TABLE "wallets" ADD COLUMN "pokedollars_earned" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Starting point for the Pokédollars won before the counter existed: what the fights paid (each fight kept its rewards), and at least
-- the money held today (it was won one way or another): the total can never be lower than the balance
UPDATE "wallets" w SET "pokedollars_earned" = GREATEST("pokedollars", COALESCE((SELECT SUM(("b"."rewards"->>'pokedollars')::bigint) FROM "battles" "b" WHERE "b"."user_id" = w."user_id" AND "b"."rewards" ? 'pokedollars'), 0));
