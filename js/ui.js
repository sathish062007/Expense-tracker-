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
    const kind = type || 'info';
    const iconSvg =
      kind === 'success'
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
        : kind === 'error'
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
        : kind === 'warning'
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>';

    toast.className = `toast ${kind}`;
    toast.innerHTML = `<span class="toast-badge">${iconSvg}</span><span class="toast-msg">${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'opacity 0.18s ease, transform 0.18s ease';
      setTimeout(() => toast.remove(), 200);
    }, 2800);
  }

  function renderAvatarInto(el, avatarUrl, initial, altText) {
    if (!el) return;
    if (avatarUrl) {
      el.innerHTML = `<img class="avatar-img" src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(altText || 'Profile photo')}" />`;
      el.classList.add('has-photo');
    } else {
      el.textContent = initial;
      el.classList.remove('has-photo');
    }
  }

  function renderUserProfile(user) {
    if (!user) return;
    const initial = (user.name || user.email || 'U').trim().charAt(0).toUpperCase();
    const homeAvatarEl = document.getElementById('homeProfileAvatar');
    const settingsAvatarEl = document.getElementById('settingsAvatarPreview');
    const editAvatarBtn = document.getElementById('editAvatarBtn');
    const removeAvatarBtn = document.getElementById('removeAvatarBtn');
    const overviewBadge = document.getElementById('overviewUserEmail');
    const overviewTitle = document.getElementById('overviewGreeting');
    const settingsAccountInfo = document.getElementById('settingsAccountEmail');

    renderAvatarInto(homeAvatarEl, user.avatar, initial, user.name);
    renderAvatarInto(settingsAvatarEl, user.avatar, initial, user.name);

    if (editAvatarBtn) {
      editAvatarBtn.classList.toggle('is-hidden', !user.avatar);
    }
    if (removeAvatarBtn) {
      removeAvatarBtn.classList.toggle('is-hidden', !user.avatar);
    }

    if (overviewBadge) overviewBadge.textContent = user.email;
    if (overviewTitle) overviewTitle.textContent = `Hello ${user.name}!`;
    if (settingsAccountInfo) settingsAccountInfo.textContent = `Signed in as ${user.name} (${user.email})`;
  }

  function renderTransactionItemHTML(tx) {
    const meta = global.HasatzConstants.getCategoryMeta(tx.type, tx.category);
    const tagMeta = global.HasatzConstants.getTagMeta(tx.tag || (tx.type === 'income' ? 'Savings' : 'Essential'));
    const modeName = tx.method || 'UPI';
    const modeIcon = global.HasatzConstants.getPaymentModeIcon(modeName);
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
              <span class="tx-mode-pill"><span class="inline-mode-icon">${modeIcon}</span>${escapeHtml(modeName)}</span>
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
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="currentColor" fill-opacity="0.14"/><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M5 16H4.5A2.5 2.5 0 0 1 2 13.5v-9A2.5 2.5 0 0 1 4.5 2h9A2.5 2.5 0 0 1 16 4.5V5"/></svg>
            </button>
            <button type="button" class="tx-action-btn edit" data-action="edit" data-id="${escapeHtml(tx.id)}" title="Edit entry" aria-label="Edit entry">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9" stroke-opacity="0.45"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" fill="currentColor" fill-opacity="0.14"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="tx-action-btn delete" data-action="delete" data-id="${escapeHtml(tx.id)}" title="Delete entry" aria-label="Delete entry">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l-.9 12.1a2 2 0 0 1-2 1.9H7.9a2 2 0 0 1-2-1.9L5 7Z" fill="currentColor" fill-opacity="0.14"/><path d="M3.5 7h17"/><path d="M5 7l.9 12.1a2 2 0 0 0 2 1.9h8.2a2 2 0 0 0 2-1.9L19 7"/><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/></svg>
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
      incomeCount > 0 ? `${incomeCount} ${incomeCount === 1 ? 'entry' : 'entries'}` : '0 entries';

    document.getElementById('kpiExpenseValue').textContent = formatMoney(totalExpense);
    document.getElementById('kpiExpenseSub').textContent =
      expenseCount > 0 ? `${expenseCount} ${expenseCount === 1 ? 'entry' : 'entries'}` : '0 entries';

    const budgetBadgeEl = document.getElementById('kpiExpenseBadge');
    budgetBadgeEl.textContent = budgets.monthlyBudget > 0 ? `${budgetPct}%` : '0%';
    budgetBadgeEl.className = `kpi-pill ${budgetPct >= 100 ? 'negative' : budgetPct >= 75 ? 'neutral' : 'positive'}`;

    document.getElementById('kpiSavingsValue').textContent = formatMoney(savings);
    document.getElementById('kpiSavingsRate').textContent = `${savingsRate.toFixed(0)}%`;
    document.getElementById('kpiSavingsGoalText').textContent =
      budgets.savingsGoal > 0 ? `${goalPct}% of ${formatMoney(budgets.savingsGoal)}` : 'No goal set';

    const balanceEl = document.getElementById('kpiBalanceValue');
    balanceEl.textContent = formatMoney(netBalance);
    balanceEl.classList.toggle('negative', netBalance < 0);

    // Wallet Hero Card (Model-Exact Emerald Card on Home)
    const heroBalanceEl = document.getElementById('walletHeroBalance');
    const heroBadgeEl = document.getElementById('walletHeroBadge');
    const heroUpdatedEl = document.getElementById('walletHeroUpdated');
    if (heroBalanceEl) {
      heroBalanceEl.textContent = formatMoney(netBalance);
    }
    if (heroBadgeEl) {
      heroBadgeEl.textContent = totalIncome > 0 ? `+${savingsRate.toFixed(0)}% saved` : 'INR ₹';
    }
    if (heroUpdatedEl) {
      heroUpdatedEl.textContent =
        budgets.monthlyBudget > 0
          ? `Budget left: ${formatMoney(Math.max(0, budgetRemaining))}`
          : 'Tap Set Budget to add monthly limit';
    }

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
            ? `${formatMoney(budgetRemaining)} left`
            : `${formatMoney(Math.abs(budgetRemaining))} over`)
        : 'No budget set';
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
      overallLimit.textContent =
        budgets.monthlyBudget > 0
          ? `of ${formatMoney(budgets.monthlyBudget)} budget`
          : 'No monthly budget set yet';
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

  function renderStatementRowHTML(tx) {
    const meta = global.HasatzConstants.getCategoryMeta(tx.type, tx.category);
    const tagMeta = global.HasatzConstants.getTagMeta(tx.tag || (tx.type === 'income' ? 'Savings' : 'Essential'));
    const modeName = tx.method || 'UPI';
    const modeIcon = global.HasatzConstants.getPaymentModeIcon(modeName);
    const isIncome = tx.type === 'income';
    const sign = isIncome ? '+' : '-';

    return `
      <div class="statement-row" data-id="${escapeHtml(tx.id)}">
        <div class="stmt-col-title">
          <div class="tx-cat-icon" style="background:${meta.bg}; color:${meta.color};">
            ${meta.icon}
          </div>
          <div class="stmt-title-wrap">
            <div class="stmt-title">${escapeHtml(tx.title)}</div>
            <div class="stmt-sub">
              <span>${escapeHtml(formatDateDisplay(tx.date))}</span>
              ${tx.notes ? `<span>&bull; ${escapeHtml(tx.notes)}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="stmt-col-cat">
          <span class="tx-cat-pill" style="background:${meta.bg}; color:${meta.color};">${escapeHtml(meta.label)}</span>
          <span class="tx-tag-badge" style="background:${tagMeta.bg}; color:${tagMeta.color};">${escapeHtml(tagMeta.label)}</span>
        </div>

        <div class="stmt-col-mode">
          <span class="stmt-mode-chip"><span class="inline-mode-icon">${modeIcon}</span>${escapeHtml(modeName)}</span>
        </div>

        <div class="stmt-col-amount ${isIncome ? 'income' : 'expense'}">
          ${sign}${escapeHtml(formatMoney(tx.amount))}
        </div>

        <div class="stmt-col-actions">
          <button type="button" class="tx-action-btn repeat" data-action="duplicate" data-id="${escapeHtml(tx.id)}" title="Repeat / Clone entry" aria-label="Repeat entry">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="currentColor" fill-opacity="0.14"/><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M5 16H4.5A2.5 2.5 0 0 1 2 13.5v-9A2.5 2.5 0 0 1 4.5 2h9A2.5 2.5 0 0 1 16 4.5V5"/></svg>
          </button>
          <button type="button" class="tx-action-btn edit" data-action="edit" data-id="${escapeHtml(tx.id)}" title="Edit entry" aria-label="Edit entry">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9" stroke-opacity="0.45"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" fill="currentColor" fill-opacity="0.14"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button type="button" class="tx-action-btn delete" data-action="delete" data-id="${escapeHtml(tx.id)}" title="Delete entry" aria-label="Delete entry">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l-.9 12.1a2 2 0 0 1-2 1.9H7.9a2 2 0 0 1-2-1.9L5 7Z" fill="currentColor" fill-opacity="0.14"/><path d="M3.5 7h17"/><path d="M5 7l.9 12.1a2 2 0 0 0 2 1.9h8.2a2 2 0 0 0 2-1.9L19 7"/><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function renderHistoryList(filteredTransactions, sortMode) {
    const container = document.getElementById('historyTxList');
    const countEl = document.getElementById('historyCountLabel');
    const incEl = document.getElementById('historyIncomeTotal');
    const expEl = document.getElementById('historyExpenseTotal');
    const netEl = document.getElementById('historyNetTotal');
    const splitEl = document.getElementById('historyEssentialSplit');
    const splitBar = document.getElementById('historyEssentialBar');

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
      splitEl.textContent = totalExp > 0 ? `${essentialPct}% Essential` : 'No expenses yet';
    }
    if (splitBar) {
      splitBar.style.width = `${essentialPct}%`;
    }

    if (!container) return;
    if (filteredTransactions.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          </div>
          <h4>No matching statement entries</h4>
          <p>Add new ₹ transactions or switch the statement tabs above.</p>
        </div>
      `;
      return;
    }

    if (sortMode === 'amount-desc' || sortMode === 'amount-asc') {
      container.innerHTML = `<div class="statement-group">${filteredTransactions.map((tx) => renderStatementRowHTML(tx)).join('')}</div>`;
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
          <div class="statement-group">
            <div class="statement-group-header">
              <span>${escapeHtml(formatGroupDateHeader(g.date))}</span>
              <span class="statement-group-net" style="color:${netColor};">Day Net: ${netSign}${escapeHtml(formatMoney(Math.abs(g.net)))}</span>
            </div>
            ${g.items.map((tx) => renderStatementRowHTML(tx)).join('')}
          </div>
        `;
      })
      .join('');
  }

  function renderAnalyticsModelSection(metrics, analyticsMode) {
    const balanceEl = document.getElementById('analyticsBalanceHero');
    const emeraldLabelEl = document.getElementById('analyticsEmeraldLabel');
    const emeraldAmountEl = document.getElementById('analyticsEmeraldAmount');
    const stripEl = document.getElementById('analyticsCategoryStrip');

    if (balanceEl) {
      balanceEl.textContent = formatMoney(metrics.netBalance);
    }
    if (emeraldLabelEl) {
      emeraldLabelEl.textContent = analyticsMode === 'income' ? 'Total Income' : 'Total Expenses';
    }
    if (emeraldAmountEl) {
      emeraldAmountEl.textContent = formatMoney(
        analyticsMode === 'income' ? metrics.totalIncome : metrics.totalExpense
      );
    }

    if (stripEl) {
      const list = global.HasatzConstants.EXPENSE_CATEGORIES;
      stripEl.innerHTML = list
        .map((cat) => {
          const spent = metrics.categorySpendMap[cat.id] || 0;
          return `
            <div class="payment-mini-card" data-category="${escapeHtml(cat.id)}">
              <div class="payment-mini-icon" style="background:${cat.bg}; color:${cat.color};">
                ${cat.icon}
              </div>
              <div class="payment-mini-name">${escapeHtml(cat.label)}</div>
              <div class="payment-mini-amt">${escapeHtml(formatMoney(spent))}</div>
            </div>
          `;
        })
        .join('');
    }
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
    if (monthlyInput) monthlyInput.value = budgets.monthlyBudget > 0 ? budgets.monthlyBudget : '';
    if (goalInput) goalInput.value = budgets.savingsGoal > 0 ? budgets.savingsGoal : '';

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
    renderAnalyticsModelSection,
    renderAnalyticsInsights,
    renderBudgetsView
  };
})(window);
