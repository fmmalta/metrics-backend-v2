/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/unbound-method */
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IntegrationService } from '../integration.service';
import { Integration } from '../../entities/integration.entity';
import { IntegrationAccount } from '../../entities/integration-account.entity';
import { WebhookEvent } from '../../entities/webhook-event.entity';
import { hashPayload } from '../../utils';

describe('IntegrationService', () => {
  let service: IntegrationService;
  let webhookEventRepository: jest.Mocked<Repository<WebhookEvent>>;

  const mockIntegrationRepository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockAccountRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockWebhookEventRepository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IntegrationService,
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
      ],
    }).compile();

    service = module.get<IntegrationService>(IntegrationService);
    webhookEventRepository = mockWebhookEventRepository as any;
  });

  describe('createWebhookEvent', () => {
    const provider = 'meta';
    const payload = { entry: [{ id: '123', time: 1234567890 }] };
    const workspaceId = '123e4567-e89b-12d3-a456-426614174000';
    const externalEventId = '123_1234567890';

    it('should create a new webhook event', async () => {
      const expectedEvent = {
        id: 'event-uuid',
        provider,
        payload,
        workspaceId,
        externalEventId,
        payloadHash: hashPayload(payload),
        status: 'pending',
      };

      webhookEventRepository.create.mockReturnValue(expectedEvent as any);
      webhookEventRepository.save.mockResolvedValue(expectedEvent as any);

      const result = await service.createWebhookEvent(
        provider,
        payload,
        workspaceId,
        externalEventId,
      );

      expect(result).toEqual(expectedEvent);
      expect(webhookEventRepository.create).toHaveBeenCalledWith({
        provider,
        payload,
        workspaceId,
        externalEventId,
        payloadHash: expect.any(String),
        status: 'pending',
      });
      expect(webhookEventRepository.save).toHaveBeenCalled();
    });

    it('should deduplicate by payload hash when no externalEventId is provided', async () => {
      const existingEvent = {
        id: 'existing-event-uuid',
        provider,
        payload,
        payloadHash: hashPayload(payload),
        status: 'pending',
      };

      webhookEventRepository.findOne.mockResolvedValue(existingEvent as any);

      const result = await service.createWebhookEvent(provider, payload);

      expect(result).toEqual(existingEvent);
      expect(webhookEventRepository.findOne).toHaveBeenCalledWith({
        where: { provider, payloadHash: hashPayload(payload) },
      });
      expect(webhookEventRepository.create).not.toHaveBeenCalled();
      expect(webhookEventRepository.save).not.toHaveBeenCalled();
    });

    it('should create new event when payload hash does not exist', async () => {
      const newPayload = { entry: [{ id: '456', time: 1234567899 }] };
      const expectedEvent = {
        id: 'new-event-uuid',
        provider,
        payload: newPayload,
        workspaceId: null,
        externalEventId: null,
        payloadHash: hashPayload(newPayload),
        status: 'pending',
      };

      webhookEventRepository.findOne.mockResolvedValue(null);
      webhookEventRepository.create.mockReturnValue(expectedEvent as any);
      webhookEventRepository.save.mockResolvedValue(expectedEvent as any);

      const result = await service.createWebhookEvent(provider, newPayload);

      expect(result).toEqual(expectedEvent);
      expect(webhookEventRepository.findOne).toHaveBeenCalled();
      expect(webhookEventRepository.create).toHaveBeenCalled();
      expect(webhookEventRepository.save).toHaveBeenCalled();
    });

    it('should NOT check for duplicates when externalEventId is provided', async () => {
      const expectedEvent = {
        id: 'event-uuid',
        provider,
        payload,
        workspaceId,
        externalEventId,
        payloadHash: hashPayload(payload),
        status: 'pending',
      };

      webhookEventRepository.create.mockReturnValue(expectedEvent as any);
      webhookEventRepository.save.mockResolvedValue(expectedEvent as any);

      await service.createWebhookEvent(
        provider,
        payload,
        workspaceId,
        externalEventId,
      );

      // Should NOT call findOne when externalEventId is provided
      expect(webhookEventRepository.findOne).not.toHaveBeenCalled();
    });

    it('should handle null workspaceId correctly', async () => {
      const expectedEvent = {
        id: 'event-uuid',
        provider,
        payload,
        workspaceId: null,
        externalEventId: null,
        payloadHash: hashPayload(payload),
        status: 'pending',
      };

      webhookEventRepository.findOne.mockResolvedValue(null);
      webhookEventRepository.create.mockReturnValue(expectedEvent as any);
      webhookEventRepository.save.mockResolvedValue(expectedEvent as any);

      const result = await service.createWebhookEvent(provider, payload);

      expect(result.workspaceId).toBeNull();
      expect(webhookEventRepository.create).toHaveBeenCalledWith({
        provider,
        payload,
        workspaceId: null,
        externalEventId: null,
        payloadHash: expect.any(String),
        status: 'pending',
      });
    });
  });

  describe('updateWebhookEventStatus', () => {
    it('should update status to processed', async () => {
      const eventId = 'event-uuid';

      await service.updateWebhookEventStatus(eventId, 'processed');

      expect(webhookEventRepository.update).toHaveBeenCalledWith(eventId, {
        status: 'processed',
        processedAt: expect.any(Date),
        error: null,
      });
    });

    it('should update status to failed with error message', async () => {
      const eventId = 'event-uuid';
      const errorMessage = 'Processing failed';

      await service.updateWebhookEventStatus(eventId, 'failed', errorMessage);

      expect(webhookEventRepository.update).toHaveBeenCalledWith(eventId, {
        status: 'failed',
        processedAt: expect.any(Date),
        error: errorMessage,
      });
    });
  });
});
