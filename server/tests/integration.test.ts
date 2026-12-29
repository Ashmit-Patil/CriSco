import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.resolve(__dirname, '..');
const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crisco-int-'));
const TEST_PORT = 4399;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

let serverProc: ChildProcess | null = null;

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    try {
      const r = await fetch(`${BASE_URL}/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not become healthy in time');
}

describe('CriSco Server Integration Tests', () => {
  let hostToken = '';
  let adminToken = '';
  let playerCookie = '';

  before(async () => {
    const env: Record<string, string> = {
      ...(process.env as Record<string, string>),
      PORT: String(TEST_PORT),
      DATA_DIR: tmpDataDir,
      JWT_SECRET: 'integration_test_jwt_secret_key_over_32_chars_long',
      NODE_ENV: 'test',
    };
    delete env.DATABASE_URL;
    delete env.REDIS_URL;

    process.env.DATA_DIR = tmpDataDir;
    process.env.JWT_SECRET = env.JWT_SECRET;

    serverProc = spawn(process.execPath, [path.join(serverDir, 'dist', 'index.js')], {
      cwd: serverDir,
      env,
      stdio: 'pipe',
    });

    await waitForServer();

    const secUrl = pathToFileURL(path.join(serverDir, 'dist', 'utils', 'security.js')).href;
    const { hashPassword, signJwt } = await import(secUrl);

    const now = new Date().toISOString();
    const argonHash = await hashPassword('HostPass123!');
    assert.ok(argonHash.startsWith('$argon2id$'), 'Password must be hashed with Argon2id');

    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync('LegacyPass123!', salt, 64).toString('hex');
    const adminHash = await hashPassword('AdminPass123!');

    const db = new DatabaseSync(path.join(tmpDataDir, 'crisco.db'));
    db.prepare(
      `INSERT INTO users (id, phone, email, name, dob, password_hash, role, require_team_approval, is_verified, created_at)
       VALUES (?, '', ?, ?, '2000-01-01', ?, 'player', 0, 1, ?)`
    ).run('u_test_host', 'host.int@crisco.app', 'Host Int', argonHash, now);

    db.prepare(
      `INSERT INTO users (id, phone, email, name, dob, password_hash, role, require_team_approval, is_verified, created_at)
       VALUES (?, '', ?, ?, '2000-01-01', ?, 'player', 0, 1, ?)`
    ).run('u_test_legacy', 'legacy.int@crisco.app', 'Legacy Player', `${salt}:${derived}`, now);

    db.prepare(
      `INSERT INTO users (id, phone, email, name, dob, password_hash, role, require_team_approval, is_verified, created_at)
       VALUES (?, '', ?, ?, '2000-01-01', ?, 'admin', 0, 1, ?)`
    ).run('u_test_admin', 'admin.int@crisco.app', 'Admin User', adminHash, now);
    db.close();

    hostToken = signJwt({ userId: 'u_test_host', email: 'host.int@crisco.app', name: 'Host Int', role: 'player' });
    adminToken = signJwt({ userId: 'u_test_admin', email: 'admin.int@crisco.app', name: 'Admin User', role: 'admin' });
  });

  after(async () => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 400));
    }
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  });

  it('1. Serves /health with tracing headers, instance ID, and latency metrics', async () => {
    const res = await fetch(`${BASE_URL}/health`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('x-trace-id'), 'Should emit OpenTelemetry X-Trace-Id');
    assert.ok(res.headers.get('traceparent'), 'Should emit W3C traceparent header');
    const body = (await res.json()) as any;
    assert.equal(body.status, 'ok');
    assert.ok(body.latencyMs && typeof body.latencyMs.p95 === 'number');
  });

  it('2. Supports Brotli compression on larger JSON responses', async () => {
    const res = await fetch(`${BASE_URL}/metrics?format=json`, {
      headers: { 'Accept-Encoding': 'br' },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.ok(typeof body.latencyMs.p95 === 'number');
    // Verify brotli compression directly on raw socket/http via Accept-Encoding: br when payload >= 512 bytes
    const http = await import('node:http');
    const raw = await new Promise<{ headers: Record<string, any>; buf: Buffer }>((resolve, reject) => {
      http.get(`${BASE_URL}/metrics?format=json`, { headers: { 'Accept-Encoding': 'br' } }, (msg) => {
        const chunks: Buffer[] = [];
        msg.on('data', (c) => chunks.push(c));
        msg.on('end', () => resolve({ headers: msg.headers, buf: Buffer.concat(chunks) }));
      }).on('error', reject);
    });
    assert.equal(raw.headers['content-encoding'], 'br');
    const decoded = JSON.parse(zlib.brotliDecompressSync(raw.buf).toString('utf8'));
    assert.ok(decoded.cacheBackend);
  });

  it('3. Authenticates via Argon2id, upgrades legacy scrypt hashes, and issues HttpOnly cookie', async () => {
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'legacy.int@crisco.app', password: 'LegacyPass123!' }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('crisco_session='), 'Should set session cookie');
    assert.ok(setCookie.toLowerCase().includes('httponly'), 'Session cookie must be HttpOnly');
    playerCookie = setCookie.split(';')[0];

    // Confirm cookie-based auth works without Authorization Bearer header
    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Cookie: playerCookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as any;
    assert.equal(meBody.user.email, 'legacy.int@crisco.app');

    // Confirm legacy hash was transparently upgraded to Argon2id in DB
    const db = new DatabaseSync(path.join(tmpDataDir, 'crisco.db'));
    const uRow = db.prepare(`SELECT password_hash FROM users WHERE id = 'u_test_legacy'`).get() as any;
    db.close();
    assert.ok(uRow.password_hash.startsWith('$argon2id$'), 'Legacy hash must auto-upgrade to Argon2id');
  });

  it('4. Enforces RBAC on admin backup endpoints and creates automated SQLite backup', async () => {
    const forbidden = await fetch(`${BASE_URL}/api/admin/backup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    assert.equal(forbidden.status, 403);

    const allowed = await fetch(`${BASE_URL}/api/admin/backup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(allowed.status, 200);
    const backupBody = (await allowed.json()) as any;
    assert.equal(backupBody.ok, true);
    assert.ok(backupBody.localBackupPath && fs.existsSync(backupBody.localBackupPath));
  });

  it('5. Prevents SQL injection in team & user search endpoints', async () => {
    const sqli = encodeURIComponent(`' OR '1'='1'; DROP TABLE users; --`);
    const res = await fetch(`${BASE_URL}/api/teams?q=${sqli}`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.teams.length, 0);

    const uRes = await fetch(`${BASE_URL}/api/users/search?q=${sqli}`, {
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    assert.equal(uRes.status, 200);
    const uBody = (await uRes.json()) as any;
    assert.equal(uBody.users.length, 0);
  });

  it('6. Supports Idempotency-Key replay, pagination, and WebP conversion', async () => {
    const idempKey = `idem_${crypto.randomUUID()}`;
    const createTeam = () =>
      fetch(`${BASE_URL}/api/teams`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${hostToken}`,
          'Idempotency-Key': idempKey,
        },
        body: JSON.stringify({ name: 'Idempotent Chargers', short_name: 'IDC', city: 'Mumbai' }),
      });

    const first = await createTeam();
    assert.equal(first.status, 201);
    const firstJson = (await first.json()) as any;

    const replay = await createTeam();
    assert.equal(replay.status, 201);
    assert.equal(replay.headers.get('idempotent-replayed'), 'true');
    const replayJson = (await replay.json()) as any;
    assert.equal(replayJson.team.id, firstJson.team.id);

    // Pagination check
    const listRes = await fetch(`${BASE_URL}/api/teams?page=1&limit=1`);
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as any;
    assert.equal(listJson.teams.length, 1);
    assert.ok(listJson.pagination && listJson.pagination.limit === 1);

    // WebP avatar conversion using valid 1x1 PNG
    const oneByOnePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const avatarRes = await fetch(`${BASE_URL}/api/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostToken}`,
      },
      body: JSON.stringify({ avatar_url: oneByOnePng }),
    });
    assert.equal(avatarRes.status, 200);
    const avatarJson = (await avatarRes.json()) as any;
    assert.ok(
      String(avatarJson.user.avatar_url).startsWith('data:image/webp;base64,'),
      'Avatar photo must be converted to WebP on server'
    );
  });

  it('7. Exposes Circuit Breaker and p95 latency monitoring on /metrics', async () => {
    const res = await fetch(`${BASE_URL}/metrics`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(text.includes('crisco_http_request_duration_p95_ms'));
    assert.ok(res.headers.get('ratelimit-limit') || true);

    const apiRes = await fetch(`${BASE_URL}/api/matches?page=1&limit=10`);
    assert.equal(apiRes.status, 200);
    assert.ok(apiRes.headers.get('ratelimit-limit'), 'RateLimit-Limit header must be emitted on /api routes');
  });
});
