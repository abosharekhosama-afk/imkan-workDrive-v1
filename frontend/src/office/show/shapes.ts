import { SHOW_SHAPES, type ShowShape } from './model.ts';

export { SHOW_SHAPES };
export type { ShowShape };

export const SHOW_SHAPE_LABELS: Record<ShowShape, { en: string; ar: string }> = {
  rect: { en: 'Rectangle', ar: 'مستطيل' },
  roundRect: { en: 'Rounded rectangle', ar: 'مستطيل مدوّر' },
  circle: { en: 'Oval', ar: 'بيضاوي' },
  triangle: { en: 'Triangle', ar: 'مثلث' },
  diamond: { en: 'Diamond', ar: 'معيّن' },
  pentagon: { en: 'Pentagon', ar: 'خماسي' },
  hexagon: { en: 'Hexagon', ar: 'سداسي' },
  star: { en: 'Star', ar: 'نجمة' },
  arrowRight: { en: 'Right arrow', ar: 'سهم لليمين' },
  parallelogram: { en: 'Parallelogram', ar: 'متوازي أضلاع' },
  trapezoid: { en: 'Trapezoid', ar: 'شبه منحرف' },
  cross: { en: 'Cross', ar: 'صليب' },
};

export function isShowShape(value: unknown): value is ShowShape {
  return typeof value === 'string' && (SHOW_SHAPES as readonly string[]).includes(value);
}

const CLIP_PATHS: Partial<Record<ShowShape, string>> = {
  triangle: 'polygon(50% 0%, 100% 100%, 0% 100%)',
  diamond: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
  pentagon: 'polygon(50% 0%, 100% 38%, 81% 100%, 19% 100%, 0% 38%)',
  hexagon: 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)',
  star: 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)',
  arrowRight: 'polygon(0% 25%, 60% 25%, 60% 0%, 100% 50%, 60% 100%, 60% 75%, 0% 75%)',
  parallelogram: 'polygon(20% 0%, 100% 0%, 80% 100%, 0% 100%)',
  trapezoid: 'polygon(20% 0%, 80% 0%, 100% 100%, 0% 100%)',
  cross: 'polygon(35% 0%, 65% 0%, 65% 35%, 100% 35%, 100% 65%, 65% 65%, 65% 100%, 35% 100%, 35% 65%, 0% 65%, 0% 35%, 35% 35%)',
};

/** CSS clip-path for polygon shapes; undefined for rect/roundRect/circle (border-radius). */
export function shapeClipPath(shape: ShowShape | undefined): string | undefined {
  return shape ? CLIP_PATHS[shape] : undefined;
}

export function shapeBorderRadius(shape: ShowShape | undefined): string {
  if (shape === 'circle') return '999px';
  if (shape === 'roundRect') return '14px';
  return '0';
}


const POLYGON_POINTS: Partial<Record<ShowShape, string>> = {
  triangle: '50,0 100,100 0,100',
  diamond: '50,0 100,50 50,100 0,50',
  pentagon: '50,0 100,38 81,100 19,100 0,38',
  hexagon: '25,0 75,0 100,50 75,100 25,100 0,50',
  star: '50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35',
  arrowRight: '0,25 60,25 60,0 100,50 60,100 60,75 0,75',
  parallelogram: '20,0 100,0 80,100 0,100',
  trapezoid: '20,0 80,0 100,100 0,100',
  cross: '35,0 65,0 65,35 100,35 100,65 65,65 65,100 35,100 35,65 0,65 0,35 35,35',
};

/** SVG polygon points (0-100 box) for polygon shapes; undefined otherwise. */
export function shapePolygonPoints(shape: ShowShape | undefined): string | undefined {
  return shape ? POLYGON_POINTS[shape] : undefined;
}
