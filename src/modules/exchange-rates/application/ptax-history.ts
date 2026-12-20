export interface PtaxQuote {
  quotedAt: string;
  bulletinType: string;
  buy: string;
  sell: string;
}

export const firstRealDate = '1994-07-01';
export function canonicalQuoteTime(raw: string) {
  const [second, fraction = ''] = raw.split('.');
  const significant = fraction.replace(/0+$/, '');
  return significant ? `${second}.${significant}` : second!;
}

export function mergePtaxQuotes(bulletins: PtaxQuote[], closings: PtaxQuote[]) {
  const merged = new Map<
    string,
    PtaxQuote & { timeKey: string; typeKey: string }
  >();
  function add(quote: PtaxQuote, dailyClose: boolean) {
    const timeKey = canonicalQuoteTime(quote.quotedAt);
    const typeKey =
      dailyClose ||
      ['Fechamento', 'Fechamento PTAX'].includes(quote.bulletinType)
        ? 'closing'
        : quote.bulletinType;
    const key = JSON.stringify([timeKey, typeKey]);
    const previous = merged.get(key);
    if (
      previous &&
      (previous.buy !== quote.buy || previous.sell !== quote.sell)
    )
      throw new Error('Conflicting PTAX rates for the same bulletin.');
    if (!previous) merged.set(key, { ...quote, timeKey, typeKey });
  }
  for (const quote of bulletins) add(quote, false);
  for (const quote of closings) add(quote, true);
  return [...merged.values()];
}
