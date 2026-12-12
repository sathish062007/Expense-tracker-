/* ==========================================================================
   HASATZ EXPENSE - Secure Authentication Client Service
   Unifies Hasatz Node Auth/SMTP Backend and Firebase Authentication v10.
   ========================================================================== */

(function (global) {
  'use strict';

  const Store = global.HasatzStorage;
  const VAULT_KEY = 'hasatz_expense_v2_auth_vault';
  const USERS_KEY = 'hasatz_expense_v2_users';
  const RESET_CONFIRMATION_MESSAGE =
    "We've sent a password reset link to your registered email address. Please check your inbox.";

  let initialized = false;
  let activeProvider = 'local'; // 'firebase' | 'backend' | 'local'
  let firebaseSdk = null;
  let firebaseAuth = null;
  let backendCaps = {
    googleClientId: '',
    googleEnabled: false,
    smtpConfigured: false,
    etherealDevFallback: false,
    reachable: false
  };

  function getConfig() {
    return global.HASATZ_AUTH_CONFIG || {};
  }

  function hasFirebaseConfig() {
    const fb = getConfig().firebase || {};
    return Boolean(fb.apiKey && fb.authDomain && fb.projectId && fb.appId);
  }

  function getApiBase() {
    const base = (getConfig().authApiBaseUrl || '').trim();
    return base.replace(/\/+$/, '');
  }

  function validatePasswordStrength(password) {
    const pwd = String(password || '');
    const checks = {
      minLength: pwd.length >= 8,
      hasUpper: /[A-Z]/.test(pwd),
      hasLower: /[a-z]/.test(pwd),
      hasNumber: /[0-9]/.test(pwd),
      hasSpecial: /[^A-Za-z0-9]/.test(pwd)
    };
    let score = 0;
    if (checks.minLength) score += 1;
    if (checks.hasUpper && checks.hasLower) score += 1;
    if (checks.hasNumber) score += 1;
    if (checks.hasSpecial || pwd.length >= 12) score += 1;

    const valid = checks.minLength && (checks.hasLower || checks.hasUpper) && (checks.hasNumber || checks.hasSpecial);
    let label = 'Too weak';
    if (score >= 4) label = 'Strong';
    else if (score === 3) label = 'Good';
    else if (score === 2) label = 'Fair';

    let error = '';
    if (!pwd) {
      error = 'Please enter a password.';
    } else if (!checks.minLength) {
      error = 'Password must be at least 8 characters long.';
    } else if (!(checks.hasLower || checks.hasUpper) || !(checks.hasNumber || checks.hasSpecial)) {
      error = 'Include letters and at least one number or symbol.';
    } else if (pwd.length > 128) {
      error = 'Password cannot exceed 128 characters.';
    }

    return { valid: valid && !error, score, label, checks, error };
  }

  function mapFirebaseError(err) {
    const code = (err && err.code) || '';
    switch (code) {
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/user-disabled':
        return 'This account has been disabled. Contact support for help.';
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'Invalid email address or password.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Please sign in instead.';
      case 'auth/weak-password':
        return 'Password is too weak. Use at least 8 characters with letters and numbers.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'auth/popup-closed-by-user':
        return 'Google Sign-In window was closed before completing.';
      case 'auth/expired-action-code':
        return 'This password reset link has expired. Please request a new one.';
      case 'auth/invalid-action-code':
        return 'This password reset link is invalid or has already been used.';
      default:
        return (err && err.message) || 'Authentication request failed. Please try again.';
    }
  }

  async function initFirebaseMode() {
    const fb = getConfig().firebase;
    const [appMod, authMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js')
    ]);
    const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(fb);
    firebaseAuth = authMod.getAuth(app);
    firebaseSdk = authMod;
    activeProvider = 'firebase';
  }

  async function apiRequest(endpoint, options = {}) {
    const base = getApiBase();
    const url = `${base}${endpoint}`;
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    let res;
    try {
      res = await fetch(url, {
        method: options.method || 'POST',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined
      });
    } catch (_netErr) {
      return {
        ok: false,
        status: 0,
        networkError: true,
        error:
          'Unable to reach the Hasatz Authentication Server. Run `npm start` locally or configure Firebase Authentication.'
      };
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        status: res.status,
        networkError: true,
        error:
          'Authentication API is not hosted on this static server. Start the Hasatz Node server (`npm start`) or configure Firebase in js/auth-config.js.'
      };
    }

    const data = await res.json();
    return Object.assign({ status: res.status }, data);
  }

  /* ------------------------------------------------------------------------
     WebCrypto PBKDF2 Local Vault (Static Host / GitHub Pages / Offline APK)
     ------------------------------------------------------------------------ */
  function bytesToHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function randomHex(byteCount) {
    const arr = new Uint8Array(byteCount);
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      global.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < byteCount; i += 1) arr[i] = Math.floor(Math.random() * 256);
    }
    return bytesToHex(arr);
  }

  async function pbkdf2Hash(password, saltHex) {
    const salt = saltHex || randomHex(16);
    const pwd = String(password || '');
    if (global.crypto && global.crypto.subtle && typeof global.crypto.subtle.importKey === 'function') {
      const enc = new TextEncoder();
      const baseKey = await global.crypto.subtle.importKey('raw', enc.encode(pwd), 'PBKDF2', false, ['deriveBits']);
      const bits = await global.crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' },
        baseKey,
        256
      );
      return `pbkdf2:${salt}:${bytesToHex(new Uint8Array(bits))}`;
    }
    if (typeof require === 'function') {
      const cryptoNode = require('crypto');
      const derived = cryptoNode.pbkdf2Sync(pwd, salt, 100000, 32, 'sha256');
      return `pbkdf2:${salt}:${derived.toString('hex')}`;
    }
    throw new Error('Secure WebCrypto PBKDF2 is unavailable.');
  }

  async function verifyPbkdf2(password, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') return false;
    const parts = storedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
    const candidate = await pbkdf2Hash(password, parts[1]);
    if (candidate.length !== storedHash.length) return false;
    let diff = 0;
    for (let i = 0; i < candidate.length; i += 1) {
      diff |= candidate.charCodeAt(i) ^ storedHash.charCodeAt(i);
    }
    return diff === 0;
  }

  function loadLocalVault() {
    if (typeof localStorage === 'undefined') return {};
    try {
      const raw = localStorage.getItem(VAULT_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function saveLocalVault(vault) {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
  }

  function readLegacyUsersMap() {
    if (typeof localStorage === 'undefined') return {};
    try {
      const raw = localStorage.getItem(USERS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  async function localSignIn({ email, password, rememberMe }) {
    const cleanEmail = Store.normalizeEmail(email);
    const vault = loadLocalVault();
    let rec = vault[cleanEmail];

    if (!rec) {
      // Seamless one-time migration for pre-update accounts created on static GitHub Pages / APK
      const legacyUsers = readLegacyUsersMap();
      const legacy = legacyUsers[cleanEmail];
      if (legacy && typeof legacy.passcode === 'string') {
        if (legacy.passcode !== String(password)) {
          return { ok: false, error: 'Invalid email address or password.' };
        }
        const migratedHash = await pbkdf2Hash(password);
        rec = {
          id: `loc_${randomHex(10)}`,
          name: legacy.name || cleanEmail.split('@')[0],
          email: cleanEmail,
          avatar: legacy.avatar || '',
          passwordHash: migratedHash,
          authProvider: 'local',
          createdAt: legacy.createdAt || new Date().toISOString()
        };
        vault[cleanEmail] = rec;
        saveLocalVault(vault);
        delete legacy.passcode;
        legacyUsers[cleanEmail] = legacy;
        localStorage.setItem(USERS_KEY, JSON.stringify(legacyUsers));
      } else {
        return {
          ok: false,
          code: 'NOT_FOUND',
          error: 'No account found for this email on this device. Switch to "Create Account" to get started.'
        };
      }
    } else {
      const ok = await verifyPbkdf2(password, rec.passwordHash);
      if (!ok) {
        return { ok: false, error: 'Invalid email address or password.' };
      }
    }

    const token = `local_${randomHex(24)}`;
    const user = commitAuthenticatedUser(
      { name: rec.name, email: rec.email, avatar: rec.avatar || '', authProvider: 'local' },
      token,
      rememberMe
    );
    return { ok: true, user };
  }

  async function localSignUp({ name, email, password, rememberMe }) {
    const cleanEmail = Store.normalizeEmail(email);
    const vault = loadLocalVault();
    if (vault[cleanEmail]) {
      return {
        ok: false,
        code: 'EXISTS',
        error: 'An account with this email already exists on this device. Please sign in.'
      };
    }

    const passwordHash = await pbkdf2Hash(password);
    const rec = {
      id: `loc_${randomHex(10)}`,
      name,
      email: cleanEmail,
      avatar: '',
      passwordHash,
      authProvider: 'local',
      createdAt: new Date().toISOString()
    };
    vault[cleanEmail] = rec;
    saveLocalVault(vault);

    const token = `local_${randomHex(24)}`;
    const user = commitAuthenticatedUser(
      { name: rec.name, email: rec.email, avatar: '', authProvider: 'local' },
      token,
      rememberMe
    );
    return { ok: true, user };
  }

  async function init() {
    if (initialized) return getCapabilities();
    if (hasFirebaseConfig()) {
      try {
        await initFirebaseMode();
        initialized = true;
        return getCapabilities();
      } catch (err) {
        console.warn('Firebase SDK initialization failed, checking backend auth:', err);
      }
    }

    backendCaps.reachable = false;
    const base = getApiBase();
    if (base) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 1400) : null;
      try {
        const res = await fetch(`${base}/api/auth/config`, {
          method: 'GET',
          signal: controller ? controller.signal : undefined
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          backendCaps = {
            googleClientId: data.googleClientId || getConfig().googleClientId || '',
            googleEnabled: Boolean(data.googleEnabled || getConfig().googleClientId),
            smtpConfigured: Boolean(data.smtpConfigured),
            etherealDevFallback: Boolean(data.etherealDevFallback),
            reachable: true
          };
        }
      } catch (_err) {
        backendCaps.reachable = false;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    activeProvider = backendCaps.reachable ? 'backend' : 'local';
    initialized = true;
    return getCapabilities();
  }

  function getCapabilities() {
    return {
      provider: activeProvider,
      googleEnabled: activeProvider === 'firebase' || Boolean(backendCaps.googleEnabled || getConfig().googleClientId),
      smtpConfigured: activeProvider === 'firebase' || backendCaps.smtpConfigured || backendCaps.etherealDevFallback,
      reachable: activeProvider === 'firebase' || backendCaps.reachable
    };
  }

  function commitAuthenticatedUser(profile, token, rememberMe) {
    const synced = Store.syncAuthenticatedUserProfile(profile);
    Store.saveAuthSession(
      {
        email: synced.email,
        name: synced.name,
        avatar: synced.avatar,
        authProvider: synced.authProvider,
        token: token || ''
      },
      rememberMe
    );
    return synced;
  }

  async function signIn({ email, password, rememberMe = true }) {
    await init();
    const cleanEmail = Store.normalizeEmail(email);
    const pwd = String(password || '');

    if (!Store.isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if (!pwd) {
      return { ok: false, error: 'Please enter your password.' };
    }

    if (activeProvider === 'firebase' && firebaseSdk && firebaseAuth) {
      try {
        await firebaseSdk.setPersistence(
          firebaseAuth,
          rememberMe ? firebaseSdk.browserLocalPersistence : firebaseSdk.browserSessionPersistence
        );
        const cred = await firebaseSdk.signInWithEmailAndPassword(firebaseAuth, cleanEmail, pwd);
        const idToken = await cred.user.getIdToken();
        const user = commitAuthenticatedUser(
          {
            name: cred.user.displayName || cleanEmail.split('@')[0],
            email: cred.user.email || cleanEmail,
            avatar: cred.user.photoURL || '',
            authProvider: 'firebase'
          },
          idToken,
          rememberMe
        );
        return { ok: true, user };
      } catch (err) {
        return { ok: false, error: mapFirebaseError(err) };
      }
    }

    if (activeProvider === 'backend') {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: cleanEmail, password: pwd, rememberMe: Boolean(rememberMe) }
      });
      if (!res.networkError) {
        if (!res.ok || !res.user) {
          return { ok: false, code: res.code, error: res.error || 'Sign in failed.' };
        }
        const user = commitAuthenticatedUser(res.user, res.token, rememberMe);
        return { ok: true, user };
      }
    }

    return localSignIn({ email: cleanEmail, password: pwd, rememberMe });
  }

  async function signUp({ name, email, password, confirmPassword, rememberMe = true }) {
    await init();
    const cleanName = String(name || '').trim();
    const cleanEmail = Store.normalizeEmail(email);
    const pwd = String(password || '');

    if (!cleanName || cleanName.length < 2) {
      return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
    }
    if (!Store.isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    const strength = validatePasswordStrength(pwd);
    if (!strength.valid) {
      return { ok: false, error: strength.error };
    }
    if (confirmPassword !== undefined && pwd !== String(confirmPassword)) {
      return { ok: false, error: 'Passwords do not match.' };
    }

    if (activeProvider === 'firebase' && firebaseSdk && firebaseAuth) {
      try {
        await firebaseSdk.setPersistence(
          firebaseAuth,
          rememberMe ? firebaseSdk.browserLocalPersistence : firebaseSdk.browserSessionPersistence
        );
        const cred = await firebaseSdk.createUserWithEmailAndPassword(firebaseAuth, cleanEmail, pwd);
        await firebaseSdk.updateProfile(cred.user, { displayName: cleanName });
        const idToken = await cred.user.getIdToken();
        const user = commitAuthenticatedUser(
          {
            name: cleanName,
            email: cred.user.email || cleanEmail,
            avatar: cred.user.photoURL || '',
            authProvider: 'firebase'
          },
          idToken,
          rememberMe
        );
        return { ok: true, user };
      } catch (err) {
        return { ok: false, error: mapFirebaseError(err) };
      }
    }

    if (activeProvider === 'backend') {
      const res = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: { name: cleanName, email: cleanEmail, password: pwd, rememberMe: Boolean(rememberMe) }
      });
      if (!res.networkError) {
        if (!res.ok || !res.user) {
          return { ok: false, code: res.code, error: res.error || 'Account creation failed.' };
        }
        const user = commitAuthenticatedUser(res.user, res.token, rememberMe);
        return { ok: true, user };
      }
    }

    return localSignUp({ name: cleanName, email: cleanEmail, password: pwd, rememberMe });
  }

  function loadGoogleIdentityScript() {
    if (global.google && global.google.accounts && global.google.accounts.id) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-hasatz-gis="1"]');
      if (existing) {
        existing.addEventListener('load', resolve);
        existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In script')));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.setAttribute('data-hasatz-gis', '1');
      script.onload = resolve;
      script.onerror = () => reject(new Error('Unable to load Google Identity Services.'));
      document.head.appendChild(script);
    });
  }

  async function signInWithGoogle({ rememberMe = true } = {}) {
    await init();

    if (activeProvider === 'firebase' && firebaseSdk && firebaseAuth) {
      try {
        await firebaseSdk.setPersistence(
          firebaseAuth,
          rememberMe ? firebaseSdk.browserLocalPersistence : firebaseSdk.browserSessionPersistence
        );
        const provider = new firebaseSdk.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const cred = await firebaseSdk.signInWithPopup(firebaseAuth, provider);
        const idToken = await cred.user.getIdToken();
        const user = commitAuthenticatedUser(
          {
            name: cred.user.displayName || cred.user.email.split('@')[0],
            email: cred.user.email,
            avatar: cred.user.photoURL || '',
            authProvider: 'google'
          },
          idToken,
          rememberMe
        );
        return { ok: true, user };
      } catch (err) {
        return { ok: false, error: mapFirebaseError(err) };
      }
    }

    const clientId = (backendCaps.googleClientId || getConfig().googleClientId || '').trim();
    if (!clientId) {
      return {
        ok: false,
        code: 'GOOGLE_NOT_CONFIGURED',
        error:
          'Google Sign-In requires GOOGLE_CLIENT_ID in your .env file (or Firebase Auth config in js/auth-config.js).'
      };
    }

    try {
      await loadGoogleIdentityScript();
      const idToken = await new Promise((resolve, reject) => {
        let settled = false;
        global.google.accounts.id.initialize({
          client_id: clientId,
          callback: (resp) => {
            if (settled) return;
            settled = true;
            if (resp && resp.credential) resolve(resp.credential);
            else reject(new Error('Google Sign-In did not return a credential token.'));
          }
        });
        global.google.accounts.id.prompt((notification) => {
          if (settled) return;
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            settled = true;
            reject(
              new Error(
                'Google One-Tap prompt could not open (browser blocked third-party prompt). Allow popups or configure Firebase GoogleAuthProvider.'
              )
            );
          }
        });
      });

      const res = await apiRequest('/api/auth/google', {
        method: 'POST',
        body: { idToken, rememberMe: Boolean(rememberMe) }
      });
      if (!res.ok || !res.user) {
        return { ok: false, error: res.error || 'Google Sign-In verification failed.' };
      }
      const user = commitAuthenticatedUser(res.user, res.token, rememberMe);
      return { ok: true, user };
    } catch (err) {
      return { ok: false, error: err.message || 'Google Sign-In could not complete.' };
    }
  }

  async function verifySession() {
    await init();
    const localSession = Store.getAuthSession();
    if (!localSession || !localSession.email) {
      return { authenticated: false, user: null };
    }

    if (activeProvider === 'firebase' && firebaseSdk && firebaseAuth) {
      const user = await new Promise((resolve) => {
        const unsub = firebaseSdk.onAuthStateChanged(firebaseAuth, (fbUser) => {
          unsub();
          resolve(fbUser || null);
        });
      });
      if (!user) {
        Store.logoutUser();
        return { authenticated: false, user: null };
      }
      const synced = commitAuthenticatedUser(
        {
          name: user.displayName || user.email.split('@')[0],
          email: user.email,
          avatar: user.photoURL || '',
          authProvider: 'firebase'
        },
        await user.getIdToken(),
        localSession.rememberMe
      );
      return { authenticated: true, user: synced };
    }

    if (!localSession.token) {
      Store.logoutUser();
      return { authenticated: false, user: null };
    }

    if (activeProvider === 'local' || String(localSession.token).startsWith('local_')) {
      const vault = loadLocalVault();
      const rec = vault[Store.normalizeEmail(localSession.email)];
      if (!rec) {
        Store.logoutUser();
        return { authenticated: false, user: null };
      }
      const synced = commitAuthenticatedUser(
        { name: rec.name, email: rec.email, avatar: rec.avatar || '', authProvider: 'local' },
        localSession.token,
        localSession.rememberMe
      );
      return { authenticated: true, user: synced };
    }

    const res = await apiRequest('/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${localSession.token}` }
    });
    if (res.networkError) {
      // Offline PWA fallback when session structure is valid locally and backend unreachable
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { authenticated: true, user: Store.getCurrentUser() };
      }
      Store.logoutUser();
      return { authenticated: false, user: null };
    }
    if (!res.ok || !res.user) {
      Store.logoutUser();
      return { authenticated: false, user: null };
    }
    const synced = commitAuthenticatedUser(res.user, localSession.token, localSession.rememberMe);
    return { authenticated: true, user: synced };
  }

  async function requestPasswordReset(email) {
    await init();
    const cleanEmail = Store.normalizeEmail(email);
    if (!Store.isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid registered email address.' };
    }

    if (activeProvider === 'firebase' && firebaseSdk && firebaseAuth) {
      try {
        const returnUrl =
          typeof window !== 'undefined' && window.location
            ? `${window.location.origin}${window.location.pathname}`
            : undefined;
        await firebaseSdk.sendPasswordResetEmail(
          firebaseAuth,
          cleanEmail,
          returnUrl ? { url: returnUrl, handleCodeInApp: false } : undefined
        );
        return { ok: true, message: RESET_CONFIRMATION_MESSAGE };
      } catch (err) {
        // Prevent email enumeration on Firebase auth/user-not-found
        if (err && err.code === 'auth/user-not-found') {
          return { ok: true, message: RESET_CONFIRMATION_MESSAGE };
        }
        return { ok: false, error: mapFirebaseError(err) };
      }
    }

    if (activeProvider === 'local') {
      return {
        ok: false,
        error:
          'Password reset emails require Firebase Authentication (js/auth-config.js) or the Hasatz backend server with SMTP configured.'
      };
    }

    const res = await apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: cleanEmail }
    });
    if (!res.ok) {
      return { ok: false, error: res.error || 'Could not process password reset request.' };
    }
    return { ok: true, message: res.message || RESET_CONFIRMATION_MESSAGE };
  }

  function detectResetLinkParams() {
    if (typeof window === 'undefined' || !window.location) return null;
    const params = new URLSearchParams(window.location.search);
    const resetToken = (params.get('resetToken') || '').trim();
    if (resetToken) {
      return { mode: 'backend', token: resetToken };
    }
    const mode = params.get('mode');
    const oobCode = (params.get('oobCode') || '').trim();
    if (mode === 'resetPassword' && oobCode) {
      return { mode: 'firebase', oobCode };
    }
    return null;
  }

  async function verifyResetCode(linkParams) {
    await init();
    if (!linkParams) return { ok: false, error: 'Missing password reset parameters.' };

    if (linkParams.mode === 'firebase' && firebaseSdk && firebaseAuth) {
      try {
        const email = await firebaseSdk.verifyPasswordResetCode(firebaseAuth, linkParams.oobCode);
        return { ok: true, email };
      } catch (err) {
        return { ok: false, error: mapFirebaseError(err) };
      }
    }

    const res = await apiRequest('/api/auth/verify-reset-token', {
      method: 'POST',
      body: { token: linkParams.token }
    });
    if (!res.ok) {
      return { ok: false, code: res.code, error: res.error || 'Reset link is invalid or expired.' };
    }
    return { ok: true, email: res.email, expiresAt: res.expiresAt };
  }

  async function confirmResetPassword({ linkParams, newPassword, confirmPassword }) {
    await init();
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return { ok: false, error: strength.error };
    }
    if (String(newPassword) !== String(confirmPassword)) {
      return { ok: false, error: 'New password and confirmation password do not match.' };
    }
    if (!linkParams) {
      return { ok: false, error: 'Reset token is missing.' };
    }

    if (linkParams.mode === 'firebase' && firebaseSdk && firebaseAuth) {
      try {
        await firebaseSdk.confirmPasswordReset(firebaseAuth, linkParams.oobCode, String(newPassword));
        return { ok: true, message: 'Password Changed Successfully!' };
      } catch (err) {
        return { ok: false, error: mapFirebaseError(err) };
      }
    }

    const res = await apiRequest('/api/auth/reset-password', {
      method: 'POST',
      body: {
        token: linkParams.token,
        newPassword: String(newPassword),
        confirmPassword: String(confirmPassword)
      }
    });
    if (!res.ok) {
      return { ok: false, code: res.code, error: res.error || 'Could not reset password.' };
    }
    return { ok: true, message: res.message || 'Password Changed Successfully!' };
  }

  async function signOut() {
    await init();
    if (activeProvider === 'firebase' && firebaseSdk && firebaseAuth) {
      try {
        await firebaseSdk.signOut(firebaseAuth);
      } catch (_err) {
        // Ignore firebase signout error
      }
    } else if (backendCaps.reachable) {
      apiRequest('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    }
    Store.logoutUser();
  }

  const exported = {
    init,
    getCapabilities,
    validatePasswordStrength,
    signIn,
    signUp,
    signInWithGoogle,
    verifySession,
    requestPasswordReset,
    detectResetLinkParams,
    verifyResetCode,
    confirmResetPassword,
    signOut,
    RESET_CONFIRMATION_MESSAGE
  };

  global.HasatzAuthService = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
