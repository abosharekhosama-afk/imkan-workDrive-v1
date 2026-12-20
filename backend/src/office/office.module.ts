import { Module, forwardRef } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { StorageModule } from '../storage/storage.module';
import { OfficeController } from './office.controller';
import { OfficeService } from './office.service';
import { OfficeCollaborationService } from './office-collaboration.service';
import { OfficeConversionService } from './office-conversion.service';
import { OfficeAutomationSchedulerService } from './office-automation-scheduler.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { DlpModule } from '../dlp/dlp.module';

@Module({
  imports: [forwardRef(() => FilesModule), PermissionsModule, StorageModule, NotificationsModule, forwardRef(() => WorkflowsModule), DlpModule],
  controllers: [OfficeController],
  providers: [OfficeService, OfficeConversionService, OfficeCollaborationService, OfficeAutomationSchedulerService],
  exports: [OfficeService, OfficeConversionService, OfficeAutomationSchedulerService],
})
export class OfficeModule {}
