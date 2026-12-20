jest.mock('@prisma/client', () => new Proxy({}, {
  get: (_target, prop) => {
    if (prop === 'PrismaClient') return class { $extends() { return this; } };
    if (prop === 'Prisma') return {};
    return new Proxy({}, { get: (_t, key) => String(key) });
  },
}));
import { OfficeConversionService } from './office-conversion.service';
import { OfficeService } from './office.service';

/**
 * Sheet deepening (2026-12-20): images, sparklines, protection (hash only),
 * scenarios, external CSV sources, print settings, hidden rows/cols and
 * array formulas must survive the save allowlist, and diagnose() must report
 * export loss explicitly instead of dropping them silently.
 */
describe('Sheet deepening persistence + conversion', () => {
  const conversion = new OfficeConversionService();
  const hash = 'a'.repeat(64);
  const content = {
    schema: 7, type: 'SHEET', title: 'Budget', activeSheet: 'sheet-1',
    scenarios: [
      { id: 'sc1', name: 'Optimistic', sheetId: 'sheet-1', values: { A1: 150, B1: 'x' }, createdAt: '2026-12-20T00:00:00Z' },
    ],
    sheets: [{
      id: 'sheet-1', name: 'Sheet1',
      cells: {
        A1: { value: 100, note: 'base', locked: false, format: { fontFamily: 'Roboto', fontSize: 12, underline: true, verticalAlign: 'top', wrap: true, numberFormat: 'accounting', borderColor: '#112233' } },
        A2: { value: null, formula: '=FILTER(A1:A4,A1:A4>15)' },
        A3: { value: null, formula: '={1,2;3,4}' },
        A4: { value: null, formula: '=SUM(A2#)+50%^2&""' },
        B1: { value: null, formula: '=A1:A4*2', arrayFormula: true, arrayRange: 'B1:B4' },
        C1: { value: 'x', validation: { type: 'whole', min: 1, max: 9, allowBlank: true, errorMessage: 'whole only' } },
      },
      hiddenRows: [3, 7],
      hiddenColumns: ['D'],
      filterHiddenRows: [5],
      printSettings: { orientation: 'landscape', paperSize: 'A3', marginMm: 10, scalePercent: 80, fitToPage: true, printArea: 'A1:F20', repeatRows: 1, printGridlines: false, header: 'Budget &A', footer: 'Page &P of &N' },
      protection: {
        enabled: true, passwordHash: hash, salt: '0123456789abcdef', password: 'must-not-survive',
        ranges: [{ id: 'pr1', range: 'A1:B2', passwordHash: hash, salt: '0123456789abcdef' }],
      },
      images: [
        { id: 'im1', src: 'data:image/png;base64,iVBORw0KGgo=', alt: 'logo', anchor: { row: 2, col: 3 }, x: 4, y: 6, width: 320, height: 200 },
        { id: 'im2', src: 'https://example.com/a.png', anchor: { row: 0, col: 0 }, width: 100, height: 80 },
        { id: 'im3', src: 'javascript:alert(1)', anchor: { row: 0, col: 0 }, width: 100, height: 80 },
      ],
      sparklines: [{ id: 'sp1', cell: 'E1', range: 'A1:A4', type: 'winLoss', color: '#056dff', markers: true }],
      externalData: [{
        id: 'ex1', name: 'rates.csv', kind: 'url', url: 'https://example.com/rates.csv',
        anchor: 'G1', delimiter: ';', hasHeader: true, mapping: [0, 2, null, 1],
        rowCount: 10, colCount: 4, lastRefreshed: '2026-12-20T00:00:00Z',
      }],
      tables: [{ id: 't1', name: 'Sales', start: 'A1', end: 'C5', hasHeader: true, style: 'minimal', totalRow: true, filter: { A: 'x' } }],
      pivotTables: [{ id: 'p1', name: 'Pivot', sourceRange: 'A1:C5', destinationRange: 'E1', filterField: 'City', filterValue: 'Gaza', aggregation: 'max' }],
      conditionalFormats: [{ id: 'cf1', range: 'A1:A4', type: 'cellIs', operator: 'between', value: '10', value2: '20', format: { background: '#fef3c7' } }],
    }],
  };

  it('save allowlist preserves deep Sheet fields and never a plain password', () => {
    const service = new OfficeService(undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any);
    const normalized: any = (service as any).normalizeOfficeContent(JSON.parse(JSON.stringify(content)));
    const sheet = normalized.sheets[0];
    expect(sheet.cells.A1.note).toBe('base');
    expect(sheet.cells.A1.locked).toBe(false);
    expect(sheet.cells.A1.format).toMatchObject({ fontFamily: 'Roboto', fontSize: 12, underline: true, verticalAlign: 'top', wrap: true, numberFormat: 'accounting', borderColor: '#112233' });
    expect(sheet.cells.A2.formula).toBe('=FILTER(A1:A4,A1:A4>15)');
    expect(sheet.cells.A3.formula).toBe('={1,2;3,4}');
    expect(sheet.cells.A4.formula).toContain('A2#');
    expect(sheet.cells.B1).toMatchObject({ arrayFormula: true, arrayRange: 'B1:B4' });
    expect(sheet.cells.C1.validation).toMatchObject({ type: 'whole', min: 1, max: 9, allowBlank: true, errorMessage: 'whole only' });
    expect(sheet.hiddenRows).toEqual([3, 7]);
    expect(sheet.hiddenColumns).toEqual(['D']);
    expect(sheet.filterHiddenRows).toEqual([5]);
    expect(sheet.printSettings).toMatchObject({ orientation: 'landscape', paperSize: 'A3', printArea: 'A1:F20', repeatRows: 1, header: 'Budget &A', footer: 'Page &P of &N' });
    expect(sheet.protection.enabled).toBe(true);
    expect(sheet.protection.passwordHash).toBe(hash);
    expect(sheet.protection.ranges[0]).toMatchObject({ range: 'A1:B2', passwordHash: hash });
    expect(JSON.stringify(normalized)).not.toContain('must-not-survive');
    expect(sheet.images).toHaveLength(2);
    expect(sheet.images[0]).toMatchObject({ alt: 'logo', anchor: { row: 2, col: 3 }, width: 320, height: 200 });
    expect(sheet.sparklines[0]).toMatchObject({ cell: 'E1', range: 'A1:A4', type: 'winLoss' });
    expect(sheet.externalData[0]).toMatchObject({ kind: 'url', anchor: 'G1', delimiter: ';', mapping: [0, 2, null, 1] });
    expect(normalized.scenarios[0]).toMatchObject({ name: 'Optimistic', values: { A1: 150, B1: 'x' } });
    expect(sheet.tables[0]).toMatchObject({ style: 'minimal', totalRow: true, filter: { A: 'x' } });
    expect(sheet.pivotTables[0]).toMatchObject({ destinationRange: 'E1', filterField: 'City', aggregation: 'max' });
    expect(sheet.conditionalFormats[0].value2).toBe('20');
  });

  it('diagnose reports explicit loss/warnings for deep features (xlsx + csv)', async () => {
    const xlsx: any = await conversion.diagnose('SHEET', JSON.parse(JSON.stringify(content)), 'xlsx');
    const xlsxCodes = xlsx.diagnostics.map((d: any) => d.code);
    for (const code of ['SHEET_IMAGES', 'SHEET_SPARKLINES', 'SHEET_PROTECTION', 'SHEET_SCENARIOS', 'SHEET_EXTERNAL_DATA', 'SHEET_ARRAY_FORMULAS', 'SHEET_PRINT_SETTINGS']) {
      expect(xlsxCodes).toContain(code);
    }
    const csv: any = await conversion.diagnose('SHEET', JSON.parse(JSON.stringify(content)), 'csv');
    const byCode = Object.fromEntries(csv.diagnostics.map((d: any) => [d.code, d.severity]));
    expect(byCode.SHEET_IMAGES).toBe('loss');
    expect(byCode.SHEET_SPARKLINES).toBe('loss');
    expect(byCode.SHEET_ARRAY_FORMULAS).toBe('loss');
    expect(byCode.SHEET_PROTECTION).toBe('warning');
  });
});
