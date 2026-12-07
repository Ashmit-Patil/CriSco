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
import rateLimit from 'express-rate-limit';
import { WebSocketServer, WebSocket } from 'ws';
import {
  closeDbPersistence,
  initSchema,
  isRemoteDbEnabled,
  scheduleDbBackup,
} from './db/database.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { teamsRouter } from './routes/teams.js';
import { matchesRouter, setMatchBroadcaster } from './routes/matches.js';
import { tournamentsRouter } from './routes/tournaments.js';

initSchema();

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 4000);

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

app.use(express.json({ limit: '2mb' }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later.' },
});

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', (req, res, next) => {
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
app.use('/api/auth', authLimiter, authRouter);
app.use('/api/users', usersRouter);
app.use('/api/teams', teamsRouter);
app.use('/api/matches', matchesRouter);
app.use('/api/tournaments', tournamentsRouter);

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'crisco-api',
    persistence: isRemoteDbEnabled() ? 'postgres-snapshot' : 'local-sqlite',
    timestamp: new Date().toISOString(),
  });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const matchRooms = new Map<string, Set<WebSocket>>();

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
  const clients = matchRooms.get(matchId);
  if (!clients || clients.size === 0) return;
  const serialized = JSON.stringify({ type: 'match_update', matchId, data: payload });
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CriSco API & WebSocket server listening on http://localhost:${PORT}`);
});

let shuttingDown = false;
async function handleShutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Server] Received ${signal}, flushing database snapshot...`);
  try {
    await closeDbPersistence();
  } catch (err) {
    console.error('[Server] Error flushing DB during shutdown:', err);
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
