import { Controller, Post, Get, Body, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/user.interface';
import { AnalyticsService } from '../services/analytics.service';
import { TrackEventDto } from '../dto/track-event.dto';
import { OverviewQueryDto } from '../dto/overview-query.dto';
import type { OverviewResponse } from '../dto/overview-response.dto';
import { AnalyticsEvent } from '../entities/analytics-event.entity';

@Controller('analytics')
@UseGuards(AuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Post('events')
  async trackEvent(
    @Body() dto: TrackEventDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AnalyticsEvent> {
    return this.analyticsService.track(dto, user.workspaceId);
  }

  @Get('overview')
  async getOverview(
    @Query() query: OverviewQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OverviewResponse> {
    const from = new Date(query.from);
    const to = new Date(query.to);
    // Set 'to' to end of day
    to.setHours(23, 59, 59, 999);

    return this.analyticsService.getOverview(user.workspaceId, from, to);
  }
}
