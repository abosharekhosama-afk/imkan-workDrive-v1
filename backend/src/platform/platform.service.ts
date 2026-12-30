import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { runWithoutTenant } from '../auth/tenant-context';
import {
  auditScopeFor,
  clampPagination,
  isPlatformRole,
  type PlatformRoleName,
} from './platform-roles';
import { writePlatformAudit, type PlatformActor } from './platform-audit';
import type { PlatformStaffContext } from './platform.guard';

type OrgRow = {
  id: string;
  name: string;
  createdAt: Date;
  owner: { id: string; email: string; name: string | null } | null;
  quota: { quotaBytes: bigint; usedBytes: bigint } | null;
  _count: { memberships: number; files: number };
};

function orgSummary(org: OrgRow) {
  return {
    id: org.id,
    name: org.name,
    createdAt: org.createdAt,
    owner: org.owner,
    membersCount: org._count.memberships,
    filesCount: org._count.files,
    // Effective limits foundation (Phase 1): the existing StorageQuota is
    // read as-is. Plan entitlements that derive it arrive in Phase 2.
    storage: org.quota
      ? {
          usedBytes: org.quota.usedBytes.toString(),
          limitBytes: org.quota.quotaBytes.toString(),
        }
      : null,
  };
}

const ORG_SELECT = {
  id: true,
  name: true,
  createdAt: true,
  owner: { select: { id: true, email: true, name: true } },
  quota: { select: { quotaBytes: true, usedBytes: true } },
  _count: { select: { memberships: true, files: true } },
} as const;

function requireReason(reason: unknown): string {
  const value = typeof reason === 'string' ? reason.trim() : '';
  if (!value) {
    throw new BadRequestException({
      code: 'PLATFORM_REASON_REQUIRED',
      message: 'A reason is required for this platform operation',
    });
  }
  return value.slice(0, 2000);
}

