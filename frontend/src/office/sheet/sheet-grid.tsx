'use client';

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { cellKey, colName, computeSpillState, formulaDisplay, parseKey, type Sheet, type SheetImage, type Workbook } from './model';
import { rangeBounds } from './selection-logic';
import { clampColumnWidth, clampRowHeight, columnWidth, rowHeight } from './dimension-logic';
import { stickyLeftForCol, stickyTopForRow } from './freeze-panes-logic';
import { computeGridWindow, prefixSums, scrollOffsetForCell } from './virtual-grid-logic';
import { isCellProtected } from './protection-logic';
import { sparklineGeometry, sparklineValues } from './images-sparklines-logic';

export type SheetGridProps = {
  sheet: Sheet;
  workbook: Workbook;
  rows: number;
  cols: number;
  gridlines: boolean;
  anchor: string;
  focus: string;
  editing: boolean;
  editingKey: string | null;
  editValue: string;
  ar?: boolean;
  unlockedProtection?: ReadonlySet<string>;
  selectedImageId?: string | null;
  onSelectImage?: (id: string | null) => void;
  onImageChange?: (id: string, patch: Partial<SheetImage>) => void;
  onDeleteImage?: (id: string) => void;
  onSelect: (anchor: string, focus: string) => void;
  onBeginEdit: (key: string, initialValue?: string) => void;
  onEditValueChange: (value: string) => void;
  onCommitEdit: (move?: 'enter' | 'tab' | 'shift-tab') => void;
  onCancelEdit: () => void;
  onContextMenu: (key: string, x: number, y: number) => void;
  onColumnWidthChange: (col: number, width: number) => void;
  onRowHeightChange: (row: number, height: number) => void;
  onAutoFitColumn: (col: number) => void;
  formatCell: (key: string) => CSSProperties;
  hiddenTableRows?: Set<number>;
  chartOverlay?: ReactNode;
  onFill?: (start: string, end: string) => void;
  /** Other editors' cell cursors on this sheet (coloured outline + name tag). */
  remoteCursors?: Array<{ cell: string; name: string; color: string }>;
};

const HEADER_HEIGHT = 22;
const ROW_HEADER_WIDTH = 42;

