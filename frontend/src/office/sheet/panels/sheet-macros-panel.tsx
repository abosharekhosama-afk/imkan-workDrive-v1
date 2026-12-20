'use client';

/**
 * Macro manager + custom-function editor for IMKAN Sheet.
 * Custom functions are formulas with parameters (safe formula engine, no
 * JavaScript). Macros are recorded step lists replayed with parameters.
 */
import { useState } from 'react';
import type { SheetCustomFunction, SheetMacro, Workbook } from '../model.ts';
import {
  deleteCustomFunction, deleteMacro, describeMacroStep, runMacro,
  upsertCustomFunction, upsertMacro, validateCustomFunction,
} from '../macros-logic.ts';
import { evalFormula } from '../model.ts';

const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', border: '1px solid var(--wz-line,#d4d7da)',
  borderRadius: 6, padding: '7px 9px', fontSize: 13,
  background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)',
};
const btnStyle: React.CSSProperties = {
  border: '1px solid var(--wz-line,#d4d7da)', borderRadius: 6, padding: '6px 12px', fontSize: 12.5,
  background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)', cursor: 'pointer',
};
const primaryStyle: React.CSSProperties = { ...btnStyle, background: 'var(--wz-accent,#1e9e57)', borderColor: 'var(--wz-accent,#1e9e57)', color: '#fff', fontWeight: 600 };
const cardStyle: React.CSSProperties = { border: '1px solid var(--wz-line,#e3e6ea)', borderRadius: 8, padding: 12, marginBottom: 12 };
const muted: React.CSSProperties = { color: 'var(--wz-muted,#5f6b7a)', fontSize: 12 };

