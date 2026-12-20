/**
 * Accessibility logic for the IMKAN Office shell (Writer/Sheet/Show):
 * WCAG contrast math for the shell colour pairs (light + dark), focus-trap
 * and roving-focus index math, and dialog close-button matching used by the
 * shell dialog enhancer. Pure functions — tested in office-a11y-logic.spec.ts.
 */

/* ------------------------------ Contrast ------------------------------ */

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance of a #rrggbb colour. */
export function relativeLuminance(hex: string): number {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two #rrggbb colours (1..21). */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const [hi, lo] = a >= b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

export type ContrastPair = {
  name: string;
  foreground: string;
  background: string;
  /** 4.5 for normal text, 3 for large text / non-text indicators. */
  minimum: number;
};

/**
 * Shell colour pairs that must hold in office-zoho.css. Values mirror the
 * CSS custom properties and the app --wd-* tokens (globals.css). The spec
 * asserts every pair meets its minimum and that the CSS still carries the
 * accent values used here, so the two cannot drift apart silently.
 */
export const SHELL_CONTRAST_PAIRS: ContrastPair[] = [
  // Product title bars: white 12-13px text on the app accent.
  { name: 'writer title bar text', foreground: '#ffffff', background: '#2c66dd', minimum: 4.5 },
  { name: 'sheet title bar text', foreground: '#ffffff', background: '#15803d', minimum: 4.5 },
  { name: 'show title bar text', foreground: '#ffffff', background: '#c2410c', minimum: 4.5 },
  // Share/help/mode-selected: accent-dark text on white.
  { name: 'writer accent-dark on white', foreground: '#1d4fae', background: '#ffffff', minimum: 4.5 },
  { name: 'sheet accent-dark on white', foreground: '#14703d', background: '#ffffff', minimum: 4.5 },
  { name: 'show accent-dark on white', foreground: '#b23e1c', background: '#ffffff', minimum: 4.5 },
  // Light chrome: menu/toolbar/inspector/status text on the surface.
  { name: 'light text on surface', foreground: '#212121', background: '#ffffff', minimum: 4.5 },
  { name: 'light muted on surface', foreground: '#4f4f4f', background: '#ffffff', minimum: 4.5 },
  { name: 'light muted fallback on surface', foreground: '#5f6b7a', background: '#ffffff', minimum: 4.5 },
  { name: 'light text on menu hover', foreground: '#212121', background: '#f0f4ff', minimum: 4.5 },
  { name: 'writer active tool on menu hover', foreground: '#1d4fae', background: '#f0f4ff', minimum: 4.5 },
  { name: 'sheet active tool on menu hover', foreground: '#14703d', background: '#f0f4ff', minimum: 4.5 },
  { name: 'show active tool on menu hover', foreground: '#b23e1c', background: '#f0f4ff', minimum: 4.5 },
  // Dark chrome (--wd-* dark tokens).
  { name: 'dark text on surface', foreground: '#ececec', background: '#1c1c1c', minimum: 4.5 },
  { name: 'dark muted on surface', foreground: '#a8a8a8', background: '#1c1c1c', minimum: 4.5 },
  { name: 'dark muted on hover', foreground: '#a8a8a8', background: '#2a2a2a', minimum: 4.5 },
  { name: 'dark text on menu hover', foreground: '#ececec', background: '#2a2a2a', minimum: 4.5 },
  // Focus indicator (non-text, 3:1) against light and dark surfaces.
  { name: 'writer focus ring on light', foreground: '#2c66dd', background: '#ffffff', minimum: 3 },
  { name: 'sheet focus ring on light', foreground: '#15803d', background: '#ffffff', minimum: 3 },
  { name: 'show focus ring on light', foreground: '#c2410c', background: '#ffffff', minimum: 3 },
  { name: 'writer focus ring on dark', foreground: '#2c66dd', background: '#1c1c1c', minimum: 3 },
  { name: 'sheet focus ring on dark', foreground: '#15803d', background: '#1c1c1c', minimum: 3 },
  { name: 'show focus ring on dark', foreground: '#c2410c', background: '#1c1c1c', minimum: 3 },
];

/* --------------------------- Focus movement --------------------------- */

/** Next index inside a focus trap; wraps at both ends. -1 when empty. */
export function nextTrapIndex(count: number, current: number, shiftKey: boolean): number {
  if (count <= 0) return -1;
  if (current < 0) return shiftKey ? count - 1 : 0;
  return shiftKey ? (current - 1 + count) % count : (current + 1) % count;
}

/**
 * Roving focus for toolbars/rails/menus. Returns the next index for an
 * arrow/Home/End key, or null when the key is not a navigation key.
 * Horizontal arrows flip in RTL; vertical arrows never do.
 */
export function nextRovingIndex(
  key: string,
  count: number,
  current: number,
  opts: { rtl?: boolean; orientation?: 'horizontal' | 'vertical' } = {},
): number | null {
  if (count <= 0) return null;
  const vertical = opts.orientation === 'vertical';
  const forwardKey = vertical ? 'ArrowDown' : opts.rtl ? 'ArrowLeft' : 'ArrowRight';
  const backwardKey = vertical ? 'ArrowUp' : opts.rtl ? 'ArrowRight' : 'ArrowLeft';
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === forwardKey) return current < 0 ? 0 : (current + 1) % count;
  if (key === backwardKey) return current < 0 ? count - 1 : (current - 1 + count) % count;
  return null;
}

/* ------------------------- Dialog close match ------------------------- */

const CLOSE_LABELS = [
  'close', 'cancel', 'إغلاق', 'اغلاق', 'إلغاء', 'الغاء', 'later', 'لاحقًا', 'لاحقا',
];

/**
 * Whether a dialog button looks like its close/cancel control. The shell
 * dialog enhancer uses this for Escape-to-close on page dialogs that do not
 * expose an onClose callback to the shell. Matching is exact (after trim)
 * on the accessible label or visible text, plus the bare × glyph.
 */
export function isDialogCloseLabel(label: string): boolean {
  const text = String(label || '').trim().toLowerCase();
  if (!text) return false;
  if (text === '×' || text === '✕' || text === 'x') return true;
  return CLOSE_LABELS.some((close) => text === close || text.startsWith(`${close} `) || text.startsWith(`${close}(`));
}

/** Selector for elements that can receive keyboard focus inside a dialog. */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');
