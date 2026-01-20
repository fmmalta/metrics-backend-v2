import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
  CreateDateColumn,
} from 'typeorm';
import { Lead } from './lead.entity';
import { Stage } from './stage.entity';

@Entity('lead_stage_history')
@Index(['leadId', 'changedAt'])
export class LeadStageHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  leadId: string;

  @Column('uuid', { nullable: true })
  fromStageId: string | null;

  @Column('uuid')
  toStageId: string;

  @Column('uuid')
  changedByUserId: string;

  @CreateDateColumn()
  changedAt: Date;

  @ManyToOne(() => Lead, (lead) => lead.stageHistory, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'leadId' })
  lead: Lead;

  @ManyToOne(() => Stage, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'fromStageId' })
  fromStage: Stage | null;

  @ManyToOne(() => Stage, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'toStageId' })
  toStage: Stage;
}
