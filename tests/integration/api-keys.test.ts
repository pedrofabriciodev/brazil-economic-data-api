import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createDatabase } from '../../src/shared/database/client.js';
import {
  createApiKeys,
  createApiKeyVerifier,
} from '../../src/modules/access/api-keys.js';
import { createVerificationSender } from '../../src/modules/access/resend.js';

it('sends the verification link in the fragment using the configured origin', async () => {
  const send = createVerificationSender(
    {
      apiKey: 're_example',
      from: 'sender@example.org',
      publicBaseUrl: 'https://api.example.org',
    },
    async (input, init) => {
      expect(input).toBe('https://api.resend.com/emails');
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer re_example',
      });
      expect(JSON.parse(String(init?.body)).text).toContain(
        'https://api.example.org/api/v1/access/verify#test-token',
      );
      return Response.json({ id: 'fixture' });
    },
  );
  await send('recipient@example.org', 'issue', 'test-token');
});
const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  'redeems once under concurrency and enforces rotation and revocation',
  async () => {
    const target = new URL(url!);
    if (target.pathname !== '/brazil_economic_data_test')
      throw new Error('Expected isolated test database.');
    const schema = 'access_test_' + randomUUID().replaceAll('-', '');
    const admin = createDatabase(url!);
    target.searchParams.set('options', '-c search_path=' + schema);
    const { db, close } = createDatabase(target.href);
    try {
      await admin.db.execute(sql.raw('create schema ' + schema));
      const ddl = await readFile('drizzle/0005_api_key_enrollment.sql', 'utf8');
      await db.execute(sql.raw(ddl));
      const tokens = new Map<string, string>();
      const keys = createApiKeys(db, async (email, action, token) => {
        tokens.set(email + action, token);
      });
      const verify = createApiKeyVerifier(db);
      const client = request(
        createApp(
          undefined,
          undefined,
          async () => [],
          undefined,
          undefined,
          undefined,
          { keys, verify },
        ),
      );
      const path = '/api/v1/access';
      const catalog = '/api/v1/indicators';
      async function ask(email: string, action: string) {
        await client
          .post(path + '/requests')
          .send({ email, action })
          .expect(202);
        return tokens.get(email + action)!;
      }
      const email = 'owner@example.org';
      const token = await ask(email, 'issue');
      const attempts = await Promise.all([
        client.post(path + '/redeem').send({ token }),
        client.post(path + '/redeem').send({ token }),
      ]);
      expect(attempts.map((response) => response.status).sort()).toEqual([
        200, 400,
      ]);
      const initial = attempts.find((response) => response.status === 200)!.body
        .data.key;
      const consumer = await verify(initial);
      expect(consumer).toBeTruthy();
      await client.get(catalog).expect(200);
      await client.get(catalog).set('X-API-Key', initial).expect(200);
      await client.get(catalog).set('X-API-Key', 'bad').expect(401);
      const foreignToken = await ask('other@example.org', 'revoke');
      await client
        .post(path + '/redeem')
        .send({ token: foreignToken })
        .expect(400);
      const rotation = await client
        .post(path + '/redeem')
        .send({ token: await ask(email, 'rotate') })
        .expect(200);
      expect(await verify(rotation.body.data.key)).toBe(consumer);
      await client.get(catalog).set('X-API-Key', initial).expect(401);
      await client
        .post(path + '/redeem')
        .send({ token: await ask(email, 'revoke') })
        .expect(200, { data: { action: 'revoke', key: null } });
      await client
        .get(catalog)
        .set('X-API-Key', rotation.body.data.key)
        .expect(401);
      const expired = await ask('expired@example.org', 'issue');
      await db.execute(
        sql`update api_key_challenges set expires_at=clock_timestamp()-interval '1 minute' where email='expired@example.org'`,
      );
      await client
        .post(path + '/redeem')
        .send({ token: expired })
        .expect(400);
      await client.post('/api/v1/imports').expect(404);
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
