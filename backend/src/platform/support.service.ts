import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { runWithoutTenant } from '../auth/tenant-context';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { MailService } from '../mail/mail.service';
import { writePlatformAudit, type PlatformActor } from './platform-audit';
import { clampPagination } from './platform-roles';
import { PlatformAttachmentService } from './platform-attachment.service';
import { recordUsageEvent } from './usage-recorder';
import { ATTACHMENT_MAX_COUNT, SUPPORT_CATEGORIES, SUPPORT_PRIORITIES, SUPPORT_STATUSES, canTransition, isValidRating, slaDue, slaState, validateAttachment, type SupportPriority } from './support-logic';

/**
 * Technical support foundation (plan §13). Customer routes are scoped to
 * the caller's organization + own tickets; platform routes sit behind
 * PlatformGuard. Support staff get no customer file/billing access —
 * only ticket data. Internal notes never leave the platform side.
 * Prisma delegates for the new models are accessed dynamically until the
 * client is regenerated on a network that can fetch the engine.
 */
@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService, @Optional() private readonly mail?: MailService, @Optional() private readonly attachments?: PlatformAttachmentService) {}
  private db(): any { return this.prisma as any; }
  private crossOrg<T>(fn: () => Promise<T>): Promise<T> { return runWithoutTenant(fn); }

  private summary(t: any) {
    const { messages, attachments, ...rest } = t;
    return { ...rest, sla: slaState(t), attachments: (attachments ?? []).map(({ contentBase64, storageKey, ...a }: any) => a) };
  }
  private detail(t: any, includeInternal: boolean) {
    return { ...this.summary(t), messages: (t.messages ?? []).filter((m: any) => includeInternal || !m.internal) };
  }
  private async notify(orgId: string, userId: string, title: string, body: string) {
    await this.db().notification.create({ data: { orgId, userId, type: 'SYSTEM', title, body, priority: 'NORMAL' } }).catch(() => undefined);
  }
  private async email(to: string, subject: string, text: string) {
    if (!this.mail) return false;
    try { const html = `<p>${text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\n/g,'<br>')}</p>`;
      const r = await this.mail.send({ to, subject, text, html }); return r.delivered; } catch { return false; }
  }
  private parseAttachments(input: unknown) {
    if (input === undefined || input === null) return [];
    if (!Array.isArray(input) || input.length > ATTACHMENT_MAX_COUNT) throw new BadRequestException(`At most ${ATTACHMENT_MAX_COUNT} attachments`);
    return input.map((a) => {
      const v = validateAttachment(a ?? {});
      if (!v.ok) throw new BadRequestException(v.error);
      return { fileName: v.fileName, mimeType: v.mimeType, sizeBytes: v.bytes.length, sha256: createHash('sha256').update(v.bytes).digest('hex'), bytes: v.bytes };
    });
  }

  /** Store attachment bytes in private object storage (R2/local). */
  private async storeAttachments(orgId: string, uploaderId: string, parsed: any[]) {
    const stored = [];
    for (const a of parsed) {
      if (this.attachments) {
        const result = await this.attachments.store({ orgId, kind: 'support', uploaderId, fileName: a.fileName, mimeType: a.mimeType, bytes: a.bytes, sha256: a.sha256 });
        stored.push({ id: result.id, fileName: a.fileName, mimeType: a.mimeType, sizeBytes: a.sizeBytes, sha256: a.sha256, contentBase64: result.contentBase64, storageKey: result.storageKey, scanStatus: result.scanStatus, scanDetail: result.scanDetail });
      } else {
        stored.push({ fileName: a.fileName, mimeType: a.mimeType, sizeBytes: a.sizeBytes, sha256: a.sha256, contentBase64: a.bytes.toString('base64'), storageKey: null, scanStatus: 'NOT_SCANNED', scanDetail: 'No malware scan engine configured' });
      }
    }
    return stored;
  }

  // ---------- customer side ----------
  async createTicket(user: AccessTokenPayload, input: any) {
    if (!user?.sub || !user.org_id || user.integrationKey) throw new ForbiddenException('Customer account required');
    const subject = String(input?.subject ?? '').trim().slice(0, 200);
    const body = String(input?.body ?? '').trim().slice(0, 10000);
    if (!subject || !body) throw new BadRequestException('Subject and description are required');
    const category = SUPPORT_CATEGORIES.includes(input?.category) ? input.category : 'TECHNICAL';
    const priority: SupportPriority = SUPPORT_PRIORITIES.includes(input?.priority) ? input.priority : 'NORMAL';
    const attachments = this.parseAttachments(input?.attachments);
    return this.crossOrg(async () => {
      const member = await this.db().organizationMembership.findFirst({ where: { userId: user.sub, organizationId: user.org_id, status: 'ACTIVE' }, select: { id: true } });
      if (!member) throw new ForbiddenException('Active organization membership required');
      const storedAttachments = await this.storeAttachments(user.org_id, user.sub, attachments);
      const ticket = await this.db().$transaction(async (tx: any) => {
        const t = await tx.supportTicket.create({ data: { orgId: user.org_id, requesterId: user.sub, subject, category, priority, ...slaDue(priority) } });
        const msg = await tx.supportTicketMessage.create({ data: { ticketId: t.id, authorId: user.sub, authorType: 'CUSTOMER', body } });
        for (const a of storedAttachments) await tx.supportTicketAttachment.create({ data: { ticketId: t.id, messageId: msg.id, uploaderId: user.sub, ...a } });
        return tx.supportTicket.findUnique({ where: { id: t.id }, include: { messages: { orderBy: { createdAt: 'asc' } }, attachments: true, organization: { select: { id: true, name: true } }, requester: { select: { id: true, email: true, name: true } }, assignee: { select: { id: true, user: { select: { id: true, email: true, name: true } } } } } });
      });
      recordUsageEvent(this.prisma, { orgId: user.org_id, metricKey: 'support_tickets', quantity: 1, sourceType: 'SUPPORT', sourceId: ticket.id, actorUserId: user.sub, idempotencyKey: `support-ticket:${ticket.id}` });
      const staff = await this.db().platformStaff.findMany({ where: { status: 'ACTIVE', role: { in: ['SUPPORT','PLATFORM_ADMIN','PLATFORM_OWNER'] } }, select: { userId: true } });
      await Promise.all(staff.map((s: any) => this.notify(user.org_id, s.userId, `Support ticket #${ticket.number}`, subject)));
      return this.detail(ticket, false);
    });
  }
  async listCustomerTickets(user: AccessTokenPayload, query: any) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    const where: any = { orgId: user.org_id, requesterId: user.sub };
    if (SUPPORT_STATUSES.includes(query.status)) where.status = query.status;
    if (query.search?.trim()) where.subject = { contains: query.search.trim() };
    return this.crossOrg(async () => {
      const [total, rows] = await Promise.all([this.db().supportTicket.count({ where }), this.db().supportTicket.findMany({ where, orderBy: { updatedAt: 'desc' }, skip, take, include: { attachments: true } })]);
      return { items: rows.map((t: any) => this.summary(t)), total, page, pageSize };
    });
  }
  private async customerTicket(user: AccessTokenPayload, id: string) {
    const t = await this.db().supportTicket.findFirst({ where: { id, orgId: user.org_id, requesterId: user.sub }, include: { messages: { orderBy: { createdAt: 'asc' } }, attachments: true, organization: { select: { id: true, name: true } }, requester: { select: { id: true, email: true, name: true } }, assignee: { select: { id: true, user: { select: { id: true, email: true, name: true } } } } } });
    if (!t) throw new NotFoundException('Ticket not found');
    return t;
  }
  async getCustomerTicket(user: AccessTokenPayload, id: string) { return this.crossOrg(async () => this.detail(await this.customerTicket(user, id), false)); }
  async customerReply(user: AccessTokenPayload, id: string, input: any) {
    const body = String(input?.body ?? '').trim().slice(0, 10000);
    if (!body) throw new BadRequestException('Reply body is required');
    const attachments = this.parseAttachments(input?.attachments);
    return this.crossOrg(async () => {
      const t = await this.customerTicket(user, id);
      if (t.status === 'CLOSED') throw new ConflictException('Ticket is closed; reopen it first');
      const storedAttachments = await this.storeAttachments(t.orgId, user.sub, attachments);
      await this.db().$transaction(async (tx: any) => {
        const msg = await tx.supportTicketMessage.create({ data: { ticketId: id, authorId: user.sub, authorType: 'CUSTOMER', body } });
        for (const a of storedAttachments) await tx.supportTicketAttachment.create({ data: { ticketId: id, messageId: msg.id, uploaderId: user.sub, ...a } });
        await tx.supportTicket.update({ where: { id }, data: { status: t.status === 'WAITING_CUSTOMER' || t.status === 'RESOLVED' ? 'IN_PROGRESS' : t.status, resolvedAt: null } });
      });
      if (t.assignee) await this.notify(t.orgId, t.assignee.user.id, `Support ticket #${t.number} reply`, t.subject);
      return this.detail(await this.customerTicket(user, id), false);
    });
  }
  async customerCloseReopen(user: AccessTokenPayload, id: string, action: 'close' | 'reopen') {
    return this.crossOrg(async () => {
      const t = await this.customerTicket(user, id);
      const to = action === 'close' ? 'CLOSED' : 'IN_PROGRESS';
      if (!canTransition(t.status, to)) throw new ConflictException(`Cannot ${action} a ${t.status} ticket`);
      await this.db().supportTicket.update({ where: { id }, data: { status: to, closedAt: action === 'close' ? new Date() : null, resolvedAt: action === 'reopen' ? null : t.resolvedAt } });
      return this.detail(await this.customerTicket(user, id), false);
    });
  }
  async customerRating(user: AccessTokenPayload, id: string, input: any) {
    if (!isValidRating(input?.rating)) throw new BadRequestException('Rating must be 1-5');
    return this.crossOrg(async () => {
      const t = await this.customerTicket(user, id);
      if (t.status !== 'RESOLVED' && t.status !== 'CLOSED') throw new ConflictException('Rate after the ticket is resolved or closed');
      await this.db().supportTicket.update({ where: { id }, data: { satisfactionRating: input.rating, satisfactionComment: String(input.comment ?? '').trim().slice(0, 2000) || null } });
      return this.detail(await this.customerTicket(user, id), false);
    });
  }
  async downloadAttachment(user: AccessTokenPayload | null, ticketId: string, attachmentId: string, staff: boolean) {
    return this.crossOrg(async () => {
      const a = await this.db().supportTicketAttachment.findFirst({ where: { id: attachmentId, ticketId }, include: { ticket: { select: { orgId: true, requesterId: true } } } });
      if (!a) throw new NotFoundException('Attachment not found');
      if (!staff && (!user || a.ticket.orgId !== user.org_id || a.ticket.requesterId !== user.sub)) throw new NotFoundException('Attachment not found');
      const bytes = this.attachments
        ? await this.attachments.read({ orgId: a.ticket.orgId, storageKey: a.storageKey, contentBase64: a.contentBase64 })
        : Buffer.from(a.contentBase64 ?? '', 'base64');
      return { fileName: a.fileName, mimeType: a.mimeType, bytes, scanStatus: a.scanStatus ?? 'NOT_SCANNED' };
    });
  }

  /** Short-lived signed URL after the same ownership check as download. */
  async signedAttachmentUrl(user: AccessTokenPayload | null, ticketId: string, attachmentId: string, staff: boolean) {
    return this.crossOrg(async () => {
      const a = await this.db().supportTicketAttachment.findFirst({ where: { id: attachmentId, ticketId }, include: { ticket: { select: { orgId: true, requesterId: true } } } });
      if (!a) throw new NotFoundException('Attachment not found');
      if (!staff && (!user || a.ticket.orgId !== user.org_id || a.ticket.requesterId !== user.sub)) throw new NotFoundException('Attachment not found');
      if (!this.attachments || !a.storageKey) return { url: null, expiresInSeconds: null, scanStatus: a.scanStatus ?? 'NOT_SCANNED' };
      const signed = await this.attachments.signedDownloadUrl({ orgId: a.ticket.orgId, attachmentId: a.id, storageKey: a.storageKey, fileName: a.fileName, mimeType: a.mimeType });
      return { url: signed?.url ?? null, expiresInSeconds: signed?.expiresInSeconds ?? null, scanStatus: a.scanStatus ?? 'NOT_SCANNED' };
    });
  }

  // ---------- platform side ----------
  async listPlatformTickets(actor: PlatformActor, query: any) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    const where: any = {};
    if (actor.role === 'BILLING') where.escalation = 'BILLING';
    if (SUPPORT_STATUSES.includes(query.status)) where.status = query.status;
    if (SUPPORT_PRIORITIES.includes(query.priority)) where.priority = query.priority;
    if (SUPPORT_CATEGORIES.includes(query.category)) where.category = query.category;
    if (query.assigneeStaffId?.trim()) where.assigneeStaffId = query.assigneeStaffId.trim();
    if (query.orgId?.trim()) where.orgId = query.orgId.trim();
    if (['NONE','PLATFORM_ADMIN','BILLING'].includes(query.escalation)) where.escalation = query.escalation;
    if (query.search?.trim()) where.OR = [{ subject: { contains: query.search.trim() } }, { requester: { email: { contains: query.search.trim() } } }, { organization: { name: { contains: query.search.trim() } } }];
    return this.crossOrg(async () => {
      const include = { attachments: true, organization: { select: { id: true, name: true } }, requester: { select: { id: true, email: true, name: true } }, assignee: { select: { id: true, user: { select: { id: true, email: true, name: true } } } } };
      const [total, rows, open, unassigned, breached] = await Promise.all([
        this.db().supportTicket.count({ where }),
        this.db().supportTicket.findMany({ where, orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }], skip, take, include }),
        this.db().supportTicket.count({ where: { status: { in: ['NEW','IN_PROGRESS','WAITING_CUSTOMER'] } } }),
        this.db().supportTicket.count({ where: { status: { in: ['NEW','IN_PROGRESS','WAITING_CUSTOMER'] }, assigneeStaffId: null } }),
        this.db().supportTicket.count({ where: { status: { in: ['NEW','IN_PROGRESS','WAITING_CUSTOMER'] }, resolutionDueAt: { lt: new Date() } } }),
      ]);
      return { items: rows.map((t: any) => this.summary(t)), total, page, pageSize, stats: { open, unassigned, resolutionBreached: breached } };
    });
  }
  private async platformTicket(actor: PlatformActor, id: string) {
    const t = await this.db().supportTicket.findUnique({ where: { id }, include: { messages: { orderBy: { createdAt: 'asc' } }, attachments: true, organization: { select: { id: true, name: true } }, requester: { select: { id: true, email: true, name: true } }, assignee: { select: { id: true, user: { select: { id: true, email: true, name: true } } } } } });
    if (!t || (actor.role === 'BILLING' && t.escalation !== 'BILLING')) throw new NotFoundException('Ticket not found');
    return t;
  }
  async getPlatformTicket(actor: PlatformActor, id: string) { return this.crossOrg(async () => this.detail(await this.platformTicket(actor, id), true)); }
  async updatePlatformTicket(actor: PlatformActor, id: string, input: any) {
    return this.crossOrg(async () => {
      const t = await this.platformTicket(actor, id);
      const data: any = {};
      if (input.status !== undefined) {
        if (!SUPPORT_STATUSES.includes(input.status) || (input.status !== t.status && !canTransition(t.status, input.status))) throw new BadRequestException('Invalid status transition');
        data.status = input.status;
        data.resolvedAt = input.status === 'RESOLVED' ? new Date() : input.status === 'IN_PROGRESS' ? null : t.resolvedAt;
        data.closedAt = input.status === 'CLOSED' ? new Date() : input.status === 'IN_PROGRESS' ? null : t.closedAt;
      }
      if (input.priority !== undefined) {
        if (!SUPPORT_PRIORITIES.includes(input.priority)) throw new BadRequestException('Invalid priority');
        data.priority = input.priority;
        Object.assign(data, slaDue(input.priority, t.createdAt));
      }
      if (input.assigneeStaffId !== undefined) {
        if (input.assigneeStaffId) {
          const staff = await this.db().platformStaff.findFirst({ where: { id: input.assigneeStaffId, status: 'ACTIVE', role: { in: ['SUPPORT','PLATFORM_ADMIN','PLATFORM_OWNER','BILLING'] } }, select: { id: true, userId: true } });
          if (!staff) throw new BadRequestException('Assignee must be active support-capable staff');
          data.assigneeStaffId = staff.id;
          if (t.status === 'NEW' && !data.status) data.status = 'IN_PROGRESS';
        } else data.assigneeStaffId = null;
      }
      if (input.escalation !== undefined) {
        if (!['NONE','PLATFORM_ADMIN','BILLING'].includes(input.escalation)) throw new BadRequestException('Invalid escalation');
        data.escalation = input.escalation;
        data.escalationReason = String(input.escalationReason ?? '').trim().slice(0, 2000) || null;
        if (input.escalation !== 'NONE' && !data.escalationReason) throw new BadRequestException('Escalation reason is required');
      }
      if (!Object.keys(data).length) throw new BadRequestException('Nothing to change');
      await this.db().$transaction(async (tx: any) => {
        await tx.supportTicket.update({ where: { id }, data });
        await writePlatformAudit(tx, actor, { action: 'support_ticket.update', targetType: 'support_ticket', targetId: id, orgId: t.orgId, before: { status: t.status, priority: t.priority, assigneeStaffId: t.assigneeStaffId, escalation: t.escalation }, after: data, reason: data.escalationReason ?? null });
      });
      await this.notify(t.orgId, t.requesterId, `Support ticket #${t.number} updated`, t.subject);
      return this.detail(await this.platformTicket(actor, id), true);
    });
  }
  async platformReply(actor: PlatformActor, id: string, input: any, internal: boolean) {
    const body = String(input?.body ?? '').trim().slice(0, 10000);
    if (!body) throw new BadRequestException('Reply body is required');
    const attachments = internal ? [] : this.parseAttachments(input?.attachments);
    return this.crossOrg(async () => {
      const t = await this.platformTicket(actor, id);
      const storedAttachments = await this.storeAttachments(t.orgId, actor.userId, attachments);
      await this.db().$transaction(async (tx: any) => {
        const msg = await tx.supportTicketMessage.create({ data: { ticketId: id, authorId: actor.userId, authorType: 'STAFF', internal, body } });
        for (const a of storedAttachments) await tx.supportTicketAttachment.create({ data: { ticketId: id, messageId: msg.id, uploaderId: actor.userId, ...a } });
        const data: any = {};
        if (!internal && !t.firstRespondedAt) data.firstRespondedAt = new Date();
        if (!internal && (t.status === 'NEW' || t.status === 'IN_PROGRESS')) data.status = 'WAITING_CUSTOMER';
        if (Object.keys(data).length) await tx.supportTicket.update({ where: { id }, data });
        await writePlatformAudit(tx, actor, { action: internal ? 'support_ticket.internal_note' : 'support_ticket.reply', targetType: 'support_ticket', targetId: id, orgId: t.orgId, after: { internal } });
      });
      if (!internal) {
        await this.notify(t.orgId, t.requesterId, `Support ticket #${t.number} reply`, t.subject);
        await this.email(t.requester.email, `Re: Support ticket #${t.number} — ${t.subject}`, body);
      }
      return this.detail(await this.platformTicket(actor, id), true);
    });
  }
  async listCanned() { return this.crossOrg(async () => ({ items: await this.db().supportCannedResponse.findMany({ where: { active: true }, orderBy: { updatedAt: 'desc' } }) })); }
  async createCanned(actor: PlatformActor, input: any) {
    const data = { titleAr: String(input?.titleAr ?? '').trim(), titleEn: String(input?.titleEn ?? '').trim(), bodyAr: String(input?.bodyAr ?? '').trim(), bodyEn: String(input?.bodyEn ?? '').trim() };
    if (Object.values(data).some((v) => !v)) throw new BadRequestException('Canned response title/body in Arabic and English are required');
    return this.crossOrg(() => this.db().$transaction(async (tx: any) => {
      const row = await tx.supportCannedResponse.create({ data: { ...data, authorId: actor.userId } });
      await writePlatformAudit(tx, actor, { action: 'support_canned.create', targetType: 'support_canned_response', targetId: row.id, after: { titleEn: row.titleEn } });
      return row;
    }));
  }
  async updateCanned(actor: PlatformActor, id: string, input: any) {
    return this.crossOrg(async () => {
      const row = await this.db().supportCannedResponse.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('Canned response not found');
      const data: any = {};
      for (const k of ['titleAr','titleEn','bodyAr','bodyEn']) if (typeof input?.[k] === 'string' && input[k].trim()) data[k] = input[k].trim();
      if (typeof input?.active === 'boolean') data.active = input.active;
      if (!Object.keys(data).length) throw new BadRequestException('Nothing to change');
      return this.db().$transaction(async (tx: any) => {
        const updated = await tx.supportCannedResponse.update({ where: { id }, data });
        await writePlatformAudit(tx, actor, { action: 'support_canned.update', targetType: 'support_canned_response', targetId: id, after: data });
        return updated;
      });
    });
  }

  // ---------- support accounts ----------
  async listSupportAccounts() {
    return this.crossOrg(async () => ({ items: await this.db().platformStaff.findMany({ where: { role: 'SUPPORT' }, orderBy: { grantedAt: 'asc' }, select: { id: true, role: true, status: true, grantedAt: true, lastActiveAt: true, user: { select: { id: true, email: true, name: true, status: true } }, _count: { select: { assignedSupportTickets: true } } } }) }));
  }
  async createSupportAccount(actor: PlatformActor, input: any) {
    const email = String(input?.email ?? '').trim().toLowerCase();
    const name = String(input?.name ?? '').trim().slice(0, 120) || null;
    const reason = String(input?.reason ?? '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BadRequestException('Valid email is required');
    if (!reason) throw new BadRequestException('Reason is required');
    return this.crossOrg(async () => {
      let user = await this.db().user.findUnique({ where: { email }, select: { id: true, email: true, name: true, status: true } });
      const existing = user ? await this.db().platformStaff.findUnique({ where: { userId: user.id } }) : null;
      if (existing && existing.role !== 'SUPPORT') throw new ConflictException('User already holds another platform role');
      if (existing?.status === 'ACTIVE') throw new ConflictException('Support account already active');
      let inviteToken: string | null = null;
      const staff = await this.db().$transaction(async (tx: any) => {
        if (!user) {
          user = await tx.user.create({ data: { email, name, status: 'INVITED' }, select: { id: true, email: true, name: true, status: true } });
          // A session needs an organization context; give support staff
          // their own empty workspace, never a customer membership.
          const org = await tx.organization.create({ data: { name: `Support — ${name || email}`, ownerId: user.id } });
          await tx.organizationMembership.create({ data: { userId: user.id, organizationId: org.id, role: 'SUPER_ADMIN', status: 'ACTIVE', isPrimary: true, invitedById: actor.userId } });
          await tx.user.update({ where: { id: user.id }, data: { currentOrganizationId: org.id } });
        }
        else if (name && !user.name) await tx.user.update({ where: { id: user.id }, data: { name } });
        const row = existing
          ? await tx.platformStaff.update({ where: { id: existing.id }, data: { status: 'ACTIVE', grantedById: actor.userId }, select: { id: true, role: true, status: true, grantedAt: true, user: { select: { id: true, email: true, name: true, status: true } } } })
          : await tx.platformStaff.create({ data: { userId: user.id, role: 'SUPPORT', status: 'ACTIVE', grantedById: actor.userId }, select: { id: true, role: true, status: true, grantedAt: true, user: { select: { id: true, email: true, name: true, status: true } } } });
        if (user.status === 'INVITED') {
          inviteToken = randomBytes(32).toString('hex');
          await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(inviteToken).digest('hex'), expiresAt: new Date(Date.now() + 7 * 24 * 3600_000) } });
        }
        await writePlatformAudit(tx, actor, { action: existing ? 'support_account.reactivate' : 'support_account.create', targetType: 'platform_staff', targetId: row.id, after: { email, role: 'SUPPORT', invited: Boolean(inviteToken) }, reason });
        return row;
      });
      let inviteDelivered = false;
      if (inviteToken) {
        const base = (this.config.get<string>('FRONTEND_URL') ?? this.config.get<string>('APP_URL') ?? '').replace(/\/$/, '');
        const link = base ? `${base}/auth/reset-password?token=${inviteToken}` : '';
        inviteDelivered = link ? await this.email(email, 'IMKAN WorkDrive support account invitation', `You were invited to the IMKAN WorkDrive support team. Set your password within 7 days:\n${link}`) : false;
      }
      return { ...staff, invited: Boolean(inviteToken), inviteDelivered };
    });
  }
  async updateSupportAccount(actor: PlatformActor, staffId: string, input: any) {
    const reason = String(input?.reason ?? '').trim();
    if (!reason) throw new BadRequestException('Reason is required');
    if (!['ACTIVE','DISABLED'].includes(input?.status)) throw new BadRequestException('Status must be ACTIVE or DISABLED');
    return this.crossOrg(async () => {
      const target = await this.db().platformStaff.findUnique({ where: { id: staffId }, select: { id: true, userId: true, role: true, status: true } });
      if (!target || target.role !== 'SUPPORT') throw new NotFoundException('Support account not found');
      if (target.userId === actor.userId) throw new ConflictException('You cannot disable your own account');
      return this.db().$transaction(async (tx: any) => {
        const updated = await tx.platformStaff.update({ where: { id: staffId }, data: { status: input.status }, select: { id: true, role: true, status: true, grantedAt: true, lastActiveAt: true, user: { select: { id: true, email: true, name: true, status: true } } } });
        await writePlatformAudit(tx, actor, { action: 'support_account.update', targetType: 'platform_staff', targetId: staffId, before: { status: target.status }, after: { status: input.status }, reason });
        return updated;
      });
    });
  }
}
