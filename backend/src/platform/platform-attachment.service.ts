import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { runWithTenant } from '../auth/tenant-context';
import {
  buildPlatformPrivateObjectKey,
  type PlatformAttachmentKind,
} from '../storage/object-key';
import { STORAGE_SERVICE, type StorageService } from '../storage/storage.types';

export type ScanStatus = 'NOT_SCANNED' | 'PENDING' | 'CLEAN' | 'INFECTED' | 'ERROR';

/**
 * Malware scan hook. There is NO scan engine in the platform today, so
 * the honest default reports NOT_SCANNED — the UI/API must never claim
 * an attachment was scanned. When the owner configures an engine
 * (MALWARE_SCAN_WEBHOOK_URL), bytes are POSTed to it and its verdict
 * ({status:'CLEAN'|'INFECTED'}) is recorded; any failure is ERROR,
 * never silently CLEAN.
 */
@Injectable()
export class MalwareScanHook {
  private readonly logger = new Logger(MalwareScanHook.name);
  constructor(private readonly config: ConfigService) {}

  configured(): boolean {
    return Boolean(this.config.get<string>('MALWARE_SCAN_WEBHOOK_URL'));
  }

  async scan(bytes: Buffer, meta: { fileName: string; mimeType: string; sha256: string }): Promise<{ status: ScanStatus; detail: string | null }> {
    const url = this.config.get<string>('MALWARE_SCAN_WEBHOOK_URL');
    if (!url) return { status: 'NOT_SCANNED', detail: 'No malware scan engine configured' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...meta, contentBase64: bytes.toString('base64') }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { status: 'ERROR', detail: `Scan engine HTTP ${res.status}` };
      const body: any = await res.json().catch(() => null);
      if (body?.status === 'CLEAN') return { status: 'CLEAN', detail: null };
      if (body?.status === 'INFECTED') return { status: 'INFECTED', detail: String(body.detail ?? 'Infected') };
      return { status: 'ERROR', detail: 'Scan engine returned no verdict' };
    } catch (error) {
      this.logger.warn(`malware scan failed: ${error instanceof Error ? error.message : error}`);
      return { status: 'ERROR', detail: 'Scan engine unreachable' };
    }
  }
}

/**
 * Private storage for support-ticket attachments and transfer receipts.
 * Bytes go to the existing S3-compatible (R2) / local-disk abstraction
 * under platform_private/{orgId}/{kind}/{id}; the DB row keeps only the
 * key + sha256 + scan status. Legacy rows with inline contentBase64 are
 * still readable (fallback) until migrated. Access is always preceded
 * by a DB ownership check in the calling service; signed URLs are
 * short-lived and issued only after that check.
 */
@Injectable()
export class PlatformAttachmentService {
  constructor(
    @Optional() @Inject(STORAGE_SERVICE) private readonly storage: StorageService | null,
    private readonly scanHook: MalwareScanHook,
  ) {}

  available(): boolean {
    return Boolean(this.storage);
  }

  async store(input: {
    orgId: string;
    kind: PlatformAttachmentKind;
    attachmentId?: string;
    uploaderId: string;
    fileName: string;
    mimeType: string;
    bytes: Buffer;
    sha256: string;
  }): Promise<{ id: string; storageKey: string | null; contentBase64: string | null; scanStatus: ScanStatus; scanDetail: string | null }> {
    const id = input.attachmentId ?? randomUUID();
    const scan = await this.scanHook.scan(input.bytes, {
      fileName: input.fileName,
      mimeType: input.mimeType,
      sha256: input.sha256,
    });
    if (!this.storage) {
      // No storage driver wired (should not happen in the app module):
      // keep bytes inline rather than losing the attachment, and say so.
      return { id, storageKey: null, contentBase64: input.bytes.toString('base64'), scanStatus: scan.status, scanDetail: scan.detail };
    }
    const storageKey = buildPlatformPrivateObjectKey(input.orgId, input.kind, id);
    await runWithTenant({ orgId: input.orgId, userId: input.uploaderId }, () =>
      this.storage!.storeObject(
        {
          fileId: id,
          versionId: id,
          ownerOrgId: input.orgId,
          storageKey,
          contentType: input.mimeType,
          fileName: input.fileName,
          checksum: input.sha256,
        },
        input.bytes,
      ),
    );
    return { id, storageKey, contentBase64: null, scanStatus: scan.status, scanDetail: scan.detail };
  }

  /** Read bytes for an already-authorized attachment row. */
  async read(row: {
    orgId: string;
    storageKey?: string | null;
    contentBase64?: string | null;
  }): Promise<Buffer> {
    if (row.storageKey && this.storage) {
      return runWithTenant({ orgId: row.orgId, userId: 'platform-attachment' }, () =>
        this.storage!.readStoredObject(row.storageKey!),
      );
    }
    if (row.contentBase64) return Buffer.from(row.contentBase64, 'base64');
    throw new Error('Attachment bytes are unavailable');
  }

  /** Short-lived signed download URL (R2/S3 presign or local token). */
  async signedDownloadUrl(row: {
    orgId: string;
    attachmentId: string;
    storageKey?: string | null;
    fileName: string;
    mimeType: string;
  }): Promise<{ url: string; expiresInSeconds: number } | null> {
    if (!row.storageKey || !this.storage) return null;
    const signed = await runWithTenant({ orgId: row.orgId, userId: 'platform-attachment' }, () =>
      this.storage!.createDownloadUrl({
        fileId: row.attachmentId,
        versionId: row.attachmentId,
        ownerOrgId: row.orgId,
        storageKey: row.storageKey!,
        contentType: row.mimeType,
        fileName: row.fileName,
        disposition: 'attachment',
      }),
    );
    return { url: signed.url, expiresInSeconds: signed.expiresInSeconds };
  }
}
