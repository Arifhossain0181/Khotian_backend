import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthenticatedUser, AccessTokenPayload, RefreshTokenPayload } from './auth.types.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { LoginDto } from './dto/login.dto.js';

type TokenPair = {
  accessToken: string;
  refreshToken: string;
};

type AuthResponse = {
  user: AuthenticatedUser;
  tokens: TokenPair;
};

const ACCESS_TOKEN_TYPE = 'access' as const;
const REFRESH_TOKEN_TYPE = 'refresh' as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();
    const passwordHash = await bcrypt.hash(dto.password, 12);

    let user;
    try {
      user = await this.prisma.user.create({
        data: { email, name, passwordHash },
        select: { id: true, email: true, role: true, name: true },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }

    const tokens = await this.issueTokens(user);
    return { user, tokens };
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, role: true, name: true, passwordHash: true },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const safeUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    };
    const tokens = await this.issueTokens(safeUser);
    return { user: safeUser, tokens };
  }

  async refresh(userId: string, sessionId: string, refreshToken: string): Promise<TokenPair> {
    const session = await this.prisma.refreshSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        userId: true,
        tokenHash: true,
        expiresAt: true,
        revokedAt: true,
      },
    });

    if (!session || session.userId !== userId) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token is expired or revoked');
    }

    const presentedHash = this.hashToken(refreshToken);
    if (presentedHash !== session.tokenHash) {
      await this.prisma.refreshSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, name: true },
    });
    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const next = await this.createSessionTokens(user);
    await this.prisma.$transaction([
      this.prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshSession.create({
        data: {
          id: next.sessionId,
          userId: user.id,
          tokenHash: this.hashToken(next.refreshToken),
          expiresAt: next.refreshExpiresAt,
        },
      }),
    ]);

    return { accessToken: next.accessToken, refreshToken: next.refreshToken };
  }

  async logout(userId: string, sessionId: string): Promise<{ ok: true }> {
    await this.prisma.refreshSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async me(userId: string): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, name: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return user;
  }

  private async issueTokens(user: AuthenticatedUser): Promise<TokenPair> {
    const issued = await this.createSessionTokens(user);
    await this.prisma.refreshSession.create({
      data: {
        id: issued.sessionId,
        userId: user.id,
        tokenHash: this.hashToken(issued.refreshToken),
        expiresAt: issued.refreshExpiresAt,
      },
    });
    return { accessToken: issued.accessToken, refreshToken: issued.refreshToken };
  }

  private async createSessionTokens(user: AuthenticatedUser): Promise<{
    sessionId: string;
    accessToken: string;
    refreshToken: string;
    refreshExpiresAt: Date;
  }> {
    const sessionId = randomUUID();
    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      type: ACCESS_TOKEN_TYPE,
    };
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      sid: sessionId,
      type: REFRESH_TOKEN_TYPE,
    };

    const accessSecret = this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
    const refreshSecret = this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    const accessExpiresIn = (this.config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m') as JwtSignOptions['expiresIn'];
    const refreshExpiresIn = (this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d') as JwtSignOptions['expiresIn'];

    const accessToken = await this.jwt.signAsync(accessPayload, {
      secret: accessSecret,
      expiresIn: accessExpiresIn,
    });
    const refreshToken = await this.jwt.signAsync(refreshPayload, {
      secret: refreshSecret,
      expiresIn: refreshExpiresIn,
    });

    return {
      sessionId,
      accessToken,
      refreshToken,
      refreshExpiresAt: this.expiresAtFromNow(String(refreshExpiresIn)),
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private expiresAtFromNow(duration: string): Date {
    const ms = this.parseDurationMs(duration);
    return new Date(Date.now() + ms);
  }

  private parseDurationMs(value: string): number {
    const match = /^(\d+)([smhd])$/.exec(value.trim());
    if (!match) {
      const asNumber = Number(value);
      if (Number.isFinite(asNumber) && asNumber > 0) return asNumber * 1000;
      return 7 * 24 * 60 * 60 * 1000;
    }
    const amount = Number(match[1]);
    const unit = match[2];
    const multipliers: Record<string, number> = {
      s: 1000,
      m: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
    };
    return amount * multipliers[unit];
  }
}
