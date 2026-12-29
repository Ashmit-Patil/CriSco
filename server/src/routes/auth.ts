import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { db, flushDbBackup } from '../db/database.js';
import {
  checkAndCleanupFirebaseEmailVerification,
  getOtpGatewayCapabilities,
  sendEmailOtpMessage,
} from '../utils/otpDelivery.js';
import {
  clearAuthCookie,
  generateCaptchaChallenge,
  generateOtp,
  hashPassword,
  hashToken,
  needsPasswordRehash,
  normalizeEmail,
  requireAuth,
  setAuthCookie,
  signJwt,
  verifyPassword,
  type AuthenticatedRequest,
} from '../utils/security.js';

export const authRouter = Router();

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const SAFE_USER_COLS =
  'id, email, name, dob, avatar_url, batting_hand, bowling_arm, bowling_style, playing_role, gender, location, require_team_approval, role, created_at';

function consumeAndVerifyCaptcha(captchaId: string, captchaAnswer: string): string | null {
  const captchaRow = db.prepare(`SELECT * FROM captchas WHERE id = ?`).get(captchaId) as any;
  if (!captchaRow || captchaRow.used === 1 || captchaRow.expires_at < Date.now()) {
    return 'CAPTCHA expired or invalid. Please refresh CAPTCHA.';
  }
  const matches = captchaRow.answer_hash === hashToken(captchaAnswer.trim().toUpperCase());
  db.prepare(`UPDATE captchas SET used = 1 WHERE id = ?`).run(captchaId);
  if (!matches) {
    return 'Incorrect CAPTCHA answer. Please try again.';
  }
  return null;
}

