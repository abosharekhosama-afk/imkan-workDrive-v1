/**
 * Pure logic for IMKAN Office internal e-signature.
 *
 * Honest scope: this is an internal electronic signature (drawn/typed mark
 * + consent + ordered signers + document content hash + audit trail). It is
 * NOT a certified-CA / qualified electronic signature and must be labelled
 * as such in the UI (ar/en).
 */

export type SignatureSignerState = {
  id: string;
  userId: string;
  position: number;
  status: 'WAITING' | 'PENDING' | 'SIGNED' | 'DECLINED' | 'SKIPPED';
};

export const SIGNATURE_TYPED_STYLES = ['script', 'serif', 'sans', 'hand'] as const;
export type SignatureTypedStyle = (typeof SIGNATURE_TYPED_STYLES)[number];

export const MAX_SIGNERS = 20;
export const MAX_SIGNATURE_IMAGE_BYTES = 400_000;

export function validateSignerIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw
    .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    .map((x) => x.trim().slice(0, 100));
  return [...new Set(ids)].slice(0, MAX_SIGNERS);
}

/** The signer whose turn it is (lowest position still PENDING), or null. */
export function currentSigner<T extends SignatureSignerState>(signers: T[]): T | null {
  return (
    [...signers]
      .sort((a, b) => a.position - b.position)
      .find((s) => s.status === 'PENDING') ?? null
  );
}

export function nextWaitingSigner<T extends SignatureSignerState>(signers: T[]): T | null {
  return (
    [...signers]
      .sort((a, b) => a.position - b.position)
      .find((s) => s.status === 'WAITING') ?? null
  );
}

export function allSigned(signers: SignatureSignerState[]): boolean {
  return signers.length > 0 && signers.every((s) => s.status === 'SIGNED');
}

export type SignPayload =
  | { method: 'DRAWN'; imageDataUrl: string }
  | { method: 'TYPED'; typedName: string; typedStyle: SignatureTypedStyle };

/** Validate a sign payload; returns an error code string or the clean payload. */
export function validateSignPayload(raw: unknown): SignPayload | { error: string } {
  const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  if (body.consent !== true) return { error: 'CONSENT_REQUIRED' };
  if (body.method === 'DRAWN') {
    const image = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image)) {
      return { error: 'SIGNATURE_IMAGE_INVALID' };
    }
    const bytes = Math.floor((image.length - 'data:image/png;base64,'.length) * 0.75);
    if (bytes <= 0 || bytes > MAX_SIGNATURE_IMAGE_BYTES) {
      return { error: 'SIGNATURE_IMAGE_TOO_LARGE' };
    }
    return { method: 'DRAWN', imageDataUrl: image };
  }
  if (body.method === 'TYPED') {
    const typedName = typeof body.typedName === 'string' ? body.typedName.trim().slice(0, 255) : '';
    if (typedName.length < 2) return { error: 'TYPED_NAME_REQUIRED' };
    const typedStyle = SIGNATURE_TYPED_STYLES.includes(body.typedStyle as SignatureTypedStyle)
      ? (body.typedStyle as SignatureTypedStyle)
      : 'script';
    return { method: 'TYPED', typedName, typedStyle };
  }
  return { error: 'SIGNATURE_METHOD_INVALID' };
}

export type SignatureBlockData = {
  requestId: string;
  signerId: string;
  signerName: string;
  signerEmail: string;
  status: 'pending' | 'signed' | 'declined';
  method?: 'DRAWN' | 'TYPED';
  imageDataUrl?: string;
  typedName?: string;
  typedStyle?: string;
  signedAt?: string;
  documentHash?: string;
  placementLabel?: string;
};

/**
 * Append/replace signature placeholder blocks in a Writer document.
 * Placeholder blocks are created at request time (one per signer, ordered);
 * signing fills the signer's own block in place.
 */
