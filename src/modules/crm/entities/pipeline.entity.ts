import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { Stage } from './stage.entity';
import { Lead } from './lead.entity';

@Entity('pipelines')
@Index(['workspaceId'])
export class Pipeline {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  workspaceId: string;

  @Column({ length: 255 })
  name: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => Stage, (stage) => stage.pipeline)
  stages: Stage[];

  @OneToMany(() => Lead, (lead) => lead.pipeline)
  leads: Lead[];
}
