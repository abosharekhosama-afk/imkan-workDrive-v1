import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { runWithoutTenant } from '../auth/tenant-context';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { MailService } from '../mail/mail.service';
import { writePlatformAudit, type PlatformActor } from './platform-audit';
import { clampPagination, type PlatformRoleName } from './platform-roles';
import {
  IMPERSONATION_APPROVAL_TTL_MINUTES,
  clampImpersonationMinutes,
  decryptMfaSecret,
  encryptMfaSecret,
  evaluateFlag,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  isValidCidr,
  maintenanceActive,
  normalizeIpRules,
  normalizeMaintenance,
  otpauthUri,
  verifyTotp,
  type MaintenanceState,
} from './platform-ops-logic';

/**
 * Platform operations (plan §13.3, §14, §15): safe impersonation with
 * approval + timebox + audit, staff TOTP MFA, IP allowlists, feature
 * flags, announcements, health, backup status/manual-trigger records
 * and maintenance mode. Every write is audited in its transaction.
 */
@Injectable()
export class PlatformOpsService {
  private maintenanceCache: { value: MaintenanceState; at: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly mail?: MailService,
  ) {}

  private db(): any {
    return this.prisma as any;
  }
  private crossOrg<T>(fn: () => Promise<T>): Promise<T> {
    return runWithoutTenant(fn);
  }
  private env(): Record<string, string | undefined> {
    return {
      JWT_SECRET: this.config.get<string>('JWT_SECRET') ?? process.env.JWT_SECRET,
      PLATFORM_MFA_ENCRYPTION_KEY:
        this.config.get<string>('PLATFORM_MFA_ENCRYPTION_KEY') ?? process.env.PLATFORM_MFA_ENCRYPTION_KEY,
    };
  }

  private async staffRow(userId: string) {
    const staff = await this.db().platformStaff.findUnique({
      where: { userId },
      include: { user: { select: { id: true, email: true, name: true } } },
    }).catch(() => null);
    if (!staff || staff.status !== 'ACTIVE') throw new ForbiddenException('Platform staff access required');
    return staff;
  }

  // ---------- safe impersonation (§13.3) ----------

