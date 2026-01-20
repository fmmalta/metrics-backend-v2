/* eslint-disable @typescript-eslint/no-unsafe-assignment */

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Between } from 'typeorm';
import { AnalyticsService } from './analytics.service';
import { AnalyticsEvent } from '../entities/analytics-event.entity';
import { Lead } from '../../crm/entities/lead.entity';
import { Stage } from '../../crm/entities/stage.entity';
import { LeadStageHistory } from '../../crm/entities/lead-stage-history.entity';

describe('AnalyticsService', () => {
  let service: AnalyticsService;

  const workspaceId = 'workspace-uuid';
  const from = new Date('2024-01-01');
  const to = new Date('2024-01-31');

  const mockEventRepository = {
    create: jest.fn(),
    save: jest.fn(),
    count: jest.fn(),
    query: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const mockLeadRepository = {
    createQueryBuilder: jest.fn(),
  };

  const mockStageRepository = {
    find: jest.fn(),
  };

  const mockHistoryRepository = {
    find: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        {
          provide: getRepositoryToken(AnalyticsEvent),
          useValue: mockEventRepository,
        },
        {
          provide: getRepositoryToken(Lead),
          useValue: mockLeadRepository,
        },
        {
          provide: getRepositoryToken(Stage),
          useValue: mockStageRepository,
        },
        {
          provide: getRepositoryToken(LeadStageHistory),
          useValue: mockHistoryRepository,
        },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
    eventRepository = module.get(getRepositoryToken(AnalyticsEvent));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('track', () => {
    it('should create and save an analytics event', async () => {
      const dto = {
        type: 'lead_created' as const,
        entityType: 'lead' as const,
        entityId: 'lead-uuid',
        payload: { firstName: 'John' },
      };

      const expectedEvent = {
        id: 'event-uuid',
        workspaceId,
        ...dto,
        occurredAt: expect.any(Date),
        createdAt: new Date(),
      };

      mockEventRepository.create.mockReturnValue(expectedEvent);
      mockEventRepository.save.mockResolvedValue(expectedEvent);

      const result = await service.track(dto, workspaceId);

      expect(mockEventRepository.create).toHaveBeenCalledWith({
        workspaceId,
        type: dto.type,
        entityType: dto.entityType,
        entityId: dto.entityId,
        occurredAt: expect.any(Date),
        payload: dto.payload,
      });
      expect(mockEventRepository.save).toHaveBeenCalledWith(expectedEvent);
      expect(result).toEqual(expectedEvent);
    });
  });

  describe('countEvents', () => {
    it('should count lead_created events in date range', async () => {
      mockEventRepository.count.mockResolvedValue(5);

      const result = await service.countEvents(
        workspaceId,
        'lead_created',
        from,
        to,
      );

      expect(mockEventRepository.count).toHaveBeenCalledWith({
        where: {
          workspaceId,
          type: 'lead_created',
          occurredAt: Between(from, to),
        },
      });
      expect(result).toBe(5);
    });

    it('should count lead_stage_moved events in date range', async () => {
      mockEventRepository.count.mockResolvedValue(10);

      const result = await service.countEvents(
        workspaceId,
        'lead_stage_moved',
        from,
        to,
      );

      expect(mockEventRepository.count).toHaveBeenCalledWith({
        where: {
          workspaceId,
          type: 'lead_stage_moved',
          occurredAt: Between(from, to),
        },
      });
      expect(result).toBe(10);
    });

    it('should return 0 when no events exist', async () => {
      mockEventRepository.count.mockResolvedValue(0);

      const result = await service.countEvents(
        workspaceId,
        'lead_created',
        from,
        to,
      );

      expect(result).toBe(0);
    });
  });

  describe('trackLeadCreated', () => {
    it('should track a lead_created event with correct payload', async () => {
      const payload = {
        leadId: 'lead-uuid',
        pipelineId: 'pipeline-uuid',
        stageId: 'stage-uuid',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };

      mockEventRepository.create.mockReturnValue({});
      mockEventRepository.save.mockResolvedValue({});

      await service.trackLeadCreated(workspaceId, payload);

      expect(mockEventRepository.create).toHaveBeenCalledWith({
        workspaceId,
        type: 'lead_created',
        entityType: 'lead',
        entityId: payload.leadId,
        occurredAt: expect.any(Date),
        payload,
      });
    });
  });

  describe('trackLeadStageMoved', () => {
    it('should track a lead_stage_moved event with correct payload', async () => {
      const payload = {
        leadId: 'lead-uuid',
        pipelineId: 'pipeline-uuid',
        fromStageId: 'stage-1-uuid',
        toStageId: 'stage-2-uuid',
      };

      mockEventRepository.create.mockReturnValue({});
      mockEventRepository.save.mockResolvedValue({});

      await service.trackLeadStageMoved(workspaceId, payload);

      expect(mockEventRepository.create).toHaveBeenCalledWith({
        workspaceId,
        type: 'lead_stage_moved',
        entityType: 'lead',
        entityId: payload.leadId,
        occurredAt: expect.any(Date),
        payload,
      });
    });
  });

  describe('getOverview', () => {
    it('should return overview with correct structure', async () => {
      // Mock all count operations
      mockEventRepository.count
        .mockResolvedValueOnce(5) // conversation_started
        .mockResolvedValueOnce(100) // message_received
        .mockResolvedValueOnce(80) // message_sent
        .mockResolvedValueOnce(15) // lead_created
        .mockResolvedValueOnce(30); // lead_stage_moved

      // Mock FRT query
      mockEventRepository.query.mockResolvedValueOnce([{ avg_frt: '120.5' }]);

      // Mock ART query
      mockEventRepository.query.mockResolvedValueOnce([{ avg_art: '60.25' }]);

      // Mock leadsByStage query
      const mockQueryBuilder = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        addGroupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([
          { stageId: 'stage-1', stageName: 'New', count: '10' },
          { stageId: 'stage-2', stageName: 'In Progress', count: '5' },
        ]),
      };
      mockLeadRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder);

      // Mock avgStageTime query
      mockEventRepository.query.mockResolvedValueOnce([
        { avg_stage_time: '86400' },
      ]);

      const result = await service.getOverview(workspaceId, from, to);

      expect(result).toHaveProperty('range');
      expect(result.range.from).toBe('2024-01-01');
      expect(result.range.to).toBe('2024-01-31');

      expect(result).toHaveProperty('inbox');
      expect(result.inbox.conversationsNew).toBe(5);
      expect(result.inbox.messagesIn).toBe(100);
      expect(result.inbox.messagesOut).toBe(80);
      expect(result.inbox.frtAvgSeconds).toBe(120.5);
      expect(result.inbox.artAvgSeconds).toBe(60.25);

      expect(result).toHaveProperty('crm');
      expect(result.crm.leadsCreated).toBe(15);
      expect(result.crm.stageMoves).toBe(30);
      expect(result.crm.leadsByStage).toHaveLength(2);
      expect(result.crm.leadsByStage[0]).toEqual({
        stageId: 'stage-1',
        stageName: 'New',
        count: 10,
      });
      expect(result.crm.avgStageTimeSeconds).toBe(86400);
    });

    it('should return null for FRT when no data exists', async () => {
      mockEventRepository.count.mockResolvedValue(0);
      mockEventRepository.query.mockResolvedValue([{ avg_frt: null }]);

      const mockQueryBuilder = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        addGroupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      };
      mockLeadRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder);

      const result = await service.getOverview(workspaceId, from, to);

      expect(result.inbox.frtAvgSeconds).toBeNull();
    });
  });
});
