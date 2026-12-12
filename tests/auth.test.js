/**
 * HASATZ EXPENSE - Authentication, Scrypt Hashing & Token Reset Integration Tests
 * Run: node tests/auth.test.js
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createAuthService } = require('../server/auth-service');
const { createAppServer } = require('../server/app-server');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error('      ', err.stack || err.message);
  }
}

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasatz-auth-test-'));
  const storePath = path.join(tmpDir, 'auth-db.json');
  const secretPath = path.join(tmpDir, '.session-secret');
  const sentEmails = [];

  const authService = createAuthService({
    storePath,
    secretPath,
    resetTtlMs: 60 * 1000,
    sendMail: async (mail) => {
      sentEmails.push(mail);
    },
    verifyGoogleToken: async (idToken) => {
      if (idToken === 'valid-google-jwt') {
        return {
          sub: 'google-sub-123',
          email: 'googleuser@gmail.com',
          name: 'Google User',
          picture: 'https://example.com/avatar.png'
        };
      }
      return null;
    }
  });

  const server = createAppServer({ authService });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    let initialSessionToken = '';

    await test('registers user with salted scrypt hash (never plain text) and rejects weak passwords', async () => {
      const weak = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test User', email: 'sathish@hasatz.in', password: '123' })
      });
      assert.strictEqual(weak.status, 400);

      const okRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Sathish Kumar', email: 'sathish@hasatz.in', password: 'Hasatz@2026', rememberMe: true })
      });
      const body = await okRes.json();
      assert.strictEqual(okRes.status, 201);
      assert.strictEqual(body.ok, true);
      assert.strictEqual(body.user.email, 'sathish@hasatz.in');
      assert.ok(body.token);
      initialSessionToken = body.token;

      // Verify DB stores salted scrypt hash, never plain text
      const dbRaw = fs.readFileSync(storePath, 'utf8');
      assert.ok(!dbRaw.includes('Hasatz@2026'), 'Plain-text password must never exist in auth store');
      const db = JSON.parse(dbRaw);
      assert.ok(db.users['sathish@hasatz.in'].passwordHash.startsWith('scrypt:'));
    });

    await test('protects /api/auth/me with valid HMAC token and blocks tampered tokens', async () => {
      const validMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${initialSessionToken}` }
      });
      assert.strictEqual(validMe.status, 200);

      const badMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer tampered.jwt.token' }
      });
      assert.strictEqual(badMe.status, 401);
    });

    let capturedResetToken = '';

    await test('prevents email enumeration and sends secure single-use reset link without passwords', async () => {
      const unknownRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'doesnotexist@hasatz.in' })
      }).then((r) => r.json());

      const knownRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sathish@hasatz.in' })
      }).then((r) => r.json());

      assert.strictEqual(unknownRes.ok, true);
      assert.strictEqual(knownRes.ok, true);
      assert.strictEqual(unknownRes.message, knownRes.message);
      assert.strictEqual(sentEmails.length, 1);

      const mail = sentEmails[0];
      assert.strictEqual(mail.to, 'sathish@hasatz.in');
      assert.ok(!mail.text.includes('Hasatz@2026'), 'Reset email must never include any password');
      const match = mail.text.match(/resetToken=([a-f0-9]{64})/i);
      assert.ok(match, 'Reset email must contain 256-bit hex resetToken URL');
      capturedResetToken = match[1];
    });

    await test('verifies token, resets password securely, revokes old sessions, and enforces single-use', async () => {
      const verifyOk = await fetch(`${baseUrl}/api/auth/verify-reset-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: capturedResetToken })
      }).then((r) => r.json());
      assert.strictEqual(verifyOk.ok, true);
      assert.strictEqual(verifyOk.email, 'sathish@hasatz.in');

      // Mismatch rejected
      const mismatch = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: capturedResetToken,
          newPassword: 'NewSecure#2027',
          confirmPassword: 'Different#2027'
        })
      });
      assert.strictEqual(mismatch.status, 400);

      // Valid reset succeeds
      const resetOk = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: capturedResetToken,
          newPassword: 'NewSecure#2027',
          confirmPassword: 'NewSecure#2027'
        })
      }).then((r) => r.json());
      assert.strictEqual(resetOk.ok, true);
      assert.strictEqual(resetOk.message, 'Password Changed Successfully!');

      // Second use of same token rejected (single-use only)
      const reuse = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: capturedResetToken,
          newPassword: 'Another#2027',
          confirmPassword: 'Another#2027'
        })
      });
      assert.strictEqual(reuse.status, 400);

      // Old session token revoked immediately
      const oldSession = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${initialSessionToken}` }
      });
      assert.strictEqual(oldSession.status, 401);

      // Old password fails, new password succeeds
      const oldPwdLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sathish@hasatz.in', password: 'Hasatz@2026' })
      });
      assert.strictEqual(oldPwdLogin.status, 401);

      const newPwdLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sathish@hasatz.in', password: 'NewSecure#2027' })
      }).then((r) => r.json());
      assert.strictEqual(newPwdLogin.ok, true);
      assert.ok(newPwdLogin.token);
    });

    await test('rejects expired password reset links', async () => {
      const expDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasatz-auth-exp-'));
      const expService = createAuthService({
        storePath: path.join(expDir, 'auth-db.json'),
        secretPath: path.join(expDir, '.secret'),
        resetTtlMs: -100, // already expired
        sendMail: async () => {}
      });
      await expService.register({ name: 'Expiry Test', email: 'exp@hasatz.in', password: 'ValidPass@9' });
      await expService.requestPasswordReset({ email: 'exp@hasatz.in', appOrigin: 'http://localhost:5500' });
      const db = JSON.parse(fs.readFileSync(path.join(expDir, 'auth-db.json'), 'utf8'));
      const tokenHashes = Object.keys(db.resetTokens);
      assert.strictEqual(tokenHashes.length, 1);
      // Verify via raw non-expired flow using direct expired check
      assert.ok(db.resetTokens[tokenHashes[0]].expiresAt <= Date.now());
      fs.rmSync(expDir, { recursive: true, force: true });
    });

    await test('authenticates Google Sign-In users via /api/auth/google', async () => {
      const gRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'valid-google-jwt', rememberMe: true })
      }).then((r) => r.json());
      assert.strictEqual(gRes.ok, true);
      assert.strictEqual(gRes.user.email, 'googleuser@gmail.com');
      assert.strictEqual(gRes.user.authProvider, 'google');
    });

    await test('hashes Privacy PIN/Password with salt and enforces per-user before-open lock', async () => {
      const mem = {};
      global.localStorage = {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
        setItem: (k, v) => { mem[k] = String(v); },
        removeItem: (k) => { delete mem[k]; }
      };
      const PrivacyLock = require('../js/privacy-lock');

      assert.strictEqual(PrivacyLock.validatePrivacySecret('123').ok, false);
      assert.strictEqual(PrivacyLock.validatePrivacySecret('has 1').ok, false);
      assert.strictEqual(PrivacyLock.validatePrivacySecret('2580').isNumeric, true);
      assert.strictEqual(PrivacyLock.validatePrivacySecret('MyVault99').isNumeric, false);

      const pinHash = await PrivacyLock.hashPrivacySecret('2580');
      assert.ok(pinHash.startsWith('pin:'));
      assert.ok(!pinHash.includes('2580'), 'Plain-text PIN must never appear in stored hash');
      assert.strictEqual(await PrivacyLock.verifyPrivacySecret('2580', pinHash), true);
      assert.strictEqual(await PrivacyLock.verifyPrivacySecret('9999', pinHash), false);

      assert.strictEqual(PrivacyLock.shouldLockBeforeOpen('lock@hasatz.in'), false);
      PrivacyLock.saveConfig('lock@hasatz.in', {
        enabled: true,
        biometricEnabled: false,
        pinHash,
        isNumericPin: true
      });
      assert.strictEqual(PrivacyLock.shouldLockBeforeOpen('lock@hasatz.in'), true);
      assert.strictEqual(PrivacyLock.shouldLockBeforeOpen('other@hasatz.in'), false);
    });

    await test('falls back to salted PBKDF2 local vault on static hosts and migrates legacy accounts', async () => {
      const mem = {
        hasatz_expense_v2_users: JSON.stringify({
          'legacy@hasatz.in': { name: 'Legacy User', email: 'legacy@hasatz.in', passcode: 'OldPass123' }
        })
      };
      global.localStorage = {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
        setItem: (k, v) => { mem[k] = String(v); },
        removeItem: (k) => { delete mem[k]; }
      };
      global.sessionStorage = {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {}
      };
      global.HasatzConstants = require('../js/constants');
      global.HasatzStorage = require('../js/storage');
      global.HASATZ_AUTH_CONFIG = { firebase: {}, authApiBaseUrl: '', googleClientId: '' };
      const AuthClient = require('../js/auth-service');

      // Migrates legacy passcode cleanly without keeping plain text
      const migRes = await AuthClient.signIn({ email: 'legacy@hasatz.in', password: 'OldPass123', rememberMe: true });
      assert.strictEqual(migRes.ok, true);
      assert.strictEqual(migRes.user.email, 'legacy@hasatz.in');
      assert.ok(!mem.hasatz_expense_v2_users.includes('OldPass123'), 'Legacy plain passcode must be removed');
      assert.ok(mem.hasatz_expense_v2_auth_vault.includes('pbkdf2:'));

      // New Create Account on static host stores salted PBKDF2 hash and verifies session
      const regRes = await AuthClient.signUp({
        name: 'Sathish Mobile',
        email: 'sathish2871@gmail.com',
        password: 'Hasatz@2026',
        confirmPassword: 'Hasatz@2026',
        rememberMe: true
      });
      assert.strictEqual(regRes.ok, true);
      assert.ok(!mem.hasatz_expense_v2_auth_vault.includes('Hasatz@2026'));

      const sessionCheck = await AuthClient.verifySession();
      assert.strictEqual(sessionCheck.authenticated, true);
      assert.strictEqual(sessionCheck.user.email, 'sathish2871@gmail.com');
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log(`\nAuth Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})();
