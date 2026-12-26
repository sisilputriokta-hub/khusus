import React from 'react';
import {
  LayoutDashboard,
  Megaphone,
  Layers,
  Image,
  BarChart3,
  Bot,
  Wallet,
  FileSpreadsheet,
  Bell,
  Settings,
  Sun,
  Moon,
  Plus,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { AppTab } from '../types';
import { OfficialLogo } from './OfficialLogo';

interface SidebarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  unreadNotifications: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  liveAccountCount: number;
  userName: string;
  userRole: string;
  onOpenAddAccounts: () => void;
  onLogout: () => void;
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    title: 'Monitoring Iklan',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'campaigns', label: 'Campaigns', icon: Megaphone },
      { id: 'adsets', label: 'Ad Sets', icon: Layers },
      { id: 'ads', label: 'Ads Creative', icon: Image },
      { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    title: 'Kecerdasan & Keuangan',
    items: [
      { id: 'ai-analyst', label: 'AI Ads Analyst', icon: Bot },
      { id: 'bookings', label: 'Booking & Revenue', icon: Wallet },
    ],
  },
  {
    title: 'Sistem & Laporan',
    items: [
      { id: 'reports', label: 'Reports PDF/Excel', icon: FileSpreadsheet },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  unreadNotifications,
  theme,
  onToggleTheme,
  liveAccountCount,
  userName,
  userRole,
  onOpenAddAccounts,
  onLogout,
}) => {
  return (
    <aside className="no-print w-64 shrink-0 border-r border-[#1b2a43] bg-[#0b1628] text-slate-100 flex flex-col h-screen sticky top-0 select-none shadow-[8px_0_28px_rgba(15,23,42,0.06)]">
      {/* Official Brand Header */}
      <div className="px-4 py-4 border-b border-white/[0.08]">
        <OfficialLogo size="md" subtitle="BOAI Executive Suite" inverse />
      </div>

      {/* Live Meta Accounts Status & Quick Add */}
      <div className="px-4 pt-4 pb-2 space-y-2">
        <div className="p-3.5 rounded-xl bg-[#101f36] border border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              Sesi Aktif Permanen
            </span>
            <span className="font-mono text-[11px] font-semibold text-slate-200 tabular-nums">
              {liveAccountCount} Akun
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenAddAccounts}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer border border-blue-400/20 shadow-sm shadow-blue-950/20"
          >
            <Plus className="w-3.5 h-3.5 text-white" />
            <span>Tambah Akun Meta</span>
          </button>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="px-2.5 mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-blue-500/15 text-blue-100 font-semibold ring-1 ring-inset ring-blue-400/20'
                        : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-blue-300' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadNotifications > 0 && (
                      <span className="font-mono text-[11px] font-semibold text-rose-300 tabular-nums">
                        {unreadNotifications}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Profile, Theme & Session Logout Bar */}
      <div className="p-3 border-t border-white/[0.08] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {userName}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {userRole} · Desktop App
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
            className="p-2 rounded-lg border border-white/[0.12] text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.12] text-xs font-medium text-slate-300 hover:bg-rose-500/10 hover:text-rose-200 hover:border-rose-400/30 transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar / Ganti Token</span>
        </button>
      </div>
    </aside>
  );
};
