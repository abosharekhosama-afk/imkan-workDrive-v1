/**
 * Array-aware formula engine for IMKAN Sheet (deepening phase).
 *
 * Recursive-descent parser + evaluator supporting: operators with Excel
 * precedence (^, %, &, comparisons), array constants {1,2;3,4}, range
 * arithmetic with broadcasting (A1:A3*2, A1:A3>B1:B3), dynamic-array spill
 * functions (FILTER/SORT/UNIQUE/SEQUENCE/TEXTSPLIT/...), spill references
 * (A1#), LET bindings, and the extended function library (text/date/lookup/
 * statistical/financial/math/information/database/engineering).
 *
 * Functions not implemented here are delegated to the legacy evaluator in
 * model.ts (ctx.legacy) using their original source text, so existing
 * behaviour is preserved. Values follow the existing model conventions:
 * dates are ISO strings, times are HH:MM:SS strings, errors are Excel
 * error strings (#VALUE! etc.), a 2-D array is any[][].
 */
export type FormulaContext = {
  workbook: any;
  sheet: any;
  stack: Set<string>;
  legacy: (formula: string) => any;
  /** Raw/evaluated value of one cell on a sheet object. */
  cellValue: (sheet: any, key: string) => any;
  /** Array result of a spill-origin cell, or null. */
  spillArray: (sheet: any, key: string) => any[][] | null;
  /** Depth of nested workbook custom-function calls (recursion guard). */
  customDepth?: number;
};

export const isMatrix = (v: any): v is any[][] => Array.isArray(v);
export const isErr = (v: any): v is string => typeof v === 'string' && /^#(?:VALUE!|DIV\/0!|REF!|NAME\?|NUM!|N\/A|SPILL!|CALC!|NULL!|GETTING_DATA)$/.test(v);
export const flatten = (v: any): any[] => (isMatrix(v) ? v.flat() : [v]);
export const matrixOf = (v: any): any[][] => (isMatrix(v) ? v : [[v]]);

export function toNum(v: any): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'string') {
    const s = v.trim().replace(/[$,]/g, '').replace(/%$/, '');
    const n = Number(s);
    if (Number.isFinite(n) && s !== '') return v.trim().endsWith('%') ? n / 100 : n;
    return NaN;
  }
  return NaN;
}
export const numOrErr = (v: any): number | string => {
  if (isErr(v)) return v;
  const n = toNum(v);
  return Number.isFinite(n) ? n : '#VALUE!';
};
export function toStr(v: any): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}
export function toBool(v: any): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') {
    if (/^true$/i.test(v.trim())) return true;
    if (/^false$/i.test(v.trim())) return false;
    const n = Number(v);
    if (Number.isFinite(n) && v.trim() !== '') return n !== 0;
  }
  return false;
}
/** Numeric values from evaluated args, legacy-compatible (numeric strings count). */
export function numsOf(values: any[]): number[] {
  const out: number[] = [];
  for (const v of values) for (const x of flatten(v)) {
    if (typeof x === 'number' && Number.isFinite(x)) out.push(x);
    else if (typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x))) out.push(Number(x));
  }
  return out;
}
function broadcast(a: any, b: any, fn: (x: any, y: any) => any): any {
  if (!isMatrix(a) && !isMatrix(b)) return fn(a, b);
  const ma = matrixOf(a), mb = matrixOf(b);
  const rows = Math.max(ma.length, mb.length);
  const cols = Math.max(ma[0]?.length ?? 1, mb[0]?.length ?? 1);
  const pick = (m: any[][], r: number, c: number) => {
    const rr = m.length === 1 ? 0 : r;
    const cc = (m[0]?.length ?? 1) === 1 ? 0 : c;
    if (rr >= m.length || cc >= (m[rr]?.length ?? 0)) return '#N/A';
    return m[rr][cc];
  };
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => fn(pick(ma, r, c), pick(mb, r, c))));
}
export const mapScalar = (v: any, fn: (x: any) => any): any =>
  isMatrix(v) ? v.map((row) => row.map(fn)) : fn(v);

const colName = (n: number) => { let s = ''; for (let x = n + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + (x - 1) % 26) + s; return s; };
const colIndex = (s: string) => { let n = 0; for (const c of s.toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
const cellKey = (r: number, c: number) => `${colName(c)}${r + 1}`;
export const parseRefKey = (key: string) => {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(key);
  return m ? { row: Number(m[2]) - 1, col: colIndex(m[1]) } : null;
};

/* ---------------- parser ---------------- */
type Node = { kind: string; start: number; end: number; [k: string]: any };

class Parser {
  i = 0;
  src: string;
  constructor(src: string) { this.src = src; }
  ws() { while (this.i < this.src.length && this.src[this.i] === ' ') this.i++; }
  peek() { this.ws(); return this.src[this.i] ?? ''; }
  eat(ch: string) { this.ws(); if (this.src[this.i] === ch) { this.i++; return true; } return false; }
  parse(): Node {
    const n = this.comparison();
    this.ws();
    if (this.i < this.src.length) throw new Error('parse');
    return n;
  }
  comparison(): Node {
    let left = this.concat();
    for (;;) {
      this.ws();
      const m = /^(<>|<=|>=|=|<|>)/.exec(this.src.slice(this.i));
      if (!m) return left;
      const start = left.start; this.i += m[0].length;
      const right = this.concat();
      left = { kind: 'bin', op: m[0], left, right, start, end: right.end };
    }
  }
  concat(): Node {
    let left = this.addSub();
    while (this.peek() === '&') { this.i++; const right = this.addSub(); left = { kind: 'bin', op: '&', left, right, start: left.start, end: right.end }; }
    return left;
  }
  addSub(): Node {
    let left = this.mulDiv();
    for (;;) {
      const ch = this.peek();
      if (ch !== '+' && ch !== '-') return left;
      this.i++; const right = this.mulDiv();
      left = { kind: 'bin', op: ch, left, right, start: left.start, end: right.end };
    }
  }
  mulDiv(): Node {
    let left = this.power();
    for (;;) {
      const ch = this.peek();
      if (ch !== '*' && ch !== '/') return left;
      this.i++; const right = this.power();
      left = { kind: 'bin', op: ch, left, right, start: left.start, end: right.end };
    }
  }
  power(): Node {
    let left = this.unary();
    while (this.peek() === '^') { this.i++; const right = this.unary(); left = { kind: 'bin', op: '^', left, right, start: left.start, end: right.end }; }
    return left;
  }
  unary(): Node {
    const ch = this.peek();
    if (ch === '-' || ch === '+') {
      const start = this.i; this.i++;
      const arg = this.unary();
      return { kind: 'unary', op: ch, arg, start, end: arg.end };
    }
    let n = this.primary();
    while (this.peek() === '%') { this.i++; n = { kind: 'percent', arg: n, start: n.start, end: this.i }; }
    return n;
  }
  primary(): Node {
    this.ws();
    const start = this.i;
    const rest = this.src.slice(this.i);
    if (rest[0] === '(') {
      this.i++; const n = this.comparison();
      if (!this.eat(')')) throw new Error('parse');
      return { ...n, start, end: this.i };
    }
    if (rest[0] === '{') {
      this.i++;
      const rows: Node[][] = [[]];
      for (;;) {
        rows[rows.length - 1].push(this.comparison());
        if (this.eat(',')) continue;
        if (this.eat(';')) { rows.push([]); continue; }
        break;
      }
      if (!this.eat('}')) throw new Error('parse');
      return { kind: 'arrayConst', rows, start, end: this.i };
    }
    if (rest[0] === '"') {
      const m = /^"((?:""|[^"])*)"/.exec(rest);
      if (!m) throw new Error('parse');
      this.i += m[0].length;
      return { kind: 'literal', value: m[1].replace(/""/g, '"'), start, end: this.i };
    }
    const errM = /^#(?:VALUE!|DIV\/0!|REF!|NAME\?|NUM!|N\/A|SPILL!|CALC!|NULL!)/i.exec(rest);
    if (errM) { this.i += errM[0].length; return { kind: 'literal', value: errM[0].toUpperCase(), start, end: this.i }; }
    const numM = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
    if (numM && !/^[A-Za-z_]/.test(rest.slice(numM[0].length))) {
      this.i += numM[0].length;
      return { kind: 'literal', value: Number(numM[0]), start, end: this.i };
    }
    // sheet-qualified reference: 'My Sheet'!A1 or Sheet1!A1:B2 or Data!A1#
    const sheetM = /^(?:'((?:[^']|'')+)'|([A-Za-z_][\w ]*?))!(\$?[A-Za-z]+\$?\d+)(#)?/.exec(rest);
    if (sheetM) {
      this.i += sheetM[0].length;
      const sheetName = (sheetM[1] ?? sheetM[2]).replace(/''/g, "'");
      return this.maybeRange({ kind: 'ref', sheetName, key: sheetM[3].replace(/\$/g, '').toUpperCase(), spill: !!sheetM[4], start, end: this.i });
    }
    const identM = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(rest);
    if (identM) {
      const ident = identM[0];
      const after = rest.slice(ident.length);
      if (/^\s*\(/.test(after)) {
        this.i += ident.length;
        this.eat('(');
        const args: (Node | null)[] = [];
        if (this.peek() !== ')') {
          for (;;) {
            if (this.peek() === ',' || this.peek() === ')') args.push(null);
            else args.push(this.comparison());
            if (this.eat(',')) continue;
            break;
          }
        }
        if (!this.eat(')')) throw new Error('parse');
        return { kind: 'call', name: ident.toUpperCase(), args, start, end: this.i };
      }
      if (/^(TRUE|FALSE)$/i.test(ident)) {
        this.i += ident.length;
        return { kind: 'literal', value: /^TRUE$/i.test(ident), start, end: this.i };
      }
      const refM = /^\$?([A-Za-z]+)\$?(\d+)(#)?/.exec(rest);
      if (refM && refM[0].replace('#', '').length >= ident.length && colIndex(refM[1]) < 16384) {
        // plain cell reference (but not a defined name like ABC123 handled as ref, as Excel does)
        this.i += refM[0].length;
        return this.maybeRange({ kind: 'ref', key: `${refM[1].toUpperCase()}${refM[2]}`, spill: !!refM[3], start, end: this.i });
      }
      this.i += ident.length;
      return { kind: 'name', name: ident, start, end: this.i };
    }
    const dollarRef = /^\$([A-Za-z]+)\$?(\d+)(#)?/.exec(rest);
    if (dollarRef) {
      this.i += dollarRef[0].length;
      return this.maybeRange({ kind: 'ref', key: `${dollarRef[1].toUpperCase()}${dollarRef[2]}`, spill: !!dollarRef[3], start, end: this.i });
    }
    throw new Error('parse');
  }
  maybeRange(first: Node): Node {
    if (this.peek() !== ':') return first;
    const save = this.i;
    this.i++;
    this.ws();
    const rest = this.src.slice(this.i);
    const m = /^(?:(?:'((?:[^']|'')+)'|([A-Za-z_][\w ]*?))!)?(\$?[A-Za-z]+\$?\d+)/.exec(rest);
    if (!m) { this.i = save; return first; }
    this.i += m[0].length;
    return {
      kind: 'range', sheetName: first.sheetName ?? (m[1] ?? m[2])?.replace(/''/g, "'"),
      startKey: first.key, endKey: m[3].replace(/\$/g, '').toUpperCase(),
      start: first.start, end: this.i,
    };
  }
}

export function parseFormula(src: string): Node {
  return new Parser(src).parse();
}

/* ---------------- numeric helpers ---------------- */
export const erf = (x: number): number => {
  if (x === 0) return 0;
  const s = x < 0 ? -1 : 1; x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
};
export const normCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
export const normPdf = (z: number) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
export function normInv(p: number): number {
  if (p <= 0 || p >= 1) return NaN;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  let q: number, r: number;
  if (p < plow) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p <= 1 - plow) { q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}
