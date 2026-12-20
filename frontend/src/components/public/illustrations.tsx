/**
 * Original warm monochrome geometric artwork (black/white/beige/lime, gold touch) for the public pages.
 * Reference style: oversized folder/document geometry, diagonal panels,
 * abstract flowing silk lines — inline SVG, one accent only.
 * Not screenshots, not stock, not copied from any reference site.
 */

export type IllustrationKind =
  | "hero" | "files" | "office" | "workflows" | "admin" | "teams"
  | "operations" | "external" | "developers" | "services" | "security"
  | "collect" | "integrations";

const BLUE = "#161616"; /* ink: blue is focus-only, never artwork fill */
const INK = "#111214";
const CHAR = "#2A2A28";
const GOLD = "#D9A441";
const LIME = "#D8EBC0";
const BEIGE = "#DCCDB4";
const GREY = "#8A8780";
const PALE = "#EFE9DA";
const WHITE = "#FFFFFF";

/** Abstract flowing silk lines (dark-hero backdrop). */
export function SilkLines({ stroke = WHITE, opacity = 0.5 }: { stroke?: string; opacity?: number }) {
  const paths = [
    "M-40 300 C 220 120, 420 430, 700 240 S 1120 60, 1280 210",
    "M-40 350 C 240 180, 440 480, 720 300 S 1140 120, 1280 270",
    "M-40 400 C 260 240, 460 530, 740 360 S 1160 180, 1280 330",
    "M-40 250 C 200 60, 400 380, 680 180 S 1100 10, 1280 150",
    "M-40 450 C 280 300, 480 580, 760 420 S 1180 240, 1280 390",
  ];
  return (
    <svg className="pub-silk" viewBox="0 0 1240 560" preserveAspectRatio="xMidYMid slice" aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity, pointerEvents: "none" }}>
      {paths.map((d, i) => (
        <path key={d} d={d} fill="none" stroke={i === 1 ? GOLD : stroke} strokeWidth={i === 1 ? 2.4 : 1.3} style={{ animationDelay: `${i * 0.18}s` }} />
      ))}
    </svg>
  );
}

/** Hairline editorial grid overlay. */
export function HairlineGrid({ dark = true }: { dark?: boolean }) {
  return (
    <svg aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} preserveAspectRatio="none" viewBox="0 0 1200 600">
      {[200, 400, 600, 800, 1000].map((x) => (
        <line key={x} x1={x} y1="0" x2={x} y2="600" stroke={dark ? WHITE : INK} strokeOpacity="0.07" />
      ))}
      {[150, 300, 450].map((y) => (
        <line key={y} x1="0" y1={y} x2="1200" y2={y} stroke={dark ? WHITE : INK} strokeOpacity="0.05" />
      ))}
    </svg>
  );
}

function Folder({ x, y, s, fill, line }: { x: number; y: number; s: number; fill: string; line?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 26 L0 150 L210 150 L210 44 L96 44 L78 26 Z" fill={fill} stroke={line ?? "none"} strokeWidth={line ? 3 : 0} />
      <path d="M0 62 L210 62" stroke={line ?? "rgba(0,0,0,.18)"} strokeWidth="3" />
    </g>
  );
}

function Doc({ x, y, s, fill, lines = GREY }: { x: number; y: number; s: number; fill: string; lines?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 L92 0 L128 36 L128 168 L0 168 Z" fill={fill} />
      <path d="M92 0 L92 36 L128 36" fill="rgba(0,0,0,.16)" />
      {[58, 82, 106, 130].map((yy, i) => (
        <rect key={yy} x="18" y={yy} width={i === 3 ? 52 : 92} height="7" fill={lines} opacity={0.75} />
      ))}
    </g>
  );
}

