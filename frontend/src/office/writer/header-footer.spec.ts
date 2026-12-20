import test from 'node:test';
import assert from 'node:assert/strict';
import { renderHeaderFooterText, sectionHeaderFooter } from './print-layout.ts';
import { applyDocumentPageSetup, applySectionPageSetup, type PageSetupForm } from './page-layout-ops.ts';
import { normalizeWriterDocument, type WriterDocument } from './model.ts';

function doc(): WriterDocument {
  return {
    schema: 7, type: 'WRITER', title: 'Report', language: 'en',
    page: { size: 'A4', marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait', header: 'Doc header', footer: 'Doc footer', firstHeader: 'First header', oddHeader: 'Odd header', evenHeader: 'Even header', differentFirstPage: true, differentOddEven: true },
    blocks: [{ id: 'b1', type: 'paragraph', align: 'start', runs: [{ text: 'x' }] }],
    sections: [{ id: 's1', columns: 1, columnGapMm: 8 }],
    citations: [], citationSources: [], citationStyle: 'numeric', captions: [], crossReferences: [], indexEntries: [],
    review: { comments: [], changes: [], snapshots: [], trackChanges: false },
    bookmarks: [], footnotes: [], endnotes: [],
  } as WriterDocument;
}
const form = (patch: Partial<PageSetupForm> = {}): PageSetupForm => ({
  size: 'A4', orientation: 'portrait', marginTop: 20, marginRight: 20, marginBottom: 20, marginLeft: 20,
  widthMm: 210, heightMm: 297, header: 'H', footer: 'F', firstHeader: 'FH', firstFooter: 'FF',
  oddHeader: 'OH', oddFooter: 'OF', evenHeader: 'EH', evenFooter: 'EF', showPageNumbers: true,
  pageNumberFormat: 'decimal', pageNumberStart: 1, differentFirstPage: true, differentOddEven: true,
  columns: 1, columnGapMm: 8, breakType: 'next-page', ...patch,
});

test('first-page and odd/even headers fall back to document fields', () => {
  const d = doc();
  assert.equal(sectionHeaderFooter(d, d.sections[0], 1, 1).header, 'First header');
  assert.equal(sectionHeaderFooter(d, d.sections[0], 2, 3).header, 'Odd header');
  assert.equal(sectionHeaderFooter(d, d.sections[0], 3, 4).header, 'Even header');
});

test('section header wins over document, empty section header stays blank', () => {
  const d = doc();
  d.page.differentFirstPage = false; d.page.differentOddEven = false;
  d.sections[0].header = 'Section header';
  assert.equal(sectionHeaderFooter(d, d.sections[0], 1, 1).header, 'Section header');
  d.sections[0].header = '';
  assert.equal(sectionHeaderFooter(d, d.sections[0], 1, 1).header, '');
});

test('header/footer placeholders expand page, pages, title, date', () => {
  const out = renderHeaderFooterText('{title} — {page}/{pages} — {date}', { page: 2, pages: 5, title: 'Report', date: new Date(2026, 0, 2) });
  assert.match(out, /^Report — 2\/5 — /);
  assert.equal(renderHeaderFooterText('', { page: 1 }), '');
});

test('document page setup propagates headers to sections so edits are visible', () => {
  const d = doc();
  d.sections[0].header = 'Stale section header';
  const next = applyDocumentPageSetup(d, form());
  assert.equal(next.page.header, 'H');
  assert.equal(next.sections[0].header, 'H');
  assert.equal(next.sections[0].firstHeader, 'FH');
  assert.equal(sectionHeaderFooter(next, next.sections[0], 1, 1).header, 'FH');
});

test('section page setup keeps headers section-local', () => {
  const d = doc();
  const next = applySectionPageSetup(d, 'b1', form({ header: 'Section only' }));
  assert.equal(next.page.header, 'Doc header');
  assert.equal(next.sections[next.sections.length - 1].header, 'Section only');
});

test('normalize preserves first/odd/even header fields', () => {
  const d = normalizeWriterDocument(doc());
  assert.equal(d.page.firstHeader, 'First header');
  assert.equal(d.page.evenHeader, 'Even header');
});
