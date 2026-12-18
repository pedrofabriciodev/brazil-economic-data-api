import { jsonb, pgTable, text } from 'drizzle-orm/pg-core';

export const dataSources = pgTable('data_sources', {
  code: text('code').primaryKey(),
  institution: text('institution').notNull(),
  resourceName: text('resource_name').notNull(),
  referenceUrl: text('reference_url').notNull(),
  retrievalUrl: text('retrieval_url').notNull(),
  attribution: text('attribution').notNull(),
});

export const indicatorSeries = pgTable('indicator_series', {
  code: text('code').primaryKey(),
  sourceCode: text('source_code')
    .notNull()
    .references(() => dataSources.code),
  name: text('name').notNull(),
  definition: text('definition').notNull(),
  frequency: text('frequency').notNull(),
  unit: text('unit').notNull(),
  geographicScope: text('geographic_scope').notNull(),
  sourceMetadata: jsonb('source_metadata')
    .$type<Record<string, string | number>>()
    .notNull(),
});
