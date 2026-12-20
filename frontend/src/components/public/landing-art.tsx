/**
 * Original warm-grey SVG artwork for the proVantage-reference landing only.
 * Monochrome desaturated scenes — no screenshots, no stock, no accent
 * colour. Tone classes (.pv-a-*) are defined in landing.tsx so the same
 * scenes invert coherently in dark mode.
 */

function FolderShape({ x, y, s, tone, line = "pv-a-line" }: { x: number; y: number; s: number; tone: string; line?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path className={tone} d="M4 30 Q4 18 16 18 L74 18 L92 36 L196 36 Q208 36 208 48 L208 138 Q208 150 196 150 L16 150 Q4 150 4 138 Z" />
      <path className={line} d="M4 64 L208 64" fill="none" strokeWidth="3" />
    </g>
  );
}

function DocShape({ x, y, s, tone, lines = "pv-a-line" }: { x: number; y: number; s: number; tone: string; lines?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path className={tone} d="M10 0 L86 0 L118 32 L118 158 Q118 168 108 168 L10 168 Q0 168 0 158 L0 10 Q0 0 10 0 Z" />
      <path className="pv-a-3" d="M86 0 L86 32 L118 32 Z" />
      {[58, 82, 106].map((yy, i) => (
        <rect key={yy} className={lines} x="18" y={yy} width={i === 2 ? 52 : 82} height="7" rx="3.5" />
      ))}
    </g>
  );
}

function Figure({ x, y, s, tone, head = "pv-a-4" }: { x: number; y: number; s: number; tone: string; head?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle className={head} cx="0" cy="0" r="30" />
      <path className={tone} d="M-52 150 C-52 74 -30 44 0 44 C30 44 52 74 52 150 Z" />
    </g>
  );
}

/** Wide bright workspace scene for the top banner. */
export function BannerArt({ label }: { label: string }) {
  return (
    <svg className="pv-art pv-banner-art" viewBox="0 0 1240 600" preserveAspectRatio="xMidYMid slice" role="img" aria-label={label}>
      <rect className="pv-a-bg" width="1240" height="600" />
      {/* arched window, end side */}
      <path className="pv-a-1" d="M760 560 L760 220 C760 110 850 40 950 40 C1050 40 1140 110 1140 220 L1140 560 Z" />
      <path className="pv-a-line" d="M950 40 L950 560 M760 300 L1140 300" fill="none" strokeWidth="3" />
      <circle className="pv-a-2" cx="1046" cy="168" r="46" />
      <path className="pv-a-3" d="M760 470 C850 410 900 470 980 430 C1050 396 1090 430 1140 406 L1140 560 L760 560 Z" />
      {/* shelves, start side */}
      {[150, 250, 350].map((yy) => (
        <g key={yy}>
          <rect className="pv-a-4" x="84" y={yy + 74} width="300" height="8" rx="4" />
        </g>
      ))}
      <FolderShape x={96} y={118} s={0.62} tone="pv-a-3" />
      <DocShape x={252} y={92} s={0.72} tone="pv-a-paper" />
      <FolderShape x={120} y={222} s={0.55} tone="pv-a-2" />
      <DocShape x={268} y={196} s={0.62} tone="pv-a-1" />
      <rect className="pv-a-3" x="110" y="368" width="34" height="56" rx="4" />
      <rect className="pv-a-4" x="152" y="356" width="30" height="68" rx="4" />
      <rect className="pv-a-2" x="190" y="374" width="36" height="50" rx="4" />
      <circle className="pv-a-paper" cx="310" cy="392" r="32" />
      <path className="pv-a-line" d="M310 392 L310 372 M310 392 L326 400" fill="none" strokeWidth="4" strokeLinecap="round" />
      {/* floating document cards, centre */}
      <g transform="rotate(-5 560 210)"><DocShape x={500} y={120} s={1.05} tone="pv-a-paper" /></g>
      <g transform="rotate(4 680 300)"><FolderShape x={590} y={250} s={0.95} tone="pv-a-3" /></g>
      <circle className="pv-a-paper" cx="520" cy="330" r="30" />
      <path className="pv-a-ink-line" d="M506 330 l10 10 l20 -22" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      {/* desk */}
      <rect className="pv-a-2" x="430" y="486" width="560" height="14" rx="7" />
      <rect className="pv-a-4" x="486" y="500" width="12" height="72" rx="6" />
      <rect className="pv-a-4" x="922" y="500" width="12" height="72" rx="6" />
      {/* laptop on desk */}
      <rect className="pv-a-ink" x="640" y="392" width="150" height="96" rx="10" />
      <rect className="pv-a-paper" x="652" y="404" width="126" height="72" rx="6" />
      <rect className="pv-a-line" x="666" y="420" width="72" height="8" rx="4" />
      <rect className="pv-a-line" x="666" y="440" width="98" height="8" rx="4" />
      <rect className="pv-a-3" x="626" y="488" width="178" height="10" rx="5" />
      {/* people at the desk */}
      <Figure x={560} y={392} s={0.92} tone="pv-a-4" />
      <Figure x={872} y={398} s={0.86} tone="pv-a-5" head="pv-a-3" />
      {/* plant */}
      <path className="pv-a-4" d="M1120 560 L1132 496 L1180 496 L1192 560 Z" />
      <path className="pv-a-line" d="M1156 496 C1156 440 1130 420 1104 404 M1156 496 C1156 432 1182 414 1206 398 M1156 496 C1156 448 1156 424 1156 392" fill="none" strokeWidth="5" strokeLinecap="round" />
      <ellipse className="pv-a-3" cx="1098" cy="398" rx="22" ry="12" transform="rotate(-32 1098 398)" />
      <ellipse className="pv-a-3" cx="1212" cy="392" rx="22" ry="12" transform="rotate(28 1212 392)" />
      <ellipse className="pv-a-2" cx="1156" cy="384" rx="13" ry="24" />
      {/* floor line */}
      <rect className="pv-a-line" x="0" y="572" width="1240" height="3" />
    </svg>
  );
}

