/* ==========================================================================
   HASATZ EXPENSE - Main Application Controller (Premium UI + Unique Transactions)
   ========================================================================== */

(function (global) {
  'use strict';

  const C = global.HasatzConstants;
  const Store = global.HasatzStorage;
  const Charts = global.HasatzCharts;
  const UI = global.HasatzUI;

  const VIEW_META = {
    dashboard: {
      title: 'Financial Overview',
      subtitle: 'Your monthly ₹ income, expenses, savings & budget health'
    },
    transactions: {
      title: 'Smart Transaction Ledger',
      subtitle: 'Date-grouped INR ledger with quick presets, tags & repeat actions'
    },
    analytics: {
      title: 'Expense Analytics',
      subtitle: 'Cashflow trends, daily burn rate & category insights'
    },
    budgets: {
      title: 'Monthly Budgets',
      subtitle: 'Manage spending limits (₹) and savings targets'
    },
    settings: {
      title: 'Account & Preferences',
      subtitle: 'Manage your email session, theme & data export'
    }
  };

  const state = {
    currentUser: null,
    transactions: [],
    budgets: C.DEFAULT_BUDGETS,
    activeMonth: Store.getCurrentYearMonth(),
    theme: 'light',
    activeView: 'dashboard',
    authMode: 'signin',
    editingTxId: null,
    confirmAction: null,
    modalType: 'expense',
    modalMethod: C.PAYMENT_METHODS[0],
    modalTag: 'Essential',
    filters: {
      quickPill: 'all', // 'all' | 'expense' | 'income' | 'upi' | 'essential' | 'high'
      search: '',
      type: 'all',
      category: 'all',
      method: 'all',
      scope: 'month',
      sort: 'date-desc'
    }
  };

  /* ------------------------------------------------------------------------
     Auth Screen & Session Gating
     ------------------------------------------------------------------------ */
  function setAuthMode(mode) {
    state.authMode = mode;
    const nameGroup = document.getElementById('authNameGroup');
    const nameInput = document.getElementById('authNameInput');
    const submitBtn = document.getElementById('authSubmitBtn');
    const hintEl = document.getElementById('authSwitchHint');
    const errorEl = document.getElementById('authErrorBox');

    if (errorEl) {
      errorEl.textContent = '';
      errorEl.classList.remove('visible');
    }

    document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-auth-mode') === mode);
    });

    if (mode === 'signup') {
      nameGroup.classList.remove('is-hidden');
      nameInput.required = true;
      submitBtn.textContent = 'Create Account & Start Tracking';
      hintEl.innerHTML = 'Already have an email account? <button type="button" class="auth-link-btn" id="authQuickSwitchBtn">Sign in instead</button>';
    } else {
      nameGroup.classList.add('is-hidden');
      nameInput.required = false;
      submitBtn.textContent = 'Sign In with Email';
      hintEl.innerHTML = 'New to HASATZ EXPENSE? <button type="button" class="auth-link-btn" id="authQuickSwitchBtn">Create an account</button>';
    }

    const switchBtn = document.getElementById('authQuickSwitchBtn');
    if (switchBtn) {
      switchBtn.addEventListener('click', () => {
        setAuthMode(state.authMode === 'signin' ? 'signup' : 'signin');
      });
    }
  }

  function showAuthError(msg) {
    const errorEl = document.getElementById('authErrorBox');
    if (!errorEl) return;
    errorEl.textContent = msg;
    errorEl.classList.add('visible');
  }

  function unlockAppForUser(user) {
    state.currentUser = user;
    const bundle = Store.loadUserBundle(user.email);
    state.transactions = bundle.transactions;
    state.budgets = bundle.budgets;
    state.activeMonth = bundle.activeMonth;

    document.getElementById('authScreen').classList.add('is-hidden');
    document.getElementById('appShell').classList.remove('is-hidden');

    UI.renderUserProfile(user);
    switchView('dashboard');
  }

  function lockAppToAuth() {
    state.currentUser = null;
    state.transactions = [];
    document.getElementById('appShell').classList.add('is-hidden');
    document.getElementById('authScreen').classList.remove('is-hidden');
    document.getElementById('authForm').reset();
    setAuthMode('signin');
  }

  function handleAuthSubmit(e) {
    e.preventDefault();
    const name = document.getElementById('authNameInput').value;
    const email = document.getElementById('authEmailInput').value;
    const passcode = document.getElementById('authPassInput').value;

    const result =
      state.authMode === 'signup'
        ? Store.registerUser({ name, email, passcode })
        : Store.loginUser({ email, passcode });

    if (!result.ok) {
      showAuthError(result.error);
      if (result.code === 'NOT_FOUND') {
        setAuthMode('signup');
        document.getElementById('authEmailInput').value = email;
        showAuthError('Email not registered yet — enter your name below to create your account.');
        document.getElementById('authNameInput').focus();
      }
      return;
    }

    unlockAppForUser(result.user);
    UI.showToast(`Signed in as ${result.user.email}`, 'success');
  }

  function persistCurrentBundle() {
    if (!state.currentUser) return;
    Store.saveUserBundle(state.currentUser.email, {
      transactions: state.transactions,
      budgets: state.budgets,
      activeMonth: state.activeMonth
    });
  }

  /* ------------------------------------------------------------------------
     Data Computation Helpers
     ------------------------------------------------------------------------ */
  function getMonthTransactions(ym) {
    return state.transactions
      .filter((tx) => (tx.date || '').startsWith(ym))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  function computeMonthlyMetrics(monthTxs) {
    let totalIncome = 0;
    let totalExpense = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    const categorySpendMap = {};

    C.EXPENSE_CATEGORIES.forEach((cat) => {
      categorySpendMap[cat.id] = 0;
    });

    monthTxs.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'income') {
        totalIncome += amt;
        incomeCount += 1;
      } else {
        totalExpense += amt;
        expenseCount += 1;
        const catKey = Object.prototype.hasOwnProperty.call(categorySpendMap, tx.category) ? tx.category : 'Others';
        categorySpendMap[catKey] += amt;
      }
    });

    const netBalance = totalIncome - totalExpense;
    const savings = Math.max(0, netBalance);
    const savingsRate = totalIncome > 0 ? Math.max(0, (netBalance / totalIncome) * 100) : 0;

    return {
      totalIncome,
      totalExpense,
      netBalance,
      savings,
      savingsRate,
      incomeCount,
      expenseCount,
      categorySpendMap
    };
  }

  function buildDonutItems(categorySpendMap) {
    return C.EXPENSE_CATEGORIES.map((cat) => ({
      label: cat.label,
      color: cat.color,
      value: categorySpendMap[cat.id] || 0
    }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
  }

  function buildSixMonthSeries(anchorYm) {
    const [y, m] = anchorYm.split('-').map(Number);
    const result = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(y, m - 1 - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const txs = getMonthTransactions(ym);
      const inc = txs.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
      const exp = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
      result.push({
        ym,
        label: d.toLocaleDateString('en-IN', { month: 'short' }),
        fullLabel: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
        income: inc,
        expense: exp
      });
    }
    return result;
  }

  function buildDailySpendPoints(ym, monthTxs) {
    const [y, m] = ym.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const dailyTotals = new Array(daysInMonth).fill(0);

    monthTxs.forEach((tx) => {
      if (tx.type !== 'expense' || !tx.date) return;
      const day = parseInt(tx.date.split('-')[2], 10);
      if (day >= 1 && day <= daysInMonth) {
        dailyTotals[day - 1] += Number(tx.amount) || 0;
      }
    });

    let cumulative = 0;
    return dailyTotals.map((amt, idx) => {
      cumulative += amt;
      const dayNum = idx + 1;
      const d = new Date(y, m - 1, dayNum);
      return {
        dayLabel: String(dayNum),
        fullDate: d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' }),
        amount: amt,
        cumulative
      };
    });
  }

  function getFilteredHistoryTransactions() {
    const { quickPill, search, type, category, method, scope, sort } = state.filters;
    const q = search.trim().toLowerCase();

    let list = state.transactions.filter((tx) => {
      if (scope === 'month' && !(tx.date || '').startsWith(state.activeMonth)) return false;
      if (type !== 'all' && tx.type !== type) return false;
      if (category !== 'all' && tx.category !== category) return false;
      if (method !== 'all' && (tx.method || 'UPI') !== method) return false;

      if (quickPill === 'expense' && tx.type !== 'expense') return false;
      if (quickPill === 'income' && tx.type !== 'income') return false;
      if (quickPill === 'upi' && (tx.method || 'UPI') !== 'UPI') return false;
      if (quickPill === 'essential' && (tx.tag || 'Essential') !== 'Essential') return false;
      if (quickPill === 'high' && Number(tx.amount) < 1000) return false;

      if (q) {
        const hay = `${tx.title} ${tx.category} ${tx.notes || ''} ${tx.method || ''} ${tx.tag || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = list.slice().sort((a, b) => {
      if (sort === 'date-asc') return (a.date || '').localeCompare(b.date || '');
      if (sort === 'amount-desc') return Number(b.amount) - Number(a.amount);
      if (sort === 'amount-asc') return Number(a.amount) - Number(b.amount);
      return (b.date || '').localeCompare(a.date || '');
    });

    return list;
  }

  /* ------------------------------------------------------------------------
     Render Orchestrator
     ------------------------------------------------------------------------ */
  function renderAll() {
    if (!state.currentUser) return;
    const ym = state.activeMonth;
    const monthTxs = getMonthTransactions(ym);
    const metrics = computeMonthlyMetrics(monthTxs);
    const donutItems = buildDonutItems(metrics.categorySpendMap);
    const sixMonthSeries = buildSixMonthSeries(ym);
    const formatMoneyFn = (v) => UI.formatMoney(v);

    const monthLabelEl = document.getElementById('activeMonthLabel');
    const monthInputEl = document.getElementById('monthPickerInput');
    if (monthLabelEl) monthLabelEl.textContent = UI.formatMonthLabel(ym, true);
    if (monthInputEl) monthInputEl.value = ym;

    const overviewMonthEl = document.getElementById('overviewMonthName');
    if (overviewMonthEl) overviewMonthEl.textContent = UI.formatMonthLabel(ym, false);

    UI.renderDashboardKPIs(metrics, state.budgets);
    UI.renderDonutLegend(donutItems, metrics.totalExpense);
    UI.renderDashboardBudgetWidget(metrics.categorySpendMap, metrics.totalExpense, state.budgets);
    UI.renderRecentTransactions(monthTxs);

    const filteredHistory = getFilteredHistoryTransactions();
    UI.renderHistoryList(filteredHistory, state.filters.sort);
    UI.renderAnalyticsInsights(monthTxs, ym);
    UI.renderBudgetsView(metrics.categorySpendMap, state.budgets);

    requestAnimationFrame(() => {
      if (state.activeView === 'dashboard') {
        Charts.renderCashflowBarChart(
          document.getElementById('dashCashflowChart'),
          sixMonthSeries,
          { formatMoney: formatMoneyFn }
        );
        Charts.renderDonutChart(
          document.getElementById('dashDonutChart'),
          donutItems,
          { formatMoney: formatMoneyFn }
        );
      } else if (state.activeView === 'analytics') {
        const dailyPoints = buildDailySpendPoints(ym, monthTxs);
        Charts.renderDailySpendChart(
          document.getElementById('analyticsDailyChart'),
          dailyPoints,
          { formatMoney: formatMoneyFn }
        );
        Charts.renderCashflowBarChart(
          document.getElementById('analyticsCashflowChart'),
          sixMonthSeries,
          { formatMoney: formatMoneyFn }
        );
        Charts.renderDonutChart(
          document.getElementById('analyticsDonutChart'),
          donutItems,
          { formatMoney: formatMoneyFn }
        );
        const budgetRows = C.EXPENSE_CATEGORIES.map((cat) => ({
          label: cat.label,
          color: cat.color,
          spent: metrics.categorySpendMap[cat.id] || 0,
          budget: Number(state.budgets.categories[cat.id]) || 0
        }));
        Charts.renderBudgetComparisonChart(
          document.getElementById('analyticsBudgetChart'),
          budgetRows,
          { formatMoney: formatMoneyFn }
        );
      }
    });
  }

  /* ------------------------------------------------------------------------
     Theme & View Navigation
     ------------------------------------------------------------------------ */
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    const isDark = theme === 'dark';
    document.querySelectorAll('.icon-sun').forEach((el) => (el.style.display = isDark ? 'block' : 'none'));
    document.querySelectorAll('.icon-moon').forEach((el) => (el.style.display = isDark ? 'none' : 'block'));

    const themeSelect = document.getElementById('settingThemeSelect');
    if (themeSelect) themeSelect.value = theme;
  }

  function toggleTheme() {
    const next = state.theme === 'dark' ? 'light' : 'dark';
    Store.saveTheme(next);
    applyTheme(next);
    if (state.currentUser) renderAll();
    UI.showToast(`Switched to ${next} mode`, 'info');
  }

  function switchView(viewId) {
    if (!state.currentUser || !VIEW_META[viewId]) return;
    state.activeView = viewId;

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewId}`);
    });

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-nav') === viewId);
    });

    const meta = VIEW_META[viewId];
    const titleEl = document.getElementById('topbarPageTitle');
    const subEl = document.getElementById('topbarPageSubtitle');
    if (titleEl) titleEl.textContent = meta.title;
    if (subEl) subEl.textContent = meta.subtitle;

    renderAll();
    window.scrollTo({ top: 0 });
  }

  function shiftMonth(delta) {
    if (!state.currentUser) return;
    const [y, m] = state.activeMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    state.activeMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    persistCurrentBundle();
    renderAll();
  }

  /* ------------------------------------------------------------------------
     Unique Transaction Modal Controls (Presets, Quick Amounts, Pills)
     ------------------------------------------------------------------------ */
  function renderModalStaticControls() {
    const presetsEl = document.getElementById('txPresetChips');
    if (presetsEl) {
      presetsEl.innerHTML = C.QUICK_PRESETS.map(
        (p, idx) =>
          `<button type="button" class="preset-chip" data-preset-idx="${idx}">${UI.escapeHtml(p.label)}${p.amount ? ` ₹${p.amount}` : ''}</button>`
      ).join('');
    }

    const amountsEl = document.getElementById('txQuickAmounts');
    if (amountsEl) {
      amountsEl.innerHTML = C.QUICK_AMOUNTS.map(
        (amt) => `<button type="button" class="quick-amt-chip" data-add-amt="${amt}">+₹${amt.toLocaleString('en-IN')}</button>`
      ).join('');
    }

    const methodEl = document.getElementById('txMethodPills');
    if (methodEl) {
      methodEl.innerHTML = C.PAYMENT_METHODS.map(
        (m) => `<button type="button" class="option-pill-btn" data-method="${UI.escapeHtml(m)}">${UI.escapeHtml(m)}</button>`
      ).join('');
    }

    const tagEl = document.getElementById('txTagPills');
    if (tagEl) {
      tagEl.innerHTML = C.TX_TAGS.map(
        (t) => `<button type="button" class="option-pill-btn" data-tag="${UI.escapeHtml(t.id)}">${UI.escapeHtml(t.label)}</button>`
      ).join('');
    }
  }

  function setModalMethod(method) {
    state.modalMethod = method;
    document.querySelectorAll('#txMethodPills .option-pill-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-method') === method);
    });
  }

  function setModalTag(tagId) {
    state.modalTag = tagId;
    document.querySelectorAll('#txTagPills .option-pill-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tag') === tagId);
    });
  }

  function populateModalCategories(type, selectedCategory) {
    const select = document.getElementById('txCategoryInput');
    if (!select) return;
    const list = type === 'income' ? C.INCOME_CATEGORIES : C.EXPENSE_CATEGORIES;
    select.innerHTML = list
      .map((cat) => `<option value="${UI.escapeHtml(cat.id)}">${UI.escapeHtml(cat.label)}</option>`)
      .join('');
    if (selectedCategory && list.some((c) => c.id === selectedCategory)) {
      select.value = selectedCategory;
    }
  }

  function setModalType(type, selectedCategory) {
    state.modalType = type;
    document.querySelectorAll('.type-toggle-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-type') === type);
    });
    populateModalCategories(type, selectedCategory);
    if (!state.editingTxId) {
      setModalTag(type === 'income' ? 'Savings' : 'Essential');
    }
  }

  function openTransactionModal(txId, defaultType, duplicateFromTx) {
    if (!state.currentUser) return;
    const modal = document.getElementById('txModalBackdrop');
    const form = document.getElementById('txForm');
    const titleEl = document.getElementById('txModalTitle');
    const submitBtn = document.getElementById('txSubmitBtn');
    const errorEl = document.getElementById('txFormError');
    const presetSection = document.getElementById('txPresetSection');
    if (errorEl) errorEl.textContent = '';

    form.reset();

    if (txId) {
      const tx = state.transactions.find((t) => t.id === txId);
      if (!tx) return;
      state.editingTxId = tx.id;
      titleEl.textContent = 'Edit Transaction';
      submitBtn.textContent = 'Save Changes';
      if (presetSection) presetSection.classList.add('is-hidden');

      setModalType(tx.type, tx.category);
      setModalMethod(tx.method || 'UPI');
      setModalTag(tx.tag || (tx.type === 'income' ? 'Savings' : 'Essential'));

      document.getElementById('txTitleInput').value = tx.title;
      document.getElementById('txAmountInput').value = tx.amount;
      document.getElementById('txDateInput').value = tx.date;
      document.getElementById('txNotesInput').value = tx.notes || '';
    } else if (duplicateFromTx) {
      state.editingTxId = null;
      titleEl.textContent = 'Repeat Transaction (₹)';
      submitBtn.textContent = 'Save Repeated Entry';
      if (presetSection) presetSection.classList.remove('is-hidden');

      setModalType(duplicateFromTx.type, duplicateFromTx.category);
      setModalMethod(duplicateFromTx.method || 'UPI');
      setModalTag(duplicateFromTx.tag || (duplicateFromTx.type === 'income' ? 'Savings' : 'Essential'));

      document.getElementById('txTitleInput').value = duplicateFromTx.title;
      document.getElementById('txAmountInput').value = duplicateFromTx.amount;
      document.getElementById('txDateInput').value = new Date().toISOString().slice(0, 10);
      document.getElementById('txNotesInput').value = duplicateFromTx.notes || '';
    } else {
      state.editingTxId = null;
      titleEl.textContent = 'Add Transaction (₹)';
      submitBtn.textContent = 'Save Entry';
      if (presetSection) presetSection.classList.remove('is-hidden');

      setModalType(defaultType || 'expense');
      setModalMethod('UPI');

      const currentYm = Store.getCurrentYearMonth();
      const todayStr = new Date().toISOString().slice(0, 10);
      const defaultDate = state.activeMonth === currentYm ? todayStr : `${state.activeMonth}-01`;
      document.getElementById('txDateInput').value = defaultDate;
    }

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => document.getElementById('txTitleInput').focus(), 80);
  }

  function closeTransactionModal() {
    const modal = document.getElementById('txModalBackdrop');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    state.editingTxId = null;
  }

  function handleTransactionSubmit(e) {
    e.preventDefault();
    if (!state.currentUser) return;
    const errorEl = document.getElementById('txFormError');
    const title = document.getElementById('txTitleInput').value.trim();
    const amountRaw = parseFloat(document.getElementById('txAmountInput').value);
    const category = document.getElementById('txCategoryInput').value;
    const date = document.getElementById('txDateInput').value;
    const notes = document.getElementById('txNotesInput').value.trim();

    if (!title) {
      errorEl.textContent = 'Please enter a title or description.';
      return;
    }
    if (isNaN(amountRaw) || amountRaw <= 0) {
      errorEl.textContent = 'Please enter a valid ₹ amount greater than 0.';
      return;
    }
    if (!date) {
      errorEl.textContent = 'Please select a valid date.';
      return;
    }

    const amount = Math.round(amountRaw * 100) / 100;

    if (state.editingTxId) {
      const idx = state.transactions.findIndex((t) => t.id === state.editingTxId);
      if (idx !== -1) {
        state.transactions[idx] = {
          ...state.transactions[idx],
          type: state.modalType,
          title,
          amount,
          category,
          date,
          method: state.modalMethod,
          tag: state.modalTag,
          notes
        };
        UI.showToast('Entry updated successfully', 'success');
      }
    } else {
      const newTx = {
        id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: state.modalType,
        title,
        amount,
        category,
        date,
        method: state.modalMethod,
        tag: state.modalTag,
        notes
      };
      state.transactions.unshift(newTx);
      const txYm = date.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(txYm) && txYm !== state.activeMonth) {
        state.activeMonth = txYm;
      }
      UI.showToast(`${state.modalType === 'income' ? 'Income' : 'Expense'} saved (${UI.formatMoney(amount)})`, 'success');
    }

    persistCurrentBundle();
    closeTransactionModal();
    renderAll();
  }

  /* ------------------------------------------------------------------------
     Confirm Modal
     ------------------------------------------------------------------------ */
  function openConfirmModal({ title, message, confirmLabel, onConfirm }) {
    const modal = document.getElementById('confirmModalBackdrop');
    document.getElementById('confirmModalTitle').textContent = title;
    document.getElementById('confirmModalMessage').textContent = message;
    document.getElementById('confirmModalActionBtn').textContent = confirmLabel || 'Confirm';
    state.confirmAction = onConfirm;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeConfirmModal() {
    const modal = document.getElementById('confirmModalBackdrop');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    state.confirmAction = null;
  }

  function requestDeleteTransaction(txId) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    openConfirmModal({
      title: 'Delete Entry',
      message: `Delete "${tx.title}" (${UI.formatMoney(tx.amount)})? This action cannot be undone.`,
      confirmLabel: 'Delete',
      onConfirm: () => {
        state.transactions = state.transactions.filter((t) => t.id !== txId);
        persistCurrentBundle();
        renderAll();
        UI.showToast('Entry deleted', 'info');
      }
    });
  }

  /* ------------------------------------------------------------------------
     Filters, Budgets & CSV Export
     ------------------------------------------------------------------------ */
  function populateHistoryFilters() {
    const catSelect = document.getElementById('filterCategory');
    if (catSelect) {
      const expOptions = C.EXPENSE_CATEGORIES.map(
        (c) => `<option value="${UI.escapeHtml(c.id)}">${UI.escapeHtml(c.label)} (Expense)</option>`
      ).join('');
      const incOptions = C.INCOME_CATEGORIES.map(
        (c) => `<option value="${UI.escapeHtml(c.id)}">${UI.escapeHtml(c.label)} (Income)</option>`
      ).join('');
      catSelect.innerHTML = `<option value="all">All Categories</option>${expOptions}${incOptions}`;
    }

    const methodSelect = document.getElementById('filterMethod');
    if (methodSelect) {
      methodSelect.innerHTML = `<option value="all">All Modes</option>${C.PAYMENT_METHODS.map(
        (m) => `<option value="${UI.escapeHtml(m)}">${UI.escapeHtml(m)}</option>`
      ).join('')}`;
    }
  }

  function handleSaveBudgets(e) {
    e.preventDefault();
    if (!state.currentUser) return;
    const monthlyBudget = Math.max(0, parseFloat(document.getElementById('inputMonthlyBudget').value) || 0);
    const savingsGoal = Math.max(0, parseFloat(document.getElementById('inputSavingsGoal').value) || 0);
    const categories = { ...state.budgets.categories };

    document.querySelectorAll('.cat-budget-input').forEach((input) => {
      const cat = input.getAttribute('data-category');
      categories[cat] = Math.max(0, parseFloat(input.value) || 0);
    });

    state.budgets = { monthlyBudget, savingsGoal, categories };
    persistCurrentBundle();
    renderAll();
    UI.showToast('Monthly ₹ budget limits saved', 'success');
  }

  function handleExportCSV(onlyFiltered) {
    if (!state.currentUser) return;
    const rows = onlyFiltered ? getFilteredHistoryTransactions() : getMonthTransactions(state.activeMonth);
    const exportList = rows.length > 0 ? rows : state.transactions;

    if (exportList.length === 0) {
      UI.showToast('No entries available to export yet', 'warning');
      return;
    }

    const suffix = onlyFiltered && state.filters.scope === 'all' ? 'all-time' : state.activeMonth;
    Store.exportTransactionsToCSV(exportList, `hasatz-expense-inr-${suffix}.csv`);
    UI.showToast(`Exported ${exportList.length} records to CSV`, 'success');
  }

  function handleLogout() {
    Store.logoutUser();
    lockAppToAuth();
    UI.showToast('Signed out securely', 'info');
  }

  /* ------------------------------------------------------------------------
     Event Binding & Init
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Auth Tabs & Form
    document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => setAuthMode(btn.getAttribute('data-auth-mode')));
    });
    document.getElementById('authForm').addEventListener('submit', handleAuthSubmit);
    document.getElementById('authThemeToggleBtn').addEventListener('click', toggleTheme);

    // Logout Buttons
    document.getElementById('sidebarLogoutBtn').addEventListener('click', handleLogout);
    document.getElementById('settingsLogoutBtn').addEventListener('click', handleLogout);

    // Navigation
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.getAttribute('data-nav')));
    });

    // Month Switcher
    document.getElementById('prevMonthBtn').addEventListener('click', () => shiftMonth(-1));
    document.getElementById('nextMonthBtn').addEventListener('click', () => shiftMonth(1));
    document.getElementById('monthPickerInput').addEventListener('change', (e) => {
      if (e.target.value && state.currentUser) {
        state.activeMonth = e.target.value;
        persistCurrentBundle();
        renderAll();
      }
    });

    // Theme toggles
    document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);
    document.getElementById('settingThemeSelect').addEventListener('change', (e) => {
      Store.saveTheme(e.target.value);
      applyTheme(e.target.value);
      if (state.currentUser) renderAll();
    });

    // Open Add Transaction Modal buttons
    document.querySelectorAll('[data-open-tx-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const defaultType = btn.getAttribute('data-default-type') || 'expense';
        openTransactionModal(null, defaultType);
      });
    });

    // Modal controls
    document.getElementById('closeTxModalBtn').addEventListener('click', closeTransactionModal);
    document.getElementById('cancelTxModalBtn').addEventListener('click', closeTransactionModal);
    document.getElementById('txModalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'txModalBackdrop') closeTransactionModal();
    });

    document.querySelectorAll('.type-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', () => setModalType(btn.getAttribute('data-type')));
    });

    // Quick Presets in Modal
    document.getElementById('txPresetChips').addEventListener('click', (e) => {
      const chip = e.target.closest('.preset-chip[data-preset-idx]');
      if (!chip) return;
      const preset = C.QUICK_PRESETS[Number(chip.getAttribute('data-preset-idx'))];
      if (!preset) return;
      setModalType(preset.type, preset.category);
      setModalMethod(preset.method);
      setModalTag(preset.tag);
      document.getElementById('txTitleInput').value = preset.label;
      if (preset.amount) {
        document.getElementById('txAmountInput').value = preset.amount;
      } else {
        document.getElementById('txAmountInput').value = '';
        document.getElementById('txAmountInput').focus();
      }
    });

    // Quick Amount Chips in Modal
    document.getElementById('txQuickAmounts').addEventListener('click', (e) => {
      const chip = e.target.closest('.quick-amt-chip[data-add-amt]');
      if (!chip) return;
      const addVal = Number(chip.getAttribute('data-add-amt')) || 0;
      const input = document.getElementById('txAmountInput');
      const cur = parseFloat(input.value) || 0;
      input.value = cur + addVal;
    });

    // Modal Payment Mode & Tag Pills
    document.getElementById('txMethodPills').addEventListener('click', (e) => {
      const btn = e.target.closest('.option-pill-btn[data-method]');
      if (btn) setModalMethod(btn.getAttribute('data-method'));
    });

    document.getElementById('txTagPills').addEventListener('click', (e) => {
      const btn = e.target.closest('.option-pill-btn[data-tag]');
      if (btn) setModalTag(btn.getAttribute('data-tag'));
    });

    document.getElementById('txForm').addEventListener('submit', handleTransactionSubmit);

    // Confirm Modal
    document.getElementById('closeConfirmModalBtn').addEventListener('click', closeConfirmModal);
    document.getElementById('cancelConfirmModalBtn').addEventListener('click', closeConfirmModal);
    document.getElementById('confirmModalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'confirmModalBackdrop') closeConfirmModal();
    });
    document.getElementById('confirmModalActionBtn').addEventListener('click', () => {
      if (typeof state.confirmAction === 'function') state.confirmAction();
      closeConfirmModal();
    });

    // Transaction Repeat / Edit / Delete delegation
    ['recentTxList', 'historyTxList'].forEach((listId) => {
      const el = document.getElementById(listId);
      if (!el) return;
      el.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const id = btn.getAttribute('data-id');
        if (action === 'edit') openTransactionModal(id);
        if (action === 'delete') requestDeleteTransaction(id);
        if (action === 'duplicate') {
          const orig = state.transactions.find((t) => t.id === id);
          if (orig) openTransactionModal(null, orig.type, orig);
        }
      });
    });

    // Donut legend click -> filter in History
    document.getElementById('donutLegend').addEventListener('click', (e) => {
      const item = e.target.closest('.legend-item[data-category]');
      if (!item) return;
      const cat = item.getAttribute('data-category');
      state.filters.type = 'expense';
      state.filters.category = cat;
      state.filters.scope = 'month';
      state.filters.quickPill = 'all';
      document.getElementById('filterType').value = 'expense';
      document.getElementById('filterCategory').value = cat;
      document.getElementById('filterScope').value = 'month';
      document.querySelectorAll('.quick-pill-btn').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-quick-pill') === 'all');
      });
      switchView('transactions');
    });

    // Quick Filter Pills in Transactions View
    document.getElementById('quickFilterPills').addEventListener('click', (e) => {
      const btn = e.target.closest('.quick-pill-btn[data-quick-pill]');
      if (!btn) return;
      const pill = btn.getAttribute('data-quick-pill');
      state.filters.quickPill = pill;
      document.querySelectorAll('.quick-pill-btn').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-quick-pill') === pill);
      });
      UI.renderHistoryList(getFilteredHistoryTransactions(), state.filters.sort);
    });

    // History Filters
    document.getElementById('filterSearch').addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      UI.renderHistoryList(getFilteredHistoryTransactions(), state.filters.sort);
    });
    document.getElementById('filterType').addEventListener('change', (e) => {
      state.filters.type = e.target.value;
      UI.renderHistoryList(getFilteredHistoryTransactions(), state.filters.sort);
    });
    document.getElementById('filterCategory').addEventListener('change', (e) => {
      state.filters.category = e.target.value;
      UI.renderHistoryList(getFilteredHistoryTransactions(), state.filters.sort);
    });
    document.getElementById('filterMethod').addEventListener('change', (e) => {
      state.filters.method = e.target.value;
      UI.renderHistoryList(getFilteredHistoryTransactions(), state.filters.sort);
    });
    document.getElementById('filterScope').addEventListener('change', (e) => {
      state.filters.scope = e.target.value;
      UI.renderHistoryList(getFilteredHistoryTransactions(), state.filters.sort);
    });
    document.getElementById('filterSort').addEventListener('change', (e) => {
      state.filters.sort = e.target.value;
      UI.renderHistoryList(getFilteredHistoryTransactions(), state.filters.sort);
    });
    document.getElementById('resetFiltersBtn').addEventListener('click', () => {
      state.filters = { quickPill: 'all', search: '', type: 'all', category: 'all', method: 'all', scope: 'month', sort: 'date-desc' };
      document.getElementById('filterSearch').value = '';
      document.getElementById('filterType').value = 'all';
      document.getElementById('filterCategory').value = 'all';
      document.getElementById('filterMethod').value = 'all';
      document.getElementById('filterScope').value = 'month';
      document.getElementById('filterSort').value = 'date-desc';
      document.querySelectorAll('.quick-pill-btn').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-quick-pill') === 'all');
      });
      UI.renderHistoryList(getFilteredHistoryTransactions(), state.filters.sort);
    });

    // Budgets Form
    document.getElementById('budgetsForm').addEventListener('submit', handleSaveBudgets);

    // CSV Export
    document.getElementById('topbarExportBtn').addEventListener('click', () => handleExportCSV(false));
    document.getElementById('historyExportBtn').addEventListener('click', () => handleExportCSV(true));
    document.getElementById('settingsExportAllBtn').addEventListener('click', () => {
      if (state.transactions.length === 0) {
        UI.showToast('No entries available to export yet', 'warning');
        return;
      }
      Store.exportTransactionsToCSV(state.transactions, 'hasatz-expense-inr-all.csv');
      UI.showToast(`Exported ${state.transactions.length} records`, 'success');
    });

    // Clear All Data
    document.getElementById('clearAllDataBtn').addEventListener('click', () => {
      openConfirmModal({
        title: 'Clear All Records',
        message: `Remove all income and expense entries for ${state.currentUser.email}? Your budgets remain saved.`,
        confirmLabel: 'Clear Everything',
        onConfirm: () => {
          state.transactions = [];
          persistCurrentBundle();
          renderAll();
          UI.showToast('All entries cleared', 'info');
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeTransactionModal();
        closeConfirmModal();
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.currentUser) renderAll();
      }, 120);
    });
  }

  function init() {
    applyTheme(Store.loadTheme());
    renderModalStaticControls();
    populateHistoryFilters();
    setAuthMode('signin');
    bindEvents();

    const user = Store.getCurrentUser();
    if (user) {
      unlockAppForUser(user);
    } else {
      lockAppToAuth();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
