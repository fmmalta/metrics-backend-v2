import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { MetaService } from '../services/meta.service';
import { IntegrationService } from '../services/integration.service';
import { MetaGraphClient } from '../clients/meta-graph.client';
import { ConversationService } from '../../inbox/services/conversation.service';
import { MessageService } from '../../inbox/services/message.service';
import type { ConversationChannel } from '../../inbox/entities/conversation.entity';
import type { MessageType } from '../../inbox/entities/message.entity';

interface WebhookProcessJob {
  webhookEventId: string;
}

interface MessageProcessJob {
  pageId: string;
  senderId: string;
  recipientId: string;
  timestamp: number;
  message: {
    mid: string;
    text?: string;
    attachments?: Array<{
      type: string;
      payload: { url?: string };
    }>;
  };
}

interface SyncConversationsJob {
  integrationAccountId: string;
  workspaceId: string;
}

@Processor('meta')
export class MetaProcessor extends WorkerHost {
  private readonly logger = new Logger(MetaProcessor.name);

  constructor(
    private readonly metaService: MetaService,
    private readonly integrationService: IntegrationService,
    private readonly metaGraphClient: MetaGraphClient,
    private readonly conversationService: ConversationService,
    private readonly messageService: MessageService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    this.logger.log(`Processing job ${job.name} with id ${job.id}`);

    switch (job.name) {
      case 'webhook:process':
        await this.processWebhookEvent(job.data as WebhookProcessJob);
        break;
      case 'process:message':
        await this.processMessage(job.data as MessageProcessJob);
        break;
      case 'sync:conversations':
        await this.syncConversations(job.data as SyncConversationsJob);
        break;
      default:
        this.logger.warn(`Unknown job name: ${job.name}`);
    }
  }

  private async processWebhookEvent(data: WebhookProcessJob): Promise<void> {
    await this.metaService.processWebhookEvent(data.webhookEventId);
  }

  private async processMessage(data: MessageProcessJob): Promise<void> {
    const { pageId, senderId, recipientId, timestamp, message } = data;

    // Find the integration account for this page
    const accounts = await this.findAccountsByExternalId(pageId);
    if (!accounts || accounts.length === 0) {
      this.logger.warn(`No integration account found for page ${pageId}`);
      return;
    }

    for (const account of accounts) {
      if (!account.isEnabled) continue;

      const workspaceId = account.integration.workspaceId;

      // Determine if this is inbound or outbound
      const isInbound = senderId !== pageId;
      const contactId = isInbound ? senderId : recipientId;
      const externalConversationId = `${pageId}_${contactId}`;

      // Upsert contact participant
      const contact = await this.conversationService.upsertParticipant({
        workspaceId,
        provider: 'meta',
        externalId: contactId,
        type: 'contact',
      });

      // Upsert page participant (as bot)
      const pageParticipant = await this.conversationService.upsertParticipant({
        workspaceId,
        provider: 'meta',
        externalId: pageId,
        type: 'bot',
        name: account.displayName,
      });

      // Determine channel
      const channel: ConversationChannel = this.determineChannel(account.type);

      // Upsert conversation
      const conversation = await this.conversationService.upsertConversation({
        workspaceId,
        integrationAccountId: account.id,
        provider: 'meta',
        channel,
        externalId: externalConversationId,
      });

      // Add participants to conversation
      await this.conversationService.addParticipantToConversation(
        conversation.id,
        contact.id,
      );
      await this.conversationService.addParticipantToConversation(
        conversation.id,
        pageParticipant.id,
      );

      // Determine message type and content
      const { type, content, attachments } = this.normalizeMessage(message);

      // Create message
      const sentAt = new Date(timestamp);
      await this.messageService.createMessage({
        conversationId: conversation.id,
        senderId: isInbound ? contact.id : pageParticipant.id,
        provider: 'meta',
        externalId: message.mid,
        direction: isInbound ? 'inbound' : 'outbound',
        type,
        content,
        attachments,
        sentAt,
      });

      // Update conversation timestamps
      await this.conversationService.updateLastMessageAt(
        conversation.id,
        sentAt,
      );

      // Increment unread count for inbound messages
      if (isInbound) {
        await this.conversationService.incrementUnreadCount(conversation.id);
      }
    }
  }

