/* ==========================================================================
   HASATZ EXPENSE - Constants, Categories, Tags, Presets (Indian Rupee INR)
   ========================================================================== */

(function (global) {
  'use strict';

  const EXPENSE_CATEGORIES = [
    {
      id: 'Food',
      label: 'Food',
      color: '#ea580c',
      bg: 'rgba(234, 88, 12, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>'
    },
    {
      id: 'Shopping',
      label: 'Shopping',
      color: '#db2777',
      bg: 'rgba(219, 39, 119, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>'
    },
    {
      id: 'Travel',
      label: 'Travel',
      color: '#0891b2',
      bg: 'rgba(8, 145, 178, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>'
    },
    {
      id: 'Bills',
      label: 'Bills',
      color: '#dc2626',
      bg: 'rgba(220, 38, 38, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/></svg>'
    },
    {
      id: 'Education',
      label: 'Education',
      color: '#0f766e',
      bg: 'rgba(15, 118, 110, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>'
    },
    {
      id: 'Entertainment',
      label: 'Entertainment',
      color: '#7c3aed',
      bg: 'rgba(124, 58, 237, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/></svg>'
    },
    {
      id: 'Others',
      label: 'Others',
      color: '#475569',
      bg: 'rgba(71, 85, 105, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>'
    }
  ];

  const INCOME_CATEGORIES = [
    {
      id: 'Salary',
      label: 'Salary',
      color: '#059669',
      bg: 'rgba(5, 150, 105, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>'
    },
    {
      id: 'Freelance',
      label: 'Freelance',
      color: '#0d9488',
      bg: 'rgba(13, 148, 136, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="12" x="3" y="4" rx="2" ry="2"/><line x1="2" x2="22" y1="20" y2="20"/></svg>'
    },
    {
      id: 'Investments',
      label: 'Investments',
      color: '#0284c7',
      bg: 'rgba(2, 132, 199, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>'
    },
    {
      id: 'Business',
      label: 'Business',
      color: '#16a34a',
      bg: 'rgba(22, 163, 74, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg>'
    },
    {
      id: 'Gifts & Bonus',
      label: 'Gifts & Bonus',
      color: '#7c3aed',
      bg: 'rgba(124, 58, 237, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect width="20" height="5" x="2" y="7"/><line x1="12" x2="12" y1="22" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>'
    },
    {
      id: 'Other Income',
      label: 'Other Income',
      color: '#2563eb',
      bg: 'rgba(37, 99, 235, 0.12)',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/></svg>'
    }
  ];

  const PAYMENT_METHODS = ['UPI', 'Card', 'Net Banking', 'Cash', 'Wallet'];

  const TX_TAGS = [
    { id: 'Essential', label: 'Essential Need', color: '#0f766e', bg: 'rgba(15, 118, 110, 0.12)' },
    { id: 'Lifestyle', label: 'Lifestyle / Want', color: '#d97706', bg: 'rgba(217, 119, 6, 0.12)' },
    { id: 'Recurring', label: 'Recurring Bill', color: '#4f46e5', bg: 'rgba(79, 70, 229, 0.12)' },
    { id: 'Savings', label: 'Growth / Income', color: '#0284c7', bg: 'rgba(2, 132, 199, 0.12)' }
  ];

  const QUICK_PRESETS = [
    { label: 'Chai & Snacks', type: 'expense', category: 'Food', amount: 50, method: 'UPI', tag: 'Lifestyle' },
    { label: 'Auto / Metro', type: 'expense', category: 'Travel', amount: 120, method: 'UPI', tag: 'Essential' },
    { label: 'Groceries', type: 'expense', category: 'Food', amount: 650, method: 'UPI', tag: 'Essential' },
    { label: 'Wi-Fi / Mobile', type: 'expense', category: 'Bills', amount: 799, method: 'UPI', tag: 'Recurring' },
    { label: 'Movie / OTT', type: 'expense', category: 'Entertainment', amount: 299, method: 'Card', tag: 'Lifestyle' },
    { label: 'Monthly Salary', type: 'income', category: 'Salary', amount: '', method: 'Net Banking', tag: 'Savings' }
  ];

  const QUICK_AMOUNTS = [100, 500, 1000, 2500];

  const CURRENCY = {
    code: 'INR',
    symbol: '₹',
    locale: 'en-IN',
    label: 'Indian Rupee (₹ INR)'
  };

  const DEFAULT_BUDGETS = {
    monthlyBudget: 30000,
    savingsGoal: 10000,
    categories: {
      Food: 6000,
      Shopping: 4000,
      Travel: 3500,
      Bills: 9000,
      Education: 3000,
      Entertainment: 2500,
      Others: 2000
    }
  };

  function getCategoryMeta(type, categoryId) {
    const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    return list.find((c) => c.id === categoryId) || list[list.length - 1];
  }

  function getTagMeta(tagId) {
    return TX_TAGS.find((t) => t.id === tagId) || TX_TAGS[0];
  }

  global.HasatzConstants = {
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    PAYMENT_METHODS,
    TX_TAGS,
    QUICK_PRESETS,
    QUICK_AMOUNTS,
    CURRENCY,
    DEFAULT_BUDGETS,
    getCategoryMeta,
    getTagMeta
  };
})(window);
