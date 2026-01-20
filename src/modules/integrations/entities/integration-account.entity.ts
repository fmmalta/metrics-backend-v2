import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Integration } from './integration.entity';

export type IntegrationAccountType = 'page' | 'instagram' | 'whatsapp';

@Entity('integration_accounts')
@Index(['integrationId', 'externalId'], { unique: true })
export class IntegrationAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  integrationId: string;

  @Column({ type: 'varchar', length: 50 })
  type: IntegrationAccountType;

  @Column({ type: 'varchar', length: 255 })
  externalId: string;

  @Column({ type: 'varchar', length: 255 })
  displayName: string;

  @Column({ type: 'text' })
  accessTokenEncrypted: string;

  @Column({ type: 'timestamptz', nullable: true })
  tokenExpiresAt: Date | null;

  @Column({ type: 'boolean', default: false })
  isEnabled: boolean;

  @Column({ type: 'jsonb', default: {} })
  metadata: Record<string, unknown>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Integration, (integration) => integration.accounts, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'integrationId' })
  integration: Integration;
}
