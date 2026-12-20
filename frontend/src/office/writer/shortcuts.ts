/**
 * Keyboard shortcut map for IMKAN Writer (Zoho/Word-inspired).
 * Pure classification — the page decides how to act.
 */
export type WriterShortcutAction =
  | 'undo'
  | 'redo'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'find'
  | 'replace'
  | 'find-next'
  | 'find-previous'
  | 'save'
  | 'select-all'
  | 'align-start'
  | 'align-center'
  | 'align-end'
  | 'align-justify'
  | 'print'
  | 'close-panel'
  | 'track-changes'
  | 'review-panel'
  | 'next-change'
  | 'prev-change'
  | 'link'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bullet-list'
  | 'clear-formatting'
  | 'move-block-up'
  | 'move-block-down';

export function resolveWriterShortcut(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey?: boolean;
}): WriterShortcutAction | null {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const shift = event.shiftKey;

  if (key === 'Escape') return 'close-panel';
  // Alt+Shift+Arrow moves the current paragraph (Word).
  if (event.altKey && shift && key === 'ArrowUp') return 'move-block-up';
  if (event.altKey && shift && key === 'ArrowDown') return 'move-block-down';

  // F3 / Shift+F3 work with or without Ctrl
  if (key === 'F3') return shift ? 'find-previous' : 'find-next';

  if (!mod) return null;

  if (key === 'z') return shift ? 'redo' : 'undo';
  if (key === 'y') return 'redo';
  if (key === 'b') return 'bold';
  if (key === 'i') return 'italic';
  if (key === 'u') return 'underline';
  if (key === 'x' && shift) return 'strike'; // Ctrl+Shift+X
  if (key === 'f') return 'find';
  if (key === 'h') return 'replace';
  if (key === 'g') return shift ? 'find-previous' : 'find-next';
  if (key === 's') return 'save';
  if (key === 'a') return 'select-all';
  if (key === 'p' && event.altKey) return 'prev-change';
  if (key === 'p') return 'print';
  // Word alignment: Ctrl+L/E/R/J (Shift variants kept as aliases).
  if (key === 'l' && shift) return 'bullet-list'; // Ctrl+Shift+L
  if (key === 'l') return 'align-start';
  if (key === 'e' && shift) return 'track-changes'; // Word: Ctrl+Shift+E
  if (key === 'e') return 'align-center';
  if (key === 'r') return 'align-end';
  if (key === 'j') return 'align-justify';
  if (key === 'shift') return null;
  if (key === 't' && shift) return 'track-changes'; // legacy alias
  if (key === 'c' && shift) return 'review-panel';
  if (key === 'n' && shift) return 'next-change';
  if (key === 'k') return 'link';
  if (key === '1') return 'heading1';
  if (key === '2') return 'heading2';
  if (key === '3') return 'heading3';
  if (key === ' ') return 'clear-formatting';

  return null;
}
