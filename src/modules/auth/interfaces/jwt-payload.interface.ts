import type { UserRole } from '../../users/entities/user.entity';

export interface JwtPayload {
  sub: string; // userId
  workspaceId: string;
  email: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

export interface JwtRefreshPayload {
  sub: string; // userId
  type: 'refresh';
  iat?: number;
  exp?: number;
}
