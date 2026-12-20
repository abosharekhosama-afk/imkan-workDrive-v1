/**
 * resolveMany() must be a drop-in batched equivalent of resolve():
 * same level/sources/allowed for every resource, at constant query
 * count. @prisma/client is mocked because the generated client is not
 * present in every checkout; the service only needs the enum values.
 */
jest.mock('@prisma/client', () => {
  const enumOf = (values: string[]) =>
    Object.fromEntries(values.map((value) => [value, value]));
  return {
    PrismaClient: class {},
    FolderAccessLevel: enumOf(['NONE', 'VIEW', 'COMMENT', 'EDIT', 'ORGANIZE']),
    MembershipStatus: enumOf(['ACTIVE', 'SUSPENDED', 'PENDING', 'REMOVED']),
    OrgRole: enumOf(['SUPER_ADMIN', 'ADMIN', 'MEMBER']),
    ResourceType: enumOf(['FILE', 'FOLDER']),
    SharePermission: enumOf(['VIEW', 'COMMENT', 'EDIT', 'ORGANIZE', 'FULL_ACCESS']),
    ShareStatus: enumOf(['ACTIVE', 'REVOKED', 'EXPIRED']),
    TeamFolderRole: enumOf(['ADMIN', 'ORGANIZER', 'EDITOR', 'COMMENTER', 'VIEWER']),
  };
});

import { EffectivePermissionService } from './effective-permission.service';

const ORG = 'org-a';
const USER = 'user-a';
const OWNER = 'owner-a';
const TEAM = 'team-a';
const GROUP = 'group-a';

const user: any = { sub: USER, org_id: ORG, email: 'u@example.com', role: 'MEMBER' };

function buildPrisma() {
  const folders: Record<string, any> = {
    root: { id: 'root', orgId: ORG, ownerId: OWNER, parentId: null, teamFolderId: null },
    child: { id: 'child', orgId: ORG, ownerId: OWNER, parentId: 'root', teamFolderId: null },
    mine: { id: 'mine', orgId: ORG, ownerId: USER, parentId: null, teamFolderId: null },
    teamRoot: { id: 'teamRoot', orgId: ORG, ownerId: OWNER, parentId: null, teamFolderId: TEAM },
    teamChild: { id: 'teamChild', orgId: ORG, ownerId: OWNER, parentId: 'teamRoot', teamFolderId: TEAM },
    foreign: { id: 'foreign', orgId: 'org-b', ownerId: USER, parentId: null, teamFolderId: null },
  };
  const files: Record<string, any> = {
    f1: { id: 'f1', orgId: ORG, ownerId: OWNER, folderId: 'child' },
    f2: { id: 'f2', orgId: ORG, ownerId: USER, folderId: 'teamChild' },
    f3: { id: 'f3', orgId: ORG, ownerId: USER, folderId: null },
    f4: { id: 'f4', orgId: ORG, ownerId: OWNER, folderId: 'child' },
    f5: { id: 'f5', orgId: ORG, ownerId: OWNER, folderId: null },
  };
  const acl = [
    { folderId: 'root', userId: null, groupId: GROUP, access: 'EDIT', hidden: false },
    { folderId: 'child', userId: USER, groupId: null, access: 'VIEW', hidden: false },
  ];
  const folderShares = [{ folderId: 'root', permission: 'COMMENT' }];
  const fileShares = [{ fileId: 'f4', permission: 'EDIT' }];
  let queries = 0;
  const counted = <T,>(value: T): T => {
    queries += 1;
    return value;
  };
  const inList = (where: any, value: string) =>
    Array.isArray(where?.in) ? where.in.includes(value) : where === value;

  const prisma: any = {
    organizationMembership: {
      findFirst: jest.fn(async () => counted({ role: 'MEMBER' })),
    },
    folder: {
      findFirst: jest.fn(async ({ where }: any) => {
        const row = folders[where.id];
        if (!row || (where.orgId && row.orgId !== where.orgId)) return counted(null);
        return counted({ ...row, teamFolder: row.teamFolderId ? { archivedAt: new Date() } : null });
      }),
      findMany: jest.fn(async ({ where }: any) =>
        counted(
          Object.values(folders).filter(
            (row) => inList(where.id, row.id) && (!where.orgId || row.orgId === where.orgId),
          ),
        ),
      ),
    },
    file: {
      findFirst: jest.fn(async ({ where }: any) => {
        const row = files[where.id];
        if (!row || (where.orgId && row.orgId !== where.orgId)) return counted(null);
        const folder = row.folderId ? folders[row.folderId] : null;
        return counted({
          ...row,
          folder: folder
            ? { id: folder.id, parentId: folder.parentId, teamFolderId: folder.teamFolderId, teamFolder: folder.teamFolderId ? { archivedAt: new Date() } : null }
            : null,
        });
      }),
      findMany: jest.fn(async ({ where }: any) =>
        counted(
          Object.values(files)
            .filter((row) => inList(where.id, row.id) && row.orgId === where.orgId)
            .map((row) => {
              const folder = row.folderId ? folders[row.folderId] : null;
              return { ...row, folder: folder ? { id: folder.id, teamFolderId: folder.teamFolderId } : null };
            }),
        ),
      ),
    },
    teamFolder: {
      findFirst: jest.fn(async () => counted({ archivedAt: new Date() })),
      findMany: jest.fn(async () => counted([{ id: TEAM, archivedAt: new Date() }])),
    },
    teamFolderMember: {
      findFirst: jest.fn(async () => counted({ role: 'EDITOR' })),
      findMany: jest.fn(async () => counted([{ teamFolderId: TEAM, role: 'EDITOR' }])),
    },
    teamFolderGroup: {
      findMany: jest.fn(async ({ where }: any) =>
        counted(
          inList(where.teamFolderId, TEAM)
            ? [{ teamFolderId: TEAM, role: 'VIEWER' }]
            : [],
        ),
      ),
    },
    groupMember: {
      findMany: jest.fn(async () => counted([{ groupId: GROUP }])),
    },
    folderPermission: {
      findMany: jest.fn(async ({ where }: any) =>
        counted(acl.filter((row) => inList(where.folderId, row.folderId))),
      ),
    },
    folderShareRecipient: {
      findMany: jest.fn(async ({ where }: any) =>
        counted(
          folderShares
            .filter((row) => inList(where.share.folderId, row.folderId))
            .map((row) => ({ permission: row.permission, share: { folderId: row.folderId } })),
        ),
      ),
    },
    fileShareRecipient: {
      findMany: jest.fn(async ({ where }: any) =>
        counted(
          fileShares
            .filter((row) => inList(where.share.fileId, row.fileId))
            .map((row) => ({ permission: row.permission, share: { fileId: row.fileId } })),
        ),
      ),
    },
  };
  return { prisma, queryCount: () => queries, resetQueries: () => { queries = 0; } };
}

