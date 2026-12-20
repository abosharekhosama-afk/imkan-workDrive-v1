import JSZip from 'jszip';

// The generated Prisma client is not required for these pure-logic checks;
// mock it so the spec runs where `prisma generate` cannot download engines.
jest.mock('@prisma/client', () => new Proxy({}, {
  get: (_target, prop) => {
    if (prop === 'PrismaClient') return class { $extends() { return this; } };
    if (prop === 'Prisma') return {};
    // Any enum: identity map (WRITER -> 'WRITER', EDITOR -> 'EDITOR', ...)
    return new Proxy({}, { get: (_t, key) => String(key) });
  },
}));
import { OfficeConversionService } from './office-conversion.service';
import { OfficeService } from './office.service';

/**
 * Writer deepening (2026-12-20): form fields, custom dictionary, merge
 * placeholders and multi-column sections must survive the save allowlist,
 * and diagnose() must report DOCX flattening instead of losing it silently.
 */
describe('Writer deepening persistence + conversion', () => {
  const conversion = new OfficeConversionService();
  const content = {
    schema: 7, type: 'WRITER', title: 'Application', language: 'mixed',
    page: { size: 'A4', marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait' },
    blocks: [
      { id: 'b1', type: 'paragraph', align: 'start', runs: [{ text: 'Dear {{name}}' }] },
      { id: 'b2', type: 'form-field', align: 'start', runs: [{ text: 'Full name: Sara Haddad' }],
        formField: { id: 'f1', kind: 'text', label: 'Full name', value: 'Sara Haddad', required: true } },
      { id: 'b3', type: 'form-field', align: 'start', runs: [{ text: 'Agree: ☑' }],
        formField: { id: 'f2', kind: 'checkbox', label: 'Agree', value: true } },
      { id: 'b4', type: 'form-field', align: 'start', runs: [{ text: 'City: Nablus' }],
        formField: { id: 'f3', kind: 'dropdown', label: 'City', options: ['Gaza', 'Nablus'], value: 'Nablus' } },
    ],
    review: { comments: [], changes: [], snapshots: [], trackChanges: false },
    sections: [
      { id: 's1', columns: 2, columnGapMm: 6, breakType: 'continuous' },
      { id: 's2', columns: 3, columnGapMm: 6, breakType: 'continuous' },
    ],
    customDictionary: ['Zorblax', 'قاراطي'],
    footnotes: [{ id: 'fn1', marker: '1', text: 'A note', blockId: 'b1' }],
    endnotes: [], bookmarks: [], citations: [], citationSources: [], captions: [], crossReferences: [], indexEntries: [],
  };

  it('save allowlist preserves form fields and the custom dictionary', () => {
    const service = new OfficeService(undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any);
    const normalized: any = (service as any).normalizeOfficeContent(JSON.parse(JSON.stringify(content)));
    const fields = normalized.blocks.filter((b: any) => b.type === 'form-field');
    expect(fields).toHaveLength(3);
    expect(fields[0].formField).toMatchObject({ kind: 'text', label: 'Full name', value: 'Sara Haddad', required: true });
    expect(fields[1].formField.value).toBe(true);
    expect(fields[2].formField.options).toEqual(['Gaza', 'Nablus']);
    expect(normalized.customDictionary).toEqual(['Zorblax', 'قاراطي']);
    expect(normalized.sections.map((s: any) => s.columns)).toEqual([2, 3]);
  });

  it('diagnose reports form-field flattening, merge placeholders and column limits', async () => {
    const report: any = await conversion.diagnose('WRITER', content, 'docx');
    const codes = report.diagnostics.map((d: any) => d.code);
    expect(codes).toContain('WRITER_FORM_FIELDS');
    expect(codes).toContain('WRITER_MERGE_FIELDS');
    expect(codes).toContain('WRITER_SECTION_COLUMNS');
    expect(codes).toContain('WRITER_CUSTOM_DICTIONARY');
  });

  it('DOCX export carries form label/value text and footnote part', async () => {
    const exported = await conversion.export('WRITER', content, 'docx');
    const zip = await JSZip.loadAsync(exported.buffer);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('Full name: Sara Haddad');
    expect(xml).toContain('City: Nablus');
    expect(zip.file('word/footnotes.xml')).toBeTruthy();
  });
});
