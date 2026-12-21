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
import { PrismaService } from '../prisma/prisma.service';
import { runWithoutTenant } from '../auth/tenant-context';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { MailService } from '../mail/mail.service';
import { writePlatformAudit, type PlatformActor } from './platform-audit';
import { clampPagination } from './platform-roles';
import { BillingService, invoiceView } from './billing.service';
import { resolvePaymentProvider } from './payment-provider';
import {
  RENEWAL_REMINDER_DAYS,
  dunningSchedule,
  invoiceTotals,
  refundableMinor,
} from './platform-ops-logic';
import { addMonths } from './billing-logic';

/**
 * Payments completion (plan §6.5, §8, §9): switchable gateway (disabled
 * until the owner configures a provider), signed idempotent webhooks,
 * refunds/disputes records, dunning + renewal-invoice job logic, and
 * invoices with lines, credit notes, receipts and tax rates.
 * Bank/tax/annual/provider values are owner inputs — none invented here.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly billing?: BillingService,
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
      PAYMENT_PROVIDER: this.config.get<string>('PAYMENT_PROVIDER') ?? process.env.PAYMENT_PROVIDER,
      PAYMENT_WEBHOOK_SECRET:
        this.config.get<string>('PAYMENT_WEBHOOK_SECRET') ?? process.env.PAYMENT_WEBHOOK_SECRET,
      PAYMENT_PROVIDER_API_KEY:
        this.config.get<string>('PAYMENT_PROVIDER_API_KEY') ?? process.env.PAYMENT_PROVIDER_API_KEY,
    };
  }

  gatewayStatus() {
    return resolvePaymentProvider(this.env()).status;
  }

  async gatewayOverview() {
    const status = this.gatewayStatus();
    return this.crossOrg(async () => {
      const [refunds, disputes] = await Promise.all([
        this.db().paymentRefund.findMany({
          orderBy: { createdAt: 'desc' }, take: 50,
          include: { organization: { select: { id: true, name: true } } },
        }).catch(() => []),
        this.db().paymentDispute.findMany({
          orderBy: { createdAt: 'desc' }, take: 50,
          include: { organization: { select: { id: true, name: true } } },
        }).catch(() => []),
      ]);
      return {
        ...status,
        refunds: refunds.map((r: any) => moneyRow(r, { reference: r.providerRef ?? r.paymentId })),
        disputes: disputes.map((d: any) => moneyRow(d, { reference: d.providerRef, dueAt: d.evidenceDueAt })),
      };
    });
  }

  /** Checkout stays disabled until a real provider is configured. */
  async createCheckout(user: AccessTokenPayload, input: any) {
    if (!user?.sub || !user.org_id || user.integrationKey) {
      throw new ForbiddenException('Customer account required');
    }
    const { provider } = resolvePaymentProvider(this.env());
    // Throws PAYMENT_PROVIDER_NOT_CONFIGURED while disabled.
    return provider.createCheckoutSession({
      orgId: user.org_id,
      subscriptionId: input?.subscriptionId ?? null,
      invoiceId: input?.invoiceId ?? null,
      amountMinor: Math.max(0, Math.floor(Number(input?.amountMinor) || 0)),
      currency: String(input?.currency ?? 'USD').toUpperCase(),
      description: String(input?.description ?? 'IMKAN WorkDrive subscription').slice(0, 200),
    });
  }

  // ---------- webhooks (signed + idempotent) ----------

  async handleWebhook(providerCode: string, rawBody: Buffer, headers: Record<string, unknown>, payload: any) {
    const { provider, status } = resolvePaymentProvider(this.env());
    if (!status.provider || providerCode.toLowerCase() !== status.provider) {
      throw new NotFoundException('Unknown payment provider');
    }
    const signatureValid = provider.verifyWebhookSignature(rawBody, headers);
    const event = provider.parseWebhookEvent(payload);
    if (!event.eventId) throw new BadRequestException('Webhook event id is required');
    return this.crossOrg(async () => {
      const existing = await this.db().billingWebhookEvent.findUnique({
        where: { provider_eventId: { provider: status.provider, eventId: event.eventId } },
      }).catch(() => null);
      if (existing && (existing.processedAt || !signatureValid || existing.signatureValid)) {
        return { received: true, duplicate: true, processed: Boolean(existing.processedAt) };
      }
      // A previous attempt with a bad signature must not block the
      // provider's correctly-signed retry of the same event.
      const row = existing
        ? await this.db().billingWebhookEvent.update({
            where: { id: existing.id },
            data: { signatureValid: true, payload: payload ?? {}, processingError: null },
          })
        : await this.db().billingWebhookEvent.create({
            data: {
              provider: status.provider,
              eventId: event.eventId,
              type: String(payload?.type ?? event.type),
              payload: payload ?? {},
              signatureValid,
            },
          });
      if (!signatureValid) {
        await this.db().billingWebhookEvent.update({
          where: { id: row.id },
          data: { processingError: 'Invalid webhook signature' },
        }).catch(() => undefined);
        throw new UnauthorizedException('Invalid webhook signature');
      }
      try {
        await this.applyPaymentEvent(status.provider!, event);
        await this.db().billingWebhookEvent.update({
          where: { id: row.id },
          data: { processedAt: new Date() },
        });
        return { received: true, duplicate: false, processed: true, type: event.type };
      } catch (error) {
        await this.db().billingWebhookEvent.update({
          where: { id: row.id },
          data: { processingError: error instanceof Error ? error.message.slice(0, 500) : 'processing failed' },
        }).catch(() => undefined);
        throw error;
      }
    });
  }

  private async applyPaymentEvent(providerCode: string, event: ReturnType<typeof import('./platform-ops-logic').normalizePaymentEvent>) {
    const db = this.db();
    if (event.type === 'payment.succeeded' || event.type === 'payment.failed') {
      if (!event.orgId) throw new BadRequestException('Payment event has no orgId metadata');
      const succeeded = event.type === 'payment.succeeded';
      const payment = await db.paymentRecord.upsert({
        where: { provider_providerRef: { provider: providerCode, providerRef: event.providerRef ?? event.eventId } },
        create: {
          orgId: event.orgId,
          invoiceId: event.invoiceId,
          subscriptionId: event.subscriptionId,
          method: 'GATEWAY',
          provider: providerCode,
          providerRef: event.providerRef ?? event.eventId,
          amountMinor: event.amountMinor ?? 0,
          currency: event.currency ?? 'USD',
          feeMinor: event.feeMinor,
          status: succeeded ? 'SUCCEEDED' : 'FAILED',
          failureCode: event.failureCode,
          failureMessage: event.failureMessage,
          receivedAt: new Date(),
        },
        update: {
          status: succeeded ? 'SUCCEEDED' : 'FAILED',
          feeMinor: event.feeMinor ?? undefined,
          failureCode: event.failureCode,
          failureMessage: event.failureMessage,
        },
      });
      if (succeeded) {
        if (event.invoiceId) await this.markInvoicePaid(event.invoiceId, payment.amountMinor);
        await this.issueReceipt(payment).catch(() => undefined);
        if (event.subscriptionId) await this.reactivateSubscription(event.subscriptionId);
      } else if (event.subscriptionId) {
        await this.scheduleDunning(event.subscriptionId, event.invoiceId);
      }
      return;
    }
    if (event.type === 'refund.succeeded' || event.type === 'refund.failed') {
      const refund = event.providerRef
        ? await db.paymentRefund.findFirst({ where: { provider: providerCode, providerRef: event.providerRef } })
        : null;
      if (refund) {
        await db.paymentRefund.update({
          where: { id: refund.id },
          data: { status: event.type === 'refund.succeeded' ? 'SUCCEEDED' : 'FAILED' },
        });
        if (event.type === 'refund.succeeded') await this.refreshPaymentRefundState(refund.paymentId);
      }
      return;
    }
    if (event.type === 'dispute.opened' || event.type === 'dispute.closed') {
      if (!event.orgId || !event.providerRef) return;
      const payment = event.paymentProviderRef
        ? await db.paymentRecord.findFirst({ where: { provider: providerCode, providerRef: event.paymentProviderRef } })
        : null;
      const closed = event.type === 'dispute.closed';
      await db.paymentDispute.upsert({
        where: { provider_providerRef: { provider: providerCode, providerRef: event.providerRef } },
        create: {
          orgId: event.orgId,
          paymentId: payment?.id ?? null,
          provider: providerCode,
          providerRef: event.providerRef,
          amountMinor: event.amountMinor ?? 0,
          currency: event.currency ?? 'USD',
          status: closed ? 'CLOSED' : 'OPEN',
          evidenceDueAt: event.evidenceDueAt ? new Date(event.evidenceDueAt) : null,
          resolvedAt: closed ? new Date() : null,
          details: { disputeStatus: event.disputeStatus },
        },
        update: {
          status: closed ? 'CLOSED' : 'OPEN',
          resolvedAt: closed ? new Date() : null,
          evidenceDueAt: event.evidenceDueAt ? new Date(event.evidenceDueAt) : undefined,
        },
      });
      await this.notifyStaff(
        event.orgId,
        closed ? 'Payment dispute closed' : 'Payment dispute opened',
        `Dispute ${event.providerRef} (${event.amountMinor ?? 0} ${event.currency ?? 'USD'})`,
      );
      return;
    }
    if (event.type === 'subscription.cancelled' && event.subscriptionId) {
      const sub = await db.subscription.findUnique({ where: { id: event.subscriptionId } }).catch(() => null);
      if (sub && sub.status !== 'CANCELLED') {
        await db.$transaction(async (tx: any) => {
          await tx.subscription.update({
            where: { id: sub.id },
            data: { status: 'CANCELLED', cancelledAt: new Date(), liveOrgKey: null },
          });
          await tx.subscriptionEvent.create({
            data: {
              subscriptionId: sub.id, fromStatus: sub.status, toStatus: 'CANCELLED',
              reason: 'Gateway subscription cancelled (webhook)', actorType: 'SYSTEM',
            },
          });
        });
      }
    }
    // unknown types are stored and marked processed — never guessed at.
  }

  private async markInvoicePaid(invoiceId: string, amountMinor: number) {
    const invoice = await this.db().invoice.findUnique({ where: { id: invoiceId } }).catch(() => null);
    if (!invoice || invoice.status === 'PAID' || invoice.status === 'VOID') return;
    const paid = Math.min(invoice.totalMinor, invoice.amountPaidMinor + amountMinor);
    const totals = invoiceTotals({
      subtotalMinor: invoice.subtotalMinor,
      discountMinor: invoice.discountMinor ?? 0,
      taxMinor: invoice.taxMinor,
      amountPaidMinor: paid,
    });
    await this.db().invoice.update({
      where: { id: invoiceId },
      data: {
        amountPaidMinor: paid,
        amountDueMinor: totals.amountDueMinor,
        status: totals.amountDueMinor === 0 ? 'PAID' : 'OPEN',
        paidAt: totals.amountDueMinor === 0 ? new Date() : null,
      },
    });
  }

  private async reactivateSubscription(subscriptionId: string) {
    const sub = await this.db().subscription.findUnique({ where: { id: subscriptionId } }).catch(() => null);
    if (!sub || !['PAST_DUE', 'GRACE', 'READ_ONLY'].includes(sub.status)) return;
    await this.db().$transaction(async (tx: any) => {
      await tx.subscription.update({
        where: { id: sub.id },
        data: {
          status: 'ACTIVE',
          currentPeriodStart: new Date(),
          currentPeriodEnd: addMonths(new Date(), sub.interval === 'YEAR' ? 12 : 1),
          graceEndsAt: null, readOnlyAt: null, retentionEndsAt: null,
        },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: sub.id, fromStatus: sub.status, toStatus: 'ACTIVE',
          reason: 'Payment succeeded during grace/read-only — reactivated', actorType: 'SYSTEM',
        },
      });
    });
    await this.billing?.syncQuota(sub.orgId).catch(() => undefined);
  }

  // ---------- refunds / disputes ----------

  async createRefund(actor: PlatformActor, input: any) {
    const paymentId = String(input?.paymentId ?? '');
    const amountMinor = Math.floor(Number(input?.amountMinor ?? input?.amountCents));
    const reason = String(input?.reason ?? '').trim().slice(0, 2000);
    if (!paymentId || !Number.isFinite(amountMinor) || amountMinor <= 0 || !reason) {
      throw new BadRequestException('paymentId, a positive amount and a reason are required');
    }
    return this.crossOrg(async () => {
      const payment = await this.db().paymentRecord.findUnique({ where: { id: paymentId } });
      if (!payment) throw new NotFoundException('Payment not found');
      if (payment.status === 'FAILED' || payment.status === 'PENDING') {
        throw new ConflictException('Only succeeded payments can be refunded');
      }
      const prior = await this.db().paymentRefund.aggregate({
        where: { paymentId, status: { in: ['PENDING', 'SUCCEEDED'] } },
        _sum: { amountMinor: true },
      }).catch(() => null);
      const refundable = refundableMinor(payment.amountMinor, prior?._sum?.amountMinor ?? 0);
      if (amountMinor > refundable) {
        throw new ConflictException(`Refund exceeds refundable amount (${refundable})`);
      }
      const isGateway = payment.method === 'GATEWAY' && payment.providerRef;
      const refund = await this.db().$transaction(async (tx: any) => {
        const created = await tx.paymentRefund.create({
          data: {
            orgId: payment.orgId,
            paymentId,
            invoiceId: payment.invoiceId,
            amountMinor,
            currency: payment.currency,
            reason,
            // Manual-transfer refunds are recorded as done outside the
            // system by staff; gateway refunds stay PENDING until the
            // provider confirms (webhook) — never claimed early.
            status: isGateway ? 'PENDING' : 'SUCCEEDED',
            provider: payment.provider ?? null,
            requestedById: actor.userId,
            approvedById: actor.userId,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.refund.create', targetType: 'payment_refund', targetId: created.id,
          orgId: payment.orgId, after: { paymentId, amountMinor, status: created.status }, reason,
        });
        return created;
      });
      if (isGateway) {
        const { provider } = resolvePaymentProvider(this.env());
        try {
          const result = await provider.refund({
            paymentProviderRef: payment.providerRef,
            amountMinor,
            currency: payment.currency,
            reason,
          });
          await this.db().paymentRefund.update({
            where: { id: refund.id },
            data: { providerRef: result.providerRef, status: result.status },
          });
        } catch (error) {
          await this.db().paymentRefund.update({
            where: { id: refund.id },
            data: {
              status: 'FAILED',
              failureMessage: error instanceof Error ? error.message.slice(0, 500) : 'provider refund failed',
            },
          }).catch(() => undefined);
          throw error;
        }
      }
      await this.refreshPaymentRefundState(paymentId);
      const fresh = await this.db().paymentRefund.findUnique({ where: { id: refund.id } });
      return moneyRow(fresh, { reference: fresh.providerRef ?? paymentId });
    });
  }

  private async refreshPaymentRefundState(paymentId: string) {
    const [payment, agg] = await Promise.all([
      this.db().paymentRecord.findUnique({ where: { id: paymentId } }).catch(() => null),
      this.db().paymentRefund.aggregate({
        where: { paymentId, status: 'SUCCEEDED' },
        _sum: { amountMinor: true },
      }).catch(() => null),
    ]);
    if (!payment) return;
    const refunded = agg?._sum?.amountMinor ?? 0;
    const status =
      refunded >= payment.amountMinor && payment.amountMinor > 0
        ? 'REFUNDED'
        : refunded > 0
          ? 'PARTIALLY_REFUNDED'
          : payment.status;
    if (status !== payment.status) {
      await this.db().paymentRecord.update({ where: { id: paymentId }, data: { status } }).catch(() => undefined);
    }
  }

  async respondDispute(actor: PlatformActor, id: string, input: any) {
    const note = String(input?.note ?? '').trim().slice(0, 4000);
    if (!note) throw new BadRequestException('An evidence note is required');
    return this.crossOrg(async () => {
      const dispute = await this.db().paymentDispute.findUnique({ where: { id } }).catch(() => null);
      if (!dispute) throw new NotFoundException('Dispute not found');
      const details = { ...(dispute.details ?? {}), evidenceNote: note, respondedById: actor.userId, respondedAt: new Date().toISOString() };
      await this.db().$transaction(async (tx: any) => {
        await tx.paymentDispute.update({
          where: { id },
          data: { status: dispute.status === 'OPEN' ? 'UNDER_REVIEW' : dispute.status, details },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.dispute.respond', targetType: 'payment_dispute', targetId: id,
          orgId: dispute.orgId, reason: note,
        });
      });
      return { id, status: 'UNDER_REVIEW' };
    });
  }

  async listRefunds(query: any = {}) {
    return this.listMoney('paymentRefund', query);
  }
  async listDisputes(query: any = {}) {
    return this.listMoney('paymentDispute', query);
  }
  private async listMoney(model: string, query: any) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    return this.crossOrg(async () => {
      const where: any = {};
      if (query.orgId) where.orgId = query.orgId;
      if (query.status) where.status = query.status;
      const [total, rows] = await Promise.all([
        this.db()[model].count({ where }).catch(() => 0),
        this.db()[model].findMany({
          where, orderBy: { createdAt: 'desc' }, skip, take,
          include: { organization: { select: { id: true, name: true } } },
        }).catch(() => []),
      ]);
      return { items: rows.map((r: any) => moneyRow(r)), total, page, pageSize };
    });
  }

  // ---------- invoices / lines / credit notes / receipts ----------

  async createInvoice(actor: PlatformActor, input: any) {
    const orgId = String(input?.orgId ?? '');
    const lines = Array.isArray(input?.lines) ? input.lines : [];
    if (!orgId || !lines.length) throw new BadRequestException('orgId and at least one line are required');
    const parsedLines = lines.map((line: any) => {
      const quantity = Math.max(1, Math.floor(Number(line?.quantity) || 1));
      const unitAmountMinor = Math.floor(Number(line?.unitAmountMinor));
      if (!Number.isFinite(unitAmountMinor) || unitAmountMinor < 0) {
        throw new BadRequestException('Each line needs a non-negative unitAmountMinor');
      }
      return {
        descriptionAr: String(line?.descriptionAr ?? line?.descriptionEn ?? '').slice(0, 500),
        descriptionEn: String(line?.descriptionEn ?? line?.descriptionAr ?? '').slice(0, 500),
        quantity,
        unitAmountMinor,
        amountMinor: quantity * unitAmountMinor,
        taxRateBp: Math.max(0, Math.floor(Number(line?.taxRateBp) || 0)),
        periodStart: line?.periodStart ? new Date(line.periodStart) : null,
        periodEnd: line?.periodEnd ? new Date(line.periodEnd) : null,
      };
    });
    const subtotalMinor = parsedLines.reduce((sum: number, l: any) => sum + l.amountMinor, 0);
    const discountMinor = Math.max(0, Math.floor(Number(input?.discountMinor) || 0));
    const taxMinor = Math.max(
      0,
      Math.floor(Number(input?.taxMinor) || 0) ||
        parsedLines.reduce((sum: number, l: any) => sum + Math.round((l.amountMinor * l.taxRateBp) / 10000), 0),
    );
    const totals = invoiceTotals({ subtotalMinor, discountMinor, taxMinor });
    const status = input?.status === 'DRAFT' ? 'DRAFT' : 'OPEN';
    return this.crossOrg(async () => {
      const org = await this.db().organization.findUnique({ where: { id: orgId }, select: { id: true } });
      if (!org) throw new NotFoundException('Organization not found');
      const invoice = await this.db().$transaction(async (tx: any) => {
        const created = await tx.invoice.create({
          data: {
            orgId,
            subscriptionId: input?.subscriptionId ?? null,
            status,
            currency: String(input?.currency ?? 'USD').toUpperCase().slice(0, 3),
            subtotalMinor,
            discountMinor,
            taxMinor,
            totalMinor: totals.totalMinor,
            amountDueMinor: totals.amountDueMinor,
            descriptionAr: input?.descriptionAr ?? null,
            descriptionEn: input?.descriptionEn ?? null,
            billingName: input?.billingName ?? null,
            billingEmail: input?.billingEmail ?? null,
            billingCountry: input?.billingCountry ? String(input.billingCountry).toUpperCase().slice(0, 2) : null,
            taxId: input?.taxId ?? null,
            dueAt: input?.dueAt ? new Date(input.dueAt) : new Date(Date.now() + 14 * 24 * 3600_000),
            periodStart: input?.periodStart ? new Date(input.periodStart) : null,
            periodEnd: input?.periodEnd ? new Date(input.periodEnd) : null,
          },
        });
        for (const line of parsedLines) {
          await tx.invoiceLine.create({ data: { invoiceId: created.id, ...line } });
        }
        await writePlatformAudit(tx, actor, {
          action: 'billing.invoice.create', targetType: 'invoice', targetId: created.id,
          orgId, after: { number: created.number, totalMinor: totals.totalMinor, status },
        });
        return created;
      });
      return this.getInvoice(invoice.id);
    });
  }

  async getInvoice(id: string) {
    return this.crossOrg(async () => {
      const invoice = await this.db().invoice.findUnique({
        where: { id },
        include: {
          lines: true,
          paymentRecords: true,
          creditNotes: true,
          receipts: true,
          organization: { select: { id: true, name: true } },
        },
      }).catch(() => null);
      if (!invoice) throw new NotFoundException('Invoice not found');
      return {
        ...invoiceView(invoice),
        discountMinor: invoice.discountMinor ?? 0,
        amountDueMinor: invoice.amountDueMinor ?? Math.max(0, invoice.totalMinor - invoice.amountPaidMinor),
        dueAt: invoice.dueAt,
        billingName: invoice.billingName,
        billingEmail: invoice.billingEmail,
        billingCountry: invoice.billingCountry,
        taxId: invoice.taxId,
        organization: invoice.organization,
        lines: invoice.lines,
        payments: invoice.paymentRecords,
        creditNotes: invoice.creditNotes.map((c: any) => creditNoteRow(c)),
        receipts: invoice.receipts.map((r: any) => receiptRow(r)),
      };
    });
  }

  async voidInvoice(actor: PlatformActor, id: string, input: any) {
    const reason = String(input?.reason ?? '').trim().slice(0, 2000);
    if (!reason) throw new BadRequestException('A void reason is required');
    return this.crossOrg(async () => {
      const invoice = await this.db().invoice.findUnique({ where: { id } });
      if (!invoice) throw new NotFoundException('Invoice not found');
      if (invoice.status === 'PAID') {
        throw new ConflictException('A paid invoice is corrected with a credit note, not voided');
      }
      if (invoice.status === 'VOID') throw new ConflictException('Invoice is already void');
      await this.db().$transaction(async (tx: any) => {
        await tx.invoice.update({
          where: { id },
          data: { status: 'VOID', voidedAt: new Date(), voidReason: reason, amountDueMinor: 0 },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.invoice.void', targetType: 'invoice', targetId: id,
          orgId: invoice.orgId, before: { status: invoice.status }, after: { status: 'VOID' }, reason,
        });
      });
      return this.getInvoice(id);
    });
  }

  /** Record a manual payment against an invoice (bank transfer/cash). */
  async recordInvoicePayment(actor: PlatformActor, invoiceId: string, input: any) {
    const amountMinor = Math.floor(Number(input?.amountMinor ?? input?.amountCents));
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      throw new BadRequestException('A positive amountMinor is required');
    }
    return this.crossOrg(async () => {
      const invoice = await this.db().invoice.findUnique({ where: { id: invoiceId } });
      if (!invoice) throw new NotFoundException('Invoice not found');
      if (['PAID', 'VOID'].includes(invoice.status)) {
        throw new ConflictException(`Invoice is ${invoice.status}`);
      }
      const payment = await this.db().$transaction(async (tx: any) => {
        const created = await tx.paymentRecord.create({
          data: {
            orgId: invoice.orgId,
            invoiceId,
            subscriptionId: invoice.subscriptionId,
            method: String(input?.method ?? 'BANK_TRANSFER').slice(0, 40),
            amountMinor,
            currency: invoice.currency,
            status: 'SUCCEEDED',
            transferReference: input?.transferReference ? String(input.transferReference).slice(0, 120) : null,
            recordedById: actor.userId,
            receivedAt: input?.receivedAt ? new Date(input.receivedAt) : new Date(),
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.invoice.payment', targetType: 'invoice', targetId: invoiceId,
          orgId: invoice.orgId, after: { paymentId: created.id, amountMinor },
          reason: String(input?.note ?? '').trim().slice(0, 1000) || null,
        });
        return created;
      });
      await this.markInvoicePaid(invoiceId, amountMinor);
      const receipt = await this.issueReceipt(payment).catch(() => null);
      return { payment, receipt: receipt ? receiptRow(receipt) : null, invoice: await this.getInvoice(invoiceId) };
    });
  }

  async issueReceipt(payment: any) {
    const existing = await this.db().paymentReceipt.findUnique({ where: { paymentId: payment.id } }).catch(() => null);
    if (existing) return existing;
    return this.db().paymentReceipt.create({
      data: {
        orgId: payment.orgId,
        paymentId: payment.id,
        invoiceId: payment.invoiceId ?? null,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
      },
    });
  }

  async createCreditNote(actor: PlatformActor, input: any) {
    const orgId = String(input?.orgId ?? '');
    const amountMinor = Math.floor(Number(input?.amountMinor ?? input?.amountCents));
    const reason = String(input?.reason ?? '').trim().slice(0, 2000);
    if (!orgId || !Number.isFinite(amountMinor) || amountMinor <= 0 || !reason) {
      throw new BadRequestException('orgId, a positive amount and a reason are required');
    }
    return this.crossOrg(async () => {
      const org = await this.db().organization.findUnique({ where: { id: orgId }, select: { id: true } });
      if (!org) throw new NotFoundException('Organization not found');
      if (input?.invoiceId) {
        const invoice = await this.db().invoice.findFirst({ where: { id: input.invoiceId, orgId } });
        if (!invoice) throw new NotFoundException('Invoice not found for this organization');
      }
      const note = await this.db().$transaction(async (tx: any) => {
        const created = await tx.creditNote.create({
          data: {
            orgId,
            invoiceId: input?.invoiceId ?? null,
            amountMinor,
            currency: String(input?.currency ?? 'USD').toUpperCase().slice(0, 3),
            reason,
            issuedById: actor.userId,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.credit_note.create', targetType: 'credit_note', targetId: created.id,
          orgId, after: { amountMinor, invoiceId: input?.invoiceId ?? null }, reason,
        });
        return created;
      });
      return creditNoteRow(note);
    });
  }

  async applyCreditNote(actor: PlatformActor, id: string, input: any) {
    const invoiceId = String(input?.invoiceId ?? '');
    if (!invoiceId) throw new BadRequestException('invoiceId is required');
    return this.crossOrg(async () => {
      const note = await this.db().creditNote.findUnique({ where: { id } }).catch(() => null);
      if (!note) throw new NotFoundException('Credit note not found');
      if (note.status !== 'ISSUED') throw new ConflictException(`Credit note is ${note.status}`);
      const invoice = await this.db().invoice.findFirst({ where: { id: invoiceId, orgId: note.orgId } });
      if (!invoice) throw new NotFoundException('Invoice not found for this organization');
      if (['PAID', 'VOID'].includes(invoice.status)) throw new ConflictException(`Invoice is ${invoice.status}`);
      const applied = Math.min(note.amountMinor, invoice.amountDueMinor ?? invoice.totalMinor - invoice.amountPaidMinor);
      await this.db().$transaction(async (tx: any) => {
        await tx.creditNote.update({
          where: { id },
          data: { status: 'APPLIED', appliedToInvoiceId: invoiceId, appliedAt: new Date() },
        });
        const paid = invoice.amountPaidMinor + applied;
        const due = Math.max(0, invoice.totalMinor - paid);
        await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            amountPaidMinor: paid,
            amountDueMinor: due,
            status: due === 0 ? 'PAID' : 'OPEN',
            paidAt: due === 0 ? new Date() : null,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.credit_note.apply', targetType: 'credit_note', targetId: id,
          orgId: note.orgId, after: { invoiceId, appliedMinor: applied },
        });
      });
      return { id, status: 'APPLIED', appliedMinor: applied, invoice: await this.getInvoice(invoiceId) };
    });
  }

  async listCreditNotes(query: any = {}) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    return this.crossOrg(async () => {
      const where: any = {};
      if (query.orgId) where.orgId = query.orgId;
      if (query.status) where.status = query.status;
      const [total, rows] = await Promise.all([
        this.db().creditNote.count({ where }).catch(() => 0),
        this.db().creditNote.findMany({
          where, orderBy: { createdAt: 'desc' }, skip, take,
          include: { organization: { select: { id: true, name: true } } },
        }).catch(() => []),
      ]);
      return { items: rows.map((r: any) => ({ ...creditNoteRow(r), orgName: r.organization?.name })), total, page, pageSize };
    });
  }

  async orgInvoices(user: AccessTokenPayload) {
    if (!user?.org_id || user.integrationKey) throw new ForbiddenException('Customer account required');
    return this.crossOrg(async () => {
      const [invoices, creditNotes, receipts] = await Promise.all([
        this.db().invoice.findMany({
          where: { orgId: user.org_id }, orderBy: { createdAt: 'desc' }, take: 100,
          include: { lines: true },
        }).catch(() => []),
        this.db().creditNote.findMany({ where: { orgId: user.org_id }, orderBy: { createdAt: 'desc' }, take: 100 }).catch(() => []),
        this.db().paymentReceipt.findMany({ where: { orgId: user.org_id }, orderBy: { issuedAt: 'desc' }, take: 100 }).catch(() => []),
      ]);
      return {
        invoices: invoices.map((i: any) => ({
          ...invoiceView(i),
          amountDueMinor: i.amountDueMinor ?? Math.max(0, i.totalMinor - i.amountPaidMinor),
          dueAt: i.dueAt,
          lines: i.lines,
        })),
        creditNotes: creditNotes.map((c: any) => creditNoteRow(c)),
        receipts: receipts.map((r: any) => receiptRow(r)),
      };
    });
  }

  // ---------- tax rates (owner-configured, start empty) ----------

  async listTaxRates() {
    return this.crossOrg(async () => {
      const rows = await this.db().taxRate.findMany({ orderBy: [{ countryCode: 'asc' }, { effectiveFrom: 'desc' }] }).catch(() => []);
      return { items: rows, configured: rows.length > 0 };
    });
  }

  async upsertTaxRate(actor: PlatformActor, input: any) {
    const countryCode = String(input?.countryCode ?? '').toUpperCase().slice(0, 2);
    const rateBp = Math.floor(Number(input?.rateBp));
    if (countryCode.length !== 2 || !Number.isFinite(rateBp) || rateBp < 0 || rateBp > 10000) {
      throw new BadRequestException('countryCode (2 letters) and rateBp (0-10000) are required');
    }
    return this.crossOrg(async () => {
      const data = {
        countryCode,
        region: input?.region ? String(input.region).slice(0, 60) : null,
        nameAr: String(input?.nameAr ?? '').slice(0, 120) || countryCode,
        nameEn: String(input?.nameEn ?? '').slice(0, 120) || countryCode,
        rateBp,
        inclusive: input?.inclusive === true,
        isActive: input?.isActive !== false,
        effectiveFrom: input?.effectiveFrom ? new Date(input.effectiveFrom) : new Date(),
        updatedById: actor.userId,
      };
      const row = await this.db().$transaction(async (tx: any) => {
        const created = input?.id
          ? await tx.taxRate.update({ where: { id: input.id }, data })
          : await tx.taxRate.create({ data });
        await writePlatformAudit(tx, actor, {
          action: 'billing.tax_rate.upsert', targetType: 'tax_rate', targetId: created.id,
          after: { countryCode, rateBp, inclusive: data.inclusive },
          reason: String(input?.reason ?? '').trim().slice(0, 1000) || null,
        });
        return created;
      });
      return row;
    });
  }

  // ---------- dunning + renewal job logic (§6.5) ----------

  async scheduleDunning(subscriptionId: string, invoiceId?: string | null) {
    const invoice = invoiceId
      ? await this.db().invoice.findUnique({ where: { id: invoiceId } }).catch(() => null)
      : null;
    const dueAt = invoice?.dueAt ?? new Date();
    let created = 0;
    for (const attempt of dunningSchedule(dueAt)) {
      const row = await this.db().dunningAttempt.create({
        data: {
          subscriptionId,
          invoiceId: invoiceId ?? null,
          attemptNumber: attempt.attemptNumber,
          scheduledAt: attempt.scheduledAt,
          nextAttemptAt: attempt.scheduledAt,
        },
      }).catch(() => null);
      if (row) created += 1;
    }
    return { created };
  }

  /**
   * Renewal/dunning sweep (callable from a scheduler or the platform UI):
   * - subscriptions ending within the reminder window get an OPEN renewal
   *   invoice (once per period) + owner reminder;
   * - due dunning attempts are executed as reminders (manual transfer)
   *   and recorded; lifecycle grace/read-only stays with BillingService.
   */
  async runRenewalDunning(actor?: PlatformActor) {
    return this.crossOrg(async () => {
      const now = new Date();
      const horizon = new Date(now.getTime() + Math.max(...RENEWAL_REMINDER_DAYS) * 24 * 3600_000);
      const subs = await this.db().subscription.findMany({
        where: {
          status: { in: ['ACTIVE', 'PAST_DUE', 'GRACE'] },
          currentPeriodEnd: { lte: horizon },
          cancelAtPeriodEnd: false,
          amountMinor: { gt: 0 },
        },
        include: { plan: { select: { nameAr: true, nameEn: true } } },
        take: 500,
      }).catch(() => []);
      let renewalInvoices = 0;
      let reminders = 0;
      for (const sub of subs) {
        const periodStart = sub.currentPeriodEnd;
        const periodEnd = addMonths(periodStart, sub.interval === 'YEAR' ? 12 : 1);
        const existing = await this.db().invoice.findFirst({
          where: { subscriptionId: sub.id, periodStart, status: { in: ['OPEN', 'PAID', 'DRAFT'] } },
        }).catch(() => null);
        let invoice = existing;
        if (!existing) {
          invoice = await this.db().invoice.create({
            data: {
              orgId: sub.orgId,
              subscriptionId: sub.id,
              status: 'OPEN',
              currency: sub.currency,
              subtotalMinor: sub.amountMinor,
              taxMinor: 0,
              totalMinor: sub.amountMinor,
              amountDueMinor: sub.amountMinor,
              descriptionAr: `تجديد خطة ${sub.plan?.nameAr ?? ''}`,
              descriptionEn: `${sub.plan?.nameEn ?? 'Plan'} renewal`,
              periodStart,
              periodEnd,
              dueAt: periodStart,
            },
          }).catch(() => null);
          if (invoice) {
            renewalInvoices += 1;
            await this.db().invoiceLine.create({
              data: {
                invoiceId: invoice.id,
                descriptionAr: `تجديد اشتراك — ${sub.seats} مقعد`,
                descriptionEn: `Subscription renewal — ${sub.seats} seats`,
                quantity: 1,
                unitAmountMinor: sub.amountMinor,
                amountMinor: sub.amountMinor,
                periodStart,
                periodEnd,
              },
            }).catch(() => undefined);
            await this.scheduleDunning(sub.id, invoice.id);
          }
        }
        const daysLeft = Math.ceil((new Date(periodStart).getTime() - now.getTime()) / (24 * 3600_000));
        if ((RENEWAL_REMINDER_DAYS as readonly number[]).includes(daysLeft) || daysLeft < 0) {
          await this.notifyOrgOwner(
            sub.orgId,
            daysLeft < 0 ? 'Subscription payment overdue' : `Subscription renews in ${daysLeft} day(s)`,
            invoice
              ? `Invoice #${invoice.number} for $${(invoice.totalMinor / 100).toFixed(2)} is due ${new Date(periodStart).toISOString().slice(0, 10)}. Pay by bank transfer from Billing.`
              : 'Renew from Billing to keep your workspace active.',
          );
          reminders += 1;
        }
      }
      // Execute due dunning attempts as recorded reminders.
      const dueAttempts = await this.db().dunningAttempt.findMany({
        where: { executedAt: null, scheduledAt: { lte: now } },
        include: { subscription: { select: { orgId: true, status: true } }, invoice: true },
        take: 200,
      }).catch(() => []);
      let dunningExecuted = 0;
      for (const attempt of dueAttempts) {
        const invoicePaid = attempt.invoice?.status === 'PAID';
        await this.db().dunningAttempt.update({
          where: { id: attempt.id },
          data: {
            executedAt: now,
            result: invoicePaid ? 'SKIPPED_PAID' : 'REMINDER_SENT',
          },
        }).catch(() => undefined);
        if (!invoicePaid && attempt.subscription) {
          await this.notifyOrgOwner(
            attempt.subscription.orgId,
            'Payment reminder',
            `Attempt ${attempt.attemptNumber}: your subscription payment is still outstanding. After the grace period the workspace becomes read-only; your files are kept.`,
          );
          dunningExecuted += 1;
        }
      }
      const job = await this.db().platformJobRun.create({
        data: {
          kind: 'RENEWAL_DUNNING',
          status: 'SUCCEEDED',
          requestedById: actor?.userId ?? null,
          detail: { scanned: subs.length, renewalInvoices, reminders, dunningExecuted },
          startedAt: now,
          finishedAt: new Date(),
        },
      }).catch(() => null);
      if (actor) {
        await this.db().$transaction(async (tx: any) => {
          await writePlatformAudit(tx, actor, {
            action: 'billing.dunning.run', targetType: 'platform_job', targetId: job?.id ?? actor.userId,
            after: { scanned: subs.length, renewalInvoices, reminders, dunningExecuted },
          });
        }).catch(() => undefined);
      }
      return { scanned: subs.length, renewalInvoices, reminders, dunningExecuted };
    });
  }

  async retryDunning(actor: PlatformActor, id: string) {
    return this.crossOrg(async () => {
      const attempt = await this.db().dunningAttempt.findUnique({
        where: { id },
        include: { subscription: { select: { orgId: true } }, invoice: true },
      }).catch(() => null);
      if (!attempt) throw new NotFoundException('Dunning attempt not found');
      if (attempt.invoice?.status === 'PAID') throw new ConflictException('Invoice is already paid');
      await this.db().$transaction(async (tx: any) => {
        await tx.dunningAttempt.update({
          where: { id },
          data: { executedAt: new Date(), result: 'REMINDER_SENT_MANUAL' },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.dunning.retry', targetType: 'dunning_attempt', targetId: id,
          orgId: attempt.subscription?.orgId ?? null,
        });
      });
      if (attempt.subscription) {
        await this.notifyOrgOwner(
          attempt.subscription.orgId,
          'Payment reminder',
          'Your subscription payment is still outstanding. Pay by bank transfer from Billing to avoid read-only mode.',
        );
      }
      return { id, result: 'REMINDER_SENT_MANUAL' };
    });
  }

  async billingSummary() {
    return this.crossOrg(async () => {
      const [openInvoices, overdue, dunning, invoices, creditNotes] = await Promise.all([
        this.db().invoice.aggregate({
          where: { status: 'OPEN' },
          _sum: { amountDueMinor: true },
          _count: { _all: true },
        }).catch(() => null),
        this.db().invoice.count({ where: { status: 'OPEN', dueAt: { lt: new Date() } } }).catch(() => 0),
        this.db().dunningAttempt.findMany({
          orderBy: { scheduledAt: 'desc' }, take: 50,
          include: {
            subscription: { select: { orgId: true, organization: { select: { name: true } } } },
            invoice: { select: { id: true, number: true, totalMinor: true, currency: true, dueAt: true, status: true } },
          },
        }).catch(() => []),
        this.db().invoice.findMany({
          orderBy: { createdAt: 'desc' }, take: 50,
          include: { organization: { select: { id: true, name: true } } },
        }).catch(() => []),
        this.db().creditNote.findMany({
          orderBy: { createdAt: 'desc' }, take: 50,
          include: { organization: { select: { id: true, name: true } } },
        }).catch(() => []),
      ]);
      return {
        totals: {
          outstandingCents: openInvoices?._sum?.amountDueMinor ?? 0,
          outstandingMinor: openInvoices?._sum?.amountDueMinor ?? 0,
          openCount: openInvoices?._count?._all ?? 0,
          overdueCount: overdue,
          currency: 'USD',
        },
        gateway: this.gatewayStatus(),
        dunning: dunning.map((d: any) => ({
          id: d.id,
          status: d.result ?? (d.executedAt ? 'EXECUTED' : 'SCHEDULED'),
          amountCents: d.invoice?.totalMinor ?? 0,
          amountMinor: d.invoice?.totalMinor ?? 0,
          currency: d.invoice?.currency ?? 'USD',
          orgId: d.subscription?.orgId,
          orgName: d.subscription?.organization?.name,
          reference: d.invoice ? `INV-${String(d.invoice.number).padStart(6, '0')}` : d.subscriptionId,
          attempts: d.attemptNumber,
          dueAt: d.scheduledAt,
          createdAt: d.createdAt,
        })),
        invoices: invoices.map((i: any) => ({
          ...moneyRow(i, { reference: `INV-${String(i.number).padStart(6, '0')}`, dueAt: i.dueAt }),
          amountCents: i.totalMinor,
        })),
        creditNotes: creditNotes.map((c: any) => ({
          ...creditNoteRow(c),
          orgName: c.organization?.name,
        })),
      };
    });
  }

  private async notifyOrgOwner(orgId: string, title: string, body: string) {
    const org = await this.db().organization.findUnique({
      where: { id: orgId },
      select: { ownerId: true, owner: { select: { email: true } } },
    }).catch(() => null);
    if (!org?.ownerId) return;
    await this.db().notification.create({
      data: { orgId, userId: org.ownerId, type: 'BILLING', title, body, priority: 'NORMAL' },
    }).catch(() => undefined);
    if (this.mail?.isConfigured() && org.owner?.email) {
      const html = `<p>${body.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`;
      await this.mail.send({ to: org.owner.email, subject: title, text: body, html }).catch(() => undefined);
    }
  }

  private async notifyStaff(orgId: string, title: string, body: string) {
    const staff = await this.db().platformStaff.findMany({
      where: { status: 'ACTIVE', role: { in: ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING'] } },
      select: { userId: true },
    }).catch(() => []);
    await Promise.all(
      staff.map((s: any) =>
        this.db().notification.create({
          data: { orgId, userId: s.userId, type: 'BILLING', title, body, priority: 'HIGH' },
        }).catch(() => undefined),
      ),
    );
  }
}

export function moneyRow(row: any, extra: Record<string, unknown> = {}) {
  return {
    id: row.id,
    status: row.status,
    amountMinor: row.amountMinor ?? row.totalMinor ?? 0,
    amountCents: row.amountMinor ?? row.totalMinor ?? 0,
    currency: row.currency ?? 'USD',
    orgId: row.orgId,
    orgName: row.organization?.name ?? null,
    reference: extra.reference ?? row.providerRef ?? row.id,
    reason: row.reason ?? null,
    createdAt: row.createdAt,
    dueAt: extra.dueAt ?? row.dueAt ?? null,
  };
}

export function creditNoteRow(row: any) {
  return {
    id: row.id,
    number: row.number,
    displayNumber: `CN-${String(row.number).padStart(6, '0')}`,
    orgId: row.orgId,
    invoiceId: row.invoiceId,
    appliedToInvoiceId: row.appliedToInvoiceId,
    amountMinor: row.amountMinor,
    amountCents: row.amountMinor,
    currency: row.currency,
    reason: row.reason,
    status: row.status,
    createdAt: row.createdAt,
  };
}

export function receiptRow(row: any) {
  return {
    id: row.id,
    number: row.number,
    displayNumber: `RCP-${String(row.number).padStart(6, '0')}`,
    orgId: row.orgId,
    paymentId: row.paymentId,
    invoiceId: row.invoiceId,
    amountMinor: row.amountMinor,
    currency: row.currency,
    issuedAt: row.issuedAt,
  };
}
