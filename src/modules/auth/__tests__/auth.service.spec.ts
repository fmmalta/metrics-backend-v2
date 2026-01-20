/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/unbound-method */
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { UnauthorizedException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from '../auth.service';
import { UsersService } from '../../users/users.service';
import { WorkspacesService } from '../../workspaces/workspaces.service';

jest.mock('bcrypt');

describe('AuthService', () => {
  let service: AuthService;
  let usersService: jest.Mocked<UsersService>;
  let workspacesService: jest.Mocked<WorkspacesService>;
  let jwtService: jest.Mocked<JwtService>;

  const mockUsersService = {
    findByEmail: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    updateRefreshTokenHash: jest.fn(),
    getRefreshTokenHash: jest.fn(),
    toResponseDto: jest.fn(),
  };

  const mockWorkspacesService = {
    findByName: jest.fn(),
    create: jest.fn(),
  };

  const mockJwtService = {
    signAsync: jest.fn(),
    verify: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn((key: string, defaultValue: string) => {
      if (key === 'JWT_ACCESS_SECRET') return 'test-access-secret';
      if (key === 'JWT_REFRESH_SECRET') return 'test-refresh-secret';
      return defaultValue;
    }),
  };

  const mockQueryRunner = {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
  };

  const mockDataSource = {
    createQueryRunner: jest.fn(() => mockQueryRunner),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: WorkspacesService, useValue: mockWorkspacesService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    usersService = mockUsersService as any;
    workspacesService = mockWorkspacesService as any;
    jwtService = mockJwtService as any;
  });

  describe('register', () => {
    const registerDto = {
      workspaceName: 'Test Workspace',
      email: 'test@example.com',
      password: 'password123',
      firstName: 'John',
      lastName: 'Doe',
    };

    it('should register a new user successfully', async () => {
      const workspace = { id: 'workspace-uuid', name: 'Test Workspace' };
      const user = {
        id: 'user-uuid',
        workspaceId: workspace.id,
        email: registerDto.email,
        firstName: 'John',
        lastName: 'Doe',
        role: 'owner',
        status: 'active',
      };
      const tokens = {
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        expiresIn: 900,
      };

      workspacesService.findByName.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
      workspacesService.create.mockResolvedValue(workspace as any);
      usersService.create.mockResolvedValue(user as any);
      jwtService.signAsync
        .mockResolvedValueOnce(tokens.accessToken)
        .mockResolvedValueOnce(tokens.refreshToken);
      usersService.toResponseDto.mockReturnValue(user as any);

      const result = await service.register(registerDto);

      expect(result.user).toBeDefined();
      expect(result.tokens.accessToken).toBe(tokens.accessToken);
      expect(result.tokens.refreshToken).toBe(tokens.refreshToken);
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });

    it('should throw ConflictException if workspace name exists', async () => {
      workspacesService.findByName.mockResolvedValue({ id: 'existing' } as any);

      await expect(service.register(registerDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw ConflictException if email already registered', async () => {
      workspacesService.findByName.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue({ id: 'existing' } as any);

      await expect(service.register(registerDto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('login', () => {
    const loginDto = {
      email: 'test@example.com',
      password: 'password123',
    };

    const user = {
      id: 'user-uuid',
      workspaceId: 'workspace-uuid',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
      firstName: 'John',
      role: 'owner',
      status: 'active',
    };

    it('should login successfully with valid credentials', async () => {
      usersService.findByEmail.mockResolvedValue(user as any);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-refresh');
      usersService.toResponseDto.mockReturnValue(user as any);

      const result = await service.login(loginDto);

      expect(result.user).toBeDefined();
      expect(result.tokens.accessToken).toBe('access-token');
      expect(usersService.updateRefreshTokenHash).toHaveBeenCalled();
    });

    it('should throw UnauthorizedException for invalid email', async () => {
      usersService.findByEmail.mockResolvedValue(null);

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for invalid password', async () => {
      usersService.findByEmail.mockResolvedValue(user as any);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for blocked user', async () => {
      usersService.findByEmail.mockResolvedValue({
        ...user,
        status: 'blocked',
      } as any);

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('should clear refresh token hash', async () => {
      await service.logout('user-uuid');

      expect(usersService.updateRefreshTokenHash).toHaveBeenCalledWith(
        'user-uuid',
        null,
      );
    });
  });

  describe('refresh', () => {
    const user = {
      id: 'user-uuid',
      workspaceId: 'workspace-uuid',
      email: 'test@example.com',
      role: 'owner',
      status: 'active',
    };

    it('should refresh tokens successfully', async () => {
      jwtService.verify.mockReturnValue({
        sub: user.id,
        type: 'refresh',
      });
      usersService.findById.mockResolvedValue(user as any);
      usersService.getRefreshTokenHash.mockResolvedValue('stored-hash');
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.signAsync
        .mockResolvedValueOnce('new-access-token')
        .mockResolvedValueOnce('new-refresh-token');
      (bcrypt.hash as jest.Mock).mockResolvedValue('new-hashed-refresh');
      usersService.toResponseDto.mockReturnValue(user as any);

      const result = await service.refresh('valid-refresh-token');

      expect(result.tokens.accessToken).toBe('new-access-token');
      expect(result.tokens.refreshToken).toBe('new-refresh-token');
    });

    it('should throw UnauthorizedException for invalid refresh token', async () => {
      jwtService.verify.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      await expect(service.refresh('invalid-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if user not found', async () => {
      jwtService.verify.mockReturnValue({
        sub: 'user-uuid',
        type: 'refresh',
      });
      usersService.findById.mockResolvedValue(null);

      await expect(service.refresh('valid-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
