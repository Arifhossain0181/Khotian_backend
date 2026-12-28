import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WorkspacesService } from './workspaces.service.js';

describe('WorkspacesService', () => {
  const tx = {
    workspace: { create: vi.fn() },
    workspaceMember: { create: vi.fn() },
  };

  const prisma = {
    workspaceMember: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    user: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };

  const audit = {
    log: vi.fn().mockResolvedValue(undefined),
  };

  let service: WorkspacesService;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        WorkspacesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = moduleRef.get(WorkspacesService);
  });

  it('auto-creates a personal workspace if user has none', async () => {
    prisma.workspaceMember.findMany.mockResolvedValue([]);
    prisma.user.findFirst.mockResolvedValue({ id: 'u1', name: 'Arif' });
    tx.workspace.create.mockResolvedValue({
      id: 'w1',
      name: 'Arif Workspace',
      slug: 'ws-1234',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    tx.workspaceMember.create.mockResolvedValue({ id: 'wm1' });

    const list = await service.listForUser('u1');
    expect(list).toHaveLength(1);
    expect(list[0].role).toBe('OWNER');
  });

  it('throws ForbiddenException when user is not a member of workspace', async () => {
    prisma.workspaceMember.findUnique.mockResolvedValue(null);
    await expect(service.assertMember('w2', 'u1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('throws ForbiddenException when workspace role is insufficient', async () => {
    prisma.workspaceMember.findUnique.mockResolvedValue({
      role: 'VIEWER',
      workspace: {
        id: 'w1',
        name: 'WS',
        slug: 'ws-1',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      },
    });
    await expect(
      service.assertMember('w1', 'u1', ['OWNER', 'ADMIN', 'MEMBER']),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
