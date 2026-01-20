import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Pipeline } from '../entities/pipeline.entity';
import { Stage } from '../entities/stage.entity';
import { Lead } from '../entities/lead.entity';
import { CreatePipelineDto } from '../dto/create-pipeline.dto';

export interface KanbanResponse {
  pipeline: Pipeline;
  stages: Stage[];
  columns: Record<string, Lead[]>;
}

@Injectable()
export class PipelineService {
  constructor(
    @InjectRepository(Pipeline)
    private readonly pipelineRepository: Repository<Pipeline>,
    @InjectRepository(Stage)
    private readonly stageRepository: Repository<Stage>,
    @InjectRepository(Lead)
    private readonly leadRepository: Repository<Lead>,
  ) {}

  async findAllByWorkspace(workspaceId: string): Promise<Pipeline[]> {
    return this.pipelineRepository.find({
      where: { workspaceId },
      order: { createdAt: 'DESC' },
    });
  }

  async findById(id: string, workspaceId: string): Promise<Pipeline> {
    const pipeline = await this.pipelineRepository.findOne({
      where: { id, workspaceId },
    });

    if (!pipeline) {
      throw new NotFoundException('Pipeline not found');
    }

    return pipeline;
  }

  async create(dto: CreatePipelineDto, workspaceId: string): Promise<Pipeline> {
    const pipeline = this.pipelineRepository.create({
      ...dto,
      workspaceId,
    });

    return this.pipelineRepository.save(pipeline);
  }

  async getKanban(
    pipelineId: string,
    workspaceId: string,
  ): Promise<KanbanResponse> {
    const pipeline = await this.findById(pipelineId, workspaceId);

    const stages = await this.stageRepository.find({
      where: { pipelineId },
      order: { position: 'ASC' },
    });

    const leads = await this.leadRepository.find({
      where: { pipelineId, workspaceId },
      order: { updatedAt: 'DESC' },
    });

    const columns: Record<string, Lead[]> = {};
    for (const stage of stages) {
      columns[stage.id] = [];
    }

    for (const lead of leads) {
      if (columns[lead.stageId]) {
        columns[lead.stageId].push(lead);
      }
    }

    return { pipeline, stages, columns };
  }
}