function parseAndValidateEmail(rawEmail?: string): string | null {
  const cleaned = normalizeEmail(rawEmail || '');
  if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}***@${domain}`;
}

function getCooldownRemainingSeconds(normEmail: string): number {
  const latest = db
    .prepare(`SELECT payload_json, expires_at FROM otp_codes WHERE email = ? ORDER BY expires_at DESC LIMIT 1`)
    .get(normEmail) as { payload_json: string; expires_at: number } | undefined;
  if (!latest) return 0;
  try {
    const payload = JSON.parse(latest.payload_json);
    const createdAt = Number(payload.createdAt || 0);
    const elapsed = Date.now() - createdAt;
    if (createdAt > 0 && elapsed < OTP_COOLDOWN_MS) {
      return Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
    }
  } catch {
    return 0;
  }
  return 0;
}

async function issueEmailVerification(
  normEmail: string,
  purpose: 'signup' | 'reset',
  payloadData: Record<string, unknown>
) {
  const otpId = `otp_${crypto.randomUUID()}`;
  const otp = generateOtp();
  const dispatch = await sendEmailOtpMessage(
    normEmail,
    otp,
    purpose === 'signup' ? 'registration' : 'password reset'
  );

  db.prepare(`UPDATE otp_codes SET used = 1 WHERE email = ? AND used = 0`).run(normEmail);

  const verificationMode = dispatch.verificationMode || 'otp';
  const codeHash =
    verificationMode === 'link'
      ? hashToken(`${otpId}:external:${crypto.randomUUID()}`)
      : hashToken(`${otpId}:${otp}`);

  const fullPayload = {
    ...payloadData,
    purpose,
    email: normEmail,
    provider: dispatch.provider,
    verificationMode,
    externalOrderId: dispatch.externalOrderId || null,
    createdAt: Date.now(),
  };

  db.prepare(
    `INSERT INTO otp_codes (id, email, code_hash, payload_json, attempts, expires_at, used)
     VALUES (?, ?, ?, ?, 0, ?, 0)`
  ).run(otpId, normEmail, codeHash, JSON.stringify(fullPayload), Date.now() + OTP_TTL_MS);

  return {
    otpId,
    expiresInSeconds: OTP_TTL_MS / 1000,
    cooldownSeconds: OTP_COOLDOWN_MS / 1000,
    verificationMode,
    delivered: dispatch.delivered,
    provider: dispatch.provider,
    maskedTarget: maskEmail(normEmail),
  };
}

type OtpVerifyResult =
  | { ok: true; row: any; payload: Record<string, any> }
  | { ok: false; status: number; error: string };

async function verifyAndConsumeEmailRecord(
  otpId: string,
  otpInput: string,
  expectedPurpose: 'signup' | 'reset'
): Promise<OtpVerifyResult> {
  const row = db.prepare(`SELECT * FROM otp_codes WHERE id = ?`).get(otpId) as any;
  if (!row || row.used === 1 || row.expires_at < Date.now()) {
    return { ok: false, status: 400, error: 'Verification expired or already used. Please request a new one.' };
  }

  let payload: Record<string, any> = {};
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    return { ok: false, status: 400, error: 'Corrupted verification session. Please restart.' };
  }

  if (payload.purpose !== expectedPurpose) {
    return { ok: false, status: 400, error: 'Invalid verification session purpose.' };
  }

  if (payload.provider === 'firebase_email') {
    const fbStatus = await checkAndCleanupFirebaseEmailVerification(String(payload.externalOrderId || ''));
    if (fbStatus === 'pending') {
      return {
        ok: false,
        status: 400,
        error: 'Email not verified yet. Open your inbox, click the verification link, and try again.',
      };
    }
    if (fbStatus === 'invalid') {
      db.prepare(`UPDATE otp_codes SET used = 1 WHERE id = ?`).run(otpId);
      return { ok: false, status: 400, error: 'Verification link expired. Please request a new verification email.' };
    }
    db.prepare(`UPDATE otp_codes SET used = 1 WHERE id = ?`).run(otpId);
    return { ok: true, row, payload };
  }

  const cleanedOtp = (otpInput || '').trim();
  if (!/^\d{4,8}$/.test(cleanedOtp)) {
    return { ok: false, status: 400, error: 'Please enter the OTP code sent to your email.' };
  }

  const nextAttempts = Number(row.attempts || 0) + 1;
  db.prepare(`UPDATE otp_codes SET attempts = ? WHERE id = ?`).run(nextAttempts, otpId);
  if (nextAttempts > MAX_OTP_ATTEMPTS) {
    db.prepare(`UPDATE otp_codes SET used = 1 WHERE id = ?`).run(otpId);
    return { ok: false, status: 429, error: 'Too many incorrect attempts. Please request a new OTP.' };
  }

  const expectedBuf = Buffer.from(row.code_hash, 'hex');
  const actualBuf = Buffer.from(hashToken(`${otpId}:${cleanedOtp}`), 'hex');
  const matched = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!matched) {
    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
    return {
      ok: false,
      status: 400,
      error: remaining > 0 ? `Incorrect OTP. ${remaining} attempt(s) left.` : 'Incorrect OTP. Please request a new code.',
    };
  }

  db.prepare(`UPDATE otp_codes SET used = 1 WHERE id = ?`).run(otpId);
  return { ok: true, row, payload };
}

function createAccountAndClaimSlots(
  normEmail: string,
  displayName: string,
  dob: string,
  passwordHash: string
) {
  const userId = `u_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, phone, email, name, dob, password_hash, require_team_approval, is_verified, created_at)
     VALUES (?, '', ?, ?, ?, ?, 0, 1, ?)`
  ).run(userId, normEmail, displayName, dob, passwordHash, now);

  // Claim any pre-registered #team_members slots matching this verified email ID
  const matchingUnreg = db
    .prepare(`SELECT id FROM team_members WHERE LOWER(email) = LOWER(?) AND user_id IS NULL`)
    .all(normEmail) as any[];
  for (const mem of matchingUnreg) {
    db.prepare(`UPDATE team_members SET user_id = ?, display_name = ?, status = 'active' WHERE id = ?`).run(
      userId,
      displayName,
      mem.id
    );
    db.prepare(
      `UPDATE match_squads SET player_key = ?, display_name = ?, is_registered = 1, is_accepted = 1 WHERE player_key = ?`
    ).run(`user:${userId}`, displayName, `member:${mem.id}`);
  }

  const user = db.prepare(`SELECT ${SAFE_USER_COLS} FROM users WHERE id = ?`).get(userId) as any;
  const token = signJwt({ userId: user.id, email: user.email, name: user.name, role: user.role || 'player' });
  return { token, user };
}

authRouter.get('/captcha', (_req, res) => {
  const { code, svg } = generateCaptchaChallenge();
  const id = `cap_${crypto.randomUUID()}`;
  const expiresAt = Date.now() + 5 * 60 * 1000;
  db.prepare(`INSERT INTO captchas (id, answer_hash, expires_at, used) VALUES (?, ?, ?, 0)`).run(
    id,
    hashToken(code.toUpperCase()),
    expiresAt
  );
  res.json({ captchaId: id, svg });
});

authRouter.get('/otp-providers', (_req, res) => {
  res.json(getOtpGatewayCapabilities());
});

const signupInitSchema = z
  .object({
    email: z.string().min(4).max(120),
    username: z.string().min(2).max(80).optional(),
    name: z.string().min(2).max(80).optional(),
    dob: z.string().min(4).max(20),
    password: z.string().min(6).max(128),
    confirmPassword: z.string().min(6).max(128),
    captchaId: z.string().min(1),
    captchaAnswer: z.string().min(1).max(10),
  })
  .refine((d) => Boolean((d.username || d.name || '').trim()), {
    message: 'Username is required',
    path: ['username'],
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

authRouter.post('/signup/init', async (req, res) => {
  const parsed = signupInitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup fields' });
    return;
  }

  const d = parsed.data;
  const normEmail = parseAndValidateEmail(d.email);
  if (!normEmail) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const captchaErr = consumeAndVerifyCaptcha(d.captchaId, d.captchaAnswer);
  if (captchaErr) {
    res.status(400).json({ error: captchaErr });
    return;
  }

  const existingEmail = db
    .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(normEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'An account with this email ID already exists' });
    return;
  }

  const waitSeconds = getCooldownRemainingSeconds(normEmail);
  if (waitSeconds > 0) {
    res.status(429).json({
      error: `Please wait ${waitSeconds}s before requesting another verification email.`,
      retryAfterSeconds: waitSeconds,
    });
    return;
  }

  const displayName = (d.username || d.name || '').trim();
  const passwordHash = await hashPassword(d.password);

  try {
    const issued = await issueEmailVerification(normEmail, 'signup', {
      displayName,
      dob: d.dob.trim(),
      passwordHash,
    });
    res.json(issued);
  } catch (err: any) {
    console.error('[Email Verify Error - Signup]', err?.message || err);
    res.status(503).json({
      error: err?.message?.includes('configured')
        ? err.message
        : 'Unable to send verification email right now. Please try again.',
    });
  }
});

const resendSchema = z.object({
  otpId: z.string().min(1),
});

async function handleEmailResend(otpId: string, expectedPurpose: 'signup' | 'reset') {
  const row = db.prepare(`SELECT * FROM otp_codes WHERE id = ?`).get(otpId) as any;
  if (!row) {
    return { status: 404, body: { error: 'Verification session not found. Please start again.' } };
  }

  let payload: Record<string, any> = {};
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    return { status: 400, body: { error: 'Invalid verification session. Please start again.' } };
  }

  if (payload.purpose !== expectedPurpose) {
    return { status: 400, body: { error: 'Invalid verification session purpose.' } };
  }

  const waitSeconds = getCooldownRemainingSeconds(row.email);
  if (waitSeconds > 0) {
    return {
      status: 429,
      body: {
        error: `Please wait ${waitSeconds}s before resending.`,
        retryAfterSeconds: waitSeconds,
      },
    };
  }

  const retainedData: Record<string, unknown> =
    expectedPurpose === 'signup'
      ? { displayName: payload.displayName, dob: payload.dob, passwordHash: payload.passwordHash }
      : { userId: payload.userId };

  const issued = await issueEmailVerification(row.email, expectedPurpose, retainedData);
  return { status: 200, body: issued };
}

authRouter.post('/signup/resend', async (req, res) => {
  const parsed = resendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid resend request' });
    return;
  }
  try {
    const result = await handleEmailResend(parsed.data.otpId, 'signup');
    res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[Email Resend Error - Signup]', err?.message || err);
    res.status(503).json({ error: 'Unable to resend verification email right now.' });
  }
});

const signupVerifySchema = z.object({
  otpId: z.string().min(1),
  otp: z.string().trim().optional().default(''),
});

authRouter.post('/signup/verify-otp', async (req, res) => {
  const parsed = signupVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Verification session ID is required' });
    return;
  }

  const verified = await verifyAndConsumeEmailRecord(parsed.data.otpId, parsed.data.otp, 'signup');
  if (!verified.ok) {
    res.status(verified.status).json({ error: verified.error });
    return;
  }

  const normEmail = verified.row.email;
  const existingEmail = db
    .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(normEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'An account with this email ID already exists' });
    return;
  }

  const { displayName, dob, passwordHash } = verified.payload;
  const session = createAccountAndClaimSlots(normEmail, displayName, dob, passwordHash);
  setAuthCookie(req, res, session.token);
  await flushDbBackup();
  res.status(201).json(session);
});

const forgotInitSchema = z.object({
  email: z.string().min(4).max(120),
  captchaId: z.string().min(1),
  captchaAnswer: z.string().min(1).max(10),
});

authRouter.post('/forgot-password/init', async (req, res) => {
  const parsed = forgotInitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid email ID and CAPTCHA required' });
    return;
  }

  const normEmail = parseAndValidateEmail(parsed.data.email);
  if (!normEmail) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const captchaErr = consumeAndVerifyCaptcha(parsed.data.captchaId, parsed.data.captchaAnswer);
  if (captchaErr) {
    res.status(400).json({ error: captchaErr });
    return;
  }

  const userRow = db
    .prepare(`SELECT id, email FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(normEmail) as { id: string; email: string } | undefined;
  if (!userRow) {
    res.status(404).json({ error: 'No CriSco account found for this email ID.' });
    return;
  }

  const waitSeconds = getCooldownRemainingSeconds(normEmail);
  if (waitSeconds > 0) {
    res.status(429).json({
      error: `Please wait ${waitSeconds}s before requesting another verification email.`,
      retryAfterSeconds: waitSeconds,
    });
    return;
  }

  try {
    const issued = await issueEmailVerification(normEmail, 'reset', { userId: userRow.id });
    res.json(issued);
  } catch (err: any) {
    console.error('[Email Verify Error - Forgot Password]', err?.message || err);
    res.status(503).json({
      error: err?.message?.includes('configured')
        ? err.message
        : 'Unable to send verification email right now.',
    });
  }
});

