import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Printer,
  Bell,
  CheckCheck,
  KeyRound,
  Plus,
  Trash2,
  Download,
  Upload,
  Shield,
  Check,
  Search,
  Activity,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AdCreativeRow,
  AdSetRow,
  AiAnalysisResponse,
  AppNotification,
  AuditLogEntry,
  BookingRecord,
  CampaignRow,
  DailySeriesPoint,
  DiscoveredMetaAccount,
  MetaBundleError,
  LeadRecord,
  MetaAccountPublic,
  WorkspaceSettings,
} from '../types';
import {
  AggregatedKpis,
  formatCurrency,
  formatNumber,
  formatPercent,
  groupSeriesByPeriod,
} from '../utils/metrics';

const safeReportNumber = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

interface ReportsViewProps {
  businessName: string;
  kpis: AggregatedKpis;
  campaigns: CampaignRow[];
  adsets: AdSetRow[];
  ads: AdCreativeRow[];
  dailySeries: DailySeriesPoint[];
  leads: LeadRecord[];
  bookings: BookingRecord[];
  latestAnalysis: AiAnalysisResponse | null;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  businessName,
  kpis,
  campaigns,
  adsets,
  ads,
  dailySeries,
  leads,
  bookings,
  latestAnalysis,
}) => {
  const [reportType, setReportType] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const periodRows = useMemo(
    () => groupSeriesByPeriod(dailySeries, reportType, kpis.currency),
    [dailySeries, reportType, kpis.currency]
  );
  const reportTypeLabel =
    reportType === 'daily' ? 'Harian' : reportType === 'weekly' ? 'Mingguan' : 'Bulanan';
  const reportPeriod =
    periodRows.length > 0
      ? `${periodRows[0].date} - ${periodRows[periodRows.length - 1].date}`
      : 'Data belum tersedia';
  const reportCampaigns = useMemo(
    () => [...campaigns].sort((a, b) => safeReportNumber(b.spend) - safeReportNumber(a.spend)),
    [campaigns]
  );

  // Period-over-Period comparison (Recent half vs Previous half of series)
  const periodComparison = useMemo(() => {
    const scoped = groupSeriesByPeriod(dailySeries, 'daily', kpis.currency);
    if (scoped.length < 2) return null;
    const mid = Math.floor(scoped.length / 2);
    const prev = scoped.slice(0, mid);
    const curr = scoped.slice(mid);
    const sum = (arr: DailySeriesPoint[], key: 'spend' | 'results' | 'linkClicks' | 'revenue') =>
      arr.reduce((s, r) => s + r[key], 0);
    const prevSpend = sum(prev, 'spend');
    const currSpend = sum(curr, 'spend');
    const prevRes = sum(prev, 'results');
    const currRes = sum(curr, 'results');
    const pct = (c: number, p: number) => (p > 0 ? ((c - p) / p) * 100 : 0);
    return {
      prevLabel: `${prev[0]?.date} – ${prev[prev.length - 1]?.date}`,
      currLabel: `${curr[0]?.date} – ${curr[curr.length - 1]?.date}`,
      prevSpend,
      currSpend,
      spendDelta: pct(currSpend, prevSpend),
      prevRes,
      currRes,
      resDelta: pct(currRes, prevRes),
    };
  }, [dailySeries, kpis.currency]);

  const handleExportExcel = () => {
    setExportFeedback(null);
    try {
      const generatedAt = new Date();
      const safeBusinessName = businessName.trim() || 'Meta Ads Monitor Pro';
      const wb = XLSX.utils.book_new();
      wb.Props = {
        Title: `Meta Ads Monitor Pro - Laporan ${reportTypeLabel}`,
        Subject: `Laporan performa ${reportPeriod}`,
        Author: safeBusinessName,
        CreatedDate: generatedAt,
      };

      const addSheet = (
        sheetName: string,
        title: string,
        headers: string[],
        rows: Array<Array<string | number>>,
        widths: number[],
        formats: Record<string, string> = {}
      ) => {
        const sheetRows =
          rows.length > 0
            ? rows
            : [headers.map((_, index) => (index === 0 ? 'Tidak ada data tersedia' : '-'))];
        const worksheet = XLSX.utils.aoa_to_sheet([
          [title],
          [
            `${safeBusinessName} | ${reportTypeLabel} | Periode ${reportPeriod} | ${kpis.currency} | Dibuat ${generatedAt.toLocaleString('id-ID')}`,
          ],
          [],
          headers,
          ...sheetRows,
        ]);
        const lastColumn = headers.length - 1;
        const lastColumnName = XLSX.utils.encode_col(lastColumn);
        const lastRowNumber = 4 + sheetRows.length;

        worksheet['!merges'] = [
          { s: { r: 0, c: 0 }, e: { r: 0, c: lastColumn } },
          { s: { r: 1, c: 0 }, e: { r: 1, c: lastColumn } },
        ];
        worksheet['!cols'] = widths.map((wch) => ({ wch }));
        worksheet['!rows'] = [{ hpt: 26 }, { hpt: 20 }, { hpt: 8 }, { hpt: 22 }];
        worksheet['!autofilter'] = {
          ref: `A4:${lastColumnName}${lastRowNumber}`,
        };
        worksheet['!margins'] = {
          left: 0.25,
          right: 0.25,
          top: 0.5,
          bottom: 0.5,
          header: 0.2,
          footer: 0.2,
        };

        sheetRows.forEach((row, rowIndex) => {
          row.forEach((value, columnIndex) => {
            if (typeof value !== 'number') return;
            const cell = worksheet[XLSX.utils.encode_cell({ r: rowIndex + 4, c: columnIndex })];
            if (cell) {
              cell.z = formats[headers[columnIndex]] || '#,##0.00';
            }
          });
        });
        XLSX.utils.book_append_sheet(wb, worksheet, sheetName);
      };

      const currencyFormats = {
        Spend: '#,##0.00',
        'Budget Harian': '#,##0.00',
        'Budget Lifetime': '#,##0.00',
        CPC: '#,##0.00',
        CPM: '#,##0.00',
        'Cost / Result': '#,##0.00',
        'Pendapatan Meta': '#,##0.00',
        'Booking Revenue': '#,##0.00',
        'Cost / Booking': '#,##0.00',
        Nominal: '#,##0.00',
        Revenue: '#,##0.00',
      };
      const countFormats = {
        Reach: '#,##0',
        Impressions: '#,##0',
        'Total Clicks': '#,##0',
        'Link Clicks': '#,##0',
        Results: '#,##0',
        Frequency: '0.00',
        'CTR (%)': '0.00"%"',
        ROAS: '0.00"x"',
      };

      addSheet(
        'Ringkasan KPI',
        'RINGKASAN KPI',
        ['Metrik', 'Nilai'],
        [
          ['Periode', reportPeriod],
          ['Sumber Data', 'Meta Marketing API'],
          ['Mata Uang', kpis.currency],
          ['Total Ad Spend', safeReportNumber(kpis.totalSpend)],
          ['Total Budget', safeReportNumber(kpis.totalBudget)],
          ['Reach', safeReportNumber(kpis.totalReach)],
          ['Impressions', safeReportNumber(kpis.totalImpressions)],
          ['Frequency', safeReportNumber(kpis.frequency)],
          ['Link Clicks', safeReportNumber(kpis.totalLinkClicks)],
          ['CTR (%)', safeReportNumber(kpis.ctr)],
          ['CPC', safeReportNumber(kpis.cpc)],
          ['CPM', safeReportNumber(kpis.cpm)],
          ['Results', safeReportNumber(kpis.totalResults)],
          ['Cost / Result', safeReportNumber(kpis.costPerResult)],
          ['Jumlah Booking', safeReportNumber(kpis.bookingCount)],
          ['Booking Revenue', safeReportNumber(kpis.bookingRevenue)],
          ['Cost / Booking', safeReportNumber(kpis.costPerBooking)],
          ['CRM ROAS', safeReportNumber(kpis.crmRoas)],
        ],
        [28, 42],
        { Nilai: '#,##0.00' }
      );

      addSheet(
        'Campaigns',
        'KINERJA CAMPAIGN',
        [
          'Campaign', 'Akun', 'ID Akun', 'ID Campaign', 'Status', 'Objective', 'Mata Uang',
          'Budget Harian', 'Budget Lifetime', 'Spend', 'Reach', 'Impressions', 'Frequency',
          'Total Clicks', 'Link Clicks', 'CTR (%)', 'CPC', 'CPM', 'Results', 'Cost / Result',
          'Pendapatan Meta', 'ROAS',
        ],
        campaigns.map((c) => [
          c.name, c.accountName, c.accountId, c.id, c.effectiveStatus, c.objective, c.currency,
          safeReportNumber(c.dailyBudget), safeReportNumber(c.lifetimeBudget), safeReportNumber(c.spend),
          safeReportNumber(c.reach), safeReportNumber(c.impressions), safeReportNumber(c.frequency),
          safeReportNumber(c.clicks), safeReportNumber(c.linkClicks), safeReportNumber(c.ctr),
          safeReportNumber(c.cpc), safeReportNumber(c.cpm), safeReportNumber(c.results),
          safeReportNumber(c.costPerResult), safeReportNumber(c.revenue), safeReportNumber(c.roas),
        ]),
        [32, 20, 22, 24, 16, 20, 12, 16, 16, 16, 14, 14, 12, 14, 14, 12, 14, 14, 12, 16, 18, 12],
        { ...currencyFormats, ...countFormats }
      );

      addSheet(
        'Ad Sets',
        'KINERJA AD SET',
        [
          'Ad Set', 'Campaign', 'Akun', 'ID Ad Set', 'ID Campaign', 'Status', 'Lokasi', 'Usia',
          'Placement', 'Mata Uang', 'Budget Harian', 'Budget Lifetime', 'Spend', 'Reach',
          'Impressions', 'Frequency', 'Total Clicks', 'Link Clicks', 'CTR (%)', 'CPC', 'CPM',
          'Results', 'Cost / Result',
        ],
        adsets.map((a) => [
          a.name, a.campaignName, a.accountName, a.id, a.campaignId, a.effectiveStatus,
          a.targetingLocation, a.targetingAge, a.placement, a.currency, safeReportNumber(a.dailyBudget),
          safeReportNumber(a.lifetimeBudget), safeReportNumber(a.spend), safeReportNumber(a.reach),
          safeReportNumber(a.impressions), safeReportNumber(a.frequency), safeReportNumber(a.clicks),
          safeReportNumber(a.linkClicks), safeReportNumber(a.ctr), safeReportNumber(a.cpc),
          safeReportNumber(a.cpm), safeReportNumber(a.results), safeReportNumber(a.costPerResult),
        ]),
        [30, 30, 20, 22, 22, 16, 20, 14, 22, 12, 16, 16, 16, 14, 14, 12, 14, 14, 12, 14, 14, 12, 16],
        { ...currencyFormats, ...countFormats }
      );

      addSheet(
        'Ads Creative',
        'KINERJA MATERI IKLAN',
        [
          'Iklan', 'Tipe', 'Akun', 'Campaign', 'Ad Set', 'ID Iklan', 'Status', 'Headline',
          'Teks Iklan', 'Call to Action', 'Mata Uang', 'Spend', 'Reach', 'Impressions',
          'Total Clicks', 'Link Clicks', 'CTR (%)', 'CPC', 'CPM', 'Results', 'Cost / Result',
          'Pendapatan Meta', 'ROAS',
        ],
        ads.map((ad) => [
          ad.name, ad.creativeType, ad.accountName, ad.campaignName, ad.adSetName, ad.id,
          ad.effectiveStatus, ad.headline, ad.bodyText, ad.callToAction, ad.currency,
          safeReportNumber(ad.spend), safeReportNumber(ad.reach), safeReportNumber(ad.impressions),
          safeReportNumber(ad.clicks), safeReportNumber(ad.linkClicks), safeReportNumber(ad.ctr),
          safeReportNumber(ad.cpc), safeReportNumber(ad.cpm), safeReportNumber(ad.results),
          safeReportNumber(ad.costPerResult), safeReportNumber(ad.revenue), safeReportNumber(ad.roas),
        ]),
        [30, 14, 20, 30, 30, 22, 16, 28, 42, 18, 12, 16, 14, 14, 14, 14, 12, 14, 14, 12, 16, 18, 12],
        { ...currencyFormats, ...countFormats }
      );

      addSheet(
        `Tren ${reportTypeLabel}`,
        `TREN PERFORMA ${reportTypeLabel.toUpperCase()}`,
        [
          'Periode', 'Mata Uang', 'Spend', 'Revenue Meta', 'Reach', 'Impressions', 'Frequency',
          'Total Clicks', 'Link Clicks', 'CTR (%)', 'CPC', 'CPM', 'Results', 'ROAS',
        ],
        periodRows.map((row) => [
          row.date, row.currency, safeReportNumber(row.spend), safeReportNumber(row.revenue),
          safeReportNumber(row.reach), safeReportNumber(row.impressions),
          safeReportNumber(row.reach) > 0
            ? safeReportNumber(row.impressions) / safeReportNumber(row.reach)
            : 0,
          safeReportNumber(row.clicks), safeReportNumber(row.linkClicks), safeReportNumber(row.ctr),
          safeReportNumber(row.cpc), safeReportNumber(row.cpm), safeReportNumber(row.results),
          safeReportNumber(row.roas),
        ]),
        [18, 12, 16, 18, 14, 14, 12, 14, 14, 12, 14, 14, 12, 12],
        { ...currencyFormats, ...countFormats, 'Revenue Meta': '#,##0.00' }
      );

      addSheet(
        'Leads Tersimpan',
        'LEADS TERSIMPAN',
        ['Nama', 'WhatsApp', 'Campaign', 'Status', 'Estimasi Nilai', 'Mata Uang', 'Tanggal Masuk'],
        leads.map((l) => [
          l.name, l.whatsapp, l.campaignName, l.status, safeReportNumber(l.estimatedValue),
          l.currency, l.createdAt,
        ]),
        [24, 20, 32, 18, 18, 12, 24],
        { 'Estimasi Nilai': '#,##0.00' }
      );

      addSheet(
        'Bookings Revenue',
        'BOOKING & REVENUE',
        ['Tanggal', 'Pelanggan', 'Layanan', 'Campaign', 'Status Bayar', 'Nominal', 'Mata Uang'],
        bookings.map((b) => [
          b.bookingDate, b.customerName, b.serviceName, b.campaignName, b.paymentStatus,
          safeReportNumber(b.amount), b.currency,
        ]),
        [18, 24, 24, 32, 18, 18, 12],
        { Nominal: '#,##0.00' }
      );

      XLSX.writeFile(
        wb,
        `META_ADS_MONITOR_PRO_${reportType}_${generatedAt.toLocaleDateString('sv-SE')}.xlsx`,
        { compression: true }
      );
      setExportFeedback({ type: 'success', message: 'File Excel berhasil dibuat dan siap digunakan.' });
    } catch (error) {
      console.error('Gagal mengekspor laporan Excel.', error);
      setExportFeedback({
        type: 'error',
        message: `Gagal membuat Excel: ${error instanceof Error ? error.message : 'Terjadi kesalahan yang tidak diketahui.'}`,
      });
    }
  };

  const handleExportPdf = () => {
    setExportFeedback(null);
    try {
      const generatedAt = new Date();
      const safeBusinessName = businessName.trim() || 'Meta Ads Monitor Pro';
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const reportSubtitle = `${reportTypeLabel} | Periode ${reportPeriod} | Mata uang ${kpis.currency}`;

      doc.setProperties({
        title: `Laporan Meta Ads ${reportTypeLabel}`,
        subject: `Performa iklan ${reportPeriod}`,
        author: safeBusinessName,
        creator: 'Meta Ads Monitor Pro',
      });

      const drawPageHeader = () => {
        doc.setFillColor(11, 22, 40);
        doc.rect(0, 0, pageWidth, 24, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text(safeBusinessName.slice(0, 80), 14, 9);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.text(`Laporan Performa Iklan | ${reportSubtitle}`, 14, 17);
      };

      let hasAddedSection = false;
      const addPdfSection = (
        title: string,
        headers: string[],
        rows: Array<Array<string | number>>,
        fontSize = 7
      ) => {
        if (hasAddedSection) doc.addPage();
        hasAddedSection = true;
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(title, 14, 32);

        const body =
          rows.length > 0
            ? rows
            : [headers.map((_, index) => (index === 0 ? 'Tidak ada data tersedia' : '-'))];
        autoTable(doc, {
          startY: 37,
          head: [headers],
          body,
          margin: { top: 29, right: 12, bottom: 17, left: 12 },
          styles: {
            font: 'helvetica',
            fontSize,
            cellPadding: 2,
            overflow: 'linebreak',
            valign: 'middle',
            lineColor: [221, 228, 238],
            lineWidth: 0.1,
          },
          headStyles: {
            fillColor: [37, 99, 235],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
          },
          alternateRowStyles: { fillColor: [245, 248, 252] },
          rowPageBreak: 'auto',
          didDrawPage: drawPageHeader,
        });
      };

      addPdfSection('Ringkasan KPI Utama', ['Metrik', 'Nilai', 'Metrik', 'Nilai'], [
        [
          'Total Ad Spend',
          formatCurrency(safeReportNumber(kpis.totalSpend), kpis.currency),
          'Budget Aktif',
          formatCurrency(safeReportNumber(kpis.totalBudget), kpis.currency),
        ],
        [
          'Reach / Impressions',
          `${formatNumber(safeReportNumber(kpis.totalReach))} / ${formatNumber(safeReportNumber(kpis.totalImpressions))}`,
          'Frequency',
          `${safeReportNumber(kpis.frequency).toFixed(2)}x`,
        ],
        [
          'Link Clicks / CTR',
          `${formatNumber(safeReportNumber(kpis.totalLinkClicks))} / ${formatPercent(safeReportNumber(kpis.ctr))}`,
          'CPC / CPM',
          `${formatCurrency(safeReportNumber(kpis.cpc), kpis.currency)} / ${formatCurrency(safeReportNumber(kpis.cpm), kpis.currency)}`,
        ],
        [
          'Results / Cost per Result',
          `${formatNumber(safeReportNumber(kpis.totalResults))} / ${kpis.totalResults > 0 ? formatCurrency(safeReportNumber(kpis.costPerResult), kpis.currency) : '-'}`,
          'Booking / Revenue',
          `${formatNumber(safeReportNumber(kpis.bookingCount))} / ${formatCurrency(safeReportNumber(kpis.bookingRevenue), kpis.currency)}`,
        ],
        [
          'Cost per Booking',
          kpis.bookingCount > 0 ? formatCurrency(safeReportNumber(kpis.costPerBooking), kpis.currency) : '-',
          'Booking ROAS',
          `${safeReportNumber(kpis.crmRoas).toFixed(2)}x`,
        ],
      ],
      9);

      addPdfSection(
        `Tren Performa ${reportTypeLabel}`,
        ['Periode', 'Spend', 'Impressions', 'Link Clicks', 'CTR', 'CPC', 'Results', 'Revenue Meta'],
        periodRows.map((row) => [
          row.date,
          formatCurrency(safeReportNumber(row.spend), row.currency),
          formatNumber(safeReportNumber(row.impressions)),
          formatNumber(safeReportNumber(row.linkClicks)),
          formatPercent(safeReportNumber(row.ctr)),
          formatCurrency(safeReportNumber(row.cpc), row.currency),
          formatNumber(safeReportNumber(row.results)),
          formatCurrency(safeReportNumber(row.revenue), row.currency),
        ])
      );

      addPdfSection(
        'Performa Campaign',
        ['Campaign', 'Ad Account', 'Status', 'Objective', 'Budget', 'Spend', 'Impressions', 'Link Clicks', 'CTR', 'Results', 'Cost / Result', 'ROAS'],
        reportCampaigns.map((c) => [
          c.name,
          c.accountName,
          c.effectiveStatus,
          c.objective,
          c.dailyBudget > 0
            ? `${formatCurrency(safeReportNumber(c.dailyBudget), c.currency)} / hari`
            : c.lifetimeBudget > 0
            ? `${formatCurrency(safeReportNumber(c.lifetimeBudget), c.currency)} lifetime`
            : '-',
          formatCurrency(safeReportNumber(c.spend), c.currency),
          formatNumber(safeReportNumber(c.impressions)),
          formatNumber(safeReportNumber(c.linkClicks)),
          formatPercent(safeReportNumber(c.ctr)),
          formatNumber(safeReportNumber(c.results)),
          c.results > 0 ? formatCurrency(safeReportNumber(c.costPerResult), c.currency) : '-',
          `${safeReportNumber(c.roas).toFixed(2)}x`,
        ]),
        6.5
      );

      addPdfSection(
        'Performa Ad Set',
        ['Ad Set', 'Campaign', 'Ad Account', 'Status', 'Targeting', 'Placement', 'Budget', 'Spend', 'CTR', 'Results', 'Cost / Result'],
        adsets.map((a) => [
          a.name,
          a.campaignName,
          a.accountName,
          a.effectiveStatus,
          `${a.targetingLocation} | ${a.targetingAge}`,
          a.placement,
          a.dailyBudget > 0
            ? `${formatCurrency(safeReportNumber(a.dailyBudget), a.currency)} / hari`
            : a.lifetimeBudget > 0
            ? `${formatCurrency(safeReportNumber(a.lifetimeBudget), a.currency)} lifetime`
            : '-',
          formatCurrency(safeReportNumber(a.spend), a.currency),
          formatPercent(safeReportNumber(a.ctr)),
          formatNumber(safeReportNumber(a.results)),
          a.results > 0 ? formatCurrency(safeReportNumber(a.costPerResult), a.currency) : '-',
        ]),
        6.5
      );

      addPdfSection(
        'Performa Materi Iklan',
        ['Iklan', 'Campaign / Ad Set', 'Ad Account', 'Status', 'Tipe', 'Spend', 'Impressions', 'Link Clicks', 'CTR', 'Results', 'Cost / Result'],
        ads.map((ad) => [
          ad.name,
          `${ad.campaignName} / ${ad.adSetName}`,
          ad.accountName,
          ad.effectiveStatus,
          ad.creativeType,
          formatCurrency(safeReportNumber(ad.spend), ad.currency),
          formatNumber(safeReportNumber(ad.impressions)),
          formatNumber(safeReportNumber(ad.linkClicks)),
          formatPercent(safeReportNumber(ad.ctr)),
          formatNumber(safeReportNumber(ad.results)),
          ad.results > 0 ? formatCurrency(safeReportNumber(ad.costPerResult), ad.currency) : '-',
        ]),
        6.5
      );

      addPdfSection(
        'Ringkasan AI Ads Analyst',
        ['Analisis'],
        [[latestAnalysis?.summary || 'Belum ada ringkasan AI tersimpan untuk periode ini.']],
        9
      );

      const totalPages = doc.getNumberOfPages();
      for (let page = 1; page <= totalPages; page += 1) {
        doc.setPage(page);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `${safeBusinessName} | Dicetak ${generatedAt.toLocaleString('id-ID')}`,
          12,
          pageHeight - 8
        );
        doc.text(`Halaman ${page} dari ${totalPages}`, pageWidth - 12, pageHeight - 8, {
          align: 'right',
        });
      }

      doc.save(`Laporan_MetaAds_${reportType}_${generatedAt.toLocaleDateString('sv-SE')}.pdf`);
      setExportFeedback({ type: 'success', message: 'File PDF siap cetak berhasil dibuat.' });
    } catch (error) {
      console.error('Gagal mengekspor laporan PDF.', error);
      setExportFeedback({
        type: 'error',
        message: `Gagal membuat PDF: ${error instanceof Error ? error.message : 'Terjadi kesalahan yang tidak diketahui.'}`,
      });
    }
  };

  const handlePrint = () => {
    setExportFeedback(null);
    try {
      window.print();
      setExportFeedback({ type: 'success', message: 'Dialog cetak telah dibuka.' });
    } catch (error) {
      console.error('Gagal membuka dialog cetak laporan.', error);
      setExportFeedback({
        type: 'error',
        message: `Gagal membuka dialog cetak: ${error instanceof Error ? error.message : 'Terjadi kesalahan yang tidak diketahui.'}`,
      });
    }
  };

  return (
    <div id="report-print-area" className="report-print-area space-y-5">
      {/* Controls */}
      <div className="no-print p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {(
            [
              ['daily', 'Laporan Harian'],
              ['weekly', 'Laporan Mingguan'],
              ['monthly', 'Laporan Bulanan'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setReportType(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                reportType === key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A1628] hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak
          </button>
        </div>
      </div>

      {exportFeedback && (
        <div
          role={exportFeedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`no-print flex items-start gap-2 rounded-lg border px-4 py-3 text-xs ${
            exportFeedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
          }`}
        >
          {exportFeedback.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{exportFeedback.message}</span>
        </div>
      )}

      <section className="report-card report-hero rounded-xl border border-slate-200 dark:border-slate-800 bg-gradient-to-r from-[#0A1628] via-[#13294B] to-[#1E3A8A] p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-blue-200">
              Meta Ads Monitor Pro · Laporan Resmi
            </div>
            <h2 className="mt-1 text-xl font-bold">{reportTypeLabel} Performance Report</h2>
            <p className="mt-1 text-sm text-blue-100">{businessName.trim() || 'Meta Ads Monitor Pro'}</p>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
            <div>
              <div className="text-blue-200">Periode data</div>
              <div className="mt-0.5 font-semibold">{reportPeriod}</div>
            </div>
            <div>
              <div className="text-blue-200">Mata uang</div>
              <div className="mt-0.5 font-semibold">{kpis.currency}</div>
            </div>
            <div>
              <div className="text-blue-200">Campaign</div>
              <div className="mt-0.5 font-semibold">{campaigns.length}</div>
            </div>
            <div>
              <div className="text-blue-200">Dibuat</div>
              <div className="mt-0.5 font-semibold">{new Date().toLocaleString('id-ID')}</div>
            </div>
          </div>
        </div>
      </section>

      <section className="report-card grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          ['Total Ad Spend', formatCurrency(kpis.totalSpend, kpis.currency)],
          ['Budget Aktif', formatCurrency(kpis.totalBudget, kpis.currency)],
          ['Impressions', formatNumber(kpis.totalImpressions)],
          ['Link Clicks', formatNumber(kpis.totalLinkClicks)],
          ['CTR', formatPercent(kpis.ctr)],
          ['Results', formatNumber(kpis.totalResults)],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {label}
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
              {value}
            </div>
          </div>
        ))}
      </section>

      {/* Period Comparison */}
      {periodComparison && (
        <div className="report-card report-section p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-3">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Perbandingan Periode
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 space-y-1">
              <div className="text-slate-500 dark:text-slate-400">
                Periode Berjalan ({periodComparison.currLabel}) vs Sebelumnya ({periodComparison.prevLabel})
              </div>
              <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                Spend: {formatCurrency(periodComparison.currSpend, kpis.currency)}{' '}
                <span
                  className={`text-xs ml-2 ${
                    periodComparison.spendDelta >= 0 ? 'text-amber-600' : 'text-emerald-600'
                  }`}
                >
                  ({periodComparison.spendDelta >= 0 ? '+' : ''}
                  {periodComparison.spendDelta.toFixed(1)}%)
                </span>
              </div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 space-y-1">
              <div className="text-slate-500 dark:text-slate-400">Perubahan Results</div>
              <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                Results: {formatNumber(periodComparison.currRes)} vs {formatNumber(periodComparison.prevRes)}{' '}
                <span
                  className={`text-xs ml-2 ${
                    periodComparison.resDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  ({periodComparison.resDelta >= 0 ? '+' : ''}
                  {periodComparison.resDelta.toFixed(1)}%)
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI Summary Block */}
      <div className="report-card report-section p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2">
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Ringkasan AI Ads Analyst
        </h3>
        <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {latestAnalysis
            ? latestAnalysis.summary
            : 'Belum ada ringkasan AI tersimpan. Jalankan Audit AI di menu AI Ads Analyst untuk menyertakan ringkasan otomatis di laporan PDF.'}
        </p>
      </div>

      {/* Period Table */}
      <div className="report-card report-table rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-3 px-4">Periode</th>
                <th className="py-3 px-4 text-right">Spend</th>
                <th className="py-3 px-4 text-right">Reach</th>
                <th className="py-3 px-4 text-right">Impressions</th>
                <th className="py-3 px-4 text-right">Link Clicks</th>
                <th className="py-3 px-4 text-right">CTR</th>
                <th className="py-3 px-4 text-right">CPC</th>
                <th className="py-3 px-4 text-right">CPM</th>
                <th className="py-3 px-4 text-right">Results</th>
                <th className="py-3 px-4 text-right">Revenue Meta</th>
                <th className="py-3 px-4 text-right">ROAS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {periodRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Data periode belum tersedia.
                  </td>
                </tr>
              ) : (
                periodRows.map((row) => (
                  <tr key={row.date}>
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-white">
                      {row.date}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(row.spend, kpis.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(row.reach)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(row.impressions)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(row.linkClicks)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatPercent(row.ctr)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(row.cpc, kpis.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(row.cpm, kpis.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatNumber(row.results)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {row.revenue > 0 ? formatCurrency(row.revenue, kpis.currency) : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {row.roas > 0 ? `${row.roas.toFixed(2)}x` : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <section className="report-card report-table overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Performa Campaign
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Semua campaign yang tersedia, diurutkan berdasarkan belanja iklan.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {reportCampaigns.length} campaign
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Campaign / Ad Account</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Objective</th>
                <th className="py-3 px-4 text-right">Budget</th>
                <th className="py-3 px-4 text-right">Spend</th>
                <th className="py-3 px-4 text-right">Reach</th>
                <th className="py-3 px-4 text-right">Link Clicks</th>
                <th className="py-3 px-4 text-right">CTR</th>
                <th className="py-3 px-4 text-right">Results</th>
                <th className="py-3 px-4 text-right">Cost / Result</th>
                <th className="py-3 px-4 text-right">ROAS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {reportCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Campaign belum tersedia. Sinkronkan akun Meta untuk memuat laporan terbaru.
                  </td>
                </tr>
              ) : (
                reportCampaigns.map((campaign) => (
                  <tr key={campaign.id} className="report-row hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4">
                      <div className="max-w-[260px] truncate font-semibold text-slate-900 dark:text-white" title={campaign.name}>
                        {campaign.name}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {campaign.accountName} · {campaign.currency}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">{campaign.effectiveStatus}</td>
                    <td className="py-2.5 px-4">{campaign.objective.replace('OUTCOME_', '')}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {campaign.dailyBudget > 0
                        ? `${formatCurrency(campaign.dailyBudget, campaign.currency)} / hari`
                        : campaign.lifetimeBudget > 0
                        ? `${formatCurrency(campaign.lifetimeBudget, campaign.currency)} lifetime`
                        : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(campaign.spend, campaign.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(campaign.reach)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(campaign.linkClicks)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatPercent(campaign.ctr)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(campaign.results)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {campaign.results > 0
                        ? formatCurrency(campaign.costPerResult, campaign.currency)
                        : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {campaign.roas > 0 ? `${campaign.roas.toFixed(2)}x` : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="print-only hidden text-[10px] text-slate-500">
        Laporan dibuat otomatis oleh Meta Ads Monitor Pro. Angka mengikuti data Meta Insights dan mata uang pada setiap akun.
      </div>
    </div>
  );
};

interface NotificationsViewProps {
  notifications: AppNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onMarkRead,
  onMarkAllRead,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const visible = notifications.filter((n) => (filter === 'unread' ? !n.read : true));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              filter === 'all'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Semua ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              filter === 'unread'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Belum Dibaca ({notifications.filter((n) => !n.read).length})
          </button>
        </div>

        <button
          type="button"
          onClick={onMarkAllRead}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <CheckCheck className="w-3.5 h-3.5" />
          Tandai Semua Dibaca
        </button>
      </div>

      <div className="space-y-3">
        {visible.length === 0 ? (
          <div className="p-10 text-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-xs text-slate-500 dark:text-slate-400">
            <Bell className="w-7 h-7 mx-auto mb-2 text-slate-400" />
            Tidak ada notifikasi peringatan saat ini.
          </div>
        ) : (
          visible.map((notif) => (
            <div
              key={notif.id}
              className={`p-4 rounded-xl border bg-white dark:bg-[#0F172A] flex items-start justify-between gap-4 ${
                notif.read
                  ? 'border-slate-200 dark:border-slate-800 opacity-75'
                  : 'border-blue-300 dark:border-blue-800'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`font-bold ${
                      notif.severity === 'critical'
                        ? 'text-rose-600 dark:text-rose-400'
                        : notif.severity === 'warning'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {notif.severity === 'critical'
                      ? 'KRITIS'
                      : notif.severity === 'warning'
                      ? 'PERINGATAN'
                      : 'INFO'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {new Date(notif.timestamp).toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {notif.title}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{notif.message}</p>
              </div>
              {!notif.read && (
                <button
                  type="button"
                  onClick={() => onMarkRead(notif.id)}
                  className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap shrink-0"
                >
                  Tandai Dibaca
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

interface SettingsViewProps {
  settings: WorkspaceSettings;
  onSaveSettings: (next: WorkspaceSettings) => void;
  accounts: MetaAccountPublic[];
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncErrors: MetaBundleError[];
  bannerError: string | null;
  onRefreshAccounts: () => Promise<void>;
  auditLogs: AuditLogEntry[];
  onWorkspaceRestored: () => Promise<void>;
  onOpenMultiTokenModal?: () => void;
  onLogoutSession?: () => void;
  systemNotificationPermission: NotificationPermission | 'unsupported';
  systemNotificationError: string | null;
  onRequestSystemNotifications: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSaveSettings,
  accounts,
  isSyncing,
  lastSyncedAt,
  syncErrors,
  bannerError,
  onRefreshAccounts,
  auditLogs,
  onWorkspaceRestored,
  onOpenMultiTokenModal,
  onLogoutSession,
  systemNotificationPermission,
  systemNotificationError,
  onRequestSystemNotifications,
}) => {
  const [localSettings, setLocalSettings] = useState<WorkspaceSettings>(settings);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [systemStatus, setSystemStatus] = useState<{
    mode: string;
    uptimeSeconds: number;
    accountCount: number;
    geminiConfigured: boolean;
    geminiModel: string;
    checkedAt: string;
  } | null>(null);
  const [systemStatusLoading, setSystemStatusLoading] = useState(false);
  const [systemStatusError, setSystemStatusError] = useState<string | null>(null);

  // Meta Token Discovery & Manual Connect
  const [discoverToken, setDiscoverToken] = useState('');
  const [discoveredList, setDiscoveredList] = useState<DiscoveredMetaAccount[]>([]);
  const [selectedDiscoverIds, setSelectedDiscoverIds] = useState<Set<string>>(new Set());
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [metaMsg, setMetaMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [manualId, setManualId] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualToken, setManualToken] = useState('');
  const [tokenValidationMap, setTokenValidationMap] = useState<
    Record<string, { valid: boolean; expired: boolean; error: string | null }>
  >({});
  const [validatingTokens, setValidatingTokens] = useState(false);
  const [refreshAccountId, setRefreshAccountId] = useState<string | null>(null);
  const [refreshTokenValue, setRefreshTokenValue] = useState('');

  const checkSystemStatus = useCallback(async () => {
    setSystemStatusLoading(true);
    setSystemStatusError(null);
    try {
      const [healthResponse, aiResponse] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/ai/status'),
      ]);
      const health = await healthResponse.json();
      const ai = await aiResponse.json();
      if (!healthResponse.ok || health.status !== 'ok') {
        throw new Error(health.error || 'Server aplikasi tidak memberikan status sehat.');
      }
      if (
        !aiResponse.ok ||
        typeof ai.configured !== 'boolean' ||
        typeof ai.model !== 'string'
      ) {
        throw new Error(ai.error || 'Status layanan Gemini tidak dapat dibaca.');
      }
      if (
        typeof health.mode !== 'string' ||
        typeof health.uptimeSeconds !== 'number' ||
        typeof health.accountCount !== 'number'
      ) {
        throw new Error('Informasi diagnostik server tidak lengkap.');
      }
      setSystemStatus({
        mode: health.mode,
        uptimeSeconds: health.uptimeSeconds,
        accountCount: health.accountCount,
        geminiConfigured: ai.configured,
        geminiModel: ai.model,
        checkedAt: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
    } catch (err) {
      setSystemStatusError(
        err instanceof Error ? err.message : 'Pemeriksaan status sistem gagal.'
      );
    } finally {
      setSystemStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkSystemStatus();
  }, [checkSystemStatus]);

  const handleSavePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(localSettings);
    setSavedNotice('Pengaturan berhasil disimpan ke database lokal terstruktur.');
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const handleValidateTokens = async () => {
    setValidatingTokens(true);
    setMetaMsg(null);
    try {
      const resp = await fetch('/api/accounts/validate');
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal memeriksa validitas token.');
      const nextMap: Record<string, { valid: boolean; expired: boolean; error: string | null }> = {};
      let invalidCount = 0;
      for (const item of json.results || []) {
        nextMap[item.accountId] = {
          valid: Boolean(item.valid),
          expired: Boolean(item.expired),
          error: item.error || null,
        };
        if (!item.valid) invalidCount += 1;
      }
      setTokenValidationMap(nextMap);
      setMetaMsg({
        type: invalidCount === 0 ? 'ok' : 'err',
        text:
          invalidCount === 0
            ? 'Semua token Ad Account terhubung aktif dan valid.'
            : `${invalidCount} akun memerlukan pembaruan token. Klik "Perbarui Token" di samping akun.`,
      });
    } catch (err) {
      setMetaMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memeriksa token.',
      });
    } finally {
      setValidatingTokens(false);
    }
  };

  const handleRefreshAccountToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refreshAccountId || refreshTokenValue.trim().length < 20) return;
    setMetaMsg(null);
    try {
      const resp = await fetch('/api/accounts/refresh-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          accountId: refreshAccountId,
          token: refreshTokenValue.trim(),
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) {
        throw new Error(json.error || 'Gagal memperbarui token.');
      }
      setMetaMsg({
        type: 'ok',
        text: `Token untuk ${json.updatedCount} akun berhasil diperbarui tanpa keluar sesi.`,
      });
      setRefreshAccountId(null);
      setRefreshTokenValue('');
      setTokenValidationMap({});
      await onRefreshAccounts();
    } catch (err) {
      setMetaMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui token.',
      });
    }
  };

  const handleDiscover = async () => {
    if (!discoverToken.trim()) return;
    setDiscoverLoading(true);
    setMetaMsg(null);
    try {
      const resp = await fetch('/api/accounts/discover', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ token: discoverToken.trim() }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) throw new Error(json.error || 'Gagal mendeteksi akun.');
      setDiscoveredList(json.discovered || []);
      setSelectedDiscoverIds(new Set((json.discovered || []).map((a: DiscoveredMetaAccount) => a.id)));
      setMetaMsg({
        type: 'ok',
        text: `Berhasil mendeteksi ${json.discovered?.length || 0} Ad Account milik ${json.profileName}.`,
      });
    } catch (err) {
      setMetaMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mendeteksi Ad Account.',
      });
    } finally {
      setDiscoverLoading(false);
    }
  };

  const handleBatchConnect = async () => {
    const selected = discoveredList
      .filter((d) => selectedDiscoverIds.has(d.id))
      .map((d) => ({ accountId: d.id, name: d.name }));
    if (selected.length === 0) return;
    setDiscoverLoading(true);
    setMetaMsg(null);
    try {
      const resp = await fetch('/api/accounts/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ token: discoverToken.trim(), accounts: selected }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) throw new Error(json.error || 'Gagal menghubungkan akun.');
      setMetaMsg({
        type: 'ok',
        text: `${json.addedCount} Ad Account berhasil dienkripsi (AES-256-GCM) & dihubungkan.`,
      });
      setDiscoverToken('');
      setDiscoveredList([]);
      await onRefreshAccounts();
    } catch (err) {
      setMetaMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal batch connect.',
      });
    } finally {
      setDiscoverLoading(false);
    }
  };

  const handleManualConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setMetaMsg(null);
    try {
      const resp = await fetch('/api/accounts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          accountId: manualId.trim(),
          name: manualName.trim(),
          token: manualToken.trim(),
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) throw new Error(json.error || 'Gagal menambahkan akun.');
      setManualId('');
      setManualName('');
      setManualToken('');
      setMetaMsg({ type: 'ok', text: 'Ad Account berhasil diverifikasi dan disimpan di server.' });
      await onRefreshAccounts();
    } catch (err) {
      setMetaMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghubungkan Ad Account.',
      });
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    setMetaMsg(null);
    try {
      const resp = await fetch(`/api/accounts/${encodeURIComponent(accountId)}`, {
        method: 'DELETE',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const json = await resp.json();
      if (!resp.ok || json.error) throw new Error(json.error || 'Gagal menghapus akun.');
      await onRefreshAccounts();
    } catch (err) {
      setMetaMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus akun.',
      });
    }
  };

  const handleExportBackup = async () => {
    const resp = await fetch('/api/backup/export');
    const json = await resp.json();
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meta_ads_monitor_pro_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const resp = await fetch('/api/backup/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ workspace: parsed.workspace || parsed }),
      });
      if (!resp.ok) throw new Error('Backup gagal dipulihkan.');
      await onWorkspaceRestored();
      setSavedNotice('Database berhasil dipulihkan dari file backup.');
    } catch (err) {
      setMetaMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'File backup tidak valid.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB] dark:text-blue-400">
              <Activity className="w-4 h-4" />
              Status langsung &amp; panduan awal
            </div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
              Pusat Status &amp; Panduan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Ringkasan ini membantu membedakan masalah koneksi, token, dan data yang memang belum tersedia.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void checkSystemStatus()}
            disabled={systemStatusLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${systemStatusLoading ? 'animate-spin' : ''}`} />
            {systemStatusLoading ? 'Memeriksa...' : 'Periksa Status'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              SERVER APLIKASI
            </div>
            <div className="flex items-center gap-1.5 mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {systemStatus ? (
                <><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Berjalan</>
              ) : (
                <><AlertCircle className="w-4 h-4 text-amber-500" /> Belum diperiksa</>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {systemStatus
                ? `${systemStatus.mode === 'production' ? 'Produksi' : 'Development'} · ${systemStatus.uptimeSeconds < 60 ? 'baru aktif' : `${Math.floor(systemStatus.uptimeSeconds / 3600)}j ${Math.floor((systemStatus.uptimeSeconds % 3600) / 60)}m aktif`}`
                : 'Tekan Periksa Status untuk mengecek server.'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              META ADS
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {systemStatus ? `${systemStatus.accountCount} akun terhubung` : `${accounts.length} akun terhubung`}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {isSyncing
                ? 'Sinkronisasi sedang berjalan.'
                : bannerError
                  ? 'Sinkronisasi terakhir gagal; lihat pesan di bagian atas aplikasi.'
                  : syncErrors.length > 0
                    ? `${syncErrors.length} akun mengalami kendala sinkronisasi.`
                    : lastSyncedAt
                      ? `Sinkron terakhir ${lastSyncedAt}.`
                      : 'Belum ada sinkronisasi pada sesi ini.'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              GEMINI AI
            </div>
            <div className="flex items-center gap-1.5 mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {systemStatus?.geminiConfigured ? (
                <><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Konfigurasi tersedia</>
              ) : systemStatus ? (
                <><AlertCircle className="w-4 h-4 text-amber-500" /> Belum dikonfigurasi</>
              ) : (
                <><AlertCircle className="w-4 h-4 text-amber-500" /> Belum diperiksa</>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {systemStatus
                ? systemStatus.geminiConfigured
                  ? `Model ${systemStatus.geminiModel}; coba fitur AI untuk menguji permintaan.`
                  : 'Tambahkan konfigurasi Gemini di server, lalu mulai ulang aplikasi.'
                : 'Status konfigurasi AI akan muncul setelah pemeriksaan.'}
            </div>
          </div>
        </div>

        {(systemStatusError || syncErrors.length > 0) && (
          <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
            {systemStatusError || `${syncErrors.length} akun perlu diperiksa pada Settings > koneksi Meta.`}
          </div>
        )}
        {systemStatus && (
          <div className="text-[11px] text-slate-400 dark:text-slate-500">
            Status diperiksa pukul {systemStatus.checkedAt}. Pengecekan Gemini hanya memastikan konfigurasi tersedia, bukan menjamin layanan Google sedang dapat diakses.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">Langkah penggunaan</h3>
            <ol className="list-decimal pl-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <li>Hubungkan Ad Account Meta dengan token yang memiliki izin baca iklan (ads_read).</li>
              <li>Pilih rentang tanggal, lalu tekan Sinkronkan Meta. Dashboard merangkum seluruh akun.</li>
              <li>Atur zona waktu, batas spend, ambang CTR/biaya hasil, dan sinkronisasi otomatis di Pengaturan.</li>
              <li>Gunakan AI Ads Analyst untuk analisis; konfigurasi Gemini tersedia di server, bukan di kolom token Meta.</li>
            </ol>
          </div>
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">Batasan &amp; pemecahan masalah</h3>
            <ul className="list-disc pl-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <li>Data nol dapat berarti belum ada aktivitas pada rentang tanggal; coba rentang lebih panjang dan periksa validitas token.</li>
              <li>WhatsApp belum terhubung ke WhatsApp Business API atau menerima pesan otomatis pada versi ini.</li>
              <li>Jika token kedaluwarsa, gunakan Cek Validitas Token atau Perbarui Token pada bagian koneksi Meta.</li>
              <li>Ekspor laporan dan backup secara berkala; simpan file backup di lokasi aman.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Meta Marketing API Connection */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB] dark:text-blue-400">
              <Shield className="w-4 h-4" />
              <span>Enkripsi AES-256-GCM Server Vault · Read-Only Monitoring (ads_read)</span>
            </div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
              Koneksi Meta Marketing API &amp; Manajemen Ad Account
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Token akses Meta disimpan terenkripsi di sisi server dan tidak pernah dikirim ke browser.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenMultiTokenModal && (
              <button
                type="button"
                onClick={onOpenMultiTokenModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Multi-Token / BM
              </button>
            )}
            {onLogoutSession && (
              <button
                type="button"
                onClick={onLogoutSession}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Putus Semua Sesi &amp; Keluar
              </button>
            )}
          </div>
        </div>

        {metaMsg && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              metaMsg.type === 'ok'
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
            }`}
          >
            {metaMsg.text}
          </div>
        )}

        {/* Quick Auto Discover */}
        <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            1. Deteksi Otomatis Multi-Akun dari Meta Access Token
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              value={discoverToken}
              onChange={(e) => setDiscoverToken(e.target.value)}
              placeholder="Tempel Meta System User / User Access Token (izin ads_read)..."
              className="flex-1 min-w-[260px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white font-mono"
            />
            <button
              type="button"
              onClick={handleDiscover}
              disabled={discoverLoading || !discoverToken.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              Deteksi Akun
            </button>
          </div>

          {discoveredList.length > 0 && (
            <div className="space-y-2 pt-2">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Pilih Ad Account yang ingin dihubungkan:
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {discoveredList.map((acc) => {
                  const checked = selectedDiscoverIds.has(acc.id);
                  return (
                    <label
                      key={acc.id}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = new Set(selectedDiscoverIds);
                            if (checked) next.delete(acc.id);
                            else next.add(acc.id);
                            setSelectedDiscoverIds(next);
                          }}
                        />
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {acc.name}
                        </span>
                        <span className="font-mono text-slate-400">{acc.id}</span>
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {acc.currency}
                      </span>
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={handleBatchConnect}
                disabled={discoverLoading || selectedDiscoverIds.size === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Check className="w-3.5 h-3.5" />
                Hubungkan {selectedDiscoverIds.size} Akun Terpilih
              </button>
            </div>
          )}
        </div>

        {/* Manual Connect */}
        <form
          onSubmit={handleManualConnect}
          className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
        >
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            2. Tambah Ad Account Secara Manual
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <input
              type="text"
              value={manualId}
              onChange={(e) => setManualId(e.target.value)}
              placeholder="Ad Account ID (act_123456789)"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] font-mono"
            />
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Label Nama Akun (Opsional)"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
            />
            <input
              type="password"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Access Token"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] font-mono"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Verifikasi &amp; Simpan Akun
          </button>
        </form>

        {/* Connected Accounts Table */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Ad Account Terhubung ({accounts.length})
            </div>
            {accounts.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleValidateTokens}
                  disabled={validatingTokens}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  {validatingTokens ? 'Memeriksa...' : 'Cek Validitas Token'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRefreshAccountId('ALL');
                    setRefreshTokenValue('');
                  }}
                  className="px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap cursor-pointer"
                >
                  Perbarui Token Semua Akun
                </button>
              </div>
            )}
          </div>

          {refreshAccountId && (
            <form
              onSubmit={handleRefreshAccountToken}
              className="p-3.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 flex flex-wrap items-center gap-2 text-xs"
            >
              <input
                type="password"
                required
                value={refreshTokenValue}
                onChange={(e) => setRefreshTokenValue(e.target.value)}
                placeholder={`Tempel token Meta baru untuk ${
                  refreshAccountId === 'ALL' ? 'akun terhubung' : refreshAccountId
                }...`}
                className="flex-1 min-w-[240px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] font-mono text-xs"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white font-semibold whitespace-nowrap cursor-pointer"
              >
                Simpan Token Baru
              </button>
              <button
                type="button"
                onClick={() => {
                  setRefreshAccountId(null);
                  setRefreshTokenValue('');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer"
              >
                Batal
              </button>
            </form>
          )}

          {accounts.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Belum ada Ad Account Meta yang terhubung. Gunakan form di atas untuk menghubungkan Ad Account dengan Access Token Anda.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {accounts.map((acc) => {
                const v = tokenValidationMap[acc.accountId];
                return (
                  <div
                    key={acc.accountId}
                    className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs bg-white dark:bg-[#0F172A]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">
                          {acc.name}
                        </span>
                        {v && (
                          <span
                            className={`text-[11px] font-semibold ${
                              v.valid
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            · {v.valid ? 'Token Valid' : 'Perlu Pembaruan'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {acc.accountId} · Token {acc.maskedToken} · Sumber {acc.source}
                        {acc.longLived ? ' · 60-Hari' : ''}
                      </div>
                      {v && !v.valid && v.error && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                          {v.error}
                        </div>
                      )}
                    </div>
                    {acc.source === 'RUNTIME' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRefreshAccountId(acc.accountId);
                            setRefreshTokenValue('');
                          }}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          Ganti Token
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAccount(acc.accountId)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Putuskan Koneksi Akun"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Workspace, Thresholds & Theme */}
      <form
        onSubmit={handleSavePrefs}
        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Profil, Batas Pengeluaran &amp; Preferensi Sistem
          </h2>
          {savedNotice && (
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {savedNotice}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Pengguna
            </label>
            <input
              type="text"
              value={localSettings.userName}
              onChange={(e) =>
                setLocalSettings({ ...localSettings, userName: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Peran Akses (RBAC)
            </label>
            <select
              value={localSettings.userRole}
              onChange={(e) =>
                setLocalSettings({
                  ...localSettings,
                  userRole: e.target.value as 'Admin' | 'Staff',
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            >
              <option value="Admin">Admin (Akses Penuh)</option>
              <option value="Staff">Staff (Monitoring &amp; Booking)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Perusahaan / Klinik
            </label>
            <input
              type="text"
              value={localSettings.businessName}
              onChange={(e) =>
                setLocalSettings({ ...localSettings, businessName: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Mata Uang Default
            </label>
            <select
              value={localSettings.defaultCurrency}
              onChange={(e) =>
                setLocalSettings({ ...localSettings, defaultCurrency: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
            >
              <option value="IDR">IDR (Rupiah)</option>
              <option value="USD">USD (Dollar)</option>
              <option value="SGD">SGD (Singapore Dollar)</option>
              <option value="MYR">MYR (Ringgit)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Zona Waktu
            </label>
            <select
              value={localSettings.timezone}
              onChange={(e) =>
                setLocalSettings({ ...localSettings, timezone: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            >
              <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
              <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
              <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
              <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Batas Peringatan Spend Harian
            </label>
            <input
              type="number"
              value={localSettings.dailySpendLimit}
              onChange={(e) =>
                setLocalSettings({
                  ...localSettings,
                  dailySpendLimit: Number(e.target.value) || 0,
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Ambang CTR Minimum (%)
            </label>
            <input
              type="number"
              step="0.1"
              value={localSettings.minCtrThreshold}
              onChange={(e) =>
                setLocalSettings({
                  ...localSettings,
                  minCtrThreshold: Number(e.target.value) || 0,
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Ambang Maksimum Cost/Result
            </label>
            <input
              type="number"
              value={localSettings.maxCprThreshold}
              onChange={(e) =>
                setLocalSettings({
                  ...localSettings,
                  maxCprThreshold: Number(e.target.value) || 0,
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Tema Tampilan
            </label>
            <select
              value={localSettings.theme}
              onChange={(e) =>
                setLocalSettings({
                  ...localSettings,
                  theme: e.target.value as 'light' | 'dark',
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            >
              <option value="light">Light Mode</option>
              <option value="dark">Dark Mode</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Sinkronisasi Otomatis Meta
            </label>
            <select
              value={localSettings.autoSyncMinutes}
              onChange={(e) =>
                setLocalSettings({
                  ...localSettings,
                  autoSyncMinutes: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            >
              <option value={5}>Setiap 5 Menit</option>
              <option value={15}>Setiap 15 Menit (Disarankan)</option>
              <option value={30}>Setiap 30 Menit</option>
              <option value={60}>Setiap 60 Menit</option>
              <option value={0}>Manual Saja</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={localSettings.pushNotifications}
              onChange={(e) =>
                setLocalSettings({ ...localSettings, pushNotifications: e.target.checked })
              }
            />
            Aktifkan peringatan notifikasi pengeluaran &amp; penurunan CTR
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Notifikasi sistem:{' '}
              {systemNotificationPermission === 'granted'
                ? 'Aktif'
                : systemNotificationPermission === 'denied'
                  ? 'Diblokir browser'
                  : systemNotificationPermission === 'unsupported'
                    ? 'Tidak didukung'
                    : 'Belum diizinkan'}
            </span>
            {systemNotificationPermission === 'default' && (
              <button
                type="button"
                onClick={() => void onRequestSystemNotifications()}
                className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
              >
                Izinkan notifikasi sistem
              </button>
            )}
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold"
            >
              Simpan Pengaturan
            </button>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Notifikasi sistem muncul saat website atau PWA sedang terbuka. Pastikan izin notifikasi perangkat aktif.
        </p>
        {systemNotificationPermission === 'denied' && (
          <p role="status" className="text-[11px] text-amber-700 dark:text-amber-300">
            Izin diblokir. Buka pengaturan izin situs/browser, aktifkan Notifikasi, lalu muat ulang aplikasi.
          </p>
        )}
        {systemNotificationError && (
          <p role="alert" className="text-[11px] text-rose-700 dark:text-rose-300">
            {systemNotificationError}
          </p>
        )}
      </form>

      {/* Database Backup & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <KeyRound className="w-4 h-4 text-[#2563EB]" />
            <span>Backup &amp; Restore Database Lokal</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cadangkan data lead tersimpan, Booking, Pengaturan, dan Riwayat Analisis AI ke file JSON terstruktur.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Backup (.json)
            </button>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Pulihkan Backup
              <input
                type="file"
                accept="application/json"
                onChange={handleRestoreBackup}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Audit Log Keamanan Terbaru
          </h3>
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {auditLogs.length === 0 ? (
              <div className="py-4 text-slate-400">Belum ada aktivitas tercatat.</div>
            ) : (
              auditLogs.slice(0, 12).map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {log.action}
                    </span>
                    <span className="text-slate-500 ml-2 truncate">{log.target}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString('id-ID')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
