import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthService } from './health.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('HealthService', () => {
  it('reports database readiness failures as unavailable', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        HealthService,
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: vi.fn().mockRejectedValue(new Error('Database offline')),
          },
        },
      ],
    }).compile();

    const healthService = moduleRef.get(HealthService);
    await expect(healthService.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await moduleRef.close();
  });
});
