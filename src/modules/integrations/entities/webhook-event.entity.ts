import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

export type WebhookEventStatus = 'pending' | 'processed' | 'failed';

@Entity('webhook_events')
@Index(['workspaceId', 'provider', 'receivedAt'])
@Index(['provider', 'externalEventId'], {
  unique: true,
  where: '"externalEventId" IS NOT NULL',
})
export class WebhookEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid', { nullable: true })
  workspaceId: string | null;

  @Column({ type: 'varchar', length: 50 })
  provider: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  externalEventId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  payloadHash: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  receivedAt: Date;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ type: 'timestamptz', nullable: true })
  processedAt: Date | null;

  @Column({ type: 'varchar', length: 50, default: 'pending' })
  status: WebhookEventStatus;

  @Column({ type: 'text', nullable: true })
  error: string | null;
}
