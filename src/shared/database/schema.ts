import { pgTable, text } from 'drizzle-orm/pg-core';

export const dataSources = pgTable('data_sources', {
  code: text('code').primaryKey(),
  institution: text('institution').notNull(),
  resourceName: text('resource_name').notNull(),
  referenceUrl: text('reference_url').notNull(),
  retrievalUrl: text('retrieval_url').notNull(),
  attribution: text('attribution').notNull(),
});
