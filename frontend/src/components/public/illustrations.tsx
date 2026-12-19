/**
 * Original flat illustrations for the public pages.
 * Designed scenes (people around oversized folders / documents / shields),
 * drawn as inline SVG in the IMKAN palette. Not screenshots, not stock,
 * not copied from any reference site.
 */

export type IllustrationKind =
  | "hero"
  | "files"
  | "office"
  | "workflows"
  | "admin"
  | "teams"
  | "operations"
  | "external"
  | "developers"
  | "services"
  | "security"
  | "collect"
  | "integrations";

const BLUE = "#2C66DD";
const BLUE_DARK = "#184091";
const BLUE_PALE = "#DCE9FD";
const CHARCOAL = "#282828";
const YELLOW = "#F5B301";
const GREEN = "#16A085";
const CORAL = "#EF6A5A";
const LILAC = "#B9A7E6";
const PINK = "#F6CBD8";

function Person({
  x,
  y,
  scale = 1,
  skin = "#C68642",
  hair = "#2B2118",
  shirt = BLUE,
  pants = CHARCOAL,
  flip = false,
  arm = "down",
}: {
  x: number;
  y: number;
  scale?: number;
  skin?: string;
  hair?: string;
  shirt?: string;
  pants?: string;
  flip?: boolean;
  arm?: "down" | "up" | "point" | "hold";
}) {
  const armPath =
    arm === "up"
      ? "M14 -52 L34 -78"
      : arm === "point"
        ? "M14 -52 L40 -56"
        : arm === "hold"
          ? "M14 -50 L34 -38"
          : "M14 -52 L24 -28";
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}>
      {/* legs */}
      <path d="M-6 -34 L-10 0" stroke={pants} strokeWidth="11" strokeLinecap="round" />
      <path d="M8 -34 L14 0" stroke={pants} strokeWidth="11" strokeLinecap="round" />
      {/* shoes */}
      <ellipse cx="-12" cy="2" rx="8" ry="3.5" fill={CHARCOAL} />
      <ellipse cx="16" cy="2" rx="8" ry="3.5" fill={CHARCOAL} />
      {/* torso */}
      <path d="M-15 -34 Q-17 -66 0 -68 Q17 -66 15 -34 Q0 -28 -15 -34 Z" fill={shirt} />
      {/* far arm */}
      <path d="M-14 -54 L-26 -32" stroke={shirt} strokeWidth="10" strokeLinecap="round" />
      <circle cx="-27" cy="-30" r="5" fill={skin} />
      {/* near arm */}
      <path d={armPath} stroke={shirt} strokeWidth="10" strokeLinecap="round" fill="none" />
      <circle
        cx={arm === "up" ? 35 : arm === "point" ? 42 : arm === "hold" ? 36 : 25}
        cy={arm === "up" ? -80 : arm === "point" ? -56 : arm === "hold" ? -37 : -26}
        r="5.5"
        fill={skin}
      />
      {/* head + hair */}
      <circle cx="0" cy="-82" r="14" fill={skin} />
      <path d="M-14 -84 Q-13 -99 1 -99 Q15 -98 14 -83 Q7 -91 -2 -90 Q-10 -89 -14 -84 Z" fill={hair} />
    </g>
  );
}

