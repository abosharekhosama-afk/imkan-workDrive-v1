import type { WriterBlock, WriterDocument } from './model.ts';

/**
 * Flowing multi-level list numbering (Zoho/Word model).
 *
 * List items are ordinary blocks (`type: 'list-item'`) carrying `ordered`,
 * `listLevel` (0-based, 0..8) and an optional `listRestart` flag. Markers
 * are derived, never stored in the text: ordered items get a multilevel
 * path marker (1. / 1.1. / 1.1.1.), bullets cycle glyphs by level.
 * Counters flow through a contiguous run of list items; any non-list block
 * ends the run and numbering restarts, unless an item carries
 * `listRestart`, which restarts its level (and deeper) at 1 mid-run.
 */

export const MAX_LIST_LEVEL = 8;

export function clampListLevel(level: unknown): number {
  const n = Number(level);
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_LIST_LEVEL, Math.max(0, Math.floor(n)));
}

export type WriterListMarker = {
  blockId: string;
  level: number;
  ordered: boolean;
  /** Display marker, e.g. "2." / "2.3." for ordered, "•" / "◦" for bullets. */
  marker: string;
  /** Ordered path components, e.g. [2, 3] for "2.3."; empty for bullets. */
  path: number[];
};

const BULLETS = ['•', '◦', '▪', '–'];

export function computeListMarkers(doc: WriterDocument): Map<string, WriterListMarker> {
  const markers = new Map<string, WriterListMarker>();
  const counters: number[] = new Array(MAX_LIST_LEVEL + 1).fill(0);
  let inRun = false;

  for (const block of doc.blocks) {
    if (block.type !== 'list-item') {
      if (inRun) counters.fill(0);
      inRun = false;
      continue;
    }
    inRun = true;
    const level = clampListLevel(block.listLevel);
    const ordered = Boolean(block.ordered);

    if (block.listRestart) {
      for (let l = level; l <= MAX_LIST_LEVEL; l++) counters[l] = 0;
    }
    // Moving to a shallower level resets deeper counters so the next
    // sub-list under a new parent starts again at 1.
    for (let l = level + 1; l <= MAX_LIST_LEVEL; l++) counters[l] = 0;

    if (!ordered) {
      markers.set(block.id, {
        blockId: block.id,
        level,
        ordered,
        marker: BULLETS[level % BULLETS.length],
        path: [],
      });
      continue;
    }

    // Ancestors that were never explicitly numbered (level jump, or a
    // bullet parent) read as 1 in the multilevel path.
    for (let l = 0; l < level; l++) if (counters[l] === 0) counters[l] = 1;
    counters[level] += 1;
    const path = counters.slice(0, level + 1);
    markers.set(block.id, {
      blockId: block.id,
      level,
      ordered,
      marker: `${path.join('.')}.`,
      path,
    });
  }
  return markers;
}

export function listMarkerFor(doc: WriterDocument, blockId: string): WriterListMarker | undefined {
  return computeListMarkers(doc).get(blockId);
}

/** Indent (mm) a list item renders at for its level, on top of block indent. */
export function listIndentMm(block: WriterBlock): number {
  if (block.type !== 'list-item') return 0;
  return clampListLevel(block.listLevel) * 8;
}
