import type { WriterDocument, WriterPageSettings, WriterSection } from './model';

export function pageDimensionsMm(page: WriterPageSettings) {
  const presets: Record<string, [number, number]> = {
    A4: [210, 297], LETTER: [216, 279], LEGAL: [216, 356],
  };
  const [baseW, baseH] = presets[page.size] ?? [page.widthMm || 210, page.heightMm || 297];
  const width = page.size === 'CUSTOM' ? (page.widthMm || baseW) : baseW;
  const height = page.size === 'CUSTOM' ? (page.heightMm || baseH) : baseH;
  return page.orientation === 'landscape' ? { widthMm: height, heightMm: width } : { widthMm: width, heightMm: height };
}

export function printPageCss(page: WriterPageSettings) {
  const { widthMm, heightMm } = pageDimensionsMm(page);
  return `@page{size:${widthMm}mm ${heightMm}mm;margin:0}`;
}

export function sectionHeaderFooter(doc: WriterDocument, section: WriterSection | undefined, pageOrdinal: number, pageNumber: number) {
  const first = Boolean((section?.differentFirstPage ?? doc.page.differentFirstPage) && pageOrdinal === 1);
  const odd = pageNumber % 2 === 1;
  const differentOddEven = section?.differentOddEven ?? doc.page.differentOddEven;
  // Section values win when set (including an intentional empty string);
  // otherwise fall back to the document-level header/footer fields.
  const pick = (...values: Array<string | undefined>) => values.find((v) => v !== undefined) ?? '';
  const header = first
    ? pick(section?.firstHeader, doc.page.firstHeader)
    : differentOddEven
      ? odd
        ? pick(section?.oddHeader, doc.page.oddHeader, section?.header, doc.page.header)
        : pick(section?.evenHeader, doc.page.evenHeader, section?.header, doc.page.header)
      : pick(section?.header, doc.page.header);
  const footer = first
    ? pick(section?.firstFooter, doc.page.firstFooter)
    : differentOddEven
      ? odd
        ? pick(section?.oddFooter, doc.page.oddFooter, section?.footer, doc.page.footer)
        : pick(section?.evenFooter, doc.page.evenFooter, section?.footer, doc.page.footer)
      : pick(section?.footer, doc.page.footer);
  return { header, footer, showPageNumber: doc.page.showPageNumbers !== false };
}

/** Expand header/footer field placeholders: {page} {pages} {title} {date}. */
export function renderHeaderFooterText(
  text: string,
  fields: { page: number | string; pages?: number | string; title?: string; date?: Date },
): string {
  if (!text) return '';
  const date = (fields.date ?? new Date()).toLocaleDateString();
  return text
    .replaceAll('{page}', String(fields.page))
    .replaceAll('{pages}', String(fields.pages ?? fields.page))
    .replaceAll('{title}', fields.title ?? '')
    .replaceAll('{date}', date);
}

export function printBlockStyle(options: { pageBreakBefore?: boolean; keepWithNext?: boolean }) {
  return {
    breakBefore: options.pageBreakBefore ? 'page' as const : 'auto' as const,
    pageBreakBefore: options.pageBreakBefore ? 'always' as const : 'auto' as const,
    breakAfter: options.keepWithNext ? 'avoid' as const : 'auto' as const,
    pageBreakAfter: options.keepWithNext ? 'avoid' as const : 'auto' as const,
  };
}
