import type { NextFunction, Response } from 'express';
import { db } from '../db/database.js';
import { cacheGet, cacheSet } from '../utils/cache.js';
import type { AuthenticatedRequest } from '../utils/security.js';

const TTL_MS = 24 * 60 * 60 * 1000;

export async function idempotencyMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!['POST', 'PUT', 'PATCH'].includes(req.method)) {
    next();
    return;
  }

  const rawKey = req.headers['idempotency-key'];
  const idempKey = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!idempKey || idempKey.length > 128) {
    next();
    return;
  }

  const actor = req.user?.userId || req.ip || 'anon';
  const scope = `${actor}:${req.method}:${req.baseUrl}${req.path}`;
  const cacheKey = `idemp:${scope}:${idempKey}`;

  // 1. Fast Redis/memory cache lookup
  const cached = await cacheGet<{ status: number; body: unknown }>(cacheKey);
  if (cached) {
    res.setHeader('Idempotent-Replayed', 'true');
    res.status(cached.status).json(cached.body);
    return;
  }

  // 2. Persistent SQLite lookup (survives restarts)
  try {
    const row = db
      .prepare(
        `SELECT status_code, response_json, expires_at FROM idempotency_keys WHERE id_key = ? AND scope = ?`
      )
      .get(idempKey, scope) as any;

    if (row && Number(row.expires_at) > Date.now()) {
      const parsedBody = JSON.parse(row.response_json);
      await cacheSet(cacheKey, { status: Number(row.status_code), body: parsedBody }, 3600);
      res.setHeader('Idempotent-Replayed', 'true');
      res.status(Number(row.status_code)).json(parsedBody);
      return;
    }
  } catch {
    // proceed if table is temporarily unavailable
  }

  // 3. Capture outgoing JSON response once and persist idempotency record
  const origJson = res.json.bind(res);
  res.json = function idempotentJson(body?: any): Response {
    if (res.statusCode < 500 && body !== undefined) {
      const status = res.statusCode || 200;
      void cacheSet(cacheKey, { status, body }, 3600);
      try {
        db.prepare(
          `INSERT OR REPLACE INTO idempotency_keys (id_key, scope, status_code, response_json, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          idempKey,
          scope,
          status,
          JSON.stringify(body),
          Date.now() + TTL_MS,
          new Date().toISOString()
        );
      } catch {
        // ignore persistence write error for idempotency record
      }
    }
    return origJson(body);
  };

  next();
}
