import React from 'react';
import { RefreshCw, Calendar, Building2, Plus } from 'lucide-react';
import { AppTab, DatePreset, MetaAccountPublic } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: AppTab;
  selectedAccountId: string;
  onSelectAccountId: (id: string) => void;
  accounts: MetaAccountPublic[];
  datePreset: DatePreset;
  onSelectDatePreset: (preset: DatePreset) => void;
  customSince: string;
  customUntil: string;
  onChangeCustomRange: (since: string, until: string) => void;
  onSync: () => void;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  selectedCurrency: string;
  availableCurrencies: string[];
  onSelectCurrency: (c: string) => void;
  onOpenAddAccounts: () => void;
  autoSyncMinutes?: number;
}

const TAB_TITLES: Record<AppTab, { title: string; section: string }> = {
  dashboard: { section: 'Overview', title: 'Dashboard Performa Meta Ads' },
  campaigns: { section: 'Monitoring', title: 'Campaign & Draft Monitoring' },
  adsets: { section: 'Monitoring', title: 'Ad Set Monitoring' },
  ads: { section: 'Monitoring', title: 'Ads Creative Monitoring' },
  analytics: { section: 'Analisis', title: 'Analytics & Tren Performa' },
  'ai-analyst': { section: 'Kecerdasan Buatan', title: 'AI Ads Analyst (Indonesia)' },
  bookings: { section: 'Keuangan', title: 'Booking & Revenue' },
  reports: { section: 'Ekspor', title: 'Reports PDF & Excel' },
  notifications: { section: 'Peringatan', title: 'Notifications Center' },
  settings: { section: 'Konfigurasi', title: 'Settings & Meta Connection' },
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  selectedAccountId,
  onSelectAccountId,
  accounts,
  datePreset,
  onSelectDatePreset,
  customSince,
  customUntil,
  onChangeCustomRange,
  onSync,
  isSyncing,
  lastSyncedAt,
  selectedCurrency,
  availableCurrencies,
  onSelectCurrency,
  onOpenAddAccounts,
  autoSyncMinutes = 15,
}) => {
  const meta = TAB_TITLES[activeTab];

  return (
    <header className="no-print sticky top-0 z-20 border-b border-slate-200/80 dark:border-slate-800/90 bg-white/95 dark:bg-[#081222]/95 backdrop-blur px-5 lg:px-7 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
      {/* Left: Breadcrumb & Live API label */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{meta.section}</span>
          <span aria-hidden="true">/</span>
          <span className="text-blue-700 dark:text-blue-300 font-semibold">
            Meta Graph API v21.0
          </span>
          {lastSyncedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Sinkron {lastSyncedAt}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {autoSyncMinutes > 0 ? `Auto-Sync ${autoSyncMinutes}m` : 'Sync Manual'}
          </span>
        </div>
        <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
          {meta.title}
        </h1>
      </div>

      {/* Right: Account selector, Add account, Date filter, Currency & Sync CTA */}
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        <div className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900">
          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select
            value={activeTab === 'dashboard' ? 'ALL' : selectedAccountId}
            onChange={(e) => onSelectAccountId(e.target.value)}
            aria-label={
              activeTab === 'dashboard'
                ? 'Dashboard menampilkan semua Ad Account'
                : 'Pilih Ad Account'
            }
            disabled={activeTab === 'dashboard'}
            className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none max-w-[180px] disabled:cursor-default"
          >
            <option value="ALL">Semua Ad Account ({accounts.length})</option>
            {accounts.map((acc) => (
              <option key={acc.accountId} value={acc.accountId}>
                {acc.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenAddAccounts}
          title="Tambah Akun atau Token Meta Baru"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#E5C16C]" />
          <span>Akun</span>
        </button>

        {availableCurrencies.length > 1 && (
          <select
            value={selectedCurrency}
            onChange={(e) => onSelectCurrency(e.target.value)}
            aria-label="Pilih Mata Uang"
            className="border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 text-xs font-mono font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            {availableCurrencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900">
          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select
            value={datePreset}
            onChange={(e) => onSelectDatePreset(e.target.value as DatePreset)}
            aria-label="Rentang Tanggal"
            className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="today">Hari Ini</option>
            <option value="yesterday">Kemarin</option>
            <option value="last_7d">7 Hari Terakhir</option>
            <option value="last_14d">14 Hari Terakhir</option>
            <option value="last_30d">30 Hari Terakhir</option>
            <option value="this_month">Bulan Ini</option>
            <option value="custom">Rentang Kustom</option>
          </select>
        </div>

        {datePreset === 'custom' && (
          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={customSince}
              onChange={(e) => onChangeCustomRange(e.target.value, customUntil)}
              className="border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 bg-white dark:bg-slate-900 text-xs font-mono text-slate-800 dark:text-slate-200"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              value={customUntil}
              onChange={(e) => onChangeCustomRange(customSince, e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 bg-white dark:bg-slate-900 text-xs font-mono text-slate-800 dark:text-slate-200"
            />
          </div>
        )}

        <PWAInstallButton compact />

        <button
          type="button"
          onClick={onSync}
          disabled={isSyncing}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm shadow-blue-900/10"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-blue-100' : ''}`} />
          <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Meta'}</span>
        </button>
      </div>
    </header>
  );
};
