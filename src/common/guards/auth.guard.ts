import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import type { AuthenticatedUser } from '../interfaces/user.interface';

/**
 * @deprecated Use JwtAuthGuard from auth module instead
 * This guard is kept for backwards compatibility but should be replaced
 * with the passport-based JwtAuthGuard
 */
@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    // In a real implementation, this would validate JWT and extract user
    // For now, we expect the auth middleware to have already set req.user
    const user = request.user as AuthenticatedUser | undefined;

    if (!user?.id || !user?.workspaceId) {
      throw new UnauthorizedException('User not authenticated');
    }

    return true;
  }
}
