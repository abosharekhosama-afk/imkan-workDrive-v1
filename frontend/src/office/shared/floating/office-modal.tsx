'use client';

import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { officeZIndex } from './office-z-index';
import { FOCUSABLE_SELECTOR, nextTrapIndex } from '../office-a11y-logic';

type OfficeModalProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  panelClassName?: string;
  children: ReactNode;
};

export function OfficeModal({ open, onClose, title, panelClassName, children }: OfficeModalProps) {
  const [mounted, setMounted] = useState(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const items = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!items.length) return;
      const current = items.indexOf(document.activeElement as HTMLElement);
      if (current === -1 || (event.shiftKey && current === 0) || (!event.shiftKey && current === items.length - 1)) {
        event.preventDefault();
        items[nextTrapIndex(items.length, current, event.shiftKey)]?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !mounted) return;
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel || panel.contains(document.activeElement)) return;
      const first = panel.querySelector<HTMLElement>('[data-autofocus]') ||
        panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      first?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, mounted]);

  useEffect(() => {
    if (open) return;
    previousFocus.current?.focus();
    previousFocus.current = null;
  }, [open]);

  if (!mounted || !open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="office-modal fixed inset-0 flex items-center justify-center bg-black/35 p-4"
      style={{ zIndex: officeZIndex('MODAL') }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={title} className={`office-modal-panel max-h-[90vh] w-full overflow-auto rounded-lg border border-[#dadde0] bg-white shadow-[0_16px_48px_rgba(0,0,0,.22)] ${panelClassName ?? 'max-w-lg'}`}>
        {title ? <div className="border-b px-4 py-3 text-[15px] font-semibold text-[#202428]">{title}</div> : null}
        <div>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
