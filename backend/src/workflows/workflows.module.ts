import { Module, forwardRef } from '@nestjs/common';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';
import { WorkflowEngineService } from './workflow-engine.service';
import { SharesModule } from '../shares/shares.module';
import { CustomFunctionExecutor } from './custom-function.executor';
import { ConnectionsModule } from '../connections/connections.module';
import { TemplatesModule } from '../templates/templates.module';
import { OfficeEmailModule } from '../office-email/office-email.module';
import { CloudImportModule } from '../cloud-import/cloud-import.module';
import { MetadataModule } from '../metadata/metadata.module';
@Module({ imports: [SharesModule, ConnectionsModule, OfficeEmailModule, forwardRef(() => TemplatesModule), forwardRef(() => CloudImportModule), forwardRef(() => MetadataModule)], controllers: [WorkflowsController], providers: [WorkflowsService, WorkflowEngineService, CustomFunctionExecutor], exports: [WorkflowEngineService, WorkflowsService] })
export class WorkflowsModule {}
