/* ==========================================================================
   HASATZ EXPENSE - Authentication Provider Configuration
   Supports:
     1. Built-in Hasatz Secure Auth & SMTP Backend (default when running `npm start`)
     2. Firebase Authentication (fill `firebase` below with your Web App config)
   ========================================================================== */

(function (global) {
  'use strict';

  const AUTH_API_STORAGE_KEY = 'hasatz_expense_v2_auth_api';

  function resolveDefaultApiBase() {
    if (typeof localStorage !== 'undefined') {
      const saved = (localStorage.getItem(AUTH_API_STORAGE_KEY) || '').trim();
      if (saved) return saved.replace(/\/+$/, '');
    }
    if (typeof window !== 'undefined' && window.location) {
      const proto = window.location.protocol;
      if (proto === 'http:' || proto === 'https:') {
        return window.location.origin.replace(/\/+$/, '');
      }
    }
    return 'http://localhost:5500';
  }

  // Optional: Paste your Firebase Web App credentials to authenticate directly via Firebase Auth.
  // When left empty, Hasatz automatically uses its salted-scrypt + SMTP backend at `authApiBaseUrl`.
  const FIREBASE_CONFIG = {
    apiKey: '',
    authDomain: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: ''
  };

  global.HASATZ_AUTH_CONFIG = {
    firebase: FIREBASE_CONFIG,
    authApiBaseUrl: resolveDefaultApiBase(),
    googleClientId: '',
    storageKey: AUTH_API_STORAGE_KEY
  };
})(typeof window !== 'undefined' ? window : globalThis);
