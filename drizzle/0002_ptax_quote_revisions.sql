CREATE TABLE "ptax_quote_revisions" (
	"time_key" text NOT NULL,
	"type_key" text NOT NULL,
	"revision" integer NOT NULL,
	"quoted_at" text NOT NULL,
	"bulletin_type" text NOT NULL,
	"buy" numeric NOT NULL,
	"sell" numeric NOT NULL,
	"collected_at" timestamp with time zone NOT NULL,
	"import_run_id" uuid NOT NULL,
	CONSTRAINT "ptax_quote_revisions_time_key_type_key_revision_pk" PRIMARY KEY("time_key","type_key","revision"),
	CONSTRAINT "ptax_valid_quote" CHECK ("ptax_quote_revisions"."revision">0 and "ptax_quote_revisions"."buy">0 and "ptax_quote_revisions"."sell">0 and "ptax_quote_revisions"."time_key">='1994-07-01')
);
--> statement-breakpoint
ALTER TABLE "ptax_quote_revisions" ADD CONSTRAINT "ptax_quote_revisions_import_run_id_import_runs_id_fk" FOREIGN KEY ("import_run_id") REFERENCES "public"."import_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ptax_quote_visibility_idx" ON "ptax_quote_revisions" USING btree ("time_key","type_key","collected_at" DESC NULLS LAST,"revision" DESC NULLS LAST);