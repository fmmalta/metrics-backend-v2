import {
  Controller,
  Get,
  Post,
  Query,
  Param,
  Body,
  Res,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/user.interface';
import { MetaService } from '../services/meta.service';
import { OAuthCallbackDto, EnableAccountDto } from '../dto';

@Controller('integrations/meta')
export class MetaController {
  constructor(
    private readonly metaService: MetaService,
    private readonly configService: ConfigService,
  ) {}

  @Get('connect')
  @UseGuards(AuthGuard)
  connect(@CurrentUser() user: AuthenticatedUser, @Res() res: Response): void {
    const url = this.metaService.generateConnectUrl(user.workspaceId);
    res.redirect(url);
  }

  @Get('callback')
  async callback(
    @Query() query: OAuthCallbackDto,
    @Res() res: Response,
  ): Promise<void> {
    const frontendUrl = this.configService.get<string>(
      'FRONTEND_URL',
      'http://localhost:3000',
    );

    if (query.error) {
      res.redirect(
        `${frontendUrl}/settings/integrations?error=${encodeURIComponent(query.error_description || query.error)}`,
      );
      return;
    }

    const result = await this.metaService.handleOAuthCallback(
      query.code,
      query.state,
    );

    if (result.success) {
      res.redirect(`${frontendUrl}/settings/integrations?success=true`);
    } else {
      res.redirect(
        `${frontendUrl}/settings/integrations?error=${encodeURIComponent(result.error || 'Unknown error')}`,
      );
    }
  }

  @Get('accounts')
  @UseGuards(AuthGuard)
  async listAccounts(@CurrentUser() user: AuthenticatedUser) {
    return this.metaService.listAccounts(user.workspaceId);
  }

  @Post('accounts/:accountId/enable')
  @UseGuards(AuthGuard)
  async enableAccount(
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Body() dto: EnableAccountDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const account = await this.metaService.enableAccount(
      accountId,
      user.workspaceId,
      dto.syncConversations ?? true,
    );

    return {
      id: account.id,
      type: account.type,
      displayName: account.displayName,
      isEnabled: account.isEnabled,
    };
  }
}
