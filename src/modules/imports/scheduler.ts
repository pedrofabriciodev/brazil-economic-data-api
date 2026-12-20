import cron from 'node-cron';
import { CronExpressionParser } from 'cron-parser';
import type { ImportJob } from './run-import-job.js';

const timezone = 'America/Sao_Paulo';
export const schedules: readonly { job: ImportJob; expression: string }[] = [
  { job: 'ipca', expression: '15 10 * * 1-5' },
  { job: 'selic-target', expression: '20 19 * * *' },
  { job: 'selic-effective', expression: '30 19 * * 1-5' },
  { job: 'ptax', expression: '*/15 10-13 * * 1-5' },
  { job: 'ptax', expression: '20 18 * * 1-5' },
  { job: 'anp-retail', expression: '0 3 * * *' },
  { job: 'anp-statistics', expression: '0 4 * * 6' },
];
type Dispatch = (
  job: ImportJob,
  trigger: 'scheduled' | 'startup',
  slot: Date,
) => Promise<void>;

export function startSchedules(dispatch: Dispatch) {
  const pending = new Set<Promise<void>>();
  function run(job: ImportJob, trigger: 'scheduled' | 'startup', slot: Date) {
    const promise = dispatch(job, trigger, slot)
      .catch(() => {
        // The job runner records the failure with its correlation ID.
      })
      .finally(() => pending.delete(promise));
    pending.add(promise);
    return promise;
  }
  const tasks = schedules.map(({ job, expression }) =>
    cron.schedule(
      expression,
      (context) => run(job, 'scheduled', context.date),
      { timezone },
    ),
  );
  let stopping = false;
  const recovery = (async () => {
    for (const [job, slot] of lastScheduledSlots(new Date())) {
      if (stopping) break;
      await run(job, 'startup', slot);
    }
  })();
  return async () => {
    stopping = true;
    await Promise.all(tasks.map((task) => task.stop()));
    await recovery;
    await Promise.all(pending);
  };
}

export function lastScheduledSlots(now: Date) {
  const jobs = new Map<ImportJob, Date>();
  for (const { job, expression } of schedules) {
    const previous = CronExpressionParser.parse(expression, {
      currentDate: new Date(now.getTime() + 1),
      tz: timezone,
    })
      .prev()
      .toDate();
    const existing = jobs.get(job);
    if (!existing || existing < previous) jobs.set(job, previous);
  }
  return jobs;
}
