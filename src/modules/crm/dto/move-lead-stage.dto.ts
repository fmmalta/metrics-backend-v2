import { IsNotEmpty, IsUUID } from 'class-validator';

export class MoveLeadStageDto {
  @IsUUID()
  @IsNotEmpty()
  toStageId: string;
}
