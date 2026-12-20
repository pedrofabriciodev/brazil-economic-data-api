import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { logger, withCorrelation } from '../logging/logger.js';

export function requestLogging(log = logger): RequestHandler {
  return (req, res, next) => {
    const correlationId = randomUUID();
    const started = performance.now();
    res.set('X-Request-Id', correlationId);
    res.once('close', () => {
      const status = res.writableFinished ? res.statusCode : 499;
      const route: unknown = req.route?.path;
      log[status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info']({
        event: 'http.request',
        correlationId,
        status,
        method: req.method,
        ...(typeof route === 'string' ? { route } : {}),
        ...(typeof res.locals.errorCode === 'string'
          ? { code: res.locals.errorCode }
          : {}),
        durationMs: Math.round(performance.now() - started),
      });
    });
    withCorrelation(correlationId, next, log);
  };
}
