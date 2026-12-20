import { AsyncLocalStorage } from 'node:async_hooks';

const context = new AsyncLocalStorage<string>();
export const withImportRun = <T>(id: string, work: () => T) =>
  context.run(id, work);
export function importScope() {
  return { orchestrationRunId: context.getStore() };
}
