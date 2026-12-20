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
      res.status(400).json({
        error: {
          code: 'INVALID_QUERY',
          message:
            'Use an inclusive date range, valid retailer and product filters, and a product when sorting by price.',
        },
      });
      return;
    }
    try {
      if (!read) throw new Error('Database not configured.');
      res.json({
        source: 'ANP / Levantamento de Preços de Combustíveis (LPC)',
        sourceUrl: anpCatalog,
        ...(await read(query.data)),
      });
    } catch {
      res.status(503).json({
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Stored fuel prices are currently unavailable.',
        },
      });
    }
  });
  return router;
}
