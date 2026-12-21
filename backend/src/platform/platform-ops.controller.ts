import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PlatformAccessRequired, PlatformGuard, type PlatformRequest } from './platform.guard';
import type { PlatformActor } from './platform-audit';
import { PlatformOpsService } from './platform-ops.service';
import { UsageService } from './usage.service';
import { PaymentsService } from './payments.service';
import { Public } from '../auth/public.decorator';

function actor(req: PlatformRequest): PlatformActor {
  const s = req.platformStaff!;
  return {
    userId: s.userId,
    role: s.role,
    ipAddress: req.ip ?? null,
    userAgent: req.headers['user-agent'] ?? null,
  };
}

/**
 * Platform operations console API (/platform/operations/*): usage,
 * impersonation, security (MFA/IP), feature flags, announcements,
 * health/backup/maintenance, gateway and billing summary. Role scope
 * is enforced by PlatformGuard + the platform role matrix; every write
 * is audited in the services.
 */
@Controller('platform/operations')
@UseGuards(PlatformGuard)
export class PlatformOperationsController {
  constructor(
    private readonly ops: PlatformOpsService,
    private readonly usage: UsageService,
    private readonly payments: PaymentsService,
  ) {}

  // usage / alerts / abuse
  @Get('usage') @PlatformAccessRequired('usage:read')
  usageOverview(@Query() q: any) { return this.usage.usageOverview(q ?? {}); }

  @Get('usage/organizations/:orgId') @PlatformAccessRequired('usage:read')
  orgUsage(@Param('orgId') orgId: string, @Query() q: any) { return this.usage.orgUsage(orgId, q ?? {}); }

  @Post('usage/events') @PlatformAccessRequired('usage:write')
  recordUsage(@Req() req: PlatformRequest, @Body() body: any) {
    return this.usage.recordEvent(actor(req), body ?? {});
  }

  @Post('usage/aggregate') @PlatformAccessRequired('usage:write')
  aggregate(@Req() req: PlatformRequest, @Body() body: any) {
    return this.usage.aggregateDay(actor(req), body?.date);
  }

  @Post('alerts/:id/acknowledge') @PlatformAccessRequired('usage:write')
  acknowledge(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.usage.acknowledgeAlert(actor(req), id, body ?? {});
  }

  @Get('abuse-signals') @PlatformAccessRequired('usage:read')
  abuseSignals(@Query() q: any) { return this.usage.listAbuseSignals(q ?? {}); }

  @Post('abuse-signals/:id/review') @PlatformAccessRequired('usage:write')
  reviewAbuse(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.usage.reviewAbuseSignal(actor(req), id, body ?? {});
  }

  // impersonation
  @Get('impersonation') @PlatformAccessRequired('impersonation:request')
  impersonation(@Req() req: PlatformRequest) { return this.ops.impersonationOverview(actor(req)); }

  @Post('impersonation/requests') @PlatformAccessRequired('impersonation:request')
  requestImpersonation(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.requestImpersonation(actor(req), body ?? {});
  }

  @Post('impersonation/requests/:id/approve') @PlatformAccessRequired('impersonation:approve')
  approveImpersonation(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.ops.decideImpersonation(actor(req), id, 'approve', body ?? {});
  }

  @Post('impersonation/requests/:id/reject') @PlatformAccessRequired('impersonation:approve')
  rejectImpersonation(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.ops.decideImpersonation(actor(req), id, 'reject', body ?? {});
  }

  @Post('impersonation/requests/:id/revoke') @PlatformAccessRequired('impersonation:approve')
  revokeImpersonation(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.ops.decideImpersonation(actor(req), id, 'revoke', body ?? {});
  }

  @Post('impersonation/requests/:id/start') @PlatformAccessRequired('impersonation:request')
  startImpersonation(@Req() req: PlatformRequest, @Param('id') id: string) {
    return this.ops.startImpersonation(actor(req), id);
  }

  @Post('impersonation/active/end') @PlatformAccessRequired('impersonation:request')
  endImpersonation(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.endActiveImpersonation(actor(req), body ?? {});
  }

  // security: own MFA + IP allowlist
  @Get('security') @PlatformAccessRequired('security:self')
  security(@Req() req: PlatformRequest) { return this.ops.securityOverview(actor(req)); }

