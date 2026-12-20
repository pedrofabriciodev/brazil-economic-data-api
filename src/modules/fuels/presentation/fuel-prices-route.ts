import {
  ApiError,
  databaseUnavailable,
} from '../../../shared/http/api-errors.js';
import { Router } from 'express';
import {
  fuelFilters,
  type createFuelPriceReader,
} from '../infrastructure/read-fuel-prices.js';
import { anpCatalog } from '../infrastructure/import-anp.js';

export function fuelPriceRoutes(
  read?: ReturnType<typeof createFuelPriceReader>,
) {
  const router = Router();
  router.get('/api/v1/fuels/prices', async (req, res) => {
    const query = fuelFilters.safeParse(req.query);
    if (!query.success) {
      throw new ApiError(
        'INVALID_QUERY',
        'Use an inclusive date range, valid retailer and product filters, and a product when sorting by price.',
      );
    }
    if (!read) throw databaseUnavailable();
    res.json({
      source: 'ANP / Levantamento de Preços de Combustíveis (LPC)',
      sourceUrl: anpCatalog,
      ...(await read(query.data)),
    });
  });
  return router;
}
