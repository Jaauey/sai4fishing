// เปิดบิลใหม่
// ===== ระบบเลขตั๋ว (00–99) และรูปมอบรางวัลกิจกรรม =====
let newBillTickets = [];
let weighFishTickets = [];
let walkinOrderTickets = [];
let activityHandoverImageDataUrl = '';
let ticketPickerState = { mode: 'new_bill', selected: [], maxCount: 1 };

function padTicket2(raw) {
  const s = String(raw ?? '').trim().replace(/\D/g, '');
  if (!s) return '';
  const n = Number(s);
  if (!Number.isInteger(n) || n < 0 || n > 99) return '';
  return String(n).padStart(2, '0');
}

function normalizeTicketArray(arr) {
  const seen = new Set();
  const out = [];
  (Array.isArray(arr) ? arr : []).forEach((x) => {
    const t = padTicket2(x);
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
  });
  return out.sort();
}

function formatTicketList(arr) {
  return normalizeTicketArray(arr).join(', ');
}

function ensureTicketRegistry() {
  if (!appState.ticketRegistry || typeof appState.ticketRegistry !== 'object' || Array.isArray(appState.ticketRegistry)) {
    appState.ticketRegistry = {};
  }
  return appState.ticketRegistry;
}

function isBillOnDate(bill, dateStr) {
  if (!bill) return false;
  const openD = bill.openedAt ? toLocalDateStr(bill.openedAt) : '';
  const paidD = bill.paidAt ? toLocalDateStr(bill.paidAt) : '';
  return openD === dateStr || paidD === dateStr;
}

function findTodayTicketOwnerMap(dateStr = getTodayDateStr()) {
  const map = new Map();
  // Priority: active bills first, then today's paid bills (never pulls from other days)
  (appState.paidBills || []).forEach((b) => {
    if (!isBillOnDate(b, dateStr)) return;
    normalizeTicketArray(b.ticketNumbers).forEach((t) => {
      if (!map.has(t)) map.set(t, { bill: b, status: 'paid' });
    });
  });
  (appState.activeBills || []).forEach((b) => {
    if (!isBillOnDate(b, dateStr)) return;
    normalizeTicketArray(b.ticketNumbers).forEach((t) => {
      map.set(t, { bill: b, status: 'active' });
    });
  });
  return map;
}

function findTodayUsedTicketSet(dateStr = getTodayDateStr()) {
  const reg = ensureTicketRegistry();
  const used = new Set(normalizeTicketArray(reg[dateStr] || []));
  findTodayTicketOwnerMap(dateStr).forEach((_, t) => used.add(t));
  return used;
}

function registerTodayTickets(tickets, dateStr = getTodayDateStr()) {
  const clean = normalizeTicketArray(tickets);
  if (clean.length === 0) return;
  const reg = ensureTicketRegistry();
  reg[dateStr] = normalizeTicketArray([...(reg[dateStr] || []), ...clean]);
}

function getNewBillTotalRodCount() {
  return (appState.rodTypes || []).reduce((s, rt) => s + (Number(newBillRodDraft[rt.id]) || 0), 0);
}

function renderNewBillTicketSummary() {
  const maxRods = getNewBillTotalRodCount();
  if (newBillTickets.length > maxRods) {
    newBillTickets = newBillTickets.slice(0, maxRods);
  }
  const labelEl = document.getElementById('nb-ticket-count-label');
  const dispEl = document.getElementById('nb-ticket-display');
  if (labelEl) labelEl.textContent = `${newBillTickets.length} / ${maxRods}`;
  if (dispEl) {
    dispEl.textContent = newBillTickets.length > 0 ? newBillTickets.map((t) => `#${t}`).join(', ') : 'ยังไม่ระบุ';
  }
}

function renderWeighFishTicketSummary() {
  const dispEl = document.getElementById('wf-ticket-display');
  const bannerEl = document.getElementById('wf-ticket-match-banner');
  if (dispEl) {
    dispEl.textContent = weighFishTickets.length > 0 ? weighFishTickets.map((t) => `#${t}`).join(', ') : 'ยังไม่ระบุ';
  }
  if (!bannerEl) return;
  if (weighFishTickets.length === 0) {
    bannerEl.classList.add('hidden');
    bannerEl.innerHTML = '';
    return;
  }
  const owners = findTodayTicketOwnerMap(getTodayDateStr());
  let matched = null;
  for (const t of weighFishTickets) {
    if (owners.has(t)) { matched = { ticket: t, ...owners.get(t) }; break; }
  }
  if (matched) {
    const isPaid = matched.status === 'paid';
    bannerEl.className = isPaid
      ? 'rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800'
      : 'rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800';
    bannerEl.innerHTML = isPaid
      ? `พบบิลปิดแล้ววันนี้ #${escapeHtml(matched.bill.billNo)} (${escapeHtml(matched.bill.customerName)}) จากตั๋ว #${matched.ticket} — จะเปิดบิลขึ้นมาใหม่และบวกยอดชั่งปลาออก`
      : `พบบิลที่เปิดอยู่วันนี้ #${escapeHtml(matched.bill.billNo)} (${escapeHtml(matched.bill.customerName)}) จากตั๋ว #${matched.ticket} — จะเพิ่มยอดชั่งปลาเข้าในบิลนี้`;
    bannerEl.classList.remove('hidden');
  } else {
    bannerEl.className = 'rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600';
    bannerEl.innerHTML = 'ไม่พบบิลวันนี้ที่ตรงกับเลขตั๋วนี้ — จะบันทึกเป็นรายการชั่งปลาออกปกติ';
    bannerEl.classList.remove('hidden');
  }
}

function renderWalkinOrderTicketSummary() {
  const dispEl = document.getElementById('op-ticket-display');
  const bannerEl = document.getElementById('op-ticket-match-banner');
  const reopenBtn = document.getElementById('op-reopen-unpaid-btn');
  if (dispEl) {
    dispEl.textContent = walkinOrderTickets.length > 0 ? walkinOrderTickets.map((t) => `#${t}`).join(', ') : 'ยังไม่ระบุ';
  }
  if (walkinOrderTickets.length === 0) {
    if (bannerEl) { bannerEl.classList.add('hidden'); bannerEl.innerHTML = ''; }
    if (reopenBtn) reopenBtn.classList.add('hidden');
    return;
  }
  const owners = findTodayTicketOwnerMap(getTodayDateStr());
  let matched = null;
  for (const t of walkinOrderTickets) {
    if (owners.has(t)) { matched = { ticket: t, ...owners.get(t) }; break; }
  }
  if (matched) {
    const isPaid = matched.status === 'paid';
    bannerEl.className = isPaid
      ? 'rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800'
      : 'rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800';
    if (reopenBtn) reopenBtn.classList.toggle('hidden', orderPickerMode !== 'walkin');
    if (bannerEl) {
      bannerEl.innerHTML = isPaid
        ? `พบบิลปิดแล้ววันนี้ #${escapeHtml(matched.bill.billNo)} (${escapeHtml(matched.bill.customerName)}) จากตั๋ว #${matched.ticket} — กดไปหน้าชำระเงินเพื่อเปิดบิลและชำระทันที หรือกดเปิดบิลเดิมไว้ก่อน`
        : `พบบิลที่เปิดอยู่วันนี้ #${escapeHtml(matched.bill.billNo)} (${escapeHtml(matched.bill.customerName)}) จากตั๋ว #${matched.ticket} — กดไปหน้าชำระเงินเพื่อชำระทันที หรือกดเปิดบิลเดิมไว้ก่อน`;
      bannerEl.classList.remove('hidden');
    }
  } else {
    if (reopenBtn) reopenBtn.classList.add('hidden');
    if (bannerEl) {
      bannerEl.className = 'rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600';
      bannerEl.innerHTML = 'ไม่พบบิลวันนี้ที่ตรงกับเลขตั๋วนี้ — จะบันทึกเป็นสินค้าไม่ระบุบิลปกติ';
      bannerEl.classList.remove('hidden');
    }
  }
}

function openTicketPicker(mode, targetBillId = null) {
  const titleEl = document.getElementById('tp-title');
  const subEl = document.getElementById('tp-subtitle');
  const legendEl = document.getElementById('tp-legend-secondary');
  const today = getTodayDateStr();

  if (mode === 'new_bill') {
    const maxRods = getNewBillTotalRodCount();
    if (maxRods <= 0) {
      showToast('กรุณาเลือกจำนวนคันเบ็ดอย่างน้อย 1 คันก่อนเลือกเลขตั๋ว', 'error');
      return;
    }
    ticketPickerState = { mode: 'new_bill', selected: [...newBillTickets], maxCount: maxRods };
    if (titleEl) titleEl.textContent = 'เลือกเลขตั๋ว (เปิดบิลใหม่)';
    if (subEl) subEl.textContent = `เลือกได้สูงสุด ${maxRods} ใบตามจำนวนคันเบ็ด • ล็อกเลขที่ใช้แล้ววันนี้`;
    if (legendEl) legendEl.innerHTML = '<span class="w-3 h-3 rounded bg-slate-200 border border-slate-300 inline-block"></span> ใช้แล้ว (ล็อก)';
  } else if (mode === 'weigh_fish' || mode === 'walkin_order') {
    const isWalkinOrder = mode === 'walkin_order';
    ticketPickerState = { mode, selected: [...(isWalkinOrder ? walkinOrderTickets : weighFishTickets)], maxCount: 20 };
    if (titleEl) titleEl.textContent = isWalkinOrder ? 'เลือกเลขตั๋ว (สินค้าไม่ระบุบิลวันนี้)' : 'เลือกเลขตั๋ว (ชั่งปลาออกวันนี้)';
    if (subEl) subEl.textContent = 'ไฮไลต์เฉพาะบิลของวันนี้เท่านั้น — เลือกตั๋วบิลที่ปิดแล้วเพื่อดึงมาเปิดใหม่';
    if (legendEl) legendEl.innerHTML = '<span class="w-3 h-3 rounded bg-amber-100 border border-amber-400 inline-block"></span> บิลวันนี้';
  } else if (mode === 'edit_paid_bill' || mode === 'edit_active_bill') {
    const listRef = mode === 'edit_active_bill' ? (appState.activeBills || []) : (appState.paidBills || []);
    const targetBill = listRef.find((x) => String(x.id) === String(targetBillId));
    if (!targetBill) {
      showToast('ไม่พบข้อมูลบิลที่ต้องการแก้ไขเลขตั๋ว', 'error');
      return;
    }
    const existingTickets = normalizeTicketArray(targetBill.ticketNumbers);
    const rodCount = Array.isArray(targetBill.rods) ? targetBill.rods.reduce((s, r) => s + (Number(r.qty) || 0), 0) : 0;
    const maxCount = rodCount > 0 ? Math.max(rodCount, existingTickets.length) : 20;
    const billDate = mode === 'edit_active_bill'
      ? (targetBill.openedAt ? toLocalDateStr(targetBill.openedAt) : today)
      : toLocalDateStr(targetBill.paidAt);
    ticketPickerState = {
      mode,
      targetBillId: String(targetBill.id),
      billDate,
      originalTickets: [...existingTickets],
      selected: [...existingTickets],
      maxCount
    };
    if (titleEl) titleEl.textContent = `แก้ไขเลขตั๋ว (บิล #${targetBill.billNo || '-'})`;
    if (subEl) subEl.textContent = rodCount > 0
      ? `เลือกได้สูงสุด ${maxCount} ใบตามจำนวนคันเบ็ด${billDate === today ? ' • ล็อกเลขที่บิลอื่นใช้วันนี้' : ''}`
      : `เลือกได้สูงสุด ${maxCount} ใบ${billDate === today ? ' • ล็อกเลขที่บิลอื่นใช้วันนี้' : ''}`;
    if (legendEl) legendEl.innerHTML = '<span class="w-3 h-3 rounded bg-slate-200 border border-slate-300 inline-block"></span> บิลอื่นใช้อยู่ (ล็อก)';
  } else {
    const curVal = padTicket2(document.getElementById('ab-ticket-no')?.value || '');
    ticketPickerState = { mode: 'activity_bill', selected: curVal ? [curVal] : [], maxCount: 1 };
    if (titleEl) titleEl.textContent = 'เลือกเลขตั๋ว (กิจกรรม / รางวัล)';
    if (subEl) subEl.textContent = `เลือกได้ 1 ใบ (ไม่ล็อกเลขที่เคยรับรางวัลวันนี้ • ${today})`;
    if (legendEl) legendEl.innerHTML = '<span class="w-3 h-3 rounded bg-fuchsia-100 border border-fuchsia-300 inline-block"></span> เคยรับรางวัล';
  }
  renderTicketPickerGrid();
  openModal('modal-ticket-picker');
}

