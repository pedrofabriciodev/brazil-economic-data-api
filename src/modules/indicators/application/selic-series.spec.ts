import { expect, it } from 'vitest';
import { selicWindows } from './selic-series.js';

it('splits the historical range across leap years without gaps or duplicate dates', () => {
  expect([...selicWindows('2000-02-29', '2010-03-01')]).toEqual([
    { start: '2000-02-29', end: '2010-02-28' },
    { start: '2010-03-01', end: '2010-03-01' },
  ]);
});

it('keeps a one-day range inclusive', () => {
  expect([...selicWindows('2024-02-29', '2024-02-29')]).toEqual([
    { start: '2024-02-29', end: '2024-02-29' },
  ]);
});
