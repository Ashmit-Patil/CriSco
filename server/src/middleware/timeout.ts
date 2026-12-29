import type { NextFunction, Request, Response } from 'express';
import { logger } from '../utils/logger.js';

export function apiTimeoutMiddleware(timeoutMs = Number(process.env.API_TIMEOUT_MS || 15000)) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const timer = setTimeout(() => {
      if (!res.headersSent) {
        logger.warn('API request timed out', {
          method: req.method,
          path: req.originalUrl,
          timeoutMs,
        });
        res.status(504).json({ error: 'Request timed out. Please try again.' });
      }
    }, timeoutMs);
    timer.unref?.();

    const cleanup = () => clearTimeout(timer);
    res.on('finish', cleanup);
    res.on('close', cleanup);
    next();
  };
}
