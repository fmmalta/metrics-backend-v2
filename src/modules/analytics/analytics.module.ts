import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalyticsEvent } from './entities/analytics-event.entity';
import { AnalyticsService } from './services/analytics.service';
import { AnalyticsController } from './controllers/analytics.controller';
import { ANALYTICS_TRACKER } from './interfaces/analytics-tracker.interface';
import { CrmModule } from '../crm/crm.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AnalyticsEvent]),
    forwardRef(() => CrmModule),
  ],
  providers: [
    AnalyticsService,
    {
      provide: ANALYTICS_TRACKER,
      useExisting: AnalyticsService,
    },
  ],
  controllers: [AnalyticsController],
  exports: [AnalyticsService, ANALYTICS_TRACKER],
})
export class AnalyticsModule {}
