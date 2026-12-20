import { createHash, randomBytes } from 'node:crypto';
import { currentLogger } from '../../shared/logging/logger.js';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../shared/database/client.js';
import {
  apiConsumers,
  apiKeyChallenges,
} from '../../shared/database/schema.js';

const digest = (secret: string) =>
  createHash('sha256').update(secret).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
export type KeyAction = typeof apiKeyChallenges.$inferInsert.action;
export function createApiKeys(
  db: Database,
  send: (email: string, action: KeyAction, token: string) => Promise<void>,
) {
  return {
    async request(email: string, action: KeyAction) {
      const token = secret();
      const tokenDigest = digest(token);
      const expiresAt = sql`clock_timestamp()+interval '15 minutes'`;
      const [created] = await db
        .insert(apiKeyChallenges)
        .values({ email, action, tokenDigest, expiresAt })
        .onConflictDoUpdate({
          target: [apiKeyChallenges.email, apiKeyChallenges.action],
          set: { tokenDigest, expiresAt, consumedAt: null },
          setWhere: sql`${apiKeyChallenges.expiresAt}<=clock_timestamp()+interval '14 minutes'`,
        })
        .returning({ tokenDigest: apiKeyChallenges.tokenDigest });
      if (created)
        await send(email, action, token).catch(() => {
          currentLogger().warn({ event: 'access.delivery_failed', action });
        });
    },
    async redeem(token: string) {
      return db.transaction(async (tx) => {
        const [proof] = await tx
          .update(apiKeyChallenges)
          .set({ consumedAt: sql`clock_timestamp()` })
          .where(
            and(
              eq(apiKeyChallenges.tokenDigest, digest(token)),
              isNull(apiKeyChallenges.consumedAt),
              sql`${apiKeyChallenges.expiresAt}>clock_timestamp()`,
            ),
          )
          .returning();
        if (!proof) return null;
        await tx
          .insert(apiConsumers)
          .values({ email: proof.email })
          .onConflictDoNothing();
        const [account] = await tx
          .select()
          .from(apiConsumers)
          .where(eq(apiConsumers.email, proof.email))
          .for('update');
        const active = Boolean(account?.keyDigest);
        if ((proof.action === 'issue') === active) return null;
        const key = proof.action === 'revoke' ? null : 'beda_' + secret();
        await tx
          .update(apiConsumers)
          .set({ keyDigest: key ? digest(key) : null })
          .where(eq(apiConsumers.email, proof.email));
        return { action: proof.action, key };
      });
    },
  };
}
export function createApiKeyVerifier(db: Pick<Database, 'select'>) {
  return async (key: string) => {
    const [consumer] = await db
      .select({ id: apiConsumers.id })
      .from(apiConsumers)
      .where(eq(apiConsumers.keyDigest, digest(key)));
    return consumer?.id;
  };
}
