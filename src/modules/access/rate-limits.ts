import { createHash } from 'node:crypto';
import { eq, lt } from 'drizzle-orm';
import type { createDatabase } from '../../shared/database/client.js';
import { apiRateCounters as counters } from '../../shared/database/schema.js';
import { ApiError } from '../../shared/http/api-errors.js';

type Quota = { minute: number; day: number };
export function createRateCounter(
  db: Pick<ReturnType<typeof createDatabase>['db'], 'transaction' | 'delete'>,
  clock = Date.now,
) {
  let nextCleanup = 0;
  return async (scope: string, subject: string, quota: Quota) => {
    const bucket = createHash('sha256')
      .update(JSON.stringify([scope, subject]))
      .digest('hex');
    const started = clock();
    if (started >= nextCleanup) {
      nextCleanup = started + 3_600_000;
      try {
        await db
          .delete(counters)
          .where(lt(counters.dayWindow, Math.floor(started / 86_400_000) - 1));
      } catch (error) {
        nextCleanup = 0;
        throw error;
      }
    }
    return db.transaction(async (tx) => {
      await tx
        .insert(counters)
        .values({
          bucket,
          minuteWindow: 0,
          dayWindow: Math.floor(started / 86_400_000),
          minuteCount: 0,
          dayCount: 0,
        })
        .onConflictDoNothing();
      const [current] = await tx
        .select()
        .from(counters)
        .where(eq(counters.bucket, bucket))
        .for('update');
      const now = clock();
      const minuteWindow = Math.floor(now / 60_000);
      const dayWindow = Math.floor(now / 86_400_000);
      if (!current) throw new Error('Rate limit bucket disappeared.');
      const minuteCount =
        current.minuteWindow === minuteWindow ? current.minuteCount : 0;
      const dayCount = current.dayWindow === dayWindow ? current.dayCount : 0;
      const retry = Math.max(
        minuteCount >= quota.minute ? (minuteWindow + 1) * 60_000 - now : 0,
        dayCount >= quota.day ? (dayWindow + 1) * 86_400_000 - now : 0,
      );
      if (retry) return Math.ceil(retry / 1000);
      await tx
        .update(counters)
        .set({
          minuteWindow,
          dayWindow,
          minuteCount: minuteCount + 1,
          dayCount: dayCount + 1,
        })
        .where(eq(counters.bucket, bucket));
      return 0;
    });
  };
}

export const abuseQuotas = {
  invalid: { minute: 10, day: 100 },
  verificationIp: { minute: 5, day: 30 },
  verificationEmail: { minute: 1, day: 5 },
  redemption: { minute: 10, day: 100 },
};
export interface AccessLimits {
  consume: ReturnType<typeof createRateCounter>;
  anonymous: Quota;
  authenticated: Quota;
}
export async function enforceQuota(
  limits: AccessLimits | undefined,
  scope: string,
  subject: string,
  quota: Quota | undefined,
) {
  if (!limits || !quota) return;
  const retry = await limits.consume(scope, subject, quota);
  if (retry)
    throw new ApiError(
      'RATE_LIMITED',
      'Request limit reached. Retry after the indicated interval.',
      retry,
    );
}
