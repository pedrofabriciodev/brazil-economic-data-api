import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { apiErrorSchema } from '../../src/shared/http/api-errors.js';

it.each([
  [
    '/api/v1/indicators/selic-target/observations?limit=999',
    400,
    'INVALID_QUERY',
  ],
  ['/api/v1/exchange-rates/usd-brl?date=invalid', 400, 'INVALID_QUERY'],
  ['/api/v1/fuels/prices?sort=price', 400, 'INVALID_QUERY'],
  ['/api/v1/fuels/statistics', 400, 'INVALID_QUERY'],
  ['/api/v1/indicators/unknown/observations', 404, 'UNKNOWN_SERIES'],
  ['/missing', 404, 'NOT_FOUND'],
  ['/api/v1/indicators', 503, 'DATABASE_UNAVAILABLE'],
] as const)(
  'uses the shared error response for %s',
  async (path, status, code) => {
    const response = await request(createApp())
      .get(path)
      .expect(status)
      .expect('Content-Type', /json/);
    expect(apiErrorSchema.parse(response.body).error.code).toBe(code);
  },
);

it('keeps parser details and unexpected exceptions out of responses', async () => {
  const secret = 'private-value';
  const invalid = await request(createApp())
    .post('/health')
    .type('json')
    .send('{' + secret)
    .expect(400);
  expect(invalid.body.error.code).toBe('INVALID_BODY');
  expect(invalid.text).not.toContain(secret);
  const app = createApp(undefined, undefined, async () => {
    throw new Error(secret);
  });
  const unexpected = await request(app).get('/api/v1/indicators').expect(500);
  expect(unexpected.body).toEqual({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Could not complete the request. Try again later.',
    },
  });
  expect(unexpected.text).not.toContain(secret);
});

it('returns 503 for connection errors wrapped by the query layer', async () => {
  const app = createApp(undefined, undefined, async () => {
    throw new Error('query failure', {
      cause: Object.assign(new Error('connection detail'), {
        code: 'ECONNREFUSED',
      }),
    });
  });
  const response = await request(app).get('/api/v1/indicators').expect(503);
  expect(response.body.error.code).toBe('DATABASE_UNAVAILABLE');
  expect(response.text).not.toContain('connection detail');
});
