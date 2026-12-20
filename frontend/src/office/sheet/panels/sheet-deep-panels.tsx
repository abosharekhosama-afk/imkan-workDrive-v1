'use client';

import { useEffect, useMemo, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';
import { cellKey, formulaDisplay, type Sheet, type SheetScenario, type SparklineType, type Workbook } from '../model';
import type { CaseMode } from '../data/cleaning-logic';
import { buildPrintPreview } from '../print/print-preview-logic';
import { validateImageSrc } from '../images-sparklines-logic';

const inputClass = 'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)] dark:border-[#3a4048] dark:bg-[#22262c]';
const btnClass = 'rounded border border-[#d4d7da] px-3 py-1.5 text-[13px] hover:bg-[#f3f5f7] dark:border-[#3a4048] dark:hover:bg-[#2a2f36]';
const primaryClass = 'rounded bg-[var(--wd-primary)] px-3 py-1.5 text-[13px] text-white disabled:opacity-50';
const labelClass = 'block text-[12px] font-medium';

function useT(ar?: boolean) {
  return (en: string, arText: string) => (ar ? arText : en);
}

/* ---------------- data cleaning ---------------- */
export function SheetCleaningDialog(props: {
  open: boolean; ar?: boolean; rangeLabel: string; onClose: () => void;
  onTrim: () => string;
  onCase: (mode: CaseMode) => string;
  onFillBlanks: (mode: 'down' | 'right' | 'value', value: string) => string;
  onFindReplace: (find: string, replace: string, opts: { caseSensitive: boolean; wholeCell: boolean; inFormulas: boolean; wholeSheet: boolean }) => string;
  onRemoveDuplicates: () => void;
  onTextToColumns: () => void;
}) {
  const t = useT(props.ar);
  const [message, setMessage] = useState('');
  const [fillValue, setFillValue] = useState('');
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeCell, setWholeCell] = useState(false);
  const [inFormulas, setInFormulas] = useState(false);
  const [wholeSheet, setWholeSheet] = useState(false);
  useEffect(() => { if (props.open) setMessage(''); }, [props.open]);
  return (
    <OfficeModal open={props.open} onClose={props.onClose} title={t('Data cleaning', 'تنظيف البيانات')} panelClassName="max-w-[520px]">
      <div className="max-h-[75vh] space-y-4 overflow-y-auto p-4 text-[13px]" dir={props.ar ? 'rtl' : 'ltr'}>
        <p className="text-[12px] text-[#6d7278]">
          {t(`Applies to the selected range ${props.rangeLabel} unless noted. Formulas are left untouched except in find & replace when enabled.`,
            `ينطبق على النطاق المحدد ${props.rangeLabel} ما لم يُذكر غير ذلك. لا تُمس الصيغ إلا في البحث والاستبدال عند التفعيل.`)}
        </p>
        <div>
          <div className="mb-1 font-semibold">{t('Trim & case', 'قصّ وحالة الأحرف')}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnClass} onClick={() => setMessage(props.onTrim())}>{t('Trim spaces', 'قصّ المسافات')}</button>
            <button type="button" className={btnClass} onClick={() => setMessage(props.onCase('upper'))}>{t('UPPERCASE', 'أحرف كبيرة')}</button>
            <button type="button" className={btnClass} onClick={() => setMessage(props.onCase('lower'))}>{t('lowercase', 'أحرف صغيرة')}</button>
            <button type="button" className={btnClass} onClick={() => setMessage(props.onCase('proper'))}>{t('Proper Case', 'حالة العنوان')}</button>
            <button type="button" className={btnClass} onClick={() => setMessage(props.onCase('sentence'))}>{t('Sentence case', 'حالة الجملة')}</button>
          </div>
        </div>
        <div>
          <div className="mb-1 font-semibold">{t('Fill blanks', 'ملء الفراغات')}</div>
          <div className="flex flex-wrap items-end gap-2">
            <button type="button" className={btnClass} onClick={() => setMessage(props.onFillBlanks('down', ''))}>{t('Fill down', 'ملء لأسفل')}</button>
            <button type="button" className={btnClass} onClick={() => setMessage(props.onFillBlanks('right', ''))}>{t('Fill right', 'ملء لليمين')}</button>
            <label className="min-w-[120px] flex-1">
              <span className={labelClass}>{t('Fill value', 'قيمة الملء')}</span>
              <input value={fillValue} onChange={(e) => setFillValue(e.target.value)} className={inputClass} />
            </label>
            <button type="button" className={btnClass} onClick={() => setMessage(props.onFillBlanks('value', fillValue))}>{t('Fill with value', 'ملء بالقيمة')}</button>
          </div>
        </div>
        <div>
          <div className="mb-1 font-semibold">{t('Find & replace in sheet', 'البحث والاستبدال في الورقة')}</div>
          <div className="grid grid-cols-2 gap-2">
            <label><span className={labelClass}>{t('Find', 'بحث')}</span>
              <input value={find} onChange={(e) => setFind(e.target.value)} className={inputClass} /></label>
            <label><span className={labelClass}>{t('Replace with', 'استبدال بـ')}</span>
              <input value={replace} onChange={(e) => setReplace(e.target.value)} className={inputClass} /></label>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            {([
              [caseSensitive, setCaseSensitive, t('Match case', 'مطابقة حالة الأحرف')],
              [wholeCell, setWholeCell, t('Whole cell', 'الخلية كاملة')],
              [inFormulas, setInFormulas, t('In formulas', 'في الصيغ')],
              [wholeSheet, setWholeSheet, t('Whole sheet', 'الورقة كاملة')],
            ] as const).map(([value, setter, label]) => (
              <label key={label} className="flex items-center gap-1.5">
                <input type="checkbox" checked={value} onChange={(e) => setter(e.target.checked)} /> {label}
              </label>
            ))}
          </div>
          <button
            type="button"
            className={`${primaryClass} mt-2`}
            disabled={!find}
            onClick={() => setMessage(props.onFindReplace(find, replace, { caseSensitive, wholeCell, inFormulas, wholeSheet }))}
          >
            {t('Replace all', 'استبدال الكل')}
          </button>
        </div>
        <div>
          <div className="mb-1 font-semibold">{t('More tools', 'أدوات إضافية')}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnClass} onClick={() => { props.onClose(); props.onRemoveDuplicates(); }}>{t('Remove duplicates…', 'إزالة التكرارات…')}</button>
            <button type="button" className={btnClass} onClick={() => { props.onClose(); props.onTextToColumns(); }}>{t('Split text to columns…', 'تقسيم النص إلى أعمدة…')}</button>
          </div>
        </div>
        {message ? <div role="status" className="rounded bg-[#eef6ee] px-3 py-2 text-[12px] dark:bg-[#1e2b1e]">{message}</div> : null}
        <div className="flex justify-end">
          <button type="button" className={btnClass} onClick={props.onClose}>{t('Close', 'إغلاق')}</button>
        </div>
      </div>
    </OfficeModal>
  );
}

