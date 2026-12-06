/* ==========================================================================
   HASATZ EXPENSE - Email Auth, Per-User LocalStorage & INR CSV Export
   ========================================================================== */

(function (global) {
  'use strict';

  const KEYS = {
    USERS: 'hasatz_expense_v2_users',
    SESSION: 'hasatz_expense_v2_session',
    THEME: 'hasatz_expense_v2_theme',
    USER_DATA_PREFIX: 'hasatz_expense_v2_data_'
  };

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

  function getCurrentUser() {
    const session = safeParse(localStorage.getItem(KEYS.SESSION), null);
    if (!session || !session.email) return null;
    const users = loadUsersMap();
    const user = users[normalizeEmail(session.email)];
    if (!user) return null;
    return {
      name: user.name,
      email: user.email,
      avatar: user.avatar || '',
      originalAvatar: user.originalAvatar || user.avatar || ''
    };
  }

  function registerUser({ name, email, passcode }) {
    const cleanEmail = normalizeEmail(email);
    const cleanName = String(name || '').trim();
    const cleanPass = String(passcode || '');

    if (!cleanName || cleanName.length < 2) {
      return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
    }
    if (!isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid email address (e.g., name@gmail.com).' };
    }
    if (cleanPass.length < 4) {
      return { ok: false, error: 'Please enter a password or PIN with at least 4 characters.' };
    }

    const users = loadUsersMap();
    if (users[cleanEmail]) {
      return { ok: false, code: 'EXISTS', error: 'An account with this email already exists. Please sign in.' };
    }

    users[cleanEmail] = {
      name: cleanName,
      email: cleanEmail,
      passcode: cleanPass,
      createdAt: new Date().toISOString()
    };
    saveUsersMap(users);

    // Initialize clean empty ledger for this email (no pre-seeded entry values)
    const initialData = {
      transactions: [],
      budgets: global.HasatzConstants.DEFAULT_BUDGETS,
      activeMonth: getCurrentYearMonth()
    };
    localStorage.setItem(getUserDataKey(cleanEmail), JSON.stringify(initialData));
    localStorage.setItem(KEYS.SESSION, JSON.stringify({ email: cleanEmail }));

    return { ok: true, user: { name: cleanName, email: cleanEmail } };
  }

  function loginUser({ email, passcode }) {
    const cleanEmail = normalizeEmail(email);
    const cleanPass = String(passcode || '');

    if (!isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if (!cleanPass) {
      return { ok: false, error: 'Please enter your password or PIN.' };
    }

    const users = loadUsersMap();
    const user = users[cleanEmail];
    if (!user) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'No account found for this email. Create a new account to get started.'
      };
    }

    if (user.passcode !== cleanPass) {
      return { ok: false, error: 'Incorrect password / PIN for this email.' };
    }

    localStorage.setItem(KEYS.SESSION, JSON.stringify({ email: cleanEmail }));
    return {
      ok: true,
      user: {
        name: user.name,
        email: user.email,
        avatar: user.avatar || '',
        originalAvatar: user.originalAvatar || user.avatar || ''
      }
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
    saveUsersMap(users);
    return {
      name: users[cleanEmail].name,
      email: users[cleanEmail].email,
      avatar: users[cleanEmail].avatar,
      originalAvatar: users[cleanEmail].originalAvatar || users[cleanEmail].avatar || ''
    };
  }

  function logoutUser() {
    localStorage.removeItem(KEYS.SESSION);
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
    if (!email) return;
    localStorage.setItem(getUserDataKey(email), JSON.stringify(bundle));
  }

  function escapeCsvCell(value) {
    const str = String(value === null || value === undefined ? '' : value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportTransactionsToCSV(transactions, filename) {
    const headers = ['ID', 'Date', 'Type', 'Title', 'Category', 'Tag', 'Amount (INR)', 'Currency', 'Payment Mode', 'Notes'];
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

  global.HasatzStorage = {
    isValidEmail,
    normalizeEmail,
    getCurrentYearMonth,
    loadTheme,
    saveTheme,
    getCurrentUser,
    registerUser,
    loginUser,
    logoutUser,
    updateUserAvatar,
    loadUserBundle,
    saveUserBundle,
    exportTransactionsToCSV
  };
})(window);
