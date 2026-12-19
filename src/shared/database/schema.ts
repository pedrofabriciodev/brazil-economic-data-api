import { sql } from 'drizzle-orm';
import {
  check,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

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

export const observations = pgTable(
  'observations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    seriesCode: text('series_code')
      .notNull()
      .references(() => indicatorSeries.code),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    dimensions: jsonb('dimensions').$type<Record<string, string>>().notNull(),
  },
  (table) => [
    unique('observations_identity_unique').on(
      table.seriesCode,
      table.periodStart,
      table.periodEnd,
      table.dimensions,
    ),
    check(
      'observations_period_order',
      sql`${table.periodEnd} >= ${table.periodStart}`,
    ),
  ],
);

export const observationRevisions = pgTable(
  'observation_revisions',
  {
    observationId: uuid('observation_id')
      .notNull()
      .references(() => observations.id),
    revisionNumber: integer('revision_number').notNull(),
    value: numeric('value').notNull(),
    collectedAt: timestamp('collected_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
    sourcePublishedAt: timestamp('source_published_at', {
      withTimezone: true,
      mode: 'string',
    }),
    sourceModifiedOn: date('source_modified_on'),
  },
  (table) => [
    primaryKey({
      columns: [table.observationId, table.revisionNumber],
    }),
    check(
      'observation_revisions_positive_number',
      sql`${table.revisionNumber} > 0`,
    ),
  ],
);
