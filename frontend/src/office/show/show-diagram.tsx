'use client';

import type { ShowDiagram, ShowTheme } from './model';
import { layoutDiagram, sanitizeDiagram } from './diagram-logic';

/** Auto-layout diagram rendered as inline SVG (editor + presenter). */
export function ShowDiagramView({ diagram, theme, fontFamily }: { diagram: ShowDiagram | undefined; theme: Pick<ShowTheme, 'accent' | 'secondary'>; fontFamily?: string }) {
  const { boxes, links } = layoutDiagram(sanitizeDiagram(diagram), theme);
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full" role="img" aria-label="Diagram">
      {links.map((l, i) => (
        <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#64748b" strokeWidth={0.45} vectorEffect="non-scaling-stroke" />
      ))}
      {boxes.map((b) => (
        <g key={b.nodeId}>
          {b.shape === 'circle' ? (
            <ellipse cx={b.x + b.width / 2} cy={b.y + b.height / 2} rx={b.width / 2} ry={b.height / 2} fill={b.fill} />
          ) : b.shape === 'trapezoid' ? (
            <polygon points={`${b.x + b.width * 0.12},${b.y} ${b.x + b.width * 0.88},${b.y} ${b.x + b.width},${b.y + b.height} ${b.x},${b.y + b.height}`} fill={b.fill} />
          ) : (
            <rect x={b.x} y={b.y} width={b.width} height={b.height} rx={2.5} fill={b.fill} />
          )}
          <text
            x={b.x + b.width / 2}
            y={b.y + b.height / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={b.color}
            fontFamily={fontFamily || 'Arial'}
            fontSize={Math.max(2.6, Math.min(4.6, b.height * 0.24))}
            style={{ pointerEvents: 'none' }}
          >
            {b.text.length > 22 ? `${b.text.slice(0, 21)}…` : b.text}
          </text>
        </g>
      ))}
    </svg>
  );
}
