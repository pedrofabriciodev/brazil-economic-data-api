import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  type ResponseConfig,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  verificationRequest,
  verificationRequestPath,
  verificationRedeemPath,
  verificationToken,
} from '../../modules/access/access-routes.js';
import {
  ptaxFilters,
  ptaxPath,
} from '../../modules/exchange-rates/application/read-ptax.js';
import { fuelFilters } from '../../modules/fuels/infrastructure/read-fuel-prices.js';
import { fuelPricesPath } from '../../modules/fuels/presentation/fuel-prices-route.js';
import {
  fuelStatisticsFilters,
  fuelStatisticsPath,
} from '../../modules/fuels/presentation/fuel-statistics-route.js';
import {
  catalogPath,
  catalogResponse,
} from '../../modules/indicators/presentation/catalog-route.js';
import { indicatorFilters } from '../../modules/indicators/presentation/selic-route.js';
import { apiErrorSchema } from './api-errors.js';
import {
  fuelPricesResponse,
  fuelStatisticsResponse,
  healthResponse,
  indicatorObservationsResponse,
  ptaxResponse,
  verificationRedeemedResponse,
  verificationRequestedResponse,
} from './public-responses.js';

function jsonResponse(
  description: string,
  schema: z.ZodType,
  example?: unknown,
): ResponseConfig {
  return {
    description,
    content: {
      'application/json': {
        schema,
        ...(example === undefined ? {} : { example }),
      },
    },
  };
}

