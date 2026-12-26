import React, { useState } from 'react';
import {
  Bot,
  Sparkles,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  Award,
  Send,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import {
  AdCreativeRow,
  AdSetRow,
  AiAnalysisResponse,
  AiChatMessage,
  BookingRecord,
  CampaignRow,
  DailySeriesPoint,
  LeadRecord,
} from '../types';
import { AggregatedKpis } from '../utils/metrics';

interface AiAnalystViewProps {
  dateRangeLabel: string;
  kpis: AggregatedKpis;
  campaigns: CampaignRow[];
  adsets: AdSetRow[];
  ads: AdCreativeRow[];
  dailySeries: DailySeriesPoint[];
  leads: LeadRecord[];
  bookings: BookingRecord[];
  analyses: AiAnalysisResponse[];
  onSaveAnalysis: (analysis: AiAnalysisResponse) => void;
}

export const AiAnalystView: React.FC<AiAnalystViewProps> = ({
  dateRangeLabel,
  kpis,
  campaigns,
  adsets,
  ads,
  dailySeries,
  leads,
  bookings,
  analyses,
  onSaveAnalysis,
}) => {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(
    analyses[0]?.id ?? null
  );

  const [chatMessages, setChatMessages] = useState<AiChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);

  const buildSnapshot = () => ({
    mode: 'LIVE',
    currency: kpis.currency,
    kpis: {
      totalSpend: kpis.totalSpend,
      totalBudget: kpis.totalBudget,
      totalReach: kpis.totalReach,
      totalImpressions: kpis.totalImpressions,
      frequency: Number(kpis.frequency.toFixed(2)),
      totalLinkClicks: kpis.totalLinkClicks,
      ctrPercent: Number(kpis.ctr.toFixed(2)),
      cpc: Math.round(kpis.cpc),
      cpm: Math.round(kpis.cpm),
      totalResults: kpis.totalResults,
      costPerResult: Math.round(kpis.costPerResult),
      metaRevenue: kpis.metaRevenue,
      metaRoas: Number(kpis.metaRoas.toFixed(2)),
      bookingCount: kpis.bookingCount,
      bookingRevenue: kpis.bookingRevenue,
      costPerBooking: Math.round(kpis.costPerBooking),
      crmRoas: Number(kpis.crmRoas.toFixed(2)),
    },
    campaigns: campaigns.slice(0, 20).map((c) => ({
      name: c.name,
      status: c.effectiveStatus,
      objective: c.objective,
      spend: c.spend,
      impressions: c.impressions,
      linkClicks: c.linkClicks,
      ctrPercent: Number(c.ctr.toFixed(2)),
      cpc: Math.round(c.cpc),
      results: c.results,
      costPerResult: Math.round(c.costPerResult),
      revenue: c.revenue,
      roas: Number(c.roas.toFixed(2)),
    })),
    adsets: adsets.slice(0, 20).map((a) => ({
      name: a.name,
      campaignName: a.campaignName,
      location: a.targetingLocation,
      age: a.targetingAge,
      spend: a.spend,
      ctrPercent: Number(a.ctr.toFixed(2)),
      cpc: Math.round(a.cpc),
      results: a.results,
    })),
    ads: ads.slice(0, 20).map((ad) => ({
      name: ad.name,
      creativeType: ad.creativeType,
      spend: ad.spend,
      ctrPercent: Number(ad.ctr.toFixed(2)),
      results: ad.results,
      costPerResult: Math.round(ad.costPerResult),
    })),
    recentDailySeries: dailySeries.slice(-14).map((d) => ({
      date: d.date,
      spend: d.spend,
      impressions: d.impressions,
      linkClicks: d.linkClicks,
      ctrPercent: Number(d.ctr.toFixed(2)),
      results: d.results,
      revenue: d.revenue,
    })),
    crmSummary: {
      totalLeads: leads.length,
      bookedLeads: leads.filter((l) => l.status === 'Booked').length,
      totalBookings: bookings.length,
    },
  });

  const handleRunAnalysis = async () => {
    setIsAnalyzing(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          mode: 'LIVE',
          dateRangeLabel,
          currency: kpis.currency,
          snapshot: buildSnapshot(),
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) {
        throw new Error(json.error || 'Gagal menghasilkan analisis AI.');
      }
      onSaveAnalysis(json.analysis);
      setSelectedId(json.analysis.id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi AI Ads Analyst.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSendChat = async (promptOverride?: string) => {
    const text = (promptOverride ?? chatInput).trim();
    if (!text || isChatting) return;

    const userMsg: AiChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    setChatMessages((prev) => [...prev, userMsg]);
    if (!promptOverride) setChatInput('');
    setIsChatting(true);
    setErrorMsg(null);

    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          mode: 'LIVE',
          message: text,
          snapshot: buildSnapshot(),
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) {
        throw new Error(json.error || 'Gagal mendapatkan jawaban AI.');
      }
      const aiMsg: AiChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: json.reply,
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setChatMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI Chat gagal merespons.');
    } finally {
      setIsChatting(false);
    }
  };

  const activeAnalysis =
    analyses.find((a) => a.id === selectedId) || analyses[0] || null;

  const quickQuestions = [
    'Jelaskan arti CTR, CPC, CPM, dan ROAS pada data saya saat ini dengan bahasa sederhana.',
    'Campaign mana yang paling efisien menghasilkan leads atau konversi?',
    'Adakah tanda kenaikan biaya atau penurunan CTR yang perlu saya waspadai?',
    'Buat ringkasan performa harian untuk laporan manajemen.',
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB] dark:text-blue-400">
            <ShieldCheck className="w-4 h-4" />
            <span>
              Berbasis Data Aktual Live Meta Graph API · Tanpa Mengarang Angka
            </span>
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Asisten Analisis Performa Iklan Berbahasa Indonesia
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            AI membaca metrik aktual yang tersedia untuk mendeteksi kenaikan biaya, penurunan CTR, campaign terbaik, serta memberi rekomendasi optimasi. AI tidak akan pernah mengubah atau menjeda iklan tanpa persetujuan Anda.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunAnalysis}
          disabled={isAnalyzing}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className={`w-4 h-4 ${isAnalyzing ? 'animate-spin' : ''}`} />
          <span>{isAnalyzing ? 'Menganalisis Data...' : 'Jalankan Audit AI Sekarang'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left/Center: Structured Audit Output */}
        <div className="xl:col-span-2 space-y-5">
          {!activeAnalysis ? (
            <div className="p-10 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-center space-y-3">
              <Bot className="w-10 h-10 mx-auto text-slate-400" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Belum Ada Laporan Audit AI
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Klik tombol <strong>Jalankan Audit AI Sekarang</strong> di kanan atas untuk menganalisis performa campaign, biaya, CTR, dan konversi Anda secara mendalam.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Ringkasan Eksekutif · Mode {activeAnalysis.mode}
                  </span>
                  <span className="font-mono flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(activeAnalysis.timestamp).toLocaleString('id-ID')}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {activeAnalysis.summary}
                </p>
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white mb-1">
                    Ringkasan Performa Harian
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {activeAnalysis.dailySummary}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400">
                    <TrendingUp className="w-4 h-4" />
                    <span>Deteksi Kenaikan Biaya</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {activeAnalysis.costAlerts.length > 0 ? (
                      activeAnalysis.costAlerts.map((item, idx) => <li key={idx}>{item}</li>)
                    ) : (
                      <li>Tidak ada lonjakan biaya terdeteksi atau data belum tersedia.</li>
                    )}
                  </ul>
                </div>

                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-rose-600 dark:text-rose-400">
                    <TrendingDown className="w-4 h-4" />
                    <span>Deteksi Penurunan CTR</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {activeAnalysis.ctrAlerts.length > 0 ? (
                      activeAnalysis.ctrAlerts.map((item, idx) => <li key={idx}>{item}</li>)
                    ) : (
                      <li>CTR terpantau stabil atau data belum tersedia.</li>
                    )}
                  </ul>
                </div>

                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    <Award className="w-4 h-4" />
                    <span>Campaign Terbaik</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {activeAnalysis.topCampaigns.length > 0 ? (
                      activeAnalysis.topCampaigns.map((item, idx) => <li key={idx}>{item}</li>)
                    ) : (
                      <li>Data belum tersedia.</li>
                    )}
                  </ul>
                </div>

                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <AlertCircle className="w-4 h-4 text-amber-500" />
                    <span>Campaign Membutuhkan Evaluasi</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {activeAnalysis.evaluateCampaigns.length > 0 ? (
                      activeAnalysis.evaluateCampaigns.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))
                    ) : (
                      <li>Data belum tersedia.</li>
                    )}
                  </ul>
                </div>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5">
                <div className="text-xs font-bold text-[#2563EB] dark:text-blue-400">
                  Saran Optimasi (Untuk Ditinjau Pengguna)
                </div>
                <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 list-decimal pl-4">
                  {activeAnalysis.recommendations.map((rec, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {rec}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {analyses.length > 1 && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Riwayat Analisis Tersimpan
              </div>
              <div className="flex flex-wrap gap-2">
                {analyses.slice(0, 6).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors ${
                      activeAnalysis?.id === item.id
                        ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {item.mode} · {new Date(item.timestamp).toLocaleDateString('id-ID')}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Interactive AI Q&A */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col h-[600px]">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Tanya Jawab AI Ads Analyst
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Tanyakan metrik atau strategi dengan bahasa awam
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chatMessages.length === 0 ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pilih pertanyaan cepat atau ketik pertanyaan Anda di bawah:
                </p>
                <div className="space-y-1.5">
                  {quickQuestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSendChat(q)}
                      className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-xs text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-3 rounded-lg text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#2563EB] text-white ml-6'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 mr-4 whitespace-pre-line'
                  }`}
                >
                  <div>{msg.content}</div>
                  <div
                    className={`mt-1 text-[10px] font-mono ${
                      msg.role === 'user' ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {msg.timestamp}
                  </div>
                </div>
              ))
            )}
            {isChatting && (
              <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-500 dark:text-slate-400 mr-6">
                AI sedang menelaah data aktual...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Tulis pertanyaan tentang iklan Anda..."
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={isChatting || !chatInput.trim()}
              className="p-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
