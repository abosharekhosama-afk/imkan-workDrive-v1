import {
  cellKey, cloneWorkbook, evalFormula, parseKey,
  type Sheet, type SheetImage, type SheetSparkline, type SparklineType, type Workbook,
} from './model.ts';

/** Anchored images and in-cell sparklines. */
function active(w: Workbook) {
  return w.sheets.find((s) => s.id === w.activeSheet) ?? w.sheets[0];
}

export const MAX_IMAGE_DATA_URL = 1_800_000;
export function validateImageSrc(src: string): string | null {
  const value = src.trim();
  if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(value)) {
    return value.length > MAX_IMAGE_DATA_URL ? 'Image is too large (max about 1.3 MB).' : null;
  }
  if (/^https:\/\//i.test(value)) return value.length > 2000 ? 'Image URL is too long.' : null;
  return 'Use an uploaded image or an https:// image URL.';
}

export function addImage(
  workbook: Workbook,
  src: string,
  anchorKey: string,
  options: { alt?: string; width?: number; height?: number } = {},
): Workbook {
  const error = validateImageSrc(src);
  if (error) throw new Error(error);
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const p = parseKey(anchorKey) ?? { row: 0, col: 0 };
  const image: SheetImage = {
    id: `image-${Date.now()}-${(sheet.images?.length ?? 0)}`,
    src: src.trim(),
    alt: options.alt?.slice(0, 200),
    anchor: { row: p.row, col: p.col },
    x: 0,
    y: 0,
    width: Math.max(40, Math.min(1200, options.width ?? 320)),
    height: Math.max(40, Math.min(1200, options.height ?? 200)),
  };
  sheet.images = [...(sheet.images ?? []), image];
  return n;
}
export function updateImage(workbook: Workbook, imageId: string, patch: Partial<SheetImage>): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const image = sheet.images?.find((img) => img.id === imageId);
  if (image) {
    Object.assign(image, patch);
    image.width = Math.max(24, Math.min(1600, image.width));
    image.height = Math.max(24, Math.min(1600, image.height));
    image.anchor = {
      row: Math.max(0, Math.trunc(image.anchor.row)),
      col: Math.max(0, Math.trunc(image.anchor.col)),
    };
  }
  return n;
}
export function deleteImage(workbook: Workbook, imageId: string): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  sheet.images = (sheet.images ?? []).filter((img) => img.id !== imageId);
  return n;
}

export function addSparkline(
  workbook: Workbook,
  cell: string,
  range: string,
  type: SparklineType,
  color?: string,
): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const sparkline: SheetSparkline = {
    id: `spark-${Date.now()}-${(sheet.sparklines?.length ?? 0)}`,
    cell: cell.toUpperCase(),
    range: range.toUpperCase(),
    type,
    color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined,
    markers: type === 'line',
  };
  sheet.sparklines = [...(sheet.sparklines ?? []).filter((sp) => sp.cell !== sparkline.cell), sparkline];
  return n;
}
export function deleteSparkline(workbook: Workbook, sparklineId: string): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  sheet.sparklines = (sheet.sparklines ?? []).filter((sp) => sp.id !== sparklineId);
  return n;
}

/** Numeric values behind a sparkline range (row or column), formulas evaluated. */
export function sparklineValues(sheet: Sheet, workbook: Workbook, range: string): number[] {
  const [start, end] = range.split(':');
  const a = parseKey(start), b = parseKey(end ?? start);
  if (!a || !b) return [];
  const values: number[] = [];
  for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
    for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
      const cell = sheet.cells[cellKey(r, c)];
      if (!cell) { values.push(0); continue; }
      if (cell.formula) {
        try {
          const v = evalFormula(cell.formula, sheet, new Set(), workbook);
          values.push(typeof v === 'number' && Number.isFinite(v) ? v : 0);
        } catch {
          values.push(0);
        }
      } else {
        values.push(typeof cell.value === 'number' ? cell.value : 0);
      }
    }
  }
  return values;
}

export type SparklineGeometry = {
  points: { x: number; y: number }[];
  bars: { x: number; y: number; width: number; height: number; negative: boolean }[];
  zeroY: number;
};
/** Geometry for rendering a sparkline inside a cell of width x height. */
export function sparklineGeometry(
  values: number[],
  type: SparklineType,
  width: number,
  height: number,
  pad = 2,
): SparklineGeometry {
  const w = Math.max(4, width - pad * 2), h = Math.max(4, height - pad * 2);
  if (!values.length) return { points: [], bars: [], zeroY: pad + h / 2 };
  const min = Math.min(0, ...values), max = Math.max(0, ...values);
  const span = max - min || 1;
  const yFor = (v: number) => pad + h - ((v - min) / span) * h;
  const zeroY = yFor(0);
  if (type === 'line') {
    const step = values.length > 1 ? w / (values.length - 1) : 0;
    return {
      points: values.map((v, i) => ({ x: pad + i * step, y: yFor(v) })),
      bars: [],
      zeroY,
    };
  }
  const slot = w / values.length;
  const barWidth = Math.max(1, slot * 0.7);
  const bars = values.map((v, i) => {
    if (type === 'winLoss') {
      const bh = v === 0 ? 1 : h / 2;
      return {
        x: pad + i * slot + (slot - barWidth) / 2,
        y: v > 0 ? pad : v < 0 ? pad + h / 2 : pad + h / 2,
        width: barWidth,
        height: bh,
        negative: v < 0,
      };
    }
    const y = yFor(v);
    return {
      x: pad + i * slot + (slot - barWidth) / 2,
      y: Math.min(y, zeroY),
      width: barWidth,
      height: Math.max(1, Math.abs(zeroY - y)),
      negative: v < 0,
    };
  });
  return { points: [], bars, zeroY };
}
