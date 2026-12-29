import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

function getJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) {
    return process.env.JWT_SECRET;
  }
  const secretFile = path.join(dataDir, '.jwt_secret');
  if (fs.existsSync(secretFile)) {
    return fs.readFileSync(secretFile, 'utf8').trim();
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

const JWT_SECRET = getJwtSecret();
export const SESSION_COOKIE_NAME = 'crisco_session';

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('$argon2')) {
    try {
      return await argon2.verify(storedHash, password);
    } catch {
      return false;
    }
  }
  // Backward-compatible verification for legacy scrypt hashes
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function needsPasswordRehash(storedHash: string): boolean {
  return !storedHash.startsWith('$argon2id$');
}

export function hashToken(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function deriveServerHmac(value: string): string {
  return crypto.createHmac('sha256', JWT_SECRET).update(value).digest('hex');
}

export interface JwtPayload {
  userId: string;
  email: string;
  name: string;
  role?: string;
}

export function signJwt(payload: JwtPayload): string {
  return jwt.sign(
    { ...payload, role: payload.role || 'player' },
    JWT_SECRET,
    { expiresIn: '14d', issuer: 'crisco-api' }
  );
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET, { issuer: 'crisco-api' }) as JwtPayload;
  } catch {
    return null;
  }
}

function isSecureRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || xfProto === 'https' || process.env.NODE_ENV === 'production';
}

export function setAuthCookie(req: Request, res: Response, token: string): void {
  const secure = isSecureRequest(req);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: 14 * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
  });
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookieToken = (req as any).cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const payload = verifyJwt(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  req.user = payload;
  next();
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (token) {
    const payload = verifyJwt(token);
    if (payload) {
      req.user = payload;
    }
  }
  next();
}

export function generateCaptchaChallenge(): { code: string; svg: string } {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  const chars = code
    .split('')
    .map((ch, i) => {
      const x = 22 + i * 28;
      const y = 32 + crypto.randomInt(-5, 6);
      const rot = crypto.randomInt(-18, 19);
      const colors = ['#009270', '#0F4C81', '#1B5E20', '#4A148C', '#B71C1C'];
      const color = colors[crypto.randomInt(0, colors.length)];
      return `<text x="${x}" y="${y}" fill="${color}" font-family="monospace" font-size="24" font-weight="bold" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    })
    .join('');

  const lines = Array.from({ length: 5 }, () => {
    const x1 = crypto.randomInt(0, 170);
    const y1 = crypto.randomInt(0, 48);
    const x2 = crypto.randomInt(0, 170);
    const y2 = crypto.randomInt(0, 48);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#90A4AE" stroke-width="1.2" opacity="0.6"/>`;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="170" height="48" viewBox="0 0 170 48"><rect width="170" height="48" rx="6" fill="#F1F8F5" stroke="#B2DFDB" stroke-width="1"/>${lines}${chars}</svg>`;
  return { code, svg };
}

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