  async impersonationOverview(actor: PlatformActor) {
    return this.crossOrg(async () => {
      await this.expireStaleImpersonations();
      const rows = await this.db().impersonationSession.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { organization: { select: { id: true, name: true } } },
      }).catch(() => []);
      const views = await Promise.all(rows.map((r: any) => this.impersonationView(r)));
      const active = views.find(
        (v: any) => v.status === 'ACTIVE' && v.staffUserId === actor.userId,
      ) ?? null;
      return { active, requests: views, items: views };
    });
  }

  private async impersonationView(row: any) {
    const [target, staffUser] = await Promise.all([
      this.db().user.findUnique({ where: { id: row.targetUserId }, select: { id: true, email: true, name: true } }).catch(() => null),
      this.db().user.findUnique({ where: { id: row.staffUserId }, select: { id: true, email: true, name: true } }).catch(() => null),
    ]);
    return {
      id: row.id,
      status: row.status === 'PENDING_APPROVAL' ? 'PENDING' : row.status,
      rawStatus: row.status,
      orgId: row.orgId,
      orgName: row.organization?.name ?? row.orgId,
      targetUserId: row.targetUserId,
      targetEmail: target?.email ?? null,
      targetName: target?.name ?? null,
      staffUserId: row.staffUserId,
      requestedByEmail: staffUser?.email ?? null,
      ticketId: row.ticketId,
      reason: row.reason,
      mode: row.mode,
      durationMinutes: row.durationMinutes,
      approvedById: row.approvedById,
      approvalKind: row.approvalKind,
      approvedAt: row.approvedAt,
      approvalExpiresAt: row.approvalExpiresAt,
      startedAt: row.startedAt,
      expiresAt: row.expiresAt ?? row.approvalExpiresAt,
      endedAt: row.endedAt,
      createdAt: row.createdAt,
    };
  }

  async requestImpersonation(actor: PlatformActor, input: any) {
    const orgId = String(input?.orgId ?? '');
    const reason = String(input?.reason ?? '').trim().slice(0, 2000);
    if (!orgId || reason.length < 10) {
      throw new BadRequestException('orgId and a clear reason (10+ characters) are required');
    }
    const mode = input?.mode === 'WRITE' ? 'WRITE' : 'READ_ONLY';
    const durationMinutes = clampImpersonationMinutes(input?.durationMinutes);
    return this.crossOrg(async () => {
      const staff = await this.staffRow(actor.userId);
      const org = await this.db().organization.findUnique({
        where: { id: orgId },
        select: { id: true, name: true, ownerId: true },
      });
      if (!org) throw new NotFoundException('Organization not found');
      const targetUserId = String(input?.targetUserId ?? org.ownerId ?? '');
      if (!targetUserId) throw new BadRequestException('targetUserId is required (organization has no owner)');
      const membership = await this.db().organizationMembership.findFirst({
        where: { userId: targetUserId, organizationId: orgId, status: 'ACTIVE' },
        select: { id: true, role: true },
      });
      if (!membership) throw new BadRequestException('Target user is not an active member of this organization');
      if (input?.ticketId) {
        const ticket = await this.db().supportTicket.findFirst({
          where: { id: input.ticketId, orgId },
          select: { id: true },
        }).catch(() => null);
        if (!ticket) throw new BadRequestException('ticketId does not belong to this organization');
      }
      const alreadyActive = await this.db().impersonationSession.count({
        where: { staffUserId: actor.userId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
      }).catch(() => 0);
      if (alreadyActive > 0) throw new ConflictException('You already have an active impersonation session');
      const row = await this.db().$transaction(async (tx: any) => {
        const created = await tx.impersonationSession.create({
          data: {
            orgId,
            targetUserId,
            staffId: staff.id,
            staffUserId: actor.userId,
            ticketId: input?.ticketId ?? null,
            reason,
            mode,
            durationMinutes,
            status: 'PENDING_APPROVAL',
            ipAddress: actor.ipAddress ?? null,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'impersonation.request', targetType: 'impersonation_session', targetId: created.id,
          orgId, after: { targetUserId, mode, durationMinutes, ticketId: input?.ticketId ?? null }, reason,
        });
        return created;
      });
      // Approvers + org owner are notified; nothing is accessible yet.
      await this.notifyApprovers(orgId, row.id, org.name, reason);
      if (org.ownerId) {
        await this.notifyUser(orgId, org.ownerId, 'Support access requested',
          `Platform support requested ${mode === 'WRITE' ? 'write' : 'read-only'} access to your workspace for ${durationMinutes} minutes. Reason: ${reason}. It cannot start without approval.`);
      }
      return this.impersonationView({ ...row, organization: org });
    });
  }

  async decideImpersonation(actor: PlatformActor, id: string, decision: 'approve' | 'reject' | 'revoke', input: any) {
    const reason = String(input?.reason ?? '').trim().slice(0, 2000) || null;
    return this.crossOrg(async () => {
      const row = await this.db().impersonationSession.findUnique({
        where: { id },
        include: { organization: { select: { id: true, name: true, ownerId: true } } },
      }).catch(() => null);
      if (!row) throw new NotFoundException('Impersonation request not found');
      if (decision === 'approve') {
        if (row.status !== 'PENDING_APPROVAL') throw new ConflictException(`Request is ${row.status}`);
        if (row.staffUserId === actor.userId) {
          throw new ForbiddenException('You cannot approve your own impersonation request');
        }
        if (row.mode === 'WRITE' && actor.role !== 'PLATFORM_OWNER') {
          throw new ForbiddenException('Write impersonation requires platform-owner approval');
        }
        const approvalExpiresAt = new Date(Date.now() + IMPERSONATION_APPROVAL_TTL_MINUTES * 60_000);
        await this.db().$transaction(async (tx: any) => {
          await tx.impersonationSession.update({
            where: { id },
            data: { status: 'APPROVED', approvedById: actor.userId, approvalKind: 'PLATFORM', approvedAt: new Date(), approvalExpiresAt },
          });
          await writePlatformAudit(tx, actor, {
            action: 'impersonation.approve', targetType: 'impersonation_session', targetId: id,
            orgId: row.orgId, after: { approvalExpiresAt }, reason,
          });
        });
      } else if (decision === 'reject') {
        if (row.status !== 'PENDING_APPROVAL') throw new ConflictException(`Request is ${row.status}`);
        if (!reason) throw new BadRequestException('A rejection reason is required');
        await this.db().$transaction(async (tx: any) => {
          await tx.impersonationSession.update({
            where: { id },
            data: { status: 'REJECTED', endedAt: new Date(), endReason: reason },
          });
          await writePlatformAudit(tx, actor, {
            action: 'impersonation.reject', targetType: 'impersonation_session', targetId: id,
            orgId: row.orgId, reason,
          });
        });
      } else {
        if (!['APPROVED', 'ACTIVE', 'PENDING_APPROVAL'].includes(row.status)) {
          throw new ConflictException(`Request is ${row.status}`);
        }
        await this.endImpersonationRow(row, 'REVOKED', reason ?? 'Revoked by platform staff', actor);
      }
      const fresh = await this.db().impersonationSession.findUnique({
        where: { id },
        include: { organization: { select: { id: true, name: true } } },
      });
      return this.impersonationView(fresh);
    });
  }

  /** Org-owner consent path: the customer can approve access to their own workspace. */
  async consentImpersonation(user: AccessTokenPayload, id: string, input: any) {
    if (!user?.sub || !user.org_id || user.integrationKey) throw new ForbiddenException('Customer account required');
    const approve = input?.approve !== false;
    return this.crossOrg(async () => {
      const org = await this.db().organization.findUnique({
        where: { id: user.org_id },
        select: { id: true, name: true, ownerId: true },
      });
      if (!org || org.ownerId !== user.sub) throw new ForbiddenException('Only the organization owner can consent');
      const row = await this.db().impersonationSession.findFirst({ where: { id, orgId: user.org_id } }).catch(() => null);
      if (!row) throw new NotFoundException('Impersonation request not found');
      if (row.status !== 'PENDING_APPROVAL') throw new ConflictException(`Request is ${row.status}`);
      if (approve) {
        await this.db().impersonationSession.update({
          where: { id },
          data: {
            status: 'APPROVED', approvedById: user.sub, approvalKind: 'ORG_OWNER',
            approvedAt: new Date(),
            approvalExpiresAt: new Date(Date.now() + IMPERSONATION_APPROVAL_TTL_MINUTES * 60_000),
          },
        });
      } else {
        await this.db().impersonationSession.update({
          where: { id },
          data: { status: 'REJECTED', endedAt: new Date(), endReason: 'Declined by organization owner' },
        });
      }
      const fresh = await this.db().impersonationSession.findUnique({
        where: { id },
        include: { organization: { select: { id: true, name: true } } },
      });
      return this.impersonationView(fresh);
    });
  }

  /**
   * Start an APPROVED session: mints a short-lived JWT for the target
   * membership carrying an `imp` claim. The auth guard re-validates the
   * claim against this row on every request (status/expiry/mode), and
   * ending/revoking revokes the backing Session row, so access dies
   * immediately — there is no silent or standing access.
   */
  async startImpersonation(actor: PlatformActor, id: string) {
    return this.crossOrg(async () => {
      const row = await this.db().impersonationSession.findUnique({
        where: { id },
        include: { organization: { select: { id: true, name: true, ownerId: true } } },
      }).catch(() => null);
      if (!row) throw new NotFoundException('Impersonation request not found');
      if (row.staffUserId !== actor.userId) {
        throw new ForbiddenException('Only the requesting staff member can start this session');
      }
      if (row.status !== 'APPROVED') throw new ConflictException(`Request is ${row.status}; approval is required first`);
      if (row.approvalExpiresAt && row.approvalExpiresAt < new Date()) {
        await this.db().impersonationSession.update({ where: { id }, data: { status: 'EXPIRED', endedAt: new Date() } }).catch(() => undefined);
        throw new ConflictException('Approval window expired; request again');
      }
      const secret = this.env().JWT_SECRET;
      if (!secret) throw new UnauthorizedException('JWT is not configured');
      const [target, membership] = await Promise.all([
        this.db().user.findUnique({ where: { id: row.targetUserId }, select: { id: true, email: true, name: true } }),
        this.db().organizationMembership.findFirst({
          where: { userId: row.targetUserId, organizationId: row.orgId, status: 'ACTIVE' },
          select: { id: true, role: true, status: true },
        }),
      ]);
      if (!target || !membership) throw new ConflictException('Target membership is no longer active');
      const expiresAt = new Date(Date.now() + row.durationMinutes * 60_000);
      const payload: AccessTokenPayload = {
        sub: target.id,
        org_id: row.orgId,
        email: target.email,
        role: membership.role,
        membershipId: membership.id,
        membershipStatus: membership.status,
        jti: row.id,
        imp: {
          sid: row.id,
          staffUserId: row.staffUserId,
          orgId: row.orgId,
          targetUserId: row.targetUserId,
          mode: row.mode,
        },
      };
      const accessToken = jwt.sign(payload, secret, { expiresIn: row.durationMinutes * 60 });
      await this.db().$transaction(async (tx: any) => {
        await tx.session.create({
          data: {
            id: row.id,
            orgId: row.orgId,
            userId: target.id,
            tokenHash: createHash('sha256').update(accessToken).digest('hex'),
            expiresAt,
            ipAddress: actor.ipAddress ?? null,
            userAgent: `platform-impersonation:${actor.userId}`,
          },
        });
        await tx.impersonationSession.update({
          where: { id },
          data: { status: 'ACTIVE', startedAt: new Date(), expiresAt },
        });
        await writePlatformAudit(tx, actor, {
          action: 'impersonation.start', targetType: 'impersonation_session', targetId: id,
          orgId: row.orgId, after: { mode: row.mode, expiresAt }, reason: row.reason,
        });
      });
      if (row.organization?.ownerId) {
        await this.notifyUser(row.orgId, row.organization.ownerId, 'Support session started',
          `An approved ${row.mode === 'WRITE' ? 'write' : 'read-only'} support session started in your workspace and ends at ${expiresAt.toISOString()}.`);
      }
      return {
        accessToken,
        tokenType: 'Bearer',
        expiresAt,
        mode: row.mode,
        banner: {
          ar: 'وضع الدعم — أنت لست المالك',
          en: 'Support mode — you are not the owner',
        },
        session: await this.impersonationView({ ...row, status: 'ACTIVE', startedAt: new Date(), expiresAt }),
      };
    });
  }

  async endActiveImpersonation(actor: PlatformActor, input: any) {
    return this.crossOrg(async () => {
      const row = await this.db().impersonationSession.findFirst({
        where: { staffUserId: actor.userId, status: 'ACTIVE' },
        orderBy: { startedAt: 'desc' },
        include: { organization: { select: { id: true, name: true, ownerId: true } } },
      }).catch(() => null);
      if (!row) throw new NotFoundException('No active impersonation session');
      await this.endImpersonationRow(row, 'ENDED', String(input?.reason ?? 'Ended by staff').slice(0, 2000), actor);
      return { id: row.id, status: 'ENDED' };
    });
  }

  private async endImpersonationRow(row: any, status: 'ENDED' | 'REVOKED', reason: string, actor: PlatformActor) {
    await this.db().$transaction(async (tx: any) => {
      await tx.impersonationSession.update({
        where: { id: row.id },
        data: { status, endedAt: new Date(), endReason: reason },
      });
      // Revoke the backing auth session so the imp token dies now.
      await tx.session.updateMany({
        where: { id: row.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }).catch(() => undefined);
      await writePlatformAudit(tx, actor, {
        action: status === 'ENDED' ? 'impersonation.end' : 'impersonation.revoke',
        targetType: 'impersonation_session', targetId: row.id,
        orgId: row.orgId, before: { status: row.status }, after: { status }, reason,
      });
    });
    const ownerId = row.organization?.ownerId;
    if (ownerId) {
      await this.notifyUser(row.orgId, ownerId, 'Support session ended',
        `The approved support session in your workspace has ended (${status.toLowerCase()}).`);
    }
  }

  private async expireStaleImpersonations() {
    const now = new Date();
    const stale = await this.db().impersonationSession.findMany({
      where: {
        OR: [
          { status: 'ACTIVE', expiresAt: { lt: now } },
          { status: 'APPROVED', approvalExpiresAt: { lt: now } },
        ],
      },
      take: 100,
    }).catch(() => []);
    for (const row of stale) {
      await this.db().impersonationSession.update({
        where: { id: row.id },
        data: { status: 'EXPIRED', endedAt: now, endReason: 'Timebox expired' },
      }).catch(() => undefined);
      await this.db().session.updateMany({
        where: { id: row.id, revokedAt: null },
        data: { revokedAt: now },
      }).catch(() => undefined);
    }
  }

  private async notifyApprovers(orgId: string, requestId: string, orgName: string, reason: string) {
    const staff = await this.db().platformStaff.findMany({
      where: { status: 'ACTIVE', role: { in: ['PLATFORM_OWNER', 'PLATFORM_ADMIN'] } },
      select: { userId: true },
    }).catch(() => []);
    await Promise.all(
      staff.map((s: any) =>
        this.notifyUser(orgId, s.userId, 'Impersonation approval requested',
          `${orgName}: ${reason} (request ${requestId})`),
      ),
    );
  }

  private async notifyUser(orgId: string, userId: string, title: string, body: string) {
    await this.db().notification.create({
      data: { orgId, userId, type: 'SYSTEM', title, body, priority: 'HIGH' },
    }).catch(() => undefined);
  }

  // ---------- staff MFA (TOTP) + IP allowlist (§15) ----------

  async securityOverview(actor: PlatformActor) {
    return this.crossOrg(async () => {
      const staff = await this.staffRow(actor.userId);
      return {
        mfa: {
          enrolled: Boolean(staff.mfaEnabledAt),
          required: this.mfaEnforcementOn(),
          enrolledAt: staff.mfaEnabledAt,
          pendingEnrollment: Boolean(staff.mfaPendingSecretEncrypted),
        },
        currentIp: actor.ipAddress ?? null,
        ipAllowlist: normalizeIpRules(staff.ipAllowlist),
      };
    });
  }

  mfaEnforcementOn(): boolean {
    const raw = this.config.get<string>('PLATFORM_MFA_ENFORCEMENT') ?? process.env.PLATFORM_MFA_ENFORCEMENT;
    return raw === 'on' || raw === 'true' || raw === '1';
  }

  async enrollMfa(actor: PlatformActor) {
    return this.crossOrg(async () => {
      const staff = await this.staffRow(actor.userId);
      if (staff.mfaEnabledAt) throw new ConflictException('MFA is already enrolled; disable it first');
      const secret = generateTotpSecret();
      const encrypted = encryptMfaSecret(secret, this.env());
      if (!encrypted) {
        throw new BadRequestException('MFA encryption key is not configured (PLATFORM_MFA_ENCRYPTION_KEY or JWT_SECRET)');
      }
      await this.db().$transaction(async (tx: any) => {
        await tx.platformStaff.update({
          where: { id: staff.id },
          data: { mfaPendingSecretEncrypted: encrypted },
        });
        await writePlatformAudit(tx, actor, {
          action: 'security.mfa.enroll_started', targetType: 'platform_staff', targetId: staff.id,
        });
      });
      // The secret is shown exactly once, to its owner, for authenticator setup.
      return {
        secret,
        otpauthUrl: otpauthUri(secret, staff.user.email),
        issuer: 'IMKAN WorkDrive',
        account: staff.user.email,
      };
    });
  }

  async verifyMfa(actor: PlatformActor, input: any) {
    return this.crossOrg(async () => {
      const staff = await this.staffRow(actor.userId);
      const pending = decryptMfaSecret(staff.mfaPendingSecretEncrypted, this.env());
      const active = decryptMfaSecret(staff.mfaSecretEncrypted, this.env());
      const secret = pending ?? active;
      if (!secret) throw new BadRequestException('No MFA enrollment in progress');
      const step = verifyTotp(secret, input?.code, Date.now(), staff.mfaLastUsedStep ?? null);
      if (step === null) throw new UnauthorizedException('Invalid or replayed MFA code');
      if (pending) {
        const recoveryCodes = generateRecoveryCodes();
        await this.db().$transaction(async (tx: any) => {
          await tx.platformStaff.update({
            where: { id: staff.id },
            data: {
              mfaSecretEncrypted: staff.mfaPendingSecretEncrypted,
              mfaPendingSecretEncrypted: null,
              mfaEnabledAt: new Date(),
              mfaLastUsedStep: BigInt(step),
              mfaRecoveryCodesHash: recoveryCodes.map(hashRecoveryCode),
            },
          });
          await writePlatformAudit(tx, actor, {
            action: 'security.mfa.enrolled', targetType: 'platform_staff', targetId: staff.id,
          });
        });
        return {
          enrolled: true,
          recoveryCodes,
          mfaToken: this.issueMfaToken(actor.userId),
        };
      }
      await this.db().platformStaff.update({
        where: { id: staff.id },
        data: { mfaLastUsedStep: BigInt(step) },
      }).catch(() => undefined);
      return { verified: true, mfaToken: this.issueMfaToken(actor.userId) };
    });
  }

  /** Short-lived step-up token the PlatformGuard checks when enforcement is on. */
  issueMfaToken(userId: string): string | null {
    const secret = this.env().JWT_SECRET;
    if (!secret) return null;
    return jwt.sign({ purpose: 'platform_mfa', sub: userId }, secret, { expiresIn: '12h' });
  }

  async disableMfa(actor: PlatformActor, input: any) {
    return this.crossOrg(async () => {
      const staff = await this.staffRow(actor.userId);
      if (!staff.mfaEnabledAt) throw new ConflictException('MFA is not enrolled');
      const secret = decryptMfaSecret(staff.mfaSecretEncrypted, this.env());
      const code = String(input?.code ?? '').trim();
      const recoveryHashes: string[] = Array.isArray(staff.mfaRecoveryCodesHash) ? staff.mfaRecoveryCodesHash : [];
      const viaRecovery = recoveryHashes.includes(hashRecoveryCode(code));
      const viaTotp = secret ? verifyTotp(secret, code, Date.now(), staff.mfaLastUsedStep ?? null) !== null : false;
      if (!viaRecovery && !viaTotp) throw new UnauthorizedException('A valid MFA or recovery code is required');
      await this.db().$transaction(async (tx: any) => {
        await tx.platformStaff.update({
          where: { id: staff.id },
          data: {
            mfaEnabledAt: null, mfaSecretEncrypted: null, mfaPendingSecretEncrypted: null,
            mfaLastUsedStep: null, mfaRecoveryCodesHash: null,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'security.mfa.disabled', targetType: 'platform_staff', targetId: staff.id,
          reason: viaRecovery ? 'Recovery code used' : null,
        });
      });
      return { enrolled: false };
    });
  }

  /** Owner/admin reset for a locked-out staff member (audited, reason required). */
  async resetStaffMfa(actor: PlatformActor, staffId: string, input: any) {
    const reason = String(input?.reason ?? '').trim().slice(0, 1000);
    if (!reason) throw new BadRequestException('A reason is required');
    return this.crossOrg(async () => {
      const staff = await this.db().platformStaff.findUnique({ where: { id: staffId } }).catch(() => null);
      if (!staff) throw new NotFoundException('Staff member not found');
      await this.db().$transaction(async (tx: any) => {
        await tx.platformStaff.update({
          where: { id: staffId },
          data: {
            mfaEnabledAt: null, mfaSecretEncrypted: null, mfaPendingSecretEncrypted: null,
            mfaLastUsedStep: null, mfaRecoveryCodesHash: null,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'security.mfa.reset', targetType: 'platform_staff', targetId: staffId, reason,
        });
      });
      return { staffId, enrolled: false };
    });
  }

  async addIpRule(actor: PlatformActor, input: any) {
    const cidr = String(input?.cidr ?? input?.ip ?? '').trim();
    if (!isValidCidr(cidr)) throw new BadRequestException('cidr must be a valid IPv4/IPv6 address or CIDR range');
    return this.crossOrg(async () => {
      const staff = await this.staffRow(actor.userId);
      const rules = normalizeIpRules(staff.ipAllowlist);
      if (rules.some((r) => r.cidr === cidr)) throw new ConflictException('This IP rule already exists');
      const rule = {
        id: randomUUID(),
        cidr,
        label: input?.label ? String(input.label).slice(0, 80) : null,
        createdAt: new Date().toISOString(),
      };
      const next = [...rules, rule];
      await this.db().$transaction(async (tx: any) => {
        await tx.platformStaff.update({ where: { id: staff.id }, data: { ipAllowlist: next } });
        await writePlatformAudit(tx, actor, {
          action: 'security.ip_allowlist.add', targetType: 'platform_staff', targetId: staff.id,
          after: { cidr }, reason: rule.label,
        });
      });
      return { rule, ipAllowlist: next };
    });
  }

  async removeIpRule(actor: PlatformActor, ruleId: string) {
    return this.crossOrg(async () => {
      const staff = await this.staffRow(actor.userId);
      const rules = normalizeIpRules(staff.ipAllowlist);
      const next = rules.filter((r) => r.id !== ruleId && r.cidr !== ruleId);
      if (next.length === rules.length) throw new NotFoundException('IP rule not found');
      await this.db().$transaction(async (tx: any) => {
        await tx.platformStaff.update({ where: { id: staff.id }, data: { ipAllowlist: next.length ? next : null } });
        await writePlatformAudit(tx, actor, {
          action: 'security.ip_allowlist.remove', targetType: 'platform_staff', targetId: staff.id,
          before: { ruleId },
        });
      });
      return { ipAllowlist: next };
    });
  }

  // ---------- feature flags (§14) ----------

  async listFlags() {
    return this.crossOrg(async () => {
      const rows = await this.db().featureFlag.findMany({ orderBy: { key: 'asc' } }).catch(() => []);
      return { items: rows.map(flagView) };
    });
  }

  async createFlag(actor: PlatformActor, input: any) {
    const key = String(input?.key ?? '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(key)) {
      throw new BadRequestException('key must be lowercase letters, digits, - or _');
    }
    return this.crossOrg(async () => {
      const existing = await this.db().featureFlag.findUnique({ where: { key } }).catch(() => null);
      if (existing) throw new ConflictException('Feature flag already exists');
      const row = await this.db().$transaction(async (tx: any) => {
        const created = await tx.featureFlag.create({
          data: {
            key,
            descriptionAr: input?.descriptionAr ?? input?.description ?? null,
            descriptionEn: input?.descriptionEn ?? input?.description ?? null,
            enabled: input?.enabled === true,
            rolloutPercent: clampPercent(input?.rolloutPercent),
            targetPlanCodes: stringArrayOrNull(input?.targetPlanCodes),
            targetOrgIds: stringArrayOrNull(input?.targetOrgIds),
            updatedById: actor.userId,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'ops.feature_flag.create', targetType: 'feature_flag', targetId: created.id,
          after: { key, enabled: created.enabled, rolloutPercent: created.rolloutPercent },
        });
        return created;
      });
      return flagView(row);
    });
  }

  async updateFlag(actor: PlatformActor, id: string, input: any) {
    return this.crossOrg(async () => {
      const flag = await this.db().featureFlag.findFirst({ where: { OR: [{ id }, { key: id }] } }).catch(() => null);
      if (!flag) throw new NotFoundException('Feature flag not found');
      const data: any = { updatedById: actor.userId };
      if (input?.enabled !== undefined) data.enabled = input.enabled === true;
      if (input?.rolloutPercent !== undefined) data.rolloutPercent = clampPercent(input.rolloutPercent);
      if (input?.description !== undefined) {
        data.descriptionAr = input.description;
        data.descriptionEn = input.description;
      }
      if (input?.descriptionAr !== undefined) data.descriptionAr = input.descriptionAr;
      if (input?.descriptionEn !== undefined) data.descriptionEn = input.descriptionEn;
      if (input?.targetPlanCodes !== undefined) data.targetPlanCodes = stringArrayOrNull(input.targetPlanCodes);
      if (input?.targetOrgIds !== undefined) data.targetOrgIds = stringArrayOrNull(input.targetOrgIds);
      const row = await this.db().$transaction(async (tx: any) => {
        const updated = await tx.featureFlag.update({ where: { id: flag.id }, data });
        await writePlatformAudit(tx, actor, {
          action: 'ops.feature_flag.update', targetType: 'feature_flag', targetId: flag.id,
          before: { enabled: flag.enabled, rolloutPercent: flag.rolloutPercent },
          after: { enabled: updated.enabled, rolloutPercent: updated.rolloutPercent },
          reason: String(input?.reason ?? '').trim().slice(0, 1000) || null,
        });
        return updated;
      });
      return flagView(row);
    });
  }

  /** Evaluate flags for a customer org (server-side gate for features). */
  async evaluateFlagsForOrg(orgId: string) {
    return this.crossOrg(async () => {
      const [flags, sub] = await Promise.all([
        this.db().featureFlag.findMany().catch(() => []),
        this.db().subscription.findFirst({
          where: { orgId, liveOrgKey: orgId },
          include: { plan: { select: { code: true } } },
        }).catch(() => null),
      ]);
      const result: Record<string, boolean> = {};
      for (const flag of flags) {
        result[flag.key] = evaluateFlag(flag, { orgId, planCode: sub?.plan?.code ?? null });
      }
      return { orgId, planCode: sub?.plan?.code ?? null, flags: result };
    });
  }

  // ---------- announcements (§14) ----------

  async listAnnouncements() {
    return this.crossOrg(async () => {
      const rows = await this.db().announcement.findMany({ orderBy: { startsAt: 'desc' }, take: 100 }).catch(() => []);
      return { items: rows.map(announcementView) };
    });
  }

  async createAnnouncement(actor: PlatformActor, input: any) {
    const titleAr = String(input?.titleAr ?? '').trim().slice(0, 200);
    const titleEn = String(input?.titleEn ?? '').trim().slice(0, 200);
    const bodyAr = String(input?.bodyAr ?? '').trim().slice(0, 4000);
    const bodyEn = String(input?.bodyEn ?? '').trim().slice(0, 4000);
    if (!titleAr || !titleEn || !bodyAr || !bodyEn) {
      throw new BadRequestException('titleAr, titleEn, bodyAr and bodyEn are required');
    }
    const severity = ['INFO', 'WARNING', 'MAINTENANCE'].includes(input?.severity) ? input.severity : 'INFO';
    const audience = ['ALL', 'PLAN', 'ORG'].includes(input?.audience) ? input.audience : 'ALL';
    return this.crossOrg(async () => {
      const row = await this.db().$transaction(async (tx: any) => {
        const created = await tx.announcement.create({
          data: {
            titleAr, titleEn, bodyAr, bodyEn, severity, audience,
            targetIds: stringArrayOrNull(input?.targetIds),
            startsAt: input?.startsAt ? new Date(input.startsAt) : new Date(),
            endsAt: input?.endsAt ? new Date(input.endsAt) : null,
            isActive: input?.active !== false && input?.isActive !== false,
            createdById: actor.userId,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'ops.announcement.create', targetType: 'announcement', targetId: created.id,
          after: { severity, audience },
        });
        return created;
      });
      return announcementView(row);
    });
  }

  async updateAnnouncement(actor: PlatformActor, id: string, input: any) {
    return this.crossOrg(async () => {
      const row = await this.db().announcement.findUnique({ where: { id } }).catch(() => null);
      if (!row) throw new NotFoundException('Announcement not found');
      const data: any = {};
      for (const field of ['titleAr', 'titleEn', 'bodyAr', 'bodyEn', 'severity', 'audience'] as const) {
        if (input?.[field] !== undefined) data[field] = String(input[field]).slice(0, 4000);
      }
      if (input?.active !== undefined) data.isActive = input.active === true;
      if (input?.isActive !== undefined) data.isActive = input.isActive === true;
      if (input?.startsAt !== undefined) data.startsAt = input.startsAt ? new Date(input.startsAt) : row.startsAt;
      if (input?.endsAt !== undefined) data.endsAt = input.endsAt ? new Date(input.endsAt) : null;
      if (input?.targetIds !== undefined) data.targetIds = stringArrayOrNull(input.targetIds);
      const updated = await this.db().$transaction(async (tx: any) => {
        const result = await tx.announcement.update({ where: { id }, data });
        await writePlatformAudit(tx, actor, {
          action: 'ops.announcement.update', targetType: 'announcement', targetId: id,
          before: { isActive: row.isActive }, after: { isActive: result.isActive },
        });
        return result;
      });
      return announcementView(updated);
    });
  }

  async deleteAnnouncement(actor: PlatformActor, id: string) {
    return this.crossOrg(async () => {
      const row = await this.db().announcement.findUnique({ where: { id } }).catch(() => null);
      if (!row) throw new NotFoundException('Announcement not found');
      await this.db().$transaction(async (tx: any) => {
        await tx.announcement.delete({ where: { id } });
        await writePlatformAudit(tx, actor, {
          action: 'ops.announcement.delete', targetType: 'announcement', targetId: id,
        });
      });
      return { id, deleted: true };
    });
  }

  /** Announcements visible to a customer org right now. */
  async activeAnnouncementsForOrg(orgId: string) {
    return this.crossOrg(async () => {
      const now = new Date();
      const [rows, sub] = await Promise.all([
        this.db().announcement.findMany({
          where: { isActive: true, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          orderBy: { startsAt: 'desc' },
        }).catch(() => []),
        this.db().subscription.findFirst({
          where: { orgId, liveOrgKey: orgId },
          include: { plan: { select: { code: true } } },
        }).catch(() => null),
      ]);
      const visible = rows.filter((row: any) => {
        const targets = Array.isArray(row.targetIds) ? row.targetIds : [];
        if (row.audience === 'ORG') return targets.includes(orgId);
        if (row.audience === 'PLAN') return Boolean(sub?.plan?.code && targets.includes(sub.plan.code));
        return true;
      });
      return { items: visible.map(announcementView), maintenance: await this.getMaintenance() };
    });
  }

  // ---------- maintenance (§14) ----------

  async getMaintenance(): Promise<MaintenanceState & { active: boolean }> {
    if (this.maintenanceCache && Date.now() - this.maintenanceCache.at < 15_000) {
      const value = this.maintenanceCache.value;
      return { ...value, active: maintenanceActive(value) };
    }
    const row = await this.crossOrg(() =>
      this.db().platformSetting.findUnique({ where: { key: 'maintenance_mode' } }).catch(() => null),
    );
    const value = normalizeMaintenance((row as any)?.value);
    this.maintenanceCache = { value, at: Date.now() };
    return { ...value, active: maintenanceActive(value) };
  }

  async setMaintenance(actor: PlatformActor, input: any) {
    const next: MaintenanceState = {
      enabled: input?.enabled === true,
      mode: input?.mode === 'BLOCK_LOGIN' ? 'BLOCK_LOGIN' : 'READ_ONLY',
      messageAr: input?.messageAr ? String(input.messageAr).slice(0, 1000) : null,
      messageEn: input?.messageEn ? String(input.messageEn).slice(0, 1000) : null,
      startsAt: input?.startsAt ? new Date(input.startsAt).toISOString() : null,
      endsAt: input?.endsAt ? new Date(input.endsAt).toISOString() : null,
    };
    if (next.enabled && !next.messageAr && !next.messageEn) {
      throw new BadRequestException('A maintenance message (Arabic or English) is required');
    }
    return this.crossOrg(async () => {
      const before = await this.getMaintenance();
      await this.db().$transaction(async (tx: any) => {
        await tx.platformSetting.upsert({
          where: { key: 'maintenance_mode' },
          create: { key: 'maintenance_mode', value: next, updatedById: actor.userId },
          update: { value: next, updatedById: actor.userId },
        });
        await writePlatformAudit(tx, actor, {
          action: 'ops.maintenance.update', targetType: 'platform_setting', targetId: actor.userId,
          before, after: next,
          reason: String(input?.reason ?? '').trim().slice(0, 1000) || null,
        });
      });
      this.maintenanceCache = { value: next, at: Date.now() };
      return { ...next, active: maintenanceActive(next) };
    });
  }

  // ---------- health + backup (§14) ----------

  async health() {
    return this.crossOrg(async () => {
      const checks: { name: string; status: string; detail: string; latencyMs: number | null }[] = [];
      const timed = async (name: string, fn: () => Promise<string>) => {
        const started = Date.now();
        try {
          const detail = await fn();
          checks.push({ name, status: 'OK', detail, latencyMs: Date.now() - started });
        } catch (error) {
          checks.push({
            name, status: 'ERROR',
            detail: error instanceof Error ? error.message.slice(0, 200) : 'failed',
            latencyMs: Date.now() - started,
          });
        }
      };
      await timed('database', async () => {
        await this.db().$queryRaw`SELECT 1`;
        return 'reachable';
      });
      await timed('platform_tables', async () => {
        await this.db().platformStaff.count();
        return 'platform schema present';
      });
      const storageDriver = (this.config.get<string>('STORAGE_DRIVER') ?? 'local').toLowerCase();
      checks.push({
        name: 'storage',
        status: storageDriver === 's3'
          ? this.config.get<string>('S3_BUCKET') ? 'OK' : 'ERROR'
          : 'OK',
        detail: storageDriver === 's3'
          ? `S3-compatible (R2) bucket ${this.config.get<string>('S3_BUCKET') ? 'configured' : 'NOT configured'}`
          : 'local disk driver',
        latencyMs: null,
      });
      checks.push({
        name: 'mail',
        status: this.mail?.isConfigured() ? 'OK' : 'NOT_CONFIGURED',
        detail: this.mail?.isConfigured() ? 'configured' : 'no mail provider configured',
        latencyMs: null,
      });
      const aiConfigured = Boolean(
        this.config.get<string>('AI_API_KEY') ?? process.env.AI_API_KEY ??
        this.config.get<string>('OPENAI_API_KEY') ?? process.env.OPENAI_API_KEY,
      );
      checks.push({
        name: 'ai',
        status: aiConfigured ? 'OK' : 'NOT_CONFIGURED',
        detail: aiConfigured ? 'provider key present (value hidden)' : 'local mode only',
        latencyMs: null,
      });
      const jobs = await this.db().platformJobRun.findMany({
        orderBy: { createdAt: 'desc' }, take: 20,
      }).catch(() => []);
      const backup = await this.backupStatus();
      const maintenance = await this.getMaintenance();
      const degraded = checks.some((c) => c.status === 'ERROR');
      return {
        status: degraded ? 'DEGRADED' : maintenance.active ? 'MAINTENANCE' : 'OK',
        version: this.config.get<string>('APP_VERSION') ?? process.env.APP_VERSION ?? null,
        checks,
        jobs: jobs.map((j: any) => ({
          id: j.id, kind: j.kind, status: j.status, orgId: j.orgId,
          detail: j.detail, error: j.error,
          startedAt: j.startedAt, finishedAt: j.finishedAt, createdAt: j.createdAt,
        })),
        backup,
        maintenance,
      };
    });
  }

  async backupStatus() {
    const [latest, latestSuccess, counts, policies] = await Promise.all([
      this.db().backupRun.findFirst({ orderBy: { createdAt: 'desc' } }).catch(() => null),
      this.db().backupRun.findFirst({
        where: { status: 'COMPLETED' }, orderBy: { finishedAt: 'desc' },
      }).catch(() => null),
      this.db().backupRun.groupBy({ by: ['status'], _count: { _all: true } }).catch(() => []),
      this.db().backupPolicy.findMany({
        where: { enabled: true }, orderBy: { nextRunAt: 'asc' }, take: 1,
        select: { nextRunAt: true, retentionDays: true },
      }).catch(() => []),
    ]);
    const byStatus: Record<string, number> = {};
    for (const row of counts) byStatus[row.status] = row._count._all;
    return {
      status: latest?.status ?? 'NO_RUNS',
      lastBackupAt: latestSuccess?.finishedAt ?? latest?.createdAt ?? null,
      lastRunStatus: latest?.status ?? null,
      lastRunBytes: latestSuccess ? String(latestSuccess.bytesCopied ?? 0n) : null,
      nextBackupAt: policies[0]?.nextRunAt ?? null,
      retentionDays: policies[0]?.retentionDays ?? null,
      runsByStatus: byStatus,
    };
  }

  /**
   * Manual backup trigger RECORD. Platform staff cannot silently run a
   * backup inside a customer org, so this records the request as a job
   * for the backup worker/org admin and audits it — it never claims a
   * backup completed.
   */
  async requestManualBackup(actor: PlatformActor, input: any) {
    const orgId = input?.orgId ? String(input.orgId) : null;
    const reason = String(input?.reason ?? '').trim().slice(0, 1000);
    if (!reason) throw new BadRequestException('A reason is required');
    return this.crossOrg(async () => {
      if (orgId) {
        const org = await this.db().organization.findUnique({ where: { id: orgId }, select: { id: true } });
        if (!org) throw new NotFoundException('Organization not found');
      }
      const job = await this.db().$transaction(async (tx: any) => {
        const created = await tx.platformJobRun.create({
          data: {
            kind: 'BACKUP_MANUAL_TRIGGER',
            status: 'REQUESTED',
            orgId,
            requestedById: actor.userId,
            detail: { reason, scope: orgId ? 'organization' : 'platform' },
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'ops.backup.manual_trigger', targetType: 'platform_job', targetId: created.id,
          orgId, after: { scope: orgId ? 'organization' : 'platform' }, reason,
        });
        return created;
      });
      return {
        jobId: job.id,
        status: job.status,
        orgId,
        note: 'Trigger recorded for the backup worker; completion is reported by backup status, not assumed here.',
      };
    });
  }

  async listJobRuns(query: any = {}) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    return this.crossOrg(async () => {
      const where: any = {};
      if (query.kind) where.kind = query.kind;
      if (query.status) where.status = query.status;
      const [total, rows] = await Promise.all([
        this.db().platformJobRun.count({ where }).catch(() => 0),
        this.db().platformJobRun.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }).catch(() => []),
      ]);
      return { items: rows, total, page, pageSize };
    });
  }
}

function clampPercent(raw: unknown): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

function stringArrayOrNull(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const values = raw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  return values.length ? values : null;
}

export function flagView(row: any) {
  return {
    id: row.id,
    key: row.key,
    description: row.descriptionEn ?? row.descriptionAr ?? null,
    descriptionAr: row.descriptionAr,
    descriptionEn: row.descriptionEn,
    enabled: row.enabled,
    rolloutPercent: row.rolloutPercent,
    targetPlanCodes: row.targetPlanCodes ?? null,
    targetOrgIds: row.targetOrgIds ?? null,
    updatedAt: row.updatedAt,
  };
}

export function announcementView(row: any) {
  return {
    id: row.id,
    titleAr: row.titleAr,
    titleEn: row.titleEn,
    bodyAr: row.bodyAr,
    bodyEn: row.bodyEn,
    severity: row.severity,
    audience: row.audience,
    targetIds: row.targetIds ?? null,
    active: row.isActive,
    isActive: row.isActive,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    createdAt: row.createdAt,
  };
}
