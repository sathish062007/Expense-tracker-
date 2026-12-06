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
    analyticsMode: 'expense', // 'income' | 'expense'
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

    if (!state.budgets.budgetConfigured && state.budgets.monthlyBudget <= 0) {
      openBudgetSetupModal();
    }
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

  function buildEmeraldWeekdayBars(monthTxs, mode) {
    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const fullNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const totals = new Array(7).fill(0);

    monthTxs.forEach((tx) => {
      if (tx.type !== mode || !tx.date) return;
      const parts = tx.date.split('-').map(Number);
      if (parts.length !== 3) return;
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      const monIdx = (d.getDay() + 6) % 7; // Mon=0 .. Sun=6
      totals[monIdx] += Number(tx.amount) || 0;
    });

    return dayLabels.map((lbl, idx) => ({
      label: lbl,
      fullLabel: `${fullNames[idx]} (${mode === 'income' ? 'Income' : 'Expenses'})`,
      value: totals[idx]
    }));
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
    UI.renderAnalyticsModelSection(metrics, state.analyticsMode);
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
        const emeraldBars = buildEmeraldWeekdayBars(monthTxs, state.analyticsMode);
        Charts.renderEmeraldBarChart(
          document.getElementById('analyticsEmeraldChart'),
          emeraldBars,
          { formatMoney: formatMoneyFn }
        );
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
    const amountsEl = document.getElementById('txQuickAmounts');
    if (amountsEl) {
      amountsEl.innerHTML = C.QUICK_AMOUNTS.map(
        (amt) => `<button type="button" class="quick-amt-chip" data-add-amt="${amt}">+₹${amt.toLocaleString('en-IN')}</button>`
      ).join('');
    }

    const methodEl = document.getElementById('txMethodPills');
    if (methodEl) {
      methodEl.innerHTML = C.PAYMENT_METHODS.map(
        (m) => `<button type="button" class="option-pill-btn" data-method="${UI.escapeHtml(m)}"><span class="inline-mode-icon">${C.getPaymentModeIcon(m)}</span>${UI.escapeHtml(m)}</button>`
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
    const grid = document.getElementById('txCategoryGrid');
    if (!select) return;
    const list = type === 'income' ? C.INCOME_CATEGORIES : C.EXPENSE_CATEGORIES;
    select.innerHTML = list
      .map((cat) => `<option value="${UI.escapeHtml(cat.id)}">${UI.escapeHtml(cat.label)}</option>`)
      .join('');
    const activeCat =
      selectedCategory && list.some((c) => c.id === selectedCategory)
        ? selectedCategory
        : list[0].id;
    select.value = activeCat;

    if (grid) {
      grid.innerHTML = list
        .map((cat) => {
          const isActive = cat.id === activeCat;
          return `
            <button type="button" class="cat-pill-chip ${isActive ? 'active' : ''}" data-cat-id="${UI.escapeHtml(cat.id)}" style="--cat-color:${cat.color}; --cat-bg:${cat.bg};">
              <span class="cat-pill-icon">${cat.icon}</span>
              <span>${UI.escapeHtml(cat.label)}</span>
            </button>
          `;
        })
        .join('');
    }
  }

  function setModalCategory(categoryId) {
    const select = document.getElementById('txCategoryInput');
    if (select) select.value = categoryId;
    document.querySelectorAll('#txCategoryGrid .cat-pill-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-cat-id') === categoryId);
    });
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
    if (errorEl) errorEl.textContent = '';

    form.reset();

    if (txId) {
      const tx = state.transactions.find((t) => t.id === txId);
      if (!tx) return;
      state.editingTxId = tx.id;
      titleEl.textContent = 'Edit Transaction';
      submitBtn.textContent = 'Save Changes';

      setModalType(tx.type, tx.category);
      setModalMethod(tx.method || 'UPI');
      setModalTag(tx.tag || (tx.type === 'income' ? 'Savings' : 'Essential'));

      document.getElementById('txTitleInput').value = tx.title;
      document.getElementById('txAmountInput').value = tx.amount;
      document.getElementById('txDateInput').value = tx.date;
      document.getElementById('txNotesInput').value = tx.notes || '';
    } else if (duplicateFromTx) {
      state.editingTxId = null;
      titleEl.textContent = duplicateFromTx._isPreset ? 'Quick Entry (₹)' : 'Repeat Transaction (₹)';
      submitBtn.textContent = duplicateFromTx._isPreset ? 'Save Entry' : 'Save Repeated Entry';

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

      setModalType(defaultType || 'expense');
      setModalMethod('UPI');

      const currentYm = Store.getCurrentYearMonth();
      const todayStr = new Date().toISOString().slice(0, 10);
      const defaultDate = state.activeMonth === currentYm ? todayStr : `${state.activeMonth}-01`;
      document.getElementById('txDateInput').value = defaultDate;
    }

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => document.getElementById('txAmountInput').focus(), 80);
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
     Post-Login Monthly Budget Setup Popup
     ------------------------------------------------------------------------ */
  function openBudgetSetupModal() {
    const modal = document.getElementById('budgetSetupModalBackdrop');
    if (!modal) return;
    const errorEl = document.getElementById('budgetSetupError');
    if (errorEl) errorEl.textContent = '';
    const budgetInput = document.getElementById('setupMonthlyBudgetInput');
    const goalInput = document.getElementById('setupSavingsGoalInput');
    const currentBudget = state.budgets.monthlyBudget > 0 ? state.budgets.monthlyBudget : '';
    if (budgetInput) budgetInput.value = currentBudget;
    if (goalInput) goalInput.value = state.budgets.savingsGoal > 0 ? state.budgets.savingsGoal : '';
    syncBudgetSetupQuickChips(String(currentBudget));

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => budgetInput && budgetInput.focus(), 80);
  }

  function syncBudgetSetupQuickChips(valStr) {
    document.querySelectorAll('#budgetSetupQuickChips .quick-amt-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.getAttribute('data-budget-amt') === String(valStr || '').trim());
    });
  }

  function closeBudgetSetupModal() {
    const modal = document.getElementById('budgetSetupModalBackdrop');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }

  function handleBudgetSetupSubmit(e) {
    e.preventDefault();
    if (!state.currentUser) return;
    const errorEl = document.getElementById('budgetSetupError');
    const monthlyVal = parseFloat(document.getElementById('setupMonthlyBudgetInput').value);
    const goalVal = parseFloat(document.getElementById('setupSavingsGoalInput').value) || 0;

    if (isNaN(monthlyVal) || monthlyVal <= 0) {
      if (errorEl) errorEl.textContent = 'Please enter a monthly budget amount greater than ₹0.';
      return;
    }

    state.budgets = {
      ...state.budgets,
      budgetConfigured: true,
      monthlyBudget: Math.round(monthlyVal * 100) / 100,
      savingsGoal: Math.max(0, Math.round(goalVal * 100) / 100)
    };
    persistCurrentBundle();
    closeBudgetSetupModal();
    renderAll();
    UI.showToast(`Monthly budget set to ${UI.formatMoney(state.budgets.monthlyBudget)}`, 'success');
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

    state.budgets = { budgetConfigured: true, monthlyBudget, savingsGoal, categories };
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

  const cropState = {
    img: null,
    originalDataUrl: '',
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotationDeg: 0,
    dragging: false,
    startX: 0,
    startY: 0
  };

  function drawCropCanvas() {
    const canvas = document.getElementById('avatarCropCanvas');
    if (!canvas || !cropState.img) return;
    const size = 240;
    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const img = cropState.img;
    const rad = (cropState.rotationDeg * Math.PI) / 180;
    const rot90 = cropState.rotationDeg % 180 !== 0;
    const dispW = rot90 ? img.height : img.width;
    const dispH = rot90 ? img.width : img.height;

    const baseScale = Math.max(size / dispW, size / dispH);
    const scale = baseScale * cropState.zoom;

    // Clamp offsets so image always covers the circular frame
    const maxPanX = Math.max(0, (dispW * scale - size) / 2);
    const maxPanY = Math.max(0, (dispH * scale - size) / 2);
    cropState.offsetX = Math.min(maxPanX, Math.max(-maxPanX, cropState.offsetX));
    cropState.offsetY = Math.min(maxPanY, Math.max(-maxPanY, cropState.offsetY));

    ctx.save();
    ctx.translate(size / 2 + cropState.offsetX, size / 2 + cropState.offsetY);
    ctx.rotate(rad);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  }

  function openCropModal(srcDataUrl) {
    if (!srcDataUrl) return;
    const img = new Image();
    img.onload = function () {
      cropState.img = img;
      cropState.originalDataUrl = srcDataUrl;
      cropState.zoom = 1;
      cropState.offsetX = 0;
      cropState.offsetY = 0;
      cropState.rotationDeg = 0;
      cropState.dragging = false;

      const zoomRange = document.getElementById('cropZoomRange');
      if (zoomRange) zoomRange.value = '1';

      drawCropCanvas();

      const modal = document.getElementById('avatarCropModalBackdrop');
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
    };
    img.onerror = function () {
      UI.showToast('Could not load the image for cropping', 'error');
    };
    img.src = srcDataUrl;
  }

  function closeCropModal() {
    const modal = document.getElementById('avatarCropModalBackdrop');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    cropState.dragging = false;
  }

  function saveCroppedAvatar() {
    if (!state.currentUser || !cropState.img) return;
    const outSize = 256;
    const previewSize = 240;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outSize;
    outCanvas.height = outSize;
    const ctx = outCanvas.getContext('2d');

    const img = cropState.img;
    const rad = (cropState.rotationDeg * Math.PI) / 180;
    const rot90 = cropState.rotationDeg % 180 !== 0;
    const dispW = rot90 ? img.height : img.width;
    const dispH = rot90 ? img.width : img.height;

    const baseScale = Math.max(previewSize / dispW, previewSize / dispH);
    const ratio = outSize / previewSize;
    const scale = baseScale * cropState.zoom * ratio;

    ctx.save();
    ctx.translate(outSize / 2 + cropState.offsetX * ratio, outSize / 2 + cropState.offsetY * ratio);
    ctx.rotate(rad);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();

    const croppedUrl = outCanvas.toDataURL('image/jpeg', 0.88);
    const updatedUser = Store.updateUserAvatar(
      state.currentUser.email,
      croppedUrl,
      cropState.originalDataUrl
    );
    if (updatedUser) {
      state.currentUser = updatedUser;
      UI.renderUserProfile(updatedUser);
      closeCropModal();
      UI.showToast('Profile photo saved', 'success');
    }
  }

  function processAndSaveAvatar(file) {
    if (!state.currentUser || !file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      UI.showToast('Please select a valid image file (PNG, JPG, WEBP)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = function (ev) {
      const img = new Image();
      img.onload = function () {
        // Resize original down to max 720px so localStorage stays lightweight for future re-crops
        const maxDim = 720;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const factor = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * factor);
          h = Math.round(h * factor);
        }
        const origCanvas = document.createElement('canvas');
        origCanvas.width = w;
        origCanvas.height = h;
        origCanvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const compressedOriginal = origCanvas.toDataURL('image/jpeg', 0.88);
        openCropModal(compressedOriginal);
      };
      img.onerror = function () {
        UI.showToast('Could not read the selected image', 'error');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function handleRemoveAvatar() {
    if (!state.currentUser) return;
    const updatedUser = Store.updateUserAvatar(state.currentUser.email, '', '');
    if (updatedUser) {
      state.currentUser = updatedUser;
      UI.renderUserProfile(updatedUser);
      UI.showToast('Profile photo removed', 'info');
    }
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

    // Logout Button
    document.getElementById('settingsLogoutBtn').addEventListener('click', handleLogout);

    // Profile Photo Upload, Edit/Crop & Remove
    const avatarInput = document.getElementById('avatarUploadInput');
    document.getElementById('uploadAvatarBtn').addEventListener('click', () => avatarInput.click());
    document.getElementById('settingsAvatarPreview').addEventListener('click', () => {
      if (state.currentUser && state.currentUser.avatar) {
        openCropModal(state.currentUser.originalAvatar || state.currentUser.avatar);
      } else {
        avatarInput.click();
      }
    });
    document.getElementById('editAvatarBtn').addEventListener('click', () => {
      if (state.currentUser && state.currentUser.avatar) {
        openCropModal(state.currentUser.originalAvatar || state.currentUser.avatar);
      }
    });
    document.getElementById('removeAvatarBtn').addEventListener('click', handleRemoveAvatar);
    avatarInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) processAndSaveAvatar(file);
      e.target.value = '';
    });

    // Interactive Crop Modal Controls
    const cropCanvas = document.getElementById('avatarCropCanvas');
    const cropZoomRange = document.getElementById('cropZoomRange');

    cropCanvas.addEventListener('pointerdown', (e) => {
      cropState.dragging = true;
      cropState.startX = e.clientX - cropState.offsetX;
      cropState.startY = e.clientY - cropState.offsetY;
      cropCanvas.setPointerCapture(e.pointerId);
    });

    cropCanvas.addEventListener('pointermove', (e) => {
      if (!cropState.dragging) return;
      cropState.offsetX = e.clientX - cropState.startX;
      cropState.offsetY = e.clientY - cropState.startY;
      drawCropCanvas();
    });

    const stopCropDrag = () => {
      cropState.dragging = false;
    };
    cropCanvas.addEventListener('pointerup', stopCropDrag);
    cropCanvas.addEventListener('pointercancel', stopCropDrag);

    cropCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      cropState.zoom = Math.min(3, Math.max(1, Math.round((cropState.zoom + delta) * 100) / 100));
      cropZoomRange.value = String(cropState.zoom);
      drawCropCanvas();
    }, { passive: false });

    cropZoomRange.addEventListener('input', (e) => {
      cropState.zoom = parseFloat(e.target.value) || 1;
      drawCropCanvas();
    });

    document.getElementById('cropZoomInBtn').addEventListener('click', () => {
      cropState.zoom = Math.min(3, Math.round((cropState.zoom + 0.15) * 100) / 100);
      cropZoomRange.value = String(cropState.zoom);
      drawCropCanvas();
    });

    document.getElementById('cropZoomOutBtn').addEventListener('click', () => {
      cropState.zoom = Math.max(1, Math.round((cropState.zoom - 0.15) * 100) / 100);
      cropZoomRange.value = String(cropState.zoom);
      drawCropCanvas();
    });

    document.getElementById('cropRotateBtn').addEventListener('click', () => {
      cropState.rotationDeg = (cropState.rotationDeg + 90) % 360;
      drawCropCanvas();
    });

    document.getElementById('cropResetBtn').addEventListener('click', () => {
      cropState.zoom = 1;
      cropState.offsetX = 0;
      cropState.offsetY = 0;
      cropState.rotationDeg = 0;
      cropZoomRange.value = '1';
      drawCropCanvas();
    });

    document.getElementById('saveCropBtn').addEventListener('click', saveCroppedAvatar);
    document.getElementById('closeCropModalBtn').addEventListener('click', closeCropModal);
    document.getElementById('cancelCropModalBtn').addEventListener('click', closeCropModal);
    document.getElementById('avatarCropModalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'avatarCropModalBackdrop') closeCropModal();
    });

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

    // Theme selector in Settings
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

    // Quick Amount Chips in Modal
    document.getElementById('txQuickAmounts').addEventListener('click', (e) => {
      const chip = e.target.closest('.quick-amt-chip[data-add-amt]');
      if (!chip) return;
      const addVal = Number(chip.getAttribute('data-add-amt')) || 0;
      const input = document.getElementById('txAmountInput');
      const cur = parseFloat(input.value) || 0;
      input.value = cur + addVal;
    });

    // Modal Category Pill Selection, Payment Mode & Tag Pills
    document.getElementById('txCategoryGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('.cat-pill-chip[data-cat-id]');
      if (btn) setModalCategory(btn.getAttribute('data-cat-id'));
    });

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

    const walletBudgetTile = document.getElementById('walletSetBudgetTile');
    if (walletBudgetTile) {
      walletBudgetTile.addEventListener('click', openBudgetSetupModal);
    }

    // Analytics Income / Expense Pill Toggle
    document.querySelectorAll('[data-analytics-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.analyticsMode = btn.getAttribute('data-analytics-mode');
        document.querySelectorAll('[data-analytics-mode]').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-analytics-mode') === state.analyticsMode);
        });
        renderAll();
      });
    });

    // Analytics Category Mini Card Click -> Filter in Transactions
    const catStrip = document.getElementById('analyticsCategoryStrip');
    if (catStrip) {
      catStrip.addEventListener('click', (e) => {
        const card = e.target.closest('.payment-mini-card[data-category]');
        if (!card) return;
        const cat = card.getAttribute('data-category');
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
    }

    // Budgets Form
    document.getElementById('budgetsForm').addEventListener('submit', handleSaveBudgets);

    // Budget Setup Popup Modal
    document.getElementById('budgetSetupForm').addEventListener('submit', handleBudgetSetupSubmit);
    document.getElementById('closeBudgetSetupBtn').addEventListener('click', closeBudgetSetupModal);
    document.getElementById('skipBudgetSetupBtn').addEventListener('click', closeBudgetSetupModal);
    document.getElementById('goBudgetsSetupBtn').addEventListener('click', () => {
      closeBudgetSetupModal();
      switchView('budgets');
    });
    document.getElementById('budgetSetupQuickChips').addEventListener('click', (e) => {
      const chip = e.target.closest('.quick-amt-chip[data-budget-amt]');
      if (!chip) return;
      const val = chip.getAttribute('data-budget-amt');
      document.getElementById('setupMonthlyBudgetInput').value = val;
      syncBudgetSetupQuickChips(val);
    });
    document.getElementById('setupMonthlyBudgetInput').addEventListener('input', (e) => {
      syncBudgetSetupQuickChips(e.target.value);
    });
    document.getElementById('budgetSetupModalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'budgetSetupModalBackdrop') closeBudgetSetupModal();
    });

    // CSV Export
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
        closeBudgetSetupModal();
        closeCropModal();
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.currentUser) renderAll();
      }, 120);
    });

    // PWA Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updateInstallAppUI();
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      updateInstallAppUI();
      UI.showToast('HASATZ EXPENSE installed as an app', 'success');
    });

    const installAppBtn = document.getElementById('installAppBtn');
    if (installAppBtn) {
      installAppBtn.addEventListener('click', handleInstallAppClick);
    }
  }

  let deferredInstallPrompt = null;

  function isNativeCapacitorApp() {
    return Boolean(
      global.Capacitor &&
      typeof global.Capacitor.isNativePlatform === 'function' &&
      global.Capacitor.isNativePlatform()
    );
  }

  function isStandalonePwa() {
    if (isNativeCapacitorApp()) return true;
    const standaloneQuery = global.matchMedia && global.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = Boolean(global.navigator && global.navigator.standalone);
    return Boolean(standaloneQuery || iosStandalone);
  }

  function updateInstallAppUI() {
    const statusEl = document.getElementById('installAppStatusText');
    const btn = document.getElementById('installAppBtn');
    if (!statusEl || !btn) return;

    if (isNativeCapacitorApp()) {
      statusEl.textContent = 'Running inside HASATZ EXPENSE Android app';
      btn.textContent = 'Android App';
      btn.disabled = true;
      return;
    }

    if (isStandalonePwa()) {
      statusEl.textContent = 'Installed as standalone app with offline cache';
      btn.textContent = 'Installed';
      btn.disabled = true;
      return;
    }

    btn.disabled = false;
    if (deferredInstallPrompt) {
      statusEl.textContent = 'Ready to install on your home screen or desktop';
      btn.textContent = 'Install App';
    } else {
      statusEl.textContent = 'Install via Chrome/Edge icon or Safari Share → Add to Home Screen';
      btn.textContent = 'Install Guide';
    }
  }

  async function handleInstallAppClick() {
    if (isStandalonePwa()) {
      updateInstallAppUI();
      return;
    }

    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          UI.showToast('Installing HASATZ EXPENSE...', 'success');
        }
      } catch (_err) {
        // Ignore prompt cancellation errors
      }
      deferredInstallPrompt = null;
      updateInstallAppUI();
      return;
    }

    const ua = (global.navigator && global.navigator.userAgent) || '';
    const isIOS = /iPad|iPhone|iPod/i.test(ua);
    if (isIOS) {
      UI.showToast('In Safari, tap Share then "Add to Home Screen"', 'info');
    } else {
      UI.showToast('Use your browser menu (⋮) → "Install app" or "Add to Home screen"', 'info');
    }
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in global.navigator)) return;
    if (isNativeCapacitorApp()) return;
    const protocol = global.location && global.location.protocol;
    const host = global.location && global.location.hostname;
    const isLocalhost = host === 'localhost' || host === '127.0.0.1';
    if (protocol !== 'https:' && !isLocalhost) return;

    global.navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  }

  function applyLaunchIntentFromURL() {
    if (!state.currentUser || !global.location) return;
    const params = new URLSearchParams(global.location.search);
    const viewParam = params.get('view');
    const actionParam = params.get('action');

    if (viewParam && VIEW_META[viewParam]) {
      switchView(viewParam);
    }
    if (actionParam === 'add-expense') {
      openTransactionModal(null, 'expense');
    }
  }

  function init() {
    applyTheme(Store.loadTheme());
    renderModalStaticControls();
    populateHistoryFilters();
    setAuthMode('signin');
    bindEvents();
    updateInstallAppUI();
    registerServiceWorker();

    const user = Store.getCurrentUser();
    if (user) {
      unlockAppForUser(user);
      applyLaunchIntentFromURL();
    } else {
      lockAppToAuth();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