/** Rail card: office documents beside the files. */
export function OfficeArt({ label }: { label: string }) {
  return (
    <svg className="pv-art" viewBox="0 0 560 360" preserveAspectRatio="xMidYMid slice" role="img" aria-label={label}>
      <rect className="pv-a-1" width="560" height="360" />
      <DocShape x={64} y={70} s={1.25} tone="pv-a-paper" />
      <rect className="pv-a-paper" x="268" y="64" width="228" height="168" rx="14" />
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}-${c}`} className={r === 1 && c === 1 ? "pv-a-4" : "pv-a-2"} x={284 + c * 68} y={82 + r * 48} width="56" height="36" rx="6" />
      )))}
      <rect className="pv-a-3" x="120" y="268" width="320" height="14" rx="7" />
      <path className="pv-a-4" d="M280 232 L352 268 L208 268 Z" />
      <circle className="pv-a-paper" cx="470" cy="286" r="26" />
      <path className="pv-a-ink-line" d="M458 286 l9 9 l17 -19" fill="none" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Rail card: collecting files from outside. */
export function CollectArt({ label }: { label: string }) {
  return (
    <svg className="pv-art" viewBox="0 0 560 360" preserveAspectRatio="xMidYMid slice" role="img" aria-label={label}>
      <rect className="pv-a-2" width="560" height="360" />
      <g transform="rotate(-6 150 130)"><DocShape x={92} y={52} s={0.95} tone="pv-a-paper" /></g>
      <g transform="rotate(5 300 110)"><DocShape x={244} y={34} s={1.05} tone="pv-a-1" /></g>
      <g transform="rotate(-3 440 140)"><DocShape x={388} y={66} s={0.9} tone="pv-a-paper" /></g>
      <path className="pv-a-ink-line" d="M280 196 v44 M262 224 l18 20 l18 -20" fill="none" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path className="pv-a-5" d="M96 262 L464 262 L424 332 L136 332 Z" />
      <rect className="pv-a-4" x="96" y="250" width="368" height="16" rx="8" />
    </svg>
  );
}

/** Large section image: administration and security. */
export function SecurityArt({ label }: { label: string }) {
  return (
    <svg className="pv-art" viewBox="0 0 760 560" preserveAspectRatio="xMidYMid slice" role="img" aria-label={label}>
      <rect className="pv-a-1" width="760" height="560" />
      <circle className="pv-a-2" cx="380" cy="272" r="196" />
      <circle className="pv-a-line" cx="380" cy="272" r="238" fill="none" strokeWidth="2.5" strokeDasharray="3 9" />
      <path className="pv-a-paper" d="M380 108 L500 152 L500 288 C500 384 448 442 380 472 C312 442 260 384 260 288 L260 152 Z" />
      <path className="pv-a-2" d="M380 140 L468 172 L468 286 C468 362 428 410 380 436 C332 410 292 362 292 286 L292 172 Z" />
      <rect className="pv-a-ink" x="340" y="272" width="80" height="66" rx="10" />
      <path className="pv-a-ink-line" d="M356 272 v-24 a24 24 0 0 1 48 0 v24" fill="none" strokeWidth="11" />
      <circle className="pv-a-paper" cx="380" cy="300" r="9" />
      <rect className="pv-a-paper" x="375" y="300" width="10" height="20" rx="5" />
      {/* role rows beside the shield */}
      {[150, 226, 302].map((yy, i) => (
        <g key={yy}>
          <rect className="pv-a-paper" x="56" y={yy} width="150" height="52" rx="14" />
          <circle className={i === 1 ? "pv-a-4" : "pv-a-3"} cx="88" cy={yy + 26} r="13" />
          <rect className="pv-a-line" x="112" y={yy + 18} width="70" height="7" rx="3.5" />
          <rect className="pv-a-line" x="112" y={yy + 31} width="46" height="7" rx="3.5" />
        </g>
      ))}
      {[188, 264].map((yy, i) => (
        <g key={yy}>
          <rect className="pv-a-paper" x="554" y={yy} width="150" height="52" rx="14" />
          <circle className={i === 0 ? "pv-a-5" : "pv-a-3"} cx="586" cy={yy + 26} r="13" />
          <rect className="pv-a-line" x="610" y={yy + 18} width="70" height="7" rx="3.5" />
          <rect className="pv-a-line" x="610" y={yy + 31} width="46" height="7" rx="3.5" />
        </g>
      ))}
      <DocShape x={96} y={392} s={0.72} tone="pv-a-paper" />
      <FolderShape x={548} y={400} s={0.72} tone="pv-a-3" />
    </svg>
  );
}
