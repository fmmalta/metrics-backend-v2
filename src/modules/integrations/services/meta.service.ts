import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { MetaGraphClient } from '../clients/meta-graph.client';
import { IntegrationService } from './integration.service';
import { generateOAuthState, validateOAuthState } from '../utils';
import type { IntegrationAccount } from '../entities/integration-account.entity';

export interface MetaAccountInfo {
  id: string;
  type: 'page' | 'instagram';
  externalId: string;
  displayName: string;
  isEnabled: boolean;
  metadata: Record<string, unknown>;
}

@Injectable()
export class MetaService {
  private readonly logger = new Logger(MetaService.name);

  constructor(
    private readonly metaClient: MetaGraphClient,
    private readonly integrationService: IntegrationService,
    @InjectQueue('meta')
    private readonly metaQueue: Queue,
  ) {}

  generateConnectUrl(workspaceId: string): string {
    const state = generateOAuthState(workspaceId);
    return this.metaClient.getAuthorizationUrl(state);
  }

  async handleOAuthCallback(
    code: string,
    state: string,
  ): Promise<{ success: boolean; workspaceId?: string; error?: string }> {
    // Validate state
    const validation = validateOAuthState(state);
    if (!validation.isValid || !validation.workspaceId) {
      return { success: false, error: validation.error ?? 'Invalid state' };
    }

    const workspaceId = validation.workspaceId;

    try {
      // Exchange code for short-lived token
      const tokenResponse = await this.metaClient.exchangeCodeForToken(code);

      // Exchange for long-lived token
      const longLivedToken = await this.metaClient.getLongLivedToken(
        tokenResponse.access_token,
      );

      // Calculate token expiration (typically 60 days for long-lived)
      const expiresAt = longLivedToken.expires_in
        ? new Date(Date.now() + longLivedToken.expires_in * 1000)
        : null;

      // Get or create integration
      const integration = await this.integrationService.findOrCreateIntegration(
        workspaceId,
        'meta',
      );

      // List pages and save accounts
      const pages = await this.metaClient.listPages(
        longLivedToken.access_token,
      );

      for (const page of pages) {
        // Save page account
        await this.integrationService.upsertAccount(
          integration.id,
          'page',
          page.id,
          page.name,
          page.access_token,
          expiresAt,
          {
            category: page.category,
            hasInstagramAccount: !!page.instagram_business_account,
          },
        );

        // If page has Instagram account, save it too
        if (page.instagram_business_account) {
          const igAccount = await this.metaClient.getInstagramAccount(
            page.instagram_business_account.id,
            page.access_token,
          );

          await this.integrationService.upsertAccount(
            integration.id,
            'instagram',
            igAccount.id,
            igAccount.name || igAccount.username,
            page.access_token, // Use page token for IG
            expiresAt,
            {
              username: igAccount.username,
              profilePictureUrl: igAccount.profile_picture_url,
              linkedPageId: page.id,
            },
          );
        }

        // Subscribe page to webhooks
        try {
          await this.metaClient.subscribePageToWebhooks(
            page.id,
            page.access_token,
          );
        } catch (error) {
          this.logger.warn(
            `Failed to subscribe page ${page.id} to webhooks`,
            error,
          );
        }
      }

      return { success: true, workspaceId };
    } catch (error) {
      this.logger.error('OAuth callback failed', error);
      return { success: false, error: 'Failed to complete OAuth flow' };
    }
  }

  async listAccounts(workspaceId: string): Promise<MetaAccountInfo[]> {
    const integration =
      await this.integrationService.findIntegrationByWorkspace(
        workspaceId,
        'meta',
      );

    if (!integration) {
      return [];
    }

    const accounts = await this.integrationService.getAccountsByIntegration(
      integration.id,
    );

    return accounts.map((account) => ({
      id: account.id,
      type: account.type as 'page' | 'instagram',
      externalId: account.externalId,
      displayName: account.displayName,
      isEnabled: account.isEnabled,
      metadata: account.metadata,
    }));
  }

  async enableAccount(
    accountId: string,
    workspaceId: string,
    syncConversations = true,
  ): Promise<IntegrationAccount> {
    const account = await this.integrationService.getAccountById(accountId);

    // Verify workspace ownership
    if (account.integration.workspaceId !== workspaceId) {
      throw new BadRequestException(
        'Account does not belong to this workspace',
      );
    }

    const enabledAccount =
      await this.integrationService.enableAccount(accountId);

    // Enqueue initial sync job if requested
    if (syncConversations) {
      await this.metaQueue.add(
        'sync:conversations',
        {
          integrationAccountId: accountId,
          workspaceId,
        },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );
    }

    return enabledAccount;
  }

  async processWebhookEvent(eventId: string): Promise<void> {
    const event = await this.integrationService.getWebhookEvent(eventId);

    if (!event) {
      this.logger.warn(`Webhook event ${eventId} not found`);
      return;
    }

    try {
      // Process the Meta webhook payload
      await this.processMetaPayload(event.payload);

      await this.integrationService.updateWebhookEventStatus(
        eventId,
        'processed',
      );
    } catch (error) {
      this.logger.error(`Failed to process webhook event ${eventId}`, error);
      await this.integrationService.updateWebhookEventStatus(
        eventId,
        'failed',
        error instanceof Error ? error.message : 'Unknown error',
      );
    }
  }

  private async processMetaPayload(
    payload: Record<string, unknown>,
  ): Promise<void> {
    const entries = payload.entry as Array<{
      id: string;
      time: number;
      messaging?: Array<{
        sender: { id: string };
        recipient: { id: string };
        timestamp: number;
        message?: {
          mid: string;
          text?: string;
          attachments?: Array<{
            type: string;
            payload: { url?: string };
          }>;
        };
      }>;
    }>;

    if (!entries || !Array.isArray(entries)) {
      return;
    }

    for (const entry of entries) {
      const messaging = entry.messaging;
      if (!messaging) continue;

      for (const event of messaging) {
        if (event.message) {
          // Enqueue message processing
          await this.metaQueue.add(
            'process:message',
            {
              pageId: entry.id,
              senderId: event.sender.id,
              recipientId: event.recipient.id,
              timestamp: event.timestamp,
              message: event.message,
            },
            {
              attempts: 3,
              backoff: { type: 'exponential', delay: 1000 },
            },
          );
        }
      }
    }
  }
}
