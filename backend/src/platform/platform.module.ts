import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';
import { PlatformGuard } from './platform.guard';
import { PlatformBootstrapService } from './platform-bootstrap.service';
import { CustomerSupportController, PlatformSupportController } from './support.controller';
import { SupportService } from './support.service';
import { BillingService } from './billing.service';
import {
  OrgBillingController,
  PlatformBillingController,
  PublicPricingController,
} from './billing.controller';
import { StorageModule } from '../storage/storage.module';
import {
  MalwareScanHook,
  PlatformAttachmentService,
} from './platform-attachment.service';
import { UsageService } from './usage.service';
import { PaymentsService } from './payments.service';
import { PlatformOpsService } from './platform-ops.service';
import {
  CustomerOpsController,
  PlatformOperationsController,
} from './platform-ops.controller';
import { MaintenanceGuard } from './maintenance.guard';

@Module({
  imports: [StorageModule],
  controllers: [
    PlatformController,
    PlatformSupportController,
    CustomerSupportController,
    PublicPricingController,
    OrgBillingController,
    PlatformBillingController,
    PlatformOperationsController,
    CustomerOpsController,
  ],
  providers: [
    PlatformService,
    PlatformGuard,
    PlatformBootstrapService,
    SupportService,
    BillingService,
    MalwareScanHook,
    PlatformAttachmentService,
    UsageService,
    PaymentsService,
    PlatformOpsService,
    // Maintenance enforcement runs after JwtAuthGuard (module order).
    { provide: APP_GUARD, useClass: MaintenanceGuard },
  ],
  exports: [BillingService, UsageService, PlatformAttachmentService],
})
export class PlatformModule {}
