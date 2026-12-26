import {
  AdCreativeRow,
  AdSetRow,
  BookingRecord,
  CampaignRow,
  DailySeriesPoint,
} from '../types';

export function safeDiv(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  return numerator / denominator;
}

export function calcCTR(linkClicks: number, impressions: number): number {
  return safeDiv(linkClicks, impressions) * 100;
}

export function calcCPC(spend: number, linkClicks: number): number {
  return safeDiv(spend, linkClicks);
}

export function calcCPM(spend: number, impressions: number): number {
  return safeDiv(spend, impressions) * 1000;
}

export function calcCostPerResult(spend: number, results: number): number {
  return safeDiv(spend, results);
}

export function calcCostPerBooking(adSpend: number, bookingCount: number): number {
  return safeDiv(adSpend, bookingCount);
}

export function calcROAS(revenue: number, adSpend: number): number {
  return safeDiv(revenue, adSpend);
}

export interface SpendTrendSummary {
  totalSpend: number;
  averageDailySpend: number;
  peakDate: string | null;
  peakSpend: number;
  latestDate: string | null;
  latestSpend: number;
  previousSpend: number | null;
  changeAmount: number | null;
  changePercent: number | null;
}

export function summarizeSpendTrend(series: DailySeriesPoint[]): SpendTrendSummary {
  const points = series
    .filter((point) => Number.isFinite(point.spend) && point.spend >= 0)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const totalSpend = points.reduce((total, point) => total + point.spend, 0);
  const peakPoint = points.reduce<DailySeriesPoint | null>(
    (peak, point) => (!peak || point.spend > peak.spend ? point : peak),
    null
  );
  const latestPoint = points[points.length - 1];
  const previousPoint = points.length > 1 ? points[points.length - 2] : null;
  const changeAmount =
    latestPoint && previousPoint ? latestPoint.spend - previousPoint.spend : null;

  return {
    totalSpend,
    averageDailySpend: points.length > 0 ? totalSpend / points.length : 0,
    peakDate: peakPoint?.date ?? null,
    peakSpend: peakPoint?.spend ?? 0,
    latestDate: latestPoint?.date ?? null,
    latestSpend: latestPoint?.spend ?? 0,
    previousSpend: previousPoint?.spend ?? null,
    changeAmount,
    changePercent:
      changeAmount !== null && previousPoint && previousPoint.spend > 0
        ? (changeAmount / previousPoint.spend) * 100
        : null,
  };
}

export function formatCurrency(value: number, currency = 'IDR'): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const upper = (currency || 'IDR').toUpperCase();
  try {
    const isZeroDecimal = upper === 'IDR' || upper === 'JPY' || upper === 'KRW';
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: upper,
      minimumFractionDigits: isZeroDecimal ? 0 : 2,
      maximumFractionDigits: isZeroDecimal ? 0 : 2,
    }).format(safeVal);
  } catch {
    return `${upper} ${safeVal.toLocaleString('id-ID')}`;
  }
}

export function formatNumber(value: number, decimals = 0): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safeVal);
}

export function formatPercent(value: number): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  return `${safeVal.toFixed(2)}%`;
}

export function formatCompactNumber(value: number): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  if (safeVal >= 1_000_000_000) return `${(safeVal / 1_000_000_000).toFixed(2)}M`;
  if (safeVal >= 1_000_000) return `${(safeVal / 1_000_000).toFixed(2)}Jt`;
  if (safeVal >= 1_000) return `${(safeVal / 1_000).toFixed(1)}Rb`;
  return String(Math.round(safeVal));
}

export interface AggregatedKpis {
  currency: string;
  hasMixedCurrencies: boolean;
  availableCurrencies: string[];
  totalSpend: number;
  totalBudget: number;
  totalReach: number;
  totalImpressions: number;
  frequency: number;
  totalClicks: number;
  totalLinkClicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  totalResults: number;
  costPerResult: number;
  metaRevenue: number;
  metaRoas: number;
  bookingCount: number;
  bookingRevenue: number;
  costPerBooking: number;
  crmRoas: number;
}

