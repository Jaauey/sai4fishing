// ============================================================
// ชำระเงินบางรายการ (เลือกเป็นรายการ)
// ============================================================
let partialPayBillId = null;
let partialPaySelections = [];

function getUnpaidQty(item) {
  const qty = Number(item?.qty) || 0;
  if (item?.paid === true && item.paidQty === undefined) return 0;
  const paidQty = Number(item?.paidQty) || 0;
  return Math.max(0, qty - paidQty);
}

function openPartialPayModal(billId) {
  const bill = (appState.activeBills || []).find((b) => b.id === billId);
  if (!bill) return;
  partialPayBillId = billId;
  partialPaySelections = [];
  (bill.rods || []).forEach((r, idx) => {
    const unpaid = getUnpaidQty(r);
    if (unpaid > 0) {
      partialPaySelections.push({ kind: 'rod', idx, name: r.name, price: Number(r.price) || 0, maxQty: unpaid, payQty: unpaid, checked: true });
    }
  });
  (bill.orders || []).forEach((o, idx) => {
    const unpaid = getUnpaidQty(o);
    if (unpaid > 0) {
      partialPaySelections.push({ kind: 'order', idx, name: o.name, price: Number(o.price) || 0, maxQty: unpaid, payQty: unpaid, checked: true });
    }
  });
  const sub = document.getElementById('pp-subtitle');
  if (sub) sub.textContent = `บิล #${bill.billNo} • ${bill.customerName}${bill.spot ? ` • ${bill.spot}` : ''}`;
  renderPartialPayList();
  openModal('modal-partial-pay');
}

function renderPartialPayList() {
  const wrap = document.getElementById('pp-items-list');
  if (!wrap) return;
  if (!partialPaySelections.length) {
    wrap.innerHTML = '<p class="text-xs text-slate-400 text-center py-6">ไม่มีรายการค้างชำระในบิลนี้</p>';
    updatePartialPayTotal();
    return;
  }
  wrap.innerHTML = partialPaySelections.map((it, i) => `
    <div class="flex items-center gap-2.5 p-2.5 rounded-xl border ${it.checked ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200 bg-slate-50'}">
      <input type="checkbox" ${it.checked ? 'checked' : ''} onchange="togglePartialPayItem(${i}, this.checked)" class="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0" />
      <div class="flex-1 min-w-0">
        <p class="text-xs font-bold text-slate-900 truncate">${escapeHtml(it.name)} <span class="text-[10px] font-semibold text-slate-500">${it.kind === 'rod' ? '(คันเบ็ด)' : '(สินค้า)'}</span></p>
        <p class="text-[11px] text-slate-500 tabular-nums">${formatCurrency(it.price)} / ชิ้น • ค้าง ${it.maxQty}</p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" onclick="adjustPartialPayQty(${i}, -1)" class="w-7 h-7 rounded-lg bg-white border border-slate-300 text-xs font-bold cursor-pointer">-</button>
        <span class="w-6 text-center text-xs font-extrabold tabular-nums">${it.payQty}</span>
        <button type="button" onclick="adjustPartialPayQty(${i}, 1)" class="w-7 h-7 rounded-lg bg-white border border-slate-300 text-xs font-bold cursor-pointer">+</button>
      </div>
      <span class="w-16 text-right text-xs font-extrabold text-slate-900 tabular-nums shrink-0">${formatCurrency(round2(it.price * it.payQty))}</span>
    </div>
  `).join('');
  updatePartialPayTotal();
}

function togglePartialPayItem(idx, checked) {
  if (!partialPaySelections[idx]) return;
  partialPaySelections[idx].checked = Boolean(checked);
  renderPartialPayList();
}

function adjustPartialPayQty(idx, delta) {
  const it = partialPaySelections[idx];
  if (!it) return;
  it.payQty = Math.min(it.maxQty, Math.max(1, it.payQty + delta));
  it.checked = true;
  renderPartialPayList();
}

function updatePartialPayTotal() {
  const selected = partialPaySelections.filter((it) => it.checked && it.payQty > 0);
  const total = round2(selected.reduce((s, it) => s + it.price * it.payQty, 0));
  const totalEl = document.getElementById('pp-total-amount');
  const cntEl = document.getElementById('pp-selected-count');
  if (totalEl) totalEl.textContent = formatCurrency(total);
  if (cntEl) cntEl.textContent = `เลือก ${selected.length} รายการ`;
}

