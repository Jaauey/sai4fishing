// ประวัติ & สรุปยอด
function mapSheetPaymentMethod(label) {
  const s = String(label || '').trim().toLowerCase();
  if (s.includes('โอน') || s.includes('qr') || s === 'transfer') return 'transfer';
  if (s.includes('สด') || s === 'cash') return 'cash';
  return 'other';
}

function normalizeSheetBillRow(row) {
  const dateStr = String(row.date || '').trim();
  const paidTime = String(row.time || '').trim();
  const rawType = String(row.type || '');
  const isFishWalkin = rawType.includes('ชั่งปลาออก');
  const isWalkin = rawType.includes('ไม่เปิดบิล') || rawType.includes('walkin') || isFishWalkin;
  const slipUrls = Array.isArray(row.slipImageUrls) ? row.slipImageUrls.map((u) => String(u || '').trim()).filter(Boolean) : [];
  const rounds = Array.isArray(row.paymentRounds) ? row.paymentRounds : [];
  return {
    id: String(row.id || ''),
    billNo: String(row.billNo || '-'),
    customerName: String(row.customerName || 'ลูกค้า'),
    spot: String(row.spot || ''),
    isWalkin,
    isFishWalkin,
    type: isFishWalkin ? 'fish-walkin' : (isWalkin ? 'walkin' : 'standard'),
    rods: [],
    orders: [],
    rodsText: String(row.rodsText || ''),
    ordersText: String(row.ordersText || ''),
    fishWeightKg: Number(row.fishWeightKg) || 0,
    fishTotal: Number(row.fishTotal) || 0,
    discount: Number(row.discount) || 0,
    grandTotal: Number(row.grandTotal) || 0,
    orderCost: Number(row.orderCost) || 0,
    profit: Number(row.profit) || 0,
    paymentMethod: mapSheetPaymentMethod(row.paymentMethodLabel),
    paymentMethodLabel: String(row.paymentMethodLabel || ''),
    cashReceived: Number(row.cashReceived) || 0,
    change: Number(row.change) || 0,
    paidAt: dateStr ? `${dateStr}T${paidTime && /^\d{1,2}:\d{2}/.test(paidTime) ? paidTime.slice(0, 5) : '12:00'}:00` : '',
    paidTime,
    receiptImageUrl: String(row.receiptImageUrl || '').trim(),
    slipImageUrl: String(row.slipImageUrl || (slipUrls.length > 0 ? slipUrls[slipUrls.length - 1] : '') || '').trim(),
    slipImageUrls: slipUrls,
    ticketNumbers: normalizeTicketArray(
      Array.isArray(row.ticketNumbers)
        ? row.ticketNumbers
        : String(row.ticketNumbersText || row.ticketNumbers || '').split(/[\s,]+/).filter(Boolean)
    ),
    paymentRounds: rounds,
    dateStr,
    fromSheet: true
  };
}

function clearSheetHistoryView() {
  sheetHistoryActive = false;
  sheetHistoryBills = [];
  sheetHistorySummary = null;
  sheetHistoryDate = '';
  renderHistory();
}

async function loadHistoryFromSheet() {
  const url = (appState.settings.webhookUrl || '').trim();
  if (!url) {
    showToast('กรุณาตั้งค่า Google Apps Script URL ก่อน', 'error');
    return;
  }
  const dateQ = document.getElementById('history-date-filter')?.value || '';
  const btn = document.getElementById('history-load-sheet-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'กำลังดึงข้อมูล...';
  }
  try {
    const res = await apiPost(url, { action: 'load_history', date: dateQ });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) { handleApiUnauthorizedIfNeeded(json); throw new Error(json.error || 'ดึงข้อมูลไม่สำเร็จ'); }
    sheetHistoryBills = (Array.isArray(json.bills) ? json.bills : []).map(normalizeSheetBillRow);
    sheetHistorySummary = (Array.isArray(json.summaries) && json.summaries.length > 0) ? json.summaries[0] : null;
    sheetHistoryDate = dateQ;
    sheetHistoryActive = true;
    renderHistory();
    showToast(sheetHistoryBills.length > 0
      ? `ดึงข้อมูลย้อนหลังจาก Sheet สำเร็จ (${sheetHistoryBills.length} บิล)`
      : (dateQ ? `ไม่พบบิลวันที่ ${dateQ} ใน Google Sheet` : 'ไม่พบบิลใน Google Sheet'));
  } catch (e) {
    showToast('ดึงข้อมูลจาก Google Sheet ไม่สำเร็จ: ' + e.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '☁️ ดึงย้อนหลังจาก Sheet';
    }
  }
}

