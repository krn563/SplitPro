import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST', details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function ok<T>(data: T, meta?: Record<string, unknown>, status = 200) {
  return NextResponse.json<ApiSuccessResponse<T>>(
    meta ? { success: true, data, meta } : { success: true, data },
    { status }
  );
}

export function created<T>(data: T, meta?: Record<string, unknown>) {
  return ok(data, meta, 201);
}

export function badRequest(message: string, details?: unknown, code = 'BAD_REQUEST') {
  return NextResponse.json<ApiErrorResponse>(
    { success: false, error: { code, message, details } },
    { status: 400 }
  );
}

export function unauthorized(message = 'Authentication required') {
  return NextResponse.json<ApiErrorResponse>(
    { success: false, error: { code: 'UNAUTHORIZED', message } },
    { status: 401 }
  );
}

export function forbidden(message = 'You do not have permission to perform this action') {
  return NextResponse.json<ApiErrorResponse>(
    { success: false, error: { code: 'FORBIDDEN', message } },
    { status: 403 }
  );
}

export function notFound(message = 'Resource not found') {
  return NextResponse.json<ApiErrorResponse>(
    { success: false, error: { code: 'NOT_FOUND', message } },
    { status: 404 }
  );
}

export function conflict(message: string) {
  return NextResponse.json<ApiErrorResponse>(
    { success: false, error: { code: 'CONFLICT', message } },
    { status: 409 }
  );
}

export function tooManyRequests(message = 'Too many requests, please try again later') {
  return NextResponse.json<ApiErrorResponse>(
    { success: false, error: { code: 'RATE_LIMITED', message } },
    { status: 429 }
  );
}

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json<ApiErrorResponse>(
      {
        success: false,
        error: { code: err.code, message: err.message, details: err.details },
      },
      { status: err.statusCode }
    );
  }

  if (err instanceof ZodError) {
    return badRequest('Validation failed', err.flatten().fieldErrors, 'VALIDATION_ERROR');
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: number }).code === 11000
  ) {
    return conflict('Duplicate record already exists');
  }

  console.error('[SplitPro API Error]', err);
  const message =
    process.env.NODE_ENV === 'development' && err instanceof Error
      ? err.message
      : 'Internal server error';
  return NextResponse.json<ApiErrorResponse>(
    { success: false, error: { code: 'INTERNAL_ERROR', message } },
    { status: 500 }
  );
}
