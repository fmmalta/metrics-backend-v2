import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { IntegrationAccount } from './integration-account.entity';

export type IntegrationProvider = 'meta';
export type IntegrationStatus = 'active' | 'inactive' | 'error';

@Entity('integrations')
@Index(['workspaceId', 'provider'])
export class Integration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  workspaceId: string;

  @Column({ type: 'varchar', length: 50 })
  provider: IntegrationProvider;

  @Column({ type: 'varchar', length: 50, default: 'active' })
  status: IntegrationStatus;

  @Column({ type: 'jsonb', default: {} })
  metadata: Record<string, unknown>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => IntegrationAccount, (account) => account.integration)
  accounts: IntegrationAccount[];
}
