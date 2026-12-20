CREATE TABLE "api_rate_counters" (
	"bucket" text PRIMARY KEY NOT NULL,
	"minute_window" integer NOT NULL,
	"day_window" integer NOT NULL,
	"minute_count" integer NOT NULL,
	"day_count" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "api_rate_counters_day_idx" ON "api_rate_counters" USING btree ("day_window");