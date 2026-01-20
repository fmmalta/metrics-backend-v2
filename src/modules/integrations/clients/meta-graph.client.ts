import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance, AxiosError } from 'axios';

export interface MetaTokenResponse {
  access_token: string;
  token_type: string;
  expires_in?: number;
}

export interface MetaPage {
  id: string;
  name: string;
  access_token: string;
  category?: string;
  instagram_business_account?: {
    id: string;
  };
}

export interface MetaInstagramAccount {
  id: string;
  name: string;
  username: string;
  profile_picture_url?: string;
}

export interface MetaConversation {
  id: string;
  updated_time: string;
  participants: {
    data: Array<{
      id: string;
      name?: string;
      email?: string;
    }>;
  };
  messages?: {
    data: Array<MetaMessage>;
  };
}

export interface MetaMessage {
  id: string;
  created_time: string;
  from: {
    id: string;
    name?: string;
    email?: string;
  };
  to?: {
    data: Array<{
      id: string;
      name?: string;
    }>;
  };
  message?: string;
  attachments?: {
    data: Array<{
      id: string;
      mime_type?: string;
      name?: string;
      size?: number;
      file_url?: string;
      image_data?: {
        url: string;
        width: number;
        height: number;
      };
      video_data?: {
        url: string;
        width: number;
        height: number;
      };
    }>;
  };
}

@Injectable()
export class MetaGraphClient {
  private readonly logger = new Logger(MetaGraphClient.name);
  private readonly client: AxiosInstance;
  private readonly appId: string;
  private readonly appSecret: string;
  private readonly redirectUrl: string;
  private readonly apiVersion = 'v18.0';

  constructor(private readonly configService: ConfigService) {
    this.appId = this.configService.get<string>('META_APP_ID', '');
    this.appSecret = this.configService.get<string>('META_APP_SECRET', '');
    this.redirectUrl = this.configService.get<string>('META_REDIRECT_URL', '');

    this.client = axios.create({
      baseURL: `https://graph.facebook.com/${this.apiVersion}`,
      timeout: 30000,
    });

    // Add rate limit handling with exponential backoff
    this.client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        if (error.response?.status === 429) {
          const retryAfter =
            parseInt(error.response.headers['retry-after'] as string, 10) || 60;

          this.logger.warn(`Rate limited, retrying after ${retryAfter}s`);
          await this.sleep(retryAfter * 1000);

          return this.client.request(error.config!);
        }
        throw error;
      },
    );
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  getAuthorizationUrl(state: string): string {
    const scopes = [
      'pages_show_list',
      'pages_messaging',
      'pages_manage_metadata',
      'instagram_basic',
      'instagram_manage_messages',
      'business_management',
    ].join(',');

    const params = new URLSearchParams({
      client_id: this.appId,
      redirect_uri: this.redirectUrl,
      scope: scopes,
      state,
      response_type: 'code',
    });

    return `https://www.facebook.com/${this.apiVersion}/dialog/oauth?${params.toString()}`;
  }

  async exchangeCodeForToken(code: string): Promise<MetaTokenResponse> {
    const response = await this.client.get<MetaTokenResponse>(
      '/oauth/access_token',
      {
        params: {
          client_id: this.appId,
          client_secret: this.appSecret,
          redirect_uri: this.redirectUrl,
          code,
        },
      },
    );

    return response.data;
  }

  async getLongLivedToken(shortLivedToken: string): Promise<MetaTokenResponse> {
    const response = await this.client.get<MetaTokenResponse>(
      '/oauth/access_token',
      {
        params: {
          grant_type: 'fb_exchange_token',
          client_id: this.appId,
          client_secret: this.appSecret,
          fb_exchange_token: shortLivedToken,
        },
      },
    );

    return response.data;
  }

  async listPages(accessToken: string): Promise<MetaPage[]> {
    const response = await this.client.get<{ data: MetaPage[] }>(
      '/me/accounts',
      {
        params: {
          access_token: accessToken,
          fields:
            'id,name,access_token,category,instagram_business_account{id}',
        },
      },
    );

    return response.data.data;
  }

  async getInstagramAccount(
    igAccountId: string,
    accessToken: string,
  ): Promise<MetaInstagramAccount> {
    const response = await this.client.get<MetaInstagramAccount>(
      `/${igAccountId}`,
      {
        params: {
          access_token: accessToken,
          fields: 'id,name,username,profile_picture_url',
        },
      },
    );

    return response.data;
  }

  async listConversations(
    pageId: string,
    accessToken: string,
    platform: 'messenger' | 'instagram' = 'messenger',
    limit = 25,
  ): Promise<MetaConversation[]> {
    const endpoint =
      platform === 'instagram'
        ? `/${pageId}/conversations`
        : `/${pageId}/conversations`;

    const response = await this.client.get<{ data: MetaConversation[] }>(
      endpoint,
      {
        params: {
          access_token: accessToken,
          fields:
            'id,updated_time,participants,messages.limit(10){id,created_time,from,to,message,attachments}',
          platform: platform === 'instagram' ? 'instagram' : undefined,
          limit,
        },
      },
    );

    return response.data.data;
  }

  async getConversation(
    conversationId: string,
    accessToken: string,
  ): Promise<MetaConversation> {
    const response = await this.client.get<MetaConversation>(
      `/${conversationId}`,
      {
        params: {
          access_token: accessToken,
          fields:
            'id,updated_time,participants,messages.limit(50){id,created_time,from,to,message,attachments}',
        },
      },
    );

    return response.data;
  }

  async getMessages(
    conversationId: string,
    accessToken: string,
    limit = 50,
  ): Promise<MetaMessage[]> {
    const response = await this.client.get<{ data: MetaMessage[] }>(
      `/${conversationId}/messages`,
      {
        params: {
          access_token: accessToken,
          fields: 'id,created_time,from,to,message,attachments',
          limit,
        },
      },
    );

    return response.data.data;
  }

  async sendMessage(
    recipientId: string,
    message: string,
    accessToken: string,
    pageId: string,
  ): Promise<{ message_id: string; recipient_id: string }> {
    const response = await this.client.post<{
      message_id: string;
      recipient_id: string;
    }>(
      `/${pageId}/messages`,
      {
        recipient: { id: recipientId },
        message: { text: message },
        messaging_type: 'RESPONSE',
      },
      {
        params: { access_token: accessToken },
      },
    );

    return response.data;
  }

  async subscribePageToWebhooks(
    pageId: string,
    accessToken: string,
  ): Promise<void> {
    await this.client.post(
      `/${pageId}/subscribed_apps`,
      {
        subscribed_fields: ['messages', 'messaging_postbacks', 'message_reads'],
      },
      {
        params: { access_token: accessToken },
      },
    );
  }
}
