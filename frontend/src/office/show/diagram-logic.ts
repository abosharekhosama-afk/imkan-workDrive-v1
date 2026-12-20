import type { ShowDiagram, ShowDiagramKind, ShowDiagramNode, ShowTheme } from './model.ts';
import { SHOW_DIAGRAM_KINDS } from './model.ts';

/**
 * SmartArt-like diagrams: one persisted element whose nodes auto-layout.
 * Layouts are computed in element-local percent coordinates (0..100) so the
 * same geometry drives the editor SVG, the slide SVG/PNG/PDF export and the
 * PPTX shape export (backend mirrors these formulas).
 */
export type DiagramBox = { nodeId: string; text: string; x: number; y: number; width: number; height: number; shape: 'roundRect' | 'circle' | 'trapezoid' | 'diamond'; fill: string; color: string };
export type DiagramLink = { x1: number; y1: number; x2: number; y2: number };

export const DIAGRAM_DEFAULT_NODES: Record<ShowDiagramKind, string[]> = {
  process: ['Step 1', 'Step 2', 'Step 3'],
  cycle: ['Plan', 'Do', 'Check', 'Act'],
  hierarchy: ['Root', 'Team A', 'Team B', 'Team C'],
  pyramid: ['Vision', 'Strategy', 'Tactics', 'Actions'],
  relationship: ['Core', 'People', 'Process', 'Tools'],
};

