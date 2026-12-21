import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { BillingService } from './billing.service';
import { PlatformAccessRequired, PlatformGuard, type PlatformRequest } from './platform.guard';
import type { PlatformActor } from './platform-audit';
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

function sendReceipt(res: Response, file: { fileName: string; mimeType: string; bytes: Buffer }) {
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${file.fileName.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(file.bytes);
}

/** Public pricing, built from the same plan data the platform edits. */
@Controller('pricing')
export class PublicPricingController {
  constructor(private readonly service: BillingService) {}
  @Public()
  @Get()
  pricing() {
    return this.service.publicPricing();
  }
}

/** Organization billing: owner writes, org admin reads usage. */
@Controller('billing')
export class OrgBillingController {
  constructor(private readonly service: BillingService) {}

  @Get()
  get(@Req() req: any) {
    return this.service.orgBilling(req.user);
  }
  @Post('trial')
  trial(@Req() req: any, @Body() body: any) {
    return this.service.startTrial(req.user, body ?? {});
  }
  @Post('change-plan')
  changePlan(@Req() req: any, @Body() body: any) {
    return this.service.changePlan(req.user, body ?? {});
  }
  @Post('cancel')
  cancel(@Req() req: any, @Body() body: any) {
    return this.service.cancelSubscription(req.user, body ?? {});
  }
  @Post('activation-requests')
  createActivation(@Req() req: any, @Body() body: any) {
    return this.service.createActivation(req.user, body ?? {});
  }
  @Post('activation-requests/:id/receipts')
  addReceipt(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.service.addActivationReceipt(req.user, id, body ?? {});
  }
  @Post('activation-requests/:id/messages')
  message(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.service.activationMessage(req.user, id, body ?? {});
  }
  @Post('limit-raise-requests')
  limitRaise(@Req() req: any, @Body() body: any) {
    return this.service.requestLimitRaise(req.user, body ?? {});
  }
  @Get('receipts/:receiptId/download')
  async download(@Req() req: any, @Param('receiptId') receiptId: string, @Res() res: Response) {
    const file = await this.service.downloadReceipt(receiptId, { orgId: req.user?.org_id });
    sendReceipt(res, file);
  }
  /** Short-lived HMAC-signed receipt link (reviewer/customer issued). */
  @Public()
  @Get('receipts/:receiptId/signed')
  async signed(
    @Param('receiptId') receiptId: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    if (!this.service.verifySignedReceipt(receiptId, exp, sig)) {
      throw new ForbiddenException('Signed receipt link is invalid or expired');
    }
    const file = await this.service.downloadReceipt(receiptId, { signed: true });
    sendReceipt(res, file);
  }
}

/**
 * Platform billing. Owner/admin/billing write; SUPPORT and READ_ONLY
 * are restricted by the role matrix; bank/tax settings are owner-only.
 */
@Controller('platform/billing')
@UseGuards(PlatformGuard)
export class PlatformBillingController {
  constructor(private readonly service: BillingService) {}

  @Get('plans')
  @PlatformAccessRequired('billing:read')
  plans() {
    return this.service.platformPlans();
  }
  @Patch('plans/:id')
  @PlatformAccessRequired('billing:write')
  updatePlan(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.service.updatePlan(actor(req), id, body ?? {});
  }
  @Post('plans/:id/price')
  @PlatformAccessRequired('billing:write')
  updatePrice(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.service.updatePlanPrice(actor(req), id, body ?? {});
  }
  @Get('subscriptions')
  @PlatformAccessRequired('billing:read')
  subscriptions(@Query() q: any) {
    return this.service.platformSubscriptions(q ?? {});
  }
  @Post('subscriptions/assign')
  @PlatformAccessRequired('billing:write')
  assign(@Req() req: PlatformRequest, @Body() body: any) {
    return this.service.assignSubscription(actor(req), body ?? {});
  }
  @Post('subscriptions/:id/transition')
  @PlatformAccessRequired('billing:write')
  transition(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.service.transitionSubscription(actor(req), id, body ?? {});
  }
  @Post('lifecycle/advance')
  @PlatformAccessRequired('billing:write')
  advance(@Req() req: PlatformRequest) {
    return this.service.advanceAll(actor(req));
  }
  @Get('org-limits/:orgId')
  @PlatformAccessRequired('billing:read')
  orgLimits(@Param('orgId') orgId: string) {
    return this.service.orgStorageQuota(orgId);
  }
  @Get('overrides')
  @PlatformAccessRequired('billing:read')
  overrides(@Query('orgId') orgId?: string) {
    return this.service.platformOverrides(orgId);
  }
  @Post('overrides')
  @PlatformAccessRequired('billing:write')
  setOverride(@Req() req: PlatformRequest, @Body() body: any) {
    return this.service.setOverride(actor(req), body ?? {});
  }
  @Post('overrides/:id/revoke')
  @PlatformAccessRequired('billing:write')
  revokeOverride(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.service.revokeOverride(actor(req), id, body ?? {});
  }
  @Get('limit-raise-requests')
  @PlatformAccessRequired('billing:read')
  limitRaise(@Query() q: any) {
    return this.service.platformLimitRaise(q ?? {});
  }
  @Post('limit-raise-requests/:id/review')
  @PlatformAccessRequired('billing:write')
  reviewLimitRaise(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.service.reviewLimitRaise(actor(req), id, body ?? {});
  }
  @Get('activation-requests')
  @PlatformAccessRequired('billing:read')
  activations(@Query() q: any) {
    return this.service.platformActivations(q ?? {});
  }
  @Get('activation-requests/:id')
  @PlatformAccessRequired('billing:read')
  activation(@Param('id') id: string) {
    return this.service.platformActivation(id);
  }
  @Post('activation-requests/:id/review')
  @PlatformAccessRequired('billing:write')
  reviewActivation(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) {
    return this.service.reviewActivation(actor(req), id, body ?? {});
  }
  @Get('receipts/:receiptId/download')
  @PlatformAccessRequired('billing:read')
  async downloadReceipt(@Param('receiptId') receiptId: string, @Res() res: Response) {
    const file = await this.service.downloadReceipt(receiptId, { staff: true });
    sendReceipt(res, file);
  }
  @Get('invoices')
  @PlatformAccessRequired('billing:read')
  invoices(@Query() q: any) {
    return this.service.platformInvoices(q ?? {});
  }
  @Get('settings')
  @PlatformAccessRequired('billing:read')
  settings() {
    return this.service.getSettings();
  }
  @Patch('settings')
  @PlatformAccessRequired('billing:settings')
  updateSettings(@Req() req: PlatformRequest, @Body() body: any) {
    return this.service.updateSettings(actor(req), body ?? {});
  }
}
