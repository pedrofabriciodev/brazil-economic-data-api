import { z } from 'zod';

const envSchema = z.object({
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z
    .string()
    .regex(/^\d+$/, 'PORT must contain digits only')
    .transform(Number)
    .pipe(z.number().int().min(1).max(65535))
    .default(3000),
});

export const env = envSchema.parse(process.env);
