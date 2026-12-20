export const selicSeries = {
  'selic-target': {
    id: 432,
    firstDate: '1999-03-05',
    name: 'Selic target',
    definition: 'Annual interest rate target set by Copom.',
  },
  'selic-effective': {
    id: 1178,
    firstDate: '1986-06-04',
    name: 'Effective Selic',
    definition: 'Effective Selic rate annualized on a 252-business-day basis.',
  },
} as const;
export type SelicSeries = keyof typeof selicSeries;

export function currentSelicDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function offsetDay(date: string, days: number) {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function* selicWindows(start: string, end: string) {
  for (let from = start; from <= end;) {
    const anniversary = new Date(from);
    anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 10);
    const last = offsetDay(anniversary.toISOString().slice(0, 10), -1);
    const to = last < end ? last : end;
    yield { start: from, end: to };
    from = offsetDay(to, 1);
  }
}
