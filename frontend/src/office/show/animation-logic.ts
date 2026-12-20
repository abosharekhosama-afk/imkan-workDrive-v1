import type { ShowAnimation, ShowElement, ShowSlide } from './model.ts';

/**
 * Animation schedule for one slide. Animations across all objects share one
 * global order. Triggers group them into click steps:
 *  - on-click       starts a new step (waits for the presenter)
 *  - with-previous  plays in the same step as the previous animation
 *  - after-previous plays automatically after the previous animation ends
 * The first animation always belongs to step 0; if it is on-click, step 0
 * still needs the first click (PowerPoint behaviour), otherwise step 0
 * plays automatically when the slide appears.
 */
export type ScheduledAnimation = {
  elementId: string;
  elementLabel: string;
  index: number; // index inside the element's animations list
  animation: ShowAnimation;
  step: number;
  /** ms offset from the start of its step */
  startOffset: number;
};

export type AnimationSchedule = {
  items: ScheduledAnimation[];
  /** number of click steps that require a presenter click */
  clickSteps: number;
  /** true when step 0 plays without a click */
  autoStart: boolean;
  totalSteps: number;
};

export function elementAnimations(e: ShowElement): ShowAnimation[] {
  if (e.animations?.length) return e.animations;
  return e.animation ? [e.animation] : [];
}

export function scheduleAnimations(slide: ShowSlide | undefined): AnimationSchedule {
  const flat: Array<Omit<ScheduledAnimation, 'step' | 'startOffset'>> = [];
  for (const el of slide?.elements || []) {
    elementAnimations(el).forEach((animation, index) => {
      flat.push({
        elementId: el.id,
        elementLabel: (el.name || el.text || el.type || 'Object').slice(0, 32),
        index,
        animation: {
          type: animation.type || 'fade',
          duration: Math.max(50, animation.duration ?? 500),
          delay: Math.max(0, animation.delay ?? 0),
          phase: animation.phase || 'entrance',
          order: animation.order ?? index + 1,
          trigger: animation.trigger || 'on-click',
        },
      });
    });
  }
  flat.sort((a, b) => (a.animation.order! - b.animation.order!) || a.elementId.localeCompare(b.elementId) || a.index - b.index);
  const items: ScheduledAnimation[] = [];
  let step = -1;
  let stepClock = 0; // end time (ms) of the last animation in the current step
  let prevStart = 0;
  flat.forEach((item, i) => {
    const trigger = item.animation.trigger!;
    if (i === 0) {
      step = 0;
      prevStart = item.animation.delay;
      stepClock = prevStart + item.animation.duration;
    } else if (trigger === 'on-click') {
      step += 1;
      prevStart = item.animation.delay;
      stepClock = prevStart + item.animation.duration;
    } else if (trigger === 'with-previous') {
      prevStart = prevStart + item.animation.delay;
      stepClock = Math.max(stepClock, prevStart + item.animation.duration);
    } else {
      // after-previous
      prevStart = stepClock + item.animation.delay;
      stepClock = prevStart + item.animation.duration;
    }
    items.push({ ...item, step, startOffset: prevStart });
  });
  const autoStart = items.length > 0 && items[0].animation.trigger !== 'on-click';
  const totalSteps = items.length ? step + 1 : 0;
  return { items, totalSteps, autoStart, clickSteps: totalSteps - (autoStart ? 1 : 0) };
}

/**
 * Visibility of an element after `playedSteps` steps have been triggered
 * (step indices < playedSteps are playing/played). Entrance not yet played
 * hides the element; a played exit hides it again.
 */
export function elementVisibleAt(schedule: AnimationSchedule, elementId: string, playedSteps: number): boolean {
  let visible = true;
  for (const item of schedule.items) {
    if (item.elementId !== elementId) continue;
    const played = item.step < playedSteps;
    if (item.animation.phase === 'entrance' && !played) visible = false;
    if (item.animation.phase === 'entrance' && played) visible = true;
    if (item.animation.phase === 'exit' && played) visible = false;
  }
  return visible;
}

/** Animations that should be actively animating for an element at a step. */
export function activeAnimations(schedule: AnimationSchedule, elementId: string, playedSteps: number): ScheduledAnimation[] {
  return schedule.items.filter((i) => i.elementId === elementId && i.step < playedSteps);
}

/** Renumber global order 1..N after a reorder, preserving per-element lists. */
export function renumberOrders<T extends { animation: ShowAnimation }>(items: T[]): T[] {
  return items.map((item, i) => ({ ...item, animation: { ...item.animation, order: i + 1 } }));
}