export function generateOpenApi() {
  const registry = new OpenAPIRegistry();
  const errorSchema = apiErrorSchema.meta({ id: 'ApiError' });
  const error = (
    code: z.infer<typeof apiErrorSchema>['error']['code'],
    message: string,
  ) => jsonResponse(message, errorSchema, { error: { code, message } });
  const baseErrors = {
    401: error(
      'INVALID_API_KEY',
      'Supply a valid API key or omit the X-API-Key header.',
    ),
    429: {
      ...error(
        'RATE_LIMITED',
        'Request limit reached. Retry after the indicated interval.',
      ),
      headers: {
        'Retry-After': {
          description: 'Seconds until all exhausted windows reset.',
          schema: { type: 'integer', minimum: 1 },
          example: 60,
        },
      },
    },
    500: error(
      'INTERNAL_ERROR',
      'Could not complete the request. Try again later.',
    ),
  } satisfies Record<number, ResponseConfig>;
  const storageErrors = {
    ...baseErrors,
    503: error(
      'DATABASE_UNAVAILABLE',
      'Stored data is currently unavailable. Try again later.',
    ),
  };
  const accessErrors = {
    ...baseErrors,
    413: error('BODY_TOO_LARGE', 'Send a smaller request body.'),
    503: error(
      'ACCESS_UNAVAILABLE',
      'API key management is currently unavailable.',
    ),
  };
  const invalidQuery = error(
    'INVALID_QUERY',
    'Check the supplied query filters.',
  );
  const optionalKey = [{}, { ApiKey: [] }];
  registry.registerComponent('securitySchemes', 'ApiKey', {
    type: 'apiKey',
    in: 'header',
    name: 'X-API-Key',
    description:
      'Optional read-only key issued after email verification. Leave empty for anonymous requests.',
  });
  registry.registerPath({
    method: 'get',
    path: '/health',
    operationId: 'checkHealth',
    tags: ['Service'],
    summary: 'Check the HTTP service',
    security: [],
    responses: {
      200: jsonResponse('HTTP service is running.', healthResponse, {
        status: 'ok',
      }),
    },
  });
  registry.registerPath({
    method: 'get',
    path: catalogPath,
    operationId: 'listIndicators',
    tags: ['Indicators'],
    summary: 'List registered indicator series',
    security: optionalKey,
    responses: {
      200: jsonResponse(
        'Persisted series metadata ordered by series code.',
        catalogResponse,
        { data: [] },
      ),
      ...storageErrors,
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/v1/indicators/{series}/observations',
    operationId: 'listObservations',
    tags: ['Indicators'],
    summary: 'Read the latest observation or a historical range',
    description:
      'Supply both from and to for an inclusive range of up to 3,660 days. IPCA dates and cursors must be the first day of a month. Use nextAfter as after with the same filters and optional asOf cutoff. A calendar asOf date is inclusive through the end of its UTC day.',
    security: optionalKey,
    request: {
      params: z.object({
        series: z
          .enum(['ipca-monthly', 'selic-target', 'selic-effective'])
          .meta({ example: 'ipca-monthly' }),
      }),
      query: indicatorFilters,
    },
    responses: {
      200: jsonResponse(
        'Visible observations, pagination and freshness metadata.',
        indicatorObservationsResponse,
      ),
      400: invalidQuery,
      404: error('UNKNOWN_SERIES', 'Unknown indicator series.'),
      ...storageErrors,
    },
  });
  registry.registerPath({
    method: 'get',
    path: ptaxPath,
    operationId: 'listPtaxQuotes',
    tags: ['Exchange rates'],
    summary: 'Read persisted USD/BRL PTAX quotes',
    description:
      'Omit dates for the latest quotation, give date for one day, or set view=closing with inclusive from and to for a paginated range. Source quotation times retain fractional seconds.',
    security: optionalKey,
    request: { query: ptaxFilters },
    responses: {
      200: jsonResponse(
        'Visible quotations and continuation cursor.',
        ptaxResponse,
      ),
      400: invalidQuery,
      ...storageErrors,
    },
  });
  registry.registerPath({
    method: 'get',
    path: fuelPricesPath,
    operationId: 'listFuelPrices',
    tags: ['Fuels'],
    summary: 'Read ANP retailer survey prices',
    description:
      'Defaults to the last 30 days. Use a product when sorting by price. For the next page reuse from, to and the filters with nextAfter as after.',
    security: optionalKey,
    request: { query: fuelFilters },
    responses: {
      200: jsonResponse('Prices and effective date range.', fuelPricesResponse),
      400: invalidQuery,
      ...storageErrors,
    },
  });
  registry.registerPath({
    method: 'get',
    path: fuelStatisticsPath,
    operationId: 'listFuelStatistics',
    tags: ['Fuels'],
    summary: 'Read published weekly or monthly ANP statistics',
    description:
      'Use an inclusive period-start range. Filter by official product and location labels. Use nextOffset as offset for the next page.',
    security: optionalKey,
    request: { query: fuelStatisticsFilters },
    responses: {
      200: jsonResponse(
        'Official ANP retail aggregates.',
        fuelStatisticsResponse,
      ),
      400: invalidQuery,
      ...storageErrors,
    },
  });
  registry.registerPath({
    method: 'post',
    path: verificationRequestPath,
    operationId: 'requestKeyVerification',
    tags: ['API keys'],
    summary: 'Request email verification for an API key action',
    description:
      'Issue, rotate or revoke a key. Enrollment applies separate IP and email quotas and returns a generic acknowledgement.',
    security: optionalKey,
    request: {
      body: {
        required: true,
        content: {
          'application/json': {
            schema: verificationRequest,
            example: { email: 'consumer@example.org', action: 'issue' },
          },
        },
      },
    },
    responses: {
      202: jsonResponse(
        'Generic acknowledgement.',
        verificationRequestedResponse,
      ),
      400: error(
        'INVALID_BODY',
        'Provide an email address and an issue, rotate or revoke action.',
      ),
      ...accessErrors,
    },
  });
  registry.registerPath({
    method: 'post',
    path: verificationRedeemPath,
    operationId: 'redeemKeyVerification',
    tags: ['API keys'],
    summary: 'Redeem a single-use verification token',
    description:
      'Use the token from the verification link within 15 minutes. Issuance and rotation display the new key once. Revocation returns a null key.',
    security: optionalKey,
    request: {
      body: {
        required: true,
        content: {
          'application/json': {
            schema: verificationToken,
            example: { token: 'A'.repeat(43) },
          },
        },
      },
    },
    responses: {
      200: jsonResponse('Key action completed.', verificationRedeemedResponse, {
        data: { action: 'issue', key: 'beda_' + 'A'.repeat(43) },
      }),
      400: error(
        'INVALID_VERIFICATION',
        'This verification cannot be redeemed. Request a new link if needed.',
      ),
      ...accessErrors,
    },
  });
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Brazil Economic Data API',
      version: 'v1',
      description:
        'Read persisted Brazilian economic data. Default anonymous limits are 30 requests per minute and 1,000 per UTC day per IP. Default authenticated limits are 120 per minute and 10,000 per UTC day per consumer. Both UTC windows must allow the request. Limits are configurable per deployment.',
    },
    servers: [{ url: '/' }],
  });
}
