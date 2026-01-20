import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Workspace } from './entities/workspace.entity';

@Injectable()
export class WorkspacesService {
  constructor(
    @InjectRepository(Workspace)
    private readonly workspaceRepository: Repository<Workspace>,
  ) {}

  async findById(id: string): Promise<Workspace | null> {
    return this.workspaceRepository.findOne({
      where: { id },
    });
  }

  async findByName(name: string): Promise<Workspace | null> {
    return this.workspaceRepository.findOne({
      where: { name },
    });
  }

  async create(name: string): Promise<Workspace> {
    const slug = this.generateSlug(name);

    const workspace = this.workspaceRepository.create({
      name,
      slug,
    });

    return this.workspaceRepository.save(workspace);
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }
}
