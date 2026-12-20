/**
 * Media embed rules. There is no per-element upload endpoint in WorkDrive
 * office documents, so uploaded media is stored as a data URL inside the
 * document — capped honestly so saves stay under the backend element cap
 * (src is truncated at 2,000,000 chars on save; a larger file would be
 * silently corrupted, so it is rejected up front instead).
 */
export const MEDIA_DATA_URL_MAX_CHARS = 1_900_000;
/** ~1.4 MB binary → ~1.87M base64 chars, under the cap above. */
export const MEDIA_UPLOAD_MAX_BYTES = 1_400_000;
export const POSTER_UPLOAD_MAX_BYTES = 700_000;

export type MediaKind = 'video' | 'audio';

export function validateMediaUrl(url: string, kind: MediaKind): { ok: true; url: string } | { ok: false; reason: 'empty' | 'not-https' | 'too-large' | 'wrong-kind' } {
  const value = (url || '').trim();
  if (!value) return { ok: false, reason: 'empty' };
  if (value.startsWith('data:')) {
    if (value.length > MEDIA_DATA_URL_MAX_CHARS) return { ok: false, reason: 'too-large' };
    if (!new RegExp(`^data:${kind}/`, 'i').test(value)) return { ok: false, reason: 'wrong-kind' };
    return { ok: true, url: value };
  }
  let parsed: URL;
  try { parsed = new URL(value); } catch { return { ok: false, reason: 'not-https' }; }
  if (parsed.protocol !== 'https:') return { ok: false, reason: 'not-https' };
  return { ok: true, url: value };
}

export function validateMediaFile(file: { size: number; type: string }, kind: MediaKind): { ok: true } | { ok: false; reason: 'too-large' | 'wrong-kind' } {
  if (!file.type.startsWith(`${kind}/`)) return { ok: false, reason: 'wrong-kind' };
  if (file.size > MEDIA_UPLOAD_MAX_BYTES) return { ok: false, reason: 'too-large' };
  return { ok: true };
}

export function validatePosterUrl(url: string): boolean {
  const value = (url || '').trim();
  if (!value) return false;
  if (/^data:image\//i.test(value)) return value.length <= MEDIA_DATA_URL_MAX_CHARS;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

export function mediaKindLabel(src: string | undefined, kind: MediaKind): 'url' | 'upload' | 'empty' {
  if (!src) return 'empty';
  return src.startsWith('data:') ? 'upload' : 'url';
}