function confirmPartialPaySelection() {
  const bill = (appState.activeBills || []).find((b) => b.id === partialPayBillId);
  if (!bill) return;
  const selected = partialPaySelections.filter((it) => it.checked && it.payQty > 0);
  if (!selected.length) {
    showToast('กรุณาเลือกอย่างน้อย 1 รายการที่ต้องการชำระ', 'error');
    return;
  }
  const totalAmt = round2(selected.reduce((s, it) => s + it.price * it.payQty, 0));
  closeModal('modal-partial-pay');
  openMidPaymentModal({
    type: 'partial',
    title: `ชำระบางรายการ (บิล #${bill.billNo})`,
    subtitle: `${bill.customerName}${bill.spot ? ` • ${bill.spot}` : ''}`,
    items: selected.map((it) => ({ name: it.name, qty: it.payQty, price: it.price, total: round2(it.price * it.payQty) })),
    amount: totalAmt,
    confirmLabel: 'ยืนยันรับชำระรายการที่เลือก',
    onConfirm: (payment) => {
      if (payment.isUnpaid) {
        showToast('รายการเหล่านี้ยังคงสถานะยังไม่ชำระไว้ตามเดิม');
        return;
      }
      selected.forEach((it) => {
        const list = it.kind === 'rod' ? (bill.rods || []) : (bill.orders || []);
        const target = list[it.idx];
        if (!target) return;
        target.paidQty = (Number(target.paidQty) || 0) + it.payQty;
        if (target.paidQty >= (Number(target.qty) || 0)) target.paid = true;
      });
      bill.paymentLogs = bill.paymentLogs || [];
      const summaryNames = selected.map((it) => `${it.name} x${it.payQty}`).join(', ');
      bill.paymentLogs.push({
        id: 'pay-' + Date.now(),
        type: 'partial',
        label: `ชำระบางรายการ (${summaryNames})`,
        ...payment
      });
      saveState();
      renderHeaderAndKPIs();
      renderBillsList();
      showToast(`รับชำระ ${formatCurrency(totalAmt)} สำหรับรายการที่เลือกแล้ว`);
    }
  });
}

// ============================================================
// สต๊อกสินค้า (อ้างอิงตาราง บ่อตกปลา สาย4 ฟิชชิ่ง) + ซิงก์อัตโนมัติ
// ============================================================
function getProductRemainingStock(p) {
  const opening = Math.max(0, Number(p?.openingStock) || 0);
  const purchased = Math.max(0, Number(p?.purchasedStock) || 0);
  const sold = Math.max(0, Number(p?.soldQty) || 0);
  const gift = Math.max(0, Number(p?.giftQty) || 0);
  return Math.max(0, opening + purchased - sold - gift);
}

function ensureStockDailyRollover() {
  if (!appState || !Array.isArray(appState.products)) return false;
  const today = getTodayDateStr();
  const lastDate = appState.stockRolloverDate || '';
  if (!lastDate) {
    appState.stockRolloverDate = today;
    saveState(true);
    return false;
  }
  if (lastDate >= today) return false;
  appState.products.forEach((p) => {
    const opening = Number(p.openingStock) || 0;
    const purchased = Number(p.purchasedStock) || 0;
    const sold = Number(p.soldQty) || 0;
    const gift = Number(p.giftQty) || 0;
    const remain = Math.max(0, opening + purchased - sold - gift);
    p.openingStock = remain;
    p.purchasedStock = 0;
    p.soldQty = 0;
    p.giftQty = 0;
  });
  appState.stockRolloverDate = today;
  saveState();
  return true;
}

function clearStockSheetHistoryView() {
  stockSheetHistoryActive = false;
  stockSheetHistoryDate = '';
  stockSheetHistoryItems = [];
  const dateEl = document.getElementById('stock-date-filter');
  if (dateEl) dateEl.value = '';
  renderStockTable();
}

