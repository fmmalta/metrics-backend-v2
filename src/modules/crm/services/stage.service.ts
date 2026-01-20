import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Stage } from '../entities/stage.entity';
import { Pipeline } from '../entities/pipeline.entity';
import { CreateStageDto } from '../dto/create-stage.dto';
import { UpdateStageDto } from '../dto/update-stage.dto';

@Injectable()
export class StageService {
  constructor(
    @InjectRepository(Stage)
    private readonly stageRepository: Repository<Stage>,
    @InjectRepository(Pipeline)
    private readonly pipelineRepository: Repository<Pipeline>,
  ) {}

  async findById(id: string, workspaceId: string): Promise<Stage> {
    const stage = await this.stageRepository.findOne({
      where: { id },
      relations: ['pipeline'],
    });

    if (!stage) {
      throw new NotFoundException('Stage not found');
    }

    if (stage.pipeline.workspaceId !== workspaceId) {
      throw new ForbiddenException('Access denied to this stage');
    }

    return stage;
  }

  async create(
    pipelineId: string,
    dto: CreateStageDto,
    workspaceId: string,
  ): Promise<Stage> {
    const pipeline = await this.pipelineRepository.findOne({
      where: { id: pipelineId, workspaceId },
    });

    if (!pipeline) {
      throw new NotFoundException('Pipeline not found');
    }

    let position = dto.position;
    if (position === undefined) {
      const maxPositionResult = await this.stageRepository
        .createQueryBuilder('stage')
        .select('MAX(stage.position)', 'maxPosition')
        .where('stage.pipelineId = :pipelineId', { pipelineId })
        .getRawOne<{ maxPosition: number | null }>();

      position = (maxPositionResult?.maxPosition ?? -1) + 1;
    }

    const stage = this.stageRepository.create({
      ...dto,
      pipelineId,
      position,
    });

    return this.stageRepository.save(stage);
  }

  async update(
    id: string,
    dto: UpdateStageDto,
    workspaceId: string,
  ): Promise<Stage> {
    const stage = await this.findById(id, workspaceId);

    Object.assign(stage, dto);

    return this.stageRepository.save(stage);
  }

  async reorder(
    pipelineId: string,
    stageIds: string[],
    workspaceId: string,
  ): Promise<Stage[]> {
    const pipeline = await this.pipelineRepository.findOne({
      where: { id: pipelineId, workspaceId },
    });

    if (!pipeline) {
      throw new NotFoundException('Pipeline not found');
    }

    const updates = stageIds.map((id, index) =>
      this.stageRepository.update({ id, pipelineId }, { position: index }),
    );

    await Promise.all(updates);

    return this.stageRepository.find({
      where: { pipelineId },
      order: { position: 'ASC' },
    });
  }
}