/* ---------------- what-if ---------------- */
export type GoalSeekUiResult = { ok: boolean; message: string; inputValue?: number };
export function SheetWhatIfDialog(props: {
  open: boolean; ar?: boolean; selected: string; rangeLabel: string;
  scenarios: SheetScenario[];
  onClose: () => void;
  onGoalSeek: (targetCell: string, targetValue: number, inputCell: string) => GoalSeekUiResult;
  onApplyGoalSeek: (inputCell: string, value: number) => void;
  onDataTable: (inputCell: string, valuesText: string, resultCellsText: string, writeAnchor: string) => string;
  onSaveScenario: (name: string) => string;
  onApplyScenario: (id: string) => void;
  onDeleteScenario: (id: string) => void;
  onCompareScenario: (id: string) => { key: string; current: unknown; scenario: unknown; changed: boolean }[];
}) {
  const t = useT(props.ar);
  const [tab, setTab] = useState<'goal' | 'table' | 'scenario'>('goal');
  const [targetCell, setTargetCell] = useState('');
  const [targetValue, setTargetValue] = useState('');
  const [inputCell, setInputCell] = useState('');
  const [goalResult, setGoalResult] = useState<GoalSeekUiResult | null>(null);
  const [tableInput, setTableInput] = useState('');
  const [tableValues, setTableValues] = useState('');
  const [tableResults, setTableResults] = useState('');
  const [tableAnchor, setTableAnchor] = useState('');
  const [scenarioName, setScenarioName] = useState('');
  const [message, setMessage] = useState('');
  const [comparison, setComparison] = useState<{ key: string; current: unknown; scenario: unknown; changed: boolean }[] | null>(null);
  useEffect(() => {
    if (!props.open) return;
    setTargetCell(props.selected);
    setTableResults(props.selected);
    setMessage('');
    setGoalResult(null);
    setComparison(null);
  }, [props.open, props.selected]);
  const tabs = [
    ['goal', t('Goal seek', 'البحث عن هدف')],
    ['table', t('Data table', 'جدول البيانات')],
    ['scenario', t('Scenarios', 'السيناريوهات')],
  ] as const;
  return (
    <OfficeModal open={props.open} onClose={props.onClose} title={t('What-if analysis', 'تحليل ماذا لو')} panelClassName="max-w-[560px]">
      <div className="max-h-[75vh] space-y-3 overflow-y-auto p-4 text-[13px]" dir={props.ar ? 'rtl' : 'ltr'}>
        <div className="flex gap-1" role="tablist">
          {tabs.map(([id, label]) => (
            <button
              key={id} type="button" role="tab" aria-selected={tab === id}
              className={`rounded px-3 py-1.5 ${tab === id ? 'bg-[var(--wd-primary)] text-white' : 'border border-[#d4d7da] dark:border-[#3a4048]'}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'goal' ? (
          <div className="space-y-2">
            <p className="text-[12px] text-[#6d7278]">
              {t('Find the input value that makes a formula cell reach a target value.',
                'ابحث عن قيمة الإدخال التي تجعل خلية صيغة تصل إلى قيمة هدف.')}
            </p>
            <div className="grid grid-cols-3 gap-2">
              <label><span className={labelClass}>{t('Set cell', 'الخلية الهدف')}</span>
                <input value={targetCell} onChange={(e) => setTargetCell(e.target.value.toUpperCase())} dir="ltr" className={inputClass} /></label>
              <label><span className={labelClass}>{t('To value', 'إلى القيمة')}</span>
                <input value={targetValue} onChange={(e) => setTargetValue(e.target.value)} inputMode="decimal" dir="ltr" className={inputClass} /></label>
              <label><span className={labelClass}>{t('By changing cell', 'بتغيير الخلية')}</span>
                <input value={inputCell} onChange={(e) => setInputCell(e.target.value.toUpperCase())} dir="ltr" className={inputClass} placeholder="A1" /></label>
            </div>
            <button
              type="button" className={primaryClass}
              disabled={!targetCell || !inputCell || targetValue.trim() === '' || Number.isNaN(Number(targetValue))}
              onClick={() => setGoalResult(props.onGoalSeek(targetCell, Number(targetValue), inputCell))}
            >
              {t('Solve', 'حلّ')}
            </button>
            {goalResult ? (
              <div role="status" className={`rounded px-3 py-2 text-[12px] ${goalResult.ok ? 'bg-[#eef6ee] dark:bg-[#1e2b1e]' : 'bg-[#fdecec] dark:bg-[#331d1d]'}`}>
                {goalResult.message}
                {goalResult.ok && goalResult.inputValue !== undefined ? (
                  <button
                    type="button" className={`${primaryClass} ms-3`}
                    onClick={() => { props.onApplyGoalSeek(inputCell, goalResult.inputValue!); props.onClose(); }}
                  >
                    {t('Apply to sheet', 'تطبيق على الورقة')}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {tab === 'table' ? (
          <div className="space-y-2">
            <p className="text-[12px] text-[#6d7278]">
              {t('One-variable data table: substitute each input value and record the result cells.',
                'جدول بيانات بمتغير واحد: استبدل كل قيمة إدخال وسجّل خلايا النتائج.')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label><span className={labelClass}>{t('Input cell', 'خلية الإدخال')}</span>
                <input value={tableInput} onChange={(e) => setTableInput(e.target.value.toUpperCase())} dir="ltr" className={inputClass} placeholder="A1" /></label>
              <label><span className={labelClass}>{t('Result cells (comma separated)', 'خلايا النتائج (مفصولة بفواصل)')}</span>
                <input value={tableResults} onChange={(e) => setTableResults(e.target.value.toUpperCase())} dir="ltr" className={inputClass} placeholder="B1,C1" /></label>
              <label><span className={labelClass}>{t('Input values (comma separated or range)', 'قيم الإدخال (مفصولة بفواصل أو نطاق)')}</span>
                <input value={tableValues} onChange={(e) => setTableValues(e.target.value)} dir="ltr" className={inputClass} placeholder="10,20,30" /></label>
              <label><span className={labelClass}>{t('Write table at (optional)', 'كتابة الجدول في (اختياري)')}</span>
                <input value={tableAnchor} onChange={(e) => setTableAnchor(e.target.value.toUpperCase())} dir="ltr" className={inputClass} placeholder="E1" /></label>
            </div>
            <button
              type="button" className={primaryClass}
              disabled={!tableInput || !tableValues || !tableResults}
              onClick={() => setMessage(props.onDataTable(tableInput, tableValues, tableResults, tableAnchor))}
            >
              {t('Build data table', 'بناء جدول البيانات')}
            </button>
          </div>
        ) : null}
        {tab === 'scenario' ? (
          <div className="space-y-2">
            <p className="text-[12px] text-[#6d7278]">
              {t(`Save the current values of ${props.rangeLabel} as a named scenario, then apply or compare it later.`,
                `احفظ القيم الحالية للنطاق ${props.rangeLabel} كسيناريو مسمى، ثم طبّقه أو قارنه لاحقًا.`)}
            </p>
            <div className="flex items-end gap-2">
              <label className="flex-1"><span className={labelClass}>{t('Scenario name', 'اسم السيناريو')}</span>
                <input value={scenarioName} onChange={(e) => setScenarioName(e.target.value)} className={inputClass} /></label>
              <button type="button" className={primaryClass} disabled={!scenarioName.trim()}
                onClick={() => { setMessage(props.onSaveScenario(scenarioName)); setScenarioName(''); }}>
                {t('Save scenario', 'حفظ السيناريو')}
              </button>
            </div>
            {props.scenarios.length === 0 ? (
              <p className="text-[12px] text-[#6d7278]">{t('No scenarios saved yet.', 'لا توجد سيناريوهات محفوظة بعد.')}</p>
            ) : (
              <ul className="divide-y divide-[#e8eaed] rounded border border-[#e8eaed] dark:divide-[#33383f] dark:border-[#33383f]">
                {props.scenarios.map((sc) => (
                  <li key={sc.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{sc.name}</span>
                    <span className="text-[11px] text-[#6d7278]">{Object.keys(sc.values).length} {t('cells', 'خلية')}</span>
                    <button type="button" className={btnClass} onClick={() => setComparison(props.onCompareScenario(sc.id))}>{t('Compare', 'مقارنة')}</button>
                    <button type="button" className={btnClass} onClick={() => { props.onApplyScenario(sc.id); props.onClose(); }}>{t('Apply', 'تطبيق')}</button>
                    <button type="button" className={btnClass} onClick={() => props.onDeleteScenario(sc.id)}>{t('Delete', 'حذف')}</button>
                  </li>
                ))}
              </ul>
            )}
            {comparison ? (
              <div className="max-h-48 overflow-auto rounded border border-[#e8eaed] dark:border-[#33383f]">
                <table className="w-full text-[12px]" dir="ltr">
                  <thead><tr className="bg-[#f3f5f7] dark:bg-[#262b31]">
                    <th className="px-2 py-1 text-start">{t('Cell', 'الخلية')}</th>
                    <th className="px-2 py-1 text-start">{t('Current', 'الحالي')}</th>
                    <th className="px-2 py-1 text-start">{t('Scenario', 'السيناريو')}</th>
                  </tr></thead>
                  <tbody>
                    {comparison.map((row) => (
                      <tr key={row.key} className={row.changed ? 'bg-amber-50 dark:bg-amber-950/40' : ''}>
                        <td className="px-2 py-1 font-mono">{row.key}</td>
                        <td className="px-2 py-1">{String(row.current ?? '')}</td>
                        <td className="px-2 py-1">{String(row.scenario ?? '')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}
        {message ? <div role="status" className="whitespace-pre-wrap rounded bg-[#eef6ee] px-3 py-2 text-[12px] dark:bg-[#1e2b1e]">{message}</div> : null}
        <div className="flex justify-end">
          <button type="button" className={btnClass} onClick={props.onClose}>{t('Close', 'إغلاق')}</button>
        </div>
      </div>
    </OfficeModal>
  );
}

/* ---------------- protection ---------------- */
export function SheetProtectionDialog(props: {
  open: boolean; ar?: boolean; sheet: Sheet; rangeLabel: string;
  unlocked: ReadonlySet<string>;
  onClose: () => void;
  onProtectSheet: (password: string) => void;
  onUnprotectSheet: (password: string) => boolean;
  onUnlockSheet: (password: string) => boolean;
  onLockAgain: () => void;
  onProtectRange: (password: string) => void;
  onRemoveRange: (id: string, password: string) => boolean;
  onUnlockRange: (id: string, password: string) => boolean;
  onSetLocked: (locked: boolean) => void;
}) {
  const t = useT(props.ar);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [unlockPassword, setUnlockPassword] = useState('');
  const [message, setMessage] = useState('');
  const protection = props.sheet.protection;
  const sheetUnlocked = props.unlocked.has(`sheet:${props.sheet.id}`);
  useEffect(() => {
    if (props.open) { setPassword(''); setConfirm(''); setUnlockPassword(''); setMessage(''); }
  }, [props.open]);
  const checkConfirm = () => {
    if (password && password !== confirm) {
      setMessage(t('Passwords do not match.', 'كلمتا المرور غير متطابقتين.'));
      return false;
    }
    return true;
  };
  return (
    <OfficeModal open={props.open} onClose={props.onClose} title={t('Sheet protection', 'حماية الورقة')} panelClassName="max-w-[520px]">
      <div className="max-h-[75vh] space-y-4 overflow-y-auto p-4 text-[13px]" dir={props.ar ? 'rtl' : 'ltr'}>
        <p className="rounded bg-amber-50 px-3 py-2 text-[12px] leading-5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          {t('App-level protection: protected cells cannot be edited in IMKAN Sheet until unlocked. Only a salted hash of the password is stored — never the password itself. This is not file encryption.',
            'حماية على مستوى التطبيق: لا يمكن تحرير الخلايا المحمية في IMKAN Sheet حتى إلغاء القفل. يُحفظ فقط تجزئة مملّحة لكلمة المرور — وليس كلمة المرور نفسها. هذه ليست تشفيرًا للملف.')}
        </p>
        <div>
          <div className="mb-1 font-semibold">
            {t('Whole sheet', 'الورقة كاملة')}
            {' — '}
            {protection?.enabled
              ? sheetUnlocked ? t('protected, unlocked for this session', 'محمية، مفتوحة لهذه الجلسة') : t('protected', 'محمية')
              : t('not protected', 'غير محمية')}
          </div>
          {!protection?.enabled ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <label><span className={labelClass}>{t('Password (optional)', 'كلمة المرور (اختياري)')}</span>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} /></label>
                <label><span className={labelClass}>{t('Confirm password', 'تأكيد كلمة المرور')}</span>
                  <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} /></label>
              </div>
              <p className="text-[12px] text-[#6d7278]">
                {t('Locked cells (the default) become read-only. Unlock specific cells below before protecting if they should stay editable.',
                  'تصبح الخلايا المقفلة (الافتراضي) للقراءة فقط. افتح قفل خلايا محددة أدناه قبل الحماية إذا كان يجب أن تبقى قابلة للتحرير.')}
              </p>
              <button type="button" className={primaryClass} onClick={() => { if (checkConfirm()) { props.onProtectSheet(password); setMessage(t('Sheet is now protected.', 'الورقة محمية الآن.')); } }}>
                {t('Protect sheet', 'حماية الورقة')}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block max-w-[240px]"><span className={labelClass}>{t('Password', 'كلمة المرور')}</span>
                <input type="password" value={unlockPassword} onChange={(e) => setUnlockPassword(e.target.value)} className={inputClass} /></label>
              <div className="flex flex-wrap gap-2">
                {!sheetUnlocked ? (
                  <button type="button" className={primaryClass}
                    onClick={() => setMessage(props.onUnlockSheet(unlockPassword)
                      ? t('Unlocked for this session. Protection stays on the sheet.', 'تم فتح القفل لهذه الجلسة. تبقى الحماية على الورقة.')
                      : t('Wrong password.', 'كلمة مرور خاطئة.'))}>
                    {t('Unlock for this session', 'فتح القفل لهذه الجلسة')}
                  </button>
                ) : (
                  <button type="button" className={btnClass} onClick={() => { props.onLockAgain(); setMessage(t('Locked again.', 'تم القفل مجددًا.')); }}>
                    {t('Lock again', 'القفل مجددًا')}
                  </button>
                )}
                <button type="button" className={btnClass}
                  onClick={() => setMessage(props.onUnprotectSheet(unlockPassword)
                    ? t('Protection removed.', 'تمت إزالة الحماية.')
                    : t('Wrong password.', 'كلمة مرور خاطئة.'))}>
                  {t('Remove protection', 'إزالة الحماية')}
                </button>
              </div>
            </div>
          )}
        </div>
        <div>
          <div className="mb-1 font-semibold">{t(`Selected range ${props.rangeLabel}`, `النطاق المحدد ${props.rangeLabel}`)}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnClass} onClick={() => props.onSetLocked(false)}>{t('Unlock cells', 'فتح قفل الخلايا')}</button>
            <button type="button" className={btnClass} onClick={() => props.onSetLocked(true)}>{t('Lock cells', 'قفل الخلايا')}</button>
            <button type="button" className={btnClass}
              onClick={() => { if (checkConfirm()) { props.onProtectRange(password); setMessage(t(`Range ${props.rangeLabel} is now protected.`, `النطاق ${props.rangeLabel} محمي الآن.`)); } }}>
              {t('Protect this range', 'حماية هذا النطاق')}
            </button>
          </div>
          {(protection?.ranges ?? []).length ? (
            <ul className="mt-2 divide-y divide-[#e8eaed] rounded border border-[#e8eaed] dark:divide-[#33383f] dark:border-[#33383f]">
              {(protection?.ranges ?? []).map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="font-mono" dir="ltr">{entry.range}</span>
                  <span className="text-[11px] text-[#6d7278]">
                    {props.unlocked.has(`range:${entry.id}`) ? t('unlocked this session', 'مفتوح لهذه الجلسة') : t('locked', 'مقفل')}
                  </span>
                  <span className="flex-1" />
                  <button type="button" className={btnClass}
                    onClick={() => setMessage(props.onUnlockRange(entry.id, unlockPassword)
                      ? t('Range unlocked for this session.', 'تم فتح قفل النطاق لهذه الجلسة.')
                      : t('Wrong password (enter it above).', 'كلمة مرور خاطئة (أدخلها أعلاه).'))}>
                    {t('Unlock', 'فتح القفل')}
                  </button>
                  <button type="button" className={btnClass}
                    onClick={() => setMessage(props.onRemoveRange(entry.id, unlockPassword)
                      ? t('Range protection removed.', 'تمت إزالة حماية النطاق.')
                      : t('Wrong password (enter it above).', 'كلمة مرور خاطئة (أدخلها أعلاه).'))}>
                    {t('Remove', 'إزالة')}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {message ? <div role="status" className="rounded bg-[#eef6ee] px-3 py-2 text-[12px] dark:bg-[#1e2b1e]">{message}</div> : null}
        <div className="flex justify-end">
          <button type="button" className={btnClass} onClick={props.onClose}>{t('Close', 'إغلاق')}</button>
        </div>
      </div>
    </OfficeModal>
  );
}

/* ---------------- image ---------------- */
export function SheetImageDialog(props: {
  open: boolean; ar?: boolean; selected: string; onClose: () => void;
  onInsert: (src: string, alt: string, width: number, height: number) => string | null;
}) {
  const t = useT(props.ar);
  const [src, setSrc] = useState('');
  const [alt, setAlt] = useState('');
  const [width, setWidth] = useState(320);
  const [height, setHeight] = useState(200);
  const [error, setError] = useState('');
  useEffect(() => { if (props.open) { setSrc(''); setAlt(''); setError(''); } }, [props.open]);
  const onFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const problem = validateImageSrc(result);
      if (problem) { setError(problem); return; }
      setSrc(result);
      setError('');
      if (!alt) setAlt(file.name.replace(/\.[^.]+$/, ''));
    };
    reader.onerror = () => setError(t('Could not read that file.', 'تعذر قراءة ذلك الملف.'));
    reader.readAsDataURL(file);
  };
  return (
    <OfficeModal open={props.open} onClose={props.onClose} title={t('Insert image', 'إدراج صورة')} panelClassName="max-w-[480px]">
      <div className="space-y-3 p-4 text-[13px]" dir={props.ar ? 'rtl' : 'ltr'}>
        <p className="text-[12px] text-[#6d7278]">
          {t(`The image is anchored at ${props.selected}. Drag to move it, use the corner handle to resize, and the × button to delete.`,
            `تُثبّت الصورة عند ${props.selected}. اسحبها للتحريك، واستخدم مقبض الزاوية لتغيير الحجم، وزر × للحذف.`)}
        </p>
        <label className="block">
          <span className={labelClass}>{t('Upload image', 'رفع صورة')}</span>
          <input type="file" accept="image/*" className="mt-1 block w-full text-[12px]" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <label className="block">
          <span className={labelClass}>{t('…or image URL (https)', '…أو رابط صورة (https)')}</span>
          <input value={src.startsWith('data:') ? '' : src} onChange={(e) => setSrc(e.target.value)} dir="ltr" placeholder="https://…" className={inputClass} />
        </label>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={alt} className="max-h-40 w-full rounded border border-[#e8eaed] object-contain dark:border-[#33383f]" />
        ) : null}
        <label className="block">
          <span className={labelClass}>{t('Alt text', 'النص البديل')}</span>
          <input value={alt} onChange={(e) => setAlt(e.target.value)} className={inputClass} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label><span className={labelClass}>{t('Width (px)', 'العرض (بكسل)')}</span>
            <input type="number" min={40} max={1200} value={width} onChange={(e) => setWidth(Number(e.target.value))} className={inputClass} /></label>
          <label><span className={labelClass}>{t('Height (px)', 'الارتفاع (بكسل)')}</span>
            <input type="number" min={40} max={1200} value={height} onChange={(e) => setHeight(Number(e.target.value))} className={inputClass} /></label>
        </div>
        {error ? <div role="alert" className="text-[12px] text-red-600">{error}</div> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnClass} onClick={props.onClose}>{t('Cancel', 'إلغاء')}</button>
          <button
            type="button" className={primaryClass} disabled={!src}
            onClick={() => {
              const problem = props.onInsert(src, alt, width, height);
              if (problem) setError(problem);
              else props.onClose();
            }}
          >
            {t('Insert', 'إدراج')}
          </button>
        </div>
      </div>
    </OfficeModal>
  );
}

/* ---------------- sparkline ---------------- */
export function SheetSparklineDialog(props: {
  open: boolean; ar?: boolean; selected: string; defaultRange: string;
  existing?: { id: string; range: string; type: SparklineType } | null;
  onClose: () => void;
  onInsert: (range: string, type: SparklineType, color: string) => void;
  onDelete: () => void;
}) {
  const t = useT(props.ar);
  const [range, setRange] = useState('');
  const [type, setType] = useState<SparklineType>('line');
  const [color, setColor] = useState('#056dff');
  useEffect(() => {
    if (!props.open) return;
    setRange(props.existing?.range ?? props.defaultRange);
    setType(props.existing?.type ?? 'line');
  }, [props.open, props.defaultRange, props.existing]);
  return (
    <OfficeModal open={props.open} onClose={props.onClose} title={t('Sparkline', 'خط مصغر')} panelClassName="max-w-[420px]">
      <div className="space-y-3 p-4 text-[13px]" dir={props.ar ? 'rtl' : 'ltr'}>
        <p className="text-[12px] text-[#6d7278]">
          {t(`A small in-cell chart in ${props.selected} summarising a data range.`,
            `مخطط صغير داخل الخلية ${props.selected} يلخص نطاق بيانات.`)}
        </p>
        <label className="block">
          <span className={labelClass}>{t('Data range', 'نطاق البيانات')}</span>
          <input value={range} onChange={(e) => setRange(e.target.value.toUpperCase())} dir="ltr" placeholder="A1:A10" className={inputClass} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label><span className={labelClass}>{t('Type', 'النوع')}</span>
            <select value={type} onChange={(e) => setType(e.target.value as SparklineType)} className={inputClass}>
              <option value="line">{t('Line', 'خطي')}</option>
              <option value="column">{t('Column', 'أعمدة')}</option>
              <option value="winLoss">{t('Win/Loss', 'فوز/خسارة')}</option>
            </select></label>
          <label><span className={labelClass}>{t('Colour', 'اللون')}</span>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="mt-1 h-8 w-full rounded border border-[#d4d7da] dark:border-[#3a4048]" /></label>
        </div>
        <div className="flex justify-end gap-2">
          {props.existing ? (
            <button type="button" className={btnClass} onClick={() => { props.onDelete(); props.onClose(); }}>
              {t('Delete sparkline', 'حذف الخط المصغر')}
            </button>
          ) : null}
          <button type="button" className={btnClass} onClick={props.onClose}>{t('Cancel', 'إلغاء')}</button>
          <button type="button" className={primaryClass} disabled={!range.trim()}
            onClick={() => { props.onInsert(range.trim(), type, color); props.onClose(); }}>
            {t('Insert', 'إدراج')}
          </button>
        </div>
      </div>
    </OfficeModal>
  );
}

/* ---------------- external data ---------------- */
export function SheetExternalDataDialog(props: {
  open: boolean; ar?: boolean; selected: string; sheet: Sheet;
  onClose: () => void;
  onImport: (input: {
    text: string; name: string; kind: 'url' | 'file'; url?: string; fileName?: string;
    anchor: string; delimiter: string; hasHeader: boolean; mappingText: string;
  }) => string;
  onRefresh: (sourceId: string, text: string) => string;
  onDeleteSource: (sourceId: string) => void;
}) {
  const t = useT(props.ar);
  const [url, setUrl] = useState('');
  const [anchor, setAnchor] = useState('');
  const [delimiter, setDelimiter] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [mappingText, setMappingText] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (props.open) { setAnchor(props.selected); setMessage(''); }
  }, [props.open, props.selected]);
  const fetchCsv = async (target: string): Promise<string> => {
    const response = await fetch(target);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  };
  const importFromUrl = async () => {
    setBusy(true);
    try {
      const text = await fetchCsv(url.trim());
      setMessage(props.onImport({
        text, name: url.trim().split('/').pop() || 'CSV', kind: 'url', url: url.trim(),
        anchor, delimiter, hasHeader, mappingText,
      }));
    } catch (e: any) {
      setMessage(t(
        `Could not fetch that URL (${e?.message ?? 'network error'}). The server must allow cross-origin requests (CORS); otherwise download the CSV and import the file instead.`,
        `تعذر جلب ذلك الرابط (${e?.message ?? 'خطأ شبكة'}). يجب أن يسمح الخادم بطلبات CORS؛ وإلا نزّل CSV واستورد الملف بدلًا من ذلك.`,
      ));
    } finally {
      setBusy(false);
    }
  };
  const importFromFile = (file: File | undefined) => {
    if (!file) return;
    void file.text().then((text) => {
      setMessage(props.onImport({
        text, name: file.name, kind: 'file', fileName: file.name,
        anchor, delimiter, hasHeader, mappingText,
      }));
    }).catch(() => setMessage(t('Could not read that file.', 'تعذر قراءة ذلك الملف.')));
  };
  const refreshSource = async (sourceId: string, sourceUrl?: string) => {
    if (!sourceUrl) return;
    setBusy(true);
    try {
      const text = await fetchCsv(sourceUrl);
      setMessage(props.onRefresh(sourceId, text));
    } catch (e: any) {
      setMessage(t(`Refresh failed (${e?.message ?? 'network error'}).`, `فشل التحديث (${e?.message ?? 'خطأ شبكة'}).`));
    } finally {
      setBusy(false);
    }
  };
  return (
    <OfficeModal open={props.open} onClose={props.onClose} title={t('Import external CSV', 'استيراد CSV خارجي')} panelClassName="max-w-[560px]">
      <div className="max-h-[75vh] space-y-3 overflow-y-auto p-4 text-[13px]" dir={props.ar ? 'rtl' : 'ltr'}>
        <p className="text-[12px] text-[#6d7278]">
          {t('Import CSV from a URL or file into the sheet. The source, anchor and column mapping are saved so you can refresh later.',
            'استورد CSV من رابط أو ملف إلى الورقة. يُحفظ المصدر والمرساة وتخطيط الأعمدة لتتمكن من التحديث لاحقًا.')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <label><span className={labelClass}>{t('Anchor cell', 'خلية المرساة')}</span>
            <input value={anchor} onChange={(e) => setAnchor(e.target.value.toUpperCase())} dir="ltr" className={inputClass} /></label>
          <label><span className={labelClass}>{t('Delimiter (empty = detect)', 'الفاصل (فارغ = كشف تلقائي)')}</span>
            <select value={delimiter} onChange={(e) => setDelimiter(e.target.value)} className={inputClass}>
              <option value="">{t('Detect', 'كشف تلقائي')}</option>
              <option value=",">{t('Comma', 'فاصلة')}</option>
              <option value=";">{t('Semicolon', 'فاصلة منقوطة')}</option>
              <option value={'\t'}>{t('Tab', 'جدولة')}</option>
              <option value="|">|</option>
            </select></label>
          <label className="col-span-2"><span className={labelClass}>{t('Column mapping (e.g. 1,3,skip,2 — empty = all columns in order)', 'تخطيط الأعمدة (مثال 1,3,skip,2 — فارغ = كل الأعمدة بالترتيب)')}</span>
            <input value={mappingText} onChange={(e) => setMappingText(e.target.value)} dir="ltr" placeholder="1,2,3" className={inputClass} /></label>
        </div>
        <label className="flex items-center gap-2 text-[12px]">
          <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
          {t('First row is a header', 'الصف الأول ترويسة')}
        </label>
        <div className="flex items-end gap-2">
          <label className="flex-1"><span className={labelClass}>{t('CSV URL', 'رابط CSV')}</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" placeholder="https://…" className={inputClass} /></label>
          <button type="button" className={primaryClass} disabled={!url.trim() || busy} onClick={() => void importFromUrl()}>
            {busy ? t('Fetching…', 'جارٍ الجلب…') : t('Import from URL', 'استيراد من رابط')}
          </button>
        </div>
        <label className="block">
          <span className={labelClass}>{t('…or CSV file', '…أو ملف CSV')}</span>
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="mt-1 block w-full text-[12px]" onChange={(e) => importFromFile(e.target.files?.[0])} />
        </label>
        {(props.sheet.externalData ?? []).length ? (
          <div>
            <div className="mb-1 font-semibold">{t('Saved sources', 'المصادر المحفوظة')}</div>
            <ul className="divide-y divide-[#e8eaed] rounded border border-[#e8eaed] dark:divide-[#33383f] dark:border-[#33383f]">
              {(props.sheet.externalData ?? []).map((source) => (
                <li key={source.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{source.name}</span>
                    <span className="block truncate text-[11px] text-[#6d7278]" dir="ltr">
                      {source.kind === 'url' ? source.url : source.fileName} · {source.anchor} · {source.rowCount ?? 0}×{source.colCount ?? 0}
                    </span>
                  </span>
                  {source.kind === 'url' ? (
                    <button type="button" className={btnClass} disabled={busy} onClick={() => void refreshSource(source.id, source.url)}>
                      {t('Refresh', 'تحديث')}
                    </button>
                  ) : (
                    <label className={`${btnClass} cursor-pointer`}>
                      {t('Refresh from file', 'تحديث من ملف')}
                      <input
                        type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void file.text().then((text) => setMessage(props.onRefresh(source.id, text)));
                        }}
                      />
                    </label>
                  )}
                  <button type="button" className={btnClass} onClick={() => props.onDeleteSource(source.id)}>{t('Remove', 'إزالة')}</button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {message ? <div role="status" className="rounded bg-[#eef6ee] px-3 py-2 text-[12px] dark:bg-[#1e2b1e]">{message}</div> : null}
        <div className="flex justify-end">
          <button type="button" className={btnClass} onClick={props.onClose}>{t('Close', 'إغلاق')}</button>
        </div>
      </div>
    </OfficeModal>
  );
}

/* ---------------- print preview ---------------- */
export function SheetPrintPreviewDialog(props: {
  open: boolean; ar?: boolean; sheet: Sheet; workbook: Workbook;
  onClose: () => void; onPrint: () => void; onOpenSetup: () => void;
}) {
  const t = useT(props.ar);
  const preview = useMemo(
    () => (props.open ? buildPrintPreview(props.sheet) : null),
    [props.open, props.sheet],
  );
  if (!preview) return null;
  return (
    <OfficeModal open={props.open} onClose={props.onClose} title={t('Print preview', 'معاينة الطباعة')} panelClassName="max-w-[760px]">
      <div className="max-h-[80vh] space-y-3 overflow-y-auto bg-[#e8eaed] p-4 text-[13px] dark:bg-[#171a1e]" dir={props.ar ? 'rtl' : 'ltr'}>
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span>
            {preview.paperSize} · {preview.orientation === 'landscape' ? t('Landscape', 'أفقي') : t('Portrait', 'عمودي')}
            {' · '}{t('Scale', 'المقياس')} {preview.scalePercent}%
            {' · '}{preview.pages.length} {t('page(s)', 'صفحة')}
            {preview.repeatRows ? ` · ${t('repeating', 'تكرار')} ${preview.repeatRows} ${t('row(s)', 'صف')}` : ''}
          </span>
          <span className="flex-1" />
          <button type="button" className={btnClass} onClick={() => { props.onClose(); props.onOpenSetup(); }}>{t('Page setup…', 'إعداد الصفحة…')}</button>
          <button type="button" className={primaryClass} onClick={props.onPrint}>{t('Print', 'طباعة')}</button>
        </div>
        {preview.pages.slice(0, 50).map((page) => (
          <div
            key={page.index}
            className="mx-auto flex w-full max-w-[640px] flex-col bg-white text-black shadow"
            style={{ aspectRatio: `${preview.pageWidthMm} / ${preview.pageHeightMm}`, padding: `${preview.marginMm * 1.6}px` }}
          >
            {page.header ? <div className="pb-1 text-center text-[11px] text-[#555]">{page.header}</div> : null}
            <div className="min-h-0 flex-1 overflow-hidden">
              <table className="w-full border-collapse text-[11px]" dir="ltr">
                <tbody>
                  {page.rows.map((r) => (
                    <tr key={r}>
                      {page.cols.map((c) => {
                        const key = cellKey(r, c);
                        const cell = props.sheet.cells[key];
                        return (
                          <td
                            key={c}
                            className={`max-w-[140px] truncate px-1 py-0.5 ${preview.gridlines ? 'border border-[#d8dce0]' : ''}`}
                            style={{
                              fontWeight: cell?.format?.bold ? 700 : 400,
                              fontStyle: cell?.format?.italic ? 'italic' : 'normal',
                              color: cell?.format?.color,
                              background: cell?.format?.background,
                              textAlign: cell?.format?.align === 'center' ? 'center' : cell?.format?.align === 'end' ? 'right' : 'left',
                            }}
                          >
                            {formulaDisplay(cell, props.sheet, props.workbook, cell?.arrayFormula ? key : undefined)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {page.footer ? <div className="pt-1 text-center text-[11px] text-[#555]">{page.footer}</div> : null}
            <div className="pt-1 text-center text-[10px] text-[#888]">
              {t('Page', 'صفحة')} {page.index} / {page.total}
            </div>
          </div>
        ))}
        {preview.pages.length > 50 ? (
          <p className="text-center text-[12px]">
            {t(`Showing the first 50 of ${preview.pages.length} pages in preview. Narrow the print area in Page setup to preview the rest.`,
              `يُعرض أول 50 من ${preview.pages.length} صفحة في المعاينة. ضيّق نطاق الطباعة في إعداد الصفحة لمعاينة الباقي.`)}
          </p>
        ) : null}
        <div className="flex justify-end">
          <button type="button" className={btnClass} onClick={props.onClose}>{t('Close', 'إغلاق')}</button>
        </div>
      </div>
    </OfficeModal>
  );
}
