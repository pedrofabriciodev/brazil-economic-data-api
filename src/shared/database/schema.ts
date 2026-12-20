import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  index,
} from 'drizzle-orm/pg-core';

export const dataSources = pgTable('data_sources', {
  code: text('code').primaryKey(),
  institution: text('institution').notNull(),
  resourceName: text('resource_name').notNull(),
  referenceUrl: text('reference_url').notNull(),
  retrievalUrl: text('retrieval_url').notNull(),
  attribution: text('attribution').notNull(),
});

export const apiConsumers = pgTable('api_consumers', {
  email: text('email').primaryKey(),
  id: uuid('id').defaultRandom().notNull().unique(),
  keyDigest: text('key_digest').unique(),
});

export const apiRateCounters = pgTable(
  'api_rate_counters',
  {
    bucket: text('bucket').primaryKey(),
    minuteWindow: integer('minute_window').notNull(),
    dayWindow: integer('day_window').notNull(),
    minuteCount: integer('minute_count').notNull(),
    dayCount: integer('day_count').notNull(),
  },
  (t) => [index('api_rate_counters_day_idx').on(t.dayWindow)],
);

export const apiKeyChallenges = pgTable(
  'api_key_challenges',
  {
    email: text('email').notNull(),
    action: text('action').$type<'issue' | 'rotate' | 'revoke'>().notNull(),
    tokenDigest: text('token_digest').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.email, t.action] }),
    check(
      'api_key_challenge_action',
      sql`${t.action} in ('issue','rotate','revoke')`,
    ),
  ],
);

