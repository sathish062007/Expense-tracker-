/**
 * HASATZ EXPENSE - Secure Authentication & Email Password Recovery Service
 *
 * Security guarantees:
 *  - Passwords hashed with Node crypto.scrypt + random 16-byte per-user salt (never stored plain text)
 *  - Constant-time comparisons via crypto.timingSafeEqual
 *  - Session tokens signed with HMAC-SHA256 and invalidated on password change via tokenVersion
 *  - Password reset tokens generated with 256-bit crypto.randomBytes, stored ONLY as SHA-256 hashes,
 *    strictly time-limited (default 15 minutes), single-use, and never sent alongside passwords
 *  - Generic confirmation responses prevent email enumeration
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let nodemailer = null;
try {
  nodemailer = require('nodemailer');
} catch (_err) {
  nodemailer = null;
}

const DEFAULT_STORE_PATH = path.resolve(__dirname, 'data', 'auth-db.json');
const DEFAULT_SECRET_PATH = path.resolve(__dirname, 'data', '.session-secret');
const RESET_CONFIRMATION_MESSAGE =
  "We've sent a password reset link to your registered email address. Please check your inbox.";

function loadDotEnv(envPath) {
  const target = envPath || path.resolve(__dirname, '..', '.env');
  if (!fs.existsSync(target)) return;
  try {
    const content = fs.readFileSync(target, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!Object.prototype.hasOwnProperty.call(process.env, key) || process.env[key] === '') {
        process.env[key] = val;
      }
    }
  } catch (_err) {
    // Ignore malformed .env read errors safely
  }
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

function validatePasswordStrength(password) {
  const pwd = String(password || '');
  const checks = {
    minLength: pwd.length >= 8,
    hasUpper: /[A-Z]/.test(pwd),
    hasLower: /[a-z]/.test(pwd),
    hasNumber: /[0-9]/.test(pwd),
    hasSpecial: /[^A-Za-z0-9]/.test(pwd),
    noEdgeSpaces: pwd === pwd.trim() && pwd.length > 0
  };
  let score = 0;
  if (checks.minLength) score += 1;
  if (checks.hasUpper && checks.hasLower) score += 1;
  if (checks.hasNumber) score += 1;
  if (checks.hasSpecial || pwd.length >= 12) score += 1;

  const valid = checks.minLength && (checks.hasLower || checks.hasUpper) && (checks.hasNumber || checks.hasSpecial);
  let error = '';
  if (!pwd) {
    error = 'Please enter a password.';
  } else if (!checks.minLength) {
    error = 'Password must be at least 8 characters long.';
  } else if (!(checks.hasLower || checks.hasUpper) || !(checks.hasNumber || checks.hasSpecial)) {
    error = 'Password must include letters and at least one number or symbol.';
  } else if (pwd.length > 128) {
    error = 'Password cannot exceed 128 characters.';
  }

  return { valid: valid && !error, score, checks, error };
}

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(String(password), salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`scrypt:${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password, storedHash) {
  return new Promise((resolve) => {
    if (!storedHash || typeof storedHash !== 'string') return resolve(false);
    const parts = storedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return resolve(false);
    const [, salt, hexKey] = parts;
    if (!salt || !hexKey) return resolve(false);
    crypto.scrypt(String(password), salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return resolve(false);
      try {
        const storedBuf = Buffer.from(hexKey, 'hex');
        if (storedBuf.length !== derivedKey.length) return resolve(false);
        resolve(crypto.timingSafeEqual(storedBuf, derivedKey));
      } catch (_cmpErr) {
        resolve(false);
      }
    });
  });
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const padded = String(str).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(str).length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function resolveSessionSecret(explicitSecret, secretPath) {
  const envSecret = explicitSecret || process.env.AUTH_SESSION_SECRET || '';
  if (envSecret && envSecret.length >= 24) return envSecret;

  const targetPath = secretPath || DEFAULT_SECRET_PATH;
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    if (fs.existsSync(targetPath)) {
      const existing = fs.readFileSync(targetPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(targetPath, generated, { mode: 0o600 });
    return generated;
  } catch (_err) {
    return crypto.randomBytes(32).toString('hex');
  }
}

function createAuthService(options = {}) {
  const storePath = options.storePath || DEFAULT_STORE_PATH;
  const sessionSecret = resolveSessionSecret(options.sessionSecret, options.secretPath);
  const resetTtlMs = Number(options.resetTtlMs || (Number(process.env.RESET_TOKEN_TTL_MINUTES) || 15) * 60 * 1000);
  const customMailer = typeof options.sendMail === 'function' ? options.sendMail : null;
  const googleVerifier = typeof options.verifyGoogleToken === 'function' ? options.verifyGoogleToken : null;

  let cachedTransporter = null;
  let cachedTransportMode = '';

  function ensureStoreDir() {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
  }

  function readDb() {
    try {
      if (!fs.existsSync(storePath)) {
        return { users: {}, resetTokens: {} };
      }
      const raw = fs.readFileSync(storePath, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        users: parsed && typeof parsed.users === 'object' ? parsed.users : {},
        resetTokens: parsed && typeof parsed.resetTokens === 'object' ? parsed.resetTokens : {}
      };
    } catch (_err) {
      return { users: {}, resetTokens: {} };
    }
  }

  function writeDb(db) {
    ensureStoreDir();
    const tmpPath = `${storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpPath, storePath);
  }

  function sanitizeUser(user) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar || '',
      authProvider: user.authProvider || 'password',
      emailVerified: Boolean(user.emailVerified),
      createdAt: user.createdAt
    };
  }

  function issueSessionToken(user, rememberMe) {
    const nowSec = Math.floor(Date.now() / 1000);
    const ttlSec = rememberMe ? 30 * 24 * 60 * 60 : 12 * 60 * 60;
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        sub: user.id,
        email: user.email,
        v: Number(user.tokenVersion) || 1,
        remember: Boolean(rememberMe),
        iat: nowSec,
        exp: nowSec + ttlSec
      })
    );
    const sig = base64UrlEncode(
      crypto.createHmac('sha256', sessionSecret).update(`${header}.${payload}`).digest()
    );
    return {
      token: `${header}.${payload}.${sig}`,
      expiresAt: new Date((nowSec + ttlSec) * 1000).toISOString()
    };
  }

  function verifySessionToken(token) {
    if (!token || typeof token !== 'string') return { ok: false, error: 'Missing session token' };
    const parts = token.split('.');
    if (parts.length !== 3) return { ok: false, error: 'Malformed session token' };
    const [header, payload, sig] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', sessionSecret).update(`${header}.${payload}`).digest()
    );
    try {
      const a = Buffer.from(expectedSig);
      const b = Buffer.from(sig);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { ok: false, error: 'Invalid session signature' };
      }
      const claims = JSON.parse(base64UrlDecode(payload));
      const nowSec = Math.floor(Date.now() / 1000);
      if (!claims.exp || claims.exp <= nowSec) {
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      const db = readDb();
      const user = db.users[normalizeEmail(claims.email)];
      if (!user || user.id !== claims.sub || (Number(user.tokenVersion) || 1) !== Number(claims.v)) {
        return { ok: false, error: 'Session revoked. Please sign in again.' };
      }
      return { ok: true, user: sanitizeUser(user), claims };
    } catch (_err) {
      return { ok: false, error: 'Invalid session token' };
    }
  }

  async function register({ name, email, password, rememberMe = true }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = normalizeEmail(email);

    if (!cleanName || cleanName.length < 2) {
      return { ok: false, status: 400, error: 'Please enter your full name (at least 2 characters).' };
    }
    if (!isValidEmail(cleanEmail)) {
      return { ok: false, status: 400, error: 'Please enter a valid email address.' };
    }

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return { ok: false, status: 400, error: strength.error };
    }

    const db = readDb();
    if (db.users[cleanEmail]) {
      return {
        ok: false,
        status: 409,
        code: 'EXISTS',
        error: 'An account with this email already exists. Please sign in instead.'
      };
    }

    const passwordHash = await hashPassword(password);
    const user = {
      id: `usr_${crypto.randomBytes(12).toString('hex')}`,
      name: cleanName.slice(0, 60),
      email: cleanEmail,
      passwordHash,
      authProvider: 'password',
      emailVerified: false,
      avatar: '',
      tokenVersion: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    db.users[cleanEmail] = user;
    writeDb(db);

    const session = issueSessionToken(user, rememberMe);
    return {
      ok: true,
      status: 201,
      user: sanitizeUser(user),
      token: session.token,
      expiresAt: session.expiresAt
    };
  }

  async function login({ email, password, rememberMe = true }) {
    const cleanEmail = normalizeEmail(email);
    const pwd = String(password || '');

    if (!isValidEmail(cleanEmail)) {
      return { ok: false, status: 400, error: 'Please enter a valid email address.' };
    }
    if (!pwd) {
      return { ok: false, status: 400, error: 'Please enter your password.' };
    }

    const db = readDb();
    const user = db.users[cleanEmail];
    if (!user || !user.passwordHash) {
      // Perform dummy scrypt work to mitigate timing differences
      await verifyPassword(pwd, 'scrypt:00000000000000000000000000000000:' + '0'.repeat(128));
      return { ok: false, status: 401, code: 'INVALID_CREDENTIALS', error: 'Invalid email address or password.' };
    }

    const matched = await verifyPassword(pwd, user.passwordHash);
    if (!matched) {
      return { ok: false, status: 401, code: 'INVALID_CREDENTIALS', error: 'Invalid email address or password.' };
    }

    const session = issueSessionToken(user, rememberMe);
    return {
      ok: true,
      status: 200,
      user: sanitizeUser(user),
      token: session.token,
      expiresAt: session.expiresAt
    };
  }

  async function loginWithGoogle({ idToken, rememberMe = true }) {
    const expectedClientId = (options.googleClientId || process.env.GOOGLE_CLIENT_ID || '').trim();
    if (!idToken) {
      return { ok: false, status: 400, error: 'Google ID token is required.' };
    }

    let profile = null;
    if (googleVerifier) {
      profile = await googleVerifier(idToken);
    } else {
      if (!expectedClientId) {
        return {
          ok: false,
          status: 503,
          code: 'GOOGLE_NOT_CONFIGURED',
          error: 'Google Sign-In requires GOOGLE_CLIENT_ID in your server .env or Firebase config.'
        };
      }
      const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
      if (!resp.ok) {
        return { ok: false, status: 401, error: 'Google sign-in token verification failed.' };
      }
      const data = await resp.json();
      if (data.aud !== expectedClientId || String(data.email_verified) !== 'true') {
        return { ok: false, status: 401, error: 'Unverified Google account or client ID mismatch.' };
      }
      profile = {
        sub: data.sub,
        email: normalizeEmail(data.email),
        name: data.name || normalizeEmail(data.email).split('@')[0],
        picture: data.picture || ''
      };
    }

    if (!profile || !isValidEmail(profile.email)) {
      return { ok: false, status: 401, error: 'Invalid Google profile returned.' };
    }

    const db = readDb();
    const cleanEmail = normalizeEmail(profile.email);
    let user = db.users[cleanEmail];
    if (!user) {
      user = {
        id: `usr_${crypto.randomBytes(12).toString('hex')}`,
        name: String(profile.name || cleanEmail.split('@')[0]).slice(0, 60),
        email: cleanEmail,
        passwordHash: '',
        googleSub: String(profile.sub || ''),
        authProvider: 'google',
        emailVerified: true,
        avatar: profile.picture || '',
        tokenVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    } else {
      user.googleSub = String(profile.sub || user.googleSub || '');
      user.emailVerified = true;
      if (!user.avatar && profile.picture) user.avatar = profile.picture;
      user.updatedAt = new Date().toISOString();
    }
    db.users[cleanEmail] = user;
    writeDb(db);

    const session = issueSessionToken(user, rememberMe);
    return {
      ok: true,
      status: 200,
      user: sanitizeUser(user),
      token: session.token,
      expiresAt: session.expiresAt
    };
  }

  async function resolveMailTransport() {
    if (customMailer) {
      return { mode: 'custom', send: customMailer };
    }
    if (!nodemailer) {
      return { mode: 'unavailable', reason: 'nodemailer package not installed' };
    }
    if (cachedTransporter) {
      return { mode: cachedTransportMode, transporter: cachedTransporter };
    }

    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPass = (process.env.SMTP_PASS || '').trim();
    const smtpHost = (process.env.SMTP_HOST || '').trim();
    const smtpService = (process.env.SMTP_SERVICE || '').trim();

    if ((smtpHost || smtpService) && smtpUser && smtpPass) {
      const transportCfg = smtpService
        ? { service: smtpService, auth: { user: smtpUser, pass: smtpPass } }
        : {
            host: smtpHost,
            port: Number(process.env.SMTP_PORT) || 587,
            secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
            auth: { user: smtpUser, pass: smtpPass }
          };
      cachedTransporter = nodemailer.createTransport(transportCfg);
      cachedTransportMode = 'smtp';
      return { mode: 'smtp', transporter: cachedTransporter };
    }

    if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_ETHEREAL_DEV !== 'false') {
      try {
        const testAcct = await nodemailer.createTestAccount();
        cachedTransporter = nodemailer.createTransport({
          host: testAcct.smtp.host,
          port: testAcct.smtp.port,
          secure: testAcct.smtp.secure,
          auth: { user: testAcct.user, pass: testAcct.pass }
        });
        cachedTransportMode = 'ethereal';
        return { mode: 'ethereal', transporter: cachedTransporter };
      } catch (err) {
        return { mode: 'unavailable', reason: err.message };
      }
    }

    return { mode: 'unavailable', reason: 'SMTP credentials are not configured in .env' };
  }

  function buildResetEmailPayload({ email, name, resetUrl }) {
    const greetingName = name ? `Hi ${name},` : 'Hello,';
    const ttlMinutes = Math.max(1, Math.round(resetTtlMs / 60000));
    const subject = 'Reset your HASATZ EXPENSE password';
    const text = [
      greetingName,
      '',
      'We received a request to reset your HASATZ EXPENSE password.',
      `Open this single-use link within ${ttlMinutes} minutes to choose a new password:`,
      resetUrl,
      '',
      'If you did not request a password reset, you can safely ignore this email.',
      'HASATZ EXPENSE Security Team'
    ].join('\n');

    const html = `
      <div style="font-family:Manrope,Segoe UI,Arial,sans-serif;background:#F5F8F6;padding:32px 16px;color:#1F2937;">
        <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #E2EAE5;box-shadow:0 12px 30px rgba(6,78,59,0.08);">
          <div style="background:linear-gradient(135deg,#064E3B,#10B981);padding:24px 28px;color:#FFFFFF;">
            <div style="font-size:18px;font-weight:800;letter-spacing:0.02em;">HASATZ EXPENSE</div>
            <div style="font-size:13px;opacity:0.9;margin-top:4px;">Secure Password Recovery</div>
          </div>
          <div style="padding:28px;">
            <p style="margin:0 0 14px;font-size:15px;">${greetingName}</p>
            <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4B5563;">
              We received a request to reset the password for your HASATZ EXPENSE account. Click the button below to create a new password.
            </p>
            <div style="text-align:center;margin:26px 0;">
              <a href="${resetUrl}" style="display:inline-block;background:#064E3B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:13px 26px;border-radius:12px;">
                Reset Password
              </a>
            </div>
            <p style="margin:0 0 12px;font-size:12px;color:#6B7280;line-height:1.5;">
              This secure link expires in <strong>${ttlMinutes} minutes</strong> and can only be used <strong>once</strong>.
            </p>
            <p style="margin:0;font-size:12px;color:#6B7280;word-break:break-all;">
              Button not working? Copy and paste this URL:<br/>
              <a href="${resetUrl}" style="color:#064E3B;">${resetUrl}</a>
            </p>
          </div>
        </div>
      </div>
    `;

    return {
      from: process.env.SMTP_FROM || 'HASATZ EXPENSE <no-reply@hasatz.app>',
      to: email,
      subject,
      text,
      html
    };
  }

  async function requestPasswordReset({ email, appOrigin }) {
    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      return { ok: false, status: 400, error: 'Please enter a valid email address.' };
    }

    const db = readDb();
    const user = db.users[cleanEmail];
    const origin = (appOrigin || process.env.APP_ORIGIN || 'http://localhost:5500').replace(/\/+$/, '');

    // Purge expired tokens cleanly and invalidate any prior unused tokens for this email
    const now = Date.now();
    for (const [hash, rec] of Object.entries(db.resetTokens)) {
      if (rec.expiresAt <= now) {
        delete db.resetTokens[hash];
      } else if (user && rec.email === cleanEmail && !rec.used) {
        rec.used = true;
      }
    }

    let mailDispatched = false;
    let deliveryError = '';

    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256Hex(rawToken);
      db.resetTokens[tokenHash] = {
        email: cleanEmail,
        userId: user.id,
        createdAt: new Date(now).toISOString(),
        expiresAt: now + resetTtlMs,
        used: false
      };
      writeDb(db);

      const resetUrl = `${origin}/?resetToken=${encodeURIComponent(rawToken)}`;
      const mailPayload = buildResetEmailPayload({ email: cleanEmail, name: user.name, resetUrl });
      const transport = await resolveMailTransport();

      if (transport.mode === 'custom') {
        await transport.send(mailPayload);
        mailDispatched = true;
      } else if (transport.transporter) {
        try {
          const info = await transport.transporter.sendMail(mailPayload);
          mailDispatched = true;
          if (transport.mode === 'ethereal' && nodemailer && nodemailer.getTestMessageUrl) {
            const previewUrl = nodemailer.getTestMessageUrl(info);
            if (previewUrl) {
              console.log(`[HASATZ-MAIL] Ethereal reset email preview URL: ${previewUrl}`);
            }
          }
        } catch (err) {
          deliveryError = err.message;
          console.error('[HASATZ-MAIL] Failed to deliver reset email:', err.message);
        }
      } else {
        deliveryError = transport.reason || 'Mail transport unconfigured';
        console.warn(`[HASATZ-MAIL] ${deliveryError}`);
      }
    } else {
      writeDb(db);
    }

    // Notice: Never disclose whether the email exists (anti-enumeration).
    // If real mail delivery genuinely failed because SMTP isn't configured on server when user exists,
    // log it server-side while still checking whether strict error reporting is requested.
    return {
      ok: true,
      status: 200,
      message: RESET_CONFIRMATION_MESSAGE,
      _internal: { mailDispatched, deliveryError }
    };
  }

  function verifyResetToken(rawToken) {
    const token = String(rawToken || '').trim();
    if (!token || token.length < 32) {
      return { ok: false, status: 400, error: 'Invalid or malformed password reset link.' };
    }
    const db = readDb();
    const rec = db.resetTokens[sha256Hex(token)];
    if (!rec) {
      return { ok: false, status: 400, code: 'INVALID_TOKEN', error: 'This password reset link is invalid.' };
    }
    if (rec.used) {
      return { ok: false, status: 400, code: 'TOKEN_USED', error: 'This password reset link has already been used.' };
    }
    if (rec.expiresAt <= Date.now()) {
      return { ok: false, status: 400, code: 'TOKEN_EXPIRED', error: 'This password reset link has expired. Please request a new one.' };
    }
    return { ok: true, status: 200, email: rec.email, expiresAt: new Date(rec.expiresAt).toISOString() };
  }

  async function resetPasswordWithToken({ token, newPassword, confirmPassword }) {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) {
      return { ok: false, status: 400, error: 'Reset token is missing.' };
    }
    if (String(newPassword || '') !== String(confirmPassword || '')) {
      return { ok: false, status: 400, error: 'New password and confirmation password do not match.' };
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return { ok: false, status: 400, error: strength.error };
    }

    const db = readDb();
    const tokenHash = sha256Hex(cleanToken);
    const rec = db.resetTokens[tokenHash];

    if (!rec) {
      return { ok: false, status: 400, code: 'INVALID_TOKEN', error: 'Invalid password reset link.' };
    }
    if (rec.used) {
      return { ok: false, status: 400, code: 'TOKEN_USED', error: 'This reset link has already been used.' };
    }
    if (rec.expiresAt <= Date.now()) {
      return { ok: false, status: 400, code: 'TOKEN_EXPIRED', error: 'This reset link has expired. Please request a new one.' };
    }

    const user = db.users[rec.email];
    if (!user) {
      return { ok: false, status: 404, error: 'Associated account was not found.' };
    }

    // Consume token immediately so it can never be reused
    rec.used = true;
    rec.usedAt = new Date().toISOString();

    user.passwordHash = await hashPassword(newPassword);
    user.tokenVersion = (Number(user.tokenVersion) || 1) + 1;
    user.updatedAt = new Date().toISOString();
    writeDb(db);

    return {
      ok: true,
      status: 200,
      message: 'Password Changed Successfully!'
    };
  }

  function getPublicCapabilities() {
    const hasSmtp = Boolean((process.env.SMTP_HOST || process.env.SMTP_SERVICE) && process.env.SMTP_USER && process.env.SMTP_PASS);
    const hasGoogle = Boolean((options.googleClientId || process.env.GOOGLE_CLIENT_ID || '').trim());
    return {
      provider: 'hasatz-backend',
      googleClientId: (options.googleClientId || process.env.GOOGLE_CLIENT_ID || '').trim(),
      googleEnabled: hasGoogle,
      smtpConfigured: hasSmtp,
      etherealDevFallback: !hasSmtp && process.env.NODE_ENV !== 'production' && process.env.ALLOW_ETHEREAL_DEV !== 'false'
    };
  }

  return {
    register,
    login,
    loginWithGoogle,
    verifySessionToken,
    requestPasswordReset,
    verifyResetToken,
    resetPasswordWithToken,
    getPublicCapabilities,
    validatePasswordStrength,
    hashPassword,
    verifyPassword,
    RESET_CONFIRMATION_MESSAGE
  };
}

module.exports = {
  loadDotEnv,
  createAuthService,
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  normalizeEmail,
  isValidEmail,
  RESET_CONFIRMATION_MESSAGE
};
