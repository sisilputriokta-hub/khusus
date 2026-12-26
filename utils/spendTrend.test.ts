import assert from 'node:assert/strict';
import test from 'node:test';
import { DailySeriesPoint } from '../types';
import { summarizeSpendTrend } from './metrics';

function point(date: string, spend: number): DailySeriesPoint {
  return {
    date,
    currency: 'IDR',
    spend,
    revenue: 0,
    impressions: 0,
    reach: 0,
    clicks: 0,
    linkClicks: 0,
    results: 0,
    ctr: 0,
    cpc: 0,
    cpm: 0,
    roas: 0,
  };
}

test('summarizes total, daily average, peak and latest day regardless of input order', () => {
  const summary = summarizeSpendTrend([
    point('2026-12-20', 300),
    point('2026-12-18', 100),
    point('2026-12-19', 200),
  ]);

  assert.equal(summary.totalSpend, 600);
  assert.equal(summary.averageDailySpend, 200);
  assert.equal(summary.peakDate, '2026-12-20');
  assert.equal(summary.latestDate, '2026-12-20');
  assert.equal(summary.changeAmount, 100);
  assert.equal(summary.changePercent, 50);
});

test('returns safe empty summaries and avoids dividing by a zero previous spend', () => {
  const empty = summarizeSpendTrend([]);
  const afterZero = summarizeSpendTrend([
    point('2026-12-19', 0),
    point('2026-12-20', 25),
  ]);

  assert.equal(empty.totalSpend, 0);
  assert.equal(empty.latestDate, null);
  assert.equal(afterZero.changeAmount, 25);
  assert.equal(afterZero.changePercent, null);
});
