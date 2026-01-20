import {
  IsString,
  MaxLength,
  IsOptional,
  IsEmail,
  IsArray,
  IsDateString,
} from 'class-validator';

export class UpdateLeadDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  firstName?: string;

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
  @IsDateString()
  lastContactedAt?: string;
}
