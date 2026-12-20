jest.mock('@prisma/client', () => new Proxy({}, {
  get: (_target, prop) => {
    if (prop === 'PrismaClient') return class { $extends() { return this; } };
    if (prop === 'Prisma') return {};
    return new Proxy({}, { get: (_t, key) => String(key) });
  },
}));
import JSZip from 'jszip';
import { OfficeConversionService } from './office-conversion.service';
import { OfficeService } from './office.service';
import { odfFormulaToSheet, sheetFormulaToOdf } from './odf-logic';

/**
 * Collaboration/integration + ODF phase (2026-12-20):
 * - ODT/ODS/ODP real import/export round-trips (zip+xml, styles basics,
 *   tables, images, formulas, merges, notes).
 * - Automation rules survive the save allowlist in all three apps.
 * - diagnose() reports automation/ODF limits explicitly.
 */
describe('ODF import/export + automation persistence', () => {
  const conversion = new OfficeConversionService();
  const service: any = Object.create(OfficeService.prototype);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

  it('ODT round-trip: heading, bold/link runs, list, table, image, RTL', async () => {
    const doc = {
      schema: 5, type: 'WRITER', title: 'تقرير', language: 'mixed',
      page: { size: 'A4', marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait', showPageNumbers: true },
      blocks: [
        { id: 'b1', type: 'heading1', align: 'start', direction: 'rtl', runs: [{ text: 'عنوان رئيسي', bold: true }] },
        { id: 'b2', type: 'paragraph', align: 'start', direction: 'ltr', runs: [{ text: 'Hello ' }, { text: 'bold', bold: true, color: '#ff0000' }, { text: ' link', href: 'https://example.com' }] },
        { id: 'b3', type: 'list-item', align: 'start', ordered: true, listLevel: 0, runs: [{ text: 'First' }] },
        { id: 'b4', type: 'list-item', align: 'start', ordered: true, listLevel: 0, runs: [{ text: 'Second' }] },
        { id: 'b5', type: 'table', align: 'start', runs: [{ text: '' }], table: { bordered: true, rows: [[{ id: 'c1', runs: [{ text: 'A1' }] }, { id: 'c2', runs: [{ text: 'B1' }] }]] } },
        { id: 'b6', type: 'image', align: 'center', runs: [{ text: '' }], image: { src: png, alt: 'dot', width: 378, wrap: 'inline', anchor: 'paragraph' } },
      ],
      review: { trackChanges: false, comments: [], changes: [], snapshots: [] },
    };
    const exported = await conversion.export('WRITER', doc, 'odt');
    expect(exported.filename).toBe('تقرير.odt');
    const zip = await JSZip.loadAsync(exported.buffer);
    expect(Object.keys(zip.files)[0]).toBe('mimetype');
    expect(await zip.file('mimetype')!.async('string')).toBe('application/vnd.oasis.opendocument.text');
    expect(zip.file('content.xml')).toBeTruthy();
    expect(zip.file('META-INF/manifest.xml')).toBeTruthy();
    const imported = await conversion.import(exported.buffer, 'report.odt');
    expect(imported.type).toBe('WRITER');
    const blocks = imported.content.blocks;
    expect(blocks[0].type).toBe('heading1');
    expect(blocks[0].runs[0].text).toContain('عنوان رئيسي');
    const para = blocks.find((b: any) => b.type === 'paragraph');
    expect(para.runs.some((r: any) => r.bold && r.text === 'bold')).toBe(true);
    expect(para.runs.some((r: any) => r.href === 'https://example.com')).toBe(true);
    const items = blocks.filter((b: any) => b.type === 'list-item');
    expect(items).toHaveLength(2);
    expect(items[0].ordered).toBe(true);
    const table = blocks.find((b: any) => b.type === 'table');
    expect(table.table.rows[0][1].runs[0].text).toBe('B1');
    const image = blocks.find((b: any) => b.type === 'image');
    expect(image.image.src.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('ODS round-trip: values, formula, merge, column width, second sheet', async () => {
    const doc = {
      schema: 7, type: 'SHEET', title: 'Book', activeSheet: 's1', namedRanges: [],
      sheets: [
        { id: 's1', name: 'Data', cells: { A1: { value: 'Name' }, A2: { value: 10 }, A3: { value: 32 }, B2: { value: 42, formula: '=SUM(A2:A3)' }, C1: { value: true } }, merges: [{ start: 'A5', end: 'B5' }], columnWidths: { A: 189 }, rowHeights: {}, frozenRows: 0, frozenColumns: 0, charts: [], validations: [], conditionalFormatting: [], tables: [] },
        { id: 's2', name: 'Second', cells: { A1: { value: 'x' } }, merges: [], columnWidths: {}, rowHeights: {}, charts: [], validations: [], conditionalFormatting: [], tables: [] },
      ],
    };
    const exported = await conversion.export('SHEET', doc, 'ods');
    const imported = await conversion.import(exported.buffer, 'book.ods');
    expect(imported.type).toBe('SHEET');
    expect(imported.content.sheets).toHaveLength(2);
    const sheet = imported.content.sheets[0];
    expect(sheet.name).toBe('Data');
    expect(sheet.cells.A1.value).toBe('Name');
    expect(sheet.cells.A2.value).toBe(10);
    expect(sheet.cells.B2.formula).toBe('=SUM(A2:A3)');
    expect(sheet.cells.C1.value).toBe(true);
    expect(sheet.merges).toEqual([{ start: 'A5', end: 'B5' }]);
    expect(sheet.columnWidths.A).toBeGreaterThan(100);
    expect(imported.content.sheets[1].cells.A1.value).toBe('x');
  });

  it('ODP round-trip: slides, text, shape, table, notes', async () => {
    const doc = {
      schema: 6, type: 'SHOW', title: 'Deck', aspectRatio: '16:9', activeSlide: 's1', comments: [],
      theme: { fontFamily: 'Arial', headingFont: 'Arial', accent: '#2563eb', secondary: '#64748b', background: '#ffffff' },
      masters: [{ id: 'm1', name: 'Default', background: '#ffffff', elements: [] }],
      slides: [
        { id: 's1', layout: 'blank', background: '#ffffff', notes: 'Speaker note', elements: [
          { id: 'e1', type: 'text', x: 10, y: 10, width: 80, height: 15, text: 'عنوان العرض', fontSize: 32, bold: true, align: 'center', color: '#111827', direction: 'rtl' },
          { id: 'e2', type: 'shape', shape: 'circle', x: 20, y: 40, width: 15, height: 20, text: 'Dot', fill: '#2563eb', fontSize: 14 },
          { id: 'e3', type: 'table', x: 45, y: 40, width: 40, height: 25, rows: [['A', 'B'], ['1', '2']] },
        ] },
        { id: 's2', layout: 'blank', background: '#ffffff', elements: [{ id: 'e4', type: 'text', x: 10, y: 10, width: 80, height: 15, text: 'Second', fontSize: 24 }] },
      ],
    };
    const exported = await conversion.export('SHOW', doc, 'odp');
    const imported = await conversion.import(exported.buffer, 'deck.odp');
    expect(imported.type).toBe('SHOW');
    expect(imported.content.slides).toHaveLength(2);
    const first = imported.content.slides[0];
    expect(first.notes).toContain('Speaker note');
    expect(first.elements.some((e: any) => e.text?.includes('عنوان العرض'))).toBe(true);
    expect(first.elements.some((e: any) => e.type === 'shape' && e.shape === 'circle')).toBe(true);
    const table = first.elements.find((e: any) => e.type === 'table');
    expect(table.rows).toEqual([['A', 'B'], ['1', '2']]);
  });

  it('formula conversion both ways', () => {
    expect(sheetFormulaToOdf('=SUM(A1:A5)+B2')).toBe('of:=SUM([.A1:.A5])+[.B2]');
    expect(odfFormulaToSheet('of:=SUM([.A1:.A5])+[.B2]')).toBe('=SUM(A1:A5)+B2');
  });

  it('automation rules survive save allowlists (writer/sheet/show) and are sanitized', () => {
    const automation = {
      rules: [
        { id: 'r1', name: 'Notify on save', trigger: 'on-save', action: 'file-comment', message: 'Saved @Sara', enabled: true, createdAt: '2026-12-20T00:00:00Z', runCount: 3 },
        { id: 'r2', name: 'Bad url', trigger: 'on-comment', action: 'webhook', url: 'http://insecure.example/hook', enabled: true },
        { id: 'r3', name: 'Approve', trigger: 'on-approval', action: 'approval', workflowId: 'wf-1', workflowName: 'Review', enabled: false },
      ],
      log: [{ id: 'l1', ruleId: 'r1', ruleName: 'Notify on save', trigger: 'on-save', action: 'file-comment', status: 'ok', detail: 'comment posted', at: '2026-12-20T01:00:00Z' }],
      lastApprovalTaskId: 'task-9',
    };
    const writer = service.normalizeOfficeContent({ schema: 5, type: 'WRITER', title: 'W', blocks: [{ id: 'b1', type: 'paragraph', align: 'start', runs: [{ text: 'x' }] }], review: { comments: [], changes: [], snapshots: [] }, automation });
    expect(writer.automation.rules).toHaveLength(3);
    expect(writer.automation.rules[1].url).toBeUndefined();
    expect(writer.automation.log).toHaveLength(1);
    expect(writer.automation.lastApprovalTaskId).toBe('task-9');
    const sheet = service.normalizeOfficeContent({ schema: 7, type: 'SHEET', title: 'S', activeSheet: 's1', sheets: [{ id: 's1', name: 'Sheet1', cells: {} }], automation });
    expect(sheet.automation.rules[2].workflowId).toBe('wf-1');
    const show = service.normalizeOfficeContent({ schema: 6, type: 'SHOW', title: 'P', activeSlide: 's1', slides: [{ id: 's1', layout: 'blank', background: '#ffffff', elements: [] }], automation });
    expect(show.automation.rules[0].message).toBe('Saved @Sara');
  });

  it('diagnose reports automation + ODF scope explicitly', async () => {
    const report = await conversion.diagnose('WRITER', {
      schema: 5, type: 'WRITER', title: 'W', blocks: [],
      automation: { rules: [{ id: 'r1' }], log: [] },
    }, 'odt');
    const codes = report.diagnostics.map((d) => d.code);
    expect(codes).toContain('AUTOMATION_RULES');
    expect(codes).toContain('ODF_BASICS');
    expect(codes).not.toContain('FORMAT_MISMATCH');
  });
});