async function loadStockHistoryFromSheet() {
  const url = (appState.settings.webhookUrl || '').trim();
  if (!url) {
    showToast('กรุณาตั้งค่า Google Apps Script URL ก่อน', 'error');
    return;
  }
  const dateQ = document.getElementById('stock-date-filter')?.value || '';
  const btn = document.getElementById('stock-load-sheet-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'กำลังดึงข้อมูล...';
  }
  try {
    const res = await apiPost(url, { action: 'load_stock', date: dateQ });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok || !Array.isArray(json.items)) {
      throw new Error(json.error || 'Apps Script เวอร์ชั่นเก่า กรุณา Deploy Code.gs ใหม่');
    }
    stockSheetHistoryItems = json.items;
    stockSheetHistoryDate = dateQ;
    stockSheetHistoryActive = true;
    renderStockTable();
    showToast(stockSheetHistoryItems.length > 0
      ? `ดึงข้อมูลสต๊อกย้อนหลังจาก Sheet สำเร็จ (${stockSheetHistoryItems.length} รายการ)`
      : (dateQ ? `ไม่พบข้อมูลสต๊อกวันที่ ${dateQ} ใน Google Sheet` : 'ไม่พบข้อมูลสต๊อกใน Google Sheet'));
  } catch (e) {
    showToast('ดึงข้อมูลสต๊อกย้อนหลังจาก Google Sheet ไม่สำเร็จ: ' + e.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '☁️ ดึงย้อนหลังจาก Sheet';
    }
  }
}