export const fuelStatistics = pgTable(
  'fuel_statistics',
  {
    frequency: text('frequency').notNull(),
    level: text('level').notNull(),
    location: text('location').notNull(),
    state: text('state').notNull(),
    product: text('product').notNull(),
    unit: text('unit').notNull(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    mean: numeric('mean').notNull(),
    minimum: numeric('minimum'),
    maximum: numeric('maximum'),
    sampleCount: integer('sample_count'),
    importRunId: uuid('import_run_id')
      .notNull()
      .references(() => importRuns.id),
  },
  (t) => [
    primaryKey({
      columns: [
        t.frequency,
        t.level,
        t.periodStart,
        t.state,
        t.location,
        t.product,
        t.unit,
      ],
    }),
    check(
      'fuel_statistics_bounds',
      sql`${t.periodEnd}>=${t.periodStart} and ${t.sampleCount}>=0 and ${t.minimum}<=${t.maximum}`,
    ),
  ],
);

export const fuelPriceRevisions = pgTable(
  'fuel_price_revisions',
  {
    cnpj: text('cnpj').notNull(),
    product: text('product').notNull(),
    surveyDate: date('survey_date').notNull(),
    revision: integer('revision').notNull(),
    price: numeric('price').notNull(),
    unit: text('unit').notNull(),
    state: text('state').notNull(),
    municipality: text('municipality').notNull(),
    retailer: jsonb('retailer').notNull(),
    collectedAt: timestamp('collected_at', { withTimezone: true }).notNull(),
    importRunId: uuid('import_run_id')
      .notNull()
      .references(() => importRuns.id),
  },
  (t) => [
    primaryKey({ columns: [t.cnpj, t.product, t.surveyDate, t.revision] }),
    index('fuel_price_location_idx').on(
      t.product,
      t.surveyDate,
      t.state,
      t.municipality,
    ),
    check('fuel_price_positive', sql`${t.price}>0 and ${t.revision}>0`),
  ],
);

export const importRunStatus = pgEnum('import_run_status', [
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'SKIPPED',
]);

export const importRuns = pgTable(
  'import_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sourceCode: text('source_code')
      .notNull()
      .references(() => dataSources.code),
    resourceKey: text('resource_key').notNull(),
    scope: jsonb('scope').notNull(),
    status: importRunStatus('status').notNull().default('PENDING'),
    retryOfRunId: uuid('retry_of_run_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    recordsRead: integer('records_read').default(0).notNull(),
    recordsPublished: integer('records_published').default(0).notNull(),
    recordsRejected: integer('records_rejected').default(0).notNull(),
    failureCode: text('failure_code'),
    failureMessage: text('failure_message'),
  },
  (t) => [
    unique('import_runs_resource_identity').on(
      t.sourceCode,
      t.resourceKey,
      t.id,
    ),
    foreignKey({
      name: 'import_runs_retry_fk',
      columns: [t.sourceCode, t.resourceKey, t.retryOfRunId],
      foreignColumns: [t.sourceCode, t.resourceKey, t.id],
    }),
    check('import_runs_no_self_retry', sql`${t.retryOfRunId} <> ${t.id}`),
    check(
      'import_runs_counts',
      sql`${t.recordsRead} >= 0 AND ${t.recordsPublished} >= 0 AND ${t.recordsRejected} >= 0`,
    ),
    check(
      'import_runs_times',
      sql`
      (${t.startedAt} IS NULL OR ${t.startedAt} >= ${t.createdAt}) AND
      (${t.finishedAt} IS NULL OR ${t.finishedAt} >= COALESCE(${t.startedAt}, ${t.createdAt}))
    `,
    ),
    check(
      'import_runs_status_times',
      sql`
      (${t.startedAt} IS NOT NULL) = (${t.status} IN ('RUNNING', 'COMPLETED', 'FAILED')) AND
      (${t.finishedAt} IS NOT NULL) = (${t.status} IN ('SKIPPED', 'COMPLETED', 'FAILED'))
    `,
    ),
    check(
      'import_runs_failure_details',
      sql`${t.status} <> 'FAILED' OR (${t.failureCode} IS NOT NULL AND ${t.failureMessage} IS NOT NULL)`,
    ),
  ],
);

export const importCheckpoints = pgTable(
  'import_checkpoints',
  {
    sourceCode: text('source_code').notNull(),
    resourceKey: text('resource_key').notNull(),
    lastSuccessfulRunId: uuid('last_successful_run_id').notNull(),
    cursor: jsonb('cursor').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sourceCode, t.resourceKey] }),
    foreignKey({
      name: 'import_checkpoints_run_fk',
      columns: [t.sourceCode, t.resourceKey, t.lastSuccessfulRunId],
      foreignColumns: [
        importRuns.sourceCode,
        importRuns.resourceKey,
        importRuns.id,
      ],
    }),
  ],
);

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
    importRunId: uuid('import_run_id')
      .notNull()
      .references(() => importRuns.id),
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
    index('observation_revisions_as_of_idx').on(
      table.observationId,
      table.collectedAt.desc(),
      table.revisionNumber.desc(),
    ),
  ],
);

// The BCB source timestamp has no offset. Keep its original precision and label.
export const ptaxQuoteRevisions = pgTable(
  'ptax_quote_revisions',
  {
    timeKey: text('time_key').notNull(),
    typeKey: text('type_key').notNull(),
    revision: integer('revision').notNull(),
    quotedAt: text('quoted_at').notNull(),
    bulletinType: text('bulletin_type').notNull(),
    buy: numeric('buy').notNull(),
    sell: numeric('sell').notNull(),
    collectedAt: timestamp('collected_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
    importRunId: uuid('import_run_id')
      .notNull()
      .references(() => importRuns.id),
  },
  (t) => [
    primaryKey({ columns: [t.timeKey, t.typeKey, t.revision] }),
    check(
      'ptax_valid_quote',
      sql`${t.revision}>0 and ${t.buy}>0 and ${t.sell}>0 and ${t.timeKey}>='1994-07-01'`,
    ),
    index('ptax_quote_visibility_idx').on(
      t.timeKey,
      t.typeKey,
      t.collectedAt.desc(),
      t.revision.desc(),
    ),
  ],
);