export function gammaFn(x: number): number {
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gammaFn(1 - x));
  x -= 1;
  const c = [0.9999999999998099, 676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
  let a = c[0]; const t = x + 7.5;
  for (let i = 1; i < c.length; i++) a += c[i] / (x + i);
  return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * a;
}
export const gammaLn = (x: number) => Math.log(Math.abs(gammaFn(x)));
/** Regularized lower incomplete gamma P(a,x). */
export function gammaP(a: number, x: number): number {
  if (x < 0 || a <= 0) return NaN;
  if (x === 0) return 0;
  if (x < a + 1) {
    let sum = 1 / a, term = sum;
    for (let n = 1; n < 500; n++) { term *= x / (a + n); sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-14) break; }
    return sum * Math.exp(-x + a * Math.log(x) - gammaLn(a));
  }
  return 1 - gammaQcf(a, x);
}
function gammaQcf(a: number, x: number): number {
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const delta = d * c; h *= delta;
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - gammaLn(a)) * h;
}
export const gammaQ = (a: number, x: number) => 1 - gammaP(a, x);
/** Regularized incomplete beta I_x(a,b). */
export function betaI(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(gammaLn(a + b) - gammaLn(a) - gammaLn(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (aa: number, bb: number, xx: number) => {
    let qab = aa + bb, qap = aa + 1, qam = aa - 1;
    let c = 1, d = 1 - qab * xx / qap;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    d = 1 / d; let h = d;
    for (let m = 1; m < 500; m++) {
      const m2 = 2 * m;
      let aa2 = m * (bb - m) * xx / ((qam + m2) * (aa + m2));
      d = 1 + aa2 * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + aa2 / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; h *= d * c;
      aa2 = -(aa + m) * (qab + m) * xx / ((aa + m2) * (qap + m2));
      d = 1 + aa2 * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + aa2 / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; const delta = d * c; h *= delta;
      if (Math.abs(delta - 1) < 3e-14) break;
    }
    return h;
  };
  if (x < (a + 1) / (a + b + 2)) return bt * cf(a, b, x) / a;
  return 1 - bt * cf(b, a, 1 - x) / b;
}
export const tCdf = (t: number, df: number) => {
  const x = df / (df + t * t);
  const ib = betaI(x, df / 2, 0.5);
  return t >= 0 ? 1 - ib / 2 : ib / 2;
};
export function invertCdf(p: number, cdf: (x: number) => number, lo: number, hi: number): number {
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (cdf(mid) < p) lo = mid; else hi = mid;
    if (hi - lo < 1e-12) break;
  }
  return (lo + hi) / 2;
}
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const variance = (xs: number[], pop: boolean) => {
  const m = mean(xs);
  return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - (pop ? 0 : 1));
};
export const percentileInc = (sorted: number[], k: number) => {
  const pos = k * (sorted.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};
export const percentileExc = (sorted: number[], k: number): number | string => {
  const pos = k * (sorted.length + 1) - 1;
  if (pos < 0 || pos > sorted.length - 1) return '#NUM!';
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};
export function parseDateVal(v: any): Date | null {
  if (typeof v === 'number' && Number.isFinite(v)) {
    // Excel serial (1900 system, ignoring the fictitious Feb 29 for dates after it via -1)
    const ms = Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const s = String(v ?? '').trim();
  if (!s) return null;
  let d = new Date(s.length <= 10 ? `${s}T00:00:00Z` : s);
  if (Number.isNaN(d.getTime())) d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export function days360(start: Date, end: Date, european = false): number {
  let d1 = start.getUTCDate(), d2 = end.getUTCDate();
  const m1 = start.getUTCMonth() + 1, m2 = end.getUTCMonth() + 1;
  if (european) { if (d1 === 31) d1 = 30; if (d2 === 31) d2 = 30; }
  else {
    if (d1 === 31) d1 = 30;
    if (d2 === 31 && d1 >= 30) d2 = 30;
  }
  return (end.getUTCFullYear() - start.getUTCFullYear()) * 360 + (m2 - m1) * 30 + (d2 - d1);
}
export function yearFrac(start: Date, end: Date, basis = 0): number {
  if (end < start) return -yearFrac(end, start, basis);
  const days = (end.getTime() - start.getTime()) / 86400000;
  switch (basis) {
    case 1: {
      // actual/actual: split by year
      let frac = 0; let cur = new Date(start);
      while (cur < end) {
        const nextYear = new Date(Date.UTC(cur.getUTCFullYear() + 1, 0, 1));
        const segEnd = nextYear < end ? nextYear : end;
        const leap = (cur.getUTCFullYear() % 4 === 0 && cur.getUTCFullYear() % 100 !== 0) || cur.getUTCFullYear() % 400 === 0;
        frac += (segEnd.getTime() - cur.getTime()) / 86400000 / (leap ? 366 : 365);
        cur = segEnd;
      }
      return frac;
    }
    case 2: return days / 360;
    case 3: return days / 365;
    case 4: return days360(start, end, true) / 360;
    default: return days360(start, end, false) / 360;
  }
}
export function criterionMatch(value: any, criterion: any): boolean {
  const c = String(criterion ?? '');
  const m = c.match(/^(<=|>=|<>|=|<|>)(.*)$/);
  const wild = (pattern: string, text: string) => {
    const re = new RegExp('^' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*').replace(/\\\?/g, '.') + '$', 'i');
    return re.test(text);
  };
  if (!m) {
    if (c.includes('*') || c.includes('?')) return wild(c, String(value ?? ''));
    return String(value ?? '').toLowerCase() === c.toLowerCase();
  }
  const rhs = m[2], nv = Number(value), nr = Number(rhs);
  const numeric = rhs !== '' && Number.isFinite(nv) && Number.isFinite(nr) && String(value).trim() !== '';
  const a: any = numeric ? nv : String(value ?? '').toLowerCase();
  const b: any = numeric ? nr : rhs.toLowerCase();
  switch (m[1]) {
    case '=': return numeric ? a === b : wild(rhs, String(value ?? ''));
    case '<>': return numeric ? a !== b : !wild(rhs, String(value ?? ''));
    case '<': return a < b;
    case '>': return a > b;
    case '<=': return a <= b;
    default: return a >= b;
  }
}

/* ---------------- evaluator ---------------- */
type Env = { ctx: FormulaContext; vars: Map<string, any>; src: string };

function sheetByName(ctx: FormulaContext, name?: string): any {
  if (!name) return ctx.sheet;
  return ctx.workbook.sheets.find((s: any) => s.name.toLowerCase() === name.toLowerCase()) ?? null;
}
function rangeMatrix(ctx: FormulaContext, sheetName: string | undefined, startKey: string, endKey: string): any[][] | string {
  const sheet = sheetByName(ctx, sheetName);
  if (!sheet) return '#REF!';
  const a = parseRefKey(startKey), b = parseRefKey(endKey);
  if (!a || !b) return '#REF!';
  const r0 = Math.min(a.row, b.row), r1 = Math.max(a.row, b.row);
  const c0 = Math.min(a.col, b.col), c1 = Math.max(a.col, b.col);
  if ((r1 - r0 + 1) * (c1 - c0 + 1) > 200000) return '#VALUE!';
  const out: any[][] = [];
  for (let r = r0; r <= r1; r++) {
    const row: any[] = [];
    for (let c = c0; c <= c1; c++) row.push(ctx.cellValue(sheet, cellKey(r, c)));
    out.push(row);
  }
  return out;
}
function namedRangeValue(env: Env, name: string): any {
  const nr = (env.ctx.workbook.namedRanges ?? []).find(
    (n: any) => n.name.toLowerCase() === name.toLowerCase() && (!n.scopeSheetId || n.scopeSheetId === env.ctx.sheet.id),
  );
  if (!nr) return undefined;
  const ref = String(nr.reference).trim();
  const m = /^(?:'((?:[^']|'')+)'|([A-Za-z_][\w ]*))!(\$?[A-Za-z]+\$?\d+)(?::(\$?[A-Za-z]+\$?\d+))?$/.exec(ref)
    ?? /^()()(\$?[A-Za-z]+\$?\d+)(?::(\$?[A-Za-z]+\$?\d+))?$/.exec(ref);
  if (!m) return '#REF!';
  const sheetName = (m[1] ?? m[2])?.replace(/''/g, "'");
  const start = m[3].replace(/\$/g, '').toUpperCase();
  if (!m[4]) {
    const sheet = sheetByName(env.ctx, sheetName);
    return sheet ? env.ctx.cellValue(sheet, start) : '#REF!';
  }
  return rangeMatrix(env.ctx, sheetName, start, m[4].replace(/\$/g, '').toUpperCase());
}

function evalNode(node: Node, env: Env): any {
  switch (node.kind) {
    case 'literal': return node.value;
    case 'arrayConst': {
      const width = Math.max(...node.rows.map((r: Node[]) => r.length));
      return node.rows.map((row: Node[]) => {
        const vals = row.map((n) => {
          const v = evalNode(n, env);
          return isMatrix(v) ? v[0]?.[0] : v;
        });
        while (vals.length < width) vals.push('#N/A');
        return vals;
      });
    }
    case 'ref': {
      const sheet = sheetByName(env.ctx, node.sheetName);
      if (!sheet) return '#REF!';
      if (node.spill) {
        const arr = env.ctx.spillArray(sheet, node.key);
        return arr ?? '#REF!';
      }
      return env.ctx.cellValue(sheet, node.key);
    }
    case 'range': return rangeMatrix(env.ctx, node.sheetName, node.startKey, node.endKey);
    case 'name': {
      if (env.vars.has(node.name.toLowerCase())) return env.vars.get(node.name.toLowerCase());
      const v = namedRangeValue(env, node.name);
      return v === undefined ? '#NAME?' : v;
    }
    case 'percent': return mapScalar(evalNode(node.arg, env), (x) => {
      const n = numOrErr(x);
      return typeof n === 'string' ? n : n / 100;
    });
    case 'unary': return mapScalar(evalNode(node.arg, env), (x) => {
      const n = numOrErr(x);
      return typeof n === 'string' ? n : node.op === '-' ? -n : n;
    });
    case 'bin': {
      const a = evalNode(node.left, env);
      const b = evalNode(node.right, env);
      return broadcast(a, b, (x, y) => applyBinary(node.op, x, y));
    }
    case 'call': return evalCall(node, env);
    default: return '#VALUE!';
  }
}
function applyBinary(op: string, x: any, y: any): any {
  if (isErr(x)) return x;
  if (isErr(y)) return y;
  if (op === '&') return toStr(x) + toStr(y);
  if (['=', '<>', '<', '>', '<=', '>='].includes(op)) {
    const nx = toNum(x), ny = toNum(y);
    const bothNum = Number.isFinite(nx) && Number.isFinite(ny)
      && !(typeof x === 'string' && x.trim() === '') && !(typeof y === 'string' && y.trim() === '')
      && typeof x !== 'boolean' && typeof y !== 'boolean'
      && !(typeof x === 'string' && Number.isNaN(Number(x))) && !(typeof y === 'string' && Number.isNaN(Number(y)));
    let cmp: number;
    if (bothNum) cmp = nx < ny ? -1 : nx > ny ? 1 : 0;
    else {
      const sx = toStr(x).toLowerCase(), sy = toStr(y).toLowerCase();
      cmp = sx < sy ? -1 : sx > sy ? 1 : 0;
    }
    switch (op) {
      case '=': return cmp === 0;
      case '<>': return cmp !== 0;
      case '<': return cmp < 0;
      case '>': return cmp > 0;
      case '<=': return cmp <= 0;
      default: return cmp >= 0;
    }
  }
  const a = numOrErr(x), b = numOrErr(y);
  if (typeof a === 'string') return a;
  if (typeof b === 'string') return b;
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b === 0 ? '#DIV/0!' : a / b;
    case '^': return Math.pow(a, b);
    default: return '#VALUE!';
  }
}

const AGGREGATES = new Set(['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'COUNTA', 'PRODUCT', 'SUMSQ', 'MEDIAN', 'MODE', 'MODE.SNGL', 'STDEV', 'STDEVP', 'STDEV.S', 'STDEV.P', 'VAR', 'VARP', 'VAR.S', 'VAR.P', 'AVERAGEA', 'MAXA', 'MINA', 'GEOMEAN', 'HARMEAN', 'COUNTUNIQUE', 'SUMPRODUCT']);

function evalCall(node: Node, env: Env): any {
  const name: string = node.name;
  const argNodes: (Node | null)[] = node.args;
  const ev = (i: number, fallback: any = null) => (argNodes[i] ? evalNode(argNodes[i]!, env) : fallback);
  const evAll = () => argNodes.map((a) => (a ? evalNode(a, env) : null));

  // lazy / special forms
  if (name === 'LET') {
    if (argNodes.length < 3 || argNodes.length % 2 === 0) return '#VALUE!';
    const vars = new Map(env.vars);
    for (let i = 0; i + 1 < argNodes.length - 1; i += 2) {
      const nameNode = argNodes[i];
      if (!nameNode || nameNode.kind !== 'name') return '#VALUE!';
      vars.set(nameNode.name.toLowerCase(), evalNode(argNodes[i + 1]!, { ...env, vars }));
    }
    return evalNode(argNodes[argNodes.length - 1]!, { ...env, vars });
  }
  if (name === 'IF') {
    const cond = ev(0, false);
    if (isMatrix(cond)) {
      const t = ev(1), f = argNodes[2] ? ev(2) : false;
      return broadcast(cond, t, (c, tv) => (toBool(c) ? tv : undefined)).map((row: any[], r: number) =>
        row.map((v: any, c: number) => {
          if (toBool(matrixOf(cond)[Math.min(r, matrixOf(cond).length - 1)][Math.min(c, (matrixOf(cond)[0]?.length ?? 1) - 1)])) return v;
          const mf = matrixOf(f);
          return mf[Math.min(r, mf.length - 1)][Math.min(c, (mf[0]?.length ?? 1) - 1)];
        }));
    }
    if (isErr(cond)) return cond;
    return toBool(cond) ? ev(1) : argNodes[2] ? ev(2) : false;
  }
  if (name === 'IFS') {
    for (let i = 0; i + 1 < argNodes.length; i += 2) {
      const c = ev(i, false);
      if (!isMatrix(c) && toBool(c)) return ev(i + 1);
    }
    return '#N/A';
  }
  if (name === 'IFERROR' || name === 'IFNA') {
    let v: any;
    try { v = ev(0); } catch { v = '#VALUE!'; }
    const isBad = (x: any) => (name === 'IFNA' ? x === '#N/A' : isErr(x));
    if (isMatrix(v)) {
      if (!v.flat().some(isBad)) return v;
      const fb = ev(1, '');
      return broadcast(v, fb, (x, y) => (isBad(x) ? y : x));
    }
    return isBad(v) ? ev(1, '') : v;
  }
  if (name === 'CHOOSE') {
    const idx = Math.trunc(toNum(ev(0, 0)));
    return idx >= 1 && idx < argNodes.length ? ev(idx) : '#VALUE!';
  }
  if (name === 'SWITCH') {
    const expr = ev(0);
    for (let i = 1; i + 1 < argNodes.length; i += 2) {
      if (String(ev(i) ?? '').toLowerCase() === String(expr ?? '').toLowerCase()) return ev(i + 1);
    }
    return argNodes.length % 2 === 0 && argNodes.length > 2 ? ev(argNodes.length - 1) : '#N/A';
  }
  if (name === 'AND' || name === 'OR' || name === 'XOR') {
    const vals = evAll().flatMap((v) => flatten(v));
    const bools = vals.filter((v) => v !== null && v !== undefined && v !== '').map(toBool);
    if (!bools.length) return '#VALUE!';
    if (name === 'AND') return bools.every(Boolean);
    if (name === 'OR') return bools.some(Boolean);
    return bools.filter(Boolean).length % 2 === 1;
  }
  if (name === 'NOT') return mapScalar(ev(0, false), (x) => (isErr(x) ? x : !toBool(x)));

  if (AGGREGATES.has(name)) return aggregate(name, evAll());
  if (name === 'HOUR' || name === 'MINUTE' || name === 'SECOND') {
    return mapScalar(ev(0), (x) => {
      let h: number, m: number, s: number;
      if (typeof x === 'number') {
        const total = Math.round(((x % 1) + 1) % 1 * 86400);
        h = Math.floor(total / 3600); m = Math.floor(total % 3600 / 60); s = total % 60;
      } else {
        const d = parseDateVal(x) ?? (() => { const mm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(x ?? '')); return mm ? new Date(Date.UTC(1970, 0, 1, Number(mm[1]), Number(mm[2]), Number(mm[3] ?? 0))) : null; })();
        if (!d) return '#VALUE!';
        h = d.getUTCHours(); m = d.getUTCMinutes(); s = d.getUTCSeconds();
      }
      return name === 'HOUR' ? h : name === 'MINUTE' ? m : s;
    });
  }

  const extra = evalExtraFunction(name, argNodes, env, ev, evAll);
  if (extra !== undefined) return extra;

  // Workbook custom functions: formula bodies with parameters, evaluated by
  // this same sandboxed engine (no JS eval). Depth-capped; a body may call
  // built-ins, other custom functions, ranges and named ranges.
  const custom = (env.ctx.workbook.customFunctions ?? []).find(
    (f: any) => typeof f?.name === 'string' && f.name.toUpperCase() === name,
  );
  if (custom) {
    const depth = env.ctx.customDepth ?? 0;
    if (depth >= 32) return '#CALC!';
    const params: string[] = Array.isArray(custom.params) ? custom.params.slice(0, 16) : [];
    if (argNodes.length > params.length) return '#VALUE!';
    const vars = new Map<string, any>();
    params.forEach((param, i) => vars.set(String(param).toLowerCase(), argNodes[i] ? ev(i) : null));
    try {
      const bodyNode = parseFormula(String(custom.body ?? ''));
      return evalNode(bodyNode, { ctx: { ...env.ctx, customDepth: depth + 1 }, vars, src: String(custom.body ?? '') });
    } catch {
      return '#VALUE!';
    }
  }


  // legacy delegation, broadcasting over matrix arguments element-wise
  const values = evAll();
  const computedMatrix = values.some((v, i) => isMatrix(v) && argNodes[i] && !['range', 'ref', 'name'].includes(argNodes[i]!.kind));
  if (!computedMatrix) {
    return env.ctx.legacy('=' + env.src.slice(node.start, node.end));
  }
  const rows = Math.max(...values.map((v) => matrixOf(v).length));
  const cols = Math.max(...values.map((v) => matrixOf(v)[0]?.length ?? 1));
  const literal = (v: any) => (typeof v === 'string' && !isErr(v) ? `"${String(v).replace(/"/g, '""')}"` : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v === null || v === undefined ? '""' : String(v));
  const out: any[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: any[] = [];
    for (let c = 0; c < cols; c++) {
      let text = env.src.slice(node.start, node.end);
      // replace arg spans (right to left) with element literals
      const spans = argNodes.map((a, i) => ({ a, i })).filter((x) => x.a).sort((x, y) => y.a!.start - x.a!.start);
      for (const { a, i } of spans) {
        const m = matrixOf(values[i]);
        const v = m[Math.min(r, m.length - 1)][Math.min(c, (m[0]?.length ?? 1) - 1)];
        text = text.slice(0, a!.start - node.start) + literal(v) + text.slice(a!.end - node.start);
      }
      try { row.push(env.ctx.legacy('=' + text)); } catch { row.push('#VALUE!'); }
    }
    out.push(row);
  }
  return out;
}

function aggregate(name: string, values: any[]): any {
  if (name === 'SUMPRODUCT') {
    const mats = values.map(matrixOf);
    const rows = Math.max(...mats.map((m) => m.length));
    const cols = Math.max(...mats.map((m) => m[0]?.length ?? 1));
    let total = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      let p = 1;
      for (const m of mats) p *= toNum(m[Math.min(r, m.length - 1)]?.[Math.min(c, (m[0]?.length ?? 1) - 1)]) || 0;
      total += p;
    }
    return total;
  }
  const flat = values.flatMap((v) => flatten(v));
  const nums = numsOf(values);
  switch (name) {
    case 'SUM': return nums.reduce((a, b) => a + b, 0);
    case 'AVERAGE': return nums.length ? mean(nums) : 0;
    case 'MIN': return nums.length ? Math.min(...nums) : 0;
    case 'MAX': return nums.length ? Math.max(...nums) : 0;
    case 'COUNT': return nums.length;
    case 'COUNTA': return flat.filter((v) => v !== null && v !== undefined && v !== '').length;
    case 'PRODUCT': return nums.length ? nums.reduce((a, b) => a * b, 1) : 0;
    case 'SUMSQ': return nums.reduce((a, b) => a + b * b, 0);
    case 'MEDIAN': {
      if (!nums.length) return '#NUM!';
      const s = [...nums].sort((a, b) => a - b), mid = Math.floor(s.length / 2);
      return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    }
    case 'MODE': case 'MODE.SNGL': {
      const freq = new Map<number, number>();
      for (const n of nums) freq.set(n, (freq.get(n) ?? 0) + 1);
      let best: number | undefined, bestCount = 1;
      for (const [n, c] of freq) if (c > bestCount) { best = n; bestCount = c; }
      return best === undefined ? '#N/A' : best;
    }
    case 'STDEV': case 'STDEV.S': return nums.length < 2 ? '#DIV/0!' : Math.sqrt(variance(nums, false));
    case 'STDEVP': case 'STDEV.P': return nums.length < 1 ? '#DIV/0!' : Math.sqrt(variance(nums, true));
    case 'VAR': case 'VAR.S': return nums.length < 2 ? '#DIV/0!' : variance(nums, false);
    case 'VARP': case 'VAR.P': return nums.length < 1 ? '#DIV/0!' : variance(nums, true);
    case 'AVERAGEA': return flat.length ? flat.reduce((s, v) => s + (typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : 0), 0) / flat.length : 0;
    case 'MAXA': case 'MINA': {
      const ns = flat.map((v) => (typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : 0));
      return ns.length ? (name === 'MAXA' ? Math.max(...ns) : Math.min(...ns)) : 0;
    }
    case 'GEOMEAN': return nums.length && nums.every((n) => n > 0) ? Math.exp(mean(nums.map(Math.log))) : '#NUM!';
    case 'HARMEAN': return nums.length && nums.every((n) => n > 0) ? nums.length / nums.reduce((s, n) => s + 1 / n, 0) : '#NUM!';
    case 'COUNTUNIQUE': return new Set(flat.filter((v) => v !== null && v !== undefined && v !== '').map((v) => String(v).toLowerCase())).size;
    default: return '#VALUE!';
  }
}

/** Evaluate a formula body (without leading =). Returns scalar or any[][]. */
export function evaluateFormulaBody(body: string, ctx: FormulaContext): any {
  const node = parseFormula(body);
  return evalNode(node, { ctx, vars: new Map(), src: body });
}

/* ---------------- extended function library ---------------- */
function evalExtraFunction(
  name: string,
  argNodes: (Node | null)[],
  env: Env,
  ev: (i: number, fallback?: any) => any,
  evAll: () => any[],
): any {
  const ctx = env.ctx;
  const n = (i: number, def = 0) => { const v = ev(i, def); return isMatrix(v) ? toNum(v[0]?.[0]) : toNum(v); };
  const s = (i: number, def = '') => { const v = ev(i, def); return toStr(isMatrix(v) ? v[0]?.[0] : v); };
  const b = (i: number, def = false) => { const v = ev(i, def); return toBool(isMatrix(v) ? v[0]?.[0] : v); };
  const mat = (i: number) => matrixOf(ev(i));
  const has = (i: number) => argNodes[i] != null;
  const scalarMap = (i: number, fn: (x: any) => any) => mapScalar(ev(i), fn);

  /* ----- text ----- */
  switch (name) {
    case 'REPLACE': {
      const text = s(0), start = Math.trunc(n(1)), count = Math.trunc(n(2)), repl = s(3);
      if (start < 1 || count < 0) return '#VALUE!';
      return text.slice(0, start - 1) + repl + text.slice(start - 1 + count);
    }
    case 'UNICHAR': return scalarMap(0, (x) => { const c = Math.trunc(toNum(x)); return c >= 1 && c <= 0x10ffff ? String.fromCodePoint(c) : '#VALUE!'; });
    case 'UNICODE': return scalarMap(0, (x) => { const t = toStr(x); return t ? t.codePointAt(0)! : '#VALUE!'; });
    case 'FIXED': {
      const dec = has(1) ? Math.trunc(n(1)) : 2;
      return scalarMap(0, (x) => {
        const v = toNum(x); if (!Number.isFinite(v)) return '#VALUE!';
        const fixed = Math.abs(v).toFixed(Math.max(0, dec));
        const [int, frac] = fixed.split('.');
        const grouped = b(2) ? int : int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return `${v < 0 ? '-' : ''}${grouped}${frac ? '.' + frac : ''}`;
      });
    }
    case 'DOLLAR': {
      const dec = has(1) ? Math.trunc(n(1)) : 2;
      return scalarMap(0, (x) => {
        const v = toNum(x); if (!Number.isFinite(v)) return '#VALUE!';
        const fixed = Math.abs(v).toFixed(Math.max(0, dec));
        const [int, frac] = fixed.split('.');
        const body = `$${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${frac ? '.' + frac : ''}`;
        return v < 0 ? `(${body})` : body;
      });
    }
    case 'NUMBERVALUE': {
      const decSep = has(1) ? s(1) : '.', grpSep = has(2) ? s(2) : ',';
      return scalarMap(0, (x) => {
        let t = toStr(x).trim().replace(/\s/g, '');
        let pct = 0;
        while (t.endsWith('%')) { pct++; t = t.slice(0, -1); }
        if (grpSep) t = t.split(grpSep).join('');
        if (decSep && decSep !== '.') t = t.split(decSep).join('.');
        const v = Number(t);
        return t !== '' && Number.isFinite(v) ? v / 100 ** pct : '#VALUE!';
      });
    }
    case 'VALUETOTEXT': {
      const strict = n(1) === 1;
      return scalarMap(0, (x) => (strict && typeof x === 'string' ? `"${x}"` : toStr(x)));
    }
    case 'REGEXTEST': case 'REGEXEXTRACT': case 'REGEXREPLACE': {
      const pattern = s(1);
      const caseInsensitive = name === 'REGEXREPLACE' ? n(4) === 1 : n(2) === 1 || (name === 'REGEXEXTRACT' && n(3) === 1);
      let re: RegExp;
      try { re = new RegExp(pattern, caseInsensitive ? 'gi' : 'g'); } catch { return '#VALUE!'; }
      if (name === 'REGEXTEST') return scalarMap(0, (x) => { re.lastIndex = 0; return re.test(toStr(x)); });
      if (name === 'REGEXEXTRACT') {
        const text = s(0), mode = Math.trunc(n(2));
        const matches = [...text.matchAll(re)];
        if (!matches.length) return '#N/A';
        if (mode === 1) return matches.map((m) => [m[0]]);
        if (mode === 2) return [matches[0].slice(1).map((g) => g ?? '')];
        return matches[0][0];
      }
      const text = s(0), repl = s(2), occurrence = Math.trunc(n(3));
      if (!occurrence) return text.replace(re, repl);
      let seen = 0;
      return text.replace(re, (m, ...rest) => {
        seen++;
        if (seen !== occurrence) return m;
        // expand $1..$9 and $& in replacement for this match
        const groups = rest.slice(0, -2);
        return repl.replace(/\$(\$|&|\d)/g, (_all, g) => (g === '$' ? '$' : g === '&' ? m : String(groups[Number(g) - 1] ?? '')));
      });
    }
    case 'LEFTB': case 'RIGHTB': case 'MIDB': case 'LENB': case 'FINDB': case 'SEARCHB': {
      const byteLen = (t: string) => [...t].reduce((sum, ch) => sum + (ch.codePointAt(0)! > 0xff ? 2 : 1), 0);
      const takeBytes = (t: string, count: number, fromEnd = false) => {
        const chars = [...t];
        if (fromEnd) chars.reverse();
        let used = 0; const out: string[] = [];
        for (const ch of chars) {
          const w = ch.codePointAt(0)! > 0xff ? 2 : 1;
          if (used + w > count) break;
          used += w; out.push(ch);
        }
        return (fromEnd ? out.reverse() : out).join('');
      };
      if (name === 'LENB') return byteLen(s(0));
      if (name === 'LEFTB') return takeBytes(s(0), Math.max(0, Math.trunc(n(1, 1))));
      if (name === 'RIGHTB') return takeBytes(s(0), Math.max(0, Math.trunc(n(1, 1))), true);
      if (name === 'MIDB') {
        const text = s(0); let start = Math.max(1, Math.trunc(n(1))), count = Math.max(0, Math.trunc(n(2)));
        let skipped = 0, idx = 0;
        for (const ch of text) { if (skipped >= start - 1) break; skipped += ch.codePointAt(0)! > 0xff ? 2 : 1; idx += ch.length; }
        return takeBytes(text.slice(idx), count);
      }
      const needle = s(0), hay = s(1), start = Math.max(1, Math.trunc(n(2, 1)));
      const idx = name === 'FINDB' ? hay.indexOf(needle, start - 1) : hay.toLowerCase().indexOf(needle.toLowerCase(), start - 1);
      return idx < 0 ? '#VALUE!' : byteLen(hay.slice(0, idx)) + 1;
    }
    case 'ENCODEURL': return scalarMap(0, (x) => encodeURIComponent(toStr(x)));
    case 'HYPERLINK': return has(1) ? s(1) : s(0);
    case 'TEXTSPLIT': {
      const text = s(0);
      const colDelims = flatten(ev(1)).map(toStr).filter(Boolean);
      const rowDelims = has(2) ? flatten(ev(2)).map(toStr).filter(Boolean) : [];
      const ignoreEmpty = b(3);
      if (!colDelims.length && !rowDelims.length) return '#VALUE!';
      const splitBy = (t: string, delims: string[]) => {
        if (!delims.length) return [t];
        const re = new RegExp(delims.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'));
        return t.split(re);
      };
      const rowParts = splitBy(text, rowDelims);
      let rows = rowParts.map((r) => splitBy(r, colDelims));
      if (ignoreEmpty) rows = rows.map((r) => r.filter((c) => c !== '')).filter((r) => r.length);
      const width = Math.max(1, ...rows.map((r) => r.length));
      return rows.map((r) => { const out = r.map((c) => (c !== '' && Number.isFinite(Number(c)) ? Number(c) : c)); while (out.length < width) out.push('#N/A'); return out; });
    }
  }

  /* ----- date & time ----- */
  switch (name) {
    case 'TIMEVALUE': return scalarMap(0, (x) => {
      const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(toStr(x));
      if (!m) return '#VALUE!';
      let h = Number(m[1]);
      if (m[4]) { if (/PM/i.test(m[4]) && h < 12) h += 12; if (/AM/i.test(m[4]) && h === 12) h = 0; }
      return (h * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0)) / 86400;
    });
    case 'YEARFRAC': {
      const a = parseDateVal(ev(0)), c = parseDateVal(ev(1));
      if (!a || !c) return '#VALUE!';
      return Math.abs(yearFrac(a, c, Math.trunc(n(2))));
    }
    case 'DAYS360': {
      const a = parseDateVal(ev(0)), c = parseDateVal(ev(1));
      if (!a || !c) return '#VALUE!';
      return days360(a, c, b(2));
    }
    case 'NETWORKDAYS.INTL': case 'WORKDAY.INTL': {
      const weekendSet = (spec: any): Set<number> => {
        // returns JS day numbers (0=Sun..6=Sat) that are weekend
        if (typeof spec === 'string' && /^[01]{7}$/.test(spec)) {
          const out = new Set<number>();
          [...spec].forEach((ch, i) => { if (ch === '1') out.add((i + 1) % 7); }); // Mon..Sun
          return out;
        }
        const code = Math.trunc(toNum(spec ?? 1));
        const map: Record<number, number[]> = {
          1: [0, 6], 2: [0, 1], 3: [1, 2], 4: [2, 3], 5: [3, 4], 6: [4, 5], 7: [5, 6],
          11: [0], 12: [1], 13: [2], 14: [3], 15: [4], 16: [5], 17: [6],
        };
        return new Set(map[code] ?? [0, 6]);
      };
      const holidays = new Set<string>();
      const holIdx = name === 'NETWORKDAYS.INTL' ? 3 : 3;
      if (has(holIdx)) for (const v of flatten(ev(holIdx))) { const d = parseDateVal(v); if (d) holidays.add(isoDate(d)); }
      const weekend = weekendSet(has(2) ? ev(2) : 1);
      const isWork = (d: Date) => !weekend.has(d.getUTCDay()) && !holidays.has(isoDate(d));
      if (name === 'NETWORKDAYS.INTL') {
        const a = parseDateVal(ev(0)), c = parseDateVal(ev(1));
        if (!a || !c) return '#VALUE!';
        const step = c >= a ? 1 : -1;
        let count = 0;
        for (let t = a.getTime(); step > 0 ? t <= c.getTime() : t >= c.getTime(); t += step * 86400000) {
          if (isWork(new Date(t))) count += step;
        }
        return count;
      }
      const a = parseDateVal(ev(0));
      if (!a) return '#VALUE!';
      let days = Math.trunc(n(1));
      const step = days >= 0 ? 1 : -1;
      const out = new Date(a);
      while (days !== 0) {
        out.setUTCDate(out.getUTCDate() + step);
        if (isWork(out)) days -= step;
      }
      return isoDate(out);
    }
  }

  /* ----- lookup & dynamic arrays ----- */
  switch (name) {
    case 'LOOKUP': {
      const needle = ev(0);
      const lookup = mat(1);
      const result = has(2) ? mat(2) : null;
      const vector = lookup.length === 1 ? lookup[0] : lookup.map((r) => r[0]);
      let idx = -1;
      for (let i = 0; i < vector.length; i++) {
        const v = vector[i];
        const cmp = typeof v === 'number' && typeof needle === 'number'
          ? Math.sign(v - needle)
          : String(v ?? '').toLowerCase() < String(needle ?? '').toLowerCase() ? -1
            : String(v ?? '').toLowerCase() > String(needle ?? '').toLowerCase() ? 1 : 0;
        if (cmp <= 0) idx = i;
      }
      if (idx < 0) return '#N/A';
      if (result) {
        const rv = result.length === 1 ? result[0] : result.map((r) => r[0]);
        return rv[idx] ?? '#N/A';
      }
      // array form: return from last column/row
      if (lookup[0].length >= lookup.length) return lookup[lookup.length - 1][idx];
      return lookup[idx][lookup[0].length - 1];
    }
    case 'XMATCH': {
      const needle = ev(0);
      const arr = flatten(ev(1));
      const matchMode = Math.trunc(n(3)), searchMode = Math.trunc(n(4, 1));
      const eq = (v: any) => matchMode === 2
        ? criterionMatch(v, needle)
        : String(v ?? '').toLowerCase() === String(needle ?? '').toLowerCase()
          || (typeof v === 'number' && typeof needle === 'number' && v === needle);
      const order = arr.map((_, i) => i);
      if (searchMode === -1) order.reverse();
      for (const i of order) if (eq(arr[i])) return i + 1;
      if (matchMode === -1 || matchMode === 1) {
        let best = -1;
        arr.forEach((v, i) => {
          const nv = toNum(v), nn = toNum(needle);
          if (!Number.isFinite(nv) || !Number.isFinite(nn)) return;
          if (matchMode === -1 && nv < nn && (best < 0 || nv > toNum(arr[best]) || (nv === toNum(arr[best]) && searchMode === -1))) best = i;
          if (matchMode === 1 && nv > nn && (best < 0 || nv < toNum(arr[best]) || (nv === toNum(arr[best]) && searchMode === -1))) best = i;
        });
        if (best >= 0) return best + 1;
      }
      return has(2) ? ev(2) : '#N/A';
    }
    case 'OFFSET': {
      const refNode = argNodes[0];
      if (!refNode || (refNode.kind !== 'ref' && refNode.kind !== 'range')) return '#VALUE!';
      const sheet = sheetByName(ctx, refNode.sheetName);
      if (!sheet) return '#REF!';
      const startKey = refNode.kind === 'ref' ? refNode.key : refNode.startKey;
      const p = parseRefKey(startKey);
      if (!p) return '#REF!';
      const row = p.row + Math.trunc(n(1)), col = p.col + Math.trunc(n(2));
      if (row < 0 || col < 0) return '#REF!';
      const height = has(3) ? Math.trunc(n(3)) : 1;
      const width = has(4) ? Math.trunc(n(4)) : 1;
      if (height === 1 && width === 1) return ctx.cellValue(sheet, cellKey(row, col));
      return rangeMatrix(ctx, refNode.sheetName, cellKey(row, col), cellKey(row + height - 1, col + width - 1));
    }
    case 'FILTER': {
      const data = mat(0);
      const include = mat(1);
      const byRow = include.length === data.length;
      const kept = byRow
        ? data.filter((_, i) => toBool(include[i][0]))
        : data.map((row) => row.filter((_, c) => toBool(include[0][c])));
      if (!kept.length || (kept[0]?.length ?? 0) === 0) return has(2) ? ev(2) : '#CALC!';
      return kept;
    }
    case 'SORT': {
      const data = mat(0).map((r) => [...r]);
      const sortIndex = Math.max(1, Math.trunc(n(1, 1))) - 1;
      const order = n(2, 1) < 0 ? -1 : 1;
      const byCol = b(3);
      const cmpVal = (x: any, y: any) => {
        const bx = x === null || x === undefined || x === '', by = y === null || y === undefined || y === '';
        if (bx && by) return 0;
        if (bx) return 1;
        if (by) return -1;
        if (typeof x === 'number' && typeof y === 'number') return (x - y) * order;
        return String(x).toLowerCase().localeCompare(String(y).toLowerCase()) * order;
      };
      if (byCol) {
        const idx = data[0].map((_, c) => c).sort((c1, c2) => cmpVal(data[sortIndex]?.[c1], data[sortIndex]?.[c2]));
        return data.map((row) => idx.map((c) => row[c]));
      }
      return data.sort((r1, r2) => cmpVal(r1[sortIndex], r2[sortIndex]));
    }
    case 'SORTBY': {
      const data = mat(0);
      const keys: { values: any[]; order: number }[] = [];
      for (let i = 1; i < argNodes.length; i += 2) {
        keys.push({ values: flatten(ev(i)), order: has(i + 1) && n(i + 1, 1) < 0 ? -1 : 1 });
      }
      const idx = data.map((_, i) => i).sort((a, c) => {
        for (const k of keys) {
          const x = k.values[a], y = k.values[c];
          const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').toLowerCase().localeCompare(String(y ?? '').toLowerCase());
          if (d) return d * k.order;
        }
        return 0;
      });
      return idx.map((i) => [...data[i]]);
    }
    case 'UNIQUE': {
      const data = mat(0);
      const byCol = b(1), exactlyOnce = b(2);
      const items = byCol
        ? data[0].map((_, c) => data.map((r) => r[c]))
        : data;
      const keyOf = (row: any[]) => row.map((v) => `${typeof v}:${String(v ?? '').toLowerCase()}`).join('');
      const counts = new Map<string, number>();
      items.forEach((row) => counts.set(keyOf(row), (counts.get(keyOf(row)) ?? 0) + 1));
      const seen = new Set<string>();
      const kept = items.filter((row) => {
        const k = keyOf(row);
        if (exactlyOnce) return counts.get(k) === 1;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      if (!kept.length) return '#CALC!';
      return byCol ? kept[0].map((_, r) => kept.map((col) => col[r])) : kept.map((r) => [...r]);
    }
    case 'SEQUENCE': {
      const rows = Math.trunc(n(0)), cols = has(1) ? Math.trunc(n(1)) : 1;
      const start = has(2) ? n(2) : 1, step = has(3) ? n(3) : 1;
      if (rows < 1 || cols < 1 || rows * cols > 100000) return '#VALUE!';
      return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => start + (r * cols + c) * step));
    }
    case 'RANDARRAY': {
      const rows = has(0) ? Math.trunc(n(0)) : 1, cols = has(1) ? Math.trunc(n(1)) : 1;
      const min = has(2) ? n(2) : 0, max = has(3) ? n(3) : 1, whole = b(4);
      if (rows < 1 || cols < 1 || max < min) return '#VALUE!';
      return Array.from({ length: rows }, () => Array.from({ length: cols }, () =>
        whole ? Math.floor(min + Math.random() * (Math.floor(max) - Math.ceil(min) + 1)) : min + Math.random() * (max - min)));
    }
    case 'TAKE': case 'DROP': {
      const data = mat(0);
      const rowsArg = Math.trunc(n(1));
      const colsArg = has(2) ? Math.trunc(n(2)) : null;
      let rows: any[][];
      if (name === 'TAKE') rows = rowsArg >= 0 ? data.slice(0, rowsArg) : data.slice(rowsArg);
      else rows = rowsArg >= 0 ? data.slice(rowsArg) : data.slice(0, data.length + rowsArg);
      if (colsArg !== null) {
        rows = rows.map((row) => name === 'TAKE'
          ? (colsArg >= 0 ? row.slice(0, colsArg) : row.slice(colsArg))
          : (colsArg >= 0 ? row.slice(colsArg) : row.slice(0, row.length + colsArg)));
      }
      return rows.length && rows[0].length ? rows.map((r) => [...r]) : '#CALC!';
    }
    case 'HSTACK': case 'VSTACK': {
      const mats = evAll().map(matrixOf);
      if (name === 'VSTACK') {
        const width = Math.max(...mats.map((m) => m[0]?.length ?? 0));
        return mats.flatMap((m) => m.map((row) => { const out = [...row]; while (out.length < width) out.push('#N/A'); return out; }));
      }
      const height = Math.max(...mats.map((m) => m.length));
      return Array.from({ length: height }, (_, r) =>
        mats.flatMap((m) => (m[r] ? [...m[r]] : Array(m[0]?.length ?? 1).fill('#N/A'))));
    }
    case 'TOROW': case 'TOCOL': {
      const data = mat(0);
      const ignore = Math.trunc(n(1));
      const scanByCol = b(2);
      let vals: any[] = [];
      if (scanByCol) { for (let c = 0; c < (data[0]?.length ?? 0); c++) for (let r = 0; r < data.length; r++) vals.push(data[r][c]); }
      else vals = data.flat();
      if (ignore === 1 || ignore === 3) vals = vals.filter((v) => v !== null && v !== undefined && v !== '');
      if (ignore === 2 || ignore === 3) vals = vals.filter((v) => !isErr(v));
      return name === 'TOROW' ? [vals] : vals.map((v) => [v]);
    }
    case 'WRAPROWS': case 'WRAPCOLS': {
      const vals = flatten(ev(0));
      const count = Math.trunc(n(1));
      if (count < 1) return '#VALUE!';
      const pad = has(2) ? ev(2) : '#N/A';
      if (name === 'WRAPROWS') {
        const rows: any[][] = [];
        for (let i = 0; i < vals.length; i += count) {
          const row = vals.slice(i, i + count);
          while (row.length < count) row.push(pad);
          rows.push(row);
        }
        return rows;
      }
      const rowCount = Math.ceil(vals.length / count);
      return Array.from({ length: rowCount }, (_, r) =>
        Array.from({ length: count }, (_, c) => vals[c * rowCount + r] ?? pad));
    }
    case 'CHOOSECOLS': case 'CHOOSEROWS': {
      const data = mat(0);
      const picks = argNodes.slice(1).flatMap((_, i) => flatten(ev(i + 1))).map((v) => Math.trunc(toNum(v)));
      const size = name === 'CHOOSECOLS' ? (data[0]?.length ?? 0) : data.length;
      const idx = picks.map((p) => (p > 0 ? p - 1 : size + p));
      if (idx.some((i) => i < 0 || i >= size)) return '#VALUE!';
      return name === 'CHOOSECOLS'
        ? data.map((row) => idx.map((c) => row[c]))
        : idx.map((r) => [...data[r]]);
    }
    case 'TRANSPOSE': {
      const data = mat(0);
      return (data[0] ?? []).map((_, c) => data.map((row) => row[c] ?? null));
    }
    case 'MMULT': case 'MINVERSE': case 'MDETERM': case 'MUNIT': {
      if (name === 'MUNIT') {
        const dim = Math.trunc(n(0));
        if (dim < 1 || dim > 100) return '#VALUE!';
        return Array.from({ length: dim }, (_, r) => Array.from({ length: dim }, (_, c) => (r === c ? 1 : 0)));
      }
      const a = mat(0).map((row) => row.map(toNum));
      if (a.some((row) => row.some((v) => !Number.isFinite(v)))) return '#VALUE!';
      if (name === 'MMULT') {
        const bm = mat(1).map((row) => row.map(toNum));
        if ((a[0]?.length ?? 0) !== bm.length) return '#VALUE!';
        return a.map((row) => (bm[0] ?? []).map((_, c) => row.reduce((sum, v, k) => sum + v * bm[k][c], 0)));
      }
      const dim = a.length;
      if (dim === 0 || a.some((row) => row.length !== dim)) return '#VALUE!';
      // Gauss-Jordan with partial pivoting
      const aug = a.map((row, r) => [...row, ...Array.from({ length: dim }, (_, c) => (r === c ? 1 : 0))]);
      let det = 1;
      for (let col = 0; col < dim; col++) {
        let pivot = col;
        for (let r = col + 1; r < dim; r++) if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
        if (Math.abs(aug[pivot][col]) < 1e-12) return name === 'MDETERM' ? 0 : '#NUM!';
        if (pivot !== col) { [aug[col], aug[pivot]] = [aug[pivot], aug[col]]; det = -det; }
        det *= aug[col][col];
        const div = aug[col][col];
        aug[col] = aug[col].map((v) => v / div);
        for (let r = 0; r < dim; r++) {
          if (r === col) continue;
          const factor = aug[r][col];
          if (factor) aug[r] = aug[r].map((v, c) => v - factor * aug[col][c]);
        }
      }
      return name === 'MDETERM' ? det : aug.map((row) => row.slice(dim));
    }
  }
  return evalExtraFunction2(name, argNodes, env, ev, evAll);
}

function evalExtraFunction2(
  name: string,
  argNodes: (Node | null)[],
  env: Env,
  ev: (i: number, fallback?: any) => any,
  evAll: () => any[],
): any {
  const n = (i: number, def = 0) => { const v = ev(i, def); return isMatrix(v) ? toNum(v[0]?.[0]) : toNum(v); };
  const b = (i: number, def = false) => { const v = ev(i, def); return toBool(isMatrix(v) ? v[0]?.[0] : v); };
  const has = (i: number) => argNodes[i] != null;
  const allNums = () => numsOf(evAll());
  const sorted = () => [...numsOf([ev(0)])].sort((a, c) => a - c);

  /* ----- statistical ----- */
  switch (name) {
    case 'AVERAGEIFS': {
      const target = flatten(ev(0));
      const pairs: { values: any[]; crit: any }[] = [];
      for (let i = 1; i + 1 < argNodes.length; i += 2) pairs.push({ values: flatten(ev(i)), crit: ev(i + 1) });
      const kept = target.filter((_, idx) => pairs.every((p) => criterionMatch(p.values[idx], p.crit)))
        .map(toNum).filter(Number.isFinite);
      return kept.length ? mean(kept) : '#DIV/0!';
    }
    case 'MODE.MULT': {
      const nums = allNums();
      const freq = new Map<number, number>();
      nums.forEach((v) => freq.set(v, (freq.get(v) ?? 0) + 1));
      const max = Math.max(0, ...freq.values());
      if (max <= 1) return '#N/A';
      const modes = [...new Set(nums.filter((v) => freq.get(v) === max))];
      return modes.map((v) => [v]);
    }
    case 'PERCENTILE.INC': case 'PERCENTILE.EXC': {
      const xs = sorted(), k = n(1);
      if (!xs.length || k < 0 || k > 1) return '#NUM!';
      return name.endsWith('INC') ? percentileInc(xs, k) : percentileExc(xs, k);
    }
    case 'QUARTILE.INC': case 'QUARTILE.EXC': {
      const xs = sorted(), q = Math.trunc(n(1));
      if (!xs.length || q < 0 || q > 4) return '#NUM!';
      if (name.endsWith('EXC') && (q === 0 || q === 4)) return '#NUM!';
      return name.endsWith('INC') ? percentileInc(xs, q / 4) : percentileExc(xs, q / 4);
    }
    case 'PERCENTRANK.INC': case 'PERCENTRANK.EXC': {
      const xs = sorted(), x = n(1), sig = has(2) ? Math.trunc(n(2)) : 3;
      if (!xs.length) return '#N/A';
      let rank: number;
      if (x < xs[0] || x > xs[xs.length - 1]) return '#N/A';
      const exact = xs.indexOf(x);
      if (exact >= 0) rank = name.endsWith('INC') ? exact / (xs.length - 1 || 1) : (exact + 1) / (xs.length + 1);
      else {
        let i = 0;
        while (xs[i] < x) i++;
        const lo = xs[i - 1], hi = xs[i];
        const frac = (x - lo) / (hi - lo);
        rank = name.endsWith('INC')
          ? ((i - 1) + frac) / (xs.length - 1 || 1)
          : (i + frac) / (xs.length + 1);
      }
      const f = 10 ** Math.max(0, sig);
      return Math.trunc(rank * f) / f;
    }
    case 'RANK.AVG': {
      const value = n(0);
      const xs = numsOf([ev(1)]);
      const order = n(2);
      const greater = xs.filter((x) => (order ? x < value : x > value)).length;
      const equal = xs.filter((x) => x === value).length;
      if (!equal) return '#N/A';
      return greater + (equal + 1) / 2;
    }
    case 'SKEW': case 'KURT': {
      const xs = allNums();
      if (xs.length < (name === 'SKEW' ? 3 : 4)) return '#DIV/0!';
      const m = mean(xs), sd = Math.sqrt(variance(xs, false));
      if (!sd) return '#DIV/0!';
      const z = xs.map((x) => (x - m) / sd);
      if (name === 'SKEW') return xs.length / ((xs.length - 1) * (xs.length - 2)) * z.reduce((a, v) => a + v ** 3, 0);
      const nn = xs.length;
      return nn * (nn + 1) / ((nn - 1) * (nn - 2) * (nn - 3)) * z.reduce((a, v) => a + v ** 4, 0)
        - 3 * (nn - 1) ** 2 / ((nn - 2) * (nn - 3));
    }
    case 'DEVSQ': { const xs = allNums(); const m = mean(xs); return xs.reduce((a, x) => a + (x - m) ** 2, 0); }
    case 'AVEDEV': { const xs = allNums(); const m = mean(xs); return mean(xs.map((x) => Math.abs(x - m))); }
    case 'TRIMMEAN': {
      const xs = sorted(), pct = n(1);
      if (!xs.length || pct < 0 || pct >= 1) return '#NUM!';
      const trim = Math.floor(xs.length * pct / 2);
      const kept = xs.slice(trim, xs.length - trim);
      return kept.length ? mean(kept) : '#NUM!';
    }
    case 'CORREL': case 'COVARIANCE.S': case 'COVARIANCE.P': case 'RSQ': case 'SLOPE': case 'INTERCEPT': case 'STEYX': {
      const ys = numsOf([ev(0)]), xs = numsOf([ev(1)]);
      const len = Math.min(xs.length, ys.length);
      if (len < 2) return '#DIV/0!';
      const X = xs.slice(0, len), Y = ys.slice(0, len);
      const mx = mean(X), my = mean(Y);
      const sxy = X.reduce((a, x, i) => a + (x - mx) * (Y[i] - my), 0);
      const sxx = X.reduce((a, x) => a + (x - mx) ** 2, 0);
      const syy = Y.reduce((a, y) => a + (y - my) ** 2, 0);
      if (name === 'COVARIANCE.S') return sxy / (len - 1);
      if (name === 'COVARIANCE.P') return sxy / len;
      if (!sxx || !syy) return '#DIV/0!';
      const r = sxy / Math.sqrt(sxx * syy);
      if (name === 'CORREL') return r;
      if (name === 'RSQ') return r * r;
      const slope = sxy / sxx;
      if (name === 'SLOPE') return slope;
      if (name === 'INTERCEPT') return my - slope * mx;
      return Math.sqrt(Math.max(0, syy - slope * sxy) / (len - 2));
    }
    case 'FORECAST': case 'FORECAST.LINEAR': {
      const x = n(0), ys = numsOf([ev(1)]), xs = numsOf([ev(2)]);
      const len = Math.min(xs.length, ys.length);
      if (!len) return '#DIV/0!';
      const mx = mean(xs.slice(0, len)), my = mean(ys.slice(0, len));
      const sxx = xs.slice(0, len).reduce((a, v) => a + (v - mx) ** 2, 0);
      if (!sxx) return '#DIV/0!';
      const slope = xs.slice(0, len).reduce((a, v, i) => a + (v - mx) * (ys[i] - my), 0) / sxx;
      return my + slope * (x - mx);
    }
    case 'TREND': {
      const ys = numsOf([ev(0)]);
      const xs = has(1) ? numsOf([ev(1)]) : ys.map((_, i) => i + 1);
      const newX = has(2) ? flatten(ev(2)).map(toNum) : xs;
      const len = Math.min(xs.length, ys.length);
      const mx = mean(xs.slice(0, len)), my = mean(ys.slice(0, len));
      const sxx = xs.slice(0, len).reduce((a, v) => a + (v - mx) ** 2, 0);
      if (!sxx) return '#DIV/0!';
      const slope = xs.slice(0, len).reduce((a, v, i) => a + (v - mx) * (ys[i] - my), 0) / sxx;
      const intercept = my - slope * mx;
      const vertical = isMatrix(ev(2)) ? (ev(2) as any[][]).length > 1 : true;
      const vals = newX.map((x) => intercept + slope * x);
      return vertical ? vals.map((v) => [v]) : [vals];
    }
    case 'FREQUENCY': {
      const data = numsOf([ev(0)]), bins = numsOf([ev(1)]);
      const counts = bins.map(() => 0);
      let above = 0;
      for (const v of data) {
        const i = bins.findIndex((bin) => v <= bin);
        if (i < 0) above++; else counts[i]++;
      }
      return [...counts, above].map((v) => [v]);
    }
    case 'PROB': {
      const xs = flatten(ev(0)).map(toNum), ps = flatten(ev(1)).map(toNum);
      if (xs.length !== ps.length) return '#N/A';
      const lo = has(2) ? n(2) : -Infinity;
      const hi = has(3) ? n(3) : lo;
      return xs.reduce((sum, x, i) => sum + (x >= lo && x <= hi ? ps[i] : 0), 0);
    }
    case 'STANDARDIZE': {
      const sd = n(2);
      return sd === 0 ? '#DIV/0!' : (n(0) - n(1)) / sd;
    }
    case 'NORM.S.DIST': return b(1) ? normCdf(n(0)) : normPdf(n(0));
    case 'NORM.S.INV': { const p = n(0); return p > 0 && p < 1 ? normInv(p) : '#NUM!'; }
    case 'NORM.DIST': {
      const sd = n(2);
      if (sd <= 0) return '#NUM!';
      const z = (n(0) - n(1)) / sd;
      return b(3) ? normCdf(z) : normPdf(z) / sd;
    }
    case 'NORM.INV': {
      const p = n(0), sd = n(2);
      return p > 0 && p < 1 && sd > 0 ? n(1) + sd * normInv(p) : '#NUM!';
    }
    case 'LOGNORM.DIST': {
      const x = n(0), sd = n(2);
      if (x <= 0 || sd <= 0) return '#NUM!';
      const z = (Math.log(x) - n(1)) / sd;
      return b(3) ? normCdf(z) : normPdf(z) / (x * sd);
    }
    case 'LOGNORM.INV': {
      const p = n(0), sd = n(2);
      return p > 0 && p < 1 && sd > 0 ? Math.exp(n(1) + sd * normInv(p)) : '#NUM!';
    }
    case 'T.DIST': {
      const df = Math.trunc(n(1));
      if (df < 1) return '#NUM!';
      if (b(2)) return tCdf(n(0), df);
      const x = n(0);
      return Math.exp(gammaLn((df + 1) / 2) - gammaLn(df / 2)) / Math.sqrt(df * Math.PI) * (1 + x * x / df) ** (-(df + 1) / 2);
    }
    case 'T.DIST.2T': {
      const df = Math.trunc(n(1));
      return df < 1 ? '#NUM!' : 2 * (1 - tCdf(Math.abs(n(0)), df));
    }
    case 'T.INV': {
      const p = n(0), df = Math.trunc(n(1));
      if (p <= 0 || p >= 1 || df < 1) return '#NUM!';
      return invertCdf(p, (x) => tCdf(x, df), -1000, 1000);
    }
    case 'T.INV.2T': {
      const p = n(0), df = Math.trunc(n(1));
      if (p <= 0 || p > 1 || df < 1) return '#NUM!';
      return invertCdf(1 - p / 2, (x) => tCdf(x, df), 0, 1000);
    }
    case 'CHISQ.DIST': {
      const x = n(0), df = Math.trunc(n(1));
      if (x < 0 || df < 1) return '#NUM!';
      if (b(2)) return gammaP(df / 2, x / 2);
      return Math.exp((df / 2 - 1) * Math.log(x) - x / 2 - gammaLn(df / 2)) / 2 ** (df / 2);
    }
    case 'CHISQ.DIST.RT': {
      const x = n(0), df = Math.trunc(n(1));
      return x < 0 || df < 1 ? '#NUM!' : gammaQ(df / 2, x / 2);
    }
    case 'CHISQ.INV': case 'CHISQ.INV.RT': {
      const p = name.endsWith('RT') ? 1 - n(0) : n(0), df = Math.trunc(n(1));
      if (p <= 0 || p >= 1 || df < 1) return '#NUM!';
      return invertCdf(p, (x) => gammaP(df / 2, x / 2), 0, Math.max(100, df * 10));
    }
    case 'BINOM.DIST': {
      const k = Math.trunc(n(0)), trials = Math.trunc(n(1)), p = n(2);
      if (k < 0 || trials < 0 || p < 0 || p > 1) return '#NUM!';
      const pmf = (i: number) => Math.exp(gammaLn(trials + 1) - gammaLn(i + 1) - gammaLn(trials - i + 1) + i * Math.log(p || 1e-300) + (trials - i) * Math.log(1 - p || 1e-300));
      if (!b(3)) return k > trials ? 0 : pmf(k);
      let sum = 0;
      for (let i = 0; i <= Math.min(k, trials); i++) sum += pmf(i);
      return sum;
    }
    case 'POISSON.DIST': {
      const x = Math.trunc(n(0)), mu = n(1);
      if (x < 0 || mu < 0) return '#NUM!';
      const pmf = (i: number) => Math.exp(-mu + i * Math.log(mu || 1e-300) - gammaLn(i + 1));
      if (!b(2)) return pmf(x);
      let sum = 0;
      for (let i = 0; i <= x; i++) sum += pmf(i);
      return sum;
    }
    case 'EXPON.DIST': {
      const x = n(0), lambda = n(1);
      if (x < 0 || lambda <= 0) return '#NUM!';
      return b(2) ? 1 - Math.exp(-lambda * x) : lambda * Math.exp(-lambda * x);
    }
    case 'WEIBULL.DIST': {
      const x = n(0), alpha = n(1), beta = n(2);
      if (x < 0 || alpha <= 0 || beta <= 0) return '#NUM!';
      if (b(3)) return 1 - Math.exp(-((x / beta) ** alpha));
      return alpha / beta ** alpha * x ** (alpha - 1) * Math.exp(-((x / beta) ** alpha));
    }
    case 'GAMMA': { const x = n(0); if (x === 0 || (x < 0 && Number.isInteger(x))) return '#NUM!'; const r = gammaFn(x); return Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r; }
    case 'GAMMALN': { const x = n(0); return x > 0 ? gammaLn(x) : '#NUM!'; }
    case 'GAMMA.DIST': {
      const x = n(0), alpha = n(1), beta = n(2);
      if (x < 0 || alpha <= 0 || beta <= 0) return '#NUM!';
      if (b(3)) return gammaP(alpha, x / beta);
      return Math.exp((alpha - 1) * Math.log(x) - x / beta - gammaLn(alpha)) / beta ** alpha;
    }
    case 'BETA.DIST': {
      const lo = has(4) ? n(4) : 0, hi = has(5) ? n(5) : 1;
      const x = (n(0) - lo) / (hi - lo), alpha = n(1), beta = n(2);
      if (x < 0 || x > 1 || alpha <= 0 || beta <= 0) return '#NUM!';
      if (b(3)) return betaI(x, alpha, beta);
      return Math.exp((alpha - 1) * Math.log(x) + (beta - 1) * Math.log(1 - x) - (gammaLn(alpha) + gammaLn(beta) - gammaLn(alpha + beta))) / (hi - lo);
    }
    case 'CONFIDENCE.NORM': {
      const alpha = n(0), sd = n(1), size = Math.trunc(n(2));
      if (alpha <= 0 || alpha >= 1 || sd <= 0 || size < 1) return '#NUM!';
      return normInv(1 - alpha / 2) * sd / Math.sqrt(size);
    }
    case 'CONFIDENCE.T': {
      const alpha = n(0), sd = n(1), size = Math.trunc(n(2));
      if (alpha <= 0 || alpha >= 1 || sd <= 0 || size < 2) return '#NUM!';
      return invertCdf(1 - alpha / 2, (x) => tCdf(x, size - 1), 0, 1000) * sd / Math.sqrt(size);
    }
    case 'F.DIST': case 'F.DIST.RT': {
      const x = n(0), d1 = Math.trunc(n(1)), d2 = Math.trunc(n(2));
      if (x < 0 || d1 < 1 || d2 < 1) return '#NUM!';
      const cdf = betaI((d1 * x) / (d1 * x + d2), d1 / 2, d2 / 2);
      if (name.endsWith('RT')) return 1 - cdf;
      if (b(3)) return cdf;
      return Math.exp(gammaLn((d1 + d2) / 2) - gammaLn(d1 / 2) - gammaLn(d2 / 2)
        + (d1 / 2) * Math.log(d1 / d2) + (d1 / 2 - 1) * Math.log(x)
        - ((d1 + d2) / 2) * Math.log(1 + d1 * x / d2));
    }
    case 'F.INV.RT': {
      const p = n(0), d1 = Math.trunc(n(1)), d2 = Math.trunc(n(2));
      if (p <= 0 || p >= 1 || d1 < 1 || d2 < 1) return '#NUM!';
      return invertCdf(1 - p, (x) => betaI((d1 * x) / (d1 * x + d2), d1 / 2, d2 / 2), 0, 10000);
    }
    case 'HYPGEOM.DIST': {
      const k = Math.trunc(n(0)), draws = Math.trunc(n(1)), succ = Math.trunc(n(2)), pop = Math.trunc(n(3));
      const logC = (nn: number, kk: number) => (kk < 0 || kk > nn ? -Infinity : gammaLn(nn + 1) - gammaLn(kk + 1) - gammaLn(nn - kk + 1));
      const pmf = (i: number) => Math.exp(logC(succ, i) + logC(pop - succ, draws - i) - logC(pop, draws));
      if (!b(4)) return pmf(k);
      let sum = 0;
      for (let i = 0; i <= k; i++) sum += pmf(i);
      return sum;
    }
    case 'NEGBINOM.DIST': {
      const f = Math.trunc(n(0)), succ = Math.trunc(n(1)), p = n(2);
      if (f < 0 || succ < 1 || p <= 0 || p > 1) return '#NUM!';
      const pmf = (i: number) => Math.exp(gammaLn(i + succ) - gammaLn(succ) - gammaLn(i + 1) + succ * Math.log(p) + i * Math.log(1 - p));
      if (!b(3)) return pmf(f);
      let sum = 0;
      for (let i = 0; i <= f; i++) sum += pmf(i);
      return sum;
    }
    case 'Z.TEST': {
      const xs = numsOf([ev(0)]), x = n(1);
      const sigma = has(2) ? n(2) : Math.sqrt(variance(xs, false));
      if (!xs.length || !sigma) return '#DIV/0!';
      return 1 - normCdf((mean(xs) - x) / (sigma / Math.sqrt(xs.length)));
    }
  }
  return evalExtraFunction3(name, argNodes, env, ev, evAll);
}

function evalExtraFunction3(
  name: string,
  argNodes: (Node | null)[],
  env: Env,
  ev: (i: number, fallback?: any) => any,
  evAll: () => any[],
): any {
  const ctx = env.ctx;
  const n = (i: number, def = 0) => { const v = ev(i, def); return isMatrix(v) ? toNum(v[0]?.[0]) : toNum(v); };
  const s = (i: number, def = '') => { const v = ev(i, def); return toStr(isMatrix(v) ? v[0]?.[0] : v); };
  const b = (i: number, def = false) => { const v = ev(i, def); return toBool(isMatrix(v) ? v[0]?.[0] : v); };
  const has = (i: number) => argNodes[i] != null;
  const date = (i: number) => parseDateVal(ev(i));

  /* ----- financial ----- */
  const pmtOf = (rate: number, nper: number, pv: number, fv = 0, type = 0) =>
    rate === 0 ? -(pv + fv) / nper : -(rate * (fv + pv * (1 + rate) ** nper)) / ((1 + rate * type) * ((1 + rate) ** nper - 1));
  switch (name) {
    case 'RATE': {
      const nper = n(0), pmt = n(1), pv = n(2), fv = has(3) ? n(3) : 0, type = has(4) ? n(4) : 0;
      let rate = has(5) ? n(5) : 0.1;
      for (let iter = 0; iter < 100; iter++) {
        const f = pv * (1 + rate) ** nper + pmt * (1 + rate * type) * ((1 + rate) ** nper - 1) / rate + fv;
        const d = (pmtOf(rate + 1e-7, nper, pv, fv, type) - pmt) / 1e-7;
        // Newton on payment equation via numeric derivative of f
        const f2 = pv * (1 + rate + 1e-7) ** nper + pmt * (1 + (rate + 1e-7) * type) * ((1 + rate + 1e-7) ** nper - 1) / (rate + 1e-7) + fv;
        const deriv = (f2 - f) / 1e-7;
        void d;
        if (!deriv) break;
        const next = rate - f / deriv;
        if (Math.abs(next - rate) < 1e-12) { rate = next; break; }
        rate = next;
        if (rate <= -0.999999) return '#NUM!';
      }
      return rate;
    }
    case 'NPER': {
      const rate = n(0), pmt = n(1), pv = n(2), fv = has(3) ? n(3) : 0, type = has(4) ? n(4) : 0;
      if (rate === 0) return pmt === 0 ? '#NUM!' : -(pv + fv) / pmt;
      const num = pmt * (1 + rate * type) / rate - fv;
      const den = pv + pmt * (1 + rate * type) / rate;
      if (num / den <= 0) return '#NUM!';
      return Math.log(num / den) / Math.log(1 + rate);
    }
    case 'IPMT': case 'PPMT': {
      const rate = n(0), per = Math.trunc(n(1)), nper = n(2), pv = n(3), fv = has(4) ? n(4) : 0, type = has(5) ? n(5) : 0;
      const pmt = pmtOf(rate, nper, pv, fv, type);
      // balance before period `per`
      let balance = pv;
      for (let i = 1; i < per; i++) balance = balance * (1 + rate) + pmt * (type && i === 1 ? 1 : 1);
      // recompute properly: fv of pv + payments made before per (annuity due adjustment)
      const k = per - 1;
      balance = pv * (1 + rate) ** k + (rate === 0 ? pmt * k : pmt * (1 + rate * type) * ((1 + rate) ** k - 1) / rate);
      const interest = type && per === 1 ? 0 : -balance * rate;
      return name === 'IPMT' ? interest : pmt - interest;
    }
    case 'CUMIPMT': case 'CUMPRINC': {
      const rate = n(0), nper = n(1), pv = n(2), start = Math.trunc(n(3)), end = Math.trunc(n(4)), type = n(5);
      const pmt = pmtOf(rate, nper, pv, 0, type);
      let total = 0;
      for (let per = start; per <= end; per++) {
        const k = per - 1;
        const balance = pv * (1 + rate) ** k + (rate === 0 ? pmt * k : pmt * (1 + rate * type) * ((1 + rate) ** k - 1) / rate);
        const interest = type && per === 1 ? 0 : -balance * rate;
        total += name === 'CUMIPMT' ? interest : pmt - interest;
      }
      return total;
    }
    case 'SLN': return n(2) === 0 ? '#DIV/0!' : (n(0) - n(1)) / n(2);
    case 'SYD': {
      const life = n(2);
      return (n(0) - n(1)) * (life - n(3) + 1) * 2 / (life * (life + 1));
    }
    case 'DDB': case 'DB': case 'VDB': {
      const cost = n(0), salvage = n(1), life = n(2);
      if (name === 'DB') {
        const period = Math.trunc(n(3)), month = has(4) ? n(4) : 12;
        const rate = 1 - (salvage / cost) ** (1 / life);
        let book = cost;
        for (let i = 1; i <= period; i++) {
          const dep = i === 1 ? cost * rate * month / 12
            : i === life + 1 ? book * rate * (12 - month) / 12
              : book * rate;
          if (i === period) return dep;
          book -= dep;
        }
        return 0;
      }
      const factor = name === 'DDB' ? (has(4) ? n(4) : 2) : (has(5) ? n(5) : 2);
      const noSwitch = name === 'VDB' && b(6);
      const start = name === 'DDB' ? Math.trunc(n(3)) - 1 : n(3);
      const end = name === 'DDB' ? Math.trunc(n(3)) : n(4);
      let book = cost, total = 0;
      const wholeYears = Math.ceil(end);
      for (let yr = 1; yr <= wholeYears; yr++) {
        const ddb = book * factor / life;
        const sl = (book - salvage) / Math.max(1, life - yr + 1);
        let dep = noSwitch ? ddb : Math.max(ddb, sl);
        dep = Math.min(dep, Math.max(0, book - salvage));
        const fracStart = Math.max(0, Math.min(1, start - (yr - 1)));
        const fracEnd = Math.max(0, Math.min(1, end - (yr - 1)));
        if (fracEnd > fracStart) total += dep * (fracEnd - fracStart);
        book -= dep;
      }
      return total;
    }
    case 'EFFECT': { const r = n(0), m = Math.trunc(n(1)); return m < 1 ? '#NUM!' : (1 + r / m) ** m - 1; }
    case 'NOMINAL': { const r = n(0), m = Math.trunc(n(1)); return m < 1 ? '#NUM!' : m * ((1 + r) ** (1 / m) - 1); }
    case 'XNPV': case 'XIRR': {
      const rateIdx = name === 'XNPV' ? 0 : -1;
      const values = flatten(ev(name === 'XNPV' ? 1 : 0)).map(toNum);
      const dates = flatten(ev(name === 'XNPV' ? 2 : 1)).map((v) => parseDateVal(v));
      if (values.length !== dates.length || dates.some((d) => !d)) return '#VALUE!';
      const t0 = dates[0]!.getTime();
      const xnpv = (rate: number) => values.reduce((sum, v, i) => sum + v / (1 + rate) ** ((dates[i]!.getTime() - t0) / 86400000 / 365), 0);
      if (name === 'XNPV') return xnpv(n(rateIdx));
      let rate = has(2) ? n(2) : 0.1;
      for (let iter = 0; iter < 100; iter++) {
        const f = xnpv(rate);
        const d = (xnpv(rate + 1e-7) - f) / 1e-7;
        if (!d) break;
        const next = rate - f / d;
        if (Math.abs(next - rate) < 1e-12) { rate = next; break; }
        rate = next;
        if (rate <= -0.999999) return '#NUM!';
      }
      return rate;
    }
    case 'MIRR': {
      const values = flatten(ev(0)).map(toNum);
      const finance = n(1), reinvest = n(2), len = values.length;
      if (len < 2) return '#DIV/0!';
      const pvNeg = values.reduce((sum, v, i) => sum + (v < 0 ? v / (1 + finance) ** i : 0), 0);
      const fvPos = values.reduce((sum, v, i) => sum + (v > 0 ? v * (1 + reinvest) ** (len - 1 - i) : 0), 0);
      if (!pvNeg || !fvPos) return '#DIV/0!';
      return (fvPos / -pvNeg) ** (1 / (len - 1)) - 1;
    }
    case 'FVSCHEDULE': {
      const rates = flatten(ev(1)).map(toNum);
      return rates.reduce((acc, r) => acc * (1 + r), n(0));
    }
    case 'DOLLARDE': {
      const frac = Math.trunc(n(1));
      if (frac <= 0) return '#DIV/0!';
      const v = n(0), int = Math.trunc(v);
      return int + (v - int) * 10 ** String(frac).length / frac;
    }
    case 'DOLLARFR': {
      const frac = Math.trunc(n(1));
      if (frac <= 0) return '#DIV/0!';
      const v = n(0), int = Math.trunc(v);
      return int + (v - int) * frac / 10 ** String(frac).length;
    }
    case 'DISC': case 'INTRATE': case 'RECEIVED': case 'PRICEDISC': case 'YIELDDISC': {
      const settle = date(0), maturity = date(1);
      if (!settle || !maturity || maturity <= settle) return '#NUM!';
      const basis = Math.trunc(n(name === 'RECEIVED' ? 4 : 4));
      const yf = yearFrac(settle, maturity, basis);
      if (name === 'DISC') return (n(3) - n(2)) / n(3) / yf;
      if (name === 'INTRATE') return (n(3) - n(2)) / n(2) / yf;
      if (name === 'RECEIVED') return n(2) / (1 - n(3) * yf);
      if (name === 'PRICEDISC') return n(3) - n(2) * n(3) * yf;
      return (n(3) - n(2)) / n(2) / yf;
    }
    case 'TBILLPRICE': case 'TBILLYIELD': {
      const settle = date(0), maturity = date(1);
      if (!settle || !maturity || maturity <= settle) return '#NUM!';
      const dsm = (maturity.getTime() - settle.getTime()) / 86400000;
      if (dsm > 365) return '#NUM!';
      if (name === 'TBILLPRICE') return 100 * (1 - n(2) * dsm / 360);
      const price = n(2);
      return (100 - price) / price * 360 / dsm;
    }
    case 'PRICE': case 'YIELD': case 'DURATION': case 'MDURATION': case 'ACCRINT':
    case 'COUPNUM': case 'COUPNCD': case 'COUPPCD': case 'COUPDAYBS': case 'COUPDAYS': case 'COUPDAYSNC': {
      return bondFunction(name, argNodes, ev, n, has);
    }
  }

  /* ----- math ----- */
  const unaryMath: Record<string, (x: number) => number> = {
    SINH: Math.sinh, COSH: Math.cosh, TANH: Math.tanh, ASINH: Math.asinh,
    ACOSH: Math.acosh, ATANH: Math.atanh,
    SEC: (x) => 1 / Math.cos(x), CSC: (x) => 1 / Math.sin(x), COT: (x) => 1 / Math.tan(x),
    SECH: (x) => 1 / Math.cosh(x), CSCH: (x) => 1 / Math.sinh(x), COTH: (x) => 1 / Math.tanh(x),
    SQRTPI: (x) => Math.sqrt(x * Math.PI),
  };
  if (unaryMath[name]) {
    return mapScalar(ev(0), (x) => {
      const v = toNum(x);
      if (!Number.isFinite(v)) return '#VALUE!';
      if (name === 'ACOSH' && v < 1) return '#NUM!';
      if (name === 'ATANH' && (v <= -1 || v >= 1)) return '#NUM!';
      if (name === 'SQRTPI' && v < 0) return '#NUM!';
      const r = unaryMath[name](v);
      return Number.isFinite(r) ? r : '#NUM!';
    });
  }
  switch (name) {
    case 'SUMX2MY2': case 'SUMX2PY2': case 'SUMXMY2': {
      const xs = flatten(ev(0)).map(toNum), ys = flatten(ev(1)).map(toNum);
      if (xs.length !== ys.length) return '#VALUE!';
      return xs.reduce((sum, x, i) => sum + (name === 'SUMX2MY2' ? x * x - ys[i] * ys[i] : name === 'SUMX2PY2' ? x * x + ys[i] * ys[i] : (x - ys[i]) ** 2), 0);
    }
    case 'SERIESSUM': {
      const x = n(0), startPow = n(1), step = n(2), coeffs = flatten(ev(3)).map(toNum);
      return coeffs.reduce((sum, c, i) => sum + c * x ** (startPow + i * step), 0);
    }
    case 'MULTINOMIAL': {
      const xs = numsOf(evAll()).map((v) => Math.trunc(v));
      if (xs.some((v) => v < 0)) return '#NUM!';
      const total = xs.reduce((a, c) => a + c, 0);
      const r = Math.exp(gammaLn(total + 1) - xs.reduce((a, c) => a + gammaLn(c + 1), 0));
      return Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r;
    }
    case 'FACTDOUBLE': {
      const v = Math.trunc(n(0));
      if (v < -1) return '#NUM!';
      let r = 1;
      for (let i = v; i > 1; i -= 2) r *= i;
      return r;
    }
    case 'COMBINA': {
      const nn = Math.trunc(n(0)), k = Math.trunc(n(1));
      if (nn < 0 || k < 0) return '#NUM!';
      if (k === 0) return 1;
      const r = Math.exp(gammaLn(nn + k) - gammaLn(k + 1) - gammaLn(nn));
      return Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r;
    }
    case 'ARABIC': {
      const text = s(0).trim().toUpperCase();
      if (!text) return 0;
      if (!/^[IVXLCDM]+$/.test(text)) return '#VALUE!';
      const vals: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
      let total = 0;
      for (let i = 0; i < text.length; i++) {
        const cur = vals[text[i]], next = vals[text[i + 1]] ?? 0;
        total += cur < next ? -cur : cur;
      }
      return total;
    }
    case 'ROMAN': {
      let v = Math.trunc(n(0));
      if (v < 0 || v > 3999) return '#VALUE!';
      if (v === 0) return '';
      const table: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
      let out = '';
      for (const [num, sym] of table) while (v >= num) { out += sym; v -= num; }
      return out;
    }
    case 'BASE': {
      const v = Math.trunc(n(0)), radix = Math.trunc(n(1));
      if (v < 0 || radix < 2 || radix > 36) return '#NUM!';
      return v.toString(radix).toUpperCase().padStart(has(2) ? Math.trunc(n(2)) : 0, '0');
    }
    case 'DECIMAL': {
      const radix = Math.trunc(n(1));
      if (radix < 2 || radix > 36) return '#NUM!';
      const v = parseInt(s(0).trim(), radix);
      return Number.isNaN(v) ? '#NUM!' : v;
    }
    case 'BITAND': case 'BITOR': case 'BITXOR': case 'BITLSHIFT': case 'BITRSHIFT': {
      const a = Math.trunc(n(0)), c = Math.trunc(n(1));
      if (a < 0 || c < 0) return '#NUM!';
      if (name === 'BITAND') return a & c;
      if (name === 'BITOR') return a | c;
      if (name === 'BITXOR') return a ^ c;
      if (name === 'BITLSHIFT') return a * 2 ** c;
      return Math.floor(a / 2 ** c);
    }
    case 'CEILING.MATH': case 'FLOOR.MATH': case 'CEILING.PRECISE': case 'FLOOR.PRECISE': case 'ISO.CEILING': {
      const v = n(0);
      const sig = Math.abs(has(1) ? n(1) : 1) || 1;
      const mode = Math.trunc(n(2));
      const q = v / sig;
      let r: number;
      if (name.startsWith('CEILING') || name === 'ISO.CEILING') r = Math.ceil(q);
      else r = Math.floor(q);
      if (name.endsWith('.MATH') && v < 0 && mode !== 0) {
        r = name.startsWith('CEILING') ? Math.floor(q) : Math.ceil(q);
      }
      return r * sig;
    }
    case 'AGGREGATE': case 'SUBTOTAL': {
      const fnNum = Math.trunc(n(0));
      const options = name === 'AGGREGATE' ? Math.trunc(n(1)) : 0;
      const ignoreErrors = name === 'SUBTOTAL' ? false : [2, 3, 6, 7].includes(options);
      const ignoreHidden = name === 'SUBTOTAL' ? fnNum > 100 : [1, 3, 5, 7].includes(options);
      const code = name === 'SUBTOTAL' && fnNum > 100 ? fnNum - 100 : fnNum;
      const dataIdx = name === 'AGGREGATE' ? 2 : 1;
      let values: any[] = [];
      for (let i = dataIdx; i < argNodes.length; i++) {
        const node = argNodes[i];
        if (name === 'AGGREGATE' && i > dataIdx) break; // k argument handled below
        const v = ev(i);
        if (ignoreHidden && node && node.kind === 'range') {
          const sheet = sheetByName(ctx, node.sheetName);
          const a = parseRefKey(node.startKey), c = parseRefKey(node.endKey);
          if (sheet && a && c) {
            const hidden = new Set([...(sheet.hiddenRows ?? []), ...(sheet.filterHiddenRows ?? [])]);
            const m = matrixOf(v);
            m.forEach((row, ri) => { if (!hidden.has(Math.min(a.row, c.row) + ri)) values.push(...row); });
            continue;
          }
        }
        values.push(...flatten(v));
      }
      if (ignoreErrors) values = values.filter((v) => !isErr(v));
      else if (values.some(isErr)) return values.find(isErr);
      const nums = numsOf([values]);
      const sortedNums = [...nums].sort((a, c) => a - c);
      const k = has(3) ? n(3) : 1;
      switch (code) {
        case 1: return nums.length ? mean(nums) : '#DIV/0!';
        case 2: return nums.length;
        case 3: return values.filter((v) => v !== null && v !== undefined && v !== '').length;
        case 4: return nums.length ? Math.max(...nums) : 0;
        case 5: return nums.length ? Math.min(...nums) : 0;
        case 6: return nums.reduce((a, c) => a * c, 1);
        case 7: return nums.length < 2 ? '#DIV/0!' : Math.sqrt(variance(nums, false));
        case 8: return nums.length ? Math.sqrt(variance(nums, true)) : '#DIV/0!';
        case 9: return nums.reduce((a, c) => a + c, 0);
        case 10: return nums.length < 2 ? '#DIV/0!' : variance(nums, false);
        case 11: return nums.length ? variance(nums, true) : '#DIV/0!';
        case 12: return aggregate('MEDIAN', [nums]);
        case 13: return aggregate('MODE', [nums]);
        case 14: return sortedNums.length >= k ? sortedNums[sortedNums.length - k] : '#NUM!';
        case 15: return sortedNums.length >= k ? sortedNums[k - 1] : '#NUM!';
        case 16: return percentileInc(sortedNums, k);
        case 17: return percentileInc(sortedNums, Math.trunc(k) / 4);
        case 18: return percentileExc(sortedNums, k);
        case 19: return percentileExc(sortedNums, Math.trunc(k) / 4);
        default: return '#VALUE!';
      }
    }
  }

  /* ----- information ----- */
  switch (name) {
    case 'ISERR': {
      try { const v = ev(0); return isMatrix(v) ? mapScalar(v, (x) => isErr(x) && x !== '#N/A') : isErr(v) && v !== '#N/A'; }
      catch { return true; }
    }
    case 'ISFORMULA': {
      const node = argNodes[0];
      if (!node || node.kind !== 'ref') return '#VALUE!';
      const sheet = sheetByName(ctx, node.sheetName);
      return !!sheet?.cells?.[node.key]?.formula;
    }
    case 'ISREF': {
      const node = argNodes[0];
      return !!node && (node.kind === 'ref' || node.kind === 'range'
        || (node.kind === 'name' && namedRangeValue(env, node.name) !== undefined));
    }
    case 'ISNONTEXT': {
      try { const v = ev(0); return mapScalar(v, (x) => typeof x !== 'string' || isErr(x)); }
      catch { return true; }
    }
    case 'ISEVEN': return mapScalar(ev(0), (x) => Math.trunc(toNum(x)) % 2 === 0);
    case 'ISODD': return mapScalar(ev(0), (x) => Math.abs(Math.trunc(toNum(x))) % 2 === 1);
    case 'ERROR.TYPE': {
      let v: any;
      try { v = ev(0); } catch { v = '#VALUE!'; }
      const map: Record<string, number> = { '#NULL!': 1, '#DIV/0!': 2, '#VALUE!': 3, '#REF!': 4, '#NAME?': 5, '#NUM!': 6, '#N/A': 7, '#GETTING_DATA': 8 };
      return map[String(v)] ?? '#N/A';
    }
    case 'CELL': {
      const info = s(0).toLowerCase();
      const node = argNodes[1];
      const sheet = node && (node.kind === 'ref' || node.kind === 'range') ? sheetByName(ctx, node.sheetName) : ctx.sheet;
      const key = node && node.kind === 'ref' ? node.key : node && node.kind === 'range' ? node.startKey : 'A1';
      const p = parseRefKey(key);
      const cell = sheet?.cells?.[key];
      switch (info) {
        case 'address': return '$' + key.replace(/(\d+)$/, '$$$1');
        case 'row': return p ? p.row + 1 : '#VALUE!';
        case 'col': return p ? p.col + 1 : '#VALUE!';
        case 'contents': return ctx.cellValue(sheet, key);
        case 'type': {
          const v = ctx.cellValue(sheet, key);
          return v === null || v === undefined || v === '' ? 'b' : typeof v === 'string' && !cell?.formula ? 'l' : 'v';
        }
        case 'format': {
          const f = cell?.format;
          if (!f?.numberFormat || f.numberFormat === 'general') return 'G';
          if (f.numberFormat === 'percent') return `P${f.decimals ?? 0}`;
          if (f.numberFormat === 'currency' || f.numberFormat === 'accounting') return `C${f.decimals ?? 2}`;
          if (f.numberFormat === 'date') return 'D1';
          if (f.numberFormat === 'time') return 'D9';
          return `F${f.decimals ?? 2}`;
        }
        case 'filename': return ctx.workbook.title ?? '';
        case 'width': return Math.round((sheet?.columnWidths?.[key.replace(/\d+$/, '')] ?? 112) / 7);
        case 'color': return cell?.format?.color ? 1 : 0;
        case 'parentheses': return 0;
        case 'prefix': return '';
        case 'protect': return cell?.locked === false ? 0 : 1;
        default: return '#VALUE!';
      }
    }
    case 'SHEET': {
      const node = argNodes[0];
      if (!node) return ctx.workbook.sheets.findIndex((sh: any) => sh.id === ctx.sheet.id) + 1;
      if (node.kind === 'ref' || node.kind === 'range') {
        const sheet = sheetByName(ctx, node.sheetName);
        return sheet ? ctx.workbook.sheets.indexOf(sheet) + 1 : '#REF!';
      }
      const v = ev(0);
      const idx = ctx.workbook.sheets.findIndex((sh: any) => sh.name.toLowerCase() === String(v).toLowerCase());
      return idx >= 0 ? idx + 1 : '#N/A';
    }
    case 'SHEETS': return ctx.workbook.sheets.length;
  }

  /* ----- database ----- */
  if (name.startsWith('D') && ['DAVERAGE', 'DCOUNT', 'DCOUNTA', 'DGET', 'DMAX', 'DMIN', 'DPRODUCT', 'DSTDEV', 'DSTDEVP', 'DSUM', 'DVAR', 'DVARP'].includes(name)) {
    const db = matrixOf(ev(0));
    const criteria = matrixOf(ev(2));
    if (db.length < 1 || criteria.length < 1) return '#VALUE!';
    const headers = db[0].map((h) => String(h ?? '').toLowerCase());
    const field = ev(1);
    const fieldIdx = typeof field === 'number' ? Math.trunc(field) - 1 : headers.indexOf(String(field).toLowerCase());
    if (fieldIdx < 0 || fieldIdx >= headers.length) return '#VALUE!';
    const critHeaders = criteria[0].map((h) => String(h ?? '').toLowerCase());
    const matched = db.slice(1).filter((row) =>
      criteria.slice(1).some((critRow) =>
        critRow.every((cond, ci) => {
          if (cond === null || cond === undefined || cond === '') return true;
          const colIdx = headers.indexOf(critHeaders[ci]);
          if (colIdx < 0) return false;
          return criterionMatch(row[colIdx], cond);
        })));
    const values = matched.map((row) => row[fieldIdx]);
    const nums = values.map(toNum).filter(Number.isFinite);
    switch (name) {
      case 'DGET': return matched.length === 1 ? values[0] : matched.length === 0 ? '#VALUE!' : '#NUM!';
      case 'DCOUNT': return values.filter((v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)))).length;
      case 'DCOUNTA': return values.filter((v) => v !== null && v !== undefined && v !== '').length;
      case 'DSUM': return nums.reduce((a, c) => a + c, 0);
      case 'DAVERAGE': return nums.length ? mean(nums) : '#DIV/0!';
      case 'DMAX': return nums.length ? Math.max(...nums) : '#VALUE!';
      case 'DMIN': return nums.length ? Math.min(...nums) : '#VALUE!';
      case 'DPRODUCT': return nums.reduce((a, c) => a * c, 1);
      case 'DSTDEV': return nums.length < 2 ? '#DIV/0!' : Math.sqrt(variance(nums, false));
      case 'DSTDEVP': return nums.length ? Math.sqrt(variance(nums, true)) : '#DIV/0!';
      case 'DVAR': return nums.length < 2 ? '#DIV/0!' : variance(nums, false);
      case 'DVARP': return nums.length ? variance(nums, true) : '#DIV/0!';
    }
  }

  return evalExtraFunction4(name, argNodes, env, ev, evAll);
}