function renderStockTable() {
  if (!stockSheetHistoryActive) ensureStockDailyRollover();
  const tbody = document.getElementById('stock-table-body');
  const tfoot = document.getElementById('stock-table-foot');
  if (!tbody || !tfoot) return;

  const dateQ = document.getElementById('stock-date-filter')?.value || '';
  const banner = document.getElementById('stock-sheet-banner');
  const bannerText = document.getElementById('stock-sheet-banner-text');
  if (banner) {
    banner.classList.toggle('hidden', !stockSheetHistoryActive);
    if (stockSheetHistoryActive && bannerText) {
      const scopeLabel = stockSheetHistoryDate ? `วันที่ ${stockSheetHistoryDate}` : 'ทั้งหมดล่าสุด';
      bannerText.textContent = `☁️ กำลังแสดงข้อมูลสต๊อกย้อนหลังจาก Google Sheet (${scopeLabel} • ${stockSheetHistoryItems.length} รายการ)`;
    }
  }

  const catSel = document.getElementById('stock-category-filter');
  const baseCats = Array.isArray(appState.categories) ? appState.categories.slice() : [];
  if (stockSheetHistoryActive) {
    stockSheetHistoryItems.forEach((it) => {
      const c = String(it.category || '').trim();
      if (c && !baseCats.includes(c)) baseCats.push(c);
    });
  }
  if (catSel) {
    const prevCat = catSel.value || 'all';
    catSel.innerHTML = ['<option value="all">ทุกหมวดหมู่</option>']
      .concat(baseCats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)).join('');
    catSel.value = (prevCat === 'all' || baseCats.includes(prevCat)) ? prevCat : 'all';
  }
  const activeCat = catSel ? catSel.value : 'all';
  const searchQ = (document.getElementById('stock-search-input')?.value || '').trim().toLowerCase();

  let sumOpening = 0, sumPurchased = 0, sumSold = 0, sumGift = 0, sumRemain = 0;
  let sumSalesVal = 0, sumCostVal = 0, sumProfitVal = 0;

  if (stockSheetHistoryActive) {
    const rows = stockSheetHistoryItems.filter((it) => {
      if (dateQ && it.date && it.date !== dateQ) return false;
      if (activeCat !== 'all' && String(it.category || '') !== activeCat) return false;
      if (searchQ && !String(it.name || '').toLowerCase().includes(searchQ)) return false;
      return true;
    });
    tbody.innerHTML = rows.length === 0
      ? `<tr><td colspan="13" class="px-4 py-8 text-center text-xs text-slate-400">ไม่พบข้อมูลสต๊อกใน Google Sheet ตามเงื่อนไขที่เลือก</td></tr>`
      : rows.map((it, idx) => {
        const opening = Number(it.openingStock) || 0;
        const purchased = Number(it.purchasedStock) || 0;
        const sold = Number(it.soldQty) || 0;
        const gift = Number(it.giftQty) || 0;
        const remain = Math.max(0, Number(it.remainingStock) || 0);
        const cost = Number(it.cost) || 0;
        const price = Number(it.price) || 0;
        const unitProfit = cost > 0 ? round2(price - cost) : null;
        const salesVal = it.salesVal !== undefined && it.salesVal !== '' ? round2(Number(it.salesVal) || 0) : round2(sold * price);
        const costVal = cost > 0 ? round2((sold + gift) * cost) : (it.costVal !== undefined && it.costVal !== '' ? round2(Number(it.costVal) || 0) : 0);
        const profitVal = cost > 0 ? round2(salesVal - costVal) : null;

        sumOpening += opening;
        sumPurchased += purchased;
        sumSold += sold;
        sumGift += gift;
        sumRemain += remain;
        sumSalesVal += salesVal;
        sumCostVal += costVal;
        if (profitVal !== null) sumProfitVal += profitVal;

        return `
          <tr class="${idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}">
            <td class="px-2.5 py-1.5 font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">${escapeHtml(it.name)}${it.date && !dateQ ? ` <span class="ml-1 text-[10px] font-medium text-sky-700">(${escapeHtml(it.date)})</span>` : ''}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-center text-slate-600 font-medium whitespace-nowrap">${escapeHtml(it.unit || '-')}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-center font-bold text-slate-700 bg-slate-50/80 tabular-nums">${opening}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-center tabular-nums">${purchased || ''}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-center font-bold text-sky-700 tabular-nums">${sold || ''}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-center font-bold text-fuchsia-700 bg-fuchsia-50/40 tabular-nums">${gift || ''}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-center font-extrabold ${remain <= 0 ? 'text-rose-600' : 'text-slate-900'} tabular-nums whitespace-nowrap">${remain <= 0 ? 'สินค้าหมด' : remain}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-right tabular-nums">${cost > 0 ? formatCurrency(cost) : ''}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-right tabular-nums">${price > 0 ? formatCurrency(price) : ''}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-right tabular-nums ${unitProfit !== null ? 'text-emerald-700 font-semibold' : 'text-slate-400'}">${unitProfit !== null ? formatCurrency(unitProfit) : ''}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-right tabular-nums font-semibold">${sold > 0 ? formatCurrency(salesVal) : ''}</td>
            <td class="px-2 py-1.5 border-r border-slate-200 text-right tabular-nums">${((sold + gift) > 0 && cost > 0) ? formatCurrency(costVal) : ''}</td>
            <td class="px-2 py-1.5 text-right tabular-nums font-bold ${(profitVal !== null && profitVal < 0) ? 'text-rose-700' : 'text-emerald-700'}">${((sold + gift) > 0 && profitVal !== null) ? formatCurrency(profitVal) : ''}</td>
          </tr>
        `;
      }).join('');
  } else {
    const products = (appState.products || []).filter((p) => {
      if (activeCat !== 'all' && p.category !== activeCat) return false;
      if (searchQ && !String(p.name || '').toLowerCase().includes(searchQ)) return false;
      return true;
    });
    tbody.innerHTML = products.map((p, idx) => {
      const opening = Number(p.openingStock) || 0;
      const purchased = Number(p.purchasedStock) || 0;
      const sold = Number(p.soldQty) || 0;
      const gift = Number(p.giftQty) || 0;
      const remain = getProductRemainingStock(p);
      const cost = Number(p.cost) || 0;
      const price = Number(p.price) || 0;
      const unitProfit = cost > 0 ? round2(price - cost) : null;
      const salesVal = round2(sold * price);
      const costVal = cost > 0 ? round2((sold + gift) * cost) : 0;
      const profitVal = cost > 0 ? round2(salesVal - costVal) : null;

      sumOpening += opening;
      sumPurchased += purchased;
      sumSold += sold;
      sumGift += gift;
      sumRemain += remain;
      sumSalesVal += salesVal;
      sumCostVal += costVal;
      if (profitVal !== null) sumProfitVal += profitVal;

      return `
        <tr class="${idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'} hover:bg-emerald-50/40">
          <td class="px-2.5 py-1.5 font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">${escapeHtml(p.name)}</td>
          <td class="px-2 py-1.5 border-r border-slate-200 text-center text-slate-600 font-medium whitespace-nowrap">${escapeHtml(p.unit || '-')}</td>
          <td class="px-2 py-1.5 border-r border-slate-200 text-center font-bold text-slate-700 bg-slate-50/80 tabular-nums">${opening || 0}</td>
          <td class="px-1.5 py-1 border-r border-slate-200 text-center">
            <input type="number" step="1" value="${purchased || ''}" onchange="updateStockField('${p.id}', 'purchasedStock', this.value)" class="w-14 px-1.5 py-1 rounded border border-slate-200 text-center text-xs tabular-nums" placeholder="0" />
          </td>
          <td class="px-2 py-1.5 border-r border-slate-200 text-center font-bold text-sky-700 tabular-nums">${sold || ''}</td>
          <td class="px-1.5 py-1 border-r border-slate-200 text-center bg-fuchsia-50/40">
            <input type="number" step="1" min="0" value="${gift || ''}" onchange="updateStockField('${p.id}', 'giftQty', this.value)" class="w-14 px-1.5 py-1 rounded border border-fuchsia-200 text-center text-xs font-bold text-fuchsia-700 tabular-nums" placeholder="0" />
          </td>
          <td class="px-2 py-1.5 border-r border-slate-200 text-center font-extrabold ${remain <= 0 ? 'text-rose-600' : 'text-slate-900'} tabular-nums whitespace-nowrap">${remain <= 0 ? 'สินค้าหมด' : remain}</td>
          <td class="px-1.5 py-1 border-r border-slate-200 text-right">
            <input type="number" step="0.01" min="0" value="${cost > 0 ? cost : ''}" onchange="updateStockField('${p.id}', 'cost', this.value)" class="w-20 px-1.5 py-1 rounded border border-slate-200 text-right text-xs tabular-nums" placeholder="0.00" />
          </td>
          <td class="px-1.5 py-1 border-r border-slate-200 text-right">
            <input type="number" step="0.01" min="0" value="${price > 0 ? price : ''}" onchange="updateStockField('${p.id}', 'price', this.value)" class="w-20 px-1.5 py-1 rounded border border-slate-200 text-right text-xs tabular-nums" placeholder="0.00" />
          </td>
          <td class="px-2 py-1.5 border-r border-slate-200 text-right tabular-nums ${unitProfit !== null ? 'text-emerald-700 font-semibold' : 'text-slate-400'}">${unitProfit !== null ? formatCurrency(unitProfit) : ''}</td>
          <td class="px-2 py-1.5 border-r border-slate-200 text-right tabular-nums font-semibold">${sold > 0 ? formatCurrency(salesVal) : ''}</td>
          <td class="px-2 py-1.5 border-r border-slate-200 text-right tabular-nums">${((sold + gift) > 0 && cost > 0) ? formatCurrency(costVal) : ''}</td>
          <td class="px-2 py-1.5 text-right tabular-nums font-bold ${(profitVal !== null && profitVal < 0) ? 'text-rose-700' : 'text-emerald-700'}">${((sold + gift) > 0 && profitVal !== null) ? formatCurrency(profitVal) : ''}</td>
        </tr>
      `;
    }).join('');
  }

  tfoot.innerHTML = `
    <tr>
      <td class="px-2.5 py-2 border-r border-slate-200">รวมทั้งหมด</td>
      <td class="px-2 py-2 border-r border-slate-200 text-center">-</td>
      <td class="px-2 py-2 border-r border-slate-200 text-center tabular-nums">${sumOpening}</td>
      <td class="px-2 py-2 border-r border-slate-200 text-center tabular-nums">${sumPurchased}</td>
      <td class="px-2 py-2 border-r border-slate-200 text-center tabular-nums">${sumSold}</td>
      <td class="px-2 py-2 border-r border-slate-200 text-center tabular-nums text-fuchsia-700">${sumGift}</td>
      <td class="px-2 py-2 border-r border-slate-200 text-center tabular-nums">${sumRemain}</td>
      <td colspan="3" class="px-2 py-2 border-r border-slate-200"></td>
      <td class="px-2 py-2 border-r border-slate-200 text-right tabular-nums">${formatCurrency(round2(sumSalesVal))}</td>
      <td class="px-2 py-2 border-r border-slate-200 text-right tabular-nums">${formatCurrency(round2(sumCostVal))}</td>
      <td class="px-2 py-2 text-right tabular-nums ${sumProfitVal < 0 ? 'text-rose-700' : 'text-emerald-700'}">${formatCurrency(round2(sumProfitVal))}</td>
    </tr>
  `;
}