export function computeKpis(
  campaigns: CampaignRow[],
  bookings: BookingRecord[],
  selectedCurrency?: string,
  metaDailySeries: DailySeriesPoint[] = []
): AggregatedKpis {
  const currencySet = new Set<string>();
  for (const c of campaigns) {
    if (c.currency) currencySet.add(c.currency.toUpperCase());
  }
  for (const point of metaDailySeries) {
    if (point.currency) currencySet.add(point.currency.toUpperCase());
  }
  const availableCurrencies = Array.from(currencySet);
  const activeCurrency =
    selectedCurrency && currencySet.has(selectedCurrency.toUpperCase())
      ? selectedCurrency.toUpperCase()
      : availableCurrencies[0] || 'IDR';

  const hasMixedCurrencies = availableCurrencies.length > 1;
  const scopedCampaigns = campaigns.filter(
    (c) => (c.currency || 'IDR').toUpperCase() === activeCurrency
  );

  const totalSpend = scopedCampaigns.reduce((sum, c) => sum + c.spend, 0);
  const totalBudget = scopedCampaigns.reduce(
    (sum, c) => sum + (c.dailyBudget > 0 ? c.dailyBudget : c.lifetimeBudget),
    0
  );
  const totalReach = scopedCampaigns.reduce((sum, c) => sum + c.reach, 0);
  const totalImpressions = scopedCampaigns.reduce((sum, c) => sum + c.impressions, 0);
  const totalClicks = scopedCampaigns.reduce((sum, c) => sum + c.clicks, 0);
  const totalLinkClicks = scopedCampaigns.reduce((sum, c) => sum + c.linkClicks, 0);
  const campaignResults = scopedCampaigns.reduce((sum, campaign) => sum + campaign.results, 0);
  const scopedDailySeries = metaDailySeries.filter(
    (point) => (point.currency || 'IDR').toUpperCase() === activeCurrency
  );
  const hasAccountInsights = scopedDailySeries.length > 0;
  const dailyResults = scopedDailySeries.reduce((sum, point) => sum + point.results, 0);
  const useAccountResults = hasAccountInsights && (dailyResults > 0 || campaignResults === 0);
  const totalResults = useAccountResults ? dailyResults : campaignResults;
  const resultSpend = useAccountResults
    ? scopedDailySeries.reduce((sum, point) => sum + point.spend, 0)
    : totalSpend;
  const metaRevenue = scopedCampaigns.reduce((sum, c) => sum + c.revenue, 0);

  const paidBookings = bookings.filter(
    (b) =>
      b.paymentStatus !== 'Cancelled' &&
      (b.currency || 'IDR').toUpperCase() === activeCurrency
  );
  const bookingCount = paidBookings.length;
  const bookingRevenue = paidBookings.reduce((sum, b) => sum + b.amount, 0);

  return {
    currency: activeCurrency,
    hasMixedCurrencies,
    availableCurrencies,
    totalSpend,
    totalBudget,
    totalReach,
    totalImpressions,
    frequency: safeDiv(totalImpressions, totalReach),
    totalClicks,
    totalLinkClicks,
    ctr: calcCTR(totalLinkClicks, totalImpressions),
    cpc: calcCPC(totalSpend, totalLinkClicks),
    cpm: calcCPM(totalSpend, totalImpressions),
    totalResults,
    costPerResult: calcCostPerResult(resultSpend, totalResults),
    metaRevenue,
    metaRoas: calcROAS(metaRevenue, totalSpend),
    bookingCount,
    bookingRevenue,
    costPerBooking: calcCostPerBooking(totalSpend, bookingCount),
    crmRoas: calcROAS(bookingRevenue, totalSpend),
  };
}

