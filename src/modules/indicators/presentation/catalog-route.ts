import { databaseUnavailable } from '../../../shared/http/api-errors.js';
import { Router } from 'express';
import { z } from 'zod';
import type { createCatalogReader } from '../infrastructure/repositories/read-catalog.js';

export const catalogResponse = z.object({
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
export const catalogPath = '/api/v1/indicators';
export function catalogRoutes(read?: ReturnType<typeof createCatalogReader>) {
  const router = Router();
  router.get(catalogPath, async (_req, res) => {
    if (!read) throw databaseUnavailable();
    res.json(catalogResponse.parse({ data: await read() }));
  });
  return router;
}