function updateStockField(productId, field, rawVal) {
  if (field === 'unit' || field === 'openingStock') return; // แก้ไขหน่วยได้ที่หน้ารายการสินค้า / ยอดยกมาคำนวณอัตโนมัติ
  const p = (appState.products || []).find((x) => x.id === productId);
  if (!p) return;
  p[field] = Math.max(0, Number(rawVal) || 0);
  saveState();
  renderStockTable();
  if (typeof renderCatalog === 'function') renderCatalog();
}

function renderRestockProductOptions() {
  const sel = document.getElementById('rs-product-select');
  if (!sel) return;
  const cat = document.getElementById('rs-category-select')?.value || 'all';
  const list = (appState.products || []).filter((p) => cat === 'all' || p.category === cat);
  if (!list.length) {
    sel.innerHTML = '<option value="">-- ไม่มีสินค้าในหมวดนี้ --</option>';
    const costEl = document.getElementById('rs-unit-cost');
    if (costEl) costEl.value = '';
    return;
  }
  sel.innerHTML = list.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}${p.unit ? ` (${escapeHtml(p.unit)})` : ''}</option>`).join('');
  onRestockProductChange();
}

let restockModalMode = 'add';

function setRestockMode(mode) {
  restockModalMode = mode === 'edit' ? 'edit' : 'add';
  const isEdit = restockModalMode === 'edit';
  const addBtn = document.getElementById('rs-mode-add');
  const editBtn = document.getElementById('rs-mode-edit');
  if (addBtn) addBtn.className = isEdit
    ? 'min-h-[40px] rounded-lg text-slate-600 text-xs sm:text-sm font-bold cursor-pointer transition'
    : 'min-h-[40px] rounded-lg bg-white text-brand-700 shadow-sm text-xs sm:text-sm font-extrabold cursor-pointer transition';
  if (editBtn) editBtn.className = isEdit
    ? 'min-h-[40px] rounded-lg bg-white text-amber-700 shadow-sm text-xs sm:text-sm font-extrabold cursor-pointer transition'
    : 'min-h-[40px] rounded-lg text-slate-600 text-xs sm:text-sm font-bold cursor-pointer transition';
  document.getElementById('rs-add-section')?.classList.toggle('hidden', isEdit);
  document.getElementById('rs-edit-section')?.classList.toggle('hidden', !isEdit);
  const titleEl = document.getElementById('rs-modal-title');
  const subEl = document.getElementById('rs-modal-subtitle');
  const submitBtn = document.getElementById('rs-submit-btn');
  if (titleEl) titleEl.textContent = isEdit ? '✏️ แก้ไขยอดสต๊อกสินค้า' : '+ เติมสต๊อกสินค้า';
  if (subEl) subEl.textContent = isEdit ? 'แก้ไขยอดยกมา / สั่งซื้อ / ขาย / ราคาทุน พร้อมยืนยันก่อนบันทึก' : 'บวกจำนวนเข้า "ยอดสั่งซื้อ" และซิงก์เข้า Google Drive';
  if (submitBtn) {
    submitBtn.textContent = isEdit ? 'บันทึกการแก้ไขสต๊อก' : 'ยืนยันเติมสต๊อก';
    submitBtn.className = isEdit
      ? 'flex-1 min-h-[46px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold cursor-pointer'
      : 'flex-1 min-h-[46px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold cursor-pointer';
  }
  onRestockProductChange();
}

function handleRestockModalSubmit() {
  if (restockModalMode === 'edit') {
    confirmEditStockItem();
  } else {
    confirmRestockItem();
  }
}

function updateRestockEditPreview() {
  const op = Math.max(0, Number(document.getElementById('rs-edit-opening')?.value) || 0);
  const pu = Math.max(0, Number(document.getElementById('rs-edit-purchased')?.value) || 0);
  const so = Math.max(0, Number(document.getElementById('rs-edit-sold')?.value) || 0);
  const gi = Math.max(0, Number(document.getElementById('rs-edit-gift')?.value) || 0);
  const rem = Math.max(0, op + pu - so - gi);
  const valEl = document.getElementById('rs-edit-remain-val');
  const boxEl = document.getElementById('rs-edit-remain-preview');
  if (valEl) valEl.textContent = rem <= 0 ? 'สินค้าหมด (0)' : String(rem);
  if (boxEl) {
    boxEl.className = rem <= 0
      ? 'text-xs font-extrabold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between'
      : 'text-xs font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between';
  }
}

function openRestockModal() {
  const products = appState.products || [];
  if (!products.length) {
    showToast('ยังไม่มีสินค้า กรุณาเพิ่มสินค้าในหน้า สินค้า & ราคาคันเบ็ด ก่อน', 'error');
    return;
  }
  const catSel = document.getElementById('rs-category-select');
  if (catSel) {
    const cats = appState.categories || [];
    catSel.innerHTML = ['<option value="all">ทุกหมวดหมู่</option>']
      .concat(cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)).join('');
    catSel.value = 'all';
  }
  document.getElementById('rs-qty').value = '1';
  const recExpEl = document.getElementById('rs-record-expense');
  if (recExpEl) recExpEl.checked = false;
  setRestockMode('add');
  renderRestockProductOptions();
  openModal('modal-restock-item');
}

function onRestockProductChange() {
  const pid = document.getElementById('rs-product-select')?.value;
  const p = (appState.products || []).find((x) => x.id === pid);
  const costEl = document.getElementById('rs-unit-cost');
  if (costEl) costEl.value = p && Number(p.cost) > 0 ? String(p.cost) : '';
  const op = Number(p?.openingStock) || 0;
  const pu = Number(p?.purchasedStock) || 0;
  const so = Number(p?.soldQty) || 0;
  const gi = Number(p?.giftQty) || 0;
  const rem = Math.max(0, op + pu - so - gi);
  const infoEl = document.getElementById('rs-edit-current-info');
  if (infoEl) {
    infoEl.textContent = p
      ? `ยอดปัจจุบัน: ยกมา ${op} • สั่งซื้อ ${pu} • ขาย ${so} • แจก ${gi} • คงเหลือ ${rem <= 0 ? 'สินค้าหมด (0)' : rem}`
      : 'ยังไม่ได้เลือกสินค้า';
  }
  const editOp = document.getElementById('rs-edit-opening');
  const editPu = document.getElementById('rs-edit-purchased');
  const editSo = document.getElementById('rs-edit-sold');
  const editGi = document.getElementById('rs-edit-gift');
  const editCo = document.getElementById('rs-edit-cost');
  if (editOp) editOp.value = String(op);
  if (editPu) editPu.value = String(pu);
  if (editSo) editSo.value = String(so);
  if (editGi) editGi.value = String(gi);
  if (editCo) editCo.value = p && Number(p.cost) > 0 ? String(p.cost) : '0';
  updateRestockEditPreview();
}

function confirmEditStockItem() {
  const pid = document.getElementById('rs-product-select')?.value;
  const p = (appState.products || []).find((x) => x.id === pid);
  if (!p) {
    showToast('กรุณาเลือกสินค้าที่ต้องการแก้ไข', 'error');
    return;
  }
  const oldOp = Number(p.openingStock) || 0;
  const oldPu = Number(p.purchasedStock) || 0;
  const oldSo = Number(p.soldQty) || 0;
  const oldGi = Number(p.giftQty) || 0;
  const oldCo = Number(p.cost) || 0;
  const oldRem = Math.max(0, oldOp + oldPu - oldSo - oldGi);

  const newOp = Math.max(0, Number(document.getElementById('rs-edit-opening')?.value) || 0);
  const newPu = Math.max(0, Number(document.getElementById('rs-edit-purchased')?.value) || 0);
  const newSo = Math.max(0, Number(document.getElementById('rs-edit-sold')?.value) || 0);
  const newGi = Math.max(0, Number(document.getElementById('rs-edit-gift')?.value) || 0);
  const newCo = Math.max(0, round2(Number(document.getElementById('rs-edit-cost')?.value) || 0));
  const newRem = Math.max(0, newOp + newPu - newSo - newGi);

  const summary = [
    `สินค้า: ${p.name}`,
    `ยอดยกมา: ${oldOp} → ${newOp}`,
    `ยอดสั่งซื้อ: ${oldPu} → ${newPu}`,
    `ยอดขาย: ${oldSo} → ${newSo}`,
    `แจกรางวัล: ${oldGi} → ${newGi}`,
    `คงเหลือ: ${oldRem} → ${newRem}`,
    `ราคาทุน/หน่วย: ${formatCurrency(oldCo)} → ${formatCurrency(newCo)}`
  ].join('\n');

  openConfirmDialog(
    'ยืนยันแก้ไขยอดสต๊อกสินค้า',
    summary,
    () => {
      p.openingStock = newOp;
      p.purchasedStock = newPu;
      p.soldQty = newSo;
      p.giftQty = newGi;
      p.cost = newCo;
      saveState();
      closeModal('modal-restock-item');
      renderHeaderAndKPIs();
      renderStockTable();
      if (typeof renderCatalog === 'function') renderCatalog();
      showToast(`แก้ไขยอดสต๊อก ${p.name} เรียบร้อย (คงเหลือ ${newRem})`);
    },
    'ยืนยันการแก้ไข',
    false
  );
}

function confirmRestockItem() {
  const pid = document.getElementById('rs-product-select')?.value;
  const p = (appState.products || []).find((x) => x.id === pid);
  if (!p) return;
  const qty = Math.max(1, Number(document.getElementById('rs-qty')?.value) || 0);
  const unitCost = Math.max(0, Number(document.getElementById('rs-unit-cost')?.value) || 0);
  const recordExp = Boolean(document.getElementById('rs-record-expense')?.checked);

  p.purchasedStock = (Number(p.purchasedStock) || 0) + qty;
  if (unitCost > 0) p.cost = unitCost;

  if (recordExp && unitCost > 0) {
    const exp = {
      id: 'exp-' + Date.now(),
      date: getTodayDateStr(),
      category: 'เติมสต๊อกเหยื่อ/อาหาร',
      title: `เติมสต๊อก ${p.name} x${qty}${p.unit ? ' ' + p.unit : ''}`,
      amount: round2(qty * unitCost),
      paymentMethod: 'cash',
      note: 'บันทึกอัตโนมัติจากการเติมสต๊อก',
      synced: false
    };
    appState.expenses = appState.expenses || [];
    appState.expenses.unshift(exp);
    if (appState.settings.webhookUrl && typeof syncExpenseToSheet === 'function') {
      syncExpenseToSheet(exp.id);
    }
  }

  saveState();
  closeModal('modal-restock-item');
  renderHeaderAndKPIs();
  renderExpenses();
  renderStockTable();
  showToast(`เติมสต๊อก ${p.name} +${qty} เรียบร้อย`);
}

function applyBillSalesToStock(bill) {
  if (!bill || !Array.isArray(bill.orders) || !bill.orders.length) return;
  let changed = false;
  bill.orders.forEach((o) => {
    const qty = Number(o.qty) || 0;
    const alreadyApplied = Math.max(0, Number(o.stockAppliedQty) || 0);
    const delta = qty - alreadyApplied;
    if (delta <= 0) return;
    const p = (appState.products || []).find((x) => (o.productId && x.id === o.productId) || String(x.name || '').trim() === String(o.name || '').trim());
    if (p) {
      p.soldQty = (Number(p.soldQty) || 0) + delta;
      o.stockAppliedQty = qty;
      changed = true;
    }
  });
  if (changed) {
    saveState();
    renderStockTable();
  }
}

function migrateUnpaidPaidBillsBackToActive() {
  if (!appState || !Array.isArray(appState.paidBills)) return 0;
  const stuck = [];
  const keep = [];
  appState.paidBills.forEach((b) => {
    if (b && (b.paymentMethod === 'unpaid' || b.isUnpaid === true)) {
      stuck.push({
        ...b,
        type: b.isWalkin ? 'unassigned' : (b.type || 'unassigned'),
        isUnassigned: b.isWalkin ? true : Boolean(b.isUnassigned),
        isUnpaid: false,
        openedAt: b.openedAt || b.paidAt || new Date().toISOString(),
        rods: (b.rods || []).map((r) => ({ ...r, paidQty: Number(r.paidQty) || 0, paid: Boolean(r.paid) })),
        orders: (b.orders || []).map((o) => ({ ...o, paidQty: Number(o.paidQty) || 0, paid: Boolean(o.paid) })),
        paymentLogs: (b.paymentLogs || []).filter((l) => l && !l.isUnpaid && l.paymentMethod !== 'unpaid')
      });
    } else {
      keep.push(b);
    }
  });
  if (stuck.length > 0) {
    appState.paidBills = keep;
    appState.activeBills = [...stuck, ...(appState.activeBills || [])];
    if (!selectedBillId && appState.activeBills[0]) selectedBillId = appState.activeBills[0].id;
    saveState();
  }
  return stuck.length;
}

function initApp() {
  appState = loadState();
  migrateUnpaidPaidBillsBackToActive();
  autoClearOldSyncedExpenses();
  const queryWebhook = getWebhookUrlFromQuery();
  if (queryWebhook && queryWebhook !== appState.settings.webhookUrl) {
    appState.settings.webhookUrl = queryWebhook;
    saveState(true); // เก็บ URL ลงเครื่องนี้ก่อนโดยยังไม่เขียนทับไฟล์บน Drive
  }
  renderHeaderAndKPIs();
  setBillFilter('all');
  switchTab('bills');
  updateLiveClock();
  setInterval(updateLiveClock, 30000);
  if (appState.settings.webhookUrl) {
    checkApiTokenOnStartup().then((ok) => {
      if (ok) {
        loadStateFromDrive(false);
        loadTodayKpiFromSheet(false);
      }
    });
  } else {
    updateDriveSyncStatus('Drive: ยังไม่ได้เชื่อม', 'muted');
    updateKpiSyncLabel('KPI: ข้อมูลในเครื่อง (ยังไม่ได้เชื่อม Sheet)', 'muted');
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && appState?.settings?.webhookUrl && !isDriveSyncing) {
      loadStateFromDrive(false);
    }
  });
}

window.addEventListener('DOMContentLoaded', initApp);