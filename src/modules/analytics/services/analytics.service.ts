/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { AnalyticsEvent } from '../entities/analytics-event.entity';
import { TrackEventDto } from '../dto/track-event.dto';
import type {
  OverviewResponse,
  LeadsByStage,
} from '../dto/overview-response.dto';
import type {
  IAnalyticsTracker,
  LeadCreatedPayload,
  LeadStageMovedPayload,
  MessageReceivedPayload,
  MessageSentPayload,
  ConversationStartedPayload,
} from '../interfaces/analytics-tracker.interface';
import { Lead } from '../../crm/entities/lead.entity';
import { Stage } from '../../crm/entities/stage.entity';
import { LeadStageHistory } from '../../crm/entities/lead-stage-history.entity';

@Injectable()
export class AnalyticsService implements IAnalyticsTracker {
  constructor(
    @InjectRepository(AnalyticsEvent)
    private readonly eventRepository: Repository<AnalyticsEvent>,
    @InjectRepository(Lead)
    private readonly leadRepository: Repository<Lead>,
    @InjectRepository(Stage)
    private readonly stageRepository: Repository<Stage>,
    @InjectRepository(LeadStageHistory)
    private readonly historyRepository: Repository<LeadStageHistory>,
  ) {}

  async track(
    dto: TrackEventDto,
    workspaceId: string,
  ): Promise<AnalyticsEvent> {
    const event = this.eventRepository.create({
      workspaceId,
      type: dto.type,
      entityType: dto.entityType,
      entityId: dto.entityId,
      occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
      payload: dto.payload ?? {},
    });

    return this.eventRepository.save(event);
  }

  async trackLeadCreated(
    workspaceId: string,
    payload: LeadCreatedPayload,
    occurredAt?: Date,
  ): Promise<void> {
    await this.track(
      {
        type: 'lead_created',
        entityType: 'lead',
        entityId: payload.leadId,
        occurredAt: occurredAt?.toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      },
      workspaceId,
    );
  }

  async trackLeadStageMoved(
    workspaceId: string,
    payload: LeadStageMovedPayload,
    occurredAt?: Date,
  ): Promise<void> {
    await this.track(
      {
        type: 'lead_stage_moved',
        entityType: 'lead',
        entityId: payload.leadId,
        occurredAt: occurredAt?.toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      },
      workspaceId,
    );
  }

  async trackMessageReceived(
    workspaceId: string,
    payload: MessageReceivedPayload,
    occurredAt?: Date,
  ): Promise<void> {
    await this.track(
      {
        type: 'message_received',
        entityType: 'message',
        entityId: payload.messageId,
        occurredAt: occurredAt?.toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      },
      workspaceId,
    );
  }

  async trackMessageSent(
    workspaceId: string,
    payload: MessageSentPayload,
    occurredAt?: Date,
  ): Promise<void> {
    await this.track(
      {
        type: 'message_sent',
        entityType: 'message',
        entityId: payload.messageId,
        occurredAt: occurredAt?.toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      },
      workspaceId,
    );
  }

  async trackConversationStarted(
    workspaceId: string,
    payload: ConversationStartedPayload,
    occurredAt?: Date,
  ): Promise<void> {
    await this.track(
      {
        type: 'conversation_started',
        entityType: 'conversation',
        entityId: payload.conversationId,
        occurredAt: occurredAt?.toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      },
      workspaceId,
    );
  }

  async getOverview(
    workspaceId: string,
    from: Date,
    to: Date,
  ): Promise<OverviewResponse> {
    const [inboxMetrics, crmMetrics] = await Promise.all([
      this.calculateInboxMetrics(workspaceId, from, to),
      this.calculateCrmMetrics(workspaceId, from, to),
    ]);

    return {
      range: {
        from: from.toISOString().split('T')[0],
        to: to.toISOString().split('T')[0],
      },
      inbox: inboxMetrics,
      crm: crmMetrics,
    };
  }

  private async calculateInboxMetrics(
    workspaceId: string,
    from: Date,
    to: Date,
  ) {
    const [conversationsNew, messagesIn, messagesOut, frt, art] =
      await Promise.all([
        this.countEvents(workspaceId, 'conversation_started', from, to),
        this.countEvents(workspaceId, 'message_received', from, to),
        this.countEvents(workspaceId, 'message_sent', from, to),
        this.calculateFrt(workspaceId, from, to),
        this.calculateArt(workspaceId, from, to),
      ]);

    return {
      conversationsNew,
      messagesIn,
      messagesOut,
      frtAvgSeconds: frt,
      artAvgSeconds: art,
    };
  }

  private async calculateCrmMetrics(workspaceId: string, from: Date, to: Date) {
    const [leadsCreated, stageMoves, leadsByStage, avgStageTime] =
      await Promise.all([
        this.countEvents(workspaceId, 'lead_created', from, to),
        this.countEvents(workspaceId, 'lead_stage_moved', from, to),
        this.getLeadsByStage(workspaceId),
        this.calculateAvgStageTime(workspaceId, from, to),
      ]);

    return {
      leadsCreated,
      stageMoves,
      leadsByStage,
      avgStageTimeSeconds: avgStageTime,
    };
  }

