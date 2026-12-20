export class IpcaPayloadError extends Error {
  constructor(
    readonly resource: 'metadata' | 'periods' | 'observations',
    cause: unknown,
    reason?: string,
  ) {
    super(`Invalid IPCA ${resource} payload.` + (reason ? ' ' + reason : ''), {
      cause,
    });
  }
}
