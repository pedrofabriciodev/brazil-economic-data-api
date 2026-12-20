CREATE TABLE "fuel_price_revisions" (
	"cnpj" text NOT NULL,
	"product" text NOT NULL,
	"survey_date" date NOT NULL,
	"revision" integer NOT NULL,
	"price" numeric NOT NULL,
	"unit" text NOT NULL,
	"state" text NOT NULL,
	"municipality" text NOT NULL,
	"retailer" jsonb NOT NULL,
	"collected_at" timestamp with time zone NOT NULL,
	"import_run_id" uuid NOT NULL,
	CONSTRAINT "fuel_price_revisions_cnpj_product_survey_date_revision_pk" PRIMARY KEY("cnpj","product","survey_date","revision"),
	CONSTRAINT "fuel_price_positive" CHECK ("fuel_price_revisions"."price">0 and "fuel_price_revisions"."revision">0)
);
--> statement-breakpoint
ALTER TABLE "fuel_price_revisions" ADD CONSTRAINT "fuel_price_revisions_import_run_id_import_runs_id_fk" FOREIGN KEY ("import_run_id") REFERENCES "public"."import_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fuel_price_location_idx" ON "fuel_price_revisions" USING btree ("product","survey_date","state","municipality");