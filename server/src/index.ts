import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { WebSocketServer, WebSocket } from 'ws';

import { initTelemetry, telemetryMiddleware } from './utils/telemetry.js';
initTelemetry();

import {
  closeDbPersistence,
  db,
  initSchema,
  isRemoteDbEnabled,
  listLocalBackups,
  scheduleDbBackup,
  triggerAutomatedBackup,
} from './db/database.js';
import { getInstanceId, logger } from './utils/logger.js';
import { getMetricsSnapshot, getPrometheusMetrics } from './utils/metrics.js';
import { getCircuitBreakerStates } from './utils/circuitBreaker.js';
import {
  closeRedisConnections,
  getCacheStats,
  initWsRedisSubscriber,
  publishWsEvent,
} from './utils/cache.js';
import { enqueueJob, getJobQueueStats, registerJobHandler } from './utils/jobQueue.js';
import { computeTournamentDetails } from './utils/tournamentEngine.js';
import { brotliCompressionMiddleware } from './middleware/compression.js';
import { apiTimeoutMiddleware } from './middleware/timeout.js';
import { idempotencyMiddleware } from './middleware/idempotency.js';
import { requireRole } from './middleware/rbac.js';
import { requireAuth } from './utils/security.js';

import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { teamsRouter } from './routes/teams.js';
import { matchesRouter, setMatchBroadcaster } from './routes/matches.js';
import { tournamentsRouter } from './routes/tournaments.js';

initSchema();

// Register background worker job handlers
registerJobHandler<{ tournamentId: string }>('tournament_awards', async ({ tournamentId }) => {
  const tDetails = computeTournamentDetails(tournamentId);
  if (tDetails?.manOfTheTournament) {
    db.prepare(`UPDATE tournaments SET status = 'completed', mot_player_key = ? WHERE id = ?`).run(
      tDetails.manOfTheTournament.playerKey,
      tournamentId
    );
  }
});

registerJobHandler<{ prefix?: string }>('db_backup', async ({ prefix }) => {
  await triggerAutomatedBackup(prefix || 'auto');
});

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(telemetryMiddleware);
  app.use(apiTimeoutMiddleware());
  app.use(brotliCompressionMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts, please try again later.' },
  });

  const searchLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many search requests, slow down slightly.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api', (req, res, next) => {
    res.setHeader('X-Instance-Id', getInstanceId());
    if (
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE'
    ) {
      res.on('finish', () => {
        if (res.statusCode < 500) {
          scheduleDbBackup();
        }
      });
    }
    next();
  });

  app.use('/api', apiLimiter);
  app.use('/api', idempotencyMiddleware);
  app.use('/api/auth', authLimiter, authRouter);
  app.use('/api/users/search', searchLimiter);
  app.use('/api/users', usersRouter);
  app.use('/api/teams', teamsRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/tournaments', tournamentsRouter);

  // Admin / Organizer RBAC-protected backup management endpoints
  app.post('/api/admin/backup', requireAuth, requireRole('admin'), async (_req, res) => {
    const result = await triggerAutomatedBackup('manual');
    res.json({ ok: true, ...result, backups: listLocalBackups() });
  });

  app.get('/api/admin/backups', requireAuth, requireRole('admin'), (_req, res) => {
    res.json({ backups: listLocalBackups() });
  });

  app.get('/health', (_req, res) => {
    const metrics = getMetricsSnapshot();
    res.json({
      status: 'ok',
      service: 'crisco-api',
      instanceId: getInstanceId(),
      persistence: isRemoteDbEnabled() ? 'postgres-snapshot' : 'local-sqlite',
      cache: getCacheStats(),
      queue: getJobQueueStats(),
      latencyMs: metrics.latencyMs,
      circuitBreakers: getCircuitBreakerStates(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/metrics', (req, res) => {
    const accept = String(req.headers.accept || '');
    if (accept.includes('application/json') || req.query.format === 'json') {
      res.json({
        ...getMetricsSnapshot(),
        cacheBackend: getCacheStats(),
        queue: getJobQueueStats(),
        circuitBreakers: getCircuitBreakerStates(),
      });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(getPrometheusMetrics());
  });

  return app;
}

const app = createApp();
const PORT = Number(process.env.PORT || 4000);
const server = http.createServer(app);
server.requestTimeout = 20_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 65_000;

const wss = new WebSocketServer({ server, path: '/ws' });
const matchRooms = new Map<string, Set<WebSocket>>();

function deliverLocalWs(matchId: string, payload: unknown): void {
  const clients = matchRooms.get(matchId);
  if (!clients || clients.size === 0) return;
  const serialized = JSON.stringify({ type: 'match_update', matchId, data: payload });
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

initWsRedisSubscriber(deliverLocalWs);

wss.on('connection', (ws) => {
  let subscribedMatchId: string | null = null;

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'subscribe' && typeof msg.matchId === 'string') {
        if (subscribedMatchId && matchRooms.has(subscribedMatchId)) {
          matchRooms.get(subscribedMatchId)!.delete(ws);
        }
        subscribedMatchId = msg.matchId;
        if (!matchRooms.has(msg.matchId)) {
          matchRooms.set(msg.matchId, new Set());
        }
        matchRooms.get(msg.matchId)!.add(ws);
      }
    } catch {
      // Ignore malformed socket frames
    }
  });

  ws.on('close', () => {
    if (subscribedMatchId && matchRooms.has(subscribedMatchId)) {
      matchRooms.get(subscribedMatchId)!.delete(ws);
    }
  });
});

setMatchBroadcaster((matchId, payload) => {
  void publishWsEvent(matchId, payload).then((published) => {
    if (!published) {
      deliverLocalWs(matchId, payload);
    }
  });
});

// Schedule periodic automated rolling backups (default every 6 hours)
const backupIntervalMs = Number(process.env.BACKUP_INTERVAL_MS || 6 * 60 * 60 * 1000);
let backupTimer: NodeJS.Timeout | null = null;
if (backupIntervalMs > 0) {
  backupTimer = setInterval(() => {
    enqueueJob('db_backup', { prefix: 'scheduled' });
  }, backupIntervalMs);
  backupTimer.unref?.();
}

server.listen(PORT, '0.0.0.0', () => {
  logger.info('CriSco API & WebSocket server started', {
    port: PORT,
    persistence: isRemoteDbEnabled() ? 'postgres-snapshot' : 'local-sqlite',
    cache: getCacheStats().backend,
  });
});

let shuttingDown = false;
async function handleShutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutdown signal received, flushing persistence', { signal });
  if (backupTimer) clearInterval(backupTimer);
  try {
    await closeRedisConnections();
    await closeDbPersistence();
  } catch (err: any) {
    logger.error('Error during shutdown flush', { error: err?.message || String(err) });
  }
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => {
  void handleShutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void handleShutdown('SIGINT');
});
