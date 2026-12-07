import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';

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
      // Remove stale WAL/SHM files from any local artifact so restored image is authoritative
      for (const suffix of ['-wal', '-shm']) {
        const sidecar = `${dbPath}${suffix}`;
        if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
      }
      console.log(`[CriSco DB] Restored SQLite snapshot from PostgreSQL (${data.length} bytes).`);
      return true;
    }
    console.log('[CriSco DB] Connected to PostgreSQL snapshot store (starting fresh DB).');
  } catch (err: any) {
    console.error('[CriSco DB Restore Error]', err?.message || err);
  }
  return false;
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
    const snapPath = `${dbPath}.snap`;
    try {
      do {
        backupQueued = false;
        if (fs.existsSync(snapPath)) fs.unlinkSync(snapPath);
        const escaped = snapPath.replace(/'/g, "''");
        db.exec(`VACUUM INTO '${escaped}'`);
        const bytes = fs.readFileSync(snapPath);
        if (fs.existsSync(snapPath)) fs.unlinkSync(snapPath);

        await pg.query(
          `INSERT INTO crisco_sqlite_snapshot (id, data, updated_at)
           VALUES (1, $1, NOW())
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [bytes]
        );
      } while (backupQueued);
    } catch (err: any) {
      console.error('[CriSco DB Sync Error]', err?.message || err);
    } finally {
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

/** Schedules a debounced remote backup shortly after non-critical write requests. */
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
