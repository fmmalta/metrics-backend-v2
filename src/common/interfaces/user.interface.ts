import type { UserRole } from '../../modules/users/entities/user.entity';

export interface AuthenticatedUser {
  id: string;
  workspaceId: string;
  email: string;
  role: UserRole;
}
