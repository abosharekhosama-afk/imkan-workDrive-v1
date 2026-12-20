import type { ShowChart } from './model.ts';

export const SHOW_CHART_COLORS = ['#2563eb', '#ea580c', '#16a34a', '#7c3aed', '#0891b2', '#e11d48', '#ca8a04', '#475569'];

export function defaultChart(type: ShowChart['type'] = 'column'): ShowChart {
  return {
    type,
    title: 'Chart title',
    categories: ['Q1', 'Q2', 'Q3', 'Q4'],
    series: [{ name: 'Series 1', values: [40, 65, 50, 80] }],
    dataLabels: false,
  };
}

export function sanitizeChart(raw: any): ShowChart {
  const type = ['column', 'bar', 'line', 'pie'].includes(String(raw?.type)) ? raw.type : 'column';
  const categories = Array.isArray(raw?.categories)
    ? raw.categories.slice(0, 24).map((c: any) => String(c ?? '').slice(0, 60))
    : [];
  const series = Array.isArray(raw?.series)
    ? raw.series.slice(0, 8).map((s: any, i: number) => ({
        name: typeof s?.name === 'string' && s.name ? s.name.slice(0, 60) : `Series ${i + 1}`,
        values: Array.isArray(s?.values)
          ? s.values.slice(0, 24).map((v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0))
          : [],
      }))
    : [];
  const chart: ShowChart = {
    type,
    title: typeof raw?.title === 'string' ? raw.title.slice(0, 120) : undefined,
    categories: categories.length ? categories : defaultChart(type).categories,
    series: series.length ? series : defaultChart(type).series,
    dataLabels: Boolean(raw?.dataLabels),
  };
  if (raw?.source && typeof raw.source === 'object' && typeof raw.source.sheet === 'string') {
    chart.source = {
      fileId: typeof raw.source.fileId === 'string' ? raw.source.fileId : undefined,
      sheet: raw.source.sheet.slice(0, 80),
      range: typeof raw.source.range === 'string' ? raw.source.range.slice(0, 40) : '',
      firstRowHeaders: Boolean(raw.source.firstRowHeaders),
    };
  }
  return chart;
}

export type ChartBar = { x: number; y: number; width: number; height: number; value: number; category: string; seriesIndex: number; color: string };

/** Bar/column geometry in a 100x100 viewBox (plot area inset for labels). */
export function chartBars(chart: ShowChart): ChartBar[] {
  const values = chart.series.flatMap((s) => s.values);
  const max = Math.max(1, ...values.map((v) => Math.abs(v)));
  const cats = Math.max(1, chart.categories.length);
  const seriesCount = Math.max(1, chart.series.length);
  const plotW = 88;
  const plotH = 78;
  const slot = plotW / cats;
  const barW = Math.max(1, (slot * 0.7) / seriesCount);
  const bars: ChartBar[] = [];
  chart.series.forEach((s, si) => {
    for (let i = 0; i < cats; i++) {
      const value = s.values[i] ?? 0;
      const h = (Math.abs(value) / max) * plotH;
      bars.push({
        x: 8 + i * slot + slot * 0.15 + si * barW,
        y: 8 + (plotH - h),
        width: barW,
        height: h,
        value,
        category: chart.categories[i] ?? '',
        seriesIndex: si,
        color: SHOW_CHART_COLORS[si % SHOW_CHART_COLORS.length],
      });
    }
  });
  return bars;
}

export function chartLinePoints(chart: ShowChart, seriesIndex = 0): string {
  const s = chart.series[seriesIndex];
  if (!s) return '';
  const values = chart.series.flatMap((x) => x.values);
  const max = Math.max(1, ...values.map((v) => Math.abs(v)));
  const cats = Math.max(1, chart.categories.length);
  return s.values
    .slice(0, cats)
    .map((v, i) => `${8 + (cats === 1 ? 44 : (i / (cats - 1)) * 88)},${8 + 78 - (Math.abs(v) / max) * 78}`)
    .join(' ');
}

export function chartPieSlices(chart: ShowChart): Array<{ path: string; value: number; category: string; color: string }> {
  const values = (chart.series[0]?.values ?? []).map((v) => Math.max(0, v));
  const total = values.reduce((a, b) => a + b, 0) || 1;
  let angle = -Math.PI / 2;
  return values.map((value, i) => {
    const sweep = (value / total) * Math.PI * 2;
    const x1 = 50 + 38 * Math.cos(angle);
    const y1 = 50 + 38 * Math.sin(angle);
    angle += sweep;
    const x2 = 50 + 38 * Math.cos(angle);
    const y2 = 50 + 38 * Math.sin(angle);
    const large = sweep > Math.PI ? 1 : 0;
    return {
      path: `M50,50 L${x1.toFixed(2)},${y1.toFixed(2)} A38,38 0 ${large} 1 ${x2.toFixed(2)},${y2.toFixed(2)} Z`,
      value,
      category: chart.categories[i] ?? '',
      color: SHOW_CHART_COLORS[i % SHOW_CHART_COLORS.length],
    };
  });
}
