/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AnalyticsEvent } from '../src/modules/analytics/entities/analytics-event.entity';
import { Pipeline } from '../src/modules/crm/entities/pipeline.entity';
import { Stage } from '../src/modules/crm/entities/stage.entity';
import { Lead } from '../src/modules/crm/entities/lead.entity';
import type { AuthenticatedUser } from '../src/common/interfaces/user.interface';

describe('Analytics Controller (e2e)', () => {
  let app: INestApplication<App>;
  let eventRepository: Repository<AnalyticsEvent>;
  let pipelineRepository: Repository<Pipeline>;
  let stageRepository: Repository<Stage>;
  let leadRepository: Repository<Lead>;

  const testUser: AuthenticatedUser = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    workspaceId: '550e8400-e29b-41d4-a716-446655440001',
  };

  const otherWorkspaceId = '550e8400-e29b-41d4-a716-446655440099';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    // Mock auth middleware to inject test user
    app.use((req: any, _res: any, next: any) => {
      req.user = testUser;
      next();
    });

    await app.init();

    eventRepository = moduleFixture.get<Repository<AnalyticsEvent>>(
      getRepositoryToken(AnalyticsEvent),
    );
    pipelineRepository = moduleFixture.get<Repository<Pipeline>>(
      getRepositoryToken(Pipeline),
    );
    stageRepository = moduleFixture.get<Repository<Stage>>(
      getRepositoryToken(Stage),
    );
    leadRepository = moduleFixture.get<Repository<Lead>>(
      getRepositoryToken(Lead),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Clean up test data
    await eventRepository.delete({ workspaceId: testUser.workspaceId });
    await eventRepository.delete({ workspaceId: otherWorkspaceId });
    await leadRepository.delete({ workspaceId: testUser.workspaceId });
    await stageRepository
      .createQueryBuilder()
      .delete()
      .from(Stage)
      .where(
        'pipelineId IN (SELECT id FROM pipelines WHERE "workspaceId" = :workspaceId)',
        { workspaceId: testUser.workspaceId },
      )
      .execute();
    await pipelineRepository.delete({ workspaceId: testUser.workspaceId });
  });

  describe('POST /analytics/events', () => {
    it('should create an analytics event', async () => {
      const dto = {
        type: 'lead_created',
        entityType: 'lead',
        entityId: '550e8400-e29b-41d4-a716-446655440010',
        payload: { firstName: 'John', lastName: 'Doe' },
      };

      const response = await request(app.getHttpServer())
        .post('/analytics/events')
        .send(dto)
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.workspaceId).toBe(testUser.workspaceId);
      expect(response.body.type).toBe(dto.type);
      expect(response.body.entityType).toBe(dto.entityType);
      expect(response.body.entityId).toBe(dto.entityId);
      expect(response.body.payload).toEqual(dto.payload);
    });

    it('should reject invalid event type', async () => {
      const dto = {
        type: 'invalid_type',
        entityType: 'lead',
        entityId: '550e8400-e29b-41d4-a716-446655440010',
      };

      await request(app.getHttpServer())
        .post('/analytics/events')
        .send(dto)
        .expect(400);
    });
  });

  describe('GET /analytics/overview', () => {
    it('should return overview with correct structure', async () => {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Create some test events
      await eventRepository.save([
        {
          workspaceId: testUser.workspaceId,
          type: 'lead_created',
          entityType: 'lead',
          entityId: '550e8400-e29b-41d4-a716-446655440010',
          occurredAt: now,
          payload: {},
        },
        {
          workspaceId: testUser.workspaceId,
          type: 'lead_created',
          entityType: 'lead',
          entityId: '550e8400-e29b-41d4-a716-446655440011',
          occurredAt: now,
          payload: {},
        },
        {
          workspaceId: testUser.workspaceId,
          type: 'lead_stage_moved',
          entityType: 'lead',
          entityId: '550e8400-e29b-41d4-a716-446655440010',
          occurredAt: now,
          payload: {},
        },
      ]);

      const response = await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({
          from: from.toISOString().split('T')[0],
          to: to.toISOString().split('T')[0],
        })
        .expect(200);

      expect(response.body).toHaveProperty('range');
      expect(response.body.range).toHaveProperty('from');
      expect(response.body.range).toHaveProperty('to');

      expect(response.body).toHaveProperty('inbox');
      expect(response.body.inbox).toHaveProperty('conversationsNew');
      expect(response.body.inbox).toHaveProperty('messagesIn');
      expect(response.body.inbox).toHaveProperty('messagesOut');
      expect(response.body.inbox).toHaveProperty('frtAvgSeconds');
      expect(response.body.inbox).toHaveProperty('artAvgSeconds');

      expect(response.body).toHaveProperty('crm');
      expect(response.body.crm).toHaveProperty('leadsCreated');
      expect(response.body.crm).toHaveProperty('stageMoves');
      expect(response.body.crm).toHaveProperty('leadsByStage');
      expect(response.body.crm).toHaveProperty('avgStageTimeSeconds');

      expect(response.body.crm.leadsCreated).toBe(2);
      expect(response.body.crm.stageMoves).toBe(1);
    });

    it('should count events correctly', async () => {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Create 5 lead_created events
      for (let i = 0; i < 5; i++) {
        await eventRepository.save({
          workspaceId: testUser.workspaceId,
          type: 'lead_created',
          entityType: 'lead',
          entityId: `550e8400-e29b-41d4-a716-4466554400${10 + i}`,
          occurredAt: now,
          payload: {},
        });
      }

      // Create 3 lead_stage_moved events
      for (let i = 0; i < 3; i++) {
        await eventRepository.save({
          workspaceId: testUser.workspaceId,
          type: 'lead_stage_moved',
          entityType: 'lead',
          entityId: `550e8400-e29b-41d4-a716-4466554400${10 + i}`,
          occurredAt: now,
          payload: {},
        });
      }

      const response = await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({
          from: from.toISOString().split('T')[0],
          to: to.toISOString().split('T')[0],
        })
        .expect(200);

      expect(response.body.crm.leadsCreated).toBe(5);
      expect(response.body.crm.stageMoves).toBe(3);
    });

    it('should not include events from other workspaces', async () => {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Create events for test user's workspace
      await eventRepository.save({
        workspaceId: testUser.workspaceId,
        type: 'lead_created',
        entityType: 'lead',
        entityId: '550e8400-e29b-41d4-a716-446655440010',
        occurredAt: now,
        payload: {},
      });

      // Create events for another workspace
      await eventRepository.save({
        workspaceId: otherWorkspaceId,
        type: 'lead_created',
        entityType: 'lead',
        entityId: '550e8400-e29b-41d4-a716-446655440020',
        occurredAt: now,
        payload: {},
      });

      const response = await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({
          from: from.toISOString().split('T')[0],
          to: to.toISOString().split('T')[0],
        })
        .expect(200);

      // Should only count the event from test user's workspace
      expect(response.body.crm.leadsCreated).toBe(1);
    });

    it('should filter events by date range', async () => {
      const now = new Date();
      const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15);
      const thisMonth = new Date(now.getFullYear(), now.getMonth(), 15);

      // Event from last month
      await eventRepository.save({
        workspaceId: testUser.workspaceId,
        type: 'lead_created',
        entityType: 'lead',
        entityId: '550e8400-e29b-41d4-a716-446655440010',
        occurredAt: lastMonth,
        payload: {},
      });

      // Event from this month
      await eventRepository.save({
        workspaceId: testUser.workspaceId,
        type: 'lead_created',
        entityType: 'lead',
        entityId: '550e8400-e29b-41d4-a716-446655440011',
        occurredAt: thisMonth,
        payload: {},
      });

      // Query only this month
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      const response = await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({
          from: from.toISOString().split('T')[0],
          to: to.toISOString().split('T')[0],
        })
        .expect(200);

      // Should only count this month's event
      expect(response.body.crm.leadsCreated).toBe(1);
    });

    it('should return leadsByStage from lead table', async () => {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Create pipeline and stages
      const pipeline = await pipelineRepository.save({
        workspaceId: testUser.workspaceId,
        name: 'Test Pipeline',
      });

      const stage1 = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'New',
        position: 0,
      });

      const stage2 = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'In Progress',
        position: 1,
      });

      // Create leads in different stages
      await leadRepository.save([
        {
          workspaceId: testUser.workspaceId,
          pipelineId: pipeline.id,
          stageId: stage1.id,
          firstName: 'Lead 1',
          source: 'manual',
          tagsJson: [],
        },
        {
          workspaceId: testUser.workspaceId,
          pipelineId: pipeline.id,
          stageId: stage1.id,
          firstName: 'Lead 2',
          source: 'manual',
          tagsJson: [],
        },
        {
          workspaceId: testUser.workspaceId,
          pipelineId: pipeline.id,
          stageId: stage2.id,
          firstName: 'Lead 3',
          source: 'manual',
          tagsJson: [],
        },
      ]);

      const response = await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({
          from: from.toISOString().split('T')[0],
          to: to.toISOString().split('T')[0],
        })
        .expect(200);

      expect(response.body.crm.leadsByStage).toHaveLength(2);

      const newStage = response.body.crm.leadsByStage.find(
        (s: any) => s.stageName === 'New',
      );
      const inProgressStage = response.body.crm.leadsByStage.find(
        (s: any) => s.stageName === 'In Progress',
      );

      expect(newStage.count).toBe(2);
      expect(inProgressStage.count).toBe(1);
    });

    it('should require from and to query parameters', async () => {
      await request(app.getHttpServer()).get('/analytics/overview').expect(400);

      await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({ from: '2024-01-01' })
        .expect(400);

      await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({ to: '2024-01-31' })
        .expect(400);
    });
  });

  describe('CRM Integration - Auto Event Tracking', () => {
    it('should track lead_created event when creating a lead via CRM', async () => {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Create pipeline and stage first
      const pipeline = await pipelineRepository.save({
        workspaceId: testUser.workspaceId,
        name: 'Test Pipeline',
      });

      const stage = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'New',
        position: 0,
      });

      // Create lead via CRM endpoint
      await request(app.getHttpServer())
        .post('/crm/leads')
        .send({
          pipelineId: pipeline.id,
          stageId: stage.id,
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
        })
        .expect(201);

      // Check that lead_created event was tracked
      const response = await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({
          from: from.toISOString().split('T')[0],
          to: to.toISOString().split('T')[0],
        })
        .expect(200);

      expect(response.body.crm.leadsCreated).toBe(1);
    });

    it('should track lead_stage_moved event when moving lead stage', async () => {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Create pipeline and stages
      const pipeline = await pipelineRepository.save({
        workspaceId: testUser.workspaceId,
        name: 'Test Pipeline',
      });

      const stage1 = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'New',
        position: 0,
      });

      const stage2 = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'In Progress',
        position: 1,
      });

      // Create lead
      const lead = await leadRepository.save({
        workspaceId: testUser.workspaceId,
        pipelineId: pipeline.id,
        stageId: stage1.id,
        firstName: 'John',
        source: 'manual',
        tagsJson: [],
      });

      // Move lead to another stage
      await request(app.getHttpServer())
        .post(`/crm/leads/${lead.id}/move-stage`)
        .send({ toStageId: stage2.id })
        .expect(201);

      // Check that lead_stage_moved event was tracked
      const response = await request(app.getHttpServer())
        .get('/analytics/overview')
        .query({
          from: from.toISOString().split('T')[0],
          to: to.toISOString().split('T')[0],
        })
        .expect(200);

      expect(response.body.crm.stageMoves).toBe(1);
    });
  });
});
