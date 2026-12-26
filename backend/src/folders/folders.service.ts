import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FileType, FileStatus, TeamFolderRole, ResourceType } from '@prisma/client';
import type { AccessTokenPayload } from '../auth/jwt.types';
import {
  PermissionService,
  type AccessibleResource,
} from '../permissions/permission.service';
import { EffectivePermissionService } from '../permissions/effective-permission.service';
import { PrismaService } from '../prisma/prisma.service';
import { Inject } from '@nestjs/common';
import { STORAGE_SERVICE, type StorageService } from '../storage/storage.types';
import { CreateFolderInput } from './create-folder.schema';
import type { EnsurePathInput } from './ensure-path.schema';
import { createHash } from 'node:crypto';
import type { BulkFolderOperationInput, FolderMoveCopyInput } from './operation.schema';
import { randomUUID } from 'node:crypto';
import { WorkflowEngineService } from '../workflows/workflow-engine.service';
import { MetadataService } from '../metadata/metadata.service';
import { FollowsService } from '../follows/follows.service';
import { AuditAction } from '@prisma/client';
import { applyListingPage, type ListingPageQuery } from './folder-listing-pagination';

@Injectable()
export class FoldersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
    private readonly effective: EffectivePermissionService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    @Inject(forwardRef(() => WorkflowEngineService)) private readonly workflowEngine: WorkflowEngineService,
    private readonly metadata: MetadataService,
    private readonly follows: FollowsService,
  ) {}


  private dispatchWorkflowFolderEvent(user: AccessTokenPayload, eventType: string, folder: { id: string; name: string; parentId?: string | null }) {
    void this.workflowEngine.executeTrigger(user, { eventType, fileId: folder.id, name: folder.name, mimeType: null, fileType: 'OTHER', size: '0', userId: user.sub, folderId: folder.parentId ?? null, resourceType: 'FOLDER' }).catch(() => undefined);
  }


  async move(user: AccessTokenPayload, id: string, input: FolderMoveCopyInput) {
    const folder = await this.requireMutableFolder(user, id);
    if (input.destinationFolderId === id) throw new BadRequestException('A folder cannot be moved into itself');
    if (input.destinationFolderId) await this.assertDestination(user, input.destinationFolderId, id);
    const mandate = await this.metadata.validateMandatedTemplateForDestination(user, input.destinationFolderId, 'FOLDERS', input.templateId, input.customFields ?? {});
    const updated = await this.prisma.folder.update({ where: { id }, data: { parentId: input.destinationFolderId } });
    if (mandate) await this.metadata.associateFolder(user, id, mandate.templateId, mandate.values);
    await this.prisma.auditLog.create({ data: { orgId: user.org_id, actorId: user.sub, action: 'FOLDER_MOVED', resourceType: 'FOLDER', resourceId: id } });
    this.dispatchWorkflowFolderEvent(user, 'move', updated);
    void this.follows.notifyResourceEvent({
      orgId: user.org_id,
      resourceType: ResourceType.FOLDER,
      resourceId: updated.id,
      actorUserId: user.sub,
      action: AuditAction.MOVE,
      resourceName: updated.name,
    }).catch(() => undefined);
    return updated;
  }

  async copy(user: AccessTokenPayload, id: string, input: FolderMoveCopyInput) {
    const folder = await this.requireMutableFolder(user, id);
    if (input.destinationFolderId) await this.assertDestination(user, input.destinationFolderId, id);
    const mandate = await this.metadata.validateMandatedTemplateForDestination(user, input.destinationFolderId, 'FOLDERS', input.templateId, input.customFields ?? {});
    const destination = input.destinationFolderId ? await this.prisma.folder.findFirst({ where: { id: input.destinationFolderId }, select: { teamFolderId: true } }) : null;
    const targetTeamFolderId = destination?.teamFolderId ?? null;
    const copyTree = async (sourceId: string, parentId: string | null): Promise<string> => {
      const source = await this.prisma.folder.findFirst({ where: { id: sourceId }, include: { files: { include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } } }, children: true } });
      if (!source) throw new NotFoundException('Folder not found');
      const newId = randomUUID();
      await this.prisma.folder.create({ data: { id: newId, orgId: user.org_id, teamFolderId: targetTeamFolderId, parentId, name: source.name, ownerId: user.sub } });
      for (const file of source.files) { const version=file.versions[0]; if(!version) continue; const newFileId=randomUUID(); await this.prisma.file.create({data:{id:newFileId,orgId:user.org_id,folderId:newId,name:file.name,originalName:file.originalName,extension:file.extension,mimeType:file.mimeType,fileType:file.fileType,size:file.size,sha256Hash:file.sha256Hash,ownerId:user.sub}}); await this.prisma.fileVersion.create({data:{id:randomUUID(),orgId:user.org_id,fileId:newFileId,versionNumber:1,storageObjectId:version.storageObjectId,size:version.size,mimeType:version.mimeType,extension:version.extension,sha256Hash:version.sha256Hash,uploadedById:user.sub}}); }
      for (const child of source.children) await copyTree(child.id,newId);
      return newId;
    };
    const copiedId=await copyTree(folder.id,input.destinationFolderId);
    if (mandate) await this.metadata.associateFolder(user, copiedId, mandate.templateId, mandate.values);
    await this.prisma.auditLog.create({ data: { orgId: user.org_id, actorId: user.sub, action: 'FOLDER_COPIED', resourceType: 'FOLDER', resourceId: copiedId } });
    const copied = await this.prisma.folder.findUnique({where:{id:copiedId}});
    if (copied) {
      this.dispatchWorkflowFolderEvent(user, 'copy', copied);
      void this.follows.notifyResourceEvent({ orgId: user.org_id, resourceType: ResourceType.FOLDER, resourceId: copied.id, actorUserId: user.sub, action: AuditAction.COPY, resourceName: copied.name }).catch(() => undefined);
    }
    return copied;
  }

  async permanentDelete(user: AccessTokenPayload, id: string) {
    const folder = await this.requireMutableFolder(user, id);
    const descendants = await this.collectDescendantFiles(id);
    const doomedIds = descendants.map((file) => file.id);
    const objectIds = [...new Set(descendants.flatMap((file) => file.versions.map((version) => version.storageObjectId)))];
    for (const objectId of objectIds) {
      const externalRefs = await this.prisma.fileVersion.count({ where: { storageObjectId: objectId, fileId: { notIn: doomedIds } } });
      if (externalRefs > 0) continue;
      const object = await this.prisma.storageObject.findUnique({ where: { id: objectId }, select: { storageKey: true } });
      if (object) await this.storage.deleteStoredObject(object.storageKey);
    }
    for (const file of descendants) { await this.prisma.file.delete({where:{id:file.id}}); }
    await this.prisma.folder.delete({where:{id}});
    await this.prisma.auditLog.create({ data:{orgId:user.org_id,actorId:user.sub,action:'FOLDER_PERMANENTLY_DELETED',resourceType:'FOLDER',resourceId:id} });
    return {id:folder.id,deleted:true,permanent:true};
  }

  async bulkMove(user: AccessTokenPayload, input: BulkFolderOperationInput) { const moved:string[]=[]; for(const id of input.ids){try{await this.move(user,id,{destinationFolderId:input.destinationFolderId??null});moved.push(id);}catch{}} return {moved}; }
  async bulkTrash(user: AccessTokenPayload, input: BulkFolderOperationInput) { const deleted:string[]=[]; for(const id of input.ids){try{await this.remove(user,id);deleted.push(id);}catch{}} return {deleted}; }

  private async requireMutableFolder(user: AccessTokenPayload,id:string){ const folder=await this.prisma.folder.findFirst({where:{id}}); if(!folder||folder.orgId!==user.org_id) throw new NotFoundException('Folder not found'); if(!(await this.effective.canRead(user,ResourceType.FOLDER,id))) throw new NotFoundException('Folder not found'); if(!(await this.effective.canWrite(user,ResourceType.FOLDER,id))) throw new ForbiddenException('Not allowed to modify this folder'); return folder; }
  private async assertDestination(user:AccessTokenPayload,id:string,movingId:string){ if(id===movingId) throw new BadRequestException('Invalid destination'); const destination=await this.prisma.folder.findFirst({where:{id}}); if(!destination||destination.orgId!==user.org_id) throw new NotFoundException('Destination folder not found'); if(!(await this.effective.canRead(user,ResourceType.FOLDER,destination.id))||!(await this.effective.canWrite(user,ResourceType.FOLDER,destination.id))) throw new ForbiddenException('Not allowed to use destination folder'); let current=destination.parentId; while(current){ if(current===movingId) throw new BadRequestException('Cannot move a folder into its descendant'); const p=await this.prisma.folder.findFirst({where:{id:current},select:{parentId:true}}); current=p?.parentId??null; } }
  private async collectDescendantFiles(rootId:string){ const ids:string[]=[]; const walk=async(id:string)=>{ ids.push(id); const children=await this.prisma.folder.findMany({where:{parentId:id},select:{id:true}}); for(const c of children) await walk(c.id); }; await walk(rootId); return this.prisma.file.findMany({where:{folderId:{in:ids}},include:{versions:true}}); }

  /**
   * Aggregates subtree metrics for the given root folders: total active file
   * size (recursive) and the latest contained-file updatedAt. Returned as two
   * plain maps keyed by folder id so listings can show folder Size / Modified
   * without mutating the `FolderRecord` shape used elsewhere.
   */
  private async folderTreeAggregates(rootIds:string[], orgId:string):Promise<{ folderSizes:Record<string,number>; folderUpdatedAt:Record<string,string|null> }>{
    const folderSizes:Record<string,number>={}; const folderUpdatedAt:Record<string,string|null>={};
    if(rootIds.length===0) return { folderSizes, folderUpdatedAt };
    const visited=new Set(rootIds); const parentOf=new Map<string,string|null>();
    let frontier=[...rootIds];
    while(frontier.length>0){
      const children=await this.prisma.folder.findMany({where:{orgId,parentId:{in:frontier}},select:{id:true,parentId:true}});
      const next:string[]=[];
      for(const c of children){ if(visited.has(c.id)) continue; visited.add(c.id); parentOf.set(c.id,c.parentId); next.push(c.id); }
      frontier=next;
    }
    const directSize=new Map<string,number>(); const directUpdated=new Map<string,string|null>();
    if(visited.size>0){
      // One grouped row per folder. Loading every file in the subtree used to
      // hold the listing until the whole tree had been read into memory.
      const grouped=await this.prisma.file.groupBy({
        by:['folderId'],
        where:{orgId,folderId:{in:[...visited]},deletedAt:null},
        _sum:{size:true},
        _max:{updatedAt:true},
      });
      for(const row of grouped){
        const folderId=row.folderId; if(!folderId) continue;
        directSize.set(folderId,Number(row._sum.size??0));
        if(row._max.updatedAt) directUpdated.set(folderId,new Date(row._max.updatedAt).toISOString());
      }
    }
    const total=new Map<string,number>(); const latest=new Map<string,string|null>();
    for(const id of visited){ total.set(id,directSize.get(id)??0); latest.set(id,directUpdated.get(id)??null); }
    const childrenByParent=new Map<string,string[]>();
    for(const [child,parent] of parentOf){ if(!parent) continue; const arr=childrenByParent.get(parent)??[]; arr.push(child); childrenByParent.set(parent,arr); }
    const merge=(id:string):void=>{ const kids=childrenByParent.get(id)??[]; for(const k of kids){ merge(k); const kSize=total.get(k)??0; total.set(id,(total.get(id)??0)+kSize); const kl=latest.get(k)??null; const il=latest.get(id)??null; if(kl&&(!il||kl>il)) latest.set(id,kl); } };
    for(const id of rootIds) merge(id);
    for(const id of rootIds){ folderSizes[id]=total.get(id)??0; folderUpdatedAt[id]=latest.get(id)??null; }
    return { folderSizes, folderUpdatedAt };
  }

  async create(user: AccessTokenPayload, input: CreateFolderInput) {
    const teamFolderId = await this.resolveCreateTeamFolderId(user, input);
    let mandateDestination = input.parentId ?? null;
    if (!mandateDestination && teamFolderId) {
      const root = await this.prisma.folder.findFirst({ where: { teamFolderId, orgId: user.org_id, parentId: null }, select: { id: true } });
      mandateDestination = root?.id ?? null;
    }
    const mandate = await this.metadata.validateMandatedTemplateForDestination(user, mandateDestination, 'FOLDERS', input.templateId, input.customFields ?? {});
    const created = await this.prisma.folder.create({
      data: {
        name: input.name,
        parentId: input.parentId,
        teamFolderId,
        ownerId: user.sub,
        orgId: user.org_id,
      },
    });
    if (mandate) await this.metadata.associateFolder(user, created.id, mandate.templateId, mandate.values);
    this.dispatchWorkflowFolderEvent(user, 'create', created);
    void this.follows.notifyResourceEvent({ orgId: user.org_id, resourceType: ResourceType.FOLDER, resourceId: created.id, actorUserId: user.sub, action: AuditAction.CREATE, resourceName: created.name }).catch(() => undefined);
    return created;
  }

  /**
   * Idempotently resolves a nested folder path, creating missing segments.
   * Integration keys with a root folder resolve the path under that root
   * (an explicit parentId must lie inside the root). Concurrent callers are
   * serialised per parent with a MySQL named lock so the same path never
   * produces duplicate folders.
   */
  async ensurePath(user: AccessTokenPayload, input: EnsurePathInput) {
    const keyRoot = user.integrationKey?.rootFolderId ?? null;
    let parentId: string | null = input.parentId ?? keyRoot;
    if (parentId) {
      const base = await this.prisma.folder.findFirst({ where: { id: parentId, orgId: user.org_id }, select: { id: true } });
      if (!base) throw new NotFoundException('Folder not found');
      if (keyRoot && parentId !== keyRoot && !(await this.isDescendantOf(user.org_id, parentId, keyRoot))) {
        throw new NotFoundException('Folder not found');
      }
      if (!(await this.effective.canRead(user, ResourceType.FOLDER, parentId))) throw new NotFoundException('Folder not found');
    }
    const created: string[] = [];
    const path: Array<{ id: string; name: string }> = [];
    for (const name of input.segments) {
      const resolved = await this.findOrCreateChild(user, parentId, name);
      if (resolved.created) created.push(resolved.id);
      path.push({ id: resolved.id, name });
      parentId = resolved.id;
    }
    const leaf = path[path.length - 1];
    return { folderId: leaf.id, name: leaf.name, path, created: created.length > 0, createdFolderIds: created };
  }

  private async isDescendantOf(orgId: string, folderId: string, ancestorId: string): Promise<boolean> {
    let current: string | null = folderId;
    for (let depth = 0; current && depth <= 64; depth++) {
      if (current === ancestorId) return true;
      const row: { parentId: string | null; orgId: string } | null = await this.prisma.folder.findFirst({ where: { id: current }, select: { parentId: true, orgId: true } });
      if (!row || row.orgId !== orgId) return false;
      current = row.parentId;
    }
    return false;
  }

  private findChildByName(user: AccessTokenPayload, parentId: string | null, name: string) {
    return this.prisma.folder.findFirst({
      where: { orgId: user.org_id, parentId, name, trashEntries: { none: { restoredAt: null } }, ...(parentId ? {} : { ownerId: user.sub }) },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
  }

  private async findOrCreateChild(user: AccessTokenPayload, parentId: string | null, name: string): Promise<{ id: string; created: boolean }> {
    const existing = await this.findChildByName(user, parentId, name);
    if (existing) return { id: existing.id, created: false };
    const lockName = `wd_ensure_${createHash('sha256').update(`${user.org_id}:${parentId ?? `root:${user.sub}`}:${name.toLowerCase()}`).digest('hex').slice(0, 48)}`;
    return this.prisma.$transaction(
      async (tx) => {
        const lock = await tx.$queryRawUnsafe<Array<{ l: number | bigint | null }>>('SELECT GET_LOCK(?, 10) AS l', lockName);
        if (Number(lock[0]?.l ?? 0) !== 1) throw new ConflictException('Folder path is busy, please retry');
        try {
          const again = await this.findChildByName(user, parentId, name);
          if (again) return { id: again.id, created: false };
          const folder = await this.create(user, { name, parentId: parentId ?? undefined });
          return { id: folder.id, created: true };
        } finally {
          await tx.$queryRawUnsafe('SELECT RELEASE_LOCK(?)', lockName);
        }
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  }

  async getMyFolder(user: AccessTokenPayload) {
    const membership = await this.prisma.organizationMembership.findFirst({
      where: { userId: user.sub, organizationId: user.org_id, status: 'ACTIVE' },
      select: { personalFolderId: true },
    });
    if (!membership?.personalFolderId) {
      throw new NotFoundException('Personal folder not found');
    }
    return this.getById(user, membership.personalFolderId);
  }

  async listAccessibleTree(user: AccessTokenPayload) {
    const folders = await this.prisma.folder.findMany({
      where: { orgId: user.org_id },
      select: { id: true, name: true, orgId: true, ownerId: true, parentId: true, teamFolderId: true, folderType: true, _count: { select: { files: true, children: true } } },
      orderBy: [{ name: 'asc' }],
    });
    const readable = await this.effective.canReadMany(
      user,
      folders.map((folder) => ({ resourceType: ResourceType.FOLDER, resourceId: folder.id })),
    );
    const visible: Array<{ id: string; name: string; parentId: string | null; teamFolderId: string | null; folderType: string; fileCount: number; childCount: number }> = [];
    for (const folder of folders) {
      if (!readable.get(`FOLDER:${folder.id}`)) continue;
      visible.push({
        id: folder.id,
        name: folder.name,
        parentId: folder.parentId,
        teamFolderId: folder.teamFolderId,
        folderType: folder.folderType,
        fileCount: folder._count.files,
        childCount: folder._count.children,
      });
    }
    return visible;
  }

  async listContents(user: AccessTokenPayload, parentId?: string, filters: {
    dataTemplateId?: string;
    criteria?: string;
    type?: string;
    status?: string;
    ownerId?: string;
    date?: string;
    dateField?: string;
    dateFrom?: string;
    dateTo?: string;
    query?: string;
    sortField?: string;
    sortDir?: string;
    deferAggregates?: boolean;
  } & ListingPageQuery = {}, internal: { parentAccessChecked?: boolean } = {}) {
    if (parentId && !internal.parentAccessChecked) {
      const parent = await this.prisma.folder.findFirst({
        where: { id: parentId },
        select: { id: true, orgId: true, ownerId: true, teamFolderId: true },
      });
      if (!parent || !(await this.canReadFolder(user, parent))) {
        throw new NotFoundException('Folder not found');
      }
    }
    const folderWhere: Record<string, unknown> = { ...(parentId ? { parentId } : { parentId: null }), orgId: user.org_id };
    const fileWhere: Record<string, unknown> = { ...(parentId ? { folderId: parentId } : { folderId: null }), orgId: user.org_id, deletedAt: null };
    const normalizedType = String(filters.type ?? '').trim().toLowerCase();
    const typeMap: Record<string, FileType[]> = {
      document: [FileType.DOCUMENT, FileType.TEXT, FileType.CODE],
      spreadsheet: [FileType.SPREADSHEET],
      presentation: [FileType.PRESENTATION],
      image: [FileType.IMAGE],
      pdf: [FileType.PDF],
    };
    if (normalizedType && typeMap[normalizedType]) fileWhere.fileType = { in: typeMap[normalizedType] };
    if (filters.ownerId) fileWhere.ownerId = filters.ownerId;
    const status = String(filters.status ?? '').trim().toUpperCase();
    if (status && Object.values(FileStatus).includes(status as FileStatus)) fileWhere.status = status as FileStatus;
    const query = String(filters.query ?? '').trim();
    if (query) { fileWhere.name = { contains: query }; folderWhere.name = { contains: query }; }
    const dateFrom = filters.dateFrom || (filters.date ? new Date(`${filters.date}T00:00:00.000Z`).toISOString() : undefined);
    const dateTo = filters.dateTo || (filters.date ? new Date(`${filters.date}T23:59:59.999Z`).toISOString() : undefined);
    if (dateFrom || dateTo) {
      const range: Record<string, string> = {};
      if (dateFrom) range.gte = dateFrom;
      if (dateTo) range.lte = dateTo;
      const dateField = filters.dateField === 'created' ? 'createdAt' : 'updatedAt';
      fileWhere[dateField] = range;
      folderWhere[dateField] = range;
    }
    if (normalizedType && normalizedType !== 'folder') { folderWhere.id = '__filtered_out__'; }
    const [folders, files] = await Promise.all([
      this.prisma.folder.findMany({
        where: folderWhere as any,
        include: { owner: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      }),
      this.prisma.file.findMany({
        where: fileWhere as any,
        include: { owner: { select: { id: true, name: true, email: true, avatarUrl: true } }, folder: { select: { teamFolderId: true } } },
      }),
    ]);
    // Permission filtering in ONE batched resolve (~10 queries total).
    // This used to call canRead per row, and each call re-fetched the row,
    // the membership, team-folder role/groups, every ancestor folder one
    // query at a time, group memberships, ACLs and shares: ~8-11 queries
    // per folder/file in the listing. Semantics are identical (see
    // EffectivePermissionService.resolveMany).
    const [readable, pendingApprovalIds] = await Promise.all([
      this.effective.canReadMany(user, [
        ...folders.map((folder) => ({ resourceType: ResourceType.FOLDER, resourceId: folder.id })),
        ...files.map((file) => ({ resourceType: ResourceType.FILE, resourceId: file.id })),
      ]),
      status === 'PENDING_APPROVAL'
        ? this.prisma.workflowTask.findMany({ where: { orgId: user.org_id, status: 'PENDING' }, select: { run: { select: { trigger: true } } }, take: 500 })
            .then((tasks) => new Set(tasks.map((task) => { const trigger = task.run.trigger as { fileId?: unknown }; return typeof trigger.fileId === 'string' ? trigger.fileId : null; }).filter((id): id is string => Boolean(id))))
        : Promise.resolve(null),
    ]);
    const visibleFolders = folders.filter((folder) => readable.get(`FOLDER:${folder.id}`));
    const visibleFiles = files.filter(
      (file) => readable.get(`FILE:${file.id}`) && (!pendingApprovalIds || pendingApprovalIds.has(file.id)),
    );
    // Data template filter (bindings)
    if (filters.dataTemplateId) {
      const templateId = filters.dataTemplateId;
      const fileIds = visibleFiles.map((f) => f.id);
      const folderIds = visibleFolders.map((f) => f.id);
      const bound = fileIds.length || folderIds.length
        ? await this.prisma.fileDataTemplateBinding.findMany({
            where: {
              orgId: user.org_id,
              templateId,
              OR: [
                ...(fileIds.length ? [{ fileId: { in: fileIds } }] : []),
                ...(folderIds.length ? [{ folderId: { in: folderIds } }] : []),
              ],
            },
            select: { fileId: true, folderId: true, customFields: true },
          })
        : [];
      const boundFileIds = new Set(bound.map((b) => b.fileId).filter(Boolean) as string[]);
      const boundFolderIds = new Set(bound.map((b) => b.folderId).filter(Boolean) as string[]);
      visibleFiles.splice(0, visibleFiles.length, ...visibleFiles.filter((f) => boundFileIds.has(f.id)));
      visibleFolders.splice(0, visibleFolders.length, ...visibleFolders.filter((f) => boundFolderIds.has(f.id)));

      if (filters.criteria) {
        try {
          const criteria = JSON.parse(filters.criteria) as Array<{ key: string; op: string; value: string; join?: string }>;
          if (Array.isArray(criteria) && criteria.length) {
            const fieldsByResource = new Map<string, any>();
            for (const b of bound) {
              const id = b.fileId || b.folderId;
              if (id) fieldsByResource.set(id, (b.customFields as any) ?? {});
            }
            const matchOne = (fields: any, c: { key: string; op: string; value: string }) => {
              const raw = fields?.[c.key];
              const val = raw == null ? "" : String(raw);
              const target = c.value ?? "";
              switch (c.op) {
                case "eq": return val === target;
                case "neq": return val !== target;
                case "contains": return val.toLowerCase().includes(target.toLowerCase());
                case "not_contains": return !val.toLowerCase().includes(target.toLowerCase());
                case "lt": return Number(val) < Number(target);
                case "gt": return Number(val) > Number(target);
                case "before": return Date.parse(val) < Date.parse(target);
                case "after": return Date.parse(val) > Date.parse(target);
                default: return val === target;
              }
            };
            const matchesCriteria = (id: string) => {
              const fields = fieldsByResource.get(id) ?? {};
              let ok = true;
              for (let i = 0; i < criteria.length; i++) {
                const c = criteria[i];
                const hit = matchOne(fields, c);
                if (i === 0) ok = hit;
                else if ((c.join || "AND") === "OR") ok = ok || hit;
                else ok = ok && hit;
              }
              return ok;
            };
            visibleFiles.splice(0, visibleFiles.length, ...visibleFiles.filter((f) => matchesCriteria(f.id)));
            visibleFolders.splice(0, visibleFolders.length, ...visibleFolders.filter((f) => matchesCriteria(f.id)));
          }
        } catch { /* ignore bad criteria */ }
      }
    }

    // Sort BEFORE paging so page 1 is the true first 30 in the chosen
    // order (client re-sorts loaded rows identically). Folders and files
    // sort within their own groups, matching the UI's grouped rendering.
    {
      const dir = filters.sortDir === 'asc' ? 1 : -1;
      const key = (item: any): string | number => {
        switch (filters.sortField) {
          case 'lastModified': return Date.parse(item.updatedAt ?? '') || 0;
          case 'timeCreated': return Date.parse(item.createdAt ?? item.updatedAt ?? '') || 0;
          case 'size': return Number(item.size ?? 0);
          case 'type': return String(item.mimeType ?? 'folder').toLowerCase();
          case 'extension': return item.name?.includes('.') ? item.name.split('.').pop().toLowerCase() : '';
          default: return String(item.name ?? '').toLowerCase();
        }
      };
      const cmp = (a: any, b: any) => {
        const av = key(a); const bv = key(b);
        const r = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv));
        return (r !== 0 ? r : String(a.id).localeCompare(String(b.id))) * dir;
      };
      visibleFolders.sort(cmp);
      visibleFiles.sort(cmp);
    }

    // Page first, then aggregate subtree sizes only for folders actually
    // returned (previously every visible folder's whole subtree was
    // walked even when the caller asked for one page).
    const page = applyListingPage(visibleFolders, visibleFiles, filters);
    // Names and rows can return before subtree sizes. The browser asks for
    // sizes after the listing is on screen.
    if (filters.deferAggregates) {
      return { ...page, folderSizes: {}, folderUpdatedAt: {} };
    }
    const aggregates = await this.folderTreeAggregates(page.folders.map((folder) => folder.id), user.org_id);
    return { ...page, ...aggregates };
  }

  async aggregatesFor(user: AccessTokenPayload, ids: string[]) {
    const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))].slice(0, 50);
    if (unique.length === 0) return { folderSizes: {}, folderUpdatedAt: {} };
    const readable = await this.effective.canReadMany(
      user,
      unique.map((id) => ({ resourceType: ResourceType.FOLDER, resourceId: id })),
    );
    const allowed = unique.filter((id) => readable.get(`FOLDER:${id}`));
    return this.folderTreeAggregates(allowed, user.org_id);
  }

  async getById(user: AccessTokenPayload, id: string, filters: Parameters<FoldersService['listContents']>[2] = {}) {
    const folder = await this.prisma.folder.findFirst({
      where: { id },
      include: { owner: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    });
    if (!folder || !(await this.canReadFolder(user, folder))) {
      throw new NotFoundException('Folder not found');
    }
    // Contents, direct-children counts and the subtree aggregate are
    // independent once access to this folder is proven: run them together
    // (previously sequential, and listContents re-checked the parent).
    const [contents, folderCount, fileCount, sizeAggregate, nested] = await Promise.all([
      this.listContents(user, id, filters, { parentAccessChecked: true }),
      this.prisma.folder.count({ where: { orgId: user.org_id, parentId: id } }),
      this.prisma.file.count({ where: { orgId: user.org_id, folderId: id, deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.file.aggregate({
        _sum: { size: true },
        where: { orgId: user.org_id, folderId: id, deletedAt: null, status: 'ACTIVE' },
      }),
      filters.deferAggregates
        ? Promise.resolve(null)
        : this.folderTreeAggregates([id], user.org_id).catch(() => null),
    ]);
    let storageUsedBytes = Number(sizeAggregate._sum.size ?? 0);
    if (typeof nested?.folderSizes?.[id] === 'number') {
      storageUsedBytes = nested.folderSizes[id];
    }
    return {
      ...folder,
      ...contents,
      folderCount,
      fileCount,
      itemCount: folderCount + fileCount,
      size: storageUsedBytes,
      storageUsedBytes,
      ownerName: folder.owner?.name ?? null,
      ownerEmail: folder.owner?.email ?? null,
    };
  }

  async rename(user: AccessTokenPayload, id: string, name: string) {
    const folder = await this.prisma.folder.findFirst({ where: { id } });
    if (!folder || folder.orgId !== user.org_id) {
      throw new NotFoundException('Folder not found');
    }
    const resource = await this.toFolderAccessResource(user, folder);
    if (!(await this.effective.canRead(user, ResourceType.FOLDER, folder.id))) {
      throw new NotFoundException('Folder not found');
    }
    if (!(await this.effective.canWrite(user, ResourceType.FOLDER, folder.id))) {
      throw new ForbiddenException('Not allowed to rename this folder');
    }
    const updated = await this.prisma.folder.update({
      where: { id: folder.id },
      data: { name },
    });
    await this.prisma.auditLog.create({
      data: {
        orgId: user.org_id,
        actorId: user.sub,
        action: 'FOLDER_RENAMED',
        resourceType: 'FOLDER',
        resourceId: folder.id,
      },
    });
    this.dispatchWorkflowFolderEvent(user, 'rename', updated);
    void this.follows.notifyResourceEvent({
      orgId: user.org_id,
      resourceType: ResourceType.FOLDER,
      resourceId: updated.id,
      actorUserId: user.sub,
      action: AuditAction.UPDATE,
      resourceName: updated.name,
    }).catch(() => undefined);
    return updated;
  }

  async remove(user: AccessTokenPayload, id: string) {
    const folder = await this.prisma.folder.findFirst({ where: { id } });
    if (!folder || folder.orgId !== user.org_id) {
      throw new NotFoundException('Folder not found');
    }
    const resource = await this.toFolderAccessResource(user, folder);
    if (!(await this.effective.canRead(user, ResourceType.FOLDER, folder.id))) {
      throw new NotFoundException('Folder not found');
    }
    if (!(await this.effective.canWrite(user, ResourceType.FOLDER, folder.id))) {
      throw new ForbiddenException('Not allowed to delete this folder');
    }
    const child = await this.prisma.folder.findFirst({
      where: { parentId: id },
    });
    const file = await this.prisma.file.findFirst({
      where: { folderId: id, deletedAt: null },
    });
    if (child || file) {
      throw new BadRequestException('Folder is not empty');
    }
    await this.prisma.folder.delete({ where: { id: folder.id } });
    await this.prisma.auditLog.create({
      data: {
        orgId: user.org_id,
        actorId: user.sub,
        action: 'FOLDER_DELETED',
        resourceType: 'FOLDER',
        resourceId: folder.id,
      },
    });
    void this.follows.notifyResourceEvent({ orgId: user.org_id, resourceType: ResourceType.FOLDER, resourceId: folder.id, actorUserId: user.sub, action: AuditAction.DELETE, resourceName: folder.name }).catch(() => undefined);
    return { id: folder.id, deleted: true };
  }

  private async resolveCreateTeamFolderId(
    user: AccessTokenPayload,
    input: CreateFolderInput,
  ): Promise<string | undefined> {
    let teamFolderId = input.teamFolderId;
    if (input.parentId) {
      const parent = await this.prisma.folder.findFirst({
        where: { id: input.parentId },
      });
      if (!parent || parent.orgId !== user.org_id) {
        throw new NotFoundException('Folder not found');
      }
      const inherited = parent.teamFolderId ?? null;
      if (input.teamFolderId && inherited !== input.teamFolderId) {
        throw new BadRequestException('teamFolderId does not match parent');
      }
      teamFolderId = inherited ?? undefined;
    }
    if (teamFolderId) {
      await this.assertCanAttachTeamFolder(user, teamFolderId);
    }
    return teamFolderId;
  }

  private async assertCanAttachTeamFolder(
    user: AccessTokenPayload,
    teamFolderId: string,
  ) {
    const teamFolder = await this.prisma.teamFolder.findFirst({
      where: { id: teamFolderId },
    });
    if (!teamFolder || teamFolder.orgId !== user.org_id) {
      throw new NotFoundException('Team Folder not found');
    }
    const root = await this.prisma.folder.findFirst({
      where: { teamFolderId: teamFolder.id, orgId: user.org_id, parentId: null },
      select: { id: true },
    });
    if (!root || !(await this.effective.canRead(user, ResourceType.FOLDER, root.id))) {
      throw new NotFoundException('Team Folder not found');
    }
    if (!(await this.effective.canWrite(user, ResourceType.FOLDER, root.id))) {
      throw new ForbiddenException(
        'Not allowed to create a folder in this Team Folder',
      );
    }
  }

  private async resolveCallerRole(
    user: AccessTokenPayload,
    teamFolderId: string,
  ): Promise<TeamFolderRole | null> {
    const membership = await this.prisma.teamFolderMember.findFirst({
      where: { teamFolderId, userId: user.sub },
    });
    return membership?.role ?? null;
  }

  private async toTeamFolderResource(
  user: AccessTokenPayload,
  orgId: string,
  teamFolderId: string,
): Promise<AccessibleResource> {
  const [teamFolder, teamFolderRole] = await Promise.all([
    this.prisma.teamFolder.findFirst({
      where: { id: teamFolderId, orgId },
      select: { isPublicToOrg: true },
    }),
    this.resolveCallerRole(user, teamFolderId),
  ]);

  return {
    orgId,
    ownerId: teamFolderId,
    teamFolderId,
    teamFolderRole,
    isPublicToOrg: teamFolder?.isPublicToOrg ?? false,
  };
}

  private async toFolderAccessResource(
    user: AccessTokenPayload,
    folder: { orgId: string; ownerId: string; teamFolderId?: string | null },
  ): Promise<AccessibleResource> {
    if (!folder.teamFolderId) return this.toAccessibleResource(folder);
    const teamFolder = await this.prisma.teamFolder.findFirst({
      where: { id: folder.teamFolderId, orgId: folder.orgId },
      select: { isPublicToOrg: true },
    });
    const teamFolderRole = await this.resolveCallerRole(user, folder.teamFolderId);
    return {
      orgId: folder.orgId,
      ownerId: folder.teamFolderId,
      teamFolderId: folder.teamFolderId,
      teamFolderRole,
      isPublicToOrg: teamFolder?.isPublicToOrg ?? false,
    };
  }

  private async canReadFile(
    user: AccessTokenPayload,
    file: { id: string; orgId: string; ownerId: string; folder?: { teamFolderId: string | null } | null },
  ): Promise<boolean> {
    if (file.orgId !== user.org_id) return false;
    return this.effective.canRead(user, ResourceType.FILE, file.id);
  }

  private async canReadFolder(
    user: AccessTokenPayload,
    folder: { id: string; orgId: string; ownerId: string; teamFolderId?: string | null },
  ): Promise<boolean> {
    if (folder.orgId !== user.org_id) return false;
    return this.effective.canRead(user, ResourceType.FOLDER, folder.id);
  }

  private toAccessibleResource(folder: {
    orgId: string;
    ownerId: string;
    teamFolderId?: string | null;
  }): AccessibleResource {
    return {
      orgId: folder.orgId,
      ownerId: folder.ownerId,
      teamFolderId: folder.teamFolderId ?? null,
    };
  }
}
