import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createDatabase } from '../../src/shared/database/client.js';
import { createRateCounter } from '../../src/modules/access/rate-limits.js';

const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  'enforces independent limits, resets, and enrollment abuse controls',
  async () => {
    const target = new URL(url!);
    if (target.pathname !== '/brazil_economic_data_test')
      throw new Error('Expected isolated test database.');
    const schema = 'rate_test_' + randomUUID().replaceAll('-', '');
    const admin = createDatabase(url!);
    target.searchParams.set('options', '-c search_path=' + schema);
    const { db, close } = createDatabase(target.href);
    try {
      await admin.db.execute(sql.raw('create schema ' + schema));
      await db.execute(
        sql.raw(await readFile('drizzle/0006_api_rate_counters.sql', 'utf8')),
      );
      let now = Date.UTC(2025, 0, 1);
      const consume = createRateCounter(db, () => now);
      const key = 'beda_' + 'a'.repeat(43);
      let sent = 0;
      const access = {
        verify: async (value: string) =>
          value === key ? 'consumer-1' : undefined,
        keys: {
          request: async () => {
            sent++;
          },
          redeem: async () => null,
        },
        limits: {
          consume,
          anonymous: { minute: 2, day: 3 },
          authenticated: { minute: 1, day: 2 },
        },
      };
      const app = () =>
        request(
          createApp(
            undefined,
            undefined,
            async () => [],
            undefined,
            undefined,
            undefined,
            access,
          ),
        );
      const catalog = '/api/v1/indicators';
      const get = (authenticated = false) =>
        authenticated
          ? app().get(catalog).set('X-API-Key', key)
          : app().get(catalog);
      const attempts = await Promise.all([get(), get(), get()]);
      expect(attempts.map((response) => response.status).sort()).toEqual([
        200, 200, 429,
      ]);
      expect(
        attempts.find((response) => response.status === 429)?.headers[
          'retry-after'
        ],
      ).toBe('60');
      await app()
        .get(catalog)
        .set('X-Forwarded-For', '203.0.113.10')
        .expect(429);
      await get(true).expect(200);
      await get(true).expect('Retry-After', '60').expect(429);
      now += 60_000;
      await get().expect(200);
      await get().expect('Retry-After', '86340').expect(429);
      await get(true).expect(200);
      now += 60_000;
      await get(true).expect('Retry-After', '86280').expect(429);
      now = Date.UTC(2025, 0, 2);
      access.limits.consume = createRateCounter(db, () => now);
      await get().expect(200);
      await get(true).expect(200);
      for (let i = 0; i < 10; i++)
        await app().get(catalog).set('X-API-Key', 'bad').expect(401);
      await app()
        .get(catalog)
        .set('X-API-Key', 'bad')
        .expect('Retry-After', '60')
        .expect(429);
      now += 60_000;
      await get(true).expect(200);
      const enroll = () =>
        app()
          .post('/api/v1/access/requests')
          .send({ email: 'owner@example.org', action: 'issue' });
      const accepted = await enroll().expect(202);
      for (let i = 1; i < 5; i++)
        expect((await enroll().expect(202)).body).toEqual(accepted.body);
      expect(sent).toBe(1);
      await enroll().expect('Retry-After', '60').expect(429);
    } finally {
      await close();
      try {
        await admin.db.execute(
          sql.raw('drop schema if exists ' + schema + ' cascade'),
        );
      } finally {
        await admin.close();
      }
    }
  },
  15000,
);
