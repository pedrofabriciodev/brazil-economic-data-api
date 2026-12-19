CREATE TYPE "public"."import_run_status" AS ENUM('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'SKIPPED');--> statement-breakpoint
CREATE TABLE "data_sources" (
	"code" text PRIMARY KEY NOT NULL,
	"institution" text NOT NULL,
	"resource_name" text NOT NULL,
	"reference_url" text NOT NULL,
	"retrieval_url" text NOT NULL,
	"attribution" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_checkpoints" (
	"source_code" text NOT NULL,
	"resource_key" text NOT NULL,
	"last_successful_run_id" uuid NOT NULL,
	"cursor" jsonb NOT NULL,
	CONSTRAINT "import_checkpoints_source_code_resource_key_pk" PRIMARY KEY("source_code","resource_key")
);
--> statement-breakpoint
CREATE TABLE "import_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_code" text NOT NULL,
	"resource_key" text NOT NULL,
	"scope" jsonb NOT NULL,
	"status" "import_run_status" DEFAULT 'PENDING' NOT NULL,
	"retry_of_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"records_read" integer DEFAULT 0 NOT NULL,
	"records_published" integer DEFAULT 0 NOT NULL,
	"records_rejected" integer DEFAULT 0 NOT NULL,
	"failure_code" text,
	"failure_message" text,
	CONSTRAINT "import_runs_resource_identity" UNIQUE("source_code","resource_key","id"),
	CONSTRAINT "import_runs_no_self_retry" CHECK ("import_runs"."retry_of_run_id" <> "import_runs"."id"),
	CONSTRAINT "import_runs_counts" CHECK ("import_runs"."records_read" >= 0 AND "import_runs"."records_published" >= 0 AND "import_runs"."records_rejected" >= 0),
	CONSTRAINT "import_runs_times" CHECK (
      ("import_runs"."started_at" IS NULL OR "import_runs"."started_at" >= "import_runs"."created_at") AND
      ("import_runs"."finished_at" IS NULL OR "import_runs"."finished_at" >= COALESCE("import_runs"."started_at", "import_runs"."created_at"))
    ),
	CONSTRAINT "import_runs_status_times" CHECK (
      ("import_runs"."started_at" IS NOT NULL) = ("import_runs"."status" IN ('RUNNING', 'COMPLETED', 'FAILED')) AND
      ("import_runs"."finished_at" IS NOT NULL) = ("import_runs"."status" IN ('SKIPPED', 'COMPLETED', 'FAILED'))
    ),
	CONSTRAINT "import_runs_failure_details" CHECK ("import_runs"."status" <> 'FAILED' OR ("import_runs"."failure_code" IS NOT NULL AND "import_runs"."failure_message" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "indicator_series" (
	"code" text PRIMARY KEY NOT NULL,
	"source_code" text NOT NULL,
	"name" text NOT NULL,
	"definition" text NOT NULL,
	"frequency" text NOT NULL,
	"unit" text NOT NULL,
	"geographic_scope" text NOT NULL,
	"source_metadata" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "observation_revisions" (
	"observation_id" uuid NOT NULL,
	"revision_number" integer NOT NULL,
	"import_run_id" uuid NOT NULL,
	"value" numeric NOT NULL,
	"collected_at" timestamp with time zone NOT NULL,
	"source_published_at" timestamp with time zone,
	"source_modified_on" date,
	CONSTRAINT "observation_revisions_observation_id_revision_number_pk" PRIMARY KEY("observation_id","revision_number"),
	CONSTRAINT "observation_revisions_positive_number" CHECK ("observation_revisions"."revision_number" > 0)
);
--> statement-breakpoint
CREATE TABLE "observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_code" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"dimensions" jsonb NOT NULL,
	CONSTRAINT "observations_identity_unique" UNIQUE("series_code","period_start","period_end","dimensions"),
	CONSTRAINT "observations_period_order" CHECK ("observations"."period_end" >= "observations"."period_start")
);
--> statement-breakpoint
ALTER TABLE "import_checkpoints" ADD CONSTRAINT "import_checkpoints_run_fk" FOREIGN KEY ("source_code","resource_key","last_successful_run_id") REFERENCES "public"."import_runs"("source_code","resource_key","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_runs" ADD CONSTRAINT "import_runs_source_code_data_sources_code_fk" FOREIGN KEY ("source_code") REFERENCES "public"."data_sources"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_runs" ADD CONSTRAINT "import_runs_retry_fk" FOREIGN KEY ("source_code","resource_key","retry_of_run_id") REFERENCES "public"."import_runs"("source_code","resource_key","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indicator_series" ADD CONSTRAINT "indicator_series_source_code_data_sources_code_fk" FOREIGN KEY ("source_code") REFERENCES "public"."data_sources"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observation_revisions" ADD CONSTRAINT "observation_revisions_observation_id_observations_id_fk" FOREIGN KEY ("observation_id") REFERENCES "public"."observations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observation_revisions" ADD CONSTRAINT "observation_revisions_import_run_id_import_runs_id_fk" FOREIGN KEY ("import_run_id") REFERENCES "public"."import_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observations" ADD CONSTRAINT "observations_series_code_indicator_series_code_fk" FOREIGN KEY ("series_code") REFERENCES "public"."indicator_series"("code") ON DELETE no action ON UPDATE no action;