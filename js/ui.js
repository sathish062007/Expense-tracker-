/* ==========================================================================
   HASATZ EXPENSE - UI Rendering & Date-Grouped INR Ledger
   ========================================================================== */

(function (global) {
  'use strict';

  const inrFormatter = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMoney(amount) {
    const num = Number(amount) || 0;
    const abs = Math.abs(num);
    const formatted = inrFormatter.format(abs);
    return num < 0 ? `-₹${formatted}` : `₹${formatted}`;
  }

  function formatMonthLabel(ym, shortFormat) {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
    const [year, month] = ym.split('-').map(Number);
    const d = new Date(year, month - 1, 1);
    return d.toLocaleDateString('en-IN', {
      month: shortFormat ? 'short' : 'long',
      year: 'numeric'
    });
  }

  function formatDateDisplay(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3) return dateStr;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function formatGroupDateHeader(dateStr) {
    if (!dateStr) return 'Undated';
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const yest = new Date(today);
    yest.setDate(today.getDate() - 1);
    const yestStr = yest.toISOString().slice(0, 10);

    if (dateStr === todayStr) return `Today — ${formatDateDisplay(dateStr)}`;
    if (dateStr === yestStr) return `Yesterday — ${formatDateDisplay(dateStr)}`;
    return formatDateDisplay(dateStr);
  }

  function showToast(message, type) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type || 'info'}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.18s ease';
      setTimeout(() => toast.remove(), 200);
    }, 2800);
  }

  function renderUserProfile(user) {
    if (!user) return;
    const initial = (user.name || user.email || 'U').trim().charAt(0).toUpperCase();
    const avatarEl = document.getElementById('sidebarUserAvatar');
    const nameEl = document.getElementById('sidebarUserName');
    const emailEl = document.getElementById('sidebarUserEmail');
    const overviewBadge = document.getElementById('overviewUserEmail');
    const overviewTitle = document.getElementById('overviewGreeting');
    const settingsAccountInfo = document.getElementById('settingsAccountEmail');

    if (avatarEl) avatarEl.textContent = initial;
    if (nameEl) nameEl.textContent = user.name;
    if (emailEl) emailEl.textContent = user.email;
    if (overviewBadge) overviewBadge.textContent = user.email;
    if (overviewTitle) overviewTitle.textContent = `Welcome back, ${user.name}`;
    if (settingsAccountInfo) settingsAccountInfo.textContent = `Signed in as ${user.name} (${user.email})`;
  }

  function renderTransactionItemHTML(tx) {
    const meta = global.HasatzConstants.getCategoryMeta(tx.type, tx.category);
    const tagMeta = global.HasatzConstants.getTagMeta(tx.tag || (tx.type === 'income' ? 'Savings' : 'Essential'));
    const isIncome = tx.type === 'income';
    const sign = isIncome ? '+' : '-';

    return `
      <div class="tx-item" data-id="${escapeHtml(tx.id)}">
        <div class="tx-left">
          <div class="tx-cat-icon" style="background:${meta.bg}; color:${meta.color};">
            ${meta.icon}
          </div>
          <div class="tx-details">
            <div class="tx-title-row">
              <div class="tx-title">${escapeHtml(tx.title)}</div>
              <span class="tx-tag-badge" style="background:${tagMeta.bg}; color:${tagMeta.color};">${escapeHtml(tagMeta.label)}</span>
            </div>
            <div class="tx-meta">
              <span class="tx-cat-pill" style="background:${meta.bg}; color:${meta.color};">${escapeHtml(meta.label)}</span>
              <span class="tx-mode-pill">${escapeHtml(tx.method || 'UPI')}</span>
              <span>${escapeHtml(formatDateDisplay(tx.date))}</span>
              ${tx.notes ? `<span>&bull; ${escapeHtml(tx.notes)}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="tx-right">
          <div class="tx-amount ${isIncome ? 'income' : 'expense'}">
            ${sign}${escapeHtml(formatMoney(tx.amount))}
          </div>
          <div class="tx-actions">
            <button type="button" class="tx-action-btn repeat" data-action="duplicate" data-id="${escapeHtml(tx.id)}" title="Repeat / Clone entry" aria-label="Repeat entry">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
            </button>
            <button type="button" class="tx-action-btn edit" data-action="edit" data-id="${escapeHtml(tx.id)}" title="Edit entry" aria-label="Edit entry">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
            </button>
            <button type="button" class="tx-action-btn delete" data-action="delete" data-id="${escapeHtml(tx.id)}" title="Delete entry" aria-label="Delete entry">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function renderDashboardKPIs(metrics, budgets) {
    const { totalIncome, totalExpense, netBalance, savings, savingsRate, incomeCount, expenseCount } = metrics;
    const budgetRemaining = budgets.monthlyBudget - totalExpense;
    const budgetPct = budgets.monthlyBudget > 0 ? Math.round((totalExpense / budgets.monthlyBudget) * 100) : 0;
    const goalPct = budgets.savingsGoal > 0 ? Math.min(100, Math.round((savings / budgets.savingsGoal) * 100)) : 0;

    document.getElementById('kpiIncomeValue').textContent = formatMoney(totalIncome);
    document.getElementById('kpiIncomeSub').textContent =
      incomeCount > 0 ? `${incomeCount} income ${incomeCount === 1 ? 'record' : 'records'}` : 'No income added';

    document.getElementById('kpiExpenseValue').textContent = formatMoney(totalExpense);
    document.getElementById('kpiExpenseSub').textContent =
      expenseCount > 0 ? `${expenseCount} expense ${expenseCount === 1 ? 'record' : 'records'}` : 'No expenses added';

    const budgetBadgeEl = document.getElementById('kpiExpenseBadge');
    budgetBadgeEl.textContent = budgets.monthlyBudget > 0 ? `${budgetPct}% of budget` : 'No budget';
    budgetBadgeEl.className = `kpi-pill ${budgetPct >= 100 ? 'negative' : budgetPct >= 75 ? 'neutral' : 'positive'}`;

    document.getElementById('kpiSavingsValue').textContent = formatMoney(savings);
    document.getElementById('kpiSavingsRate').textContent = `${savingsRate.toFixed(1)}% saved`;
    document.getElementById('kpiSavingsGoalText').textContent =
      budgets.savingsGoal > 0 ? `${goalPct}% of ${formatMoney(budgets.savingsGoal)} goal` : 'No goal set';

    const balanceEl = document.getElementById('kpiBalanceValue');
    balanceEl.textContent = formatMoney(netBalance);
    balanceEl.classList.toggle('negative', netBalance < 0);

    const balancePill = document.getElementById('kpiBalancePill');
    if (totalIncome === 0 && totalExpense === 0) {
      balancePill.textContent = 'Ready';
      balancePill.className = 'kpi-pill info';
    } else if (netBalance >= 0) {
      balancePill.textContent = 'Surplus';
      balancePill.className = 'kpi-pill positive';
    } else {
      balancePill.textContent = 'Deficit';
      balancePill.className = 'kpi-pill negative';
    }

    document.getElementById('kpiBudgetLeftText').textContent =
      budgets.monthlyBudget > 0
        ? (budgetRemaining >= 0
            ? `${formatMoney(budgetRemaining)} budget left`
            : `${formatMoney(Math.abs(budgetRemaining))} over budget`)
        : 'Set a monthly budget';

    const healthBadge = document.getElementById('sidebarHealthBadge');
    const healthBar = document.getElementById('sidebarHealthBar');
    const healthCaption = document.getElementById('sidebarHealthCaption');
    if (healthBadge && healthBar && healthCaption) {
      const clampedPct = Math.min(100, Math.max(0, budgetPct));
      healthBar.style.width = `${clampedPct}%`;
      if (budgets.monthlyBudget <= 0) {
        healthBadge.textContent = 'No limit';
        healthBadge.className = 'health-badge';
        healthCaption.textContent = 'Set a monthly budget to track spending';
      } else if (budgetPct >= 100) {
        healthBadge.textContent = `${budgetPct}%`;
        healthBadge.className = 'health-badge danger';
        healthBar.style.background = '#f87171';
        healthCaption.textContent = `Over budget by ${formatMoney(Math.abs(budgetRemaining))}`;
      } else if (budgetPct >= 75) {
        healthBadge.textContent = `${budgetPct}%`;
        healthBadge.className = 'health-badge warn';
        healthBar.style.background = '#fbbf24';
        healthCaption.textContent = `${formatMoney(budgetRemaining)} remaining this month`;
      } else {
        healthBadge.textContent = `${budgetPct}%`;
        healthBadge.className = 'health-badge';
        healthBar.style.background = '#14b8a6';
        healthCaption.textContent = `${formatMoney(budgetRemaining)} left in monthly budget`;
      }
    }
  }

  function renderDonutLegend(items, totalExpense) {
    const container = document.getElementById('donutLegend');
    if (!container) return;
    if (items.length === 0 || totalExpense <= 0) {
      container.innerHTML = `<div class="empty-state" style="padding:16px 8px;"><p>Add expenses to see your ₹ category breakdown.</p></div>`;
      return;
    }

    container.innerHTML = items
      .map((item) => {
        const pct = ((item.value / totalExpense) * 100).toFixed(1);
        return `
          <div class="legend-item" data-category="${escapeHtml(item.label)}">
            <div class="legend-left">
              <span class="legend-dot" style="background:${item.color};"></span>
              <span class="legend-name">${escapeHtml(item.label)}</span>
            </div>
            <div class="legend-right">
              <span class="legend-amount">${escapeHtml(formatMoney(item.value))}</span>
              <span class="legend-pct">${pct}%</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderDashboardBudgetWidget(categorySpendMap, totalExpense, budgets) {
    const overallText = document.getElementById('dashBudgetSpent');
    const overallLimit = document.getElementById('dashBudgetLimit');
    const overallBar = document.getElementById('dashBudgetBar');
    const listEl = document.getElementById('dashCategoryBudgets');

    if (overallText && overallLimit && overallBar) {
      overallText.textContent = formatMoney(totalExpense);
      overallLimit.textContent = `of ${formatMoney(budgets.monthlyBudget)} budget`;
      const pct = budgets.monthlyBudget > 0 ? (totalExpense / budgets.monthlyBudget) * 100 : 0;
      overallBar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
      overallBar.className = `progress-fill ${pct >= 100 ? 'danger' : pct >= 75 ? 'warning' : ''}`;
    }

    if (!listEl) return;
    const rows = global.HasatzConstants.EXPENSE_CATEGORIES.map((cat) => {
      const spent = categorySpendMap[cat.id] || 0;
      const limit = Number(budgets.categories[cat.id]) || 0;
      const pct = limit > 0 ? (spent / limit) * 100 : 0;
      const statusClass = pct >= 100 ? 'danger' : pct >= 75 ? 'warning' : '';
      return `
        <div class="budget-item-row">
          <div class="budget-item-top">
            <span class="budget-cat-label">
              <span class="cat-badge-dot" style="background:${cat.color};"></span>
              ${escapeHtml(cat.label)}
            </span>
            <span class="budget-amounts">
              <strong>${escapeHtml(formatMoney(spent))}</strong> / ${escapeHtml(formatMoney(limit))}
            </span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${statusClass}" style="width:${Math.min(100, Math.max(0, pct))}%"></div>
          </div>
        </div>
      `;
    });

    listEl.innerHTML = rows.join('');
  }

  function renderRecentTransactions(transactions) {
    const container = document.getElementById('recentTxList');
    if (!container) return;

    if (transactions.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12"/><path d="M6 8h12"/><path d="m6 13 8.5 8"/><path d="M6 13h3"/><path d="M9 13c6.667 0 6.667-10 0-10"/></svg>
          </div>
          <h4>No transactions recorded yet</h4>
          <p>Start by adding your income or daily expenses in ₹ using the quick presets or + Add Entry.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = transactions
      .slice(0, 6)
      .map((tx) => renderTransactionItemHTML(tx))
      .join('');
  }

  function renderHistoryList(filteredTransactions, sortMode) {
    const container = document.getElementById('historyTxList');
    const countEl = document.getElementById('historyCountLabel');
    const incEl = document.getElementById('historyIncomeTotal');
    const expEl = document.getElementById('historyExpenseTotal');
    const netEl = document.getElementById('historyNetTotal');
    const splitEl = document.getElementById('historyEssentialSplit');

    const totalInc = filteredTransactions
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + Number(t.amount), 0);
    const totalExp = filteredTransactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + Number(t.amount), 0);

    const essentialExp = filteredTransactions
      .filter((t) => t.type === 'expense' && (t.tag === 'Essential' || t.tag === 'Recurring' || !t.tag))
      .reduce((s, t) => s + Number(t.amount), 0);
    const essentialPct = totalExp > 0 ? Math.round((essentialExp / totalExp) * 100) : 0;

    if (countEl) {
      countEl.textContent = `${filteredTransactions.length} ${filteredTransactions.length === 1 ? 'entry' : 'entries'} matching filters`;
    }
    if (incEl) incEl.textContent = `+${formatMoney(totalInc)}`;
    if (expEl) expEl.textContent = `-${formatMoney(totalExp)}`;
    if (netEl) netEl.textContent = formatMoney(totalInc - totalExp);
    if (splitEl) {
      splitEl.textContent = totalExp > 0 ? `${essentialPct}% Essential / ${100 - essentialPct}% Lifestyle` : 'No expenses yet';
    }

    if (!container) return;
    if (filteredTransactions.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          </div>
          <h4>No matching entries found</h4>
          <p>Add new ₹ transactions or switch the quick filter pills above.</p>
        </div>
      `;
      return;
    }

    // Group by date when sorted by date; otherwise render flat sorted list
    if (sortMode === 'amount-desc' || sortMode === 'amount-asc') {
      container.innerHTML = filteredTransactions.map((tx) => renderTransactionItemHTML(tx)).join('');
      return;
    }

    const groups = [];
    const groupMap = new Map();
    filteredTransactions.forEach((tx) => {
      const key = tx.date || 'Undated';
      if (!groupMap.has(key)) {
        const grp = { date: key, items: [], net: 0 };
        groupMap.set(key, grp);
        groups.push(grp);
      }
      const g = groupMap.get(key);
      g.items.push(tx);
      g.net += tx.type === 'income' ? Number(tx.amount) : -Number(tx.amount);
    });

    container.innerHTML = groups
      .map((g) => {
        const netSign = g.net >= 0 ? '+' : '-';
        const netColor = g.net >= 0 ? 'var(--income-color)' : 'var(--expense-color)';
        return `
          <div class="tx-date-group">
            <div class="tx-date-header">
              <span>${escapeHtml(formatGroupDateHeader(g.date))}</span>
              <span class="tx-date-net" style="color:${netColor};">${netSign}${escapeHtml(formatMoney(Math.abs(g.net)))}</span>
            </div>
            ${g.items.map((tx) => renderTransactionItemHTML(tx)).join('')}
          </div>
        `;
      })
      .join('');
  }

  function renderAnalyticsInsights(monthTransactions, activeMonth) {
    const expenses = monthTransactions.filter((t) => t.type === 'expense');
    const income = monthTransactions.filter((t) => t.type === 'income');

    const totalExp = expenses.reduce((s, t) => s + Number(t.amount), 0);
    const totalInc = income.reduce((s, t) => s + Number(t.amount), 0);

    const catTotals = {};
    expenses.forEach((t) => {
      catTotals[t.category] = (catTotals[t.category] || 0) + Number(t.amount);
    });
    const topCatEntry = Object.entries(catTotals).sort((a, b) => b[1] - a[1])[0];

    document.getElementById('insightTopCat').textContent = topCatEntry ? topCatEntry[0] : '—';
    document.getElementById('insightTopCatSub').textContent = topCatEntry
      ? `${formatMoney(topCatEntry[1])} (${totalExp > 0 ? ((topCatEntry[1] / totalExp) * 100).toFixed(0) : 0}% of spend)`
      : 'No expenses logged yet';

    const [y, m] = activeMonth.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const today = new Date();
    const isCurrentMonth = today.getFullYear() === y && today.getMonth() + 1 === m;
    const elapsedDays = isCurrentMonth ? Math.max(1, today.getDate()) : daysInMonth;
    const avgDaily = totalExp / elapsedDays;

    document.getElementById('insightDailyAvg').textContent = formatMoney(avgDaily);
    document.getElementById('insightDailyAvgSub').textContent = `Across ${elapsedDays} ${elapsedDays === 1 ? 'day' : 'days'} in ${formatMonthLabel(activeMonth, true)}`;

    const maxExpense = expenses.reduce((max, t) => (Number(t.amount) > Number(max ? max.amount : 0) ? t : max), null);
    document.getElementById('insightLargestTx').textContent = maxExpense
      ? formatMoney(maxExpense.amount)
      : formatMoney(0);
    document.getElementById('insightLargestTxSub').textContent = maxExpense
      ? `${maxExpense.title} (${maxExpense.category})`
      : totalInc > 0
      ? 'No expenses recorded yet'
      : 'No transactions this month';
  }

  function renderBudgetsView(categorySpendMap, budgets) {
    const monthlyInput = document.getElementById('inputMonthlyBudget');
    const goalInput = document.getElementById('inputSavingsGoal');
    if (monthlyInput) monthlyInput.value = budgets.monthlyBudget;
    if (goalInput) goalInput.value = budgets.savingsGoal;

    const totalCategoryBudgets = Object.values(budgets.categories).reduce((s, v) => s + Number(v || 0), 0);
    const allocHint = document.getElementById('budgetAllocatedHint');
    if (allocHint) {
      allocHint.textContent = `Sum of category limits: ${formatMoney(totalCategoryBudgets)}`;
    }

    const container = document.getElementById('categoryBudgetsGrid');
    if (!container) return;

    container.innerHTML = global.HasatzConstants.EXPENSE_CATEGORIES.map((cat) => {
      const limit = Number(budgets.categories[cat.id]) || 0;
      const spent = categorySpendMap[cat.id] || 0;
      const pct = limit > 0 ? (spent / limit) * 100 : 0;
      const remaining = limit - spent;
      const statusClass = pct >= 100 ? 'danger' : pct >= 75 ? 'warning' : '';

      return `
        <div class="cat-budget-card">
          <div class="cat-budget-head">
            <div class="cat-budget-title">
              <span class="cat-budget-icon" style="background:${cat.bg}; color:${cat.color};">
                ${cat.icon}
              </span>
              <span>${escapeHtml(cat.label)}</span>
            </div>
            <span class="kpi-pill ${pct >= 100 ? 'negative' : pct >= 75 ? 'neutral' : 'positive'}">
              ${limit > 0 ? `${Math.round(pct)}%` : 'No Limit'}
            </span>
          </div>

          <div class="progress-track">
            <div class="progress-fill ${statusClass}" style="width:${Math.min(100, Math.max(0, pct))}%"></div>
          </div>

          <div class="budget-item-top">
            <span class="kpi-subtext">Spent: <strong>${escapeHtml(formatMoney(spent))}</strong></span>
            <span class="kpi-subtext">
              ${remaining >= 0 ? `${escapeHtml(formatMoney(remaining))} left` : `${escapeHtml(formatMoney(Math.abs(remaining)))} over`}
            </span>
          </div>

          <div class="cat-budget-input-row">
            <label for="budgetCat_${escapeHtml(cat.id)}">Limit (₹)</label>
            <input
              type="number"
              min="0"
              step="100"
              id="budgetCat_${escapeHtml(cat.id)}"
              class="input-control cat-budget-input"
              data-category="${escapeHtml(cat.id)}"
              value="${limit}"
            />
          </div>
        </div>
      `;
    }).join('');
  }

  global.HasatzUI = {
    escapeHtml,
    formatMoney,
    formatMonthLabel,
    formatDateDisplay,
    showToast,
    renderUserProfile,
    renderDashboardKPIs,
    renderDonutLegend,
    renderDashboardBudgetWidget,
    renderRecentTransactions,
    renderHistoryList,
    renderAnalyticsInsights,
    renderBudgetsView
  };
})(window);
