// ==================== เมนูกิจกรรม & แจกรางวัล (v2.8.0) ====================
let editingCashPrizeId = null;

let activityBillCart = [];
let activeActivityReceiptId = null;

function ensureActivityState() {
  if (!Array.isArray(appState.cashPrizes)) appState.cashPrizes = [];
  if (!Array.isArray(appState.activityLogs)) appState.activityLogs = [];
}

function normalizeTicketNumber(raw) {
  const digits = String(raw !== undefined && raw !== null ? raw : '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  return ('00' + digits.slice(-2)).slice(-2);
}

function getTicketClaimCount(dateStr, ticketNo) {
  const t = normalizeTicketNumber(ticketNo);
  if (!t) return 0;
  return (appState.activityLogs || []).filter((l) =>
    l.status !== 'voided' &&
    String(l.date || '') === String(dateStr || '') &&
    normalizeTicketNumber(l.ticketNumber) === t
  ).length;
}

function generateNextActivityBillId(dateStr) {
  const dCompact = String(dateStr || getTodayDateStr()).replace(/-/g, '');
  const prefix = `ACT-${dCompact}-`;
  let maxSeq = 0;
  (appState.activityLogs || []).forEach((l) => {
    const id = String(l.id || '');
    if (id.startsWith(prefix)) {
      const n = parseInt(id.slice(prefix.length), 10);
      if (!isNaN(n) && n > maxSeq) maxSeq = n;
    }
  });
  return prefix + String(maxSeq + 1).padStart(3, '0');
}

function renderActivities() {
  ensureActivityState();
  const today = getTodayDateStr();
  const todayActive = (appState.activityLogs || []).filter((l) => l.date === today && l.status !== 'voided');
  const prodQty = todayActive.reduce((s, l) => {
    if (Array.isArray(l.items) && l.items.length > 0) {
      return s + l.items.reduce((a, it) => a + (Number(it.qty) || 0), 0);
    }
    return s + (l.type === 'product' ? (Number(l.qty) || 0) : 0);
  }, 0);
  const prodCost = round2(todayActive.reduce((s, l) => {
    if (l.totalProductCost !== undefined) return s + (Number(l.totalProductCost) || 0);
    return s + (l.type === 'product' ? (Number(l.totalCost) || 0) : 0);
  }, 0));
  const cashSum = round2(todayActive.reduce((s, l) => s + (Number(l.cashAmount) || 0), 0));

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('act-kpi-count', String(todayActive.length));
  setTxt('act-kpi-product-qty', `${prodQty} ชิ้น`);
  setTxt('act-kpi-product-cost', formatCurrency(prodCost));
  setTxt('act-kpi-cash-total', formatCurrency(cashSum));

  renderActivityCatalog();
  renderActivityCashPrizes();
  renderActivityHistory();
}

function renderActivityCatalog() {
  const grid = document.getElementById('act-products-grid');
  if (!grid) return;
  const catSel = document.getElementById('act-prod-category');
  if (catSel) {
    const prev = catSel.value || 'all';
    const cats = appState.categories || [];
    catSel.innerHTML = ['<option value="all">ทุกหมวดหมู่</option>']
      .concat(cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)).join('');
    catSel.value = (prev === 'all' || cats.includes(prev)) ? prev : 'all';
  }
  const activeCat = catSel ? catSel.value : 'all';
  const q = (document.getElementById('act-prod-search')?.value || '').trim().toLowerCase();
  const list = (appState.products || [])
    .filter((p) => (activeCat === 'all' || p.category === activeCat) && (!q || String(p.name || '').toLowerCase().includes(q)))
    .sort((a, b) => (getProductRemainingStock(b) > 0 ? 1 : 0) - (getProductRemainingStock(a) > 0 ? 1 : 0));

  grid.innerHTML = list.length === 0
    ? '<p class="col-span-full text-center text-xs text-slate-400 py-6">ไม่พบสินค้าที่ตรงเงื่อนไข</p>'
    : list.map((p) => {
        const remain = getProductRemainingStock(p);
        const out = remain <= 0;
        return `
          <button type="button" ${out ? 'disabled' : `onclick="openActivityBillModal({ productId: '${p.id}' })"`} class="text-left rounded-xl border p-3 transition ${out ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed' : 'bg-white border-slate-200 hover:border-fuchsia-400 hover:bg-fuchsia-50/40 cursor-pointer'}">
            <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(p.name)}</p>
            <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(p.category || 'อื่นๆ')}</p>
            <p class="text-[11px] font-bold mt-1.5 ${out ? 'text-rose-600' : 'text-fuchsia-700'}">${out ? 'สินค้าหมด' : `คงเหลือ ${remain} ${escapeHtml(p.unit || '')}`}</p>
          </button>
        `;
      }).join('');
}

function renderActivityCashPrizes() {
  ensureActivityState();
  const wrap = document.getElementById('act-cash-prizes-list');
  if (!wrap) return;
  const list = appState.cashPrizes || [];
  wrap.innerHTML = list.length === 0
    ? '<div class="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">ยังไม่มีรายการเงินรางวัล<br/>กดปุ่ม "+ เพิ่มเงินรางวัล" ด้านบนเพื่อสร้างไว้กดเลือกแจกได้เร็ว</div>'
    : list.map((cz) => `
        <div class="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/40 p-2.5">
          <button type="button" onclick="openActivityBillModal({ prizeId: '${cz.id}' })" class="flex-1 min-w-0 text-left cursor-pointer">
            <p class="text-xs font-extrabold text-slate-900 truncate">💵 ${escapeHtml(cz.name)}</p>
            <p class="text-sm font-extrabold text-rose-700 tabular-nums mt-0.5">${formatCurrency(cz.amount)}</p>
            ${cz.note ? `<p class="text-[10px] text-slate-500 truncate">${escapeHtml(cz.note)}</p>` : ''}
          </button>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="openCashPrizeModal('${cz.id}')" class="min-w-[34px] min-h-[34px] rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold cursor-pointer" title="แก้ไข">✏️</button>
            <button type="button" onclick="deleteCashPrizePreset('${cz.id}')" class="min-w-[34px] min-h-[34px] rounded-lg bg-white border border-rose-200 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer" title="ลบ">🗑️</button>
          </div>
        </div>
      `).join('');
}

