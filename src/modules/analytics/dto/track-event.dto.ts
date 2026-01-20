import {
  IsNotEmpty,
  IsString,
  IsUUID,
  IsOptional,
  IsDateString,
  IsObject,
  MaxLength,
  IsIn,
} from 'class-validator';
import type {
  AnalyticsEventType,
  EntityType,
} from '../entities/analytics-event.entity';

export class TrackEventDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsIn([
    'lead_created',
    'lead_stage_moved',
    'message_received',
    'message_sent',
    'conversation_started',
  ])
  type: AnalyticsEventType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @IsIn(['lead', 'message', 'conversation', 'stage'])
  entityType: EntityType;

  @IsString()
  @IsNotEmpty()
  @IsUUID()
  entityId: string;

  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}
