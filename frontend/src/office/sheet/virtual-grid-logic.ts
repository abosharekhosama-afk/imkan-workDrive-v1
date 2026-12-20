/**
 * Virtualised grid window computation.
 * Given scroll offsets and per-row/column sizes, returns the bounded slice of
 * rows/columns to render plus spacer sizes, so a 10,000-row sheet renders
 * only a few dozen DOM rows. Frozen rows/columns are always included.
 */
export type GridWindow = {
  rowStart: number;
  rowEnd: number; // exclusive
  colStart: number;
  colEnd: number; // exclusive
  topSpacer: number;
  bottomSpacer: number;
  leftSpacer: number;
  rightSpacer: number;
  totalHeight: number;
  totalWidth: number;
  renderedRows: number;
  renderedCols: number;
};

export function prefixSums(sizes: number[]): number[] {
  const out = new Array(sizes.length + 1).fill(0);
  for (let i = 0; i < sizes.length; i++) out[i + 1] = out[i] + sizes[i];
  return out;
}
function findIndex(prefix: number[], offset: number): number {
  let lo = 0, hi = prefix.length - 2;
  if (offset <= 0) return 0;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (prefix[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, Math.min(prefix.length - 2, lo));
}

export function computeGridWindow(input: {
  rowHeights: number[];
  colWidths: number[];
  scrollTop: number;
  scrollLeft: number;
  viewportHeight: number;
  viewportWidth: number;
  overscanRows?: number;
  overscanCols?: number;
  frozenRows?: number;
  frozenCols?: number;
}): GridWindow {
  const overscanRows = input.overscanRows ?? 6;
  const overscanCols = input.overscanCols ?? 3;
  const frozenRows = Math.max(0, input.frozenRows ?? 0);
  const frozenCols = Math.max(0, input.frozenCols ?? 0);
  const rowPrefix = prefixSums(input.rowHeights);
  const colPrefix = prefixSums(input.colWidths);
  const totalHeight = rowPrefix[rowPrefix.length - 1] ?? 0;
  const totalWidth = colPrefix[colPrefix.length - 1] ?? 0;

  let rowStart = findIndex(rowPrefix, Math.max(0, input.scrollTop));
  let rowEnd = findIndex(rowPrefix, Math.max(0, input.scrollTop) + Math.max(0, input.viewportHeight)) + 1;
  rowStart = Math.max(frozenRows, rowStart - overscanRows);
  rowEnd = Math.min(input.rowHeights.length, Math.max(rowEnd + overscanRows, frozenRows));
  if (rowEnd < rowStart) rowEnd = rowStart;

  let colStart = findIndex(colPrefix, Math.max(0, input.scrollLeft));
  let colEnd = findIndex(colPrefix, Math.max(0, input.scrollLeft) + Math.max(0, input.viewportWidth)) + 1;
  colStart = Math.max(frozenCols, colStart - overscanCols);
  colEnd = Math.min(input.colWidths.length, Math.max(colEnd + overscanCols, frozenCols));
  if (colEnd < colStart) colEnd = colStart;

  const frozenHeight = rowPrefix[Math.min(frozenRows, input.rowHeights.length)] ?? 0;
  const frozenWidth = colPrefix[Math.min(frozenCols, input.colWidths.length)] ?? 0;
  return {
    rowStart,
    rowEnd,
    colStart,
    colEnd,
    // spacers exclude the frozen band, which is rendered separately and sticks
    topSpacer: Math.max(0, (rowPrefix[rowStart] ?? 0) - frozenHeight),
    bottomSpacer: Math.max(0, totalHeight - (rowPrefix[rowEnd] ?? totalHeight)),
    leftSpacer: Math.max(0, (colPrefix[colStart] ?? 0) - frozenWidth),
    rightSpacer: Math.max(0, totalWidth - (colPrefix[colEnd] ?? totalWidth)),
    totalHeight,
    totalWidth,
    renderedRows: (rowEnd - rowStart) + Math.min(frozenRows, input.rowHeights.length),
    renderedCols: (colEnd - colStart) + Math.min(frozenCols, input.colWidths.length),
  };
}

/** Scroll offset needed to reveal a cell, or null when already visible. */
export function scrollOffsetForCell(input: {
  rowHeights: number[];
  colWidths: number[];
  row: number;
  col: number;
  scrollTop: number;
  scrollLeft: number;
  viewportHeight: number;
  viewportWidth: number;
  headerHeight?: number;
  rowHeaderWidth?: number;
}): { scrollTop: number; scrollLeft: number } | null {
  const rowPrefix = prefixSums(input.rowHeights);
  const colPrefix = prefixSums(input.colWidths);
  const headerH = input.headerHeight ?? 22;
  const headerW = input.rowHeaderWidth ?? 42;
  let { scrollTop, scrollLeft } = input;
  const cellTop = rowPrefix[input.row] ?? 0;
  const cellBottom = rowPrefix[input.row + 1] ?? cellTop;
  const cellLeft = colPrefix[input.col] ?? 0;
  const cellRight = colPrefix[input.col + 1] ?? cellLeft;
  if (cellTop < scrollTop) scrollTop = cellTop;
  else if (cellBottom > scrollTop + input.viewportHeight - headerH) {
    scrollTop = cellBottom - (input.viewportHeight - headerH);
  }
  if (cellLeft < scrollLeft) scrollLeft = cellLeft;
  else if (cellRight > scrollLeft + input.viewportWidth - headerW) {
    scrollLeft = cellRight - (input.viewportWidth - headerW);
  }
  if (scrollTop === input.scrollTop && scrollLeft === input.scrollLeft) return null;
  return { scrollTop: Math.max(0, scrollTop), scrollLeft: Math.max(0, scrollLeft) };
}
