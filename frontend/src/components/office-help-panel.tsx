'use client';

/** Searchable in-editor help center + keyboard shortcuts panel (ar/en). */
import { useMemo, useState } from 'react';
import { searchHelpTopics, shortcutsForApp, type OfficeHelpApp } from '@/office/shared/office-help-logic';

export const HELP_EVENT = 'imkan-office-open-help';
export function openOfficeHelp() {
  window.dispatchEvent(new CustomEvent(HELP_EVENT));
}

export function OfficeHelpPanel({ app, ar, open, onClose }: {
  app: OfficeHelpApp; ar: boolean; open: boolean; onClose: () => void;
}) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'topics' | 'shortcuts'>('topics');
  const topics = useMemo(() => searchHelpTopics(app, query), [app, query]);
  const shortcuts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = shortcutsForApp(app);
    return q ? all.filter((s) => `${s.keys} ${s.en} ${s.ar}`.toLowerCase().includes(q)) : all;
  }, [app, query]);
  if (!open) return null;
  const appName = app === 'writer' ? 'Writer' : app === 'sheet' ? 'Sheet' : 'Show';
  return (
    <div dir={ar ? 'rtl' : 'ltr'} role="dialog" aria-modal="true" aria-label={t(`${appName} help`, `مساعدة ${appName}`)}
      style={{ position: 'fixed', inset: 0, zIndex: 150, background: 'rgba(15,23,42,.35)', display: 'flex', justifyContent: 'flex-end' }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside style={{
        width: 'min(460px,100vw)', height: '100%', overflowY: 'auto', padding: 16, boxSizing: 'border-box',
        background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)',
        borderInlineStart: '1px solid var(--wz-line,#e3e6ea)', boxShadow: 'var(--wz-menu-shadow,0 8px 24px rgba(15,23,42,.2))',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 15 }}>{t(`${appName} help`, `مساعدة ${appName}`)}</strong>
          <button type="button" onClick={onClose} aria-label={t('Close help', 'إغلاق المساعدة')}
            style={{ border: '1px solid var(--wz-line,#d4d7da)', borderRadius: 6, padding: '4px 10px', background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)', cursor: 'pointer' }}>×</button>
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} autoFocus
          placeholder={t('Search help…', 'ابحث في المساعدة…')} aria-label={t('Search help', 'بحث في المساعدة')}
          style={{
            width: '100%', boxSizing: 'border-box', marginTop: 12, border: '1px solid var(--wz-line,#d4d7da)',
            borderRadius: 6, padding: '8px 10px', fontSize: 13,
            background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)',
          }} />
        <div style={{ display: 'flex', gap: 8, margin: '12px 0' }} role="tablist">
          {(['topics', 'shortcuts'] as const).map((key) => (
            <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key}
              style={{
                border: '1px solid var(--wz-line,#d4d7da)', borderRadius: 6, padding: '6px 12px', fontSize: 12.5, cursor: 'pointer',
                background: tab === key ? 'var(--wz-accent,#2c66dd)' : 'var(--wz-surface,#fff)',
                color: tab === key ? '#fff' : 'var(--wz-text,#212121)', fontWeight: tab === key ? 600 : 400,
              }}>
              {key === 'topics' ? t('Topics', 'المواضيع') : t('Keyboard shortcuts', 'اختصارات لوحة المفاتيح')}
            </button>
          ))}
        </div>
        {tab === 'topics' ? (
          topics.length === 0 ? (
            <p style={{ color: 'var(--wz-muted,#5f6b7a)', fontSize: 13 }}>{t('No help topics match your search.', 'لا توجد مواضيع مساعدة مطابقة لبحثك.')}</p>
          ) : topics.map((topic) => (
            <article key={topic.id} style={{ border: '1px solid var(--wz-line,#e3e6ea)', borderRadius: 8, padding: 12, marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 13.5 }}>{ar ? topic.titleAr : topic.titleEn}</h3>
              <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.65, color: 'var(--wz-muted,#5f6b7a)' }}>{ar ? topic.bodyAr : topic.bodyEn}</p>
            </article>
          ))
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <tbody>
              {shortcuts.map((shortcut) => (
                <tr key={`${shortcut.keys}-${shortcut.en}`} style={{ borderBottom: '1px solid var(--wz-line,#e3e6ea)' }}>
                  <td dir="ltr" style={{ padding: '7px 8px 7px 0', whiteSpace: 'nowrap', fontWeight: 600, textAlign: 'left' }}>
                    <kbd style={{ border: '1px solid var(--wz-line,#d4d7da)', borderBottomWidth: 2, borderRadius: 4, padding: '1px 6px', fontFamily: 'inherit', background: 'var(--wz-hover,#f3f5f7)' }}>{shortcut.keys}</kbd>
                  </td>
                  <td style={{ padding: '7px 0' }}>{ar ? shortcut.ar : shortcut.en}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </aside>
    </div>
  );
}
