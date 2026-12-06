/* ==========================================================================
   HASATZ EXPENSE - Interactive HTML5 Canvas Charts (Deep Emerald & Mint Theme)
   ========================================================================== */

(function (global) {
  'use strict';

  const tooltipState = { el: null };

  function getTooltip() {
    if (!tooltipState.el) {
      tooltipState.el = document.getElementById('chartTooltip');
    }
    return tooltipState.el;
  }

  function showTooltip(clientX, clientY, title, rowsHtml) {
    const el = getTooltip();
    if (!el) return;
    el.innerHTML = `<div class="chart-tooltip-title">${title}</div>${rowsHtml}`;
    el.style.left = `${clientX}px`;
    el.style.top = `${clientY - 12}px`;
    el.classList.add('visible');
  }

  function hideTooltip() {
    const el = getTooltip();
    if (!el) return;
    el.classList.remove('visible');
  }

  function getThemeColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      isDark,
      textPrimary: isDark ? '#f3f7f5' : '#1f2937',
      textMuted: isDark ? '#8fa69c' : '#6b7280',
      gridLine: isDark ? 'rgba(167, 243, 208, 0.12)' : 'rgba(6, 78, 59, 0.08)',
      surface: isDark ? '#0f1e19' : '#ffffff',
      incomeBar: '#10b981',
      expenseBar: isDark ? '#fb7185' : '#064e3b',
      lineColor: '#10b981',
      areaTop: 'rgba(16, 185, 129, 0.25)',
      areaBottom: 'rgba(16, 185, 129, 0.01)'
    };
  }

  function setupCanvas(canvas) {
    if (!canvas || !canvas.parentElement) return null;
    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.floor(rect.width);
    const height = Math.floor(rect.height);
    if (width <= 10 || height <= 10) return null;

    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawFullPill(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawRoundedHorizontalBar(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  }

  function drawEmptyCanvasMessage(ctx, width, height, message, textColor) {
    ctx.fillStyle = textColor;
    ctx.font = '600 13px Manrope, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, width / 2, height / 2);
  }

  function compactINR(val) {
    const abs = Math.abs(val);
    if (abs >= 10000000) return `${(val / 10000000).toFixed(1)}Cr`;
    if (abs >= 100000) return `${(val / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `${(val / 1000).toFixed(1)}K`;
    return `${Math.round(val)}`;
  }

  /* ------------------------------------------------------------------------
     0. Model-Exact Deep Emerald Analytics Bar Chart (with Mint Highlight + Pill)
     ------------------------------------------------------------------------ */
  function renderEmeraldBarChart(canvas, items, options) {
    const setup = setupCanvas(canvas);
    if (!setup) return;
    const { ctx, width, height } = setup;
    const formatMoney = options.formatMoney || ((v) => `₹${v.toFixed(2)}`);

    const hasValues = items && items.some((it) => it.value > 0);
    if (!items || items.length === 0 || !hasValues) {
      drawEmptyCanvasMessage(ctx, width, height, 'Add entries to view your emerald analytics bar chart', 'rgba(209, 250, 229, 0.78)');
      return;
    }

    const pad = { top: 40, right: 16, bottom: 32, left: 16 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxVal = Math.max(100, ...items.map((it) => it.value)) * 1.12;

    // Peak index highlighted by default (like Fri in the model image)
    let peakIdx = 0;
    items.forEach((it, idx) => {
      if (it.value >= items[peakIdx].value) peakIdx = idx;
    });

    const hitRegions = [];

    function draw(activeIdx) {
      ctx.clearRect(0, 0, width, height);
      hitRegions.length = 0;

      const slotW = plotW / items.length;
      const barW = Math.min(44, Math.max(20, slotW * 0.52));

      items.forEach((it, idx) => {
        const cx = pad.left + slotW * idx + slotW / 2;
        const barX = cx - barW / 2;
        const minBarH = 14;
        const rawH = it.value > 0 ? Math.max(minBarH, (it.value / maxVal) * plotH) : 10;
        const barY = pad.top + plotH - rawH;
        const isHighlighted = idx === activeIdx;

        // Subtle full-height track bar
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        drawFullPill(ctx, barX, pad.top, barW, plotH, 10);
        ctx.fill();

        if (isHighlighted) {
          const grad = ctx.createLinearGradient(0, barY, 0, pad.top + plotH);
          grad.addColorStop(0, '#bef264');
          grad.addColorStop(1, '#10b981');
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = 'rgba(209, 250, 229, 0.22)';
        }

        drawFullPill(ctx, barX, barY, barW, rawH, 10);
        ctx.fill();

        // X Axis label
        ctx.fillStyle = isHighlighted ? '#ffffff' : 'rgba(209, 250, 229, 0.72)';
        ctx.font = isHighlighted ? '700 11px Manrope, sans-serif' : '600 11px Manrope, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(it.label, cx, height - 13);

        // White Floating Pill Badge above active bar
        if (isHighlighted && it.value > 0) {
          const badgeText = `₹${compactINR(it.value)}`;
          ctx.font = '700 11px JetBrains Mono, Manrope, sans-serif';
          const textW = ctx.measureText(badgeText).width;
          const pillW = Math.max(54, textW + 18);
          const pillH = 24;
          const pillX = Math.min(Math.max(8, cx - pillW / 2), width - pillW - 8);
          const pillY = Math.max(6, barY - pillH - 8);

          ctx.fillStyle = '#ffffff';
          drawFullPill(ctx, pillX, pillY, pillW, pillH, 12);
          ctx.fill();

          // Small downward pointer triangle
          ctx.beginPath();
          ctx.moveTo(cx - 4, pillY + pillH);
          ctx.lineTo(cx + 4, pillY + pillH);
          ctx.lineTo(cx, pillY + pillH + 5);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#064e3b';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
        }

        hitRegions.push({
          idx,
          x1: pad.left + slotW * idx,
          x2: pad.left + slotW * (idx + 1),
          data: it
        });
      });
    }

    draw(peakIdx);
    let lastHover = peakIdx;

    canvas.onmousemove = function (e) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const found = hitRegions.find((r) => x >= r.x1 && x <= r.x2);
      if (found) {
        if (lastHover !== found.idx) {
          lastHover = found.idx;
          draw(found.idx);
        }
        showTooltip(
          e.clientX,
          e.clientY,
          found.data.fullLabel || found.data.label,
          `<div class="chart-tooltip-row"><span style="width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;"></span>Total: <strong>${formatMoney(found.data.value)}</strong></div>`
        );
      }
    };

    canvas.onmouseleave = function () {
      if (lastHover !== peakIdx) {
        lastHover = peakIdx;
        draw(peakIdx);
      }
      hideTooltip();
    };
  }

  /* ------------------------------------------------------------------------
     1. Donut Chart (Category Expenses)
     ------------------------------------------------------------------------ */
  function renderDonutChart(canvas, items, options) {
    const setup = setupCanvas(canvas);
    if (!setup) return;
    const { ctx, width, height } = setup;
    const colors = getThemeColors();
    const formatMoney = options.formatMoney || ((v) => `₹${v.toFixed(2)}`);
    const total = items.reduce((sum, item) => sum + item.value, 0);

    const state = { hoveredIndex: -1 };

    function draw(hoveredIdx) {
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const outerR = Math.min(width, height) / 2 - 12;
      const innerR = outerR * 0.62;

      if (total <= 0 || items.length === 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, (outerR + innerR) / 2, 0, Math.PI * 2);
        ctx.strokeStyle = colors.gridLine;
        ctx.lineWidth = outerR - innerR;
        ctx.stroke();

        ctx.fillStyle = colors.textMuted;
        ctx.font = '600 12px Manrope, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('No expenses yet', cx, cy);
        return;
      }

      let startAngle = -Math.PI / 2;
      const gapAngle = items.length > 1 ? 0.024 : 0;

      items.forEach((item, idx) => {
        const sliceAngle = (item.value / total) * (Math.PI * 2);
        const endAngle = startAngle + sliceAngle;
        const isHovered = idx === hoveredIdx;
        const rOut = isHovered ? outerR + 4 : outerR;

        ctx.beginPath();
        ctx.arc(cx, cy, rOut, startAngle + gapAngle / 2, endAngle - gapAngle / 2);
        ctx.arc(cx, cy, innerR, endAngle - gapAngle / 2, startAngle + gapAngle / 2, true);
        ctx.closePath();

        ctx.fillStyle = item.color;
        ctx.globalAlpha = hoveredIdx >= 0 && !isHovered ? 0.55 : 1;
        ctx.fill();
        ctx.globalAlpha = 1;

        item._start = startAngle;
        item._end = endAngle;
        startAngle = endAngle;
      });

      const activeItem = hoveredIdx >= 0 ? items[hoveredIdx] : null;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = colors.textMuted;
      ctx.font = '600 11px Manrope, sans-serif';
      ctx.fillText(activeItem ? activeItem.label : 'Total Spend', cx, cy - 11);

      ctx.fillStyle = colors.textPrimary;
      ctx.font = '800 14px Manrope, sans-serif';
      ctx.fillText(formatMoney(activeItem ? activeItem.value : total), cx, cy + 9);
    }

    draw(-1);

    canvas.onmousemove = function (e) {
      if (total <= 0) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const cx = width / 2;
      const cy = height / 2;
      const dist = Math.hypot(x - cx, y - cy);
      const outerR = Math.min(width, height) / 2 - 6;
      const innerR = outerR * 0.56;

      if (dist >= innerR && dist <= outerR) {
        let angle = Math.atan2(y - cy, x - cx);
        if (angle < -Math.PI / 2) angle += Math.PI * 2;
        const idx = items.findIndex((it) => angle >= it._start && angle <= it._end);
        if (idx !== -1) {
          if (state.hoveredIndex !== idx) {
            state.hoveredIndex = idx;
            draw(idx);
          }
          const item = items[idx];
          const pct = ((item.value / total) * 100).toFixed(1);
          showTooltip(
            e.clientX,
            e.clientY,
            item.label,
            `<div class="chart-tooltip-row"><span style="width:8px;height:8px;border-radius:50%;background:${item.color};display:inline-block;"></span><strong>${formatMoney(item.value)}</strong> (${pct}%)</div>`
          );
          return;
        }
      }
      if (state.hoveredIndex !== -1) {
        state.hoveredIndex = -1;
        draw(-1);
      }
      hideTooltip();
    };

    canvas.onmouseleave = function () {
      if (state.hoveredIndex !== -1) {
        state.hoveredIndex = -1;
        draw(-1);
      }
      hideTooltip();
    };
  }

  /* ------------------------------------------------------------------------
     2. Grouped Bar Chart (6-Month Cashflow: Income vs Expense)
     ------------------------------------------------------------------------ */
  function renderCashflowBarChart(canvas, series, options) {
    const setup = setupCanvas(canvas);
    if (!setup) return;
    const { ctx, width, height } = setup;
    const colors = getThemeColors();
    const formatMoney = options.formatMoney || ((v) => `₹${v.toFixed(2)}`);

    const hasAnyValue = series && series.some((s) => s.income > 0 || s.expense > 0);
    if (!series || series.length === 0 || !hasAnyValue) {
      drawEmptyCanvasMessage(ctx, width, height, 'Add income or expenses to view monthly cashflow', colors.textMuted);
      return;
    }

    const pad = { top: 24, right: 14, bottom: 32, left: 54 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxVal = Math.max(100, ...series.map((s) => Math.max(s.income, s.expense))) * 1.15;
    const hitRegions = [];

    function draw(hoverIdx) {
      ctx.clearRect(0, 0, width, height);

      const steps = 4;
      ctx.font = '600 11px Manrope, sans-serif';
      ctx.textBaseline = 'middle';
      for (let i = 0; i <= steps; i++) {
        const y = pad.top + (plotH / steps) * i;
        const val = maxVal * (1 - i / steps);

        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.strokeStyle = colors.gridLine;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = colors.textMuted;
        ctx.textAlign = 'right';
        ctx.fillText(`₹${compactINR(val)}`, pad.left - 8, y);
      }

      ctx.textAlign = 'left';
      const legX = width - pad.right - 132;
      ctx.fillStyle = colors.incomeBar;
      ctx.beginPath();
      ctx.arc(legX, 10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors.textMuted;
      ctx.fillText('Income', legX + 9, 10);

      ctx.fillStyle = colors.expenseBar;
      ctx.beginPath();
      ctx.arc(legX + 66, 10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors.textMuted;
      ctx.fillText('Expense', legX + 75, 10);

      hitRegions.length = 0;
      const groupW = plotW / series.length;
      const barW = Math.min(20, Math.max(8, groupW * 0.28));
      const gap = Math.min(6, groupW * 0.08);

      series.forEach((s, idx) => {
        const cx = pad.left + groupW * idx + groupW / 2;
        const isHovered = idx === hoverIdx;

        if (isHovered) {
          ctx.fillStyle = colors.isDark ? 'rgba(255,255,255,0.04)' : 'rgba(6,78,59,0.05)';
          ctx.fillRect(pad.left + groupW * idx + 4, pad.top, groupW - 8, plotH);
        }

        const incH = (s.income / maxVal) * plotH;
        const incX = cx - barW - gap / 2;
        const incY = pad.top + plotH - incH;
        ctx.fillStyle = colors.incomeBar;
        ctx.globalAlpha = hoverIdx >= 0 && !isHovered ? 0.65 : 1;
        drawRoundedRect(ctx, incX, incY, barW, incH, 5);
        ctx.fill();

        const expH = (s.expense / maxVal) * plotH;
        const expX = cx + gap / 2;
        const expY = pad.top + plotH - expH;
        ctx.fillStyle = colors.expenseBar;
        drawRoundedRect(ctx, expX, expY, barW, expH, 5);
        ctx.fill();
        ctx.globalAlpha = 1;

        ctx.fillStyle = isHovered ? colors.textPrimary : colors.textMuted;
        ctx.font = isHovered ? '700 11px Manrope, sans-serif' : '600 11px Manrope, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.label, cx, height - 13);

        hitRegions.push({
          idx,
          x1: pad.left + groupW * idx,
          x2: pad.left + groupW * (idx + 1),
          data: s
        });
      });
    }

    draw(-1);
    let lastHover = -1;

    canvas.onmousemove = function (e) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (y < pad.top || y > height - pad.bottom) {
        if (lastHover !== -1) {
          lastHover = -1;
          draw(-1);
        }
        hideTooltip();
        return;
      }

      const found = hitRegions.find((r) => x >= r.x1 && x <= r.x2);
      if (found) {
        if (lastHover !== found.idx) {
          lastHover = found.idx;
          draw(found.idx);
        }
        const net = found.data.income - found.data.expense;
        showTooltip(
          e.clientX,
          e.clientY,
          found.data.fullLabel,
          `<div class="chart-tooltip-row"><span style="width:8px;height:8px;border-radius:50%;background:${colors.incomeBar};display:inline-block;"></span>Income: <strong>${formatMoney(found.data.income)}</strong></div>
           <div class="chart-tooltip-row"><span style="width:8px;height:8px;border-radius:50%;background:${colors.expenseBar};display:inline-block;"></span>Expense: <strong>${formatMoney(found.data.expense)}</strong></div>
           <div class="chart-tooltip-row">Net: <strong>${formatMoney(net)}</strong></div>`
        );
      } else {
        if (lastHover !== -1) {
          lastHover = -1;
          draw(-1);
        }
        hideTooltip();
      }
    };

    canvas.onmouseleave = function () {
      if (lastHover !== -1) {
        lastHover = -1;
        draw(-1);
      }
      hideTooltip();
    };
  }

  /* ------------------------------------------------------------------------
     3. Daily Spending Area/Line Chart
     ------------------------------------------------------------------------ */
  function renderDailySpendChart(canvas, dailyPoints, options) {
    const setup = setupCanvas(canvas);
    if (!setup) return;
    const { ctx, width, height } = setup;
    const colors = getThemeColors();
    const formatMoney = options.formatMoney || ((v) => `₹${v.toFixed(2)}`);

    const hasAnySpend = dailyPoints && dailyPoints.some((p) => p.amount > 0);
    if (!dailyPoints || dailyPoints.length === 0 || !hasAnySpend) {
      drawEmptyCanvasMessage(ctx, width, height, 'No expenses recorded for this month yet', colors.textMuted);
      return;
    }

    const pad = { top: 20, right: 16, bottom: 32, left: 54 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxVal = Math.max(50, ...dailyPoints.map((p) => p.amount)) * 1.18;

    const coords = dailyPoints.map((p, i) => ({
      x: pad.left + (dailyPoints.length > 1 ? (i / (dailyPoints.length - 1)) * plotW : plotW / 2),
      y: pad.top + plotH - (p.amount / maxVal) * plotH,
      data: p
    }));

    function draw(hoverIdx) {
      ctx.clearRect(0, 0, width, height);

      const steps = 4;
      ctx.font = '600 11px Manrope, sans-serif';
      ctx.textBaseline = 'middle';
      for (let i = 0; i <= steps; i++) {
        const y = pad.top + (plotH / steps) * i;
        const val = maxVal * (1 - i / steps);
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.strokeStyle = colors.gridLine;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = colors.textMuted;
        ctx.textAlign = 'right';
        ctx.fillText(`₹${compactINR(val)}`, pad.left - 8, y);
      }

      const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
      grad.addColorStop(0, colors.areaTop);
      grad.addColorStop(1, colors.areaBottom);

      ctx.beginPath();
      ctx.moveTo(coords[0].x, pad.top + plotH);
      coords.forEach((pt, idx) => {
        if (idx === 0) {
          ctx.lineTo(pt.x, pt.y);
        } else {
          const prev = coords[idx - 1];
          const midX = (prev.x + pt.x) / 2;
          ctx.bezierCurveTo(midX, prev.y, midX, pt.y, pt.x, pt.y);
        }
      });
      ctx.lineTo(coords[coords.length - 1].x, pad.top + plotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      coords.forEach((pt, idx) => {
        if (idx === 0) {
          ctx.moveTo(pt.x, pt.y);
        } else {
          const prev = coords[idx - 1];
          const midX = (prev.x + pt.x) / 2;
          ctx.bezierCurveTo(midX, prev.y, midX, pt.y, pt.x, pt.y);
        }
      });
      ctx.strokeStyle = colors.lineColor;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      const labelStep = Math.max(1, Math.ceil(coords.length / 7));
      ctx.fillStyle = colors.textMuted;
      ctx.font = '600 11px Manrope, sans-serif';
      ctx.textAlign = 'center';
      coords.forEach((pt, i) => {
        if (i % labelStep === 0 || i === coords.length - 1) {
          ctx.fillText(pt.data.dayLabel, pt.x, height - 13);
        }
      });

      if (hoverIdx >= 0 && coords[hoverIdx]) {
        const pt = coords[hoverIdx];
        ctx.beginPath();
        ctx.moveTo(pt.x, pad.top);
        ctx.lineTo(pt.x, pad.top + plotH);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = colors.lineColor;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = colors.surface;
        ctx.stroke();
      }
    }

    draw(-1);
    let lastHover = -1;

    canvas.onmousemove = function (e) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < pad.left - 8 || x > width - pad.right + 8 || y < pad.top || y > height - pad.bottom) {
        if (lastHover !== -1) {
          lastHover = -1;
          draw(-1);
        }
        hideTooltip();
        return;
      }

      let nearestIdx = 0;
      let minDist = Infinity;
      coords.forEach((pt, idx) => {
        const d = Math.abs(pt.x - x);
        if (d < minDist) {
          minDist = d;
          nearestIdx = idx;
        }
      });

      if (lastHover !== nearestIdx) {
        lastHover = nearestIdx;
        draw(nearestIdx);
      }

      const pt = coords[nearestIdx];
      showTooltip(
        e.clientX,
        e.clientY,
        pt.data.fullDate,
        `<div class="chart-tooltip-row">Spent: <strong>${formatMoney(pt.data.amount)}</strong></div>
         <div class="chart-tooltip-row">Cumulative: <strong>${formatMoney(pt.data.cumulative)}</strong></div>`
      );
    };

    canvas.onmouseleave = function () {
      if (lastHover !== -1) {
        lastHover = -1;
        draw(-1);
      }
      hideTooltip();
    };
  }

  /* ------------------------------------------------------------------------
     4. Horizontal Category Budget vs Actual Bar Chart
     ------------------------------------------------------------------------ */
  function renderBudgetComparisonChart(canvas, rows, options) {
    const setup = setupCanvas(canvas);
    if (!setup) return;
    const { ctx, width, height } = setup;
    const colors = getThemeColors();
    const formatMoney = options.formatMoney || ((v) => `₹${v.toFixed(2)}`);

    if (!rows || rows.length === 0) {
      drawEmptyCanvasMessage(ctx, width, height, 'No category budgets configured', colors.textMuted);
      return;
    }

    const pad = { top: 24, right: 20, bottom: 16, left: 96 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxVal = Math.max(100, ...rows.map((r) => Math.max(r.budget, r.spent))) * 1.12;
    const rowH = plotH / rows.length;
    const barH = Math.min(11, Math.max(6, rowH * 0.28));
    const hitRows = [];

    function draw(hoverIdx) {
      ctx.clearRect(0, 0, width, height);

      ctx.font = '600 11px Manrope, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      ctx.fillStyle = colors.isDark ? 'rgba(143,166,156,0.35)' : 'rgba(6,78,59,0.2)';
      ctx.fillRect(pad.left, 7, 12, 8);
      ctx.fillStyle = colors.textMuted;
      ctx.fillText('Budget Limit', pad.left + 17, 11);

      ctx.fillStyle = colors.lineColor;
      ctx.fillRect(pad.left + 106, 7, 12, 8);
      ctx.fillStyle = colors.textMuted;
      ctx.fillText('Actual Spent', pad.left + 123, 11);

      hitRows.length = 0;

      rows.forEach((row, idx) => {
        const yCenter = pad.top + rowH * idx + rowH / 2;
        const isHovered = idx === hoverIdx;

        if (isHovered) {
          ctx.fillStyle = colors.isDark ? 'rgba(255,255,255,0.04)' : 'rgba(6,78,59,0.05)';
          ctx.fillRect(4, pad.top + rowH * idx + 2, width - 8, rowH - 4);
        }

        ctx.fillStyle = isHovered ? colors.textPrimary : colors.textSecondary;
        ctx.font = isHovered ? '700 12px Manrope, sans-serif' : '600 12px Manrope, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(row.label, pad.left - 12, yCenter);

        const budgetW = (row.budget / maxVal) * plotW;
        ctx.fillStyle = colors.isDark ? 'rgba(143,166,156,0.22)' : 'rgba(6,78,59,0.16)';
        drawRoundedHorizontalBar(ctx, pad.left, yCenter - barH - 1, budgetW, barH, 4);
        ctx.fill();

        const spentW = (row.spent / maxVal) * plotW;
        ctx.fillStyle = row.spent > row.budget && row.budget > 0 ? '#dc2626' : row.color;
        ctx.globalAlpha = hoverIdx >= 0 && !isHovered ? 0.65 : 1;
        drawRoundedHorizontalBar(ctx, pad.left, yCenter + 1, spentW, barH, 4);
        ctx.fill();
        ctx.globalAlpha = 1;

        hitRows.push({
          idx,
          y1: pad.top + rowH * idx,
          y2: pad.top + rowH * (idx + 1),
          data: row
        });
      });
    }

    draw(-1);
    let lastHover = -1;

    canvas.onmousemove = function (e) {
      const rect = canvas.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const found = hitRows.find((r) => y >= r.y1 && y <= r.y2);
      if (found) {
        if (lastHover !== found.idx) {
          lastHover = found.idx;
          draw(found.idx);
        }
        const pct = found.data.budget > 0
          ? `${((found.data.spent / found.data.budget) * 100).toFixed(0)}% used`
          : 'No limit set';
        showTooltip(
          e.clientX,
          e.clientY,
          found.data.label,
          `<div class="chart-tooltip-row">Spent: <strong>${formatMoney(found.data.spent)}</strong></div>
           <div class="chart-tooltip-row">Budget: <strong>${formatMoney(found.data.budget)}</strong> (${pct})</div>`
        );
      } else {
        if (lastHover !== -1) {
          lastHover = -1;
          draw(-1);
        }
        hideTooltip();
      }
    };

    canvas.onmouseleave = function () {
      if (lastHover !== -1) {
        lastHover = -1;
        draw(-1);
      }
      hideTooltip();
    };
  }

  global.HasatzCharts = {
    renderEmeraldBarChart,
    renderDonutChart,
    renderCashflowBarChart,
    renderDailySpendChart,
    renderBudgetComparisonChart
  };
})(window);
