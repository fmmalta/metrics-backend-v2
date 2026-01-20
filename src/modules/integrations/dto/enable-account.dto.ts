import { IsBoolean, IsOptional } from 'class-validator';

export class EnableAccountDto {
  @IsOptional()
  @IsBoolean()
  syncConversations?: boolean;
}
