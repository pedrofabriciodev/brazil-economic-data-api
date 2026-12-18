import request from 'supertest';
import { expect, it } from 'vitest';

import { app } from '../../src/app.js';

it('returns the HTTP service status as JSON', async () => {
  const response = await request(app)
    .get('/health')
    .expect(200)
    .expect('Content-Type', /application\/json/);

  expect(response.body).toEqual({ status: 'ok' });
});
