// รายจ่าย & เติมสต๊อก
const EXPENSE_GROUPS = ['รายจ่ายประจำวัน', 'ลงทุน/ต่อเติมร้าน', 'ซื้อของมาขายเพิ่ม'];

function suggestExpenseGroupByCategory(category) {
  const c = String(category || '').trim();
  if (/ซื้อเหยื่อ|ซื้อเครื่องดื่ม|ซื้ออุปกรณ์ตกปลา|เติมสต๊อก/.test(c)) return 'ซื้อของมาขายเพิ่ม';
  if (/ต่อเติม|ติดตั้งถาวร|อุปกรณ์ใช้ระยะยาว/.test(c)) return 'ลงทุน/ต่อเติมร้าน';
  return 'รายจ่ายประจำวัน';
}

function getExpenseGroupBadgeClass(group) {
  const g = String(group || 'รายจ่ายประจำวัน').trim();
  if (g === 'ลงทุน/ต่อเติมร้าน') return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  if (g === 'ซื้อของมาขายเพิ่ม') return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

function onExpenseCategoryChange() {
  const catSel = document.getElementById('exp-category');
  const groupSel = document.getElementById('exp-group');
  if (catSel && groupSel) {
    groupSel.value = suggestExpenseGroupByCategory(catSel.value);
  }
}

function openExpenseModal() {
  renderExpenseCategoryOptions();
  document.getElementById('exp-date').value = getTodayDateStr();
  document.getElementById('exp-title').value = '';
  document.getElementById('exp-amount').value = '';
  document.getElementById('exp-note').value = '';
  onExpenseCategoryChange();
  removeExpenseImageDraft();
  openModal('modal-expense');
}

function handleExpenseImageSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxW = 900;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      expenseImageDraft = { dataUrl, mimeType: 'image/jpeg' };
      document.getElementById('exp-image-preview').src = dataUrl;
      document.getElementById('exp-image-preview-wrap').classList.remove('hidden');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function removeExpenseImageDraft() {
  expenseImageDraft = null;
  document.getElementById('exp-image-preview').removeAttribute('src');
  document.getElementById('exp-image-preview-wrap').classList.add('hidden');
}

let isSavingExpense = false;
let isSyncingAllExpenses = false;
const inFlightExpenseSyncIds = new Set();

async function saveExpense() {
  if (isSavingExpense) return;
  const title = (document.getElementById('exp-title').value || '').trim();
  const amount = Math.max(0, Number(document.getElementById('exp-amount').value) || 0);
  if (!title || amount <= 0) { showToast('กรอกรายการและจำนวนเงินให้ครบ', 'error'); return; }
  isSavingExpense = true;
  const btn = document.getElementById('exp-save-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'กำลังบันทึก...'; }
  try {
    const exp = {
      id: 'exp-' + Date.now(),
      date: document.getElementById('exp-date').value || getTodayDateStr(),
      category: document.getElementById('exp-category').value,
      expenseGroup: document.getElementById('exp-group')?.value || suggestExpenseGroupByCategory(document.getElementById('exp-category').value),
      title,
      amount,
      paymentMethod: document.getElementById('exp-payment-method').value,
      note: (document.getElementById('exp-note').value || '').trim(),
      imageDataUrl: expenseImageDraft?.dataUrl || '',
      imageMimeType: expenseImageDraft?.mimeType || 'image/jpeg',
      synced: false
    };
    appState.expenses.unshift(exp);
    saveState();
    closeModal('modal-expense');
    renderHeaderAndKPIs();
    renderExpenses();
    if (appState.settings.webhookUrl) await syncExpenseToSheet(exp.id);
    else showToast('บันทึกรายจ่ายแล้ว (ยังไม่ได้ตั้งค่าลิงก์ Google Sheet)');
  } finally {
    isSavingExpense = false;
    if (btn) { btn.disabled = false; btn.textContent = 'บันทึกรายจ่าย'; }
  }
}

async function syncExpenseToSheet(expId) {
  const url = appState.settings.webhookUrl;
  const exp = (appState.expenses || []).find((e) => e.id === expId);
  if (!url || !exp) return false;
  if (inFlightExpenseSyncIds.has(expId)) return false;
  inFlightExpenseSyncIds.add(expId);
  try {
    const res = await apiPost(url, {
        action: 'expense',
        expense: {
          id: exp.id,
          date: exp.date,
          time: exp.createdAt ? formatTimeTH(exp.createdAt) : formatTimeTH(new Date().toISOString()),
          category: exp.category,
          expenseGroup: exp.expenseGroup || suggestExpenseGroupByCategory(exp.category),
          title: exp.title,
          amount: exp.amount,
          paymentMethodLabel: paymentMethodLabel(exp.paymentMethod),
          note: exp.note,
          imageBase64: exp.imageDataUrl,
          imageMimeType: exp.imageMimeType
        }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'ซิงก์ไม่สำเร็จ');
    exp.synced = true;
    exp.driveUrl = json.fileUrl || exp.driveUrl || '';
    if (json.imageUrl) {
      exp.imageUrl = json.imageUrl;
      exp.imageDataUrl = '';
    }
    saveState();
    renderHeaderAndKPIs();
    renderExpenses();
    if (typeof loadTodayKpiFromSheet === 'function') loadTodayKpiFromSheet(false);
    showToast(json.duplicate ? 'รายการนี้ถูกซิงก์ไปแล้ว' : 'ซิงก์รายจ่าย & ภาพบิลเข้า Google Sheet แล้ว');
    return true;
  } catch (e) {
    console.error(e);
    showToast('ซิงก์รายจ่ายไม่สำเร็จ: ' + e.message, 'error');
    return false;
  } finally {
    inFlightExpenseSyncIds.delete(expId);
  }
}

async function syncAllPendingExpenses() {
  if (isSyncingAllExpenses) return;
  if (!appState.settings.webhookUrl) {
    showToast('กรุณาตั้งค่าลิงก์ Google Apps Script ก่อน', 'error');
    return;
  }
  const pending = (appState.expenses || []).filter((e) => !e.synced && !inFlightExpenseSyncIds.has(e.id));
  if (pending.length === 0) {
    showToast('ไม่มีรายการรายจ่ายที่รอซิงก์');
    return;
  }
  isSyncingAllExpenses = true;
  try {
    let okCount = 0;
    for (const e of pending) {
      if (await syncExpenseToSheet(e.id)) okCount++;
    }
    showToast(`ซิงก์สำเร็จ ${okCount}/${pending.length} รายการ`, okCount === pending.length ? 'success' : 'error');
  } finally {
    isSyncingAllExpenses = false;
  }
}

function getFilteredExpenses() {
  const catQ = document.getElementById('exp-category-filter')?.value || 'all';
  const searchQ = (document.getElementById('exp-search-input')?.value || '').trim().toLowerCase();
  return (appState.expenses || []).filter((e) => {
    if (catQ !== 'all' && e.category !== catQ) return false;
    if (searchQ && !`${e.title} ${e.note || ''} ${e.category}`.toLowerCase().includes(searchQ)) return false;
    return true;
  });
}

function renderExpenseCategoryOptions() {
  const cats = (appState.expenseCategories && appState.expenseCategories.length)
    ? appState.expenseCategories
    : structuredClone(DEFAULT_STATE.expenseCategories);
  const filterSel = document.getElementById('exp-category-filter');
  if (filterSel) {
    const prev = filterSel.value || 'all';
    filterSel.innerHTML = `<option value="all">ทุกหมวดหมู่</option>` + cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    filterSel.value = (prev === 'all' || cats.includes(prev)) ? prev : 'all';
  }
  const formSel = document.getElementById('exp-category');
  if (formSel) {
    const prev = formSel.value;
    formSel.innerHTML = cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    formSel.value = cats.includes(prev) ? prev : cats[0];
  }
}

function renderExpenses() {
  renderExpenseCategoryOptions();
  const today = getTodayDateStr();
  const all = appState.expenses || [];
  const filtered = getFilteredExpenses();
  const { todayExpenses } = getSyncedTodayTotals();
  document.getElementById('exp-today-total').textContent = formatCurrency(todayExpenses);
  const catQ = document.getElementById('exp-category-filter')?.value || 'all';
  const searchQ = (document.getElementById('exp-search-input')?.value || '').trim();
  let totalDisplay = round2(
    filtered.filter((e) => e.date === today && e.synced).reduce((s, e) => s + (Number(e.amount) || 0), 0)
  );
  if (catQ === 'all' && !searchQ && sheetTodayKpi && sheetTodayKpi.date === today) {
    const sheetExpIds = new Set((sheetTodayKpi.expenseIds || []).map((id) => String(id || '').trim()).filter(Boolean));
    const sheetExpSum = Number(sheetTodayKpi.totalExpenses) || 0;
    const localTodaySyncedSum = round2(
      all.filter((e) => e.date === today && e.synced).reduce((s, e) => s + (Number(e.amount) || 0), 0)
    );
    const localTodaySyncedNotInSheet = all
      .filter((e) => e.date === today && e.synced && (!e.id || !sheetExpIds.has(String(e.id).trim())))
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    totalDisplay = (sheetExpSum === 0 && sheetExpIds.size > 0 && localTodaySyncedSum > 0)
      ? localTodaySyncedSum
      : round2(sheetExpSum + localTodaySyncedNotInSheet);
  }
  document.getElementById('exp-filtered-total').textContent = formatCurrency(totalDisplay);
  const syncedCount = all.filter((e) => e.synced).length;
  const clearExpBtn = document.getElementById('btn-clear-synced-expenses');
  if (clearExpBtn) {
    clearExpBtn.disabled = syncedCount === 0;
    clearExpBtn.classList.toggle('opacity-50', syncedCount === 0);
    clearExpBtn.classList.toggle('cursor-not-allowed', syncedCount === 0);
  }
  document.getElementById('exp-pending-count').textContent = `${all.filter((e) => !e.synced).length} รายการ`;

  if (typeof renderStockTable === 'function') renderStockTable();
  document.getElementById('expenses-list').innerHTML = filtered.length === 0
    ? '<div class="col-span-2 bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">ยังไม่มีรายการรายจ่าย</div>'
    : filtered.map((e) => `
      <div class="bg-white rounded-2xl border border-slate-200 p-3.5 flex gap-3">
        ${(e.imageUrl || e.imageDataUrl) ? `<img src="${escapeHtml(normalizeDriveImageUrl(e.imageUrl || e.imageDataUrl))}" alt="บิล" class="w-16 h-16 rounded-xl object-cover shrink-0 border" />` : ''}
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
              <span class="px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold ${getExpenseGroupBadgeClass(e.expenseGroup)}">${escapeHtml(e.expenseGroup || 'รายจ่ายประจำวัน')}</span>
              <span class="text-[11px] font-bold text-slate-500">${escapeHtml(e.category)} • ${e.date}</span>
            </div>
            <span class="text-sm font-extrabold text-slate-900 tabular-nums">${formatCurrency(e.amount)}</span>
          </div>
          <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(e.title)}</p>
          <div class="flex items-center justify-between mt-1.5">
            <span class="text-[11px] ${e.synced ? 'text-emerald-600' : 'text-amber-600'} font-bold">${e.synced ? 'ซิงก์ Sheet แล้ว' : 'รอซิงก์'}</span>
            ${e.driveUrl ? `<a href="${escapeHtml(e.driveUrl)}" target="_blank" class="text-[11px] text-sky-600 underline">เปิดรูปใน Drive</a>` : ''}
          </div>
        </div>
      </div>
    `).join('');
}

function autoClearOldSyncedExpenses(options = {}) {
  const { silent = false, skipSave = false } = options;
  if (!appState) return 0;
  const today = getTodayDateStr();
  const all = Array.isArray(appState.expenses) ? appState.expenses : [];
  const toRemove = all.filter((e) => e && e.synced && e.date && String(e.date).trim() < today);
  if (toRemove.length === 0) {
    if (appState.lastExpenseAutoClearDate !== today) {
      appState.lastExpenseAutoClearDate = today;
      if (!skipSave) saveState(true);
    }
    return 0;
  }
  appState.expenses = all.filter((e) => !(e && e.synced && e.date && String(e.date).trim() < today));
  appState.lastExpenseAutoClearDate = today;
  if (!skipSave) saveState();
  if (typeof renderHeaderAndKPIs === 'function') renderHeaderAndKPIs();
  if (typeof renderExpenses === 'function') renderExpenses();
  if (!silent && typeof showToast === 'function') {
    showToast(`เริ่มต้นวันใหม่: เคลียร์ประวัติรายจ่ายที่ซิงก์แล้วของวันก่อนหน้า ${toRemove.length} รายการ`);
  }
  return toRemove.length;
}

function clearSyncedExpenses() {
  const all = appState.expenses || [];
  const syncedCount = all.filter((e) => e.synced).length;
  const pendingCount = all.length - syncedCount;
  if (syncedCount === 0) {
    showToast('ไม่มีรายการรายจ่ายที่ซิงก์แล้วให้เคลียร์');
    return;
  }
  const keepNote = pendingCount > 0 ? ` และเก็บรายการรอซิงก์ ${pendingCount} รายการไว้ตามเดิม` : '';
  openConfirmDialog(
    'ยืนยันเคลียร์ประวัติรายจ่าย',
    `ล้างรายการรายจ่ายที่ซิงก์เข้า Sheet แล้ว ${syncedCount} รายการออกจากหน้าเว็บ? (ข้อมูลใน Google Sheet จะไม่ถูกลบ${keepNote})`,
    () => {
      appState.expenses = all.filter((e) => !e.synced);
      saveState();
      renderHeaderAndKPIs();
      renderExpenses();
      showToast(`เคลียร์ประวัติรายจ่ายที่ซิงก์แล้ว ${syncedCount} รายการ`);
    },
    'เคลียร์ประวัติ',
    true
  );
}

function downloadExpensesCsv() {
  const header = 'รหัส,วันที่,กลุ่มรายจ่าย,หมวดหมู่,รายการ,จำนวนเงิน,ช่องทาง,สถานะซิงก์,ลิงก์รูป';
  const body = getFilteredExpenses().map((e) => [e.id, e.date, e.expenseGroup || 'รายจ่ายประจำวัน', e.category, e.title, e.amount, paymentMethodLabel(e.paymentMethod), e.synced ? 'synced' : 'pending', e.driveUrl || ''].map(csvCell).join(',')).join('\n');
  triggerDownload('\uFEFF' + header + '\n' + body, `expenses_${getTodayDateStr()}.csv`);
}