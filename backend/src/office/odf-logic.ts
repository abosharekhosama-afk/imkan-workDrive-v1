import JSZip from 'jszip';

/**
 * ODF (OpenDocument) import/export basics for IMKAN Office.
 * Real zip+xml packages: mimetype (stored, first), content.xml, styles.xml,
 * meta.xml, META-INF/manifest.xml, Pictures/* for embedded data-URI images.
 * Scope (honest): paragraphs/headings/lists/tables/images/hyperlinks and
 * run formatting basics for Writer; sheets/values/formulas/merges/column
 * widths for Sheet; slides/text frames/shapes/images/tables/notes for Show.
 * Charts, diagrams, media, animations, track changes and automation rules
 * stay in the native document and are reported by diagnose().
 */

export type OdfKind = 'odt' | 'ods' | 'odp';
export const ODF_MIME: Record<OdfKind, string> = {
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
};

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
const attr = (attrs: string, name: string) => {
  const m = new RegExp(`${name.replace(/[:]/g, '\\:')}="([^"]*)"`).exec(attrs || '');
  return m ? decode(m[1]) : undefined;
};
const colName = (n: number) => { let s = ''; for (let x = n + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };
const colIndex = (s: string) => { let n = 0; for (const c of s.toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
const isRtlText = (s: string) => /[\u0590-\u08FF]/.test(s);

const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:smil="urn:oasis:names:tc:opendocument:xmlns:smil-compatible:1.0" xmlns:chart="urn:oasis:names:tc:opendocument:xmlns:chart:1.0" xmlns:anim="urn:oasis:names:tc:opendocument:xmlns:animation:1.0" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"';

async function packOdf(kind: OdfKind, contentXml: string, stylesXml: string, title: string, pictures: Record<string, Buffer>, extraFiles: Record<string, string> = {}): Promise<Buffer> {
  const zip = new JSZip();
  // ODF requires the mimetype entry first and uncompressed.
  zip.file('mimetype', ODF_MIME[kind], { compression: 'STORE' });
  const manifestEntries = [
    `<manifest:file-entry manifest:full-path="/" manifest:media-type="${ODF_MIME[kind]}"/>`,
    '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>',
    '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>',
    '<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>',
    ...Object.keys(pictures).map((p) => `<manifest:file-entry manifest:full-path="${esc(p)}" manifest:media-type="image/${p.split('.').pop() === 'jpg' ? 'jpeg' : p.split('.').pop()}"/>`),
    ...Object.keys(extraFiles).map((p) => `<manifest:file-entry manifest:full-path="${esc(p)}" manifest:media-type="text/xml"/>`),
  ].join('');
  zip.file('META-INF/manifest.xml', `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">${manifestEntries}</manifest:manifest>`);
  zip.file('meta.xml', `<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${NS} office:version="1.2"><office:meta><dc:title>${esc(title)}</dc:title><meta:generator xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0">IMKAN Office</meta:generator></office:meta></office:document-meta>`);
  zip.file('styles.xml', stylesXml);
  zip.file('content.xml', contentXml);
  for (const [path, bytes] of Object.entries(pictures)) zip.file(path, bytes);
  for (const [path, text] of Object.entries(extraFiles)) zip.file(path, text);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function baseStylesXml(extra = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS} office:version="1.2"><office:styles>${extra}</office:styles></office:document-styles>`;
}

/** Extract balanced top-level elements with the given tag from an XML fragment. */
export function balancedElements(xml: string, tag: string): Array<{ attrs: string; inner: string }> {
  const out: Array<{ attrs: string; inner: string }> = [];
  const open = new RegExp(`<${tag}(\\s[^>]*?)?(/?)>`, 'g');
  let m: RegExpExecArray | null;
  while ((m = open.exec(xml))) {
    if (m[2] === '/') { out.push({ attrs: m[1] || '', inner: '' }); continue; }
    let depth = 1;
    const innerStart = open.lastIndex;
    const scan = new RegExp(`<${tag}(\\s[^>]*?)?(/?)>|</${tag}>`, 'g');
    scan.lastIndex = innerStart;
    let s: RegExpExecArray | null;
    let end = -1;
    while ((s = scan.exec(xml))) {
      if (s[0].startsWith('</')) { depth -= 1; if (depth === 0) { end = s.index; open.lastIndex = scan.lastIndex; break; } }
      else if (s[2] !== '/') depth += 1;
    }
    if (end < 0) break;
    out.push({ attrs: m[1] || '', inner: xml.slice(innerStart, end) });
  }
  return out;
}

/** Plain text of an ODF fragment: spans/links flattened, text:s/tab/line-break honoured. */
export function odfText(xml: string): string {
  return decode(
    xml
      .replace(/<text:s(?:\s[^>]*)?\/>/g, ' ')
      .replace(/<text:tab(?:\s[^>]*)?\/>/g, '\t')
      .replace(/<text:line-break(?:\s[^>]*)?\/>/g, '\n')
      .replace(/<[^>]+>/g, ''),
  );
}

type StyleMap = Map<string, { family?: string; parent?: string; dataStyle?: string; maps?: Array<{ condition: string; apply: string }>; props: Record<string, string> }>;
function parseStyles(...xmls: string[]): StyleMap {
  const map: StyleMap = new Map();
  for (const xml of xmls) {
    for (const st of balancedElements(xml, 'style:style')) {
      const name = attr(st.attrs, 'style:name');
      if (!name) continue;
      const props: Record<string, string> = {};
      for (const pm of st.inner.matchAll(/<style:(?:text|paragraph|table-cell|graphic|table-column|table|drawing-page)-properties\b([^>]*)\/>/g)) {
        for (const am of pm[1].matchAll(/([\w:-]+)="([^"]*)"/g)) props[am[1]] = decode(am[2]);
      }
      const maps = [...st.inner.matchAll(/<style:map\b([^>]*)\/>/g)].map((mm) => ({ condition: attr(mm[1], 'style:condition') || '', apply: attr(mm[1], 'style:apply-style-name') || '' })).filter((x) => x.condition && x.apply);
      map.set(name, { family: attr(st.attrs, 'style:family'), parent: attr(st.attrs, 'style:parent-style-name'), dataStyle: attr(st.attrs, 'style:data-style-name'), maps, props });
    }
  }
  return map;
}
function styleProps(styles: StyleMap, name?: string): Record<string, string> {
  if (!name) return {};
  const seen = new Set<string>();
  let props: Record<string, string> = {};
  let cur: string | undefined = name;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const st = styles.get(cur);
    if (!st) break;
    props = { ...st.props, ...props };
    cur = st.parent;
  }
  return props;
}

/* ------------------------------- Writer ODT ------------------------------- */

type Run = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; fontSize?: number; color?: string; href?: string; highlight?: string; fontFamily?: string };

export async function exportOdt(doc: any): Promise<Buffer> {
  const pictures: Record<string, Buffer> = {};
  let picSeq = 0;
  const autoStyles = new Map<string, string>();
  const runStyle = (run: Run): string | undefined => {
    const props: string[] = [];
    if (run.bold) props.push('fo:font-weight="bold"');
    if (run.italic) props.push('fo:font-style="italic"');
    if (run.underline) props.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
    if (run.strike) props.push('style:text-line-through-style="solid"');
    if (run.fontSize) props.push(`fo:font-size="${run.fontSize}pt"`);
    if (run.color && /^#[0-9a-f]{6}$/i.test(run.color)) props.push(`fo:color="${run.color}"`);
    if (run.highlight && /^#[0-9a-f]{6}$/i.test(run.highlight)) props.push(`fo:background-color="${run.highlight}"`);
    if (run.fontFamily) props.push(`style:font-name="${esc(run.fontFamily)}"`);
    if (!props.length) return undefined;
    const key = props.join(' ');
    if (!autoStyles.has(key)) autoStyles.set(key, `T${autoStyles.size + 1}`);
    return autoStyles.get(key);
  };
  const paraStyles = new Map<string, string>();
  const paraStyle = (block: any): string => {
    const align = block.align === 'center' ? 'center' : block.align === 'end' ? 'end' : block.align === 'justify' ? 'justify' : 'start';
    const rtl = block.direction === 'rtl' || (block.direction !== 'ltr' && isRtlText((block.runs || []).map((r: Run) => r.text).join('')));
    const key = `${block.type}|${align}|${rtl ? 'rtl' : 'ltr'}|${block.pageBreakBefore ? 'pb' : ''}`;
    if (!paraStyles.has(key)) paraStyles.set(key, `P${paraStyles.size + 1}`);
    return paraStyles.get(key)!;
  };
  const runsXml = (runs: Run[]) => (runs || []).map((run) => {
    const name = runStyle(run);
    const inner = esc(run.text).replace(/ {2,}/g, (s) => ' ' + '<text:s/>'.repeat(s.length - 1)).replace(/\t/g, '<text:tab/>').replace(/\n/g, '<text:line-break/>');
    const span = name ? `<text:span text:style-name="${name}">${inner}</text:span>` : inner;
    return run.href && /^https?:\/\//i.test(run.href) ? `<text:a xlink:href="${esc(run.href)}" xlink:type="simple">${span}</text:a>` : span;
  }).join('');
  const headingLevel: Record<string, number> = { title: 1, subtitle: 2, heading1: 1, heading2: 2, heading3: 3 };
  const blockXml = (block: any): string => {
    if (block.type === 'page-break') return '<text:p text:style-name="PageBreak"/>';
    if (block.type === 'image' && typeof block.image?.src === 'string' && block.image.src.startsWith('data:image/')) {
      const m = /^data:image\/(png|jpe?g|gif|webp);base64,(.+)$/.exec(block.image.src);
      if (m) {
        picSeq += 1;
        const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
        const path = `Pictures/image${picSeq}.${ext}`;
        pictures[path] = Buffer.from(m[2], 'base64');
        const wCm = Math.max(1, (Number(block.image.width) || 560) / 37.8);
        const hCm = block.image.height ? Math.max(1, Number(block.image.height) / 37.8) : wCm * 0.56;
        return `<text:p><draw:frame draw:name="${esc(block.image.alt || 'Image')}" text:anchor-type="paragraph" svg:width="${wCm.toFixed(2)}cm" svg:height="${hCm.toFixed(2)}cm"><draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame></text:p>`;
      }
    }
    if (block.type === 'table' && block.table?.rows) {
      const colCount = Math.max(1, ...block.table.rows.map((row: any[]) => row.reduce((n: number, c: any) => n + (Number(c.colSpan) || 1), 0)));
      const cols = Array.from({ length: colCount }, (_v, ci) => `<table:table-column table:style-name="TableCol${ci}"/>`).join('');
      for (let ci = 0; ci < colCount; ci++) if (!autoStyles.has(`col${ci}`)) autoStyles.set(`col${ci}`, `TableCol${ci}`);
      const rows = block.table.rows.map((row: any[]) => `<table:table-row>${row.map((cell: any) => cell.hidden ? '<table:covered-table-cell/>' : `<table:table-cell${cell.colSpan > 1 ? ` table:number-columns-spanned="${cell.colSpan}"` : ''}${cell.rowSpan > 1 ? ` table:number-rows-spanned="${cell.rowSpan}"` : ''}><text:p>${runsXml(cell.runs || [])}</text:p></table:table-cell>`).join('')}</table:table-row>`).join('');
      return `<table:table table:name="Table">${cols}${rows}</table:table>`;
    }
    if (block.type === 'form-field') {
      const f = block.formField || {};
      return `<text:p text:style-name="${paraStyle(block)}">${esc(f.label || 'Field')}: ${esc(f.value === true ? '☑' : f.value === false ? '☐' : String(f.value ?? ''))}</text:p>`;
    }
    const notes = (Array.isArray(doc?.footnotes) ? doc.footnotes : []).filter((f: any) => f.blockId === block.id)
      .map((f: any, i: number) => `<text:note text:id="ftn${esc(f.id || i)}" text:note-class="footnote"><text:note-citation>${esc(f.marker || String(i + 1))}</text:note-citation><text:note-body><text:p>${esc(f.text || '')}</text:p></text:note-body></text:note>`).join('');
    const level = headingLevel[block.type];
    if (level) return `<text:h text:outline-level="${level}" text:style-name="${paraStyle(block)}">${runsXml(block.runs)}${notes}</text:h>`;
    return `<text:p text:style-name="${paraStyle(block)}">${runsXml(block.runs)}${notes}</text:p>`;
  };
  const blocks: any[] = Array.isArray(doc?.blocks) ? doc.blocks : [];
  const bodyParts: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type === 'list-item') {
      // One ODF list per ordered/bullet run, nested by listLevel (0..8).
      const items: any[] = [];
      while (i < blocks.length && blocks[i].type === 'list-item' && Boolean(blocks[i].ordered) === Boolean(block.ordered)) { items.push(blocks[i]); i++; }
      i--;
      const renderItems = (list: any[], level: number): string => {
        let html = ''; let j = 0;
        while (j < list.length) {
          const item = list[j];
          const itemLevel = Math.min(8, Math.max(0, Number(item.listLevel) || 0));
          if (itemLevel < level) break;
          if (itemLevel > level) { const sub: any[] = []; while (j < list.length && Math.min(8, Math.max(0, Number(list[j].listLevel) || 0)) > level) { sub.push(list[j]); j++; } html += `<text:list-item><text:list>${renderItems(sub, level + 1)}</text:list></text:list-item>`; continue; }
          j++;
          const sub: any[] = [];
          while (j < list.length && Math.min(8, Math.max(0, Number(list[j].listLevel) || 0)) > level) { sub.push(list[j]); j++; }
          html += `<text:list-item><text:p text:style-name="${paraStyle(item)}">${runsXml(item.runs)}</text:p>${sub.length ? `<text:list>${renderItems(sub, level + 1)}</text:list>` : ''}</text:list-item>`;
        }
        return html;
      };
      bodyParts.push(`<text:list text:style-name="${block.ordered ? 'ListNumber' : 'ListBullet'}">${renderItems(items, 0)}</text:list>`);
    } else bodyParts.push(blockXml(block));
  }
  const paraStyleXml = [...paraStyles.entries()].map(([key, name]) => {
    const [type, align, dir, pb] = key.split('|');
    const size = type === 'title' ? 28 : type === 'subtitle' ? 16 : type === 'heading1' ? 20 : type === 'heading2' ? 16 : type === 'heading3' ? 14 : type === 'quote' ? 12 : 12;
    const bold = ['title', 'heading1', 'heading2', 'heading3'].includes(type);
    const italic = type === 'quote' || type === 'subtitle';
    const mono = type === 'code';
    return `<style:style style:name="${name}" style:family="paragraph"><style:paragraph-properties fo:text-align="${align}" style:writing-mode="${dir === 'rtl' ? 'rl-tb' : 'lr-tb'}"${pb ? ' fo:break-before="page"' : ''}/><style:text-properties fo:font-size="${size}pt"${bold ? ' fo:font-weight="bold"' : ''}${italic ? ' fo:font-style="italic"' : ''}${mono ? ' style:font-name="Courier New"' : ''}/></style:style>`;
  }).join('');
  const runStyleXml = [...autoStyles.entries()].filter(([props]) => !props.startsWith('col')).map(([props, name]) => `<style:style style:name="${name}" style:family="text"><style:text-properties ${props}/></style:style>`).join('') + [...autoStyles.entries()].filter(([props]) => props.startsWith('col')).map(([_props, name]) => `<style:style style:name="${name}" style:family="table-column"><style:table-column-properties style:column-width="5cm"/></style:style>`).join('');
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS} office:version="1.2"><office:automatic-styles>${paraStyleXml}${runStyleXml}<style:style style:name="PageBreak" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style><text:list-style style:name="ListBullet">${Array.from({ length: 9 }, (_v, l) => `<text:list-level-style-bullet text:level="${l + 1}" text:bullet-char="•"><style:list-level-properties text:min-label-width="0.6cm" fo:margin-left="${(l + 1) * 0.6}cm"/></text:list-level-style-bullet>`).join('')}</text:list-style><text:list-style style:name="ListNumber">${Array.from({ length: 9 }, (_v, l) => `<text:list-level-style-number text:level="${l + 1}" style:num-format="1"><style:list-level-properties text:min-label-width="0.6cm" fo:margin-left="${(l + 1) * 0.6}cm"/></text:list-level-style-number>`).join('')}</text:list-style></office:automatic-styles><office:body><office:text>${bodyParts.join('')}</office:text></office:body></office:document-content>`;
  const page = doc?.page || {};
  const headerFooter = (page.header || page.footer || page.firstHeader || page.firstFooter)
    ? `<style:master-page style:name="Standard" style:page-layout-name="PageLayout">${page.header ? `<style:header><text:p>${esc(page.header)}</text:p></style:header>` : ''}${page.footer ? `<style:footer><text:p>${esc(page.footer)}</text:p></style:footer>` : ''}${page.firstHeader ? `<style:header-first><text:p>${esc(page.firstHeader)}</text:p></style:header-first>` : ''}${page.firstFooter ? `<style:footer-first><text:p>${esc(page.firstFooter)}</text:p></style:footer-first>` : ''}</style:master-page><style:page-layout style:name="PageLayout"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" fo:margin-top="${(Number(page.marginTopMm) || 20) / 10}cm" fo:margin-bottom="${(Number(page.marginBottomMm) || 20) / 10}cm" fo:margin-left="${(Number(page.marginLeftMm) || 20) / 10}cm" fo:margin-right="${(Number(page.marginRightMm) || 20) / 10}cm"/></style:page-layout>`
    : '';
  const stylesXml = headerFooter
    ? `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS} office:version="1.2"><office:styles/><office:automatic-styles>${headerFooter.includes('page-layout') ? '' : ''}</office:automatic-styles><office:master-styles>${headerFooter}</office:master-styles></office:document-styles>`
    : baseStylesXml();
  return packOdf('odt', content, stylesXml, String(doc?.title || 'document'), pictures);
}

function parseOdfRuns(xml: string, styles: StyleMap): Run[] {
  const runs: Run[] = [];
  const token = /<text:a\b([^>]*)>([\s\S]*?)<\/text:a>|<text:span\b([^>]*)>([\s\S]*?)<\/text:span>|([^<]+)|<text:s(?:\s[^>]*)?\/>|<text:tab(?:\s[^>]*)?\/>|<text:line-break(?:\s[^>]*)?\/>/g;
  let m: RegExpExecArray | null;
  const push = (text: string, props: Record<string, string>, href?: string) => {
    if (!text) return;
    const size = parseFloat(props['fo:font-size'] || '');
    runs.push({
      text,
      bold: props['fo:font-weight'] === 'bold' || Number(props['fo:font-weight']) >= 600 || undefined,
      italic: props['fo:font-style'] === 'italic' || undefined,
      underline: props['style:text-underline-style'] && props['style:text-underline-style'] !== 'none' ? true : undefined,
      strike: props['style:text-line-through-style'] && props['style:text-line-through-style'] !== 'none' ? true : undefined,
      fontSize: Number.isFinite(size) ? Math.round(size) : undefined,
      color: /^#[0-9a-f]{6}$/i.test(props['fo:color'] || '') ? props['fo:color'] : undefined,
      highlight: /^#[0-9a-f]{6}$/i.test(props['fo:background-color'] || '') ? props['fo:background-color'] : undefined,
      fontFamily: props['style:font-name'] || undefined,
      href,
    });
  };
  while ((m = token.exec(xml))) {
    if (m[2] !== undefined) { // link
      const href = attr(m[1], 'xlink:href');
      for (const r of parseOdfRuns(m[2], styles)) runs.push({ ...r, href: href && /^https?:\/\//i.test(href) ? href : undefined });
    } else if (m[4] !== undefined) {
      const props = styleProps(styles, attr(m[3], 'text:style-name'));
      const inner = m[4];
      if (/<text:(span|a)\b/.test(inner)) for (const r of parseOdfRuns(inner, styles)) runs.push({ ...r, bold: r.bold ?? (props['fo:font-weight'] === 'bold' || undefined), italic: r.italic ?? (props['fo:font-style'] === 'italic' || undefined) });
      else push(odfText(inner), props);
    } else if (m[5] !== undefined) push(decode(m[5]), {});
    else if (m[0].startsWith('<text:s')) push(' ', {});
    else if (m[0].startsWith('<text:tab')) push('\t', {});
    else if (m[0].startsWith('<text:line')) push('\n', {});
  }
  return runs.length ? runs : [{ text: '' }];
}

export async function importOdt(buffer: Buffer, title: string): Promise<any> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.file('content.xml');
  if (!contentFile) throw new Error('Invalid ODT package: missing content.xml');
  const content = await contentFile.async('string');
  const stylesXml = zip.file('styles.xml') ? await zip.file('styles.xml')!.async('string') : '';
  const styles = parseStyles(content, stylesXml);
  const body = /<office:text\b[^>]*>([\s\S]*)<\/office:text>/.exec(content)?.[1] ?? content;
  const blocks: any[] = [];
  let seq = 0;
  const nextId = () => `p${++seq}`;
  const footnotes: any[] = [];
  const paraBlock = (attrs: string, rawInner: string, forcedType?: string, listLevel = 0, ordered = false) => {
    const blockId = nextId();
    const inner = rawInner.replace(/<text:note\b[^>]*text:note-class="footnote"[^>]*>([\s\S]*?)<\/text:note>/g, (_m, noteInner) => {
      const marker = odfText(/<text:note-citation[^>]*>([\s\S]*?)<\/text:note-citation>/.exec(noteInner)?.[1] || String(footnotes.length + 1));
      const text = odfText(/<text:note-body[^>]*>([\s\S]*?)<\/text:note-body>/.exec(noteInner)?.[1] || '');
      if (text.trim()) footnotes.push({ id: `fn${footnotes.length + 1}`, marker: marker.trim() || String(footnotes.length + 1), text: text.trim(), blockId });
      return '';
    });
    const props = styleProps(styles, attr(attrs, 'text:style-name'));
    const alignRaw = props['fo:text-align'];
    const runs = parseOdfRuns(inner, styles);
    const text = runs.map((r) => r.text).join('');
    const size = parseFloat(props['fo:font-size'] || '');
    let type = forcedType || 'paragraph';
    if (!forcedType && props['fo:font-weight'] === 'bold' && size >= 24) type = 'title';
    else if (!forcedType && props['fo:font-style'] === 'italic' && size >= 15) type = 'subtitle';
    return {
      id: blockId, type,
      align: alignRaw === 'center' ? 'center' : alignRaw === 'end' || alignRaw === 'right' ? 'end' : alignRaw === 'justify' ? 'justify' : 'start',
      direction: props['style:writing-mode']?.startsWith('rl') || isRtlText(text) ? 'rtl' : 'ltr',
      ordered: type === 'list-item' ? ordered : undefined,
      listLevel: type === 'list-item' ? listLevel : undefined,
      pageBreakBefore: props['fo:break-before'] === 'page' && blocks.length > 0 ? true : undefined,
      runs, lineSpacing: 1.5, spaceAfter: 8,
    };
  };
  // Walk top-level body children in order.
  const childRe = /<(text:h|text:p|text:list|table:table)\b([^>]*)(\/?)>/g;
  let m: RegExpExecArray | null;
  const consumed: Array<[number, number]> = [];
  while ((m = childRe.exec(body))) {
    if (consumed.some(([a, b]) => m!.index >= a && m!.index < b)) continue;
    const tag = m[1];
    if (m[3] === '/') { if (tag === 'text:p') blocks.push(paraBlock(m[2], '')); continue; }
    const [el] = balancedElements(body.slice(m.index), tag);
    if (!el) break;
    const innerStart = body.indexOf('>', m.index) + 1;
    consumed.push([m.index, innerStart + el.inner.length + tag.length + 3]);
    childRe.lastIndex = innerStart + el.inner.length;
    if (tag === 'text:h') {
      const level = Number(attr(m[2], 'text:outline-level') || 1);
      blocks.push(paraBlock(m[2], el.inner, level <= 1 ? 'heading1' : level === 2 ? 'heading2' : 'heading3'));
    } else if (tag === 'text:list') {
      const styleName = attr(m[2], 'text:style-name') || '';
      const listStyleXml = new RegExp(`<text:list-style[^>]*(?:text|style):name="${styleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>([\\s\\S]*?)</text:list-style>`).exec(content + stylesXml)?.[1] || '';
      const ordered = /<text:list-level-style-number[^>]*text:level="1"/.test(listStyleXml) || (!listStyleXml && /number|ordered/i.test(styleName));
      const walkList = (xml: string, level: number) => {
        for (const item of balancedElements(xml, 'text:list-item')) {
          const nested = balancedElements(item.inner, 'text:list');
          const own = item.inner.replace(/<text:list\b[\s\S]*<\/text:list>/, '');
          const p = balancedElements(own, 'text:p')[0] || balancedElements(own, 'text:h')[0];
          blocks.push(paraBlock(p?.attrs || '', p?.inner ?? own, 'list-item', level, ordered));
          for (const n of nested) walkList(n.inner, level + 1);
        }
      };
      walkList(el.inner, 0);
    } else if (tag === 'table:table') {
      const rows = balancedElements(el.inner, 'table:table-row').slice(0, 50).map((row, ri) =>
        balancedElements(row.inner, 'table:table-cell').slice(0, 20).map((cell, ci) => ({
          id: `c${ri}-${ci}`,
          runs: parseOdfRuns(balancedElements(cell.inner, 'text:p').map((p) => p.inner).join(' ') || odfText(cell.inner), styles),
          align: 'start',
          colSpan: Number(attr(cell.attrs, 'table:number-columns-spanned') || 1),
          rowSpan: Number(attr(cell.attrs, 'table:number-rows-spanned') || 1),
        })));
      blocks.push({ id: nextId(), type: 'table', align: 'start', direction: 'auto', runs: [{ text: '' }], table: { bordered: true, rows } });
    } else {
      // text:p — may carry an image frame
      const frame = balancedElements(el.inner, 'draw:frame')[0];
      const imgHref = frame ? /<draw:image\b([^>]*)\/>/.exec(frame.inner)?.[1] : undefined;
      const href = imgHref ? attr(imgHref, 'xlink:href') : undefined;
      if (href && zip.file(href.replace(/^\.\//, ''))) {
        const bytes = await zip.file(href.replace(/^\.\//, ''))!.async('nodebuffer');
        const ext = href.split('.').pop()?.toLowerCase();
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext || 'png'}`;
        const wCm = parseFloat(attr(frame!.attrs, 'svg:width') || '');
        blocks.push({ id: nextId(), type: 'image', align: 'center', direction: 'auto', runs: [{ text: '' }], image: { src: `data:${mime};base64,${bytes.toString('base64')}`, alt: attr(frame!.attrs, 'draw:name') || 'Image', width: Number.isFinite(wCm) ? Math.round(wCm * 37.8) : 560, wrap: 'inline', anchor: 'paragraph' } });
        const rest = odfText(el.inner.replace(/<draw:frame\b[\s\S]*?<\/draw:frame>/, ''));
        if (rest.trim()) blocks.push(paraBlock(m[2], esc(rest)));
      } else blocks.push(paraBlock(m[2], el.inner));
    }
  }
  const masterPage = balancedElements(stylesXml, 'style:master-page')[0];
  const hfText = (tag: string) => { const el = masterPage ? balancedElements(masterPage.inner, tag)[0] : undefined; const t = el ? odfText(el.inner).trim() : ''; return t || undefined; };
  return {
    schema: 5, type: 'WRITER', title, language: 'mixed', footnotes,
    page: { size: 'A4', widthMm: 210, heightMm: 297, marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait', showPageNumbers: true,
      header: hfText('style:header'), footer: hfText('style:footer'), firstHeader: hfText('style:header-first'), firstFooter: hfText('style:footer-first'),
      differentFirstPage: Boolean(hfText('style:header-first') || hfText('style:footer-first')) || undefined },
    blocks: blocks.length ? blocks.slice(0, 5000) : [{ id: 'p1', type: 'paragraph', align: 'start', direction: 'ltr', runs: [{ text: '' }] }],
    review: { trackChanges: false, comments: [], changes: [], snapshots: [] },
  };
}

/* ------------------------------- Sheet ODS ------------------------------- */

export function sheetFormulaToOdf(formula: string): string {
  const body = formula.replace(/^=/, '');
  const converted = body.replace(/(\$?)([A-Za-z]{1,4})(\$?)(\d+)(?::(\$?)([A-Za-z]{1,4})(\$?)(\d+))?/g, (whole, d1, c1, d2, r1, d3, c2, d4, r2, offset: number, full: string) => {
    // Skip function names (letters followed by '(') and sheet-qualified refs handled by caller basics.
    const after = full[offset + whole.length];
    if (after === '(') return whole;
    const ref = (c: string, r: string) => `.${c.toUpperCase()}${r}`;
    return r2 ? `[${ref(c1, r1)}:${ref(c2, r2)}]` : `[${ref(c1, r1)}]`;
  });
  return `of:=${converted}`;
}
export function odfFormulaToSheet(formula: string): string {
  let body = formula.replace(/^(of|oooc|msoxl):=/, '=');
  body = body.replace(/\[\.?\$?([A-Za-z]{1,4})\$?(\d+)(?::\.?\$?([A-Za-z]{1,4})\$?(\d+))?\]/g, (_m, c1, r1, c2, r2) =>
    r2 ? `${c1.toUpperCase()}${r1}:${c2.toUpperCase()}${r2}` : `${c1.toUpperCase()}${r1}`);
  body = body.replace(/\[([^\]]+)\]/g, '$1');
  return body.startsWith('=') ? body : `=${body}`;
}

function hashCode(s: string): number { let h = 0; for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0; return h; }
function refInRange(ref: string, range: string): boolean {
  const parse = (r: string) => { const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(r.trim()); return m ? { c: colIndex(m[1]), r: Number(m[2]) } : null; };
  const cell = parse(ref); const [a, b] = String(range).split(':'); const start = parse(a || ''); const end = parse(b || a || '');
  return !!cell && !!start && !!end && cell.c >= start.c && cell.c <= end.c && cell.r >= start.r && cell.r <= end.r;
}
function odfCondition(c: any): string | null {
  const op = c.operator; const v = c.value ?? c.formula?.[0];
  if (v === undefined || v === '') return null;
  if (op === 'between' && c.value2 !== undefined) return `cell-content-between(${v},${c.value2})`;
  const map: Record<string, string> = { '>': '>', '>=': '>=', '<': '<', '<=': '<=', '=': '=', '!=': '!=' };
  return map[op] ? `cell-content()${map[op]}${v}` : null;
}
export async function exportOds(doc: any): Promise<Buffer> {
  const sheets: any[] = Array.isArray(doc?.sheets) ? doc.sheets : [];
  const colStyles: string[] = [];
  const cellStyleDefs = new Map<string, string>();
  const validationsXml: string[] = [];
  const cellStyleName = (cell: any, sheet: any, ref: string): string | undefined => {
    const f = cell?.format || {};
    const cf = [...(sheet.conditionalFormats || []), ...(sheet.conditionalFormatting || [])]
      .filter((c: any) => c.range && refInRange(ref, c.range));
    if (!Object.keys(f).length && !cf.length) return undefined;
    const key = JSON.stringify([f, cf.map((c: any) => [c.operator, c.value, c.value2, c.format])]);
    if (cellStyleDefs.has(key)) return cellStyleDefs.get(key);
    const name = `ce${cellStyleDefs.size + 1}`;
    cellStyleDefs.set(key, name);
    const dataStyle = f.numberFormat === 'currency' || f.numberFormat === 'accounting' ? ' style:data-style-name="CurrencyFmt"'
      : f.numberFormat === 'percent' ? ' style:data-style-name="PercentFmt"'
      : f.numberFormat === 'date' ? ' style:data-style-name="DateFmt"' : '';
    const cellProps = [
      f.background && /^#[0-9a-f]{6}$/i.test(f.background) ? `fo:background-color="${f.background}"` : '',
      f.align ? `fo:text-align="${f.align === 'start' ? 'left' : f.align === 'end' ? 'right' : 'center'}"` : '',
      f.wrap ? 'fo:wrap-option="wrap"' : '',
    ].filter(Boolean).join(' ');
    const textProps = [
      f.bold ? 'fo:font-weight="bold"' : '', f.italic ? 'fo:font-style="italic"' : '',
      f.color && /^#[0-9a-f]{6}$/i.test(f.color) ? `fo:color="${f.color}"` : '',
      f.fontSize ? `fo:font-size="${Number(f.fontSize)}pt"` : '',
      f.fontFamily ? `style:font-name="${esc(f.fontFamily)}"` : '',
    ].filter(Boolean).join(' ');
    const maps = cf.map((c: any) => {
      const cond = odfCondition(c);
      if (!cond) return '';
      const target = `cf-${name}-${Math.abs(hashCode(JSON.stringify(c)))}`;
      if (!colStyles.some((x) => x.includes(`style:name="${target}"`))) colStyles.push(`<style:style style:name="${target}" style:family="table-cell">${c.format?.background ? `<style:table-cell-properties fo:background-color="${c.format.background}"/>` : ''}${c.format?.bold ? '<style:text-properties fo:font-weight="bold"/>' : ''}</style:style>`);
      return `<style:map style:condition="${esc(cond)}" style:apply-style-name="${target}"/>`;
    }).join('');
    colStyles.push(`<style:style style:name="${name}" style:family="table-cell"${dataStyle}>${cellProps ? `<style:table-cell-properties ${cellProps}/>` : ''}${textProps ? `<style:text-properties ${textProps}/>` : ''}${maps}</style:style>`);
    return name;
  };
  const tables = sheets.map((sheet) => {
    const cells = sheet.cells || {};
    let maxRow = 0; let maxCol = 0;
    for (const ref of Object.keys(cells)) {
      const mm = /^([A-Z]+)(\d+)$/i.exec(ref);
      if (!mm) continue;
      maxRow = Math.max(maxRow, Number(mm[2]) - 1);
      maxCol = Math.max(maxCol, colIndex(mm[1]));
    }
    const merges: any[] = Array.isArray(sheet.merges) ? sheet.merges : [];
    for (const merge of merges) {
      const b = /^([A-Z]+)(\d+)$/i.exec(merge.end || '');
      if (b) { maxRow = Math.max(maxRow, Number(b[2]) - 1); maxCol = Math.max(maxCol, colIndex(b[1])); }
    }
    const covered = new Set<string>();
    const spanOf = new Map<string, { cols: number; rows: number }>();
    for (const merge of merges) {
      const a = /^([A-Z]+)(\d+)$/i.exec(merge.start || ''); const b = /^([A-Z]+)(\d+)$/i.exec(merge.end || '');
      if (!a || !b) continue;
      const r1 = Number(a[2]) - 1; const c1 = colIndex(a[1]); const r2 = Number(b[2]) - 1; const c2 = colIndex(b[1]);
      spanOf.set(`${colName(c1)}${r1 + 1}`, { cols: c2 - c1 + 1, rows: r2 - r1 + 1 });
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(`${colName(c)}${r + 1}`);
    }
    const colXml = Array.from({ length: maxCol + 1 }, (_v, c) => {
      const w = sheet.columnWidths?.[colName(c)];
      if (!w) return '<table:table-column/>';
      const name = `col${colStyles.length + 1}`;
      colStyles.push(`<style:style style:name="${name}" style:family="table-column"><style:table-column-properties style:column-width="${(Number(w) / 37.8).toFixed(2)}cm"/></style:style>`);
      return `<table:table-column table:style-name="${name}"/>`;
    }).join('');
    const rowsXml: string[] = [];
    for (let r = 0; r <= maxRow; r++) {
      const rowCells: string[] = [];
      for (let c = 0; c <= maxCol; c++) {
        const ref = `${colName(c)}${r + 1}`;
        if (covered.has(ref)) { rowCells.push('<table:covered-table-cell/>'); continue; }
        const cell = cells[ref];
        const span = spanOf.get(ref);
        const spanAttrs = span ? ` table:number-columns-spanned="${span.cols}" table:number-rows-spanned="${span.rows}"` : '';
        const styleName = cell ? cellStyleName(cell, sheet, ref) : undefined;
        const styleAttr = styleName ? ` table:style-name="${styleName}"` : '';
        let validationAttr = '';
        if (cell?.validation?.type === 'list' && Array.isArray(cell.validation.values) && cell.validation.values.length) {
          const vName = `val${validationsXml.length + 1}`;
          const listCond = `cell-content-is-in-list(${cell.validation.values.map((v: string) => `&quot;${esc(v)}&quot;`).join(';')})`;
          validationsXml.push(`<table:content-validation table:name="${vName}" table:condition="${listCond}" table:allow-empty-cell="${cell.validation.allowBlank === false ? 'false' : 'true'}" table:display-list="unsorted"><table:error-message table:message-type="stop" table:display="true"><text:p>Invalid value</text:p></table:error-message></table:content-validation>`);
          validationAttr = ` table:content-validation-name="${vName}"`;
        }
        if (!cell || (cell.value === null || cell.value === undefined || cell.value === '') && !cell.formula) { rowCells.push(`<table:table-cell${spanAttrs}${styleAttr}${validationAttr}/>`); continue; }
        const formulaAttr = cell.formula ? ` table:formula="${esc(sheetFormulaToOdf(String(cell.formula)))}"` : '';
        if (typeof cell.value === 'number') rowCells.push(`<table:table-cell${spanAttrs}${styleAttr}${validationAttr}${formulaAttr} office:value-type="float" office:value="${cell.value}"><text:p>${cell.value}</text:p></table:table-cell>`);
        else if (typeof cell.value === 'boolean') rowCells.push(`<table:table-cell${spanAttrs}${styleAttr}${validationAttr}${formulaAttr} office:value-type="boolean" office:boolean-value="${cell.value}"><text:p>${cell.value ? 'TRUE' : 'FALSE'}</text:p></table:table-cell>`);
        else rowCells.push(`<table:table-cell${spanAttrs}${styleAttr}${validationAttr}${formulaAttr} office:value-type="string"><text:p>${esc(cell.value ?? '')}</text:p></table:table-cell>`);
      }
      rowsXml.push(`<table:table-row>${rowCells.join('')}</table:table-row>`);
    }
    const tableStyle = sheet.rightToLeft ? `ta-rtl-${colStyles.length}` : undefined;
    if (tableStyle) colStyles.push(`<style:style style:name="${tableStyle}" style:family="table"><style:table-properties style:writing-mode="rl-tb"/></style:style>`);
    return `<table:table table:name="${esc(sheet.name || 'Sheet')}"${tableStyle ? ` table:style-name="${tableStyle}"` : ''}>${colXml}${rowsXml.join('')}</table:table>`;
  }).join('');
  const named = (Array.isArray(doc?.namedRanges) ? doc.namedRanges : []).map((n: any) => {
    const ref = String(n.reference || '').replace(/\$/g, '');
    const [sheetPart, cellPart] = ref.includes('!') ? ref.split('!') : [sheets[0]?.name || 'Sheet', ref];
    const sheetName = sheetPart.replace(/^'|'$/g, '');
    const range = cellPart.includes(':') ? cellPart.split(':').map((c: string) => `$${sheetName}.$${c.replace(/^(\D+)(\d+)$/, '$1$$$2')}`).join(':') : `$${sheetName}.$${cellPart.replace(/^(\D+)(\d+)$/, '$1$$$2')}`;
    return `<table:named-range table:name="${esc(n.name)}" table:base-cell-address="$${esc(sheetName)}.$A$1" table:cell-range-address="${esc(range)}"/>`;
  }).join('');
  const numberStyles = `<number:currency-style style:name="CurrencyFmt" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"><number:currency-symbol>$</number:currency-symbol><number:number number:decimal-places="2" number:min-integer-digits="1" number:grouping="true"/></number:currency-style><number:percentage-style style:name="PercentFmt" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"><number:number number:decimal-places="1" number:min-integer-digits="1"/><number:text>%</number:text></number:percentage-style><number:date-style style:name="DateFmt" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"><number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/></number:date-style>`;
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS} office:version="1.2"><office:automatic-styles>${numberStyles}${colStyles.join('')}</office:automatic-styles><office:body><office:spreadsheet>${validationsXml.length ? `<table:content-validations>${validationsXml.join('')}</table:content-validations>` : ''}${tables}${named ? `<table:named-expressions>${named}</table:named-expressions>` : ''}</office:spreadsheet></office:body></office:document-content>`;
  const frozen = sheets.find((sh: any) => sh.frozenRows || sh.frozenColumns);
  const settings = frozen ? `<?xml version="1.0" encoding="UTF-8"?><office:document-settings ${NS} office:version="1.2"><office:settings><config:config-item-set config:name="ooo:view-settings"><config:config-item-map-indexed config:name="Views"><config:config-item-map-entry><config:config-item config:name="ViewId" config:type="string">view1</config:config-item><config:config-item-map-named config:name="Tables">${sheets.map((sh: any) => `<config:config-item-map-entry config:name="${esc(sh.name || 'Sheet')}"><config:config-item config:name="HorizontalSplitMode" config:type="short">${sh.frozenColumns ? 2 : 0}</config:config-item><config:config-item config:name="VerticalSplitMode" config:type="short">${sh.frozenRows ? 2 : 0}</config:config-item><config:config-item config:name="HorizontalSplitPosition" config:type="int">${Number(sh.frozenColumns) || 0}</config:config-item><config:config-item config:name="VerticalSplitPosition" config:type="int">${Number(sh.frozenRows) || 0}</config:config-item></config:config-item-map-entry>`).join('')}</config:config-item-map-named></config:config-item-map-entry></config:config-item-map-indexed></config:config-item-set></office:settings></office:document-settings>` : undefined;
  return packOdf('ods', content, baseStylesXml(), String(doc?.title || 'spreadsheet'), {}, settings ? { 'settings.xml': settings } : {});
}

function parseOdfCondition(cond: string): { operator: string; value: string; value2?: string } | null {
  const between = /cell-content-between\(([^,]+),([^)]+)\)/.exec(cond);
  if (between) return { operator: 'between', value: between[1].trim(), value2: between[2].trim() };
  const m = /cell-content\(\)\s*(>=|<=|!=|>|<|=)\s*(.+)$/.exec(cond.trim());
  return m ? { operator: m[1], value: m[2].trim() } : null;
}
export async function importOds(buffer: Buffer, title: string): Promise<any> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.file('content.xml');
  if (!contentFile) throw new Error('Invalid ODS package: missing content.xml');
  const content = await contentFile.async('string');
  const styles = parseStyles(content, zip.file('styles.xml') ? await zip.file('styles.xml')!.async('string') : '');
  const validationValues = new Map<string, string[]>();
  for (const vm of content.matchAll(/<table:content-validation\b([^>]*)>/g)) {
    const name = attr(vm[1], 'table:name'); const cond = attr(vm[1], 'table:condition') || '';
    const list = /cell-content-is-in-list\((.*)\)/.exec(cond)?.[1];
    if (name && list) validationValues.set(name, [...list.matchAll(/"([^"]*)"/g)].map((x) => x[1]));
  }
  const numberKind = new Map<string, string>();
  const stylesXmlText = zip.file('styles.xml') ? await zip.file('styles.xml')!.async('string') : '';
  for (const nm of (content + stylesXmlText).matchAll(/<number:(currency|percentage|date)-style\b([^>]*)>/g)) {
    const name = attr(nm[2], 'style:name'); if (name) numberKind.set(name, nm[1] === 'percentage' ? 'percent' : nm[1]);
  }
  const settingsXml = zip.file('settings.xml') ? await zip.file('settings.xml')!.async('string') : '';
  const freezeOf = (sheetName: string) => {
    const entry = new RegExp(`<config:config-item-map-entry config:name="${sheetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>([\\s\\S]*?)</config:config-item-map-entry>`).exec(settingsXml)?.[1] || '';
    const get = (k: string) => Number(new RegExp(`config:name="${k}"[^>]*>(\\d+)`).exec(entry)?.[1] || 0);
    return { frozenColumns: get('HorizontalSplitMode') === 2 ? get('HorizontalSplitPosition') : 0, frozenRows: get('VerticalSplitMode') === 2 ? get('VerticalSplitPosition') : 0 };
  };
  const tables = balancedElements(content, 'table:table').filter((t) => attr(t.attrs, 'table:name'));
  const sheets = tables.slice(0, 100).map((table, si) => {
    const cells: Record<string, any> = {};
    const conditionalFormats: any[] = [];
    const merges: Array<{ start: string; end: string }> = [];
    const columnWidths: Record<string, number> = {};
    balancedElements(table.inner, 'table:table-column').forEach((colEl, ci) => {
      const props = styleProps(styles, attr(colEl.attrs, 'table:style-name'));
      const w = parseFloat(props['style:column-width'] || '');
      if (Number.isFinite(w)) columnWidths[colName(ci)] = Math.round(w * 37.8);
    });
    let rowIdx = 0;
    for (const row of balancedElements(table.inner, 'table:table-row')) {
      const rowRepeat = Math.min(Number(attr(row.attrs, 'table:number-rows-repeated') || 1), 10000);
      const rowCells = balancedElements(row.inner, 'table:table-cell');
      const coveredCells = balancedElements(row.inner, 'table:covered-table-cell');
      const hasContent = rowCells.some((c) => odfText(c.inner).trim() || attr(c.attrs, 'table:formula'));
      if (hasContent || coveredCells.length) {
        let colIdx = 0;
        // Walk cells and covered cells in document order.
        const order = [...row.inner.matchAll(/<table:(covered-table-cell|table-cell)\b([^>]*?)(\/?)>/g)];
        const cellByStart = new Map<number, { attrs: string; inner: string }>();
        let searchFrom = 0;
        for (const c of rowCells) { const at = row.inner.indexOf('<table:table-cell', searchFrom); cellByStart.set(at, c); searchFrom = at + 10; }
        for (const token of order) {
          if (token[1] === 'covered-table-cell') { colIdx += Number(attr(token[2], 'table:number-columns-repeated') || 1); continue; }
          const cell = cellByStart.get(token.index);
          const repeat = Math.min(Number(attr(token[2], 'table:number-columns-repeated') || 1), 256);
          const ref = `${colName(colIdx)}${rowIdx + 1}`;
          const formulaRaw = attr(token[2], 'table:formula');
          const valueType = attr(token[2], 'office:value-type');
          const text = cell ? odfText(cell.inner) : '';
          let value: any = text;
          if (valueType === 'float' || valueType === 'currency' || valueType === 'percentage') value = Number(attr(token[2], 'office:value') ?? text);
          else if (valueType === 'boolean') value = attr(token[2], 'office:boolean-value') === 'true';
          else if (valueType === 'date') value = attr(token[2], 'office:date-value') || text;
          const cellStyle = styles.get(attr(token[2], 'table:style-name') || '');
          const props = styleProps(styles, attr(token[2], 'table:style-name'));
          const format: any = {};
          if (props['fo:font-weight'] === 'bold') format.bold = true;
          if (props['fo:font-style'] === 'italic') format.italic = true;
          if (/^#[0-9a-f]{6}$/i.test(props['fo:background-color'] || '')) format.background = props['fo:background-color'].toLowerCase();
          if (/^#[0-9a-f]{6}$/i.test(props['fo:color'] || '')) format.color = props['fo:color'].toLowerCase();
          if (props['fo:text-align']) format.align = props['fo:text-align'] === 'center' ? 'center' : props['fo:text-align'] === 'right' || props['fo:text-align'] === 'end' ? 'end' : 'start';
          const dataKind = cellStyle?.dataStyle ? numberKind.get(cellStyle.dataStyle) : undefined;
          if (dataKind) { format.numberFormat = dataKind; format.decimals = dataKind === 'percent' ? 1 : 2; }
          const validationName = attr(token[2], 'table:content-validation-name');
          const validation = validationName && validationValues.has(validationName)
            ? { type: 'list', values: validationValues.get(validationName) } : undefined;
          for (const map of cellStyle?.maps || []) {
            const cond = parseOdfCondition(map.condition);
            if (!cond) continue;
            const applied = styleProps(styles, map.apply);
            const key = `${ref}|${map.condition}`;
            if (!conditionalFormats.some((c) => c._key === key)) {
              conditionalFormats.push({ _key: key, id: `cf-${conditionalFormats.length + 1}`, range: ref, type: 'cellIs', operator: cond.operator, value: cond.value, value2: cond.value2,
                format: { background: /^#[0-9a-f]{6}$/i.test(applied['fo:background-color'] || '') ? applied['fo:background-color'].toLowerCase() : undefined, bold: applied['fo:font-weight'] === 'bold' || undefined } });
            }
          }
          if (text !== '' || formulaRaw || validation) {
            cells[ref] = {
              ...(formulaRaw ? { value: ['float','currency','percentage'].includes(valueType || '') && Number.isFinite(value) ? value : '', formula: odfFormulaToSheet(formulaRaw) } : { value }),
              ...(Object.keys(format).length ? { format } : {}),
              ...(validation ? { validation } : {}),
            };
          }
          const spanCols = Number(attr(token[2], 'table:number-columns-spanned') || 1);
          const spanRows = Number(attr(token[2], 'table:number-rows-spanned') || 1);
          if (spanCols > 1 || spanRows > 1) merges.push({ start: ref, end: `${colName(colIdx + spanCols - 1)}${rowIdx + spanRows}` });
          colIdx += repeat;
        }
      }
      rowIdx += hasContent ? 1 : rowRepeat;
      if (rowIdx > 100000) break;
    }
    // LibreOffice moves per-cell CF maps onto the column default style.
    balancedElements(table.inner, 'table:table-column').forEach((colEl, ci) => {
      const defStyle = styles.get(attr(colEl.attrs, 'table:default-cell-style-name') || '');
      for (const map of defStyle?.maps || []) {
        const cond = parseOdfCondition(map.condition);
        if (!cond || conditionalFormats.some((c) => c.operator === cond.operator && c.value === cond.value)) continue;
        const applied = styleProps(styles, map.apply);
        conditionalFormats.push({ id: `cf-col-${ci}`, range: `${colName(ci)}1:${colName(ci)}1000`, type: 'cellIs', operator: cond.operator, value: cond.value, value2: cond.value2,
          format: { background: /^#[0-9a-f]{6}$/i.test(applied['fo:background-color'] || '') ? applied['fo:background-color'].toLowerCase() : undefined, bold: applied['fo:font-weight'] === 'bold' || undefined } });
      }
    });
    const sheetName = attr(table.attrs, 'table:name') || `Sheet${si + 1}`;
    const tableProps = styleProps(styles, attr(table.attrs, 'table:style-name'));
    const cleanedCf = conditionalFormats.map(({ _key, ...rest }: any) => rest);
    // Merge adjacent single-cell CF rules with identical condition into ranges is left
    // as-is: each rule keeps its exact cell, which Sheet renders identically.
    return {
      id: `sheet-${si + 1}`, name: sheetName, cells,
      rightToLeft: tableProps['style:writing-mode']?.startsWith('rl') || undefined,
      ...freezeOf(sheetName), columnWidths, rowHeights: {}, merges,
      filters: null, sort: null, charts: [], validations: [], conditionalFormatting: cleanedCf, conditionalFormats: cleanedCf, tables: [],
    };
  });
  const namedRanges = [...content.matchAll(/<table:named-range\b([^>]*)\/>/g)].map((nm) => {
    const name = attr(nm[1], 'table:name') || '';
    const addr = attr(nm[1], 'table:cell-range-address') || '';
    const reference = addr.replace(/\$/g, '').replace(/\.([A-Z]+\d+)/g, '!$1').replace(/:([^!]+)!/g, ':$1');
    return { name, reference };
  }).filter((n) => n.name && n.reference);
  return {
    schema: 7, type: 'SHEET', title, activeSheet: sheets[0]?.id || 'sheet-1', namedRanges,
    sheets: sheets.length ? sheets : [{ id: 'sheet-1', name: 'Sheet1', cells: {}, merges: [], columnWidths: {}, rowHeights: {} }],
  };
}

/* ------------------------------- Show ODP ------------------------------- */

const SLIDE_CM = (aspect: string) => (aspect === '4:3' ? { w: 25.4, h: 19.05 } : { w: 25.4, h: 14.29 });

export async function exportOdp(doc: any): Promise<Buffer> {
  const { w: W, h: H } = SLIDE_CM(doc?.aspectRatio);
  const pictures: Record<string, Buffer> = {};
  let picSeq = 0;
  const autoStyles: string[] = [];
  let styleSeq = 0;
  const graphicStyle = (fill?: string, border?: string): string => {
    styleSeq += 1;
    const name = `gr${styleSeq}`;
    autoStyles.push(`<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:fill="${fill ? 'solid' : 'none'}"${fill ? ` draw:fill-color="${fill}"` : ''} svg:stroke-color="${border || '#94a3b8'}" draw:stroke="${border ? 'solid' : 'none'}"/></style:style>`);
    return name;
  };
  const textStyle = (el: any): string => {
    styleSeq += 1;
    const name = `tx${styleSeq}`;
    autoStyles.push(`<style:style style:name="${name}" style:family="paragraph"><style:paragraph-properties fo:text-align="${el.align === 'center' ? 'center' : el.align === 'end' ? 'end' : 'start'}"${el.direction === 'rtl' || isRtlText(el.text || '') ? ' style:writing-mode="rl-tb"' : ''}/><style:text-properties fo:font-size="${Number(el.fontSize) || 18}pt"${el.bold ? ' fo:font-weight="bold"' : ''}${el.italic ? ' fo:font-style="italic"' : ''}${el.color && /^#[0-9a-f]{6}$/i.test(el.color) ? ` fo:color="${el.color}"` : ''}${el.fontFamily ? ` style:font-name="${esc(el.fontFamily)}"` : ''}/></style:style>`);
    return name;
  };
  const elementXml = (el: any): string => {
    const x = ((Number(el.x) || 0) / 100 * W).toFixed(2);
    const y = ((Number(el.y) || 0) / 100 * H).toFixed(2);
    const w = Math.max(0.2, (Number(el.width) || 10) / 100 * W).toFixed(2);
    const h = Math.max(0.2, (Number(el.height) || 10) / 100 * H).toFixed(2);
    // ODF draw:transform rotate() is counter-clockwise radians; native
    // rotation is clockwise degrees.
    const rotateAttr = Number(el.rotation) ? ` draw:transform="rotate (${(-Number(el.rotation) * Math.PI / 180).toFixed(6)})"` : '';
    const frameAttrs = `draw:name="${esc(el.name || el.type || 'Object')}" svg:x="${x}cm" svg:y="${y}cm" svg:width="${w}cm" svg:height="${h}cm"${rotateAttr}`;
    if (el.type === 'image' && typeof el.src === 'string' && el.src.startsWith('data:image/')) {
      const m = /^data:image\/(png|jpe?g|gif|webp);base64,(.+)$/.exec(el.src);
      if (m) {
        picSeq += 1;
        const path = `Pictures/image${picSeq}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
        pictures[path] = Buffer.from(m[2], 'base64');
        return `<draw:frame ${frameAttrs}><draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
      }
    }
    if (el.type === 'table' && Array.isArray(el.rows)) {
      const colCount = Math.max(1, ...el.rows.map((row: any[]) => row.length));
      const cols = Array.from({ length: colCount }, () => '<table:table-column/>').join('');
      const rows = el.rows.map((row: any[]) => `<table:table-row>${row.map((c: any) => `<table:table-cell><text:p>${esc(c)}</text:p></table:table-cell>`).join('')}</table:table-row>`).join('');
      return `<draw:frame ${frameAttrs}><table:table>${cols}${rows}</table:table></draw:frame>`;
    }
    if (el.type === 'diagram' && el.diagram?.nodes) {
      const label = `${el.diagram.kind}: ${el.diagram.nodes.map((n: any) => n.text).join(' → ')}`;
      return `<draw:frame ${frameAttrs} draw:style-name="${graphicStyle('#e2e8f0')}"><draw:text-box><text:p text:style-name="${textStyle(el)}">${esc(label)}</text:p></draw:text-box></draw:frame>`;
    }
    if (el.type === 'chart' && el.chart) {
      // ODF charts are embedded objects; export the chart data as a real table
      // (visible in LibreOffice) named so import can rebuild the chart element.
      const cats: string[] = el.chart.categories || [];
      const series: any[] = el.chart.series || [];
      const header = `<table:table-row><table:table-cell><text:p>${esc(el.chart.title || 'Chart')}</text:p></table:table-cell>${series.map((sr: any) => `<table:table-cell><text:p>${esc(sr.name || 'Series')}</text:p></table:table-cell>`).join('')}</table:table-row>`;
      const rows = cats.map((cat: string, ci: number) => `<table:table-row><table:table-cell><text:p>${esc(cat)}</text:p></table:table-cell>${series.map((sr: any) => `<table:table-cell office:value-type="float" office:value="${Number(sr.values?.[ci]) || 0}"><text:p>${Number(sr.values?.[ci]) || 0}</text:p></table:table-cell>`).join('')}</table:table-row>`).join('');
      return `<draw:frame draw:name="IMKAN Chart ${esc(el.chart.type || 'column')}: ${esc(el.chart.title || 'Chart')}" svg:x="${x}cm" svg:y="${y}cm" svg:width="${w}cm" svg:height="${h}cm"><table:table>${header}${rows}</table:table></draw:frame>`;
    }
    if (['video', 'audio'].includes(el.type)) {
      return `<draw:frame ${frameAttrs} draw:style-name="${graphicStyle('#111827')}"><draw:text-box><text:p text:style-name="${textStyle({ ...el, color: '#ffffff' })}">${esc(el.mediaName || el.type)}</text:p></draw:text-box></draw:frame>`;
    }
    // ooxml-* enhanced-geometry types are what LibreOffice round-trips to
    // PPTX preset geometry; plain draw:type="triangle" comes back as rect.
    const shapeKind = ({ circle: 'ooxml-ellipse', ellipse: 'ooxml-ellipse', triangle: 'ooxml-triangle', diamond: 'ooxml-diamond', roundRect: 'ooxml-roundRect', pentagon: 'ooxml-regularPentagon', hexagon: 'ooxml-hexagon', star: 'ooxml-star5', arrowRight: 'ooxml-rightArrow', parallelogram: 'ooxml-parallelogram', trapezoid: 'ooxml-trapezoid', cross: 'ooxml-plus' } as Record<string, string>)[String(el.shape || '')] || 'rectangle';
    const paragraphs = String(el.text || '').split('\n').map((line) => `<text:p text:style-name="${textStyle(el)}">${esc(line)}</text:p>`).join('');
    if (el.type === 'shape' || el.type === 'line') {
      return `<draw:custom-shape ${frameAttrs} draw:style-name="${graphicStyle(el.fill, el.border ? '#64748b' : undefined)}" draw:shape="${shapeKind}"><draw:enhanced-geometry svg:viewBox="0 0 100 100" draw:type="${shapeKind}"/>${paragraphs}</draw:custom-shape>`;
    }
    return `<draw:frame ${frameAttrs}><draw:text-box>${paragraphs}</draw:text-box></draw:frame>`;
  };
  const slides: any[] = Array.isArray(doc?.slides) ? doc.slides : [];
  // SMIL type+subtype pairs LibreOffice actually maps to PPTX transitions.
  // Without a subtype LO writes an empty <p:transition/> (fade/wipe lost);
  // zoom only survives as zoom/rotateIn, which LO exports as newsflash.
  const transitionSmil: Record<string, [string, string]> = {
    fade: ['fade', 'crossfade'], morph: ['fade', 'crossfade'], flip: ['fade', 'crossfade'],
    wipe: ['barWipe', 'leftToRight'], zoom: ['zoom', 'rotateIn'],
    push: ['pushWipe', 'fromRight'], slide: ['pushWipe', 'fromRight'],
    cover: ['slideWipe', 'fromRight'], uncover: ['slideWipe', 'fromRight'],
    split: ['barnDoorWipe', 'horizontal'],
  };
  const pages = slides.map((slide, i) => {
    const bg = typeof slide.background === 'string' && /^#[0-9a-f]{6}$/i.test(slide.background) ? slide.background : undefined;
    const transition = typeof slide.transition === 'string' ? slide.transition : slide.transition?.type;
    styleSeq += 1;
    const pageStyle = `dp${styleSeq}`;
    autoStyles.push(`<style:style style:name="${pageStyle}" style:family="drawing-page"><style:drawing-page-properties presentation:transition-speed="medium" presentation:background-visible="true" presentation:background-objects-visible="true"${bg ? ` draw:fill="solid" draw:fill-color="${bg}"` : ''} presentation:display-footer="${slide.footer ? 'true' : 'false'}" presentation:display-page-number="${slide.showSlideNumber ? 'true' : 'false'}"${slide.hidden ? ' presentation:visibility="hidden"' : ''}${transition && transition !== 'none' ? ` smil:type="${(transitionSmil[transition] || transitionSmil.fade)[0]}" smil:subtype="${(transitionSmil[transition] || transitionSmil.fade)[1]}"` : ''}/></style:style>`);
    const elements = (slide.elements || []).map(elementXml).join('');
    const footer = slide.footer ? `<draw:frame draw:name="IMKAN Footer" presentation:class="footer" svg:x="1cm" svg:y="${(H - 1).toFixed(2)}cm" svg:width="12cm" svg:height="0.7cm"><draw:text-box><text:p>${esc(slide.footer)}</text:p></draw:text-box></draw:frame>` : '';
    const pageNumber = slide.showSlideNumber ? `<draw:frame draw:name="Slide Number Placeholder" presentation:class="page-number" svg:x="${(W - 3).toFixed(2)}cm" svg:y="${(H - 1).toFixed(2)}cm" svg:width="2cm" svg:height="0.7cm"><draw:text-box><text:p><text:page-number/></text:p></draw:text-box></draw:frame>` : '';
    const notes = slide.notes ? `<presentation:notes><draw:frame svg:x="1cm" svg:y="1cm" svg:width="23cm" svg:height="10cm"><draw:text-box><text:p>${esc(slide.notes)}</text:p></draw:text-box></draw:frame></presentation:notes>` : '';
    return `<draw:page draw:name="Slide ${i + 1}" draw:style-name="${pageStyle}" draw:master-page-name="Default"${slide.hidden ? ' presentation:visibility="hidden"' : ''}>${elements}${footer}${pageNumber}${notes}</draw:page>`;
  }).join('');
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS} office:version="1.2"><office:automatic-styles>${autoStyles.join('')}</office:automatic-styles><office:body><office:presentation>${pages}</office:presentation></office:body></office:document-content>`;
  // Master page (elements + background) and theme accent as a named graphic
  // style, so both survive ODP export and can be read back on import.
  const master = (Array.isArray(doc?.masters) ? doc.masters : [])[0] || {};
  const masterElements = (Array.isArray(master.elements) ? master.elements : []).map(elementXml).join('');
  const accent = /^#[0-9a-f]{6}$/i.test(String(doc?.theme?.accent || '')) ? String(doc.theme.accent).toLowerCase() : undefined;
  const masterBg = /^#[0-9a-f]{6}$/i.test(String(master.background || '')) ? String(master.background).toLowerCase() : undefined;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS} office:version="1.2"><office:styles>${accent ? `<style:style style:name="IMKANThemeAccent" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="${accent}"/></style:style>` : ''}<style:style style:name="IMKANMasterPage" style:family="drawing-page"><style:drawing-page-properties${masterBg ? ` draw:fill="solid" draw:fill-color="${masterBg}"` : ''}/></style:style></office:styles><office:automatic-styles><style:page-layout style:name="IMKANPageLayout"><style:page-layout-properties fo:page-width="${W}cm" fo:page-height="${H}cm" style:print-orientation="landscape"/></style:page-layout>${autoStyles.join('')}</office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="IMKANPageLayout" draw:style-name="IMKANMasterPage">${masterElements}</style:master-page></office:master-styles></office:document-styles>`;
  return packOdf('odp', content, stylesXml, String(doc?.title || 'presentation'), pictures);
}

export async function importOdp(buffer: Buffer, title: string): Promise<any> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.file('content.xml');
  if (!contentFile) throw new Error('Invalid ODP package: missing content.xml');
  const content = await contentFile.async('string');
  const styles = parseStyles(content, zip.file('styles.xml') ? await zip.file('styles.xml')!.async('string') : '');
  const pages = balancedElements(content, 'draw:page');
  const toPct = (v: string | undefined, total: number, fallback: number) => {
    const n = parseFloat(v || '');
    return Number.isFinite(n) ? Math.max(0, Math.min(100, (n / total) * 100)) : fallback;
  };
  const slides = await Promise.all(pages.slice(0, 200).map(async (page, pi) => {
    const { w: W, h: H } = SLIDE_CM('16:9');
    const pageProps = styleProps(styles, attr(page.attrs, 'draw:style-name'));
    const smil = pageProps['smil:type'] || '';
    const transition = smil === 'barWipe' || smil === 'barnDoorWipe' ? 'wipe' : smil === 'pushWipe' || smil === 'slideWipe' ? 'slide' : smil === 'zoom' ? 'zoom' : smil ? 'fade' : 'none';
    const notesXml = balancedElements(page.inner, 'presentation:notes')[0]?.inner || '';
    const bodyXml = notesXml ? page.inner.replace(/<presentation:notes\b[\s\S]*?<\/presentation:notes>/, '') : page.inner;
    const elements: any[] = [];
    let footerText = '';
    let pageNumberShown = pageProps['presentation:display-page-number'] === 'true';
    let seq = 0;
    const frames = [
      ...balancedElements(bodyXml, 'draw:frame').map((f) => ({ ...f, kind: 'frame' as const })),
      ...balancedElements(bodyXml, 'draw:custom-shape').map((f) => ({ ...f, kind: 'shape' as const })),
    ];
    for (const frame of frames.slice(0, 200)) {
      seq += 1;
      const base = {
        id: `el-${pi + 1}-${seq}`,
        name: attr(frame.attrs, 'draw:name') || undefined,
        x: toPct(attr(frame.attrs, 'svg:x'), W, 10),
        y: toPct(attr(frame.attrs, 'svg:y'), H, 10),
        width: Math.max(2, toPct(attr(frame.attrs, 'svg:width'), W, 40)),
        height: Math.max(2, toPct(attr(frame.attrs, 'svg:height'), H, 15)),
        rotation: (() => { const m = /rotate\s*\(\s*(-?[\d.]+)/.exec(attr(frame.attrs, 'draw:transform') || ''); const deg = m ? -Number(m[1]) * 180 / Math.PI : 0; return ((deg % 360) + 360) % 360; })(),
      };
      const frameClass = attr(frame.attrs, 'presentation:class') || '';
      const frameNameEarly = attr(frame.attrs, 'draw:name') || '';
      if (frameClass === 'footer' || frameNameEarly === 'IMKAN Footer' || frameNameEarly === 'Footer Placeholder') { footerText = odfText(frame.inner).trim() || footerText; continue; }
      if (frameClass === 'page-number' || frameNameEarly === 'Slide Number Placeholder') { pageNumberShown = true; continue; }
      // LibreOffice appends a TablePreview*.svm image inside table/chart
      // frames; the table is the real content and must win over the preview.
      const hasTable = /<table:table[\s>]/.test(frame.inner);
      // LO writes both <draw:image .../> and <draw:image ...><text:p/></draw:image>.
      const imgHref = /<draw:image\b([^>]*?)(?:\/>|>)/.exec(frame.inner)?.[1];
      const href = imgHref ? attr(imgHref, 'xlink:href') : undefined;
      if (href && !hasTable && !/\.svm$/i.test(href) && !/<draw:object\b/.test(frame.inner) && zip.file(href.replace(/^\.\//, ''))) {
        const bytes = await zip.file(href.replace(/^\.\//, ''))!.async('nodebuffer');
        const ext = href.split('.').pop()?.toLowerCase();
        elements.push({ ...base, type: 'image', src: `data:${ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext || 'png'}`};base64,${bytes.toString('base64')}` });
        continue;
      }
      const frameName = frameNameEarly;
      const table = balancedElements(frame.inner, 'table:table')[0];
      if (table) {
        const rows = balancedElements(table.inner, 'table:table-row').map((row) =>
          balancedElements(row.inner, 'table:table-cell').map((cell) => odfText(cell.inner)));
        const chartMatch = /^IMKAN Chart (\w+):\s*(.*)$/.exec(frameName);
        if (chartMatch && rows.length > 1) {
          elements.push({ ...base, type: 'chart', chart: { type: chartMatch[1], title: chartMatch[2] || rows[0][0] || 'Chart',
            categories: rows.slice(1).map((r) => r[0]),
            series: rows[0].slice(1).map((name, si) => ({ name, values: rows.slice(1).map((r) => Number(r[si + 1]) || 0) })) } });
        } else elements.push({ ...base, type: 'table', rows, tableHeader: true });
        continue;
      }
      const objectHref = /<draw:object\b([^>]*)>/.exec(frame.inner)?.[1];
      const objectPath = objectHref ? attr(objectHref, 'xlink:href')?.replace(/^\.\//, '') : undefined;
      if (objectPath && zip.file(`${objectPath}/content.xml`)) {
        const objXml = await zip.file(`${objectPath}/content.xml`)!.async('string');
        if (/<chart:chart\b/.test(objXml)) {
          const chartClass = /chart:class="chart:(\w+)"/.exec(objXml)?.[1] || 'bar';
          const objTable = balancedElements(objXml, 'table:table')[0];
          const rows = objTable ? balancedElements(objTable.inner, 'table:table-row').map((row) =>
            balancedElements(row.inner, 'table:table-cell').map((cell) => odfText(cell.inner))) : [];
          elements.push({ ...base, type: 'chart', chart: { type: chartClass === 'bar' ? 'column' : chartClass, title: frameName || 'Chart',
            categories: rows.slice(1).map((r) => r[0]),
            series: (rows[0] || []).slice(1).map((name, si) => ({ name, values: rows.slice(1).map((r) => Number(r[si + 1]) || 0) })) } });
          continue;
        }
      }
      const paragraphs = balancedElements(frame.inner, 'text:p');
      const text = paragraphs.map((p) => odfText(p.inner)).join('\n');
      const pProps = paragraphs.length ? styleProps(styles, attr(paragraphs[0].attrs, 'text:style-name')) : {};
      const size = parseFloat(pProps['fo:font-size'] || '');
      const gProps = styleProps(styles, attr(frame.attrs, 'draw:style-name'));
      const shapeType = (attr(frame.attrs, 'draw:shape')
        || /<draw:enhanced-geometry[^>]*draw:type="([^"]+)"/.exec(frame.inner)?.[1] || '').replace(/^ooxml-/, '');
      elements.push({
        ...base,
        type: frame.kind === 'shape' ? 'shape' : 'text',
        shape: frame.kind === 'shape' ? (({ ellipse: 'circle', circle: 'circle', triangle: 'triangle', diamond: 'diamond', roundRect: 'roundRect', 'rounded-rectangle': 'roundRect', regularPentagon: 'pentagon', pentagon: 'pentagon', hexagon: 'hexagon', star5: 'star', star4: 'star', star6: 'star', rightArrow: 'arrowRight', parallelogram: 'parallelogram', trapezoid: 'trapezoid', plus: 'cross', cross: 'cross' } as Record<string, string>)[String(shapeType || '')] || 'rect') : undefined,
        text,
        fontSize: Number.isFinite(size) ? Math.round(size) : 20,
        bold: pProps['fo:font-weight'] === 'bold' || undefined,
        italic: pProps['fo:font-style'] === 'italic' || undefined,
        color: /^#[0-9a-f]{6}$/i.test(pProps['fo:color'] || '') ? pProps['fo:color'] : '#111827',
        fill: /^#[0-9a-f]{6}$/i.test(gProps['draw:fill-color'] || '') ? gProps['draw:fill-color'] : undefined,
        align: pProps['fo:text-align'] === 'center' ? 'center' : pProps['fo:text-align'] === 'end' ? 'end' : 'start',
        direction: pProps['style:writing-mode']?.startsWith('rl') || isRtlText(text) ? 'rtl' : 'ltr',
      });
    }
    return {
      id: `slide-${pi + 1}`, layout: 'blank',
      background: /^#[0-9a-f]{6}$/i.test(pageProps['draw:fill-color'] || '') ? pageProps['draw:fill-color'].toLowerCase() : '#ffffff',
      master: 'master-default',
      transition, transitionDuration: pageProps['presentation:transition-speed'] === 'fast' ? 400 : pageProps['presentation:transition-speed'] === 'slow' ? 1800 : 900,
      hidden: attr(page.attrs, 'presentation:visibility') === 'hidden' || pageProps['presentation:visibility'] === 'hidden' || undefined,
      footer: footerText || undefined,
      showSlideNumber: pageNumberShown || undefined,
      notes: notesXml ? odfText(notesXml) : undefined,
      elements: elements.length ? elements : [{ id: `el-${pi + 1}-1`, type: 'text', x: 10, y: 10, width: 80, height: 15, text: '', fontSize: 24, align: 'center', color: '#111827' }],
    };
  }));
  // Master page elements + theme accent written by exportOdp (styles.xml).
  const stylesXml = zip.file('styles.xml') ? await zip.file('styles.xml')!.async('string') : '';
  const masterPage = balancedElements(stylesXml, 'style:master-page')[0];
  const masterElements = masterPage ? [
    ...balancedElements(masterPage.inner, 'draw:frame'),
    ...balancedElements(masterPage.inner, 'draw:custom-shape'),
  ].map((f, mi) => {
    const text = odfText(f.inner).trim();
    const shapeType = (attr(f.attrs, 'draw:shape') || /<draw:enhanced-geometry[^>]*draw:type="([^"]+)"/.exec(f.inner)?.[1] || '').replace(/^ooxml-/, '');
    const gProps = styleProps(styles, attr(f.attrs, 'draw:style-name'));
    return {
      id: `master-el-${mi + 1}`, name: attr(f.attrs, 'draw:name') || undefined,
      type: shapeType && shapeType !== 'rectangle' ? 'shape' : 'text',
      shape: shapeType === 'ellipse' ? 'circle' : shapeType || undefined,
      x: toPct(attr(f.attrs, 'svg:x'), 25.4, 4), y: toPct(attr(f.attrs, 'svg:y'), 14.29, 92),
      width: Math.max(2, toPct(attr(f.attrs, 'svg:width'), 25.4, 40)), height: Math.max(2, toPct(attr(f.attrs, 'svg:height'), 14.29, 5)),
      text, fontSize: 12, color: '#64748b',
      fill: /^#[0-9a-f]{6}$/i.test(gProps['draw:fill-color'] || '') ? gProps['draw:fill-color'] : undefined,
    };
  }).filter((e) => e.text || e.fill) : [];
  const accentProps = styleProps(styles, 'IMKANThemeAccent');
  const masterBgProps = styleProps(styles, 'IMKANMasterPage');
  return {
    schema: 6, type: 'SHOW', title, comments: [], aspectRatio: '16:9',
    activeSlide: slides[0]?.id || 'slide-1',
    theme: { fontFamily: 'Arial', accent: /^#[0-9a-f]{6}$/i.test(accentProps['draw:fill-color'] || '') ? accentProps['draw:fill-color'].toLowerCase() : '#2563eb', secondary: '#64748b', background: '#ffffff', headingFont: 'Arial' },
    masters: [{ id: 'master-default', name: masterPage ? (attr(masterPage.attrs, 'style:name') || 'Default') : 'Default', background: /^#[0-9a-f]{6}$/i.test(masterBgProps['draw:fill-color'] || '') ? masterBgProps['draw:fill-color'].toLowerCase() : '#ffffff', elements: masterElements }],
    sections: [],
    slides: slides.length ? slides : [{ id: 'slide-1', layout: 'blank', background: '#ffffff', elements: [] }],
  };
}
