import type { ErrorRequestHandler } from 'express';
import { z } from 'zod';

const statuses = {
  INVALID_QUERY: 400,
  INVALID_BODY: 400,
  INVALID_VERIFICATION: 400,
  INVALID_API_KEY: 401,
  ACCESS_UNAVAILABLE: 503,
  UNKNOWN_SERIES: 404,
  NOT_FOUND: 404,
  BODY_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  DATABASE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
} as const;
type Code = keyof typeof statuses;
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum([
      'INVALID_QUERY',
      'INVALID_BODY',
      'INVALID_VERIFICATION',
      'INVALID_API_KEY',
      'ACCESS_UNAVAILABLE',
      'UNKNOWN_SERIES',
      'NOT_FOUND',
      'BODY_TOO_LARGE',
      'RATE_LIMITED',
      'DATABASE_UNAVAILABLE',
      'INTERNAL_ERROR',
    ]),
    message: z.string(),
  }),
});
export class ApiError extends Error {
  constructor(
    readonly code: Code,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}
export function databaseUnavailable() {
  return new ApiError(
    'DATABASE_UNAVAILABLE',
    'Stored data is currently unavailable. Try again later.',
  );
}
function classify(error: unknown) {
  if (error instanceof ApiError) return error;
  if (error && typeof error === 'object' && 'type' in error) {
    if (error.type === 'entity.parse.failed')
      return new ApiError('INVALID_BODY', 'Send a valid JSON request body.');
    if (error.type === 'entity.too.large')
      return new ApiError('BODY_TOO_LARGE', 'Send a smaller request body.');
  }
  for (
    let cause = error, depth = 0;
    cause && typeof cause === 'object' && depth < 4;
    depth++
  ) {
    if (
      'code' in cause &&
      typeof cause.code === 'string' &&
      (/^08[A-Z0-9]{3}$/.test(cause.code) ||
        [
          'ECONNREFUSED',
          'ECONNRESET',
          'ETIMEDOUT',
          '57P01',
          '57P02',
          '57P03',
          '53300',
        ].includes(cause.code))
    )
      return databaseUnavailable();
    cause = 'cause' in cause ? cause.cause : undefined;
  }
  return new ApiError(
    'INTERNAL_ERROR',
    'Could not complete the request. Try again later.',
  );
}
export const handleApiError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const failure = classify(error);
  res.locals.errorCode = failure.code;
  if (failure.retryAfter !== undefined)
    res.set({
      'Retry-After': String(failure.retryAfter),
      'Cache-Control': 'no-store',
    });
  res.status(statuses[failure.code]).json(
    apiErrorSchema.parse({
      error: { code: failure.code, message: failure.message },
    }),
  );
};
