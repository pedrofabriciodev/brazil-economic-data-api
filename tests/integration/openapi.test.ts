import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { generateOpenApi } from '../../src/shared/http/openapi.js';

type Contract = ReturnType<typeof generateOpenApi>;

function verifyResponse(
  contract: Contract,
  path: string,
  method: 'get' | 'post',
  response: { status: number; body: unknown },
) {
  const description =
    contract.paths[path]?.[method]?.responses[String(response.status)];
  if (!description || !('content' in description))
    throw new Error('Expected a documented response.');
  const schema = description.content?.['application/json']?.schema;
  if (!schema) throw new Error('Expected a JSON response schema.');
  const ajv = new Ajv2020({ strict: false });
  addFormats(ajv);
  const validate = ajv.compile({ ...schema, components: contract.components });
  expect(validate(response.body), JSON.stringify(validate.errors)).toBe(true);
}

it('embeds the generated OpenAPI contract in the self-hosted Swagger UI', async () => {
  const http = request(createApp());
  const html = await http
    .get('/api/docs')
    .expect('Content-Type', /html/)
    .expect(200);
  const payload = html.text.match(
    /<script id="openapi-contract" type="application\/json">([^]*?)<\/script>/,
  )?.[1];
  expect(payload).toBeDefined();
  const contract: Contract = JSON.parse(payload!);
  expect(contract).toEqual(JSON.parse(JSON.stringify(generateOpenApi())));
  expect(contract.openapi).toBe('3.1.0');
  expect(Object.keys(contract.paths).sort()).toEqual([
    '/api/v1/access/redeem',
    '/api/v1/access/requests',
    '/api/v1/exchange-rates/usd-brl',
    '/api/v1/fuels/prices',
    '/api/v1/fuels/statistics',
    '/api/v1/indicators',
    '/api/v1/indicators/{series}/observations',
    '/health',
  ]);
  expect(html.text).toContain('validatorUrl: null');
  expect(html.text).toContain('persistAuthorization: false');
  expect(html.headers['content-security-policy']).toContain(
    "connect-src 'self'",
  );
  await http
    .get('/api/docs/swagger-ui.css')
    .expect('Content-Type', /css/)
    .expect(200);
  await http
    .get('/api/docs/swagger-ui-bundle.js')
    .expect('Content-Type', /javascript/)
    .expect(200);
  await http.get('/api/docs/openapi.json').expect(404);
  await http.get('/api/docs/swagger-initializer.js').expect(404);
});

it('documents real filter and response shapes and keeps Swagger requests subject to normal key quotas', async () => {
  const key = 'beda_' + 'A'.repeat(43);
  let limitReached = false;
  const consume = vi.fn(async (scope: string) =>
    limitReached && scope === 'authenticated' ? 15 : 0,
  );
  const http = request(
    createApp(
      undefined,
      undefined,
      async () => [],
      async () => ({
        data: [
          {
            date: '2024-01-01',
            value: '0.42',
            collectedAt: '2024-02-08T15:00:00Z',
          },
        ],
        nextAfter: null,
        lastSuccessfulUpdate: '2024-02-08T15:00:00Z',
        revisionCoverageStart: '2024-02-08T15:00:00Z',
      }),
      undefined,
      undefined,
      {
        keys: {
          request: async () => {},
          redeem: async () => ({ action: 'issue', key }),
        },
        verify: async (value) =>
          value === key ? 'fixture-consumer' : undefined,
        limits: {
          consume,
          anonymous: { minute: 30, day: 1000 },
          authenticated: { minute: 120, day: 10000 },
        },
      },
    ),
  );
  const contract = generateOpenApi();
  const observations = '/api/v1/indicators/{series}/observations';
  const route = observations.replace('{series}', 'ipca-monthly');
  const catalog = '/api/v1/indicators';
  const observationOperation = contract.paths[observations]?.get;
  expect(observationOperation?.parameters).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'series', in: 'path', required: true }),
      expect.objectContaining({
        name: 'from',
        in: 'query',
        schema: expect.objectContaining({ format: 'date' }),
      }),
      expect.objectContaining({ name: 'asOf', in: 'query', required: false }),
    ]),
  );
  expect(observationOperation?.security).toEqual([{}, { ApiKey: [] }]);
  expect(contract.components?.securitySchemes?.ApiKey).toMatchObject({
    name: 'X-API-Key',
    in: 'header',
  });

  verifyResponse(
    contract,
    '/health',
    'get',
    await http.get('/health').expect(200),
  );
  verifyResponse(
    contract,
    observations,
    'get',
    await http
      .get(route)
      .query({ from: '2024-01-01', to: '2024-01-01' })
      .expect(200),
  );
  verifyResponse(
    contract,
    observations,
    'get',
    await http
      .get(route)
      .query({ from: '2024-01-02', to: '2024-01-02' })
      .expect(400),
  );
  verifyResponse(
    contract,
    catalog,
    'get',
    await http.get(catalog).set('X-API-Key', 'invalid').expect(401),
  );
  verifyResponse(
    contract,
    catalog,
    'get',
    await http.get(catalog).set('X-API-Key', key).expect(200),
  );
  expect(consume).toHaveBeenCalledWith('authenticated', 'fixture-consumer', {
    minute: 120,
    day: 10000,
  });
  limitReached = true;
  const limited = await http
    .get(catalog)
    .set('X-API-Key', key)
    .expect('Retry-After', '15')
    .expect(429);
  verifyResponse(contract, catalog, 'get', limited);
  expect(observationOperation?.responses['429']).toHaveProperty(
    'headers.Retry-After',
  );

  const enrollment = '/api/v1/access/requests';
  verifyResponse(
    contract,
    enrollment,
    'post',
    await http
      .post(enrollment)
      .send({ email: 'consumer@example.org', action: 'issue' })
      .expect(202),
  );
  const redeem = '/api/v1/access/redeem';
  verifyResponse(
    contract,
    redeem,
    'post',
    await http
      .post(redeem)
      .send({ token: 'A'.repeat(43) })
      .expect(200),
  );
});
