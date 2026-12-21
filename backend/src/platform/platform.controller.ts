import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PlatformService } from './platform.service';
import {
  PlatformAccessRequired,
  PlatformGuard,
  type PlatformRequest,
} from './platform.guard';
import type { PlatformActor } from './platform-audit';

/**
 * Platform admin API (plan §16.1, Phase 1 subset). Every route sits
 * behind PlatformGuard; organization roles grant nothing here.
 */
@Controller('platform')
@UseGuards(PlatformGuard)
export class PlatformController {
  constructor(private readonly service: PlatformService) {}

  private actor(req: PlatformRequest): PlatformActor {
    const staff = req.platformStaff!;
    return {
      userId: staff.userId,
      role: staff.role,
      ipAddress: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    };
  }

  @Get('me')
  @PlatformAccessRequired('read')
  me(@Req() req: PlatformRequest) {
    return this.service.me(req.platformStaff!);
  }

  @Get('dashboard')
  @PlatformAccessRequired('read')
  dashboard() {
    return this.service.dashboard();
  }

  @Get('organizations')
  @PlatformAccessRequired('read')
  organizations(
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.service.listOrganizations({ search, page, pageSize });
  }

  @Get('organizations/:id')
  @PlatformAccessRequired('read')
  organization(@Param('id') id: string) {
    return this.service.organizationDetail(id);
  }

  @Get('organizations/:id/notes')
  @PlatformAccessRequired('read')
  notes(@Param('id') id: string) {
    return this.service.listNotes(id);
  }

  @Post('organizations/:id/notes')
  @PlatformAccessRequired('notes:write')
  createNote(
    @Req() req: PlatformRequest,
    @Param('id') id: string,
    @Body() body: { body?: string; pinned?: boolean },
  ) {
    return this.service.createNote(this.actor(req), id, body ?? {});
  }

  @Get('staff')
  @PlatformAccessRequired('read')
  staff() {
    return this.service.listStaff();
  }

  @Post('staff')
  @PlatformAccessRequired('staff:manage')
  grantStaff(
    @Req() req: PlatformRequest,
    @Body()
    body: { email?: string; userId?: string; role?: string; reason?: string },
  ) {
    return this.service.grantStaff(this.actor(req), body ?? {});
  }

  @Patch('staff/:id')
  @PlatformAccessRequired('staff:manage')
  updateStaff(
    @Req() req: PlatformRequest,
    @Param('id') id: string,
    @Body() body: { role?: string; status?: string; reason?: string },
  ) {
    return this.service.updateStaff(this.actor(req), id, body ?? {});
  }

  @Get('audit')
  @PlatformAccessRequired('audit')
  audit(
    @Req() req: PlatformRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('action') action?: string,
    @Query('orgId') orgId?: string,
    @Query('actorUserId') actorUserId?: string,
  ) {
    return this.service.listAudit(this.actor(req), {
      page,
      pageSize,
      action,
      orgId,
      actorUserId,
    });
  }
}