const REFS = [
  { resourceType: 'FOLDER', resourceId: 'root' },
  { resourceType: 'FOLDER', resourceId: 'child' },
  { resourceType: 'FOLDER', resourceId: 'mine' },
  { resourceType: 'FOLDER', resourceId: 'teamRoot' },
  { resourceType: 'FOLDER', resourceId: 'teamChild' },
  { resourceType: 'FOLDER', resourceId: 'foreign' },
  { resourceType: 'FOLDER', resourceId: 'missing' },
  { resourceType: 'FILE', resourceId: 'f1' },
  { resourceType: 'FILE', resourceId: 'f2' },
  { resourceType: 'FILE', resourceId: 'f3' },
  { resourceType: 'FILE', resourceId: 'f4' },
  { resourceType: 'FILE', resourceId: 'f5' },
] as any[];

describe('EffectivePermissionService.resolveMany', () => {
  it('matches resolve() exactly for every resource kind', async () => {
    const { prisma } = buildPrisma();
    const service = new EffectivePermissionService(prisma);
    const batched = await service.resolveMany(user, REFS);
    for (const ref of REFS) {
      const single = await service.resolve(user, ref.resourceType, ref.resourceId);
      const batch = batched.get(`${ref.resourceType}:${ref.resourceId}`);
      expect(batch).toBeDefined();
      expect(batch!.level).toBe(single.level);
      expect(batch!.allowed).toBe(single.allowed);
      expect([...batch!.sources].sort()).toEqual([...single.sources].sort());
    }
    // Spot-check the interesting semantics survived batching.
    expect(batched.get('FOLDER:mine')!.level).toBe('FULL_ACCESS');
    expect(batched.get('FILE:f1')!.level).toBe('EDIT'); // inherited group ACL
    expect(batched.get('FILE:f2')!.sources).toContain('ARCHIVED_TEAM_FOLDER');
    expect(batched.get('FILE:f5')!.allowed).toBe(false);
    expect(batched.get('FOLDER:foreign')!.allowed).toBe(false);
  });

  it('uses a constant, small number of queries instead of per-row queries', async () => {
    const { prisma, queryCount, resetQueries } = buildPrisma();
    const service = new EffectivePermissionService(prisma);

    resetQueries();
    for (const ref of REFS) {
      await service.resolve(user, ref.resourceType, ref.resourceId);
    }
    const perRowQueries = queryCount();

    resetQueries();
    await service.resolveMany(user, REFS);
    const batchedQueries = queryCount();

    // 12 resources: per-row resolution is ~8-11 queries each.
    expect(perRowQueries).toBeGreaterThan(60); // measured 73 for these 12 refs
    expect(batchedQueries).toBeLessThanOrEqual(14);
  });

  it('denies everything when the membership is gone', async () => {
    const { prisma } = buildPrisma();
    prisma.organizationMembership.findFirst.mockResolvedValue(null);
    const service = new EffectivePermissionService(prisma);
    const batched = await service.resolveMany(user, REFS);
    for (const result of batched.values()) expect(result.allowed).toBe(false);
  });
});
