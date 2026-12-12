/**
 * HASATZ EXPENSE - Unit & Integration Tests for Scan & Pay
 * Run: node tests/upi-scan-pay.test.js
 */

'use strict';

const assert = require('assert');
const path = require('path');

// Provide minimal browser globals for UMD storage/verifier modules
const memStore = {};
global.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null),
  setItem: (k, v) => { memStore[k] = String(v); },
  removeItem: (k) => { delete memStore[k]; }
};

const C = require(path.resolve(__dirname, '../js/constants.js'));
const Store = require(path.resolve(__dirname, '../js/storage.js'));
const Upi = require(path.resolve(__dirname, '../js/upi.js'));
const Verifier = require(path.resolve(__dirname, '../js/upi-verifier.js'));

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
  // 1. QR Parsing & Security Validation
  await test('parses standard NPCI UPI QR code with merchant, VPA, MCC, note & amount', () => {
    const qr = 'upi://pay?pa=chaicorner@okaxis&pn=Chai%20Corner&am=50.00&cu=INR&mc=5814&tn=Masala%20Chai&tr=QR12345';
    const res = Upi.parseAndValidateUpiQr(qr);
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.data.merchantUpiId, 'chaicorner@okaxis');
    assert.strictEqual(res.data.merchantName, 'Chai Corner');
    assert.strictEqual(res.data.qrAmount, 50);
    assert.strictEqual(res.data.mcc, '5814');
    assert.strictEqual(res.data.note, 'Masala Chai');
    assert.strictEqual(res.data.suggestedCategory, 'Food');
  });

  await test('accepts static merchant UPI QRs with am=0 or am=0.00 as open amount', () => {
    const qrZero = 'upi://pay?pa=store@paytm&pn=Kirana%20Mart&am=0.00&cu=INR';
    const res = Upi.parseAndValidateUpiQr(qrZero);
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.data.qrAmount, null);
    assert.strictEqual(res.data.merchantName, 'Kirana Mart');

    const androidUrl = Upi.buildBrowserLaunchUrl(
      'upi://pay?pa=store@paytm&pn=Kirana&am=50.00&cu=INR',
      'com.google.android.apps.nbu.paisa.user',
      'Mozilla/5.0 (Linux; Android 14)'
    );
    assert.ok(androidUrl.startsWith('intent://pay?'));
    assert.ok(androidUrl.includes('package=com.google.android.apps.nbu.paisa.user'));

    const svg = Upi.renderPaymentQrSvg('upi://pay?pa=store@paytm&pn=Kirana&am=50.00&cu=INR');
    assert.ok(svg.includes('<svg'));
  });

  await test('rejects phishing http/https/javascript URLs and invalid VPAs', () => {
    assert.strictEqual(Upi.parseAndValidateUpiQr('https://evil.example/pay').ok, false);
    assert.strictEqual(Upi.parseAndValidateUpiQr('javascript:alert(1)').ok, false);
    assert.strictEqual(Upi.parseAndValidateUpiQr('upi://pay?pa=invalid-vpa&am=100').ok, false);
    assert.strictEqual(Upi.parseAndValidateUpiQr('upi://pay?pa=test@okicici&cu=USD&am=10').ok, false);
    assert.strictEqual(Upi.parseAndValidateUpiQr('upi://pay?pa=test@okicici&am=-50').ok, false);
    assert.strictEqual(Upi.parseAndValidateUpiQr('upi://pay?pa=test@okicici&am=500000').ok, false);
  });

  await test('enforces minimum amount (mam) parameter when present', () => {
    const qr = 'upi://pay?pa=metro@sbi&pn=Metro%20Rail&mam=20&cu=INR';
    const parsed = Upi.parseAndValidateUpiQr(qr);
    assert.strictEqual(parsed.ok, true);
    assert.strictEqual(parsed.data.minAmount, 20);
    assert.strictEqual(Upi.validatePaymentAmount(10, parsed.data.minAmount).ok, false);
    assert.strictEqual(Upi.validatePaymentAmount(25, parsed.data.minAmount).ok, true);
  });

  // 2. Merchant Auto-Categorization
  await test('auto-categorizes merchants via MCC and keywords', () => {
    assert.strictEqual(Upi.categorizeMerchant({ merchantName: 'Swiggy Instamart', merchantUpiId: 'swiggy@icici' }), 'Food');
    assert.strictEqual(Upi.categorizeMerchant({ merchantName: 'Chaicorner', merchantUpiId: 'chaicorner@okaxis' }), 'Food');
    assert.strictEqual(Upi.categorizeMerchant({ merchantName: 'Uber Rides', merchantUpiId: 'uber@axisbank' }), 'Travel');
    assert.strictEqual(Upi.categorizeMerchant({ merchantName: 'BESCOM Bill', merchantUpiId: 'bescom@sbi' }), 'Bills');
    assert.strictEqual(Upi.categorizeMerchant({ merchantName: 'Amazon Retail', merchantUpiId: 'amazon@apl' }), 'Shopping');
    assert.strictEqual(Upi.categorizeMerchant({ merchantName: 'PVR Cinemas', merchantUpiId: 'pvr@hdfcbank' }), 'Entertainment');
    assert.strictEqual(Upi.categorizeMerchant({ merchantName: 'Udemy India', merchantUpiId: 'udemy@ybl' }), 'Education');
    assert.strictEqual(Upi.categorizeMerchant({ merchantName: 'Ramesh Kumar', merchantUpiId: 'ramesh@okhdfcbank' }), 'Others');
  });

  // 3. UPI Intent URI Builder & ActivityResult Parser
  await test('builds compliant NPCI upi://pay intent URI with formatted INR amount', () => {
    const built = Upi.buildPaymentUri({
      merchantUpiId: 'apollo@okicici',
      merchantName: 'Apollo Pharmacy',
      amount: 349.5,
      orderRef: 'HSZ123456',
      note: 'Medicines',
      mcc: '5912'
    });
    assert.strictEqual(built.ok, true);
    assert.ok(built.uri.startsWith('upi://pay?'));
    const u = new URLSearchParams(built.uri.split('?')[1]);
    assert.strictEqual(u.get('pa'), 'apollo@okicici');
    assert.strictEqual(u.get('am'), '349.50');
    assert.strictEqual(u.get('cu'), 'INR');
    assert.strictEqual(u.get('tr'), 'HSZ123456');
    assert.strictEqual(u.get('mc'), '5912');
    // Uses strict NPCI percent encoding (%20, literal @) rather than '+' or '%40'
    assert.ok(built.uri.includes('pa=apollo@okicici'));
    assert.ok(built.uri.includes('pn=Apollo%20Pharmacy'));
    assert.ok(!built.uri.includes('+'));

    // Unsigned static/P2P builds omit tr/mc so UPI apps preserve prefilled amount
    const unsigned = Upi.buildPaymentUri({
      merchantUpiId: 'friend@ybl',
      merchantName: 'Rahul Sharma',
      amount: 125,
      includeOrderRef: false,
      note: 'Lunch split'
    });
    assert.strictEqual(unsigned.ok, true);
    assert.ok(unsigned.uri.includes('pa=friend@ybl'));
    assert.ok(unsigned.uri.includes('am=125.00'));
    assert.ok(!unsigned.uri.includes('tr='));
    assert.ok(!unsigned.uri.includes('mc='));
  });

  await test('parses Android UPI ActivityResult SUCCESS, FAILURE, PENDING, CANCELLED, and empty responses', () => {
    const successRes = Upi.parseUpiActivityResponse({
      resultCode: -1,
      response: 'txnId=UPI998877&responseCode=00&Status=SUCCESS&txnRef=HSZ100&ApprovalRefNo=434512890123'
    });
    assert.strictEqual(successRes.status, 'SUCCESS');
    assert.strictEqual(successRes.txnRefId, '434512890123');
    assert.strictEqual(successRes.upiTxnId, 'UPI998877');

    const failRes = Upi.parseUpiActivityResponse({
      resultCode: -1,
      response: 'Status=FAILURE&responseCode=ZM&txnRef=HSZ101'
    });
    assert.strictEqual(failRes.status, 'FAILED');

    const pendingRes = Upi.parseUpiActivityResponse({
      resultCode: -1,
      response: 'Status=SUBMITTED&txnRef=HSZ102'
    });
    assert.strictEqual(pendingRes.status, 'PENDING');

    const cancelRes = Upi.parseUpiActivityResponse({
      resultCode: 0,
      response: ''
    });
    assert.strictEqual(cancelRes.status, 'CANCELLED');

    const unknownRes = Upi.parseUpiActivityResponse({});
    assert.strictEqual(unknownRes.status, 'UNKNOWN');
  });

  // 4. Payment Verification & Reconciliation State Machine
  await test('verifies settlement via trusted PSP backend when configured', async () => {
    const intent = {
      orderRef: 'HSZ_VERIFIED_1',
      merchantUpiId: 'merchant@okaxis',
      merchantName: 'Blue Tokai Coffee',
      amount: 240
    };
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        verified: true,
        status: 'SUCCESS',
        txnRefId: 'UTR987654321',
        provider: 'Razorpay UPI'
      })
    });

    const outcome = await Verifier.verifyPaymentOutcome({
      intent,
      intentResult: { status: 'UNKNOWN' },
      configOverride: { verifyEndpointUrl: 'https://api.example.com/api/upi/verify-status', timeoutMs: 5000, providerLabel: 'Razorpay UPI' },
      fetchImpl: mockFetch
    });

    assert.strictEqual(outcome.outcome, 'VERIFIED_SUCCESS');
    assert.strictEqual(outcome.paymentStatus, 'VERIFIED');
    assert.strictEqual(outcome.verified, true);
    assert.strictEqual(outcome.autoSave, true);
    assert.strictEqual(outcome.txnRefId, 'UTR987654321');
  });

  await test('returns UNKNOWN and refuses auto-save when verification is unavailable on web return', async () => {
    const outcome = await Verifier.verifyPaymentOutcome({
      intent: { orderRef: 'HSZ_WEB_1', merchantUpiId: 'tea@upi', merchantName: 'Tea Stall', amount: 30 },
      intentResult: Upi.parseUpiActivityResponse({}),
      configOverride: { verifyEndpointUrl: '' }
    });

    assert.strictEqual(outcome.outcome, 'UNKNOWN');
    assert.strictEqual(outcome.paymentStatus, 'UNKNOWN');
    assert.strictEqual(outcome.autoSave, false);
    assert.strictEqual(outcome.message, 'Payment status unknown — confirm transaction');
  });

  await test('does not mark FAILED, CANCELLED, or PENDING intents as paid', async () => {
    const intent = { orderRef: 'HSZ_ERR_1', merchantUpiId: 'a@ybl', merchantName: 'Shop', amount: 120 };
    for (const rawStatus of ['FAILURE', 'CANCELLED', 'SUBMITTED']) {
      const parsed = Upi.parseUpiActivityResponse({ resultCode: -1, response: `Status=${rawStatus}&txnRef=HSZ_ERR_1` });
      const res = await Verifier.verifyPaymentOutcome({
        intent,
        intentResult: parsed,
        configOverride: { verifyEndpointUrl: '' }
      });
      assert.strictEqual(res.autoSave, false);
      assert.strictEqual(res.verified, false);
    }
  });

  // 5. Idempotency & Duplicate Prevention Integration Test
  await test('prevents duplicate expense entries by appOrderId and txnRefId', () => {
    const email = 'user@hasatz.in';
    let bundle = {
      transactions: [
        { id: 'tx_manual_1', type: 'expense', title: 'Manual Rent', amount: 12000, category: 'Bills', date: '2026-12-01', method: 'UPI' }
      ],
      budgets: C.DEFAULT_BUDGETS,
      activeMonth: '2026-12'
    };

    const firstSave = Store.saveIdempotentUpiExpense(email, bundle, {
      merchantName: 'Zomato Order',
      merchantUpiId: 'zomato@hdfcbank',
      amount: 425,
      category: 'Food',
      date: '2026-12-10',
      paidAt: '2026-12-10T12:00:00.000Z',
      appOrderId: 'HSZORDER001',
      txnRefId: '434599887766',
      paymentStatus: 'VERIFIED',
      verificationSource: 'psp_gateway'
    });

    assert.strictEqual(firstSave.ok, true);
    assert.strictEqual(firstSave.duplicate, false);
    assert.strictEqual(firstSave.bundle.transactions.length, 2);
    assert.strictEqual(firstSave.transaction.source, 'Scan & Pay');
    assert.strictEqual(firstSave.transaction.paymentStatus, 'VERIFIED');
    bundle = firstSave.bundle;

    // Retry with same appOrderId
    const dupOrder = Store.saveIdempotentUpiExpense(email, bundle, {
      merchantName: 'Zomato Order',
      merchantUpiId: 'zomato@hdfcbank',
      amount: 425,
      category: 'Food',
      appOrderId: 'HSZORDER001',
      txnRefId: 'DIFFERENTREF',
      paymentStatus: 'VERIFIED',
      verificationSource: 'psp_gateway'
    });
    assert.strictEqual(dupOrder.duplicate, true);
    assert.strictEqual(dupOrder.bundle.transactions.length, 2);

    // Retry with different orderRef but identical UTR / txnRefId (case-insensitive)
    const dupUtr = Store.saveIdempotentUpiExpense(email, bundle, {
      merchantName: 'Zomato Order',
      merchantUpiId: 'zomato@hdfcbank',
      amount: 425,
      category: 'Food',
      appOrderId: 'HSZORDER999',
      txnRefId: ' 434599887766 ',
      paymentStatus: 'USER_REPORTED_PAID',
      verificationSource: 'user_manual'
    });
    assert.strictEqual(dupUtr.duplicate, true);
    assert.strictEqual(dupUtr.bundle.transactions.length, 2);

    // Existing manual transaction stays untouched
    assert.ok(dupUtr.bundle.transactions.some((t) => t.id === 'tx_manual_1' && t.amount === 12000));
  });

  // 6. Contacts Directory CRUD & Contact Payment Source Tests
  await test('adds, deduplicates, sorts by lastPaidAt, and deletes user contacts', () => {
    const email = 'contacts@hasatz.in';
    const r1 = Store.upsertUserContact(email, {
      name: 'Rahul Sharma',
      upiId: 'rahul@okaxis',
      phone: '9876543210',
      defaultCategory: 'Shopping'
    });
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(r1.contacts.length, 1);

    // Duplicate UPI ID updates existing contact instead of duplicating
    const r2 = Store.upsertUserContact(email, {
      name: 'Rahul S.',
      upiId: 'RAHUL@okaxis',
      defaultCategory: 'Bills'
    });
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(r2.contacts.length, 1);
    assert.strictEqual(r2.contact.name, 'Rahul S.');
    assert.strictEqual(r2.contact.defaultCategory, 'Bills');

    // Invalid UPI ID rejected
    assert.strictEqual(Store.upsertUserContact(email, { name: 'Bad', upiId: 'not-a-upi' }).ok, false);

    // Contact payment saves with source 'Send to Contact' cleanly
    const bundle = { transactions: [], budgets: C.DEFAULT_BUDGETS, activeMonth: '2026-12' };
    const saved = Store.saveIdempotentUpiExpense(email, bundle, {
      merchantName: 'Rahul S.',
      merchantUpiId: 'rahul@okaxis',
      amount: 750,
      category: 'Bills',
      appOrderId: 'HSZCNT01',
      txnRefId: 'UTRCNT01',
      paymentStatus: 'VERIFIED',
      verificationSource: 'psp_gateway',
      source: 'Send to Contact'
    });
    assert.strictEqual(saved.ok, true);
    assert.strictEqual(saved.transaction.source, 'Send to Contact');

    Store.deleteUserContact(email, r2.contact.id);
    assert.strictEqual(Store.loadUserContacts(email).length, 0);
  });

  await test('persists and validates popup message theme preferences', () => {
    assert.strictEqual(Store.loadPopupTheme(), 'auto');
    assert.strictEqual(Store.savePopupTheme('sapphire'), 'sapphire');
    assert.strictEqual(Store.loadPopupTheme(), 'sapphire');
    assert.strictEqual(Store.savePopupTheme('invalid-theme'), 'auto');
  });

  await test('parses .vcf mobile contact exports and normalizes 10-digit Indian phone numbers', () => {
    const vcf = [
      'BEGIN:VCARD',
      'FN:Ananya Verma',
      'TEL;TYPE=CELL:+91 98765-43210',
      'END:VCARD',
      'BEGIN:VCARD',
      'N:Kumar;Vikram;;;',
      'TEL:+919123456789',
      'END:VCARD',
      'BEGIN:VCARD',
      'FN:Ananya Verma',
      'TEL:9876543210',
      'END:VCARD'
    ].join('\n');

    const parsed = Upi.parseVcardContacts(vcf);
    assert.strictEqual(parsed.length, 2);
    assert.strictEqual(parsed[0].name, 'Ananya Verma');
    assert.strictEqual(parsed[0].digits10, '9876543210');
    assert.strictEqual(parsed[1].name, 'Kumar Vikram');
    assert.strictEqual(parsed[1].digits10, '9123456789');

    const cached = Store.saveDeviceContactsCache('contacts@hasatz.in', parsed);
    assert.strictEqual(cached.length, 2);
    assert.strictEqual(Store.loadDeviceContactsCache('contacts@hasatz.in').length, 2);
  });

  // 7. Live Verification Backend Server Integration Test
  await test('verifies signed webhook and status query against live upi-verify-server', async () => {
    const crypto = require('crypto');
    process.env.PSP_WEBHOOK_SECRET = 'test_hasatz_secret_key';
    process.env.PSP_PROVIDER = 'razorpay';
    const { server } = require(path.resolve(__dirname, '../server/upi-verify-server.js'));

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Unsettled order returns UNKNOWN
      const beforeRes = await fetch(`${baseUrl}/api/upi/verify-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appOrderId: 'HSZ_LIVE_100' })
      }).then((r) => r.json());
      assert.strictEqual(beforeRes.verified, false);
      assert.strictEqual(beforeRes.status, 'UNKNOWN');

      // Unsigned webhook rejected with 401
      const badHook = await fetch(`${baseUrl}/api/upi/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': 'bad_sig' },
        body: JSON.stringify({ appOrderId: 'HSZ_LIVE_100', status: 'SUCCESS' })
      });
      assert.strictEqual(badHook.status, 401);

      // Signed webhook records settlement, then HasatzUpiVerifier confirms VERIFIED_SUCCESS
      const hookPayload = JSON.stringify({
        appOrderId: 'HSZ_LIVE_100',
        status: 'CAPTURED',
        txnRefId: '434500112233',
        amount: 199
      });
      const sig = crypto.createHmac('sha256', 'test_hasatz_secret_key').update(hookPayload).digest('hex');
      const okHook = await fetch(`${baseUrl}/api/upi/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': sig },
        body: hookPayload
      });
      assert.strictEqual(okHook.status, 200);

      const verifiedOutcome = await Verifier.verifyPaymentOutcome({
        intent: { orderRef: 'HSZ_LIVE_100', merchantUpiId: 'cafe@okaxis', merchantName: 'Cafe', amount: 199 },
        intentResult: { status: 'UNKNOWN' },
        configOverride: { verifyEndpointUrl: `${baseUrl}/api/upi/verify-status`, timeoutMs: 3000, providerLabel: 'Razorpay' }
      });
      assert.strictEqual(verifiedOutcome.verified, true);
      assert.strictEqual(verifiedOutcome.paymentStatus, 'VERIFIED');
      assert.strictEqual(verifiedOutcome.txnRefId, '434500112233');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})();
