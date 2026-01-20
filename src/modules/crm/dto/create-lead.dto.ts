import {
  IsNotEmpty,
  IsString,
  MaxLength,
  IsOptional,
  IsEmail,
  IsUUID,
  IsArray,
  IsIn,
} from 'class-validator';
import type { LeadSource } from '../entities/lead.entity';

export class CreateLeadDto {
  @IsUUID()
  @IsNotEmpty()
  pipelineId: string;

  @IsUUID()
  @IsNotEmpty()
  stageId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  firstName: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  lastName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tagsJson?: string[];

  @IsOptional()
  @IsIn(['manual', 'import', 'api', 'webhook'])
  source?: LeadSource;
}
