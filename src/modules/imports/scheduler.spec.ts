import { expect, it, vi } from 'vitest';
import cron from 'node-cron';
import { lastScheduledSlots, schedules, startSchedules } from './scheduler.js';

vi.mock('node-cron', () => ({
  default: { schedule: vi.fn(() => ({ stop: vi.fn() })) },
}));

it('dispatches each configured job and resumes only the newest PTAX slot', async () => {
  const dispatch = vi.fn(async () => {});
  const stop = startSchedules(dispatch);
  const date = new Date('2025-01-06T14:25:00Z');
  const calls = vi.mocked(cron.schedule).mock.calls;
  expect(calls).toHaveLength(schedules.length);
  for (const [index, [expression, callback, options]] of calls.entries()) {
    const job = schedules[index]!;
    expect(expression).toBe(job.expression);
    expect(options?.timezone).toBe('America/Sao_Paulo');
    await (callback as (context: { date: Date }) => Promise<void>)({ date });
    expect(dispatch).toHaveBeenCalledWith(job.job, 'scheduled', date);
  }
  expect(lastScheduledSlots(date).get('ptax')?.toISOString()).toBe(
    '2025-01-06T14:15:00.000Z',
  );
  expect(lastScheduledSlots(date).size).toBe(6);
  await stop();
});
