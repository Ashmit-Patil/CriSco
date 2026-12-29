import nodemailer from 'nodemailer';
import { deriveServerHmac } from './security.js';
import { CircuitBreaker } from './circuitBreaker.js';

const otpBreaker = new CircuitBreaker({
  name: 'otp-gateway',
  failureThreshold: 4,
  resetTimeoutMs: 30_000,
  callTimeoutMs: 9_000,
});

export type OtpChannel = 'email';

export type OtpProviderName =
  | 'firebase_email'
  | 'smtp_email'
  | 'resend_email'
  | 'brevo_email'
  | 'server_log';

export interface OtpDispatchResult {
  delivered: boolean;
  provider: OtpProviderName;
  verificationMode?: 'otp' | 'link';
  externalOrderId?: string;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000): Promise<Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<Record<string, any>> {
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: Record<string, any> = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${parsed.message || parsed.error?.message || text}`);
  }
  return parsed;
}

function hasSmtpEmail(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function hasResendEmail(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

function hasBrevoEmail(): boolean {
  return Boolean(process.env.BREVO_API_KEY && (process.env.BREVO_FROM_EMAIL || process.env.SMTP_USER));
}

function hasFirebaseEmail(): boolean {
  return Boolean(process.env.FIREBASE_WEB_API_KEY && process.env.FIREBASE_EMAIL_VERIFY !== 'false');
}

/** Reports whether at least one live Email verification/OTP gateway is active. */
export function hasLiveOtpGateway(): boolean {
  return hasSmtpEmail() || hasResendEmail() || hasBrevoEmail() || hasFirebaseEmail();
}

/** Returns channel capability metadata safe to share with clients. */
export function getOtpGatewayCapabilities() {
  const active = hasLiveOtpGateway();
  return {
    liveGatewayConfigured: active,
    emailGatewayConfigured: active,
    emailSupported: true,
  };
}

function buildOtpEmailContent(otp: string, contextLabel: string) {
  const subject = `${otp} is your CriSco ${contextLabel} OTP`;
  const text = `${otp} is your CriSco ${contextLabel} verification code. Valid for 10 minutes. Do not share this code with anyone.`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:460px;margin:0 auto;padding:24px;border:1px solid #E2E8F0;border-radius:12px;">
      <div style="background:#003839;color:#FFFFFF;padding:14px 18px;border-radius:8px;text-align:center;font-size:20px;font-weight:800;letter-spacing:0.5px;">CriSco</div>
      <p style="font-size:15px;color:#0F172A;margin:20px 0 8px;">Your CriSco ${contextLabel} verification code is:</p>
      <div style="font-size:32px;font-weight:900;letter-spacing:8px;color:#003839;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;padding:14px;text-align:center;margin:12px 0;">${otp}</div>
      <p style="font-size:13px;color:#475569;margin-top:14px;">This OTP expires in <strong>10 minutes</strong>. Never share this code with anyone.</p>
    </div>
  `;
  return { subject, text, html };
}

async function dispatchResendEmail(email: string, otp: string, contextLabel: string): Promise<OtpDispatchResult> {
  const from = process.env.RESEND_FROM || 'CriSco <onboarding@resend.dev>';
  const { subject, text, html } = buildOtpEmailContent(otp, contextLabel);
  await postJson(
    'https://api.resend.com/emails',
    { Authorization: `Bearer ${process.env.RESEND_API_KEY!}` },
    { from, to: [email], subject, text, html }
  );
  return { delivered: true, provider: 'resend_email', verificationMode: 'otp' };
}

async function dispatchBrevoEmail(email: string, otp: string, contextLabel: string): Promise<OtpDispatchResult> {
  const senderEmail = (process.env.BREVO_FROM_EMAIL || process.env.SMTP_USER)!;
  const senderName = process.env.BREVO_FROM_NAME || 'CriSco';
  const { subject, text, html } = buildOtpEmailContent(otp, contextLabel);
  await postJson(
    'https://api.brevo.com/v3/smtp/email',
    { 'api-key': process.env.BREVO_API_KEY! },
    {
      sender: { name: senderName, email: senderEmail },
      to: [{ email }],
      subject,
      textContent: text,
      htmlContent: html,
    }
  );
  return { delivered: true, provider: 'brevo_email', verificationMode: 'otp' };
}

