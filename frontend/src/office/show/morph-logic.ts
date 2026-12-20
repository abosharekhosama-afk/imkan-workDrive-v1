import type { ShowElement, ShowSlide } from './model.ts';

/**
 * Morph-like transition: objects on consecutive slides are matched by stable
 * id first, then by unique name (PowerPoint's !!name convention is also
 * honoured: a leading "!!" forces a match and is stripped for comparison).
 * Matched objects interpolate position/size/rotation/opacity/font size;
 * unmatched objects fade out (previous) / fade in (next). With no matches
 * the caller falls back to a plain fade.
 */
export type MorphPair = { from: ShowElement; to: ShowElement; key: string };
export type MorphPlan = { pairs: MorphPair[]; leaving: ShowElement[]; entering: ShowElement[]; hasMatches: boolean };

const matchKey = (e: ShowElement): string | null => {
  const name = (e.name || '').trim();
  if (!name) return null;
  return name.replace(/^!!/, '').toLowerCase();
};

export function planMorph(from: ShowSlide | undefined, to: ShowSlide | undefined): MorphPlan {
  const prev = from?.elements || [];
  const next = to?.elements || [];
  const pairs: MorphPair[] = [];
  const usedFrom = new Set<string>();
  const usedTo = new Set<string>();
  // 1) exact id matches (duplicate-slide keeps ids only when not regenerated)
  for (const t of next) {
    const f = prev.find((p) => p.id === t.id && !usedFrom.has(p.id));
    if (f) { pairs.push({ from: f, to: t, key: `id:${t.id}` }); usedFrom.add(f.id); usedTo.add(t.id); }
  }
  // 2) unique name matches
  const nameCount = (list: ShowElement[]) => {
    const m = new Map<string, number>();
    for (const e of list) { const k = matchKey(e); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return m;
  };
  const prevNames = nameCount(prev);
  const nextNames = nameCount(next);
  for (const t of next) {
    if (usedTo.has(t.id)) continue;
    const k = matchKey(t);
    if (!k || prevNames.get(k) !== 1 || nextNames.get(k) !== 1) continue;
    const f = prev.find((p) => matchKey(p) === k && !usedFrom.has(p.id));
    if (f) { pairs.push({ from: f, to: t, key: `name:${k}` }); usedFrom.add(f.id); usedTo.add(t.id); }
  }
  return {
    pairs,
    leaving: prev.filter((e) => !usedFrom.has(e.id)),
    entering: next.filter((e) => !usedTo.has(e.id)),
    hasMatches: pairs.length > 0,
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Interpolated copy of the target element at progress t (0..1, eased by caller). */
export function morphElementAt(pair: MorphPair, t: number): ShowElement {
  const { from: f, to } = pair;
  return {
    ...to,
    x: lerp(f.x, to.x, t),
    y: lerp(f.y, to.y, t),
    width: lerp(f.width, to.width, t),
    height: lerp(f.height, to.height, t),
    rotation: lerp(f.rotation || 0, to.rotation || 0, t),
    opacity: lerp(f.opacity ?? 1, to.opacity ?? 1, t),
    fontSize: f.fontSize && to.fontSize ? lerp(f.fontSize, to.fontSize, t) : to.fontSize,
  };
}

export function morphFrame(plan: MorphPlan, rawT: number): Array<{ element: ShowElement; opacity: number }> {
  const t = easeInOut(Math.max(0, Math.min(1, rawT)));
  return [
    ...plan.leaving.map((element) => ({ element, opacity: (element.opacity ?? 1) * (1 - t) })),
    ...plan.pairs.map((pair) => {
      const element = morphElementAt(pair, t);
      return { element, opacity: element.opacity ?? 1 };
    }),
    ...plan.entering.map((element) => ({ element, opacity: (element.opacity ?? 1) * t })),
  ];
}
