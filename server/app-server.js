/**
 * HASATZ EXPENSE - Unified Web, Auth & UPI Verification Server
 *
 * Serves:
 *   - Static frontend app (HTML/CSS/JS/PWA assets) on PORT (default 5500)
 *   - Secure Authentication & Email Password Recovery (/api/auth/*)
 *   - UPI PSP Settlement Verification & Webhook Reconciliation (/api/upi/*)
 */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { loadDotEnv, createAuthService } = require('./auth-service');
loadDotEnv();

const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 5500;
const HOST = process.env.HOST || '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function createRateLimiter(maxRequests, windowMs) {
  const buckets = new Map();
  return function checkLimit(key) {
    const now = Date.now();
    const record = buckets.get(key);
    if (!record || now - record.start > windowMs) {
      buckets.set(key, { count: 1, start: now });
      return true;
    }
    record.count += 1;
    return record.count <= maxRequests;
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 64) {
        reject(new Error('Request payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve({ raw, json: raw ? JSON.parse(raw) : {} });
      } catch (_err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Razorpay-Signature, X-Webhook-Signature',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function serveStaticFile(reqPath, res) {
  const cleanUrlPath = reqPath.split('?')[0];
  let relPath = cleanUrlPath === '/' ? 'index.html' : cleanUrlPath.replace(/^\/+/, '');
  try {
    relPath = decodeURIComponent(relPath);
  } catch (_err) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  // Prevent directory traversal outside workspace root and restrict server/data access
  const resolved = path.resolve(ROOT_DIR, relPath);
  if (!resolved.startsWith(ROOT_DIR) || relPath.startsWith('server/') || relPath.startsWith('.env')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let filePath = resolved;
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    res.end(content);
  });
}

function createAppServer(options = {}) {
  const authService = options.authService || createAuthService(options);
  const authLimiter = createRateLimiter(30, 60 * 1000);
  const resetLimiter = createRateLimiter(8, 60 * 1000);

  // Shared in-memory UPI order state (optional webhook/PSP reconciliation)
  const verifiedOrders = new Map();

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;
    const clientIp = req.socket.remoteAddress || 'unknown';

    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    // ------------------------------------------------------------------
    // Health & Capabilities
    // ------------------------------------------------------------------
    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'hasatz-app-server',
        auth: authService.getPublicCapabilities()
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/auth/config') {
      sendJson(res, 200, { ok: true, ...authService.getPublicCapabilities() });
      return;
    }

    // ------------------------------------------------------------------
    // Authentication Routes
    // ------------------------------------------------------------------
    if (pathname.startsWith('/api/auth/')) {
      if (!authLimiter(clientIp)) {
        sendJson(res, 429, { ok: false, error: 'Too many requests. Please wait a minute and try again.' });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        const authHeader = String(req.headers.authorization || '');
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const verified = authService.verifySessionToken(token);
        if (!verified.ok) {
          sendJson(res, 401, { ok: false, error: verified.error });
          return;
        }
        sendJson(res, 200, { ok: true, user: verified.user });
        return;
      }

      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
        return;
      }

      try {
        const { json } = await readJsonBody(req);

        if (pathname === '/api/auth/register') {
          const out = await authService.register({
            name: json.name,
            email: json.email,
            password: json.password,
            rememberMe: json.rememberMe !== false
          });
          sendJson(res, out.status || (out.ok ? 201 : 400), out);
          return;
        }

        if (pathname === '/api/auth/login') {
          const out = await authService.login({
            email: json.email,
            password: json.password,
            rememberMe: json.rememberMe !== false
          });
          sendJson(res, out.status || (out.ok ? 200 : 401), out);
          return;
        }

        if (pathname === '/api/auth/google') {
          const out = await authService.loginWithGoogle({
            idToken: json.idToken,
            rememberMe: json.rememberMe !== false
          });
          sendJson(res, out.status || (out.ok ? 200 : 401), out);
          return;
        }

        if (pathname === '/api/auth/logout') {
          sendJson(res, 200, { ok: true });
          return;
        }

        if (pathname === '/api/auth/forgot-password') {
          if (!resetLimiter(clientIp)) {
            sendJson(res, 429, {
              ok: false,
              error: 'Too many password reset requests. Please try again in a minute.'
            });
            return;
          }
          const trustedOrigin =
            (process.env.APP_ORIGIN || '').trim() ||
            `http://${req.headers.host || `localhost:${PORT}`}`;
          const out = await authService.requestPasswordReset({
            email: json.email,
            appOrigin: trustedOrigin
          });
          // Strip internal mail diagnostics so HTTP responses never leak account state
          sendJson(res, out.status || 200, {
            ok: out.ok,
            message: out.message,
            error: out.error
          });
          return;
        }

        if (pathname === '/api/auth/verify-reset-token') {
          const out = authService.verifyResetToken(json.token);
          sendJson(res, out.status || (out.ok ? 200 : 400), out);
          return;
        }

        if (pathname === '/api/auth/reset-password') {
          const out = await authService.resetPasswordWithToken({
            token: json.token,
            newPassword: json.newPassword,
            confirmPassword: json.confirmPassword
          });
          sendJson(res, out.status || (out.ok ? 200 : 400), out);
          return;
        }

        sendJson(res, 404, { ok: false, error: 'Auth endpoint not found' });
        return;
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }
    }

    // ------------------------------------------------------------------
    // UPI PSP Verification Routes
    // ------------------------------------------------------------------
    if (req.method === 'POST' && pathname === '/api/upi/webhook') {
      try {
        const { raw, json } = await readJsonBody(req);
        const secret = process.env.PSP_WEBHOOK_SECRET || '';
        const sig = String(req.headers['x-razorpay-signature'] || req.headers['x-webhook-signature'] || '');
        if (!secret || !sig) {
          sendJson(res, 401, { ok: false, error: 'Invalid or unconfigured webhook HMAC signature' });
          return;
        }
        const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
        const valid =
          expected.length === sig.length &&
          crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
        if (!valid) {
          sendJson(res, 401, { ok: false, error: 'Invalid webhook HMAC signature' });
          return;
        }

        const orderId = String(json.appOrderId || json.order_id || '').trim();
        if (!orderId) {
          sendJson(res, 400, { ok: false, error: 'Missing order ID' });
          return;
        }
        const status = String(json.status || 'PENDING').toUpperCase();
        const record = {
          verified: status === 'SUCCESS' || status === 'CAPTURED',
          status: status === 'CAPTURED' ? 'SUCCESS' : status,
          appOrderId: orderId,
          txnRefId: String(json.txnRefId || json.utr || '').trim(),
          amount: Number(json.amount) || 0,
          provider: process.env.PSP_PROVIDER || 'custom',
          verifiedAt: new Date().toISOString()
        };
        verifiedOrders.set(orderId, record);
        sendJson(res, 200, { ok: true, recorded: record });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/upi/verify-status') {
      try {
        const { json } = await readJsonBody(req);
        const appOrderId = String(json.appOrderId || '').trim();
        if (!appOrderId) {
          sendJson(res, 400, { verified: false, status: 'UNKNOWN', error: 'appOrderId is required' });
          return;
        }
        const hit = verifiedOrders.get(appOrderId);
        if (hit) {
          sendJson(res, 200, hit);
          return;
        }
        sendJson(res, 200, {
          verified: false,
          status: 'UNKNOWN',
          appOrderId,
          provider: process.env.PSP_PROVIDER || 'custom',
          message: 'No PSP settlement confirmation found for this order yet.'
        });
      } catch (err) {
        sendJson(res, 400, { verified: false, status: 'UNKNOWN', error: err.message });
      }
      return;
    }

    // ------------------------------------------------------------------
    // Static Frontend Assets
    // ------------------------------------------------------------------
    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStaticFile(pathname, res);
      return;
    }

    sendJson(res, 404, { error: 'Not Found' });
  });

  return server;
}

if (require.main === module) {
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`HASATZ EXPENSE unified app + auth server running at http://localhost:${PORT}`);
  });
}

module.exports = { createAppServer };