export function upsertWriterSignatureBlock(content: any, blockId: string, data: SignatureBlockData): any {
  const doc = content && typeof content === 'object' ? content : {};
  const blocks = Array.isArray(doc.blocks) ? [...doc.blocks] : [];
  const label =
    data.status === 'signed'
      ? `Signed by ${data.signerName} · ${data.signedAt ?? ''}`
      : data.status === 'declined'
        ? `Signature declined by ${data.signerName}`
        : `Signature pending: ${data.signerName}`;
  const block = {
    id: blockId,
    type: 'signature',
    direction: 'auto',
    align: 'start',
    runs: [{ text: label }],
    lineSpacing: 1.5,
    spaceBefore: 8,
    spaceAfter: 8,
    signature: data,
  };
  const index = blocks.findIndex((b: any) => b?.id === blockId);
  if (index >= 0) blocks[index] = { ...blocks[index], ...block };
  else blocks.push(block);
  return { ...doc, blocks };
}

/**
 * Append/replace a signature element pair on the last Show slide:
 * the signature mark (image for drawn, styled text for typed/pending)
 * plus a caption line with signer + timestamp + short hash.
 */
export function upsertShowSignatureElements(content: any, elementId: string, data: SignatureBlockData): any {
  const doc = content && typeof content === 'object' ? content : {};
  const slides = Array.isArray(doc.slides) && doc.slides.length ? [...doc.slides] : [];
  if (!slides.length) return doc;
  const slideIndex = slides.length - 1;
  const slide = { ...slides[slideIndex] };
  const elements = Array.isArray(slide.elements) ? [...slide.elements] : [];
  const existing = elements.findIndex((e: any) => e?.id === elementId);
  const slot = existing >= 0 ? elements[existing] : null;
  const y = slot?.y ?? Math.min(78, 58 + elements.filter((e: any) => String(e?.id ?? '').startsWith('sig-')).length * 9);
  const mark: any =
    data.status === 'signed' && data.method === 'DRAWN' && data.imageDataUrl
      ? { id: elementId, type: 'image', name: `Signature ${data.signerName}`, x: 8, y, width: 26, height: 8, src: data.imageDataUrl }
      : {
          id: elementId,
          type: 'text',
          name: `Signature ${data.signerName}`,
          x: 8,
          y,
          width: 40,
          height: 8,
          text:
            data.status === 'signed'
              ? data.typedName || data.signerName
              : data.status === 'declined'
                ? `✕ ${data.signerName}`
                : `Signature: ${data.signerName} …`,
          fontSize: data.status === 'signed' ? 28 : 16,
          italic: data.status === 'signed',
          color: data.status === 'declined' ? '#b91c1c' : '#111827',
          align: 'start',
        };
  const captionId = `${elementId}-caption`;
  const caption: any = {
    id: captionId,
    type: 'text',
    name: `Signature caption ${data.signerName}`,
    x: 8,
    y: Math.min(94, y + 8.5),
    width: 60,
    height: 5,
    text:
      data.status === 'signed'
        ? `${data.signerName} · ${data.signedAt ?? ''} · SHA-256 ${(data.documentHash ?? '').slice(0, 12)}…`
        : data.status === 'declined'
          ? `${data.signerName} declined to sign`
          : `${data.signerName} — awaiting signature`,
    fontSize: 11,
    color: '#475569',
    align: 'start',
  };
  const without = elements.filter((e: any) => e?.id !== elementId && e?.id !== captionId);
  slide.elements = [...without, mark, caption];
  slides[slideIndex] = slide;
  return { ...doc, slides };
}

export function signatureAuditMetadata(input: {
  signerName?: string;
  method?: string;
  documentHashBefore?: string;
  documentHashAfter?: string;
  versionNumber?: number;
  reason?: string;
}): Record<string, unknown> {
  // Honest fields only: who/when (event row), method, hashes, version.
  // No IP / geolocation is collected, so none is claimed.
  const out: Record<string, unknown> = { internalSignature: true, certifiedCa: false };
  if (input.signerName) out.signerName = input.signerName;
  if (input.method) out.method = input.method;
  if (input.documentHashBefore) out.documentHashBefore = input.documentHashBefore;
  if (input.documentHashAfter) out.documentHashAfter = input.documentHashAfter;
  if (input.versionNumber !== undefined) out.versionNumber = input.versionNumber;
  if (input.reason) out.reason = input.reason.slice(0, 1000);
  return out;
}
