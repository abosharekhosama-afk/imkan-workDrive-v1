import { cellKey, cloneWorkbook, parseKey, type Sheet, type Workbook } from './model.ts';
import { rangeBounds } from './selection-logic.ts';

/**
 * Sheet/range protection (app-level).
 *
 * Honest scope: this is an in-app editing guard, not encryption. The password
 * is never stored; only a salted SHA-256 hash is kept in the document model,
 * so the plain password cannot be read back from a saved file. Anyone with
 * raw access to the document JSON could remove the protection block, exactly
 * like Excel sheet protection without workbook encryption.
 */

/* Pure-TS SHA-256 (sync, so model code and tests do not need async crypto). */
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32));
  let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let chunk = 0; chunk < padded.length; chunk += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(chunk + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + s1 + ch + K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h = h.map((v, i) => (v + [a, b, c, d, e, f, g, hh][i]) >>> 0);
  }
  return h.map((v) => v.toString(16).padStart(8, '0')).join('');
}

export function makeSalt(): string {
  const arr = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(arr);
  else for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  return [...arr].map((v) => v.toString(16).padStart(2, '0')).join('');
}
export const hashPassword = (password: string, salt: string) => sha256Hex(`${salt}:${password}`);
export function verifyPassword(password: string, salt?: string, hash?: string): boolean {
  if (!hash) return true;
  if (!salt) return false;
  return hashPassword(password, salt) === hash;
}

function active(w: Workbook) {
  return w.sheets.find((s) => s.id === w.activeSheet) ?? w.sheets[0];
}

export function protectSheet(workbook: Workbook, password?: string): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const salt = password ? makeSalt() : undefined;
  sheet.protection = {
    ...(sheet.protection ?? { enabled: true }),
    enabled: true,
    salt,
    passwordHash: password ? hashPassword(password, salt!) : undefined,
  };
  return n;
}
export function unprotectSheet(workbook: Workbook, password = ''): { workbook: Workbook; ok: boolean } {
  const sheet = active(workbook);
  if (!sheet.protection?.enabled) return { workbook, ok: true };
  if (!verifyPassword(password, sheet.protection.salt, sheet.protection.passwordHash)) {
    return { workbook, ok: false };
  }
  const n = cloneWorkbook(workbook);
  const target = active(n);
  target.protection = { ...target.protection, enabled: false, passwordHash: undefined, salt: undefined };
  return { workbook: n, ok: true };
}
export function protectRange(workbook: Workbook, start: string, end: string, password?: string): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const b = rangeBounds(start, end);
  const salt = password ? makeSalt() : undefined;
  const ranges = [...(sheet.protection?.ranges ?? [])];
  ranges.push({
    id: `prot-${Date.now()}-${ranges.length}`,
    range: `${b.start}:${b.end}`,
    salt,
    passwordHash: password ? hashPassword(password, salt!) : undefined,
  });
  sheet.protection = { enabled: sheet.protection?.enabled ?? false, passwordHash: sheet.protection?.passwordHash, salt: sheet.protection?.salt, ranges };
  return n;
}
export function removeRangeProtection(
  workbook: Workbook,
  rangeId: string,
  password = '',
): { workbook: Workbook; ok: boolean } {
  const sheet = active(workbook);
  const entry = sheet.protection?.ranges?.find((r) => r.id === rangeId);
  if (!entry) return { workbook, ok: true };
  if (!verifyPassword(password, entry.salt, entry.passwordHash)) return { workbook, ok: false };
  const n = cloneWorkbook(workbook);
  const target = active(n);
  target.protection = {
    ...target.protection,
    enabled: target.protection?.enabled ?? false,
    ranges: (target.protection?.ranges ?? []).filter((r) => r.id !== rangeId),
  };
  return { workbook: n, ok: true };
}
/** Lock or unlock individual cells (locked is the default when sheet protection is on). */
export function setCellsLocked(workbook: Workbook, start: string, end: string, locked: boolean): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const b = rangeBounds(start, end);
  const a = parseKey(b.start)!, c = parseKey(b.end)!;
  for (let r = a.row; r <= c.row; r++) {
    for (let col = a.col; col <= c.col; col++) {
      const key = cellKey(r, col);
      sheet.cells[key] = { ...(sheet.cells[key] ?? { value: null }), locked };
    }
  }
  return n;
}

export function keyInRange(key: string, range: string): boolean {
  const [start, end] = range.split(':');
  const b = rangeBounds(start, end ?? start);
  const a = parseKey(b.start)!, c = parseKey(b.end)!, p = parseKey(key);
  return !!p && p.row >= a.row && p.row <= c.row && p.col >= a.col && p.col <= c.col;
}

/**
 * Is editing this cell blocked? `unlocked` holds session unlock tokens:
 * `sheet:<sheetId>` for sheet protection, `range:<rangeId>` for ranges.
 */
export function isCellProtected(sheet: Sheet, key: string, unlocked: ReadonlySet<string> = new Set()): boolean {
  const protection = sheet.protection;
  if (!protection) return false;
  for (const entry of protection.ranges ?? []) {
    if (keyInRange(key, entry.range) && !unlocked.has(`range:${entry.id}`)) return true;
  }
  if (protection.enabled && !unlocked.has(`sheet:${sheet.id}`)) {
    return sheet.cells[key]?.locked !== false;
  }
  return false;
}
export function firstProtectedKey(
  sheet: Sheet,
  keys: string[],
  unlocked: ReadonlySet<string> = new Set(),
): string | null {
  return keys.find((key) => isCellProtected(sheet, key, unlocked)) ?? null;
}

/** First protected key inside a range without enumerating huge ranges. */
export function firstProtectedInRange(sheet: Sheet, start: string, end: string, unlocked: ReadonlySet<string> = new Set()): string | null {
  const a = parseKey(start); const b = parseKey(end);
  if (!a || !b) return null;
  const r1 = Math.min(a.row, b.row), r2 = Math.max(a.row, b.row);
  const c1 = Math.min(a.col, b.col), c2 = Math.max(a.col, b.col);
  const area = (r2 - r1 + 1) * (c2 - c1 + 1);
  if (area <= 5000) {
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
      const key = cellKey(r, c);
      if (isCellProtected(sheet, key, unlocked)) return key;
    }
    return null;
  }
  // Huge range: check stored cells, then reason about default-locked empties.
  for (const key of Object.keys(sheet.cells)) {
    const p = parseKey(key);
    if (p && p.row >= r1 && p.row <= r2 && p.col >= c1 && p.col <= c2 && isCellProtected(sheet, key, unlocked)) return key;
  }
  const protection = sheet.protection;
  if (protection?.enabled && !unlocked.has(`sheet:${sheet.id}`)) return cellKey(r1, c1);
  for (const entry of protection?.ranges ?? []) {
    if (unlocked.has(`range:${entry.id}`)) continue;
    const parts = entry.range.split(':');
    const pa = parseKey(parts[0]); const pb = parseKey(parts[1] ?? parts[0]);
    if (!pa || !pb) continue;
    const rr = Math.max(r1, Math.min(pa.row, pb.row));
    const cc = Math.max(c1, Math.min(pa.col, pb.col));
    if (rr <= Math.min(r2, Math.max(pa.row, pb.row)) && cc <= Math.min(c2, Math.max(pa.col, pb.col))) return cellKey(rr, cc);
  }
  return null;
}
