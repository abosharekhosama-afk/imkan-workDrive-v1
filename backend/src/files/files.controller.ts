import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AccessAction, ResourceType } from '@prisma/client';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { parseResourceName } from '../common/parse-resource-name';
import { contentDispositionAttachment } from '../common/content-disposition';
import { IntegrationKeyAccess } from '../integration-keys/integration-key-access.decorator';
import { RecentService } from '../recent/recent.service';
import { FilesService } from './files.service';
import { parseUploadComplete } from './upload-complete.schema';
import { parseUploadRequest } from './upload-request.schema';
import { parseRestoreVersion } from './restore-version.schema';
import { parseBulkFileOperation, parseMoveCopy } from './operation.schema';
import { DlpService } from '../dlp/dlp.service';

@Controller('files')
export class FilesController {
  constructor(
    private readonly files: FilesService,
    private readonly recent: RecentService,
    private readonly dlpService: DlpService,
  ) {}

  /**
   * The version reference in `GET /files/:id/versions/:versionRef/download`
   * may be either a numeric `versionNumber` or a UUID `versionId`; dispatch
   * on shape so both addressing schemes share one route.
   */
  private static readonly UUID_REF_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  @IntegrationKeyAccess('files:write', { kind: 'bodyFolder', fields: ['folderId', 'folder_id'] })
  @Post('upload-request')
  requestUpload(
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
  ) {
    return this.files.requestUpload(user, parseUploadRequest(body));
  }

  @IntegrationKeyAccess('files:write', { kind: 'bodyFolder', fields: ['folderId', 'folder_id'] })
  @Post('upload-sessions')
  startResumableUpload(@CurrentUser() user: AccessTokenPayload, @Body() body: any) {
    return this.files.startResumableUpload(user, {
      folderId: body?.folderId ?? body?.folder_id ?? null,
      name: body?.name,
      mimeType: body?.mimeType ?? body?.mime_type,
      size: Number(body?.size),
      sha256: body?.sha256,
      partSize: body?.partSize === undefined && body?.part_size === undefined ? undefined : Number(body?.partSize ?? body?.part_size),
    });
  }

  @IntegrationKeyAccess('files:write', { kind: 'uploadSessionParam', param: 'sessionId' })
  @Get('upload-sessions/:sessionId')
  getResumableUpload(@CurrentUser() user: AccessTokenPayload, @Param('sessionId', new ParseUUIDPipe({ version: '4' })) sessionId: string) {
    return this.files.getResumableUpload(user, sessionId);
  }

  @IntegrationKeyAccess('files:write', { kind: 'uploadSessionParam', param: 'sessionId' })
  @Post('upload-sessions/:sessionId/parts/:partNumber')
  @UseInterceptors(FileInterceptor('chunk', { limits: { fileSize: 100 * 1024 * 1024, files: 1 } }))
  uploadResumablePart(
    @CurrentUser() user: AccessTokenPayload,
    @Param('sessionId', new ParseUUIDPipe({ version: '4' })) sessionId: string,
    @Param('partNumber') partNumber: string,
    @Headers('x-part-sha256') checksum: string,
    @UploadedFile() chunk: unknown,
  ) {
    return this.files.uploadResumablePart(user, sessionId, Number(partNumber), chunk, checksum);
  }

  @IntegrationKeyAccess('files:write', { kind: 'uploadSessionParam', param: 'sessionId' })
  @Post('upload-sessions/:sessionId/complete')
  completeResumableUpload(@CurrentUser() user: AccessTokenPayload, @Param('sessionId', new ParseUUIDPipe({ version: '4' })) sessionId: string) {
    return this.files.completeResumableUpload(user, sessionId);
  }

  @IntegrationKeyAccess('files:write', { kind: 'uploadSessionParam', param: 'sessionId' })
  @Delete('upload-sessions/:sessionId')
  abortResumableUpload(@CurrentUser() user: AccessTokenPayload, @Param('sessionId', new ParseUUIDPipe({ version: '4' })) sessionId: string) {
    return this.files.abortResumableUpload(user, sessionId);
  }

