'use client';

import type { ShowChart } from './model';
import { chartBars, chartLinePoints, chartPieSlices, sanitizeChart, SHOW_CHART_COLORS } from './chart-logic';

/** Editable-data chart rendered as SVG (column/bar/line/pie). */
export function ShowChartView({ chart: raw }: { chart: ShowChart | undefined }) {
  const chart = sanitizeChart(raw);
  const title = chart.title ? (
    <text x="50" y="6" textAnchor="middle" fontSize="5" fontWeight="600" fill="#0f172a">{chart.title}</text>
  ) : null;
  if (chart.type === 'pie') {
    const slices = chartPieSlices(chart);
    return (
      <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label={chart.title || 'Chart'}>
        {title}
        {slices.map((s, i) => (
          <path key={i} d={s.path} fill={s.color} stroke="#fff" strokeWidth="0.6">
            <title>{`${s.category}: ${s.value}`}</title>
          </path>
        ))}
        {chart.dataLabels
          ? slices.map((s, i) => (
              <text key={`l${i}`} x={6 + i * 22} y="97" fontSize="4" fill="#334155">{`${s.category} ${s.value}`}</text>
            ))
          : null}
      </svg>
    );
  }
  if (chart.type === 'line') {
    return (
      <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label={chart.title || 'Chart'}>
        {title}
        <line x1="8" y1="86" x2="96" y2="86" stroke="#94a3b8" strokeWidth="0.6" />
        {chart.series.map((s, si) => (
          <polyline
            key={si}
            points={chartLinePoints(chart, si)}
            fill="none"
            stroke={SHOW_CHART_COLORS[si % SHOW_CHART_COLORS.length]}
            strokeWidth="1.6"
          />
        ))}
        {chart.categories.map((c, i) => (
          <text key={i} x={8 + (chart.categories.length === 1 ? 44 : (i / (chart.categories.length - 1)) * 88)} y="94" textAnchor="middle" fontSize="4" fill="#64748b">{c}</text>
        ))}
      </svg>
    );
  }
  const bars = chartBars(chart);
  const horizontal = chart.type === 'bar';
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label={chart.title || 'Chart'}>
      {title}
      <line x1="8" y1="86" x2="96" y2="86" stroke="#94a3b8" strokeWidth="0.6" />
      {bars.map((b, i) =>
        horizontal ? (
          <g key={i}>
            <rect x="18" y={10 + i * (72 / Math.max(1, bars.length))} width={(b.height / 78) * 72} height={Math.max(2, 56 / Math.max(1, bars.length))} fill={b.color} rx="0.8">
              <title>{`${b.category}: ${b.value}`}</title>
            </rect>
            <text x="16" y={14 + i * (72 / Math.max(1, bars.length))} textAnchor="end" fontSize="4" fill="#64748b">{b.category}</text>
            {chart.dataLabels ? <text x={20 + (b.height / 78) * 72} y={14 + i * (72 / Math.max(1, bars.length))} fontSize="4" fill="#334155">{b.value}</text> : null}
          </g>
        ) : (
          <g key={i}>
            <rect x={b.x} y={b.y} width={b.width} height={b.height} fill={b.color} rx="0.8">
              <title>{`${b.category}: ${b.value}`}</title>
            </rect>
            {chart.dataLabels ? <text x={b.x + b.width / 2} y={Math.max(4, b.y - 1.5)} textAnchor="middle" fontSize="4" fill="#334155">{b.value}</text> : null}
          </g>
        ),
      )}
      {!horizontal
        ? chart.categories.map((c, i) => {
            const slot = 88 / Math.max(1, chart.categories.length);
            return (
              <text key={i} x={8 + i * slot + slot / 2} y="94" textAnchor="middle" fontSize="4" fill="#64748b">{c}</text>
            );
          })
        : null}
    </svg>
  );
}
