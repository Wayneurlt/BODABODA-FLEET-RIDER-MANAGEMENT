import { HttpStatus } from '@nestjs/common';
import type { ErrorCode } from '@bodamanager/shared';

/** The single exception type domain code throws. The global filter renders it as `{ error: {...} }`. */
export class AppException extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Resource') => new AppException('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);
export const forbidden = (message = 'You do not have permission to do this') =>
  new AppException('FORBIDDEN', message, HttpStatus.FORBIDDEN);
export const conflict = (code: ErrorCode, message: string, details?: unknown) =>
  new AppException(code, message, HttpStatus.CONFLICT, details);
export const unprocessable = (code: ErrorCode, message: string, details?: unknown) =>
  new AppException(code, message, HttpStatus.UNPROCESSABLE_ENTITY, details);
export const unauthenticated = (code: ErrorCode = 'UNAUTHENTICATED', message = 'Please sign in again') =>
  new AppException(code, message, HttpStatus.UNAUTHORIZED);
export const fieldError = (field: string, message: string) =>
  new AppException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST, { fields: { [field]: message } });
export const invalidTransition = (message: string) => new AppException('INVALID_TRANSITION', message, HttpStatus.CONFLICT);
