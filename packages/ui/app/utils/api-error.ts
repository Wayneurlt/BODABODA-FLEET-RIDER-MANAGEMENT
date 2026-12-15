import type { ErrorCode } from '@bodamanager/shared';

/** Typed error thrown by useApi(). Switch on `code`, never on `message`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | 'NETWORK_ERROR';
  readonly details: unknown;
  readonly requestId: string | undefined;

  constructor(init: { status: number; code: ErrorCode | 'NETWORK_ERROR'; message: string; details?: unknown; requestId?: string }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.requestId = init.requestId;
  }

  /** Field errors from a VALIDATION_FAILED response. */
  get fields(): Record<string, string> {
    const d = this.details as { fields?: Record<string, string> } | undefined;
    return d?.fields ?? {};
  }

  static from(err: unknown): ApiError {
    if (err instanceof ApiError) return err;
    const e = err as { statusCode?: number; status?: number; data?: unknown; response?: { status?: number; _data?: unknown }; message?: string };
    const status = e?.statusCode ?? e?.status ?? e?.response?.status ?? 0;
    const body = (e?.data ?? e?.response?._data) as { error?: { code?: ErrorCode; message?: string; details?: unknown; requestId?: string } } | undefined;
    if (body?.error?.code) {
      return new ApiError({
        status,
        code: body.error.code,
        message: body.error.message ?? 'Something went wrong',
        details: body.error.details,
        requestId: body.error.requestId,
      });
    }
    if (!status) {
      return new ApiError({ status: 0, code: 'NETWORK_ERROR', message: "Can't reach the server. Check your connection and try again." });
    }
    const fallback: Record<number, ErrorCode> = { 400: 'VALIDATION_FAILED', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'RATE_LIMITED' };
    return new ApiError({
      status,
      code: fallback[status] ?? 'INTERNAL_ERROR',
      message: status === 429 ? 'Too many attempts. Please wait a minute and try again.' : 'Something went wrong. Please try again.',
    });
  }
}

export function errorMessage(err: unknown): string {
  return ApiError.from(err).message;
}
