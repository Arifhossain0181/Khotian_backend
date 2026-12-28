import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import type { WorkspaceRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateWorkspaceDto } from './dto/create-workspace.dto.js';

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listForUser(userId: string) {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: {
        userId,
        workspace: { deletedAt: null },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        role: true,
        workspace: {
          select: {
            id: true,
            name: true,
            slug: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (memberships.length > 0) {
      return memberships.map((m) => ({
        ...m.workspace,
        role: m.role,
      }));
    }

    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const created = await this.createPersonalWorkspace(user.id, user.name);
    return [{ ...created, role: 'OWNER' as WorkspaceRole }];
  }

  async getDefaultWorkspaceId(userId: string): Promise<string> {
    const list = await this.listForUser(userId);
    return list[0].id;
  }

  async create(userId: string, dto: CreateWorkspaceDto, ip?: string) {
    const name = dto.name.trim();
    const slug = `ws-${randomUUID().slice(0, 8)}`;

    const workspace = await this.prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: { name, slug },
        select: {
          id: true,
          name: true,
          slug: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      await tx.workspaceMember.create({
        data: {
          workspaceId: ws.id,
          userId,
          role: 'OWNER',
        },
      });
      return ws;
    });

    await this.audit.log({
      workspaceId: workspace.id,
      actorId: userId,
      action: 'WORKSPACE_CREATED',
      entityType: 'workspace',
      entityId: workspace.id,
      ip,
      metadata: { name: workspace.name },
    });

    return { ...workspace, role: 'OWNER' as WorkspaceRole };
  }

  async getForUser(workspaceId: string, userId: string) {
    const member = await this.assertMember(workspaceId, userId);
    return {
      ...member.workspace,
      role: member.role,
    };
  }

  async assertMember(
    workspaceId: string,
    userId: string,
    allowedRoles?: WorkspaceRole[],
  ) {
    const member = await this.prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId, userId },
      },
      select: {
        role: true,
        workspace: {
          select: {
            id: true,
            name: true,
            slug: true,
            createdAt: true,
            updatedAt: true,
            deletedAt: true,
          },
        },
      },
    });

    if (!member || member.workspace.deletedAt) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    if (allowedRoles && !allowedRoles.includes(member.role)) {
      throw new ForbiddenException('Insufficient workspace permissions');
    }

    return member;
  }

  private async createPersonalWorkspace(userId: string, name: string) {
    const slug = `ws-${randomUUID().slice(0, 8)}`;
    return this.prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: { name: `${name} Workspace`, slug },
        select: {
          id: true,
          name: true,
          slug: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      await tx.workspaceMember.create({
        data: { workspaceId: ws.id, userId, role: 'OWNER' },
      });
      return ws;
    });
  }
}
