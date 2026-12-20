import { Injectable } from '@nestjs/common';
import {
  FolderAccessLevel,
  MembershipStatus,
  OrgRole,
  ResourceType,
  SharePermission,
  ShareStatus,
  TeamFolderRole,
} from '@prisma/client';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { PrismaService } from '../prisma/prisma.service';

export type EffectivePermissionLevel =
  | 'NONE'
  | 'VIEW'
  | 'COMMENT'
  | 'EDIT'
  | 'ORGANIZE'
  | 'FULL_ACCESS';

export type PermissionSource =
  | 'OWNER'
  | 'ORG_ADMIN'
  | 'TEAM_FOLDER_ROLE'
  | 'GROUP_TEAM_FOLDER_ROLE'
  | 'DIRECT_FOLDER_ACL'
  | 'GROUP_FOLDER_ACL'
  | 'INHERITED_FOLDER_ACL'
  | 'FOLDER_SHARE'
  | 'FILE_SHARE'
  | 'ARCHIVED_TEAM_FOLDER';

export type EffectivePermissionResult = {
  level: EffectivePermissionLevel;
  allowed: boolean;
  resourceType: ResourceType;
  resourceId: string;
  sources: PermissionSource[];
  hidden: boolean;
};

const LEVEL_RANK: Record<EffectivePermissionLevel, number> = {
  NONE: 0,
  VIEW: 10,
  COMMENT: 20,
  EDIT: 30,
  ORGANIZE: 40,
  FULL_ACCESS: 50,
};

const TEAM_ROLE_LEVEL: Record<TeamFolderRole, EffectivePermissionLevel> = {
  ADMIN: 'ORGANIZE',
  ORGANIZER: 'ORGANIZE',
  EDITOR: 'EDIT',
  COMMENTER: 'COMMENT',
  VIEWER: 'VIEW',
};

function maxLevel(...levels: EffectivePermissionLevel[]): EffectivePermissionLevel {
  return levels.reduce(
    (best, current) => LEVEL_RANK[current] > LEVEL_RANK[best] ? current : best,
    'NONE' as EffectivePermissionLevel,
  );
}

function mapFolderAccess(level: FolderAccessLevel): EffectivePermissionLevel {
  return level as EffectivePermissionLevel;
}

function mapSharePermission(level: SharePermission): EffectivePermissionLevel {
  return level as EffectivePermissionLevel;
}

