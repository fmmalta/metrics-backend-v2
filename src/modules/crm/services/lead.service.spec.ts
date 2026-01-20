/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { LeadService } from './lead.service';
import { Lead } from '../entities/lead.entity';
import { Stage } from '../entities/stage.entity';
import { Pipeline } from '../entities/pipeline.entity';
import { LeadStageHistory } from '../entities/lead-stage-history.entity';

describe('LeadService', () => {
  let service: LeadService;
  let mockQueryRunner: Partial<QueryRunner>;
  let mockDataSource: Partial<DataSource>;

  const workspaceId = 'workspace-uuid';
  const otherWorkspaceId = 'other-workspace-uuid';
  const userId = 'user-uuid';
  const pipelineId = 'pipeline-uuid';
  const stageId1 = 'stage-1-uuid';
  const stageId2 = 'stage-2-uuid';
  const leadId = 'lead-uuid';

  const mockLead: Partial<Lead> = {
    id: leadId,
    workspaceId,
    pipelineId,
    stageId: stageId1,
    firstName: 'John',
    lastName: 'Doe',
  };

  const mockStage: Partial<Stage> = {
    id: stageId2,
    pipelineId,
    name: 'Stage 2',
    position: 1,
    pipeline: {
      id: pipelineId,
      workspaceId,
    } as Pipeline,
  };

  const mockLeadRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockStageRepository = {
    findOne: jest.fn(),
  };

  const mockPipelineRepository = {
    findOne: jest.fn(),
  };

  const mockHistoryRepository = {
    create: jest.fn(),
    save: jest.fn(),
  };

  beforeEach(async () => {
    mockQueryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      manager: {
        findOne: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
      } as any,
    };

    mockDataSource = {
      createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeadService,
        {
          provide: getRepositoryToken(Lead),
          useValue: mockLeadRepository,
        },
        {
          provide: getRepositoryToken(Stage),
          useValue: mockStageRepository,
        },
        {
          provide: getRepositoryToken(Pipeline),
          useValue: mockPipelineRepository,
        },
        {
          provide: getRepositoryToken(LeadStageHistory),
          useValue: mockHistoryRepository,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
      ],
    }).compile();

    service = module.get<LeadService>(LeadService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('moveStage', () => {
    it('should successfully move a lead to a new stage', async () => {
      const manager = mockQueryRunner.manager as any;

      manager.findOne
        .mockResolvedValueOnce(mockLead)
        .mockResolvedValueOnce(mockStage);

      manager.create.mockReturnValue({
        leadId,
        fromStageId: stageId1,
        toStageId: stageId2,
        changedByUserId: userId,
      });

      manager.save
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ ...mockLead, stageId: stageId2 });

      const result = await service.moveStage(
        leadId,
        stageId2,
        userId,
        workspaceId,
      );

      expect(result.stageId).toBe(stageId2);
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should throw NotFoundException when lead is not found', async () => {
      const manager = mockQueryRunner.manager as any;
      manager.findOne.mockResolvedValueOnce(null);

      await expect(
        service.moveStage(leadId, stageId2, userId, workspaceId),
      ).rejects.toThrow(NotFoundException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should throw ForbiddenException when lead belongs to another workspace', async () => {
      const manager = mockQueryRunner.manager as any;
      manager.findOne.mockResolvedValueOnce({
        ...mockLead,
        workspaceId: otherWorkspaceId,
      });

      await expect(
        service.moveStage(leadId, stageId2, userId, workspaceId),
      ).rejects.toThrow(ForbiddenException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should throw BadRequestException when target stage is not found', async () => {
      const manager = mockQueryRunner.manager as any;
      manager.findOne
        .mockResolvedValueOnce(mockLead)
        .mockResolvedValueOnce(null);

      await expect(
        service.moveStage(leadId, stageId2, userId, workspaceId),
      ).rejects.toThrow(BadRequestException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should throw BadRequestException when target stage belongs to different pipeline', async () => {
      const manager = mockQueryRunner.manager as any;
      manager.findOne.mockResolvedValueOnce(mockLead).mockResolvedValueOnce({
        ...mockStage,
        pipelineId: 'different-pipeline-uuid',
      });

      await expect(
        service.moveStage(leadId, stageId2, userId, workspaceId),
      ).rejects.toThrow(BadRequestException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should throw ForbiddenException when target stage belongs to another workspace', async () => {
      const manager = mockQueryRunner.manager as any;
      manager.findOne.mockResolvedValueOnce(mockLead).mockResolvedValueOnce({
        ...mockStage,
        pipeline: {
          ...mockStage.pipeline,
          workspaceId: otherWorkspaceId,
        },
      });

      await expect(
        service.moveStage(leadId, stageId2, userId, workspaceId),
      ).rejects.toThrow(ForbiddenException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should return lead unchanged when moving to the same stage', async () => {
      const manager = mockQueryRunner.manager as any;
      manager.findOne
        .mockResolvedValueOnce({ ...mockLead, stageId: stageId1 })
        .mockResolvedValueOnce({ ...mockStage, id: stageId1 });

      const result = await service.moveStage(
        leadId,
        stageId1,
        userId,
        workspaceId,
      );

      expect(result.stageId).toBe(stageId1);
      expect(manager.save).not.toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });
  });
});
