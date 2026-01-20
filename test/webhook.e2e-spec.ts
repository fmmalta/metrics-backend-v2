/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import { WebhookController } from '../src/modules/integrations/controllers/webhook.controller';
import { IntegrationService } from '../src/modules/integrations/services/integration.service';
import { Integration } from '../src/modules/integrations/entities/integration.entity';
import { IntegrationAccount } from '../src/modules/integrations/entities/integration-account.entity';
import { WebhookEvent } from '../src/modules/integrations/entities/webhook-event.entity';

describe('WebhookController (e2e)', () => {
  let app: INestApplication<App>;

  const mockIntegrationRepository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockAccountRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
  };

  const mockWebhookEventRepository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
  };

  const mockQueue = {
    add: jest.fn(),
  };

  const verifyToken = 'test-verify-token';
  const appSecret = 'test-app-secret';

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [WebhookController],
      providers: [
        IntegrationService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: string) => {
              if (key === 'META_VERIFY_TOKEN') return verifyToken;
              if (key === 'META_APP_SECRET') return appSecret;
              return defaultValue;
            }),
          },
        },
        {
          provide: getRepositoryToken(Integration),
          useValue: mockIntegrationRepository,
        },
        {
          provide: getRepositoryToken(IntegrationAccount),
          useValue: mockAccountRepository,
        },
        {
          provide: getRepositoryToken(WebhookEvent),
          useValue: mockWebhookEventRepository,
        },
        {
          provide: getQueueToken('meta'),
          useValue: mockQueue,
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /webhooks/meta (Webhook Verification)', () => {
    it('should verify webhook with correct token', () => {
      const challenge = 'test-challenge-string';

      return request(app.getHttpServer())
        .get('/webhooks/meta')
        .query({
          'hub.mode': 'subscribe',
          'hub.verify_token': verifyToken,
          'hub.challenge': challenge,
        })
        .expect(200)
        .expect(challenge);
    });

    it('should reject webhook verification with wrong token', () => {
      return request(app.getHttpServer())
        .get('/webhooks/meta')
        .query({
          'hub.mode': 'subscribe',
          'hub.verify_token': 'wrong-token',
          'hub.challenge': 'test-challenge',
        })
        .expect(400);
    });

    it('should reject webhook verification with wrong mode', () => {
      return request(app.getHttpServer())
        .get('/webhooks/meta')
        .query({
          'hub.mode': 'unsubscribe',
          'hub.verify_token': verifyToken,
          'hub.challenge': 'test-challenge',
        })
        .expect(400);
    });
  });

  describe('POST /webhooks/meta (Webhook Receipt)', () => {
    const createSignature = (payload: string, secret: string): string => {
      return `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;
    };

    const samplePayload = {
      object: 'page',
      entry: [
        {
          id: '123456789',
          time: 1234567890,
          messaging: [
            {
              sender: { id: '111111111' },
              recipient: { id: '123456789' },
              timestamp: 1234567890,
              message: {
                mid: 'mid.1234567890',
                text: 'Hello!',
              },
            },
          ],
        },
      ],
    };

    beforeEach(() => {
      mockWebhookEventRepository.create.mockReturnValue({
        id: 'event-uuid',
        provider: 'meta',
        payload: samplePayload,
        status: 'pending',
      });
      mockWebhookEventRepository.save.mockResolvedValue({
        id: 'event-uuid',
        provider: 'meta',
        payload: samplePayload,
        status: 'pending',
      });
    });

    it('should accept webhook with valid signature', async () => {
      const payloadString = JSON.stringify(samplePayload);
      const signature = createSignature(payloadString, appSecret);

      const response = await request(app.getHttpServer())
        .post('/webhooks/meta')
        .set('Content-Type', 'application/json')
        .set('x-hub-signature-256', signature)
        .send(samplePayload)
        .expect(200);

      expect(response.body).toEqual({ received: true });
      expect(mockWebhookEventRepository.create).toHaveBeenCalled();
      expect(mockQueue.add).toHaveBeenCalledWith(
        'webhook:process',
        { webhookEventId: 'event-uuid' },
        expect.any(Object),
      );
    });

    it('should reject webhook with invalid signature', async () => {
      const wrongSignature = createSignature(JSON.stringify(samplePayload), 'wrong-secret');

      return request(app.getHttpServer())
        .post('/webhooks/meta')
        .set('Content-Type', 'application/json')
        .set('x-hub-signature-256', wrongSignature)
        .send(samplePayload)
        .expect(400);
    });

    it('should accept webhook without signature when app secret is not configured', async () => {
      // Recreate app with no secret
      await app.close();

      const moduleFixture: TestingModule = await Test.createTestingModule({
        controllers: [WebhookController],
        providers: [
          IntegrationService,
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn((key: string, defaultValue?: string) => {
                if (key === 'META_VERIFY_TOKEN') return verifyToken;
                if (key === 'META_APP_SECRET') return ''; // No secret
                return defaultValue;
              }),
            },
          },
          {
            provide: getRepositoryToken(Integration),
            useValue: mockIntegrationRepository,
          },
          {
            provide: getRepositoryToken(IntegrationAccount),
            useValue: mockAccountRepository,
          },
          {
            provide: getRepositoryToken(WebhookEvent),
            useValue: mockWebhookEventRepository,
          },
          {
            provide: getQueueToken('meta'),
            useValue: mockQueue,
          },
        ],
      }).compile();

      app = moduleFixture.createNestApplication();
      await app.init();

      const response = await request(app.getHttpServer())
        .post('/webhooks/meta')
        .set('Content-Type', 'application/json')
        .send(samplePayload)
        .expect(200);

      expect(response.body).toEqual({ received: true });
    });

    it('should extract external event ID from payload', async () => {
      const payloadString = JSON.stringify(samplePayload);
      const signature = createSignature(payloadString, appSecret);

      await request(app.getHttpServer())
        .post('/webhooks/meta')
        .set('Content-Type', 'application/json')
        .set('x-hub-signature-256', signature)
        .send(samplePayload)
        .expect(200);

      expect(mockWebhookEventRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          externalEventId: '123456789_1234567890',
        }),
      );
    });

    it('should enqueue webhook processing job with correct options', async () => {
      const payloadString = JSON.stringify(samplePayload);
      const signature = createSignature(payloadString, appSecret);

      await request(app.getHttpServer())
        .post('/webhooks/meta')
        .set('Content-Type', 'application/json')
        .set('x-hub-signature-256', signature)
        .send(samplePayload)
        .expect(200);

      expect(mockQueue.add).toHaveBeenCalledWith(
        'webhook:process',
        { webhookEventId: 'event-uuid' },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 100,
          removeOnFail: 1000,
        },
      );
    });

    it('should return 200 even if saving webhook event fails', async () => {
      const payloadString = JSON.stringify(samplePayload);
      const signature = createSignature(payloadString, appSecret);

      mockWebhookEventRepository.save.mockRejectedValue(new Error('Database error'));

      const response = await request(app.getHttpServer())
        .post('/webhooks/meta')
        .set('Content-Type', 'application/json')
        .set('x-hub-signature-256', signature)
        .send(samplePayload)
        .expect(200);

      // Should still return success to acknowledge receipt
      expect(response.body).toEqual({ received: true });
    });
  });
});