  @Post('upload-sessions/cleanup-expired')
  cleanupExpiredResumableUploads(@CurrentUser() user: AccessTokenPayload) {
    return this.files.cleanupExpiredResumableUploads(user);
  }

  @IntegrationKeyAccess('files:write', { kind: 'uploadVersionBody', field: 'upload_id' })
  @Post('upload-complete')
  completeUpload(
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
  ) {
    return this.files.completeUpload(user, parseUploadComplete(body).uploadId);
  }

  @Get('trash')
  listTrash(@CurrentUser() user: AccessTokenPayload) {
    return this.files.listTrash(user);
  }

  @Get('manage/large')
  listLargeFiles(@CurrentUser() user: AccessTokenPayload) {
    return this.files.listLargeFiles(user);
  }


  @Get(':id/dlp') dlp(@CurrentUser() user: AccessTokenPayload, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) { return this.dlpService.evaluate(user, id); }
  @Post(':id/dlp/labels/:labelId') addDlpLabel(@CurrentUser() user: AccessTokenPayload, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Param('labelId', new ParseUUIDPipe({ version: '4' })) labelId: string) { return this.dlpService.associateLabel(user, id, labelId); }
  @Delete(':id/dlp/labels/:labelId') removeDlpLabel(@CurrentUser() user: AccessTokenPayload, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Param('labelId', new ParseUUIDPipe({ version: '4' })) labelId: string) { return this.dlpService.removeLabel(user, id, labelId); }

  @IntegrationKeyAccess('files:read', { kind: 'fileParam', param: 'id' })
  @Get(':id/details')
  getDetails(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.files.getDetails(user, id);
  }


  @IntegrationKeyAccess('files:read', { kind: 'fileParam', param: 'id' })
  @Get(':id/preview-url')
  async getPreviewUrl(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    const result = await this.files.createPreviewUrl(user, id);
    void this.recent
      .record(user, ResourceType.FILE, id, AccessAction.PREVIEW)
      .catch(() => undefined);

    return result;
  }

  @Get('activity-feed')
  collaborationActivity(@CurrentUser() user: AccessTokenPayload, @Query('limit') limit?: string) {
    const parsed = limit ? Number(limit) : undefined;
    return this.files.collaborationActivity(user, Number.isFinite(parsed) ? parsed : 50);
  }

  @Get(':id/activities')
  listActivities(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('limit') limit?: string,
  ) {
    const parsed = limit ? Number(limit) : undefined;
    return this.files.listActivities(user, id, Number.isFinite(parsed) ? parsed : 20);
  }

  @IntegrationKeyAccess('files:read', { kind: 'fileParam', param: 'id' })
  @Get(':id/stream')
  async stream(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Res() response: Response,
    @Headers('range') range?: string,
  ) {
    await this.files.streamFile(user, id, response, range);
    void this.recent
      .record(user, ResourceType.FILE, id, AccessAction.PREVIEW)
      .catch(() => undefined);
  }

  @IntegrationKeyAccess('files:read', { kind: 'fileParam', param: 'id' })
  @Get(':id/download')
  async download(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    const result = await this.files.createDownloadUrl(user, id);
    void this.recent
      .record(user, ResourceType.FILE, id, AccessAction.DOWNLOAD)
      .catch(() => undefined);
    return result;
  }

  @Post('bulk/download')
  async bulkDownload(
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: { items?: unknown },
    @Res() response: Response,
  ): Promise<void> {
    const archive = await this.files.createBulkDownloadArchive(user, body?.items);
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader(
      'Content-Disposition',
      contentDispositionAttachment('imkan-files.zip'),
    );
    response.setHeader('Content-Length', String(archive.length));
    // Prevent intermediate caches from storing ZIP contents that may include sensitive files.
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.send(archive);
  }

