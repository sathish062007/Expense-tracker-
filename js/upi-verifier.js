/* ==========================================================================
   HASATZ EXPENSE - Payment Verification & Reconciliation Engine
   ========================================================================== */

(function (global) {
  'use strict';

  const CONFIG_KEY = 'hasatz_expense_v2_verifier_cfg';
  const C = global.HasatzConstants || (typeof require === 'function' ? require('./constants') : {});
  const STATUS = (C.UPI_CONSTANTS && C.UPI_CONSTANTS.PAYMENT_STATUS) || {
    VERIFIED: 'VERIFIED',
    INTENT_CONFIRMED: 'INTENT_CONFIRMED',
    USER_REPORTED_PAID: 'USER_REPORTED_PAID',
    PENDING: 'PENDING',
    FAILED: 'FAILED',
    CANCELLED: 'CANCELLED',
    UNKNOWN: 'UNKNOWN'
  };

  function getDefaultConfig() {
    const preset = (global.HASATZ_PAYMENT_CONFIG && global.HASATZ_PAYMENT_CONFIG.verifyEndpointUrl) || '';
    return {
      verifyEndpointUrl: preset,
      providerLabel: 'PSP / Gateway Verification API',
      timeoutMs: 8000
    };
  }

  function loadVerifierConfig() {
    const defaults = getDefaultConfig();
    if (typeof localStorage === 'undefined') return defaults;
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        ...defaults,
        ...(parsed || {})
      };
    } catch (_err) {
      return defaults;
    }
  }

  function isValidEndpointUrl(url) {
    const trimmed = String(url || '').trim();
    if (!trimmed) return false;
    try {
      const u = new URL(trimmed);
      if (u.protocol === 'https:') return true;
      if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
      return false;
    } catch (_err) {
      return false;
    }
  }

  function saveVerifierConfig(cfg) {
    const cleanUrl = String((cfg && cfg.verifyEndpointUrl) || '').trim();
    if (cleanUrl && !isValidEndpointUrl(cleanUrl)) {
      return { ok: false, error: 'Verification URL must use https:// (or http://localhost for local testing).' };
    }
    const nextCfg = {
      verifyEndpointUrl: cleanUrl,
      providerLabel: String((cfg && cfg.providerLabel) || 'PSP / Gateway Verification API').trim(),
      timeoutMs: Number(cfg && cfg.timeoutMs) > 1000 ? Number(cfg.timeoutMs) : 8000
    };
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(nextCfg));
    }
    return { ok: true, config: nextCfg };
  }

  async function callBackendVerifier({ endpointUrl, timeoutMs, intent, intentResult, fetchImpl }) {
    const doFetch = fetchImpl || global.fetch;
    if (typeof doFetch !== 'function') {
      return { reached: false, error: 'Fetch API unavailable.' };
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs || 8000) : null;

    try {
      const res = await doFetch(endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appOrderId: intent.orderRef,
          merchantUpiId: intent.merchantUpiId,
          merchantName: intent.merchantName,
          amount: Number(intent.amount),
          currency: 'INR',
          txnRefId: (intentResult && intentResult.txnRefId) || '',
          upiTxnId: (intentResult && intentResult.upiTxnId) || '',
          approvalRefNo: (intentResult && intentResult.approvalRefNo) || '',
          rawIntentStatus: (intentResult && intentResult.status) || 'UNKNOWN'
        }),
        signal: controller ? controller.signal : undefined
      });

      if (!res.ok) {
        return { reached: false, error: `Verification server responded with HTTP ${res.status}` };
      }

      const body = await res.json();
      return { reached: true, body };
    } catch (err) {
      return { reached: false, error: err && err.message ? err.message : 'Unable to reach verification server.' };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function verifyPaymentOutcome({ intent, intentResult, configOverride, fetchImpl }) {
    const cfg = configOverride || loadVerifierConfig();
    const hasBackend = isValidEndpointUrl(cfg.verifyEndpointUrl);

    if (hasBackend) {
      const serverRes = await callBackendVerifier({
        endpointUrl: cfg.verifyEndpointUrl,
        timeoutMs: cfg.timeoutMs,
        intent,
        intentResult,
        fetchImpl
      });

      if (serverRes.reached && serverRes.body) {
        const b = serverRes.body;
        const serverStatus = String(b.status || '').toUpperCase();
        if (b.verified === true && serverStatus === 'SUCCESS') {
          return {
            outcome: 'VERIFIED_SUCCESS',
            paymentStatus: STATUS.VERIFIED,
            verificationSource: 'psp_gateway',
            verified: true,
            autoSave: true,
            txnRefId: b.txnRefId || (intentResult && intentResult.txnRefId) || '',
            upiTxnId: b.upiTxnId || (intentResult && intentResult.upiTxnId) || '',
            approvalRefNo: b.approvalRefNo || (intentResult && intentResult.approvalRefNo) || '',
            provider: b.provider || cfg.providerLabel,
            message: 'Payment verified via payment provider.'
          };
        }

        if (serverStatus === 'PENDING') {
          return {
            outcome: 'PENDING',
            paymentStatus: STATUS.PENDING,
            verificationSource: 'psp_gateway',
            verified: false,
            autoSave: false,
            txnRefId: b.txnRefId || (intentResult && intentResult.txnRefId) || '',
            message: b.message || 'Payment is still pending bank confirmation.'
          };
        }

        if (serverStatus === 'FAILED' || serverStatus === 'CANCELLED') {
          return {
            outcome: serverStatus,
            paymentStatus: serverStatus === 'CANCELLED' ? STATUS.CANCELLED : STATUS.FAILED,
            verificationSource: 'psp_gateway',
            verified: false,
            autoSave: false,
            txnRefId: b.txnRefId || '',
            message: b.message || (serverStatus === 'CANCELLED' ? 'Payment was cancelled.' : 'Payment failed at bank/PSP.')
          };
        }
      }
      // If backend unreachable, do NOT mark as verified — evaluate intent fallback honestly
    }

    const r = intentResult || {};
    if (r.status === 'FAILED') {
      return {
        outcome: 'FAILED',
        paymentStatus: STATUS.FAILED,
        verificationSource: 'upi_intent_callback',
        verified: false,
        autoSave: false,
        txnRefId: r.txnRefId || '',
        upiTxnId: r.upiTxnId || '',
        approvalRefNo: r.approvalRefNo || '',
        message: 'The UPI app reported that this payment failed.'
      };
    }

    if (r.status === 'CANCELLED') {
      return {
        outcome: 'CANCELLED',
        paymentStatus: STATUS.CANCELLED,
        verificationSource: 'upi_intent_callback',
        verified: false,
        autoSave: false,
        txnRefId: r.txnRefId || '',
        message: 'Payment was cancelled before completion.'
      };
    }

    if (r.status === 'PENDING') {
      return {
        outcome: 'PENDING',
        paymentStatus: STATUS.PENDING,
        verificationSource: 'upi_intent_callback',
        verified: false,
        autoSave: false,
        txnRefId: r.txnRefId || '',
        upiTxnId: r.upiTxnId || '',
        approvalRefNo: r.approvalRefNo || '',
        message: 'Payment submitted and awaiting bank confirmation.'
      };
    }

    // Native Android ActivityResult explicitly returned SUCCESS + a real txn reference
    if (r.status === 'SUCCESS' && r.hasActivityResult && r.txnRefId) {
      return {
        outcome: 'INTENT_SUCCESS',
        paymentStatus: STATUS.INTENT_CONFIRMED,
        verificationSource: 'upi_intent_callback',
        verified: false,
        intentConfirmed: true,
        autoSave: true,
        txnRefId: r.txnRefId,
        upiTxnId: r.upiTxnId || '',
        approvalRefNo: r.approvalRefNo || '',
        message: hasBackend
          ? 'UPI app reported success (verification server unreachable — saved as UPI App Confirmed).'
          : 'UPI app confirmed payment with transaction reference.'
      };
    }

    // Return without trusted PSP verification or structured Android ActivityResult -> UNKNOWN
    return {
      outcome: 'UNKNOWN',
      paymentStatus: STATUS.UNKNOWN,
      verificationSource: 'none',
      verified: false,
      autoSave: false,
      verificationUnavailable: true,
      txnRefId: r.txnRefId || '',
      message: 'Payment status unknown — confirm transaction'
    };
  }

  const exported = {
    loadVerifierConfig,
    saveVerifierConfig,
    isValidEndpointUrl,
    verifyPaymentOutcome
  };

  global.HasatzUpiVerifier = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
