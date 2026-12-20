import { AsyncLocalStorage } from 'node:async_hooks';
import pino from 'pino';

const context = new AsyncLocalStorage<{
  correlationId: string;
  log: pino.Logger;
}>();
export const withCorrelation = <T>(
  correlationId: string,
  work: () => T,
  log = logger,
) => context.run({ correlationId, log }, work);
export const currentLogger = () => context.getStore()?.log ?? logger;

export function createLogger(destination?: pino.DestinationStream) {
  return pino(
    {
      level: process.env.LOG_LEVEL ?? 'info',
      base: null,
      timestamp: pino.stdTimeFunctions.isoTime,
      mixin: () => ({ correlationId: context.getStore()?.correlationId }),
      redact: {
        paths: [
          'email',
          'token',
          'key',
          'apiKey',
          'authorization',
          'headers',
          'body',
          'url',
          'password',
          'err',
          'error.stack',
        ],
        remove: true,
      },
    },
    destination,
  );
}
export const logger = createLogger();
