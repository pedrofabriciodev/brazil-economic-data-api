import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { getAbsoluteFSPath } from 'swagger-ui-dist';
import { generateOpenApi } from './openapi.js';

const contract = JSON.stringify(generateOpenApi()).replace(/</g, '\\u003c');
const root = getAbsoluteFSPath();
export const swaggerRouter = Router();

swaggerRouter.get('/api/docs', (_request, response) => {
  const nonce = randomBytes(16).toString('base64');
  response.set({
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  response.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Brazil Economic Data API</title><link rel="stylesheet" href="/api/docs/swagger-ui.css"></head>
<body><div id="swagger-ui"></div>
<script id="openapi-contract" type="application/json">${contract}</script>
<script src="/api/docs/swagger-ui-bundle.js"></script>
<script nonce="${nonce}">
SwaggerUIBundle({
  spec: JSON.parse(document.getElementById('openapi-contract').textContent),
  dom_id: '#swagger-ui',
  validatorUrl: null,
  queryConfigEnabled: false,
  persistAuthorization: false,
  deepLinking: true
});
</script></body></html>`);
});

for (const asset of ['swagger-ui.css', 'swagger-ui-bundle.js']) {
  swaggerRouter.get('/api/docs/' + asset, (_request, response) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.sendFile(asset, { root, maxAge: '1h' });
  });
}
