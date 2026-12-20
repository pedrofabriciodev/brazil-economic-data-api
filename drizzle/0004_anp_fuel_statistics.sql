CREATE TABLE "fuel_statistics" (
	"frequency" text NOT NULL,
	"level" text NOT NULL,
	"location" text NOT NULL,
	"state" text NOT NULL,
	"product" text NOT NULL,
	"unit" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"mean" numeric NOT NULL,
	"minimum" numeric,
	"maximum" numeric,
	"sample_count" integer,
	"import_run_id" uuid NOT NULL,
	CONSTRAINT "fuel_statistics_frequency_level_period_start_state_location_product_unit_pk" PRIMARY KEY("frequency","level","period_start","state","location","product","unit"),
	CONSTRAINT "fuel_statistics_bounds" CHECK ("fuel_statistics"."period_end">="fuel_statistics"."period_start" and "fuel_statistics"."sample_count">=0 and "fuel_statistics"."minimum"<="fuel_statistics"."maximum")
);
--> statement-breakpoint
ALTER TABLE "fuel_statistics" ADD CONSTRAINT "fuel_statistics_import_run_id_import_runs_id_fk" FOREIGN KEY ("import_run_id") REFERENCES "public"."import_runs"("id") ON DELETE no action ON UPDATE no action;