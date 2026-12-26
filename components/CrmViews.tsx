import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import { BookingRecord, CampaignRow, LeadRecord } from '../types';
import { AggregatedKpis, formatCurrency, formatNumber, safeDiv } from '../utils/metrics';
import { ComparisonBarChart } from './Charts';

interface BookingRevenueViewProps {
  kpis: AggregatedKpis;
  bookings: BookingRecord[];
  leads: LeadRecord[];
  campaigns: CampaignRow[];
  onAddBooking: (booking: BookingRecord) => void;
  onUpdateBookingStatus: (id: string, status: BookingRecord['paymentStatus']) => void;
  onDeleteBooking: (id: string) => void;
}

export const BookingRevenueView: React.FC<BookingRevenueViewProps> = ({
  kpis,
  bookings,
  leads,
  campaigns,
  onAddBooking,
  onUpdateBookingStatus,
  onDeleteBooking,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    customerName: '',
    whatsapp: '',
    serviceName: '',
    campaignName: '',
    amount: '',
    bookingDate: new Date().toISOString().slice(0, 10),
    paymentStatus: 'Paid' as BookingRecord['paymentStatus'],
    notes: '',
  });

  const activeBookings = bookings.filter((b) => b.paymentStatus !== 'Cancelled');
  const paidBookings = bookings.filter((b) => b.paymentStatus === 'Paid');
  const totalRevenue = activeBookings.reduce((sum, b) => sum + b.amount, 0);
  const leadConversionRate = safeDiv(
    leads.filter((l) => l.status === 'Booked').length,
    leads.length
  ) * 100;

  const revenueByCampaign = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of activeBookings) {
      map.set(b.campaignName || 'Lainnya', (map.get(b.campaignName || 'Lainnya') || 0) + b.amount);
    }
    return Array.from(map.entries())
      .map(([label, primary]) => ({ label, primary }))
      .sort((a, b) => b.primary - a.primary);
  }, [activeBookings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customerName.trim() || !form.serviceName.trim()) return;
    onAddBooking({
      id: `bk_${crypto.randomUUID()}`,
      customerName: form.customerName.trim(),
      whatsapp: form.whatsapp.replace(/[^\d]/g, ''),
      serviceName: form.serviceName.trim(),
      campaignName: form.campaignName || 'Input Manual',
      amount: Number(form.amount) || 0,
      currency: kpis.currency,
      bookingDate: form.bookingDate,
      paymentStatus: form.paymentStatus,
      notes: form.notes.trim(),
    });
    setForm({
      customerName: '',
      whatsapp: '',
      serviceName: '',
      campaignName: '',
      amount: '',
      bookingDate: new Date().toISOString().slice(0, 10),
      paymentStatus: 'Paid',
      notes: '',
    });
    setShowModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Booking</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatNumber(activeBookings.length)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {paidBookings.length} transaksi lunas
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Pendapatan</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(totalRevenue, kpis.currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Transaksi tercatat di CRM
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Biaya Iklan</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(kpis.totalSpend, kpis.currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Ad Spend periode aktif
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Cost per Booking</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {activeBookings.length > 0
              ? formatCurrency(kpis.costPerBooking, kpis.currency)
              : 'Belum tersedia'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Ad Spend / Jumlah Booking
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">ROAS Transaksi</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
            {kpis.totalSpend > 0 ? `${kpis.crmRoas.toFixed(2)}x` : 'Belum tersedia'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Revenue / Ad Spend
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Konversi Lead → Book</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {leads.length > 0 ? `${leadConversionRate.toFixed(1)}%` : '0%'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {leads.filter((l) => l.status === 'Booked').length} dari {leads.length} leads
          </div>
        </div>
      </div>

      {/* Revenue Breakdown + Lead-to-Booking Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Grafik Pendapatan per Sumber Campaign
          </h3>
          <ComparisonBarChart
            items={revenueByCampaign}
            primaryLabel="Pendapatan Tercatat"
            formatValue={(v) => formatCurrency(v, kpis.currency)}
          />
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Laporan Konversi Leads Menjadi Booking
          </h3>
          <div className="space-y-3 text-xs">
            {[
              { label: 'Total Leads Masuk', count: leads.length },
              {
                label: 'Sedang Follow-up (Contacted + Negotiation)',
                count: leads.filter(
                  (l) => l.status === 'Contacted' || l.status === 'Negotiation'
                ).length,
              },
              {
                label: 'Closing / Booked',
                count: leads.filter((l) => l.status === 'Booked').length,
              },
            ].map((step, i) => (
              <div
                key={step.label}
                className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800"
              >
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  {i === 2 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <ArrowRight className="w-4 h-4 text-blue-500" />
                  )}
                  <span>{step.label}</span>
                </div>
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {step.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Daftar Transaksi &amp; Booking
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Data manual kasir/admin dipisahkan secara eksplisit dari angka konversi Meta Ads
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Booking
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4">Pelanggan</th>
                <th className="py-3 px-4">Layanan / Paket</th>
                <th className="py-3 px-4">Sumber Campaign</th>
                <th className="py-3 px-4">Status Bayar</th>
                <th className="py-3 px-4 text-right">Nominal</th>
                <th className="py-3 px-4 text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    Belum ada transaksi booking tercatat.
                  </td>
                </tr>
              ) : (
                bookings.map((bk) => (
                  <tr key={bk.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {bk.bookingDate}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {bk.customerName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {bk.whatsapp ? `+${bk.whatsapp}` : '-'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                      {bk.serviceName}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 max-w-[200px] truncate">
                      {bk.campaignName}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        value={bk.paymentStatus}
                        onChange={(e) =>
                          onUpdateBookingStatus(
                            bk.id,
                            e.target.value as BookingRecord['paymentStatus']
                          )
                        }
                        className={`bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-semibold ${
                          bk.paymentStatus === 'Paid'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : bk.paymentStatus === 'Pending'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        <option value="Paid">Paid</option>
                        <option value="Pending">Pending</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                      {formatCurrency(bk.amount, bk.currency)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteBooking(bk.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Catat Booking &amp; Pendapatan
              </h3>
              <button type="button" onClick={() => setShowModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Pelanggan *
                </label>
                <input
                  required
                  type="text"
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  WhatsApp
                </label>
                <input
                  type="text"
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Layanan / Paket Terapi *
                </label>
                <input
                  required
                  type="text"
                  value={form.serviceName}
                  onChange={(e) => setForm({ ...form, serviceName: e.target.value })}
                  placeholder="Contoh: Paket Akupunktur Saraf 3x Sesi"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nominal ({kpis.currency}) *
                </label>
                <input
                  required
                  type="number"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal Transaksi
                </label>
                <input
                  type="date"
                  value={form.bookingDate}
                  onChange={(e) => setForm({ ...form, bookingDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Sumber Campaign
                </label>
                <select
                  value={form.campaignName}
                  onChange={(e) => setForm({ ...form, campaignName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="">Input Manual / Walk-in</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Simpan Transaksi
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
