'use client';

/**
 * IMKAN Office shell in the Zoho Office model, shared by Writer/Sheet/Show:
 * coloured product title bar, text menu bar with dropdowns, one dense
 * toolbar row, canvas + inspector + vertical icon rail, thin status bar.
 * Editors supply menus/toolbar/canvas/inspector/rail/status content; this
 * component owns only the chrome. Styling lives in office-zoho.css (wz-*).
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import './office-zoho.css';
import { OfficeHelpPanel, HELP_EVENT } from './office-help-panel';
import { FOCUSABLE_SELECTOR, isDialogCloseLabel, nextRovingIndex, nextTrapIndex } from '@/office/shared/office-a11y-logic';

export type OfficeApp = 'writer' | 'sheet' | 'show';

export type OfficeMenuItem = {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  separator?: boolean;
  onClick?: () => void;
};

export type OfficeMenu = {
  label: string;
  items: OfficeMenuItem[];
};

export type OfficeRailItem = {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  onClick: () => void;
};

export type OfficeZohoShellProps = {
  app: OfficeApp;
  ar?: boolean;
  title: string;
  saveLabel?: string;
  presence?: ReactNode;
  mode?: 'compose' | 'review';
  onModeChange?: (mode: 'compose' | 'review') => void;
  modeLabels?: { compose: string; review: string };
  menus: OfficeMenu[];
  toolbar?: ReactNode;
  rail?: OfficeRailItem[];
  inspector?: ReactNode;
  inspectorLabel?: string;
  onInspectorClose?: () => void;
  statusLeft?: ReactNode;
  statusRight?: ReactNode;
  onShare?: () => void;
  shareLabel?: string;
  titleBarExtra?: ReactNode;
  backHref?: string;
  children: ReactNode;
};

const APP_META: Record<OfficeApp, { name: string; glyph: string }> = {
  writer: { name: 'IMKAN Writer', glyph: 'W' },
  sheet: { name: 'IMKAN Sheet', glyph: 'S' },
  show: { name: 'IMKAN Show', glyph: 'P' },
};

const MENU_WIDTH = 240;

export function OfficeZohoShell({
  app,
  ar = false,
  title,
  saveLabel,
  presence,
  mode,
  onModeChange,
  modeLabels,
  menus,
  toolbar,
  rail,
  inspector,
  inspectorLabel,
  onInspectorClose,
  statusLeft,
  statusRight,
  onShare,
  shareLabel,
  titleBarExtra,
  backHref = '/files',
  children,
}: OfficeZohoShellProps) {
  const meta = APP_META[app];
  const [openMenu, setOpenMenu] = useState<number | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const menubarRef = useRef<HTMLDivElement>(null);
  const menuButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    const openHelp = () => setHelpOpen(true);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'F1' || ((event.ctrlKey || event.metaKey) && event.key === '/')) {
        event.preventDefault();
        setHelpOpen((v) => !v);
      }
    };
    window.addEventListener(HELP_EVENT, openHelp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(HELP_EVENT, openHelp);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // Dialog accessibility for every [role="dialog"] rendered inside the
  // shell (help/sign drawers, conflict dialog, per-editor page dialogs):
  // aria-modal, initial focus, Tab trap, Escape clicks the dialog's own
  // close/cancel control, and focus returns to the opener on close.
  useEffect(() => {
    const root = shellRef.current;
    if (!root) return;
    const managed = new Map<HTMLElement, { prev: HTMLElement | null; onKey: (event: KeyboardEvent) => void }>();
    const focusables = (dialog: HTMLElement) =>
      Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
    const enhance = (dialog: HTMLElement) => {
      if (managed.has(dialog)) return;
      if (!dialog.hasAttribute('aria-modal')) dialog.setAttribute('aria-modal', 'true');
      const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const onKey = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement;
        if (target.closest?.('[role="dialog"]') !== dialog) return;
        if (event.key === 'Escape') {
          const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
          const close = buttons.find((b) => isDialogCloseLabel(b.getAttribute('aria-label') || b.textContent || ''));
          if (close) {
            event.preventDefault();
            event.stopPropagation();
            close.click();
          }
          return;
        }
        if (event.key !== 'Tab') return;
        const items = focusables(dialog);
        if (!items.length) return;
        const current = items.indexOf(document.activeElement as HTMLElement);
        if (current === -1 || (event.shiftKey && current === 0) || (!event.shiftKey && current === items.length - 1)) {
          event.preventDefault();
          items[nextTrapIndex(items.length, current, event.shiftKey)]?.focus();
        }
      };
      dialog.addEventListener('keydown', onKey, true);
      managed.set(dialog, { prev, onKey });
      requestAnimationFrame(() => {
        if (!dialog.isConnected || dialog.contains(document.activeElement)) return;
        const items = focusables(dialog);
        (dialog.querySelector<HTMLElement>('[data-autofocus]') || items[0])?.focus();
      });
    };
    let scheduled = false;
    const scan = () => {
      scheduled = false;
      root.querySelectorAll<HTMLElement>('[role="dialog"]').forEach(enhance);
      for (const [dialog, state] of [...managed]) {
        if (!dialog.isConnected) {
          dialog.removeEventListener('keydown', state.onKey, true);
          managed.delete(dialog);
          if (state.prev && state.prev.isConnected) state.prev.focus();
        }
      }
    };
    const observer = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(scan);
    });
    scan();
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const [dialog, state] of managed) dialog.removeEventListener('keydown', state.onKey, true);
      managed.clear();
    };
  }, []);

  const closeMenu = useCallback((refocus = false) => {
    setOpenMenu((current) => {
      if (refocus && current !== null) menuButtonRefs.current[current]?.focus();
      return null;
    });
  }, []);

  const showMenu = useCallback(
    (index: number) => {
      const button = menuButtonRefs.current[index];
      if (button) {
        const rect = button.getBoundingClientRect();
        // Fixed positioning so the horizontally scrolling menu bar (phone)
        // never clips the dropdown; clamp inside the viewport.
        const preferred = ar ? rect.right - MENU_WIDTH : rect.left;
        const left = Math.max(8, Math.min(preferred, window.innerWidth - MENU_WIDTH - 8));
        setMenuPos({ top: rect.bottom, left });
      }
      setOpenMenu(index);
    },
    [ar],
  );

  useEffect(() => {
    if (openMenu === null) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menubarRef.current?.contains(target) || dropdownRef.current?.contains(target)) return;
      closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu(true);
    };
    const onViewportChange = () => closeMenu();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
    };
  }, [openMenu, closeMenu]);

  const onMenuButtonKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const target = event.key === 'Home' ? 0 : menus.length - 1;
      menuButtonRefs.current[target]?.focus();
      if (openMenu !== null) showMenu(target);
    } else if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        showMenu(index);
        requestAnimationFrame(() => {
          dropdownRef.current
            ?.querySelector<HTMLButtonElement>('.wz-menu-item:not(:disabled)')
            ?.focus();
        });
      }
    } else if (event.key === (ar ? 'ArrowLeft' : 'ArrowRight')) {
      event.preventDefault();
      const next = (index + 1) % menus.length;
      menuButtonRefs.current[next]?.focus();
      if (openMenu !== null) showMenu(next);
    } else if (event.key === (ar ? 'ArrowRight' : 'ArrowLeft')) {
      event.preventDefault();
      const prev = (index - 1 + menus.length) % menus.length;
      menuButtonRefs.current[prev]?.focus();
      if (openMenu !== null) showMenu(prev);
    }
  };

  const onDropdownKeyDown = (event: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(
      dropdownRef.current?.querySelectorAll<HTMLButtonElement>('.wz-menu-item:not(:disabled)') ?? [],
    );
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (current + 1) % items.length
            : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const onToolbarKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (!target.closest('button, a[href]')) return;
    const items = Array.from(
      toolbarRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], select:not(:disabled), input:not(:disabled)') ?? [],
    ).filter((el) => el.offsetParent !== null);
    const current = items.indexOf(target.closest('button, a[href]') as HTMLElement);
    const next = nextRovingIndex(event.key, items.length, current, { rtl: ar });
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  };

  const onRailKeyDown = (event: React.KeyboardEvent) => {
    const items = Array.from(railRef.current?.querySelectorAll<HTMLButtonElement>('.wz-rail-btn') ?? []);
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = nextRovingIndex(event.key, items.length, current, { orientation: 'vertical' });
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  };

  const closeInspector = () => {
    onInspectorClose?.();
    requestAnimationFrame(() => {
      railRef.current?.querySelector<HTMLButtonElement>('.wz-rail-btn[aria-pressed="true"], .wz-rail-btn')?.focus();
    });
  };

  const composeLabel = modeLabels?.compose ?? (ar ? 'تحرير' : 'Compose');
  const reviewLabel = modeLabels?.review ?? (ar ? 'مراجعة' : 'Review');
  const openItems = openMenu !== null ? menus[openMenu]?.items ?? [] : [];

  return (
    <div
      ref={shellRef}
      className={`wz-shell${rail?.length ? ' wz-has-rail' : ''}`}
      data-app={app}
      dir={ar ? 'rtl' : 'ltr'}
      lang={ar ? 'ar' : 'en'}
    >
      <a className="wz-skip-link" href="#wz-canvas">
        {ar ? 'تخطي إلى المستند' : 'Skip to document'}
      </a>
      <a className="wz-skip-link" href="#wz-menubar">
        {ar ? 'تخطي إلى شريط القوائم' : 'Skip to menu bar'}
      </a>
      <header className="wz-titlebar" aria-label={meta.name}>
        <a
          className="wz-back"
          href={backHref}
          aria-label={ar ? 'العودة إلى الملفات' : 'Back to files'}
          title={ar ? 'العودة إلى الملفات' : 'Back to files'}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </a>
        <span className="wz-appmark">
          <span className="wz-glyph" aria-hidden="true">{meta.glyph}</span>
          <span className="wz-appname">{meta.name}</span>
        </span>
        <span className="wz-title" title={title}>{title}</span>
        {saveLabel ? <span className="wz-save" role="status">{saveLabel}</span> : null}
        {presence ? <span className="wz-presence" role="status" aria-label={ar ? 'المتعاونون' : 'Collaborators'}>{presence}</span> : null}
        {mode ? (
          <span className="wz-mode" role="group" aria-label={ar ? 'وضع التحرير' : 'Editing mode'}>
            <button type="button" aria-pressed={mode === 'compose'} onClick={() => onModeChange?.('compose')}>
              {composeLabel}
            </button>
            <button type="button" aria-pressed={mode === 'review'} onClick={() => onModeChange?.('review')}>
              {reviewLabel}
            </button>
          </span>
        ) : null}
        {titleBarExtra ? <span className="wz-title-extra">{titleBarExtra}</span> : null}
        <button type="button" className="wz-share" onClick={() => setHelpOpen(true)}
          aria-label={ar ? 'المساعدة' : 'Help'} title={ar ? 'المساعدة (F1)' : 'Help (F1)'}>
          ?
        </button>
        {onShare ? (
          <button type="button" className="wz-share" onClick={onShare}>
            {shareLabel ?? (ar ? 'مشاركة' : 'Share')}
          </button>
        ) : null}
      </header>

      {menus.length ? (
        <div className="wz-menubar" id="wz-menubar" tabIndex={-1} ref={menubarRef} role="menubar" aria-label={ar ? 'القوائم' : 'Menus'}>
          {menus.map((menu, index) => (
            <span className="wz-menu" key={`${menu.label}-${index}`}>
              <button
                type="button"
                role="menuitem"
                className="wz-menu-btn"
                ref={(el) => {
                  menuButtonRefs.current[index] = el;
                }}
                aria-haspopup="menu"
                aria-expanded={openMenu === index}
                onClick={() => (openMenu === index ? closeMenu() : showMenu(index))}
                onMouseEnter={() => {
                  if (openMenu !== null && openMenu !== index) showMenu(index);
                }}
                onKeyDown={(event) => onMenuButtonKeyDown(event, index)}
              >
                {menu.label}
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {openMenu !== null ? (
        <div
          className="wz-dropdown"
          ref={dropdownRef}
          role="menu"
          aria-label={menus[openMenu]?.label}
          style={{ top: menuPos.top, left: menuPos.left }}
          onKeyDown={onDropdownKeyDown}
        >
          {openItems.map((item, index) =>
            item.separator ? (
              <div className="wz-menu-sep" role="separator" key={`sep-${index}`} />
            ) : (
              <button
                type="button"
                className="wz-menu-item"
                role="menuitem"
                disabled={item.disabled}
                key={`${item.label}-${index}`}
                onClick={() => {
                  closeMenu();
                  item.onClick?.();
                }}
              >
                <span className="wz-menu-item-label">{item.label}</span>
                {item.shortcut ? (
                  <span className="wz-menu-shortcut" dir="ltr">{item.shortcut}</span>
                ) : null}
              </button>
            ),
          )}
        </div>
      ) : null}

      {toolbar ? (
        <div
          className="wz-toolbar"
          ref={toolbarRef}
          role="toolbar"
          aria-label={ar ? 'شريط الأدوات' : 'Toolbar'}
          aria-orientation="horizontal"
          onKeyDown={onToolbarKeyDown}
        >
          {toolbar}
        </div>
      ) : null}

      <div className="wz-body">
        <main className="wz-canvas" id="wz-canvas" tabIndex={-1} aria-label={ar ? 'المستند' : 'Document'}>
          {children}
        </main>
        {inspector ? (
          <aside
            className="wz-inspector"
            aria-label={inspectorLabel ?? (ar ? 'اللوحة' : 'Inspector panel')}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && onInspectorClose) {
                event.preventDefault();
                event.stopPropagation();
                closeInspector();
              }
            }}
          >
            <div className="wz-inspector-head">
              <span>{inspectorLabel ?? (ar ? 'اللوحة' : 'Panel')}</span>
              {onInspectorClose ? (
                <button type="button" className="wz-inspector-close" onClick={closeInspector} aria-label={ar ? 'إغلاق اللوحة' : 'Close panel'}>
                  ×
                </button>
              ) : null}
            </div>
            {inspector}
          </aside>
        ) : null}
        {rail?.length ? (
          <nav className="wz-rail" ref={railRef} aria-label={ar ? 'أدوات المحرر' : 'Editor tools'} onKeyDown={onRailKeyDown}>
            {[...rail, { id: '__help', label: ar ? 'المساعدة' : 'Help', icon: '?', active: helpOpen, onClick: () => setHelpOpen(true) }].map((item) => (
              <button
                type="button"
                key={item.id}
                className={`wz-rail-btn${item.active ? ' is-active' : ''}`}
                aria-label={typeof item.icon === 'string' && /^[A-Za-z]{1,3}$/.test(item.icon) ? `${item.icon} ${item.label}` : item.label}
                aria-pressed={item.active ?? false}
                title={item.label}
                onClick={item.onClick}
              >
                {item.icon}
              </button>
            ))}
          </nav>
        ) : null}
      </div>

      <footer className="wz-statusbar" aria-label={ar ? 'شريط الحالة' : 'Status bar'}>
        <span className="wz-status-left">{statusLeft ?? meta.name}</span>
        {statusRight ? <span className="wz-status-right">{statusRight}</span> : null}
      </footer>
      <OfficeHelpPanel app={app} ar={ar} open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}

export default OfficeZohoShell;
