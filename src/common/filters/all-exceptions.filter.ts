import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

type RequestWithId = Request & { id?: string };

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const rawResponse = isHttp ? exception.getResponse() : null;
    const message = this.extractMessage(rawResponse, exception, status);

    if (!isHttp || status >= 500) {
      this.logger.error(
        `[${request.id ?? '-'}] ${request.method} ${request.url} -> ${status}: ${
          exception instanceof Error ? exception.message : 'Unexpected error'
        }`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json({
      statusCode: status,
      message,
      requestId: request.id ?? null,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }

  private extractMessage(
    rawResponse: string | object | null,
    exception: unknown,
    status: number,
  ): string | string[] {
    if (status >= 500 && process.env.NODE_ENV === 'production') {
      return 'Internal server error';
    }
    if (typeof rawResponse === 'string') return rawResponse;
    if (
      rawResponse &&
      typeof rawResponse === 'object' &&
      'message' in rawResponse
    ) {
      const msg = (rawResponse as { message?: unknown }).message;
      if (typeof msg === 'string' || Array.isArray(msg)) {
        return msg as string | string[];
      }
    }
    if (exception instanceof HttpException) {
      return exception.message;
    }
    return 'Internal server error';
  }
}
