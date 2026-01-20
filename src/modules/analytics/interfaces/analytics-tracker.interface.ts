export interface LeadCreatedPayload {
  leadId: string;
  pipelineId: string;
  stageId: string;
  firstName: string;
  lastName?: string;
  email?: string;
}

export interface LeadStageMovedPayload {
  leadId: string;
  pipelineId: string;
  fromStageId: string | null;
  toStageId: string;
}

export interface MessageReceivedPayload {
  messageId: string;
  conversationId: string;
  senderId?: string;
  content?: string;
}

export interface MessageSentPayload {
  messageId: string;
  conversationId: string;
  recipientId?: string;
  content?: string;
}

export interface ConversationStartedPayload {
  conversationId: string;
  contactId?: string;
  channel?: string;
}

export const ANALYTICS_TRACKER = Symbol('ANALYTICS_TRACKER');

export interface IAnalyticsTracker {
  trackLeadCreated(
    workspaceId: string,
    payload: LeadCreatedPayload,
    occurredAt?: Date,
  ): Promise<void>;

  trackLeadStageMoved(
    workspaceId: string,
    payload: LeadStageMovedPayload,
    occurredAt?: Date,
  ): Promise<void>;

  trackMessageReceived(
    workspaceId: string,
    payload: MessageReceivedPayload,
    occurredAt?: Date,
  ): Promise<void>;

  trackMessageSent(
    workspaceId: string,
    payload: MessageSentPayload,
    occurredAt?: Date,
  ): Promise<void>;

  trackConversationStarted(
    workspaceId: string,
    payload: ConversationStartedPayload,
    occurredAt?: Date,
  ): Promise<void>;
}
