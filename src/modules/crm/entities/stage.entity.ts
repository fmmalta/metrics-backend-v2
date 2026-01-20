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
import { Lead } from './lead.entity';

@Entity('stages')
@Index(['pipelineId', 'position'])
export class Stage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  pipelineId: string;

  @Column({ length: 255 })
  name: string;

  @Column({ type: 'int', default: 0 })
  position: number;

  @Column({ length: 7, nullable: true })
  color: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Pipeline, (pipeline) => pipeline.stages, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'pipelineId' })
  pipeline: Pipeline;

  @OneToMany(() => Lead, (lead) => lead.stage)
  leads: Lead[];
}
