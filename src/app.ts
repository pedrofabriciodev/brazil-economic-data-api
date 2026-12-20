import {
  ApiError,
  databaseUnavailable,
  handleApiError,
} from './shared/http/api-errors.js';
import express from 'express';
import { requestLogging } from './shared/http/request-logging.js';
import {
  accessRoutes,
  type AccessDependencies,
} from './modules/access/access-routes.js';
import { fuelStatisticsRoutes } from './modules/fuels/presentation/fuel-statistics-route.js';
import { fuelPriceRoutes } from './modules/fuels/presentation/fuel-prices-route.js';
import type { createFuelPriceReader } from './modules/fuels/infrastructure/read-fuel-prices.js';
import { catalogRoutes } from './modules/indicators/presentation/catalog-route.js';
import type { createCatalogReader } from './modules/indicators/infrastructure/repositories/read-catalog.js';
import {
  healthResponse,
  ptaxResponse,
} from './shared/http/public-responses.js';
import { swaggerRouter } from './shared/http/swagger-router.js';
import { selicRoutes } from './modules/indicators/presentation/selic-route.js';
import type {
  SelicReader,
  IndicatorReader,
} from './modules/indicators/application/read-selic.js';

import {
  ptaxFilters,
  ptaxPath,
} from './modules/exchange-rates/application/read-ptax.js';
import type { createPtaxReader } from './modules/exchange-rates/infrastructure/read-ptax.js';
export function createApp(
  readSelic?: SelicReader,
  readPtax?: ReturnType<typeof createPtaxReader>,
  readCatalog?: ReturnType<typeof createCatalogReader>,
  readIpca?: IndicatorReader,
  readFuelPrices?: ReturnType<typeof createFuelPriceReader>,
  statisticsDb?: Parameters<typeof fuelStatisticsRoutes>[0],
  access: AccessDependencies = {},
  trustedProxyIps: string[] = [],
  requestLog = requestLogging(),
) {
  const app = express();
  app.use(requestLog);
  app.set('trust proxy', trustedProxyIps.length ? trustedProxyIps : false);

  app.use(express.json());
  app.use(accessRoutes(access));
  app.use(swaggerRouter);
  app.use(fuelPriceRoutes(readFuelPrices));
  app.use(fuelStatisticsRoutes(statisticsDb));

  app.get('/health', (_request, response) => {
    response.status(200).json(healthResponse.parse({ status: 'ok' }));
  });
  app.use(catalogRoutes(readCatalog));
  app.use('/api/v1/indicators', selicRoutes(readSelic, readIpca));
  app.get(ptaxPath, async (req, res) => {
    const parsed = ptaxFilters.safeParse(req.query);
    if (!parsed.success) {
      throw new ApiError(
        'INVALID_QUERY',
        'Use date or an inclusive closing range with from and to. See the PTAX query guide.',
      );
    }
    if (!readPtax) throw databaseUnavailable();
    res.json(
      ptaxResponse.parse({
        pair: 'USD/BRL',
        unit: 'BRL per USD',
        source: 'Banco Central do Brasil (PTAX)',
        license: 'https://opendatacommons.org/licenses/odbl/1-0/',
        ...(await readPtax(parsed.data)),
      }),
    );
  });
  app.use(() => {
    throw new ApiError(
      'NOT_FOUND',
      'Check the request method and endpoint path.',
    );
  });
  app.use(handleApiError);
  return app;
}

export const app = createApp();