function openActivityBillModal(preset = {}) {
  ensureActivityState();
  activityBillCart = [];
  clearActivityHandoverImage();
  const tInput = document.getElementById('ab-ticket-no');
  const eInput = document.getElementById('ab-event-name');
  const rInput = document.getElementById('ab-recipient');
  const nInput = document.getElementById('ab-note');
  const cInput = document.getElementById('ab-cash-amount');
  const pmInput = document.getElementById('ab-payment-method');
  const searchInput = document.getElementById('ab-prod-search');
  if (tInput) tInput.value = '';
  if (eInput) eInput.value = '';
  if (rInput) rInput.value = '';
  if (nInput) nInput.value = '';
  if (cInput) cInput.value = '0';
  if (pmInput) pmInput.value = 'cash';
  if (searchInput) searchInput.value = '';

  // Populate optional linked customer bills (open + today's paid)
  const billSel = document.getElementById('ab-linked-bill');
  if (billSel) {
    const today = getTodayDateStr();
    const candidates = (appState.bills || []).filter((b) =>
      b.status === 'open' || String(b.date || '') === today
    ).slice(0, 80);
    billSel.innerHTML = ['<option value="">— ไม่ผูกบิล —</option>']
      .concat(candidates.map((b) => {
        const lbl = `#${b.billNo || ''} — ${b.customerName || 'ลูกค้าทั่วไป'}${b.spot ? ' (' + b.spot + ')' : ''}${b.status === 'open' ? ' [เปิดอยู่]' : ''}`;
        return `<option value="${escapeHtml(b.id)}">${escapeHtml(lbl)}</option>`;
      })).join('');
    billSel.value = '';
  }

  // Render cash prize preset chips
  const presetWrap = document.getElementById('ab-cash-presets');
  if (presetWrap) {
    presetWrap.innerHTML = (appState.cashPrizes || []).map((cz) => `
      <button type="button" onclick="applyCashPrizeToActivityBill('${cz.id}')" class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[11px] font-bold text-rose-700 cursor-pointer">${escapeHtml(cz.name)} (${formatCurrency(cz.amount)})</button>
    `).join('');
  }

  if (preset && preset.productId) {
    addProductToActivityCart(preset.productId);
  }
  if (preset && preset.prizeId) {
    applyCashPrizeToActivityBill(preset.prizeId);
  }

  onActivityTicketInput();
  renderActivityBillCatalog();
  renderActivityBillCart();
  renderActivityBillSummary();
  openModal('modal-activity-bill');
}

function applyCashPrizeToActivityBill(prizeId) {
  const cz = (appState.cashPrizes || []).find((x) => x.id === prizeId);
  if (!cz) return;
  const cInput = document.getElementById('ab-cash-amount');
  const eInput = document.getElementById('ab-event-name');
  const nInput = document.getElementById('ab-note');
  if (cInput) cInput.value = String(Number(cz.amount) || 0);
  if (eInput && !eInput.value.trim()) eInput.value = cz.name || '';
  if (nInput && !nInput.value.trim() && cz.note) nInput.value = cz.note;
  renderActivityBillSummary();
}

function onActivityLinkedBillChange() {
  const billId = document.getElementById('ab-linked-bill')?.value || '';
  if (!billId) return;
  const b = (appState.bills || []).find((x) => x.id === billId);
  if (!b) return;
  const rInput = document.getElementById('ab-recipient');
  if (rInput) {
    const parts = [b.customerName || '', b.spot ? `ซุ้ม ${b.spot}` : ''].filter(Boolean);
    rInput.value = parts.join(' • ');
  }
}

function onActivityTicketInput() {
  const tRaw = document.getElementById('ab-ticket-no')?.value || '';
  const cleaned = tRaw.replace(/[^0-9]/g, '').slice(0, 2);
  const badge = document.getElementById('ab-ticket-repeat-badge');
  if (!badge) return;
  if (!cleaned) {
    badge.classList.add('hidden');
    return;
  }
  const padded = normalizeTicketNumber(cleaned);
  const prevCount = getTicketClaimCount(getTodayDateStr(), padded);
  badge.classList.remove('hidden');
  if (prevCount > 0) {
    badge.textContent = `ตั๋ว #${padded} • รับซ้ำครั้งที่ ${prevCount + 1} (วันนี้)`;
    badge.className = 'mt-1.5 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 text-center';
  } else {
    badge.textContent = `ตั๋ว #${padded} • ครั้งที่ 1 (วันนี้)`;
    badge.className = 'mt-1.5 px-2.5 py-1 rounded-lg bg-fuchsia-100 border border-fuchsia-200 text-[11px] font-bold text-fuchsia-800 text-center';
  }
}

function normalizeActivityTicketInput() {
  const el = document.getElementById('ab-ticket-no');
  if (!el) return;
  const norm = normalizeTicketNumber(el.value);
  el.value = norm;
  onActivityTicketInput();
}

function renderActivityBillCatalog() {
  const grid = document.getElementById('ab-products-grid');
  if (!grid) return;
  const catSel = document.getElementById('ab-prod-cat');
  if (catSel) {
    const prev = catSel.value || 'all';
    const cats = appState.categories || [];
    catSel.innerHTML = ['<option value="all">ทุกหมวดหมู่</option>']
      .concat(cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)).join('');
    catSel.value = (prev === 'all' || cats.includes(prev)) ? prev : 'all';
  }
  const activeCat = catSel ? catSel.value : 'all';
  const q = (document.getElementById('ab-prod-search')?.value || '').trim().toLowerCase();
  const list = (appState.products || [])
    .filter((p) => (activeCat === 'all' || p.category === activeCat) && (!q || String(p.name || '').toLowerCase().includes(q)))
    .sort((a, b) => (getProductRemainingStock(b) > 0 ? 1 : 0) - (getProductRemainingStock(a) > 0 ? 1 : 0));

  grid.innerHTML = list.length === 0
    ? '<p class="col-span-full text-center text-xs text-slate-400 py-4">ไม่พบสินค้า</p>'
    : list.map((p) => {
        const remain = getProductRemainingStock(p);
        const inCart = activityBillCart.find((c) => c.productId === p.id)?.qty || 0;
        const left = remain - inCart;
        const out = left <= 0;
        return `
          <button type="button" ${out ? 'disabled' : `onclick="addProductToActivityCart('${p.id}')"`} class="text-left rounded-xl border p-2.5 transition ${out ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed' : 'bg-white border-slate-200 hover:border-fuchsia-400 hover:bg-fuchsia-50/40 cursor-pointer'}">
            <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(p.name)}</p>
            <p class="text-[10px] text-slate-500 mt-0.5">ทุน ${formatCurrency(Number(p.cost) || 0)}/${escapeHtml(p.unit || 'ชิ้น')}</p>
            <p class="text-[11px] font-bold mt-1 ${out ? 'text-rose-600' : 'text-fuchsia-700'}">${out ? 'หมด' : `เหลือ ${left}`}${inCart > 0 ? ` (เลือก ${inCart})` : ''}</p>
          </button>
        `;
      }).join('');
}