function renderTicketPickerGrid() {
  const grid = document.getElementById('tp-grid');
  if (!grid) return;
  const today = getTodayDateStr();
  const mode = ticketPickerState.mode;
  const selectedSet = new Set(ticketPickerState.selected);
  const usedSet = findTodayUsedTicketSet(today);
  const ownerMap = findTodayTicketOwnerMap(today);

  let html = '';
  for (let i = 0; i <= 99; i++) {
    const num = String(i).padStart(2, '0');
    const isSelected = selectedSet.has(num);
    let cls = 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 cursor-pointer';
    let disabledAttr = '';
    let badge = '';

    if (mode === 'new_bill') {
      const isLocked = usedSet.has(num) && !isSelected;
      if (isSelected) {
        cls = 'bg-emerald-600 border-emerald-700 text-white shadow-sm cursor-pointer';
      } else if (isLocked) {
        cls = 'bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed opacity-70';
        disabledAttr = 'disabled';
      }
    } else if (mode === 'edit_paid_bill' || mode === 'edit_active_bill') {
      const origSet = new Set(ticketPickerState.originalTickets || []);
      const isLocked = ticketPickerState.billDate === today && usedSet.has(num) && !origSet.has(num) && !isSelected;
      if (isSelected) {
        cls = 'bg-emerald-600 border-emerald-700 text-white shadow-sm cursor-pointer';
      } else if (isLocked) {
        cls = 'bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed opacity-70';
        disabledAttr = 'disabled';
      }
    } else if (mode === 'weigh_fish' || mode === 'walkin_order') {
      const owner = ownerMap.get(num);
      if (isSelected) {
        cls = 'bg-emerald-600 border-emerald-700 text-white shadow-sm cursor-pointer';
      } else if (owner) {
        cls = owner.status === 'paid'
          ? 'bg-amber-100 border-amber-400 text-amber-900 hover:bg-amber-200 cursor-pointer'
          : 'bg-sky-100 border-sky-400 text-sky-900 hover:bg-sky-200 cursor-pointer';
        badge = owner.status === 'paid'
          ? '<span class="block text-[8px] leading-none font-bold text-amber-700">ปิดแล้ว</span>'
          : '<span class="block text-[8px] leading-none font-bold text-sky-700">เปิดอยู่</span>';
      }
    } else {
      const claims = typeof getTicketClaimCount === 'function' ? getTicketClaimCount(today, num) : 0;
      if (isSelected) {
        cls = 'bg-emerald-600 border-emerald-700 text-white shadow-sm cursor-pointer';
      } else if (claims > 0) {
        cls = 'bg-fuchsia-50 border-fuchsia-300 text-fuchsia-800 hover:bg-fuchsia-100 cursor-pointer';
        badge = `<span class="block text-[8px] leading-none font-bold text-fuchsia-600">${claims}x</span>`;
      }
    }

    html += `<button type="button" ${disabledAttr} onclick="toggleTicketPickerNumber('${num}')" class="h-10 rounded-lg border text-xs font-extrabold tabular-nums flex flex-col items-center justify-center transition ${cls}">${num}${badge}</button>`;
  }
  grid.innerHTML = html;
}

function toggleTicketPickerNumber(num) {
  const clean = padTicket2(num);
  if (!clean) return;
  const { mode, maxCount } = ticketPickerState;
  const idx = ticketPickerState.selected.indexOf(clean);
  if (idx >= 0) {
    ticketPickerState.selected.splice(idx, 1);
  } else {
    if (mode === 'new_bill' && findTodayUsedTicketSet(getTodayDateStr()).has(clean)) {
      showToast(`เลขตั๋ว #${clean} ถูกใช้งานไปแล้วในวันนี้`, 'error');
      return;
    }
    if ((mode === 'edit_paid_bill' || mode === 'edit_active_bill') && ticketPickerState.billDate === getTodayDateStr()) {
      const origSet = new Set(ticketPickerState.originalTickets || []);
      if (findTodayUsedTicketSet(getTodayDateStr()).has(clean) && !origSet.has(clean)) {
        showToast(`เลขตั๋ว #${clean} ถูกบิลอื่นใช้อยู่ในวันนี้`, 'error');
        return;
      }
    }
    if (mode === 'activity_bill') {
      ticketPickerState.selected = [clean];
    } else if (ticketPickerState.selected.length >= maxCount) {
      showToast(`เลือกได้สูงสุด ${maxCount} ใบ`, 'error');
      return;
    } else {
      ticketPickerState.selected.push(clean);
      ticketPickerState.selected.sort();
    }
  }
  renderTicketPickerGrid();
}

function clearTicketPickerSelection() {
  ticketPickerState.selected = [];
  renderTicketPickerGrid();
}

function applyTicketPickerSelection() {
  const { mode, selected } = ticketPickerState;
  if (mode === 'new_bill') {
    newBillTickets = normalizeTicketArray(selected);
    renderNewBillTicketSummary();
  } else if (mode === 'weigh_fish') {
    weighFishTickets = normalizeTicketArray(selected);
    renderWeighFishTicketSummary();
  } else if (mode === 'walkin_order') {
    walkinOrderTickets = normalizeTicketArray(selected);
    renderWalkinOrderTicketSummary();
  } else if (mode === 'edit_paid_bill' || mode === 'edit_active_bill') {
    const isActive = mode === 'edit_active_bill';
    const listRef = isActive ? (appState.activeBills || []) : (appState.paidBills || []);
    const targetBill = listRef.find((x) => String(x.id) === String(ticketPickerState.targetBillId));
    if (!targetBill) {
      closeModal('modal-ticket-picker');
      showToast('ไม่พบข้อมูลบิลที่ต้องการแก้ไข', 'error');
      return;
    }
    const newTickets = normalizeTicketArray(selected);
    const oldTickets = normalizeTicketArray(targetBill.ticketNumbers);
    const bDate = isActive
      ? (targetBill.openedAt ? toLocalDateStr(targetBill.openedAt) : getTodayDateStr())
      : toLocalDateStr(targetBill.paidAt);
    if (bDate === getTodayDateStr()) {
      if (typeof releaseTodayTickets === 'function' && oldTickets.length > 0) {
        releaseTodayTickets(oldTickets, bDate);
      }
      if (newTickets.length > 0) {
        registerTodayTickets(newTickets, bDate);
      }
    }
    targetBill.ticketNumbers = newTickets;
    saveState();
    closeModal('modal-ticket-picker');
    if (isActive) {
      renderBillsList();
      renderHeaderAndKPIs();
    } else {
      renderBillsList();
      renderHistory();
      renderHeaderAndKPIs();
      const pbdModal = document.getElementById('modal-paid-bill-detail');
      if (pbdModal && !pbdModal.classList.contains('hidden') && typeof openPaidBillDetailModal === 'function') {
        openPaidBillDetailModal(targetBill.id);
      }
    }
    showToast(newTickets.length > 0
      ? `อัปเดตเลขตั๋วบิล #${targetBill.billNo || '-'} เป็น ${formatTicketList(newTickets)} เรียบร้อย`
      : `ล้างเลขตั๋วบิล #${targetBill.billNo || '-'} เรียบร้อย`);
    return;
  } else {
    const tInput = document.getElementById('ab-ticket-no');
    if (tInput) tInput.value = selected[0] || '';
    if (typeof onActivityTicketInput === 'function') onActivityTicketInput();
  }
  closeModal('modal-ticket-picker');
}

function confirmEmergencyResetTickets() {
  const today = getTodayDateStr();
  openConfirmDialog(
    'รีเซ็ตเลขตั๋ววันนี้ (ฉุกเฉิน)',
    `ยืนยันล้างสถานะการล็อกเลขตั๋ว (00–99) ของวันที่ ${today} ทั้งหมด? ใช้เมื่อจำเป็นเท่านั้น (บิลเดิมยังอยู่ครบ)`,
    () => {
      const reg = ensureTicketRegistry();
      reg[today] = [];
      (appState.activeBills || []).forEach((b) => { if (isBillOnDate(b, today)) b.ticketNumbers = []; });
      (appState.paidBills || []).forEach((b) => { if (isBillOnDate(b, today)) b.ticketNumbers = []; });
      newBillTickets = [];
      weighFishTickets = [];
      walkinOrderTickets = [];
      if (ticketPickerState) ticketPickerState.selected = [];
      saveState();
      renderNewBillTicketSummary();
      renderWeighFishTicketSummary();
      renderWalkinOrderTicketSummary();
      renderTicketPickerGrid();
      showToast(`รีเซ็ตเลขตั๋ววันที่ ${today} เรียบร้อยแล้ว`);
    },
    'ยืนยันรีเซ็ต',
    true
  );
}

