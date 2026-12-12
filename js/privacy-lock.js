/* ==========================================================================
   HASATZ EXPENSE - Fingerprint / Biometric & Privacy Password App Lock
   Supports:
     1. Native Android BiometricPrompt (HasatzUpi Capacitor plugin)
     2. WebAuthn Platform Biometrics (Touch ID / Windows Hello / Android Chrome)
     3. Per-user salted SHA-256 Privacy Password / PIN (never stored plain text)
   ========================================================================== */

(function (global) {
  'use strict';

  const KEY_PREFIX = 'hasatz_expense_v2_privacy_lock_';
  const RESUME_LOCK_GRACE_MS = 2500;
  const MAX_FAILED_ATTEMPTS = 5;
  const LOCKOUT_MS = 15000;

  let deps = {
    getCurrentUser: () => null,
    shouldSuppressResumeLock: () => false,
    onUnlocked: () => {},
    onSignOutRequested: () => {}
  };

  let isLocked = false;
  let hiddenAtMs = 0;
  let failedAttempts = 0;
  let lockedUntilMs = 0;
  let suppressAutoBioOnce = false;
  let setupModalBusy = false;

  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function storageKey(email) {
    return `${KEY_PREFIX}${normalizeEmail(email)}`;
  }

  function getDefaultConfig() {
    return {
      enabled: false,
      biometricEnabled: false,
      webauthnCredentialId: '',
      pinHash: '',
      isNumericPin: true,
      lockOnResume: true,
      updatedAt: ''
    };
  }

  function loadConfig(email) {
    const clean = normalizeEmail(email);
    if (!clean || typeof localStorage === 'undefined') return getDefaultConfig();
    try {
      const raw = localStorage.getItem(storageKey(clean));
      if (!raw) return getDefaultConfig();
      const parsed = JSON.parse(raw);
      return {
        ...getDefaultConfig(),
        ...(parsed || {})
      };
    } catch (_err) {
      return getDefaultConfig();
    }
  }

  function saveConfig(email, cfg) {
    const clean = normalizeEmail(email);
    if (!clean || typeof localStorage === 'undefined') return getDefaultConfig();
    const next = {
      ...getDefaultConfig(),
      ...(cfg || {}),
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem(storageKey(clean), JSON.stringify(next));
    return next;
  }

  function validatePrivacySecret(secret) {
    const str = String(secret || '');
    if (str.length < 4) {
      return { ok: false, error: 'Privacy password / PIN must be at least 4 characters.' };
    }
    if (str.length > 20) {
      return { ok: false, error: 'Privacy password cannot exceed 20 characters.' };
    }
    if (/\s/.test(str)) {
      return { ok: false, error: 'Privacy password cannot contain spaces.' };
    }
    return { ok: true, isNumeric: /^\d+$/.test(str) };
  }

  function bytesToHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function randomBytes(len) {
    const arr = new Uint8Array(len);
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      global.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < len; i += 1) arr[i] = Math.floor(Math.random() * 256);
    }
    return arr;
  }

  function bufferToBase64Url(buf) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlToUint8(b64u) {
    const padded = String(b64u).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(b64u).length + 3) % 4);
    const raw = atob(padded);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function sha256Hex(text) {
    if (global.crypto && global.crypto.subtle) {
      const data = new TextEncoder().encode(text);
      const digest = await global.crypto.subtle.digest('SHA-256', data);
      return bytesToHex(new Uint8Array(digest));
    }
    if (typeof require === 'function') {
      return require('crypto').createHash('sha256').update(text).digest('hex');
    }
    throw new Error('Secure WebCrypto hashing is unavailable in this environment.');
  }

  async function hashPrivacySecret(secret, existingSalt) {
    const salt = existingSalt || bytesToHex(randomBytes(16));
    const digest = await sha256Hex(`${salt}:${String(secret)}`);
    return `pin:${salt}:${digest}`;
  }

  async function verifyPrivacySecret(secret, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') return false;
    const parts = storedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'pin') return false;
    const [, salt, expectedHex] = parts;
    const candidateHex = await sha256Hex(`${salt}:${String(secret)}`);
    if (candidateHex.length !== expectedHex.length) return false;
    let diff = 0;
    for (let i = 0; i < candidateHex.length; i += 1) {
      diff |= candidateHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
    }
    return diff === 0;
  }

  function getNativePlugin() {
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

  async function checkBiometricAvailability() {
    const plugin = getNativePlugin();
    if (plugin && typeof plugin.canUseBiometric === 'function') {
      try {
        const res = await plugin.canUseBiometric();
        return {
          available: Boolean(res && res.available),
          platform: 'android',
          mode: (res && res.mode) || 'biometric',
          reason: (res && res.reason) || ''
        };
      } catch (err) {
        return { available: false, platform: 'android', reason: err.message || 'Biometric unavailable' };
      }
    }

    const isSecure = typeof window !== 'undefined' && (window.isSecureContext || location.hostname === 'localhost');
    if (
      isSecure &&
      global.PublicKeyCredential &&
      typeof global.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      try {
        const ok = await global.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        return {
          available: Boolean(ok),
          platform: 'webauthn',
          mode: ok ? 'platform' : 'none',
          reason: ok ? '' : 'Device fingerprint / Windows Hello is not enrolled on this browser.'
        };
      } catch (_err) {
        return { available: false, platform: 'webauthn', reason: 'Platform biometric check failed.' };
      }
    }

    return {
      available: false,
      platform: 'none',
      reason: 'Use Privacy Password (biometrics require HTTPS, localhost, or Android app).'
    };
  }

  async function enrollBiometricForUser(user) {
    const cap = await checkBiometricAvailability();
    if (!cap.available) {
      return { ok: false, error: cap.reason || 'Fingerprint hardware is not available on this device.' };
    }

    if (cap.platform === 'android') {
      const plugin = getNativePlugin();
      const res = await plugin.authenticateBiometric({
        title: 'Enable Fingerprint Lock',
        subtitle: 'Scan your fingerprint to protect HASATZ EXPENSE',
        negativeText: 'Cancel'
      });
      if (!res || !res.authenticated) {
        return { ok: false, error: (res && res.error) || 'Fingerprint verification was cancelled.' };
      }
      return { ok: true, webauthnCredentialId: '' };
    }

    // WebAuthn Platform Credential Registration
    try {
      const userIdBytes = new TextEncoder().encode(normalizeEmail(user.email)).slice(0, 32);
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge: randomBytes(32),
          rp: { name: 'HASATZ EXPENSE' },
          user: {
            id: userIdBytes,
            name: user.email,
            displayName: user.name || user.email
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 }
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required'
          },
          timeout: 60000
        }
      });
      if (!cred || !cred.rawId) {
        return { ok: false, error: 'Fingerprint enrollment did not complete.' };
      }
      return { ok: true, webauthnCredentialId: bufferToBase64Url(cred.rawId) };
    } catch (err) {
      return {
        ok: false,
        error: err && err.name === 'NotAllowedError'
          ? 'Fingerprint verification cancelled or timed out.'
          : (err && err.message) || 'Unable to register device biometric.'
      };
    }
  }

  async function verifyBiometricForUser(email) {
    const cfg = loadConfig(email);
    const plugin = getNativePlugin();

    if (plugin && typeof plugin.authenticateBiometric === 'function') {
      try {
        const res = await plugin.authenticateBiometric({
          title: 'Unlock HASATZ EXPENSE',
          subtitle: 'Verify your fingerprint to view your expenses',
          negativeText: 'Use Privacy Password'
        });
        if (res && res.authenticated) return { ok: true };
        return { ok: false, cancelled: Boolean(res && res.cancelled), error: (res && res.error) || 'Verification cancelled.' };
      } catch (err) {
        return { ok: false, error: err.message || 'Biometric unlock failed.' };
      }
    }

    if (global.navigator && global.navigator.credentials && cfg.webauthnCredentialId) {
      try {
        const assertion = await global.navigator.credentials.get({
          publicKey: {
            challenge: randomBytes(32),
            allowCredentials: [
              {
                id: base64UrlToUint8(cfg.webauthnCredentialId),
                type: 'public-key'
              }
            ],
            userVerification: 'required',
            timeout: 60000
          }
        });
        return assertion ? { ok: true } : { ok: false, error: 'Biometric assertion failed.' };
      } catch (err) {
        return {
          ok: false,
          cancelled: err && err.name === 'NotAllowedError',
          error: 'Fingerprint prompt dismissed. Enter your Privacy Password below.'
        };
      }
    }

    return { ok: false, error: 'Fingerprint is not enrolled on this browser. Enter your Privacy Password.' };
  }

  function shouldLockBeforeOpen(email) {
    const cfg = loadConfig(email);
    return Boolean(cfg.enabled && (cfg.pinHash || cfg.biometricEnabled));
  }

  function setLockError(msg) {
    const errEl = document.getElementById('privacyLockError');
    if (errEl) {
      errEl.textContent = msg || '';
      errEl.classList.toggle('visible', Boolean(msg));
    }
  }

  function renderPinInputUi(cfg) {
    const input = document.getElementById('privacyLockPinInput');
    const keypad = document.getElementById('privacyLockKeypad');
    const bioBtn = document.getElementById('privacyLockBioBtn');
    const toggleBtn = document.getElementById('privacyLockTogglePass');
    const user = deps.getCurrentUser();
    const emailEl = document.getElementById('privacyLockUserEmail');

    if (emailEl && user) {
      emailEl.textContent = user.name ? `${user.name} (${user.email})` : user.email;
    }

    if (input) {
      input.value = '';
      input.type = 'password';
      input.inputMode = cfg.isNumericPin ? 'numeric' : 'text';
      input.placeholder = cfg.isNumericPin ? 'Enter 4-6 digit PIN' : 'Enter privacy password';
    }
    if (toggleBtn) {
      const eyeOpen = toggleBtn.querySelector('.eye-open');
      const eyeClosed = toggleBtn.querySelector('.eye-closed');
      if (eyeOpen) eyeOpen.classList.remove('is-hidden');
      if (eyeClosed) eyeClosed.classList.add('is-hidden');
    }
    if (keypad) {
      keypad.classList.toggle('is-hidden', cfg.pinHash ? !cfg.isNumericPin : true);
    }
    if (bioBtn) {
      bioBtn.classList.toggle('is-hidden', !cfg.biometricEnabled);
    }
  }

  function lockNow({ skipAutoBiometric = false } = {}) {
    const user = deps.getCurrentUser();
    if (!user) return false;
    const cfg = loadConfig(user.email);
    if (!cfg.enabled) return false;

    isLocked = true;
    const overlay = document.getElementById('privacyLockOverlay');
    const appShell = document.getElementById('appShell');
    if (appShell) appShell.classList.add('is-locked-blur');
    if (overlay) {
      overlay.classList.remove('is-hidden');
      overlay.setAttribute('aria-hidden', 'false');
    }

    setLockError('');
    renderPinInputUi(cfg);

    if (cfg.biometricEnabled && !skipAutoBiometric && !suppressAutoBioOnce) {
      setTimeout(() => {
        if (isLocked) triggerBiometricUnlock();
      }, 120);
    } else {
      const input = document.getElementById('privacyLockPinInput');
      if (input) setTimeout(() => input.focus(), 80);
    }
    suppressAutoBioOnce = false;
    return true;
  }

  function completeUnlock() {
    isLocked = false;
    failedAttempts = 0;
    lockedUntilMs = 0;
    setLockError('');

    const overlay = document.getElementById('privacyLockOverlay');
    const appShell = document.getElementById('appShell');
    const pinInput = document.getElementById('privacyLockPinInput');
    if (pinInput) pinInput.value = '';
    if (overlay) {
      overlay.classList.add('is-hidden');
      overlay.setAttribute('aria-hidden', 'true');
    }
    if (appShell) appShell.classList.remove('is-locked-blur');

    deps.onUnlocked();
  }

  async function triggerBiometricUnlock() {
    const user = deps.getCurrentUser();
    if (!user || !isLocked) return;
    const bioBtn = document.getElementById('privacyLockBioBtn');
    if (bioBtn) bioBtn.classList.add('is-scanning');
    setLockError('');

    const res = await verifyBiometricForUser(user.email);
    if (bioBtn) bioBtn.classList.remove('is-scanning');

    if (res.ok) {
      completeUnlock();
    } else {
      setLockError(res.error || 'Fingerprint cancelled. Enter your Privacy Password.');
      const input = document.getElementById('privacyLockPinInput');
      if (input) input.focus();
    }
  }

  async function handlePinSubmit(e) {
    if (e) e.preventDefault();
    const user = deps.getCurrentUser();
    if (!user) return;

    const now = Date.now();
    if (lockedUntilMs > now) {
      const sec = Math.ceil((lockedUntilMs - now) / 1000);
      setLockError(`Too many wrong attempts. Try again in ${sec}s.`);
      return;
    }

    const cfg = loadConfig(user.email);
    const input = document.getElementById('privacyLockPinInput');
    const entered = input ? input.value : '';
    if (!entered) {
      setLockError('Please enter your privacy password or PIN.');
      return;
    }

    const matched = await verifyPrivacySecret(entered, cfg.pinHash);
    if (!matched) {
      failedAttempts += 1;
      if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
        lockedUntilMs = Date.now() + LOCKOUT_MS;
        failedAttempts = 0;
        setLockError('Too many incorrect tries. Locked for 15 seconds.');
      } else {
        setLockError(`Incorrect privacy password (${MAX_FAILED_ATTEMPTS - failedAttempts} tries left).`);
      }
      if (input) {
        input.value = '';
        input.focus();
      }
      return;
    }

    completeUnlock();
  }

  /* ------------------------------------------------------------------------
     Setup Modal & Settings Controls
     ------------------------------------------------------------------------ */
  async function syncSettingsUI() {
    const user = deps.getCurrentUser();
    const badge = document.getElementById('privacyLockStatusBadge');
    const summary = document.getElementById('privacyLockStatusDesc');
    const configureBtn = document.getElementById('configurePrivacyLockBtn');
    const bioRow = document.getElementById('privacyLockBioSettingRow');
    const bioToggle = document.getElementById('privacyBioToggleBtn');
    const resumeRow = document.getElementById('privacyLockResumeRow');
    const resumeSelect = document.getElementById('privacyResumeLockSelect');
    const lockNowBtn = document.getElementById('privacyLockNowBtn');
    const homeShieldBtn = document.getElementById('homePrivacyLockBtn');

    if (!user) {
      if (homeShieldBtn) homeShieldBtn.classList.add('is-hidden');
      return;
    }

    const cfg = loadConfig(user.email);
    const bioCap = await checkBiometricAvailability();

    if (badge) {
      badge.textContent = cfg.enabled ? (cfg.biometricEnabled ? 'Fingerprint + PIN On' : 'Privacy PIN On') : 'Off';
      badge.className = `kpi-pill ${cfg.enabled ? 'positive' : 'neutral'}`;
    }
    if (summary) {
      summary.textContent = cfg.enabled
        ? 'App requires your Privacy Password or Fingerprint before opening.'
        : 'Protect your expenses with a Privacy Password & Fingerprint before app opens.';
    }
    if (configureBtn) {
      configureBtn.textContent = cfg.enabled ? 'Change / Disable' : 'Set Privacy Lock';
    }
    if (lockNowBtn) {
      lockNowBtn.classList.toggle('is-hidden', !cfg.enabled);
    }
    if (bioRow && bioToggle) {
      bioRow.classList.toggle('is-hidden', !cfg.enabled);
      bioToggle.textContent = cfg.biometricEnabled ? 'Disable Fingerprint' : 'Enable Fingerprint';
      bioToggle.disabled = !cfg.biometricEnabled && !bioCap.available;
      const bioHelp = document.getElementById('privacyBioCapabilityText');
      if (bioHelp) {
        bioHelp.textContent = cfg.biometricEnabled
          ? 'Device fingerprint / biometric prompt active before open.'
          : (bioCap.available ? 'Hardware fingerprint / biometric available on this device.' : bioCap.reason);
      }
    }
    if (resumeRow && resumeSelect) {
      resumeRow.classList.toggle('is-hidden', !cfg.enabled);
      resumeSelect.value = cfg.lockOnResume ? 'on' : 'off';
    }
    if (homeShieldBtn) {
      homeShieldBtn.classList.remove('is-hidden');
      homeShieldBtn.classList.toggle('is-armed', Boolean(cfg.enabled));
      homeShieldBtn.title = cfg.enabled ? 'Lock app now' : 'Set up Fingerprint / Privacy Password';
    }
  }

  async function openSetupModal() {
    const user = deps.getCurrentUser();
    if (!user) return;
    const cfg = loadConfig(user.email);
    const bioCap = await checkBiometricAvailability();

    const backdrop = document.getElementById('privacySetupModalBackdrop');
    const titleEl = document.getElementById('privacySetupModalTitle');
    const pinInput = document.getElementById('privacySetupPinInput');
    const confirmInput = document.getElementById('privacySetupConfirmInput');
    const bioCheck = document.getElementById('privacySetupBioCheckbox');
    const bioHint = document.getElementById('privacySetupBioHint');
    const disableBtn = document.getElementById('privacySetupDisableBtn');
    const errEl = document.getElementById('privacySetupError');

    if (errEl) errEl.textContent = '';
    if (pinInput) pinInput.value = '';
    if (confirmInput) confirmInput.value = '';
    if (titleEl) titleEl.textContent = cfg.enabled ? 'Update App Lock' : 'Enable Fingerprint & Privacy Lock';
    if (disableBtn) disableBtn.classList.toggle('is-hidden', !cfg.enabled);

    if (bioCheck) {
      bioCheck.disabled = !bioCap.available;
      bioCheck.checked = Boolean(cfg.enabled ? cfg.biometricEnabled : bioCap.available);
    }
    if (bioHint) {
      bioHint.textContent = bioCap.available
        ? 'Use device fingerprint / Touch ID / Windows Hello alongside your Privacy Password'
        : bioCap.reason;
    }

    if (backdrop) {
      backdrop.classList.add('open');
      backdrop.setAttribute('aria-hidden', 'false');
    }
    if (pinInput) setTimeout(() => pinInput.focus(), 80);
  }

  function closeSetupModal() {
    const backdrop = document.getElementById('privacySetupModalBackdrop');
    if (backdrop) {
      backdrop.classList.remove('open');
      backdrop.setAttribute('aria-hidden', 'true');
    }
  }

  async function handleSetupSubmit(e) {
    e.preventDefault();
    if (setupModalBusy) return;
    const user = deps.getCurrentUser();
    if (!user) return;

    const pinVal = document.getElementById('privacySetupPinInput').value;
    const confirmVal = document.getElementById('privacySetupConfirmInput').value;
    const wantBio = Boolean(document.getElementById('privacySetupBioCheckbox').checked);
    const errEl = document.getElementById('privacySetupError');
    if (errEl) errEl.textContent = '';

    const check = validatePrivacySecret(pinVal);
    if (!check.ok) {
      if (errEl) errEl.textContent = check.error;
      return;
    }
    if (pinVal !== confirmVal) {
      if (errEl) errEl.textContent = 'Privacy passwords do not match.';
      return;
    }

    setupModalBusy = true;
    try {
      const existing = loadConfig(user.email);
      let webauthnCredentialId = existing.webauthnCredentialId || '';
      let biometricEnabled = false;

      if (wantBio) {
        const enroll = await enrollBiometricForUser(user);
        if (!enroll.ok) {
          if (errEl) errEl.textContent = enroll.error;
          return;
        }
        biometricEnabled = true;
        if (enroll.webauthnCredentialId) {
          webauthnCredentialId = enroll.webauthnCredentialId;
        }
      }

      const pinHash = await hashPrivacySecret(pinVal);
      saveConfig(user.email, {
        enabled: true,
        biometricEnabled,
        webauthnCredentialId,
        pinHash,
        isNumericPin: check.isNumeric,
        lockOnResume: existing.lockOnResume !== false
      });

      closeSetupModal();
      await syncSettingsUI();
      if (global.HasatzUI) {
        global.HasatzUI.showToast(
          biometricEnabled ? 'Fingerprint & Privacy Password enabled' : 'Privacy Password enabled',
          'success'
        );
      }
    } finally {
      setupModalBusy = false;
    }
  }

  async function handleDisableLock() {
    const user = deps.getCurrentUser();
    if (!user) return;
    saveConfig(user.email, getDefaultConfig());
    closeSetupModal();
    await syncSettingsUI();
    if (global.HasatzUI) {
      global.HasatzUI.showToast('App privacy lock disabled', 'info');
    }
  }

  async function handleToggleBioSetting() {
    const user = deps.getCurrentUser();
    if (!user) return;
    const cfg = loadConfig(user.email);
    if (!cfg.enabled) {
      openSetupModal();
      return;
    }

    if (cfg.biometricEnabled) {
      saveConfig(user.email, { ...cfg, biometricEnabled: false, webauthnCredentialId: '' });
      await syncSettingsUI();
      if (global.HasatzUI) global.HasatzUI.showToast('Fingerprint unlock disabled (Privacy PIN stays active)', 'info');
      return;
    }

    const enroll = await enrollBiometricForUser(user);
    if (!enroll.ok) {
      if (global.HasatzUI) global.HasatzUI.showToast(enroll.error, 'error');
      return;
    }
    saveConfig(user.email, {
      ...cfg,
      biometricEnabled: true,
      webauthnCredentialId: enroll.webauthnCredentialId || cfg.webauthnCredentialId
    });
    await syncSettingsUI();
    if (global.HasatzUI) global.HasatzUI.showToast('Fingerprint unlock enabled', 'success');
  }

  function bindEvents() {
    const pinForm = document.getElementById('privacyLockForm');
    if (pinForm) pinForm.addEventListener('submit', handlePinSubmit);

    const bioBtn = document.getElementById('privacyLockBioBtn');
    if (bioBtn) bioBtn.addEventListener('click', triggerBiometricUnlock);

    const togglePassBtn = document.getElementById('privacyLockTogglePass');
    const pinInput = document.getElementById('privacyLockPinInput');
    if (togglePassBtn && pinInput) {
      togglePassBtn.addEventListener('click', () => {
        const show = pinInput.type === 'password';
        pinInput.type = show ? 'text' : 'password';
        const eyeOpen = togglePassBtn.querySelector('.eye-open');
        const eyeClosed = togglePassBtn.querySelector('.eye-closed');
        if (eyeOpen) eyeOpen.classList.toggle('is-hidden', show);
        if (eyeClosed) eyeClosed.classList.toggle('is-hidden', !show);
      });
    }

    const keypad = document.getElementById('privacyLockKeypad');
    if (keypad && pinInput) {
      keypad.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-pin-key]');
        if (!btn) return;
        const key = btn.getAttribute('data-pin-key');
        if (key === 'clear') {
          pinInput.value = '';
          setLockError('');
        } else if (key === 'back') {
          pinInput.value = pinInput.value.slice(0, -1);
          setLockError('');
        } else if (pinInput.value.length < 20) {
          pinInput.value += key;
          setLockError('');
        }
      });
    }

    const signOutLink = document.getElementById('privacyLockSignOutBtn');
    if (signOutLink) {
      signOutLink.addEventListener('click', () => {
        isLocked = false;
        const overlay = document.getElementById('privacyLockOverlay');
        const appShell = document.getElementById('appShell');
        if (overlay) overlay.classList.add('is-hidden');
        if (appShell) appShell.classList.remove('is-locked-blur');
        deps.onSignOutRequested();
      });
    }

    const homeShieldBtn = document.getElementById('homePrivacyLockBtn');
    if (homeShieldBtn) {
      homeShieldBtn.addEventListener('click', () => {
        const user = deps.getCurrentUser();
        if (!user) return;
        if (shouldLockBeforeOpen(user.email)) {
          lockNow({ skipAutoBiometric: true });
        } else {
          openSetupModal();
        }
      });
    }

    const configureBtn = document.getElementById('configurePrivacyLockBtn');
    if (configureBtn) configureBtn.addEventListener('click', openSetupModal);

    const lockNowBtn = document.getElementById('privacyLockNowBtn');
    if (lockNowBtn) {
      lockNowBtn.addEventListener('click', () => lockNow({ skipAutoBiometric: true }));
    }

    const bioToggleBtn = document.getElementById('privacyBioToggleBtn');
    if (bioToggleBtn) bioToggleBtn.addEventListener('click', handleToggleBioSetting);

    const resumeSelect = document.getElementById('privacyResumeLockSelect');
    if (resumeSelect) {
      resumeSelect.addEventListener('change', (e) => {
        const user = deps.getCurrentUser();
        if (!user) return;
        const cfg = loadConfig(user.email);
        saveConfig(user.email, { ...cfg, lockOnResume: e.target.value === 'on' });
        if (global.HasatzUI) {
          global.HasatzUI.showToast(
            e.target.value === 'on' ? 'Auto-lock on minimize enabled' : 'Auto-lock on minimize disabled',
            'info'
          );
        }
      });
    }

    const setupForm = document.getElementById('privacySetupForm');
    if (setupForm) setupForm.addEventListener('submit', handleSetupSubmit);

    const closeSetupBtn = document.getElementById('closePrivacySetupBtn');
    if (closeSetupBtn) closeSetupBtn.addEventListener('click', closeSetupModal);

    const cancelSetupBtn = document.getElementById('cancelPrivacySetupBtn');
    if (cancelSetupBtn) cancelSetupBtn.addEventListener('click', closeSetupModal);

    const disableBtn = document.getElementById('privacySetupDisableBtn');
    if (disableBtn) disableBtn.addEventListener('click', handleDisableLock);

    const setupBackdrop = document.getElementById('privacySetupModalBackdrop');
    if (setupBackdrop) {
      setupBackdrop.addEventListener('click', (e) => {
        if (e.target.id === 'privacySetupModalBackdrop') closeSetupModal();
      });
    }

    document.addEventListener('visibilitychange', () => {
      const user = deps.getCurrentUser();
      if (!user || isLocked) return;
      if (document.visibilityState === 'hidden') {
        hiddenAtMs = Date.now();
        return;
      }
      if (document.visibilityState === 'visible' && hiddenAtMs > 0) {
        const elapsed = Date.now() - hiddenAtMs;
        hiddenAtMs = 0;
        const cfg = loadConfig(user.email);
        if (cfg.enabled && cfg.lockOnResume && elapsed >= RESUME_LOCK_GRACE_MS && !deps.shouldSuppressResumeLock()) {
          lockNow();
        }
      }
    });
  }

  function init(appDeps) {
    deps = Object.assign({}, deps, appDeps || {});
    bindEvents();
  }

  const exported = {
    init,
    loadConfig,
    saveConfig,
    validatePrivacySecret,
    hashPrivacySecret,
    verifyPrivacySecret,
    checkBiometricAvailability,
    shouldLockBeforeOpen,
    lockNow,
    syncSettingsUI,
    openSetupModal,
    isAppLocked: () => isLocked
  };

  global.HasatzPrivacyLock = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
