import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';

describe('Health endpoints (e2e)', () => {
  let app: INestApplication<App> | undefined;

  beforeEach(async () => {
    process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:5432/test';
    process.env.JWT_ACCESS_SECRET ??= 'test-access-secret';
    process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const application = moduleFixture.createNestApplication();
    application.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await application.init();
    app = application;
  });

  it('GET /health returns liveness status', () => {
    if (!app) {
      throw new Error('Test application was not initialized');
    }

    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });
});