function SheetGridInner(props: SheetGridProps) {
  const {
    sheet, workbook, rows, cols, gridlines, anchor, focus, editing, editingKey, editValue,
    ar, unlockedProtection, selectedImageId, onSelectImage, onImageChange, onDeleteImage,
    onSelect, onBeginEdit, onEditValueChange, onCommitEdit, onCancelEdit, onContextMenu,
    onColumnWidthChange, onRowHeightChange, onAutoFitColumn, formatCell, hiddenTableRows,
    chartOverlay, onFill, remoteCursors,
  } = props;
  const t = (en: string, arText: string) => (ar ? arText : en);
  const dragRef = useRef<{ active: boolean; anchor: string } | null>(null);
  const fillRef = useRef<{ start: string } | null>(null);
  const [fillEnd, setFillEnd] = useState<string | null>(null);
  const colResizeRef = useRef<{ col: number; startX: number; startWidth: number } | null>(null);
  const rowResizeRef = useRef<{ row: number; startY: number; startHeight: number } | null>(null);
  const [previewColWidths, setPreviewColWidths] = useState<Record<number, number>>({});
  const [previewRowHeights, setPreviewRowHeights] = useState<Record<number, number>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ top: 0, left: 0, width: 1200, height: 700 });
  const scrollRaf = useRef<number | null>(null);
  const [imagePreview, setImagePreview] = useState<{ id: string; x: number; y: number; width: number; height: number } | null>(null);
  const imageDragRef = useRef<{ id: string; mode: 'move' | 'resize'; startX: number; startY: number; origin: { x: number; y: number; width: number; height: number } } | null>(null);

  const frozenRows = sheet.frozenRows ?? 0;
  const frozenCols = sheet.frozenColumns ?? 0;
  const bounds = rangeBounds(anchor, focus);
  const bA = parseKey(bounds.start)!, bB = parseKey(bounds.end)!;
  const inSelection = (r: number, c: number) => r >= bA.row && r <= bB.row && c >= bA.col && c <= bB.col;

  const widthForCol = (c: number) => previewColWidths[c] ?? columnWidth(sheet, c);
  const heightForRow = (r: number) => previewRowHeights[r] ?? rowHeight(sheet, r);

  const visibleCols = useMemo(
    () => Array.from({ length: cols }, (_, c) => c).filter((c) => !(sheet.hiddenColumns ?? []).includes(colName(c))),
    [cols, sheet.hiddenColumns],
  );
  const visibleRows = useMemo(
    () => Array.from({ length: rows }, (_, r) => r).filter(
      (r) => !(sheet.hiddenRows ?? []).includes(r) && !(sheet.filterHiddenRows ?? []).includes(r) && !(hiddenTableRows?.has(r) ?? false),
    ),
    [rows, sheet.hiddenRows, sheet.filterHiddenRows, hiddenTableRows],
  );
  const frozenVisibleRows = visibleRows.filter((r) => r < frozenRows);
  const frozenVisibleCols = visibleCols.filter((c) => c < frozenCols);
  const restRows = visibleRows.filter((r) => r >= frozenRows);
  const restCols = visibleCols.filter((c) => c >= frozenCols);

  const win = computeGridWindow({
    rowHeights: restRows.map(heightForRow),
    colWidths: restCols.map(widthForCol),
    scrollTop: scroll.top,
    scrollLeft: scroll.left,
    viewportHeight: scroll.height,
    viewportWidth: scroll.width,
  });
  const windowRows = restRows.slice(win.rowStart, win.rowEnd);
  const windowCols = restCols.slice(win.colStart, win.colEnd);
  const renderRows = [...frozenVisibleRows, ...windowRows];
  const renderCols = [...frozenVisibleCols, ...windowCols];
  const totalWidth = ROW_HEADER_WIDTH
    + frozenVisibleCols.reduce((sum, c) => sum + widthForCol(c), 0)
    + win.leftSpacer + windowCols.reduce((sum, c) => sum + widthForCol(c), 0) + win.rightSpacer;

  const spill = useMemo(() => computeSpillState(sheet, workbook), [sheet, workbook]);
  const sparklineByCell = useMemo(() => {
    const map = new Map<string, NonNullable<Sheet['sparklines']>[number]>();
    for (const sp of sheet.sparklines ?? []) map.set(sp.cell, sp);
    return map;
  }, [sheet.sparklines]);

  // cumulative offsets over all rows/cols for image anchoring
  const colOffsets = useMemo(() => prefixSums(Array.from({ length: cols }, (_, c) => widthForCol(c))), [cols, sheet.columnWidths, previewColWidths]);
  const rowOffsets = useMemo(() => prefixSums(Array.from({ length: rows }, (_, r) => heightForRow(r))), [rows, sheet.rowHeights, previewRowHeights]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setScroll((s) => ({ ...s, width: el.clientWidth, height: el.clientHeight }));
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, []);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el || scrollRaf.current !== null) return;
    scrollRaf.current = window.requestAnimationFrame(() => {
      scrollRaf.current = null;
      setScroll({ top: el.scrollTop, left: el.scrollLeft, width: el.clientWidth, height: el.clientHeight });
    });
  };

  // keep the focused cell visible when selection moves (keyboard, name box, find)
  const lastFocus = useRef(focus);
  useEffect(() => {
    if (lastFocus.current === focus) return;
    lastFocus.current = focus;
    const el = scrollRef.current;
    const p = parseKey(focus);
    if (!el || !p) return;
    const rowIdx = restRows.indexOf(p.row);
    const colIdx = restCols.indexOf(p.col);
    if (rowIdx < 0 || colIdx < 0) return;
    const offset = scrollOffsetForCell({
      rowHeights: restRows.map(heightForRow),
      colWidths: restCols.map(widthForCol),
      row: rowIdx, col: colIdx,
      scrollTop: el.scrollTop, scrollLeft: el.scrollLeft,
      viewportHeight: el.clientHeight, viewportWidth: el.clientWidth,
      headerHeight: HEADER_HEIGHT, rowHeaderWidth: ROW_HEADER_WIDTH,
    });
    if (offset) {
      el.scrollTop = offset.scrollTop;
      el.scrollLeft = offset.scrollLeft;
      setScroll({ top: offset.scrollTop, left: offset.scrollLeft, width: el.clientWidth, height: el.clientHeight });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      if (colResizeRef.current) {
        const delta = event.clientX - colResizeRef.current.startX;
        setPreviewColWidths((prev) => ({ ...prev, [colResizeRef.current!.col]: clampColumnWidth(colResizeRef.current!.startWidth + delta) }));
      }
      if (rowResizeRef.current) {
        const delta = event.clientY - rowResizeRef.current.startY;
        setPreviewRowHeights((prev) => ({ ...prev, [rowResizeRef.current!.row]: clampRowHeight(rowResizeRef.current!.startHeight + delta) }));
      }
    };
    const onUp = () => {
      if (colResizeRef.current) {
        const { col, startWidth } = colResizeRef.current;
        onColumnWidthChange(col, previewColWidths[col] ?? clampColumnWidth(startWidth));
        colResizeRef.current = null;
        setPreviewColWidths({});
      }
      if (rowResizeRef.current) {
        const { row, startHeight } = rowResizeRef.current;
        onRowHeightChange(row, previewRowHeights[row] ?? clampRowHeight(startHeight));
        rowResizeRef.current = null;
        setPreviewRowHeights({});
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [onColumnWidthChange, onRowHeightChange, previewColWidths, previewRowHeights]);

  const onCellMouseDown = (key: string, event: ReactMouseEvent) => {
    if (event.button !== 0) return;
    onSelectImage?.(null);
    dragRef.current = { active: true, anchor: event.shiftKey ? anchor : key };
    onSelect(dragRef.current.anchor, key);
  };
  const stopDrag = () => {
    if (fillRef.current && fillEnd && onFill) onFill(fillRef.current.start, fillEnd);
    fillRef.current = null;
    setFillEnd(null);
    dragRef.current = null;
  };
  const selectionEnd = bounds.end;

  const cellStickyStyle = (r: number, c: number): CSSProperties => {
    const style: CSSProperties = {};
    const frozenRow = r < frozenRows;
    const frozenCol = c < frozenCols;
    if (frozenRow || frozenCol) style.position = 'sticky';
    if (frozenRow) style.top = stickyTopForRow(r, sheet, HEADER_HEIGHT);
    if (frozenCol) style.left = stickyLeftForCol(c, sheet, ROW_HEADER_WIDTH);
    if (frozenRow && frozenCol) style.zIndex = 12;
    else if (frozenRow || frozenCol) style.zIndex = 6;
    if (frozenRow) style.background = style.background ?? '#fff';
    return style;
  };

  const renderCell = (r: number, c: number) => {
    const key = cellKey(r, c);
    const cell = sheet.cells[key];
    const isEditingCell = editing && editingKey === key;
    const spillEntry = !cell?.formula && (cell?.value === null || cell?.value === undefined || cell?.value === '')
      ? spill.values.get(key)
      : undefined;
    const blocked = spill.blockedOrigins.has(key);
    const sparkline = sparklineByCell.get(key);
    const protectedCell = isCellProtected(sheet, key, unlockedProtection ?? new Set());
    let display = '';
    if (!isEditingCell && !sparkline) {
      if (blocked) display = '#SPILL!';
      else if (spillEntry) display = formulaDisplay({ value: spillEntry.value as any }, sheet, workbook);
      else display = formulaDisplay(cell, sheet, workbook, cell?.arrayFormula ? key : undefined);
    }
    const spark = sparkline ? sparklineGeometry(sparklineValues(sheet, workbook, sparkline.range), sparkline.type, widthForCol(c), heightForRow(r)) : null;
    const sparkColor = sparkline?.color ?? '#056dff';
    return (
      <div
        key={key}
        data-row={r}
        data-col={c}
        role="gridcell"
        aria-selected={inSelection(r, c)}
        aria-label={protectedCell ? `${key} ${t('protected', 'محمية')}` : undefined}
        title={spillEntry ? t(`Spilled from ${spillEntry.origin}`, `منسكبة من ${spillEntry.origin}`) : protectedCell ? t('Protected cell', 'خلية محمية') : undefined}
        onMouseDown={(e) => onCellMouseDown(key, e)}
        onMouseEnter={() => {
          if (fillRef.current) { setFillEnd(key); return; }
          if (dragRef.current?.active) onSelect(dragRef.current.anchor, key);
        }}
        onDoubleClick={() => onBeginEdit(key)}
        onContextMenu={(e) => {
          e.preventDefault();
          onSelect(key, key);
          onContextMenu(key, e.clientX, e.clientY);
        }}
        style={{ ...formatCell(key), ...cellStickyStyle(r, c), width: widthForCol(c), height: heightForRow(r), ...(remoteCursors?.some((rc) => rc.cell === key) ? { boxShadow: `inset 0 0 0 2px ${remoteCursors.find((rc) => rc.cell === key)!.color}`, zIndex: 5 } : {}) }}
        className={`sheet-cell relative overflow-hidden ${gridlines ? 'border' : ''} px-1 ${spillEntry ? 'sheet-spill' : ''} ${protectedCell ? 'sheet-protected' : ''}`}
      >
        {!isEditingCell ? display : null}
        {spark && sparkline ? (
          <svg
            className="pointer-events-none absolute inset-0"
            width={widthForCol(c)}
            height={heightForRow(r)}
            aria-label={t(`Sparkline ${sparkline.type} of ${sparkline.range}`, `خط مصغر ${sparkline.type} للنطاق ${sparkline.range}`)}
            role="img"
          >
            {sparkline.type === 'line' ? (
              <>
                <polyline
                  points={spark.points.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={sparkColor}
                  strokeWidth={1.5}
                />
                {sparkline.markers ? spark.points.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r={1.8} fill={sparkColor} />
                )) : null}
              </>
            ) : (
              spark.bars.map((bar, i) => (
                <rect key={i} x={bar.x} y={bar.y} width={bar.width} height={bar.height} fill={bar.negative ? '#d64545' : sparkColor} />
              ))
            )}
          </svg>
        ) : null}
        {remoteCursors?.filter((rc) => rc.cell === key).map((rc) => (
          <span key={rc.name + rc.cell} data-presence-tag={rc.cell} title={rc.name} className="pointer-events-none absolute left-0 top-0 z-[6] max-w-full truncate px-1 text-[9px] font-bold leading-[14px] text-white" style={{ background: rc.color }}>
            {rc.name}
          </span>
        ))}
        {cell?.note ? (
          <span className="pointer-events-none absolute right-0 top-0 h-0 w-0 border-l-[6px] border-t-[6px] border-l-transparent border-t-[#f59e0b]" aria-label={t('Has note', 'لديها ملاحظة')} />
        ) : null}
        {protectedCell ? (
          <span className="sheet-lock-mark" aria-hidden="true" />
        ) : null}
        {key === selectionEnd && !isEditingCell ? (
          <span
            role="button"
            aria-label={t('Fill handle', 'مقبض التعبئة')}
            title={t('Fill', 'تعبئة')}
            className="sheet-fill-handle"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              fillRef.current = { start: bounds.start };
              setFillEnd(key);
            }}
          />
        ) : null}
        {isEditingCell ? (
          <input
            autoFocus
            aria-label={`${t('Edit', 'تحرير')} ${key}`}
            className="absolute inset-0 w-full border-0 bg-white px-1 text-xs outline-none ring-2 ring-[var(--wd-primary)]"
            value={editValue}
            onChange={(e) => onEditValueChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); onCommitEdit('enter'); }
              else if (e.key === 'Escape') { e.preventDefault(); onCancelEdit(); }
              else if (e.key === 'Tab') { e.preventDefault(); onCommitEdit(e.shiftKey ? 'shift-tab' : 'tab'); }
              e.stopPropagation();
            }}
          />
        ) : null}
      </div>
    );
  };

  const renderRow = (r: number) => (
    <div className="flex" key={r} role="row" aria-rowindex={r + 1} style={{ height: heightForRow(r) }}>
      <div
        role="rowheader"
        className="relative sticky shrink-0"
        style={{
          height: heightForRow(r),
          left: 0,
          width: ROW_HEADER_WIDTH,
          zIndex: r < frozenRows ? 30 : 10,
          ...(r < frozenRows ? { top: stickyTopForRow(r, sheet, HEADER_HEIGHT) } : {}),
        }}
      >
        <button
          type="button"
          aria-label={`${t('Select row', 'تحديد الصف')} ${r + 1}`}
          style={{ height: heightForRow(r) }}
          data-selected={(r >= bA.row && r <= bB.row) || undefined}
          className="sheet-row-header flex w-full items-center justify-center"
          onClick={() => onSelect(cellKey(r, 0), cellKey(r, cols - 1))}
        >
          {r + 1}
        </button>
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={`${t('Resize row', 'تغيير حجم الصف')} ${r + 1}`}
          className="absolute bottom-0 left-0 z-10 h-1.5 w-full cursor-row-resize hover:bg-[var(--wd-primary)]/40"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            rowResizeRef.current = { row: r, startY: e.clientY, startHeight: heightForRow(r) };
          }}
        />
      </div>
      {frozenVisibleCols.map((c) => renderCell(r, c))}
      {win.leftSpacer > 0 ? <div className="shrink-0" style={{ width: win.leftSpacer }} aria-hidden="true" role="presentation" /> : null}
      {windowCols.map((c) => renderCell(r, c))}
      {win.rightSpacer > 0 ? <div className="shrink-0" style={{ width: win.rightSpacer }} aria-hidden="true" role="presentation" /> : null}
    </div>
  );

  const colHeader = (c: number) => {
    const col = colName(c);
    const w = widthForCol(c);
    const frozenCol = c < frozenCols;
    return (
      <div key={c} role="columnheader" className="relative shrink-0" style={{ width: w }}>
        <button
          type="button"
          aria-label={`${t('Select column', 'تحديد العمود')} ${col}`}
          style={{
            width: w,
            position: 'sticky',
            top: 0,
            ...(frozenCol ? { left: stickyLeftForCol(c, sheet, ROW_HEADER_WIDTH), zIndex: 35 } : { zIndex: 20 }),
          }}
          data-selected={(c >= bA.col && c <= bB.col) || undefined}
          className="sheet-col-header flex w-full items-center justify-center"
          onClick={() => onSelect(cellKey(0, c), cellKey(rows - 1, c))}
          onDoubleClick={() => onAutoFitColumn(c)}
        >
          {col}
        </button>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`${t('Resize column', 'تغيير حجم العمود')} ${col}`}
          className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize hover:bg-[var(--wd-primary)]/40"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            colResizeRef.current = { col: c, startX: e.clientX, startWidth: w };
          }}
        />
      </div>
    );
  };

  const imageLayout = (image: SheetImage) => {
    const preview = imagePreview?.id === image.id ? imagePreview : null;
    return {
      left: preview?.x ?? ROW_HEADER_WIDTH + (colOffsets[image.anchor.col] ?? 0) + (image.x ?? 0),
      top: preview?.y ?? HEADER_HEIGHT + (rowOffsets[image.anchor.row] ?? 0) + (image.y ?? 0),
      width: preview?.width ?? image.width,
      height: preview?.height ?? image.height,
    };
  };
  const onImagePointerDown = (image: SheetImage, mode: 'move' | 'resize') => (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectImage?.(image.id);
    const layout = imageLayout(image);
    imageDragRef.current = { id: image.id, mode, startX: e.clientX, startY: e.clientY, origin: { x: layout.left, y: layout.top, width: layout.width, height: layout.height } };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onImagePointerMove = (e: ReactPointerEvent) => {
    const drag = imageDragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
    setImagePreview({
      id: drag.id,
      x: drag.mode === 'move' ? Math.max(ROW_HEADER_WIDTH, drag.origin.x + dx) : drag.origin.x,
      y: drag.mode === 'move' ? Math.max(HEADER_HEIGHT, drag.origin.y + dy) : drag.origin.y,
      width: drag.mode === 'resize' ? Math.max(24, drag.origin.width + dx) : drag.origin.width,
      height: drag.mode === 'resize' ? Math.max(24, drag.origin.height + dy) : drag.origin.height,
    });
  };
  const onImagePointerUp = () => {
    const drag = imageDragRef.current;
    if (drag && imagePreview && onImageChange) {
      // convert pixel position back to an anchor cell + offset
      const px = imagePreview.x - ROW_HEADER_WIDTH;
      const py = imagePreview.y - HEADER_HEIGHT;
      let col = 0;
      while (col < cols - 1 && (colOffsets[col + 1] ?? 0) <= px) col++;
      let row = 0;
      while (row < rows - 1 && (rowOffsets[row + 1] ?? 0) <= py) row++;
      onImageChange(drag.id, {
        anchor: { row, col },
        x: Math.round(px - (colOffsets[col] ?? 0)),
        y: Math.round(py - (rowOffsets[row] ?? 0)),
        width: Math.round(imagePreview.width),
        height: Math.round(imagePreview.height),
      });
    }
    imageDragRef.current = null;
    setImagePreview(null);
  };

  return (
    <div
      ref={scrollRef}
      dir="ltr"
      role="grid"
      aria-label={t('Spreadsheet grid', 'شبكة الجدول')}
      aria-rowcount={rows}
      aria-colcount={cols}
      className="sheet-grid h-full min-h-0 overflow-auto bg-white"
      onScroll={onScroll}
      onMouseUp={stopDrag}
      onMouseLeave={stopDrag}
      data-rendered-rows={renderRows.length}
      data-rendered-cols={renderCols.length}
      data-total-rows={rows}
    >
      <div className="relative" style={{ width: totalWidth, minWidth: '100%' }}>
        {chartOverlay}
        {(sheet.images ?? []).map((image) => {
          const layout = imageLayout(image);
          const selected = selectedImageId === image.id;
          return (
            <div
              key={image.id}
              className={`sheet-image ${selected ? 'sheet-image-selected' : ''}`}
              style={{ left: layout.left, top: layout.top, width: layout.width, height: layout.height }}
              onPointerMove={onImagePointerMove}
              onPointerUp={onImagePointerUp}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.src}
                alt={image.alt ?? ''}
                draggable={false}
                className="h-full w-full select-none object-contain"
                onPointerDown={onImagePointerDown(image, 'move')}
              />
              {selected ? (
                <>
                  <button
                    type="button"
                    aria-label={t('Delete image', 'حذف الصورة')}
                    title={t('Delete image', 'حذف الصورة')}
                    className="sheet-image-delete"
                    onClick={() => onDeleteImage?.(image.id)}
                  >
                    ×
                  </button>
                  <span
                    role="button"
                    aria-label={t('Resize image', 'تغيير حجم الصورة')}
                    className="sheet-image-resize"
                    onPointerDown={onImagePointerDown(image, 'resize')}
                  />
                </>
              ) : null}
            </div>
          );
        })}
        <div className="sticky top-0 z-20 flex" role="row" style={{ height: HEADER_HEIGHT }}>
          <div role="columnheader" className="sticky left-0 z-40 shrink-0" style={{ top: 0, width: ROW_HEADER_WIDTH }}>
            <button
              type="button"
              aria-label={t('Select all', 'تحديد الكل')}
              className="sheet-corner"
              style={{ width: ROW_HEADER_WIDTH, height: HEADER_HEIGHT }}
              onClick={() => onSelect(cellKey(0, 0), cellKey(rows - 1, cols - 1))}
            />
          </div>
          {frozenVisibleCols.map(colHeader)}
          {win.leftSpacer > 0 ? <div className="shrink-0 bg-white" style={{ width: win.leftSpacer }} aria-hidden="true" role="presentation" /> : null}
          {windowCols.map(colHeader)}
          {win.rightSpacer > 0 ? <div className="shrink-0 bg-white" style={{ width: win.rightSpacer }} aria-hidden="true" role="presentation" /> : null}
        </div>
        {frozenVisibleRows.map(renderRow)}
        {win.topSpacer > 0 ? <div style={{ height: win.topSpacer }} aria-hidden="true" role="presentation" /> : null}
        {windowRows.map(renderRow)}
        {win.bottomSpacer > 0 ? <div style={{ height: win.bottomSpacer }} aria-hidden="true" role="presentation" /> : null}
      </div>
    </div>
  );
}

export const SheetGrid = memo(SheetGridInner);