authRouter.post('/forgot-password/resend', async (req, res) => {
  const parsed = resendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid resend request' });
    return;
  }
  try {
    const result = await handleEmailResend(parsed.data.otpId, 'reset');
    res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[Email Resend Error - Forgot Password]', err?.message || err);
    res.status(503).json({ error: 'Unable to resend verification email right now.' });
  }
});

const forgotVerifySchema = z
  .object({
    otpId: z.string().min(1),
    otp: z.string().trim().optional().default(''),
    newPassword: z.string().min(6).max(128),
    confirmPassword: z.string().min(6).max(128),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

authRouter.post('/forgot-password/verify', async (req, res) => {
  const parsed = forgotVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password reset request' });
    return;
  }

  const verified = await verifyAndConsumeEmailRecord(parsed.data.otpId, parsed.data.otp, 'reset');
  if (!verified.ok) {
    res.status(verified.status).json({ error: verified.error });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);
  db.prepare(`UPDATE users SET password_hash = ? WHERE LOWER(email) = LOWER(?)`).run(
    passwordHash,
    verified.row.email
  );
  await flushDbBackup();

  res.json({ ok: true, message: 'Password updated successfully. Sign in with your new password.' });
});

const loginSchema = z.object({
  email: z.string().min(4).max(120),
  password: z.string().min(1).max(128),
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email ID and password are required' });
    return;
  }
  const normEmail = parseAndValidateEmail(parsed.data.email);
  if (!normEmail) {
    res.status(400).json({ error: 'Invalid email address format' });
    return;
  }
  const userRow = db
    .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(normEmail) as any;
  const validPass = userRow ? await verifyPassword(parsed.data.password, userRow.password_hash) : false;
  if (!userRow || !validPass) {
    res.status(401).json({ error: 'Invalid email ID or password' });
    return;
  }

  // Transparently upgrade legacy scrypt hashes to Argon2id
  if (needsPasswordRehash(userRow.password_hash)) {
    try {
      const upgraded = await hashPassword(parsed.data.password);
      db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(upgraded, userRow.id);
    } catch {
      // non-fatal
    }
  }

  const { password_hash: _ph, ...safeUser } = userRow;
  const token = signJwt({
    userId: safeUser.id,
    email: safeUser.email,
    name: safeUser.name,
    role: safeUser.role || 'player',
  });
  setAuthCookie(req, res, token);
  res.json({ token, user: safeUser });
});

authRouter.post('/logout', (req, res) => {
  clearAuthCookie(req, res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const userRow = db.prepare(`SELECT ${SAFE_USER_COLS} FROM users WHERE id = ?`).get(req.user!.userId);
  if (!userRow) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user: userRow });
});
