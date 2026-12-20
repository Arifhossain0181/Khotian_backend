import { ServiceUnavailableException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  check() {
    return { status: 'ok' };
  }

  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      throw new ServiceUnavailableException('Database is not ready', {
        cause: error,
      });
    }

    return { status: 'ready', database: 'ok' };
  }
}
