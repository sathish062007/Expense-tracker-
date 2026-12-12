/* ==========================================================================
   HASATZ EXPENSE - Smart UPI QR Parser, Validator, Auto-Categorizer & Bridge
   ========================================================================== */

(function (global) {
  'use strict';

  const C = global.HasatzConstants || (typeof require === 'function' ? require('./constants') : {});

  const VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;
  const MCC_REGEX = /^\d{4}$/;

  const MCC_CATEGORY_MAP = {
    // Food & Groceries
    '5411': 'Food',
    '5422': 'Food',
    '5441': 'Food',
    '5451': 'Food',
    '5462': 'Food',
    '5499': 'Food',
    '5811': 'Food',
    '5812': 'Food',
    '5813': 'Food',
    '5814': 'Food',
    // Travel & Fuel
    '4111': 'Travel',
    '4112': 'Travel',
    '4121': 'Travel',
    '4131': 'Travel',
    '4511': 'Travel',
    '4784': 'Travel',
    '4789': 'Travel',
    '5541': 'Travel',
    '5542': 'Travel',
    '7512': 'Travel',
    '7011': 'Travel',
    // Bills & Utilities
    '4812': 'Bills',
    '4814': 'Bills',
    '4816': 'Bills',
    '4899': 'Bills',
    '4900': 'Bills',
    '6300': 'Bills',
    '6513': 'Bills',
    // Shopping & Retail
    '5200': 'Shopping',
    '5300': 'Shopping',
    '5310': 'Shopping',
    '5311': 'Shopping',
    '5611': 'Shopping',
    '5621': 'Shopping',
    '5651': 'Shopping',
    '5661': 'Shopping',
    '5691': 'Shopping',
    '5712': 'Shopping',
    '5732': 'Shopping',
    '5912': 'Shopping',
    '5941': 'Shopping',
    '5944': 'Shopping',
    '5977': 'Shopping',
    '5999': 'Shopping',
    // Education & Books
    '5192': 'Education',
    '5942': 'Education',
    '5943': 'Education',
    '8211': 'Education',
    '8220': 'Education',
    '8244': 'Education',
    '8249': 'Education',
    '8299': 'Education',
    // Entertainment & Media
    '5815': 'Entertainment',
    '5816': 'Entertainment',
    '7832': 'Entertainment',
    '7922': 'Entertainment',
    '7929': 'Entertainment',
    '7933': 'Entertainment',
    '7941': 'Entertainment',
    '7991': 'Entertainment',
    '7996': 'Entertainment',
    '7999': 'Entertainment'
  };

  const KEYWORD_CATEGORY_RULES = [
    {
      category: 'Food',
      pattern: /(swiggy|zomato|chai|coffee|cafe|bakery|bakes|sweet|restaurant|hotel|dhaba|biryani|kitchen|food|dining|pizza|burger|dairy|milk|grocery|grocer|supermarket|kirana|fruits|bigbasket|blinkit|zepto|instamart|dunzo)|\b(tea|eat|veg|meals|tiffin)\b/i
    },
    {
      category: 'Travel',
      pattern: /(uber|rapido|namma|metro|bmtc|dmrc|irctc|indigo|airindia|vistara|spicejet|redbus|petrol|diesel|fuel|hpcl|bpcl|iocl|indian\s*oil|bharat\s*petroleum|fastag|parking)|\b(ola|rail|train|flight|bus|cab|taxi|auto|shell|toll)\b/i
    },
    {
      category: 'Bills',
      pattern: /(airtel|vodafone|bsnl|act\s*fibernet|broadband|wifi|internet|electric|electricity|bescom|tneb|mseb|tata\s*power|adani\s*elec|indane|bharatgas|hp\s*gas|recharge|postpaid|utility|billdesk|bbps|insurance)|\b(jio|vi|water|gas|dth|lic|rent)\b/i
    },
    {
      category: 'Shopping',
      pattern: /(amazon|flipkart|myntra|ajio|meesho|nykaa|dmart|reliance|trends|lifestyle|pantaloons|zudio|decathlon|croma|vijay\s*sales|supermart|fashion|garments|electronics|pharma|pharmacy|medplus|apollo|chemist)|\b(mart|store|shop|medical)\b/i
    },
    {
      category: 'Entertainment',
      pattern: /(bookmyshow|netflix|hotstar|disney|prime\s*video|spotify|youtube|sony\s*liv|zee5|gaming|playstation|amusement|cinema|theatre)|\b(pvr|inox|movie|ott|game|steam|concert)\b/i
    },
    {
      category: 'Education',
      pattern: /(udemy|coursera|unacademy|byju|physics\s*wallah|upgrad|college|school|university|tuition|academy|institute|stationery|xerox)|\b(exam|fees|books|book\s*store|print)\b/i
    }
  ];

  function sanitizeDisplayText(str, maxLen) {
    const cleaned = String(str || '')
      .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (maxLen && cleaned.length > maxLen) {
      return cleaned.slice(0, maxLen).trim();
    }
    return cleaned;
  }

  function deriveMerchantNameFromVpa(vpa) {
    const local = String(vpa || '').split('@')[0] || 'UPI Merchant';
    const words = local
      .replace(/[._-]+/g, ' ')
      .replace(/\d+$/g, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return 'UPI Merchant';
    return words
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ')
      .slice(0, 60);
  }

  function isValidUpiId(vpa) {
    const cleaned = String(vpa || '').trim();
    if (!VPA_REGEX.test(cleaned)) return false;
    if (cleaned.includes('..') || cleaned.startsWith('.') || cleaned.endsWith('.')) return false;
    return true;
  }

  function categorizeMerchant({ merchantName, merchantUpiId, note, mcc }) {
    const cleanMcc = String(mcc || '').trim();
    if (MCC_REGEX.test(cleanMcc) && MCC_CATEGORY_MAP[cleanMcc]) {
      return MCC_CATEGORY_MAP[cleanMcc];
    }

    const combined = `${merchantName || ''} ${merchantUpiId || ''} ${note || ''}`
      .replace(/[._@-]+/g, ' ')
      .trim();

    for (const rule of KEYWORD_CATEGORY_RULES) {
      if (rule.pattern.test(combined)) {
        return rule.category;
      }
    }
    return 'Others';
  }

  function parseAndValidateUpiQr(rawInput) {
    if (typeof rawInput !== 'string') {
      return { ok: false, error: 'Invalid QR code data.' };
    }

    const trimmed = rawInput.trim();
    if (!trimmed || trimmed.length > 2048) {
      return { ok: false, error: 'QR code payload is empty or exceeds maximum length.' };
    }

    // Security: Reject non-UPI protocols (http/https phishing links, javascript:, intent:, etc.)
    if (!/^upi:\/\/pay\?/i.test(trimmed)) {
      return {
        ok: false,
        error: 'Not a supported UPI payment QR code (expected upi://pay?... format).'
      };
    }

    const queryPart = trimmed.slice(trimmed.indexOf('?') + 1);
    let params;
    try {
      params = new URLSearchParams(queryPart);
    } catch (_err) {
      return { ok: false, error: 'Malformed UPI QR parameters.' };
    }

    const rawVpa = (params.get('pa') || '').trim();
    if (!isValidUpiId(rawVpa)) {
      return { ok: false, error: 'Invalid or missing merchant UPI ID (pa) in QR code.' };
    }

    const currency = (params.get('cu') || 'INR').trim().toUpperCase();
    if (currency !== 'INR') {
      return { ok: false, error: `Unsupported currency "${currency}". Only INR (₹) UPI payments are supported.` };
    }

    const maxAmt = (C.UPI_CONSTANTS && C.UPI_CONSTANTS.MAX_AMOUNT_INR) || 100000;
    const rawAmountStr = (params.get('am') || '').trim();
    let qrAmount = null;
    if (rawAmountStr !== '') {
      const parsedAmt = Number(rawAmountStr);
      if (!Number.isFinite(parsedAmt) || parsedAmt < 0) {
        return { ok: false, error: 'Invalid embedded payment amount in UPI QR code.' };
      }
      if (parsedAmt > maxAmt) {
        return { ok: false, error: `QR amount ₹${parsedAmt} exceeds single UPI limit of ₹${maxAmt.toLocaleString('en-IN')}.` };
      }
      // Standard Indian merchant static QRs often embed am=0 or am=0.00 to let the payer enter the amount
      qrAmount = parsedAmt > 0 ? Math.round(parsedAmt * 100) / 100 : null;
    }

    const rawMinAmtStr = (params.get('mam') || '').trim();
    let minAmount = null;
    if (rawMinAmtStr !== '') {
      const parsedMin = Number(rawMinAmtStr);
      if (Number.isFinite(parsedMin) && parsedMin > 0) {
        minAmount = Math.round(parsedMin * 100) / 100;
      }
    }

    const merchantName = sanitizeDisplayText(params.get('pn'), 80) || deriveMerchantNameFromVpa(rawVpa);
    const note = sanitizeDisplayText(params.get('tn'), 80);
    const rawMcc = (params.get('mc') || '').trim();
    const mcc = MCC_REGEX.test(rawMcc) ? rawMcc : '';
    const qrTxnRef = sanitizeDisplayText(params.get('tr'), 35);
    const sign = (params.get('sign') || '').trim();
    const orgid = sanitizeDisplayText(params.get('orgid'), 20);
    const mode = sanitizeDisplayText(params.get('mode'), 12);
    const purpose = sanitizeDisplayText(params.get('purpose'), 12);

    const suggestedCategory = categorizeMerchant({
      merchantName,
      merchantUpiId: rawVpa,
      note,
      mcc
    });

    return {
      ok: true,
      data: {
        rawUri: trimmed,
        merchantUpiId: rawVpa,
        merchantName,
        note,
        mcc,
        currency: 'INR',
        qrAmount,
        minAmount,
        qrTxnRef,
        sign,
        orgid,
        mode,
        purpose,
        isSignedQr: Boolean(sign && orgid),
        suggestedCategory
      }
    };
  }

  function createManualUpiPayload({ merchantUpiId, merchantName, note, amount }) {
    const cleanVpa = String(merchantUpiId || '').trim();
    if (!isValidUpiId(cleanVpa)) {
      return { ok: false, error: 'Please enter a valid UPI ID (example: store@okaxis).' };
    }

    const cleanName = sanitizeDisplayText(merchantName, 80) || deriveMerchantNameFromVpa(cleanVpa);
    const cleanNote = sanitizeDisplayText(note, 80);

    let parsedAmt = null;
    if (amount !== undefined && amount !== null && String(amount).trim() !== '') {
      const num = Number(amount);
      const maxAmt = (C.UPI_CONSTANTS && C.UPI_CONSTANTS.MAX_AMOUNT_INR) || 100000;
      if (!Number.isFinite(num) || num <= 0) {
        return { ok: false, error: 'Please enter a valid payment amount greater than ₹0.' };
      }
      if (num > maxAmt) {
        return { ok: false, error: `Amount cannot exceed ₹${maxAmt.toLocaleString('en-IN')} per UPI transaction.` };
      }
      parsedAmt = Math.round(num * 100) / 100;
    }

    const suggestedCategory = categorizeMerchant({
      merchantName: cleanName,
      merchantUpiId: cleanVpa,
      note: cleanNote,
      mcc: ''
    });

    return {
      ok: true,
      data: {
        rawUri: '',
        merchantUpiId: cleanVpa,
        merchantName: cleanName,
        note: cleanNote,
        mcc: '',
        currency: 'INR',
        qrAmount: parsedAmt,
        minAmount: null,
        qrTxnRef: '',
        mode: 'manual',
        isSignedQr: false,
        suggestedCategory
      }
    };
  }

  function validatePaymentAmount(rawAmount, minAmount) {
    const num = Number(rawAmount);
    const minCfg = (C.UPI_CONSTANTS && C.UPI_CONSTANTS.MIN_AMOUNT_INR) || 1;
    const maxCfg = (C.UPI_CONSTANTS && C.UPI_CONSTANTS.MAX_AMOUNT_INR) || 100000;
    const requiredMin = minAmount && minAmount > minCfg ? minAmount : minCfg;

    if (!Number.isFinite(num) || num <= 0) {
      return { ok: false, error: 'Enter a valid ₹ amount greater than 0.' };
    }
    if (num < requiredMin) {
      return { ok: false, error: `Merchant QR requires a minimum payment of ₹${requiredMin}.` };
    }
    if (num > maxCfg) {
      return { ok: false, error: `UPI transactions cannot exceed ₹${maxCfg.toLocaleString('en-IN')}.` };
    }
    return { ok: true, amount: Math.round(num * 100) / 100 };
  }

  function generateOrderRef() {
    const ts = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
    return `HSZ${ts}${rand}`.slice(0, 35);
  }

  function encodeNpciQueryParams(pairs) {
    return pairs
      .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
      .map(([k, v]) => {
        // Keep @ unencoded inside pa so all Indian UPI apps (GPay/PhonePe/Paytm/BHIM) parse bank details & am reliably
        if (k === 'pa') {
          return `pa=${encodeURIComponent(String(v)).replace(/%40/g, '@')}`;
        }
        // Encode spaces as %20 (never '+') per NPCI UPI Linking Spec
        return `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`;
      })
      .join('&');
  }

  function buildPaymentUri({
    merchantUpiId,
    merchantName,
    amount,
    orderRef,
    includeOrderRef = true,
    note,
    mcc,
    sign,
    orgid,
    mode,
    purpose,
    schemePrefix
  }) {
    if (!isValidUpiId(merchantUpiId)) {
      return { ok: false, error: 'Invalid merchant UPI ID.' };
    }
    const amtCheck = validatePaymentAmount(amount);
    if (!amtCheck.ok) return amtCheck;

    const cleanRef = sanitizeDisplayText(orderRef || generateOrderRef(), 35).replace(/[^a-zA-Z0-9]/g, '');
    const cleanName = sanitizeDisplayText(merchantName, 80) || deriveMerchantNameFromVpa(merchantUpiId);
    const cleanNote = sanitizeDisplayText(note || `Payment via Hasatz`, 80);
    const hasSignedMerchantMeta = Boolean(sign && orgid);

    const pairs = [
      ['pa', String(merchantUpiId).trim()],
      ['pn', cleanName],
      ['am', amtCheck.amount.toFixed(2)],
      ['cu', 'INR'],
      ['tn', cleanNote]
    ];

    if (includeOrderRef && cleanRef) {
      pairs.push(['tr', cleanRef]);
    }
    if ((hasSignedMerchantMeta || includeOrderRef) && MCC_REGEX.test(String(mcc || '').trim())) {
      pairs.push(['mc', String(mcc).trim()]);
    }
    if (hasSignedMerchantMeta) {
      if (mode) pairs.push(['mode', mode]);
      if (purpose) pairs.push(['purpose', purpose]);
      pairs.push(['orgid', orgid]);
      pairs.push(['sign', sign]);
    }

    const queryString = encodeNpciQueryParams(pairs);
    const prefix = schemePrefix || 'upi://pay';
    return {
      ok: true,
      uri: `${prefix}?${queryString}`,
      standardUri: `upi://pay?${queryString}`,
      orderRef: cleanRef,
      amount: amtCheck.amount
    };
  }

  function buildBrowserLaunchUrl(standardUpiUri, packageName, userAgentStr) {
    const uri = String(standardUpiUri || '').trim();
    if (!/^upi:\/\/pay\?/i.test(uri)) return uri;
    const ua = String(userAgentStr || (global.navigator && global.navigator.userAgent) || '');
    const isAndroid = /Android/i.test(ua);
    if (isAndroid && packageName) {
      const query = uri.slice(uri.indexOf('?') + 1);
      return `intent://pay?${query}#Intent;scheme=upi;package=${encodeURIComponent(packageName)};end`;
    }
    return uri;
  }

  function renderPaymentQrSvg(upiUri) {
    const qrGen = global.qrcode || (typeof require === 'function' ? (() => {
      try { return require('./vendor/qrcode'); } catch (_e) { return null; }
    })() : null);
    if (typeof qrGen !== 'function' || !upiUri) return '';
    try {
      const qr = qrGen(0, 'M');
      qr.addData(upiUri);
      qr.make();
      return qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    } catch (_err) {
      return '';
    }
  }

  function parseNpciKeyValueResponse(rawStr) {
    const out = {};
    if (!rawStr || typeof rawStr !== 'string') return out;
    const pairs = rawStr.split('&');
    for (const pair of pairs) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      const key = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1).trim();
      if (key) {
        out[key.toLowerCase()] = decodeURIComponent(val.replace(/\+/g, ' '));
      }
    }
    return out;
  }

  function cleanRefValue(val) {
    const s = String(val || '').trim();
    if (!s || /^(null|undefined|na|none)$/i.test(s)) return '';
    return s;
  }

  function parseUpiActivityResponse(payload) {
    const data = payload || {};
    const parsedKv = parseNpciKeyValueResponse(data.response || '');

    const rawStatus =
      data.Status ||
      data.status ||
      parsedKv.status ||
      parsedKv.txnstatus ||
      '';

    const normStatus = String(rawStatus).trim().toUpperCase();
    const txnId = cleanRefValue(data.txnId || parsedKv.txnid);
    const txnRef = cleanRefValue(data.txnRef || parsedKv.txnref);
    const approvalRefNo = cleanRefValue(data.ApprovalRefNo || data.approvalRefNo || parsedKv.approvalrefno);
    const responseCode = cleanRefValue(data.responseCode || parsedKv.responsecode);

    const primaryRef = approvalRefNo || txnRef || txnId;

    let status = 'UNKNOWN';
    if (normStatus === 'SUCCESS' || normStatus === 'COMPLETED') {
      status = 'SUCCESS';
    } else if (data.resultCode === -1 && responseCode === '00' && primaryRef) {
      status = 'SUCCESS';
    } else if (normStatus === 'FAILURE' || normStatus === 'FAILED' || normStatus === 'DECLINED') {
      status = 'FAILED';
    } else if (normStatus === 'SUBMITTED' || normStatus === 'PENDING' || normStatus === 'IN_PROGRESS') {
      status = 'PENDING';
    } else if (normStatus === 'CANCELLED' || normStatus === 'CANCELED' || normStatus === 'USER_CANCELLED') {
      status = 'CANCELLED';
    } else if (data.resultCode === 0 && !data.response && !rawStatus) {
      status = 'CANCELLED';
    }

    return {
      status,
      rawStatus: normStatus,
      responseCode,
      upiTxnId: txnId,
      txnRefId: primaryRef,
      approvalRefNo,
      appOrderId: cleanRefValue(data.appOrderId || txnRef),
      rawResponse: String(data.response || ''),
      hasActivityResult: data.resultCode !== undefined && data.resultCode !== null
    };
  }

  /* ------------------------------------------------------------------------
     Native Capacitor Bridge Helpers
     ------------------------------------------------------------------------ */
  function getNativeUpiPlugin() {
    if (
      global.Capacitor &&
      typeof global.Capacitor.isNativePlatform === 'function' &&
      global.Capacitor.isNativePlatform() &&
      global.Capacitor.Plugins &&
      global.Capacitor.Plugins.HasatzUpi
    ) {
      return global.Capacitor.Plugins.HasatzUpi;
    }
    return null;
  }

  async function queryInstalledUpiApps() {
    const plugin = getNativeUpiPlugin();
    const fallbackApps = (C.UPI_CONSTANTS && C.UPI_CONSTANTS.KNOWN_UPI_APPS) || [];

    if (plugin) {
      try {
        const res = await plugin.getInstalledUpiApps();
        const apps = Array.isArray(res && res.apps) ? res.apps : [];
        if (apps.length > 0) {
          apps.sort((a, b) => Number(Boolean(b.isKnownPsp)) - Number(Boolean(a.isKnownPsp)));
          return { native: true, apps };
        }
        return { native: true, apps: [] };
      } catch (_err) {
        return { native: true, apps: [] };
      }
    }

    return {
      native: false,
      apps: fallbackApps.map((a) => ({
        packageName: a.packageName,
        appName: a.appName,
        shortCode: a.shortCode,
        schemePrefix: a.schemePrefix,
        accent: a.accent,
        iconDataUrl: '',
        isKnownPsp: true
      }))
    };
  }

  function decodeQrFromImageData(imageData) {
    if (!imageData || !imageData.data) return null;
    const jsQR = global.jsQR || (typeof require === 'function' ? (() => {
      try { return require('./vendor/jsqr'); } catch (_e) { return null; }
    })() : null);

    if (typeof jsQR !== 'function') return null;
    const code = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth'
    });
    return code && code.data ? code.data : null;
  }

  /* ------------------------------------------------------------------------
     Mobile Contacts Auto-Detection (Android Native, Web Contact Picker & vCard)
     ------------------------------------------------------------------------ */
  function normalizeIndianPhone(rawPhone) {
    const cleaned = String(rawPhone || '').trim();
    const digitsOnly = cleaned.replace(/\D/g, '');
    const digits10 = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : '';
    return {
      raw: cleaned,
      digits10
    };
  }

  function parseVcardContacts(vcfText) {
    if (typeof vcfText !== 'string' || !vcfText.trim()) return [];
    const unfolded = vcfText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
    const blocks = unfolded.split(/END:VCARD/i);
    const results = [];
    const seen = new Set();

    for (const block of blocks) {
      if (!/BEGIN:VCARD/i.test(block)) continue;
      const lines = block.split(/\r?\n/);
      let name = '';
      const phones = [];

      for (const line of lines) {
        if (/^FN[:;]/i.test(line)) {
          const idx = line.indexOf(':');
          if (idx !== -1) name = sanitizeDisplayText(line.slice(idx + 1), 60);
        } else if (!name && /^N[:;]/i.test(line)) {
          const idx = line.indexOf(':');
          if (idx !== -1) {
            name = sanitizeDisplayText(line.slice(idx + 1).replace(/;/g, ' '), 60);
          }
        } else if (/^TEL([:;]|$)/i.test(line)) {
          const idx = line.indexOf(':');
          if (idx !== -1) {
            const p = line.slice(idx + 1).trim();
            if (p) phones.push(p);
          }
        }
      }

      if (!name || phones.length === 0) continue;
      for (const rawPhone of phones) {
        const norm = normalizeIndianPhone(rawPhone);
        const key = `${name.toLowerCase()}|${norm.digits10 || norm.raw}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({
          id: `dev_${norm.digits10 || results.length}_${Math.random().toString(36).slice(2, 6)}`,
          name,
          phone: norm.raw,
          digits10: norm.digits10
        });
      }
    }

    return results.sort((a, b) => a.name.localeCompare(b.name));
  }

  async function fetchNativeDeviceContacts(requestPermissionIfNeeded) {
    const plugin = getNativeUpiPlugin();
    if (!plugin || typeof plugin.checkContactsPermission !== 'function') {
      return { native: false, granted: false, contacts: [] };
    }

    try {
      let perm = await plugin.checkContactsPermission();
      if ((!perm || !perm.granted) && requestPermissionIfNeeded && typeof plugin.requestContactsPermission === 'function') {
        perm = await plugin.requestContactsPermission();
      }
      if (!perm || !perm.granted) {
        return { native: true, granted: false, state: (perm && perm.state) || 'prompt', contacts: [] };
      }

      const res = await plugin.getDeviceContacts({ limit: 300 });
      const rawList = Array.isArray(res && res.contacts) ? res.contacts : [];
      const contacts = rawList.map((c, idx) => {
        const norm = normalizeIndianPhone(c.phone);
        return {
          id: String(c.id || `android_${idx}`),
          name: sanitizeDisplayText(c.name, 60),
          phone: norm.raw,
          digits10: norm.digits10
        };
      }).filter((c) => c.name && c.phone);

      return { native: true, granted: true, state: 'granted', contacts };
    } catch (err) {
      return {
        native: true,
        granted: false,
        error: err && err.message ? err.message : 'Unable to read phone contacts.',
        contacts: []
      };
    }
  }

  const exported = {
    isValidUpiId,
    sanitizeDisplayText,
    deriveMerchantNameFromVpa,
    categorizeMerchant,
    parseAndValidateUpiQr,
    createManualUpiPayload,
    validatePaymentAmount,
    generateOrderRef,
    buildPaymentUri,
    buildBrowserLaunchUrl,
    renderPaymentQrSvg,
    parseNpciKeyValueResponse,
    parseUpiActivityResponse,
    getNativeUpiPlugin,
    queryInstalledUpiApps,
    decodeQrFromImageData,
    normalizeIndianPhone,
    parseVcardContacts,
    fetchNativeDeviceContacts
  };

  global.HasatzUpi = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