  private async syncConversations(data: SyncConversationsJob): Promise<void> {
    const { integrationAccountId, workspaceId } = data;

    const account =
      await this.integrationService.getAccountById(integrationAccountId);

    if (!account) {
      this.logger.warn(`Account ${integrationAccountId} not found`);
      return;
    }

    const accessToken = this.integrationService.decryptAccessToken(account);

    try {
      // Fetch conversations from Meta API
      const platform = account.type === 'instagram' ? 'instagram' : 'messenger';
      const conversations = await this.metaGraphClient.listConversations(
        account.externalId,
        accessToken,
        platform,
      );

      for (const conv of conversations) {
        const externalConversationId = conv.id;

        // Create conversation
        const channel: ConversationChannel = this.determineChannel(
          account.type,
        );

        const conversation = await this.conversationService.upsertConversation({
          workspaceId,
          integrationAccountId: account.id,
          provider: 'meta',
          channel,
          externalId: externalConversationId,
          metadata: { syncedAt: new Date().toISOString() },
        });

        // Fetch participants
        const participants = conv.participants?.data || [];
        for (const participant of participants) {
          const p = await this.conversationService.upsertParticipant({
            workspaceId,
            provider: 'meta',
            externalId: participant.id,
            name: participant.name,
            email: participant.email,
          });

          await this.conversationService.addParticipantToConversation(
            conversation.id,
            p.id,
          );
        }

        // Fetch messages
        const messages = await this.metaGraphClient.getMessages(
          externalConversationId,
          accessToken,
        );

        for (const msg of messages) {
          const isInbound = msg.from?.id !== account.externalId;
          const { type, content, attachments } = this.normalizeApiMessage(msg);

          // Find or create sender participant
          let senderId: string | undefined;
          if (msg.from?.id) {
            const sender = await this.conversationService.upsertParticipant({
              workspaceId,
              provider: 'meta',
              externalId: msg.from.id,
              name: msg.from.name,
            });
            senderId = sender.id;
          }

          await this.messageService.createMessage({
            conversationId: conversation.id,
            senderId,
            provider: 'meta',
            externalId: msg.id,
            direction: isInbound ? 'inbound' : 'outbound',
            type,
            content,
            attachments,
            sentAt: msg.created_time ? new Date(msg.created_time) : undefined,
          });
        }

        // Update last message timestamp
        if (conv.updated_time) {
          await this.conversationService.updateLastMessageAt(
            conversation.id,
            new Date(conv.updated_time),
          );
        }
      }

      this.logger.log(
        `Synced ${conversations.length} conversations for account ${integrationAccountId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to sync conversations for account ${integrationAccountId}`,
        error,
      );
      throw error;
    }
  }

  private determineChannel(accountType: string): ConversationChannel {
    switch (accountType) {
      case 'instagram':
        return 'instagram';
      case 'page':
      default:
        return 'messenger';
    }
  }

  private normalizeMessage(message: MessageProcessJob['message']): {
    type: MessageType;
    content: string | undefined;
    attachments: Array<{ type: string; url: string }>;
  } {
    let type: MessageType = 'text';
    let content = message.text;
    const attachments: Array<{ type: string; url: string }> = [];

    if (message.attachments && message.attachments.length > 0) {
      for (const att of message.attachments) {
        if (att.payload?.url) {
          attachments.push({
            type: att.type,
            url: att.payload.url,
          });
        }

        // Set message type based on first attachment
        if (attachments.length === 1) {
          type = this.mapAttachmentType(att.type);
        }
      }

      // If no text content but has attachments, set type accordingly
      if (!content && attachments.length > 0) {
        content = undefined;
      }
    }

    return { type, content, attachments };
  }

  private normalizeApiMessage(msg: {
    message?: string;
    attachments?: { data?: Array<{ mime_type?: string; file_url?: string }> };
  }): {
    type: MessageType;
    content: string | undefined;
    attachments: Array<{ type: string; url: string }>;
  } {
    let type: MessageType = 'text';
    const content = msg.message;
    const attachments: Array<{ type: string; url: string }> = [];

    if (msg.attachments?.data) {
      for (const att of msg.attachments.data) {
        if (att.file_url) {
          const attType = att.mime_type?.split('/')[0] || 'file';
          attachments.push({
            type: attType,
            url: att.file_url,
          });

          if (attachments.length === 1) {
            type = this.mapAttachmentType(attType);
          }
        }
      }
    }

    return { type, content, attachments };
  }

  private mapAttachmentType(type: string): MessageType {
    switch (type) {
      case 'image':
        return 'image';
      case 'video':
        return 'video';
      case 'audio':
        return 'audio';
      case 'file':
        return 'file';
      case 'sticker':
        return 'sticker';
      default:
        return 'file';
    }
  }

  private async findAccountsByExternalId(externalId: string) {
    return this.integrationService.findAccountsByProviderExternalId(
      'meta',
      externalId,
    );
  }
}
