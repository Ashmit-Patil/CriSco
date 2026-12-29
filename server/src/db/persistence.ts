import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { CircuitBreaker } from '../utils/circuitBreaker.js';
import { logger } from '../utils/logger.js';

function ensureEnvLoaded(): void {
  if (process.env.DATABASE_URL) return;
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // ignore if already loaded or unreadable
    }
  }
}

const pgBreaker = new CircuitBreaker({
  name: 'postgres-snapshot',
  failureThreshold: 3,
  resetTimeoutMs: 30_000,
  callTimeoutMs: 8_000,
});

const MAX_LOCAL_BACKUPS = 7;

let pool: Pool | null = null;
let timer: NodeJS.Timeout | null = null;
let backupInFlight: Promise<void> | null = null;
let backupQueued = false;

function getPool(): Pool | null {
  ensureEnvLoaded();
  const conn = process.env.DATABASE_URL?.trim();
  if (!conn) return null;
  if (!pool) {
    const isLocal = conn.includes('localhost') || conn.includes('127.0.0.1');
    pool = new Pool({
      connectionString: conn,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      query_timeout: 6000,
    });
  }
  return pool;
}

/** Indicates whether external PostgreSQL snapshot persistence is enabled. */
export function hasRemoteSnapshotStore(): boolean {
  ensureEnvLoaded();
  return Boolean(process.env.DATABASE_URL?.trim());
}

/** Restores the persisted SQLite database binary from PostgreSQL before SQLite opens. */
export async function restoreDatabaseFromRemote(dbPath: string): Promise<boolean> {
  const pg = getPool();
  if (!pg) return false;

  try {
    return await pgBreaker.execute(async () => {
      await pg.query(`
        CREATE TABLE IF NOT EXISTS crisco_sqlite_snapshot (
          id INTEGER PRIMARY KEY,
          data BYTEA NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      const res = await pg.query<{ data: Buffer }>(
        `SELECT data FROM crisco_sqlite_snapshot WHERE id = 1`
      );
      const data = res.rows[0]?.data;
      if (data && data.length > 0) {
        const tmpPath = `${dbPath}.restore`;
        fs.writeFileSync(tmpPath, data);
        fs.renameSync(tmpPath, dbPath);
        for (const suffix of ['-wal', '-shm']) {
          const sidecar = `${dbPath}${suffix}`;
          if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
        }
        logger.info('Restored SQLite snapshot from PostgreSQL', { bytes: data.length });
        return true;
      }
      logger.info('Connected to PostgreSQL snapshot store (fresh DB)');
      return false;
    }, () => false);
  } catch (err: any) {
    logger.error('PostgreSQL DB restore error', { error: err?.message || String(err) });
  }
  return false;
}

function createAtomicSnapshotBytes(db: DatabaseSync, dbPath: string): Buffer {
  const snapPath = `${dbPath}.snap`;
  if (fs.existsSync(snapPath)) fs.unlinkSync(snapPath);
  const escaped = snapPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  const bytes = fs.readFileSync(snapPath);
  if (fs.existsSync(snapPath)) fs.unlinkSync(snapPath);
  return bytes;
}

/** Creates a local atomic rolling SQLite backup under <dataDir>/backups and prunes old snapshots. */
export function runLocalAutomatedBackup(db: DatabaseSync, dbPath: string, prefix = 'auto'): string | null {
  try {
    if (!fs.existsSync(dbPath)) return null;
    const backupDir = path.join(path.dirname(dbPath), 'backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const targetPath = path.join(backupDir, `crisco-${prefix}-${stamp}.db`);
    const escaped = targetPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);

    const files = fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith(`crisco-${prefix}-`) && f.endsWith('.db'))
      .sort();
    while (files.length > MAX_LOCAL_BACKUPS) {
      const oldest = files.shift();
      if (oldest) {
        fs.unlinkSync(path.join(backupDir, oldest));
      }
    }
    return targetPath;
  } catch (err: any) {
    logger.warn('Local automated backup skipped', { error: err?.message || String(err) });
    return null;
  }
}

export function listLocalBackupsForPath(dbPath: string): { file: string; sizeBytes: number; mtime: string }[] {
  const backupDir = path.join(path.dirname(dbPath), 'backups');
  if (!fs.existsSync(backupDir)) return [];
  return fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith('.db'))
    .sort()
    .reverse()
    .map((f) => {
      const stat = fs.statSync(path.join(backupDir, f));
      return { file: f, sizeBytes: stat.size, mtime: stat.mtime.toISOString() };
    });
}

/** Atomically snapshots the live SQLite database and uploads it to PostgreSQL. */
export async function syncDatabaseToRemote(db: DatabaseSync, dbPath: string): Promise<void> {
  const pg = getPool();
  if (!pg) return;

  if (backupInFlight) {
    backupQueued = true;
    return backupInFlight;
  }

  backupInFlight = (async () => {
    try {
      do {
        backupQueued = false;
        const bytes = createAtomicSnapshotBytes(db, dbPath);
        await pgBreaker.execute(async () => {
          await pg.query(
            `INSERT INTO crisco_sqlite_snapshot (id, data, updated_at)
             VALUES (1, $1, NOW())
             ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
            [bytes]
          );
          return true;
        }, () => false);
      } while (backupQueued);
    } catch (err: any) {
      logger.error('PostgreSQL DB sync error', { error: err?.message || String(err) });
    } finally {
      const snapPath = `${dbPath}.snap`;
      if (fs.existsSync(snapPath)) {
        try {
          fs.unlinkSync(snapPath);
        } catch {
          // ignore cleanup failure
        }
      }
      backupInFlight = null;
    }
  })();

  return backupInFlight;
}

/** Schedules a debounced remote backup shortly after write requests. */
export function scheduleRemoteDbSync(db: DatabaseSync, dbPath: string): void {
  if (!hasRemoteSnapshotStore()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncDatabaseToRemote(db, dbPath);
  }, 250);
}

/** Cancels pending debounce timers, flushes immediately, and closes the PostgreSQL pool. */
export async function closeRemoteDbSync(db: DatabaseSync, dbPath: string): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  await syncDatabaseToRemote(db, dbPath);
  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
  }
}
