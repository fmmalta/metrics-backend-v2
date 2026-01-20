import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { Integration } from './entities/integration.entity';
import { IntegrationAccount } from './entities/integration-account.entity';
import { WebhookEvent } from './entities/webhook-event.entity';
import { IntegrationService } from './services/integration.service';
import { MetaService } from './services/meta.service';
import { MetaGraphClient } from './clients/meta-graph.client';
import { MetaController } from './controllers/meta.controller';
import { WebhookController } from './controllers/webhook.controller';
import { MetaProcessor } from './processors/meta.processor';
import { InboxModule } from '../inbox/inbox.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Integration, IntegrationAccount, WebhookEvent]),
    BullModule.registerQueue({
      name: 'meta',
    }),
    ConfigModule,
    InboxModule,
  ],
  providers: [IntegrationService, MetaService, MetaGraphClient, MetaProcessor],
  controllers: [MetaController, WebhookController],
  exports: [IntegrationService, MetaService],
})
export class IntegrationsModule {}
