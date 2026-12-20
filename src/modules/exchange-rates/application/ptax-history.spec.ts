import { expect, it } from 'vitest';
import { mergePtaxQuotes, type PtaxQuote } from './ptax-history.js';

const closing: PtaxQuote = {
  quotedAt: '2024-02-05 13:56:02.350',
  bulletinType: 'Fechamento',
  buy: '5.0047',
  sell: '5.0053',
};

it('merges overlapping closing quotes with equivalent source timestamps', () => {
  const daily = {
    ...closing,
    quotedAt: '2024-02-05 13:56:02.35',
    bulletinType: 'Fechamento PTAX',
  };
  expect(mergePtaxQuotes([closing], [daily])).toEqual([
    { ...closing, typeKey: 'closing', timeKey: daily.quotedAt },
  ]);
});

it('preserves different fractional instants and interbank bulletins at the same instant', () => {
  const intermediate = {
    ...closing,
    quotedAt: '2024-02-05 13:56:02.351',
    bulletinType: 'Intermediário',
  };
  const interbank = { ...closing, bulletinType: 'Fechamento Interbancário' };
  expect(mergePtaxQuotes([intermediate, interbank, closing], [])).toEqual([
    {
      ...intermediate,
      timeKey: intermediate.quotedAt,
      typeKey: 'Intermediário',
    },
    {
      ...interbank,
      timeKey: '2024-02-05 13:56:02.35',
      typeKey: 'Fechamento Interbancário',
    },
    { ...closing, timeKey: '2024-02-05 13:56:02.35', typeKey: 'closing' },
  ]);
});

it.each(['buy', 'sell'] as const)(
  'rejects conflicting %s rates for the same bulletin identity',
  (side) => {
    const duplicate = { ...closing, [side]: '5.09' };
    expect(() => mergePtaxQuotes([closing], [duplicate])).toThrow(
      'Conflicting PTAX rates for the same bulletin.',
    );
  },
);
