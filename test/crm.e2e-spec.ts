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
import { Pipeline } from '../src/modules/crm/entities/pipeline.entity';
import { Stage } from '../src/modules/crm/entities/stage.entity';
import { Lead } from '../src/modules/crm/entities/lead.entity';
import type { AuthenticatedUser } from '../src/common/interfaces/user.interface';

describe('CRM Controller (e2e)', () => {
  let app: INestApplication<App>;
  let pipelineRepository: Repository<Pipeline>;
  let stageRepository: Repository<Stage>;
  let leadRepository: Repository<Lead>;

  const testUser: AuthenticatedUser = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    workspaceId: '550e8400-e29b-41d4-a716-446655440001',
  };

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

  describe('/crm/pipelines/:pipelineId/kanban (GET)', () => {
    it('should return kanban board with correct structure', async () => {
      // Create a pipeline
      const pipeline = await pipelineRepository.save({
        workspaceId: testUser.workspaceId,
        name: 'Test Pipeline',
      });

      // Create stages
      const stage1 = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'Stage 1',
        position: 0,
        color: '#FF0000',
      });

      const stage2 = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'Stage 2',
        position: 1,
        color: '#00FF00',
      });

      // Create leads
      await leadRepository.save({
        workspaceId: testUser.workspaceId,
        pipelineId: pipeline.id,
        stageId: stage1.id,
        firstName: 'Lead 1',
        source: 'manual',
        tagsJson: [],
      });

      await leadRepository.save({
        workspaceId: testUser.workspaceId,
        pipelineId: pipeline.id,
        stageId: stage1.id,
        firstName: 'Lead 2',
        source: 'manual',
        tagsJson: [],
      });

      await leadRepository.save({
        workspaceId: testUser.workspaceId,
        pipelineId: pipeline.id,
        stageId: stage2.id,
        firstName: 'Lead 3',
        source: 'manual',
        tagsJson: [],
      });

      const response = await request(app.getHttpServer())
        .get(`/crm/pipelines/${pipeline.id}/kanban`)
        .expect(200);

      expect(response.body).toHaveProperty('pipeline');
      expect(response.body).toHaveProperty('stages');
      expect(response.body).toHaveProperty('columns');

      expect(response.body.pipeline.id).toBe(pipeline.id);
      expect(response.body.pipeline.name).toBe('Test Pipeline');

      expect(response.body.stages).toHaveLength(2);
      expect(response.body.stages[0].name).toBe('Stage 1');
      expect(response.body.stages[1].name).toBe('Stage 2');

      expect(response.body.columns[stage1.id]).toHaveLength(2);
      expect(response.body.columns[stage2.id]).toHaveLength(1);
    });

    it('should return 404 for non-existent pipeline', async () => {
      await request(app.getHttpServer())
        .get('/crm/pipelines/550e8400-e29b-41d4-a716-446655440099/kanban')
        .expect(404);
    });

    it('should return stages ordered by position', async () => {
      const pipeline = await pipelineRepository.save({
        workspaceId: testUser.workspaceId,
        name: 'Test Pipeline',
      });

      await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'Third',
        position: 2,
      });

      await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'First',
        position: 0,
      });

      await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'Second',
        position: 1,
      });

      const response = await request(app.getHttpServer())
        .get(`/crm/pipelines/${pipeline.id}/kanban`)
        .expect(200);

      expect(response.body.stages[0].name).toBe('First');
      expect(response.body.stages[1].name).toBe('Second');
      expect(response.body.stages[2].name).toBe('Third');
    });

    it('should return leads ordered by updatedAt descending', async () => {
      const pipeline = await pipelineRepository.save({
        workspaceId: testUser.workspaceId,
        name: 'Test Pipeline',
      });

      const stage = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'Stage',
        position: 0,
      });

      // Create leads with different updatedAt times
      await leadRepository.save({
        workspaceId: testUser.workspaceId,
        pipelineId: pipeline.id,
        stageId: stage.id,
        firstName: 'Older Lead',
        source: 'manual',
        tagsJson: [],
      });

      // Wait a bit to ensure different timestamps
      await new Promise((resolve) => setTimeout(resolve, 100));

      await leadRepository.save({
        workspaceId: testUser.workspaceId,
        pipelineId: pipeline.id,
        stageId: stage.id,
        firstName: 'Newer Lead',
        source: 'manual',
        tagsJson: [],
      });

      const response = await request(app.getHttpServer())
        .get(`/crm/pipelines/${pipeline.id}/kanban`)
        .expect(200);

      const leadsInStage = response.body.columns[stage.id];
      expect(leadsInStage[0].firstName).toBe('Newer Lead');
      expect(leadsInStage[1].firstName).toBe('Older Lead');
    });

    it('should return empty columns for stages with no leads', async () => {
      const pipeline = await pipelineRepository.save({
        workspaceId: testUser.workspaceId,
        name: 'Empty Pipeline',
      });

      const stage = await stageRepository.save({
        pipelineId: pipeline.id,
        name: 'Empty Stage',
        position: 0,
      });

      const response = await request(app.getHttpServer())
        .get(`/crm/pipelines/${pipeline.id}/kanban`)
        .expect(200);

      expect(response.body.columns[stage.id]).toHaveLength(0);
    });
  });

  describe('Multi-tenant isolation', () => {
    it('should not return pipelines from other workspaces', async () => {
      // Create pipeline in test user's workspace
      await pipelineRepository.save({
        workspaceId: testUser.workspaceId,
        name: 'My Pipeline',
      });

      // Create pipeline in another workspace
      await pipelineRepository.save({
        workspaceId: '550e8400-e29b-41d4-a716-446655440099',
        name: 'Other Pipeline',
      });

      const response = await request(app.getHttpServer())
        .get('/crm/pipelines')
        .expect(200);

      expect(response.body).toHaveLength(1);
      expect(response.body[0].name).toBe('My Pipeline');
    });

    it('should return 404 when accessing pipeline from another workspace', async () => {
      const otherPipeline = await pipelineRepository.save({
        workspaceId: '550e8400-e29b-41d4-a716-446655440099',
        name: 'Other Pipeline',
      });

      await request(app.getHttpServer())
        .get(`/crm/pipelines/${otherPipeline.id}/kanban`)
        .expect(404);
    });
  });
});
