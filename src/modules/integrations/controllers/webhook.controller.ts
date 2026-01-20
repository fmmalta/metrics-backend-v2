import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  BadRequestException,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { IntegrationService } from '../services/integration.service';
import { validateWebhookSignature } from '../utils';

@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);
  private readonly verifyToken: string;
  private readonly appSecret: string;

  constructor(
    private readonly integrationService: IntegrationService,
    private readonly configService: ConfigService,
    @InjectQueue('meta')
    private readonly metaQueue: Queue,
  ) {
    this.verifyToken = this.configService.get<string>('META_VERIFY_TOKEN', '');
    this.appSecret = this.configService.get<string>('META_APP_SECRET', '');
  }

  @Get('meta')
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    if (mode === 'subscribe' && token === this.verifyToken) {
      this.logger.log('Webhook verified successfully');
      return challenge;
    }

    this.logger.warn('Webhook verification failed');
    throw new BadRequestException('Verification failed');
  }

  @Post('meta')
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() body: Record<string, unknown>,
    @Headers('x-hub-signature-256') signature: string,
  ): Promise<{ received: boolean }> {
    // Validate signature
    const rawBody = req.rawBody?.toString() || JSON.stringify(body);

    if (this.appSecret && signature) {
      const isValid = validateWebhookSignature(
        rawBody,
        signature,
        this.appSecret,
      );
      if (!isValid) {
        this.logger.warn('Invalid webhook signature');
        throw new BadRequestException('Invalid signature');
      }
    }

    // Extract event ID if available
    let externalEventId: string | undefined;
    const entries = body.entry as Array<{ id: string; time: number }>;
    if (entries?.[0]) {
      externalEventId = `${entries[0].id}_${entries[0].time}`;
    }

    try {
      // Save webhook event for audit
      const event = await this.integrationService.createWebhookEvent(
        'meta',
        body,
        undefined, // workspaceId will be determined during processing
        externalEventId,
      );

      // Enqueue processing job
      await this.metaQueue.add(
        'webhook:process',
        { webhookEventId: event.id },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 100,
          removeOnFail: 1000,
        },
      );

      this.logger.log(`Webhook event ${event.id} enqueued for processing`);
    } catch (error) {
      // Log but don't fail - we want to return 200 quickly
      this.logger.error('Failed to save webhook event', error);
    }

    // Return 200 quickly to acknowledge receipt
    return { received: true };
  }
}
