import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToMany,
  JoinTable,
  Index,
} from 'typeorm';
import { Message } from './message.entity';
import { Participant } from './participant.entity';

export type ConversationStatus = 'open' | 'closed' | 'archived';
export type ConversationChannel = 'instagram' | 'messenger' | 'whatsapp';

@Entity('conversations')
@Index(['workspaceId', 'provider', 'externalId'], { unique: true })
@Index(['workspaceId', 'status', 'lastMessageAt'])
export class Conversation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  workspaceId: string;

  @Column('uuid', { nullable: true })
  integrationAccountId: string | null;

  @Column({ type: 'varchar', length: 50 })
  provider: string;

  @Column({ type: 'varchar', length: 50 })
  channel: ConversationChannel;

  @Column({ type: 'varchar', length: 255 })
  externalId: string;

  @Column({ type: 'varchar', length: 50, default: 'open' })
  status: ConversationStatus;

  @Column({ type: 'text', nullable: true })
  subject: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastMessageAt: Date | null;

  @Column({ type: 'int', default: 0 })
  unreadCount: number;

  @Column({ type: 'jsonb', default: {} })
  metadata: Record<string, unknown>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => Message, (message) => message.conversation)
  messages: Message[];

  @ManyToMany(() => Participant, (participant) => participant.conversations)
  @JoinTable({
    name: 'conversation_participants',
    joinColumn: { name: 'conversationId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'participantId', referencedColumnName: 'id' },
  })
  participants: Participant[];
}
