import type { ShowDocument, ShowElement, ShowSlide } from './model.ts';
import { shapePolygonPoints } from './shapes.ts';
import { chartBars, sanitizeChart } from './chart-logic.ts';
import { layoutDiagram, sanitizeDiagram } from './diagram-logic.ts';

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function elementSvg(e: ShowElement, W: number, H: number, theme?: ShowDocument['theme']): string {
  const x = (e.x / 100) * W;
  const y = (e.y / 100) * H;
  const w = (e.width / 100) * W;
  const h = (e.height / 100) * H;
  const rotate = e.rotation ? ` transform="rotate(${e.rotation} ${x + w / 2} ${y + h / 2})"` : '';
  const fontSize = ((e.fontSize || 20) / 960) * W;
  const textSvg = (text: string, cx: number, cy: number, anchor: string, fill: string) =>
    text
      .split('\n')
      .map(
        (line, i) =>
          `<text x="${cx}" y="${cy + i * fontSize * 1.25}" text-anchor="${anchor}" font-family="${escapeXml(e.fontFamily || 'Arial')}" font-size="${fontSize}"${e.bold ? ' font-weight="700"' : ''}${e.italic ? ' font-style="italic"' : ''} fill="${escapeXml(fill)}">${escapeXml(line)}</text>`,
      )
      .join('');
  switch (e.type) {
    case 'shape': {
      const fill = escapeXml(e.fill || '#dbeafe');
      const points = shapePolygonPoints(e.shape);
      let shape: string;
      if (points) {
        const scaled = points
          .split(' ')
          .map((pt) => {
            const [px, py] = pt.split(',').map(Number);
            return `${x + (px / 100) * w},${y + (py / 100) * h}`;
          })
          .join(' ');
        shape = `<polygon points="${scaled}" fill="${fill}"/>`;
      } else if (e.shape === 'circle') {
        shape = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}"/>`;
      } else {
        shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${e.shape === 'roundRect' ? 14 : 0}" fill="${fill}"/>`;
      }
      const label = e.text ? textSvg(e.text, x + w / 2, y + h / 2 + fontSize / 3, 'middle', e.color || '#111827') : '';
      return `<g${rotate}>${shape}${label}</g>`;
    }
    case 'line':
      return `<line x1="${x}" y1="${y}" x2="${x + w}" y2="${y + Math.max(2, h)}" stroke="${escapeXml(e.color || '#64748b')}" stroke-width="3"${rotate}/>`;
    case 'image':
      return e.src
        ? `<image href="${escapeXml(e.src)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"${rotate}/>`
        : `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#f1f5f9" stroke="#cbd5e1"${rotate}/>`;
    case 'table': {
      const rows = e.rows || [];
      const cols = Math.max(1, ...rows.map((r) => r.length));
      const cellW = w / cols;
      const cellH = h / Math.max(1, rows.length);
      const cells = rows
        .map((row, ri) =>
          row
            .map(
              (cell, ci) =>
                `<rect x="${x + ci * cellW}" y="${y + ri * cellH}" width="${cellW}" height="${cellH}" fill="${e.tableHeader && ri === 0 ? '#f1f5f9' : '#ffffff'}" stroke="#cbd5e1"/><text x="${x + ci * cellW + 6}" y="${y + ri * cellH + cellH / 2 + 5}" font-family="Arial" font-size="${Math.min(16, cellH * 0.45)}" fill="#111827">${escapeXml(cell)}</text>`,
            )
            .join(''),
        )
        .join('');
      return `<g${rotate}>${cells}</g>`;
    }
    case 'chart': {
      const chart = sanitizeChart(e.chart);
      const bars = chartBars(chart)
        .map(
          (b) =>
            `<rect x="${x + (b.x / 100) * w}" y="${y + (b.y / 100) * h}" width="${(b.width / 100) * w}" height="${(b.height / 100) * h}" fill="${b.color}"/>`,
        )
        .join('');
      const title = chart.title
        ? `<text x="${x + w / 2}" y="${y + 22}" text-anchor="middle" font-family="Arial" font-size="20" font-weight="600" fill="#0f172a">${escapeXml(chart.title)}</text>`
        : '';
      const cats = chart.categories
        .map((c, i) => {
          const slot = (88 / Math.max(1, chart.categories.length) / 100) * w;
          return `<text x="${x + (8 / 100) * w + i * slot + slot / 2}" y="${y + h - 6}" text-anchor="middle" font-family="Arial" font-size="14" fill="#64748b">${escapeXml(c)}</text>`;
        })
        .join('');
      return `<g${rotate}><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff"/>${title}${bars}${cats}</g>`;
    }
    case 'diagram': {
      const { boxes, links } = layoutDiagram(sanitizeDiagram(e.diagram), theme || { accent: '#2563eb', secondary: '#64748b' });
      const lx = (v: number) => x + (v / 100) * w;
      const ly = (v: number) => y + (v / 100) * h;
      const linkSvg = links.map((l) => `<line x1="${lx(l.x1)}" y1="${ly(l.y1)}" x2="${lx(l.x2)}" y2="${ly(l.y2)}" stroke="#64748b" stroke-width="3"/>`).join('');
      const boxSvg = boxes.map((b) => {
        const bx = lx(b.x), by = ly(b.y), bw = (b.width / 100) * w, bh = (b.height / 100) * h;
        const shape = b.shape === 'circle'
          ? `<ellipse cx="${bx + bw / 2}" cy="${by + bh / 2}" rx="${bw / 2}" ry="${bh / 2}" fill="${escapeXml(b.fill)}"/>`
          : b.shape === 'trapezoid'
            ? `<polygon points="${bx + bw * 0.12},${by} ${bx + bw * 0.88},${by} ${bx + bw},${by + bh} ${bx},${by + bh}" fill="${escapeXml(b.fill)}"/>`
            : `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="14" fill="${escapeXml(b.fill)}"/>`;
        const fs = Math.max(11, Math.min(fontSize, bh * 0.32));
        const label = b.text ? `<text x="${bx + bw / 2}" y="${by + bh / 2 + fs / 3}" text-anchor="middle" font-family="${escapeXml(e.fontFamily || 'Arial')}" font-size="${fs}" fill="${escapeXml(b.color)}">${escapeXml(b.text)}</text>` : '';
        return `${shape}${label}`;
      }).join('');
      return `<g${rotate}>${linkSvg}${boxSvg}</g>`;
    }
    case 'video':
    case 'audio':
      const poster = e.type === 'video' && e.poster ? `<image href="${escapeXml(e.poster)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"/>` : '';
      return `<g${rotate}><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#0f172a"/>${poster}<text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" font-family="Arial" font-size="18" fill="#ffffff">${e.type === 'video' ? '▶ Video' : '♪ Audio'}${e.mediaName ? ` · ${escapeXml(e.mediaName)}` : ''}</text></g>`;
    default: {
      const anchor = e.align === 'center' ? 'middle' : e.align === 'end' ? 'end' : 'start';
      const tx = e.align === 'center' ? x + w / 2 : e.align === 'end' ? x + w : x;
      const bullet = e.bullet && e.bullet !== 'none' ? `${e.bullet === 'number' ? '1. ' : '• '}` : '';
      return `<g${rotate}>${textSvg(bullet + (e.text || ''), tx, y + fontSize, anchor, e.color || '#111827')}</g>`;
    }
  }
}

