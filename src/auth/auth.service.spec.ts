import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcryptjs';
import { Prisma } from '../generated/prisma/client.js';

describe('AuthService', () => {
  const prisma = {
    user: {
      create: vi.fn(),
      findUnique: vi.fn(),
    },
    refreshSession: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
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

  it('registers a user and returns tokens', async () => {
    prisma.user.create.mockResolvedValue({
      id: 'u1',
      email: 'a@example.com',
      name: 'Alice',
      role: 'USER',
    });
    prisma.refreshSession.create.mockResolvedValue({ id: 's1' });

    const result = await service.register({
      name: 'Alice',
      email: 'A@EXAMPLE.COM',
      password: 'password123',
    });

    expect(prisma.user.create).toHaveBeenCalled();
    expect(result.user.email).toBe('a@example.com');
    expect(result.tokens.accessToken).toBeTypeOf('string');
    expect(result.tokens.refreshToken).toBeTypeOf('string');
  });

  it('rejects duplicate email on register', async () => {
    prisma.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );

    await expect(
      service.register({ name: 'A', email: 'a@example.com', password: 'password123' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects invalid login', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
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
      passwordHash,
    });
    prisma.refreshSession.create.mockResolvedValue({ id: 's1' });

    const result = await service.login({
      email: 'a@example.com',
      password: 'password123',
    });

    expect(result.user.id).toBe('u1');
    expect(result.tokens.accessToken).toBeTruthy();
  });
});
