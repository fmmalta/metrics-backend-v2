import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Pipeline } from './entities/pipeline.entity';
import { Stage } from './entities/stage.entity';
import { Lead } from './entities/lead.entity';
import { LeadStageHistory } from './entities/lead-stage-history.entity';
import { PipelineService } from './services/pipeline.service';
import { StageService } from './services/stage.service';
import { LeadService } from './services/lead.service';
import { CrmController } from './controllers/crm.controller';
import { AnalyticsModule } from '../analytics/analytics.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Pipeline, Stage, Lead, LeadStageHistory]),
    forwardRef(() => AnalyticsModule),
  ],
  providers: [PipelineService, StageService, LeadService],
  controllers: [CrmController],
  exports: [PipelineService, StageService, LeadService, TypeOrmModule],
})
export class CrmModule {}
