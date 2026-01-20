import type { UserRole, UserStatus } from '../../users/entities/user.entity';

export class UserResponseDto {
  id: string;
  workspaceId: string;
  email: string;
  firstName: string;
  lastName: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export class AuthTokensDto {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export class AuthResponseDto {
  user: UserResponseDto;
  tokens: AuthTokensDto;
}
