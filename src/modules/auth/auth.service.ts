import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { RegisterDto, LoginDto, AuthResponseDto } from './dto';
import type {
  JwtPayload,
  JwtRefreshPayload,
} from './interfaces/jwt-payload.interface';

const BCRYPT_ROUNDS = 12;
const ACCESS_TOKEN_EXPIRATION = '15m';
const REFRESH_TOKEN_EXPIRATION = '30d';

@Injectable()
export class AuthService {
  private readonly accessTokenSecret: string;
  private readonly refreshTokenSecret: string;

  constructor(
    private readonly usersService: UsersService,
    private readonly workspacesService: WorkspacesService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {
    this.accessTokenSecret = this.configService.get<string>(
      'JWT_ACCESS_SECRET',
      '',
    );
    this.refreshTokenSecret = this.configService.get<string>(
      'JWT_REFRESH_SECRET',
      '',
    );

    if (!this.accessTokenSecret || !this.refreshTokenSecret) {
      throw new Error('JWT secrets must be configured');
    }
  }

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    // Check if workspace name already exists
    const existingWorkspace = await this.workspacesService.findByName(
      dto.workspaceName,
    );
    if (existingWorkspace) {
      throw new ConflictException('Workspace name already exists');
    }

    // Check if email is already used (global check for simplicity)
    const existingUser = await this.usersService.findByEmail(dto.email);
    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    // Use transaction to create workspace and user atomically
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Create workspace
      const workspace = await this.workspacesService.create(dto.workspaceName);

      // Create user as owner
      const user = await this.usersService.create({
        workspaceId: workspace.id,
        email: dto.email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        role: 'owner',
      });

      // Generate tokens
      const tokens = await this.generateTokens(
        user.id,
        user.workspaceId,
        user.email,
        user.role,
      );

      // Save refresh token hash
      const refreshTokenHash = await bcrypt.hash(
        tokens.refreshToken,
        BCRYPT_ROUNDS,
      );
      await this.usersService.updateRefreshTokenHash(user.id, refreshTokenHash);

      await queryRunner.commitTransaction();

      return {
        user: this.usersService.toResponseDto(user),
        tokens,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const user = await this.usersService.findByEmail(dto.email);

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status === 'blocked') {
      throw new UnauthorizedException('Account is blocked');
    }

    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Generate tokens
    const tokens = await this.generateTokens(
      user.id,
      user.workspaceId,
      user.email,
      user.role,
    );

    // Save refresh token hash
    const refreshTokenHash = await bcrypt.hash(
      tokens.refreshToken,
      BCRYPT_ROUNDS,
    );
    await this.usersService.updateRefreshTokenHash(user.id, refreshTokenHash);

    return {
      user: this.usersService.toResponseDto(user),
      tokens,
    };
  }

  async refresh(refreshToken: string): Promise<AuthResponseDto> {
    // Verify refresh token
    let payload: JwtRefreshPayload;
    try {
      payload = this.jwtService.verify<JwtRefreshPayload>(refreshToken, {
        secret: this.refreshTokenSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid token type');
    }

    const userId = payload.sub;

    // Get user
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    if (user.status === 'blocked') {
      throw new UnauthorizedException('Account is blocked');
    }

    // Verify refresh token hash matches
    const storedHash = await this.usersService.getRefreshTokenHash(userId);
    if (!storedHash) {
      throw new UnauthorizedException('No refresh token found');
    }

    const isTokenValid = await bcrypt.compare(refreshToken, storedHash);
    if (!isTokenValid) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Generate new tokens
    const tokens = await this.generateTokens(
      user.id,
      user.workspaceId,
      user.email,
      user.role,
    );

    // Save new refresh token hash
    const newRefreshTokenHash = await bcrypt.hash(
      tokens.refreshToken,
      BCRYPT_ROUNDS,
    );
    await this.usersService.updateRefreshTokenHash(
      user.id,
      newRefreshTokenHash,
    );

    return {
      user: this.usersService.toResponseDto(user),
      tokens,
    };
  }

  async logout(userId: string): Promise<void> {
    // Invalidate refresh token by removing the hash
    await this.usersService.updateRefreshTokenHash(userId, null);
  }

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);

    if (!user) {
      return null;
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return null;
    }

    return user;
  }

  private async generateTokens(
    userId: string,
    workspaceId: string,
    email: string,
    role: string,
  ) {
    const accessPayload: JwtPayload = {
      sub: userId,
      workspaceId,
      email,
      role: role as JwtPayload['role'],
    };

    const refreshPayload: JwtRefreshPayload = {
      sub: userId,
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.accessTokenSecret,
        expiresIn: ACCESS_TOKEN_EXPIRATION,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.refreshTokenSecret,
        expiresIn: REFRESH_TOKEN_EXPIRATION,
      }),
    ]);

    return {
      accessToken,
      refreshToken,
      expiresIn: 900, // 15 minutes in seconds
    };
  }
}
