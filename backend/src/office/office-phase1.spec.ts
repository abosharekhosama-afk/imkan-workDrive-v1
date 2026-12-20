import JSZip from 'jszip';
import { OfficeConversionService } from './office-conversion.service';
import { OfficeService } from './office.service';

/**
 * Phase 1 (2026-12-20): stop data loss — Univer-snapshot export must not be
 * empty, CSV/TXT round-trip, legacy formats fail loudly, and the proven
 * conversion losses (freeze/validation/defined names/RTL, hyperlink,
 * page-break, pptx RTL/shape-text/notes) stay fixed.
 */
describe('IMKAN Office Phase 1 conversion', () => {
  const service = new OfficeConversionService();

  it('exports Univer writer/sheet/show snapshots with their content (not empty OOXML)', async () => {
    const writer = {
      __engine: 'univer', type: 'WRITER', kind: 'writer',
      snapshot: {
        title: 'Univer Doc',
        body: {
          dataStream: 'Hello Univer\rSecond line\r\n',
          textRuns: [{ st: 0, ed: 12, ts: { fs: 16, bl: 1 } }],
          paragraphs: [{ startIndex: 12 }, { startIndex: 24 }],
          sectionBreaks: [{ startIndex: 25 }],
        },
      },
    };
    const docx = await service.export('WRITER', writer, 'docx');
    const backDoc = await service.import(docx.buffer, 'univer.docx');
    const docText = backDoc.content.blocks.flatMap((b: any) => (b.runs || []).map((r: any) => r.text)).join(' ');
    expect(docText).toContain('Hello Univer');
    expect(docText).toContain('Second line');

    const sheet = {
      __engine: 'univer', type: 'SHEET', kind: 'sheet',
      snapshot: {
        name: 'Univer Book', sheetOrder: ['s1'],
        sheets: { s1: { id: 's1', name: 'Data', cellData: { 0: { 0: { v: 'Total', t: 1 }, 1: { v: 42, t: 2 } }, 1: { 1: { f: '=B1*2', v: 84, t: 2 } } }, mergeData: [], freeze: { xSplit: 1, ySplit: 1 } } },
        styles: {},
      },
    };
    const xlsx = await service.export('SHEET', sheet, 'xlsx');
    const backSheet = await service.import(xlsx.buffer, 'univer.xlsx');
    expect(backSheet.content.sheets[0].cells.A1.value).toBe('Total');
    expect(backSheet.content.sheets[0].cells.B1.value).toBe(42);
    expect(backSheet.content.sheets[0].cells.B2.formula).toBe('=B1*2');
    expect(backSheet.content.sheets[0].frozenRows).toBe(1);
    expect(backSheet.content.sheets[0].frozenColumns).toBe(1);

    const show = {
      __engine: 'univer', type: 'SHOW', kind: 'show',
      snapshot: {
        title: 'Univer Deck',
        body: {
          pageOrder: ['p1'],
          pages: { p1: { id: 'p1', pageBackgroundFill: { rgb: 'rgb(255,255,255)' }, pageElements: {
            t1: { id: 't1', type: 2, left: 72, top: 60, width: 800, height: 80, zIndex: 1, richText: { text: 'Univer slide title', fs: 32, bl: 1 } },
          } } },
        },
      },
    };
    const pptx = await service.export('SHOW', show, 'pptx');
    const backShow = await service.import(pptx.buffer, 'univer.pptx');
    const slideText = backShow.content.slides.flatMap((s: any) => s.elements.map((e: any) => e.text || '')).join(' ');
    expect(slideText).toContain('Univer slide title');
  });

  it('imports CSV to Sheet and exports Sheet back to CSV', async () => {
    const csv = Buffer.from('Name,Score,Note\r\n"Ali, A",10,"said ""hi"""\r\nSara,=B2*2,plain\r\n', 'utf8');
    const imported = await service.import(csv, 'scores.csv');
    expect(imported.type).toBe('SHEET');
    expect(imported.content.sheets[0].cells.A2.value).toBe('Ali, A');
    expect(imported.content.sheets[0].cells.B2.value).toBe(10);
    expect(imported.content.sheets[0].cells.C2.value).toBe('said "hi"');
    expect(imported.content.sheets[0].cells.B3.formula).toBe('=B2*2');
    const exported = await service.export('SHEET', imported.content, 'csv');
    const text = exported.buffer.toString('utf8');
    expect(text).toContain('"Ali, A"');
    expect(text).toContain('Sara');
    expect(exported.mimeType).toContain('text/csv');
  });

  it('imports TXT to Writer and exports Writer back to TXT', async () => {
    const imported = await service.import(Buffer.from('First line\nسطر عربي\n', 'utf8'), 'notes.txt');
    expect(imported.type).toBe('WRITER');
    expect(imported.content.blocks[0].runs[0].text).toBe('First line');
    expect(imported.content.blocks[1].direction).toBe('rtl');
    const exported = await service.export('WRITER', imported.content, 'txt');
    expect(exported.buffer.toString('utf8')).toContain('First line');
    expect(exported.buffer.toString('utf8')).toContain('سطر عربي');
  });

  it('rejects legacy binary formats loudly instead of opening blank', async () => {
    await expect(service.import(Buffer.from('legacy'), 'old.doc')).rejects.toThrow(/OFFICE_UNSUPPORTED_FORMAT.*DOCX/);
    await expect(service.import(Buffer.from('legacy'), 'old.xls')).rejects.toThrow(/OFFICE_UNSUPPORTED_FORMAT.*XLSX/);
    await expect(service.import(Buffer.from('legacy'), 'old.ppt')).rejects.toThrow(/OFFICE_UNSUPPORTED_FORMAT.*PPTX/);
  });

  it('keeps xlsx freeze pane, data validation, defined names and sheet RTL', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>');
    zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    zip.file('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="بيانات" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="GrandTotal">بيانات!$B$2</definedName></definedNames></workbook>');
    zip.file('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
    zip.file('xl/worksheets/sheet1.xml', '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane xSplit="1" ySplit="2" topLeftCell="B3" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c><c r="B2"><v>7</v></c></row></sheetData><dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="A6"><formula1>"Yes,No"</formula1></dataValidation></dataValidations></worksheet>');
    const imported = await service.import(await zip.generateAsync({ type: 'nodebuffer' }), 'book.xlsx');
    const sheet = imported.content.sheets[0];
    expect(sheet.frozenRows).toBe(2);
    expect(sheet.frozenColumns).toBe(1);
    expect(sheet.rightToLeft).toBe(true);
    expect(sheet.validations).toHaveLength(1);
    expect(sheet.cells.A6.validation.values).toEqual(['Yes', 'No']);
    expect(imported.content.namedRanges[0].name).toBe('GrandTotal');
    const exported = await service.export('SHEET', imported.content, 'xlsx');
    const reimported = await service.import(exported.buffer, 'book2.xlsx');
    expect(reimported.content.sheets[0].frozenRows).toBe(2);
    expect(reimported.content.sheets[0].rightToLeft).toBe(true);
    expect(reimported.content.namedRanges[0].name).toBe('GrandTotal');
  });

  it('keeps docx hyperlink href and page-break blocks', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>Visit </w:t></w:r><w:hyperlink r:id="rIdLink"><w:r><w:t>IMKAN</w:t></w:r></w:hyperlink></w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>Page two</w:t></w:r></w:p></w:body></w:document>');
    zip.file('word/_rels/document.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/imkan" TargetMode="External"/></Relationships>');
    const imported = await service.import(await zip.generateAsync({ type: 'nodebuffer' }), 'doc.docx');
    const runs = imported.content.blocks.flatMap((b: any) => b.runs || []);
    expect(runs.find((r: any) => r.text === 'IMKAN')?.href).toBe('https://example.com/imkan');
    expect(imported.content.blocks.some((b: any) => b.type === 'page-break')).toBe(true);
    const exported = await service.export('WRITER', imported.content, 'docx');
    const reimported = await service.import(exported.buffer, 'doc2.docx');
    expect(reimported.content.blocks.some((b: any) => b.type === 'page-break')).toBe(true);
    expect(reimported.content.blocks.flatMap((b: any) => b.runs || []).find((r: any) => r.text === 'IMKAN')?.href).toBe('https://example.com/imkan');
  });

  it('exports pptx notes and keeps RTL text direction without shape-text duplication', async () => {
    const content = {
      schema: 6, type: 'SHOW', title: 'Deck', aspectRatio: '16:9', activeSlide: 'slide-1',
      theme: { fontFamily: 'Arial', headingFont: 'Arial', accent: '#2563eb', secondary: '#64748b', background: '#ffffff' },
      slides: [{
        id: 'slide-1', layout: 'title-content', background: '#ffffff', notes: 'Speaker note line', transition: 'none',
        elements: [
          { id: 't1', type: 'text', x: 10, y: 8, width: 80, height: 15, text: 'عنوان عربي', fontSize: 32, bold: true, align: 'end', direction: 'rtl', textDirection: 'rtl' },
          { id: 's1', type: 'shape', shape: 'circle', x: 40, y: 40, width: 20, height: 25, fill: '#2c66dd', text: 'Badge', fontSize: 18, color: '#ffffff', align: 'center' },
        ],
      }],
    };
    const exported = await service.export('SHOW', content, 'pptx');
    const reimported = await service.import(exported.buffer, 'deck.pptx');
    const slide = reimported.content.slides[0];
    expect(slide.notes).toContain('Speaker note line');
    const title = slide.elements.find((e: any) => String(e.text || '').includes('عنوان'));
    expect(title?.textDirection).toBe('rtl');
    const badge = slide.elements.filter((e: any) => String(e.text || '').trim() === 'Badge');
    expect(badge).toHaveLength(1);
  });
});

