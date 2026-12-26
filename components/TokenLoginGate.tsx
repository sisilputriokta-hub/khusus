import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  Search,
  Check,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Building2,
  Sun,
  Moon,
  X,
} from 'lucide-react';
import { DiscoveredMetaAccount } from '../types';
import { OfficialLogo } from './OfficialLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface TokenLoginGateProps {
  onSuccess: () => Promise<void>;
  theme: 'light' | 'dark';
  onToggleTheme?: () => void;
  existingCount?: number;
  onCancel?: () => void;
  authNotice?: { type: 'success' | 'error'; message: string } | null;
}

interface MetaOAuthConfiguration {
  configured: boolean;
  callbackUri: string | null;
  missing: string[];
}

interface MultiTokenRow {
  id: string;
  name: string;
  accountId: string;
  token: string;
}

export const TokenLoginGate: React.FC<TokenLoginGateProps> = ({
  onSuccess,
  theme,
  onToggleTheme,
  existingCount = 0,
  onCancel,
  authNotice,
}) => {
  const [loginTab, setLoginTab] = useState<'auto' | 'multi'>('auto');
  const [showToken, setShowToken] = useState(false);

  // Tab 1: Single Token Auto-Discover Multi-Account
  const [singleToken, setSingleToken] = useState('');
  const [profileName, setProfileName] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredMetaAccount[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Tab 2: Multi-Token / Multi-Business Manager Login
  const [multiRows, setMultiRows] = useState<MultiTokenRow[]>([
    { id: crypto.randomUUID(), name: '', accountId: '', token: '' },
    { id: crypto.randomUUID(), name: '', accountId: '', token: '' },
  ]);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [oauthConfig, setOAuthConfig] = useState<MetaOAuthConfiguration | null>(null);
  const [oauthConfigError, setOAuthConfigError] = useState<string | null>(null);
  const [isOAuthStarting, setIsOAuthStarting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/meta/config')
      .then(async (resp) => {
        if (!resp.ok) throw new Error('Status konfigurasi Login Meta tidak dapat dimuat.');
        const json = (await resp.json()) as Partial<MetaOAuthConfiguration>;
        if (typeof json.configured !== 'boolean' || !Array.isArray(json.missing)) {
          throw new Error('Respons konfigurasi Login Meta tidak valid.');
        }
        return {
          configured: json.configured,
          callbackUri: typeof json.callbackUri === 'string' ? json.callbackUri : null,
          missing: json.missing.filter((item): item is string => typeof item === 'string'),
        };
      })
      .then((configuration) => {
        if (active) setOAuthConfig(configuration);
      })
      .catch((err) => {
        if (active) {
          setOAuthConfigError(
            err instanceof Error ? err.message : 'Status konfigurasi Login Meta gagal dimuat.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleMetaOAuthStart = () => {
    if (!oauthConfig?.configured || isLoading || isOAuthStarting) return;
    setIsOAuthStarting(true);
    window.location.assign('/api/auth/meta/start');
  };

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleToken.trim()) return;
    setIsLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const resp = await fetch('/api/accounts/discover', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ token: singleToken.trim() }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) {
        throw new Error(json.error || 'Token ditolak oleh Meta Graph API.');
      }
      const list: DiscoveredMetaAccount[] = Array.isArray(json.discovered)
        ? json.discovered
        : [];
      setProfileName(json.profileName || 'Meta Account');
      setDiscovered(list);
      setSelectedIds(new Set(list.map((a) => a.id)));
      if (list.length === 0) {
        setErrorMsg(
          'Token valid, namun belum ada Ad Account dengan izin ads_read yang ditemukan pada token ini.'
        );
      } else {
        setStatusMsg(
          `Terverifikasi atas nama ${json.profileName}. Ditemukan ${list.length} Ad Account siap dihubungkan.`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memverifikasi Meta Access Token.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleBatchConnect = async () => {
    const accounts = discovered
      .filter((a) => selectedIds.has(a.id))
      .map((a) => ({ accountId: a.id, name: a.name }));
    if (accounts.length === 0) {
      setErrorMsg('Pilih minimal satu Ad Account untuk melanjutkan.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/accounts/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          token: singleToken.trim(),
          accounts,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) {
        throw new Error(json.error || 'Gagal menyimpan koneksi Ad Account.');
      }
      await onSuccess();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal masuk ke dashboard.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleMultiTokenLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const validEntries = multiRows
      .filter((r) => r.token.trim().length >= 20)
      .map((r) => ({
        name: r.name.trim(),
        accountId: r.accountId.trim(),
        token: r.token.trim(),
      }));

    if (validEntries.length === 0) {
      setErrorMsg('Masukkan minimal 1 Meta Access Token yang valid (min. 20 karakter).');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const resp = await fetch('/api/accounts/verify-multi', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ entries: validEntries }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) {
        throw new Error(json.error || 'Gagal memverifikasi daftar token.');
      }
      await onSuccess();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menghubungkan multi-token Meta.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const updateRow = (id: string, patch: Partial<MultiTokenRow>) => {
    setMultiRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    setMultiRows((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: '', accountId: '', token: '' },
    ]);
  };

  const removeRow = (id: string) => {
    if (multiRows.length <= 1) return;
    setMultiRows((prev) => prev.filter((r) => r.id !== id));
  };

  const isOverlay = Boolean(onCancel);

  return (
    <div
      className={
        isOverlay
          ? 'fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto'
          : 'min-h-screen bg-[#F8FAFC] dark:bg-[#070E1A] flex flex-col justify-between p-6 lg:p-10'
      }
    >
      {!isOverlay && (
        <header className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-4">
          <OfficialLogo size="md" subtitle="Official Meta Marketing API Command" />
          <div className="flex items-center gap-2.5">
            <PWAInstallButton />
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
              </button>
            )}
          </div>
        </header>
      )}

      <div
        className={`w-full mx-auto ${
          isOverlay ? 'max-w-3xl' : 'max-w-6xl my-auto py-8'
        }`}
      >
        <div
          className={`grid grid-cols-1 ${
            isOverlay ? '' : 'lg:grid-cols-12'
          } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden shadow-sm`}
        >
          {/* Left Executive Brand Column (full screen mode) */}
          {!isOverlay && (
            <div className="lg:col-span-5 bg-[#0A1628] text-white p-8 lg:p-10 flex flex-col justify-between space-y-8 border-r border-[#C8A24B]/20">
              <div className="space-y-6">
                <OfficialLogo size="lg" subtitle="BOAI Enterprise Marketing Suite" />

                <div className="space-y-3">
                  <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight leading-snug text-white">
                    Sambungkan Semua Ad Account Tanpa Tempel Token Satu per Satu
                  </h1>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Hubungkan akun melalui OAuth resmi Meta agar Ad Account yang Anda izinkan terdeteksi otomatis. Token disimpan terenkripsi di server; login token manual tetap tersedia sebagai pilihan.
                  </p>
                </div>

                <div className="space-y-3.5 pt-2 text-xs text-slate-300">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="w-4 h-4 text-[#E5C16C] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-white">Penyimpanan Terenkripsi AES-256-GCM</div>
                      <div className="text-slate-400 mt-0.5">
                        Token disimpan di brankas server agar aplikasi dapat memuat akun kembali tanpa perlu menempelkan token setiap kali dibuka.
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Building2 className="w-4 h-4 text-[#E5C16C] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-white">Auto-Deteksi Business Manager &amp; Multi-Akun</div>
                      <div className="text-slate-400 mt-0.5">
                        Mendukung 1 token untuk banyak Ad Account maupun gabungan beberapa token Business Manager sekaligus.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-slate-800/90 text-[11px] text-slate-400">
                Token Meta mengikuti masa berlaku dan izin yang ditetapkan Meta. Jika akses kedaluwarsa, hubungkan ulang atau perbarui token.
              </div>
            </div>
          )}

          {/* Right Auth Form Column */}
          <div className={`${isOverlay ? 'p-6 sm:p-8' : 'lg:col-span-7 p-8 lg:p-10'} space-y-6`}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-[#9A7422] dark:text-[#E5C16C]">
                  {existingCount > 0
                    ? `${existingCount} Ad Account Sudah Terhubung`
                    : 'Otorisasi Sekali · Sesi Tersimpan Otomatis'}
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  {isOverlay ? 'Tambah Akun & Token Meta Baru' : 'Masuk dengan Meta Access Token'}
                </h2>
              </div>
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {authNotice && (
              <div
                role={authNotice.type === 'error' ? 'alert' : 'status'}
                className={`p-3.5 rounded-xl border text-xs ${
                  authNotice.type === 'error'
                    ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                    : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                }`}
              >
                {authNotice.message}
              </div>
            )}

            <section className="space-y-2.5 rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/20 p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Hubungkan langsung dengan Meta
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Setujui izin Meta sekali. Akun iklan yang dapat diakses akan dideteksi dan disimpan otomatis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleMetaOAuthStart}
                  disabled={!oauthConfig?.configured || isLoading || isOAuthStarting}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1877F2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#166FE5] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Building2 className="h-4 w-4" />
                  {isOAuthStarting ? 'Membuka Meta...' : 'Login dengan Meta'}
                </button>
              </div>

              {oauthConfigError ? (
                <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
                  {oauthConfigError}
                </p>
              ) : oauthConfig?.configured ? (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  OAuth siap digunakan. Callback terdaftar: <code className="break-all">{oauthConfig.callbackUri}</code>
                </p>
              ) : (
                <div className="space-y-1 text-[11px] text-amber-800 dark:text-amber-200">
                  <p>
                    Login otomatis belum dikonfigurasi. Atur kredensial Meta App di environment server, lalu restart server satu kali.
                    {oauthConfig?.missing.length
                      ? ` Belum tersedia: ${oauthConfig.missing.join(', ')}.`
                      : ''}
                  </p>
                  {oauthConfig?.callbackUri && (
                    <p>
                      Daftarkan callback ini pada Meta Developer: <code className="break-all">{oauthConfig.callbackUri}</code>
                    </p>
                  )}
                  {oauthConfig && (
                    <p>
                      Izin OAuth yang diminta: <code>ads_read</code>, <code>ads_management</code>, dan <code>business_management</code>.
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Method Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setLoginTab('auto');
                  setErrorMsg(null);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  loginTab === 'auto'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                1 Token · Auto-Deteksi Akun
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginTab('multi');
                  setErrorMsg(null);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  loginTab === 'multi'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Multi-Token (Banyak BM)
              </button>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {statusMsg && (
              <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
                {statusMsg}
              </div>
            )}

            {loginTab === 'auto' ? (
              <div className="space-y-5">
                <form onSubmit={handleDiscover} className="space-y-3">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Meta Access Token / System User Token
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showToken ? 'text' : 'password'}
                        required
                        value={singleToken}
                        onChange={(e) => setSingleToken(e.target.value)}
                        placeholder="Tempel token Meta (EAA...)"
                        className="w-full pl-9 pr-9 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                      <button
                        type="button"
                        onClick={() => setShowToken(!showToken)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        title={showToken ? 'Sembunyikan Token' : 'Tampilkan Token'}
                      >
                        {showToken ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={isLoading || singleToken.trim().length < 20}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0A1628] hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      {isLoading ? 'Memverifikasi...' : 'Deteksi Ad Account'}
                    </button>
                  </div>
                </form>

                {discovered.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {profileName} — Pilih Ad Account ({selectedIds.size}/{discovered.length})
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedIds(new Set(discovered.map((a) => a.id)))}
                          className="text-[#2563EB] hover:underline font-medium"
                        >
                          Pilih Semua
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedIds(new Set())}
                          className="text-slate-500 hover:underline font-medium"
                        >
                          Kosongkan
                        </button>
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                      {discovered.map((acc) => {
                        const checked = selectedIds.has(acc.id);
                        return (
                          <label
                            key={acc.id}
                            className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'border-[#2563EB] bg-blue-50/60 dark:bg-blue-950/30'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = new Set(selectedIds);
                                  if (checked) next.delete(acc.id);
                                  else next.add(acc.id);
                                  setSelectedIds(next);
                                }}
                                className="rounded"
                              />
                              <span className="min-w-0">
                                <span className="font-semibold text-slate-900 dark:text-white block truncate">
                                  {acc.name}
                                </span>
                                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  {acc.id}
                                  {acc.businessName ? ` · ${acc.businessName}` : ''}
                                </span>
                              </span>
                            </span>
                            <span className="text-right font-mono shrink-0">
                              <span className="block font-semibold text-slate-800 dark:text-slate-200">
                                {acc.currency}
                              </span>
                              <span
                                className={`text-[10px] ${
                                  acc.accountStatus === 1
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {acc.accountStatus === 1 ? 'Aktif' : `Status ${acc.accountStatus}`}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={handleBatchConnect}
                      disabled={isLoading || selectedIds.size === 0}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {isLoading
                          ? 'Menghubungkan Akun...'
                          : `Masuk & Buka Dashboard (${selectedIds.size} Akun)`}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleMultiTokenLogin} className="space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Masukkan beberapa Meta Access Token dari Business Manager atau klien berbeda secara bersamaan. Kosongkan Ad Account ID jika ingin mengambil seluruh Ad Account di dalam token tersebut.
                </p>

                <div className="max-h-72 overflow-y-auto space-y-3 pr-1">
                  {multiRows.map((row, idx) => (
                    <div
                      key={row.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <span>Akun / Token #{idx + 1}</span>
                        {multiRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateRow(row.id, { name: e.target.value })}
                          placeholder="Label Akun (Opsional, misal: BM Utama)"
                          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={row.accountId}
                          onChange={(e) => updateRow(row.id, { accountId: e.target.value })}
                          placeholder="Ad Account ID (act_... / opsional)"
                          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <input
                        type="password"
                        value={row.token}
                        onChange={(e) => updateRow(row.id, { token: e.target.value })}
                        placeholder="Meta Access Token (EAA...)"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Baris Token
                  </button>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <span>
                      {isLoading ? 'Memverifikasi Semua Token...' : 'Verifikasi & Masuk Dashboard'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {!isOverlay && (
        <footer className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>META ADS MONITOR PRO · BOAI Enterprise</span>
          <span>Meta Graph API v21.0 · Enkripsi AES-256-GCM</span>
        </footer>
      )}
    </div>
  );
};
