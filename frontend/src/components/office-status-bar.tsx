'use client';

/**
 * Unified IMKAN Office status bar (Phase 1 shell): charcoal/blue reference
 * style shared by Writer, Sheet and Show. Save state, revision, app and zoom
 * in one consistent strip, Arabic/English, phone-safe (no horizontal overflow).
 */
export function OfficeStatusBar({
  app,
  ar = false,
  saved,
  saving,
  revision,
  zoom,
  detail,
}: {
  app: 'Writer' | 'Sheet' | 'Show';
  ar?: boolean;
  saved?: boolean;
  saving?: boolean;
  revision?: number;
  zoom?: number;
  detail?: string;
}) {
  const saveLabel = saving
    ? ar ? 'جارٍ الحفظ…' : 'Saving…'
    : saved
      ? ar ? 'تم الحفظ' : 'Saved'
      : ar ? 'تغييرات غير محفوظة' : 'Unsaved changes';
  return (
    <footer
      className="imkan-office-statusbar"
      dir={ar ? 'rtl' : 'ltr'}
      aria-live="polite"
    >
      <span className="imkan-office-statusbar-app">IMKAN {app}</span>
      <span className={`imkan-office-statusbar-save${saving ? ' is-saving' : saved ? ' is-saved' : ' is-dirty'}`}>
        <span aria-hidden="true" className="imkan-office-statusbar-dot" />
        {saveLabel}
      </span>
      {revision !== undefined && (
        <span className="imkan-office-statusbar-meta">{ar ? 'المراجعة' : 'Revision'} {revision}</span>
      )}
      {detail && <span className="imkan-office-statusbar-meta imkan-office-statusbar-detail">{detail}</span>}
      <span className="imkan-office-statusbar-spacer" />
      {zoom !== undefined && (
        <span className="imkan-office-statusbar-meta">{Math.round(zoom)}%</span>
      )}
      <span className="imkan-office-statusbar-meta">{ar ? 'العربية' : 'English'}</span>
    </footer>
  );
}