@Injectable()
export class EffectivePermissionService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveFolder(
    user: AccessTokenPayload,
    folderId: string,
  ): Promise<EffectivePermissionResult> {
    const folder: {
      id: string;
      parentId: string | null;
      orgId: string;
      ownerId: string;
      teamFolderId: string | null;
      teamFolder: { archivedAt: Date | null } | null;
    } | null = await this.prisma.folder.findFirst({
      where: { id: folderId, orgId: user.org_id },
      select: {
        id: true,
        orgId: true,
        ownerId: true,
        parentId: true,
        teamFolderId: true,
        teamFolder: { select: { archivedAt: true } },
      },
    });
    if (!folder) return this.denied(ResourceType.FOLDER, folderId);
    return this.resolveForResource(user, {
      resourceType: ResourceType.FOLDER,
      resourceId: folder.id,
      orgId: folder.orgId,
      ownerId: folder.ownerId,
      folderId: folder.id,
      parentId: folder.parentId,
      teamFolderId: folder.teamFolderId,
      archivedAt: folder.teamFolder?.archivedAt ?? null,
    });
  }

  async resolveFile(
    user: AccessTokenPayload,
    fileId: string,
  ): Promise<EffectivePermissionResult> {
    const file = await this.prisma.file.findFirst({
      where: { id: fileId, orgId: user.org_id },
      select: {
        id: true,
        orgId: true,
        ownerId: true,
        folderId: true,
        folder: {
          select: {
            id: true,
            parentId: true,
            teamFolderId: true,
            teamFolder: { select: { archivedAt: true } },
          },
        },
      },
    });
    if (!file) return this.denied(ResourceType.FILE, fileId);
    return this.resolveForResource(user, {
      resourceType: ResourceType.FILE,
      resourceId: file.id,
      orgId: file.orgId,
      ownerId: file.ownerId,
      folderId: file.folder?.id ?? file.folderId,
      parentId: file.folder?.parentId ?? null,
      teamFolderId: file.folder?.teamFolderId ?? null,
      archivedAt: file.folder?.teamFolder?.archivedAt ?? null,
    });
  }

  async canRead(user: AccessTokenPayload, resourceType: ResourceType, resourceId: string) {
    return (await this.resolve(user, resourceType, resourceId)).allowed;
  }

  async canWrite(user: AccessTokenPayload, resourceType: ResourceType, resourceId: string) {
    const result = await this.resolve(user, resourceType, resourceId);
    return LEVEL_RANK[result.level] >= LEVEL_RANK.EDIT && !result.sources.includes('ARCHIVED_TEAM_FOLDER');
  }

  async canComment(user: AccessTokenPayload, resourceType: ResourceType, resourceId: string) {
    return LEVEL_RANK[(await this.resolve(user, resourceType, resourceId)).level] >= LEVEL_RANK.COMMENT;
  }

  async canShare(user: AccessTokenPayload, resourceType: ResourceType, resourceId: string) {
    const result = await this.resolve(user, resourceType, resourceId);
    return LEVEL_RANK[result.level] >= LEVEL_RANK.ORGANIZE && !result.sources.includes('ARCHIVED_TEAM_FOLDER');
  }

  async resolve(
    user: AccessTokenPayload,
    resourceType: ResourceType,
    resourceId: string,
  ): Promise<EffectivePermissionResult> {
    if (resourceType === ResourceType.FOLDER) return this.resolveFolder(user, resourceId);
    return this.resolveFile(user, resourceId);
  }

  /**
   * Batched equivalent of resolve() for list endpoints. Semantics are
   * identical to resolving each resource on its own (same sources, same
   * ACL depth rules, same archived-team-folder handling), but the query
   * count is constant (~10, chunked at 1000 ids) instead of ~8-11 queries
   * PER ROW (row refetch + membership + team lookups + one query per
   * ancestor folder + group/ACL/share lookups). List endpoints were
   * issuing thousands of queries for a single folder listing.
   */
  async resolveMany(
    user: AccessTokenPayload,
    refs: Array<{ resourceType: ResourceType; resourceId: string }>,
  ): Promise<Map<string, EffectivePermissionResult>> {
    const results = new Map<string, EffectivePermissionResult>();
    const keyOf = (type: ResourceType, id: string) => `${type}:${id}`;
    const folderIds = [...new Set(refs.filter((r) => r.resourceType === ResourceType.FOLDER).map((r) => r.resourceId))];
    const fileIds = [...new Set(refs.filter((r) => r.resourceType !== ResourceType.FOLDER).map((r) => r.resourceId))];
    if (folderIds.length === 0 && fileIds.length === 0) return results;

    const chunk = <T,>(rows: T[], size = 1000): T[][] => {
      const out: T[][] = [];
      for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
      return out;
    };
    const findManyChunked = async <T,>(ids: string[], run: (batch: string[]) => Promise<T[]>): Promise<T[]> => {
      const batches = await Promise.all(chunk(ids).map(run));
      return batches.flat();
    };

    type Resource = {
      resourceType: ResourceType; resourceId: string; orgId: string; ownerId: string;
      folderId: string | null; teamFolderId: string | null;
    };
    const [membership, folderRows, fileRows] = await Promise.all([
      this.prisma.organizationMembership.findFirst({
        where: { userId: user.sub, organizationId: user.org_id, status: MembershipStatus.ACTIVE },
        select: { role: true },
      }),
      folderIds.length
        ? findManyChunked(folderIds, (batch) => this.prisma.folder.findMany({
            where: { id: { in: batch }, orgId: user.org_id },
            select: { id: true, orgId: true, ownerId: true, teamFolderId: true },
          }))
        : Promise.resolve([]),
      fileIds.length
        ? findManyChunked(fileIds, (batch) => this.prisma.file.findMany({
            where: { id: { in: batch }, orgId: user.org_id },
            select: {
              id: true, orgId: true, ownerId: true, folderId: true,
              folder: { select: { id: true, teamFolderId: true } },
            },
          }))
        : Promise.resolve([]),
    ]);

    const resources: Resource[] = [
      ...folderRows.map((folder) => ({
        resourceType: ResourceType.FOLDER, resourceId: folder.id, orgId: folder.orgId,
        ownerId: folder.ownerId, folderId: folder.id, teamFolderId: folder.teamFolderId,
      })),
      ...fileRows.map((file) => ({
        resourceType: ResourceType.FILE, resourceId: file.id, orgId: file.orgId,
        ownerId: file.ownerId, folderId: file.folder?.id ?? file.folderId,
        teamFolderId: file.folder?.teamFolderId ?? null,
      })),
    ];
    const foundKeys = new Set(resources.map((r) => keyOf(r.resourceType, r.resourceId)));
    for (const ref of refs) {
      if (!foundKeys.has(keyOf(ref.resourceType, ref.resourceId))) {
        results.set(keyOf(ref.resourceType, ref.resourceId), this.denied(ref.resourceType, ref.resourceId));
      }
    }
    if (!membership) {
      for (const resource of resources) {
        results.set(keyOf(resource.resourceType, resource.resourceId), this.denied(resource.resourceType, resource.resourceId));
      }
      return results;
    }

    const teamFolderIds = [...new Set(resources.map((r) => r.teamFolderId).filter((id): id is string => Boolean(id)))];
    const chainRoots = [...new Set(resources.map((r) => r.folderId).filter((id): id is string => Boolean(id)))];

    // Ancestor map for every resource folder, fetched level by level
    // (one query per depth level total, not per row per level). The
    // 100-level cap mirrors folderChain().
    const parentOf = new Map<string, string | null>();
    const fetchAncestors = async () => {
      let frontier = chainRoots;
      for (let level = 0; level < 100 && frontier.length > 0; level += 1) {
        const rows = await findManyChunked(frontier, (batch) => this.prisma.folder.findMany({
          where: { id: { in: batch }, orgId: user.org_id },
          select: { id: true, parentId: true },
        }));
        const next: string[] = [];
        for (const row of rows) {
          if (parentOf.has(row.id)) continue;
          parentOf.set(row.id, row.parentId);
          if (row.parentId && !parentOf.has(row.parentId)) next.push(row.parentId);
        }
        frontier = [...new Set(next)];
      }
    };

    const [teamFolders, teamMemberships, teamGroupMemberships, groupRows] = await Promise.all([
      teamFolderIds.length
        ? findManyChunked(teamFolderIds, (batch) => this.prisma.teamFolder.findMany({
            where: { id: { in: batch }, orgId: user.org_id },
            select: { id: true, archivedAt: true },
          }))
        : Promise.resolve([]),
      teamFolderIds.length
        ? findManyChunked(teamFolderIds, (batch) => this.prisma.teamFolderMember.findMany({
            where: { teamFolderId: { in: batch }, userId: user.sub, orgId: user.org_id },
            select: { teamFolderId: true, role: true },
          }))
        : Promise.resolve([]),
      teamFolderIds.length
        ? findManyChunked(teamFolderIds, (batch) => this.prisma.teamFolderGroup.findMany({
            where: { teamFolderId: { in: batch }, orgId: user.org_id, group: { members: { some: { userId: user.sub, orgId: user.org_id } } } },
            select: { teamFolderId: true, role: true },
          }))
        : Promise.resolve([]),
      chainRoots.length
        ? this.prisma.groupMember.findMany({
            where: { orgId: user.org_id, userId: user.sub },
            select: { groupId: true },
          })
        : Promise.resolve([]),
      fetchAncestors(),
    ]).then(([a, b, c, d]) => [a, b, c, d] as const);

    const chainOf = (folderId: string): string[] => {
      const ids: string[] = [];
      let current: string | null = folderId;
      for (let i = 0; i < 100 && current; i += 1) {
        if (!parentOf.has(current)) break;
        ids.push(current);
        current = parentOf.get(current) ?? null;
      }
      return ids;
    };
    const chains = new Map<string, string[]>();
    const allChainIds = new Set<string>();
    for (const resource of resources) {
      if (!resource.folderId) continue;
      if (!chains.has(resource.folderId)) chains.set(resource.folderId, chainOf(resource.folderId));
      for (const id of chains.get(resource.folderId)!) allChainIds.add(id);
    }
    const groups = groupRows.map((entry) => entry.groupId);
    const resourceFileIds = resources.filter((r) => r.resourceType === ResourceType.FILE).map((r) => r.resourceId);

    const [aclRows, folderShareRows, fileShareRows] = await Promise.all([
      allChainIds.size
        ? findManyChunked([...allChainIds], (batch) => this.prisma.folderPermission.findMany({
            where: {
              orgId: user.org_id,
              folderId: { in: batch },
              OR: [{ userId: user.sub }, ...(groups.length ? [{ groupId: { in: groups } }] : [])],
            },
            select: { folderId: true, userId: true, groupId: true, access: true, hidden: true },
          }))
        : Promise.resolve([]),
      allChainIds.size
        ? findManyChunked([...allChainIds], (batch) => this.prisma.folderShareRecipient.findMany({
            where: {
              orgId: user.org_id,
              userId: user.sub,
              share: {
                folderId: { in: batch },
                status: ShareStatus.ACTIVE,
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
            },
            select: { permission: true, share: { select: { folderId: true } } },
          }))
        : Promise.resolve([]),
      resourceFileIds.length
        ? findManyChunked(resourceFileIds, (batch) => this.prisma.fileShareRecipient.findMany({
            where: {
              orgId: user.org_id,
              userId: user.sub,
              share: {
                fileId: { in: batch },
                status: ShareStatus.ACTIVE,
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
            },
            select: { permission: true, share: { select: { fileId: true } } },
          }))
        : Promise.resolve([]),
    ]);

    const archivedByTeam = new Map(teamFolders.map((t) => [t.id, t.archivedAt]));
    const teamRoleByTeam = new Map(teamMemberships.map((m) => [m.teamFolderId, m.role]));
    const teamGroupRoles = new Map<string, TeamFolderRole[]>();
    for (const row of teamGroupMemberships) {
      const list = teamGroupRoles.get(row.teamFolderId) ?? [];
      list.push(row.role);
      teamGroupRoles.set(row.teamFolderId, list);
    }
    const aclByFolder = new Map<string, typeof aclRows>();
    for (const row of aclRows) {
      const list = aclByFolder.get(row.folderId) ?? [];
      list.push(row);
      aclByFolder.set(row.folderId, list);
    }
    const folderSharesByFolder = new Map<string, typeof folderShareRows>();
    for (const row of folderShareRows) {
      const list = folderSharesByFolder.get(row.share.folderId) ?? [];
      list.push(row);
      folderSharesByFolder.set(row.share.folderId, list);
    }
    const fileSharesByFile = new Map<string, typeof fileShareRows>();
    for (const row of fileShareRows) {
      const list = fileSharesByFile.get(row.share.fileId) ?? [];
      list.push(row);
      fileSharesByFile.set(row.share.fileId, list);
    }

    for (const resource of resources) {
      const sources: PermissionSource[] = [];
      let level: EffectivePermissionLevel = 'NONE';
      if (membership.role === OrgRole.SUPER_ADMIN || membership.role === OrgRole.ADMIN || user.role === OrgRole.SUPER_ADMIN || user.role === OrgRole.ADMIN) {
        level = 'FULL_ACCESS';
        sources.push('ORG_ADMIN');
      }
      if (!resource.teamFolderId && resource.ownerId === user.sub) {
        level = maxLevel(level, 'FULL_ACCESS');
        sources.push('OWNER');
      }
      if (resource.teamFolderId) {
        const teamRole = teamRoleByTeam.get(resource.teamFolderId);
        if (teamRole) {
          level = maxLevel(level, TEAM_ROLE_LEVEL[teamRole]);
          sources.push('TEAM_FOLDER_ROLE');
        }
        for (const groupRole of teamGroupRoles.get(resource.teamFolderId) ?? []) {
          level = maxLevel(level, TEAM_ROLE_LEVEL[groupRole]);
          sources.push('GROUP_TEAM_FOLDER_ROLE');
        }
        if (archivedByTeam.get(resource.teamFolderId)) sources.push('ARCHIVED_TEAM_FOLDER');
      }
      if (resource.folderId) {
        const ids = chains.get(resource.folderId) ?? [];
        const depth = new Map(ids.map((id, index) => [id, index]));
        const subjectBest = new Map<string, { level: EffectivePermissionLevel; hidden: boolean; inherited: boolean; depth: number }>();
        for (const folderId of ids) {
          for (const row of aclByFolder.get(folderId) ?? []) {
            const rowDepth = depth.get(row.folderId) ?? 999;
            const key = row.userId ? `u:${row.userId}` : `g:${row.groupId}`;
            const current = subjectBest.get(key);
            const mapped = mapFolderAccess(row.access);
            if (!current || rowDepth < current.depth || (rowDepth === current.depth && LEVEL_RANK[mapped] > LEVEL_RANK[current.level])) {
              subjectBest.set(key, { level: mapped, hidden: row.hidden, inherited: row.folderId !== resource.folderId, depth: rowDepth });
            }
          }
        }
        for (const [key, value] of subjectBest) {
          level = maxLevel(level, value.level);
          if (value.level !== 'NONE') {
            sources.push(key.startsWith('u:') ? (value.inherited ? 'INHERITED_FOLDER_ACL' : 'DIRECT_FOLDER_ACL') : (value.inherited ? 'INHERITED_FOLDER_ACL' : 'GROUP_FOLDER_ACL'));
          }
        }
        for (const folderId of ids) {
          for (const share of folderSharesByFolder.get(folderId) ?? []) {
            level = maxLevel(level, mapSharePermission(share.permission));
            sources.push('FOLDER_SHARE');
          }
        }
      }
      if (resource.resourceType === ResourceType.FILE) {
        for (const share of fileSharesByFile.get(resource.resourceId) ?? []) {
          level = maxLevel(level, mapSharePermission(share.permission));
          sources.push('FILE_SHARE');
        }
      }
      const uniqueSources = [...new Set(sources)];
      results.set(keyOf(resource.resourceType, resource.resourceId), {
        level,
        allowed: level !== 'NONE',
        resourceType: resource.resourceType,
        resourceId: resource.resourceId,
        sources: uniqueSources,
        hidden: false,
      });
    }
    return results;
  }

  /** Batched canRead(): map keyed by `${resourceType}:${resourceId}`. */
  async canReadMany(
    user: AccessTokenPayload,
    refs: Array<{ resourceType: ResourceType; resourceId: string }>,
  ): Promise<Map<string, boolean>> {
    const resolved = await this.resolveMany(user, refs);
    return new Map([...resolved].map(([key, value]) => [key, value.allowed]));
  }

  private async resolveForResource(
    user: AccessTokenPayload,
    resource: {
      resourceType: ResourceType;
      resourceId: string;
      orgId: string;
      ownerId: string;
      folderId: string | null;
      parentId: string | null;
      teamFolderId: string | null;
      archivedAt: Date | null;
    },
  ): Promise<EffectivePermissionResult> {
    if (resource.orgId !== user.org_id) return this.denied(resource.resourceType, resource.resourceId);

    const membership = await this.prisma.organizationMembership.findFirst({
      where: {
        userId: user.sub,
        organizationId: user.org_id,
        status: MembershipStatus.ACTIVE,
      },
      select: { role: true },
    });
    if (!membership) return this.denied(resource.resourceType, resource.resourceId);

    const sources: PermissionSource[] = [];
    let level: EffectivePermissionLevel = 'NONE';

    if (membership.role === OrgRole.SUPER_ADMIN || membership.role === OrgRole.ADMIN || user.role === OrgRole.SUPER_ADMIN || user.role === OrgRole.ADMIN) {
      level = 'FULL_ACCESS';
      sources.push('ORG_ADMIN');
    }

    if (!resource.teamFolderId && resource.ownerId === user.sub) {
      level = maxLevel(level, 'FULL_ACCESS');
      sources.push('OWNER');
    }

    if (resource.teamFolderId) {
      const [teamFolder, teamMembership, teamGroupMemberships] = await Promise.all([
        this.prisma.teamFolder.findFirst({
          where: { id: resource.teamFolderId, orgId: user.org_id },
          select: { archivedAt: true },
        }),
        this.prisma.teamFolderMember.findFirst({
          where: { teamFolderId: resource.teamFolderId, userId: user.sub, orgId: user.org_id },
          select: { role: true },
        }),
        this.prisma.teamFolderGroup.findMany({
          where: { teamFolderId: resource.teamFolderId, orgId: user.org_id, group: { members: { some: { userId: user.sub, orgId: user.org_id } } } },
          select: { role: true },
        }),
      ]);
      if (teamMembership) {
        level = maxLevel(level, TEAM_ROLE_LEVEL[teamMembership.role]);
        sources.push('TEAM_FOLDER_ROLE');
      }
      for (const groupMembership of teamGroupMemberships) {
        level = maxLevel(level, TEAM_ROLE_LEVEL[groupMembership.role]);
        sources.push('GROUP_TEAM_FOLDER_ROLE');
      }
      if (teamFolder?.archivedAt) sources.push('ARCHIVED_TEAM_FOLDER');
    }

    if (resource.folderId) {
      const chain = await this.folderChain(resource.folderId, user.org_id);
      const ids = chain.map((entry) => entry.id);
      const groupIds = await this.prisma.groupMember.findMany({
        where: { orgId: user.org_id, userId: user.sub },
        select: { groupId: true },
      });
      const groups = groupIds.map((entry) => entry.groupId);
      const aclRows = await this.prisma.folderPermission.findMany({
        where: {
          orgId: user.org_id,
          folderId: { in: ids },
          OR: [
            { userId: user.sub },
            ...(groups.length ? [{ groupId: { in: groups } }] : []),
          ],
        },
        select: { folderId: true, userId: true, groupId: true, access: true, hidden: true },
      });

      const depth = new Map(ids.map((id, index) => [id, index]));
      const subjectBest = new Map<string, { level: EffectivePermissionLevel; hidden: boolean; inherited: boolean; depth: number }>();
      for (const row of aclRows) {
        const rowDepth = depth.get(row.folderId) ?? 999;
        const key = row.userId ? `u:${row.userId}` : `g:${row.groupId}`;
        const current = subjectBest.get(key);
        const mapped = mapFolderAccess(row.access);
        if (!current || rowDepth < current.depth || (rowDepth === current.depth && LEVEL_RANK[mapped] > LEVEL_RANK[current.level])) {
          subjectBest.set(key, { level: mapped, hidden: row.hidden, inherited: row.folderId !== resource.folderId, depth: rowDepth });
        }
      }
      for (const [key, value] of subjectBest) {
        level = maxLevel(level, value.level);
        if (value.level !== 'NONE') {
          sources.push(key.startsWith('u:') ? (value.inherited ? 'INHERITED_FOLDER_ACL' : 'DIRECT_FOLDER_ACL') : (value.inherited ? 'INHERITED_FOLDER_ACL' : 'GROUP_FOLDER_ACL'));
        }
      }

      const shareRows = await this.prisma.folderShareRecipient.findMany({
        where: {
          orgId: user.org_id,
          userId: user.sub,
          share: {
            folderId: { in: ids },
            status: ShareStatus.ACTIVE,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
        },
        select: { permission: true },
      });
      for (const share of shareRows) {
        level = maxLevel(level, mapSharePermission(share.permission));
        sources.push('FOLDER_SHARE');
      }
    }

    if (resource.resourceType === ResourceType.FILE) {
      const shares = await this.prisma.fileShareRecipient.findMany({
        where: {
          orgId: user.org_id,
          userId: user.sub,
          share: {
            fileId: resource.resourceId,
            status: ShareStatus.ACTIVE,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
        },
        select: { permission: true },
      });
      for (const share of shares) {
        level = maxLevel(level, mapSharePermission(share.permission));
        sources.push('FILE_SHARE');
      }
    }

    const uniqueSources = [...new Set(sources)];
    const hidden = false;
    const archivedReadOnly = uniqueSources.includes('ARCHIVED_TEAM_FOLDER');
    const allowed = level !== 'NONE';
    return {
      level,
      allowed,
      resourceType: resource.resourceType,
      resourceId: resource.resourceId,
      sources: uniqueSources,
      hidden: archivedReadOnly ? false : hidden,
    };
  }

  private async folderChain(folderId: string, orgId: string) {
    const chain: Array<{ id: string; parentId: string | null }> = [];
    let current: string | null = folderId;
    for (let i = 0; i < 100 && current; i += 1) {
      const folder: { id: string; parentId: string | null; orgId: string } | null = await this.prisma.folder.findFirst({
        where: { id: current, orgId },
        select: { id: true, parentId: true, orgId: true },
      });
      if (!folder) break;
      chain.push({ id: folder.id, parentId: folder.parentId });
      current = folder.parentId;
    }
    return chain;
  }

  private denied(resourceType: ResourceType, resourceId: string): EffectivePermissionResult {
    return { level: 'NONE', allowed: false, resourceType, resourceId, sources: [], hidden: false };
  }
}
