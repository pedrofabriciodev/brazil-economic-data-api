import express from 'express';
import { z } from 'zod';

export const app = express();

app.use(express.json());

const healthResponseSchema = z.object({
  status: z.literal('ok'),
});

app.get('/health', (_request, response) => {
  response.status(200).json(healthResponseSchema.parse({ status: 'ok' }));
});
