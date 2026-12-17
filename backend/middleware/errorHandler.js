import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function validateBody(schema) {
  return (req, res, next) => {
    try {
      req.validatedBody = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: err.errors.map((e) => ({
            path: e.path.join('.'),
            message: e.message,
          })),
        });
      }
      next(err);
    }
  };
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
}

export function errorHandler(err, req, res, _next) {
  // Handle PostgreSQL connectivity or query errors cleanly
  const pgConnectivityCodes = new Set([
    'ECONNREFUSED',
    'ENOTFOUND',
    'ETIMEDOUT',
    '57P01',
    '08001',
    '08006',
    '28P01',
    '3D000',
  ]);

  if (pgConnectivityCodes.has(err.code)) {
    return res.status(503).json({
      error:
        'PostgreSQL database is currently unavailable. Verify DATABASE_URL and ensure PostgreSQL is running.',
      code: 'DATABASE_UNAVAILABLE',
      details: err.code,
    });
  }

  if (err.code === '23505') {
    return res.status(409).json({
      error: 'A record with this unique identifier already exists.',
      code: 'DUPLICATE_RECORD',
    });
  }

  if (err.code === '23503') {
    return res.status(400).json({
      error: 'Referenced record does not exist.',
      code: 'FOREIGN_KEY_VIOLATION',
    });
  }

  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    console.error(`[Error ${statusCode}] ${req.method} ${req.originalUrl}:`, err.message);
  }

  return res.status(statusCode).json({
    error: err.message || 'An unexpected server error occurred.',
    code: err.code || 'INTERNAL_ERROR',
    ...(err.details ? { details: err.details } : {}),
  });
}