  async countEvents(
    workspaceId: string,
    type: string,
    from: Date,
    to: Date,
  ): Promise<number> {
    const result = await this.eventRepository.count({
      where: {
        workspaceId,
        type: type as AnalyticsEvent['type'],
        occurredAt: Between(from, to),
      },
    });

    return result;
  }

  private async getLeadsByStage(workspaceId: string): Promise<LeadsByStage[]> {
    const result = await this.leadRepository
      .createQueryBuilder('lead')
      .select('lead.stageId', 'stageId')
      .addSelect('stage.name', 'stageName')
      .addSelect('COUNT(lead.id)', 'count')
      .innerJoin('lead.stage', 'stage')
      .where('lead.workspaceId = :workspaceId', { workspaceId })
      .groupBy('lead.stageId')
      .addGroupBy('stage.name')
      .getRawMany<{ stageId: string; stageName: string; count: string }>();

    return result.map((r) => ({
      stageId: r.stageId,
      stageName: r.stageName,
      count: parseInt(r.count, 10),
    }));
  }

  private async calculateFrt(
    workspaceId: string,
    from: Date,
    to: Date,
  ): Promise<number | null> {
    // FRT: First Response Time
    // For each conversation, find first inbound message and first outbound after it
    const query = `
      WITH first_inbound AS (
        SELECT DISTINCT ON (payload->>'conversationId')
          payload->>'conversationId' as conversation_id,
          "occurredAt" as inbound_time
        FROM analytics_events
        WHERE "workspaceId" = $1
          AND type = 'message_received'
          AND "occurredAt" BETWEEN $2 AND $3
        ORDER BY payload->>'conversationId', "occurredAt" ASC
      ),
      first_outbound AS (
        SELECT DISTINCT ON (ae.payload->>'conversationId')
          ae.payload->>'conversationId' as conversation_id,
          ae."occurredAt" as outbound_time
        FROM analytics_events ae
        INNER JOIN first_inbound fi ON fi.conversation_id = ae.payload->>'conversationId'
        WHERE ae."workspaceId" = $1
          AND ae.type = 'message_sent'
          AND ae."occurredAt" > fi.inbound_time
          AND ae."occurredAt" BETWEEN $2 AND $3
        ORDER BY ae.payload->>'conversationId', ae."occurredAt" ASC
      )
      SELECT AVG(EXTRACT(EPOCH FROM (fo.outbound_time - fi.inbound_time))) as avg_frt
      FROM first_inbound fi
      INNER JOIN first_outbound fo ON fi.conversation_id = fo.conversation_id
    `;

    const result = await this.eventRepository.query(query, [
      workspaceId,
      from,
      to,
    ]);

    const avgFrt = result[0]?.avg_frt;
    return avgFrt ? parseFloat(avgFrt) : null;
  }

  private async calculateArt(
    workspaceId: string,
    from: Date,
    to: Date,
  ): Promise<number | null> {
    // ART: Average Response Time
    // Average time between inbound message and next outbound per conversation
    const query = `
      WITH message_pairs AS (
        SELECT
          inbound.payload->>'conversationId' as conversation_id,
          inbound."occurredAt" as inbound_time,
          (
            SELECT MIN(outbound."occurredAt")
            FROM analytics_events outbound
            WHERE outbound."workspaceId" = $1
              AND outbound.type = 'message_sent'
              AND outbound.payload->>'conversationId' = inbound.payload->>'conversationId'
              AND outbound."occurredAt" > inbound."occurredAt"
              AND outbound."occurredAt" BETWEEN $2 AND $3
          ) as outbound_time
        FROM analytics_events inbound
        WHERE inbound."workspaceId" = $1
          AND inbound.type = 'message_received'
          AND inbound."occurredAt" BETWEEN $2 AND $3
      )
      SELECT AVG(EXTRACT(EPOCH FROM (outbound_time - inbound_time))) as avg_art
      FROM message_pairs
      WHERE outbound_time IS NOT NULL
    `;

    const result = await this.eventRepository.query(query, [
      workspaceId,
      from,
      to,
    ]);

    const avgArt = result[0]?.avg_art;
    return avgArt ? parseFloat(avgArt) : null;
  }

  private async calculateAvgStageTime(
    workspaceId: string,
    from: Date,
    to: Date,
  ): Promise<number | null> {
    // Calculate average time between stage changes per lead
    const query = `
      WITH stage_changes AS (
        SELECT
          lsh."leadId",
          lsh."changedAt",
          LAG(lsh."changedAt") OVER (PARTITION BY lsh."leadId" ORDER BY lsh."changedAt") as prev_changed_at
        FROM lead_stage_history lsh
        INNER JOIN leads l ON l.id = lsh."leadId"
        WHERE l."workspaceId" = $1
          AND lsh."changedAt" BETWEEN $2 AND $3
      )
      SELECT AVG(EXTRACT(EPOCH FROM ("changedAt" - prev_changed_at))) as avg_stage_time
      FROM stage_changes
      WHERE prev_changed_at IS NOT NULL
    `;

    const result = await this.eventRepository.query(query, [
      workspaceId,
      from,
      to,
    ]);

    const avgStageTime = result[0]?.avg_stage_time;
    return avgStageTime ? parseFloat(avgStageTime) : null;
  }
}
