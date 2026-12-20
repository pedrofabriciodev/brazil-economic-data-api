import { randomBytes } from 'node:crypto';
import { currentLogger } from '../../shared/logging/logger.js';
import { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../../shared/http/api-errors.js';
import {
  verificationRedeemedResponse,
  verificationRequestedResponse,
} from '../../shared/http/public-responses.js';
import type { createApiKeys, createApiKeyVerifier } from './api-keys.js';
import { abuseQuotas, enforceQuota, type AccessLimits } from './rate-limits.js';

export interface AccessDependencies {
  keys?: ReturnType<typeof createApiKeys>;
  verify?: ReturnType<typeof createApiKeyVerifier>;
  limits?: AccessLimits;
}
export const verificationRequest = z.strictObject({
  email: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email())
    .transform((value) => value.toLowerCase()),
  action: z.enum(['issue', 'rotate', 'revoke']),
});
export const verificationToken = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
export const verificationRequestPath = '/api/v1/access/requests';
export const verificationRedeemPath = '/api/v1/access/redeem';
export function accessRoutes({ keys, verify, limits }: AccessDependencies) {
  const router = Router();
  router.use(['/api/v1', '/api/docs'], async (req, res, next) => {
    const key = req.get('X-API-Key');
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    if (key !== undefined) {
      const consumer = /^beda_[A-Za-z0-9_-]{43}$/.test(key)
        ? await verify?.(key)
        : undefined;
      if (!consumer) {
        await enforceQuota(limits, 'invalid', ip, abuseQuotas.invalid);
        throw new ApiError(
          'INVALID_API_KEY',
          'Supply a valid API key or omit the X-API-Key header.',
        );
      }
      res.locals.consumerId = consumer;
    }
    if (
      (req.method === 'GET' || req.method === 'HEAD') &&
      !/^\/access(?:\/|$)/i.test(req.path)
    ) {
      const consumer: string | undefined = res.locals.consumerId;
      await enforceQuota(
        limits,
        consumer ? 'authenticated' : 'anonymous',
        consumer ?? ip,
        consumer ? limits?.authenticated : limits?.anonymous,
      );
    }
    next();
  });
  router.use('/api/v1/access', (_req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    next();
  });
  router.post(verificationRequestPath, async (req, res) => {
    await enforceQuota(
      limits,
      'verification-ip',
      req.ip ?? req.socket.remoteAddress ?? 'unknown',
      abuseQuotas.verificationIp,
    );
    const input = verificationRequest.safeParse(req.body);
    if (!input.success)
      throw new ApiError(
        'INVALID_BODY',
        'Provide an email address and an issue, rotate or revoke action.',
      );
    if (!keys)
      throw new ApiError(
        'ACCESS_UNAVAILABLE',
        'API key management is currently unavailable.',
      );
    const retry = await limits?.consume(
      'verification-email',
      input.data.email,
      abuseQuotas.verificationEmail,
    );
    if (!retry) await keys.request(input.data.email, input.data.action);
    currentLogger().info({
      event: 'access.verification_requested',
      action: input.data.action,
      emailQuotaReached: Boolean(retry),
    });
    res.status(202).json(
      verificationRequestedResponse.parse({
        data: {
          message:
            'If the request can be processed, a verification email will be sent.',
        },
      }),
    );
  });
  router.post(verificationRedeemPath, async (req, res) => {
    await enforceQuota(
      limits,
      'redemption',
      req.ip ?? req.socket.remoteAddress ?? 'unknown',
      abuseQuotas.redemption,
    );
    const input = verificationToken.safeParse(req.body);
    if (!input.success)
      throw new ApiError('INVALID_BODY', 'Provide the verification token.');
    if (!keys)
      throw new ApiError(
        'ACCESS_UNAVAILABLE',
        'API key management is currently unavailable.',
      );
    const result = await keys.redeem(input.data.token);
    if (!result)
      throw new ApiError(
        'INVALID_VERIFICATION',
        'This verification cannot be redeemed. Request a new link if needed.',
      );
    currentLogger().info({
      event: 'access.key_changed',
      action: result.action,
    });
    res.json(verificationRedeemedResponse.parse({ data: result }));
  });
  router.get('/api/v1/access/verify', (_req, res) => {
    if (!keys)
      throw new ApiError(
        'ACCESS_UNAVAILABLE',
        'API key management is currently unavailable.',
      );
    const nonce = randomBytes(16).toString('base64');
    res.set(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
    );
    res.type('html')
      .send(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Verify API key request</title>
      <h1>Verify API key request</h1><button id="confirm">Confirm request</button><p id="result" role="status"></p>
      <script nonce="${nonce}">
      const token=location.hash.slice(1);
      history.replaceState(null,'',location.pathname);
      const button=document.getElementById('confirm');
      const result=document.getElementById('result');
      button.addEventListener('click',async()=>{
        button.disabled=true;
        try{
          const response=await fetch('/api/v1/access/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});
          const body=await response.json();
          result.textContent=response.ok?(body.data.key?'Save this API key now: '+body.data.key:'Your API key has been revoked.'):body.error.message;
        }catch{result.textContent='Could not verify the request.';}
      });
      </script></html>`);
  });
  return router;
}
