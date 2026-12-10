/**
 * HASATZ EXPENSE - Reference UPI PSP Verification & Webhook Reconciliation Server
 *
 * Purpose:
 *   Provides a trusted server-side payment status verification endpoint for
 *   Hasatz Scan & Pay so client UPI app intent callbacks are never trusted blindly
 *   when real PSP / merchant-gateway verification is required.
 *
 * Required Environment Variables (for production PSP integration):
 *   PORT=5501
 *   PSP_PROVIDER=razorpay | cashfree | custom
 *   PSP_KEY_ID=<your-psp-api-key-id>
 *   PSP_KEY_SECRET=<your-psp-api-secret>
 *   PSP_WEBHOOK_SECRET=<your-psp-webhook-hmac-secret>
 *
 * Usage:
 *   node server/upi-verify-server.js
 */

'use strict';

const http = require('http');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 5501;
const PSP_PROVIDER = (process.env.PSP_PROVIDER || 'custom').toLowerCase();
const PSP_WEBHOOK_SECRET = process.env.PSP_WEBHOOK_SECRET || '';

// In-memory store for demo/development reconciliation (replace with PostgreSQL / Redis in production)
const verifiedOrders = new Map();

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 64) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve({ raw, json: raw ? JSON.parse(raw) : {} });
      } catch (err) {
        reject(err);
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
    'Access-Control-Allow-Headers': 'Content-Type, X-Razorpay-Signature, X-Webhook-Signature'
  });
  res.end(JSON.stringify(payload));
}

function verifyWebhookSignature(rawBody, signatureHeader) {
  if (!PSP_WEBHOOK_SECRET) {
    return false;
  }
  if (!signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', PSP_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
  } catch (_err) {
    return false;
  }
}

async function queryUpstreamPspStatus({ appOrderId, txnRefId }) {
  if (appOrderId && verifiedOrders.has(appOrderId)) {
    return verifiedOrders.get(appOrderId);
  }
  if (txnRefId && verifiedOrders.has(txnRefId)) {
    return verifiedOrders.get(txnRefId);
  }

  const keyId = process.env.PSP_KEY_ID || '';
  const keySecret = process.env.PSP_KEY_SECRET || '';
  if (!keyId || !keySecret || !appOrderId || typeof fetch !== 'function') {
    return null;
  }

  try {
    if (PSP_PROVIDER === 'razorpay') {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const r = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(appOrderId)}/payments`, {
        headers: { Authorization: `Basic ${auth}` }
      });
      if (r.ok) {
        const data = await r.json();
        const items = Array.isArray(data.items) ? data.items : [];
        const captured = items.find((p) => p.status === 'captured');
        if (captured) {
          const rec = {
            verified: true,
            status: 'SUCCESS',
            appOrderId,
            txnRefId: (captured.acquirer_data && captured.acquirer_data.rrn) || captured.id,
            amount: (Number(captured.amount) || 0) / 100,
            provider: 'razorpay',
            verifiedAt: new Date().toISOString()
          };
          verifiedOrders.set(appOrderId, rec);
          return rec;
        }
      }
    } else if (PSP_PROVIDER === 'cashfree') {
      const r = await fetch(`https://api.cashfree.com/pg/orders/${encodeURIComponent(appOrderId)}/payments`, {
        headers: {
          'x-client-id': keyId,
          'x-client-secret': keySecret,
          'x-api-version': '2023-08-01'
        }
      });
      if (r.ok) {
        const items = await r.json();
        const successPay = Array.isArray(items) && items.find((p) => p.payment_status === 'SUCCESS');
        if (successPay) {
          const rec = {
            verified: true,
            status: 'SUCCESS',
            appOrderId,
            txnRefId: successPay.bank_reference || successPay.cf_payment_id || '',
            amount: Number(successPay.payment_amount) || 0,
            provider: 'cashfree',
            verifiedAt: new Date().toISOString()
          };
          verifiedOrders.set(appOrderId, rec);
          return rec;
        }
      }
    }
  } catch (_err) {
    return null;
  }

  return null;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'hasatz-upi-verifier',
      provider: PSP_PROVIDER,
      credentialsConfigured: Boolean(process.env.PSP_KEY_ID && process.env.PSP_KEY_SECRET && PSP_WEBHOOK_SECRET)
    });
    return;
  }

  // Webhook receiver called by Razorpay / Cashfree / Bank PSP upon settlement
  if (req.method === 'POST' && req.url === '/api/upi/webhook') {
    try {
      const { raw, json } = await readJsonBody(req);
      const sig = req.headers['x-razorpay-signature'] || req.headers['x-webhook-signature'] || '';
      if (!verifyWebhookSignature(raw, sig)) {
        sendJson(res, 401, { ok: false, error: 'Invalid or unconfigured webhook HMAC signature' });
        return;
      }

      const orderId = String(json.appOrderId || json.order_id || '').trim();
      const utr = String(json.txnRefId || json.utr || json.acquirer_data?.rrn || '').trim();
      const status = String(json.status || 'PENDING').toUpperCase();

      if (!orderId) {
        sendJson(res, 400, { ok: false, error: 'Missing order ID in webhook payload' });
        return;
      }

      const record = {
        verified: status === 'SUCCESS' || status === 'CAPTURED',
        status: status === 'CAPTURED' ? 'SUCCESS' : status,
        appOrderId: orderId,
        txnRefId: utr,
        amount: Number(json.amount) || 0,
        provider: PSP_PROVIDER,
        verifiedAt: new Date().toISOString()
      };
      verifiedOrders.set(orderId, record);
      if (utr) verifiedOrders.set(utr, record);

      sendJson(res, 200, { ok: true, recorded: record });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  // Client verification check called by Hasatz on return from UPI app
  if (req.method === 'POST' && req.url === '/api/upi/verify-status') {
    try {
      const { json } = await readJsonBody(req);
      const appOrderId = String(json.appOrderId || '').trim();
      const txnRefId = String(json.txnRefId || '').trim();

      if (!appOrderId) {
        sendJson(res, 400, { verified: false, status: 'UNKNOWN', error: 'appOrderId is required' });
        return;
      }

      const upstream = await queryUpstreamPspStatus({ appOrderId, txnRefId });
      if (upstream) {
        sendJson(res, 200, upstream);
        return;
      }

      // Honest response when no PSP confirmation exists yet: never fabricate verification
      sendJson(res, 200, {
        verified: false,
        status: 'UNKNOWN',
        appOrderId,
        provider: PSP_PROVIDER,
        message: 'No PSP settlement confirmation found for this order yet.'
      });
    } catch (err) {
      sendJson(res, 400, { verified: false, status: 'UNKNOWN', error: err.message });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not Found' });
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Hasatz UPI Verification Server listening on http://127.0.0.1:${PORT} (provider=${PSP_PROVIDER})`);
  });
}

module.exports = { server, verifyWebhookSignature };
