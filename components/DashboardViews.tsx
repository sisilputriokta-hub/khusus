import React, { useMemo, useState } from 'react';
import {
  Search,
  Pause,
  Play,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  ArrowUpDown,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  AdCreativeRow,
  AdSetRow,
  AccountDailySeriesPoint,
  CampaignRow,
  DailySeriesPoint,
  MetaManagedEntityType,
  MetaAccountPublic,
  MetaBundleError,
  MetaBundleWarning,
  MetaObjectMutation,
} from '../types';
import {
  AggregatedKpis,
  computeKpis,
  formatCompactNumber,
  formatCurrency,
  formatNumber,
  formatPercent,
  getMetaStatusDisplay,
  groupSeriesByPeriod,
  isEntityDraft,
  summarizeAdSetEfficiency,
  summarizeCreativePerformance,
  summarizeSpendTrend,
} from '../utils/metrics';
import { ComparisonBarChart, SpendPerformanceChart } from './Charts';

const DetailField: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="min-w-0 rounded-lg bg-white/70 dark:bg-slate-950/30 p-2.5">
    <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
      {label}
    </div>
    <div className="mt-1 break-words text-xs font-semibold text-slate-800 dark:text-slate-200">
      {value}
    </div>
  </div>
);

interface ManagedMetaEntity {
  id: string;
  name: string;
  accountId: string;
  accountName: string;
  currency: string;
  status: string;
  effectiveStatus: string;
  configuredStatus?: string;
  dailyBudget?: number;
  lifetimeBudget?: number;
}

