import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@bodamanager/database';
import type { ErrorCode } from '@bodamanager/shared';
import type { Request, Response } from 'express';
import { AppException } from './errors';

const STATUS_CODES: Record<number, ErrorCode> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'VALIDATION_FAILED',
  429: 'RATE_LIMITED',
  503: 'MAINTENANCE_MODE',
};

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = req.requestId;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let message = 'Something went wrong. Please try again.';
    let details: unknown;

    if (exception instanceof AppException) {
      status = exception.status;
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'VALIDATION_FAILED');
      const body = exception.getResponse();
      message =
        status === 429
          ? 'Too many attempts. Please wait a minute and try again.'
          : typeof body === 'string'
            ? body
            : ((body as { message?: string | string[] }).message?.toString() ?? exception.message);
      if (status === 404 && message.startsWith('Cannot ')) message = 'Endpoint not found';
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = 'CONFLICT';
        const target = (exception.meta?.target as string[] | string | undefined) ?? [];
        message = 'A record with these details already exists';
        details = { fields: Object.fromEntries([target].flat().map((f) => [f, 'Already in use'])) };
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = 'NOT_FOUND';
        message = 'Resource not found';
      } else {
        this.logger.error(`Prisma ${exception.code}: ${exception.message}`, exception.stack);
      }
    } else {
      this.logger.error(
        `[${requestId}] ${req.method} ${req.url}: ${(exception as Error)?.message}`,
        (exception as Error)?.stack,
      );
    }

    if (res.headersSent) return;
    res.status(status).json({ error: { code, message, ...(details !== undefined ? { details } : {}), requestId } });
  }
}