async function dispatchSmtpEmail(email: string, otp: string, contextLabel: string): Promise<OtpDispatchResult> {
  const user = process.env.SMTP_USER!.trim();
  const rawPass = process.env.SMTP_PASS!.trim();
  const isGmail = /@(gmail|googlemail)\.com$/i.test(user);
  const pass = isGmail ? rawPass.replace(/\s+/g, '') : rawPass;
  const host = process.env.SMTP_HOST?.trim() || (isGmail ? 'smtp.gmail.com' : 'smtp-relay.brevo.com');
  const port = Number(process.env.SMTP_PORT || (host === 'smtp.gmail.com' ? 465 : 587));
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  const fromAddress = process.env.SMTP_FROM?.trim() || `CriSco <${user}>`;
  const { subject, text, html } = buildOtpEmailContent(otp, contextLabel);
  await transporter.sendMail({
    from: fromAddress,
    to: email,
    subject,
    text,
    html,
  });
  return { delivered: true, provider: 'smtp_email', verificationMode: 'otp' };
}

async function tryFirebaseEmailVerification(email: string): Promise<OtpDispatchResult | null> {
  if (!hasFirebaseEmail()) return null;
  const apiKey = process.env.FIREBASE_WEB_API_KEY!.trim();
  const shadowPassword = `${deriveServerHmac(`fb_email:${email}`).slice(0, 28)}Aa1!`;
  const signUpUrl = `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey)}`;

  let signUpRes = await fetchWithTimeout(signUpUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: shadowPassword, returnSecureToken: true }),
  });
  let signUpData = (await signUpRes.json().catch(() => ({}))) as any;
  const errMsg = String(signUpData?.error?.message || '');

  if (!signUpRes.ok && errMsg === 'OPERATION_NOT_ALLOWED') {
    return null;
  }

  // Clean up any stale unverified shadow record from an earlier abandoned attempt
  if (!signUpRes.ok && errMsg === 'EMAIL_EXISTS') {
    const signInRes = await fetchWithTimeout(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: shadowPassword, returnSecureToken: true }),
      }
    );
    const signInData = (await signInRes.json().catch(() => ({}))) as any;
    if (signInRes.ok && signInData?.idToken) {
      await fetchWithTimeout(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: signInData.idToken }),
      });
      signUpRes = await fetchWithTimeout(signUpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: shadowPassword, returnSecureToken: true }),
      });
      signUpData = (await signUpRes.json().catch(() => ({}))) as any;
    }
  }

  if (!signUpRes.ok || !signUpData?.idToken) {
    throw new Error(`Firebase Email setup error: ${signUpData?.error?.message || signUpRes.status}`);
  }

  const sendRes = await fetchWithTimeout(
    `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestType: 'VERIFY_EMAIL', idToken: signUpData.idToken }),
    }
  );
  const sendData = (await sendRes.json().catch(() => ({}))) as any;
  if (!sendRes.ok) {
    throw new Error(`Firebase verification email error: ${sendData?.error?.message || sendRes.status}`);
  }

  return {
    delivered: true,
    provider: 'firebase_email',
    verificationMode: 'link',
    externalOrderId: String(signUpData.idToken),
  };
}

/** Confirms Firebase email link verification status and deletes the temporary Firebase shadow record. */
export async function checkAndCleanupFirebaseEmailVerification(
  idToken: string
): Promise<'verified' | 'pending' | 'invalid'> {
  const apiKey = process.env.FIREBASE_WEB_API_KEY?.trim();
  if (!apiKey || !idToken) return 'invalid';

  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  const fbUser = data?.users?.[0];
  if (!res.ok || !fbUser) return 'invalid';
  if (!fbUser.emailVerified) return 'pending';

  await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  }).catch(() => {});

  return 'verified';
}

/** Dispatches a 6-digit OTP or Firebase verification email directly to the user's inbox. */
export async function sendEmailOtpMessage(
  email: string,
  otp: string,
  contextLabel = 'verification'
): Promise<OtpDispatchResult> {
  if (hasResendEmail()) return otpBreaker.execute(() => dispatchResendEmail(email, otp, contextLabel));
  if (hasBrevoEmail()) return otpBreaker.execute(() => dispatchBrevoEmail(email, otp, contextLabel));
  if (hasSmtpEmail()) return otpBreaker.execute(() => dispatchSmtpEmail(email, otp, contextLabel));

  const fbEmail = await otpBreaker.execute(() => tryFirebaseEmailVerification(email));
  if (fbEmail) return fbEmail;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('No Email verification provider is configured on the server.');
  }

  console.log(`\n[CriSco OTP Server Log] Channel: EMAIL | Email: ${email} | Code: ${otp}\n`);
  return { delivered: false, provider: 'server_log', verificationMode: 'otp' };
}
