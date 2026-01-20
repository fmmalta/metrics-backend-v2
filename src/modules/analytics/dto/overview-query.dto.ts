import { IsNotEmpty, IsDateString } from 'class-validator';

export class OverviewQueryDto {
  @IsDateString()
  @IsNotEmpty()
  from: string;

  @IsDateString()
  @IsNotEmpty()
  to: string;
}
