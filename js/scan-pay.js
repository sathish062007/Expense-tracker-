/* ==========================================================================
   HASATZ EXPENSE - Smart Scan & Pay Modal, Camera Scanner & Lifecycle Flow
   ========================================================================== */

(function (global) {
  'use strict';

  const C = global.HasatzConstants;
  const Store = global.HasatzStorage;
  const UI = global.HasatzUI;
  const Upi = global.HasatzUpi;
  const Verifier = global.HasatzUpiVerifier;

  let deps = null;

  const scanState = {
    step: 'scan', // 'scan' | 'confirm' | 'verifying' | 'success' | 'reconcile'
    cameraStream: null,
    scanRafId: null,
    lastScanTick: 0,
    lastBadQrToastAt: 0,
    torchEnabled: false,
    barcodeDetector: null,
    currentQr: null,
    selectedCategory: 'Others',
    installedApps: [],
    selectedApp: null,
    activeIntent: null,
    lastIntentResult: null,
    lastSavedTxId: null,
    verifyingInFlight: false,
    nativeListenersBound: false,
    webReturnListenerBound: false,
    webReturnTimer: null
  };

  /* ------------------------------------------------------------------------
     Step Navigation & Camera Resource Lifecycle
     ------------------------------------------------------------------------ */
  function setModalStep(step) {
    scanState.step = step;

    const panels = {
      scan: document.getElementById('scanStepScan'),
      confirm: document.getElementById('scanStepConfirm'),
      verifying: document.getElementById('scanStepVerifying'),
      success: document.getElementById('scanStepSuccess'),
      reconcile: document.getElementById('scanStepReconcile')
    };

    Object.entries(panels).forEach(([key, el]) => {
      if (el) el.classList.toggle('is-hidden', key !== step);
    });

    const stepperStep = step === 'scan' ? 'scan' : step === 'confirm' ? 'confirm' : 'status';
    document.querySelectorAll('#scanPayStepper .scan-step-pill').forEach((pill) => {
      const target = pill.getAttribute('data-step');
      pill.classList.toggle('active', target === stepperStep);
    });

    const titleEl = document.getElementById('scanPayModalTitle');
    const subEl = document.getElementById('scanPayModalSub');
    if (titleEl && subEl) {
      if (step === 'scan') {
        titleEl.textContent = 'Scan & Pay (UPI)';
        subEl.textContent = 'Scan any Indian UPI merchant QR code';
      } else if (step === 'confirm') {
        titleEl.textContent = 'Confirm Merchant & Pay';
        subEl.textContent = 'Review UPI details before authorizing in your UPI app';
      } else if (step === 'verifying') {
        titleEl.textContent = 'Verifying Payment';
        subEl.textContent = 'Checking transaction settlement status';
      } else if (step === 'success') {
        titleEl.textContent = 'Payment Receipt';
        subEl.textContent = 'Recorded automatically in your Hasatz ledger';
      } else {
        titleEl.textContent = 'Payment Confirmation';
        subEl.textContent = 'Verify or reconcile transaction status';
      }
    }

    if (step !== 'scan') {
      stopCameraStream();
    }
  }

  function stopCameraStream() {
    if (scanState.scanRafId) {
      cancelAnimationFrame(scanState.scanRafId);
      scanState.scanRafId = null;
    }
    if (scanState.cameraStream) {
      scanState.cameraStream.getTracks().forEach((t) => {
        try { t.stop(); } catch (_err) { /* ignore */ }
      });
      scanState.cameraStream = null;
    }
    const videoEl = document.getElementById('scanQrVideo');
    if (videoEl) {
      videoEl.srcObject = null;
    }
    scanState.torchEnabled = false;
    const torchBtn = document.getElementById('scanTorchBtn');
    if (torchBtn) {
      torchBtn.classList.add('is-hidden');
      torchBtn.classList.remove('active');
    }
  }

  function toggleManualUpiMode(showManual) {
    const camSec = document.getElementById('scanCameraSection');
    const manForm = document.getElementById('manualUpiForm');
    const errEl = document.getElementById('manualUpiError');
    if (errEl) errEl.textContent = '';

    if (showManual) {
      stopCameraStream();
      if (camSec) camSec.classList.add('is-hidden');
      if (manForm) manForm.classList.remove('is-hidden');
      const input = document.getElementById('manualUpiInput');
      if (input) setTimeout(() => input.focus(), 60);
    } else {
      if (manForm) manForm.classList.add('is-hidden');
      if (camSec) camSec.classList.remove('is-hidden');
      startCameraScanner();
    }
  }

  async function startCameraScanner() {
    stopCameraStream();
    const errBox = document.getElementById('scanCameraErrorBox');
    const permTitle = document.getElementById('scanPermTitle');
    const permDesc = document.getElementById('scanPermDesc');
    const androidSettingsBtn = document.getElementById('openAndroidSettingsBtn');
    const hintEl = document.getElementById('scanStatusHint');

    if (errBox) errBox.classList.add('is-hidden');
    if (hintEl) hintEl.textContent = 'Starting camera...';

    const plugin = Upi.getNativeUpiPlugin();
    if (plugin) {
      try {
        const perm = await plugin.requestCameraPermission();
        if (!perm || !perm.granted) {
          if (errBox) errBox.classList.remove('is-hidden');
          if (permTitle) permTitle.textContent = 'Camera Permission Required';
          if (permDesc) permDesc.textContent = 'Grant camera access in Android permissions to scan UPI QR codes, or use Gallery / Manual UPI ID.';
          if (androidSettingsBtn) androidSettingsBtn.classList.remove('is-hidden');
          if (hintEl) hintEl.textContent = 'Camera permission denied';
          return;
        }
      } catch (_err) {
        // Proceed to browser getUserMedia check as fallback
      }
    }

    if (!global.navigator || !global.navigator.mediaDevices || !global.navigator.mediaDevices.getUserMedia) {
      if (errBox) errBox.classList.remove('is-hidden');
      if (permTitle) permTitle.textContent = 'Camera Unavailable';
      if (permDesc) permDesc.textContent = 'This browser/context cannot access the camera. Import a QR screenshot from Gallery or enter a UPI ID manually.';
      if (hintEl) hintEl.textContent = 'Use Gallery or Manual UPI ID';
      return;
    }

    try {
      const stream = await global.navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      if (scanState.step !== 'scan') {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      scanState.cameraStream = stream;
      const videoEl = document.getElementById('scanQrVideo');
      if (videoEl) {
        videoEl.autoplay = true;
        videoEl.muted = true;
        videoEl.playsInline = true;
        videoEl.setAttribute('autoplay', '');
        videoEl.setAttribute('muted', '');
        videoEl.setAttribute('playsinline', '');
        videoEl.srcObject = stream;
        try {
          await videoEl.play();
        } catch (_playErr) {
          // Video stream remains ready even if autoplay promise rejects
        }
      }
      if (hintEl) hintEl.textContent = 'Align the UPI QR code inside the frame';

      // Check torch capability
      const videoTrack = stream.getVideoTracks()[0];
      const torchBtn = document.getElementById('scanTorchBtn');
      if (videoTrack && typeof videoTrack.getCapabilities === 'function' && torchBtn) {
        const caps = videoTrack.getCapabilities();
        if (caps && caps.torch) {
          torchBtn.classList.remove('is-hidden');
        }
      }

      if (!scanState.barcodeDetector && typeof global.BarcodeDetector === 'function') {
        try {
          scanState.barcodeDetector = new global.BarcodeDetector({ formats: ['qr_code'] });
        } catch (_err) {
          scanState.barcodeDetector = null;
        }
      }

      scheduleNextScanFrame();
    } catch (err) {
      if (errBox) errBox.classList.remove('is-hidden');
      const isDenied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      if (permTitle) permTitle.textContent = isDenied ? 'Camera Permission Blocked' : 'Camera Not Found';
      if (permDesc) {
        permDesc.textContent = isDenied
          ? 'Camera access was denied. Enable it in browser/app settings, or scan from Gallery / enter UPI ID manually.'
          : 'No live camera detected on this device. You can upload a QR image from Gallery or enter a UPI ID manually.';
      }
      if (androidSettingsBtn && plugin && isDenied) {
        androidSettingsBtn.classList.remove('is-hidden');
      }
      if (hintEl) hintEl.textContent = 'Camera unavailable';
    }
  }

  function scheduleNextScanFrame() {
    if (scanState.step !== 'scan' || !scanState.cameraStream) return;
    scanState.scanRafId = requestAnimationFrame(scanVideoFrame);
  }

  async function scanVideoFrame(now) {
    if (scanState.step !== 'scan' || !scanState.cameraStream) return;

    const videoEl = document.getElementById('scanQrVideo');
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
      scheduleNextScanFrame();
      return;
    }

    // Throttle decoding to ~8 frames/sec for smooth UI and battery life
    if (now - scanState.lastScanTick < 120) {
      scheduleNextScanFrame();
      return;
    }
    scanState.lastScanTick = now;

    let decodedText = null;
    if (scanState.barcodeDetector) {
      try {
        const codes = await scanState.barcodeDetector.detect(videoEl);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          decodedText = codes[0].rawValue;
        }
      } catch (_err) {
        // Fall through to jsQR canvas decode
      }
    }

    if (!decodedText) {
      const canvas = document.getElementById('scanQrCanvas');
      if (canvas) {
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(videoEl.videoWidth, videoEl.videoHeight));
        const w = Math.max(1, Math.round(videoEl.videoWidth * scale));
        const h = Math.max(1, Math.round(videoEl.videoHeight * scale));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(videoEl, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          decodedText = Upi.decodeQrFromImageData(imgData);
        }
      }
    }

    if (decodedText) {
      const handled = handleDecodedQrString(decodedText);
      if (handled) return;
    }

    scheduleNextScanFrame();
  }

  function handleDecodedQrString(rawText) {
    const parsed = Upi.parseAndValidateUpiQr(rawText);
    if (!parsed.ok) {
      const hintEl = document.getElementById('scanStatusHint');
      if (hintEl) hintEl.textContent = parsed.error;
      const now = Date.now();
      if (now - scanState.lastBadQrToastAt > 2500) {
        scanState.lastBadQrToastAt = now;
        UI.showToast(parsed.error, 'warning');
      }
      return false;
    }

    proceedToConfirmStep(parsed.data);
    return true;
  }

  function handleQrImageUpload(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        if (typeof global.BarcodeDetector === 'function') {
          try {
            const det = scanState.barcodeDetector || new global.BarcodeDetector({ formats: ['qr_code'] });
            const res = await det.detect(img);
            if (res && res.length > 0 && res[0].rawValue) {
              handleDecodedQrString(res[0].rawValue);
              return;
            }
          } catch (_err) {
            // Fall back to jsQR
          }
        }

        const canvas = document.getElementById('scanQrCanvas');
        if (!canvas) return;
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const decoded = Upi.decodeQrFromImageData(imgData);

        if (!decoded) {
          UI.showToast('Could not detect a valid UPI QR code in that image.', 'error');
          return;
        }
        handleDecodedQrString(decoded);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function handleManualUpiSubmit(e) {
    e.preventDefault();
    const errEl = document.getElementById('manualUpiError');
    if (errEl) errEl.textContent = '';

    const rawInput = document.getElementById('manualUpiInput').value.trim();
    const nameInput = document.getElementById('manualMerchantNameInput').value.trim();
    const amtInput = document.getElementById('manualAmountInput').value.trim();

    if (!rawInput) {
      if (errEl) errEl.textContent = 'Enter a merchant UPI ID or paste a upi://pay QR link.';
      return;
    }

    let result;
    if (/^upi:\/\//i.test(rawInput)) {
      result = Upi.parseAndValidateUpiQr(rawInput);
    } else {
      result = Upi.createManualUpiPayload({
        merchantUpiId: rawInput,
        merchantName: nameInput,
        amount: amtInput
      });
    }

    if (!result.ok) {
      if (errEl) errEl.textContent = result.error;
      return;
    }

    if (nameInput && !/^upi:\/\//i.test(rawInput)) {
      result.data.merchantName = nameInput;
    }
    if (amtInput && !result.data.qrAmount) {
      const check = Upi.validatePaymentAmount(amtInput);
      if (check.ok) result.data.qrAmount = check.amount;
    }

    proceedToConfirmStep(result.data);
  }

  /* ------------------------------------------------------------------------
     Step 2: Merchant & Amount Confirmation + UPI App Picker
     ------------------------------------------------------------------------ */
  function populateCategorySelect(selectEl, selectedCat) {
    if (!selectEl) return;
    selectEl.innerHTML = C.EXPENSE_CATEGORIES.map(
      (cat) => `<option value="${UI.escapeHtml(cat.id)}">${UI.escapeHtml(cat.label)}</option>`
    ).join('');
    selectEl.value = selectedCat && C.EXPENSE_CATEGORIES.some((c) => c.id === selectedCat) ? selectedCat : 'Others';
  }

  async function proceedToConfirmStep(qrData) {
    scanState.currentQr = qrData;
    scanState.selectedCategory = qrData.suggestedCategory || 'Others';

    document.getElementById('payMerchantInitial').textContent = (qrData.merchantName || 'M').charAt(0).toUpperCase();
    document.getElementById('payMerchantName').textContent = qrData.merchantName;
    document.getElementById('payMerchantVpa').textContent = qrData.merchantUpiId;

    const badgeEl = document.getElementById('payMerchantQrBadge');
    if (badgeEl) {
      badgeEl.textContent = qrData.mode === 'manual' ? 'UPI ID Verified Format' : qrData.isSignedQr ? 'Signed Merchant QR' : 'UPI QR Validated';
    }

    const notePreviewEl = document.getElementById('payMerchantNotePreview');
    if (notePreviewEl) {
      if (qrData.note) {
        notePreviewEl.textContent = `Note: ${qrData.note}`;
        notePreviewEl.classList.remove('is-hidden');
      } else {
        notePreviewEl.textContent = '';
        notePreviewEl.classList.add('is-hidden');
      }
    }

    const amtInput = document.getElementById('payAmountInput');
    if (amtInput) {
      amtInput.value = qrData.qrAmount ? String(qrData.qrAmount) : '';
    }
    const noteInput = document.getElementById('payNoteInput');
    if (noteInput) {
      noteInput.value = qrData.note || '';
    }

    populateCategorySelect(document.getElementById('payCategorySelect'), scanState.selectedCategory);
    document.getElementById('confirmPayError').textContent = '';
    setModalStep('confirm');
    syncPayAmountChips(amtInput ? amtInput.value : '');
    updatePayButtonLabel();

    await loadAndRenderUpiApps();
    if (amtInput && !qrData.qrAmount) {
      setTimeout(() => amtInput.focus(), 80);
    }
  }

  async function loadAndRenderUpiApps() {
    const grid = document.getElementById('upiAppsGrid');
    if (!grid) return;

    grid.innerHTML = '<div class="upi-apps-loading">Checking installed UPI apps...</div>';
    const { native, apps } = await Upi.queryInstalledUpiApps();
    scanState.installedApps = apps;

    if (native && apps.length === 0) {
      scanState.selectedApp = null;
      grid.innerHTML = '<div class="upi-apps-empty">No UPI app found on this device. Install Google Pay, PhonePe, Paytm, or BHIM to pay via UPI.</div>';
      updatePayButtonLabel();
      return;
    }

    scanState.selectedApp = apps[0] || null;
    grid.innerHTML = apps
      .map((app, idx) => {
        const isActive = idx === 0;
        const iconHtml = app.iconDataUrl
          ? `<img src="${UI.escapeHtml(app.iconDataUrl)}" alt="${UI.escapeHtml(app.appName)}" class="upi-app-img" />`
          : `<span class="upi-app-monogram" style="background:${UI.escapeHtml(app.accent || '#064E3B')};">${UI.escapeHtml((app.shortCode || app.appName || 'U').slice(0, 2).toUpperCase())}</span>`;
        return `
          <button type="button" class="upi-app-chip ${isActive ? 'active' : ''}" data-pkg="${UI.escapeHtml(app.packageName || '')}">
            <span class="upi-app-icon-wrap">${iconHtml}</span>
            <span class="upi-app-name">${UI.escapeHtml(app.appName)}</span>
          </button>
        `;
      })
      .join('');

    updatePayButtonLabel();
  }

  function syncPayAmountChips(valStr) {
    const clean = String(valStr || '').trim();
    document.querySelectorAll('#payAmountChips .quick-amt-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.getAttribute('data-pay-amt') === clean);
    });
  }

  function updatePayButtonLabel() {
    const btn = document.getElementById('launchUpiPayBtn');
    const amtInput = document.getElementById('payAmountInput');
    if (!btn) return;
    const raw = parseFloat(amtInput ? amtInput.value : '0');
    const amtText = Number.isFinite(raw) && raw > 0 ? UI.formatMoney(raw) : '₹0.00';
    const appName = scanState.selectedApp ? scanState.selectedApp.appName : 'UPI App';
    btn.textContent = `Pay ${amtText} via ${appName}`;
  }

  /* ------------------------------------------------------------------------
     Step 3: Launch UPI App & Handle Lifecycle Return + Verification
     ------------------------------------------------------------------------ */
  async function launchSelectedUpiPayment() {
    const appState = deps.getState();
    if (!appState.currentUser || !scanState.currentQr) return;

    const errEl = document.getElementById('confirmPayError');
    if (errEl) errEl.textContent = '';

    const rawAmt = document.getElementById('payAmountInput').value;
    const amtCheck = Upi.validatePaymentAmount(rawAmt, scanState.currentQr.minAmount);
    if (!amtCheck.ok) {
      if (errEl) errEl.textContent = amtCheck.error;
      return;
    }

    const category = document.getElementById('payCategorySelect').value || 'Others';
    const note = document.getElementById('payNoteInput').value.trim();
    const selectedApp = scanState.selectedApp;
    const orderRef = Upi.generateOrderRef();

    const plugin = Upi.getNativeUpiPlugin();
    const isSignedQr = Boolean(scanState.currentQr.isSignedQr);

    // Preserve signed merchant metadata if present; for static/personal QRs & contacts, omit unsigned `tr`/`mc`
    // so GPay, PhonePe, Paytm, and BHIM never strip or block the prefilled ₹ amount.
    const built = Upi.buildPaymentUri({
      merchantUpiId: scanState.currentQr.merchantUpiId,
      merchantName: scanState.currentQr.merchantName,
      amount: amtCheck.amount,
      orderRef: isSignedQr && scanState.currentQr.qrTxnRef ? scanState.currentQr.qrTxnRef : orderRef,
      includeOrderRef: isSignedQr,
      note: note || scanState.currentQr.note || `Payment to ${scanState.currentQr.merchantName}`,
      mcc: scanState.currentQr.mcc,
      sign: scanState.currentQr.sign,
      orgid: scanState.currentQr.orgid,
      mode: scanState.currentQr.mode,
      purpose: scanState.currentQr.purpose,
      schemePrefix: 'upi://pay'
    });

    if (!built.ok) {
      if (errEl) errEl.textContent = built.error;
      return;
    }

    const standardUri = built.standardUri || built.uri;
    const intentRecord = {
      orderRef,
      merchantUpiId: scanState.currentQr.merchantUpiId,
      merchantName: scanState.currentQr.merchantName,
      amount: built.amount,
      category,
      note: note || scanState.currentQr.note || '',
      mcc: scanState.currentQr.mcc || '',
      source: scanState.currentQr.source || 'Scan & Pay',
      packageName: selectedApp ? selectedApp.packageName : '',
      appName: selectedApp ? selectedApp.appName : 'UPI App',
      upiUri: standardUri,
      status: 'LAUNCHED',
      launchedAt: new Date().toISOString()
    };

    scanState.activeIntent = intentRecord;
    scanState.lastIntentResult = null;
    Store.saveActiveUpiIntent(appState.currentUser.email, intentRecord);
    Store.upsertUpiIntentRecord(appState.currentUser.email, intentRecord);
    refreshPendingBanner();

    document.getElementById('verifyingOrderRef').textContent = intentRecord.orderRef;
    document.getElementById('verifyingAmount').textContent = UI.formatMoney(intentRecord.amount);

    const spinnerEl = document.getElementById('verifyingSpinner');
    const qrWrapEl = document.getElementById('payQrRenderWrap');
    const qrBoxEl = document.getElementById('payQrSvgBox');
    const directLinkEl = document.getElementById('directUpiLaunchLink');
    const universalLinkEl = document.getElementById('universalUpiLaunchLink');
    const clientConfirmBox = document.getElementById('verifyingClientConfirmBox');
    const verifyUtrInput = document.getElementById('verifyingUtrInput');
    const confirmPaidBtn = document.getElementById('verifyingConfirmPaidBtn');
    const manualCheckBtn = document.getElementById('manualCheckReturnBtn');

    if (verifyUtrInput) verifyUtrInput.value = '';
    const vCfg = Verifier.loadVerifierConfig();
    const hasBackendVerifier = Verifier.isValidEndpointUrl(vCfg.verifyEndpointUrl);

    if (plugin) {
      if (spinnerEl) spinnerEl.classList.remove('is-hidden');
      if (qrWrapEl) qrWrapEl.classList.add('is-hidden');
      if (clientConfirmBox) clientConfirmBox.classList.add('is-hidden');
      if (confirmPaidBtn) confirmPaidBtn.classList.add('is-hidden');
      if (manualCheckBtn) manualCheckBtn.classList.remove('is-hidden');
      document.getElementById('verifyingTitle').textContent = `Authorizing in ${intentRecord.appName}`;
      document.getElementById('verifyingSub').textContent = 'Complete your UPI PIN securely inside the payment app. Hasatz will verify your payment upon return.';
      setModalStep('verifying');

      try {
        const nativeRes = await plugin.launchUpiIntent({
          upiUri: standardUri,
          packageName: intentRecord.packageName,
          appOrderId: intentRecord.orderRef
        });
        await processReturnFromUpi(nativeRes);
      } catch (err) {
        await processReturnFromUpi({
          appOrderId: intentRecord.orderRef,
          resultCode: 0,
          Status: 'CANCELLED',
          error: err && err.message ? err.message : 'Unable to launch UPI application'
        });
      }
      return;
    }

    // Web / Desktop / Mobile Browser launch
    const browserLaunchUrl = Upi.buildBrowserLaunchUrl(standardUri, intentRecord.packageName);
    const ua = (global.navigator && global.navigator.userAgent) || '';
    const isMobileBrowser = /Android|iPhone|iPad|iPod/i.test(ua);

    if (directLinkEl) {
      directLinkEl.setAttribute('href', browserLaunchUrl);
      directLinkEl.textContent = intentRecord.packageName ? `Open ${intentRecord.appName}` : 'Open UPI App';
    }
    if (universalLinkEl) {
      universalLinkEl.setAttribute('href', standardUri);
      universalLinkEl.classList.toggle('is-hidden', !intentRecord.packageName);
    }
    if (qrBoxEl && qrWrapEl) {
      const svgMarkup = Upi.renderPaymentQrSvg(standardUri);
      qrBoxEl.innerHTML = svgMarkup || '';
      qrWrapEl.classList.toggle('is-hidden', !svgMarkup);
    }

    // When no PSP server is configured on Web/Desktop, show instant UTR + Confirm Paid controls alongside Verify
    if (clientConfirmBox) clientConfirmBox.classList.toggle('is-hidden', hasBackendVerifier);
    if (confirmPaidBtn) confirmPaidBtn.classList.toggle('is-hidden', hasBackendVerifier);
    if (manualCheckBtn) manualCheckBtn.classList.toggle('is-hidden', !hasBackendVerifier);

    if (isMobileBrowser) {
      if (spinnerEl) spinnerEl.classList.remove('is-hidden');
      document.getElementById('verifyingTitle').textContent = `Opening ${intentRecord.appName}...`;
      document.getElementById('verifyingSub').textContent = hasBackendVerifier
        ? 'Complete the payment in your UPI app. Returning here will check verification automatically.'
        : 'Complete the payment in your UPI app, then tap "I Paid — Add to Expenses" below to log it.';
      setModalStep('verifying');
      armWebReturnWatcher(intentRecord.orderRef);
      try {
        global.location.href = browserLaunchUrl;
      } catch (_err) {
        // Fallback link and QR stay visible on screen
      }
    } else {
      // Desktop browser: show scannable QR code immediately so user can pay from any phone UPI app
      if (spinnerEl) spinnerEl.classList.add('is-hidden');
      document.getElementById('verifyingTitle').textContent = `Scan QR to Pay ${UI.formatMoney(intentRecord.amount)}`;
      document.getElementById('verifyingSub').textContent = hasBackendVerifier
        ? `Pay ${intentRecord.merchantName} (${intentRecord.merchantUpiId}) on your phone, then click Verify Payment Status.`
        : `Pay ${intentRecord.merchantName} (${intentRecord.merchantUpiId}) on your phone, then tap "I Paid — Add to Expenses".`;
      setModalStep('verifying');
    }
  }

  function armWebReturnWatcher(orderRef) {
    clearWebReturnWatcher();
    let backgrounded = false;

    const handleBrowserReturn = () => {
      if (!scanState.activeIntent || scanState.activeIntent.orderRef !== orderRef || scanState.step !== 'verifying') {
        return;
      }
      clearWebReturnWatcher();
      const vCfg = Verifier.loadVerifierConfig();
      const hasBackendVerifier = Verifier.isValidEndpointUrl(vCfg.verifyEndpointUrl);
      if (hasBackendVerifier) {
        processReturnFromUpi({ appOrderId: orderRef });
        return;
      }

      // On mobile browsers without a PSP webhook, keep the clean confirmation card active
      // instead of flashing an alarming "status unknown" warning screen.
      const intent = scanState.activeIntent;
      const spinnerEl = document.getElementById('verifyingSpinner');
      const clientConfirmBox = document.getElementById('verifyingClientConfirmBox');
      const confirmPaidBtn = document.getElementById('verifyingConfirmPaidBtn');
      const manualCheckBtn = document.getElementById('manualCheckReturnBtn');
      if (spinnerEl) spinnerEl.classList.add('is-hidden');
      if (clientConfirmBox) clientConfirmBox.classList.remove('is-hidden');
      if (confirmPaidBtn) confirmPaidBtn.classList.remove('is-hidden');
      if (manualCheckBtn) manualCheckBtn.classList.add('is-hidden');
      document.getElementById('verifyingTitle').textContent = `Returned from ${intent.appName || 'UPI App'}`;
      document.getElementById('verifyingSub').textContent = `Did your ${UI.formatMoney(intent.amount)} payment to ${intent.merchantName} succeed? Tap "I Paid — Add to Expenses" below to log it.`;
    };

    const onReturn = () => {
      if (document.visibilityState === 'hidden') {
        backgrounded = true;
        return;
      }
      if (backgrounded) {
        handleBrowserReturn();
      }
    };

    const onFocus = () => {
      if (backgrounded) {
        handleBrowserReturn();
      }
    };

    document.addEventListener('visibilitychange', onReturn);
    global.addEventListener('focus', onFocus);

    scanState._cleanupWebWatcher = () => {
      document.removeEventListener('visibilitychange', onReturn);
      global.removeEventListener('focus', onFocus);
    };
  }

  function clearWebReturnWatcher() {
    if (scanState.webReturnTimer) {
      clearTimeout(scanState.webReturnTimer);
      scanState.webReturnTimer = null;
    }
    if (typeof scanState._cleanupWebWatcher === 'function') {
      scanState._cleanupWebWatcher();
      scanState._cleanupWebWatcher = null;
    }
  }

  async function processReturnFromUpi(rawNativePayload) {
    if (scanState.verifyingInFlight || !scanState.activeIntent) return;
    scanState.verifyingInFlight = true;
    clearWebReturnWatcher();

    const intent = scanState.activeIntent;
    const appState = deps.getState();

    try {
      const parsedResult = Upi.parseUpiActivityResponse(rawNativePayload || {});
      scanState.lastIntentResult = parsedResult;

      document.getElementById('verifyingTitle').textContent = 'Verifying Transaction Status';
      document.getElementById('verifyingSub').textContent = 'Checking payment provider confirmation & deduplication checks...';

      const verification = await Verifier.verifyPaymentOutcome({
        intent,
        intentResult: parsedResult
      });

      if (verification.autoSave) {
        await finalizeAndSaveExpense(intent, verification);
      } else {
        Store.upsertUpiIntentRecord(appState.currentUser.email, {
          ...intent,
          status: verification.paymentStatus,
          txnRefId: verification.txnRefId || ''
        });
        showReconcileScreen(intent, verification);
      }
    } finally {
      scanState.verifyingInFlight = false;
    }
  }

  async function finalizeAndSaveExpense(intent, verification) {
    const appState = deps.getState();
    const email = appState.currentUser && appState.currentUser.email;
    if (!email) return;

    const currentBundle = {
      transactions: appState.transactions,
      budgets: appState.budgets,
      activeMonth: appState.activeMonth
    };

    const res = Store.saveIdempotentUpiExpense(email, currentBundle, {
      merchantName: intent.merchantName,
      merchantUpiId: intent.merchantUpiId,
      amount: intent.amount,
      category: intent.category,
      paidAt: new Date().toISOString(),
      appOrderId: intent.orderRef,
      txnRefId: verification.txnRefId || '',
      upiTxnId: verification.upiTxnId || '',
      approvalRefNo: verification.approvalRefNo || '',
      paymentStatus: verification.paymentStatus,
      verificationSource: verification.verificationSource,
      source: intent.source || 'Scan & Pay',
      mcc: intent.mcc,
      notes: intent.note ? `${intent.note} (${intent.merchantUpiId})` : `UPI: ${intent.merchantUpiId}`
    });

    if (!res.ok) {
      UI.showToast(res.error || 'Could not save expense entry', 'error');
      return;
    }

    Store.clearActiveUpiIntent(email);
    Store.markContactPaid(email, intent.merchantUpiId);
    if (global.HasatzContacts && typeof global.HasatzContacts.render === 'function') {
      global.HasatzContacts.render();
    }
    const plugin = Upi.getNativeUpiPlugin();
    if (plugin && typeof plugin.clearPendingLaunchRecovery === 'function') {
      plugin.clearPendingLaunchRecovery().catch(() => {});
    }

    Store.upsertUpiIntentRecord(email, {
      ...intent,
      status: verification.paymentStatus,
      txnRefId: res.transaction.txnRefId || intent.orderRef,
      savedTxId: res.transaction.id
    });

    scanState.activeIntent = null;
    scanState.lastSavedTxId = res.transaction.id;

    deps.syncBundleState(res.bundle);
    deps.renderAll();
    refreshPendingBanner();

    if (res.duplicate) {
      UI.showToast('Transaction already recorded (duplicate prevented)', 'info');
    }

    showSuccessScreen(res.transaction, verification);
  }

  function showSuccessScreen(tx, verification) {
    document.getElementById('successAmountPaid').textContent = UI.formatMoney(tx.amount);
    document.getElementById('successMerchantName').textContent = tx.merchantName || tx.title;
    document.getElementById('successMerchantVpa').textContent = tx.merchantUpiId || '—';
    document.getElementById('successTxnRef').textContent = tx.txnRefId || tx.appOrderId || tx.id;
    document.getElementById('successDateTime').textContent = UI.formatDateTimeDisplay(tx.paidAt, tx.date);

    const pillEl = document.getElementById('successVerificationPill');
    if (pillEl) {
      if (tx.paymentStatus === 'VERIFIED') {
        pillEl.textContent = verification && verification.provider ? `Verified (${verification.provider})` : 'PSP Verified';
        pillEl.className = 'upi-status-pill verified';
      } else if (tx.paymentStatus === 'INTENT_CONFIRMED') {
        pillEl.textContent = 'UPI App Confirmed';
        pillEl.className = 'upi-status-pill intent';
      } else {
        pillEl.textContent = 'Unverified • User Reported';
        pillEl.className = 'upi-status-pill unverified';
      }
    }

    const editCatSelect = document.getElementById('successEditCategorySelect');
    populateCategorySelect(editCatSelect, tx.category);
    setModalStep('success');
  }

  function showReconcileScreen(intent, verification) {
    const bannerEl = document.getElementById('reconcileBanner');
    const titleEl = document.getElementById('reconcileTitle');
    const descEl = document.getElementById('reconcileDesc');
    const statusLabelEl = document.getElementById('reconcileStatusLabel');

    const saveBtnEl = document.getElementById('reconcileManualSaveBtn');
    const status = (verification && verification.paymentStatus) || 'UNKNOWN';
    if (bannerEl) {
      bannerEl.className = `pay-reconcile-banner ${status.toLowerCase()}`;
    }

    if (status === 'FAILED') {
      titleEl.textContent = 'Payment Failed';
      descEl.textContent = verification.message || 'Your payment failed in the UPI app. No expense was added to Hasatz.';
      statusLabelEl.textContent = 'Failed (Not Saved)';
      if (saveBtnEl) saveBtnEl.textContent = 'I Paid — Record Manually';
    } else if (status === 'CANCELLED') {
      titleEl.textContent = 'Payment Cancelled';
      descEl.textContent = 'You cancelled or exited the UPI flow before authorizing. No expense was recorded.';
      statusLabelEl.textContent = 'Cancelled (Not Saved)';
      if (saveBtnEl) saveBtnEl.textContent = 'Yes, I Paid — Save Expense';
    } else if (status === 'PENDING') {
      titleEl.textContent = 'Payment Pending Bank Confirmation';
      descEl.textContent = 'Payment is submitted/pending at your bank. Refresh once confirmed, or confirm manually if debited.';
      statusLabelEl.textContent = 'Pending (Not Saved)';
      if (saveBtnEl) saveBtnEl.textContent = 'Yes, I Paid — Save Expense';
    } else {
      titleEl.textContent = 'Confirm Your UPI Payment';
      descEl.textContent = `Did your ${UI.formatMoney(intent.amount)} payment to ${intent.merchantName} succeed in your UPI app? Tap below to save it to Hasatz Expenses.`;
      statusLabelEl.textContent = 'Awaiting Your Confirmation';
      if (saveBtnEl) saveBtnEl.textContent = 'Yes, I Paid — Add to Expenses';
    }

    document.getElementById('reconcileMerchantName').textContent = `${intent.merchantName} (${intent.merchantUpiId})`;
    document.getElementById('reconcileAmount').textContent = UI.formatMoney(intent.amount);
    document.getElementById('reconcileOrderRef').textContent = intent.orderRef;
    const utrInput = document.getElementById('reconcileManualUtrInput');
    if (utrInput) {
      utrInput.value = (verification && verification.txnRefId) || '';
    }

    refreshPendingBanner();
    setModalStep('reconcile');
  }

  /* ------------------------------------------------------------------------
     Reconciliation Actions, Recovery & Lifecycle Listeners
     ------------------------------------------------------------------------ */
  async function handleReconcileRefresh() {
    if (!scanState.activeIntent) return;
    setModalStep('verifying');
    document.getElementById('verifyingTitle').textContent = 'Refreshing Payment Status';
    document.getElementById('verifyingSub').textContent = 'Checking configured payment verification provider...';

    const verification = await Verifier.verifyPaymentOutcome({
      intent: scanState.activeIntent,
      intentResult: scanState.lastIntentResult
    });

    if (verification.autoSave) {
      await finalizeAndSaveExpense(scanState.activeIntent, verification);
    } else {
      showReconcileScreen(scanState.activeIntent, verification);
      UI.showToast(verification.message || 'Status still unverified', 'info');
    }
  }

  async function handleReconcileManualSave() {
    if (!scanState.activeIntent) return;
    const utrVal = (document.getElementById('reconcileManualUtrInput').value || '').trim();
    const intent = scanState.activeIntent;

    await finalizeAndSaveExpense(intent, {
      paymentStatus: C.UPI_CONSTANTS.PAYMENT_STATUS.USER_REPORTED_PAID,
      verificationSource: 'user_manual',
      txnRefId: utrVal,
      upiTxnId: '',
      approvalRefNo: utrVal
    });
  }

  function handleReconcileRetry() {
    if (!scanState.activeIntent || !scanState.currentQr) {
      if (scanState.activeIntent) {
        const recoveredQr = Upi.createManualUpiPayload({
          merchantUpiId: scanState.activeIntent.merchantUpiId,
          merchantName: scanState.activeIntent.merchantName,
          amount: scanState.activeIntent.amount,
          note: scanState.activeIntent.note
        });
        if (recoveredQr.ok) {
          recoveredQr.data.suggestedCategory = scanState.activeIntent.category || recoveredQr.data.suggestedCategory;
          proceedToConfirmStep(recoveredQr.data);
          return;
        }
      }
      setModalStep('scan');
      startCameraScanner();
      return;
    }

    proceedToConfirmStep(scanState.currentQr);
  }

  function dismissPendingIntent() {
    const appState = deps.getState();
    if (appState.currentUser) {
      Store.clearActiveUpiIntent(appState.currentUser.email);
    }
    const plugin = Upi.getNativeUpiPlugin();
    if (plugin && typeof plugin.clearPendingLaunchRecovery === 'function') {
      plugin.clearPendingLaunchRecovery().catch(() => {});
    }
    scanState.activeIntent = null;
    refreshPendingBanner();
    closeScanPayModal();
  }

  function refreshPendingBanner() {
    const banner = document.getElementById('pendingUpiAlertBanner');
    if (!banner || !deps) return;
    const appState = deps.getState();
    if (!appState.currentUser) {
      banner.classList.add('is-hidden');
      return;
    }

    const pending = Store.getActiveUpiIntent(appState.currentUser.email);
    if (!pending) {
      banner.classList.add('is-hidden');
      return;
    }

    // Ignore if already saved idempotently
    const alreadySaved = Store.findDuplicateUpiTransaction(appState.transactions, { appOrderId: pending.orderRef });
    if (alreadySaved) {
      Store.clearActiveUpiIntent(appState.currentUser.email);
      banner.classList.add('is-hidden');
      return;
    }

    document.getElementById('pendingUpiBannerTitle').textContent = `Confirm ₹${Number(pending.amount).toFixed(2)} to ${pending.merchantName}`;
    document.getElementById('pendingUpiBannerSub').textContent = `Order Ref: ${pending.orderRef} • Tap to verify or reconcile status`;
    banner.classList.remove('is-hidden');
  }

  function openPendingReconcileFromBanner() {
    const appState = deps.getState();
    if (!appState.currentUser) return;
    const pending = Store.getActiveUpiIntent(appState.currentUser.email);
    if (!pending) {
      refreshPendingBanner();
      return;
    }

    scanState.activeIntent = pending;
    const modal = document.getElementById('scanPayModalBackdrop');
    if (modal) {
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
    }
    showReconcileScreen(pending, {
      paymentStatus: pending.status === 'PENDING' ? 'PENDING' : 'UNKNOWN',
      message: 'Payment status unknown — confirm transaction'
    });
  }

  function bindNativePluginListeners() {
    if (scanState.nativeListenersBound) return;
    const plugin = Upi.getNativeUpiPlugin();
    if (!plugin || typeof plugin.addListener !== 'function') return;

    scanState.nativeListenersBound = true;

    plugin.addListener('upiPaymentResult', (payload) => {
      if (scanState.activeIntent && scanState.step === 'verifying') {
        processReturnFromUpi(payload);
      }
    });

    plugin.addListener('upiHostResumed', (info) => {
      // Give ActivityResult 600ms to arrive first; if UPI app exited silently without ActivityResult, move cleanly to UNKNOWN verification
      setTimeout(() => {
        if (
          scanState.activeIntent &&
          scanState.step === 'verifying' &&
          !scanState.verifyingInFlight &&
          (!info || !info.appOrderId || info.appOrderId === scanState.activeIntent.orderRef)
        ) {
          processReturnFromUpi({ appOrderId: scanState.activeIntent.orderRef });
        }
      }, 600);
    });
  }

  /* ------------------------------------------------------------------------
     Modal Open / Close & Event Binding
     ------------------------------------------------------------------------ */
  function openScanPayModal(initialManualMode) {
    const appState = deps.getState();
    if (!appState.currentUser) return;

    bindNativePluginListeners();

    const modal = document.getElementById('scanPayModalBackdrop');
    if (!modal) return;
    modal.setAttribute('data-popup-kind', 'scan-pay');
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');

    setModalStep('scan');
    if (initialManualMode) {
      toggleManualUpiMode(true);
    } else {
      const camSec = document.getElementById('scanCameraSection');
      const manForm = document.getElementById('manualUpiForm');
      if (manForm) manForm.classList.add('is-hidden');
      if (camSec) camSec.classList.remove('is-hidden');
      startCameraScanner();
    }
  }

  function closeScanPayModal() {
    stopCameraStream();
    clearWebReturnWatcher();
    const modal = document.getElementById('scanPayModalBackdrop');
    if (modal) {
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  function syncVerifierSettingsUI() {
    const cfg = Verifier.loadVerifierConfig();
    const input = document.getElementById('verifierEndpointInput');
    const badge = document.getElementById('verifierModeBadge');
    if (input) input.value = cfg.verifyEndpointUrl || '';
    if (badge) {
      const active = Verifier.isValidEndpointUrl(cfg.verifyEndpointUrl);
      badge.textContent = active ? 'PSP Backend Connected' : 'Client Intent Mode';
      badge.className = `kpi-pill ${active ? 'positive' : 'neutral'}`;
    }
  }

  function bindScanPayEvents() {
    const openBtn = document.getElementById('openScanPayBtn');
    if (openBtn) {
      openBtn.addEventListener('click', () => openScanPayModal(false));
    }

    const closeBtn = document.getElementById('closeScanPayModalBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeScanPayModal);

    const backdrop = document.getElementById('scanPayModalBackdrop');
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target.id === 'scanPayModalBackdrop') closeScanPayModal();
      });
    }

    const retryCamBtn = document.getElementById('retryCameraBtn');
    if (retryCamBtn) retryCamBtn.addEventListener('click', startCameraScanner);

    const settingsBtn = document.getElementById('openAndroidSettingsBtn');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', () => {
        const plugin = Upi.getNativeUpiPlugin();
        if (plugin) plugin.openAppSettings();
      });
    }

    const torchBtn = document.getElementById('scanTorchBtn');
    if (torchBtn) {
      torchBtn.addEventListener('click', async () => {
        if (!scanState.cameraStream) return;
        const track = scanState.cameraStream.getVideoTracks()[0];
        if (!track || typeof track.applyConstraints !== 'function') return;
        scanState.torchEnabled = !scanState.torchEnabled;
        try {
          await track.applyConstraints({ advanced: [{ torch: scanState.torchEnabled }] });
          torchBtn.classList.toggle('active', scanState.torchEnabled);
        } catch (_err) {
          scanState.torchEnabled = false;
        }
      });
    }

    const fileInput = document.getElementById('scanQrFileInput');
    if (fileInput) fileInput.addEventListener('change', handleQrImageUpload);

    const toggleManualBtn = document.getElementById('toggleManualUpiBtn');
    if (toggleManualBtn) toggleManualBtn.addEventListener('click', () => toggleManualUpiMode(true));

    const backToCamBtn = document.getElementById('backToCameraBtn');
    if (backToCamBtn) backToCamBtn.addEventListener('click', () => toggleManualUpiMode(false));

    const manualForm = document.getElementById('manualUpiForm');
    if (manualForm) manualForm.addEventListener('submit', handleManualUpiSubmit);

    const rescanBtn = document.getElementById('rescanQrBtn');
    if (rescanBtn) {
      rescanBtn.addEventListener('click', () => {
        setModalStep('scan');
        startCameraScanner();
      });
    }

    const cancelConfirmBtn = document.getElementById('cancelConfirmPayBtn');
    if (cancelConfirmBtn) {
      cancelConfirmBtn.addEventListener('click', () => {
        setModalStep('scan');
        startCameraScanner();
      });
    }

    const payAmountInput = document.getElementById('payAmountInput');
    if (payAmountInput) {
      payAmountInput.addEventListener('input', (e) => {
        syncPayAmountChips(e.target.value);
        updatePayButtonLabel();
      });
    }

    const payAmountChips = document.getElementById('payAmountChips');
    if (payAmountChips) {
      payAmountChips.addEventListener('click', (e) => {
        const chip = e.target.closest('.quick-amt-chip[data-pay-amt]');
        if (!chip) return;
        const val = chip.getAttribute('data-pay-amt');
        if (payAmountInput) payAmountInput.value = val;
        syncPayAmountChips(val);
        updatePayButtonLabel();
      });
    }

    const upiAppsGrid = document.getElementById('upiAppsGrid');
    if (upiAppsGrid) {
      upiAppsGrid.addEventListener('click', (e) => {
        const chip = e.target.closest('.upi-app-chip');
        if (!chip) return;
        const pkg = chip.getAttribute('data-pkg') || '';
        const matched = scanState.installedApps.find((a) => (a.packageName || '') === pkg);
        if (matched) {
          scanState.selectedApp = matched;
          upiAppsGrid.querySelectorAll('.upi-app-chip').forEach((b) => {
            b.classList.toggle('active', (b.getAttribute('data-pkg') || '') === pkg);
          });
          updatePayButtonLabel();
        }
      });
    }

    const launchBtn = document.getElementById('launchUpiPayBtn');
    if (launchBtn) launchBtn.addEventListener('click', launchSelectedUpiPayment);

    const manualCheckBtn = document.getElementById('manualCheckReturnBtn');
    if (manualCheckBtn) {
      manualCheckBtn.addEventListener('click', () => {
        if (scanState.activeIntent) {
          processReturnFromUpi({ appOrderId: scanState.activeIntent.orderRef });
        }
      });
    }

    const confirmPaidBtn = document.getElementById('verifyingConfirmPaidBtn');
    if (confirmPaidBtn) {
      confirmPaidBtn.addEventListener('click', async () => {
        if (!scanState.activeIntent) return;
        const utrVal = (document.getElementById('verifyingUtrInput').value || '').trim();
        await finalizeAndSaveExpense(scanState.activeIntent, {
          paymentStatus: C.UPI_CONSTANTS.PAYMENT_STATUS.USER_REPORTED_PAID,
          verificationSource: 'user_manual',
          txnRefId: utrVal,
          upiTxnId: '',
          approvalRefNo: utrVal
        });
      });
    }

    const verifyingCancelBtn = document.getElementById('verifyingCancelBtn');
    if (verifyingCancelBtn) {
      verifyingCancelBtn.addEventListener('click', () => {
        if (!scanState.activeIntent) {
          closeScanPayModal();
          return;
        }
        clearWebReturnWatcher();
        showReconcileScreen(scanState.activeIntent, {
          paymentStatus: C.UPI_CONSTANTS.PAYMENT_STATUS.CANCELLED,
          message: 'Payment was cancelled or did not complete.'
        });
      });
    }

    const copyLinkBtn = document.getElementById('copyUpiLinkBtn');
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener('click', async () => {
        if (!scanState.activeIntent || !scanState.activeIntent.upiUri) return;
        try {
          if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
            await global.navigator.clipboard.writeText(scanState.activeIntent.upiUri);
            UI.showToast('UPI payment link copied', 'success');
          } else {
            UI.showToast(scanState.activeIntent.upiUri, 'info');
          }
        } catch (_err) {
          UI.showToast('Copy failed — scan the QR code above', 'warning');
        }
      });
    }

    const editCatSelect = document.getElementById('successEditCategorySelect');
    if (editCatSelect) {
      editCatSelect.addEventListener('change', (e) => {
        const appState = deps.getState();
        if (!scanState.lastSavedTxId) return;
        const tx = appState.transactions.find((t) => t.id === scanState.lastSavedTxId);
        if (tx) {
          tx.category = e.target.value;
          deps.persistBundle();
          deps.renderAll();
          UI.showToast(`Category updated to ${tx.category}`, 'success');
        }
      });
    }

    const viewExpenseBtn = document.getElementById('successViewExpenseBtn');
    if (viewExpenseBtn) {
      viewExpenseBtn.addEventListener('click', () => {
        closeScanPayModal();
        deps.switchView('transactions');
      });
    }

    const viewDashBtn = document.getElementById('successViewDashboardBtn');
    if (viewDashBtn) {
      viewDashBtn.addEventListener('click', () => {
        closeScanPayModal();
        deps.switchView('dashboard');
      });
    }

    const doneBtn = document.getElementById('successDoneBtn');
    if (doneBtn) doneBtn.addEventListener('click', closeScanPayModal);

    const recRefreshBtn = document.getElementById('reconcileRefreshBtn');
    if (recRefreshBtn) recRefreshBtn.addEventListener('click', handleReconcileRefresh);

    const recRetryBtn = document.getElementById('reconcileRetryBtn');
    if (recRetryBtn) recRetryBtn.addEventListener('click', handleReconcileRetry);

    const recSaveBtn = document.getElementById('reconcileManualSaveBtn');
    if (recSaveBtn) recSaveBtn.addEventListener('click', handleReconcileManualSave);

    const recDismissBtn = document.getElementById('reconcileDismissBtn');
    if (recDismissBtn) recDismissBtn.addEventListener('click', dismissPendingIntent);

    const bannerBtn = document.getElementById('reconcilePendingBannerBtn');
    if (bannerBtn) bannerBtn.addEventListener('click', openPendingReconcileFromBanner);

    const saveVerifierBtn = document.getElementById('saveVerifierBtn');
    if (saveVerifierBtn) {
      saveVerifierBtn.addEventListener('click', () => {
        const urlVal = document.getElementById('verifierEndpointInput').value.trim();
        const saved = Verifier.saveVerifierConfig({ verifyEndpointUrl: urlVal });
        if (!saved.ok) {
          UI.showToast(saved.error, 'error');
          return;
        }
        syncVerifierSettingsUI();
        UI.showToast(
          saved.config.verifyEndpointUrl ? 'PSP verification backend URL saved' : 'Switched to Client Intent Mode',
          'success'
        );
      });
    }
  }

  function init(appDeps) {
    deps = appDeps;
    bindScanPayEvents();
    syncVerifierSettingsUI();
  }

  function onUserUnlocked() {
    bindNativePluginListeners();
    refreshPendingBanner();
  }

  function startPaymentForRecipient({ merchantName, merchantUpiId, note, category, source }) {
    const appState = deps && deps.getState();
    if (!appState || !appState.currentUser) return;

    const payloadRes = Upi.createManualUpiPayload({
      merchantUpiId,
      merchantName,
      note: note || ''
    });
    if (!payloadRes.ok) {
      UI.showToast(payloadRes.error || 'Invalid contact UPI ID', 'error');
      return;
    }

    payloadRes.data.source = source || 'Send to Contact';
    if (category) {
      payloadRes.data.suggestedCategory = category;
    }

    bindNativePluginListeners();
    const modal = document.getElementById('scanPayModalBackdrop');
    if (modal) {
      modal.setAttribute('data-popup-kind', 'send-contact');
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
    }
    proceedToConfirmStep(payloadRes.data);
  }

  global.HasatzScanPay = {
    init,
    openScanPayModal,
    closeScanPayModal,
    startPaymentForRecipient,
    onUserUnlocked,
    refreshPendingBanner
  };
})(window);
