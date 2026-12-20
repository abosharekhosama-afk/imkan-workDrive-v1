'use client';

import { useEffect, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';
import type { SheetChart } from '../model';

type ChartPanelTab = 'type' | 'data' | 'title' | 'legend' | 'axes';
type ChartPanelType = 'column' | 'bar' | 'line' | 'pie' | 'area' | 'scatter';

type OfficeChartPanelProps = {
  ar?: boolean;
  chart: SheetChart;
  open: boolean;
  onClose: () => void;
  onChange: (patch: Partial<SheetChart>) => void;
};

const CHART_TYPES: { value: ChartPanelType; label: string; labelAr: string }[] = [
  { value: 'column', label: 'Column', labelAr: 'أعمدة' },
  { value: 'bar', label: 'Bar', labelAr: 'أشرطة' },
  { value: 'line', label: 'Line', labelAr: 'خطي' },
  { value: 'pie', label: 'Pie', labelAr: 'دائري' },
  { value: 'area', label: 'Area', labelAr: 'مساحي' },
  { value: 'scatter', label: 'Scatter', labelAr: 'مبعثر' },
];

const TABS: { id: ChartPanelTab; label: string; labelAr: string }[] = [
  { id: 'type', label: 'Type', labelAr: 'النوع' },
  { id: 'data', label: 'Data', labelAr: 'البيانات' },
  { id: 'title', label: 'Title', labelAr: 'العنوان' },
  { id: 'legend', label: 'Legend', labelAr: 'وسيلة الإيضاح' },
  { id: 'axes', label: 'Axes', labelAr: 'المحاور' },
];

const inputClass =
  'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';
const labelClass = 'block text-[12px] font-medium text-[#30343b]';

export function OfficeChartPanel({ ar, chart, open, onClose, onChange }: OfficeChartPanelProps) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  const [tab, setTab] = useState<ChartPanelTab>('type');
  const [draft, setDraft] = useState(chart);

  useEffect(() => {
    if (!open) return;
    setDraft(chart);
    setTab('type');
  }, [open, chart]);

  const patch = (next: Partial<SheetChart>) => {
    setDraft((prev) => ({ ...prev, ...next }));
    onChange(next);
  };

  return (
    <OfficeModal open={open} onClose={onClose} title={t('Chart Properties', 'خصائص المخطط')} panelClassName="max-w-[460px]">
      <div className="p-4 text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <div className="mb-3 flex flex-wrap gap-1 border-b border-[#e8eaed] pb-2">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rounded px-2.5 py-1 text-[12px] ${
                tab === item.id ? 'bg-[var(--wd-primary)] text-white' : 'text-[#30343b] hover:bg-[#f3f5f7]'
              }`}
              onClick={() => setTab(item.id)}
            >
              {ar ? item.labelAr : item.label}
            </button>
          ))}
        </div>

        {tab === 'type' ? (
          <div className="grid grid-cols-2 gap-2">
            {CHART_TYPES.map((item) => (
              <label key={item.value} className="flex items-center gap-2 rounded border border-[#e8eaed] px-2 py-2 text-[12px]">
                <input
                  type="radio"
                  name="chart-type"
                  checked={draft.type === item.value}
                  onChange={() => patch({ type: item.value })}
                />
                {ar ? item.labelAr : item.label}
              </label>
            ))}
          </div>
        ) : null}

        {tab === 'data' ? (
          <div className="space-y-3">
            <label className={labelClass}>
              {t('Range start', 'بداية النطاق')}
              <input
                value={draft.rangeStart}
                onChange={(e) => patch({ rangeStart: e.target.value.toUpperCase() })}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              {t('Range end', 'نهاية النطاق')}
              <input
                value={draft.rangeEnd}
                onChange={(e) => patch({ rangeEnd: e.target.value.toUpperCase() })}
                className={inputClass}
              />
            </label>
          </div>
        ) : null}

        {tab === 'title' ? (
          <label className={labelClass}>
            {t('Chart title', 'عنوان المخطط')}
            <input value={draft.title} onChange={(e) => patch({ title: e.target.value })} className={inputClass} />
          </label>
        ) : null}

        {tab === 'legend' ? (
          <label className="flex items-center gap-2 text-[12px] text-[#30343b]">
            <input type="checkbox" checked={draft.legend} onChange={(e) => patch({ legend: e.target.checked })} />
            {t('Show legend', 'إظهار وسيلة الإيضاح')}
          </label>
        ) : null}

        {tab === 'axes' ? (
          <div className="space-y-3">
            <label className={labelClass}>
              {t('X-axis title', 'عنوان المحور الأفقي')}
              <input
                value={draft.xAxis?.title ?? ''}
                onChange={(e) => patch({ xAxis: { ...draft.xAxis, title: e.target.value } })}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              {t('Y-axis title', 'عنوان المحور العمودي')}
              <input
                value={draft.yAxis?.title ?? ''}
                onChange={(e) => patch({ yAxis: { ...draft.yAxis, title: e.target.value } })}
                className={inputClass}
              />
            </label>
          </div>
        ) : null}

        <div className="mt-4 flex justify-end">
          <button type="button" className="rounded border px-3 py-1.5 text-[12px] hover:bg-[#f3f5f7]" onClick={onClose}>
            {t('Close', 'إغلاق')}
          </button>
        </div>
      </div>
    </OfficeModal>
  );
}
