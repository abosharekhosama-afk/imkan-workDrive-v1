import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { OfficeModule } from '../office/office.module';
import { AuditModule } from '../audit/audit.module';

// PrismaModule and PermissionsModule are global; OfficeModule provides the
// file-access path and AuditModule the audit-log writer.
@Module({
  imports: [OfficeModule, AuditModule],
  controllers: [AiController],
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
