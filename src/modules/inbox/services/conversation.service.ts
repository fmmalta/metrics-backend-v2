import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Conversation,
  ConversationChannel,
  ConversationStatus,
} from '../entities/conversation.entity';
import { Participant, ParticipantType } from '../entities/participant.entity';

export interface UpsertConversationData {
  workspaceId: string;
  integrationAccountId?: string;
  provider: string;
  channel: ConversationChannel;
  externalId: string;
  subject?: string;
  metadata?: Record<string, unknown>;
}

export interface UpsertParticipantData {
  workspaceId: string;
  provider: string;
  externalId: string;
  type?: ParticipantType;
  name?: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class ConversationService {
  constructor(
    @InjectRepository(Conversation)
    private readonly conversationRepository: Repository<Conversation>,
    @InjectRepository(Participant)
    private readonly participantRepository: Repository<Participant>,
  ) {}

  async upsertConversation(
    data: UpsertConversationData,
  ): Promise<Conversation> {
    let conversation = await this.conversationRepository.findOne({
      where: {
        workspaceId: data.workspaceId,
        provider: data.provider,
        externalId: data.externalId,
      },
    });

    if (conversation) {
      if (data.subject) conversation.subject = data.subject;
      if (data.metadata) {
        conversation.metadata = { ...conversation.metadata, ...data.metadata };
      }
      if (data.integrationAccountId) {
        conversation.integrationAccountId = data.integrationAccountId;
      }
    } else {
      conversation = this.conversationRepository.create({
        workspaceId: data.workspaceId,
        integrationAccountId: data.integrationAccountId,
        provider: data.provider,
        channel: data.channel,
        externalId: data.externalId,
        subject: data.subject,
        status: 'open',
        metadata: data.metadata ?? {},
      });
    }

    return this.conversationRepository.save(conversation);
  }

  async upsertParticipant(data: UpsertParticipantData): Promise<Participant> {
    let participant = await this.participantRepository.findOne({
      where: {
        workspaceId: data.workspaceId,
        provider: data.provider,
        externalId: data.externalId,
      },
    });

    if (participant) {
      if (data.name) participant.name = data.name;
      if (data.email) participant.email = data.email;
      if (data.phone) participant.phone = data.phone;
      if (data.avatarUrl) participant.avatarUrl = data.avatarUrl;
      if (data.metadata) {
        participant.metadata = { ...participant.metadata, ...data.metadata };
      }
    } else {
      participant = this.participantRepository.create({
        workspaceId: data.workspaceId,
        provider: data.provider,
        externalId: data.externalId,
        type: data.type ?? 'contact',
        name: data.name,
        email: data.email,
        phone: data.phone,
        avatarUrl: data.avatarUrl,
        metadata: data.metadata ?? {},
      });
    }

    return this.participantRepository.save(participant);
  }

  async addParticipantToConversation(
    conversationId: string,
    participantId: string,
  ): Promise<void> {
    const conversation = await this.conversationRepository.findOne({
      where: { id: conversationId },
      relations: ['participants'],
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    const participant = await this.participantRepository.findOne({
      where: { id: participantId },
    });

    if (!participant) {
      throw new NotFoundException('Participant not found');
    }

    const isAlreadyParticipant = conversation.participants.some(
      (p) => p.id === participantId,
    );

    if (!isAlreadyParticipant) {
      conversation.participants.push(participant);
      await this.conversationRepository.save(conversation);
    }
  }

  async updateLastMessageAt(
    conversationId: string,
    messageDate: Date,
  ): Promise<void> {
    await this.conversationRepository.update(conversationId, {
      lastMessageAt: messageDate,
    });
  }

  async incrementUnreadCount(conversationId: string): Promise<void> {
    await this.conversationRepository.increment(
      { id: conversationId },
      'unreadCount',
      1,
    );
  }

  async resetUnreadCount(conversationId: string): Promise<void> {
    await this.conversationRepository.update(conversationId, {
      unreadCount: 0,
    });
  }

  async findByWorkspace(
    workspaceId: string,
    status?: ConversationStatus,
    limit = 50,
    offset = 0,
  ): Promise<Conversation[]> {
    const query = this.conversationRepository
      .createQueryBuilder('conversation')
      .leftJoinAndSelect('conversation.participants', 'participants')
      .where('conversation.workspaceId = :workspaceId', { workspaceId })
      .orderBy('conversation.lastMessageAt', 'DESC', 'NULLS LAST')
      .skip(offset)
      .take(limit);

    if (status) {
      query.andWhere('conversation.status = :status', { status });
    }

    return query.getMany();
  }

  async findById(
    conversationId: string,
    workspaceId: string,
  ): Promise<Conversation | null> {
    return this.conversationRepository.findOne({
      where: { id: conversationId, workspaceId },
      relations: ['participants', 'messages'],
    });
  }

  async findByExternalId(
    workspaceId: string,
    provider: string,
    externalId: string,
  ): Promise<Conversation | null> {
    return this.conversationRepository.findOne({
      where: { workspaceId, provider, externalId },
      relations: ['participants'],
    });
  }
}
