import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { SupportService } from './support.service';
import { PlatformAccessRequired, PlatformGuard, type PlatformRequest } from './platform.guard';
import type { PlatformActor } from './platform-audit';

function actor(req: PlatformRequest): PlatformActor {
  const s = req.platformStaff!;
  return { userId: s.userId, role: s.role, ipAddress: req.ip ?? null, userAgent: req.headers['user-agent'] ?? null };
}

/** Customer support tickets — scoped to caller's org + own tickets. */
@Controller('support')
export class CustomerSupportController {
  constructor(private readonly service: SupportService) {}
  @Post('tickets') create(@Req() req: any, @Body() body: any) { return this.service.createTicket(req.user, body ?? {}); }
  @Get('tickets') list(@Req() req: any, @Query() q: any) { return this.service.listCustomerTickets(req.user, q ?? {}); }
  @Get('tickets/:id') get(@Req() req: any, @Param('id') id: string) { return this.service.getCustomerTicket(req.user, id); }
  @Post('tickets/:id/replies') reply(@Req() req: any, @Param('id') id: string, @Body() body: any) { return this.service.customerReply(req.user, id, body ?? {}); }
  @Post('tickets/:id/close') close(@Req() req: any, @Param('id') id: string) { return this.service.customerCloseReopen(req.user, id, 'close'); }
  @Post('tickets/:id/reopen') reopen(@Req() req: any, @Param('id') id: string) { return this.service.customerCloseReopen(req.user, id, 'reopen'); }
  @Post('tickets/:id/rating') rating(@Req() req: any, @Param('id') id: string, @Body() body: any) { return this.service.customerRating(req.user, id, body ?? {}); }
  @Get('tickets/:id/attachments/:attachmentId/signed-url')
  signedUrl(@Req() req: any, @Param('id') id: string, @Param('attachmentId') attachmentId: string) {
    return this.service.signedAttachmentUrl(req.user, id, attachmentId, false);
  }
  @Get('tickets/:id/attachments/:attachmentId/download')
  async download(@Req() req: any, @Param('id') id: string, @Param('attachmentId') attachmentId: string, @Res() res: Response) {
    const f = await this.service.downloadAttachment(req.user, id, attachmentId, false);
    res.setHeader('Content-Type', f.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${f.fileName.replace(/"/g, '')}"`);
    res.send(f.bytes);
  }
}

/** Platform support queue + support accounts — PlatformGuard only. */
@Controller('platform/support')
@UseGuards(PlatformGuard)
export class PlatformSupportController {
  constructor(private readonly service: SupportService) {}
  @Get('tickets') @PlatformAccessRequired('support:read') list(@Req() req: PlatformRequest, @Query() q: any) { return this.service.listPlatformTickets(actor(req), q ?? {}); }
  @Get('tickets/:id') @PlatformAccessRequired('support:read') get(@Req() req: PlatformRequest, @Param('id') id: string) { return this.service.getPlatformTicket(actor(req), id); }
  @Patch('tickets/:id') @PlatformAccessRequired('support:write') update(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) { return this.service.updatePlatformTicket(actor(req), id, body ?? {}); }
  @Post('tickets/:id/replies') @PlatformAccessRequired('support:write') reply(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) { return this.service.platformReply(actor(req), id, body ?? {}, false); }
  @Post('tickets/:id/notes') @PlatformAccessRequired('support:write') note(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) { return this.service.platformReply(actor(req), id, body ?? {}, true); }
  @Post('tickets/:id/escalate') @PlatformAccessRequired('support:write') escalate(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) { return this.service.updatePlatformTicket(actor(req), id, { escalation: body?.escalation, escalationReason: body?.reason }); }
  @Get('tickets/:id/attachments/:attachmentId/signed-url') @PlatformAccessRequired('support:read')
  signedUrl(@Param('id') id: string, @Param('attachmentId') attachmentId: string) {
    return this.service.signedAttachmentUrl(null, id, attachmentId, true);
  }
  @Get('tickets/:id/attachments/:attachmentId/download') @PlatformAccessRequired('support:read')
  async download(@Param('id') id: string, @Param('attachmentId') attachmentId: string, @Res() res: Response) {
    const f = await this.service.downloadAttachment(null, id, attachmentId, true);
    res.setHeader('Content-Type', f.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${f.fileName.replace(/"/g, '')}"`);
    res.send(f.bytes);
  }
  @Get('canned') @PlatformAccessRequired('support:read') canned() { return this.service.listCanned(); }
  @Post('canned') @PlatformAccessRequired('support:write') createCanned(@Req() req: PlatformRequest, @Body() body: any) { return this.service.createCanned(actor(req), body ?? {}); }
  @Patch('canned/:id') @PlatformAccessRequired('support:write') updateCanned(@Req() req: PlatformRequest, @Param('id') id: string, @Body() body: any) { return this.service.updateCanned(actor(req), id, body ?? {}); }
  @Get('accounts') @PlatformAccessRequired('support:accounts') accounts() { return this.service.listSupportAccounts(); }
  @Post('accounts') @PlatformAccessRequired('support:accounts') createAccount(@Req() req: PlatformRequest, @Body() body: any) { return this.service.createSupportAccount(actor(req), body ?? {}); }
  @Patch('accounts/:staffId') @PlatformAccessRequired('support:accounts') updateAccount(@Req() req: PlatformRequest, @Param('staffId') staffId: string, @Body() body: any) { return this.service.updateSupportAccount(actor(req), staffId, body ?? {}); }
}
