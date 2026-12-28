import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import { vi } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const tx = {
    user: {
      create: vi.fn(),
    },
    workspace: {
      create: vi.fn(),
    },
    workspaceMember: {
      create: vi.fn(),
    },
  };

  const prisma = {
    user: {
      create: tx.user.create,
      findUnique: vi.fn(),
    },
    session: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (client: typeof tx) => Promise<unknown>)(tx);
      }
      return Promise.all(arg as Promise<unknown>[]);
    }),
  };

  const config = {
    getOrThrow: vi.fn((key: string) => {
      if (key === 'JWT_ACCESS_SECRET') return 'access-secret';
      if (key === 'JWT_REFRESH_SECRET') return 'refresh-secret';
      throw new Error(`missing ${key}`);
    }),
    get: vi.fn((key: string) => {
      if (key === 'JWT_ACCESS_EXPIRES_IN') return '15m';
      if (key === 'JWT_REFRESH_EXPIRES_IN') return '7d';
      return undefined;
    }),
  };

  let service: AuthService;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: new JwtService() },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  it('registers a user, creates default workspace, and returns tokens', async () => {
    tx.user.create.mockResolvedValue({
      id: 'u1',
      email: 'a@example.com',
      name: 'Alice',
      role: 'USER',
    });
    tx.workspace.create.mockResolvedValue({ id: 'w1' });
    tx.workspaceMember.create.mockResolvedValue({ id: 'wm1' });
    prisma.session.create.mockResolvedValue({ id: 's1' });

    const result = await service.register({
      name: 'Alice',
      email: 'A@EXAMPLE.COM',
      password: 'password123',
    });

    expect(tx.user.create).toHaveBeenCalled();
    expect(tx.workspace.create).toHaveBeenCalled();
    expect(tx.workspaceMember.create).toHaveBeenCalledWith({
      data: { workspaceId: 'w1', userId: 'u1', role: 'OWNER' },
    });
    expect(result.user.email).toBe('a@example.com');
    expect(result.tokens.accessToken).toBeTypeOf('string');
    expect(result.tokens.refreshToken).toBeTypeOf('string');
  });

  it('rejects duplicate email on register', async () => {
    tx.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );

    await expect(
      service.register({
        name: 'A',
        email: 'a@example.com',
        password: 'password123',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects invalid login', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      service.login({ email: 'a@example.com', password: 'password123' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects suspended or deleted user login', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'a@example.com',
      name: 'Alice',
      role: 'USER',
      status: 'SUSPENDED',
      deletedAt: null,
      passwordHash,
    });
    await expect(
      service.login({ email: 'a@example.com', password: 'password123' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('logs in with valid password', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'a@example.com',
      name: 'Alice',
      role: 'USER',
      status: 'ACTIVE',
      deletedAt: null,
      passwordHash,
    });
    prisma.session.create.mockResolvedValue({ id: 's1' });

    const result = await service.login({
      email: 'a@example.com',
      password: 'password123',
    });

    expect(result.user.id).toBe('u1');
    expect(result.tokens.accessToken).toBeTruthy();
  });

  it('revokes entire token family if a revoked refresh token is replayed', async () => {
    prisma.session.findUnique.mockResolvedValue({
      id: 's1',
      userId: 'u1',
      familyId: 'fam-1',
      refreshTokenHash: 'abc',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: new Date(),
    });

    await expect(
      service.refresh('u1', 's1', 'raw-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'fam-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
