import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  AdCreativeRow,
  AdSetRow,
  AiAnalysisResponse,
  AppNotification,
  AppTab,
  AccountDailySeriesPoint,
  AuditLogEntry,
  BookingRecord,
  CampaignRow,
  DailySeriesPoint,
  DatePreset,
  LeadRecord,
  MetaAccountPublic,
  MetaBundleError,
  MetaBundleWarning,
  MetaObjectMutation,
  WorkspaceSettings,
} from './types';
import { computeKpis, formatCurrency, formatPercent } from './utils/metrics';
import { OfficialLogo } from './components/OfficialLogo';
import { OfflineIndicator } from './components/PWAInstallButton';
import { TokenLoginGate } from './components/TokenLoginGate';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import {
  AdSetsView,
  AdsCreativeView,
  AnalyticsView,
  CampaignsView,
  DashboardView,
} from './components/DashboardViews';
import { AiAnalystView } from './components/AiAnalystView';
import { BookingRevenueView } from './components/CrmViews';
import {
  NotificationsView,
  ReportsView,
  SettingsView,
} from './components/OperationsViews';

const DEFAULT_SETTINGS: WorkspaceSettings = {
  userName: 'Administrator BOAI',
  userRole: 'Admin',
  businessName: 'BOAI TCM Health Enterprise',
  defaultCurrency: 'IDR',
  timezone: 'Asia/Jakarta',
  dailySpendLimit: 2500000,
  minCtrThreshold: 1.0,
  maxCprThreshold: 120000,
  pushNotifications: true,
  theme: 'light',
  autoSyncMinutes: 15,
};