export function SheetMacrosPanel({ ar, doc, recording, recordedSteps, onStartRecording, onStopRecording, onDiscardRecording, onCommit, onClose }: {
  ar: boolean;
  doc: Workbook;
  recording: boolean;
  recordedSteps: number;
  onStartRecording: () => void;
  onStopRecording: (name: string) => void;
  onDiscardRecording: () => void;
  onCommit: (next: Workbook) => void;
  onClose: () => void;
}) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  const [tab, setTab] = useState<'macros' | 'functions'>('macros');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [macroName, setMacroName] = useState('');
  const [paramValues, setParamValues] = useState<Record<string, Record<string, string>>>({});
  const [fnName, setFnName] = useState('');
  const [fnParams, setFnParams] = useState('');
  const [fnBody, setFnBody] = useState('');
  const [fnDescription, setFnDescription] = useState('');
  const [editingFnId, setEditingFnId] = useState<string | null>(null);
  const [testArgs, setTestArgs] = useState('');
  const [testResult, setTestResult] = useState('');

  const macros = doc.macros ?? [];
  const functions = doc.customFunctions ?? [];

  const saveFunction = () => {
    setError(''); setNotice('');
    const result = validateCustomFunction(
      { name: fnName, params: fnParams.split(',').map((p) => p.trim()).filter(Boolean), body: fnBody },
      functions, editingFnId ?? undefined,
    );
    if (!result.ok) {
      const messages: Record<string, [string, string]> = {
        NAME_INVALID: ['Function name must start with a letter or _ and contain letters, digits, _ or .', 'يجب أن يبدأ اسم الدالة بحرف أو _ ويحتوي حروفًا وأرقامًا و_ أو .'],
        NAME_IS_CELL_REF: ['That name looks like a cell reference (e.g. A1). Choose another name.', 'هذا الاسم يشبه مرجع خلية (مثل A1). اختر اسمًا آخر.'],
        NAME_BUILTIN: ['That name is a built-in function and cannot be redefined.', 'هذا الاسم دالة مدمجة ولا يمكن إعادة تعريفها.'],
        NAME_TAKEN: ['A custom function with this name already exists.', 'توجد دالة مخصصة بهذا الاسم بالفعل.'],
        PARAM_INVALID: ['Parameter names must be valid identifiers.', 'يجب أن تكون أسماء المعاملات معرفات صالحة.'],
        PARAM_DUPLICATE: ['Parameter names must be unique.', 'يجب أن تكون أسماء المعاملات فريدة.'],
        TOO_MANY_PARAMS: ['At most 16 parameters.', '16 معاملًا كحد أقصى.'],
        BODY_INVALID: ['Enter a formula body (without =), up to 2000 characters.', 'أدخل جسم صيغة (بدون =) حتى 2000 حرف.'],
      };
      const message = messages[result.error] ?? [result.error, result.error];
      setError(ar ? message[1] : message[0]);
      return;
    }
    const now = new Date().toISOString();
    const fn: SheetCustomFunction = {
      id: editingFnId ?? `fn-${Date.now()}`,
      ...result.fn,
      description: fnDescription.trim() || undefined,
      createdAt: functions.find((f) => f.id === editingFnId)?.createdAt ?? now,
      updatedAt: now,
    };
    onCommit(upsertCustomFunction(doc, fn));
    setNotice(t(`Function ${fn.name} saved. Use it in any cell: =${fn.name}(${fn.params.join(', ')})`, `حُفظت الدالة ${fn.name}. استخدمها في أي خلية: =${fn.name}(${fn.params.join(', ')})`));
    setFnName(''); setFnParams(''); setFnBody(''); setFnDescription(''); setEditingFnId(null); setTestResult('');
  };

  const testFunction = () => {
    const name = fnName.trim().toUpperCase();
    if (!name) { setTestResult(t('Enter a function name first.', 'أدخل اسم الدالة أولًا.')); return; }
    const draft: Workbook = {
      ...doc,
      customFunctions: [...functions.filter((f) => f.name.toUpperCase() !== name),
        { id: 'draft', name, params: fnParams.split(',').map((p) => p.trim()).filter(Boolean), body: fnBody.trim().replace(/^=/, '') }],
    };
    const sheet = draft.sheets.find((s) => s.id === draft.activeSheet) ?? draft.sheets[0];
    try {
      const value = evalFormula(`=${name}(${testArgs})`, sheet, new Set(), draft);
      setTestResult(`=${name}(${testArgs}) → ${JSON.stringify(value)}`);
    } catch {
      setTestResult(t('The formula could not be evaluated with those arguments.', 'تعذر تقييم الصيغة بهذه الوسائط.'));
    }
  };

  const runOne = (macro: SheetMacro) => {
    const values: Record<string, string> = {};
    for (const param of macro.parameters ?? []) {
      values[param.name] = paramValues[macro.id]?.[param.name] ?? param.defaultValue ?? '';
    }
    const result = runMacro(doc, macro, values);
    onCommit(result.workbook);
    setNotice(result.skipped.length
      ? t(`Macro ran: ${result.applied} step(s) applied, ${result.skipped.length} skipped.`, `عمل الماكرو: طُبّقت ${result.applied} خطوة وتُخطّيت ${result.skipped.length}.`)
      : t(`Macro ran: ${result.applied} step(s) applied.`, `عمل الماكرو: طُبّقت ${result.applied} خطوة.`));
  };

  const addParameter = (macro: SheetMacro) => {
    const name = `param${(macro.parameters?.length ?? 0) + 1}`;
    onCommit(upsertMacro(doc, { ...macro, parameters: [...(macro.parameters ?? []), { name, label: name }] }));
  };

  return (
    <aside dir={ar ? 'rtl' : 'ltr'} aria-label={t('Macros and custom functions', 'الماكرو والدوال المخصصة')}
      style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, width: '100%', background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)', fontSize: 13 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--wz-line,#e3e6ea)' }}>
        <strong style={{ fontSize: 15 }}>{t('Macros & custom functions', 'الماكرو والدوال المخصصة')}</strong>
        <button type="button" style={btnStyle} onClick={onClose} aria-label={t('Close', 'إغلاق')}>×</button>
      </div>
      <div style={{ overflowY: 'auto', padding: 16, minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }} role="tablist">
          <button type="button" style={tab === 'macros' ? primaryStyle : btnStyle} onClick={() => setTab('macros')}>{t('Macros', 'الماكرو')}</button>
          <button type="button" style={tab === 'functions' ? primaryStyle : btnStyle} onClick={() => setTab('functions')}>{t('Custom functions', 'الدوال المخصصة')}</button>
        </div>
        {error ? <div role="alert" style={{ background: '#fce8e6', color: '#7a1a14', borderRadius: 8, padding: '8px 10px', fontSize: 12.5, marginBottom: 10 }}>{error}</div> : null}
        {notice ? <div role="status" style={{ background: '#e6f4ea', color: '#137333', borderRadius: 8, padding: '8px 10px', fontSize: 12.5, marginBottom: 10 }}>{notice}</div> : null}

        {tab === 'macros' ? (
          <div>
            <div style={cardStyle}>
              <strong style={{ fontSize: 13 }}>{t('Record a macro', 'تسجيل ماكرو')}</strong>
              <p style={muted}>{t('Recording captures value/formula edits, formatting, sort, filter and row insert/delete as replayable steps. No scripts run.', 'يلتقط التسجيل تعديلات القيم/الصيغ والتنسيق والفرز والتصفية وإدراج/حذف الصفوف كخطوات قابلة لإعادة التشغيل. لا تعمل أي نصوص برمجية.')}</p>
              {recording ? (
                <div>
                  <div role="status" style={{ color: '#b3261e', fontWeight: 600, fontSize: 12.5, marginBottom: 8 }}>
                    ● {t('Recording…', 'جارٍ التسجيل…')} {recordedSteps} {t('step(s) captured', 'خطوة ملتقطة')}
                  </div>
                  <input style={inputStyle} value={macroName} onChange={(e) => setMacroName(e.target.value)}
                    placeholder={t('Macro name', 'اسم الماكرو')} aria-label={t('Macro name', 'اسم الماكرو')} />
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                    <button type="button" style={primaryStyle} disabled={!macroName.trim() || recordedSteps === 0}
                      onClick={() => { onStopRecording(macroName.trim()); setMacroName(''); setNotice(t('Macro saved in this workbook.', 'حُفظ الماكرو في هذا المصنف.')); }}>
                      {t('Stop & save macro', 'إيقاف وحفظ الماكرو')}
                    </button>
                    <button type="button" style={btnStyle} onClick={onDiscardRecording}>{t('Discard', 'تجاهل')}</button>
                  </div>
                </div>
              ) : (
                <button type="button" style={primaryStyle} onClick={onStartRecording}>{t('● Start recording', '● بدء التسجيل')}</button>
              )}
            </div>
            {macros.length === 0 ? <p style={muted}>{t('No macros in this workbook yet.', 'لا يوجد ماكرو في هذا المصنف بعد.')}</p> : null}
            {macros.map((macro) => (
              <div key={macro.id} style={cardStyle} data-macro={macro.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 13.5 }}>{macro.name}</strong>
                  <span style={muted}>{macro.steps.length} {t('step(s)', 'خطوة')}</span>
                </div>
                {macro.description ? <p style={muted}>{macro.description}</p> : null}
                <details style={{ marginTop: 6 }}>
                  <summary style={{ fontSize: 12.5, cursor: 'pointer', fontWeight: 600 }}>{t('Steps', 'الخطوات')}</summary>
                  <ol style={{ margin: '6px 0 0', paddingInlineStart: 20, fontSize: 12 }}>
                    {macro.steps.map((step, i) => <li key={i}>{describeMacroStep(step, ar)}</li>)}
                  </ol>
                </details>
                {(macro.parameters ?? []).map((param) => (
                  <label key={param.name} style={{ display: 'block', fontSize: 12.5, marginTop: 8 }}>
                    {param.label} <span style={muted} dir="ltr">{`{{${param.name}}}`}</span>
                    <input style={{ ...inputStyle, marginTop: 4 }}
                      value={paramValues[macro.id]?.[param.name] ?? param.defaultValue ?? ''}
                      onChange={(e) => setParamValues((all) => ({ ...all, [macro.id]: { ...(all[macro.id] ?? {}), [param.name]: e.target.value } }))}
                      aria-label={param.label} />
                  </label>
                ))}
                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  <button type="button" style={primaryStyle} onClick={() => runOne(macro)}>{t('Run macro', 'تشغيل الماكرو')}</button>
                  <button type="button" style={btnStyle} onClick={() => addParameter(macro)}>{t('Add parameter', 'إضافة معامل')}</button>
                  <button type="button" style={{ ...btnStyle, color: '#b3261e' }} onClick={() => onCommit(deleteMacro(doc, macro.id))}>{t('Delete', 'حذف')}</button>
                </div>
                <p style={muted}>{t('Use {{param1}} inside recorded value/formula steps to substitute the parameter at run time.', 'استخدم {{param1}} داخل خطوات القيمة/الصيغة المسجلة لاستبدال المعامل عند التشغيل.')}</p>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div style={cardStyle}>
              <strong style={{ fontSize: 13 }}>{editingFnId ? t('Edit custom function', 'تحرير دالة مخصصة') : t('New custom function', 'دالة مخصصة جديدة')}</strong>
              <p style={muted}>{t('A formula with parameters, e.g. name TAX, parameters price, rate, body price*rate. Stored in the workbook and usable in any cell. Runs in the safe formula engine — no JavaScript.', 'صيغة بمعاملات، مثل الاسم TAX والمعاملات price, rate والجسم price*rate. تُحفظ في المصنف وتُستخدم في أي خلية. تعمل في محرك الصيغ الآمن — بدون JavaScript.')}</p>
              <label style={{ display: 'block', fontSize: 12.5, marginTop: 8 }}>{t('Name', 'الاسم')}
                <input style={{ ...inputStyle, marginTop: 4 }} dir="ltr" value={fnName} onChange={(e) => setFnName(e.target.value)} placeholder="TAX" aria-label={t('Function name', 'اسم الدالة')} />
              </label>
              <label style={{ display: 'block', fontSize: 12.5, marginTop: 8 }}>{t('Parameters (comma separated)', 'المعاملات (مفصولة بفواصل)')}
                <input style={{ ...inputStyle, marginTop: 4 }} dir="ltr" value={fnParams} onChange={(e) => setFnParams(e.target.value)} placeholder="price, rate" aria-label={t('Function parameters', 'معاملات الدالة')} />
              </label>
              <label style={{ display: 'block', fontSize: 12.5, marginTop: 8 }}>{t('Formula body (without =)', 'جسم الصيغة (بدون =)')}
                <input style={{ ...inputStyle, marginTop: 4 }} dir="ltr" value={fnBody} onChange={(e) => setFnBody(e.target.value)} placeholder="price*rate" aria-label={t('Function body', 'جسم الدالة')} />
              </label>
              <label style={{ display: 'block', fontSize: 12.5, marginTop: 8 }}>{t('Description (optional)', 'الوصف (اختياري)')}
                <input style={{ ...inputStyle, marginTop: 4 }} value={fnDescription} onChange={(e) => setFnDescription(e.target.value)} aria-label={t('Function description', 'وصف الدالة')} />
              </label>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" style={primaryStyle} onClick={saveFunction}>{editingFnId ? t('Save changes', 'حفظ التغييرات') : t('Create function', 'إنشاء الدالة')}</button>
                {editingFnId ? <button type="button" style={btnStyle} onClick={() => { setEditingFnId(null); setFnName(''); setFnParams(''); setFnBody(''); setFnDescription(''); }}>{t('Cancel edit', 'إلغاء التحرير')}</button> : null}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <input style={{ ...inputStyle, width: 180 }} dir="ltr" value={testArgs} onChange={(e) => setTestArgs(e.target.value)}
                  placeholder="100, 0.15" aria-label={t('Test arguments', 'وسائط الاختبار')} />
                <button type="button" style={btnStyle} onClick={testFunction}>{t('Test', 'اختبار')}</button>
                {testResult ? <span dir="ltr" style={{ fontSize: 12.5 }}>{testResult}</span> : null}
              </div>
            </div>
            {functions.length === 0 ? <p style={muted}>{t('No custom functions in this workbook yet.', 'لا توجد دوال مخصصة في هذا المصنف بعد.')}</p> : null}
            {functions.map((fn) => (
              <div key={fn.id} style={cardStyle} data-custom-function={fn.name}>
                <strong dir="ltr" style={{ fontSize: 13.5 }}>{fn.name}({fn.params.join(', ')})</strong>
                <div dir="ltr" style={{ ...muted, textAlign: ar ? 'right' : 'left' }}>= {fn.body}</div>
                {fn.description ? <p style={muted}>{fn.description}</p> : null}
                <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  <button type="button" style={btnStyle} onClick={() => {
                    setEditingFnId(fn.id); setFnName(fn.name); setFnParams(fn.params.join(', '));
                    setFnBody(fn.body); setFnDescription(fn.description ?? '');
                  }}>{t('Edit', 'تحرير')}</button>
                  <button type="button" style={{ ...btnStyle, color: '#b3261e' }} onClick={() => onCommit(deleteCustomFunction(doc, fn.id))}>{t('Delete', 'حذف')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