export function groupSeriesByPeriod(
  series: DailySeriesPoint[],
  period: 'daily' | 'weekly' | 'monthly',
  currency: string
): DailySeriesPoint[] {
  const scoped = series.filter((p) => (p.currency || 'IDR').toUpperCase() === currency.toUpperCase());
  if (period === 'daily') return scoped;

  const buckets = new Map<string, DailySeriesPoint>();
  for (const pt of scoped) {
    const dt = new Date(pt.date + 'T00:00:00');
    let key = pt.date;
    if (period === 'weekly' && !Number.isNaN(dt.getTime())) {
      const day = dt.getDay();
      const diff = dt.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(dt);
      monday.setDate(diff);
      key = monday.toISOString().slice(0, 10);
    } else if (period === 'monthly') {
      key = pt.date.slice(0, 7);
    }

    const prev = buckets.get(key) || {
      date: key,
      currency,
      spend: 0,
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
    prev.spend += pt.spend;
    prev.revenue += pt.revenue;
    prev.impressions += pt.impressions;
    prev.reach += pt.reach;
    prev.clicks += pt.clicks;
    prev.linkClicks += pt.linkClicks;
    prev.results += pt.results;
    buckets.set(key, prev);
  }

  return Array.from(buckets.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((pt) => ({
      ...pt,
      ctr: calcCTR(pt.linkClicks, pt.impressions),
      cpc: calcCPC(pt.spend, pt.linkClicks),
      cpm: calcCPM(pt.spend, pt.impressions),
      roas: calcROAS(pt.revenue, pt.spend),
    }));
}

export function summarizeCreativePerformance(
  ad: AdCreativeRow,
  minCtrThreshold = 1,
  maxCprThreshold = 120000,
  thresholdCurrency = 'IDR'
): {
  grade: 'Efisien' | 'Tidak Efisien' | 'Perlu Evaluasi' | 'Data Belum Cukup';
  note: string;
} {
  if (ad.impressions < 1000) {
    return {
      grade: 'Data Belum Cukup',
      note: `Perlu minimal 1.000 impresi untuk evaluasi yang lebih stabil (saat ini ${formatNumber(ad.impressions)}).`,
    };
  }

  const currencyComparable =
    (ad.currency || 'IDR').toUpperCase() === thresholdCurrency.toUpperCase();
  const reasons: string[] = [];
  if (ad.ctr < minCtrThreshold) {
    reasons.push(
      `CTR ${formatPercent(ad.ctr)} di bawah ambang ${formatPercent(minCtrThreshold)}; tinjau relevansi audiens, materi, dan placement`
    );
  }
  if (
    currencyComparable &&
    maxCprThreshold > 0 &&
    ((ad.results > 0 && ad.costPerResult > maxCprThreshold) ||
      (ad.results === 0 && ad.spend >= maxCprThreshold))
  ) {
    reasons.push(
      ad.results > 0
        ? `biaya/hasil ${formatCurrency(ad.costPerResult, ad.currency)} melewati batas ${formatCurrency(maxCprThreshold, thresholdCurrency)}`
        : `belum ada hasil setelah spend mencapai ${formatCurrency(maxCprThreshold, thresholdCurrency)}`
    );
  }
  if (reasons.length > 0) {
    return {
      grade: 'Tidak Efisien',
      note: `${reasons.join('; ')}. Evaluasi sebelum menambah anggaran.`,
    };
  }

  if (!currencyComparable) {
    return {
      grade: 'Perlu Evaluasi',
      note: `CTR memenuhi ambang. Biaya/hasil tidak dibandingkan karena mata uang iklan ${ad.currency} berbeda dari mata uang ambang ${thresholdCurrency}.`,
    };
  }
  if (maxCprThreshold <= 0) {
    return {
      grade: 'Perlu Evaluasi',
      note: 'Ambang biaya per hasil belum diatur; atur batas biaya di Settings agar efisiensi dapat dinilai.',
    };
  }
  if (ad.results === 0) {
    return {
      grade: 'Perlu Evaluasi',
      note: 'Belum ada hasil tercatat; pantau data dan evaluasi tujuan/konversi sebelum menaikkan anggaran.',
    };
  }
  return { grade: 'Efisien', note: 'CTR dan biaya/hasil berada dalam ambang yang ditetapkan.' };
}

export function summarizeAdSetEfficiency(adset: AdSetRow): string {
  if (adset.impressions === 0) return 'Belum ada data impresi.';
  if (adset.ctr >= 1.8 && adset.costPerResult > 0) {
    return 'Audiens responsif dengan CTR sehat.';
  }
  if (adset.ctr < 1.0) {
    return 'CTR rendah; evaluasi segmentasi lokasi/usia atau placement.';
  }
  return 'Performa stabil.';
}

export function isEntityDraft(entity: {
  status?: string;
  effectiveStatus?: string;
  configuredStatus?: string;
  isDraft?: boolean;
  spend?: number;
  impressions?: number;
}): boolean {
  if (entity.isDraft) return true;
  const eff = (entity.effectiveStatus || '').toUpperCase();
  const st = (entity.status || '').toUpperCase();
  const cfg = (entity.configuredStatus || '').toUpperCase();
  if (
    eff === 'DRAFT' ||
    eff === 'IN_PROCESS' ||
    eff === 'PENDING_REVIEW' ||
    eff === 'PREAPPROVED' ||
    eff === 'PENDING_BILLING_INFO'
  ) {
    return true;
  }
  return (
    (st === 'PAUSED' || cfg === 'PAUSED' || eff === 'PAUSED') &&
    (entity.spend || 0) === 0 &&
    (entity.impressions || 0) === 0
  );
}

export function getMetaStatusDisplay(entity: {
  status?: string;
  effectiveStatus?: string;
  configuredStatus?: string;
  isDraft?: boolean;
  spend?: number;
  impressions?: number;
}): {
  label: string;
  tone: 'emerald' | 'gold' | 'amber' | 'rose' | 'slate';
} {
  const eff = (entity.effectiveStatus || entity.status || 'UNKNOWN').toUpperCase();
  if (eff === 'ACTIVE') {
    return { label: 'Aktif', tone: 'emerald' };
  }
  if (eff === 'PENDING_REVIEW' || eff === 'PREAPPROVED') {
    return { label: 'Menunggu Review', tone: 'gold' };
  }
  if (eff === 'IN_PROCESS') {
    return { label: 'Draft / Diproses', tone: 'gold' };
  }
  if (eff === 'DISAPPROVED') {
    return { label: 'Ditolak Meta', tone: 'rose' };
  }
  if (eff === 'WITH_ISSUES' || eff === 'ERROR' || eff === 'NOT_DELIVERING') {
    return { label: 'Masalah Delivery', tone: 'rose' };
  }
  if (eff === 'PENDING_BILLING_INFO') {
    return { label: 'Perlu Pembayaran', tone: 'rose' };
  }
  if (eff === 'ARCHIVED') {
    return { label: 'Diarsipkan', tone: 'slate' };
  }
  if (isEntityDraft(entity)) {
    return { label: 'Draft / Belum Publish', tone: 'gold' };
  }
  if (eff === 'PAUSED' || eff === 'CAMPAIGN_PAUSED' || eff === 'ADSET_PAUSED') {
    return { label: 'Dijeda', tone: 'amber' };
  }
  return { label: eff, tone: 'slate' };
}