function addProductToActivityCart(productId) {
  const p = (appState.products || []).find((x) => x.id === productId);
  if (!p) return;
  const remain = getProductRemainingStock(p);
  const existing = activityBillCart.find((c) => c.productId === productId);
  const nextQty = (existing ? existing.qty : 0) + 1;
  if (nextQty > remain) {
    showToast(`สต๊อก "${p.name}" คงเหลือ ${remain} ${p.unit || ''}`, 'error');
    return;
  }
  if (existing) {
    existing.qty = nextQty;
  } else {
    activityBillCart.push({
      productId: p.id,
      name: p.name,
      unit: p.unit || '',
      unitCost: Math.max(0, Number(p.cost) || 0),
      qty: 1
    });
  }
  renderActivityBillCatalog();
  renderActivityBillCart();
  renderActivityBillSummary();
}

function changeActivityCartQty(productId, delta) {
  const idx = activityBillCart.findIndex((c) => c.productId === productId);
  if (idx === -1) return;
  const p = (appState.products || []).find((x) => x.id === productId);
  const remain = p ? getProductRemainingStock(p) : 0;
  const nextQty = activityBillCart[idx].qty + delta;
  if (nextQty <= 0) {
    activityBillCart.splice(idx, 1);
  } else if (nextQty > remain) {
    showToast(`สต๊อกไม่พอ (คงเหลือ ${remain})`, 'error');
    return;
  } else {
    activityBillCart[idx].qty = nextQty;
  }
  renderActivityBillCatalog();
  renderActivityBillCart();
  renderActivityBillSummary();
}

function clearActivityBillCart() {
  activityBillCart = [];
  renderActivityBillCatalog();
  renderActivityBillCart();
  renderActivityBillSummary();
}

function renderActivityBillCart() {
  const wrap = document.getElementById('ab-cart-list');
  if (!wrap) return;
  wrap.innerHTML = activityBillCart.length === 0
    ? '<div class="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-400">ยังไม่ได้เลือกสินค้าแจก<br/>(กดเลือกจากรายการทางซ้าย หรือกรอกเงินรางวัลอย่างเดียวก็ได้)</div>'
    : activityBillCart.map((c) => `
        <div class="flex items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-2">
          <div class="min-w-0 flex-1">
            <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(c.name)}</p>
            <p class="text-[10px] text-amber-700 font-semibold">ทุน ${formatCurrency(c.unitCost * c.qty)}</p>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="changeActivityCartQty('${c.productId}', -1)" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-extrabold cursor-pointer">−</button>
            <span class="w-7 text-center text-xs font-extrabold tabular-nums">${c.qty}</span>
            <button type="button" onclick="changeActivityCartQty('${c.productId}', 1)" class="w-7 h-7 rounded-lg bg-fuchsia-100 hover:bg-fuchsia-200 text-fuchsia-800 text-sm font-extrabold cursor-pointer">+</button>
          </div>
        </div>
      `).join('');
}

function renderActivityBillSummary() {
  const totalQty = activityBillCart.reduce((s, c) => s + (Number(c.qty) || 0), 0);
  const prodCost = round2(activityBillCart.reduce((s, c) => s + (Number(c.qty) || 0) * (Number(c.unitCost) || 0), 0));
  const cashAmt = Math.max(0, round2(Number(document.getElementById('ab-cash-amount')?.value) || 0));
  const totalCost = round2(prodCost + cashAmt);
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('ab-sum-qty', `${totalQty} ชิ้น`);
  setTxt('ab-sum-prod-cost', formatCurrency(prodCost));
  setTxt('ab-sum-cash', formatCurrency(cashAmt));
  setTxt('ab-sum-total-cost', formatCurrency(totalCost));
}

