import { Module } from '@nestjs/common';
import { QuotaController } from './quota.controller';
import { QuotaService } from './quota.service';
import { PlatformModule } from '../platform/platform.module';

@Module({ imports: [PlatformModule], controllers: [QuotaController], providers: [QuotaService], exports: [QuotaService] })
export class QuotaModule {}