const uid = () => `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function defaultDiagram(kind: ShowDiagramKind): ShowDiagram {
  return {
    kind,
    nodes: DIAGRAM_DEFAULT_NODES[kind].map((text, i) => ({ id: uid() + i, text, level: kind === 'hierarchy' ? (i === 0 ? 0 : 1) : i })),
  };
}

export function sanitizeDiagram(value: unknown): ShowDiagram {
  const v = value && typeof value === 'object' ? (value as Record<string, any>) : {};
  const kind = (SHOW_DIAGRAM_KINDS as readonly string[]).includes(String(v.kind)) ? (v.kind as ShowDiagramKind) : 'process';
  const raw = Array.isArray(v.nodes) ? v.nodes.slice(0, 12) : [];
  const nodes: ShowDiagramNode[] = raw
    .filter((n: any) => n && typeof n === 'object')
    .map((n: any, i: number) => ({
      id: typeof n.id === 'string' && n.id ? n.id.slice(0, 100) : `node-${i + 1}`,
      text: typeof n.text === 'string' ? n.text.slice(0, 120) : '',
      level: Number.isFinite(Number(n.level)) ? Math.max(0, Math.min(4, Math.round(Number(n.level)))) : i,
    }));
  return { kind, nodes: nodes.length ? nodes : defaultDiagram(kind).nodes };
}

/** Theme-derived palette: accent → secondary → lightened steps (hex mix). */
export function diagramPalette(theme: Pick<ShowTheme, 'accent' | 'secondary'>, count: number): string[] {
  const mix = (a: string, b: string, t: number) => {
    const pa = /^#[0-9a-f]{6}$/i.test(a) ? a : '#2563eb';
    const pb = /^#[0-9a-f]{6}$/i.test(b) ? b : '#64748b';
    const ch = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
    return '#' + [0, 1, 2].map((i) => Math.round(ch(pa, i) + (ch(pb, i) - ch(pa, i)) * t).toString(16).padStart(2, '0')).join('');
  };
  return Array.from({ length: Math.max(1, count) }, (_, i) =>
    count <= 1 ? theme.accent : mix(theme.accent, theme.secondary, i / (count - 1)),
  );
}

const textOn = (fill: string) => {
  if (!/^#[0-9a-f]{6}$/i.test(fill)) return '#ffffff';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(fill.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) > 170 ? '#0f172a' : '#ffffff';
};

export function layoutDiagram(diagram: ShowDiagram, theme: Pick<ShowTheme, 'accent' | 'secondary'>): { boxes: DiagramBox[]; links: DiagramLink[] } {
  const d = sanitizeDiagram(diagram);
  const nodes = d.nodes;
  const n = nodes.length;
  const palette = diagramPalette(theme, n);
  const box = (i: number, x: number, y: number, width: number, height: number, shape: DiagramBox['shape'] = 'roundRect'): DiagramBox => ({
    nodeId: nodes[i].id, text: nodes[i].text, x, y, width, height, shape, fill: palette[i], color: textOn(palette[i]),
  });
  const boxes: DiagramBox[] = [];
  const links: DiagramLink[] = [];
  if (d.kind === 'process') {
    const gap = 4;
    const w = (100 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      boxes.push(box(i, i * (w + gap), 34, w, 32));
      if (i < n - 1) links.push({ x1: (i + 1) * w + i * gap, y1: 50, x2: (i + 1) * (w + gap), y2: 50 });
    }
  } else if (d.kind === 'cycle') {
    const cx = 50, cy = 50, rx = 34, ry = 34;
    const size = n <= 4 ? 30 : n <= 6 ? 25 : 20;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
      const px = cx + Math.cos(a) * rx, py = cy + Math.sin(a) * ry;
      boxes.push(box(i, px - size / 2, py - size / 2.6, size, size / 1.3, 'circle'));
      const a2 = -Math.PI / 2 + ((i + 1) / n) * Math.PI * 2;
      links.push({ x1: px, y1: py, x2: cx + Math.cos(a2) * rx, y2: cy + Math.sin(a2) * ry });
    }
  } else if (d.kind === 'hierarchy') {
    // Node 0 = root; the rest form one row of children (levels kept for editing).
    boxes.push(box(0, 38, 4, 24, 20));
    const kids = n - 1;
    if (kids > 0) {
      const gap = 3;
      const w = Math.min(26, (100 - gap * (kids - 1)) / kids);
      const total = w * kids + gap * (kids - 1);
      const startX = (100 - total) / 2;
      links.push({ x1: 50, y1: 24, x2: 50, y2: 38 });
      for (let i = 0; i < kids; i++) {
        const x = startX + i * (w + gap);
        boxes.push(box(i + 1, x, 58, w, 22));
        links.push({ x1: 50, y1: 38, x2: x + w / 2, y2: 38 });
        links.push({ x1: x + w / 2, y1: 38, x2: x + w / 2, y2: 58 });
      }
    }
  } else if (d.kind === 'pyramid') {
    const h = 92 / n;
    for (let i = 0; i < n; i++) {
      const w = 34 + (62 * i) / Math.max(1, n - 1 || 1);
      boxes.push(box(i, (100 - w) / 2, 4 + i * h, w, h - 2, 'trapezoid'));
    }
  } else {
    // relationship: centre node + satellites
    boxes.push(box(0, 38, 36, 24, 28, 'circle'));
    const sats = n - 1;
    for (let i = 0; i < sats; i++) {
      const a = -Math.PI / 2 + (i / Math.max(1, sats)) * Math.PI * 2;
      const px = 50 + Math.cos(a) * 36, py = 50 + Math.sin(a) * 36;
      boxes.push(box(i + 1, px - 12, py - 10, 24, 20));
      links.push({ x1: 50, y1: 50, x2: px, y2: py });
    }
  }
  return { boxes, links };
}

export function addDiagramNode(diagram: ShowDiagram, text = ''): ShowDiagram {
  const d = sanitizeDiagram(diagram);
  if (d.nodes.length >= 12) return d;
  return { ...d, nodes: [...d.nodes, { id: uid(), text: text || `Node ${d.nodes.length + 1}`, level: d.nodes.length }] };
}

export function removeDiagramNode(diagram: ShowDiagram, nodeId: string): ShowDiagram {
  const d = sanitizeDiagram(diagram);
  if (d.nodes.length <= 1) return d;
  return { ...d, nodes: d.nodes.filter((n) => n.id !== nodeId) };
}

export function updateDiagramNode(diagram: ShowDiagram, nodeId: string, text: string): ShowDiagram {
  const d = sanitizeDiagram(diagram);
  return { ...d, nodes: d.nodes.map((n) => (n.id === nodeId ? { ...n, text: text.slice(0, 120) } : n)) };
}

export function setDiagramKind(diagram: ShowDiagram, kind: ShowDiagramKind): ShowDiagram {
  const d = sanitizeDiagram(diagram);
  return { kind, nodes: d.nodes };
}