function Scene({ kind }: { kind: IllustrationKind }) {
  switch (kind) {
    case "hero":
    case "files":
      return (
        <>
          <Folder x={70} y={150} s={1.55} fill={CHAR} line={GREY} />
          <Folder x={300} y={96} s={1.9} fill={BLUE} />
          <Doc x={520} y={70} s={1.35} fill={WHITE} />
          <circle cx="660" cy="330" r="46" fill="none" stroke={WHITE} strokeWidth="3" />
          <path d="M640 330 l14 14 l28 -30" fill="none" stroke={BLUE} strokeWidth="7" strokeLinecap="square" />
        </>
      );
    case "office":
      return (
        <>
          <Doc x={90} y={80} s={1.7} fill={WHITE} />
          <rect x="360" y="110" width="300" height="220" fill={CHAR} stroke={GREY} strokeWidth="3" />
          {[0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => (
            <rect key={`${r}-${c}`} x={378 + c * 94} y={128 + r * 48} width="78" height="34" fill={r === 1 && c === 1 ? GOLD : "#3A3A36"} />
          )))}
          <path d="M120 420 L300 420 L240 330 Z" fill={BLUE} />
        </>
      );
    case "workflows":
    case "operations":
      return (
        <>
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <rect x={70 + i * 175} y={i % 2 ? 250 : 130} width="128" height="128" fill={i === 1 ? BLUE : CHAR} stroke={i === 1 ? "none" : GREY} strokeWidth="3" />
              <text x={92 + i * 175} y={(i % 2 ? 250 : 130) + 82} fontSize="52" fontWeight="800" fill={WHITE} fontFamily="Arial">0{i + 1}</text>
              {i < 3 && <path d={`M${198 + i * 175} ${i % 2 ? 300 : 200} L${245 + i * 175} ${i % 2 ? 220 : 280}`} stroke={GREY} strokeWidth="3" strokeDasharray="7 7" />}
            </g>
          ))}
        </>
      );
    case "admin":
    case "security":
      return (
        <>
          <path d="M400 60 L560 120 L560 280 C560 390 490 450 400 490 C310 450 240 390 240 280 L240 120 Z" fill={CHAR} stroke={GREY} strokeWidth="3" />
          <path d="M400 110 L510 152 L510 278 C510 358 460 404 400 436 C340 404 290 358 290 278 L290 152 Z" fill={BLUE} />
          <rect x="362" y="252" width="76" height="62" fill={WHITE} />
          <path d="M378 252 v-26 a22 22 0 0 1 44 0 v26" fill="none" stroke={WHITE} strokeWidth="11" />
          <circle cx="400" cy="278" r="9" fill={INK} />
          <Doc x={90} y={250} s={1.05} fill={PALE} />
          <Doc x={600} y={250} s={1.05} fill={PALE} />
        </>
      );
    case "teams":
      return (
        <>
          {([[150, 190, CHAR], [330, 130, BLUE], [510, 190, CHAR]] as [number, number, string][]).map(([cx, cy, fill], i) => (
            <g key={i}>
              <circle cx={cx} cy={cy} r="58" fill={fill} stroke={fill === BLUE ? "none" : GREY} strokeWidth="3" />
              <path d={`M${cx - 78} 430 C ${cx - 78} 330, ${cx + 78} 330, ${cx + 78} 430 Z`} fill={fill} stroke={fill === BLUE ? "none" : GREY} strokeWidth="3" />
            </g>
          ))}
          <Folder x={285} y={330} s={0.95} fill={WHITE} />
        </>
      );
    case "external":
    case "collect":
      return (
        <>
          <path d="M110 400 L690 400 L620 500 L180 500 Z" fill={CHAR} stroke={GREY} strokeWidth="3" />
          <Doc x={180} y={90} s={1.25} fill={WHITE} />
          <Doc x={350} y={50} s={1.45} fill={BLUE} lines={WHITE} />
          <Doc x={530} y={110} s={1.15} fill={PALE} />
          <path d="M400 300 v70 M372 344 l28 30 l28 -30" stroke={WHITE} strokeWidth="9" fill="none" strokeLinecap="square" />
        </>
      );
    case "developers":
      return (
        <>
          <rect x="110" y="90" width="580" height="340" fill={INK} stroke={GREY} strokeWidth="3" />
          <rect x="110" y="90" width="580" height="46" fill={CHAR} />
          {[150, 190, 230].map((cx, i) => <circle key={cx} cx={cx} cy="113" r="10" fill={i === 0 ? GOLD : GREY} />)}
          <text x="155" y="235" fontSize="54" fontWeight="800" fill={BLUE} fontFamily="monospace">{"{ }"}</text>
          {[275, 320, 365].map((y, i) => <rect key={y} x="155" y={y} width={[420, 320, 470][i]} height="14" fill={i === 1 ? GOLD : "#3A3A36"} />)}
          <circle cx="610" cy="235" r="34" fill="none" stroke={WHITE} strokeWidth="8" />
          <path d="M634 258 L686 310" stroke={WHITE} strokeWidth="14" strokeLinecap="square" />
        </>
      );
    case "services":
    case "integrations":
      return (
        <>
          <circle cx="400" cy="270" r="105" fill={BLUE} />
          <Folder x={312} y={196} s={0.85} fill={WHITE} />
          {([[150, 120], [650, 120], [150, 420], [650, 420]] as [number, number][]).map(([cx, cy], i) => (
            <g key={i}>
              <path d={`M400 270 L${cx} ${cy}`} stroke={GREY} strokeWidth="3" strokeDasharray="8 8" />
              <rect x={cx - 52} y={cy - 52} width="104" height="104" fill={CHAR} stroke={GREY} strokeWidth="3" />
              <circle cx={cx} cy={cy} r="17" fill={i === 0 ? GOLD : WHITE} />
            </g>
          ))}
        </>
      );
    default:
      return <Folder x={240} y={150} s={1.6} fill={BLUE} />;
  }
}

export function Illustration({ kind, label, dark = true }: { kind: IllustrationKind; label: string; dark?: boolean }) {
  return (
    <svg viewBox="0 0 800 540" preserveAspectRatio="xMidYMid slice" role="img" aria-label={label} style={{ width: "100%", height: "auto", display: "block" }}>
      <rect width="800" height="540" fill={dark ? "#161616" : "#F3EFE4"} />
      {[160, 320, 480, 640].map((x) => (
        <line key={x} x1={x} y1="0" x2={x} y2="540" stroke={dark ? WHITE : INK} strokeOpacity="0.08" />
      ))}
      <circle cx="742" cy="58" r="14" fill={GOLD} />
      <Scene kind={kind} />
    </svg>
  );
}
