import { Redis } from 'ioredis';
import { CircuitBreaker } from './circuitBreaker.js';
import { logger } from './logger.js';
import { recordCacheOutcome } from './metrics.js';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

const MAX_MEMORY_KEYS = 500;
const memoryStore = new Map<string, MemoryEntry>();
const redisBreaker = new CircuitBreaker({
  name: 'redis',
  failureThreshold: 3,
  resetTimeoutMs: 25_000,
  callTimeoutMs: 2_000,
});

let redisClient: Redis | null = null;
let redisPub: Redis | null = null;
let redisSub: Redis | null = null;
let redisDisabled = false;

const WS_CHANNEL = 'crisco:ws:broadcast';

function getRedisUrl(): string | null {
  const url = process.env.REDIS_URL?.trim();
  return url || null;
}

function getRedisClient(): Redis | null {
  if (redisDisabled) return null;
  const url = getRedisUrl();
  if (!url) return null;
  if (!redisClient) {
    redisClient = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      lazyConnect: true,
      connectTimeout: 3000,
    });
    redisClient.on('error', (err) => {
      logger.warn('Redis client error (falling back to in-memory cache)', { error: err.message });
    });
  }
  return redisClient;
}

export function isRedisConfigured(): boolean {
  return Boolean(getRedisUrl());
}

function memorySet(key: string, serialized: string, ttlSeconds: number): void {
  if (memoryStore.size >= MAX_MEMORY_KEYS) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey) memoryStore.delete(oldestKey);
  }
  memoryStore.set(key, {
    value: serialized,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

function memoryGet(key: string): string | null {
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryStore.delete(key);
    return null;
  }
  return entry.value;
}

export async function cacheGet<T = unknown>(key: string): Promise<T | null> {
  const client = getRedisClient();
  if (client) {
    try {
      const raw = await redisBreaker.execute(
        () => client.get(key),
        () => memoryGet(key)
      );
      if (raw !== null) {
        recordCacheOutcome(true);
        return JSON.parse(raw) as T;
      }
      recordCacheOutcome(false);
      return null;
    } catch {
      // fallback below
    }
  }

  const localRaw = memoryGet(key);
  if (localRaw !== null) {
    recordCacheOutcome(true);
    return JSON.parse(localRaw) as T;
  }
  recordCacheOutcome(false);
  return null;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds = 30): Promise<void> {
  const serialized = JSON.stringify(value);
  memorySet(key, serialized, ttlSeconds);

  const client = getRedisClient();
  if (!client) return;
  try {
    await redisBreaker.execute(
      () => client.set(key, serialized, 'EX', ttlSeconds),
      () => 'OK'
    );
  } catch {
    // memory cache already updated
  }
}

export async function cacheInvalidatePrefix(prefix: string): Promise<void> {
  for (const k of Array.from(memoryStore.keys())) {
    if (k.startsWith(prefix)) {
      memoryStore.delete(k);
    }
  }

  const client = getRedisClient();
  if (!client) return;
  try {
    await redisBreaker.execute(async () => {
      const keys = await client.keys(`${prefix}*`);
      if (keys.length > 0) {
        await client.del(...keys);
      }
      return keys.length;
    }, () => 0);
  } catch {
    // ignore redis invalidation failure
  }
}

export async function publishWsEvent(matchId: string, payload: unknown): Promise<boolean> {
  const url = getRedisUrl();
  if (!url) return false;
  try {
    if (!redisPub) {
      redisPub = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true });
      redisPub.on('error', () => {});
    }
    await redisBreaker.execute(
      () => redisPub!.publish(WS_CHANNEL, JSON.stringify({ matchId, payload })),
      () => 0
    );
    return true;
  } catch {
    return false;
  }
}

export function initWsRedisSubscriber(onMessage: (matchId: string, payload: unknown) => void): void {
  const url = getRedisUrl();
  if (!url || redisSub) return;
  try {
    redisSub = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true });
    redisSub.on('error', () => {});
    void redisSub.subscribe(WS_CHANNEL).catch(() => {});
    redisSub.on('message', (channel, raw) => {
      if (channel !== WS_CHANNEL) return;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.matchId) {
          onMessage(parsed.matchId, parsed.payload);
        }
      } catch {
        // ignore
      }
    });
  } catch {
    // fallback to single-instance broadcast
  }
}

export async function closeRedisConnections(): Promise<void> {
  redisDisabled = true;
  await Promise.allSettled([
    redisClient?.quit(),
    redisPub?.quit(),
    redisSub?.quit(),
  ]);
  redisClient = null;
  redisPub = null;
  redisSub = null;
}

export function getCacheStats() {
  return {
    backend: getRedisUrl() && redisBreaker.getState() !== 'OPEN' ? 'redis+memory' : 'memory-ttl',
    memoryKeys: memoryStore.size,
    breakerState: redisBreaker.getState(),
  };
}
