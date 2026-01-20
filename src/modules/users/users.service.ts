import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { UpdateMeDto } from './dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { id },
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { email: email.toLowerCase().trim() },
    });
  }

  async findByWorkspaceAndEmail(
    workspaceId: string,
    email: string,
  ): Promise<User | null> {
    return this.userRepository.findOne({
      where: {
        workspaceId,
        email: email.toLowerCase().trim(),
      },
    });
  }

  async create(data: {
    workspaceId: string;
    email: string;
    passwordHash: string;
    firstName: string;
    lastName?: string;
    role?: User['role'];
  }): Promise<User> {
    const user = this.userRepository.create({
      workspaceId: data.workspaceId,
      email: data.email.toLowerCase().trim(),
      passwordHash: data.passwordHash,
      firstName: data.firstName,
      lastName: data.lastName ?? null,
      role: data.role ?? 'owner',
      status: 'active',
    });

    return this.userRepository.save(user);
  }

  async updateRefreshTokenHash(
    userId: string,
    refreshTokenHash: string | null,
  ): Promise<void> {
    await this.userRepository.update(userId, { refreshTokenHash });
  }

  async getRefreshTokenHash(userId: string): Promise<string | null> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['refreshTokenHash'],
    });

    return user?.refreshTokenHash ?? null;
  }

  async updateMe(userId: string, dto: UpdateMeDto): Promise<User> {
    const user = await this.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (dto.firstName !== undefined) {
      user.firstName = dto.firstName;
    }

    if (dto.lastName !== undefined) {
      user.lastName = dto.lastName;
    }

    return this.userRepository.save(user);
  }

  toResponseDto(user: User) {
    return {
      id: user.id,
      workspaceId: user.workspaceId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