/* Bond helpers: coupon schedule stepped back from maturity. */
function bondSchedule(settlement: Date, maturity: Date, frequency: number) {
  const stepMonths = 12 / frequency;
  const dates: Date[] = [];
  let d = new Date(maturity);
  while (d > settlement) {
    dates.unshift(new Date(d));
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - stepMonths, d.getUTCDate()));
  }
  const prev = d;
  const next = dates[0] ?? maturity;
  return { prev, next, dates, count: dates.length };
}
function bondFunction(
  name: string,
  argNodes: (Node | null)[],
  ev: (i: number, fallback?: any) => any,
  n: (i: number, def?: number) => number,
  has: (i: number) => boolean,
): any {
  if (name === 'ACCRINT') {
    const issue = parseDateVal(ev(0)), settlement = parseDateVal(ev(2));
    if (!issue || !settlement) return '#VALUE!';
    const par = has(4) ? n(4) : 1000;
    return par * n(3) * Math.abs(yearFrac(issue, settlement, Math.trunc(n(6))));
  }
  const settlement = parseDateVal(ev(0)), maturity = parseDateVal(ev(1));
  if (!settlement || !maturity || maturity <= settlement) return '#NUM!';
  const isCoup = name.startsWith('COUP');
  const isDuration = name === 'DURATION' || name === 'MDURATION';
  const frequency = Math.trunc(n(isCoup ? 2 : isDuration ? 4 : 5));
  if (![1, 2, 4].includes(frequency)) return '#NUM!';
  const basis = Math.trunc(n(isCoup ? 3 : isDuration ? 5 : 6));
  const { prev, next, count } = bondSchedule(settlement, maturity, frequency);
  const periodDays = basis === 1
    ? (next.getTime() - prev.getTime()) / 86400000
    : days360(prev, next, basis === 4);
  const accruedDays = basis === 1
    ? (settlement.getTime() - prev.getTime()) / 86400000
    : days360(prev, settlement, basis === 4);
  const daysToNext = basis === 1
    ? (next.getTime() - settlement.getTime()) / 86400000
    : days360(settlement, next, basis === 4);
  switch (name) {
    case 'COUPNUM': return count;
    case 'COUPNCD': return isoDate(next);
    case 'COUPPCD': return isoDate(prev);
    case 'COUPDAYBS': return accruedDays;
    case 'COUPDAYS': return periodDays;
    case 'COUPDAYSNC': return daysToNext;
  }
  const rate = n(2);
  const redemption = name === 'DURATION' || name === 'MDURATION' ? 100 : n(4);
  const w = daysToNext / periodDays;
  const coupon = redemption * rate / frequency;
  const dirtyPrice = (yld: number) => {
    let pv = 0;
    for (let k = 1; k <= count; k++) {
      const cf = coupon + (k === count ? redemption : 0);
      pv += cf / (1 + yld / frequency) ** (k - 1 + w);
    }
    return pv;
  };
  const accrued = coupon * (accruedDays / periodDays);
  if (name === 'PRICE') return dirtyPrice(n(3)) - accrued;
  if (name === 'YIELD') {
    const target = n(3) + accrued;
    let lo = -0.5, hi = 5;
          for (let i = 0; i < 200; i++) {
            const mid = (lo + hi) / 2;
            if (dirtyPrice(mid) > target) lo = mid; else hi = mid;
          }
          return (lo + hi) / 2;
  }
  // DURATION / MDURATION
  const yld = n(3);
  let pvSum = 0, weighted = 0;
  for (let k = 1; k <= count; k++) {
    const cf = coupon + (k === count ? redemption : 0);
    const t = (k - 1 + w) / frequency;
    const pv = cf / (1 + yld / frequency) ** (k - 1 + w);
    pvSum += pv;
    weighted += t * pv;
  }
  const duration = weighted / pvSum;
  return name === 'DURATION' ? duration : duration / (1 + yld / frequency);
}

