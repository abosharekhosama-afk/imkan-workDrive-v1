import {
  cellKey, cloneWorkbook, parseKey,
  type ExternalDataSource, type Workbook,
} from './model.ts';

/**
 * External CSV import with column mapping and refresh.
 * The source definition (URL or file name, anchor, delimiter, mapping) is
 * stored on the sheet so a later refresh re-imports into the same place with
 * the same mapping, clearing the previously imported extent first.
 */
function active(w: Workbook) {
  return w.sheets.find((s) => s.id === w.activeSheet) ?? w.sheets[0];
}

export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/)[0] ?? '';
  const counts: [string, number][] = [
    [',', (firstLine.match(/,/g) ?? []).length],
    [';', (firstLine.match(/;/g) ?? []).length],
    ['\t', (firstLine.match(/\t/g) ?? []).length],
    ['|', (firstLine.match(/\|/g) ?? []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

/** RFC-4180-style CSV parser: quoted fields, escaped quotes, CRLF. */
export function parseCsv(text: string, delimiter?: string): string[][] {
  const delim = delimiter || detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') { inQuotes = true; continue; }
    if (ch === delim) { row.push(field); field = ''; continue; }
    if (ch === '\r') continue;
    if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; continue; }
    field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r[0] ?? '').trim() !== '');
}

export type CsvImportOptions = {
  anchor: string;
  delimiter?: string;
  hasHeader?: boolean;
  /** mapping[targetColOffset] = source column index, or null to skip that target column. */
  mapping?: (number | null)[];
  source?: Omit<ExternalDataSource, 'id' | 'anchor' | 'delimiter' | 'hasHeader' | 'mapping' | 'rowCount' | 'colCount' | 'lastRefreshed'>;
  /** When refreshing, clear this previous extent (rows/cols) before writing. */
  clearExtent?: { rows: number; cols: number };
};

export function importCsv(
  workbook: Workbook,
  text: string,
  options: CsvImportOptions,
): { workbook: Workbook; rows: number; cols: number; sourceId?: string } {
  const delimiter = options.delimiter || detectDelimiter(text);
  const matrix = parseCsv(text, delimiter);
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const anchor = parseKey(options.anchor) ?? { row: 0, col: 0 };
  const sourceCols = Math.max(0, ...matrix.map((r) => r.length));
  const mapping = options.mapping && options.mapping.length
    ? options.mapping
    : Array.from({ length: sourceCols }, (_, i) => i);
  const targetCols = mapping.length;
  if (options.clearExtent) {
    for (let r = 0; r < options.clearExtent.rows; r++) {
      for (let c = 0; c < options.clearExtent.cols; c++) {
        delete sheet.cells[cellKey(anchor.row + r, anchor.col + c)];
      }
    }
  }
  matrix.forEach((row, ri) => {
    mapping.forEach((sourceIdx, ci) => {
      if (sourceIdx === null || sourceIdx === undefined) return;
      const raw = row[sourceIdx] ?? '';
      const key = cellKey(anchor.row + ri, anchor.col + ci);
      const existing = sheet.cells[key];
      const isHeader = options.hasHeader && ri === 0;
      sheet.cells[key] = {
        ...(existing ?? { value: null }),
        value: raw === '' ? null : !isHeader && /^[-+]?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw.trim()) : raw,
        formula: undefined,
        format: isHeader ? { ...(existing?.format ?? {}), bold: true } : existing?.format,
      };
    });
  });
  let sourceId: string | undefined;
  if (options.source) {
    sourceId = `ext-${Date.now()}-${(sheet.externalData?.length ?? 0)}`;
    const record: ExternalDataSource = {
      ...options.source,
      id: sourceId,
      anchor: options.anchor.toUpperCase(),
      delimiter,
      hasHeader: !!options.hasHeader,
      mapping,
      rowCount: matrix.length,
      colCount: targetCols,
      lastRefreshed: new Date().toISOString(),
    };
    sheet.externalData = [...(sheet.externalData ?? []), record];
  }
  return { workbook: n, rows: matrix.length, cols: targetCols, sourceId };
}

/** Re-import fresh CSV text for a stored source, honouring its mapping. */
export function refreshExternalData(
  workbook: Workbook,
  sourceId: string,
  text: string,
): { workbook: Workbook; rows: number; cols: number } {
  const sheet = active(workbook);
  const source = sheet.externalData?.find((s) => s.id === sourceId);
  if (!source) return { workbook, rows: 0, cols: 0 };
  const result = importCsv(workbook, text, {
    anchor: source.anchor,
    delimiter: source.delimiter,
    hasHeader: source.hasHeader,
    mapping: source.mapping,
    clearExtent: { rows: source.rowCount ?? 0, cols: source.colCount ?? 0 },
  });
  const n = result.workbook;
  const target = active(n);
  const record = target.externalData?.find((s) => s.id === sourceId);
  if (record) {
    record.rowCount = result.rows;
    record.colCount = result.cols;
    record.lastRefreshed = new Date().toISOString();
  }
  return { workbook: n, rows: result.rows, cols: result.cols };
}

export function deleteExternalData(workbook: Workbook, sourceId: string): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  sheet.externalData = (sheet.externalData ?? []).filter((s) => s.id !== sourceId);
  return n;
}

/** Parse a mapping text like "1,3,skip,2" (1-based source columns) into mapping offsets. */
export function parseMappingText(text: string): (number | null)[] | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(',').map((p) => p.trim());
  const mapping: (number | null)[] = [];
  for (const part of parts) {
    if (/^(skip|-|x)$/i.test(part)) { mapping.push(null); continue; }
    const num = Number(part);
    if (!Number.isInteger(num) || num < 1) return null;
    mapping.push(num - 1);
  }
  return mapping;
}
