import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { Pipeline } from './pipeline.entity';
import { Stage } from './stage.entity';
import { LeadStageHistory } from './lead-stage-history.entity';

export type LeadSource = 'manual' | 'import' | 'api' | 'webhook';

@Entity('leads')
@Index(['workspaceId'])
@Index(['pipelineId', 'stageId'])
export class Lead {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  workspaceId: string;

  @Column('uuid')
  pipelineId: string;

  @Column('uuid')
  stageId: string;

  @Column({ length: 255 })
  firstName: string;

  @Column({ length: 255, nullable: true })
  lastName: string | null;

  @Column({ length: 255, nullable: true })
  email: string | null;

  @Column({ length: 50, nullable: true })
  phone: string | null;

  @Column({ type: 'jsonb', default: '[]' })
  tagsJson: string[];

  @Column({ type: 'varchar', length: 50, default: 'manual' })
  source: LeadSource;

  @Column({ type: 'timestamp', nullable: true })
  lastContactedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Pipeline, (pipeline) => pipeline.leads, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'pipelineId' })
  pipeline: Pipeline;

  @ManyToOne(() => Stage, (stage) => stage.leads, {
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'stageId' })
  stage: Stage;

  @OneToMany(() => LeadStageHistory, (history) => history.lead)
  stageHistory: LeadStageHistory[];
}