  @Get(':id/versions')
  getVersionHistory(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.files.getVersionHistory(user, id);
  }

  @Post(':id/versions')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 512 * 1024 * 1024, files: 1 } }))
  uploadNewVersion(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UploadedFile() file: unknown,
  ) {
    return this.files.uploadNewVersion(user, id, file);
  }

  @Post(':id/versions/:versionId/restore')
  restoreVersionById(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('versionId', new ParseUUIDPipe({ version: '4' })) versionId: string,
  ) {
    return this.files.restoreVersionById(user, id, versionId);
  }

  /** Soft-delete one or more non-current versions (Zoho WorkDrive parity). */
  @Post(':id/versions/bulk-delete')
  bulkDeleteVersions(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: { versionIds?: string[] },
  ) {
    const versionIds = Array.isArray(body?.versionIds) ? body.versionIds.filter((v) => typeof v === 'string') : [];
    return this.files.bulkDeleteVersions(user, id, versionIds);
  }

  @Get(':id/versions/:versionRef/download')
  async downloadVersion(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('versionRef') versionRef: string,
  ) {
    const isUuid = FilesController.UUID_REF_RE.test(versionRef);
    const versionNumber = Number(versionRef);
    if (!isUuid && (!Number.isInteger(versionNumber) || versionNumber < 1)) {
      throw new BadRequestException('Invalid version reference');
    }
    const result = isUuid
      ? await this.files.createVersionDownloadUrlById(user, id, versionRef)
      : await this.files.createVersionDownloadUrl(user, id, versionNumber);
    void this.recent
      .record(user, ResourceType.FILE, id, AccessAction.DOWNLOAD)
      .catch(() => undefined);
    return result;
  }

  @Post(':id/restore-version')
  restoreVersion(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: unknown,
  ) {
    return this.files.restoreVersion(user, id, parseRestoreVersion(body).versionNumber);
  }

  @Patch(':id/move')
  move(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: unknown,
  ) {
    return this.files.move(user, id, parseMoveCopy(body));
  }

  @Post(':id/copy')
  copy(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: unknown,
  ) {
    return this.files.copy(user, id, parseMoveCopy(body));
  }

  @Delete(':id/permanent')
  permanentDelete(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.files.permanentDelete(user, id);
  }

  @Post('bulk/move')
  bulkMove(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    return this.files.bulkMove(user, parseBulkFileOperation(body));
  }

  @Post('bulk/trash')
  bulkTrash(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    return this.files.bulkTrash(user, parseBulkFileOperation(body));
  }

  @Post('bulk/permanent-delete')
  bulkPermanentDelete(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    return this.files.bulkPermanentDelete(user, parseBulkFileOperation(body));
  }

  @Post('trash/empty')
  emptyTrash(@CurrentUser() user: AccessTokenPayload) {
    return this.files.emptyTrash(user);
  }

  @Post(':id/restore')
  restore(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.files.restore(user, id);
  }

  @Post(':id/control/:action')
  controlFile(@CurrentUser() user: AccessTokenPayload, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Param('action') action: string) {
    const allowed = ['check-out', 'check-in', 'mark-final', 'enable-editing', 'reindex'];
    if (!allowed.includes(action)) throw new BadRequestException('Unsupported file action');
    const mapped = ({ 'check-out': 'CHECK_OUT', 'check-in': 'CHECK_IN', 'mark-final': 'MARK_FINAL', 'enable-editing': 'ENABLE_EDITING', reindex: 'REINDEX' } as const)[action as 'check-out' | 'check-in' | 'mark-final' | 'enable-editing' | 'reindex'];
    return this.files.setFileControl(user, id, mapped);
  }

  @Patch(':id')
  rename(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: unknown,
  ) {
    return this.files.rename(user, id, parseResourceName(body).name);
  }

  @IntegrationKeyAccess('files:write', { kind: 'fileParam', param: 'id' })
  @Delete(':id')
  trash(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.files.trash(user, id);
  }
}