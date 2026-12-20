import { createApp } from './app.js';
import { logger } from './shared/logging/logger.js';
import {
  createApiKeys,
  createApiKeyVerifier,
} from './modules/access/api-keys.js';
import { createVerificationSender } from './modules/access/resend.js';
import { createRateCounter } from './modules/access/rate-limits.js';
import { createFuelPriceReader } from './modules/fuels/infrastructure/read-fuel-prices.js';
import { createCatalogReader } from './modules/indicators/infrastructure/repositories/read-catalog.js';
import { createPtaxReader } from './modules/exchange-rates/infrastructure/read-ptax.js';
import { createDatabase } from './shared/database/client.js';
import { createSelicReader } from './modules/indicators/infrastructure/repositories/read-selic.js';
import { env } from './config/env.js';

const database = process.env.DATABASE_URL
  ? createDatabase(process.env.DATABASE_URL)
  : undefined;
const readObservations = database && createSelicReader(database.db);
const app = createApp(
  readObservations,
  database && createPtaxReader(database.db),
  database && createCatalogReader(database.db),
  readObservations,
  database && createFuelPriceReader(database.db),
  database?.db,
  database
    ? {
        ...(env.RESEND_API_KEY && env.RESEND_FROM && env.API_PUBLIC_BASE_URL
          ? {
              keys: createApiKeys(
                database.db,
                createVerificationSender({
                  apiKey: env.RESEND_API_KEY,
                  from: env.RESEND_FROM,
                  publicBaseUrl: env.API_PUBLIC_BASE_URL,
                }),
              ),
            }
          : {}),
        verify: createApiKeyVerifier(database.db),
        limits: {
          consume: createRateCounter(database.db),
          anonymous: {
            minute: env.ANONYMOUS_REQUESTS_PER_MINUTE,
            day: env.ANONYMOUS_REQUESTS_PER_DAY,
          },
          authenticated: {
            minute: env.AUTHENTICATED_REQUESTS_PER_MINUTE,
            day: env.AUTHENTICATED_REQUESTS_PER_DAY,
          },
        },
      }
    : {},
  env.TRUSTED_PROXY_IPS,
);
const server = app.listen(env.PORT, env.HOST, () => {
  logger.info({ event: 'api.started', port: env.PORT });
});
function shutdown() {
  server.close(() => {
    void database?.close();
  });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