/** Standalone SVG for one slide (master layer + elements + footer). */
export function buildSlideSvg(doc: ShowDocument, slide: ShowSlide, slideNumber = 1): string {
  const W = doc.aspectRatio === '4:3' ? 1024 : 1280;
  const H = doc.aspectRatio === '4:3' ? 768 : 720;
  const master = doc.masters.find((m) => m.id === slide.master);
  const masterSvg = (master?.elements || []).map((e) => elementSvg(e, W, H, doc.theme)).join('');
  const body = slide.elements.map((e) => { const svg = elementSvg(e, W, H, doc.theme); return e.opacity !== undefined && e.opacity < 1 ? `<g opacity="${Math.max(0, Math.min(1, e.opacity))}">${svg}</g>` : svg; }).join('');
  const masterFooter = master?.showFooter && master.footerText && !slide.footer
    ? `<text x="${W * 0.04}" y="${H * 0.965}" font-family="Arial" font-size="15" fill="#64748b">${escapeXml(master.footerText)}</text>` : '';
  const masterLogo = master?.logoSrc
    ? `<image href="${escapeXml(master.logoSrc)}" x="${W * 0.9}" y="${H * 0.03}" width="${W * 0.07}" height="${H * 0.07}" preserveAspectRatio="xMidYMid meet"/>` : '';
  const footer = slide.footer
    ? `<text x="${W * 0.04}" y="${H * 0.965}" font-family="Arial" font-size="15" fill="#64748b">${escapeXml(slide.footer)}</text>`
    : '';
  const number = slide.showSlideNumber
    ? `<text x="${W * 0.96}" y="${H * 0.965}" text-anchor="end" font-family="Arial" font-size="15" fill="#64748b">${slideNumber}</text>`
    : '';
  const bgImage = slide.backgroundImage
    ? `<image href="${escapeXml(slide.backgroundImage)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${escapeXml(slide.background || '#ffffff')}"/>${bgImage}${masterSvg}${masterLogo}${body}${masterFooter}${footer}${number}</svg>`;
}

