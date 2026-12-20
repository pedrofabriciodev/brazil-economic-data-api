import {
  apiErrorSchema,
  databaseUnavailable,
} from '../../../shared/http/api-errors.js';
import { Router } from 'express';
import { z } from 'zod';
import type { createCatalogReader } from '../infrastructure/repositories/read-catalog.js';

const response = z.object({
  data: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      definition: z.string(),
      frequency: z.string(),
      unit: z.string(),
      geographicScope: z.string(),
      source: z.object({
        code: z.string(),
        institution: z.string(),
        attribution: z.string(),
        referenceUrl: z.string(),
      }),
      sourceMetadata: z.record(z.string(), z.union([z.string(), z.number()])),
      supportedFilters: z.array(z.string()),
    }),
  ),
});
function jsonResponse(description: string, schema: z.ZodType) {
  return {
    description,
    content: { 'application/json': { schema: z.toJSONSchema(schema) } },
  };
}
export const catalogPath = '/api/v1/indicators';
export const catalogOperation = {
  operationId: 'listIndicators',
  summary: 'List registered indicator series',
  responses: {
    200: jsonResponse(
      'Persisted indicator catalog ordered by series code.',
      response,
    ),
    503: jsonResponse('Catalog storage unavailable.', apiErrorSchema),
    500: jsonResponse('Unexpected server failure.', apiErrorSchema),
  },
};
export function catalogRoutes(read?: ReturnType<typeof createCatalogReader>) {
  const router = Router();
  router.get(catalogPath, async (_req, res) => {
    if (!read) throw databaseUnavailable();
    res.json(response.parse({ data: await read() }));
  });
  return router;
}
