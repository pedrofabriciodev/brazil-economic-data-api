import express from 'express';
import { z } from 'zod';
import { selicRoutes } from './modules/indicators/presentation/selic-route.js';
import type { SelicReader } from './modules/indicators/application/read-selic.js';

export function createApp(readSelic?: SelicReader) {
  const app = express();

  app.use(express.json());

  const healthResponseSchema = z.object({
    status: z.literal('ok'),
  });

  app.get('/health', (_request, response) => {
    response.status(200).json(healthResponseSchema.parse({ status: 'ok' }));
  });
  app.use('/api/v1/indicators', selicRoutes(readSelic));
  return app;
}

export const app = createApp();