function submitActivityBill() {
  ensureActivityState();
  const today = getTodayDateStr();
  const nowIso = new Date().toISOString();
  const ticketNo = normalizeTicketNumber(document.getElementById('ab-ticket-no')?.value || '');
  const eventName = (document.getElementById('ab-event-name')?.value || '').trim();
  const linkedBillId = document.getElementById('ab-linked-bill')?.value || '';
  const linkedBill = linkedBillId ? (appState.bills || []).find((b) => b.id === linkedBillId) : null;
  const linkedBillNo = linkedBill ? String(linkedBill.billNo || '') : '';
  const distributionType = document.getElementById('ab-distribution-type')?.value === 'คนในร้านเบิกใช้' ? 'คนในร้านเบิกใช้' : 'แจกลูกค้า';
  const recipient = (document.getElementById('ab-recipient')?.value || '').trim();
  const note = (document.getElementById('ab-note')?.value || '').trim();
  const cashAmount = Math.max(0, round2(Number(document.getElementById('ab-cash-amount')?.value) || 0));
  const paymentMethod = document.getElementById('ab-payment-method')?.value || 'cash';

  if (activityBillCart.length === 0 && cashAmount <= 0) {
    showToast('กรุณาเลือกสินค้าแจกอย่างน้อย 1 รายการ หรือระบุเงินรางวัล', 'error');
    return;
  }

  // Validate stock for all items before committing
  for (const c of activityBillCart) {
    const p = (appState.products || []).find((x) => x.id === c.productId);
    if (!p || c.qty > getProductRemainingStock(p)) {
      showToast(`สต๊อก "${c.name}" ไม่เพียงพอ`, 'error');
      return;
    }
  }

  // Deduct giftQty
  const itemsSnapshot = activityBillCart.map((c) => {
    const p = (appState.products || []).find((x) => x.id === c.productId);
    if (p) p.giftQty = (Number(p.giftQty) || 0) + c.qty;
    return {
      productId: c.productId,
      name: c.name,
      unit: c.unit || '',
      qty: c.qty,
      unitCost: round2(c.unitCost),
      totalCost: round2(c.unitCost * c.qty)
    };
  });

  const actId = generateNextActivityBillId(today);
  const claimRound = ticketNo ? (getTicketClaimCount(today, ticketNo) + 1) : 1;
  const totalProductCost = round2(itemsSnapshot.reduce((s, it) => s + it.totalCost, 0));
  const totalCost = round2(totalProductCost + cashAmount);
  const totalQty = itemsSnapshot.reduce((s, it) => s + it.qty, 0);
  const billType = (itemsSnapshot.length > 0 && cashAmount > 0) ? 'mixed' : (cashAmount > 0 ? 'cash' : 'product');
  const itemSummaryText = itemsSnapshot.length > 0
    ? itemsSnapshot.map((it) => `${it.name} x${it.qty}`).join(', ') + (cashAmount > 0 ? ` + เงินรางวัล ${formatCurrency(cashAmount)}` : '')
    : (eventName || 'เงินรางวัลกิจกรรม');

  let expenseId = '';
  if (cashAmount > 0) {
    expenseId = 'exp-' + Date.now();
    const exp = {
      id: expenseId,
      date: today,
      category: distributionType === 'คนในร้านเบิกใช้' ? 'อื่นๆ' : 'รางวัล/กิจกรรม/แจกฟรี',
      expenseGroup: 'รายจ่ายประจำวัน',
      title: `${distributionType === 'คนในร้านเบิกใช้' ? 'เบิกใช้ภายใน' : 'รางวัล'}: ${eventName || actId}${ticketNo ? ' (ตั๋ว #' + ticketNo + ')' : ''}${recipient ? ' - ' + recipient : ''}`,
      amount: cashAmount,
      paymentMethod,
      note: note || `อัตโนมัติจากบิลกิจกรรม ${actId}`,
      synced: false
    };
    appState.expenses = appState.expenses || [];
    appState.expenses.unshift(exp);
    if (appState.settings?.webhookUrl && typeof syncExpenseToSheet === 'function') {
      syncExpenseToSheet(expenseId);
    }
  }

  const record = {
    id: actId,
    actBillNo: actId,
    date: today,
    createdAt: nowIso,
    type: billType,
    distributionType,
    ticketNumber: ticketNo,
    claimRound,
    eventName,
    linkedBillId,
    linkedBillNo,
    recipient,
    note,
    items: itemsSnapshot,
    itemName: itemSummaryText,
    qty: totalQty || 1,
    unit: totalQty > 0 ? 'ชิ้น' : 'บาท',
    totalProductCost,
    cashAmount,
    totalCost,
    paymentMethod,
    expenseId,
    status: 'active',
    voidReason: '',
    receiptImageUrl: '',
    handoverImageUrl: activityHandoverImageDataUrl || ''
  };

  // Generate silent receipt image cache for Drive upload on Close Pond
  try {
    record.receiptImageUrl = renderActivityReceiptCanvasDataUrl(record);
  } catch (err) {}

  appState.activityLogs.unshift(record);
  saveState();
  closeModal('modal-activity-bill');
  renderHeaderAndKPIs();
  renderExpenses();
  if (typeof renderStockTable === 'function') renderStockTable();
  renderActivities();
  showToast(`ออกบิลกิจกรรม ${actId} เรียบร้อย${ticketNo ? ` (ตั๋ว #${ticketNo} ครั้งที่ ${claimRound})` : ''}`);
  openActivityReceipt(actId);
}

function clearActivityFilters() {
  const d = document.getElementById('act-date-filter');
  const tk = document.getElementById('act-ticket-filter');
  const t = document.getElementById('act-type-filter');
  const st = document.getElementById('act-status-filter');
  const s = document.getElementById('act-search-input');
  if (d) d.value = '';
  if (tk) tk.value = '';
  if (t) t.value = 'all';
  if (st) st.value = 'all';
  if (s) s.value = '';
  renderActivityHistory();
}

function renderActivityHistory() {
  ensureActivityState();
  const wrap = document.getElementById('act-history-list');
  if (!wrap) return;
  const dateQ = document.getElementById('act-date-filter')?.value || '';
  const ticketQ = normalizeTicketNumber(document.getElementById('act-ticket-filter')?.value || '');
  const typeQ = document.getElementById('act-type-filter')?.value || 'all';
  const statusQ = document.getElementById('act-status-filter')?.value || 'all';
  const q = (document.getElementById('act-search-input')?.value || '').trim().toLowerCase();

  const list = (appState.activityLogs || []).filter((l) => {
    const st = l.status === 'voided' ? 'voided' : 'active';
    if (dateQ && l.date !== dateQ) return false;
    if (ticketQ && normalizeTicketNumber(l.ticketNumber) !== ticketQ) return false;
    if (typeQ !== 'all' && l.type !== typeQ) return false;
    if (statusQ !== 'all' && st !== statusQ) return false;
    if (q && !`${l.id || ''} ${l.eventName || ''} ${l.itemName || ''} ${l.recipient || ''} ${l.linkedBillNo || ''} ${l.note || ''} ${l.ticketNumber || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  wrap.innerHTML = list.length === 0
    ? '<div class="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">ยังไม่มีประวัติการแจกรางวัลตามตัวกรองนี้</div>'
    : list.map((l) => {
        const isVoided = l.status === 'voided';
        const isMixed = l.type === 'mixed';
        const isCash = l.type === 'cash';
        const badgeCls = isVoided
          ? 'bg-slate-200 text-slate-600'
          : (isMixed ? 'bg-amber-100 text-amber-800' : (isCash ? 'bg-rose-100 text-rose-700' : 'bg-fuchsia-100 text-fuchsia-700'));
        const badgeText = isVoided ? 'ยกเลิกแล้ว' : (isMixed ? '🎁+💵 สินค้า+เงิน' : (isCash ? '💵 เงินรางวัล' : '🎁 สินค้าแจก'));
        const tNo = normalizeTicketNumber(l.ticketNumber);
        const totalCost = round2(Number(l.totalCost !== undefined ? l.totalCost : ((Number(l.totalProductCost) || 0) + (Number(l.cashAmount) || 0))) || 0);
        return `
          <div class="rounded-2xl border ${isVoided ? 'border-slate-200 bg-slate-50 opacity-70' : 'border-slate-200 bg-white'} p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${badgeCls}">${badgeText}</span>
                <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${(l.distributionType === 'คนในร้านเบิกใช้') ? 'bg-indigo-100 text-indigo-800 border border-indigo-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">${(l.distributionType === 'คนในร้านเบิกใช้') ? 'คนในร้านเบิกใช้' : 'แจกลูกค้า'}</span>
                ${l.id ? `<span class="text-[11px] font-bold text-slate-700 tabular-nums">${escapeHtml(l.id)}</span>` : ''}
                ${tNo ? `<span class="px-2 py-0.5 rounded-md bg-fuchsia-50 border border-fuchsia-200 text-[10px] font-extrabold text-fuchsia-800">ตั๋ว #${tNo}${l.claimRound ? ` • ครั้งที่ ${l.claimRound}` : ''}</span>` : ''}
                <span class="text-[11px] text-slate-400">${escapeHtml(l.date || '')}${l.createdAt ? ` • ${formatTimeTH(l.createdAt)} น.` : ''}</span>
              </div>
              <p class="text-sm font-bold ${isVoided ? 'line-through text-slate-500' : 'text-slate-900'} mt-1">${escapeHtml(l.itemName || l.eventName || 'รายการแจกรางวัล')}</p>
              <p class="text-[11px] text-slate-500 mt-0.5">${[l.eventName ? `กิจกรรม: ${escapeHtml(l.eventName)}` : '', l.linkedBillNo ? `บิล #${escapeHtml(l.linkedBillNo)}` : '', l.recipient ? `ผู้รับ: ${escapeHtml(l.recipient)}` : '', l.note ? escapeHtml(l.note) : '', isVoided && l.voidReason ? `เหตุผลยกเลิก: ${escapeHtml(l.voidReason)}` : ''].filter(Boolean).join(' • ')}</p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <div class="text-right">
                <p class="text-sm font-extrabold tabular-nums ${isVoided ? 'text-slate-400 line-through' : 'text-amber-700'}">ทุน ${formatCurrency(totalCost)}</p>
                <p class="text-[10px] text-emerald-700 font-bold">เก็บลูกค้า ฿0.00</p>
              </div>
              <button type="button" onclick="openActivityReceipt('${escapeHtml(l.id)}')" class="min-h-[36px] px-3 rounded-xl bg-fuchsia-50 hover:bg-fuchsia-100 border border-fuchsia-200 text-fuchsia-700 text-xs font-bold cursor-pointer">🧾 ใบเสร็จ</button>
            </div>
          </div>
        `;
      }).join('');
}

function openActivityReceipt(actId) {
  ensureActivityState();
  const l = (appState.activityLogs || []).find((x) => x.id === actId);
  if (!l) return;
  activeActivityReceiptId = actId;
  toggleActivityVoidBox(false);
  const paper = document.getElementById('activity-receipt-paper');
  if (!paper) return;
  const isVoided = l.status === 'voided';
  const tNo = normalizeTicketNumber(l.ticketNumber);
  const items = Array.isArray(l.items) && l.items.length > 0
    ? l.items
    : (l.type === 'product' ? [{ name: l.itemName, qty: l.qty || 1, unit: l.unit || '', totalCost: Number(l.totalCost) || 0 }] : []);
  const cashAmt = round2(Number(l.cashAmount) || 0);
  const prodCost = round2(Number(l.totalProductCost !== undefined ? l.totalProductCost : (l.type === 'product' ? l.totalCost : 0)) || 0);
  const totalCost = round2(prodCost + cashAmt);

  paper.innerHTML = `
    <div class="text-center pb-2 border-b border-dashed border-fuchsia-300">
      <p class="text-base font-extrabold text-slate-900">บ่อตกปลาสาย 4 ฟิชชิ่ง</p>
      <p class="text-xs font-bold text-fuchsia-700">ใบเสร็จกิจกรรม / แจกของรางวัล</p>
      <p class="text-[11px] font-bold text-slate-500 mt-1 tabular-nums">${escapeHtml(l.id)} • ${escapeHtml(l.date || '')}${l.createdAt ? ` ${formatTimeTH(l.createdAt)} น.` : ''}</p>
      <div class="mt-1.5 flex items-center justify-center gap-1.5 flex-wrap">
        ${tNo ? `<span class="px-2.5 py-0.5 rounded-full bg-fuchsia-600 text-white text-xs font-extrabold">ตั๋ว #${tNo}${l.claimRound ? ` • ครั้งที่ ${l.claimRound}` : ''}</span>` : ''}
        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${isVoided ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}">${isVoided ? 'ยกเลิกแล้ว' : 'ใช้งานอยู่'}</span>
      </div>
    </div>
    <div class="space-y-1 text-xs text-slate-700">
      ${l.eventName ? `<div class="flex justify-between gap-2"><span class="text-slate-500">กิจกรรม</span><span class="font-bold text-right">${escapeHtml(l.eventName)}</span></div>` : ''}
      ${l.linkedBillNo ? `<div class="flex justify-between gap-2"><span class="text-slate-500">บิลลูกค้าที่ผูก</span><span class="font-bold">#${escapeHtml(l.linkedBillNo)}</span></div>` : ''}
      ${l.recipient ? `<div class="flex justify-between gap-2"><span class="text-slate-500">ผู้รับ / ซุ้ม</span><span class="font-bold text-right">${escapeHtml(l.recipient)}</span></div>` : ''}
      ${l.note ? `<div class="flex justify-between gap-2"><span class="text-slate-500">หมายเหตุ</span><span class="text-right">${escapeHtml(l.note)}</span></div>` : ''}
      ${isVoided && l.voidReason ? `<div class="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-rose-700 font-bold">เหตุผลยกเลิก: ${escapeHtml(l.voidReason)}</div>` : ''}
    </div>
    <div class="border-t border-dashed border-fuchsia-300 pt-2 space-y-1 text-xs">
      ${items.map((it) => `
        <div class="flex justify-between gap-2">
          <span class="font-semibold text-slate-900">${escapeHtml(it.name)} x${it.qty}${it.unit ? ' ' + escapeHtml(it.unit) : ''}</span>
          <span class="tabular-nums text-slate-600">ทุน ${formatCurrency(it.totalCost)}</span>
        </div>
      `).join('')}
      ${cashAmt > 0 ? `
        <div class="flex justify-between gap-2 text-rose-700 font-bold">
          <span>เงินรางวัล (${paymentMethodLabel(l.paymentMethod || 'cash')})</span>
          <span class="tabular-nums">${formatCurrency(cashAmt)}</span>
        </div>
      ` : ''}
    </div>
    <div class="border-t border-dashed border-fuchsia-300 pt-2 space-y-1 text-xs">
      <div class="flex justify-between font-bold text-amber-800">
        <span>ต้นทุนรวมทั้งหมด</span>
        <span class="tabular-nums">${formatCurrency(totalCost)}</span>
      </div>
      <div class="flex justify-between text-base font-extrabold text-emerald-700 pt-1">
        <span>ยอดเก็บจากลูกค้า</span>
        <span class="tabular-nums">฿0.00</span>
      </div>
    </div>
    ${l.handoverImageUrl ? `<div class="mt-2 pt-2 border-t border-dashed border-fuchsia-300 text-center"><p class="text-[10px] font-bold text-slate-500 mb-1">รูปมอบรางวัล</p><img src="${escapeHtml(l.handoverImageUrl)}" alt="รูปมอบรางวัล" class="max-h-48 mx-auto rounded-lg border border-fuchsia-200 object-contain"></div>` : ''}
  `;

  const voidBtn = document.getElementById('ar-open-void-btn');
  if (voidBtn) voidBtn.classList.toggle('hidden', isVoided);
  openModal('modal-activity-receipt');
}

function toggleActivityVoidBox(show) {
  const box = document.getElementById('ar-void-box');
  const reason = document.getElementById('ar-void-reason');
  if (box) box.classList.toggle('hidden', !show);
  if (show && reason) {
    reason.value = '';
    setTimeout(() => reason.focus(), 50);
  }
}

function confirmVoidActivityBill() {
  ensureActivityState();
  const l = (appState.activityLogs || []).find((x) => x.id === activeActivityReceiptId);
  if (!l || l.status === 'voided') return;
  const reason = (document.getElementById('ar-void-reason')?.value || '').trim();
  if (!reason) {
    showToast('กรุณาระบุเหตุผลในการยกเลิกบิลกิจกรรม', 'error');
    return;
  }
  // Restore stock
  if (Array.isArray(l.items) && l.items.length > 0) {
    l.items.forEach((it) => {
      const p = (appState.products || []).find((x) => x.id === it.productId);
      if (p) p.giftQty = Math.max(0, (Number(p.giftQty) || 0) - (Number(it.qty) || 0));
    });
  } else if (l.type === 'product' && l.productId) {
    const p = (appState.products || []).find((x) => x.id === l.productId);
    if (p) p.giftQty = Math.max(0, (Number(p.giftQty) || 0) - (Number(l.qty) || 0));
  }
  // Remove unsynced linked expense if any
  if (l.expenseId) {
    appState.expenses = (appState.expenses || []).filter((e) => !(e.id === l.expenseId && !e.synced));
  }
  l.status = 'voided';
  l.voidReason = reason;
  l.voidedAt = new Date().toISOString();
  try {
    l.receiptImageUrl = renderActivityReceiptCanvasDataUrl(l);
  } catch (err) {}

  saveState();
  toggleActivityVoidBox(false);
  renderHeaderAndKPIs();
  renderExpenses();
  if (typeof renderStockTable === 'function') renderStockTable();
  renderActivities();
  openActivityReceipt(l.id);
  showToast(`ยกเลิกบิล ${l.id} และคืนสต๊อกเรียบร้อย`);
}

function renderActivityReceiptCanvasDataUrl(l) {
  const items = Array.isArray(l.items) && l.items.length > 0
    ? l.items
    : (l.type === 'product' ? [{ name: l.itemName, qty: l.qty || 1, unit: l.unit || '', totalCost: Number(l.totalCost) || 0 }] : []);
  const cashAmt = round2(Number(l.cashAmount) || 0);
  const prodCost = round2(Number(l.totalProductCost !== undefined ? l.totalProductCost : (l.type === 'product' ? l.totalCost : 0)) || 0);
  const totalCost = round2(prodCost + cashAmt);
  const tNo = normalizeTicketNumber(l.ticketNumber);
  const isVoided = l.status === 'voided';

  const lineCount = 8 + items.length + (cashAmt > 0 ? 1 : 0) + (l.eventName ? 1 : 0) + (l.recipient ? 1 : 0) + (l.linkedBillNo ? 1 : 0) + (isVoided ? 1 : 0);
  const w = 520;
  const h = Math.max(420, 180 + lineCount * 32);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#c026d3';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  let y = 58;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('บ่อตกปลาสาย 4 ฟิชชิ่ง', w / 2, y);
  y += 30;
  ctx.fillStyle = '#a21caf';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('ใบเสร็จกิจกรรม / แจกของรางวัล', w / 2, y);
  y += 26;
  ctx.fillStyle = '#475569';
  ctx.font = '14px sans-serif';
  ctx.fillText(`${l.id} • ${l.date || ''}${l.createdAt ? ' ' + formatTimeTH(l.createdAt) + ' น.' : ''}`, w / 2, y);
  y += 28;
  if (tNo) {
    ctx.fillStyle = '#a21caf';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`ตั๋ว #${tNo}${l.claimRound ? ' • ครั้งที่ ' + l.claimRound : ''}`, w / 2, y);
    y += 26;
  }
  if (isVoided) {
    ctx.fillStyle = '#be123c';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('*** ยกเลิกแล้ว ***', w / 2, y);
    y += 26;
  }

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(32, y);
  ctx.lineTo(w - 32, y);
  ctx.stroke();
  y += 28;

  const drawRow = (left, right, colorLeft = '#0f172a', colorRight = '#334155', bold = false) => {
    ctx.font = (bold ? 'bold ' : '') + '15px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = colorLeft;
    ctx.fillText(left, 36, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = colorRight;
    ctx.fillText(right, w - 36, y);
    y += 28;
  };

  if (l.eventName) drawRow('กิจกรรม', l.eventName, '#64748b', '#0f172a', true);
  if (l.linkedBillNo) drawRow('บิลที่ผูก', '#' + l.linkedBillNo, '#64748b', '#0f172a', true);
  if (l.recipient) drawRow('ผู้รับ/ซุ้ม', l.recipient, '#64748b', '#0f172a', true);
  if (isVoided && l.voidReason) drawRow('เหตุผลยกเลิก', l.voidReason, '#be123c', '#be123c', true);

  y += 6;
  ctx.beginPath();
  ctx.moveTo(32, y - 16);
  ctx.lineTo(w - 32, y - 16);
  ctx.stroke();

  items.forEach((it) => {
    drawRow(`${it.name} x${it.qty}${it.unit ? ' ' + it.unit : ''}`, 'ทุน ' + formatCurrency(it.totalCost));
  });
  if (cashAmt > 0) {
    drawRow('เงินรางวัล (' + paymentMethodLabel(l.paymentMethod || 'cash') + ')', formatCurrency(cashAmt), '#be123c', '#be123c', true);
  }

  y += 10;
  ctx.beginPath();
  ctx.moveTo(32, y - 18);
  ctx.lineTo(w - 32, y - 18);
  ctx.stroke();
  drawRow('ต้นทุนรวมทั้งหมด', formatCurrency(totalCost), '#92400e', '#92400e', true);
  drawRow('ยอดเก็บจากลูกค้า', '฿0.00 (ฟรี)', '#047857', '#047857', true);

  return canvas.toDataURL('image/jpeg', 0.85);
}

function saveCurrentActivityReceiptImage() {
  ensureActivityState();
  const l = (appState.activityLogs || []).find((x) => x.id === activeActivityReceiptId);
  if (!l) return;
  const dataUrl = renderActivityReceiptCanvasDataUrl(l);
  l.receiptImageUrl = dataUrl;
  saveState();
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${l.id}.jpg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast(`บันทึกรูปใบเสร็จ ${l.id}.jpg แล้ว`);
}

function openCashPrizeModal(editId = null) {
  ensureActivityState();
  editingCashPrizeId = editId || null;
  const existing = editId ? (appState.cashPrizes || []).find((x) => x.id === editId) : null;
  document.getElementById('cpz-title').textContent = existing ? '✏️ แก้ไขเงินรางวัล' : '+ เพิ่มเงินรางวัล';
  document.getElementById('cpz-name').value = existing ? (existing.name || '') : '';
  document.getElementById('cpz-amount').value = existing ? String(existing.amount || 0) : '100';
  document.getElementById('cpz-note').value = existing ? (existing.note || '') : '';
  openModal('modal-cash-prize');
}

function saveCashPrizePreset() {
  ensureActivityState();
  const name = (document.getElementById('cpz-name')?.value || '').trim();
  const amount = Math.max(0, round2(Number(document.getElementById('cpz-amount')?.value) || 0));
  const note = (document.getElementById('cpz-note')?.value || '').trim();
  if (!name || amount <= 0) {
    showToast('กรุณากรอกชื่อรายการรางวัลและจำนวนเงินมากกว่า 0', 'error');
    return;
  }
  if (editingCashPrizeId) {
    const target = appState.cashPrizes.find((x) => x.id === editingCashPrizeId);
    if (target) {
      target.name = name;
      target.amount = amount;
      target.note = note;
    }
  } else {
    appState.cashPrizes.push({ id: 'prize-' + Date.now(), name, amount, note });
  }
  saveState();
  closeModal('modal-cash-prize');
  renderActivityCashPrizes();
  showToast(`บันทึกรายการเงินรางวัล "${name}" เรียบร้อย`);
}

function deleteCashPrizePreset(id) {
  ensureActivityState();
  const target = appState.cashPrizes.find((x) => x.id === id);
  if (!target) return;
  openConfirmDialog(
    'ยืนยันลบรายการเงินรางวัล',
    `ต้องการลบปุ่มเงินรางวัล "${target.name}" (${formatCurrency(target.amount)}) หรือไม่?`,
    () => {
      appState.cashPrizes = appState.cashPrizes.filter((x) => x.id !== id);
      saveState();
      renderActivityCashPrizes();
      showToast(`ลบ "${target.name}" เรียบร้อย`);
    },
    'ยืนยันลบ',
    true
  );
}

document.addEventListener('DOMContentLoaded', () => {
  const t = getTodayDateStr();
  ['history-date-filter', 'stock-date-filter', 'act-date-filter', 'cp-date', 'exp-date'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && !el.value) el.value = t;
  });
});


let cancelTargetBillId = null;

function revertBillSalesFromStock(bill) {
  if (!bill || !Array.isArray(bill.orders) || !bill.orders.length) return;
  const hasPerOrderTracking = bill.orders.some((o) => o && o.stockAppliedQty !== undefined);
  let changed = false;
  bill.orders.forEach((o) => {
    const qty = hasPerOrderTracking
      ? Math.max(0, Number(o.stockAppliedQty) || 0)
      : Math.max(0, Number(o.qty) || 0);
    if (qty <= 0) return;
    const p = (appState.products || []).find((x) => (o.productId && x.id === o.productId) || String(x.name || '').trim() === String(o.name || '').trim());
    if (p) {
      p.soldQty = Math.max(0, (Number(p.soldQty) || 0) - qty);
      o.stockAppliedQty = 0;
      changed = true;
    }
  });
  if (changed) {
    saveState();
    renderStockTable();
  }
}

function releaseTodayTickets(tickets, dateStr = getTodayDateStr()) {
  const norm = normalizeTicketArray(tickets);
  if (!norm.length) return;
  const reg = ensureTicketRegistry();
  if (!Array.isArray(reg[dateStr])) return;
  const removeSet = new Set(norm);
  reg[dateStr] = reg[dateStr].filter((t) => !removeSet.has(padTicket2(t)));
}

function toggleCancelBillTokenVisibility() {
  const el = document.getElementById('cb-token-input');
  const btn = document.getElementById('cb-token-toggle-btn');
  if (!el) return;
  const show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  if (btn) btn.textContent = show ? '🙈' : '👁️';
}

function setCancelBillStatus(msg, isError = false) {
  const el = document.getElementById('cb-status');
  if (!el) return;
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.className = `rounded-xl p-2.5 text-xs font-bold ${isError ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`;
}

function openCancelPaidBillModal(billId) {
  const activeMatch = (appState.activeBills || []).find((x) => String(x.id) === String(billId));
  const b = (appState.paidBills || []).find((x) => String(x.id) === String(billId))
    || activeMatch
    || (sheetHistoryBills || []).find((x) => String(x.id) === String(billId));
  if (!b) {
    showToast('ไม่พบข้อมูลบิลที่ต้องการยกเลิก', 'error');
    return;
  }
  cancelTargetBillId = String(b.id);
  const isFromActive = !!activeMatch && !(appState.paidBills || []).some((x) => String(x.id) === String(billId));
  const bDate = b.fromSheet ? (b.dateStr || toLocalDateStr(b.paidAt)) : toLocalDateStr(b.paidAt || b.openedAt || new Date().toISOString());
  const displayTotal = isFromActive && typeof calcBillTotals === 'function' ? calcBillTotals(b).grandTotal : (Number(b.grandTotal) || 0);
  const sumEl = document.getElementById('cb-bill-summary');
  if (sumEl) {
    sumEl.textContent = `บิล #${b.billNo || '-'} • ${b.customerName || 'ลูกค้า'} • ${formatCurrency(displayTotal)} • ${bDate}${isFromActive ? ' (มีรายการชำระแล้ว — จะย้ายไปรายการยกเลิก)' : ''}`;
  }
  const inp = document.getElementById('cb-token-input');
  if (inp) {
    inp.type = 'password';
    inp.value = ''; // ต้องกรอกใหม่ทุกครั้ง ห้ามเติมอัตโนมัติ
  }
  const tog = document.getElementById('cb-token-toggle-btn');
  if (tog) tog.textContent = '👁️';
  setCancelBillStatus('');
  openModal('modal-cancel-bill-token');
  setTimeout(() => { try { inp?.focus(); } catch (_) {} }, 120);
}

async function confirmCancelPaidBill() {
  const billId = cancelTargetBillId;
  if (!billId) return;
  const localIdx = (appState.paidBills || []).findIndex((x) => String(x.id) === billId);
  const activeIdx = (appState.activeBills || []).findIndex((x) => String(x.id) === billId);
  const sheetIdx = (sheetHistoryBills || []).findIndex((x) => String(x.id) === billId);
  const b = (localIdx >= 0 ? appState.paidBills[localIdx] : null)
    || (activeIdx >= 0 ? appState.activeBills[activeIdx] : null)
    || (sheetIdx >= 0 ? sheetHistoryBills[sheetIdx] : null);
  if (!b) {
    setCancelBillStatus('ไม่พบบิลนี้ในระบบแล้ว', true);
    return;
  }
  const enteredToken = (document.getElementById('cb-token-input')?.value || '').trim();
  if (!enteredToken) {
    setCancelBillStatus('กรุณากรอกรหัส API_TOKEN ก่อนลบทุกครั้ง', true);
    return;
  }
  const webhookUrl = (appState?.settings?.webhookUrl || '').trim();
  const btn = document.getElementById('cb-confirm-btn');
  const oldText = btn ? btn.textContent : 'ยืนยันลบบิล';
  if (btn) { btn.disabled = true; btn.textContent = 'กำลังตรวจสอบและลบ...'; }
  setCancelBillStatus('');

  let sheetResultText = '';
  try {
    const bDate = b.fromSheet ? (b.dateStr || toLocalDateStr(b.paidAt)) : toLocalDateStr(b.paidAt || b.openedAt || new Date().toISOString());
    if (webhookUrl) {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        body: JSON.stringify({
          action: 'delete_bill',
          billId: String(b.id),
          date: bDate,
          token: enteredToken
        })
      });
      const json = await res.json();
      if (!json || !json.ok) {
        setCancelBillStatus((json && json.error) || 'รหัส API_TOKEN ไม่ถูกต้อง หรือลบข้อมูลบนชีทไม่สำเร็จ', true);
        return;
      }
      const dB = Number(json.deletedBillRows) || 0;
      const dS = Number(json.deletedSlipRows) || 0;
      sheetResultText = ` (ลบในชีท: บิล ${dB} แถว, สลิป ${dS} แถว)`;
    } else {
      setCancelBillStatus('ยังไม่ได้เชื่อมต่อ Apps Script Webhook URL จึงไม่สามารถตรวจสอบ API_TOKEN หรือลบแถวในชีทได้', true);
      return;
    }

    if (localIdx >= 0) {
      const target = appState.paidBills[localIdx];
      target.voided = true;
      target.voidedAt = new Date().toISOString();
      revertBillSalesFromStock(target);
      if (bDate === getTodayDateStr() && Array.isArray(target.ticketNumbers) && target.ticketNumbers.length) {
        releaseTodayTickets(target.ticketNumbers, bDate);
      }
    } else if (activeIdx >= 0) {
      const target = appState.activeBills.splice(activeIdx, 1)[0];
      const totals = typeof calcBillTotals === 'function' ? calcBillTotals(target) : {};
      const shouldRevertStock = !!target.reopenedAt
        || (Array.isArray(target.orders) && target.orders.some((o) => (Number(o.stockAppliedQty) || 0) > 0));
      if (shouldRevertStock) {
        revertBillSalesFromStock(target);
      }
      if (bDate === getTodayDateStr() && Array.isArray(target.ticketNumbers) && target.ticketNumbers.length) {
        releaseTodayTickets(target.ticketNumbers, bDate);
      }
      const voidedEntry = {
        ...target,
        rodTotal: totals.rodTotal != null ? totals.rodTotal : (Number(target.rodTotal) || 0),
        orderTotal: totals.orderTotal != null ? totals.orderTotal : (Number(target.orderTotal) || 0),
        orderCost: totals.orderCost != null ? totals.orderCost : (Number(target.orderCost) || 0),
        fishTotal: totals.fishTotal != null ? totals.fishTotal : (Number(target.fishTotal) || 0),
        grandTotal: totals.grandTotal != null ? totals.grandTotal : (Number(target.grandTotal) || 0),
        paidAt: target.paidAt || target.reopenedAt || new Date().toISOString(),
        voided: true,
        voidedAt: new Date().toISOString()
      };
      if (!Array.isArray(appState.paidBills)) appState.paidBills = [];
      appState.paidBills.unshift(voidedEntry);
      selectedBillId = appState.activeBills[0]?.id || null;
    }
    if (sheetIdx >= 0) {
      sheetHistoryBills[sheetIdx].voided = true;
      sheetHistoryBills[sheetIdx].voidedAt = new Date().toISOString();
    }
    saveState();
    cancelTargetBillId = null;
    currentPaidBillDetailId = null;
    closeModal('modal-cancel-bill-token');
    closeModal('modal-paid-bill-detail');
    renderHeaderAndKPIs();
    renderBillsList();
    renderHistory();
    showToast(`ยกเลิกบิล #${b.billNo || '-'} เรียบร้อย${sheetResultText}`);
  } catch (err) {
    setCancelBillStatus('เชื่อมต่อไม่สำเร็จ: ' + (err && err.message ? err.message : String(err)), true);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = oldText; }
  }
}