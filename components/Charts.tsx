import React, { useEffect, useId, useRef, useState } from 'react';
import { DailySeriesPoint } from '../types';
import { formatCompactNumber, formatCurrency, formatPercent } from '../utils/metrics';

interface SpendPerformanceChartProps {
  data: DailySeriesPoint[];
  currency: string;
  metricMode: 'spend_revenue' | 'ctr_clicks';
}

export const SpendPerformanceChart: React.FC<SpendPerformanceChartProps> = ({
  data,
  currency,
  metricMode,
}) => {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState(900);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const gradientId = `spend-area-${useId().replace(/:/g, '')}`;

  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;
    const updateWidth = () => {
      setChartWidth(Math.max(320, Math.round(container.getBoundingClientRect().width)));
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, [data.length > 0]);

  if (!data || data.length === 0) {
    return (
      <div className="h-72 flex flex-col items-center justify-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/60 dark:bg-slate-900/30">
        <p className="font-semibold text-slate-700 dark:text-slate-200">Data grafik harian belum tersedia</p>
        <p className="text-xs mt-1">Pilih rentang tanggal atau sinkronkan akun Meta Ads Anda.</p>
      </div>
    );
  }

  const width = chartWidth;
  const height = 300;
  const padL = 66;
  const padR = 66;
  const padT = 24;
  const padB = 38;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const primaryValues = data.map((d) =>
    metricMode === 'spend_revenue' ? d.spend : d.linkClicks
  );
  const secondaryValues = data.map((d) =>
    metricMode === 'spend_revenue' ? d.revenue : d.ctr
  );

  const maxPrimary = Math.max(...primaryValues, 0) * 1.12 || 1;
  const maxSecondary = Math.max(...secondaryValues, 0) * 1.12 || 1;

  const xFor = (idx: number) =>
    data.length === 1 ? padL + innerW / 2 : padL + (idx / (data.length - 1)) * innerW;

  const yPrimary = (val: number) => padT + innerH - (val / maxPrimary) * innerH;
  const ySecondary = (val: number) => padT + innerH - (val / maxSecondary) * innerH;

  const toSmoothPath = (points: Array<{ x: number; y: number }>) => {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;

    return points.reduce((path, point, index) => {
      if (index === 0) return `M ${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
      const previous = points[index - 1];
      const beforePrevious = points[index - 2] || previous;
      const next = points[index + 1] || point;
      const control1 = {
        x: previous.x + (point.x - beforePrevious.x) / 6,
        y: previous.y + (point.y - beforePrevious.y) / 6,
      };
      const control2 = {
        x: point.x - (next.x - previous.x) / 6,
        y: point.y - (next.y - previous.y) / 6,
      };
      return `${path} C ${control1.x.toFixed(1)} ${control1.y.toFixed(1)}, ${control2.x.toFixed(1)} ${control2.y.toFixed(1)}, ${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    }, '');
  };

  const primaryPoints = data.map((_, i) => ({
    x: xFor(i),
    y: yPrimary(primaryValues[i]),
  }));
  const secondaryPoints = data.map((_, i) => ({
    x: xFor(i),
    y: ySecondary(secondaryValues[i]),
  }));
  const primaryPath = toSmoothPath(primaryPoints);
  const secondaryPath = toSmoothPath(secondaryPoints);
  const areaPath = `${primaryPath} L ${xFor(data.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

  const activeIdx = hoverIndex !== null && data[hoverIndex] ? hoverIndex : data.length - 1;
  const activePoint = data[activeIdx];
  const primaryLabel =
    metricMode === 'spend_revenue' ? `Belanja Iklan · ${currency}` : 'Link Clicks';
  const secondaryLabel =
    metricMode === 'spend_revenue' ? `Pendapatan Meta · ${currency}` : 'CTR';
  const displayDate = (date: string) => {
    const [year, month, day] = date.split('-');
    return year && month && day ? `${day}/${month}/${year}` : date;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
            <span className="w-5 h-0.5 rounded-full bg-blue-600 inline-block" />
            <span>{primaryLabel}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
            <span className="w-5 h-0 border-t-2 border-dashed border-teal-500 inline-block" />
            <span>{secondaryLabel}</span>
          </div>
        </div>
        {activePoint && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 px-3 py-2 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">
              {displayDate(activePoint.date)}
            </span>
            <span className="text-blue-700 dark:text-blue-300">
              {metricMode === 'spend_revenue'
                ? `Spend ${formatCurrency(activePoint.spend, currency)}`
                : `Clicks ${activePoint.linkClicks.toLocaleString('id-ID')}`}
            </span>
            <span className="text-teal-700 dark:text-teal-300">
              {metricMode === 'spend_revenue'
                ? `Value ${formatCurrency(activePoint.revenue, currency)}`
                : `CTR ${formatPercent(activePoint.ctr)}`}
            </span>
          </div>
        )}
      </div>

      <div ref={chartContainerRef} className="relative w-full overflow-hidden rounded-lg">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full h-[300px] select-none"
          role="img"
          aria-label={`Grafik ${primaryLabel} dan ${secondaryLabel}`}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563EB" stopOpacity="0.18" />
              <stop offset="95%" stopColor="#2563EB" stopOpacity="0.005" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + innerH * (1 - t);
            const labelVal = maxPrimary * t;
            const secondaryLabelVal = maxSecondary * t;
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeDasharray={t === 0 ? undefined : '3 5'}
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {formatCompactNumber(labelVal)}
                </text>
                <text
                  x={width - padR + 10}
                  y={y + 4}
                  textAnchor="start"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {metricMode === 'spend_revenue'
                    ? formatCompactNumber(secondaryLabelVal)
                    : formatPercent(secondaryLabelVal)}
                </text>
              </g>
            );
          })}

          <path d={areaPath} fill={`url(#${gradientId})`} />
          <path
            d={primaryPath}
            fill="none"
            stroke="#2563EB"
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={primaryPath}
            fill="none"
            stroke="#60A5FA"
            strokeWidth="2"
            strokeDasharray="2 14"
            strokeLinecap="round"
            className="chart-flow-line"
            aria-hidden="true"
          />
          <path
            d={secondaryPath}
            fill="none"
            stroke="#0F9D8A"
            strokeWidth="2.5"
            strokeDasharray="7 5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {primaryPoints.length > 1 && (
            <circle
              cx={primaryPoints[primaryPoints.length - 1].x}
              cy={primaryPoints[primaryPoints.length - 1].y}
              r="7"
              fill="none"
              stroke="#2563EB"
              strokeWidth="2"
              className="chart-current-pulse"
              aria-hidden="true"
            />
          )}

          {data.map((d, i) => {
            const x = xFor(i);
            const showLabel =
              data.length <= 10 ||
              i === 0 ||
              i === data.length - 1 ||
              i % Math.ceil(data.length / 6) === 0;
            const isActive = i === hoverIndex;
            return (
              <g key={d.date}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                  >
                    {`${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`}
                  </text>
                )}
                {data.length <= 20 && (
                  <>
                    <circle
                      cx={x}
                      cy={yPrimary(primaryValues[i])}
                      r="2.2"
                      fill="white"
                      stroke="#2563EB"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={x}
                      cy={ySecondary(secondaryValues[i])}
                      r="2"
                      fill="white"
                      stroke="#0F9D8A"
                      strokeWidth="1.5"
                    />
                  </>
                )}
                {isActive && (
                  <>
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={padT + innerH}
                      stroke="#3B82F6"
                      strokeOpacity="0.3"
                      strokeWidth="1"
                      strokeDasharray="3 4"
                    />
                    <circle cx={x} cy={yPrimary(primaryValues[i])} r="5" fill="#2563EB" stroke="#ffffff" strokeWidth="2" />
                    <circle cx={x} cy={ySecondary(secondaryValues[i])} r="4.5" fill="#0F9D8A" stroke="#ffffff" strokeWidth="2" />
                  </>
                )}
                <rect
                  x={x - innerW / Math.max(data.length * 2, 2)}
                  y={padT}
                  width={innerW / Math.max(data.length, 1)}
                  height={innerH}
                  fill="transparent"
                  className="cursor-crosshair"
                  aria-label={`${displayDate(d.date)}: ${metricMode === 'spend_revenue' ? `Spend ${formatCurrency(d.spend, currency)}, Value ${formatCurrency(d.revenue, currency)}` : `Clicks ${d.linkClicks}, CTR ${formatPercent(d.ctr)}`}`}
                  onMouseEnter={() => setHoverIndex(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface ComparisonBarItem {
  label: string;
  sublabel?: string;
  primary: number;
  secondary?: number;
}

interface ComparisonBarChartProps {
  items: ComparisonBarItem[];
  primaryLabel: string;
  secondaryLabel?: string;
  formatValue: (v: number) => string;
}

export const ComparisonBarChart: React.FC<ComparisonBarChartProps> = ({
  items,
  primaryLabel,
  secondaryLabel,
  formatValue,
}) => {
  if (items.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
        Belum ada item untuk dibandingkan.
      </div>
    );
  }

  const maxVal = Math.max(
    ...items.map((item) => Math.max(item.primary, item.secondary || 0)),
    1
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB] inline-block" />
          {primaryLabel}
        </span>
        {secondaryLabel && (
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
            {secondaryLabel}
          </span>
        )}
      </div>

      <div className="space-y-3">
        {items.slice(0, 8).map((item, idx) => {
          const pWidth = Math.max((item.primary / maxVal) * 100, item.primary > 0 ? 2 : 0);
          const sWidth =
            item.secondary !== undefined
              ? Math.max((item.secondary / maxVal) * 100, item.secondary > 0 ? 2 : 0)
              : 0;
          return (
            <div key={idx} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate block">
                    {item.label}
                  </span>
                  {item.sublabel && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.sublabel}
                    </span>
                  )}
                </div>
                <div className="font-mono tabular-nums text-right shrink-0 text-slate-700 dark:text-slate-300">
                  <span>{formatValue(item.primary)}</span>
                  {item.secondary !== undefined && (
                    <span className="text-emerald-600 dark:text-emerald-400 ml-2">
                      · {formatValue(item.secondary)}
                    </span>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                    style={{ width: `${pWidth}%` }}
                  />
                </div>
                {item.secondary !== undefined && (
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${sWidth}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
