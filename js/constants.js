/* ==========================================================================
   HASATZ EXPENSE - Constants, Categories, Premium Duotone Icons (INR)
   ========================================================================== */

(function (global) {
  'use strict';

  const EXPENSE_CATEGORIES = [
    {
      id: 'Food',
      label: 'Food',
      color: '#ea580c',
      bg: 'rgba(234, 88, 12, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h16a7 7 0 0 1-14 0Z" fill="currentColor" fill-opacity="0.16"/><path d="M4 11h16a7 7 0 0 1-14 0Z"/><path d="M7 18h10"/><path d="M9 5c0 1.2 1 1.8 1 3"/><path d="M14 4c0 1.3 1 2 1 3.5"/></svg>'
    },
    {
      id: 'Shopping',
      label: 'Shopping',
      color: '#db2777',
      bg: 'rgba(219, 39, 119, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l-1.2 12.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 7Z" fill="currentColor" fill-opacity="0.16"/><path d="M5 7h14l-1.2 12.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 7Z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/><path d="M9.5 11.5a2.5 2.5 0 0 0 5 0"/></svg>'
    },
    {
      id: 'Travel',
      label: 'Travel',
      color: '#0891b2',
      bg: 'rgba(8, 145, 178, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.14"/><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.4 13.4 8.5 15.5 10.6 10.6 15.5 8.5" fill="currentColor" fill-opacity="0.3"/></svg>'
    },
    {
      id: 'Bills',
      label: 'Bills',
      color: '#dc2626',
      bg: 'rgba(220, 38, 38, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h14v18l-2.3-1.6L14.3 21 12 19.4 9.7 21l-2.4-1.6L5 21V3Z" fill="currentColor" fill-opacity="0.14"/><path d="M5 3h14v18l-2.3-1.6L14.3 21 12 19.4 9.7 21l-2.4-1.6L5 21V3Z"/><path d="M9 8h6"/><path d="M9 12h6"/><path d="M9 16h3.5"/></svg>'
    },
    {
      id: 'Education',
      label: 'Education',
      color: '#0f766e',
      bg: 'rgba(15, 118, 110, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5V5.5Z" fill="currentColor" fill-opacity="0.15"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3Z"/><path d="M9 8h7"/></svg>'
    },
    {
      id: 'Entertainment',
      label: 'Entertainment',
      color: '#7c3aed',
      bg: 'rgba(124, 58, 237, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3" fill="currentColor" fill-opacity="0.14"/><rect x="3" y="5" width="18" height="14" rx="3"/><polygon points="10 9.5 15.5 12 10 14.5 10 9.5" fill="currentColor"/></svg>'
    },
    {
      id: 'Others',
      label: 'Others',
      color: '#475569',
      bg: 'rgba(71, 85, 105, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="6.5" height="6.5" rx="2" fill="currentColor" fill-opacity="0.18"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" fill="currentColor" fill-opacity="0.18"/></svg>'
    }
  ];

  const INCOME_CATEGORIES = [
    {
      id: 'Salary',
      label: 'Salary',
      color: '#059669',
      bg: 'rgba(5, 150, 105, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5.5" width="19" height="13" rx="3" fill="currentColor" fill-opacity="0.15"/><rect x="2.5" y="5.5" width="19" height="13" rx="3"/><path d="M2.5 10h19"/><path d="M15.5 14.5h3"/></svg>'
    },
    {
      id: 'Freelance',
      label: 'Freelance',
      color: '#0d9488',
      bg: 'rgba(13, 148, 136, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="11.5" rx="2.5" fill="currentColor" fill-opacity="0.15"/><rect x="3.5" y="4.5" width="17" height="11.5" rx="2.5"/><path d="M2 19.5h20"/></svg>'
    },
    {
      id: 'Investments',
      label: 'Investments',
      color: '#0284c7',
      bg: 'rgba(2, 132, 199, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4" fill="currentColor" fill-opacity="0.12"/><path d="m7 15 3.5-3.5 3 2.5L17.5 9"/><path d="M14.5 9h3v3"/></svg>'
    },
    {
      id: 'Business',
      label: 'Business',
      color: '#16a34a',
      bg: 'rgba(22, 163, 74, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2.5" fill="currentColor" fill-opacity="0.15"/><rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7V5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2"/><path d="M3 12.5h18"/></svg>'
    },
    {
      id: 'Gifts & Bonus',
      label: 'Gifts & Bonus',
      color: '#7c3aed',
      bg: 'rgba(124, 58, 237, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="8" width="17" height="4" rx="1" fill="currentColor" fill-opacity="0.16"/><path d="M5 12h14v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20v-8Z"/><path d="M12 8v13.5"/><path d="M12 8H8.5a2 2 0 1 1 0-4C11 4 12 8 12 8Z"/><path d="M12 8h3.5a2 2 0 1 0 0-4C13 4 12 8 12 8Z"/></svg>'
    },
    {
      id: 'Other Income',
      label: 'Other Income',
      color: '#2563eb',
      bg: 'rgba(37, 99, 235, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.14"/><circle cx="12" cy="12" r="9"/><path d="M9 8.5h6M9 11.5h6M11 11.5c2 0 2 4-2 4l4 3"/></svg>'
    }
  ];

  const PAYMENT_METHODS = ['UPI', 'Card', 'Net Banking', 'Cash', 'Wallet'];

  const PAYMENT_MODE_ICONS = {
    UPI: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2" fill="currentColor" fill-opacity="0.2"/></svg>',
    Card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2.5" fill="currentColor" fill-opacity="0.16"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
    'Net Banking': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18L12 4 3 10Z" fill="currentColor" fill-opacity="0.18"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 18h18"/></svg>',
    Cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="2" fill="currentColor" fill-opacity="0.16"/><circle cx="12" cy="12" r="2.5"/></svg>',
    Wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="currentColor" fill-opacity="0.16"/><path d="M16 12h5v3h-5a1.5 1.5 0 0 1 0-3Z"/></svg>'
  };

  const TX_TAGS = [
    { id: 'Essential', label: 'Essential Need', color: '#0f766e', bg: 'rgba(15, 118, 110, 0.12)' },
    { id: 'Lifestyle', label: 'Lifestyle / Want', color: '#d97706', bg: 'rgba(217, 119, 6, 0.12)' },
    { id: 'Recurring', label: 'Recurring Bill', color: '#4f46e5', bg: 'rgba(79, 70, 229, 0.12)' },
    { id: 'Savings', label: 'Growth / Income', color: '#0284c7', bg: 'rgba(2, 132, 199, 0.12)' }
  ];

  const QUICK_AMOUNTS = [100, 500, 1000, 2500];

  const CURRENCY = {
    code: 'INR',
    symbol: '₹',
    locale: 'en-IN',
    label: 'Indian Rupee (₹ INR)'
  };

  const DEFAULT_BUDGETS = {
    budgetConfigured: false,
    monthlyBudget: 0,
    savingsGoal: 0,
    categories: {
      Food: 0,
      Shopping: 0,
      Travel: 0,
      Bills: 0,
      Education: 0,
      Entertainment: 0,
      Others: 0
    }
  };

  const UPI_CONSTANTS = {
    MIN_AMOUNT_INR: 1,
    MAX_AMOUNT_INR: 100000,
    PAYMENT_STATUS: {
      VERIFIED: 'VERIFIED',
      INTENT_CONFIRMED: 'INTENT_CONFIRMED',
      USER_REPORTED_PAID: 'USER_REPORTED_PAID',
      PENDING: 'PENDING',
      FAILED: 'FAILED',
      CANCELLED: 'CANCELLED',
      UNKNOWN: 'UNKNOWN'
    },
    KNOWN_UPI_APPS: [
      {
        id: 'any',
        packageName: '',
        appName: 'Any UPI App',
        shortCode: 'UPI',
        schemePrefix: 'upi://pay',
        accent: '#064e3b'
      },
      {
        id: 'gpay',
        packageName: 'com.google.android.apps.nbu.paisa.user',
        appName: 'Google Pay',
        shortCode: 'GPay',
        schemePrefix: 'upi://pay',
        accent: '#1a73e8'
      },
      {
        id: 'phonepe',
        packageName: 'com.phonepe.app',
        appName: 'PhonePe',
        shortCode: 'PhonePe',
        schemePrefix: 'upi://pay',
        accent: '#5f259f'
      },
      {
        id: 'paytm',
        packageName: 'net.one97.paytm',
        appName: 'Paytm',
        shortCode: 'Paytm',
        schemePrefix: 'upi://pay',
        accent: '#00baf2'
      },
      {
        id: 'bhim',
        packageName: 'in.org.npci.upiapp',
        appName: 'BHIM UPI',
        shortCode: 'BHIM',
        schemePrefix: 'upi://pay',
        accent: '#f97316'
      },
      {
        id: 'amazonpay',
        packageName: 'in.amazon.mShop.android.shopping',
        appName: 'Amazon Pay',
        shortCode: 'Amazon',
        schemePrefix: 'upi://pay',
        accent: '#ff9900'
      },
      {
        id: 'cred',
        packageName: 'com.dreamplug.androidapp',
        appName: 'CRED UPI',
        shortCode: 'CRED',
        schemePrefix: 'upi://pay',
        accent: '#0f172a'
      }
    ]
  };

  function getCategoryMeta(type, categoryId) {
    const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    return list.find((c) => c.id === categoryId) || list[list.length - 1];
  }

  function getTagMeta(tagId) {
    return TX_TAGS.find((t) => t.id === tagId) || TX_TAGS[0];
  }

  function getPaymentModeIcon(method) {
    return PAYMENT_MODE_ICONS[method] || PAYMENT_MODE_ICONS.UPI;
  }

  const exported = {
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    PAYMENT_METHODS,
    PAYMENT_MODE_ICONS,
    TX_TAGS,
    QUICK_AMOUNTS,
    CURRENCY,
    DEFAULT_BUDGETS,
    UPI_CONSTANTS,
    getCategoryMeta,
    getTagMeta,
    getPaymentModeIcon
  };

  global.HasatzConstants = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
