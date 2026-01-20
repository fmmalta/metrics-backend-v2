import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/user.interface';
import { PipelineService } from '../services/pipeline.service';
import type { KanbanResponse } from '../services/pipeline.service';
import { StageService } from '../services/stage.service';
import { LeadService } from '../services/lead.service';
import { CreatePipelineDto } from '../dto/create-pipeline.dto';
import { CreateStageDto } from '../dto/create-stage.dto';
import { UpdateStageDto } from '../dto/update-stage.dto';
import { CreateLeadDto } from '../dto/create-lead.dto';
import { UpdateLeadDto } from '../dto/update-lead.dto';
import { MoveLeadStageDto } from '../dto/move-lead-stage.dto';
import { Pipeline } from '../entities/pipeline.entity';
import { Stage } from '../entities/stage.entity';
import { Lead } from '../entities/lead.entity';

@Controller('crm')
@UseGuards(AuthGuard)
export class CrmController {
  constructor(
    private readonly pipelineService: PipelineService,
    private readonly stageService: StageService,
    private readonly leadService: LeadService,
  ) {}

  // Pipeline endpoints
  @Get('pipelines')
  async getPipelines(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Pipeline[]> {
    return this.pipelineService.findAllByWorkspace(user.workspaceId);
  }

  @Post('pipelines')
  async createPipeline(
    @Body() dto: CreatePipelineDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Pipeline> {
    return this.pipelineService.create(dto, user.workspaceId);
  }

  @Get('pipelines/:pipelineId/kanban')
  async getKanban(
    @Param('pipelineId', ParseUUIDPipe) pipelineId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<KanbanResponse> {
    return this.pipelineService.getKanban(pipelineId, user.workspaceId);
  }

  // Stage endpoints
  @Post('pipelines/:pipelineId/stages')
  async createStage(
    @Param('pipelineId', ParseUUIDPipe) pipelineId: string,
    @Body() dto: CreateStageDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Stage> {
    return this.stageService.create(pipelineId, dto, user.workspaceId);
  }

  @Patch('stages/:stageId')
  async updateStage(
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: UpdateStageDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Stage> {
    return this.stageService.update(stageId, dto, user.workspaceId);
  }

  // Lead endpoints
  @Post('leads')
  async createLead(
    @Body() dto: CreateLeadDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Lead> {
    return this.leadService.create(dto, user.workspaceId);
  }

  @Patch('leads/:leadId')
  async updateLead(
    @Param('leadId', ParseUUIDPipe) leadId: string,
    @Body() dto: UpdateLeadDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Lead> {
    return this.leadService.update(leadId, dto, user.workspaceId);
  }

  @Post('leads/:leadId/move-stage')
  async moveLeadStage(
    @Param('leadId', ParseUUIDPipe) leadId: string,
    @Body() dto: MoveLeadStageDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Lead> {
    return this.leadService.moveStage(
      leadId,
      dto.toStageId,
      user.id,
      user.workspaceId,
    );
  }
}
