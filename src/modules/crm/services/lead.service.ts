import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Inject,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Lead } from '../entities/lead.entity';
import { Stage } from '../entities/stage.entity';
import { Pipeline } from '../entities/pipeline.entity';
import { LeadStageHistory } from '../entities/lead-stage-history.entity';
import { CreateLeadDto } from '../dto/create-lead.dto';
import { UpdateLeadDto } from '../dto/update-lead.dto';
import { ANALYTICS_TRACKER } from '../../analytics/interfaces/analytics-tracker.interface';
import type { IAnalyticsTracker } from '../../analytics/interfaces/analytics-tracker.interface';

@Injectable()
export class LeadService {
  constructor(
    @InjectRepository(Lead)
    private readonly leadRepository: Repository<Lead>,
    @InjectRepository(Stage)
    private readonly stageRepository: Repository<Stage>,
    @InjectRepository(Pipeline)
    private readonly pipelineRepository: Repository<Pipeline>,
    @InjectRepository(LeadStageHistory)
    private readonly historyRepository: Repository<LeadStageHistory>,
    private readonly dataSource: DataSource,
    @Optional()
    @Inject(ANALYTICS_TRACKER)
    private readonly analyticsTracker?: IAnalyticsTracker,
  ) {}

  async findById(id: string, workspaceId: string): Promise<Lead> {
    const lead = await this.leadRepository.findOne({
      where: { id, workspaceId },
    });

    if (!lead) {
      throw new NotFoundException('Lead not found');
    }

    return lead;
  }

  async findAllByPipeline(
    pipelineId: string,
    workspaceId: string,
  ): Promise<Lead[]> {
    const pipeline = await this.pipelineRepository.findOne({
      where: { id: pipelineId, workspaceId },
    });

    if (!pipeline) {
      throw new NotFoundException('Pipeline not found');
    }

    return this.leadRepository.find({
      where: { pipelineId, workspaceId },
      order: { updatedAt: 'DESC' },
    });
  }

  async create(dto: CreateLeadDto, workspaceId: string): Promise<Lead> {
    const pipeline = await this.pipelineRepository.findOne({
      where: { id: dto.pipelineId, workspaceId },
    });

    if (!pipeline) {
      throw new NotFoundException('Pipeline not found');
    }

    const stage = await this.stageRepository.findOne({
      where: { id: dto.stageId, pipelineId: dto.pipelineId },
    });

    if (!stage) {
      throw new BadRequestException('Stage not found in this pipeline');
    }

    const lead = this.leadRepository.create({
      ...dto,
      workspaceId,
      tagsJson: dto.tagsJson ?? [],
      source: dto.source ?? 'manual',
    });

    const savedLead = await this.leadRepository.save(lead);

    // Track lead_created event
    if (this.analyticsTracker) {
      await this.analyticsTracker.trackLeadCreated(workspaceId, {
        leadId: savedLead.id,
        pipelineId: savedLead.pipelineId,
        stageId: savedLead.stageId,
        firstName: savedLead.firstName,
        lastName: savedLead.lastName ?? undefined,
        email: savedLead.email ?? undefined,
      });
    }

    return savedLead;
  }

  async update(
    id: string,
    dto: UpdateLeadDto,
    workspaceId: string,
  ): Promise<Lead> {
    const lead = await this.findById(id, workspaceId);

    Object.assign(lead, dto);

    return this.leadRepository.save(lead);
  }

  async moveStage(
    leadId: string,
    toStageId: string,
    userId: string,
    workspaceId: string,
  ): Promise<Lead> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const lead = await queryRunner.manager.findOne(Lead, {
        where: { id: leadId },
      });

      if (!lead) {
        throw new NotFoundException('Lead not found');
      }

      if (lead.workspaceId !== workspaceId) {
        throw new ForbiddenException('Access denied to this lead');
      }

      const toStage = await queryRunner.manager.findOne(Stage, {
        where: { id: toStageId },
        relations: ['pipeline'],
      });

      if (!toStage) {
        throw new BadRequestException('Target stage not found');
      }

      if (toStage.pipelineId !== lead.pipelineId) {
        throw new BadRequestException(
          'Target stage does not belong to the same pipeline',
        );
      }

      if (toStage.pipeline.workspaceId !== workspaceId) {
        throw new ForbiddenException('Access denied to target stage');
      }

      const fromStageId = lead.stageId;

      if (fromStageId === toStageId) {
        await queryRunner.commitTransaction();
        return lead;
      }

      const history = queryRunner.manager.create(LeadStageHistory, {
        leadId: lead.id,
        fromStageId,
        toStageId,
        changedByUserId: userId,
      });

      await queryRunner.manager.save(LeadStageHistory, history);

      lead.stageId = toStageId;
      const updatedLead = await queryRunner.manager.save(Lead, lead);

      await queryRunner.commitTransaction();

      // Track lead_stage_moved event
      if (this.analyticsTracker) {
        await this.analyticsTracker.trackLeadStageMoved(workspaceId, {
          leadId: updatedLead.id,
          pipelineId: updatedLead.pipelineId,
          fromStageId,
          toStageId,
        });
      }

      return updatedLead;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}
