CREATE TABLE "api_consumers" (
	"email" text PRIMARY KEY NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"key_digest" text,
	CONSTRAINT "api_consumers_id_unique" UNIQUE("id"),
	CONSTRAINT "api_consumers_key_digest_unique" UNIQUE("key_digest")
);
--> statement-breakpoint
CREATE TABLE "api_key_challenges" (
	"email" text NOT NULL,
	"action" text NOT NULL,
	"token_digest" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "api_key_challenges_email_action_pk" PRIMARY KEY("email","action"),
	CONSTRAINT "api_key_challenges_token_digest_unique" UNIQUE("token_digest"),
	CONSTRAINT "api_key_challenge_action" CHECK ("api_key_challenges"."action" in ('issue','rotate','revoke'))
);
