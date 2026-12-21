import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { RefreshTokenPayload } from '../auth.types.js';

export type RefreshRequestUser = {
  userId: string;
  sessionId: string;
  refreshToken: string;
};

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(Strategy, 'jwt-refresh') {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromBodyField('refreshToken'),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      passReqToCallback: true,
    });
  }

  validate(req: { body?: { refreshToken?: string } }, payload: RefreshTokenPayload): RefreshRequestUser {
    if (payload.type !== 'refresh' || !payload.sid || !payload.sub) {
      throw new Error('Invalid refresh token');
    }
    const refreshToken = req.body?.refreshToken;
    if (!refreshToken) {
      throw new Error('Refresh token missing');
    }
    return { userId: payload.sub, sessionId: payload.sid, refreshToken };
  }
}
