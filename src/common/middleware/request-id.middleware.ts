import { Injectable, type NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const HEADER = 'x-request-id';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(
    req: Request & { id?: string },
    res: Response,
    next: NextFunction,
  ): void {
    const incoming = req.header(HEADER);
    const sanitized =
      incoming && /^[A-Za-z0-9_.:-]{4,64}$/.test(incoming)
        ? incoming
        : randomUUID();
    req.id = sanitized;
    res.setHeader(HEADER, sanitized);
    next();
  }
}
