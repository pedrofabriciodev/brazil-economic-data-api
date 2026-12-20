import type { KeyAction } from './api-keys.js';

export function createVerificationSender(
  config: { apiKey: string; from: string; publicBaseUrl: string },
  fetchFn: typeof fetch = fetch,
) {
  return async (email: string, action: KeyAction, token: string) => {
    const link = new URL('/api/v1/access/verify', config.publicBaseUrl);
    link.hash = token;
    const response = await fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.from,
        to: [email],
        subject: 'Confirm your Brazil Economic Data API key request',
        text: `Confirm your request to ${action} your key within 15 minutes: ${link.href}\nIf you did not request this, ignore this message.`,
      }),
    });
    await response.body?.cancel();
    if (!response.ok)
      throw new Error('Verification email provider unavailable.');
  };
}