/**
 * Zoho-model increment (2026-12-20): Writer quote/code, multi-level lists,
 * first/odd/even headers and Show shapes/layouts/transitions/animations/
 * chart/footer/hidden/master elements must survive backend save/reload
 * normalization and DOCX/PPTX export-import round-trips.
 */
describe('IMKAN Office Zoho-model field preservation', () => {
  const conversion = new OfficeConversionService();
  const office = Object.create(OfficeService.prototype) as OfficeService;
  const normalize = (content: any) => (office as any).normalizeOfficeContent(content);

  it('keeps Writer quote/code, listLevel/listRestart and first/odd/even headers on save', () => {
    const saved = normalize({
      type: 'WRITER', title: 'Doc',
      page: { header: 'Default', footer: 'Foot', firstHeader: 'First H', firstFooter: 'First F', oddHeader: 'Odd H', oddFooter: 'Odd F', evenHeader: 'Even H', evenFooter: 'Even F', differentFirstPage: true, differentOddEven: true, pageNumberStart: 5, pageNumberFormat: 'roman-lower' },
      blocks: [
        { id: 'q', type: 'quote', align: 'start', runs: [{ text: 'Quoted' }] },
        { id: 'c', type: 'code', align: 'start', runs: [{ text: 'const x = 1;' }] },
        { id: 'l', type: 'list-item', align: 'start', ordered: true, listLevel: 99, listRestart: true, runs: [{ text: 'Deep' }] },
      ],
      sections: [{ id: 's1', columns: 2, columnGapMm: 8, firstHeader: 'Section first', evenHeader: 'Section even', oddFooter: 'Section odd foot' }],
    });
    expect(saved.blocks.map((b: any) => b.type)).toEqual(['quote', 'code', 'list-item']);
    expect(saved.blocks[2].listLevel).toBe(8);
    expect(saved.blocks[2].listRestart).toBe(true);
    expect(saved.page).toMatchObject({ firstHeader: 'First H', firstFooter: 'First F', oddHeader: 'Odd H', oddFooter: 'Odd F', evenHeader: 'Even H', evenFooter: 'Even F', differentFirstPage: true, differentOddEven: true, pageNumberStart: 5, pageNumberFormat: 'roman-lower' });
    expect(saved.sections[0]).toMatchObject({ columns: 2, firstHeader: 'Section first', evenHeader: 'Section even', oddFooter: 'Section odd foot' });
    // Reload = normalize again; nothing may be stripped on the second pass.
    const reloaded = normalize(saved);
    expect(reloaded.blocks.map((b: any) => b.type)).toEqual(['quote', 'code', 'list-item']);
    expect(reloaded.page.evenHeader).toBe('Even H');
    expect(reloaded.sections[0].firstHeader).toBe('Section first');
  });

  it('keeps Show shapes, layouts, transitions, animations, chart, footer/hidden and master elements on save', () => {
    const shapes = ['rect', 'roundRect', 'circle', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star', 'arrowRight', 'parallelogram', 'trapezoid', 'cross'];
    const saved = normalize({
      type: 'SHOW', title: 'Deck', aspectRatio: '16:9', activeSlide: 's1',
      theme: { fontFamily: 'Arial', headingFont: 'Arial', accent: '#2563eb', secondary: '#64748b', background: '#ffffff' },
      masters: [{ id: 'm1', name: 'Main', background: '#ffffff', elements: [
        { id: 'me1', type: 'shape', shape: 'star', x: 90, y: 2, width: 6, height: 8, fill: '#f59e0b', text: 'Badge' },
        { id: 'me2', type: 'chart', x: 5, y: 70, width: 30, height: 20, chart: { type: 'pie', title: 'Master chart', categories: ['A'], series: [{ name: 'S', values: [3] }], dataLabels: true } },
      ] }],
      slides: [
        { id: 's1', layout: 'section-header', background: '#ffffff', master: 'm1', transition: 'zoom', transitionDuration: 900, footer: 'Confidential', showSlideNumber: true,
          elements: shapes.map((shape, i) => ({ id: `sh-${shape}`, type: 'shape', shape, x: (i % 6) * 15, y: Math.floor(i / 6) * 40, width: 10, height: 20, fill: '#2563eb', animation: { type: 'bounce', duration: 600, delay: 0 }, animations: [{ type: 'swivel', duration: 500, delay: 100, phase: 'emphasis' }] })) },
        { id: 's2', layout: 'quote', background: '#ffffff', transition: 'flip', hidden: true,
          elements: [{ id: 'ch', type: 'chart', x: 10, y: 10, width: 70, height: 60, chart: { type: 'bar', title: 'Sales', categories: ['Q1', 'Q2'], series: [{ name: '2026', values: [10, 20] }], dataLabels: true } }] },
        { id: 's3', layout: 'title-content', background: '#ffffff', transition: 'wipe', elements: [] },
      ],
    });
    expect(saved.slides[0].layout).toBe('section-header');
    expect(saved.slides[0].transition).toBe('zoom');
    expect(saved.slides[0].footer).toBe('Confidential');
    expect(saved.slides[0].showSlideNumber).toBe(true);
    expect(saved.slides[0].elements.map((e: any) => e.shape)).toEqual(shapes);
    expect(saved.slides[0].elements[0].animation.type).toBe('bounce');
    expect(saved.slides[0].elements[0].animations[0].type).toBe('swivel');
    expect(saved.slides[1]).toMatchObject({ layout: 'quote', transition: 'flip', hidden: true });
    expect(saved.slides[1].elements[0].chart).toMatchObject({ type: 'bar', title: 'Sales', categories: ['Q1', 'Q2'], dataLabels: true });
    expect(saved.slides[1].elements[0].chart.series[0].values).toEqual([10, 20]);
    expect(saved.slides[2].transition).toBe('wipe');
    expect(saved.masters[0].elements[0]).toMatchObject({ type: 'shape', shape: 'star', text: 'Badge' });
    expect(saved.masters[0].elements[1].chart.type).toBe('pie');
    const reloaded = normalize(saved);
    expect(reloaded.slides[0].elements.map((e: any) => e.shape)).toEqual(shapes);
    expect(reloaded.masters[0].elements).toHaveLength(2);
  });

  it('round-trips quote/code, list levels/restart and header variants through DOCX', async () => {
    const content = {
      type: 'WRITER', title: 'Doc',
      page: { size: 'A4', widthMm: 210, heightMm: 297, marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait', header: 'Odd header', footer: 'Odd footer', firstHeader: 'First header', firstFooter: 'First footer', oddHeader: 'Odd header', oddFooter: 'Odd footer', evenHeader: 'Even header', evenFooter: 'Even footer', differentFirstPage: true, differentOddEven: true, pageNumberStart: 5, pageNumberFormat: 'roman-lower', showPageNumbers: true },
      blocks: [
        { id: 't', type: 'title', align: 'center', runs: [{ text: 'My Title' }] },
        { id: 'q', type: 'quote', align: 'start', runs: [{ text: 'A wise quote' }] },
        { id: 'c', type: 'code', align: 'start', runs: [{ text: 'return 42;' }] },
        { id: 'l1', type: 'list-item', align: 'start', ordered: true, listLevel: 0, runs: [{ text: 'One' }] },
        { id: 'l2', type: 'list-item', align: 'start', ordered: true, listLevel: 2, runs: [{ text: 'Deep item' }] },
        { id: 'l3', type: 'list-item', align: 'start', ordered: true, listLevel: 0, listRestart: true, runs: [{ text: 'Restarted' }] },
        { id: 'l4', type: 'list-item', align: 'start', ordered: false, listLevel: 8, runs: [{ text: 'Bullet deep' }] },
      ],
      review: { trackChanges: false, comments: [], changes: [], snapshots: [] },
    };
    const exported = await conversion.export('WRITER', content, 'docx');
    const zip = await JSZip.loadAsync(exported.buffer);
    const styles = await zip.file('word/styles.xml')!.async('string');
    expect(styles).toContain('w:styleId="Quote"');
    expect(styles).toContain('w:styleId="Code"');
    const numbering = await zip.file('word/numbering.xml')!.async('string');
    expect(numbering).toContain('w:ilvl="8"');
    expect(numbering).toContain('<w:startOverride w:val="1"/>');
    const documentXml = await zip.file('word/document.xml')!.async('string');
    expect(documentXml).toContain('<w:titlePg/>');
    expect(documentXml).toContain('w:type="first"');
    expect(documentXml).toContain('w:type="even"');
    expect(await zip.file('word/settings.xml')!.async('string')).toContain('evenAndOddHeaders');

    const back = await conversion.import(exported.buffer, 'doc.docx');
    const byText = (text: string) => back.content.blocks.find((b: any) => (b.runs || []).some((r: any) => r.text.includes(text)));
    expect(byText('My Title').type).toBe('title');
    expect(byText('A wise quote').type).toBe('quote');
    expect(byText('return 42').type).toBe('code');
    expect(byText('Deep item')).toMatchObject({ type: 'list-item', ordered: true, listLevel: 2 });
    expect(byText('Restarted')).toMatchObject({ type: 'list-item', listRestart: true });
    expect(byText('One').listRestart).toBeFalsy();
    expect(byText('Bullet deep')).toMatchObject({ type: 'list-item', ordered: false, listLevel: 8 });
    expect(back.content.page).toMatchObject({ header: 'Odd header', oddHeader: 'Odd header', evenHeader: 'Even header', firstHeader: 'First header', firstFooter: 'First footer', evenFooter: 'Even footer', differentFirstPage: true, differentOddEven: true, pageNumberStart: 5, pageNumberFormat: 'roman-lower' });
  });

  it('round-trips shapes, chart, transition, hidden/footer, layout and master through PPTX', async () => {
    const shapes = ['rect', 'roundRect', 'circle', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star', 'arrowRight', 'parallelogram', 'trapezoid', 'cross'];
    const content = {
      schema: 6, type: 'SHOW', title: 'Deck', aspectRatio: '16:9', activeSlide: 's1',
      theme: { fontFamily: 'Arial', headingFont: 'Arial', accent: '#2563eb', secondary: '#64748b', background: '#ffffff' },
      masters: [{ id: 'm1', name: 'Main', background: '#ffffff', elements: [{ id: 'me1', type: 'shape', shape: 'star', x: 90, y: 2, width: 6, height: 8, fill: '#f59e0b', text: 'Master badge', fontSize: 12, color: '#111827', align: 'center' }] }],
      slides: [
        { id: 's1', layout: 'section-header', background: '#ffffff', master: 'm1', transition: 'zoom', transitionDuration: 900, footer: 'Confidential', showSlideNumber: true,
          elements: shapes.map((shape, i) => ({ id: `sh-${shape}`, type: 'shape', shape, x: (i % 6) * 15 + 2, y: Math.floor(i / 6) * 40 + 5, width: 10, height: 20, fill: '#2563eb' })) },
        { id: 's2', layout: 'quote', background: '#ffffff', transition: 'wipe', transitionDuration: 900, hidden: true,
          elements: [
            { id: 'ch', type: 'chart', x: 10, y: 10, width: 50, height: 50, chart: { type: 'column', title: 'Sales', categories: ['Q1', 'Q2'], series: [{ name: '2026', values: [10, 20] }, { name: '2025', values: [5, 7] }], dataLabels: true } },
            { id: 'tb', type: 'table', x: 65, y: 10, width: 30, height: 30, tableHeader: true, rows: [['Name', 'Score'], ['Ali', '10']] },
          ] },
        { id: 's3', layout: 'title-content', background: '#ffffff', transition: 'none',
          elements: [{ id: 'pie', type: 'chart', x: 20, y: 15, width: 60, height: 60, chart: { type: 'pie', title: 'Share', categories: ['A', 'B'], series: [{ name: 'Share', values: [30, 70] }], dataLabels: false } }] },
      ],
    };
    const exported = await conversion.export('SHOW', content, 'pptx');
    const zip = await JSZip.loadAsync(exported.buffer);
    expect(zip.file('ppt/charts/chart1.xml')).toBeTruthy();
    expect(await zip.file('[Content_Types].xml')!.async('string')).toContain('/ppt/charts/chart1.xml');
    expect(await zip.file('ppt/slides/slide1.xml')!.async('string')).toContain('prst="regularPentagon"');
    expect(await zip.file('ppt/slides/slide1.xml')!.async('string')).toContain('prst="star5"');
    expect(await zip.file('ppt/slides/slide1.xml')!.async('string')).toContain('prst="plus"');

    const back = await conversion.import(exported.buffer, 'deck.pptx');
    const [s1, s2, s3] = back.content.slides;
    expect(s1.layout).toBe('section-header');
    expect(s1.transition).toBe('zoom');
    expect(s1.footer).toBe('Confidential');
    expect(s1.showSlideNumber).toBe(true);
    expect(s1.elements.filter((e: any) => e.type === 'shape').map((e: any) => e.shape).sort()).toEqual([...shapes].sort());
    expect(s2.layout).toBe('quote');
    expect(s2.transition).toBe('wipe');
    expect(s2.hidden).toBe(true);
    const chart = s2.elements.find((e: any) => e.type === 'chart');
    expect(chart.chart).toMatchObject({ type: 'column', title: 'Sales', categories: ['Q1', 'Q2'], dataLabels: true });
    expect(chart.chart.series).toEqual([{ name: '2026', values: [10, 20] }, { name: '2025', values: [5, 7] }]);
    const table = s2.elements.find((e: any) => e.type === 'table');
    expect(table.rows).toEqual([['Name', 'Score'], ['Ali', '10']]);
    const pie = s3.elements.find((e: any) => e.type === 'chart');
    expect(pie.chart).toMatchObject({ type: 'pie', title: 'Share', categories: ['A', 'B'], dataLabels: false });
    expect(back.content.masters[0].elements.some((e: any) => e.shape === 'star' && String(e.text || '').includes('Master badge'))).toBe(true);
  });

  it('reports flip transitions and element animations explicitly instead of dropping them silently', async () => {
    const report = await conversion.diagnose('SHOW', {
      type: 'SHOW', title: 'Deck',
      slides: [{ id: 's1', layout: 'blank', background: '#ffffff', transition: 'flip', elements: [{ id: 'e1', type: 'text', x: 10, y: 10, width: 50, height: 10, text: 'Hi', animation: { type: 'bounce', duration: 500, delay: 0 } }] }],
    }, 'pptx');
    expect(report.diagnostics.some(d => d.code === 'SHOW_TRANSITION_FLIP' && d.severity === 'warning')).toBe(true);
    expect(report.diagnostics.some(d => d.code === 'SHOW_ANIMATIONS' && d.severity === 'loss')).toBe(true);
  });
});
