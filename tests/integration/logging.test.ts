import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { requestLogging } from '../../src/shared/http/request-logging.js';
import { createLogger } from '../../src/shared/logging/logger.js';

it('correlates access events without logging request credentials or response secrets', async () => {
  const lines: string[] = [];
  const logger = createLogger({ write: (message) => lines.push(message) });
  logger.level = 'info';
  const email = 'private@example.org';
  const token = 'a'.repeat(43);
  const key = 'beda_' + 'b'.repeat(43);
  const app = createApp(
    undefined,
    undefined,
    async () => {
      throw new Error('database password example-private');
    },
    undefined,
    undefined,
    undefined,
    {
      keys: {
        request: async () => {},
        redeem: async () => ({ action: 'issue', key }),
      },
    },
    [],
    requestLogging(logger),
  );
  const api = request(app);
  const requested = await api
    .post('/api/v1/access/requests')
    .set('X-Request-Id', email)
    .send({ email, action: 'issue' })
    .expect(202);
  const redeemed = await api
    .post('/api/v1/access/redeem')
    .send({ token })
    .expect(200);
  await api
    .get('/api/v1/indicators?email=' + encodeURIComponent(email))
    .expect(500);
  await api.get('/api/v1/indicators').set('X-API-Key', key).expect(401);
  const entries = lines.map((line) => JSON.parse(line));
  expect(entries).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        event: 'access.verification_requested',
        correlationId: requested.headers['x-request-id'],
      }),
      expect.objectContaining({
        event: 'access.key_changed',
        correlationId: redeemed.headers['x-request-id'],
      }),
      expect.objectContaining({
        event: 'http.request',
        status: 500,
        code: 'INTERNAL_ERROR',
      }),
      expect.objectContaining({
        event: 'http.request',
        status: 401,
        code: 'INVALID_API_KEY',
      }),
    ]),
  );
  for (const value of [email, token, key, 'example-private'])
    expect(lines.join('')).not.toContain(value);
});
