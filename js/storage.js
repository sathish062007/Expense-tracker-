/* ==========================================================================
   HASATZ EXPENSE - Email Auth, Per-User LocalStorage & INR CSV Export
   ========================================================================== */

(function (global) {
  'use strict';

  const KEYS = {
    USERS: 'hasatz_expense_v2_users',
    SESSION: 'hasatz_expense_v2_session',
    THEME: 'hasatz_expense_v2_theme',
    POPUP_THEME: 'hasatz_expense_v2_popup_theme',
    USER_DATA_PREFIX: 'hasatz_expense_v2_data_',
    CONTACTS_PREFIX: 'hasatz_expense_v2_contacts_',
    DEVICE_CONTACTS_PREFIX: 'hasatz_expense_v2_device_contacts_',
    UPI_INTENTS_PREFIX: 'hasatz_expense_v2_upi_intents_',
    UPI_ACTIVE_INTENT_PREFIX: 'hasatz_expense_v2_upi_active_'
  };

  const VALID_POPUP_THEMES = ['auto', 'emerald', 'sapphire', 'violet', 'amber', 'obsidian'];

  function safeParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
  }

  function getCurrentYearMonth() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  function getPreferredTheme() {
    if (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  function loadTheme() {
    const saved = localStorage.getItem(KEYS.THEME);
    return saved === 'dark' || saved === 'light' ? saved : getPreferredTheme();
  }

  function saveTheme(theme) {
    localStorage.setItem(KEYS.THEME, theme);
  }

  function loadPopupTheme() {
    if (typeof localStorage === 'undefined') return 'auto';
    const saved = localStorage.getItem(KEYS.POPUP_THEME);
    return VALID_POPUP_THEMES.includes(saved) ? saved : 'auto';
  }

  function savePopupTheme(theme) {
    const next = VALID_POPUP_THEMES.includes(theme) ? theme : 'auto';
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(KEYS.POPUP_THEME, next);
    }
    return next;
  }

  /* ------------------------------------------------------------------------
     User Account & Session Management
     ------------------------------------------------------------------------ */
  function loadUsersMap() {
    return safeParse(localStorage.getItem(KEYS.USERS), {});
  }

  function saveUsersMap(map) {
    localStorage.setItem(KEYS.USERS, JSON.stringify(map));
  }

  function getUserDataKey(email) {
    return `${KEYS.USER_DATA_PREFIX}${normalizeEmail(email)}`;
  }

  function readSessionRecord() {
    if (typeof sessionStorage !== 'undefined') {
      const tabSession = safeParse(sessionStorage.getItem(KEYS.SESSION), null);
      if (tabSession && tabSession.email) return tabSession;
    }
    if (typeof localStorage !== 'undefined') {
      const savedSession = safeParse(localStorage.getItem(KEYS.SESSION), null);
      if (savedSession && savedSession.email) return savedSession;
    }
    return null;
  }

  function saveAuthSession(session, rememberMe) {
    if (!session || !session.email) return;
    const payload = JSON.stringify({
      email: normalizeEmail(session.email),
      name: session.name || '',
      avatar: session.avatar || '',
      authProvider: session.authProvider || 'backend',
      token: session.token || '',
      rememberMe: Boolean(rememberMe),
      signedInAt: new Date().toISOString()
    });
    if (rememberMe) {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(KEYS.SESSION);
      if (typeof localStorage !== 'undefined') localStorage.setItem(KEYS.SESSION, payload);
    } else {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(KEYS.SESSION);
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(KEYS.SESSION, payload);
    }
  }

  function getAuthSession() {
    return readSessionRecord();
  }

  function syncAuthenticatedUserProfile(profile) {
    if (!profile || !profile.email) return null;
    const cleanEmail = normalizeEmail(profile.email);
    const users = loadUsersMap();
    const existing = users[cleanEmail] || {};
    const updated = {
      name: String(profile.name || existing.name || cleanEmail.split('@')[0]).trim(),
      email: cleanEmail,
      avatar: existing.avatar || profile.avatar || '',
      originalAvatar: existing.originalAvatar || existing.avatar || profile.avatar || '',
      authProvider: profile.authProvider || existing.authProvider || 'backend',
      createdAt: existing.createdAt || profile.createdAt || new Date().toISOString()
    };
    // Ensure plain-text passcodes are never persisted in localStorage
    delete updated.passcode;
    users[cleanEmail] = updated;
    saveUsersMap(users);

    const dataKey = getUserDataKey(cleanEmail);
    if (typeof localStorage !== 'undefined' && !localStorage.getItem(dataKey)) {
      const initialData = {
        transactions: [],
        budgets: global.HasatzConstants.DEFAULT_BUDGETS,
        activeMonth: getCurrentYearMonth()
      };
      localStorage.setItem(dataKey, JSON.stringify(initialData));
    }

    return {
      name: updated.name,
      email: updated.email,
      avatar: updated.avatar,
      originalAvatar: updated.originalAvatar,
      authProvider: updated.authProvider
    };
  }

  function getCurrentUser() {
    const session = readSessionRecord();
    if (!session || !session.email) return null;
    const cleanEmail = normalizeEmail(session.email);
    const users = loadUsersMap();
    const user = users[cleanEmail];
    if (!user) {
      return {
        name: session.name || cleanEmail.split('@')[0],
        email: cleanEmail,
        avatar: session.avatar || '',
        originalAvatar: session.avatar || '',
        authProvider: session.authProvider || 'backend'
      };
    }
    return {
      name: user.name,
      email: user.email,
      avatar: user.avatar || session.avatar || '',
      originalAvatar: user.originalAvatar || user.avatar || session.avatar || '',
      authProvider: user.authProvider || session.authProvider || 'backend'
    };
  }

  function updateUserAvatar(email, dataUrl, originalDataUrl) {
    const cleanEmail = normalizeEmail(email);
    const users = loadUsersMap();
    if (!users[cleanEmail]) return null;
    users[cleanEmail].avatar = dataUrl || '';
    if (originalDataUrl !== undefined) {
      users[cleanEmail].originalAvatar = originalDataUrl || '';
    }
    delete users[cleanEmail].passcode;
    saveUsersMap(users);
    return {
      name: users[cleanEmail].name,
      email: users[cleanEmail].email,
      avatar: users[cleanEmail].avatar,
      originalAvatar: users[cleanEmail].originalAvatar || users[cleanEmail].avatar || ''
    };
  }

  function logoutUser() {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(KEYS.SESSION);
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(KEYS.SESSION);
  }

  /* ------------------------------------------------------------------------
     Per-Email Ledger Persistence (Transactions, Budgets, Active Month)
     ------------------------------------------------------------------------ */
  function loadUserBundle(email) {
    const defaults = global.HasatzConstants.DEFAULT_BUDGETS;
    const raw = localStorage.getItem(getUserDataKey(email));
    const parsed = safeParse(raw, {});
    const budgets = parsed.budgets || {};

    const monthlyBudget = Number(budgets.monthlyBudget) > 0 ? Number(budgets.monthlyBudget) : 0;
    const savingsGoal = Number(budgets.savingsGoal) > 0 ? Number(budgets.savingsGoal) : 0;

    return {
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      budgets: {
        budgetConfigured: Boolean(budgets.budgetConfigured) || monthlyBudget > 0,
        monthlyBudget,
        savingsGoal,
        categories: {
          ...defaults.categories,
          ...(budgets.categories || {})
        }
      },
      activeMonth: /^\d{4}-\d{2}$/.test(parsed.activeMonth || '') ? parsed.activeMonth : getCurrentYearMonth()
    };
  }

  function saveUserBundle(email, bundle) {
    if (!email || typeof localStorage === 'undefined') return;
    localStorage.setItem(getUserDataKey(email), JSON.stringify(bundle));
  }

  /* ------------------------------------------------------------------------
     Scan & Pay UPI Intent Persistence & Idempotent Expense Recording
     ------------------------------------------------------------------------ */
  function getUpiActiveKey(email) {
    return `${KEYS.UPI_ACTIVE_INTENT_PREFIX}${normalizeEmail(email)}`;
  }

  function getUpiHistoryKey(email) {
    return `${KEYS.UPI_INTENTS_PREFIX}${normalizeEmail(email)}`;
  }

  function saveActiveUpiIntent(email, intent) {
    if (!email || !intent || typeof localStorage === 'undefined') return;
    localStorage.setItem(getUpiActiveKey(email), JSON.stringify(intent));
  }

  function getActiveUpiIntent(email) {
    if (!email || typeof localStorage === 'undefined') return null;
    return safeParse(localStorage.getItem(getUpiActiveKey(email)), null);
  }

  function clearActiveUpiIntent(email) {
    if (!email || typeof localStorage === 'undefined') return;
    localStorage.removeItem(getUpiActiveKey(email));
  }

  function loadUpiIntentsHistory(email) {
    if (!email || typeof localStorage === 'undefined') return [];
    const parsed = safeParse(localStorage.getItem(getUpiHistoryKey(email)), []);
    return Array.isArray(parsed) ? parsed : [];
  }

  function upsertUpiIntentRecord(email, record) {
    if (!email || !record || !record.orderRef) return [];
    const list = loadUpiIntentsHistory(email);
    const idx = list.findIndex((item) => item.orderRef === record.orderRef);
    const nextRecord = { ...record, updatedAt: new Date().toISOString() };
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...nextRecord };
    } else {
      list.unshift(nextRecord);
    }
    const trimmed = list.slice(0, 50);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getUpiHistoryKey(email), JSON.stringify(trimmed));
    }
    return trimmed;
  }

  function normalizeRefToken(val) {
    return String(val || '').trim().toUpperCase();
  }

  function findDuplicateUpiTransaction(transactions, { txnRefId, upiTxnId, approvalRefNo, appOrderId }) {
    if (!Array.isArray(transactions) || transactions.length === 0) return null;
    const normTxnRef = normalizeRefToken(txnRefId);
    const normUpiTxn = normalizeRefToken(upiTxnId);
    const normApproval = normalizeRefToken(approvalRefNo);
    const normOrder = normalizeRefToken(appOrderId);

    return transactions.find((tx) => {
      if (!tx) return false;
      if (normOrder && normalizeRefToken(tx.appOrderId) === normOrder) return true;
      if (normTxnRef && normalizeRefToken(tx.txnRefId) === normTxnRef) return true;
      if (normUpiTxn && normalizeRefToken(tx.upiTxnId) === normUpiTxn) return true;
      if (normApproval && normalizeRefToken(tx.approvalRefNo) === normApproval) return true;
      return false;
    }) || null;
  }

  function saveIdempotentUpiExpense(email, bundle, payload) {
    const safeBundle = bundle || { transactions: [], budgets: global.HasatzConstants.DEFAULT_BUDGETS, activeMonth: getCurrentYearMonth() };
    const existingList = Array.isArray(safeBundle.transactions) ? safeBundle.transactions : [];

    const amount = Math.round((Number(payload.amount) || 0) * 100) / 100;
    if (!(amount > 0)) {
      return { ok: false, error: 'Invalid transaction amount.' };
    }

    const dup = findDuplicateUpiTransaction(existingList, {
      txnRefId: payload.txnRefId,
      upiTxnId: payload.upiTxnId,
      approvalRefNo: payload.approvalRefNo,
      appOrderId: payload.appOrderId
    });

    if (dup) {
      return {
        ok: true,
        duplicate: true,
        transaction: dup,
        bundle: safeBundle
      };
    }

    const paidAt = payload.paidAt || new Date().toISOString();
    const dateStr = payload.date || paidAt.slice(0, 10);
    const merchantName = String(payload.merchantName || 'UPI Merchant').trim();
    const merchantUpiId = String(payload.merchantUpiId || '').trim();
    const txnRefId = String(payload.txnRefId || payload.approvalRefNo || payload.upiTxnId || '').trim();

    const newTx = {
      id: `tx_upi_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'expense',
      title: merchantName,
      merchantName,
      merchantUpiId,
      amount,
      category: payload.category || 'Others',
      date: dateStr,
      paidAt,
      method: 'UPI',
      tag: payload.tag || 'Essential',
      source: payload.source || 'Scan & Pay',
      paymentStatus: payload.paymentStatus || 'USER_REPORTED_PAID',
      verificationSource: payload.verificationSource || 'user_manual',
      txnRefId,
      upiTxnId: String(payload.upiTxnId || '').trim(),
      approvalRefNo: String(payload.approvalRefNo || '').trim(),
      appOrderId: String(payload.appOrderId || '').trim(),
      mcc: String(payload.mcc || '').trim(),
      notes: String(payload.notes || (merchantUpiId ? `UPI: ${merchantUpiId}` : '')).trim()
    };

    const nextTransactions = [newTx, ...existingList];
    const txYm = dateStr.slice(0, 7);
    const nextBundle = {
      ...safeBundle,
      transactions: nextTransactions,
      activeMonth: /^\d{4}-\d{2}$/.test(txYm) ? txYm : safeBundle.activeMonth
    };

    if (email) {
      saveUserBundle(email, nextBundle);
    }

    return {
      ok: true,
      duplicate: false,
      transaction: newTx,
      bundle: nextBundle
    };
  }

  /* ------------------------------------------------------------------------
     Per-Email Contact Members Directory (for 1-Tap Send Money)
     ------------------------------------------------------------------------ */
  const CONTACT_COLORS = ['#064e3b', '#1d4ed8', '#7c3aed', '#be123c', '#0f766e', '#b45309', '#0369a1'];

  function getContactsKey(email) {
    return `${KEYS.CONTACTS_PREFIX}${normalizeEmail(email)}`;
  }

  function pickContactColor(seedStr) {
    const s = String(seedStr || 'H');
    let hash = 0;
    for (let i = 0; i < s.length; i += 1) {
      hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    }
    return CONTACT_COLORS[hash % CONTACT_COLORS.length];
  }

  function loadUserContacts(email) {
    if (!email || typeof localStorage === 'undefined') return [];
    const parsed = safeParse(localStorage.getItem(getContactsKey(email)), []);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice().sort((a, b) => {
      const aTime = a.lastPaidAt || a.createdAt || '';
      const bTime = b.lastPaidAt || b.createdAt || '';
      return bTime.localeCompare(aTime);
    });
  }

  function saveUserContacts(email, contacts) {
    if (!email || typeof localStorage === 'undefined') return;
    localStorage.setItem(getContactsKey(email), JSON.stringify(Array.isArray(contacts) ? contacts : []));
  }

  function upsertUserContact(email, payload) {
    if (!email) return { ok: false, error: 'Sign in required.' };
    const cleanName = String((payload && payload.name) || '').trim();
    const cleanUpi = String((payload && payload.upiId) || '').trim();
    const cleanPhone = String((payload && payload.phone) || '').trim().slice(0, 20);
    const defaultCategory = String((payload && payload.defaultCategory) || 'Others').trim() || 'Others';

    if (cleanName.length < 2) {
      return { ok: false, error: 'Enter a contact name (at least 2 characters).' };
    }
    if (!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/.test(cleanUpi) || cleanUpi.includes('..')) {
      return { ok: false, error: 'Enter a valid UPI ID (e.g., rahul@okaxis).' };
    }

    const list = loadUserContacts(email);
    const editId = payload && payload.id ? String(payload.id) : '';
    const normUpi = cleanUpi.toLowerCase();

    const existingIdx = list.findIndex((c) =>
      editId ? c.id === editId : String(c.upiId || '').toLowerCase() === normUpi
    );

    let savedContact;
    if (existingIdx !== -1) {
      savedContact = {
        ...list[existingIdx],
        name: cleanName.slice(0, 60),
        upiId: cleanUpi,
        phone: cleanPhone,
        defaultCategory,
        updatedAt: new Date().toISOString()
      };
      list[existingIdx] = savedContact;
    } else {
      savedContact = {
        id: `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName.slice(0, 60),
        upiId: cleanUpi,
        phone: cleanPhone,
        defaultCategory,
        avatarColor: pickContactColor(`${cleanName}${cleanUpi}`),
        createdAt: new Date().toISOString(),
        lastPaidAt: ''
      };
      list.unshift(savedContact);
    }

    saveUserContacts(email, list);
    return { ok: true, contact: savedContact, contacts: loadUserContacts(email) };
  }

  function deleteUserContact(email, contactId) {
    if (!email || !contactId) return [];
    const next = loadUserContacts(email).filter((c) => c.id !== contactId);
    saveUserContacts(email, next);
    return next;
  }

  function markContactPaid(email, upiId) {
    if (!email || !upiId) return;
    const norm = String(upiId).trim().toLowerCase();
    const list = loadUserContacts(email);
    let touched = false;
    const next = list.map((c) => {
      if (String(c.upiId || '').trim().toLowerCase() === norm) {
        touched = true;
        return { ...c, lastPaidAt: new Date().toISOString() };
      }
      return c;
    });
    if (touched) saveUserContacts(email, next);
  }

  function loadDeviceContactsCache(email) {
    if (!email || typeof localStorage === 'undefined') return [];
    const parsed = safeParse(localStorage.getItem(`${KEYS.DEVICE_CONTACTS_PREFIX}${normalizeEmail(email)}`), []);
    return Array.isArray(parsed) ? parsed : [];
  }

  function saveDeviceContactsCache(email, list) {
    if (!email || typeof localStorage === 'undefined') return [];
    const safe = Array.isArray(list) ? list.slice(0, 500) : [];
    localStorage.setItem(`${KEYS.DEVICE_CONTACTS_PREFIX}${normalizeEmail(email)}`, JSON.stringify(safe));
    return safe;
  }

  function escapeCsvCell(value) {
    const str = String(value === null || value === undefined ? '' : value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportTransactionsToCSV(transactions, filename) {
    const headers = [
      'ID', 'Date', 'Type', 'Title', 'Category', 'Tag',
      'Amount (INR)', 'Currency', 'Payment Mode', 'Source',
      'Payment Status', 'Merchant UPI ID', 'Transaction Ref ID', 'Paid At', 'Notes'
    ];
    const rows = transactions.map((tx) => [
      tx.id,
      tx.date,
      tx.type.toUpperCase(),
      tx.title,
      tx.category,
      tx.tag || 'Essential',
      Number(tx.amount).toFixed(2),
      'INR',
      tx.method || 'UPI',
      tx.source || 'Manual',
      tx.paymentStatus || 'MANUAL',
      tx.merchantUpiId || '',
      tx.txnRefId || tx.appOrderId || '',
      tx.paidAt || '',
      tx.notes || ''
    ]);

    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(','))
    ];

    const csvContent = '\uFEFF' + csvLines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename || 'hasatz-expense-inr.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const exported = {
    isValidEmail,
    normalizeEmail,
    getCurrentYearMonth,
    loadTheme,
    saveTheme,
    loadPopupTheme,
    savePopupTheme,
    getCurrentUser,
    saveAuthSession,
    getAuthSession,
    syncAuthenticatedUserProfile,
    logoutUser,
    updateUserAvatar,
    loadUserBundle,
    saveUserBundle,
    loadUserContacts,
    saveUserContacts,
    upsertUserContact,
    deleteUserContact,
    markContactPaid,
    loadDeviceContactsCache,
    saveDeviceContactsCache,
    saveActiveUpiIntent,
    getActiveUpiIntent,
    clearActiveUpiIntent,
    loadUpiIntentsHistory,
    upsertUpiIntentRecord,
    findDuplicateUpiTransaction,
    saveIdempotentUpiExpense,
    exportTransactionsToCSV
  };

  global.HasatzStorage = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