function evalExtraFunction4(
  name: string,
  argNodes: (Node | null)[],
  env: Env,
  ev: (i: number, fallback?: any) => any,
  evAll: () => any[],
): any {
  const n = (i: number, def = 0) => { const v = ev(i, def); return isMatrix(v) ? toNum(v[0]?.[0]) : toNum(v); };
  const s = (i: number, def = '') => { const v = ev(i, def); return toStr(isMatrix(v) ? v[0]?.[0] : v); };
  const has = (i: number) => argNodes[i] != null;

  /* ----- engineering: base conversions ----- */
  const baseConv: Record<string, [number, number]> = {
    BIN2DEC: [2, 10], DEC2BIN: [10, 2], HEX2DEC: [16, 10], DEC2HEX: [10, 16],
    OCT2DEC: [8, 10], DEC2OCT: [10, 8], BIN2HEX: [2, 16], HEX2BIN: [16, 2],
    OCT2HEX: [8, 16], HEX2OCT: [16, 8], BIN2OCT: [2, 8], OCT2BIN: [8, 2],
  };
  if (baseConv[name]) {
    const [from, to] = baseConv[name];
    const bits = from === 2 ? 10 : from === 8 ? 10 : 40; // Excel two's-complement widths (bin/oct 10 digits, hex 10 digits=40 bits)
    let value: number;
    if (from === 10) {
      value = Math.trunc(n(0));
      const outBits = to === 2 ? 10 : to === 8 ? 10 : 40;
      const digits = to === 2 ? 10 : 10;
      if (value < -(2 ** (outBits - 1)) || value >= 2 ** (outBits - 1)) return '#NUM!';
      const unsigned = value < 0 ? 2 ** outBits + value : value;
      let text = unsigned.toString(to).toUpperCase();
      if (value < 0) text = text.padStart(digits, '0');
      else if (has(1)) text = text.padStart(Math.trunc(n(1)), '0');
      return text;
    }
    const text = s(0).trim().toUpperCase();
    const valid = from === 2 ? /^[01]+$/ : from === 8 ? /^[0-7]+$/ : /^[0-9A-F]+$/;
    if (!valid.test(text) || text.length > 10) return '#NUM!';
    value = parseInt(text, from);
    if (text.length === 10 && value >= 2 ** (bits - 1)) value -= 2 ** bits;
    if (to === 10) return value;
    const outBits = to === 2 ? 10 : to === 8 ? 10 : 40;
    const unsigned = value < 0 ? 2 ** outBits + value : value;
    let out = unsigned.toString(to).toUpperCase();
    if (value < 0) out = out.padStart(10, '0');
    else if (has(1)) out = out.padStart(Math.trunc(n(1)), '0');
    return out;
  }

  /* ----- engineering: complex numbers ----- */
  type Cx = { re: number; im: number; suffix: string };
  const parseCx = (v: any): Cx | null => {
    if (typeof v === 'number') return { re: v, im: 0, suffix: 'i' };
    const t = String(v ?? '').trim().replace(/\s/g, '');
    if (!t) return null;
    const suffix = /[ij]$/i.test(t) ? t.slice(-1).toLowerCase() : 'i';
    const body = /[ij]$/i.test(t) ? t.slice(0, -1) : t;
    // split real/imaginary at a + or - that is not an exponent sign and not leading
    let split = -1;
    for (let i = 1; i < body.length; i++) {
      if ((body[i] === '+' || body[i] === '-') && !/[eE]/.test(body[i - 1])) split = i;
    }
    const numPart = (x: string) => (x === '' || x === '+' ? 1 : x === '-' ? -1 : Number(x));
    if (/[ij]$/i.test(t)) {
      if (split < 0) {
        const im = numPart(body);
        return Number.isFinite(im) ? { re: 0, im, suffix } : null;
      }
      const re = Number(body.slice(0, split)), im = numPart(body.slice(split));
      return Number.isFinite(re) && Number.isFinite(im) ? { re, im, suffix } : null;
    }
    const re = Number(body);
    return Number.isFinite(re) ? { re, im: 0, suffix } : null;
  };
  const fmtCx = (re: number, im: number, suffix = 'i'): string => {
    const clean = (x: number) => (Object.is(x, -0) || Math.abs(x) < 1e-15 ? 0 : Math.round(x * 1e12) / 1e12);
    re = clean(re); im = clean(im);
    if (im === 0) return String(re);
    const imText = im === 1 ? suffix : im === -1 ? `-${suffix}` : `${im}${suffix}`;
    if (re === 0) return imText;
    return `${re}${im > 0 ? '+' : ''}${imText}`;
  };
  if (name === 'COMPLEX') {
    const suffix = has(2) ? s(2) : 'i';
    if (!['i', 'j'].includes(suffix)) return '#VALUE!';
    return fmtCx(n(0), n(1), suffix);
  }
  if (name.startsWith('IM')) {
    const a = parseCx(ev(0));
    if (!a) return '#NUM!';
    const suffix = a.suffix;
    switch (name) {
      case 'IMABS': return Math.hypot(a.re, a.im);
      case 'IMREAL': return a.re;
      case 'IMAGINARY': return a.im;
      case 'IMARGUMENT': return a.re === 0 && a.im === 0 ? '#DIV/0!' : Math.atan2(a.im, a.re);
      case 'IMCONJUGATE': return fmtCx(a.re, -a.im, suffix);
      case 'IMSUM': {
        let re = a.re, im = a.im;
        for (let i = 1; i < argNodes.length; i++) {
          for (const v of flatten(ev(i))) { const c = parseCx(v); if (!c) return '#NUM!'; re += c.re; im += c.im; }
        }
        return fmtCx(re, im, suffix);
      }
      case 'IMSUB': { const c = parseCx(ev(1)); return c ? fmtCx(a.re - c.re, a.im - c.im, suffix) : '#NUM!'; }
      case 'IMPRODUCT': {
        let re = a.re, im = a.im;
        for (let i = 1; i < argNodes.length; i++) {
          for (const v of flatten(ev(i))) {
            const c = parseCx(v); if (!c) return '#NUM!';
            [re, im] = [re * c.re - im * c.im, re * c.im + im * c.re];
          }
        }
        return fmtCx(re, im, suffix);
      }
      case 'IMDIV': {
        const c = parseCx(ev(1));
        if (!c || (c.re === 0 && c.im === 0)) return '#NUM!';
        const den = c.re * c.re + c.im * c.im;
        return fmtCx((a.re * c.re + a.im * c.im) / den, (a.im * c.re - a.re * c.im) / den, suffix);
      }
      case 'IMPOWER': {
        const power = n(1);
        const r = Math.hypot(a.re, a.im), theta = Math.atan2(a.im, a.re);
        const rp = r ** power;
        return fmtCx(rp * Math.cos(power * theta), rp * Math.sin(power * theta), suffix);
      }
      case 'IMSQRT': {
        const r = Math.sqrt(Math.hypot(a.re, a.im)), theta = Math.atan2(a.im, a.re) / 2;
        return fmtCx(r * Math.cos(theta), r * Math.sin(theta), suffix);
      }
      case 'IMEXP': {
        const e = Math.exp(a.re);
        return fmtCx(e * Math.cos(a.im), e * Math.sin(a.im), suffix);
      }
      case 'IMLN': case 'IMLOG10': case 'IMLOG2': {
        if (a.re === 0 && a.im === 0) return '#NUM!';
        const re = Math.log(Math.hypot(a.re, a.im)), im = Math.atan2(a.im, a.re);
        const div = name === 'IMLN' ? 1 : name === 'IMLOG10' ? Math.LN10 : Math.LN2;
        return fmtCx(re / div, im / div, suffix);
      }
      case 'IMSIN': return fmtCx(Math.sin(a.re) * Math.cosh(a.im), Math.cos(a.re) * Math.sinh(a.im), suffix);
      case 'IMCOS': return fmtCx(Math.cos(a.re) * Math.cosh(a.im), -Math.sin(a.re) * Math.sinh(a.im), suffix);
      case 'IMTAN': {
        const den = Math.cos(2 * a.re) + Math.cosh(2 * a.im);
        return den === 0 ? '#NUM!' : fmtCx(Math.sin(2 * a.re) / den, Math.sinh(2 * a.im) / den, suffix);
      }
      case 'IMSINH': return fmtCx(Math.sinh(a.re) * Math.cos(a.im), Math.cosh(a.re) * Math.sin(a.im), suffix);
      case 'IMCOSH': return fmtCx(Math.cosh(a.re) * Math.cos(a.im), Math.sinh(a.re) * Math.sin(a.im), suffix);
    }
  }
  switch (name) {
    case 'ERF': return has(1) ? erf(n(1)) - erf(n(0)) : erf(n(0));
    case 'ERFC': return 1 - erf(n(0));
    case 'DELTA': return n(0) === (has(1) ? n(1) : 0) ? 1 : 0;
    case 'GESTEP': return n(0) >= (has(1) ? n(1) : 0) ? 1 : 0;
    case 'CONVERT': return convertUnit(n(0), s(1), s(2));
  }
  return undefined;
}

