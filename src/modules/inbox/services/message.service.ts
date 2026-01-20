import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Message,
  MessageDirection,
  MessageType,
  MessageStatus,
} from '../entities/message.entity';

export interface CreateMessageData {
  conversationId: string;
  senderId?: string;
  provider: string;
  externalId?: string;
  direction: MessageDirection;
  type?: MessageType;
  content?: string;
  attachments?: Array<{
    type: string;
    url: string;
    name?: string;
    size?: number;
  }>;
  sentAt?: Date;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class MessageService {
  constructor(
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
  ) {}

  async createMessage(data: CreateMessageData): Promise<Message> {
    // Check for idempotency using provider + externalId
    if (data.externalId) {
      const existing = await this.messageRepository.findOne({
        where: {
          provider: data.provider,
          externalId: data.externalId,
        },
      });

      if (existing) {
        return existing;
      }
    }

    const message = this.messageRepository.create({
      conversationId: data.conversationId,
      senderId: data.senderId ?? null,
      provider: data.provider,
      externalId: data.externalId ?? null,
      direction: data.direction,
      type: data.type ?? 'text',
      content: data.content ?? null,
      attachments: data.attachments ?? [],
      status: data.direction === 'outbound' ? 'pending' : 'delivered',
      sentAt: data.sentAt ?? new Date(),
      metadata: data.metadata ?? {},
    });

    return this.messageRepository.save(message);
  }

  async findByConversation(
    conversationId: string,
    limit = 50,
    offset = 0,
  ): Promise<Message[]> {
    return this.messageRepository.find({
      where: { conversationId },
      relations: ['sender'],
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
    });
  }

  async findById(messageId: string): Promise<Message | null> {
    return this.messageRepository.findOne({
      where: { id: messageId },
      relations: ['sender', 'conversation'],
    });
  }

  async updateStatus(messageId: string, status: MessageStatus): Promise<void> {
    const updateData: {
      status: MessageStatus;
      deliveredAt?: Date;
      readAt?: Date;
    } = { status };

    if (status === 'delivered') {
      updateData.deliveredAt = new Date();
    } else if (status === 'read') {
      updateData.readAt = new Date();
    }

    await this.messageRepository.update(messageId, updateData);
  }

  async updateStatusByExternalId(
    provider: string,
    externalId: string,
    status: MessageStatus,
  ): Promise<void> {
    const message = await this.messageRepository.findOne({
      where: { provider, externalId },
    });

    if (message) {
      await this.updateStatus(message.id, status);
    }
  }
}