  @Post('security/mfa/enroll') @PlatformAccessRequired('security:self')
  enrollMfa(@Req() req: PlatformRequest) { return this.ops.enrollMfa(actor(req)); }

  @Post('security/mfa/verify') @PlatformAccessRequired('security:self')
  verifyMfa(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.verifyMfa(actor(req), body ?? {});
  }

  @Post('security/mfa/disable') @PlatformAccessRequired('security:self')
  disableMfa(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.disableMfa(actor(req), body ?? {});
  }

  @Post('security/mfa/reset/:staffId') @PlatformAccessRequired('security:manage')
  resetMfa(@Req() req: PlatformRequest, @Param('staffId') staffId: string, @Body() body: any) {
    return this.ops.resetStaffMfa(actor(req), staffId, body ?? {});
  }

  @Post('security/ip-allowlist') @PlatformAccessRequired('security:self')
  addIpRule(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.addIpRule(actor(req), body ?? {});
  }

  @Delete('security/ip-allowlist/:id') @PlatformAccessRequired('security:self')
  removeIpRule(@Req() req: PlatformRequest, @Param('id') id: string) {
    return this.ops.removeIpRule(actor(req), id);
  }

  // feature flags
  @Get('feature-flags') @PlatformAccessRequired('ops:read')
  flags() { return this.ops.listFlags(); }

  @Post('feature-flags') @PlatformAccessRequired('ops:write')
  createFlag(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.createFlag(actor(req), body ?? {});
  }

  @Patch('feature-flags/:id') @PlatformAccessRequired('ops:write')
  updateFlag(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.ops.updateFlag(actor(req), id, body ?? {});
  }

  @Get('feature-flags/evaluate/:orgId') @PlatformAccessRequired('ops:read')
  evaluateFlags(@Param('orgId') orgId: string) { return this.ops.evaluateFlagsForOrg(orgId); }

  // announcements
  @Get('announcements') @PlatformAccessRequired('ops:read')
  announcements() { return this.ops.listAnnouncements(); }

  @Post('announcements') @PlatformAccessRequired('ops:write')
  createAnnouncement(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.createAnnouncement(actor(req), body ?? {});
  }

  @Patch('announcements/:id') @PlatformAccessRequired('ops:write')
  updateAnnouncement(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.ops.updateAnnouncement(actor(req), id, body ?? {});
  }

  @Delete('announcements/:id') @PlatformAccessRequired('ops:write')
  deleteAnnouncement(@Req() req: PlatformRequest, @Param('id') id: string) {
    return this.ops.deleteAnnouncement(actor(req), id);
  }

  // health / backup / maintenance
  @Get('health') @PlatformAccessRequired('ops:read')
  health() { return this.ops.health(); }

  @Get('backup') @PlatformAccessRequired('ops:read')
  backup() { return this.ops.backupStatus(); }

  @Post('backup/trigger') @PlatformAccessRequired('ops:write')
  backupTrigger(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.requestManualBackup(actor(req), body ?? {});
  }

  @Get('jobs') @PlatformAccessRequired('ops:read')
  jobs(@Query() q: any) { return this.ops.listJobRuns(q ?? {}); }

  @Get('maintenance') @PlatformAccessRequired('ops:read')
  maintenance() { return this.ops.getMaintenance(); }

  @Patch('maintenance') @PlatformAccessRequired('ops:write')
  setMaintenance(@Req() req: PlatformRequest, @Body() body: any) {
    return this.ops.setMaintenance(actor(req), body ?? {});
  }

  // gateway / refunds / disputes
  @Get('gateway') @PlatformAccessRequired('billing:read')
  gateway() { return this.payments.gatewayOverview(); }

  @Post('gateway/refunds') @PlatformAccessRequired('billing:write')
  createRefund(@Req() req: PlatformRequest, @Body() body: any) {
    return this.payments.createRefund(actor(req), body ?? {});
  }

  @Get('gateway/refunds') @PlatformAccessRequired('billing:read')
  refunds(@Query() q: any) { return this.payments.listRefunds(q ?? {}); }

