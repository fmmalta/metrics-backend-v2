import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

export type AnalyticsEventType =
  | 'lead_created'
  | 'lead_stage_moved'
  | 'message_received'
  | 'message_sent'
  | 'conversation_started';

export type EntityType = 'lead' | 'message' | 'conversation' | 'stage';

@Entity('analytics_events')
@Index(['workspaceId', 'occurredAt'])
@Index(['workspaceId', 'type', 'occurredAt'])
@Index(['workspaceId', 'entityType', 'entityId'])
export class AnalyticsEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  workspaceId: string;

  @Column({ type: 'varchar', length: 100 })
  type: AnalyticsEventType;

  @Column({ type: 'varchar', length: 50 })
  entityType: EntityType;

  @Column({ type: 'varchar', length: 255 })
  entityId: string;

  @Column({ type: 'timestamptz' })
  occurredAt: Date;

  @Column({ type: 'jsonb', default: {} })
  payload: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