const UNIT_TABLE: Record<string, { group: string; factor: number }> = {};
function defUnits(group: string, units: Record<string, number>) {
  for (const [u, f] of Object.entries(units)) UNIT_TABLE[u] = { group, factor: f };
}
defUnits('length', { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254, Nmi: 1852, ang: 1e-10, ly: 9.4607e15, parsec: 3.0857e16, Pica: 0.004233333 });
defUnits('mass', { g: 1, kg: 1000, lbm: 453.59237, ozm: 28.349523125, u: 1.66053906660e-24, ton: 907184.74 });
defUnits('time', { s: 1, sec: 1, min: 60, hr: 3600, day: 86400, yr: 31557600 });
defUnits('volume', { l: 1, L: 1, lt: 1, gal: 3.785411784, qt: 0.946352946, pt: 0.473176473, cup: 0.2365882365, oz: 0.0295735295625, tsp: 0.00492892159375, tbs: 0.01478676478125, m3: 1000, ft3: 28.316846592, in3: 0.016387064 });
defUnits('area', { m2: 1, ha: 10000, acre: 4046.8564224, ft2: 0.09290304, yd2: 0.83612736, mi2: 2589988.110336 });
defUnits('energy', { J: 1, e: 1e-7, c: 4.184, cal: 4.184, eV: 1.602176634e-19, Wh: 3600, kWh: 3600000, BTU: 1055.05585262 });
defUnits('power', { W: 1, hp: 745.6998715822702 });
defUnits('pressure', { Pa: 1, atm: 101325, mmHg: 133.322387415, psi: 6894.757293168 });
defUnits('speed', { 'm/s': 1, 'km/h': 1000 / 3600, mph: 0.44704, kn: 0.514444444 });
defUnits('force', { N: 1, dyn: 1e-5, lbf: 4.4482216152605 });
const UNIT_PREFIXES: Record<string, number> = { Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 1e2, e: 10, d: 0.1, c: 0.01, m: 0.001, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18, z: 1e-21, y: 1e-24 };
function resolveUnit(unit: string): { group: string; factor: number } | null {
  if (UNIT_TABLE[unit]) return UNIT_TABLE[unit];
  if (unit.length > 1) {
    const prefix = UNIT_PREFIXES[unit[0]];
    const base = UNIT_TABLE[unit.slice(1)];
    if (prefix && base && ['length', 'mass', 'volume', 'energy', 'power', 'pressure', 'force'].includes(base.group)) {
      return { group: base.group, factor: prefix * base.factor };
    }
  }
  return null;
}
function convertUnit(value: number, from: string, to: string): number | string {
  const temp = ['C', 'F', 'K', 'cel', 'fah', 'kel'];
  if (temp.includes(from) && temp.includes(to)) {
    const norm = (u: string) => (u === 'cel' ? 'C' : u === 'fah' ? 'F' : u === 'kel' ? 'K' : u);
    const f = norm(from), t = norm(to);
    const celsius = f === 'C' ? value : f === 'F' ? (value - 32) * 5 / 9 : value - 273.15;
    return t === 'C' ? celsius : t === 'F' ? celsius * 9 / 5 + 32 : celsius + 273.15;
  }
  const a = resolveUnit(from), c = resolveUnit(to);
  if (!a || !c || a.group !== c.group) return '#N/A';
  return value * a.factor / c.factor;
}
