# Khotian Dolil API

NestJS API skeleton with feature modules and Prisma/PostgreSQL wiring.
Authentication, document processing, OCR, AI, storage, and queue modules are
structure placeholders; their business behavior is not implemented yet.

## Local development

```bash
npm ci
cp .env.example .env
npm run prisma:generate
npm run dev
```

Set `DATABASE_URL` in `.env` to the PostgreSQL instance before using `GET /ready`.
The API listens on port `3001` by default.

## Database

```bash
npm run prisma:migrate -- --name init
```

`GET /health` is a liveness check. `GET /ready` checks PostgreSQL connectivity.
