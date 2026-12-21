import { Module } from '@nestjs/common';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';
import { PlatformGuard } from './platform.guard';
import { PlatformBootstrapService } from './platform-bootstrap.service';
import { CustomerSupportController, PlatformSupportController } from './support.controller';
import { SupportService } from './support.service';

@Module({
  controllers: [PlatformController, PlatformSupportController, CustomerSupportController],
  providers: [PlatformService, PlatformGuard, PlatformBootstrapService, SupportService],
})
export class PlatformModule {}