function renderActivityHandoverPreview() {
  const wrap = document.getElementById('ab-handover-preview-wrap');
  const img = document.getElementById('ab-handover-preview');
  const status = document.getElementById('ab-handover-status');
  if (wrap && img) {
    if (activityHandoverImageDataUrl) {
      img.src = activityHandoverImageDataUrl;
      wrap.classList.remove('hidden');
      if (status) status.textContent = 'แนบรูปแล้ว (คงคุณภาพต้นฉบับ — อัปโหลดเข้า Drive ตอนปิดบ่อ)';
    } else {
      img.removeAttribute('src');
      wrap.classList.add('hidden');
      if (status) status.textContent = 'ยังไม่ได้แนบรูป';
    }
  }
}

function handleActivityHandoverFile(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    // Keep original file quality/resolution (no resize or recompression) for promo & social media use
    activityHandoverImageDataUrl = String(e.target?.result || '');
    renderActivityHandoverPreview();
  };
  reader.readAsDataURL(file);
}

function clearActivityHandoverImage() {
  activityHandoverImageDataUrl = '';
  const fInput = document.getElementById('ab-handover-file');
  if (fInput) fInput.value = '';
  renderActivityHandoverPreview();
}

function openNewBillModal() {
  document.getElementById('nb-customer-name').value = '';
  document.getElementById('nb-spot').value = '';
  newBillRodDraft = {};
  newBillOrderCart = [];
  newBillTickets = [];
  if (appState.rodTypes[0]) newBillRodDraft[appState.rodTypes[0].id] = 1;
  const searchEl = document.getElementById('nb-product-search');
  if (searchEl) searchEl.value = '';
  const nbCatEl = document.getElementById('nb-product-category');
  if (nbCatEl) nbCatEl.innerHTML = `<option value="all">ทุกหมวดหมู่</option>` + (appState.categories || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  renderNewBillProducts();
  renderNewBillCart();
  renderNewBillRods();
  renderNewBillTicketSummary();
  openModal('modal-new-bill');
}

function renderNewBillRods() {
  const wrap = document.getElementById('nb-rods-container');
  wrap.innerHTML = (appState.rodTypes || []).map((rt) => {
    const qty = Number(newBillRodDraft[rt.id]) || 0;
    return `
      <div class="flex items-center justify-between rounded-xl border border-slate-200 p-2.5">
        <div>
          <p class="text-xs font-bold text-slate-900">${escapeHtml(rt.name)}</p>
          <p class="text-[11px] text-slate-500">${formatCurrency(rt.price)} / คัน</p>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" onclick="adjustNewBillRodQty('${rt.id}', -1)" class="w-7 h-7 rounded-lg bg-slate-100 font-bold cursor-pointer">-</button>
          <span class="w-6 text-center text-sm font-extrabold tabular-nums">${qty}</span>
          <button type="button" onclick="adjustNewBillRodQty('${rt.id}', 1)" class="w-7 h-7 rounded-lg bg-brand-600 text-white font-bold cursor-pointer">+</button>
        </div>
      </div>
    `;
  }).join('');
  updateNewBillSummary();
}

function adjustNewBillRodQty(rodTypeId, delta) {
  newBillRodDraft[rodTypeId] = Math.max(0, (Number(newBillRodDraft[rodTypeId]) || 0) + delta);
  renderNewBillRods();
}

function renderNewBillProducts() {
  const listEl = document.getElementById('nb-product-list');
  if (!listEl) return;
  const kw = (document.getElementById('nb-product-search')?.value || '').trim().toLowerCase();
  const cat = document.getElementById('nb-product-category')?.value || 'all';
  const products = (appState.products || []).filter((p) => {
    if (cat !== 'all' && p.category !== cat) return false;
    if (!kw) return true;
    return String(p.name || '').toLowerCase().includes(kw) || String(p.category || '').toLowerCase().includes(kw);
  }).slice().sort((a, b) => {
    const aOut = getProductRemainingStock(a) <= 0 ? 1 : 0;
    const bOut = getProductRemainingStock(b) <= 0 ? 1 : 0;
    if (aOut !== bOut) return aOut - bOut;
    return String(a.name || '').localeCompare(String(b.name || ''), 'th');
  });
  if (products.length === 0) {
    listEl.innerHTML = `<div class="col-span-2 text-center py-3 text-[11px] text-slate-400">ไม่พบสินค้าที่ค้นหา</div>`;
    return;
  }
  listEl.innerHTML = products.map((p) => {
    const remain = getProductRemainingStock(p);
    const outOfStock = remain <= 0;
    const inCart = newBillOrderCart.find((c) => c.productId === p.id);
    const qtyBadge = inCart ? `<span class="px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold">x${inCart.qty}</span>` : '';
    const stockBadge = outOfStock
      ? `<span class="text-[10px] font-bold text-rose-600">สินค้าหมด</span>`
      : `<span class="text-[10px] font-semibold text-slate-500">เหลือ ${remain}</span>`;
    return `
      <button type="button" ${outOfStock ? 'disabled' : `onclick="addNewBillProduct('${escapeHtml(p.id)}')"`}
        class="min-h-[46px] text-left rounded-xl border p-2 transition ${outOfStock ? 'bg-rose-50/70 border-rose-200 opacity-75 cursor-not-allowed' : (inCart ? 'bg-indigo-100/70 border-indigo-400 cursor-pointer' : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 cursor-pointer')}">
        <div class="flex items-start justify-between gap-1">
          <p class="text-[11px] font-bold text-slate-900 leading-tight line-clamp-1">${escapeHtml(p.name)}</p>
          ${qtyBadge}
        </div>
        <div class="flex items-center justify-between gap-1 mt-0.5">
          <span class="text-[11px] font-extrabold text-indigo-700 tabular-nums">${formatCurrency(p.price)}</span>
          ${stockBadge}
        </div>
      </button>
    `;
  }).join('');
}

function renderNewBillCart() {
  const wrap = document.getElementById('nb-cart-wrap');
  const listEl = document.getElementById('nb-cart-list');
  const totalLbl = document.getElementById('nb-order-total-label');
  const orderTotal = round2(newBillOrderCart.reduce((s, item) => s + (Number(item.price) || 0) * (Number(item.qty) || 0), 0));
  if (totalLbl) totalLbl.textContent = formatCurrency(orderTotal);
  if (!wrap || !listEl) return;
  wrap.classList.toggle('hidden', newBillOrderCart.length === 0);
  if (newBillOrderCart.length === 0) {
    listEl.innerHTML = '';
    return;
  }
  listEl.innerHTML = newBillOrderCart.map((item, idx) => `
    <div class="flex items-center justify-between gap-2 bg-white rounded-lg border border-indigo-200 px-2.5 py-1.5">
      <div class="min-w-0 flex-1">
        <p class="text-[11px] font-bold text-slate-900 truncate">${escapeHtml(item.name)}</p>
        <p class="text-[10px] text-slate-500 tabular-nums">${formatCurrency(item.price)} × ${item.qty} = <span class="font-bold text-indigo-700">${formatCurrency(round2(item.price * item.qty))}</span></p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" onclick="adjustNewBillCartQty(${idx}, -1)" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer">-</button>
        <span class="w-5 text-center text-xs font-extrabold tabular-nums">${item.qty}</span>
        <button type="button" onclick="adjustNewBillCartQty(${idx}, 1)" class="w-7 h-7 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer">+</button>
        <button type="button" onclick="removeNewBillCartItem(${idx})" class="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer">×</button>
      </div>
    </div>
  `).join('');
}

function addNewBillProduct(productId) {
  const p = (appState.products || []).find((x) => x.id === productId);
  if (!p) return;
  const remain = getProductRemainingStock(p);
  if (remain <= 0) {
    showToast(`${p.name} สินค้าหมด`, 'error');
    return;
  }
  const ex = newBillOrderCart.find((c) => c.productId === p.id);
  if (ex) {
    if (ex.qty + 1 > remain) {
      showToast(`${p.name} เหลือในสต๊อกเพียง ${remain} ${p.unit || 'ชิ้น'}`, 'error');
      return;
    }
    ex.qty += 1;
  } else {
    newBillOrderCart.push({
      productId: p.id,
      name: p.name,
      category: p.category || 'อื่นๆ',
      price: Number(p.price) || 0,
      cost: Math.max(0, Number(p.cost) || 0),
      qty: 1
    });
  }
  renderNewBillProducts();
  renderNewBillCart();
  updateNewBillSummary();
}

function adjustNewBillCartQty(idx, delta) {
  const item = newBillOrderCart[idx];
  if (!item) return;
  const nextQty = (Number(item.qty) || 0) + delta;
  if (nextQty <= 0) {
    newBillOrderCart.splice(idx, 1);
  } else {
    const p = (appState.products || []).find((x) => x.id === item.productId);
    const remain = p ? getProductRemainingStock(p) : Infinity;
    if (delta > 0 && nextQty > remain) {
      showToast(`${item.name} เหลือในสต๊อกเพียง ${remain} ${p?.unit || 'ชิ้น'}`, 'error');
      return;
    }
    item.qty = nextQty;
  }
  renderNewBillProducts();
  renderNewBillCart();
  updateNewBillSummary();
}

function removeNewBillCartItem(idx) {
  if (!newBillOrderCart[idx]) return;
  newBillOrderCart.splice(idx, 1);
  renderNewBillProducts();
  renderNewBillCart();
  updateNewBillSummary();
}

function updateNewBillSummary() {
  let totalRods = 0;
  let totalAmt = 0;
  (appState.rodTypes || []).forEach((rt) => {
    const q = Number(newBillRodDraft[rt.id]) || 0;
    totalRods += q;
    totalAmt += q * (Number(rt.price) || 0);
  });
  const totalOrdersQty = newBillOrderCart.reduce((s, item) => s + (Number(item.qty) || 0), 0);
  const orderAmt = round2(newBillOrderCart.reduce((s, item) => s + (Number(item.price) || 0) * (Number(item.qty) || 0), 0));
  document.getElementById('nb-total-rods').textContent = String(totalRods);
  const ordersWrap = document.getElementById('nb-total-orders-wrap');
  const ordersCountEl = document.getElementById('nb-total-orders');
  if (ordersWrap && ordersCountEl) {
    ordersCountEl.textContent = String(totalOrdersQty);
    ordersWrap.classList.toggle('hidden', totalOrdersQty <= 0);
  }
  document.getElementById('nb-total-amount').textContent = formatCurrency(round2(totalAmt + orderAmt));
  renderNewBillTicketSummary();
}

function createNewBill(closeImmediately = false) {
  const rods = (appState.rodTypes || [])
    .map((rt) => ({ typeId: rt.id, name: rt.name, price: Number(rt.price) || 0, qty: Number(newBillRodDraft[rt.id]) || 0 }))
    .filter((r) => r.qty > 0);
  if (rods.length === 0) {
    showToast('กรุณาเลือกจำนวนคันเบ็ดอย่างน้อย 1 คัน', 'error');
    return;
  }
  const totalRodQty = rods.reduce((s, r) => s + r.qty, 0);
  const selectedTickets = normalizeTicketArray(newBillTickets);
  if (selectedTickets.length > totalRodQty) {
    showToast(`เลือกเลขตั๋วได้สูงสุด ${totalRodQty} ใบตามจำนวนคันเบ็ด`, 'error');
    return;
  }
  const usedToday = findTodayUsedTicketSet(getTodayDateStr());
  const dupTickets = selectedTickets.filter((t) => usedToday.has(t));
  if (dupTickets.length > 0) {
    showToast(`เลขตั๋ว #${dupTickets.join(', #')} ถูกใช้ไปแล้วในวันนี้ กรุณาเลือกใหม่`, 'error');
    return;
  }
  const customerNameInput = (document.getElementById('nb-customer-name').value || '').trim();
  const spotInput = (document.getElementById('nb-spot').value || '').trim();
  const ordersSnapshot = newBillOrderCart.map((item) => ({
    productId: item.productId,
    name: item.name,
    category: item.category || 'อื่นๆ',
    price: Number(item.price) || 0,
    cost: Math.max(0, Number(item.cost) || 0),
    qty: Math.max(1, Number(item.qty) || 1)
  }));
  const rodTotalAmt = round2(rods.reduce((s, r) => s + r.price * r.qty, 0));
  const orderTotalAmt = round2(ordersSnapshot.reduce((s, o) => s + o.price * o.qty, 0));
  const totalOrdersQty = ordersSnapshot.reduce((s, o) => s + o.qty, 0);
  const totalAmt = round2(rodTotalAmt + orderTotalAmt);
  const isInstantClose = !!closeImmediately;
  openMidPaymentModal({
    type: 'open_bill',
    title: isInstantClose
      ? (ordersSnapshot.length > 0 ? 'ชำระเงิน & ปิดบิลทันที (คันเบ็ด + สินค้าเพิ่มเติม)' : 'ชำระเงิน & ปิดบิลทันที (ลงทะเบียนคันเบ็ด)')
      : (ordersSnapshot.length > 0 ? 'ชำระเงินค่าคันเบ็ด + สินค้าเพิ่มเติม (เปิดบิลใหม่)' : 'ชำระเงินค่าคันเบ็ด (เปิดบิลใหม่)'),
    subtitle: `${customerNameInput || 'ลูกค้าใหม่'}${spotInput ? ` • ${spotInput}` : ''}`,
    items: [
      ...rods.map((r) => ({ name: r.name, qty: r.qty, price: r.price, total: round2(r.price * r.qty) })),
      ...ordersSnapshot.map((o) => ({ name: o.name, qty: o.qty, price: o.price, total: round2(o.price * o.qty) }))
    ],
    amount: totalAmt,
    confirmLabel: isInstantClose ? 'ยืนยันรับชำระ & ปิดบิลทันที' : 'ยืนยันรับชำระ & เปิดบิล',
    onConfirm: (payment) => {
      const billNo = String(appState.billCounter || 1).padStart(3, '0');
      appState.billCounter = (appState.billCounter || 1) + 1;
      const nowIso = new Date().toISOString();
      const bill = {
        id: 'bill-' + Date.now(),
        billNo,
        customerName: customerNameInput || `ลูกค้า #${billNo}`,
        spot: spotInput,
        openedAt: nowIso,
        rods: rods.map((r) => ({ ...r, paidQty: payment.isUnpaid ? 0 : r.qty, paid: !payment.isUnpaid })),
        orders: ordersSnapshot.map((o) => ({ ...o, paidQty: payment.isUnpaid ? 0 : o.qty, paid: !payment.isUnpaid })),
        paymentLogs: payment.isUnpaid ? [] : [
          {
            id: 'pay-' + Date.now(),
            type: 'open_bill',
            label: ordersSnapshot.length > 0 ? `เปิดบิล / ลงทะเบียนคันเบ็ด + สินค้า (${totalOrdersQty} ชิ้น)` : 'เปิดบิล / ลงทะเบียนคันเบ็ด',
            ...payment
          }
        ],
        ticketNumbers: [...selectedTickets],
        fishWeightKg: 0,
        fishPricePerKg: appState.settings.fishPricePerKg,
        fishCostPerKg: appState.settings.fishCostPerKg ?? 0,
        freeFishKgPerRod: appState.settings.freeFishKgPerRod,
        discount: 0
      };
      registerTodayTickets(selectedTickets);
      newBillTickets = [];
      newBillOrderCart = [];
      if (isInstantClose && !payment.isUnpaid) {
        const paid = {
          ...bill,
          isUnassigned: false,
          type: 'standard',
          rodTotal: rodTotalAmt,
          orderTotal: orderTotalAmt,
          extraOrderTotal: 0,
          orderCost: calcBillOrderCost({ orders: bill.orders }),
          fishTotal: 0,
          alreadyPaidAmount: totalAmt,
          paidAtCheckout: 0,
          grandTotal: totalAmt,
          paidAt: payment.paidAt || nowIso,
          paymentMethod: payment.paymentMethod || 'cash',
          cashReceived: payment.cashReceived != null ? payment.cashReceived : totalAmt,
          change: payment.change != null ? payment.change : 0,
          slipImageUrl: payment.slipImageUrl || ''
        };
        appState.paidBills.unshift(paid);
        if (typeof applyBillSalesToStock === 'function') applyBillSalesToStock(paid);
        saveState();
        closeModal('modal-new-bill');
        renderHeaderAndKPIs();
        renderBillsList();
        renderHistory();
        showToast(`รับชำระ ${formatCurrency(totalAmt)} และปิดบิล #${billNo} เรียบร้อย`);
        openPaidBillDetailModal(paid.id);
        if (typeof triggerAutoPrintIfEnabled === 'function') triggerAutoPrintIfEnabled(paid);
        ensureReceiptImageOnDrive(paid).then((rUrl) => {
          if (rUrl) saveState();
        });
        return;
      }
      appState.activeBills.unshift(bill);
      selectedBillId = bill.id;
      saveState();
      closeModal('modal-new-bill');
      renderHeaderAndKPIs();
      setBillFilter('all');
      switchTab('bills');
      showToast(payment.isUnpaid ? `เปิดบิล #${billNo} เรียบร้อย (ยังไม่ชำระ)` : `รับชำระ ${formatCurrency(totalAmt)} และเปิดบิล #${billNo} เรียบร้อย`);
    }
  });
}

// สั่งสินค้าเพิ่ม / ขายหน้าร้านไม่ระบุบิล
function openOrderPickerForBill(billId) {
  const bill = (appState.activeBills || []).find((b) => b.id === billId);
  if (!bill) return;
  orderPickerMode = 'bill';
  orderPickerBillId = bill.id;
  orderPickerCart = [];
  document.getElementById('op-title').textContent = 'สั่งสินค้าเพิ่มเติม';
  document.getElementById('op-subtitle').textContent = `บิล #${bill.billNo} • ${bill.customerName}${bill.spot ? ` (${bill.spot})` : ''}`;
  document.getElementById('op-walkin-controls').classList.add('hidden');
  document.getElementById('op-reopen-unpaid-btn')?.classList.add('hidden');
  document.getElementById('op-submit-btn').textContent = 'ไปหน้าชำระเงิน';
  prepareOrderPicker();
  openModal('modal-order-picker');
}

function openWalkinProductModal(mode = 'instant') {
  orderPickerMode = 'walkin';
  orderPickerBillId = null;
  orderPickerCart = [];
  walkinOrderTickets = [];
  walkinCashEdited = false;
  document.getElementById('op-title').textContent = 'บันทึกสินค้าไม่ระบุบิล';
  document.getElementById('op-subtitle').textContent = 'สำหรับลูกค้าที่ยังไม่ทราบบิลหรือซื้อหน้าร้าน';
  document.getElementById('op-walkin-controls').classList.remove('hidden');
  document.getElementById('op-walkin-note').value = '';
  document.getElementById('op-walkin-discount').value = '0';
  document.getElementById('op-walkin-cash').value = '0';
  renderWalkinOrderTicketSummary();
  setWalkinSaveMode(mode);
  prepareOrderPicker();
  openModal('modal-order-picker');
}

function setWalkinSaveMode(mode) {
  walkinSaveMode = mode === 'pending' ? 'pending' : 'instant';
  document.querySelectorAll('.walkin-mode-btn').forEach((btn) => {
    const active = btn.dataset.wmode === walkinSaveMode;
    btn.className = `walkin-mode-btn px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
      active ? 'bg-indigo-600 text-white' : 'bg-white text-indigo-700 border border-indigo-300'
    }`;
  });
  document.getElementById('op-walkin-payment-box').classList.toggle('hidden', walkinSaveMode !== 'instant');
  document.getElementById('op-submit-btn').textContent = walkinSaveMode === 'instant' ? 'ไปหน้าชำระเงิน' : 'พักไว้รอระบุบิล';
  updateOrderPickerFooter();
}

function prepareOrderPicker() {
  document.getElementById('op-search').value = '';
  const sel = document.getElementById('op-category');
  sel.innerHTML = `<option value="all">ทุกหมวดหมู่</option>` + (appState.categories || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  renderOrderPickerProducts();
  renderOrderPickerCart();
}

function renderOrderPickerProducts() {
  const q = (document.getElementById('op-search').value || '').trim().toLowerCase();
  const cat = document.getElementById('op-category').value;
  const list = (appState.products || []).filter((p) => {
    if (cat !== 'all' && p.category !== cat) return false;
    if (q && !p.name.toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => {
    const aOut = getProductRemainingStock(a) <= 0 ? 1 : 0;
    const bOut = getProductRemainingStock(b) <= 0 ? 1 : 0;
    return aOut - bOut;
  });
  document.getElementById('op-products-grid').innerHTML = list.map((p) => {
    const remain = getProductRemainingStock(p);
    const out = remain <= 0;
    return `
    <button type="button" ${out ? 'disabled' : `onclick="addProductToCart('${p.id}')"`} class="text-left rounded-xl border p-2.5 transition space-y-1 ${out ? 'border-rose-200 bg-rose-50/50 opacity-75 cursor-not-allowed' : 'border-slate-200 hover:border-brand-500 bg-white cursor-pointer'}">
      ${p.image ? `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" class="w-full h-20 object-cover rounded-lg ${out ? 'grayscale' : ''}" />` : `<div class="w-full h-20 rounded-lg bg-slate-100 flex items-center justify-center text-xl ${out ? 'grayscale' : ''}">🛍️</div>`}
      <p class="text-xs font-bold text-slate-900 truncate">${escapeHtml(p.name)}</p>
      <div class="flex items-center justify-between gap-1">
        <p class="text-xs font-extrabold ${out ? 'text-slate-400' : 'text-brand-700'} tabular-nums">${formatCurrency(p.price)}</p>
        ${out ? '<span class="text-[10px] font-extrabold text-rose-600">สินค้าหมด</span>' : `<span class="text-[10px] font-semibold text-slate-500 tabular-nums">เหลือ ${remain}</span>`}
      </div>
      ${out ? '<p class="text-[10px] font-bold text-rose-600">ต้องเติมสต๊อกสินค้าก่อน</p>' : ''}
    </button>`;
  }).join('') || '<p class="col-span-3 text-xs text-slate-400 text-center py-6">ไม่พบสินค้า</p>';
}

function addProductToCart(productId) {
  const p = (appState.products || []).find((x) => x.id === productId);
  if (!p) return;
  const remain = getProductRemainingStock(p);
  if (remain <= 0) {
    showToast(`สินค้า "${p.name}" หมด กรุณาเติมสต๊อกสินค้าก่อน`, 'error');
    return;
  }
  const ex = orderPickerCart.find((i) => i.productId === p.id);
  const nextQty = (ex ? ex.qty : 0) + 1;
  if (nextQty > remain) {
    showToast(`สินค้า "${p.name}" เหลือเพียง ${remain}${p.unit ? ' ' + p.unit : ' ชิ้น'}`, 'error');
    return;
  }
  if (ex) ex.qty = nextQty;
  else orderPickerCart.push({ productId: p.id, name: p.name, cost: Math.max(0, Number(p.cost) || 0), price: Number(p.price) || 0, qty: 1 });
  renderOrderPickerCart();
}

function addCustomOrderItem() {
  const name = (document.getElementById('op-custom-name').value || '').trim();
  const price = Math.max(0, Number(document.getElementById('op-custom-price').value) || 0);
  if (!name || price <= 0) {
    showToast('กรอกชื่อและราคาสินค้านอกรายการให้ครบ', 'error');
    return;
  }
  orderPickerCart.push({ productId: null, name, cost: 0, price, qty: 1 });
  document.getElementById('op-custom-name').value = '';
  document.getElementById('op-custom-price').value = '';
  renderOrderPickerCart();
}

function adjustCartQty(idx, delta) {
  if (!orderPickerCart[idx]) return;
  const item = orderPickerCart[idx];
  if (delta > 0 && item.productId) {
    const p = (appState.products || []).find((x) => x.id === item.productId);
    if (p) {
      const remain = getProductRemainingStock(p);
      if (item.qty + delta > remain) {
        showToast(`สินค้า "${p.name}" เหลือเพียง ${remain}${p.unit ? ' ' + p.unit : ' ชิ้น'}`, 'error');
        return;
      }
    }
  }
  item.qty += delta;
  if (item.qty <= 0) orderPickerCart.splice(idx, 1);
  if (orderPickerCart.length === 0) walkinCashEdited = false;
  renderOrderPickerCart();
}

function renderOrderPickerCart() {
  const wrap = document.getElementById('op-cart-list');
  if (orderPickerCart.length === 0) {
    wrap.innerHTML = '<p class="text-xs text-slate-400 text-center py-4">ยังไม่ได้เลือกสินค้า</p>';
  } else {
    wrap.innerHTML = orderPickerCart.map((item, idx) => `
      <div class="flex items-center justify-between bg-white rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
        <div class="min-w-0 pr-2">
          <p class="font-bold text-slate-800 truncate">${escapeHtml(item.name)}</p>
          <p class="text-[11px] text-slate-500 tabular-nums">${formatCurrency(item.price)} x ${item.qty}</p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="adjustCartQty(${idx}, -1)" class="w-6 h-6 rounded bg-slate-100 font-bold cursor-pointer">-</button>
          <button type="button" onclick="adjustCartQty(${idx}, 1)" class="w-6 h-6 rounded bg-brand-600 text-white font-bold cursor-pointer">+</button>
        </div>
      </div>
    `).join('');
  }
  updateOrderPickerFooter();
}

function updateOrderPickerFooter() {
  const subtotal = round2(orderPickerCart.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0));
  let total = subtotal;
  if (orderPickerMode === 'walkin' && walkinSaveMode === 'instant') {
    const disc = Math.max(0, Number(document.getElementById('op-walkin-discount')?.value) || 0);
    total = round2(Math.max(0, subtotal - disc));
    const cashEl = document.getElementById('op-walkin-cash');
    if (cashEl && !walkinCashEdited) cashEl.value = String(total);
    updateWalkinChangeOnly();
  }
  document.getElementById('op-cart-total').textContent = formatCurrency(total);
}

function updateWalkinChangeOnly() {
  const subtotal = round2(orderPickerCart.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0));
  const disc = Math.max(0, Number(document.getElementById('op-walkin-discount')?.value) || 0);
  const total = round2(Math.max(0, subtotal - disc));
  const pm = document.getElementById('op-walkin-pm')?.value || 'cash';
  const cash = Number(document.getElementById('op-walkin-cash')?.value) || 0;
  const el = document.getElementById('op-walkin-change-text');
  if (!el) return;
  if (pm !== 'cash') { el.textContent = ''; return; }
  if (cash < total && orderPickerCart.length > 0) {
    el.className = 'text-xs font-bold text-rose-600';
    el.textContent = 'รับเงินสดน้อยกว่ายอดสุทธิ';
  } else {
    el.className = 'text-xs font-bold text-emerald-700';
    el.textContent = `เงินทอน: ${formatCurrency(round2(cash - total))}`;
  }
}

let weighFishCart = [];

function getWalkinBadgeLabel(bill) {
  if (
    bill?.isFishWalkin ||
    bill?.type === 'fish-walkin' ||
    (bill?.isWalkin && (Number(bill?.fishWeightKg) > 0 || Number(bill?.fishOnlyRodCount) > 0))
  ) {
    return 'ไม่เปิดบิล/ชั่งปลาออก';
  }
  return 'ไม่เปิดบิล / ขายหน้าร้าน';
}

function getWeighFishCalc() {
  const fishWeightKg = Math.max(0, Number(document.getElementById('wf-fish-weight')?.value) || 0);
  const fishOnlyRodCount = Math.max(0, Math.floor(Number(document.getElementById('wf-rod-count')?.value) || 0));
  const disc = Math.max(0, Number(document.getElementById('wf-discount')?.value) || 0);
  const rawFishPrice = appState?.settings?.fishPricePerKg;
  const fishPricePerKg = rawFishPrice === '' || rawFishPrice == null || !Number.isFinite(Number(rawFishPrice)) ? 70 : Math.max(0, Number(rawFishPrice));
  const rawFreeKg = appState?.settings?.freeFishKgPerRod;
  const freeFishKgPerRod = rawFreeKg === '' || rawFreeKg == null || !Number.isFinite(Number(rawFreeKg)) ? 1 : Math.max(0, Number(rawFreeKg));
  const freeFishKg = round2(fishOnlyRodCount * freeFishKgPerRod);
  const chargedFishKg = round2(Math.max(0, fishWeightKg - freeFishKg));
  const fishTotal = round2(chargedFishKg * fishPricePerKg);
  const orderTotal = round2(weighFishCart.reduce((s, item) => s + (Number(item.price) || 0) * (Number(item.qty) || 0), 0));
  const orderCost = round2(weighFishCart.reduce((s, item) => s + (Number(item.cost) || 0) * (Number(item.qty) || 0), 0));
  const grandTotal = round2(Math.max(0, fishTotal + orderTotal - disc));
  return { fishWeightKg, fishOnlyRodCount, disc, freeFishKg, chargedFishKg, fishPricePerKg, freeFishKgPerRod, fishTotal, orderTotal, orderCost, grandTotal };
}

function renderWeighFishProducts() {
  const listEl = document.getElementById('wf-product-list');
  if (!listEl) return;
  const q = (document.getElementById('wf-product-search')?.value || '').trim().toLowerCase();
  const cat = document.getElementById('wf-product-category')?.value || 'all';
  const items = (appState.products || [])
    .filter((p) => (cat === 'all' || p.category === cat) && (!q || `${p.name || ''} ${p.category || ''}`.toLowerCase().includes(q)))
    .slice()
    .sort((a, b) => {
      const ra = getProductRemainingStock(a) > 0 ? 0 : 1;
      const rb = getProductRemainingStock(b) > 0 ? 0 : 1;
      if (ra !== rb) return ra - rb;
      return String(a.name || '').localeCompare(String(b.name || ''), 'th');
    });
  if (items.length === 0) {
    listEl.innerHTML = '<p class="col-span-2 text-center text-[11px] text-slate-400 py-3">ไม่พบสินค้า</p>';
    return;
  }
  listEl.innerHTML = items.map((p) => {
    const rem = getProductRemainingStock(p);
    const out = rem <= 0;
    const inCart = weighFishCart.find((c) => c.productId === p.id);
    const qtyBadge = inCart ? `<span class="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">x${inCart.qty}</span>` : '';
    return `
      <button type="button" ${out ? 'disabled' : `onclick="addWeighFishProduct('${escapeHtml(p.id)}')"`} class="text-left rounded-xl border p-2 transition ${out ? 'border-rose-200 bg-rose-50/70 opacity-70 cursor-not-allowed' : 'border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 cursor-pointer'}">
        <div class="flex items-start justify-between gap-1">
          <span class="text-[11px] font-bold text-slate-900 leading-tight line-clamp-1">${escapeHtml(p.name)}</span>
          ${qtyBadge}
        </div>
        <div class="flex items-center justify-between gap-1 mt-1">
          <span class="text-[11px] font-extrabold text-brand-700 tabular-nums">${formatCurrency(p.price || 0)}</span>
          ${out
            ? '<span class="text-[10px] font-bold text-rose-600">สินค้าหมด</span>'
            : `<span class="text-[10px] text-slate-500 tabular-nums">เหลือ ${rem}</span>`}
        </div>
      </button>
    `;
  }).join('');
}

function renderWeighFishCart() {
  const wrap = document.getElementById('wf-cart-wrap');
  const listEl = document.getElementById('wf-cart-list');
  const totLbl = document.getElementById('wf-order-total-label');
  const orderTotal = round2(weighFishCart.reduce((s, item) => s + (Number(item.price) || 0) * (Number(item.qty) || 0), 0));
  if (totLbl) totLbl.textContent = formatCurrency(orderTotal);
  if (!wrap || !listEl) return;
  wrap.classList.toggle('hidden', weighFishCart.length === 0);
  if (weighFishCart.length === 0) {
    listEl.innerHTML = '';
    return;
  }
  listEl.innerHTML = weighFishCart.map((item, idx) => `
    <div class="flex items-center justify-between gap-2 bg-white rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs">
      <div class="min-w-0">
        <p class="font-bold text-slate-900 truncate">${escapeHtml(item.name)}</p>
        <p class="text-[10px] text-slate-500 tabular-nums">${formatCurrency(item.price)} x ${item.qty} = ${formatCurrency((Number(item.price) || 0) * (Number(item.qty) || 0))}</p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" onclick="adjustWeighFishCartQty(${idx}, -1)" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer">-</button>
        <span class="w-5 text-center font-extrabold tabular-nums">${item.qty}</span>
        <button type="button" onclick="adjustWeighFishCartQty(${idx}, 1)" class="w-7 h-7 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-800 font-bold cursor-pointer">+</button>
        <button type="button" onclick="removeWeighFishCartItem(${idx})" class="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer">×</button>
      </div>
    </div>
  `).join('');
}

function addWeighFishProduct(productId) {
  const p = (appState.products || []).find((x) => String(x.id) === String(productId));
  if (!p) return;
  const rem = getProductRemainingStock(p);
  if (rem <= 0) {
    showToast(`สินค้าหมด: ${p.name}`, 'error');
    return;
  }
  const ex = weighFishCart.find((c) => c.productId === p.id);
  const nextQty = (ex ? ex.qty : 0) + 1;
  if (nextQty > rem) {
    showToast(`สต๊อก ${p.name} คงเหลือ ${rem} ${p.unit || 'ชิ้น'}`, 'error');
    return;
  }
  if (ex) {
    ex.qty = nextQty;
  } else {
    weighFishCart.push({
      productId: p.id,
      name: p.name,
      price: Number(p.price) || 0,
      cost: Number(p.cost) || 0,
      qty: 1
    });
  }
  renderWeighFishProducts();
  renderWeighFishCart();
  updateWeighFishPreview();
}

function adjustWeighFishCartQty(idx, delta) {
  const item = weighFishCart[idx];
  if (!item) return;
  const next = item.qty + delta;
  if (next <= 0) {
    weighFishCart.splice(idx, 1);
  } else {
    const p = (appState.products || []).find((x) => String(x.id) === String(item.productId));
    const rem = p ? getProductRemainingStock(p) : Infinity;
    if (delta > 0 && next > rem) {
      showToast(`สต๊อก ${item.name} คงเหลือ ${rem} ${p?.unit || 'ชิ้น'}`, 'error');
      return;
    }
    item.qty = next;
  }
  renderWeighFishProducts();
  renderWeighFishCart();
  updateWeighFishPreview();
}

function removeWeighFishCartItem(idx) {
  if (!weighFishCart[idx]) return;
  weighFishCart.splice(idx, 1);
  renderWeighFishProducts();
  renderWeighFishCart();
  updateWeighFishPreview();
}

function updateWeighFishPreview() {
  const fc = getWeighFishCalc();
  const rateEl = document.getElementById('wf-fish-rate');
  const sumEl = document.getElementById('wf-calc-summary');
  const totEl = document.getElementById('wf-total-amount');
  if (rateEl) rateEl.textContent = `ฟรี ${formatKg(fc.freeFishKgPerRod)} กก./คัน • เกิน ${formatCurrency(fc.fishPricePerKg)}/กก.`;
  if (sumEl) sumEl.textContent = `ฟรี ${formatKg(fc.freeFishKg)} กก. • เกิน ${formatKg(fc.chargedFishKg)} กก. = ${formatCurrency(fc.fishTotal)} • สินค้า ${formatCurrency(fc.orderTotal)} • ค่าคันเบ็ด ฿0`;
  if (totEl) totEl.textContent = formatCurrency(fc.grandTotal);
}

function openWeighFishModal() {
  const noteEl = document.getElementById('wf-note');
  const fwEl = document.getElementById('wf-fish-weight');
  const rcEl = document.getElementById('wf-rod-count');
  const discEl = document.getElementById('wf-discount');
  const searchEl = document.getElementById('wf-product-search');
  if (noteEl) noteEl.value = '';
  if (fwEl) fwEl.value = '0';
  if (rcEl) rcEl.value = '0';
  if (discEl) discEl.value = '0';
  if (searchEl) searchEl.value = '';
  const wfCatEl = document.getElementById('wf-product-category');
  if (wfCatEl) wfCatEl.innerHTML = `<option value="all">ทุกหมวดหมู่</option>` + (appState.categories || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  weighFishCart = [];
  weighFishTickets = [];
  renderWeighFishProducts();
  renderWeighFishCart();
  renderWeighFishTicketSummary();
  updateWeighFishPreview();
  openModal('modal-weigh-fish');
}

function adjustWeighFishWeight(delta) {
  const el = document.getElementById('wf-fish-weight');
  if (!el) return;
  el.value = String(round2(Math.max(0, (Number(el.value) || 0) + delta)));
  updateWeighFishPreview();
}

function setWeighFishWeight(val) {
  const el = document.getElementById('wf-fish-weight');
  if (!el) return;
  el.value = String(Math.max(0, Number(val) || 0));
  updateWeighFishPreview();
}

function adjustWeighFishRods(delta) {
  const el = document.getElementById('wf-rod-count');
  if (!el) return;
  el.value = String(Math.max(0, Math.floor(Number(el.value) || 0) + delta));
  updateWeighFishPreview();
}

function submitWeighFish(mode = 'instant') {
  const fc = getWeighFishCalc();
  if (fc.fishWeightKg <= 0 && weighFishCart.length === 0) {
    showToast('กรุณาระบุน้ำหนักปลาชั่งออกหรือเลือกสินค้าอย่างน้อย 1 รายการ', 'error');
    return;
  }
  const ordersSnapshot = weighFishCart.map((item) => ({
    productId: item.productId,
    name: item.name,
    price: Number(item.price) || 0,
    cost: Number(item.cost) || 0,
    qty: Number(item.qty) || 1,
    paidQty: 0,
    paid: false
  }));
  const note = (document.getElementById('wf-note')?.value || '').trim();
  const wfSelectedTickets = normalizeTicketArray(weighFishTickets);
  if (wfSelectedTickets.length > 0) {
    const todayStr = getTodayDateStr();
    const ownerMap = findTodayTicketOwnerMap(todayStr);
    let matched = null;
    for (const t of wfSelectedTickets) {
      if (ownerMap.has(t)) { matched = { ticket: t, ...ownerMap.get(t) }; break; }
    }
    if (matched) {
      let targetBill = matched.bill;
      let reopened = false;
      if (matched.status === 'paid') {
        const pIdx = appState.paidBills.findIndex((b) => b.id === targetBill.id);
        if (pIdx >= 0) {
          targetBill = appState.paidBills.splice(pIdx, 1)[0];
          // Preserve paymentLogs so already-paid items stay marked paid
          if (!Array.isArray(targetBill.paymentLogs)) targetBill.paymentLogs = [];
          delete targetBill.paidAt;
          targetBill.reopenedAt = new Date().toISOString();
          appState.activeBills.unshift(targetBill);
          reopened = true;
        }
      }
      targetBill.fishWeightKg = round2((Number(targetBill.fishWeightKg) || 0) + fc.fishWeightKg);
      if (fc.disc > 0) targetBill.discount = round2((Number(targetBill.discount) || 0) + fc.disc);
      if (ordersSnapshot.length > 0) {
        if (!Array.isArray(targetBill.orders)) targetBill.orders = [];
        ordersSnapshot.forEach((o) => targetBill.orders.push({ ...o, paidQty: 0, paid: false }));
      }
      targetBill.ticketNumbers = normalizeTicketArray([...(targetBill.ticketNumbers || []), ...wfSelectedTickets]);
      registerTodayTickets(wfSelectedTickets, todayStr);
      if (targetBill.fishCostPerKg === undefined) targetBill.fishCostPerKg = appState.settings.fishCostPerKg ?? 0;
      if (targetBill.fishPricePerKg === undefined) targetBill.fishPricePerKg = appState.settings.fishPricePerKg;
      if (targetBill.freeFishKgPerRod === undefined) targetBill.freeFishKgPerRod = appState.settings.freeFishKgPerRod;
      selectedBillId = targetBill.id;
      weighFishCart = [];
      weighFishTickets = [];
      saveState();
      closeModal('modal-weigh-fish');
      renderHeaderAndKPIs();
      renderHistory();
      setBillFilter('all');
      switchTab('bills');
      showToast(
        reopened
          ? `เปิดบิล #${targetBill.billNo} ขึ้นมาใหม่ (ตั๋ว #${matched.ticket}) และเพิ่มปลา ${formatKg(fc.fishWeightKg)} กก. เรียบร้อย`
          : `เพิ่มปลา ${formatKg(fc.fishWeightKg)} กก. เข้าบิล #${targetBill.billNo} (ตั๋ว #${matched.ticket}) เรียบร้อย`
      );
      if (mode === 'instant') {
        openCheckoutModal(targetBill.id);
      }
      return;
    }
  }
  if (mode === 'pending') {
    const billNo = String(appState.billCounter || 1).padStart(3, '0');
    appState.billCounter = (appState.billCounter || 1) + 1;
    const pendingBill = {
      id: 'unassigned-' + Date.now(),
      billNo,
      customerName: note || `ชั่งปลาออก #${billNo}`,
      spot: '',
      type: 'unassigned',
      isUnassigned: true,
      isFishWalkin: true,
      openedAt: new Date().toISOString(),
      rods: [],
      fishOnlyRodCount: fc.fishOnlyRodCount,
      orders: ordersSnapshot,
      paymentLogs: [],
      ticketNumbers: [...wfSelectedTickets],
      fishWeightKg: fc.fishWeightKg,
      discount: fc.disc
    };
    registerTodayTickets(wfSelectedTickets);
    appState.activeBills.unshift(pendingBill);
    selectedBillId = pendingBill.id;
    if (billFilter === 'rods-only' || billFilter === 'with-orders') billFilter = 'all';
    weighFishCart = [];
    weighFishTickets = [];
    saveState();
    closeModal('modal-weigh-fish');
    renderHeaderAndKPIs();
    setBillFilter(billFilter);
    switchTab('bills');
    showToast(`พักรายการไม่เปิดบิล/ชั่งปลาออก #${billNo} เรียบร้อย`);
    return;
  }
  const itemsForModal = [];
  if (fc.fishWeightKg > 0 || fc.fishOnlyRodCount > 0) {
    itemsForModal.push({
      name: `ปลาชั่งออก ${formatKg(fc.fishWeightKg)} กก. (สิทธิ์ ${fc.fishOnlyRodCount} คัน • ฟรี ${formatKg(fc.freeFishKg)} กก. • ไม่คิดค่าคันเบ็ด)`,
      qty: 1,
      price: fc.fishTotal,
      total: fc.fishTotal
    });
  }
  ordersSnapshot.forEach((item) => {
    itemsForModal.push({
      name: item.name,
      qty: item.qty,
      price: item.price,
      total: round2(item.price * item.qty)
    });
  });
  if (fc.disc > 0) {
    itemsForModal.push({ name: 'ส่วนลด', qty: 1, price: -fc.disc, total: -fc.disc });
  }
  openMidPaymentModal({
    type: 'walkin',
    title: 'ชำระเงินไม่เปิดบิล/ชั่งปลาออก',
    subtitle: note || `ปลา ${formatKg(fc.fishWeightKg)} กก. • สิทธิ์ ${fc.fishOnlyRodCount} คัน${ordersSnapshot.length > 0 ? ` • สินค้า ${ordersSnapshot.length} รายการ` : ''}`,
    items: itemsForModal,
    amount: fc.grandTotal,
    confirmLabel: 'ยืนยันรับชำระ & บันทึกบิล',
    onConfirm: (payment) => {
      const billNo = String(appState.billCounter || 1).padStart(3, '0');
      appState.billCounter = (appState.billCounter || 1) + 1;
      if (payment.isUnpaid) {
        const pendingBill = {
          id: 'unassigned-' + Date.now(),
          billNo,
          customerName: note || `ชั่งปลาออก #${billNo}`,
          spot: '',
          type: 'unassigned',
          isUnassigned: true,
          isFishWalkin: true,
          openedAt: new Date().toISOString(),
          rods: [],
          fishOnlyRodCount: fc.fishOnlyRodCount,
          orders: ordersSnapshot,
          paymentLogs: [],
          fishWeightKg: fc.fishWeightKg,
          discount: fc.disc
        };
        appState.activeBills.unshift(pendingBill);
        selectedBillId = pendingBill.id;
        if (billFilter === 'rods-only' || billFilter === 'with-orders') billFilter = 'all';
        weighFishCart = [];
        saveState();
        closeModal('modal-weigh-fish');
        renderHeaderAndKPIs();
        setBillFilter(billFilter);
        switchTab('bills');
        showToast(`บันทึกรายการไม่เปิดบิล/ชั่งปลาออก #${billNo} ไว้ในบิลที่เปิดอยู่แล้ว (ยังไม่ชำระ)`);
        return;
      }
      const paidOrders = ordersSnapshot.map((o) => ({ ...o, paidQty: o.qty, paid: true }));
      const paidFish = {
        id: 'walkin-' + Date.now(),
        billNo,
        customerName: note || 'ไม่เปิดบิล/ชั่งปลาออก',
        spot: '',
        type: 'fish-walkin',
        isWalkin: true,
        isFishWalkin: true,
        rods: [],
        fishOnlyRodCount: fc.fishOnlyRodCount,
        orders: paidOrders,
        ticketNumbers: [...wfSelectedTickets],
        fishWeightKg: fc.fishWeightKg,
        fishPricePerKg: fc.fishPricePerKg,
        fishCostPerKg: appState.settings.fishCostPerKg ?? 0,
        rodTotal: 0,
        orderTotal: fc.orderTotal,
        orderCost: fc.orderCost,
        fishTotal: fc.fishTotal,
        discount: fc.disc,
        grandTotal: fc.grandTotal,
        paidAt: payment.paidAt || new Date().toISOString(),
        paymentMethod: payment.paymentMethod,
        cashReceived: payment.cashReceived,
        change: payment.change,
        slipImageUrl: payment.slipImageUrl || ''
      };
      appState.paidBills.unshift(paidFish);
      if (paidOrders.length > 0 && typeof applyBillSalesToStock === 'function') {
        applyBillSalesToStock(paidFish);
      }
      registerTodayTickets(wfSelectedTickets);
      weighFishCart = [];
      weighFishTickets = [];
      saveState();
      closeModal('modal-weigh-fish');
      renderHeaderAndKPIs();
      showToast(`รับชำระไม่เปิดบิล/ชั่งปลาออก ${formatCurrency(fc.grandTotal)} (#${billNo}) เรียบร้อย`);
      if (typeof triggerAutoPrintIfEnabled === 'function') triggerAutoPrintIfEnabled(paidFish);
    }
  });
}

function submitOrderPicker(actionMode = 'default') {
  if (orderPickerCart.length === 0) {
    showToast('กรุณาเลือกสินค้าอย่างน้อย 1 รายการ', 'error');
    return;
  }
  if (orderPickerMode === 'checkout-extra') {
    orderPickerCart.forEach((item) => {
      const ex = item.productId ? checkoutExtraItems.find((o) => o.productId === item.productId) : null;
      if (ex) ex.qty += item.qty;
      else checkoutExtraItems.push({ ...item });
    });
    closeModal('modal-order-picker');
    renderCheckoutExtraItems();
    updateCheckoutTotals();
    showToast('เพิ่มสินค้าตกหล่นเข้าหน้าปิดบิลแล้ว');
    return;
  }
  if (orderPickerMode === 'bill') {
    const bill = (appState.activeBills || []).find((b) => b.id === orderPickerBillId);
    if (!bill) return;
    const cartSnapshot = orderPickerCart.map((i) => ({ ...i }));
    const totalAmt = round2(cartSnapshot.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0));
    openMidPaymentModal({
      type: 'order',
      title: `ชำระเงินค่าสินค้าเพิ่ม (บิล #${bill.billNo})`,
      subtitle: `${bill.customerName}${bill.spot ? ` • ${bill.spot}` : ''}`,
      items: cartSnapshot.map((i) => ({ name: i.name, qty: i.qty, price: i.price, total: round2((Number(i.price) || 0) * (Number(i.qty) || 0)) })),
      amount: totalAmt,
      confirmLabel: 'ยืนยันรับชำระ & บันทึกเข้าบิล',
      onConfirm: (payment) => {
        bill.orders = bill.orders || [];
        cartSnapshot.forEach((item) => {
          const addQty = Number(item.qty) || 0;
          const ex = item.productId ? bill.orders.find((o) => o.productId === item.productId) : null;
          if (ex) {
            ex.qty = (Number(ex.qty) || 0) + addQty;
            if (!payment.isUnpaid) {
              ex.paidQty = (Number(ex.paidQty) || 0) + addQty;
              if (ex.paidQty >= ex.qty) ex.paid = true;
            } else {
              ex.paid = false;
            }
          } else {
            bill.orders.push({
              ...item,
              paidQty: payment.isUnpaid ? 0 : addQty,
              paid: !payment.isUnpaid
            });
          }
        });
        if (!payment.isUnpaid) {
          bill.paymentLogs = bill.paymentLogs || [];
          bill.paymentLogs.push({
            id: 'pay-' + Date.now(),
            type: 'order',
            label: `สั่งสินค้าเพิ่ม (${cartSnapshot.reduce((s, i) => s + (Number(i.qty) || 0), 0)} ชิ้น)`,
            ...payment
          });
        }
        saveState();
        closeModal('modal-order-picker');
        renderHeaderAndKPIs();
        renderBillsList();
        showToast(payment.isUnpaid
          ? `เพิ่มสินค้าเข้าบิล #${bill.billNo} แล้ว (ยังไม่ชำระ)`
          : `รับชำระ ${formatCurrency(totalAmt)} และเพิ่มสินค้าเข้าบิล #${bill.billNo} เรียบร้อย`);
      }
    });
    return;
  }

  const note = (document.getElementById('op-walkin-note').value || '').trim();
  const opSelectedTickets = normalizeTicketArray(walkinOrderTickets);
  if (opSelectedTickets.length > 0) {
    const todayStr = getTodayDateStr();
    const ownerMap = findTodayTicketOwnerMap(todayStr);
    let matched = null;
    for (const t of opSelectedTickets) {
      if (ownerMap.has(t)) { matched = { ticket: t, ...ownerMap.get(t) }; break; }
    }
    if (matched) {
      let targetBill = matched.bill;
      let reopened = false;
      if (matched.status === 'paid') {
        const pIdx = appState.paidBills.findIndex((b) => b.id === targetBill.id);
        if (pIdx >= 0) {
          targetBill = appState.paidBills.splice(pIdx, 1)[0];
          if (!Array.isArray(targetBill.paymentLogs)) targetBill.paymentLogs = [];
          delete targetBill.paidAt;
          targetBill.reopenedAt = new Date().toISOString();
          appState.activeBills.unshift(targetBill);
          reopened = true;
        }
      }
      targetBill.orders = targetBill.orders || [];
      orderPickerCart.forEach((item) => {
        const addQty = Number(item.qty) || 0;
        const ex = item.productId ? targetBill.orders.find((o) => o.productId === item.productId) : null;
        if (ex) {
          ex.qty = (Number(ex.qty) || 0) + addQty;
          ex.paid = false;
        } else {
          targetBill.orders.push({ ...item, paidQty: 0, paid: false });
        }
      });
      const discAdd = walkinSaveMode === 'instant' ? Math.max(0, Number(document.getElementById('op-walkin-discount')?.value) || 0) : 0;
      if (discAdd > 0) targetBill.discount = round2((Number(targetBill.discount) || 0) + discAdd);
      targetBill.ticketNumbers = normalizeTicketArray([...(targetBill.ticketNumbers || []), ...opSelectedTickets]);
      registerTodayTickets(opSelectedTickets, todayStr);
      selectedBillId = targetBill.id;
      walkinOrderTickets = [];
      saveState();
      closeModal('modal-order-picker');
      renderHeaderAndKPIs();
      renderHistory();
      setBillFilter('all');
      switchTab('bills');
      const totalQty = orderPickerCart.reduce((s, i) => s + (Number(i.qty) || 0), 0);
      const leaveUnpaid = actionMode === 'reopen_unpaid' || walkinSaveMode === 'pending';
      showToast(
        reopened
          ? `เปิดบิล #${targetBill.billNo} ขึ้นมาใหม่ (ตั๋ว #${matched.ticket}) และเพิ่มสินค้า ${totalQty} ชิ้น${leaveUnpaid ? ' (ยังไม่ชำระ)' : ''}`
          : `เพิ่มสินค้า ${totalQty} ชิ้นเข้าบิล #${targetBill.billNo} (ตั๋ว #${matched.ticket})${leaveUnpaid ? ' (ยังไม่ชำระ)' : ' เรียบร้อย'}`
      );
      if (!leaveUnpaid) {
        openCheckoutModal(targetBill.id);
      }
      return;
    }
  }
  if (walkinSaveMode === 'pending') {
    const billNo = String(appState.billCounter || 1).padStart(3, '0');
    appState.billCounter = (appState.billCounter || 1) + 1;
    const pendingBill = {
      id: 'unassigned-' + Date.now(),
      billNo,
      customerName: note || `รอระบุบิล #${billNo}`,
      spot: '',
      type: 'unassigned',
      isUnassigned: true,
      openedAt: new Date().toISOString(),
      rods: [],
      orders: orderPickerCart.map((i) => ({ ...i })),
      ticketNumbers: [...opSelectedTickets],
      fishWeightKg: 0,
      discount: 0
    };
    registerTodayTickets(opSelectedTickets);
    walkinOrderTickets = [];
    appState.activeBills.unshift(pendingBill);
    selectedBillId = pendingBill.id;
    if (billFilter === 'rods-only') billFilter = 'all';
    saveState();
    closeModal('modal-order-picker');
    renderHeaderAndKPIs();
    setBillFilter(billFilter);
    switchTab('bills');
    showToast('พักรายการไว้ใน รอระบุบิล เรียบร้อย');
  } else {
    const cartSnapshot = orderPickerCart.map((i) => ({ ...i }));
    const subtotal = round2(cartSnapshot.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0));
    const disc = Math.max(0, Number(document.getElementById('op-walkin-discount').value) || 0);
    const total = round2(Math.max(0, subtotal - disc));
    const itemsForModal = cartSnapshot.map((i) => ({
      name: i.name,
      qty: i.qty,
      price: i.price,
      total: round2((Number(i.price) || 0) * (Number(i.qty) || 0))
    }));
    if (disc > 0) {
      itemsForModal.push({ name: 'ส่วนลด', qty: 1, price: -disc, total: -disc });
    }
    openMidPaymentModal({
      type: 'walkin',
      title: 'ชำระเงินขายหน้าร้าน (ไม่ระบุบิล)',
      subtitle: note || 'ลูกค้าไม่เปิดบิล',
      items: itemsForModal,
      amount: total,
      confirmLabel: 'ยืนยันรับชำระ & บันทึกบิล',
      onConfirm: (payment) => {
        const billNo = String(appState.billCounter || 1).padStart(3, '0');
        appState.billCounter = (appState.billCounter || 1) + 1;
        if (payment.isUnpaid) {
          const pendingBill = {
            id: 'unassigned-' + Date.now(),
            billNo,
            customerName: note || `รอระบุบิล #${billNo}`,
            spot: '',
            type: 'unassigned',
            isUnassigned: true,
            openedAt: new Date().toISOString(),
            rods: [],
            orders: cartSnapshot.map((i) => ({ ...i, paidQty: 0, paid: false })),
            paymentLogs: [],
            ticketNumbers: [...opSelectedTickets],
            fishWeightKg: 0,
            discount: disc
          };
          registerTodayTickets(opSelectedTickets);
          walkinOrderTickets = [];
          appState.activeBills.unshift(pendingBill);
          selectedBillId = pendingBill.id;
          if (billFilter === 'rods-only') billFilter = 'all';
          saveState();
          closeModal('modal-order-picker');
          renderHeaderAndKPIs();
          setBillFilter(billFilter);
          switchTab('bills');
          showToast(`บันทึกสินค้าไม่ระบุบิล #${billNo} ไว้ในบิลที่เปิดอยู่แล้ว (ยังไม่ชำระ)`);
          return;
        }
        const paidWalkin = {
          id: 'walkin-' + Date.now(),
          billNo,
          customerName: note || 'ลูกค้าไม่เปิดบิล (ขายหน้าร้าน)',
          spot: '',
          type: 'walkin',
          isWalkin: true,
          rods: [],
          orders: cartSnapshot.map((i) => ({ ...i, paidQty: Number(i.qty) || 0, paid: true })),
          ticketNumbers: [...opSelectedTickets],
          fishWeightKg: 0,
          rodTotal: 0,
          orderTotal: subtotal,
          orderCost: round2(cartSnapshot.reduce((s, i) => s + (Math.max(0, Number(i.cost) || 0)) * (Number(i.qty) || 0), 0)),
          fishTotal: 0,
          discount: disc,
          grandTotal: total,
          paidAt: payment.paidAt || new Date().toISOString(),
          paymentMethod: payment.paymentMethod,
          cashReceived: payment.cashReceived,
          change: payment.change,
          slipImageUrl: payment.slipImageUrl || ''
        };
        appState.paidBills.unshift(paidWalkin);
        if (typeof applyBillSalesToStock === 'function') applyBillSalesToStock(paidWalkin);
        registerTodayTickets(opSelectedTickets);
        walkinOrderTickets = [];
        saveState();
        closeModal('modal-order-picker');
        renderHeaderAndKPIs();
        showToast(`รับชำระ ${formatCurrency(total)} และบันทึกขายหน้าร้าน #${billNo} เรียบร้อย`);
        if (typeof triggerAutoPrintIfEnabled === 'function') triggerAutoPrintIfEnabled(paidWalkin);
      }
    });
  }
}

// ย้ายบิลรอระบุบิล
function openAssignBillModal(sourceBillId) {
  const src = (appState.activeBills || []).find((b) => b.id === sourceBillId);
  const targets = (appState.activeBills || []).filter((b) => b.id !== sourceBillId && !(b.isUnassigned || b.type === 'unassigned'));
  if (!src) return;
  document.getElementById('ab-subtitle').textContent = `ย้ายรายการจากบิล #${src.billNo}`;
  const parts = [];
  if ((src.orders || []).length) parts.push((src.orders || []).map((o) => `${o.name} x${o.qty}`).join(', '));
  if ((Number(src.fishWeightKg) || 0) > 0) parts.push(`ปลาชั่งออก ${formatKg(src.fishWeightKg)} กก.`);
  if ((Number(src.discount) || 0) > 0) parts.push(`ส่วนลด ${formatCurrency(src.discount)}`);
  document.getElementById('ab-source-summary').textContent = parts.join(' • ') || 'ไม่มีรายการสินค้า';
  const targetList = document.getElementById('ab-target-list');
  targetList.innerHTML = targets.length === 0
    ? '<p class="text-xs text-slate-400 text-center py-4">ไม่มีบิลลูกค้าที่เปิดอยู่ให้ย้ายเข้า</p>'
    : targets.map((tBill) => `
      <button type="button" onclick="confirmAssignBill('${src.id}', '${tBill.id}')" class="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-indigo-500 cursor-pointer flex items-center justify-between">
        <div><p class="text-sm font-bold">#${escapeHtml(tBill.billNo)} • ${escapeHtml(tBill.customerName)}</p><p class="text-xs text-slate-500">${escapeHtml(tBill.spot || 'ไม่ระบุซุ้ม')}</p></div>
        <span class="text-xs font-bold text-indigo-700">ย้ายเข้าบิลนี้ →</span>
      </button>
    `).join('');
  openModal('modal-assign-bill');
}

function confirmAssignBill(sourceBillId, targetBillId) {
  const srcIdx = (appState.activeBills || []).findIndex((b) => b.id === sourceBillId);
  const target = (appState.activeBills || []).find((b) => b.id === targetBillId);
  if (srcIdx === -1 || !target) return;
  const src = appState.activeBills[srcIdx];
  target.orders = target.orders || [];
  (src.orders || []).forEach((item) => {
    const ex = item.productId ? target.orders.find((o) => o.productId === item.productId) : null;
    if (ex) ex.qty += Number(item.qty) || 1;
    else target.orders.push({ ...item });
  });
  if ((Number(src.fishWeightKg) || 0) > 0) {
    target.fishWeightKg = round2((Number(target.fishWeightKg) || 0) + (Number(src.fishWeightKg) || 0));
  }
  if ((Number(src.discount) || 0) > 0) {
    target.discount = round2((Number(target.discount) || 0) + (Number(src.discount) || 0));
  }
  appState.activeBills.splice(srcIdx, 1);
  selectedBillId = target.id;
  if (billFilter === 'unassigned' && !(appState.activeBills || []).some((b) => b.isUnassigned || b.type === 'unassigned')) billFilter = 'all';
  saveState();
  closeModal('modal-assign-bill');
  renderHeaderAndKPIs();
  setBillFilter(billFilter);
  showToast(`ย้ายรายการเข้าบิล #${target.billNo} เรียบร้อย`);
}

function reopenPaidBill(billId) {
  const id = String(billId || '').trim();
  if (!id) return;
  const pIdx = (appState.paidBills || []).findIndex((b) => String(b.id) === id);
  if (pIdx < 0) {
    showToast('ไม่พบบิลนี้ในรายการวันนี้');
    return;
  }
  const bill = appState.paidBills[pIdx];
  if (bill.fromSheet || bill.voided || toLocalDateStr(bill.paidAt) !== getTodayDateStr()) {
    showToast('เปิดบิลอีกครั้งได้เฉพาะบิลของวันนี้ที่ยังไม่ถูกยกเลิก');
    return;
  }
  openConfirmDialog(
    'เปิดบิลอีกครั้ง',
    `ต้องการย้ายบิล #${bill.billNo || '-'} (${bill.customerName || 'ลูกค้า'}) กลับไปหน้าบิลที่เปิดอยู่หรือไม่? ประวัติการชำระเดิมจะยังคงอยู่ครบ`,
    () => {
      const idxNow = (appState.paidBills || []).findIndex((b) => String(b.id) === id);
      if (idxNow < 0) return;
      const targetBill = appState.paidBills.splice(idxNow, 1)[0];
      if (!Array.isArray(targetBill.paymentLogs)) targetBill.paymentLogs = [];
      delete targetBill.paidAt;
      targetBill.reopenedAt = new Date().toISOString();
      if (!Array.isArray(appState.activeBills)) appState.activeBills = [];
      appState.activeBills.unshift(targetBill);
      saveState();
      closeModal('modal-paid-bill-detail');
      renderHeaderAndKPIs();
      renderHistory();
      if (typeof setBillFilter === 'function') setBillFilter('all');
      switchTab('bills');
      selectedBillId = targetBill.id;
      if (typeof renderBillsList === 'function') renderBillsList();
      if (typeof renderActiveBillDetail === 'function') renderActiveBillDetail();
      showToast(`เปิดบิล #${targetBill.billNo || '-'} อีกครั้งเรียบร้อย`);
    },
    '🔄 เปิดบิลอีกครั้ง',
    false
  );
}