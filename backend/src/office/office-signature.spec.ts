import {
  allSigned,
  currentSigner,
  nextWaitingSigner,
  signatureAuditMetadata,
  upsertShowSignatureElements,
  upsertWriterSignatureBlock,
  validateSignPayload,
  validateSignerIds,
} from './office-signature-logic';

const signer = (position: number, status: any) => ({ id: `s${position}`, userId: `u${position}`, position, status });

describe('office internal e-signature logic', () => {
  it('enforces signer order: only the current pending signer acts', () => {
    const signers = [signer(2, 'WAITING'), signer(1, 'PENDING'), signer(3, 'WAITING')];
    expect(currentSigner(signers)?.id).toBe('s1');
    expect(nextWaitingSigner(signers)?.id).toBe('s2');
    expect(allSigned(signers)).toBe(false);
    expect(allSigned([signer(1, 'SIGNED'), signer(2, 'SIGNED')])).toBe(true);
    expect(allSigned([])).toBe(false);
  });

  it('validates signer id lists (dedupe, cap, strings only)', () => {
    expect(validateSignerIds(['a', 'a', ' b ', 3, null])).toEqual(['a', 'b']);
    expect(validateSignerIds('nope')).toEqual([]);
    expect(validateSignerIds(Array.from({ length: 30 }, (_, i) => `u${i}`))).toHaveLength(20);
  });

  it('requires consent and a real drawn PNG or typed name', () => {
    expect(validateSignPayload({ method: 'TYPED', typedName: 'Osama' })).toEqual({ error: 'CONSENT_REQUIRED' });
    expect(validateSignPayload({ consent: true, method: 'DRAWN', imageDataUrl: 'data:text/html;base64,PHNjcmlwdD4=' })).toEqual({ error: 'SIGNATURE_IMAGE_INVALID' });
    const png = `data:image/png;base64,${Buffer.from('fake-png-bytes').toString('base64')}`;
    expect(validateSignPayload({ consent: true, method: 'DRAWN', imageDataUrl: png })).toEqual({ method: 'DRAWN', imageDataUrl: png });
    expect(validateSignPayload({ consent: true, method: 'TYPED', typedName: '  أسامة  ', typedStyle: 'bogus' })).toEqual({ method: 'TYPED', typedName: 'أسامة', typedStyle: 'script' });
    expect(validateSignPayload({ consent: true, method: 'TYPED', typedName: 'x' })).toEqual({ error: 'TYPED_NAME_REQUIRED' });
  });

  it('places then fills a Writer signature block in place', () => {
    const doc = { type: 'WRITER', blocks: [{ id: 'p1', type: 'paragraph', runs: [{ text: 'Contract' }] }] };
    const pending = upsertWriterSignatureBlock(doc, 'sig-1', {
      requestId: 'r1', signerId: 's1', signerName: 'Lina', signerEmail: 'lina@example.com', status: 'pending',
    });
    expect(pending.blocks).toHaveLength(2);
    expect(pending.blocks[1].type).toBe('signature');
    expect(pending.blocks[1].signature.status).toBe('pending');
    const signed = upsertWriterSignatureBlock(pending, 'sig-1', {
      requestId: 'r1', signerId: 's1', signerName: 'Lina', signerEmail: 'lina@example.com', status: 'signed',
      method: 'TYPED', typedName: 'Lina Haddad', signedAt: '2026-12-20T10:00:00.000Z', documentHash: 'a'.repeat(64),
    });
    expect(signed.blocks).toHaveLength(2);
    expect(signed.blocks[1].signature.typedName).toBe('Lina Haddad');
    expect(signed.blocks[1].runs[0].text).toContain('Signed by Lina');
  });

  it('places then fills Show signature elements on the last slide', () => {
    const doc = { type: 'SHOW', slides: [{ id: 'sl1', elements: [] }, { id: 'sl2', elements: [{ id: 't', type: 'text', text: 'Terms' }] }] };
    const pending = upsertShowSignatureElements(doc, 'sig-1', {
      requestId: 'r1', signerId: 's1', signerName: 'Omar', signerEmail: 'omar@example.com', status: 'pending',
    });
    expect(pending.slides[0].elements).toHaveLength(0);
    expect(pending.slides[1].elements.map((e: any) => e.id)).toEqual(['t', 'sig-1', 'sig-1-caption']);
    const signed = upsertShowSignatureElements(pending, 'sig-1', {
      requestId: 'r1', signerId: 's1', signerName: 'Omar', signerEmail: 'omar@example.com', status: 'signed',
      method: 'DRAWN', imageDataUrl: 'data:image/png;base64,AAAA', signedAt: '2026-12-20T10:00:00.000Z', documentHash: 'b'.repeat(64),
    });
    const mark = signed.slides[1].elements.find((e: any) => e.id === 'sig-1');
    expect(mark.type).toBe('image');
    expect(signed.slides[1].elements).toHaveLength(3);
  });

  it('audit metadata is honest: internal, not certified, no IP claim', () => {
    const meta = signatureAuditMetadata({ signerName: 'Lina', method: 'DRAWN', documentHashBefore: 'a'.repeat(64), versionNumber: 3 });
    expect(meta.internalSignature).toBe(true);
    expect(meta.certifiedCa).toBe(false);
    expect(meta).not.toHaveProperty('ip');
    expect(meta.documentHashBefore).toBe('a'.repeat(64));
  });
});