const DATE_PRESET_LABELS: Record<DatePreset, string> = {
  today: 'Hari Ini',
  yesterday: 'Kemarin',
  last_7d: '7 Hari Terakhir',
  last_14d: '14 Hari Terakhir',
  last_30d: '30 Hari Terakhir',
  this_month: 'Bulan Ini',
  custom: 'Rentang Kustom',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [datePreset, setDatePreset] = useState<DatePreset>('last_30d');
  const [customSince, setCustomSince] = useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [customUntil, setCustomUntil] = useState(new Date().toISOString().slice(0, 10));

  // Connected Meta accounts & Auth Gate state
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [accounts, setAccounts] = useState<MetaAccountPublic[]>([]);
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [metaOAuthNotice, setMetaOAuthNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('meta_oauth');
    const accountCount = Number(params.get('accounts'));
    if (result === 'connected') {
      return {
        type: 'success',
        message:
          accountCount > 0
            ? `${accountCount} Ad Account Meta berhasil dihubungkan dan disimpan.`
            : 'Akun Meta berhasil dihubungkan dan disimpan.',
      };
    }
    if (result === 'denied') {
      return { type: 'error', message: 'Login Meta dibatalkan atau izin yang diperlukan tidak diberikan.' };
    }
    if (result === 'no_accounts') {
      return {
        type: 'error',
        message:
          'Login Meta berhasil, tetapi tidak ada Ad Account yang dapat diakses. Periksa izin dan akses Business Manager Anda.',
      };
    }
    if (result === 'storage_error') {
      return {
        type: 'error',
        message:
          'Login Meta berhasil, tetapi token gagal disimpan ke brankas. Periksa izin folder data server lalu coba lagi.',
      };
    }
    if (result === 'setup') {
      return {
        type: 'error',
        message:
          'Login otomatis belum dikonfigurasi. Atur META_APP_ID, META_APP_SECRET, APP_URL, dan callback URI pada Meta Developer.',
      };
    }
    if (result === 'failed') {
      return {
        type: 'error',
        message:
          'Login Meta gagal. Periksa callback URI, status Meta App, dan izin yang diminta, lalu coba lagi.',
      };
    }
    return null;
  });

  const [selectedAccountId, setSelectedAccountId] = useState<string>('ALL');
  const [selectedCurrency, setSelectedCurrency] = useState<string>('IDR');
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncErrors, setSyncErrors] = useState<MetaBundleError[]>([]);
  const [resultWarnings, setResultWarnings] = useState<MetaBundleWarning[]>([]);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [campaignInitialFilter, setCampaignInitialFilter] = useState<
    'ALL' | 'ACTIVE' | 'DRAFT' | 'PAUSED'
  >('ALL');
  const [showQuickRefreshModal, setShowQuickRefreshModal] = useState(false);
  const [quickRefreshToken, setQuickRefreshToken] = useState('');
  const [quickRefreshBusy, setQuickRefreshBusy] = useState(false);
  const [quickRefreshErr, setQuickRefreshErr] = useState<string | null>(null);

  // Live Meta Marketing API datasets
  const [liveCampaigns, setLiveCampaigns] = useState<CampaignRow[]>([]);
  const [liveAdSets, setLiveAdSets] = useState<AdSetRow[]>([]);
  const [liveAds, setLiveAds] = useState<AdCreativeRow[]>([]);
  const [liveDailySeries, setLiveDailySeries] = useState<DailySeriesPoint[]>([]);
  const [liveAccountDailySeries, setLiveAccountDailySeries] = useState<AccountDailySeriesPoint[]>([]);

  // Persistent workspace data (Leads CRM, Bookings, Settings, AI History, Notifications)
  const [liveLeads, setLiveLeads] = useState<LeadRecord[]>([]);
  const [liveBookings, setLiveBookings] = useState<BookingRecord[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);
  const [aiAnalyses, setAiAnalyses] = useState<AiAnalysisResponse[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [systemNotificationPermission, setSystemNotificationPermission] =
    useState<NotificationPermission | 'unsupported'>(() =>
      typeof window !== 'undefined' && 'Notification' in window
        ? window.Notification.permission
        : 'unsupported'
    );
  const [systemNotificationError, setSystemNotificationError] = useState<string | null>(null);
  const hasInitializedSystemNotifications = useRef(false);
  const notifiedSystemNotificationIds = useRef(new Set<string>());

  useEffect(() => {
    if (!metaOAuthNotice) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('meta_oauth');
    url.searchParams.delete('accounts');
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`
    );
  }, [metaOAuthNotice]);

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  const persistWorkspace = useCallback(
    async (patch: {
      leads?: LeadRecord[];
      bookings?: BookingRecord[];
      settings?: WorkspaceSettings;
      aiAnalyses?: AiAnalysisResponse[];
      readNotificationIds?: string[];
    }) => {
      try {
        await fetch('/api/workspace/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify(patch),
        });
      } catch {
        // ignore offline write errors
      }
    },
    []
  );

  const loadWorkspaceAndAccounts = useCallback(async () => {
    try {
      const [wsResp, accResp, auditResp] = await Promise.all([
        fetch('/api/workspace'),
        fetch('/api/accounts'),
        fetch('/api/audit'),
      ]);
      if (wsResp.ok) {
        const ws = await wsResp.json();
        if (Array.isArray(ws.leads)) setLiveLeads(ws.leads);
        if (Array.isArray(ws.bookings)) setLiveBookings(ws.bookings);
        if (ws.settings && typeof ws.settings === 'object') {
          setSettings({ ...DEFAULT_SETTINGS, ...ws.settings });
        }
        if (Array.isArray(ws.aiAnalyses)) setAiAnalyses(ws.aiAnalyses);
        if (Array.isArray(ws.readNotificationIds)) {
          setReadNotificationIds(ws.readNotificationIds);
        }
      }
      if (accResp.ok) {
        const accJson = await accResp.json();
        const list: MetaAccountPublic[] = Array.isArray(accJson.accounts) ? accJson.accounts : [];
        setAccounts(list);
        if (
          selectedAccountId !== 'ALL' &&
          !list.some((acc) => acc.accountId === selectedAccountId)
        ) {
          setSelectedAccountId('ALL');
        }
      }
      if (auditResp.ok) {
        const auditJson = await auditResp.json();
        if (Array.isArray(auditJson.logs)) setAuditLogs(auditJson.logs);
      }
    } catch {
      // ignore initial load error
    } finally {
      setAccountsLoaded(true);
    }
  }, [selectedAccountId]);

  const syncMetaBundle = useCallback(async () => {
    if (accounts.length === 0) {
      setLiveCampaigns([]);
      setLiveAdSets([]);
      setLiveAds([]);
      setLiveDailySeries([]);
      setLiveAccountDailySeries([]);
      setSyncErrors([]);
      setResultWarnings([]);
      return;
    }
    setIsSyncing(true);
    setBannerError(null);
    setSyncErrors([]);
    setResultWarnings([]);
    try {
      const requestAccountId = activeTab === 'dashboard' ? 'ALL' : selectedAccountId;
      const params = new URLSearchParams({ account_id: requestAccountId });
      if (datePreset === 'custom') {
        params.set('since', customSince);
        params.set('until', customUntil);
      } else {
        params.set('date_preset', datePreset);
      }
      const resp = await fetch(`/api/meta/bundle?${params.toString()}`);
      const json = await resp.json();
      if (!resp.ok || json.error) {
        throw new Error(json.error || 'Gagal menyinkronkan data dari Meta Marketing API.');
      }
      setLiveCampaigns(Array.isArray(json.campaigns) ? json.campaigns : []);
      setLiveAdSets(Array.isArray(json.adsets) ? json.adsets : []);
      setLiveAds(Array.isArray(json.ads) ? json.ads : []);
      setLiveDailySeries(Array.isArray(json.dailySeries) ? json.dailySeries : []);
      setLiveAccountDailySeries(
        Array.isArray(json.accountDailySeries) ? json.accountDailySeries : []
      );
      setSyncErrors(Array.isArray(json.errors) ? json.errors : []);
      setResultWarnings(Array.isArray(json.resultWarnings) ? json.resultWarnings : []);
      setLastSyncedAt(
        new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      );
      const auditResp = await fetch('/api/audit');
      if (auditResp.ok) {
        const a = await auditResp.json();
        if (Array.isArray(a.logs)) setAuditLogs(a.logs);
      }
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Sinkronisasi Meta Marketing API gagal.'
      );
    } finally {
      setIsSyncing(false);
    }
  }, [accounts.length, selectedAccountId, activeTab, datePreset, customSince, customUntil]);

  useEffect(() => {
    loadWorkspaceAndAccounts();
  }, [loadWorkspaceAndAccounts]);

  useEffect(() => {
    if (accountsLoaded && accounts.length > 0) {
      syncMetaBundle();
    }
  }, [accountsLoaded, accounts.length, selectedAccountId, activeTab, datePreset, customSince, customUntil, syncMetaBundle]);

  // Automatic background synchronization based on settings.autoSyncMinutes
  useEffect(() => {
    if (!accountsLoaded || accounts.length === 0) return;
    const minutes = Number(settings.autoSyncMinutes) || 0;
    if (minutes <= 0) return;
    const intervalMs = Math.max(minutes, 1) * 60 * 1000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        syncMetaBundle();
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [accountsLoaded, accounts.length, settings.autoSyncMinutes, syncMetaBundle]);

  const kpis = useMemo(
    () => computeKpis(liveCampaigns, liveBookings, selectedCurrency, liveDailySeries),
    [liveCampaigns, liveBookings, selectedCurrency, liveDailySeries]
  );

  // Automatic Notifications computed from real Meta thresholds & sync errors
  const notifications = useMemo<AppNotification[]>(() => {
    const list: AppNotification[] = [];
    const readSet = new Set(readNotificationIds);
    const nowIso = new Date().toISOString();

    for (const err of syncErrors) {
      const id = `sync_err_${err.accountId}`;
      list.push({
        id,
        type: 'sync_error',
        severity: 'critical',
        title: `Sinkronisasi Gagal: ${err.name}`,
        message: err.error,
        timestamp: nowIso,
        read: readSet.has(id),
      });
    }

    const latestDay = liveDailySeries[liveDailySeries.length - 1];
    if (latestDay && settings.dailySpendLimit > 0 && latestDay.spend > settings.dailySpendLimit) {
      const id = `spend_limit_${latestDay.date}`;
      list.push({
        id,
        type: 'spend_limit',
        severity: 'critical',
        title: 'Pengeluaran Harian Melewati Batas',
        message: `Spend pada ${latestDay.date} sebesar ${formatCurrency(
          latestDay.spend,
          kpis.currency
        )} melebihi batas harian (${formatCurrency(settings.dailySpendLimit, kpis.currency)}).`,
        timestamp: nowIso,
        read: readSet.has(id),
      });
    }

    for (const cmp of liveCampaigns) {
      if (
        cmp.effectiveStatus === 'ACTIVE' &&
        cmp.impressions >= 1000 &&
        cmp.ctr < settings.minCtrThreshold
      ) {
        const id = `ctr_drop_${cmp.id}`;
        list.push({
          id,
          type: 'ctr_drop',
          severity: 'warning',
          title: `CTR Rendah: ${cmp.name}`,
          message: `CTR tercatat ${formatPercent(cmp.ctr)} (di bawah ambang ${settings.minCtrThreshold}%). Pertimbangkan penyegaran materi kreatif iklan.`,
          timestamp: nowIso,
          read: readSet.has(id),
        });
      }

      if (
        cmp.effectiveStatus === 'ACTIVE' &&
        cmp.results > 0 &&
        cmp.costPerResult > settings.maxCprThreshold
      ) {
        const id = `cpr_spike_${cmp.id}`;
        list.push({
          id,
          type: 'cpr_spike',
          severity: 'warning',
          title: `Cost/Result Meningkat: ${cmp.name}`,
          message: `Biaya per hasil saat ini ${formatCurrency(
            cmp.costPerResult,
            cmp.currency
          )} melebihi ambang ${formatCurrency(settings.maxCprThreshold, cmp.currency)}.`,
          timestamp: nowIso,
          read: readSet.has(id),
        });
      }

      if (cmp.effectiveStatus === 'PAUSED') {
        const id = `paused_${cmp.id}`;
        list.push({
          id,
          type: 'campaign_paused',
          severity: 'info',
          title: `Campaign Dijeda: ${cmp.name}`,
          message: `Campaign saat ini berstatus PAUSED dengan total spend tercatat ${formatCurrency(
            cmp.spend,
            cmp.currency
          )}.`,
          timestamp: nowIso,
          read: readSet.has(id),
        });
      }
    }

    if (liveCampaigns.length > 0) {
      const id = `summary_live_${datePreset}`;
      list.push({
        id,
        type: 'summary',
        severity: 'info',
        title: 'Ringkasan Performa Live Meta API',
        message: `Total Spend ${formatCurrency(
          kpis.totalSpend,
          kpis.currency
        )} menghasilkan ${kpis.totalResults} konversi Meta dan ${kpis.bookingCount} booking tercatat.`,
        timestamp: nowIso,
        read: readSet.has(id),
      });
    }

    return list;
  }, [
    readNotificationIds,
    syncErrors,
    liveDailySeries,
    settings.dailySpendLimit,
    settings.minCtrThreshold,
    settings.maxCprThreshold,
    kpis,
    liveCampaigns,
    datePreset,
  ]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!accountsLoaded || !lastSyncedAt || isSyncing) return;
    if (!hasInitializedSystemNotifications.current) {
      notifications.forEach((notification) =>
        notifiedSystemNotificationIds.current.add(notification.id)
      );
      hasInitializedSystemNotifications.current = true;
      return;
    }

    const newNotifications = notifications.filter(
      (notification) =>
        !notification.read &&
        !notifiedSystemNotificationIds.current.has(notification.id)
    );
    newNotifications.forEach((notification) =>
      notifiedSystemNotificationIds.current.add(notification.id)
    );
    if (
      !settings.pushNotifications ||
      systemNotificationPermission !== 'granted' ||
      newNotifications.length === 0
    ) {
      return;
    }

    void (async () => {
      for (const notification of newNotifications) {
        const options: NotificationOptions = {
          body: notification.message,
          tag: notification.id,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
        };
        const registration =
          'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
        if (registration) {
          await registration.showNotification(notification.title, options);
        } else {
          new window.Notification(notification.title, options);
        }
      }
    })().catch((err: unknown) => {
      setSystemNotificationError(
        err instanceof Error ? err.message : 'Notifikasi sistem gagal ditampilkan.'
      );
    });
  }, [
    accountsLoaded,
    isSyncing,
    lastSyncedAt,
    notifications,
    settings.pushNotifications,
    systemNotificationPermission,
  ]);

  const handleRequestSystemNotifications = async () => {
    setSystemNotificationError(null);
    if (!('Notification' in window)) {
      setSystemNotificationPermission('unsupported');
      setSystemNotificationError('Browser ini tidak mendukung notifikasi sistem.');
      return;
    }
    try {
      const permission = await window.Notification.requestPermission();
      setSystemNotificationPermission(permission);
      if (permission !== 'granted') {
        setSystemNotificationError(
          permission === 'denied'
            ? 'Izin ditolak. Ubah izin notifikasi situs ini melalui pengaturan browser.'
            : 'Izin notifikasi belum diberikan.'
        );
        return;
      }

      const options: NotificationOptions = {
        body: 'Peringatan baru akan tampil di perangkat ini selama aplikasi terbuka.',
        tag: 'meta-ads-notification-ready',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
      };
      const registration =
        'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (registration) {
        await registration.showNotification('Notifikasi Meta Ads aktif', options);
      } else {
        new window.Notification('Notifikasi Meta Ads aktif', options);
      }
    } catch (err) {
      setSystemNotificationError(
        err instanceof Error ? err.message : 'Gagal meminta izin notifikasi sistem.'
      );
    }
  };

  // Handlers
  const handleManageMetaObject = async (mutation: MetaObjectMutation) => {
    setBannerError(null);
    const resp = await fetch('/api/meta/manage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(mutation),
    });
    const json = await resp.json();
    if (!resp.ok || json.error) {
      const message = json.error || 'Gagal mengelola objek di Meta.';
      setBannerError(message);
      throw new Error(message);
    }
    await syncMetaBundle();
  };

  const handleSaveSettings = (next: WorkspaceSettings) => {
    setSettings(next);
    setSelectedCurrency(next.defaultCurrency);
    persistWorkspace({ settings: next });
  };

  const handleToggleTheme = () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    const next = { ...settings, theme: nextTheme } as WorkspaceSettings;
    setSettings(next);
    persistWorkspace({ settings: next });
  };

  const handleAddBooking = (bk: BookingRecord) => {
    const next = [bk, ...liveBookings];
    setLiveBookings(next);
    persistWorkspace({ bookings: next });
  };

  const handleUpdateBookingStatus = (
    id: string,
    status: BookingRecord['paymentStatus']
  ) => {
    const next = liveBookings.map((b) =>
      b.id === id ? { ...b, paymentStatus: status } : b
    );
    setLiveBookings(next);
    persistWorkspace({ bookings: next });
  };

  const handleDeleteBooking = (id: string) => {
    const next = liveBookings.filter((b) => b.id !== id);
    setLiveBookings(next);
    persistWorkspace({ bookings: next });
  };

  const handleSaveAnalysis = (analysis: AiAnalysisResponse) => {
    setAiAnalyses((prev) => [analysis, ...prev].slice(0, 20));
  };

  const handleMarkNotificationRead = (id: string) => {
    if (readNotificationIds.includes(id)) return;
    const next = [...readNotificationIds, id];
    setReadNotificationIds(next);
    persistWorkspace({ readNotificationIds: next });
  };

  const handleMarkAllRead = () => {
    const next = Array.from(
      new Set([...readNotificationIds, ...notifications.map((n) => n.id)])
    );
    setReadNotificationIds(next);
    persistWorkspace({ readNotificationIds: next });
  };

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      const resp = await fetch('/api/accounts/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      const json = await resp.json();
      const remaining: MetaAccountPublic[] = Array.isArray(json.accounts) ? json.accounts : [];
      setAccounts(remaining);
      setSelectedAccountId('ALL');
      setLiveCampaigns([]);
      setLiveAdSets([]);
      setLiveAds([]);
      setLiveDailySeries([]);
      setSyncErrors([]);
      setLastSyncedAt(null);
      setShowLogoutConfirm(false);
    } catch {
      setBannerError('Gagal memutus sesi akun Meta dari server.');
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleQuickRefreshSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quickRefreshToken.trim().length < 20) {
      setQuickRefreshErr('Token Meta minimal 20 karakter.');
      return;
    }
    setQuickRefreshBusy(true);
    setQuickRefreshErr(null);
    try {
      const resp = await fetch('/api/accounts/refresh-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          accountId: 'ALL',
          token: quickRefreshToken.trim(),
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) {
        throw new Error(json.error || 'Gagal memperbarui token Meta.');
      }
      setShowQuickRefreshModal(false);
      setQuickRefreshToken('');
      setSyncErrors([]);
      setBannerError(null);
      await loadWorkspaceAndAccounts();
      await syncMetaBundle();
    } catch (err) {
      setQuickRefreshErr(err instanceof Error ? err.message : 'Gagal memperbarui token.');
    } finally {
      setQuickRefreshBusy(false);
    }
  };

  const hasTokenIssue = useMemo(() => {
    const check = (txt: string | null) =>
      Boolean(txt && (txt.includes('kedaluwarsa') || txt.includes('190') || txt.includes('tidak valid')));
    return check(bannerError) || syncErrors.some((e) => check(e.error));
  }, [bannerError, syncErrors]);

  // Initial vault check loading state (prevents flashing login gate when tokens already persisted)
  if (!accountsLoaded) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070E1A] flex flex-col items-center justify-center p-6 gap-4">
        <OfficialLogo size="lg" subtitle="Memeriksa Brankas Token Meta Terenkripsi..." />
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Menyiapkan sesi live Meta Marketing API...
        </div>
      </div>
    );
  }

  // Mandatory Live Token Login Gate when 0 Ad Accounts are connected
  if (accounts.length === 0) {
    return (
      <>
        <TokenLoginGate
          onSuccess={async () => {
            await loadWorkspaceAndAccounts();
          }}
          theme={settings.theme}
          onToggleTheme={handleToggleTheme}
          existingCount={0}
          authNotice={metaOAuthNotice}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#f3f6fb] dark:bg-[#070e1a] text-slate-900 dark:text-slate-100">
      {metaOAuthNotice && (
        <div
          role={metaOAuthNotice.type === 'error' ? 'alert' : 'status'}
          className={`fixed right-4 top-4 z-[60] flex max-w-xl items-start gap-3 rounded-xl border p-4 text-xs shadow-lg ${
            metaOAuthNotice.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
          }`}
        >
          <span>{metaOAuthNotice.message}</span>
          <button
            type="button"
            onClick={() => setMetaOAuthNotice(null)}
            className="shrink-0 font-semibold underline underline-offset-2"
          >
            Tutup
          </button>
        </div>
      )}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unreadNotifications={unreadCount}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        liveAccountCount={accounts.length}
        userName={settings.userName}
        userRole={settings.userRole}
        onOpenAddAccounts={() => setShowAddAccountModal(true)}
        onLogout={() => setShowLogoutConfirm(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          selectedAccountId={selectedAccountId}
          onSelectAccountId={setSelectedAccountId}
          accounts={accounts}
          datePreset={datePreset}
          onSelectDatePreset={setDatePreset}
          customSince={customSince}
          customUntil={customUntil}
          onChangeCustomRange={(s, u) => {
            setCustomSince(s);
            setCustomUntil(u);
          }}
          onSync={syncMetaBundle}
          isSyncing={isSyncing}
          lastSyncedAt={lastSyncedAt}
          selectedCurrency={kpis.currency}
          availableCurrencies={kpis.availableCurrencies}
          onSelectCurrency={setSelectedCurrency}
          onOpenAddAccounts={() => setShowAddAccountModal(true)}
          autoSyncMinutes={settings.autoSyncMinutes}
        />

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {bannerError && (
            <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{bannerError}</span>
              </div>
              <div className="flex items-center gap-3">
                {hasTokenIssue && (
                  <button
                    type="button"
                    onClick={() => setShowQuickRefreshModal(true)}
                    className="px-3 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Perbarui Token Cepat
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBannerError(null)}
                  className="font-semibold underline cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          )}

          {syncErrors.length > 0 && (
            <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold">
                  Beberapa akun mengalami kendala saat sinkronisasi Meta Graph API:
                </div>
                {hasTokenIssue && (
                  <button
                    type="button"
                    onClick={() => setShowQuickRefreshModal(true)}
                    className="px-3 py-1 rounded-md bg-[#0A1628] hover:bg-[#132644] text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Perbarui Token Tanpa Keluar Sesi
                  </button>
                )}
              </div>
              {syncErrors.map((err) => (
                <div key={err.accountId} className="font-mono">
                  · {err.name} ({err.accountId}): {err.error}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              kpis={kpis}
              accounts={accounts}
              campaigns={liveCampaigns}
              adsets={liveAdSets}
              dailySeries={liveDailySeries}
              accountDailySeries={liveAccountDailySeries}
              syncErrors={syncErrors}
              resultWarnings={resultWarnings}
              minCtrThreshold={settings.minCtrThreshold}
              maxCprThreshold={settings.maxCprThreshold}
              onNavigate={(tab, filter) => {
                if (filter) setCampaignInitialFilter(filter);
                setActiveTab(tab);
              }}
            />
          )}

          {activeTab === 'campaigns' && (
            <CampaignsView
              key={campaignInitialFilter}
              campaigns={liveCampaigns}
              onManageObject={handleManageMetaObject}
              initialFilter={campaignInitialFilter}
            />
          )}

          {activeTab === 'adsets' && (
            <AdSetsView adsets={liveAdSets} onManageObject={handleManageMetaObject} />
          )}

          {activeTab === 'ads' && (
            <AdsCreativeView
              ads={liveAds}
              minCtrThreshold={settings.minCtrThreshold}
              maxCprThreshold={settings.maxCprThreshold}
              thresholdCurrency={settings.defaultCurrency}
              onManageObject={handleManageMetaObject}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView
              dailySeries={liveDailySeries}
              campaigns={liveCampaigns}
              adsets={liveAdSets}
              ads={liveAds}
              currency={kpis.currency}
            />
          )}

          {activeTab === 'ai-analyst' && (
            <AiAnalystView
              dateRangeLabel={
                datePreset === 'custom'
                  ? `${customSince} s/d ${customUntil}`
                  : DATE_PRESET_LABELS[datePreset]
              }
              kpis={kpis}
              campaigns={liveCampaigns}
              adsets={liveAdSets}
              ads={liveAds}
              dailySeries={liveDailySeries}
              leads={liveLeads}
              bookings={liveBookings}
              analyses={aiAnalyses}
              onSaveAnalysis={handleSaveAnalysis}
            />
          )}

          {activeTab === 'bookings' && (
            <BookingRevenueView
              kpis={kpis}
              bookings={liveBookings}
              leads={liveLeads}
              campaigns={liveCampaigns}
              onAddBooking={handleAddBooking}
              onUpdateBookingStatus={handleUpdateBookingStatus}
              onDeleteBooking={handleDeleteBooking}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              businessName={settings.businessName}
              kpis={kpis}
              campaigns={liveCampaigns}
              adsets={liveAdSets}
              ads={liveAds}
              dailySeries={liveDailySeries}
              leads={liveLeads}
              bookings={liveBookings}
              latestAnalysis={aiAnalyses[0] || null}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              onMarkRead={handleMarkNotificationRead}
              onMarkAllRead={handleMarkAllRead}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onSaveSettings={handleSaveSettings}
              accounts={accounts}
              isSyncing={isSyncing}
              lastSyncedAt={lastSyncedAt}
              syncErrors={syncErrors}
              bannerError={bannerError}
              onRefreshAccounts={async () => {
                await loadWorkspaceAndAccounts();
                await syncMetaBundle();
              }}
              auditLogs={auditLogs}
              onWorkspaceRestored={loadWorkspaceAndAccounts}
              onOpenMultiTokenModal={() => setShowAddAccountModal(true)}
              onLogoutSession={() => setShowLogoutConfirm(true)}
              systemNotificationPermission={systemNotificationPermission}
              systemNotificationError={systemNotificationError}
              onRequestSystemNotifications={handleRequestSystemNotifications}
            />
          )}
        </main>
      </div>

      {/* Overlay Modal to Add Additional Meta Tokens / Ad Accounts */}
      {showAddAccountModal && (
        <TokenLoginGate
          onSuccess={async () => {
            setShowAddAccountModal(false);
            await loadWorkspaceAndAccounts();
          }}
          theme={settings.theme}
          existingCount={accounts.length}
          onCancel={() => setShowAddAccountModal(false)}
        />
      )}

      {/* Confirm Logout / Clear Token Vault Modal */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Putus Sesi &amp; Hapus Token Tersimpan?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Seluruh Meta Access Token yang tersimpan di brankas lokal akan dihapus dan Anda akan kembali ke layar Login Token. Data CRM Leads dan Booking Anda tetap tersimpan aman.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                disabled={isLoggingOut}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmLogout}
                disabled={isLoggingOut}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {isLoggingOut ? 'Memutuskan...' : 'Ya, Keluar & Ganti Token'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Token Refresh Modal (preserves connected accounts & CRM state) */}
      {showQuickRefreshModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleQuickRefreshSubmit}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D192D] p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Perbarui Token Meta Tanpa Keluar Sesi
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Tempel Meta Access Token atau System User Token terbaru Anda. Seluruh Ad Account yang cocok akan diperbarui otomatis tanpa menghapus data CRM atau pengaturan Anda.
            </p>
            {quickRefreshErr && (
              <div className="p-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-200">
                {quickRefreshErr}
              </div>
            )}
            <input
              type="password"
              required
              value={quickRefreshToken}
              onChange={(e) => setQuickRefreshToken(e.target.value)}
              placeholder="Tempel Meta Access Token terbaru (EAA...)"
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
            />
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowQuickRefreshModal(false)}
                disabled={quickRefreshBusy}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={quickRefreshBusy}
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {quickRefreshBusy ? 'Memverifikasi...' : 'Perbarui & Sinkronkan'}
              </button>
            </div>
          </form>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