  @Get('gateway/disputes') @PlatformAccessRequired('billing:read')
  disputes(@Query() q: any) { return this.payments.listDisputes(q ?? {}); }

  @Post('gateway/disputes/:id/respond') @PlatformAccessRequired('billing:write')
  respondDispute(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.payments.respondDispute(actor(req), id, body ?? {});
  }

  // billing summary / dunning / invoices / credit notes / tax
  @Get('billing-summary') @PlatformAccessRequired('billing:read')
  billingSummary() { return this.payments.billingSummary(); }

  @Post('billing-summary/dunning/run') @PlatformAccessRequired('billing:write')
  runDunning(@Req() req: PlatformRequest) { return this.payments.runRenewalDunning(actor(req)); }

  @Post('billing-summary/dunning/:id/retry') @PlatformAccessRequired('billing:write')
  retryDunning(@Req() req: PlatformRequest, @Param('id') id: string) {
    return this.payments.retryDunning(actor(req), id);
  }

  @Post('billing-summary/credit-notes') @PlatformAccessRequired('billing:write')
  createCreditNote(@Req() req: PlatformRequest, @Body() body: any) {
    return this.payments.createCreditNote(actor(req), body ?? {});
  }

  @Get('billing-summary/credit-notes') @PlatformAccessRequired('billing:read')
  creditNotes(@Query() q: any) { return this.payments.listCreditNotes(q ?? {}); }

  @Post('billing-summary/credit-notes/:id/apply') @PlatformAccessRequired('billing:write')
  applyCreditNote(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.payments.applyCreditNote(actor(req), id, body ?? {});
  }

  @Post('invoices') @PlatformAccessRequired('billing:write')
  createInvoice(@Req() req: PlatformRequest, @Body() body: any) {
    return this.payments.createInvoice(actor(req), body ?? {});
  }

  @Get('invoices/:id') @PlatformAccessRequired('billing:read')
  getInvoice(@Param('id') id: string) { return this.payments.getInvoice(id); }

  @Post('invoices/:id/void') @PlatformAccessRequired('billing:write')
  voidInvoice(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.payments.voidInvoice(actor(req), id, body ?? {});
  }

  @Post('invoices/:id/payments') @PlatformAccessRequired('billing:write')
  recordPayment(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.payments.recordInvoicePayment(actor(req), id, body ?? {});
  }

  @Get('tax-rates') @PlatformAccessRequired('billing:read')
  taxRates() { return this.payments.listTaxRates(); }

  @Post('tax-rates') @PlatformAccessRequired('billing:settings')
  upsertTaxRate(@Req() req: PlatformRequest, @Body() body: any) {
    return this.payments.upsertTaxRate(actor(req), body ?? {});
  }
}

/** Customer-facing operations: announcements, flags, invoices, consent. */
@Controller('billing')
export class CustomerOpsController {
  constructor(
    private readonly ops: PlatformOpsService,
    private readonly payments: PaymentsService,
    private readonly usage: UsageService,
  ) {}

  @Get('announcements')
  announcements(@Req() req: any) { return this.ops.activeAnnouncementsForOrg(req.user.org_id); }

  @Get('feature-flags')
  flags(@Req() req: any) { return this.ops.evaluateFlagsForOrg(req.user.org_id); }

  @Get('usage')
  orgUsage(@Req() req: any, @Query() q: any) { return this.usage.orgUsage(req.user.org_id, q ?? {}); }

  @Get('invoices')
  invoices(@Req() req: any) { return this.payments.orgInvoices(req.user); }

  @Post('checkout')
  checkout(@Req() req: any, @Body() body: any) { return this.payments.createCheckout(req.user, body ?? {}); }

  @Post('impersonation/:id/consent')
  consent(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.ops.consentImpersonation(req.user, id, body ?? {});
  }

  /** Signed provider webhook. Public route; HMAC + idempotency inside. */
  @Public()
  @Post('webhooks/:provider')
  webhook(@Req() req: any, @Param('provider') provider: string, @Body() body: any) {
    const rawBody: Buffer = Buffer.isBuffer(req.rawBody)
      ? req.rawBody
      : Buffer.from(JSON.stringify(body ?? {}));
    return this.payments.handleWebhook(provider, rawBody, req.headers ?? {}, body ?? {});
  }
}
