import { env } from '../config/env.js';

/**
 * Optional admin guard for sensitive operational endpoints (e.g. demo reset, config updates).
 * When RESOLVEIQ_ADMIN_KEY is configured in backend/.env, callers must supply X-Admin-Key.
 */
export function requireAdminIfConfigured(req, res, next) {
  if (!env.adminKey) {
    return next();
  }
  const provided = req.headers['x-admin-key'];
  if (!provided || provided !== env.adminKey) {
    return res.status(401).json({
      error: 'Unauthorized: valid X-Admin-Key header is required for this operation.',
      code: 'UNAUTHORIZED',
    });
  }
  return next();
}