function BigFolder({ x, y, scale = 1, body = BLUE, tab = "#6B9BF0" }: { x: number; y: number; scale?: number; body?: string; tab?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-78 -38 Q-78 -50 -66 -50 L-28 -50 L-14 -34 L66 -34 Q78 -34 78 -22 L78 44 Q78 56 66 56 L-66 56 Q-78 56 -78 44 Z" fill={tab} />
      <rect x="-84" y="-26" width="168" height="88" rx="14" fill={body} />
      <rect x="-84" y="-26" width="168" height="20" rx="10" fill="#FFFFFF" opacity="0.14" />
      <circle cx="52" cy="30" r="17" fill="#FFFFFF" />
      <path d="M43 30 L50 37 L62 23" stroke={GREEN} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function DocCard({ x, y, rotate = 0, accent = CORAL, lines = 4 }: { x: number; y: number; rotate?: number; accent?: string; lines?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`}>
      <rect x="-34" y="-46" width="68" height="92" rx="9" fill="#FFFFFF" stroke="#E3E8F2" strokeWidth="2" />
      <path d="M14 -46 L34 -26 L14 -26 Z" fill={BLUE_PALE} />
      <rect x="-22" y="-32" width="26" height="8" rx="4" fill={accent} />
      {Array.from({ length: lines }).map((_, i) => (
        <rect key={i} x="-22" y={-14 + i * 14} width={i === lines - 1 ? 28 : 44} height="6" rx="3" fill="#D8DEE9" />
      ))}
    </g>
  );
}

function ChatBubble({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      <path d="M-30 -18 Q-30 -28 -20 -28 L22 -28 Q32 -28 32 -18 L32 8 Q32 18 22 18 L-8 18 L-22 32 L-20 18 L-20 18 Q-30 18 -30 8 Z" fill="#FFFFFF" stroke="#E3E8F2" strokeWidth="2" />
      <circle cx="-13" cy="-5" r="4.5" fill={BLUE} />
      <circle cx="1" cy="-5" r="4.5" fill={YELLOW} />
      <circle cx="15" cy="-5" r="4.5" fill={GREEN} />
    </g>
  );
}

function Shield({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M0 -72 L56 -50 L56 6 Q56 52 0 76 Q-56 52 -56 6 L-56 -50 Z" fill={BLUE} />
      <path d="M0 -72 L56 -50 L56 6 Q56 52 0 76 Z" fill={BLUE_DARK} opacity="0.45" />
      <path d="M-24 2 L-6 20 L28 -20" stroke="#FFFFFF" strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function Gear({ x, y, r = 30, fill = YELLOW }: { x: number; y: number; r?: number; fill?: string }) {
  const teeth = Array.from({ length: 8 }).map((_, i) => {
    const a = (i * Math.PI) / 4;
    return (
      <rect
        key={i}
        x={-r * 0.18}
        y={-r * 1.28}
        width={r * 0.36}
        height={r * 0.5}
        rx={r * 0.12}
        fill={fill}
        transform={`rotate(${(a * 180) / Math.PI})`}
      />
    );
  });
  return (
    <g transform={`translate(${x} ${y})`} className="wdpub-spin-slow" style={{ transformOrigin: `${x}px ${y}px` }}>
      {teeth}
      <circle r={r} fill={fill} />
      <circle r={r * 0.45} fill="#FFFFFF" />
    </g>
  );
}

function ChartCard({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-58" y="-44" width="116" height="88" rx="12" fill="#FFFFFF" stroke="#E3E8F2" strokeWidth="2" />
      <rect x="-42" y="6" width="14" height="24" rx="4" fill={BLUE_PALE} />
      <rect x="-18" y="-8" width="14" height="38" rx="4" fill={BLUE} />
      <rect x="6" y="-20" width="14" height="50" rx="4" fill={GREEN} />
      <rect x="30" y="-30" width="14" height="60" rx="4" fill={YELLOW} />
      <path d="M-42 2 L-11 -14 L13 -26 L37 -36" stroke={CORAL} strokeWidth="4" fill="none" strokeLinecap="round" />
    </g>
  );
}

function KeyBadge({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="34" fill={CHARCOAL} />
      <circle cx="-8" cy="-6" r="11" fill="none" stroke={YELLOW} strokeWidth="6" />
      <path d="M0 2 L20 22 M14 16 L22 10 M8 10 L15 4" stroke={YELLOW} strokeWidth="6" strokeLinecap="round" />
    </g>
  );
}

function Backdrop({ tone = "#EFF4FE" }: { tone?: string }) {
  return (
    <>
      <ellipse cx="300" cy="318" rx="258" ry="34" fill={tone} />
      <circle cx="84" cy="86" r="34" fill={PINK} opacity="0.55" />
      <circle cx="528" cy="70" r="22" fill={BLUE_PALE} />
      <circle cx="492" cy="150" r="7" fill={YELLOW} />
      <circle cx="108" cy="196" r="6" fill={GREEN} />
      <path d="M58 150 q10 -12 20 0 q10 12 20 0" stroke={LILAC} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M500 236 q10 -12 20 0 q10 12 20 0" stroke={CORAL} strokeWidth="5" fill="none" strokeLinecap="round" opacity="0.7" />
    </>
  );
}

const SCENES: Record<IllustrationKind, React.ReactNode> = {
  hero: (
    <>
      <Backdrop />
      <g className="wdpub-float">
        <DocCard x={196} y={128} rotate={-9} accent={CORAL} />
      </g>
      <g className="wdpub-float-late">
        <DocCard x={412} y={118} rotate={8} accent={GREEN} lines={3} />
      </g>
      <BigFolder x={302} y={238} scale={1.18} />
      <Person x={128} y={322} scale={1.12} shirt={YELLOW} pants="#31517D" arm="point" />
      <Person x={478} y={322} scale={1.12} skin="#8D5524" hair="#17110C" shirt={GREEN} pants={CHARCOAL} flip arm="up" />
      <ChatBubble x={452} y={196} />
      <circle cx="150" cy="238" r="17" fill={BLUE} />
      <path d="M150 228 v14 M143 236 l7 7 7-7" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  files: (
    <>
      <Backdrop tone="#EAF6F2" />
      <BigFolder x={238} y={226} scale={1.05} body={GREEN} tab="#4FBFA8" />
      <BigFolder x={392} y={252} scale={0.82} body={BLUE} tab="#6B9BF0" />
      <g className="wdpub-float"><DocCard x={150} y={120} rotate={-8} accent={BLUE} /></g>
      <g className="wdpub-float-late"><DocCard x={466} y={126} rotate={9} accent={YELLOW} lines={3} /></g>
      <Person x={104} y={322} shirt={CORAL} pants="#31517D" arm="hold" />
      <Person x={512} y={322} skin="#F1C27D" hair="#5B3A1E" shirt={BLUE} flip arm="point" />
    </>
  ),
  office: (
    <>
      <Backdrop tone="#FFF3E2" />
      <g transform="translate(300 196)">
        <rect x="-118" y="-118" width="236" height="236" rx="20" fill="#FFFFFF" stroke="#E3E8F2" strokeWidth="2" />
        <rect x="-118" y="-118" width="236" height="40" rx="20" fill={BLUE} />
        <circle cx="-92" cy="-98" r="7" fill="#fff" opacity="0.85" />
        <circle cx="-68" cy="-98" r="7" fill={YELLOW} />
        <rect x="-92" y="-58" width="110" height="13" rx="6.5" fill={CHARCOAL} opacity="0.8" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x="-92" y={-30 + i * 26} width={i === 3 ? 104 : 184} height="10" rx="5" fill="#D8DEE9" />
        ))}
        <rect x="34" y="62" width="58" height="34" rx="9" fill={GREEN} />
        <path d="M48 79 l10 10 l20 -20" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <Person x={118} y={322} scale={1.05} shirt={BLUE} arm="point" />
      <Person x={492} y={322} scale={1.05} skin="#8D5524" hair="#17110C" shirt={CORAL} flip arm="hold" />
      <ChatBubble x={478} y={118} />
      <g className="wdpub-float"><DocCard x={126} y={116} rotate={-10} accent={GREEN} lines={3} /></g>
    </>
  ),
  workflows: (
    <>
      <Backdrop tone="#F1ECFC" />
      <path d="M118 250 C 200 150, 250 300, 330 200 S 470 130, 500 210" stroke={LILAC} strokeWidth="6" fill="none" strokeDasharray="2 14" strokeLinecap="round" />
      <Gear x={176} y={208} r={38} fill={YELLOW} />
      <Gear x={300} y={252} r={28} fill={BLUE} />
      <Gear x={428} y={182} r={44} fill={GREEN} />
      <circle cx="300" cy="120" r="26" fill="#FFFFFF" stroke="#E3E8F2" strokeWidth="2" />
      <path d="M288 120 l9 9 l17 -18" stroke={GREEN} strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Person x={108} y={322} shirt={LILAC} pants={CHARCOAL} arm="up" />
      <Person x={508} y={322} skin="#F1C27D" hair="#3B2A20" shirt={BLUE} flip arm="point" />
    </>
  ),
  admin: (
    <>
      <Backdrop />
      <Shield x={300} y={196} scale={1.15} />
      <g className="wdpub-float"><KeyBadge x={168} y={132} /></g>
      <g className="wdpub-float-late"><ChartCard x={448} y={140} /></g>
      <Person x={122} y={322} scale={1.05} shirt={CHARCOAL} pants="#31517D" arm="point" />
      <Person x={486} y={322} scale={1.05} skin="#8D5524" hair="#17110C" shirt={YELLOW} flip arm="hold" />
    </>
  ),
  teams: (
    <>
      <Backdrop tone="#EAF6F2" />
      <BigFolder x={300} y={244} scale={1.02} />
      <Person x={150} y={322} scale={1.08} shirt={BLUE} arm="point" />
      <Person x={232} y={330} scale={0.96} skin="#F1C27D" hair="#5B3A1E" shirt={CORAL} arm="up" />
      <Person x={386} y={330} scale={0.96} skin="#8D5524" hair="#17110C" shirt={GREEN} flip arm="hold" />
      <Person x={466} y={322} scale={1.08} skin="#C68642" hair="#241A12" shirt={YELLOW} pants="#31517D" flip arm="point" />
      <ChatBubble x={176} y={128} />
      <ChatBubble x={438} y={112} flip />
    </>
  ),
  operations: (
    <>
      <Backdrop tone="#FFF3E2" />
      <ChartCard x={300} y={158} />
      <Gear x={150} y={238} r={30} fill={BLUE} />
      <Gear x={458} y={242} r={24} fill={YELLOW} />
      <g className="wdpub-float"><DocCard x={196} y={104} rotate={-8} accent={GREEN} lines={3} /></g>
      <Person x={118} y={322} shirt={GREEN} arm="point" />
      <Person x={496} y={322} skin="#8D5524" hair="#17110C" shirt={BLUE} flip arm="up" />
      <path d="M212 286 h176" stroke="#D8DEE9" strokeWidth="8" strokeLinecap="round" />
      <circle cx="248" cy="286" r="13" fill={BLUE} />
      <circle cx="316" cy="286" r="13" fill={YELLOW} />
      <circle cx="384" cy="286" r="13" fill={GREEN} />
    </>
  ),
  external: (
    <>
      <Backdrop tone="#FDECEA" />
      <g transform="translate(300 190)">
        <rect x="-96" y="-66" width="192" height="132" rx="16" fill="#FFFFFF" stroke="#E3E8F2" strokeWidth="2" />
        <path d="M-96 -50 L0 22 L96 -50" stroke={CORAL} strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="70" cy="44" r="24" fill={GREEN} />
        <path d="M58 44 l9 9 l17 -18" stroke="#fff" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g className="wdpub-float"><DocCard x={142} y={128} rotate={-10} accent={CORAL} lines={3} /></g>
      <Person x={116} y={322} shirt={CORAL} arm="hold" />
      <Person x={494} y={322} skin="#F1C27D" hair="#5B3A1E" shirt={BLUE} flip arm="point" />
      <path d="M168 236 q60 -34 104 -18" stroke={LILAC} strokeWidth="5" fill="none" strokeDasharray="1 12" strokeLinecap="round" />
    </>
  ),
  developers: (
    <>
      <Backdrop tone="#ECEFF5" />
      <g transform="translate(300 192)">
        <rect x="-128" y="-96" width="256" height="192" rx="18" fill={CHARCOAL} />
        <circle cx="-102" cy="-70" r="7" fill={CORAL} />
        <circle cx="-78" cy="-70" r="7" fill={YELLOW} />
        <circle cx="-54" cy="-70" r="7" fill={GREEN} />
        <path d="M-84 -28 L-48 2 L-84 32" stroke={BLUE_PALE} strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M84 -28 L48 2 L84 32" stroke={BLUE_PALE} strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M14 -38 L-14 42" stroke={YELLOW} strokeWidth="10" strokeLinecap="round" />
      </g>
      <g className="wdpub-float"><KeyBadge x={142} y={120} /></g>
      <Person x={112} y={322} shirt={BLUE} arm="point" />
      <Person x={500} y={322} skin="#8D5524" hair="#17110C" shirt={GREEN} flip arm="hold" />
    </>
  ),
  services: (
    <>
      <Backdrop />
      <g transform="translate(300 168)">
        <path d="M-96 34 a52 52 0 0 1 8-103 a66 66 0 0 1 124-14 a48 48 0 0 1 62 44 a44 44 0 0 1 -20 73 Z" fill={BLUE_PALE} />
        <path d="M0 -34 v62 M-24 4 l24 26 l24-26" stroke={BLUE} strokeWidth="11" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <BigFolder x={186} y={268} scale={0.72} body={GREEN} tab="#4FBFA8" />
      <BigFolder x={420} y={268} scale={0.72} />
      <Person x={104} y={322} shirt={YELLOW} pants="#31517D" arm="up" />
      <Person x={512} y={322} skin="#F1C27D" hair="#5B3A1E" shirt={CORAL} flip arm="point" />
    </>
  ),
  security: (
    <>
      <Backdrop tone="#ECEFF5" />
      <Shield x={258} y={198} scale={1.22} />
      <g transform="translate(414 226)">
        <rect x="-52" y="-18" width="104" height="88" rx="16" fill={CHARCOAL} />
        <path d="M-30 -18 v-22 a30 30 0 0 1 60 0 v22" stroke={CHARCOAL} strokeWidth="14" fill="none" />
        <circle cy="20" r="13" fill={YELLOW} />
        <rect x="-5" y="20" width="10" height="26" rx="5" fill={YELLOW} />
      </g>
      <Person x={110} y={322} shirt={BLUE} arm="point" />
      <Person x={516} y={322} skin="#8D5524" hair="#17110C" shirt={GREEN} flip arm="hold" />
      <g className="wdpub-float"><DocCard x={452} y={104} rotate={9} accent={BLUE} lines={3} /></g>
    </>
  ),
  collect: (
    <>
      <Backdrop tone="#FDECEA" />
      <g transform="translate(300 250)">
        <path d="M-110 -34 h220 l-22 104 q-3 16 -20 16 h-136 q-17 0 -20 -16 Z" fill={CORAL} />
        <rect x="-122" y="-56" width="244" height="30" rx="15" fill={CHARCOAL} />
        <circle cy="24" r="24" fill="#FFFFFF" />
        <path d="M0 8 v24 M-12 22 l12 12 l12-12" stroke={GREEN} strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g className="wdpub-float"><DocCard x={206} y={116} rotate={-9} accent={BLUE} lines={3} /></g>
      <g className="wdpub-float-late"><DocCard x={398} y={104} rotate={8} accent={GREEN} lines={3} /></g>
      <Person x={104} y={322} shirt={BLUE} arm="hold" />
      <Person x={508} y={322} skin="#8D5524" hair="#17110C" shirt={YELLOW} pants="#31517D" flip arm="point" />
    </>
  ),
  integrations: (
    <>
      <Backdrop tone="#ECEFF5" />
      <circle cx="300" cy="196" r="52" fill={BLUE} />
      <path d="M276 196 h48 M300 172 v48" stroke="#fff" strokeWidth="10" strokeLinecap="round" />
      {[
        [150, 110, GREEN],
        [452, 104, YELLOW],
        [132, 262, CORAL],
        [470, 258, LILAC],
      ].map(([cx, cy, fill], i) => (
        <g key={i}>
          <path d={`M300 196 L${cx} ${cy}`} stroke="#C9D4E8" strokeWidth="5" strokeDasharray="1 11" strokeLinecap="round" />
          <rect x={Number(cx) - 38} y={Number(cy) - 38} width="76" height="76" rx="20" fill="#FFFFFF" stroke="#E3E8F2" strokeWidth="2" />
          <circle cx={cx} cy={cy} r="17" fill={fill as string} />
        </g>
      ))}
      <Person x={300} y={344} scale={0.82} shirt={CHARCOAL} arm="up" />
    </>
  ),
};

export function Illustration({ kind, label, className = "" }: { kind: IllustrationKind; label: string; className?: string }) {
  return (
    <svg viewBox="0 0 600 360" role="img" aria-label={label} className={className} style={{ width: "100%", height: "auto", display: "block" }}>
      <title>{label}</title>
      {SCENES[kind]}
    </svg>
  );
}
