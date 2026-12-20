import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { AiService } from './ai.service';
import type { OfficeAiRequest } from './office-ai';

/**
 * All routes sit behind the global JwtAuthGuard (APP_GUARD in AuthModule);
 * there is deliberately no @Public() here. Tenant isolation comes from the
 * access-token org claim, and file-scoped requests are permission-checked
 * in AiService.
 */
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  /** Office AI assistant: generative with a configured provider, structured local mode otherwise. */
  @Post('office')
  officeAssistant(@CurrentUser() user: AccessTokenPayload, @Body() body: OfficeAiRequest) {
    return this.ai.officeAssistant(user, body ?? {});
  }

  /** Mode / providerConfigured / model name only — never the API key or base URL. */
  @Get('office/status')
  officeStatus() {
    return this.ai.officeStatus();
  }

  @Get('files/:fileId/insights')
  fileInsights(@CurrentUser() user: AccessTokenPayload, @Param('fileId') fileId: string) {
    return this.ai.fileInsights(user, fileId);
  }
}
