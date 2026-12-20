import { createApp } from './app.js';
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
);
const server = app.listen(env.PORT, env.HOST, () => {
  console.log(
    `Brazil Economic Data API listening at http://${env.HOST}:${env.PORT}`,
  );
});
function shutdown() {
  server.close(() => {
    void database?.close();
  });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