const MetaObjectActions: React.FC<{
  entityType: MetaManagedEntityType;
  entity: ManagedMetaEntity;
  onManageObject: (mutation: MetaObjectMutation) => Promise<void>;
}> = ({ entityType, entity, onManageObject }) => {
  const [dialog, setDialog] = useState<'edit' | 'status' | 'delete' | null>(null);
  const [name, setName] = useState(entity.name);
  const initialBudget =
    (entity.dailyBudget || 0) > 0 ? entity.dailyBudget : entity.lifetimeBudget;
  const budgetKey = (entity.dailyBudget || 0) > 0 ? 'dailyBudget' : 'lifetimeBudget';
  const [budget, setBudget] = useState(
    initialBudget === undefined || initialBudget <= 0 ? '' : String(initialBudget)
  );
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const currentStatus = (entity.configuredStatus || entity.status || entity.effectiveStatus).toUpperCase();
  const nextStatus = currentStatus === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';

  const submit = async () => {
    if (!dialog || busy) return;
    setError('');
    let mutation: MetaObjectMutation;

    if (dialog === 'status') {
      mutation = {
        accountId: entity.accountId,
        objectId: entity.id,
        entityType,
        operation: 'update',
        updates: { status: nextStatus },
      };
    } else if (dialog === 'delete') {
      if (deleteConfirmation !== entity.name) {
        setError('Ketik nama objek persis seperti yang ditampilkan untuk menghapusnya.');
        return;
      }
      mutation = {
        accountId: entity.accountId,
        objectId: entity.id,
        entityType,
        operation: 'delete',
      };
    } else {
      const updates: NonNullable<MetaObjectMutation['updates']> = {};
      const nextName = name.trim();
      if (!nextName || nextName.length > 255) {
        setError('Nama harus berisi 1–255 karakter.');
        return;
      }
      if (nextName !== entity.name) updates.name = nextName;

      if (initialBudget !== undefined && initialBudget > 0 && budget !== String(initialBudget)) {
        const nextBudget = Number(budget);
        const decimalPlaces = ['IDR', 'JPY', 'KRW'].includes(entity.currency.toUpperCase()) ? 0 : 2;
        if (!Number.isFinite(nextBudget) || nextBudget <= 0) {
          setError('Anggaran harus lebih besar dari nol.');
          return;
        }
        if (Number(nextBudget.toFixed(decimalPlaces)) !== nextBudget) {
          setError(`Anggaran ${entity.currency} hanya mendukung ${decimalPlaces} angka desimal.`);
          return;
        }
        updates[budgetKey] = nextBudget;
      }
      if (Object.keys(updates).length === 0) {
        setError('Tidak ada perubahan untuk disimpan.');
        return;
      }
      mutation = {
        accountId: entity.accountId,
        objectId: entity.id,
        entityType,
        operation: 'update',
        updates,
      };
    }

    setBusy(true);
    try {
      await onManageObject(mutation);
      setDialog(null);
      setDeleteConfirmation('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Perubahan ke Meta gagal.');
    } finally {
      setBusy(false);
    }
  };

  const openDialog = (nextDialog: 'edit' | 'status' | 'delete') => {
    setName(entity.name);
    setBudget(initialBudget === undefined || initialBudget <= 0 ? '' : String(initialBudget));
    setDeleteConfirmation('');
    setError('');
    setDialog(nextDialog);
  };

  return (
    <>
      <div className="inline-flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => openDialog('edit')}
          className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => openDialog('status')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          {nextStatus === 'PAUSED' ? (
            <>
              <Pause className="w-3 h-3" /> Jeda
            </>
          ) : (
            <>
              <Play className="w-3 h-3" /> Aktifkan
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => openDialog('delete')}
          className="px-2.5 py-1.5 rounded-md border border-rose-200 dark:border-rose-900 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
        >
          Hapus
        </button>
      </div>

      {dialog && (
        <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="meta-object-dialog-title"
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4 shadow-xl"
          >
            <div>
              <h3
                id="meta-object-dialog-title"
                className="font-display text-base font-bold text-slate-900 dark:text-white"
              >
                {dialog === 'edit'
                  ? `Edit ${entityType === 'adset' ? 'Ad Set' : entityType === 'ad' ? 'Iklan' : 'Campaign'}`
                  : dialog === 'delete'
                    ? 'Hapus objek Meta'
                    : `Konfirmasi ${nextStatus === 'PAUSED' ? 'Jeda' : 'Aktifkan'}`}
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {entity.name} · {entity.accountName}
              </p>
            </div>

            {dialog === 'edit' ? (
              <div className="space-y-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Nama
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={255}
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D192D] px-3 py-2 text-xs"
                  />
                </label>
                {initialBudget !== undefined && initialBudget > 0 && (
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Anggaran {budgetKey === 'dailyBudget' ? 'harian' : 'lifetime'} ({entity.currency})
                    <input
                      type="number"
                      min="0.01"
                      step={['IDR', 'JPY', 'KRW'].includes(entity.currency.toUpperCase()) ? '1' : '0.01'}
                      value={budget}
                      onChange={(event) => setBudget(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D192D] px-3 py-2 text-xs"
                    />
                  </label>
                )}
              </div>
            ) : dialog === 'delete' ? (
              <div className="space-y-2 text-xs text-rose-800 dark:text-rose-200">
                <p>Penghapusan dikirim langsung ke Meta dan tidak dapat dibatalkan.</p>
                <label className="block font-medium">
                  Ketik <strong>{entity.name}</strong> untuk mengonfirmasi
                  <input
                    value={deleteConfirmation}
                    onChange={(event) => setDeleteConfirmation(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-rose-200 dark:border-rose-900 bg-white dark:bg-[#0D192D] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </label>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Status objek akan diubah menjadi <strong>{nextStatus}</strong> langsung melalui Meta Marketing API.
                {nextStatus === 'ACTIVE' &&
                  ' Penayangan dapat dimulai dan membelanjakan anggaran akun.'}
              </p>
            )}

            {error && (
              <p role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-200">
                {error}
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDialog(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={submit}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-50 ${
                  dialog === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#2563EB] hover:bg-blue-700'
                }`}
              >
                {busy
                  ? 'Memproses...'
                  : dialog === 'delete'
                    ? 'Hapus permanen'
                    : dialog === 'edit'
                      ? 'Simpan ke Meta'
                      : 'Ya, konfirmasi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface DashboardViewProps {
  kpis: AggregatedKpis;
  accounts: MetaAccountPublic[];
  campaigns: CampaignRow[];
  adsets: AdSetRow[];
  dailySeries: DailySeriesPoint[];
  accountDailySeries: AccountDailySeriesPoint[];
  syncErrors: MetaBundleError[];
  resultWarnings: MetaBundleWarning[];
  minCtrThreshold: number;
  maxCprThreshold: number;
  onNavigate: (tab: 'campaigns' | 'ai-analyst' | 'settings', campaignFilter?: 'ALL' | 'ACTIVE' | 'DRAFT' | 'PAUSED') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  kpis,
  accounts,
  campaigns,
  adsets,
  dailySeries,
  accountDailySeries,
  syncErrors,
  resultWarnings,
  minCtrThreshold,
  maxCprThreshold,
  onNavigate,
}) => {
  const [chartMetric, setChartMetric] = useState<'spend_revenue' | 'ctr_clicks'>('spend_revenue');

  const scopedSeries = useMemo(
    () => groupSeriesByPeriod(dailySeries, 'daily', kpis.currency),
    [dailySeries, kpis.currency]
  );
  const spendTrend = useMemo(() => summarizeSpendTrend(scopedSeries), [scopedSeries]);
  const formatSpendDate = (date: string | null) => {
    if (!date) return 'Belum tersedia';
    const parsedDate = new Date(`${date}T00:00:00`);
    return Number.isNaN(parsedDate.getTime())
      ? date
      : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(parsedDate);
  };
  const spendChangeLabel =
    spendTrend.changeAmount === null
      ? 'Menunggu data pembanding'
      : spendTrend.changeAmount === 0
      ? 'Stabil dibanding data sebelumnya'
      : `${spendTrend.changeAmount > 0 ? 'Naik' : 'Turun'} ${formatCurrency(
          Math.abs(spendTrend.changeAmount),
          kpis.currency
        )}${spendTrend.changePercent === null ? '' : ` · ${Math.abs(spendTrend.changePercent).toFixed(1)}%`} dari data sebelumnya`;

  const budgetPacing = useMemo(
    () =>
      accounts.map((account) => {
        const accountCampaigns = campaigns.filter(
          (campaign) =>
            campaign.accountId === account.accountId &&
            campaign.effectiveStatus.toUpperCase() === 'ACTIVE' &&
            !isEntityDraft(campaign)
        );
        const activeAdsetBudgets = new Map<string, number>();
        for (const adset of adsets) {
          if (
            adset.accountId === account.accountId &&
            adset.effectiveStatus.toUpperCase() === 'ACTIVE' &&
            !isEntityDraft(adset) &&
            adset.dailyBudget > 0
          ) {
            activeAdsetBudgets.set(
              adset.campaignId,
              (activeAdsetBudgets.get(adset.campaignId) || 0) + adset.dailyBudget
            );
          }
        }
        const dailyBudget = accountCampaigns.reduce(
          (total, campaign) =>
            total +
            (campaign.dailyBudget > 0
              ? campaign.dailyBudget
              : activeAdsetBudgets.get(campaign.id) || 0),
          0
        );
        const latestPoint = accountDailySeries
          .filter((point) => point.accountId === account.accountId)
          .reduce<AccountDailySeriesPoint | undefined>(
            (latest, point) => (!latest || point.date > latest.date ? point : latest),
            undefined
          );
        const syncError = syncErrors.find((error) => error.accountId === account.accountId);
        const currency =
          latestPoint?.currency ||
          accountCampaigns.find((campaign) => campaign.currency)?.currency ||
          adsets.find((adset) => adset.accountId === account.accountId)?.currency ||
          'IDR';
        const usagePercent =
          latestPoint && dailyBudget > 0 ? (latestPoint.spend / dailyBudget) * 100 : null;

        let paceLabel = 'Menunggu data';
        let paceTone: 'slate' | 'emerald' | 'amber' | 'rose' = 'slate';
        if (syncError) {
          paceLabel = 'Sinkronisasi bermasalah';
          paceTone = 'rose';
        } else if (!latestPoint) {
          paceLabel = 'Data harian belum tersedia';
        } else if (dailyBudget <= 0) {
          paceLabel = 'Anggaran harian tidak terdeteksi';
        } else if (usagePercent !== null && usagePercent >= 100) {
          paceLabel = 'Spend menyamai/melebihi anggaran harian';
          paceTone = 'rose';
        } else if (usagePercent !== null && usagePercent >= 80) {
          paceLabel = 'Mendekati anggaran harian';
          paceTone = 'amber';
        } else {
          paceLabel = 'Di bawah anggaran harian';
          paceTone = 'emerald';
        }

        return {
          account,
          currency,
          dailyBudget,
          latestDate: latestPoint?.date ?? null,
          latestSpend: latestPoint?.spend ?? null,
          usagePercent,
          paceLabel,
          paceTone,
        };
      }),
    [
      accounts,
      campaigns,
      adsets,
      accountDailySeries,
      syncErrors,
    ]
  );

  const metricCards = [
    {
      label: 'Total Ad Spend',
      value: formatCurrency(kpis.totalSpend, kpis.currency),
      sub: `Budget aktif ${formatCurrency(kpis.totalBudget, kpis.currency)}`,
    },
    {
      label: 'Impressions & Reach',
      value: formatCompactNumber(kpis.totalImpressions),
      sub: `Reach ${formatCompactNumber(kpis.totalReach)} · Freq ${kpis.frequency.toFixed(2)}x`,
    },
    {
      label: 'Link Clicks & CTR',
      value: formatNumber(kpis.totalLinkClicks),
      sub: `CTR ${formatPercent(kpis.ctr)} · CPC ${formatCurrency(kpis.cpc, kpis.currency)}`,
    },
    {
      label: 'CPM (Per 1.000 Tayang)',
      value: formatCurrency(kpis.cpm, kpis.currency),
      sub: `Total klik ${formatNumber(kpis.totalClicks)}`,
    },
    {
      label: 'Results & Cost/Result',
      value: formatNumber(kpis.totalResults),
      sub:
        kpis.totalResults > 0
          ? `CPR ${formatCurrency(kpis.costPerResult, kpis.currency)}`
          : 'Data hasil belum tersedia',
    },
    {
      label: 'ROAS (Meta / CRM)',
      value:
        kpis.metaRoas > 0
          ? `${kpis.metaRoas.toFixed(2)}x`
          : kpis.crmRoas > 0
          ? `${kpis.crmRoas.toFixed(2)}x`
          : 'Belum tersedia',
      sub:
        kpis.bookingRevenue > 0
          ? `Omzet CRM ${formatCurrency(kpis.bookingRevenue, kpis.currency)}`
          : kpis.metaRevenue > 0
          ? `Value Meta ${formatCurrency(kpis.metaRevenue, kpis.currency)}`
          : 'Belum ada nilai transaksi',
    },
  ];

  const accountPerformance = useMemo(
    () =>
      accounts.map((account) => {
        const accountCampaigns = campaigns.filter(
          (campaign) => campaign.accountId === account.accountId
        );
        const accountInsights = accountDailySeries.filter(
          (point) => point.accountId === account.accountId
        );
        const currency =
          accountCampaigns.find((campaign) => campaign.currency)?.currency ||
          accountInsights.find((point) => point.currency)?.currency ||
          'IDR';
        const accountKpis = computeKpis(accountCampaigns, [], currency, accountInsights);
        const error = syncErrors.find((syncError) => syncError.accountId === account.accountId);
        const hasActivity = accountKpis.totalSpend > 0 || accountKpis.totalImpressions > 0;
        const efficiencyReasons: string[] = [];
        if (hasActivity) {
          if (accountKpis.totalResults === 0) efficiencyReasons.push('Belum ada hasil');
          if (
            accountKpis.totalImpressions > 0 &&
            accountKpis.ctr < minCtrThreshold
          ) {
            efficiencyReasons.push(
              `CTR ${formatPercent(accountKpis.ctr)} di bawah ${formatPercent(minCtrThreshold)}`
            );
          }
          if (
            accountKpis.totalResults > 0 &&
            accountKpis.costPerResult > maxCprThreshold
          ) {
            efficiencyReasons.push(
              `Biaya/hasil ${formatCurrency(accountKpis.costPerResult, accountKpis.currency)} melebihi batas ${formatCurrency(maxCprThreshold, accountKpis.currency)}`
            );
          }
        }
        return {
          account,
          campaigns: accountCampaigns,
          kpis: accountKpis,
          error,
          efficiency: !hasActivity
            ? {
                label: 'Belum ada data',
                message: 'Belum ada spend atau impresi untuk dinilai.',
                tone: 'slate' as const,
              }
            : efficiencyReasons.length > 0
            ? {
                label: 'Tidak Efisien',
                message: efficiencyReasons.join(' · '),
                tone: 'rose' as const,
              }
            : {
                label: 'Efisien',
                message: `CTR dan biaya/hasil sesuai ambang.`,
                tone: 'emerald' as const,
              },
        };
      }),
    [accounts, campaigns, accountDailySeries, syncErrors, minCtrThreshold, maxCprThreshold]
  );
  const recentAccountDays = useMemo(() => {
    const dates = Array.from(new Set(accountDailySeries.map((point) => point.date)))
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 7);
    const recentDateSet = new Set(dates);
    return accountDailySeries
      .filter((point) => recentDateSet.has(point.date))
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || a.accountName.localeCompare(b.accountName)
      );
  }, [accountDailySeries]);

  const campaignInventory = useMemo(() => {
    let activeCount = 0;
    let draftCount = 0;
    let pausedCount = 0;
    const draftPreview: CampaignRow[] = [];
    for (const c of campaigns) {
      if (c.effectiveStatus.toUpperCase() === 'ACTIVE') {
        activeCount += 1;
      } else if (isEntityDraft(c)) {
        draftCount += 1;
        if (draftPreview.length < 4) draftPreview.push(c);
      } else {
        pausedCount += 1;
      }
    }
    return { activeCount, draftCount, pausedCount, draftPreview };
  }, [campaigns]);

  return (
    <div className="space-y-6">
      {kpis.hasMixedCurrencies && (
        <div className="px-4 py-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 text-xs text-blue-900 dark:text-blue-200">
          Beberapa Ad Account menggunakan mata uang berbeda ({kpis.availableCurrencies.join(', ')}). Dashboard mengisolasi tampilan per mata uang (<strong>{kpis.currency}</strong>) agar angka tidak terjumlahkan silang tanpa konversi.
        </div>
      )}
      {resultWarnings.length > 0 && (
        <div className="px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
          <strong>Results harian belum lengkap.</strong>{' '}
          {resultWarnings.map((warning) => `${warning.name}: ${warning.message}`).join(' · ')}
        </div>
      )}

      {/* 6 Core KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {metricCards.map((card) => (
          <div
            key={card.label}
            className="luxury-card p-5 rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {card.label}
              </div>
              <span className="h-px w-6 bg-blue-600/70 dark:bg-blue-400/70" aria-hidden="true" />
            </div>
            <div className="mt-2.5 font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {card.value}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Performa per Ad Account
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Semua akun ditampilkan terpisah sesuai rentang tanggal, dengan mata uang masing-masing.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2.5 px-4">Ad Account</th>
                <th className="py-2.5 px-4 text-right">Campaign</th>
                <th className="py-2.5 px-4 text-right">Spend</th>
                <th className="py-2.5 px-4 text-right">Budget Aktif</th>
                <th className="py-2.5 px-4 text-right">Impressions</th>
                <th className="py-2.5 px-4 text-right">Reach</th>
                <th className="py-2.5 px-4 text-right">Link Clicks</th>
                <th className="py-2.5 px-4 text-right">CTR</th>
                <th className="py-2.5 px-4 text-right">Results</th>
                <th className="py-2.5 px-4 text-right">Cost / Result</th>
                <th className="py-2.5 px-4 text-right">ROAS</th>
                <th className="py-2.5 px-4">Evaluasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {accountPerformance.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Belum ada Ad Account yang terhubung.
                  </td>
                </tr>
              ) : (
                accountPerformance.map(({ account, campaigns: accountCampaigns, kpis: accountKpis, error, efficiency }) => (
                  <tr key={account.accountId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{account.name}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {account.accountId}
                        {error && <span className="ml-2 text-red-600 dark:text-red-400">Sinkronisasi gagal</span>}
                      </div>
                    </td>
                    {error ? (
                      <td colSpan={11} className="py-3 px-4 text-right text-red-600 dark:text-red-400">
                        {error.error}
                      </td>
                    ) : (
                      <>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{accountCampaigns.length}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(accountKpis.totalSpend, accountKpis.currency)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(accountKpis.totalBudget, accountKpis.currency)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNumber(accountKpis.totalImpressions)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNumber(accountKpis.totalReach)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNumber(accountKpis.totalLinkClicks)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatPercent(accountKpis.ctr)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNumber(accountKpis.totalResults)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(accountKpis.costPerResult, accountKpis.currency)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{accountKpis.metaRoas > 0 ? `${accountKpis.metaRoas.toFixed(2)}x` : '-'}</td>
                        <td className="py-3 px-4 min-w-[220px]">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              efficiency.tone === 'emerald'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : efficiency.tone === 'rose'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {efficiency.label}
                          </span>
                          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                            {efficiency.message}
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Spend Harian vs Anggaran Aktif
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Data harian terbaru dalam rentang tanggal terpilih dibandingkan dengan anggaran harian aktif.
              </p>
            </div>
            <span className="text-[10px] text-slate-400 dark:text-slate-500">
              Indikator pemantauan · tidak mengubah iklan
            </span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2.5 px-4">Ad Account</th>
                <th className="py-2.5 px-4">Tanggal Data</th>
                <th className="py-2.5 px-4 text-right">Anggaran Harian Aktif</th>
                <th className="py-2.5 px-4 text-right">Spend Harian</th>
                <th className="py-2.5 px-4">Anggaran Terpakai</th>
                <th className="py-2.5 px-4">Indikasi Pacing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {budgetPacing.map((row) => (
                <tr key={row.account.accountId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">{row.account.name}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {row.account.accountId}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] tabular-nums">
                    {row.latestDate
                      ? row.latestDate.split('-').reverse().join('/')
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {row.dailyBudget > 0 ? formatCurrency(row.dailyBudget, row.currency) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {row.latestSpend !== null ? formatCurrency(row.latestSpend, row.currency) : 'Belum tersedia'}
                  </td>
                  <td className="py-3 px-4 min-w-[180px]">
                    {row.usagePercent !== null ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-mono tabular-nums text-[11px]">
                          <span>{formatPercent(row.usagePercent)}</span>
                          <span className="text-slate-400">dari budget harian</span>
                        </div>
                        <div
                          className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                          role="progressbar"
                          aria-label={`Anggaran terpakai ${row.account.name}`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.min(100, Math.max(0, row.usagePercent))}
                        >
                          <div
                            className={`h-full rounded-full ${
                              row.usagePercent >= 100
                                ? 'bg-rose-500'
                                : row.usagePercent >= 80
                                  ? 'bg-amber-500'
                                  : 'bg-blue-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, row.usagePercent))}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">Belum dapat dihitung</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${
                        row.paceTone === 'emerald'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : row.paceTone === 'amber'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            : row.paceTone === 'rose'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {row.paceLabel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          Perbandingan ini memakai tanggal data terbaru yang tersedia; data Meta dapat tertunda. Anggaran lifetime tidak dihitung sebagai anggaran harian.
        </div>
      </section>

      {/* Campaign Status Inventory Strip (including Draft / Unpublished Meta Campaigns) */}
      <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D] flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Total Campaign: </span>
            <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
              {campaigns.length}
            </strong>
          </div>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
          <button
            type="button"
            onClick={() => onNavigate('campaigns', 'ACTIVE')}
            className="hover:underline cursor-pointer text-left"
          >
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold font-mono tabular-nums">
              {campaignInventory.activeCount} Aktif
            </span>
          </button>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onNavigate('campaigns', 'DRAFT')}
            className="hover:underline cursor-pointer text-left"
          >
            <span className="text-[#9A7422] dark:text-[#E5C16C] font-semibold font-mono tabular-nums">
              {campaignInventory.draftCount} Draft / Belum Publish
            </span>
          </button>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onNavigate('campaigns', 'PAUSED')}
            className="hover:underline cursor-pointer text-left"
          >
            <span className="text-amber-700 dark:text-amber-400 font-semibold font-mono tabular-nums">
              {campaignInventory.pausedCount} Dijeda
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            onNavigate('campaigns', campaignInventory.draftCount > 0 ? 'DRAFT' : 'ALL')
          }
          className="text-xs font-semibold text-[#2563EB] dark:text-[#E5C16C] hover:underline whitespace-nowrap cursor-pointer"
        >
          {campaignInventory.draftCount > 0
            ? `Tinjau ${campaignInventory.draftCount} Draft Belum Publish →`
            : 'Kelola Semua Campaign →'}
        </button>
      </div>

      {/* Main Chart + Top Campaigns Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 p-5 rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Traffic &amp; Performa Iklan
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tren harian dari Meta Insights · Nilai dalam {kpis.currency}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setChartMetric('spend_revenue')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMetric === 'spend_revenue'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Spend &amp; Value
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('ctr_clicks')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMetric === 'ctr_clicks'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Clicks &amp; CTR
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="rounded-lg border border-blue-100 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/25 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                Total spend periode
              </p>
              <p className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {formatCurrency(spendTrend.totalSpend, kpis.currency)}
              </p>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                {formatSpendDate(scopedSeries[0]?.date ?? null)} –{' '}
                {formatSpendDate(scopedSeries[scopedSeries.length - 1]?.date ?? null)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Rata-rata spend / hari
              </p>
              <p className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {formatCurrency(spendTrend.averageDailySpend, kpis.currency)}
              </p>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                Dari {scopedSeries.length} hari dengan data
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Spend terbaru
              </p>
              <p className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {formatCurrency(spendTrend.latestSpend, kpis.currency)}
              </p>
              <p
                className={`mt-1 text-[10px] font-medium ${
                  spendTrend.changeAmount === null || spendTrend.changeAmount === 0
                    ? 'text-slate-500 dark:text-slate-400'
                    : spendTrend.changeAmount > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {spendChangeLabel}
              </p>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                Data {formatSpendDate(spendTrend.latestDate)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Puncak pengeluaran
              </p>
              <p className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {formatCurrency(spendTrend.peakSpend, kpis.currency)}
              </p>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                {formatSpendDate(spendTrend.peakDate)}
              </p>
            </div>
          </div>

          <SpendPerformanceChart
            data={scopedSeries}
            currency={kpis.currency}
            metricMode={chartMetric}
          />
        </div>

        <div className="p-5 rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D] flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Perbandingan Campaign
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('campaigns', 'ALL')}
                className="text-xs font-semibold text-[#2563EB] dark:text-[#E5C16C] hover:underline whitespace-nowrap"
              >
                Lihat Semua
              </button>
            </div>

            <ComparisonBarChart
              items={campaigns
                .filter((c) => c.currency === kpis.currency)
                .sort((a, b) => b.spend - a.spend)
                .slice(0, 5)
                .map((c) => ({
                  label: c.name,
                  sublabel: `${getMetaStatusDisplay(c).label} · ${c.results} hasil · CTR ${formatPercent(c.ctr)}`,
                  primary: c.spend,
                  secondary: c.revenue > 0 ? c.revenue : undefined,
                }))}
              primaryLabel="Spend"
              secondaryLabel="Revenue"
              formatValue={(v) => formatCurrency(v, kpis.currency)}
            />
          </div>

          <button
            type="button"
            onClick={() => onNavigate('ai-analyst')}
            className="w-full py-2.5 px-4 rounded-lg bg-[#0A1628] hover:bg-[#132644] dark:bg-[#2563EB] dark:hover:bg-blue-700 text-white text-xs font-semibold transition-colors border border-[#C8A24B]/30 dark:border-transparent cursor-pointer"
          >
            Buka AI Ads Analyst (Bahasa Indonesia)
          </button>
        </div>
      </div>

      {/* Daily Performance Summary Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Ringkasan Performa Harian
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              7 hari terakhir berdasarkan data Meta Insights
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2.5 px-4">Ad Account</th>
                <th className="py-2.5 px-4">Tanggal</th>
                <th className="py-2.5 px-4 text-right">Spend</th>
                <th className="py-2.5 px-4 text-right">Impressions</th>
                <th className="py-2.5 px-4 text-right">Link Clicks</th>
                <th className="py-2.5 px-4 text-right">CTR</th>
                <th className="py-2.5 px-4 text-right">CPC</th>
                <th className="py-2.5 px-4 text-right">Results</th>
                <th className="py-2.5 px-4 text-right">ROAS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {recentAccountDays.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Data harian belum tersedia untuk periode ini.
                  </td>
                </tr>
              ) : (
                recentAccountDays.map((row) => (
                  <tr
                    key={`${row.accountId}-${row.date}-${row.currency}`}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                      {row.accountName}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-white tabular-nums">
                      {row.date}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {formatCurrency(row.spend, row.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatNumber(row.impressions)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatNumber(row.linkClicks)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatPercent(row.ctr)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatCurrency(row.cpc, row.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatNumber(row.results)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {row.roas > 0 ? `${row.roas.toFixed(2)}x` : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface CampaignsViewProps {
  campaigns: CampaignRow[];
  onManageObject: (mutation: MetaObjectMutation) => Promise<void>;
  initialFilter?: 'ALL' | 'ACTIVE' | 'DRAFT' | 'PAUSED';
}

export const CampaignsView: React.FC<CampaignsViewProps> = ({
  campaigns,
  onManageObject,
  initialFilter = 'ALL',
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DRAFT' | 'PAUSED'>(
    initialFilter
  );
  const [sortField, setSortField] = useState<'spend' | 'ctr' | 'results' | 'costPerResult'>('spend');
  const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let active = 0;
    let draft = 0;
    let paused = 0;
    for (const c of campaigns) {
      if (c.effectiveStatus.toUpperCase() === 'ACTIVE') active += 1;
      else if (isEntityDraft(c)) draft += 1;
      else paused += 1;
    }
    return { all: campaigns.length, active, draft, paused };
  }, [campaigns]);

  const filtered = useMemo(() => {
    return campaigns
      .filter((c) => {
        const matchSearch =
          !search.trim() ||
          c.name.toLowerCase().includes(search.toLowerCase()) ||
          c.id.toLowerCase().includes(search.toLowerCase()) ||
          c.objective.toLowerCase().includes(search.toLowerCase()) ||
          c.accountName.toLowerCase().includes(search.toLowerCase());
        const eff = c.effectiveStatus.toUpperCase();
        const draft = isEntityDraft(c);
        const matchStatus =
          statusFilter === 'ALL'
            ? true
            : statusFilter === 'ACTIVE'
            ? eff === 'ACTIVE'
            : statusFilter === 'DRAFT'
            ? draft
            : eff !== 'ACTIVE' && !draft;
        return matchSearch && matchStatus;
      })
      .sort((a, b) => b[sortField] - a[sortField]);
  }, [campaigns, search, statusFilter, sortField]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama/ID campaign, akun, atau objective..."
              className="pl-9 pr-3 py-2 w-72 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D192D] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                ['ALL', `Semua (${counts.all})`],
                ['ACTIVE', `Aktif (${counts.active})`],
                ['DRAFT', `Draft / Belum Publish (${counts.draft})`],
                ['PAUSED', `Dijeda (${counts.paused})`],
              ] as const
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={sortField}
            onChange={(e) =>
              setSortField(e.target.value as 'spend' | 'ctr' | 'results' | 'costPerResult')
            }
            className="border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-[#0D192D] text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="spend">Urutkan: Spend Tertinggi</option>
            <option value="results">Urutkan: Results Terbanyak</option>
            <option value="ctr">Urutkan: CTR Tertinggi</option>
            <option value="costPerResult">Urutkan: Cost/Result Tertinggi</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        <span>
          Menampilkan <strong className="text-slate-900 dark:text-white">{filtered.length}</strong> dari{' '}
          <strong className="text-slate-900 dark:text-white">{campaigns.length}</strong> campaign
        </span>
        <span className="text-slate-500 dark:text-slate-400">
          Pilih “Detail” untuk melihat metrik, anggaran, dan ID lengkap.
        </span>
      </div>
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-3 px-4">Nama Campaign</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Objective</th>
                <th className="py-3 px-4 text-right">Budget</th>
                <th className="py-3 px-4 text-right">Spend</th>
                <th className="py-3 px-4 text-right">CTR</th>
                <th className="py-3 px-4 text-right">Results</th>
                <th className="py-3 px-4 text-right">Cost / Result</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    {campaigns.length === 0
                      ? 'Campaign belum tersedia. Sinkronkan akun Meta untuk memuat campaign terbaru.'
                      : 'Tidak ada campaign yang sesuai dengan pencarian atau filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((cmp) => {
                  const statusInfo = getMetaStatusDisplay(cmp);
                  const isExpanded = expandedCampaignId === cmp.id;
                  const budget = cmp.dailyBudget > 0 ? cmp.dailyBudget : cmp.lifetimeBudget;
                  const budgetKind = cmp.dailyBudget > 0 ? 'Harian' : 'Lifetime';
                  const statusClass =
                    statusInfo.tone === 'emerald'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : statusInfo.tone === 'gold'
                      ? 'text-[#9A7422] dark:text-[#E5C16C]'
                      : statusInfo.tone === 'rose'
                      ? 'text-rose-600 dark:text-rose-400'
                      : statusInfo.tone === 'amber'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400';

                  return (
                    <React.Fragment key={cmp.id}>
                      <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 max-w-[280px]">
                          <div className="font-semibold text-slate-900 dark:text-white truncate" title={cmp.name}>
                            {cmp.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono tabular-nums">
                            {cmp.accountName} · {cmp.currency}
                            {cmp.createdTime ? ` · ${cmp.createdTime.slice(0, 10)}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`font-semibold ${statusClass}`}>{statusInfo.label}</span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                          {cmp.objective.replace('OUTCOME_', '')}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          <div>{budget > 0 ? formatCurrency(budget, cmp.currency) : '-'}</div>
                          <div className="text-[10px] text-slate-400">{budget > 0 ? budgetKind : ''}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(cmp.spend, cmp.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatPercent(cmp.ctr)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {formatNumber(cmp.results)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {cmp.results > 0 ? formatCurrency(cmp.costPerResult, cmp.currency) : '-'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={`${isExpanded ? 'Sembunyikan' : 'Lihat'} detail ${cmp.name}`}
                              onClick={() => setExpandedCampaignId(isExpanded ? null : cmp.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {isExpanded ? 'Tutup' : 'Detail'}
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                            <MetaObjectActions
                              entityType="campaign"
                              entity={cmp}
                              onManageObject={onManageObject}
                            />
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/40">
                          <td colSpan={9} className="px-4 py-4">
                            <div className="mb-3">
                              <h3 className="text-xs font-bold text-slate-900 dark:text-white">{cmp.name}</h3>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                Detail campaign · {cmp.accountName}
                              </p>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
                              <DetailField label="ID Campaign" value={<span className="font-mono break-all">{cmp.id}</span>} />
                              <DetailField label="ID Ad Account" value={<span className="font-mono break-all">{cmp.accountId}</span>} />
                              <DetailField label="Objective" value={cmp.objective.replace('OUTCOME_', '')} />
                              <DetailField label="Dibuat" value={cmp.createdTime || '-'} />
                              <DetailField label="Status Meta" value={`${cmp.status} · ${cmp.effectiveStatus}`} />
                              <DetailField label="Status Konfigurasi" value={cmp.configuredStatus || '-'} />
                              <DetailField label="Budget Harian" value={cmp.dailyBudget > 0 ? formatCurrency(cmp.dailyBudget, cmp.currency) : '-'} />
                              <DetailField label="Budget Lifetime" value={cmp.lifetimeBudget > 0 ? formatCurrency(cmp.lifetimeBudget, cmp.currency) : '-'} />
                              <DetailField label="Spend" value={formatCurrency(cmp.spend, cmp.currency)} />
                              <DetailField label="Reach" value={formatNumber(cmp.reach)} />
                              <DetailField label="Impressions" value={formatNumber(cmp.impressions)} />
                              <DetailField label="Frequency" value={`${cmp.frequency.toFixed(2)}x`} />
                              <DetailField label="Total Clicks" value={formatNumber(cmp.clicks)} />
                              <DetailField label="Link Clicks" value={formatNumber(cmp.linkClicks)} />
                              <DetailField label="CTR" value={formatPercent(cmp.ctr)} />
                              <DetailField label="CPC" value={formatCurrency(cmp.cpc, cmp.currency)} />
                              <DetailField label="CPM" value={formatCurrency(cmp.cpm, cmp.currency)} />
                              <DetailField label="Results" value={formatNumber(cmp.results)} />
                              <DetailField label="Cost / Result" value={cmp.results > 0 ? formatCurrency(cmp.costPerResult, cmp.currency) : '-'} />
                              <DetailField label="Pendapatan Meta" value={formatCurrency(cmp.revenue, cmp.currency)} />
                              <DetailField label="ROAS" value={`${cmp.roas.toFixed(2)}x`} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};

export const AdSetsView: React.FC<{
  adsets: AdSetRow[];
  onManageObject: (mutation: MetaObjectMutation) => Promise<void>;
}> = ({ adsets, onManageObject }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DRAFT' | 'PAUSED'>('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return adsets.filter((a) => {
      const matchSearch =
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.campaignName.toLowerCase().includes(q) ||
        a.targetingLocation.toLowerCase().includes(q) ||
        a.placement.toLowerCase().includes(q);
      const eff = a.effectiveStatus.toUpperCase();
      const draft = isEntityDraft(a);
      const matchStatus =
        statusFilter === 'ALL'
          ? true
          : statusFilter === 'ACTIVE'
          ? eff === 'ACTIVE'
          : statusFilter === 'DRAFT'
          ? draft
          : eff !== 'ACTIVE' && !draft;
      return matchSearch && matchStatus;
    });
  }, [adsets, search, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Ad Set, lokasi, atau placement..."
              className="pl-9 pr-3 py-2 w-80 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D192D] text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                ['ALL', 'Semua'],
                ['ACTIVE', 'Aktif'],
                ['DRAFT', 'Draft / Belum Publish'],
                ['PAUSED', 'Dijeda'],
              ] as const
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Total {filtered.length} Ad Set
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-3 px-4">Ad Set &amp; Campaign</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Lokasi &amp; Usia</th>
                <th className="py-3 px-4">Placement</th>
                <th className="py-3 px-4 text-right">Budget</th>
                <th className="py-3 px-4 text-right">Spend</th>
                <th className="py-3 px-4 text-right">Reach / Imp.</th>
                <th className="py-3 px-4 text-right">CTR</th>
                <th className="py-3 px-4 text-right">CPC</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    Data Ad Set belum tersedia.
                  </td>
                </tr>
              ) : (
                filtered.map((as) => {
                  const statusInfo = getMetaStatusDisplay(as);
                  const statusClass =
                    statusInfo.tone === 'emerald'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : statusInfo.tone === 'gold'
                      ? 'text-[#9A7422] dark:text-[#E5C16C]'
                      : statusInfo.tone === 'rose'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400';
                  return (
                    <tr
                      key={as.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 max-w-[260px]">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {as.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {as.campaignName} · {summarizeAdSetEfficiency(as)}
                        </div>
                      </td>
                      <td className={`py-3 px-4 whitespace-nowrap font-semibold ${statusClass}`}>
                        {statusInfo.label}
                      </td>
                      <td className="py-3 px-4 max-w-[200px]">
                        <div className="text-slate-800 dark:text-slate-200 truncate">
                          {as.targetingLocation}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Usia: {as.targetingAge}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                        {as.placement}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {as.dailyBudget > 0
                          ? formatCurrency(as.dailyBudget, as.currency)
                          : as.lifetimeBudget > 0
                          ? formatCurrency(as.lifetimeBudget, as.currency)
                          : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(as.spend, as.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <div>{formatCompactNumber(as.reach)}</div>
                        <div className="text-[10px] text-slate-400">
                          {formatCompactNumber(as.impressions)} imp
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatPercent(as.ctr)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatCurrency(as.cpc, as.currency)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <MetaObjectActions
                          entityType="adset"
                          entity={as}
                          onManageObject={onManageObject}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface AdsCreativeViewProps {
  ads: AdCreativeRow[];
  minCtrThreshold: number;
  maxCprThreshold: number;
  thresholdCurrency: string;
  onManageObject: (mutation: MetaObjectMutation) => Promise<void>;
}

export const AdsCreativeView: React.FC<AdsCreativeViewProps> = ({
  ads,
  minCtrThreshold,
  maxCprThreshold,
  thresholdCurrency,
  onManageObject,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'ACTIVE' | 'DRAFT' | 'PAUSED' | 'ISSUES' | 'INEFFICIENT'
  >('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ads.filter((ad) => {
      const matchSearch =
        !q ||
        ad.name.toLowerCase().includes(q) ||
        ad.id.toLowerCase().includes(q) ||
        ad.accountName.toLowerCase().includes(q) ||
        ad.adSetName.toLowerCase().includes(q) ||
        ad.headline.toLowerCase().includes(q) ||
        ad.campaignName.toLowerCase().includes(q);
      const eff = ad.effectiveStatus.toUpperCase();
      const draft = isEntityDraft(ad);
      const metaIssue = getMetaStatusDisplay(ad).tone === 'rose';
      const performance = summarizeCreativePerformance(
        ad,
        minCtrThreshold,
        maxCprThreshold,
        thresholdCurrency
      );
      const matchStatus =
        statusFilter === 'ALL'
          ? true
          : statusFilter === 'ACTIVE'
          ? eff === 'ACTIVE'
          : statusFilter === 'DRAFT'
          ? draft
          : statusFilter === 'ISSUES'
          ? metaIssue
          : statusFilter === 'INEFFICIENT'
          ? performance.grade === 'Tidak Efisien'
          : eff !== 'ACTIVE' && !draft;
      return matchSearch && matchStatus;
    });
  }, [ads, search, statusFilter, minCtrThreshold, maxCprThreshold, thresholdCurrency]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari materi iklan atau headline..."
              className="pl-9 pr-3 py-2 w-80 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D192D] text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                ['ALL', 'Semua'],
                ['ACTIVE', 'Aktif'],
                ['DRAFT', 'Draft / Belum Publish'],
                ['PAUSED', 'Dijeda'],
                ['ISSUES', 'Bermasalah'],
                ['INEFFICIENT', 'Tidak Efisien'],
              ] as const
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Menampilkan {filtered.length} dari {ads.length} Materi Iklan
        </div>
      </div>

      <div className="px-4 py-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 text-[11px] text-blue-900 dark:text-blue-200">
        <strong>Arti penanda:</strong> Status Meta merah menandakan ditolak, masalah delivery, atau pembayaran. “Tidak Efisien” memakai ambang CTR/biaya di Settings setelah minimal 1.000 impresi. Biaya/hasil hanya dibandingkan jika mata uang iklan sama dengan mata uang ambang.
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 text-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D192D] text-sm text-slate-500 dark:text-slate-400">
          {ads.length === 0
            ? 'Materi iklan belum tersedia. Sinkronkan akun Meta untuk memuat iklan terbaru.'
            : 'Tidak ada materi iklan yang sesuai dengan pencarian atau filter.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((ad) => {
            const evalResult = summarizeCreativePerformance(
              ad,
              minCtrThreshold,
              maxCprThreshold,
              thresholdCurrency
            );
            const statusInfo = getMetaStatusDisplay(ad);
            const gradeColor =
              evalResult.grade === 'Efisien'
                ? 'text-emerald-600 dark:text-emerald-400'
                : evalResult.grade === 'Tidak Efisien'
                ? 'text-rose-600 dark:text-rose-400'
                : evalResult.grade === 'Perlu Evaluasi'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-400';
            const statusColor =
              statusInfo.tone === 'rose'
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                : statusInfo.tone === 'amber'
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                  : statusInfo.tone === 'emerald'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : statusInfo.tone === 'gold'
                      ? 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

            return (
              <div
                key={ad.id}
                className="luxury-card p-5 rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D192D] flex flex-col sm:flex-row gap-4"
              >
                {/* Creative Visual Preview */}
                <div className="w-full sm:w-36 h-36 shrink-0 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-[#0A1628] via-[#13294B] to-[#1E3A8A] flex flex-col items-center justify-center text-white p-3 text-center">
                  {ad.previewUrl ? (
                    <img
                      src={ad.previewUrl}
                      alt={ad.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover rounded"
                    />
                  ) : (
                    <>
                      {ad.creativeType === 'VIDEO' ? (
                        <Film className="w-7 h-7 text-blue-300 mb-2" />
                      ) : ad.creativeType === 'CAROUSEL' ? (
                        <Layers className="w-7 h-7 text-blue-300 mb-2" />
                      ) : (
                        <ImageIcon className="w-7 h-7 text-blue-300 mb-2" />
                      )}
                      <span className="text-[10px] font-mono tracking-wide text-blue-200">
                        {ad.creativeType} PREVIEW
                      </span>
                      <span className="text-[10px] text-slate-300 mt-1 line-clamp-2">
                        {ad.callToAction}
                      </span>
                    </>
                  )}
                </div>

                {/* Creative Metrics & Analysis */}
                <div className="flex-1 min-w-0 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={`${ad.accountName} · ${ad.campaignName} · ${ad.adSetName}`}>
                      {ad.accountName} · {ad.campaignName} · {ad.adSetName}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusColor}`}>
                        Status: {statusInfo.label}
                      </span>
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 ${gradeColor}`}>
                        {evalResult.grade}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate" title={ad.name}>
                      {ad.name}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                      {ad.headline || ad.bodyText || 'Tidak ada teks headline.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <DetailField label="Reach" value={formatCompactNumber(ad.reach)} />
                    <DetailField label="Impressions" value={formatCompactNumber(ad.impressions)} />
                    <DetailField label="Total Clicks" value={formatNumber(ad.clicks)} />
                    <DetailField label="Link Clicks" value={formatNumber(ad.linkClicks)} />
                    <DetailField label="CTR" value={formatPercent(ad.ctr)} />
                    <DetailField label="CPC" value={formatCurrency(ad.cpc, ad.currency)} />
                    <DetailField label="CPM" value={formatCurrency(ad.cpm, ad.currency)} />
                    <DetailField label="Results" value={formatNumber(ad.results)} />
                    <DetailField label="Cost / Result" value={ad.results > 0 ? formatCurrency(ad.costPerResult, ad.currency) : '-'} />
                    <DetailField label="Spend" value={formatCurrency(ad.spend, ad.currency)} />
                    <DetailField label="Pendapatan Meta" value={formatCurrency(ad.revenue, ad.currency)} />
                    <DetailField label="ROAS" value={`${ad.roas.toFixed(2)}x`} />
                  </div>

                  <details className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 px-3 py-2">
                    <summary className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Identitas &amp; konten lengkap
                    </summary>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
                      <DetailField label="ID Iklan" value={<span className="font-mono break-all">{ad.id}</span>} />
                      <DetailField label="ID Campaign" value={<span className="font-mono break-all">{ad.campaignId}</span>} />
                      <DetailField label="ID Ad Set" value={<span className="font-mono break-all">{ad.adSetId}</span>} />
                      <DetailField label="ID Ad Account" value={<span className="font-mono break-all">{ad.accountId}</span>} />
                      <DetailField label="Status Meta" value={`${ad.status} · ${ad.effectiveStatus}`} />
                      <DetailField label="Status Konfigurasi" value={ad.configuredStatus || '-'} />
                      <DetailField label="Jenis Materi" value={ad.creativeType} />
                      <DetailField label="Dibuat" value={ad.createdTime || '-'} />
                      <DetailField label="Headline" value={ad.headline || '-'} />
                      <DetailField label="Call to Action" value={ad.callToAction || '-'} />
                      <div className="col-span-2 sm:col-span-3">
                        <DetailField
                          label="Teks Iklan"
                          value={<span className="whitespace-pre-wrap">{ad.bodyText || '-'}</span>}
                        />
                      </div>
                    </div>
                  </details>

                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Analisis: {evalResult.note}
                  </div>
                  <div className="flex justify-end border-t border-slate-100 dark:border-slate-800 pt-3">
                    <MetaObjectActions
                      entityType="ad"
                      entity={ad}
                      onManageObject={onManageObject}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface AnalyticsViewProps {
  dailySeries: DailySeriesPoint[];
  campaigns: CampaignRow[];
  adsets: AdSetRow[];
  ads: AdCreativeRow[];
  currency: string;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  dailySeries,
  campaigns,
  adsets,
  ads,
  currency,
}) => {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [compareEntity, setCompareEntity] = useState<'campaigns' | 'adsets' | 'ads'>('campaigns');

  const groupedSeries = useMemo(
    () => groupSeriesByPeriod(dailySeries, period, currency),
    [dailySeries, period, currency]
  );

  const comparisonItems = useMemo(() => {
    if (compareEntity === 'campaigns') {
      return campaigns
        .filter((c) => c.currency === currency)
        .sort((a, b) => b.spend - a.spend)
        .map((c) => ({
          label: c.name,
          sublabel: `CTR ${formatPercent(c.ctr)} · ${c.results} hasil`,
          primary: c.spend,
          secondary: c.revenue,
        }));
    }
    if (compareEntity === 'adsets') {
      return adsets
        .filter((a) => a.currency === currency)
        .sort((a, b) => b.spend - a.spend)
        .map((a) => ({
          label: a.name,
          sublabel: `${a.targetingLocation} · CTR ${formatPercent(a.ctr)}`,
          primary: a.spend,
        }));
    }
    return ads
      .filter((ad) => ad.currency === currency)
      .sort((a, b) => b.spend - a.spend)
      .map((ad) => ({
        label: ad.name,
        sublabel: `${ad.creativeType} · CTR ${formatPercent(ad.ctr)}`,
        primary: ad.spend,
        secondary: ad.revenue,
      }));
  }, [compareEntity, campaigns, adsets, ads, currency]);

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const wsSeries = XLSX.utils.json_to_sheet(
      groupedSeries.map((pt) => ({
        Periode: pt.date,
        MataUang: pt.currency,
        Spend: pt.spend,
        Impressions: pt.impressions,
        LinkClicks: pt.linkClicks,
        CTR_Persen: Number(pt.ctr.toFixed(2)),
        CPC: Math.round(pt.cpc),
        CPM: Math.round(pt.cpm),
        Results: pt.results,
        Revenue_Meta: pt.revenue,
        ROAS: Number(pt.roas.toFixed(2)),
      }))
    );
    XLSX.utils.book_append_sheet(wb, wsSeries, `Tren_${period}`);
    XLSX.writeFile(wb, `MetaAds_Analytics_${period}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Trend Chart Card */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Analisis Tren ({period === 'daily' ? 'Harian' : period === 'weekly' ? 'Mingguan' : 'Bulanan'})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pergerakan biaya iklan &amp; nilai konversi per periode
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  ['daily', 'Harian'],
                  ['weekly', 'Mingguan'],
                  ['monthly', 'Bulanan'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPeriod(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    period === key
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
          </div>
        </div>

        <SpendPerformanceChart
          data={groupedSeries}
          currency={currency}
          metricMode="spend_revenue"
        />
      </div>

      {/* Entity Comparison */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Perbandingan Performa Entitas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Bandingkan alokasi belanja antar Campaign, Ad Set, atau Materi Iklan
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(
              [
                ['campaigns', 'Antar Campaign'],
                ['adsets', 'Antar Ad Set'],
                ['ads', 'Antar Iklan'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCompareEntity(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  compareEntity === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <ComparisonBarChart
          items={comparisonItems}
          primaryLabel="Ad Spend"
          secondaryLabel={compareEntity !== 'adsets' ? 'Revenue Meta' : undefined}
          formatValue={(v) => formatCurrency(v, currency)}
        />
      </div>
    </div>
  );
};