function clearHistoryFilters() {
  document.getElementById('history-date-filter').value = getTodayDateStr();
  document.getElementById('history-payment-filter').value = 'all';
  document.getElementById('history-search-input').value = '';
  clearSheetHistoryView();
}

function renderHistory() {
  const dateQ = document.getElementById('history-date-filter')?.value || '';
  const pmQ = document.getElementById('history-payment-filter')?.value || 'all';
  const searchQ = (document.getElementById('history-search-input')?.value || '').trim().toLowerCase();
  const banner = document.getElementById('history-sheet-banner');
  const bannerText = document.getElementById('history-sheet-banner-text');
  if (banner) {
    banner.classList.toggle('hidden', !sheetHistoryActive);
    if (sheetHistoryActive && bannerText) {
      const scopeLabel = sheetHistoryDate ? `วันที่ ${sheetHistoryDate}` : 'ทั้งหมดล่าสุด';
      bannerText.textContent = `☁️ กำลังแสดงข้อมูลย้อนหลังจาก Google Sheet (${scopeLabel} • ${sheetHistoryBills.length} บิล)`;
    }
  }
  const sourceBills = sheetHistoryActive ? sheetHistoryBills : [];
  const paidBadge = document.getElementById('badge-paid-bills');
  if (paidBadge) paidBadge.textContent = String(sourceBills.filter((b) => !b.voided).length);
  const list = sourceBills.filter((b) => {
    const bDate = b.fromSheet ? (b.dateStr || toLocalDateStr(b.paidAt)) : toLocalDateStr(b.paidAt);
    if (dateQ && bDate !== dateQ) return false;
    if (pmQ !== 'all' && b.paymentMethod !== pmQ) return false;
    if (searchQ && !`${b.billNo || ''} ${b.customerName || ''} ${formatTicketList(b.ticketNumbers)}`.toLowerCase().includes(searchQ)) return false;
    return true;
  });
  const activeSheetKpi = (sheetHistoryActive && sheetHistorySummary && (!dateQ || sheetHistorySummary.date === dateQ)) ? sheetHistorySummary : null;
  const sheetKpiEl = document.getElementById('history-sheet-kpi');
  if (sheetKpiEl) {
    if (activeSheetKpi) {
      const hasDailyGroup = activeSheetKpi.dailyExpenses !== undefined;
      const dailyExp = hasDailyGroup ? (Number(activeSheetKpi.dailyExpenses) || 0) : (Number(activeSheetKpi.totalExpenses) || 0);
      const capexExp = Number(activeSheetKpi.capexExpenses) || 0;
      const restockExp = Number(activeSheetKpi.restockExpenses) || 0;
      const realProfit = activeSheetKpi.realProfit !== undefined
        ? (Number(activeSheetKpi.realProfit) || 0)
        : (activeSheetKpi.netProfit !== undefined ? (Number(activeSheetKpi.netProfit) || 0) : 0);
      const nonOpParts = [];
      if (capexExp > 0) nonOpParts.push(`ลงทุน ${formatCurrency(capexExp)}`);
      if (restockExp > 0) nonOpParts.push(`ซื้อของเพิ่ม ${formatCurrency(restockExp)}`);
      const nonOpNote = nonOpParts.length ? `ไม่หัก: ${nonOpParts.join(' • ')}` : 'ไม่มีลงทุน/ซื้อของเพิ่ม';
      const totalExpNote = (capexExp > 0 || restockExp > 0) ? `รวมทั้งหมด ${formatCurrency(activeSheetKpi.totalExpenses)}` : '';
      const profitBoxClass = realProfit < 0 ? 'bg-rose-50 border-rose-300' : 'bg-emerald-50 border-emerald-300';
      const profitLabelClass = realProfit < 0 ? 'text-rose-800' : 'text-emerald-800';
      const profitValClass = realProfit < 0 ? 'text-rose-700' : 'text-emerald-900';
      sheetKpiEl.classList.remove('hidden');
      sheetKpiEl.innerHTML = `
        <div class="bg-white rounded-2xl border border-sky-200 p-3.5 space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <p class="text-xs font-extrabold text-sky-900">📊 KPI ประจำวันที่ ${escapeHtml(activeSheetKpi.date || sheetHistoryDate || '-')} (จากชีท สรุปยอดขายรายวัน)</p>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div class="bg-slate-50 rounded-xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">คันเบ็ดรวม</p><p class="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">${Number(activeSheetKpi.totalRods) || 0} คัน</p></div>
            <div class="bg-cyan-50/70 rounded-xl border border-cyan-200 p-3"><p class="text-[11px] text-cyan-800">ปลาชั่งออก</p><p class="text-lg font-extrabold text-cyan-900 tabular-nums mt-0.5">${(Number(activeSheetKpi.totalFishKg) || 0).toFixed(2)} กก.</p></div>
            <div class="bg-amber-50/70 rounded-xl border border-amber-200 p-3"><p class="text-[11px] text-amber-800">รายจ่ายประจำวัน</p><p class="text-lg font-extrabold text-amber-900 tabular-nums mt-0.5">${formatCurrency(dailyExp)}</p>${totalExpNote ? `<p class="text-[10px] text-amber-700/80 tabular-nums mt-0.5 truncate">${totalExpNote}</p>` : ''}</div>
            <div class="${profitBoxClass} rounded-xl border p-3"><p class="text-[11px] ${profitLabelClass}">กำไรจริงประจำวัน</p><p class="text-lg font-extrabold ${profitValClass} tabular-nums mt-0.5">${formatCurrency(realProfit)}</p><p class="text-[10px] text-slate-500 tabular-nums mt-0.5 truncate">${nonOpNote}</p></div>
          </div>
        </div>
      `;
    } else {
      sheetKpiEl.classList.add('hidden');
      sheetKpiEl.innerHTML = '';
    }
  }
  const useSummaryCards = activeSheetKpi && pmQ === 'all' && !searchQ;
  const activeList = list.filter((b) => !b.voided);
  const billCountVal = useSummaryCards ? (Number(activeSheetKpi.billCount) || activeList.length) : activeList.length;
  const totalAmt = useSummaryCards ? round2(activeSheetKpi.grandTotal) : round2(activeList.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0));
  const totalProductCost = useSummaryCards ? round2(activeSheetKpi.totalProductCost) : round2(activeList.reduce((s, b) => s + calcBillTotalCost(b), 0));
  const totalProfitAfterCost = useSummaryCards ? round2(activeSheetKpi.grossProfit) : round2(totalAmt - totalProductCost);
  const cashAmt = useSummaryCards ? round2(activeSheetKpi.cashTotal) : round2(activeList.reduce((s, b) => s + calcBillPaymentBreakdown(b).cash, 0));
  const transferAmt = useSummaryCards ? round2(activeSheetKpi.transferTotal) : round2(activeList.reduce((s, b) => s + calcBillPaymentBreakdown(b).transfer, 0));
  const otherAmt = useSummaryCards ? round2(activeSheetKpi.otherTotal) : round2(activeList.reduce((s, b) => s + calcBillPaymentBreakdown(b).other, 0));
  document.getElementById('history-summary-cards').innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">จำนวนบิล (ปิดบ่อแล้ว)</p><p class="text-lg font-extrabold mt-1">${billCountVal}</p></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">ยอดขายรวม</p><p class="text-lg font-extrabold text-brand-700 tabular-nums mt-1">${formatCurrency(totalAmt)}</p></div>
    <div class="bg-rose-50/70 rounded-2xl border border-rose-200 p-3"><p class="text-[11px] text-rose-700">ต้นทุนสินค้า + ปลา</p><p class="text-lg font-extrabold text-rose-700 tabular-nums mt-1">${formatCurrency(totalProductCost)}</p></div>
    <div class="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-3"><p class="text-[11px] text-emerald-700">กำไร (หักต้นทุน)</p><p class="text-lg font-extrabold text-emerald-800 tabular-nums mt-1">${formatCurrency(totalProfitAfterCost)}</p></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">เงินสด</p><p class="text-lg font-extrabold tabular-nums mt-1">${formatCurrency(cashAmt)}</p></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">โอนเงิน / QR</p><p class="text-lg font-extrabold tabular-nums mt-1">${formatCurrency(transferAmt)}</p></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">อื่นๆ</p><p class="text-lg font-extrabold tabular-nums mt-1">${formatCurrency(otherAmt)}</p></div>
  `;
  document.getElementById('history-bills-list').innerHTML = list.length === 0
    ? `<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">${sheetHistoryActive ? 'ไม่พบบิลที่ปิดบ่อแล้วตามตัวกรองนี้' : 'หน้านี้แสดงเฉพาะบิลที่ปิดบ่อแล้ว — กดปุ่ม "☁️ ดึงย้อนหลังจาก Sheet" เพื่อดูประวัติ'}</div>`
    : list.map((b) => {
      const isVoided = !!b.voided;
      return `
      <button type="button" data-bill-id="${escapeHtml(b.id)}" onclick="openPaidBillDetailModal(this.dataset.billId)" class="w-full text-left rounded-2xl border ${isVoided ? 'border-rose-200 bg-rose-50/40 opacity-80 hover:border-rose-300' : 'bg-white border-slate-200 hover:border-brand-400 hover:bg-brand-50/30'} p-3.5 flex flex-nowrap items-center justify-between gap-3 transition cursor-pointer">
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-extrabold ${isVoided ? 'text-rose-700' : 'text-brand-700'}">#${escapeHtml(b.billNo)}</span>
            ${isVoided ? '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold">ยกเลิกแล้ว</span>' : ''}
            ${normalizeTicketArray(b.ticketNumbers).length > 0 ? `<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold tabular-nums">🎟️ ${escapeHtml(formatTicketList(b.ticketNumbers))}</span>` : ''}
            ${b.isWalkin ? `<span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">${escapeHtml(getWalkinBadgeLabel(b))}</span>` : ''}
            <span class="text-[11px] text-slate-400">${toLocalDateStr(b.paidAt)} • ${paymentMethodLabel(b.paymentMethod)}</span>
          </div>
          <p class="text-sm font-bold ${isVoided ? 'text-slate-500 line-through' : 'text-slate-900'} mt-0.5 truncate">${escapeHtml(b.customerName)}</p>
        </div>
        <div class="text-right shrink-0">
          <span class="block text-base font-extrabold ${isVoided ? 'text-rose-700 line-through' : 'text-slate-900'} tabular-nums">${formatCurrency(b.grandTotal)}</span>
          <span class="text-[10px] font-bold ${isVoided ? 'text-rose-600' : 'text-brand-700'}">ดูรายละเอียด →</span>
        </div>
      </button>
    `;
    }).join('');
  renderClosePondHistory();
}

function printReceiptModal() {
  if (typeof isAndroidDevice === 'function' && isAndroidDevice() && typeof printThermalBillViaRawBT === 'function') {
    const bill = (appState.paidBills || []).find((x) => String(x.id) === String(currentPaidBillDetailId))
      || (typeof sheetHistoryBills !== 'undefined' ? sheetHistoryBills : []).find((x) => String(x.id) === String(currentPaidBillDetailId));
    if (bill) {
      printThermalBillViaRawBT(bill);
      return;
    }
  }
  document.body.classList.add('printing-receipt');
  window.print();
  setTimeout(() => document.body.classList.remove('printing-receipt'), 300);
}

let currentPaidBillDetailId = null;

function openPaidBillDetailModal(billId) {
  const b = (appState.paidBills || []).find((x) => String(x.id) === String(billId)) || (sheetHistoryBills || []).find((x) => String(x.id) === String(billId));
  if (!b) return;
  currentPaidBillDetailId = String(b.id);
  const parseSheetItemsText = (rawText, catalogList, allowFreeKeyword = false) => {
    const txt = String(rawText || '').trim();
    if (!txt) return { items: [], total: 0, hasUnknown: false };
    const catMap = {};
    (Array.isArray(catalogList) ? catalogList : []).forEach((it) => {
      const k = String(it.name || '').trim().toLowerCase();
      if (k) catMap[k] = Number(it.price) || 0;
    });
    const parts = txt.split(',').map((s) => s.trim()).filter(Boolean);
    let total = 0;
    let hasUnknown = false;
    const items = parts.map((part) => {
      const m = part.match(/^(.*?)\s*[x×]\s*(\d+(?:\.\d+)?)$/i);
      const name = m ? m[1].trim() : part;
      const qty = m ? (Number(m[2]) || 1) : 1;
      const key = name.toLowerCase();
      if (allowFreeKeyword && key.includes('สิทธิ์ปลาฟรี')) {
        return { name, qty, price: 0, matched: true };
      }
      if (Object.prototype.hasOwnProperty.call(catMap, key)) {
        const price = catMap[key];
        total = round2(total + price * qty);
        return { name, qty, price, matched: true };
      }
      hasUnknown = true;
      return { name, qty, price: null, matched: false };
    });
    return { items, total, hasUnknown };
  };

  let rods = Array.isArray(b.rods) ? b.rods : [];
  let orders = Array.isArray(b.orders) ? b.orders : [];
  const fishOnlyRodCount = Math.max(0, Number(b.fishOnlyRodCount) || 0);
  let rodParsed = null;
  let orderParsed = null;
  if (b.fromSheet && rods.length === 0 && b.rodsText) {
    rodParsed = parseSheetItemsText(b.rodsText, appState.rodTypes || [], true);
    rods = rodParsed.items;
  }
  if (b.fromSheet && orders.length === 0 && b.ordersText) {
    orderParsed = parseSheetItemsText(b.ordersText, appState.products || [], false);
    orders = orderParsed.items;
  }
  const rodTotal = b.rodTotal != null
    ? Number(b.rodTotal)
    : (rodParsed ? rodParsed.total : round2(rods.reduce((s, r) => s + (Number(r.price) || 0) * (Number(r.qty) || 0), 0)));
  const orderTotal = b.orderTotal != null
    ? Number(b.orderTotal)
    : (orderParsed ? orderParsed.total : round2(orders.reduce((s, o) => s + (Number(o.price) || 0) * (Number(o.qty) || 0), 0)));
  const fishWeightKg = Math.max(0, Number(b.fishWeightKg) || 0);
  const fishTotal = Number(b.fishTotal) || 0;
  const discount = Math.max(0, Number(b.discount) || 0);
  const grandTotal = Number(b.grandTotal) || 0;

  document.getElementById('pbd-pond-name').textContent = appState.settings.pondName || 'บ่อตกปลา';
  document.getElementById('pbd-bill-no').textContent = `#${b.billNo || '-'}`;
  const badge = document.getElementById('pbd-type-badge');
  if (b.voided) {
    badge.className = 'inline-block px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-extrabold mb-1';
    badge.textContent = 'ยกเลิกแล้ว';
    badge.classList.remove('hidden');
  } else if (b.isWalkin) {
    badge.className = 'inline-block px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold mb-1';
    badge.textContent = getWalkinBadgeLabel(b);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
  const cancelBtn = document.getElementById('pbd-cancel-bill-btn');
  if (cancelBtn) cancelBtn.classList.toggle('hidden', !!b.voided);
  const ticketBadgeEl = document.getElementById('pbd-ticket-badge');
  const normTickets = normalizeTicketArray(b.ticketNumbers);
  if (ticketBadgeEl) {
    if (normTickets.length > 0) {
      ticketBadgeEl.textContent = `🎟️ ${formatTicketList(normTickets)}`;
      ticketBadgeEl.classList.remove('hidden');
    } else {
      ticketBadgeEl.classList.add('hidden');
      ticketBadgeEl.textContent = '';
    }
  }
  const editTicketsBtn = document.getElementById('pbd-edit-tickets-btn');
  if (editTicketsBtn) {
    const canEditTickets = !b.fromSheet && (appState.paidBills || []).some((x) => String(x.id) === String(b.id));
    editTicketsBtn.classList.toggle('hidden', !canEditTickets);
  }
  const reopenBtn = document.getElementById('pbd-reopen-bill-btn');
  if (reopenBtn) {
    const canReopen = !b.fromSheet
      && !b.voided
      && toLocalDateStr(b.paidAt) === getTodayDateStr()
      && (appState.paidBills || []).some((x) => String(x.id) === String(b.id));
    reopenBtn.classList.toggle('hidden', !canReopen);
  }
  document.getElementById('pbd-spot').textContent = b.spot || '';
  document.getElementById('pbd-customer-name').textContent = b.customerName || 'ลูกค้า';
  const paidTime = b.fromSheet ? (b.paidTime || '') : formatTimeTH(b.paidAt);
  document.getElementById('pbd-meta').textContent = b.fromSheet
    ? `วันที่ ${b.dateStr || toLocalDateStr(b.paidAt)}${paidTime ? ` • เวลา ${paidTime} น.` : ''} • ดึงย้อนหลังจาก Google Sheet`
    : (b.openedAt
        ? `วันที่ ${toLocalDateStr(b.paidAt)} • เปิด ${formatTimeTH(b.openedAt)} น. - ปิด ${paidTime} น.`
        : `ชำระเมื่อ ${toLocalDateStr(b.paidAt)} เวลา ${paidTime} น.`);
  const billIdEl = document.getElementById('pbd-bill-id');
  if (billIdEl) billIdEl.textContent = b.id ? `รหัสบิล: ${b.id}` : '';
  const receiptLinkEl = document.getElementById('pbd-receipt-link');
  if (receiptLinkEl) {
    const rUrl = b.receiptImageUrl && /^https?:\/\//i.test(b.receiptImageUrl) ? b.receiptImageUrl : '';
    receiptLinkEl.classList.toggle('hidden', !rUrl);
    if (rUrl) receiptLinkEl.href = rUrl;
  }
  const durEl = document.getElementById('pbd-duration');
  if (b.openedAt) {
    durEl.textContent = `⏱ ระยะเวลาที่เปิดบิล: ${formatDuration(b.openedAt, b.paidAt)}`;
    durEl.classList.remove('hidden');
  } else {
    durEl.classList.add('hidden');
  }

  const fmtLineAmt = (item) => (item.matched === false || item.price == null)
    ? '<span class="text-slate-400 font-medium">ไม่พบราคา</span>'
    : formatCurrency((Number(item.price) || 0) * (Number(item.qty) || 0));

  document.getElementById('pbd-rods-list').innerHTML = (rods.length === 0 && fishOnlyRodCount <= 0)
    ? (b.fromSheet && b.rodsText ? `<p class="text-slate-700 font-medium">${escapeHtml(b.rodsText)}</p>` : '<p class="text-slate-400">ไม่มีคันเบ็ดในบิลนี้</p>')
    : [
        ...rods.map((r) => `<div class="flex justify-between"><span>${escapeHtml(r.name)} x${r.qty}</span><span class="font-bold tabular-nums">${fmtLineAmt(r)}</span></div>`),
        ...(fishOnlyRodCount > 0 ? [`<div class="flex justify-between text-sky-700"><span>สิทธิ์ปลาฟรี (ไม่คิดค่าคันเบ็ด) x${fishOnlyRodCount}</span><span class="font-bold tabular-nums">${formatCurrency(0)}</span></div>`] : [])
      ].join('');

  document.getElementById('pbd-orders-list').innerHTML = orders.length === 0
    ? (b.fromSheet && b.ordersText ? `<p class="text-slate-700 font-medium">${escapeHtml(b.ordersText)}</p>` : '<p class="text-slate-400">ไม่มีสินค้าเพิ่มเติม</p>')
    : orders.map((o) => `<div class="flex justify-between"><span>${escapeHtml(o.name)} x${o.qty}</span><span class="font-bold tabular-nums">${fmtLineAmt(o)}</span></div>`).join('');

  const fishSec = document.getElementById('pbd-fish-section');
  if (fishWeightKg > 0 || fishTotal > 0) {
    fishSec.classList.remove('hidden');
    document.getElementById('pbd-fish-weight').textContent = `⚖️ น้ำหนักปลาชั่งออก: ${formatKg(fishWeightKg)} กก.`;
    document.getElementById('pbd-fish-fee').textContent = `ค่าปลาส่วนเกิน: ${formatCurrency(fishTotal)}`;
  } else {
    fishSec.classList.add('hidden');
  }

  document.getElementById('pbd-rod-total').textContent = (rodParsed && rodParsed.hasUnknown && rodTotal === 0) ? 'ดูยอดสุทธิ' : formatCurrency(rodTotal);
  document.getElementById('pbd-order-total').textContent = (orderParsed && orderParsed.hasUnknown && orderTotal === 0) ? 'ดูยอดสุทธิ' : formatCurrency(orderTotal);
  document.getElementById('pbd-fish-total').textContent = formatCurrency(fishTotal);
  document.getElementById('pbd-discount').textContent = `-${formatCurrency(discount)}`;
  document.getElementById('pbd-discount-row').classList.toggle('hidden', discount <= 0);
  document.getElementById('pbd-grand-total').textContent = formatCurrency(grandTotal);
  const hasSplit = b.paidAtCheckout != null;
  document.getElementById('pbd-already-paid-row')?.classList.toggle('hidden', !hasSplit);
  document.getElementById('pbd-checkout-paid-row')?.classList.toggle('hidden', !hasSplit);
  if (hasSplit) {
    document.getElementById('pbd-already-paid').textContent = formatCurrency(b.alreadyPaidAmount || 0);
    document.getElementById('pbd-checkout-paid').textContent = formatCurrency(b.paidAtCheckout || 0);
  }

  const bd = calcBillPaymentBreakdown(b);
  document.getElementById('pbd-payment-method').textContent = bd.summaryLabel;
  const isCash = b.paymentMethod === 'cash';
  document.getElementById('pbd-cash-row').classList.toggle('hidden', !isCash);
  document.getElementById('pbd-change-row').classList.toggle('hidden', !isCash);
  if (isCash) {
    document.getElementById('pbd-cash-received').textContent = formatCurrency(b.cashReceived ?? grandTotal);
    document.getElementById('pbd-change').textContent = formatCurrency(b.change ?? 0);
  }

  const logsSec = document.getElementById('pbd-payment-logs-section');
  const logsList = document.getElementById('pbd-payment-logs-list');
  if (logsSec && logsList) {
    const showLogs = bd.rounds.some((r) => !!r.slipImageUrl) || bd.rounds.length > 1 || (b.fromSheet && bd.slipUrls.length > 0);
    logsSec.classList.toggle('hidden', !showLogs);
    if (showLogs) {
      if (bd.rounds.length > 0) {
        logsList.innerHTML = bd.rounds.map((r) => {
          const slipSrc = r.slipImageUrl ? normalizeDriveImageUrl(r.slipImageUrl) : '';
          const isHttp = r.slipImageUrl && /^https?:\/\//i.test(r.slipImageUrl);
          const slipHtml = r.slipImageUrl
            ? `<div class="mt-1.5 space-y-1">
                <img src="${escapeHtml(slipSrc)}" alt="สลิปโอนเงิน" class="max-h-40 w-full object-contain rounded-lg border border-sky-200 bg-white" />
                ${isHttp ? `<a href="${escapeHtml(r.slipImageUrl)}" target="_blank" rel="noopener" class="inline-block text-[11px] font-bold text-sky-700 underline">เปิดดูรูปสลิปขนาดเต็ม ↗</a>` : ''}
              </div>`
            : '';
          const timeStr = r.timeText ? ` • ${r.timeText} น.` : (r.paidAt ? ` • ${formatTimeTH(r.paidAt)} น.` : '');
          return `
            <div class="rounded-lg bg-white border border-sky-200 p-2.5">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="font-bold text-slate-900">${escapeHtml(r.label)}</p>
                  <p class="text-[11px] text-slate-500">${escapeHtml(r.paymentMethodLabel)}${escapeHtml(timeStr)}</p>
                </div>
                <span class="font-extrabold text-brand-700 tabular-nums shrink-0">${formatCurrency(r.amount)}</span>
              </div>
              ${slipHtml}
            </div>
          `;
        }).join('');
      } else {
        logsList.innerHTML = bd.slipUrls.map((u, idx) => {
          const slipSrc = normalizeDriveImageUrl(u);
          const isHttp = /^https?:\/\//i.test(u);
          return `
            <div class="rounded-lg bg-white border border-sky-200 p-2 space-y-1">
              <p class="font-bold text-slate-800">สลิปที่ ${idx + 1}</p>
              <img src="${escapeHtml(slipSrc)}" alt="สลิปโอนเงิน ${idx + 1}" class="max-h-40 w-full object-contain rounded-lg border border-sky-100 bg-white" />
              ${isHttp ? `<a href="${escapeHtml(u)}" target="_blank" rel="noopener" class="inline-block text-[11px] font-bold text-sky-700 underline">เปิดดูรูปสลิปขนาดเต็ม ↗</a>` : ''}
            </div>
          `;
        }).join('');
      }
    } else {
      logsList.innerHTML = '';
    }
  }

  openModal('modal-paid-bill-detail');
}

function renderClosePondHistory() {
  const wrap = document.getElementById('close-pond-history-list');
  const hist = appState.closePondHistory || [];
  const clearBtn = document.getElementById('btn-clear-close-pond-history');
  if (clearBtn) {
    clearBtn.disabled = hist.length === 0;
    clearBtn.classList.toggle('opacity-50', hist.length === 0);
    clearBtn.classList.toggle('cursor-not-allowed', hist.length === 0);
  }
  wrap.innerHTML = hist.length === 0
    ? '<p class="text-slate-400">ยังไม่มีประวัติการปิดบ่อตกปลา</p>'
    : hist.map((h) => `<div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex justify-between"><span>วันที่ <b>${escapeHtml(h.date)}</b> (${h.billCount} บิล, ลบแล้ว ${h.deletedCount || 0} บิล)</span><span class="font-bold text-emerald-700 tabular-nums">สุทธิ ${formatCurrency(h.netProfit)}</span></div>`).join('');
}

function clearClosePondHistory() {
  const hist = appState.closePondHistory || [];
  if (hist.length === 0) {
    showToast('ไม่มีประวัติการปิดบ่อตกปลาให้เคลียร์');
    return;
  }
  openConfirmDialog(
    'ยืนยันเคลียร์ประวัติการปิดบ่อ',
    `ล้างรายการประวัติการปิดบ่อตกปลาบนหน้าเว็บทั้งหมด ${hist.length} รายการ? (ข้อมูลใน Google Sheet และ Google Drive จะไม่ถูกลบ)`,
    () => {
      appState.closePondHistory = [];
      saveState();
      renderClosePondHistory();
      showToast('เคลียร์ประวัติการปิดบ่อตกปลาเรียบร้อย');
    },
    'เคลียร์ประวัติ',
    true
  );
}