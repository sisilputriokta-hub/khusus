import assert from 'node:assert/strict';
import test from 'node:test';
import { CampaignRow, DailySeriesPoint } from '../types';
import { computeKpis } from './metrics';

const campaign: CampaignRow = {
  id: 'campaign-1',
  name: 'Lead Campaign',
  accountId: 'act_123',
  accountName: 'Test Account',
  currency: 'IDR',
  status: 'ACTIVE',
  effectiveStatus: 'ACTIVE',
  objective: 'OUTCOME_LEADS',
  dailyBudget: 0,
  lifetimeBudget: 0,
  spend: 1000,
  reach: 500,
  impressions: 1000,
  frequency: 2,
  clicks: 20,
  linkClicks: 10,
  ctr: 1,
  cpc: 100,
  cpm: 1000,
  results: 99,
  costPerResult: 1000 / 99,
  revenue: 0,
  roas: 0,
};

const dailyPoint: DailySeriesPoint = {
  date: '2026-12-19',
  currency: 'IDR',
  spend: 700,
  revenue: 0,
  impressions: 800,
  reach: 400,
  clicks: 12,
  linkClicks: 8,
  results: 7,
  ctr: 1,
  cpc: 87.5,
  cpm: 875,
  roas: 0,
};

test('uses account-level Meta results and spend when available', () => {
  const kpis = computeKpis([campaign], [], 'IDR', [dailyPoint]);

  assert.equal(kpis.totalResults, 7);
  assert.equal(kpis.costPerResult, 100);
});

test('falls back to campaign results when account-level daily data is absent', () => {
  const kpis = computeKpis([campaign], [], 'IDR');

  assert.equal(kpis.totalResults, 99);
  assert.equal(kpis.costPerResult, 1000 / 99);
});

test('uses the daily-series currency when campaign rows are unavailable', () => {
  const usdPoint = { ...dailyPoint, currency: 'USD' };
  const kpis = computeKpis([], [], 'USD', [usdPoint]);

  assert.equal(kpis.currency, 'USD');
  assert.equal(kpis.totalResults, 7);
});

test('falls back to campaign Results when account daily insights report zero', () => {
  const emptyResultsPoint = { ...dailyPoint, results: 0 };
  const kpis = computeKpis([campaign], [], 'IDR', [emptyResultsPoint]);

  assert.equal(kpis.totalResults, campaign.results);
  assert.equal(kpis.costPerResult, 1000 / campaign.results);
});
