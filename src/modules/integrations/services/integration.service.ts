import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Integration,
  IntegrationProvider,
} from '../entities/integration.entity';
import {
  IntegrationAccount,
  IntegrationAccountType,
} from '../entities/integration-account.entity';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { encrypt, decrypt, hashPayload } from '../utils';

@Injectable()
export class IntegrationService {
  constructor(
    @InjectRepository(Integration)
    private readonly integrationRepository: Repository<Integration>,
    @InjectRepository(IntegrationAccount)
    private readonly accountRepository: Repository<IntegrationAccount>,
    @InjectRepository(WebhookEvent)
    private readonly webhookEventRepository: Repository<WebhookEvent>,
  ) {}

  async findOrCreateIntegration(
    workspaceId: string,
    provider: IntegrationProvider,
  ): Promise<Integration> {
    let integration = await this.integrationRepository.findOne({
      where: { workspaceId, provider },
    });

    if (!integration) {
      integration = this.integrationRepository.create({
        workspaceId,
        provider,
        status: 'active',
      });
      integration = await this.integrationRepository.save(integration);
    }

    return integration;
  }

  async findIntegrationByWorkspace(
    workspaceId: string,
    provider: IntegrationProvider,
  ): Promise<Integration | null> {
    return this.integrationRepository.findOne({
      where: { workspaceId, provider },
      relations: ['accounts'],
    });
  }

  async upsertAccount(
    integrationId: string,
    type: IntegrationAccountType,
    externalId: string,
    displayName: string,
    accessToken: string,
    tokenExpiresAt: Date | null,
    metadata: Record<string, unknown> = {},
  ): Promise<IntegrationAccount> {
    let account = await this.accountRepository.findOne({
      where: { integrationId, externalId },
    });

    const encryptedToken = encrypt(accessToken);

    if (account) {
      account.displayName = displayName;
      account.accessTokenEncrypted = encryptedToken;
      account.tokenExpiresAt = tokenExpiresAt;
      account.metadata = { ...account.metadata, ...metadata };
    } else {
      account = this.accountRepository.create({
        integrationId,
        type,
        externalId,
        displayName,
        accessTokenEncrypted: encryptedToken,
        tokenExpiresAt,
        metadata,
      });
    }

    return this.accountRepository.save(account);
  }

  async getAccountsByIntegration(
    integrationId: string,
  ): Promise<IntegrationAccount[]> {
    return this.accountRepository.find({
      where: { integrationId },
    });
  }

  async getAccountById(accountId: string): Promise<IntegrationAccount> {
    const account = await this.accountRepository.findOne({
      where: { id: accountId },
      relations: ['integration'],
    });

    if (!account) {
      throw new NotFoundException('Integration account not found');
    }

    return account;
  }

  async getAccountByExternalId(
    workspaceId: string,
    provider: string,
    externalId: string,
  ): Promise<IntegrationAccount | null> {
    return this.accountRepository
      .createQueryBuilder('account')
      .innerJoin('account.integration', 'integration')
      .where('integration.workspaceId = :workspaceId', { workspaceId })
      .andWhere('integration.provider = :provider', { provider })
      .andWhere('account.externalId = :externalId', { externalId })
      .getOne();
  }

  async findAccountsByProviderExternalId(
    provider: string,
    externalId: string,
  ): Promise<IntegrationAccount[]> {
    return this.accountRepository
      .createQueryBuilder('account')
      .innerJoinAndSelect('account.integration', 'integration')
      .where('integration.provider = :provider', { provider })
      .andWhere('account.externalId = :externalId', { externalId })
      .getMany();
  }

  async enableAccount(accountId: string): Promise<IntegrationAccount> {
    const account = await this.getAccountById(accountId);
    account.isEnabled = true;
    return this.accountRepository.save(account);
  }

  async disableAccount(accountId: string): Promise<IntegrationAccount> {
    const account = await this.getAccountById(accountId);
    account.isEnabled = false;
    return this.accountRepository.save(account);
  }

  decryptAccessToken(account: IntegrationAccount): string {
    return decrypt(account.accessTokenEncrypted);
  }

  async createWebhookEvent(
    provider: string,
    payload: Record<string, unknown>,
    workspaceId?: string,
    externalEventId?: string,
  ): Promise<WebhookEvent> {
    const payloadHash = hashPayload(payload);

    // Check for duplicate using hash if no externalEventId
    if (!externalEventId) {
      const existing = await this.webhookEventRepository.findOne({
        where: { provider, payloadHash },
      });
      if (existing) {
        return existing;
      }
    }

    const event = this.webhookEventRepository.create({
      provider,
      payload,
      workspaceId: workspaceId ?? null,
      externalEventId: externalEventId ?? null,
      payloadHash,
      status: 'pending',
    });

    return this.webhookEventRepository.save(event);
  }

  async getWebhookEvent(eventId: string): Promise<WebhookEvent | null> {
    return this.webhookEventRepository.findOne({
      where: { id: eventId },
    });
  }

  async updateWebhookEventStatus(
    eventId: string,
    status: 'processed' | 'failed',
    error?: string,
  ): Promise<void> {
    await this.webhookEventRepository.update(eventId, {
      status,
      processedAt: new Date(),
      error: error ?? null,
    });
  }
}