@Injectable()
export class PlatformService {
  private readonly logger = new Logger(PlatformService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** All platform reads/writes are cross-organization by design. */
  private crossOrg<T>(fn: () => Promise<T>): Promise<T> {
    return runWithoutTenant(fn);
  }

  me(staff: PlatformStaffContext) {
    return {
      staffId: staff.staffId,
      userId: staff.userId,
      role: staff.role,
      email: staff.email,
      name: staff.name,
    };
  }

  async dashboard() {
    return this.crossOrg(async () => {
      // Each section settles independently: one failing query on the
      // production engine (TiDB dialect, a table/column not yet pushed,
      // an aggregate shape) must not blank the whole dashboard. Failed
      // sections return empty/zero with partial=true and are logged
      // server-side with the real error for diagnosis.
      const settle = async <T,>(name: string, fn: () => Promise<T>, fallback: T): Promise<{ value: T; failed: boolean }> => {
        try {
          return { value: await fn(), failed: false };
        } catch (error) {
          this.logger.error(
            `Platform dashboard section "${name}" failed: ${error instanceof Error ? error.message : String(error)}`,
          );
          return { value: fallback, failed: true };
        }
      };
      const [organizations, users, files, quota, recent, largest] = await Promise.all([
        settle('organizationsTotal', () => this.prisma.organization.count(), 0),
        settle('usersTotal', () => this.prisma.user.count(), 0),
        settle('filesTotal', () => this.prisma.file.count({ where: { deletedAt: null } }), 0),
        settle('storageAggregate', () => this.prisma.storageQuota.aggregate({ _sum: { usedBytes: true, quotaBytes: true } }), { _sum: { usedBytes: null, quotaBytes: null } }),
        settle('recentOrganizations', () => this.prisma.organization.findMany({ orderBy: { createdAt: 'desc' }, take: 5, select: ORG_SELECT }), [] as OrgRow[]),
        settle('largestStorage', () => this.prisma.storageQuota.findMany({ orderBy: { usedBytes: 'desc' }, take: 5, select: { usedBytes: true, quotaBytes: true, organization: { select: { id: true, name: true } } } }), [] as { usedBytes: bigint; quotaBytes: bigint; organization: { id: string; name: string } }[]),
      ]);
      const failedSections = [
        ['organizationsTotal', organizations], ['usersTotal', users], ['filesTotal', files],
        ['storageAggregate', quota], ['recentOrganizations', recent], ['largestStorage', largest],
      ].filter(([, r]) => (r as { failed: boolean }).failed).map(([n]) => n as string);
      return {
        organizationsTotal: organizations.value,
        usersTotal: users.value,
        filesTotal: files.value,
        storageUsedBytes: (quota.value._sum.usedBytes ?? 0n).toString(),
        storageLimitBytes: (quota.value._sum.quotaBytes ?? 0n).toString(),
        recentOrganizations: recent.value.map((o) => orgSummary(o)),
        largestStorageOrganizations: largest.value.map((q) => ({
          id: q.organization.id,
          name: q.organization.name,
          usedBytes: q.usedBytes.toString(),
          limitBytes: q.quotaBytes.toString(),
        })),
        partial: failedSections.length > 0,
        failedSections,
      };
    });
  }

  async listOrganizations(query: {
    search?: string;
    page?: string;
    pageSize?: string;
  }) {
    return this.crossOrg(async () => {
      const { page, pageSize, skip, take } = clampPagination(
        query.page,
        query.pageSize,
      );
      const search = query.search?.trim();
      const where = search
        ? {
            OR: [
              { name: { contains: search } },
              { owner: { email: { contains: search } } },
            ],
          }
        : {};
      const [total, rows] = await Promise.all([
        this.prisma.organization.count({ where }),
        this.prisma.organization.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take,
          select: ORG_SELECT,
        }),
      ]);
      return {
        items: rows.map((o) => orgSummary(o)),
        total,
        page,
        pageSize,
      };
    });
  }

  async organizationDetail(id: string) {
    return this.crossOrg(async () => {
      const org = await this.prisma.organization.findUnique({
        where: { id },
        select: ORG_SELECT,
      });
      if (!org) throw new NotFoundException('Organization not found');
      const notes = await this.listNotes(id);
      return { ...orgSummary(org), notes };
    });
  }

  async listNotes(orgId: string) {
    return this.crossOrg(async () => {
      const notes = await this.prisma.platformNote.findMany({
        where: { orgId },
        orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
        take: 100,
        select: {
          id: true,
          body: true,
          pinned: true,
          createdAt: true,
          author: { select: { id: true, email: true, name: true } },
        },
      });
      return notes;
    });
  }

  async createNote(
    actor: PlatformActor,
    orgId: string,
    input: { body?: string; pinned?: boolean },
  ) {
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    if (!body) throw new BadRequestException('Note body is required');
    return this.crossOrg(async () => {
      const org = await this.prisma.organization.findUnique({
        where: { id: orgId },
        select: { id: true },
      });
      if (!org) throw new NotFoundException('Organization not found');
      return this.prisma.$transaction(async (tx) => {
        const note = await tx.platformNote.create({
          data: {
            orgId,
            authorId: actor.userId,
            body: body.slice(0, 10000),
            pinned: input.pinned === true,
          },
          select: {
            id: true,
            body: true,
            pinned: true,
            createdAt: true,
            author: { select: { id: true, email: true, name: true } },
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'platform_note.create',
          targetType: 'platform_note',
          targetId: note.id,
          orgId,
          after: { pinned: note.pinned },
        });
        return note;
      });
    });
  }

  async listStaff() {
    return this.crossOrg(async () => {
      const rows = await this.prisma.platformStaff.findMany({
        orderBy: { grantedAt: 'asc' },
        select: {
          id: true,
          role: true,
          status: true,
          grantedAt: true,
          lastActiveAt: true,
          user: { select: { id: true, email: true, name: true } },
          grantedBy: { select: { id: true, email: true, name: true } },
        },
      });
      return { items: rows };
    });
  }

  async grantStaff(
    actor: PlatformActor,
    input: { email?: string; userId?: string; role?: string; reason?: string },
  ) {
    const reason = requireReason(input.reason);
    if (!isPlatformRole(input.role)) {
      throw new BadRequestException('A valid platform role is required');
    }
    const role: PlatformRoleName = input.role;
    return this.crossOrg(async () => {
      const email = input.email?.trim().toLowerCase();
      const user = input.userId
        ? await this.prisma.user.findUnique({
            where: { id: input.userId },
            select: { id: true, email: true, name: true },
          })
        : email
          ? await this.prisma.user.findUnique({
              where: { email },
              select: { id: true, email: true, name: true },
            })
          : null;
      if (!user) {
        throw new NotFoundException(
          'No existing user matches that email/id; platform staff must already have an account',
        );
      }
      const existing = await this.prisma.platformStaff.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          'User already holds a platform role; change it instead of granting again',
        );
      }
      return this.prisma.$transaction(async (tx) => {
        const staff = await tx.platformStaff.create({
          data: {
            userId: user.id,
            role,
            status: 'ACTIVE',
            grantedById: actor.userId,
          },
          select: {
            id: true,
            role: true,
            status: true,
            grantedAt: true,
            user: { select: { id: true, email: true, name: true } },
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'platform_staff.grant',
          targetType: 'platform_staff',
          targetId: staff.id,
          after: { userId: user.id, email: user.email, role, status: 'ACTIVE' },
          reason,
        });
        return staff;
      });
    });
  }

  async updateStaff(
    actor: PlatformActor,
    staffId: string,
    input: { role?: string; status?: string; reason?: string },
  ) {
    const reason = requireReason(input.reason);
    if (input.role !== undefined && !isPlatformRole(input.role)) {
      throw new BadRequestException('A valid platform role is required');
    }
    if (
      input.status !== undefined &&
      input.status !== 'ACTIVE' &&
      input.status !== 'DISABLED'
    ) {
      throw new BadRequestException('Status must be ACTIVE or DISABLED');
    }
    if (input.role === undefined && input.status === undefined) {
      throw new BadRequestException('Nothing to change');
    }
    return this.crossOrg(async () => {
      const target = await this.prisma.platformStaff.findUnique({
        where: { id: staffId },
        select: { id: true, userId: true, role: true, status: true },
      });
      if (!target)
        throw new NotFoundException('Platform staff member not found');

      const nextRole = (input.role ?? target.role) as PlatformRoleName;
      const nextStatus = input.status ?? target.status;
      const losesOwner =
        target.role === 'PLATFORM_OWNER' &&
        target.status === 'ACTIVE' &&
        (nextRole !== 'PLATFORM_OWNER' || nextStatus !== 'ACTIVE');

      // Self-lockout: the acting owner cannot demote/disable themselves.
      if (losesOwner && target.userId === actor.userId) {
        throw new ConflictException(
          'You cannot demote or disable your own platform owner access',
        );
      }
      // Last-owner protection: the platform must always keep an active owner.
      if (losesOwner) {
        const activeOwners = await this.prisma.platformStaff.count({
          where: { role: 'PLATFORM_OWNER', status: 'ACTIVE' },
        });
        if (activeOwners <= 1) {
          throw new ConflictException(
            'Cannot demote or disable the last active platform owner',
          );
        }
      }

      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.platformStaff.update({
          where: { id: staffId },
          data: { role: nextRole, status: nextStatus as 'ACTIVE' | 'DISABLED' },
          select: {
            id: true,
            role: true,
            status: true,
            grantedAt: true,
            lastActiveAt: true,
            user: { select: { id: true, email: true, name: true } },
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'platform_staff.update',
          targetType: 'platform_staff',
          targetId: staffId,
          before: { role: target.role, status: target.status },
          after: { role: nextRole, status: nextStatus },
          reason,
        });
        return updated;
      });
    });
  }

  async listAudit(
    actor: PlatformActor,
    query: {
      page?: string;
      pageSize?: string;
      action?: string;
      orgId?: string;
      actorUserId?: string;
    },
  ) {
    const scope = auditScopeFor(actor.role);
    // READ_ONLY never reaches here (guard), but keep the service safe alone.
    if (scope === 'none') {
      throw new BadRequestException('Audit log is not available for this role');
    }
    return this.crossOrg(async () => {
      const { page, pageSize, skip, take } = clampPagination(
        query.page,
        query.pageSize,
      );
      const where: Record<string, unknown> = {};
      if (query.action?.trim()) where.action = query.action.trim();
      if (query.orgId?.trim()) where.orgId = query.orgId.trim();
      // SUPPORT partial view: own actions only, whatever filter was asked.
      if (scope === 'own') where.actorUserId = actor.userId;
      else if (query.actorUserId?.trim())
        where.actorUserId = query.actorUserId.trim();

      const [total, rows] = await Promise.all([
        this.prisma.platformAuditLog.count({ where }),
        this.prisma.platformAuditLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take,
          select: {
            id: true,
            action: true,
            targetType: true,
            targetId: true,
            orgId: true,
            before: true,
            after: true,
            reason: true,
            ipAddress: true,
            createdAt: true,
            actorRole: true,
            actor: { select: { id: true, email: true, name: true } },
          },
        }),
      ]);
      return { items: rows, total, page, pageSize, scope };
    });
  }
}
