import { z } from 'zod';
import { isIP } from 'node:net';

const quota = (value: number) =>
  z
    .string()
    .regex(/^[1-9]\d{0,8}$/)
    .transform(Number)
    .default(value);

const envSchema = z
  .object({
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    ANONYMOUS_REQUESTS_PER_MINUTE: quota(30),
    ANONYMOUS_REQUESTS_PER_DAY: quota(1000),
    AUTHENTICATED_REQUESTS_PER_MINUTE: quota(120),
    AUTHENTICATED_REQUESTS_PER_DAY: quota(10000),
    TRUSTED_PROXY_IPS: z
      .string()
      .transform((value) =>
        value
          .split(',')
          .map((ip) => ip.trim())
          .filter(Boolean),
      )
      .refine((ips) => ips.every((ip) => isIP(ip) !== 0))
      .default([]),
    RESEND_API_KEY: z.string().min(1).optional(),
    RESEND_FROM: z.string().min(1).optional(),
    API_PUBLIC_BASE_URL: z
      .url()
      .refine((value) => {
        const url = new URL(value);
        return (
          !url.username &&
          !url.password &&
          (url.protocol === 'https:' ||
            (url.protocol === 'http:' &&
              ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
        );
      })
      .optional(),
    PORT: z
      .string()
      .regex(/^\d+$/, 'PORT must contain digits only')
      .transform(Number)
      .pipe(z.number().int().min(1).max(65535))
      .default(3000),
  })
  .refine(
    (config) =>
      !config.RESEND_API_KEY ||
      Boolean(config.RESEND_FROM && config.API_PUBLIC_BASE_URL),
    'Resend requires RESEND_FROM and API_PUBLIC_BASE_URL.',
  );

export const env = envSchema.parse(process.env);