/** Printable HTML (one page per visible slide) for Save-as-PDF via the browser. */
export function buildPrintHtml(doc: ShowDocument, options: { notes?: boolean } = {}): string {
  const visible = doc.slides.map((slide, i) => ({ slide, i })).filter(({ slide }) => !slide.hidden);
  const pages = visible
    .map(({ slide, i }) => {
      const slidePage = `<section class="page">${buildSlideSvg(doc, slide, i + 1)}</section>`;
      if (!options.notes) return slidePage;
      const notes = (slide.notes || '').trim();
      const notesPage = `<section class="page notes"><h2>${escapeXml(doc.title || 'Presentation')} — ${i + 1}</h2><div class="notes-slide">${buildSlideSvg(doc, slide, i + 1)}</div><p>${notes ? escapeXml(notes).replace(/\n/g, '<br/>') : ''}</p></section>`;
      return slidePage + notesPage;
    })
    .join('');
  const landscape = doc.aspectRatio !== '4:3';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeXml(doc.title || 'Presentation')}</title><style>@page{size:${landscape ? 'landscape' : 'portrait'};margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif}.page{page-break-after:always;break-after:page;display:flex;align-items:center;justify-content:center;height:100vh;overflow:hidden}.page:last-child{page-break-after:auto;break-after:auto}.page>svg{width:100vw;height:100vh}.page.notes{flex-direction:column;align-items:flex-start;justify-content:flex-start;padding:24px;gap:16px}.page.notes h2{margin:0;font-size:18px}.notes-slide{width:70vw}.notes-slide svg{width:100%;height:auto;border:1px solid #cbd5e1}.page.notes p{white-space:pre-wrap;font-size:14px;line-height:1.5;margin:0}</style></head><body>${pages}</body></html>`;
}

/* ---------------- Store-only ZIP (images export, no dependency) ---------------- */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Build a valid ZIP (stored, no compression) from named byte entries. */
export function createZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint32(14, crc, true);
    local.setUint32(18, entry.data.length, true);
    local.setUint32(22, entry.data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, entry.data);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true);
    dir.setUint16(6, 20, true);
    dir.setUint16(8, 0x0800, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, entry.data.length, true);
    dir.setUint32(24, entry.data.length, true);
    dir.setUint16(28, name.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), name);
    offset += 30 + name.length + entry.data.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let pos = 0;
  for (const chunk of all) { out.set(chunk, pos); pos += chunk.length; }
  return out;
}
