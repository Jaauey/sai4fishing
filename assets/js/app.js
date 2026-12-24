const STORAGE_KEY = 'fishing_pond_pos_v1';
const DEFAULT_STATE = {
  settings: {
    pondName: 'บ่อตกปลาสาย 4 ฟิชชิ่ง',
    fishPricePerKg: 70,
    fishCostPerKg: 0,
    freeFishKgPerRod: 1,
    webhookUrl: 'https://script.google.com/macros/s/AKfycbwvB7F66EBvbs4rlx-B3ixsAVxSa-_VP3o-nkymcMXMxeb-lkvZ5tTU2IUSAHEEVtD_hQ/exec'
  },
  rodTypes: [
    { id: 'rod-normal', name: 'คันเบ็ดปกติ', price: 150 },
    { id: 'rod-vip', name: 'คันเบ็ด VIP', price: 250 },
    { id: 'rod-rent', name: 'เช่าชุดเบ็ด', price: 100 }
  ],
  categories: ['เหยื่อตกปลา', 'อาหาร', 'เครื่องดื่ม', 'อื่นๆ'],
  expenseCategories: ['เติมสต๊อกเหยื่อ/อาหาร', 'เครื่องดื่ม/ของชำ', 'ปล่อยปลา/พันธุ์ปลา', 'ค่าน้ำ/ค่าไฟ/ซ่อมบำรุง', 'อื่นๆ'],
  products: [
    { id: 'p-1', name: 'รำหอมสูตรบ่อ', category: 'เหยื่อตกปลา', cost: 0, price: 30, image: '' },
    { id: 'p-2', name: 'ขนมปังปั่น', category: 'เหยื่อตกปลา', cost: 0, price: 25, image: '' },
    { id: 'p-3', name: 'ข้าวกะเพราไข่ดาว', category: 'อาหาร', cost: 0, price: 65, image: '' },
    { id: 'p-4', name: 'น้ำเปล่า', category: 'เครื่องดื่ม', cost: 0, price: 15, image: '' },
    { id: 'p-5', name: 'เบียร์กระป๋อง', category: 'เครื่องดื่ม', cost: 0, price: 60, image: '' }
  ],
  activeBills: [],
  paidBills: [],
  expenses: [],
  closePondHistory: [],
  billCounter: 1,
  lastExpenseAutoClearDate: '',
  ticketRegistry: {}
};

let appState = null;
let selectedBillId = null;
let billFilter = 'all';
let catalogCategoryFilter = 'all';
let categoryManagerMode = 'product';
let driveSyncTimer = null;
let isDriveSyncing = false;
let orderPickerMode = 'bill';
let orderPickerBillId = null;
let orderPickerCart = [];
let walkinSaveMode = 'instant';
let walkinCashEdited = false;
let checkoutBillId = null;
let checkoutPaymentMethod = 'cash';
let checkoutCashEdited = false;
let checkoutExtraItems = [];
let midPaymentContext = null;
let midPaymentMethod = 'cash';
let midPaymentSlipUrl = '';
let checkoutSlipUrl = '';
let midPaymentSlipUploadPromise = null;
let checkoutSlipUploadPromise = null;
let sheetHistoryBills = [];
let sheetHistorySummary = null;
let sheetHistoryActive = false;
let sheetHistoryDate = '';
let stockSheetHistoryActive = false;
let stockSheetHistoryDate = '';
let stockSheetHistoryItems = [];
let expenseImageDraft = null;
let productImageDraft = '';
let newBillRodDraft = {};
let newBillOrderCart = [];

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function formatCurrency(n) { return '฿' + (Number(n) || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 }); }
function formatKg(n) { return (Number(n) || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 }); }
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function normalizeDriveImageUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) return s;
  const mFile = s.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  if (mFile && mFile[1]) return `https://drive.google.com/thumbnail?id=${mFile[1]}&sz=w600`;
  const mId = s.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([^&#]+)/i);
  if (mId && mId[1]) return `https://drive.google.com/thumbnail?id=${mId[1]}&sz=w600`;
  return s;
}

function csvCell(v) {
  const s = String(v ?? '').replace(/"/g, '""');
  return /[",\n\r]/.test(s) ? `"${s}"` : s;
}
function getTodayDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function getYesterdayDateStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function toLocalDateStr(iso) {
  const d = new Date(iso || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function formatTimeTH(iso) {
  if (!iso) return '--:--';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '--:--' : d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
}
function formatDuration(startIso, endIso) {
  if (!startIso) return '';
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '';
  const totalMins = Math.max(0, Math.floor((end - start) / 60000));
  if (totalMins < 1) return 'ไม่ถึง 1 นาที';
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours === 0) return `${mins} นาที`;
  if (mins === 0) return `${hours} ชม.`;
  return `${hours} ชม. ${mins} นาที`;
}
function paymentMethodLabel(m) {
  return m === 'transfer' ? 'โอนเงิน/QR' : m === 'other' ? 'อื่นๆ' : m === 'unpaid' ? 'ยังไม่ชำระ (ค้างชำระ)' : 'เงินสด';
}

function showToast(msg, type = 'success') {
  const wrap = document.getElementById('toast-container');
  if (!wrap) return;
  const el = document.createElement('div');
  const color = type === 'error' ? 'bg-rose-600' : 'bg-slate-900';
  el.className = `${color} text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }
let pendingConfirmAction = null;
function openConfirmDialog(title, message, onConfirm, okLabel = 'ยืนยันลบ', isDanger = true) {
  pendingConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;
  document.getElementById('cfm-title').textContent = title || 'ยืนยันการดำเนินการ';
  document.getElementById('cfm-message').textContent = message || '';
  const okBtn = document.getElementById('cfm-ok-btn');
  okBtn.textContent = okLabel;
  okBtn.className = `px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${
    isDanger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-brand-600 hover:bg-brand-700'
  }`;
  openModal('modal-confirm');
}
function closeConfirmDialog() {
  pendingConfirmAction = null;
  closeModal('modal-confirm');
}
function executeConfirmDialog() {
  const fn = pendingConfirmAction;
  pendingConfirmAction = null;
  closeModal('modal-confirm');
  if (fn) fn();
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}), pondName: (!parsed.settings?.pondName || parsed.settings.pondName === 'บ่อตกปลาสุขใจ') ? DEFAULT_STATE.settings.pondName : parsed.settings.pondName, webhookUrl: ((parsed.settings?.webhookUrl || '').trim() && !parsed.settings.webhookUrl.includes('AKfycbwnm-QmD0o61AzoXJybydxw5Gzpe9U6GQYsNeCo_QbjhJlCHYmSDk9qqb5pS2bWhVPX')) ? parsed.settings.webhookUrl.trim() : DEFAULT_STATE.settings.webhookUrl },
      rodTypes: Array.isArray(parsed.rodTypes) && parsed.rodTypes.length ? parsed.rodTypes : structuredClone(DEFAULT_STATE.rodTypes),
      categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : structuredClone(DEFAULT_STATE.categories),
      expenseCategories: Array.isArray(parsed.expenseCategories) && parsed.expenseCategories.length ? parsed.expenseCategories : structuredClone(DEFAULT_STATE.expenseCategories),
      products: Array.isArray(parsed.products) ? parsed.products : structuredClone(DEFAULT_STATE.products),
      activeBills: Array.isArray(parsed.activeBills) ? parsed.activeBills : [],
      paidBills: Array.isArray(parsed.paidBills) ? parsed.paidBills : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      closePondHistory: Array.isArray(parsed.closePondHistory) ? parsed.closePondHistory : []
    };
  } catch (e) {
    return structuredClone(DEFAULT_STATE);
  }
}

function updateDriveSyncStatus(text, tone = 'muted') {
  const el = document.getElementById('drive-sync-status');
  if (!el) return;
  const cls = tone === 'ok'
    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
    : tone === 'error'
      ? 'bg-rose-50 border-rose-200 text-rose-700'
      : tone === 'busy'
        ? 'bg-sky-50 border-sky-200 text-sky-700'
        : 'bg-slate-50 border-slate-200 text-slate-500';
  el.className = `px-2.5 py-2 rounded-xl border text-[11px] font-semibold whitespace-nowrap ${cls}`;
  el.textContent = text;
}

function sanitizeDriveImageUrl(val) {
  const s = String(val || '').trim();
  if (!s || s.startsWith('data:image/')) return '';
  if (!/^https?:\/\//i.test(s)) return '';
  const m = s.match(/\/d\/([^/?#]+)/) || s.match(/[?&]id=([^&#]+)/);
  if (m && m[1] && s.includes('drive.google.com')) {
    return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w600`;
  }
  return s;
}

function sanitizeBillNoBase64(b) {
  if (!b || typeof b !== 'object') return b;
  const out = { ...b };
  if ('slipImageUrl' in out) out.slipImageUrl = sanitizeDriveImageUrl(out.slipImageUrl);
  if ('receiptImageUrl' in out) out.receiptImageUrl = sanitizeDriveImageUrl(out.receiptImageUrl);
  if (Array.isArray(out.paymentLogs)) {
    out.paymentLogs = out.paymentLogs.map((lg) => (lg && typeof lg === 'object'
      ? { ...lg, slipImageUrl: sanitizeDriveImageUrl(lg.slipImageUrl) }
      : lg));
  }
  return out;
}

function sanitizeStateNoBase64(stateObj) {
  const clone = structuredClone(stateObj);
  if (Array.isArray(clone.activeBills)) clone.activeBills = clone.activeBills.map(sanitizeBillNoBase64);
  if (Array.isArray(clone.paidBills)) clone.paidBills = clone.paidBills.map(sanitizeBillNoBase64);
  if (Array.isArray(clone.expenses)) {
    clone.expenses = clone.expenses.map((e) => {
      if (!e || typeof e !== 'object') return e;
      return {
        ...e,
        imageUrl: sanitizeDriveImageUrl(e.imageUrl),
        imageDataUrl: ''
      };
    });
  }
  if (Array.isArray(clone.products)) {
    clone.products = clone.products.map((p) => (p && typeof p === 'object'
      ? { ...p, imageUrl: sanitizeDriveImageUrl(p.imageUrl) }
      : p));
  }
  return clone;
}

function buildSyncableState() {
  return sanitizeStateNoBase64(appState);
}

function scheduleDriveAutoSync() {
  if (!appState || !appState.settings || !appState.settings.webhookUrl) return;
  clearTimeout(driveSyncTimer);
  driveSyncTimer = setTimeout(() => { syncStateToDrive(false); }, 2000);
}

async function syncStateToDrive(manual = false) {
  const url = (appState?.settings?.webhookUrl || '').trim();
  if (!url) {
    updateDriveSyncStatus('Drive: ยังไม่ได้เชื่อม', 'muted');
    if (manual) showToast('กรุณาตั้งค่าลิงก์ Google Apps Script ในหน้าปิดบ่อตกปลาก่อน', 'error');
    return false;
  }
  if (isDriveSyncing) return false;
  isDriveSyncing = true;
  updateDriveSyncStatus('Drive: กำลังบันทึก...', 'busy');
  try {
    const res = await apiPost(url, { action: 'save_state', state: buildSyncableState() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'บันทึกไม่สำเร็จ');
    updateDriveSyncStatus(`Drive: ซิงก์แล้ว ${formatTimeTH(json.savedAt || new Date().toISOString())}`, 'ok');
    if (manual) showToast('บันทึกลง Google Drive เรียบร้อย');
    return true;
  } catch (e) {
    console.error(e);
    updateDriveSyncStatus('Drive: บันทึกไม่สำเร็จ', 'error');
    if (manual) showToast('บันทึกลง Drive ไม่สำเร็จ: ' + e.message, 'error');
    return false;
  } finally {
    isDriveSyncing = false;
  }
}

async function loadStateFromDrive(manual = false) {
  const url = (appState?.settings?.webhookUrl || '').trim();
  if (!url) {
    updateDriveSyncStatus('Drive: ยังไม่ได้เชื่อม', 'muted');
    if (manual) showToast('กรุณาตั้งค่าลิงก์ Google Apps Script ในหน้าปิดบ่อตกปลาก่อน', 'error');
    return false;
  }
  if (isDriveSyncing) return false;
  isDriveSyncing = true;
  updateDriveSyncStatus('Drive: กำลังดึงข้อมูล...', 'busy');
  try {
    const res = await apiPost(url, { action: 'load_state' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) { handleApiUnauthorizedIfNeeded(json); throw new Error(json.error || 'โหลดข้อมูลไม่สำเร็จ'); }
    if (!json.found || !json.state) {
      updateDriveSyncStatus('Drive: ยังไม่มีไฟล์สำรอง', 'muted');
      if (manual) showToast('ยังไม่มีไฟล์สำรองบน Drive (กด "บันทึกลง Drive" เพื่อเริ่มสร้าง)');
      return false;
    }
    const remote = json.state;
    const keepWebhook = url;
    appState = {
      ...structuredClone(DEFAULT_STATE),
      ...remote,
      settings: {
        ...DEFAULT_STATE.settings,
        ...(remote.settings || {}),
        webhookUrl: keepWebhook
      },
      rodTypes: Array.isArray(remote.rodTypes) && remote.rodTypes.length ? remote.rodTypes : structuredClone(DEFAULT_STATE.rodTypes),
      categories: Array.isArray(remote.categories) && remote.categories.length ? remote.categories : structuredClone(DEFAULT_STATE.categories),
      expenseCategories: Array.isArray(remote.expenseCategories) && remote.expenseCategories.length ? remote.expenseCategories : structuredClone(DEFAULT_STATE.expenseCategories),
      products: Array.isArray(remote.products) ? remote.products : structuredClone(DEFAULT_STATE.products),
      activeBills: Array.isArray(remote.activeBills) ? remote.activeBills : [],
      paidBills: Array.isArray(remote.paidBills) ? remote.paidBills : [],
      expenses: Array.isArray(remote.expenses) ? remote.expenses : [],
      closePondHistory: Array.isArray(remote.closePondHistory) ? remote.closePondHistory : []
    };
    migrateUnpaidPaidBillsBackToActive();
    const clearedOldExpenses = autoClearOldSyncedExpenses({ skipSave: true });
    selectedBillId = appState.activeBills[0]?.id || null;
    if (clearedOldExpenses > 0) saveState();
    saveState(true);
    renderHeaderAndKPIs();
    renderBillsList();
    renderHistory();
    renderExpenses();
    renderCatalog();
    updateDriveSyncStatus(`Drive: โหลดแล้ว ${formatTimeTH(json.savedAt || new Date().toISOString())}`, 'ok');
    if (manual) showToast('ดึงข้อมูลจาก Google Drive เรียบร้อย');
    return true;
  } catch (e) {
    console.error(e);
    updateDriveSyncStatus('Drive: ดึงข้อมูลไม่สำเร็จ', 'error');
    if (manual) showToast('ดึงข้อมูลจาก Drive ไม่สำเร็จ: ' + e.message, 'error');
    return false;
  } finally {
    isDriveSyncing = false;
  }
}

function saveState(skipAutoSync = false) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeStateNoBase64(appState)));
    if (!skipAutoSync) scheduleDriveAutoSync();
    return true;
  } catch (e) {
    console.error(e);
    const isQuota = e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22);
    showToast(
      isQuota
        ? 'พื้นที่จัดเก็บเต็ม (รูปภาพมีขนาดรวมใหญ่เกินไป) กรุณาซิงก์/ลบรูปเก่าก่อนบันทึกต่อ'
        : 'ไม่สามารถบันทึกข้อมูลลงเครื่องได้',
      'error'
    );
    return false;
  }
}

function calcBillTotals(bill) {
  const rods = Array.isArray(bill.rods) ? bill.rods : [];
  const orders = Array.isArray(bill.orders) ? bill.orders : [];
  const fishOnlyRodCount = Math.max(0, Number(bill.fishOnlyRodCount) || 0);
  const totalRods = rods.reduce((s, r) => s + (Number(r.qty) || 0), 0) + fishOnlyRodCount;
  const rodTotal = round2(rods.reduce((s, r) => s + (Number(r.price) || 0) * (Number(r.qty) || 0), 0));
  const orderTotal = round2(orders.reduce((s, o) => s + (Number(o.price) || 0) * (Number(o.qty) || 0), 0));
  const fishWeightKg = Math.max(0, Number(bill.fishWeightKg) || 0);
  const rawFishPrice = bill.fishPricePerKg ?? appState.settings.fishPricePerKg;
  const fishPricePerKg = rawFishPrice === '' || rawFishPrice == null || !Number.isFinite(Number(rawFishPrice))
    ? 70
    : Math.max(0, Number(rawFishPrice));
  const rawFreeKg = bill.freeFishKgPerRod ?? appState.settings.freeFishKgPerRod;
  const freeFishKgPerRod = rawFreeKg === '' || rawFreeKg == null || !Number.isFinite(Number(rawFreeKg))
    ? 1
    : Math.max(0, Number(rawFreeKg));
  const freeFishKg = round2(totalRods * freeFishKgPerRod);
  const chargedFishKg = round2(Math.max(0, fishWeightKg - freeFishKg));
  const fishTotal = round2(chargedFishKg * fishPricePerKg);
  const discount = Math.max(0, Number(bill.discount) || 0);
  const grandTotal = round2(Math.max(0, rodTotal + orderTotal + fishTotal - discount));
  return { totalRods, fishOnlyRodCount, rodTotal, orderTotal, fishWeightKg, freeFishKg, chargedFishKg, fishPricePerKg, fishTotal, discount, grandTotal };
}

function calcBillPaymentBreakdown(bill) {
  const grandTotal = round2(Number(bill?.grandTotal) || 0);
  const logs = Array.isArray(bill?.paymentLogs) ? bill.paymentLogs : [];
  const rounds = [];
  let cash = 0;
  let transfer = 0;
  let other = 0;
  const slipSet = new Set();
  const slipUrls = [];
  const pushSlip = (u) => {
    const s = String(u || '').trim();
    if (!s || slipSet.has(s)) return;
    slipSet.add(s);
    slipUrls.push(s);
  };

  const addAmt = (method, amt) => {
    const v = round2(Math.max(0, Number(amt) || 0));
    if (method === 'cash') cash = round2(cash + v);
    else if (method === 'transfer') transfer = round2(transfer + v);
    else other = round2(other + v);
  };

  if (bill?.fromSheet) {
    const sheetRounds = Array.isArray(bill.paymentRounds) ? bill.paymentRounds : [];
    const sheetSlips = Array.isArray(bill.slipImageUrls) ? bill.slipImageUrls : [];
    sheetSlips.forEach(pushSlip);
    if (sheetRounds.length > 0) {
      sheetRounds.forEach((sr) => {
        const m = mapSheetPaymentMethod(sr.paymentMethodLabel || bill.paymentMethodLabel || '');
        const amt = round2(Math.max(0, Number(sr.amount) || 0));
        const su = String(sr.slipImageUrl || '').trim();
        addAmt(m, amt);
        if (su) pushSlip(su);
        rounds.push({
          label: String(sr.label || 'ชำระเงิน'),
          paymentMethod: m,
          paymentMethodLabel: sr.paymentMethodLabel || paymentMethodLabel(m),
          amount: amt,
          paidAt: sr.time ? `${bill.dateStr || ''}T${sr.time}` : '',
          timeText: sr.time || '',
          slipImageUrl: su
        });
      });
      const parts = [];
      if (cash > 0) parts.push(`เงินสด ${formatCurrency(cash)}`);
      if (transfer > 0) parts.push(`โอนเงิน/QR ${formatCurrency(transfer)}`);
      if (other > 0) parts.push(`อื่นๆ ${formatCurrency(other)}`);
      return {
        rounds,
        cash,
        transfer,
        other,
        slipUrls,
        summaryLabel: parts.length > 1 ? parts.join(', ') : paymentMethodLabel(bill.paymentMethod || 'other'),
        isMixed: parts.length > 1
      };
    }
    const rawSlip = String(bill.slipImageUrl || '');
    rawSlip.split(/\n+/).forEach(pushSlip);
    addAmt(bill.paymentMethod || 'other', grandTotal);
    return {
      rounds: [],
      cash,
      transfer,
      other,
      slipUrls,
      summaryLabel: paymentMethodLabel(bill.paymentMethod || 'other'),
      isMixed: false
    };
  }

  if (logs.length > 0) {
    logs.forEach((l) => {
      const m = l?.paymentMethod || 'cash';
      const amt = round2(Math.max(0, Number(l?.amount) || 0));
      const slip = String(l?.slipImageUrl || '').trim();
      addAmt(m, amt);
      pushSlip(slip);
      rounds.push({
        label: String(l?.label || 'ชำระระหว่างวัน'),
        paymentMethod: m,
        paymentMethodLabel: paymentMethodLabel(m),
        amount: amt,
        paidAt: l?.paidAt || bill?.openedAt || '',
        slipImageUrl: slip
      });
    });
    const checkoutAmt = bill?.paidAtCheckout != null ? round2(Math.max(0, Number(bill.paidAtCheckout) || 0)) : 0;
    const checkoutSlip = sanitizeDriveImageUrl(bill?.slipImageUrl || '');
    if (checkoutAmt > 0) {
      const cm = bill?.paymentMethod || 'cash';
      addAmt(cm, checkoutAmt);
      if (checkoutSlip) pushSlip(checkoutSlip);
      rounds.push({
        label: 'ชำระตอนปิดบิล (ปลา/สินค้าตกหล่น)',
        paymentMethod: cm,
        paymentMethodLabel: paymentMethodLabel(cm),
        amount: checkoutAmt,
        paidAt: bill?.paidAt || '',
        slipImageUrl: checkoutSlip
      });
    }
  } else {
    const cm = bill?.paymentMethod || 'cash';
    const cs = String(bill?.slipImageUrl || '').trim();
    addAmt(cm, grandTotal);
    pushSlip(cs);
    rounds.push({
      label: bill?.isWalkin ? 'ขายหน้าร้าน (ไม่ระบุบิล)' : 'ชำระตอนปิดบิล',
      paymentMethod: cm,
      paymentMethodLabel: paymentMethodLabel(cm),
      amount: grandTotal,
      paidAt: bill?.paidAt || '',
      slipImageUrl: cs
    });
  }

  const parts = [];
  if (cash > 0) parts.push(`เงินสด ${formatCurrency(cash)}`);
  if (transfer > 0) parts.push(`โอนเงิน/QR ${formatCurrency(transfer)}`);
  if (other > 0) parts.push(`อื่นๆ ${formatCurrency(other)}`);
  const isMixed = [cash > 0, transfer > 0, other > 0].filter(Boolean).length > 1;
  const summaryLabel = isMixed
    ? parts.join(', ')
    : (cash > 0 ? paymentMethodLabel('cash') : (transfer > 0 ? paymentMethodLabel('transfer') : paymentMethodLabel(bill?.paymentMethod || 'other')));

  const totalReceived = round2(cash + transfer + other);
  return { rounds, cash, transfer, other, totalReceived, slipUrls, summaryLabel, isMixed };
}

function calcBillOrderCost(bill) {
  if (bill && bill.orderCost != null && Number.isFinite(Number(bill.orderCost))) {
    return round2(Math.max(0, Number(bill.orderCost)));
  }
  const orders = Array.isArray(bill?.orders) ? bill.orders : [];
  return round2(orders.reduce((s, o) => s + (Math.max(0, Number(o.cost) || 0)) * (Number(o.qty) || 0), 0));
}

function calcBillFishCost(bill) {
  const fishKg = Math.max(0, Number(bill?.fishWeightKg) || 0);
  if (fishKg <= 0) return 0;
  const rawFishCost = bill?.fishCostPerKg ?? appState?.settings?.fishCostPerKg;
  const fishCostPerKg = rawFishCost === '' || rawFishCost == null || !Number.isFinite(Number(rawFishCost))
    ? 0
    : Math.max(0, Number(rawFishCost));
  return round2(fishKg * fishCostPerKg);
}

function calcBillTotalCost(bill) {
  return round2(calcBillOrderCost(bill) + calcBillFishCost(bill));
}

function switchTab(tab) {
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
  document.getElementById(`tab-${tab}`)?.classList.remove('hidden');
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.className = `nav-tab min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap cursor-pointer transition flex items-center gap-1.5 ${
      active ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
    }`;
  });
  if (tab === 'bills') {
    if (!selectedBillId || !(appState.activeBills || []).some((b) => b.id === selectedBillId)) {
      backToBillsListMobile();
    }
    renderBillsList();
  }
  if (tab === 'history') renderHistory();
  if (tab === 'expenses') renderExpenses();
  if (tab === 'catalog') renderCatalog();
  if (tab === 'activities') renderActivities();
}

let sheetTodayKpi = null;
let isSheetKpiLoading = false;

function updateKpiSyncLabel(text, tone = 'muted') {
  const el = document.getElementById('kpi-sheet-sync-status');
  if (!el) return;
  el.textContent = text;
  el.className = 'text-[11px] font-medium ' + (
    tone === 'ok' ? 'text-emerald-700' :
    tone === 'error' ? 'text-rose-600' :
    tone === 'busy' ? 'text-sky-700' : 'text-slate-500'
  );
}

async function loadTodayKpiFromSheet(manual = false) {
  const url = (appState?.settings?.webhookUrl || '').trim();
  if (!url) {
    sheetTodayKpi = null;
    updateKpiSyncLabel('KPI: ข้อมูลในเครื่อง (ยังไม่ได้เชื่อม Sheet)', 'muted');
    if (manual) showToast('กรุณาตั้งค่าลิงก์ Google Apps Script ก่อน', 'error');
    return false;
  }
  if (isSheetKpiLoading) return false;
  isSheetKpiLoading = true;
  updateKpiSyncLabel('KPI: กำลังดึงยอดจาก Google Sheet...', 'busy');
  try {
    const today = getTodayDateStr();
    const res = await apiPost(url, { action: 'daily_kpi', date: today });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok || !json.date) { handleApiUnauthorizedIfNeeded(json); throw new Error(json.error || 'ดึงยอด KPI จากชีทไม่สำเร็จ'); }
    sheetTodayKpi = json;
    renderHeaderAndKPIs();
    if (typeof renderExpenses === 'function') renderExpenses();
    updateKpiSyncLabel(`KPI ซิงก์จากชีทแล้ว (${formatTimeTH(json.fetchedAt || new Date().toISOString())})`, 'ok');
    if (manual) showToast('ซิงก์ยอด KPI จาก Google Sheet เรียบร้อย');
    return true;
  } catch (e) {
    console.error(e);
    updateKpiSyncLabel('KPI: ใช้ข้อมูลในเครื่องชั่วคราว (ยังดึงชีทไม่ได้)', 'error');
    if (manual) showToast('ซิงก์ KPI จากชีทไม่สำเร็จ: ' + e.message, 'error');
    return false;
  } finally {
    isSheetKpiLoading = false;
  }
}

function getSyncedTodayTotals() {
  const paidBills = appState.paidBills || [];
  const expenses = appState.expenses || [];
  const today = getTodayDateStr();
  if (sheetTodayKpi && sheetTodayKpi.date === today) {
    const sheetBillIds = new Set((sheetTodayKpi.billIds || []).map((id) => String(id || '').trim()).filter(Boolean));
    const sheetExpIds = new Set((sheetTodayKpi.expenseIds || []).map((id) => String(id || '').trim()).filter(Boolean));
    const unsyncedBills = paidBills.filter((b) => toLocalDateStr(b.paidAt) === today && (!b.id || !sheetBillIds.has(String(b.id).trim())));
    const localUnsyncedSales = unsyncedBills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
    const localUnsyncedCost = unsyncedBills.reduce((s, b) => s + calcBillTotalCost(b), 0);
    const sheetExpSum = Number(sheetTodayKpi.totalExpenses) || 0;
    const localTodayExpSum = expenses
      .filter((e) => e.date === today)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const localUnsyncedExpenses = expenses
      .filter((e) => e.date === today && (!e.id || !sheetExpIds.has(String(e.id).trim())))
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    // Safeguard: if Sheet returned expense IDs for today but totalExpenses === 0, the deployed Apps Script may be reading the wrong column
    const effectiveTodayExpenses = (sheetExpSum === 0 && sheetExpIds.size > 0 && localTodayExpSum > 0)
      ? round2(localTodayExpSum)
      : round2(sheetExpSum + localUnsyncedExpenses);
    return {
      todaySales: round2((Number(sheetTodayKpi.totalSales) || 0) + localUnsyncedSales),
      todayCost: round2((Number(sheetTodayKpi.totalCost) || 0) + localUnsyncedCost),
      todayExpenses: effectiveTodayExpenses
    };
  }
  const todayBills = paidBills.filter((b) => toLocalDateStr(b.paidAt) === today);
  return {
    todaySales: round2(todayBills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0)),
    todayCost: round2(todayBills.reduce((s, b) => s + calcBillTotalCost(b), 0)),
    todayExpenses: round2(expenses.filter((e) => e.date === today).reduce((s, e) => s + (Number(e.amount) || 0), 0))
  };
}

function renderHeaderAndKPIs() {
  document.getElementById('header-pond-name').textContent = appState.settings.pondName || 'บ่อตกปลา';
  const activeBills = appState.activeBills || [];
  const paidBills = appState.paidBills || [];
  const expenses = appState.expenses || [];
  const today = getTodayDateStr();

  let todayTotalRods = 0;
  let openTotal = 0;
  let unassignedCount = 0;
  const countRegisteredRods = (bill) => {
    if (!bill || bill.type === 'fish_only' || bill.isFishOnly) return 0;
    const rods = Array.isArray(bill.rods) ? bill.rods : [];
    return rods.reduce((s, r) => s + (Number(r.qty) || 0), 0);
  };
  activeBills.forEach((b) => {
    const t = calcBillTotals(b);
    todayTotalRods += countRegisteredRods(b);
    openTotal += t.grandTotal;
    if (b.isUnassigned || b.type === 'unassigned') unassignedCount++;
  });
  paidBills.forEach((b) => {
    if (b.fromSheet) return;
    if (toLocalDateStr(b.paidAt) !== today) return;
    todayTotalRods += countRegisteredRods(b);
  });

  const { todaySales, todayCost, todayExpenses } = getSyncedTodayTotals();
  const pendingExpenses = expenses.filter((e) => !e.synced).length;

  document.getElementById('badge-active-bills').textContent = String(activeBills.length);
  document.getElementById('badge-paid-bills').textContent = String(paidBills.length);
  document.getElementById('badge-pending-expenses').textContent = String(pendingExpenses);
  document.getElementById('badge-unassigned-bills').textContent = String(unassignedCount);

  document.getElementById('kpi-active-bills').textContent = String(activeBills.length);
  document.getElementById('kpi-active-rods').textContent = `${todayTotalRods} คัน`;
  document.getElementById('kpi-open-total').textContent = formatCurrency(openTotal);
  document.getElementById('kpi-today-sales').textContent = formatCurrency(todaySales);
  document.getElementById('kpi-today-net').textContent = formatCurrency(round2(todaySales - todayCost - todayExpenses));
}

function updateLiveClock() {
  const el = document.getElementById('live-clock');
  if (el) el.textContent = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  if (appState) {
    const today = getTodayDateStr();
    if (appState.lastExpenseAutoClearDate && appState.lastExpenseAutoClearDate !== today) {
      autoClearOldSyncedExpenses();
      if (typeof loadTodayKpiFromSheet === 'function' && appState.settings?.webhookUrl) {
        loadTodayKpiFromSheet(false);
      }
    }
  }
  const billsTab = document.getElementById('tab-bills');
  if (billsTab && !billsTab.classList.contains('hidden') && appState && (appState.activeBills || []).length > 0) {
    renderBillsList();
  }
}

function setBillFilter(filter) {
  billFilter = filter || 'all';
  document.querySelectorAll('.bill-filter-btn').forEach((btn) => {
    const active = btn.dataset.bfilter === billFilter;
    btn.className = `bill-filter-btn min-h-[40px] px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap cursor-pointer transition ${
      active ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
    }`;
  });
  renderBillsList();
}

function selectBill(billId) {
  selectedBillId = billId;
  renderBillsList();
  renderBillDetail();
  if (window.innerWidth < 1024) {
    document.getElementById('bills-list-col')?.classList.add('hidden');
    document.getElementById('mobile-back-to-list-btn')?.classList.remove('hidden');
  }
}

function backToBillsListMobile() {
  document.getElementById('bills-list-col')?.classList.remove('hidden');
  document.getElementById('mobile-back-to-list-btn')?.classList.add('hidden');
}

function renderBillsList() {
  const container = document.getElementById('bills-list-container');
  if (!container) return;
  const q = (document.getElementById('bill-search-input')?.value || '').trim().toLowerCase();
  const bills = (appState.activeBills || []).filter((b) => {
    const isUnassigned = Boolean(b.isUnassigned || b.type === 'unassigned');
    const hasOrders = Array.isArray(b.orders) && b.orders.length > 0;
    const rodCount = (b.rods || []).reduce((s, r) => s + (Number(r.qty) || 0), 0);
    if (billFilter === 'with-orders' && !hasOrders) return false;
    if (billFilter === 'rods-only' && (hasOrders || rodCount === 0)) return false;
    if (billFilter === 'unassigned' && !isUnassigned) return false;
    if (q && !`${b.billNo || ''} ${b.customerName || ''} ${b.spot || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  if (bills.length === 0) {
    container.innerHTML = `<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">ยังไม่มีบิลที่เปิดอยู่ตามตัวกรองนี้</div>`;
    renderBillDetail();
    return;
  }
  if (!bills.some((b) => b.id === selectedBillId)) selectedBillId = bills[0].id;

  container.innerHTML = bills.map((b) => {
    const t = calcBillTotals(b);
    const active = b.id === selectedBillId;
    const isUnassigned = Boolean(b.isUnassigned || b.type === 'unassigned');
    return `
      <button type="button" onclick="selectBill('${b.id}')" class="w-full text-left rounded-2xl border p-3.5 transition cursor-pointer ${
        active ? 'bg-brand-50/70 border-brand-500 ring-1 ring-brand-500/20' : 'bg-white border-slate-200 hover:border-brand-300'
      }">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-xs font-extrabold text-brand-700">#${escapeHtml(b.billNo || '001')}</span>
            ${isUnassigned ? '<span class="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[10px] font-bold">รอระบุบิล</span>' : ''}
          </div>
          <span class="text-sm font-extrabold text-slate-900 tabular-nums">${formatCurrency(t.grandTotal)}</span>
        </div>
        <p class="text-sm font-bold text-slate-900 mt-1 truncate">${escapeHtml(b.customerName || 'ลูกค้า')}</p>
        <p class="text-[11px] text-slate-500 mt-0.5 truncate">${b.spot ? `${escapeHtml(b.spot)} • ` : ''}คันเบ็ด ${t.totalRods} คัน • สินค้า ${(b.orders || []).reduce((s, o) => s + (Number(o.qty) || 0), 0)} ชิ้น</p>
        ${b.openedAt ? `<p class="text-[11px] font-semibold text-amber-700 mt-1 tabular-nums">⏱ เปิดมา ${formatDuration(b.openedAt)} (ตั้งแต่ ${formatTimeTH(b.openedAt)} น.)</p>` : ''}
      </button>
    `;
  }).join('');
  renderBillDetail();
}

function renderBillDetail() {
  const container = document.getElementById('bill-detail-container');
  if (!container) return;
  const bill = (appState.activeBills || []).find((b) => b.id === selectedBillId);
  if (!bill) {
    backToBillsListMobile();
    container.innerHTML = `
      <div class="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
        <p class="text-sm font-bold text-slate-700">ยังไม่ได้เลือกบิล หรือไม่มีบิลที่เปิดอยู่</p>
        <div class="flex flex-wrap justify-center gap-2">
          <button type="button" onclick="openNewBillModal()" class="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer">+ เปิดบิลใหม่</button>
          <button type="button" onclick="openWalkinProductModal('pending')" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">บันทึกสินค้าไม่ระบุบิล</button>
        </div>
      </div>
    `;
    return;
  }

  const t = calcBillTotals(bill);
  const isUnassigned = Boolean(bill.isUnassigned || bType(bill) === 'unassigned');
  container.innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2.5 py-0.5 rounded-lg bg-brand-100 text-brand-800 text-xs font-extrabold">#${escapeHtml(bill.billNo || '001')}</span>
            ${isUnassigned ? '<span class="px-2.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 text-xs font-bold">รอระบุบิล</span>' : ''}
            ${bill.spot ? `<span class="text-xs font-semibold text-slate-500">${escapeHtml(bill.spot)}</span>` : ''}
          </div>
          <h2 class="text-lg sm:text-xl font-extrabold text-slate-900 mt-1">${escapeHtml(bill.customerName || 'ลูกค้า')}</h2>
          ${bill.openedAt ? `<p class="text-xs font-semibold text-amber-700 mt-0.5 tabular-nums">⏱ เปิดเมื่อ ${formatTimeTH(bill.openedAt)} น. • ระยะเวลา ${formatDuration(bill.openedAt)}</p>` : ''}
        </div>
        <div class="flex flex-wrap gap-2 w-full sm:w-auto">
          <button type="button" onclick="openOrderPickerForBill('${bill.id}')" class="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold cursor-pointer transition">+ สั่งของเพิ่ม</button>
          <button type="button" onclick="openPartialPayModal('${bill.id}')" class="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold cursor-pointer transition">🧾 ชำระบางรายการ</button>
          ${isUnassigned ? `<button type="button" onclick="openAssignBillModal('${bill.id}')" class="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer transition">ย้ายเข้าบิลลูกค้า</button>` : ''}
          <button type="button" onclick="openCheckoutModal('${bill.id}')" class="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer transition">💰 ชำระเงิน / ปิดบิล</button>
          <button type="button" onclick="deleteActiveBill('${bill.id}')" class="min-h-[44px] px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-sm font-bold cursor-pointer transition">🗑️ ลบบิล</button>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="rounded-xl border border-slate-200 p-3.5 space-y-2">
          <h3 class="text-xs font-bold text-slate-800">คันเบ็ด (${t.totalRods} คัน)</h3>
          ${(bill.rods || []).length === 0 && t.fishOnlyRodCount <= 0
            ? '<p class="text-xs text-slate-400">ไม่มีคันเบ็ดในบิลนี้</p>'
            : [
                ...(bill.rods || []).map((r, idx) => `
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="truncate">${escapeHtml(r.name)} x${r.qty}</span>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="font-bold tabular-nums">${formatCurrency((Number(r.price) || 0) * (Number(r.qty) || 0))}</span>
                  <button type="button" onclick="adjustBillRodQty('${bill.id}', ${idx}, -1)" class="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-bold cursor-pointer" title="ลด 1">-</button>
                  <button type="button" onclick="adjustBillRodQty('${bill.id}', ${idx}, 1)" class="w-8 h-8 rounded-lg bg-brand-100 hover:bg-brand-200 text-brand-800 text-sm font-bold cursor-pointer" title="เพิ่ม 1">+</button>
                </div>
              </div>
            `),
                ...(t.fishOnlyRodCount > 0 ? [`
              <div class="flex items-center justify-between gap-2 text-xs text-sky-800">
                <span class="truncate">สิทธิ์ปลาฟรี (ไม่คิดค่าคันเบ็ด) x${t.fishOnlyRodCount}</span>
                <span class="font-bold tabular-nums shrink-0">${formatCurrency(0)}</span>
              </div>
            `] : [])
              ].join('')}
        </div>
        <div class="rounded-xl border border-slate-200 p-3.5 space-y-2">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-bold text-slate-800">สินค้าเพิ่มเติม</h3>
            <button type="button" onclick="openOrderPickerForBill('${bill.id}')" class="text-[11px] font-bold text-brand-700 hover:underline cursor-pointer">+ สั่งของเพิ่ม</button>
          </div>
          ${(bill.orders || []).length === 0
            ? '<p class="text-xs text-slate-400">ยังไม่มีสินค้าเพิ่มเติม</p>'
            : (bill.orders || []).map((o, idx) => `
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="truncate">${escapeHtml(o.name)} x${o.qty} ${((Number(o.paidQty) || 0) >= (Number(o.qty) || 0) || o.paid === true) ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">จ่ายแล้ว</span>' : '<span class="ml-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold">ยังไม่ชำระ</span>'}</span>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="font-bold tabular-nums">${formatCurrency((Number(o.price) || 0) * (Number(o.qty) || 0))}</span>
                  <button type="button" onclick="adjustBillOrderQty('${bill.id}', ${idx}, -1)" class="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-bold cursor-pointer" title="ลด 1">-</button>
                  <button type="button" onclick="adjustBillOrderQty('${bill.id}', ${idx}, 1)" class="w-8 h-8 rounded-lg bg-brand-100 hover:bg-brand-200 text-brand-800 text-sm font-bold cursor-pointer" title="เพิ่ม 1">+</button>
                  <button type="button" onclick="removeBillOrder('${bill.id}', ${idx})" class="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 text-xs font-bold cursor-pointer" title="ลบรายการนี้">🗑️</button>
                </div>
              </div>
            `).join('')}
        </div>
      </div>

      <div class="rounded-xl bg-sky-50 border border-sky-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div class="text-xs text-sky-900 space-y-0.5">
          <p class="font-bold">⚖️ ปลาชั่งกิโลออก: ${formatKg(t.fishWeightKg)} กก.</p>
          <p class="text-[11px] text-sky-700">ฟรี ${formatKg(t.freeFishKg)} กก. • คิดส่วนเกิน ${formatKg(t.chargedFishKg)} กก. (${formatCurrency(t.fishTotal)})</p>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="adjustBillFishWeight('${bill.id}', -0.5)" class="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-sky-300 text-sm font-bold cursor-pointer">-0.5</button>
          <input type="number" step="0.1" min="0" value="${t.fishWeightKg}" onchange="setBillFishWeight('${bill.id}', this.value)" class="w-24 min-h-[42px] px-2.5 py-2 rounded-xl border border-sky-400 bg-white text-sm font-extrabold text-center tabular-nums" aria-label="น้ำหนักปลา (กก.)" />
          <button type="button" onclick="adjustBillFishWeight('${bill.id}', 0.5)" class="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-sky-300 text-sm font-bold cursor-pointer">+0.5</button>
          <button type="button" onclick="adjustBillFishWeight('${bill.id}', 1)" class="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-sky-300 text-sm font-bold cursor-pointer">+1</button>
        </div>
      </div>

      <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex items-center justify-between">
        <span class="text-sm font-bold text-slate-800">ยอดรวมบิลนี้</span>
        <span class="text-2xl font-extrabold text-brand-700 tabular-nums">${formatCurrency(t.grandTotal)}</span>
      </div>
    </div>
  `;
}

function bType(bill) { return bill?.type || ''; }

let addRodContext = null;

function openAddRodModal(billId, idx, initialQty = 1) {
  const bill = (appState.activeBills || []).find((b) => b.id === billId);
  const rod = bill?.rods?.[idx];
  if (!bill || !rod) return;
  addRodContext = { billId, idx };
  const sub = document.getElementById('ar-subtitle');
  const nameEl = document.getElementById('ar-rod-name');
  const priceEl = document.getElementById('ar-unit-price');
  const qtyEl = document.getElementById('ar-qty-input');
  if (sub) sub.textContent = `บิล #${bill.billNo} • ${bill.customerName}${bill.spot ? ` • ${bill.spot}` : ''}`;
  if (nameEl) nameEl.textContent = rod.name;
  if (priceEl) priceEl.textContent = `${formatCurrency(Number(rod.price) || 0)} / คัน`;
  if (qtyEl) qtyEl.value = String(Math.max(1, Number(initialQty) || 1));
  updateAddRodPreview();
  openModal('modal-add-rod');
}

function stepAddRodQty(step) {
  const el = document.getElementById('ar-qty-input');
  if (!el) return;
  el.value = String(Math.max(1, (Number(el.value) || 1) + step));
  updateAddRodPreview();
}

function setAddRodQty(qty) {
  const el = document.getElementById('ar-qty-input');
  if (!el) return;
  el.value = String(Math.max(1, Number(qty) || 1));
  updateAddRodPreview();
}

function updateAddRodPreview() {
  if (!addRodContext) return;
  const bill = (appState.activeBills || []).find((b) => b.id === addRodContext.billId);
  const rod = bill?.rods?.[addRodContext.idx];
  if (!rod) return;
  const qty = Math.max(1, Math.floor(Number(document.getElementById('ar-qty-input')?.value) || 1));
  const totalEl = document.getElementById('ar-total-amount');
  if (totalEl) totalEl.textContent = formatCurrency(round2((Number(rod.price) || 0) * qty));
}

function confirmAddRodQty() {
  if (!addRodContext) return;
  const bill = (appState.activeBills || []).find((b) => b.id === addRodContext.billId);
  const rod = bill?.rods?.[addRodContext.idx];
  if (!bill || !rod) return;
  const addQty = Math.max(1, Math.floor(Number(document.getElementById('ar-qty-input')?.value) || 0));
  if (addQty < 1) {
    showToast('กรุณาระบุจำนวนคันเบ็ดอย่างน้อย 1 คัน', 'error');
    return;
  }
  const unitPrice = Number(rod.price) || 0;
  const amount = round2(unitPrice * addQty);
  closeModal('modal-add-rod');
  addRodContext = null;
  openMidPaymentModal({
    type: 'add_rod',
    title: `ชำระเงินค่าคันเบ็ดเพิ่ม (บิล #${bill.billNo})`,
    subtitle: `${bill.customerName}${bill.spot ? ` • ${bill.spot}` : ''}`,
    items: [{ name: `${rod.name}`, qty: addQty, price: unitPrice, total: amount }],
    amount,
    confirmLabel: 'ยืนยันรับชำระ & เพิ่มคันเบ็ด',
    onConfirm: (payment) => {
      rod.qty = (Number(rod.qty) || 0) + addQty;
      if (!payment.isUnpaid) {
        rod.paidQty = (Number(rod.paidQty) || 0) + addQty;
        if (rod.paidQty >= rod.qty) rod.paid = true;
        bill.paymentLogs = bill.paymentLogs || [];
        bill.paymentLogs.push({
          id: 'pay-' + Date.now(),
          type: 'add_rod',
          label: `เพิ่มคันเบ็ด ${rod.name} x${addQty}`,
          ...payment
        });
      } else {
        rod.paid = false;
      }
      saveState();
      renderHeaderAndKPIs();
      renderBillsList();
      showToast(payment.isUnpaid
        ? `เพิ่มคันเบ็ด ${addQty} คันในบิล #${bill.billNo} แล้ว (ยังไม่ชำระ)`
        : `รับชำระ ${formatCurrency(amount)} และเพิ่มคันเบ็ด ${addQty} คันในบิล #${bill.billNo} แล้ว`);
    }
  });
}

function adjustBillRodQty(billId, idx, delta) {
  const bill = (appState.activeBills || []).find((b) => b.id === billId);
  if (!bill || !bill.rods || !bill.rods[idx]) return;
  if (delta > 0) {
    openAddRodModal(billId, idx, delta);
    return;
  }
  bill.rods[idx].qty = (Number(bill.rods[idx].qty) || 0) + delta;
  if (bill.rods[idx].qty <= 0) bill.rods.splice(idx, 1);
  saveState();
  renderHeaderAndKPIs();
  renderBillsList();
}

function adjustBillOrderQty(billId, idx, delta) {
  const bill = (appState.activeBills || []).find((b) => b.id === billId);
  if (!bill || !bill.orders || !bill.orders[idx]) return;
  bill.orders[idx].qty = (Number(bill.orders[idx].qty) || 0) + delta;
  if (bill.orders[idx].qty <= 0) bill.orders.splice(idx, 1);
  saveState();
  renderHeaderAndKPIs();
  renderBillsList();
}

function removeBillOrder(billId, idx, fromCheckout = false) {
  const bill = (appState.activeBills || []).find((b) => String(b.id) === String(billId));
  if (!bill || !Array.isArray(bill.orders) || !bill.orders[idx]) return;
  const o = bill.orders[idx];
  const qty = Number(o.qty) || 0;
  const lineTotal = round2((Number(o.price) || 0) * qty);
  const isPaidItem = ((Number(o.paidQty) || 0) >= qty && qty > 0) || o.paid === true;
  openConfirmDialog(
    'ยืนยันลบรายการสินค้า',
    `ต้องการลบ "${o.name} x${qty}" (${formatCurrency(lineTotal)}) ออกจากบิล #${bill.billNo}${isPaidItem ? ' (รายการนี้ขึ้นสถานะจ่ายแล้ว)' : ''} หรือไม่?`,
    () => {
      const targetBill = (appState.activeBills || []).find((b) => String(b.id) === String(billId));
      if (!targetBill || !Array.isArray(targetBill.orders) || !targetBill.orders[idx]) return;
      targetBill.orders.splice(idx, 1);
      saveState();
      renderHeaderAndKPIs();
      renderBillsList();
      if (fromCheckout || String(checkoutBillId) === String(billId)) {
        updateCheckoutTotals();
      }
      showToast(`ลบ "${o.name}" ออกจากบิล #${targetBill.billNo} เรียบร้อย`);
    },
    'ยืนยันลบรายการ',
    true
  );
}

function deleteActiveBill(billId) {
  const bill = (appState.activeBills || []).find((b) => String(b.id) === String(billId));
  if (!bill) return;
  openConfirmDialog(
    'ยืนยันลบบิล',
    `ต้องการลบบิล #${bill.billNo} (${bill.customerName}) ออกจากรายการบิลที่เปิดอยู่หรือไม่?`,
    () => {
      const i = (appState.activeBills || []).findIndex((b) => String(b.id) === String(billId));
      if (i === -1) return;
      appState.activeBills.splice(i, 1);
      selectedBillId = appState.activeBills[0]?.id || null;
      saveState();
      renderHeaderAndKPIs();
      renderBillsList();
      showToast(`ลบบิล #${bill.billNo} เรียบร้อย`);
    },
    'ลบบิล',
    true
  );
}

function setBillFishWeight(billId, value) {
  const bill = (appState.activeBills || []).find((b) => b.id === billId);
  if (!bill) return;
  bill.fishWeightKg = round2(Math.max(0, Number(value) || 0));
  saveState();
  renderHeaderAndKPIs();
  renderBillsList();
}

function adjustBillFishWeight(billId, delta) {
  const bill = (appState.activeBills || []).find((b) => b.id === billId);
  if (!bill) return;
  bill.fishWeightKg = round2(Math.max(0, (Number(bill.fishWeightKg) || 0) + delta));
  saveState();
  renderHeaderAndKPIs();
  renderBillsList();
}

// หน้าชำระเงินระหว่างวัน (เปิดบิล / เพิ่มคันเบ็ด / สั่งสินค้าเพิ่ม)
function openMidPaymentModal(ctx) {
  midPaymentContext = ctx;
  midPaymentMethod = 'cash';
  clearPaymentSlip('mp');
  const titleEl = document.getElementById('mp-title');
  const subEl = document.getElementById('mp-subtitle');
  const itemsEl = document.getElementById('mp-items-box');
  const totalEl = document.getElementById('mp-total-amount');
  const confirmBtn = document.getElementById('mp-confirm-btn');
  const cashInput = document.getElementById('mp-cash-received');
  if (titleEl) titleEl.textContent = ctx.title || 'ชำระเงิน (ยังไม่ปิดบิล)';
  if (subEl) subEl.textContent = ctx.subtitle || '';
  if (totalEl) totalEl.textContent = formatCurrency(ctx.amount || 0);
  if (confirmBtn) confirmBtn.textContent = ctx.confirmLabel || 'ยืนยันรับชำระเงิน';
  if (itemsEl) {
    itemsEl.innerHTML = (ctx.items || []).map((item) => `
      <div class="flex items-center justify-between gap-2">
        <span class="text-slate-700 font-semibold">${escapeHtml(item.name)} × ${item.qty}</span>
        <span class="font-bold text-slate-900 tabular-nums">${formatCurrency(item.total)}</span>
      </div>
    `).join('');
  }
  if (cashInput) cashInput.value = String(round2(ctx.amount || 0));
  setMidPaymentMethod('cash');
  openModal('modal-mid-payment');
}

function setMidPaymentMethod(method) {
  midPaymentMethod = method || 'cash';
  document.querySelectorAll('.mp-pm-btn').forEach((btn) => {
    const active = btn.dataset.mpPm === midPaymentMethod;
    btn.className = active
      ? 'mp-pm-btn min-h-[46px] px-2 rounded-xl border-2 border-brand-600 bg-brand-50 text-brand-700 text-sm font-bold cursor-pointer'
      : 'mp-pm-btn min-h-[46px] px-2 rounded-xl border-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-bold cursor-pointer';
  });
  const cashBox = document.getElementById('mp-cash-box');
  if (cashBox) cashBox.classList.toggle('hidden', midPaymentMethod !== 'cash');
  const slipBox = document.getElementById('mp-slip-box');
  if (slipBox) slipBox.classList.toggle('hidden', midPaymentMethod !== 'transfer');
  const unpaidBox = document.getElementById('mp-unpaid-box');
  if (unpaidBox) unpaidBox.classList.toggle('hidden', midPaymentMethod !== 'unpaid');
  const confirmBtn = document.getElementById('mp-confirm-btn');
  if (confirmBtn && midPaymentContext) {
    confirmBtn.textContent = midPaymentMethod === 'unpaid'
      ? '⏳ บันทึกเข้าบิล (ยังไม่ชำระ)'
      : (midPaymentContext.confirmLabel || 'ยืนยันรับชำระเงิน');
  }
  updateMidPaymentChange();
}

function setMidPaymentCashQuick(val) {
  const amount = round2(midPaymentContext?.amount || 0);
  const input = document.getElementById('mp-cash-received');
  if (!input) return;
  input.value = String(val === 'exact' ? amount : val);
  updateMidPaymentChange();
}

function updateMidPaymentChange() {
  const amount = round2(midPaymentContext?.amount || 0);
  const cash = Number(document.getElementById('mp-cash-received')?.value) || 0;
  const changeEl = document.getElementById('mp-change-amount');
  if (!changeEl) return;
  if (midPaymentMethod !== 'cash') {
    changeEl.textContent = formatCurrency(0);
    changeEl.className = 'text-2xl font-extrabold text-slate-400 tabular-nums';
    return;
  }
  const diff = round2(cash - amount);
  if (diff < 0) {
    changeEl.textContent = `ขาด ${formatCurrency(Math.abs(diff))}`;
    changeEl.className = 'text-xl font-extrabold text-rose-600 tabular-nums';
  } else {
    changeEl.textContent = formatCurrency(diff);
    changeEl.className = 'text-2xl font-extrabold text-emerald-600 tabular-nums';
  }
}

async function confirmMidPayment() {
  if (!midPaymentContext) return;
  const amount = round2(midPaymentContext.amount || 0);
  const isUnpaid = midPaymentMethod === 'unpaid';
  const cash = midPaymentMethod === 'cash'
    ? (Number(document.getElementById('mp-cash-received')?.value) || 0)
    : (isUnpaid ? 0 : amount);
  if (midPaymentMethod === 'cash' && cash < amount) {
    showToast('จำนวนเงินสดน้อยกว่ายอดต้องชำระ', 'error');
    return;
  }
  if (midPaymentMethod === 'transfer' && midPaymentSlipUploadPromise) {
    const btn = document.getElementById('mp-confirm-btn');
    const oldText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'กำลังอัปโหลดสลิป...'; }
    try {
      await midPaymentSlipUploadPromise;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = oldText || 'ยืนยันรับชำระเงิน'; }
    }
  }
  const paymentRecord = {
    amount: isUnpaid ? 0 : amount,
    dueAmount: amount,
    paymentMethod: midPaymentMethod,
    cashReceived: cash,
    change: midPaymentMethod === 'cash' ? round2(cash - amount) : 0,
    slipImageUrl: midPaymentMethod === 'transfer' ? midPaymentSlipUrl : '',
    paidAt: isUnpaid ? '' : new Date().toISOString(),
    isUnpaid
  };
  midPaymentSlipUrl = '';
  midPaymentSlipUploadPromise = null;
  const cb = midPaymentContext.onConfirm;
  midPaymentContext = null;
  closeModal('modal-mid-payment');
  if (typeof cb === 'function') cb(paymentRecord);
}

function syncPaymentSlipUI(target, url, statusText = '', isError = false) {
  const prefix = target === 'co' ? 'co' : 'mp';
  const preview = document.getElementById(`${prefix}-slip-preview`);
  const clearBtn = document.getElementById(`${prefix}-slip-clear-btn`);
  const statusEl = document.getElementById(`${prefix}-slip-status`);
  if (preview) {
    if (url) {
      preview.src = normalizeDriveImageUrl(url);
      preview.classList.remove('hidden');
    } else {
      preview.src = '';
      preview.classList.add('hidden');
    }
  }
  if (clearBtn) clearBtn.classList.toggle('hidden', !url);
  if (statusEl) {
    statusEl.textContent = statusText || (url ? 'แนบสลิปเรียบร้อยแล้ว' : 'ยังไม่ได้แนบสลิป (ไม่บังคับ)');
    statusEl.className = isError ? 'text-xs font-semibold text-rose-600' : 'text-xs text-sky-700';
  }
}

function clearPaymentSlip(target) {
  if (target === 'co') {
    checkoutSlipUrl = '';
    checkoutSlipUploadPromise = null;
  } else {
    midPaymentSlipUrl = '';
    midPaymentSlipUploadPromise = null;
  }
  syncPaymentSlipUI(target, '', 'ยังไม่ได้แนบสลิป (ไม่บังคับ)');
}

function handlePaymentSlipSelected(target, event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  const uploadTask = new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve('');
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 900 / img.width);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        if (target === 'co') checkoutSlipUrl = '';
        else midPaymentSlipUrl = '';
        if (appState?.settings?.webhookUrl) {
          syncPaymentSlipUI(target, dataUrl, 'กำลังอัปโหลดสลิปขึ้น Google Drive...');
          try {
            const up = await uploadImageDataUrlToDrive(dataUrl, `slip_${target}_${Date.now()}.jpg`, 'สลิปโอนเงิน_บ่อตกปลาสาย4');
            const thumbUrl = sanitizeDriveImageUrl(up && up.imageUrl ? up.imageUrl : '');
            if (thumbUrl) {
              if (target === 'co') checkoutSlipUrl = thumbUrl;
              else midPaymentSlipUrl = thumbUrl;
              syncPaymentSlipUI(target, thumbUrl, 'อัปโหลดสลิปขึ้น Google Drive สำเร็จ');
              resolve(thumbUrl);
              return;
            }
          } catch (err) {
            console.error(err);
          }
          syncPaymentSlipUI(target, dataUrl, 'อัปโหลดขึ้น Drive ไม่สำเร็จ กรุณาแนบใหม่ (ไม่บันทึกภาพ Base64 ลงไฟล์ระบบ)', true);
          showToast('อัปโหลดสลิปขึ้น Drive ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
          resolve('');
          return;
        }
        syncPaymentSlipUI(target, dataUrl, 'ยังไม่ได้เชื่อม Google Apps Script (ไม่บันทึก Base64 ลงระบบ)', true);
        resolve('');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }).finally(() => {
    if (target === 'co' && checkoutSlipUploadPromise === uploadTask) checkoutSlipUploadPromise = null;
    if (target !== 'co' && midPaymentSlipUploadPromise === uploadTask) midPaymentSlipUploadPromise = null;
  });
  if (target === 'co') checkoutSlipUploadPromise = uploadTask;
  else midPaymentSlipUploadPromise = uploadTask;
  event.target.value = '';
}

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

function openTicketPicker(mode) {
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

// ชำระเงิน
function openOrderPickerForCheckoutExtra() {
  const bill = (appState.activeBills || []).find((b) => b.id === checkoutBillId);
  if (!bill) return;
  orderPickerMode = 'checkout-extra';
  orderPickerBillId = bill.id;
  orderPickerCart = [];
  document.getElementById('op-title').textContent = 'เพิ่มสินค้าตกหล่น (ยังไม่จ่ายเงิน)';
  document.getElementById('op-subtitle').textContent = `บิล #${bill.billNo} • ${bill.customerName} (จะนำไปบวกเพิ่มในยอดปิดบิล)`;
  document.getElementById('op-walkin-controls').classList.add('hidden');
  document.getElementById('op-submit-btn').textContent = 'เพิ่มเข้ายอดปิดบิล';
  prepareOrderPicker();
  openModal('modal-order-picker');
}

function adjustCheckoutExtraQty(idx, delta) {
  if (!checkoutExtraItems[idx]) return;
  checkoutExtraItems[idx].qty += delta;
  if (checkoutExtraItems[idx].qty <= 0) checkoutExtraItems.splice(idx, 1);
  renderCheckoutExtraItems();
  updateCheckoutTotals();
}

function renderCheckoutExtraItems() {
  const wrap = document.getElementById('co-extra-items-list');
  if (!wrap) return;
  if (!checkoutExtraItems.length) {
    wrap.innerHTML = '<p class="text-[11px] text-amber-700/80">ยังไม่มีสินค้าตกหล่น (คิดเฉพาะค่าปลาชั่งออก)</p>';
    return;
  }
  wrap.innerHTML = checkoutExtraItems.map((item, idx) => `
    <div class="flex items-center justify-between gap-2 bg-white rounded-lg border border-amber-200 px-2.5 py-1.5">
      <div class="min-w-0">
        <p class="font-bold text-slate-800 truncate">${escapeHtml(item.name)}</p>
        <p class="text-[11px] text-slate-500 tabular-nums">${formatCurrency(item.price)} x ${item.qty} = <b>${formatCurrency(round2(item.price * item.qty))}</b></p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" onclick="adjustCheckoutExtraQty(${idx}, -1)" class="w-7 h-7 rounded bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer">-</button>
        <button type="button" onclick="adjustCheckoutExtraQty(${idx}, 1)" class="w-7 h-7 rounded bg-amber-500 hover:bg-amber-600 text-white font-bold cursor-pointer">+</button>
      </div>
    </div>
  `).join('');
}

function openCheckoutModal(billId) {
  const bill = (appState.activeBills || []).find((b) => b.id === billId);
  if (!bill) return;
  checkoutBillId = bill.id;
  checkoutCashEdited = false;
  checkoutExtraItems = [];
  clearPaymentSlip('co');
  document.getElementById('co-subtitle').textContent = `บิล #${bill.billNo} • ${bill.customerName}`;
  document.getElementById('co-fish-weight').value = String(bill.fishWeightKg || 0);
  document.getElementById('co-discount').value = String(bill.discount || 0);
  renderCheckoutExtraItems();
  setCheckoutMethod('cash');
  updateCheckoutTotals();
  openModal('modal-checkout');
}

function setCheckoutMethod(method) {
  checkoutPaymentMethod = method;
  document.querySelectorAll('.co-pm-btn').forEach((btn) => {
    const active = btn.dataset.pm === method;
    btn.className = `co-pm-btn py-2 rounded-xl border text-xs font-bold cursor-pointer ${active ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 text-slate-600'}`;
  });
  document.getElementById('co-cash-section').classList.toggle('hidden', method !== 'cash');
  const coSlip = document.getElementById('co-slip-section');
  if (coSlip) coSlip.classList.toggle('hidden', method !== 'transfer');
  updateCheckoutChangeOnly();
}

function adjustCheckoutFish(delta) {
  const el = document.getElementById('co-fish-weight');
  el.value = String(round2(Math.max(0, (Number(el.value) || 0) + delta)));
  updateCheckoutTotals();
}

function setCheckoutFish(val) {
  document.getElementById('co-fish-weight').value = String(val);
  updateCheckoutTotals();
}

function setCheckoutCashQuick(val) {
  const bill = (appState.activeBills || []).find((b) => b.id === checkoutBillId);
  if (!bill) return;
  const t = getCheckoutPreviewTotals(bill);
  checkoutCashEdited = true;
  document.getElementById('co-cash-received').value = val === 'exact' ? String(t.amountDue) : String(val);
  updateCheckoutChangeOnly();
}

function getCheckoutPreviewTotals(bill) {
  const fishWeightKg = Math.max(0, Number(document.getElementById('co-fish-weight')?.value) || 0);
  const discount = Math.max(0, Number(document.getElementById('co-discount')?.value) || 0);
  const base = calcBillTotals({ ...bill, fishWeightKg, discount });
  const extraOrderTotal = round2(checkoutExtraItems.reduce((s, o) => s + (Number(o.price) || 0) * (Number(o.qty) || 0), 0));
  const fullBillTotal = round2(Math.max(0, base.rodTotal + base.orderTotal + base.fishTotal + extraOrderTotal - discount));
  const logs = Array.isArray(bill?.paymentLogs) ? bill.paymentLogs : [];
  let alreadyPaidAmount = 0;
  if (logs.length > 0) {
    alreadyPaidAmount = round2(logs
      .filter((l) => l && !l.isUnpaid && l.paymentMethod !== 'unpaid')
      .reduce((s, l) => s + (Number(l.amount) || 0), 0));
  } else {
    const paidRodAmt = (bill.rods || []).reduce((s, r) => {
      const pq = r.paid === true && r.paidQty === undefined ? (Number(r.qty) || 0) : Math.min(Number(r.qty) || 0, Number(r.paidQty) || 0);
      return s + (Number(r.price) || 0) * pq;
    }, 0);
    const paidOrderAmt = (bill.orders || []).reduce((s, o) => {
      const pq = o.paid === true && o.paidQty === undefined ? (Number(o.qty) || 0) : Math.min(Number(o.qty) || 0, Number(o.paidQty) || 0);
      return s + (Number(o.price) || 0) * pq;
    }, 0);
    alreadyPaidAmount = round2(paidRodAmt + paidOrderAmt);
  }
  const amountDue = round2(Math.max(0, fullBillTotal - alreadyPaidAmount));
  return { ...base, extraOrderTotal, alreadyPaidAmount, amountDue, fullBillTotal };
}

function updateCheckoutTotals() {
  const bill = (appState.activeBills || []).find((b) => b.id === checkoutBillId);
  if (!bill) return;
  const t = getCheckoutPreviewTotals(bill);
  document.getElementById('co-fish-rate-info').textContent = `ฟรี ${formatKg(t.freeFishKg)} กก. • เกิน ${formatCurrency(t.fishPricePerKg)}/กก.`;
  document.getElementById('co-fish-calc-text').textContent = `คิดส่วนเกิน ${formatKg(t.chargedFishKg)} กก. = ${formatCurrency(t.fishTotal)}`;
  const coOrdersEl = document.getElementById('co-orders-list');
  const coOrdersCountEl = document.getElementById('co-orders-count');
  const coOrders = Array.isArray(bill.orders) ? bill.orders : [];
  if (coOrdersCountEl) coOrdersCountEl.textContent = `${coOrders.length} รายการ`;
  if (coOrdersEl) {
    coOrdersEl.innerHTML = coOrders.length === 0
      ? '<p class="text-[11px] text-slate-400">ไม่มีรายการสินค้าเพิ่มเติมในบิลนี้</p>'
      : coOrders.map((o, idx) => {
          const qty = Number(o.qty) || 0;
          const lineTotal = round2((Number(o.price) || 0) * qty);
          const isPaidItem = ((Number(o.paidQty) || 0) >= qty && qty > 0) || o.paid === true;
          return `
            <div class="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
              <div class="min-w-0">
                <p class="font-semibold text-slate-800 truncate">${escapeHtml(o.name)} x${qty}</p>
                <p class="text-[10px] ${isPaidItem ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}">${isPaidItem ? 'จ่ายแล้ว' : 'ยังไม่ชำระ'}</p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span class="font-bold text-slate-900 tabular-nums">${formatCurrency(lineTotal)}</span>
                <button type="button" onclick="removeBillOrder('${bill.id}', ${idx}, true)" class="min-h-[32px] px-2 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 text-[11px] font-bold cursor-pointer" title="ลบรายการนี้">🗑️ ลบ</button>
              </div>
            </div>
          `;
        }).join('');
  }
  document.getElementById('co-rod-total').textContent = formatCurrency(t.rodTotal);
  document.getElementById('co-order-total').textContent = formatCurrency(t.orderTotal);
  document.getElementById('co-fish-total').textContent = formatCurrency(t.fishTotal);
  document.getElementById('co-extra-total').textContent = formatCurrency(t.extraOrderTotal);
  document.getElementById('co-extra-total-row')?.classList.toggle('hidden', t.extraOrderTotal <= 0);
  const paidRow = document.getElementById('co-paid-already-row');
  const paidEl = document.getElementById('co-paid-already');
  if (paidRow) paidRow.classList.toggle('hidden', t.alreadyPaidAmount <= 0);
  if (paidEl) paidEl.textContent = '-' + formatCurrency(t.alreadyPaidAmount);
  document.getElementById('co-grand-total').textContent = formatCurrency(t.amountDue);
  const fullEl = document.getElementById('co-full-bill-total');
  if (fullEl) fullEl.textContent = formatCurrency(t.fullBillTotal);
  const cashEl = document.getElementById('co-cash-received');
  if (cashEl && !checkoutCashEdited) cashEl.value = String(t.amountDue);
  updateCheckoutChangeOnly();
}

function updateCheckoutChangeOnly() {
  const bill = (appState.activeBills || []).find((b) => b.id === checkoutBillId);
  if (!bill) return;
  const t = getCheckoutPreviewTotals(bill);
  const cash = Number(document.getElementById('co-cash-received')?.value) || 0;
  document.getElementById('co-change').textContent = formatCurrency(Math.max(0, round2(cash - t.amountDue)));
  document.getElementById('co-cash-warn').classList.toggle('hidden', checkoutPaymentMethod !== 'cash' || cash >= t.amountDue);
}

async function loadReceiptLogoImage() {
  try {
    const logoEl = document.querySelector('#modal-paid-bill-detail img');
    const src = logoEl && logoEl.src ? logoEl.src : '';
    if (!src) return null;
    if (logoEl && logoEl.complete && logoEl.naturalWidth > 0) return logoEl;
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  } catch (err) {
    return null;
  }
}

function drawRoundRect_(ctx, x, y, w, h, r, fill, stroke) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}

async function generateReceiptImageDataUrl(bill) {
  const rods = Array.isArray(bill?.rods) ? bill.rods : [];
  const fishOnlyRodCount = Math.max(0, Number(bill?.fishOnlyRodCount) || 0);
  const orders = Array.isArray(bill?.orders) ? bill.orders : [];
  const rodTotal = bill?.rodTotal != null ? Number(bill.rodTotal) : round2(rods.reduce((s, r) => s + (Number(r.price) || 0) * (Number(r.qty) || 0), 0));
  const orderTotal = bill?.orderTotal != null ? Number(bill.orderTotal) : round2(orders.reduce((s, o) => s + (Number(o.price) || 0) * (Number(o.qty) || 0), 0));
  const fishKg = Math.max(0, Number(bill?.fishWeightKg) || 0);
  const fishTotal = Number(bill?.fishTotal) || 0;
  const discount = Math.max(0, Number(bill?.discount) || 0);
  const grandTotal = Number(bill?.grandTotal) || 0;
  const hasSplit = bill?.paidAtCheckout != null;
  const bd = calcBillPaymentBreakdown(bill);
  const isCash = bill?.paymentMethod === 'cash';
  const showLogs = bd.rounds.length > 1 || bd.rounds.some((r) => !!r.slipImageUrl);

  const W = 560;
  const pad = 26;
  const innerW = W - pad * 2;
  const cardPad = 14;
  const fontSans = "'Noto Sans Thai', 'Inter', sans-serif";

  // คำนวณความสูงรวมตามแต่ละการ์ดให้ตรงกับหน้าใบเสร็จตอนปิดบิล
  const headerH = 148;
  const metaH = 102 + (bill?.openedAt ? 22 : 0);
  const rodsDisplayCount = rods.length + (fishOnlyRodCount > 0 ? 1 : 0);
  const rodsCardH = 38 + Math.max(1, rodsDisplayCount) * 24 + 12;
  const ordersCardH = 38 + Math.max(1, orders.length) * 24 + 12;
  const hasFish = fishKg > 0 || fishTotal > 0;
  const fishCardH = hasFish ? 64 : 0;
  const totalsH = 26 + 3 * 24 + (discount > 0 ? 24 : 0) + 42 + (hasSplit ? 48 : 0);
  const payCardH = 42 + (isCash ? 48 : 0);
  const logsCardH = showLogs ? (40 + bd.rounds.length * 56) : 0;
  const gap = 14;
  const H = 20 + headerH + metaH + gap + rodsCardH + gap + ordersCardH + (hasFish ? gap + fishCardH : 0) + gap + totalsH + gap + payCardH + (showLogs ? gap + logsCardH : 0) + 28;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const logoImg = await loadReceiptLogoImage();
  let y = 22;

  // 1) Header: โลโก้ + ชื่อบ่อ + ใบเสร็จรับเงิน (เส้นประด้านล่างเหมือนหน้าปิดบิล)
  if (logoImg) {
    const logoSize = 72;
    const aspect = logoImg.width && logoImg.height ? logoImg.width / logoImg.height : 1;
    const lw = aspect >= 1 ? logoSize : logoSize * aspect;
    const lh = aspect >= 1 ? logoSize / aspect : logoSize;
    ctx.drawImage(logoImg, (W - lw) / 2, y + (logoSize - lh) / 2, lw, lh);
  } else {
    ctx.fillStyle = '#dcfce7';
    ctx.beginPath();
    ctx.arc(W / 2, y + 36, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#14532d';
    ctx.font = `bold 24px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.fillText('ส4', W / 2, y + 45);
  }
  y += 88;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = `bold 20px ${fontSans}`;
  ctx.fillText(appState?.settings?.pondName || 'บ่อตกปลาสาย 4 ฟิชชิ่ง', W / 2, y);
  y += 22;
  ctx.fillStyle = '#64748b';
  ctx.font = `bold 13px ${fontSans}`;
  ctx.fillText('ใบเสร็จรับเงิน', W / 2, y);
  y += 16;

  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();
  ctx.restore();
  y += 22;

  // 2) Meta: ป้ายเลขบิล + ประเภท + ตำแหน่ง + ชื่อลูกค้า + เวลา
  ctx.textAlign = 'left';
  let bx = pad;
  const billNoText = `#${bill?.billNo || '-'}`;
  ctx.font = `bold 14px ${fontSans}`;
  const bnoW = Math.max(58, ctx.measureText(billNoText).width + 22);
  drawRoundRect_(ctx, bx, y - 2, bnoW, 26, 8, '#dcfce7', null);
  ctx.fillStyle = '#166534';
  ctx.textAlign = 'center';
  ctx.fillText(billNoText, bx + bnoW / 2, y + 16);
  bx += bnoW + 8;

  if (bill?.isWalkin) {
    const typeTxt = getWalkinBadgeLabel(bill);
    ctx.font = `bold 12px ${fontSans}`;
    const tw = ctx.measureText(typeTxt).width + 18;
    drawRoundRect_(ctx, bx, y, tw, 22, 6, '#e0e7ff', null);
    ctx.fillStyle = '#4338ca';
    ctx.textAlign = 'center';
    ctx.fillText(typeTxt, bx + tw / 2, y + 15);
    bx += tw + 8;
  }
  if (bill?.spot) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = `600 13px ${fontSans}`;
    ctx.fillText(bill.spot, bx, y + 16);
  }
  y += 38;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = `bold 20px ${fontSans}`;
  ctx.fillText(bill?.customerName || 'ลูกค้า', pad, y);
  y += 22;

  const paidDate = toLocalDateStr(bill?.paidAt || new Date().toISOString());
  const paidTime = formatTimeTH(bill?.paidAt || new Date().toISOString());
  ctx.fillStyle = '#64748b';
  ctx.font = `13px ${fontSans}`;
  ctx.fillText(
    bill?.openedAt
      ? `วันที่ ${paidDate} • เปิด ${formatTimeTH(bill.openedAt)} น. - ปิด ${paidTime} น.`
      : `ชำระเมื่อ ${paidDate} เวลา ${paidTime} น.`,
    pad,
    y
  );
  y += 18;
  ctx.fillStyle = '#94a3b8';
  ctx.font = `11px ${fontSans}`;
  ctx.fillText(`รหัสบิล: ${bill?.id || '-'}`, pad, y);
  y += 20;
  if (bill?.openedAt) {
    ctx.fillStyle = '#15803d';
    ctx.font = `bold 13px ${fontSans}`;
    ctx.fillText(`ระยะเวลาที่เปิดบิล: ${formatDuration(bill.openedAt, bill.paidAt)}`, pad, y);
    y += 22;
  }

  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();
  y += gap;

  // 3) การ์ดรายการคันเบ็ด
  drawRoundRect_(ctx, pad, y, innerW, rodsCardH, 12, '#ffffff', '#e2e8f0');
  let ry = y + 24;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e293b';
  ctx.font = `bold 14px ${fontSans}`;
  ctx.fillText('รายการคันเบ็ด', pad + cardPad, ry);
  ry += 22;
  if (rods.length === 0 && fishOnlyRodCount <= 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `13px ${fontSans}`;
    ctx.fillText('ไม่มีคันเบ็ดในบิลนี้', pad + cardPad, ry);
  } else {
    rods.forEach((r) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#334155';
      ctx.font = `13px ${fontSans}`;
      ctx.fillText(`${r.name} x${r.qty}`.slice(0, 36), pad + cardPad, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 13px ${fontSans}`;
      ctx.fillText(formatCurrency((Number(r.price) || 0) * (Number(r.qty) || 0)), W - pad - cardPad, ry);
      ry += 24;
    });
    if (fishOnlyRodCount > 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0369a1';
      ctx.font = `13px ${fontSans}`;
      ctx.fillText(`สิทธิ์ปลาฟรี (ไม่คิดค่าคันเบ็ด) x${fishOnlyRodCount}`.slice(0, 38), pad + cardPad, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0369a1';
      ctx.font = `bold 13px ${fontSans}`;
      ctx.fillText(formatCurrency(0), W - pad - cardPad, ry);
      ry += 24;
    }
  }
  y += rodsCardH + gap;

  // 4) การ์ดสินค้าเพิ่มเติม
  drawRoundRect_(ctx, pad, y, innerW, ordersCardH, 12, '#ffffff', '#e2e8f0');
  let oy = y + 24;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e293b';
  ctx.font = `bold 14px ${fontSans}`;
  ctx.fillText('สินค้าเพิ่มเติม', pad + cardPad, oy);
  oy += 22;
  if (orders.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `13px ${fontSans}`;
    ctx.fillText('ไม่มีสินค้าเพิ่มเติม', pad + cardPad, oy);
  } else {
    orders.forEach((o) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#334155';
      ctx.font = `13px ${fontSans}`;
      ctx.fillText(`${o.name} x${o.qty}`.slice(0, 36), pad + cardPad, oy);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 13px ${fontSans}`;
      ctx.fillText(formatCurrency((Number(o.price) || 0) * (Number(o.qty) || 0)), W - pad - cardPad, oy);
      oy += 24;
    });
  }
  y += ordersCardH + gap;

  // 5) การ์ดปลาชั่งออก (สีฟ้าเหมือนหน้าปิดบิล)
  if (hasFish) {
    drawRoundRect_(ctx, pad, y, innerW, fishCardH, 12, '#f0f9ff', '#bae6fd');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0c4a6e';
    ctx.font = `bold 14px ${fontSans}`;
    ctx.fillText(`น้ำหนักปลาชั่งออก: ${formatKg(fishKg)} กก.`, pad + cardPad, y + 26);
    ctx.fillStyle = '#0369a1';
    ctx.font = `13px ${fontSans}`;
    ctx.fillText(`ค่าปลาส่วนเกิน: ${formatCurrency(fishTotal)}`, pad + cardPad, y + 48);
    y += fishCardH + gap;
  }

  // 6) สรุปยอดเงิน
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();
  y += 22;

  const drawSummaryRow = (label, val, lColor = '#334155', rColor = '#0f172a', lFont = `13px ${fontSans}`, rFont = `bold 13px ${fontSans}`, step = 24) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = lColor;
    ctx.font = lFont;
    ctx.fillText(label, pad, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = rColor;
    ctx.font = rFont;
    ctx.fillText(val, W - pad, y);
    y += step;
  };

  drawSummaryRow('ค่าคันเบ็ด', formatCurrency(rodTotal));
  drawSummaryRow('ค่าสินค้าเพิ่มเติม', formatCurrency(orderTotal));
  drawSummaryRow('ค่าปลาชั่งออก', formatCurrency(fishTotal));
  if (discount > 0) drawSummaryRow('ส่วนลด', `-${formatCurrency(discount)}`, '#e11d48', '#e11d48');

  ctx.strokeStyle = '#f1f5f9';
  ctx.beginPath();
  ctx.moveTo(pad, y - 10);
  ctx.lineTo(W - pad, y - 10);
  ctx.stroke();
  y += 12;

  drawSummaryRow('ยอดสุทธิ', formatCurrency(grandTotal), '#0f172a', '#15803d', `bold 18px ${fontSans}`, `bold 20px ${fontSans}`, 28);

  if (hasSplit) {
    drawSummaryRow('จ่ายแล้วระหว่างเปิดบิล (คันเบ็ด/สินค้า)', formatCurrency(bill.alreadyPaidAmount || 0), '#64748b', '#64748b', `13px ${fontSans}`, `600 13px ${fontSans}`, 22);
    drawSummaryRow('ชำระตอนปิดบิล (ปลา/สินค้าตกหล่น)', formatCurrency(bill.paidAtCheckout || 0), '#047857', '#047857', `bold 13px ${fontSans}`, `bold 13px ${fontSans}`, 24);
  }

  y += gap - 8;

  // 7) การ์ดช่องทางชำระ (พื้นเทาอ่อนเหมือนหน้าปิดบิล)
  drawRoundRect_(ctx, pad, y, innerW, payCardH, 12, '#f8fafc', '#e2e8f0');
  let py = y + 26;
  const drawPayRow = (label, val, lColor = '#334155', rColor = '#0f172a', lFont = `13px ${fontSans}`, rFont = `bold 13px ${fontSans}`) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = lColor;
    ctx.font = lFont;
    ctx.fillText(label, pad + cardPad, py);
    ctx.textAlign = 'right';
    ctx.fillStyle = rColor;
    ctx.font = rFont;
    ctx.fillText(val, W - pad - cardPad, py);
    py += 23;
  };
  drawPayRow('ช่องทางชำระ', bd.summaryLabel);
  if (isCash) {
    drawPayRow('รับเงินสด', formatCurrency(bill?.cashReceived ?? grandTotal));
    drawPayRow('เงินทอน', formatCurrency(bill?.change ?? 0), '#047857', '#047857', `bold 13px ${fontSans}`, `bold 13px ${fontSans}`);
  }
  y += payCardH + gap;

  // 8) การ์ดประวัติการชำระหลายรอบ (พื้นฟ้าอ่อนเหมือนหน้าปิดบิล)
  if (showLogs) {
    drawRoundRect_(ctx, pad, y, innerW, logsCardH, 12, '#f0f9ff', '#bae6fd');
    let ly = y + 24;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0c4a6e';
    ctx.font = `bold 13px ${fontSans}`;
    ctx.fillText('ประวัติการชำระเงินทั้งหมด', pad + cardPad, ly);
    ly += 12;
    bd.rounds.forEach((r) => {
      drawRoundRect_(ctx, pad + cardPad, ly, innerW - cardPad * 2, 46, 8, '#ffffff', '#bae6fd');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 13px ${fontSans}`;
      ctx.fillText(String(r.label || 'ชำระเงิน').slice(0, 34), pad + cardPad + 12, ly + 20);
      const timeStr = r.paidAt ? ` • ${formatTimeTH(r.paidAt)} น.` : '';
      ctx.fillStyle = '#64748b';
      ctx.font = `12px ${fontSans}`;
      ctx.fillText(`${r.paymentMethodLabel || ''}${timeStr}`, pad + cardPad + 12, ly + 37);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#15803d';
      ctx.font = `bold 14px ${fontSans}`;
      ctx.fillText(formatCurrency(r.amount), W - pad - cardPad - 12, ly + 27);
      ly += 56;
    });
  }

  return canvas.toDataURL('image/jpeg', 0.85);
}

async function ensureReceiptImageOnDrive(bill) {
  if (!bill || (bill.receiptImageUrl && /^https?:\/\//i.test(bill.receiptImageUrl))) return bill?.receiptImageUrl || '';
  if (!appState?.settings?.webhookUrl) return '';
  try {
    const dataUrl = await generateReceiptImageDataUrl(bill);
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return '';
    const safeBillId = String(bill.id || ('bill_' + (bill.billNo || Date.now()))).replace(/[^a-zA-Z0-9_-]/g, '');
    const up = await uploadImageDataUrlToDrive(dataUrl, `${safeBillId}.jpg`, 'ใบเสร็จ_บ่อตกปลาสาย4');
    if (up && up.imageUrl) {
      bill.receiptImageUrl = up.imageUrl;
      return up.imageUrl;
    }
  } catch (err) {
    console.warn('Receipt image upload failed:', err);
  }
  return '';
}

async function confirmCheckout() {
  const idx = (appState.activeBills || []).findIndex((b) => b.id === checkoutBillId);
  if (idx === -1) return;
  const bill = appState.activeBills[idx];
  const fishWeightKg = Math.max(0, Number(document.getElementById('co-fish-weight')?.value) || 0);
  const discount = Math.max(0, Number(document.getElementById('co-discount')?.value) || 0);
  const t = getCheckoutPreviewTotals({ ...bill, fishWeightKg, discount });
  const cash = checkoutPaymentMethod === 'cash' ? (Number(document.getElementById('co-cash-received')?.value) || 0) : t.amountDue;
  if (checkoutPaymentMethod === 'cash' && cash < t.amountDue) {
    showToast('จำนวนเงินสดน้อยกว่ายอดต้องชำระตอนปิดบิล', 'error');
    return;
  }
  if (checkoutPaymentMethod === 'transfer' && checkoutSlipUploadPromise) {
    const btn = document.getElementById('co-confirm-btn');
    const oldText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'กำลังอัปโหลดสลิป...'; }
    try {
      await checkoutSlipUploadPromise;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = oldText || '✅ ยืนยันรับชำระ & ปิดบิล'; }
    }
  }
  const mergedOrders = (bill.orders || []).map((o) => ({ ...o }));
  checkoutExtraItems.forEach((item) => {
    const ex = item.productId ? mergedOrders.find((o) => o.productId === item.productId) : null;
    if (ex) ex.qty += Number(item.qty) || 1;
    else mergedOrders.push({ ...item });
  });
  const paid = {
    ...bill,
    orders: mergedOrders,
    isUnassigned: false,
    type: bill.type === 'unassigned' ? 'standard' : (bill.type || 'standard'),
    fishWeightKg,
    discount,
    rodTotal: t.rodTotal,
    orderTotal: round2(t.orderTotal + t.extraOrderTotal),
    extraOrderTotal: t.extraOrderTotal,
    orderCost: calcBillOrderCost({ orders: mergedOrders }),
    fishTotal: t.fishTotal,
    alreadyPaidAmount: t.alreadyPaidAmount,
    paidAtCheckout: t.amountDue,
    grandTotal: t.fullBillTotal,
    paidAt: new Date().toISOString(),
    paymentMethod: checkoutPaymentMethod,
    cashReceived: cash,
    change: checkoutPaymentMethod === 'cash' ? round2(cash - t.amountDue) : 0,
    slipImageUrl: (checkoutPaymentMethod === 'transfer' && t.amountDue > 0) ? sanitizeDriveImageUrl(checkoutSlipUrl) : ''
  };
  checkoutSlipUrl = '';
  checkoutSlipUploadPromise = null;
  checkoutExtraItems = [];
  appState.activeBills.splice(idx, 1);
  appState.paidBills.unshift(paid);
  selectedBillId = appState.activeBills[0]?.id || null;
  saveState();
  closeModal('modal-checkout');
  if (typeof applyBillSalesToStock === 'function') applyBillSalesToStock(paid);
  renderHeaderAndKPIs();
  renderBillsList();
  showToast(`ปิดบิล #${paid.billNo} เรียบร้อย`);
  openPaidBillDetailModal(paid.id);
  ensureReceiptImageOnDrive(paid).then((rUrl) => {
    if (rUrl) saveState();
  });
}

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
  const sourceBills = sheetHistoryActive ? sheetHistoryBills : (appState.paidBills || []);
  const list = sourceBills.filter((b) => {
    const bDate = b.fromSheet ? (b.dateStr || toLocalDateStr(b.paidAt)) : toLocalDateStr(b.paidAt);
    if (dateQ && bDate !== dateQ) return false;
    if (pmQ !== 'all' && b.paymentMethod !== pmQ) return false;
    if (searchQ && !`${b.billNo || ''} ${b.customerName || ''}`.toLowerCase().includes(searchQ)) return false;
    return true;
  });
  const activeSheetKpi = (sheetHistoryActive && sheetHistorySummary && (!dateQ || sheetHistorySummary.date === dateQ)) ? sheetHistorySummary : null;
  const sheetKpiEl = document.getElementById('history-sheet-kpi');
  if (sheetKpiEl) {
    if (activeSheetKpi) {
      sheetKpiEl.classList.remove('hidden');
      sheetKpiEl.innerHTML = `
        <div class="bg-white rounded-2xl border border-sky-200 p-3.5 space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <p class="text-xs font-extrabold text-sky-900">📊 KPI ประจำวันที่ ${escapeHtml(activeSheetKpi.date || sheetHistoryDate || '-')} (จากชีท สรุปยอดขายรายวัน)</p>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div class="bg-slate-50 rounded-xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">คันเบ็ดรวม</p><p class="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">${Number(activeSheetKpi.totalRods) || 0} คัน</p></div>
            <div class="bg-cyan-50/70 rounded-xl border border-cyan-200 p-3"><p class="text-[11px] text-cyan-800">ปลาชั่งออก</p><p class="text-lg font-extrabold text-cyan-900 tabular-nums mt-0.5">${(Number(activeSheetKpi.totalFishKg) || 0).toFixed(2)} กก.</p></div>
            <div class="bg-amber-50/70 rounded-xl border border-amber-200 p-3"><p class="text-[11px] text-amber-800">รายจ่ายรวม</p><p class="text-lg font-extrabold text-amber-900 tabular-nums mt-0.5">${formatCurrency(activeSheetKpi.totalExpenses)}</p></div>
            <div class="bg-emerald-50 rounded-xl border border-emerald-300 p-3"><p class="text-[11px] text-emerald-800">คงเหลือสุทธิ (หักต้นทุน+รายจ่าย)</p><p class="text-lg font-extrabold text-emerald-900 tabular-nums mt-0.5">${formatCurrency(activeSheetKpi.netProfit)}</p></div>
          </div>
        </div>
      `;
    } else {
      sheetKpiEl.classList.add('hidden');
      sheetKpiEl.innerHTML = '';
    }
  }
  const useSummaryCards = activeSheetKpi && pmQ === 'all' && !searchQ;
  const billCountVal = useSummaryCards ? (Number(activeSheetKpi.billCount) || list.length) : list.length;
  const totalAmt = useSummaryCards ? round2(activeSheetKpi.grandTotal) : round2(list.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0));
  const totalProductCost = useSummaryCards ? round2(activeSheetKpi.totalProductCost) : round2(list.reduce((s, b) => s + calcBillTotalCost(b), 0));
  const totalProfitAfterCost = useSummaryCards ? round2(activeSheetKpi.grossProfit) : round2(totalAmt - totalProductCost);
  const cashAmt = useSummaryCards ? round2(activeSheetKpi.cashTotal) : round2(list.reduce((s, b) => s + calcBillPaymentBreakdown(b).cash, 0));
  const transferAmt = useSummaryCards ? round2(activeSheetKpi.transferTotal) : round2(list.reduce((s, b) => s + calcBillPaymentBreakdown(b).transfer, 0));
  const otherAmt = useSummaryCards ? round2(activeSheetKpi.otherTotal) : round2(list.reduce((s, b) => s + calcBillPaymentBreakdown(b).other, 0));
  document.getElementById('history-summary-cards').innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">จำนวนบิล</p><p class="text-lg font-extrabold mt-1">${billCountVal}</p></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">ยอดขายรวม</p><p class="text-lg font-extrabold text-brand-700 tabular-nums mt-1">${formatCurrency(totalAmt)}</p></div>
    <div class="bg-rose-50/70 rounded-2xl border border-rose-200 p-3"><p class="text-[11px] text-rose-700">ต้นทุนสินค้า + ปลา</p><p class="text-lg font-extrabold text-rose-700 tabular-nums mt-1">${formatCurrency(totalProductCost)}</p></div>
    <div class="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-3"><p class="text-[11px] text-emerald-700">กำไร (หักต้นทุน)</p><p class="text-lg font-extrabold text-emerald-800 tabular-nums mt-1">${formatCurrency(totalProfitAfterCost)}</p></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">เงินสด</p><p class="text-lg font-extrabold tabular-nums mt-1">${formatCurrency(cashAmt)}</p></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">โอนเงิน / QR</p><p class="text-lg font-extrabold tabular-nums mt-1">${formatCurrency(transferAmt)}</p></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-3"><p class="text-[11px] text-slate-500">อื่นๆ</p><p class="text-lg font-extrabold tabular-nums mt-1">${formatCurrency(otherAmt)}</p></div>
  `;
  document.getElementById('history-bills-list').innerHTML = list.length === 0
    ? '<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">ไม่พบบิลที่ชำระแล้ว</div>'
    : list.map((b) => `
      <button type="button" data-bill-id="${escapeHtml(b.id)}" onclick="openPaidBillDetailModal(this.dataset.billId)" class="w-full text-left bg-white rounded-2xl border border-slate-200 hover:border-brand-400 hover:bg-brand-50/30 p-3.5 flex flex-nowrap items-center justify-between gap-3 transition cursor-pointer">
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-extrabold text-brand-700">#${escapeHtml(b.billNo)}</span>
            ${b.isWalkin ? `<span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">${escapeHtml(getWalkinBadgeLabel(b))}</span>` : ''}
            <span class="text-[11px] text-slate-400">${toLocalDateStr(b.paidAt)} • ${paymentMethodLabel(b.paymentMethod)}</span>
          </div>
          <p class="text-sm font-bold text-slate-900 mt-0.5 truncate">${escapeHtml(b.customerName)}</p>
        </div>
        <div class="text-right shrink-0">
          <span class="block text-base font-extrabold text-slate-900 tabular-nums">${formatCurrency(b.grandTotal)}</span>
          <span class="text-[10px] font-bold text-brand-700">ดูรายละเอียด →</span>
        </div>
      </button>
    `).join('');
  renderClosePondHistory();
}

function printReceiptModal() {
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
  if (b.isWalkin) {
    badge.textContent = getWalkinBadgeLabel(b);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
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

// ปิดบ่อตกปลา & Google Apps Script
function openClosePondModal() {
  document.getElementById('cp-date').value = getTodayDateStr();
  document.getElementById('cp-webhook-url').value = appState.settings.webhookUrl || '';
  document.getElementById('cp-status-banner').classList.add('hidden');
  renderClosePondSummary();
  openModal('modal-close-pond');
}

function saveWebhookUrl() {
  appState.settings.webhookUrl = (document.getElementById('cp-webhook-url').value || '').trim();
  saveState();
  showToast('บันทึกลิงก์ Google Sheet เรียบร้อย');
}

function getClosePondPayload(dateStr) {
  const bills = (appState.paidBills || []).filter((b) => toLocalDateStr(b.paidAt) === dateStr);
  const exps = (appState.expenses || []).filter((e) => e.date === dateStr);
  const totalSales = round2(bills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0));
  const totalProductCost = round2(bills.reduce((s, b) => s + calcBillTotalCost(b), 0));
  const grossProfit = round2(totalSales - totalProductCost);
  const totalExpenses = round2(exps.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const netProfit = round2(grossProfit - totalExpenses);
  const totalRods = bills.reduce((s, b) => s + (b.rods || []).reduce((rs, r) => rs + (Number(r.qty) || 0), 0), 0);
  const totalFishKg = round2(bills.reduce((s, b) => s + (Number(b.fishWeightKg) || 0), 0));
  const cashTotal = round2(bills.reduce((s, b) => s + calcBillPaymentBreakdown(b).cash, 0));
  const transferTotal = round2(bills.reduce((s, b) => s + calcBillPaymentBreakdown(b).transfer, 0));
  const otherTotal = round2(bills.reduce((s, b) => s + calcBillPaymentBreakdown(b).other, 0));
  const billDetails = bills.map((b) => {
    const orderCost = calcBillTotalCost(b);
    const grandTotal = Number(b.grandTotal) || 0;
    const profit = round2(grandTotal - orderCost);
    const bd = calcBillPaymentBreakdown(b);
    return {
      id: b.id,
      date: dateStr,
      time: b.paidAt ? formatTimeTH(b.paidAt) : '',
      billNo: b.billNo,
      customerName: b.customerName,
      spot: b.spot || '',
      type: b.isWalkin ? (getWalkinBadgeLabel(b) === 'ไม่เปิดบิล/ชั่งปลาออก' ? 'ไม่เปิดบิล/ชั่งปลาออก' : 'ขายหน้าร้าน') : 'บิลปกติ',
      rodsText: [
        ...(b.rods || []).map((r) => `${r.name} x${r.qty}`),
        ...(Number(b.fishOnlyRodCount) > 0 ? [`สิทธิ์ปลาฟรี (ไม่คิดค่าคันเบ็ด) x${Number(b.fishOnlyRodCount)}`] : [])
      ].join(', '),
      ordersText: (b.orders || []).map((o) => `${o.name} x${o.qty}`).join(', '),
      fishWeightKg: Number(b.fishWeightKg) || 0,
      fishTotal: Number(b.fishTotal) || 0,
      discount: Number(b.discount) || 0,
      grandTotal,
      orderCost,
      profit,
      paymentMethod: bd.summaryLabel,
      cashPaid: bd.cash,
      transferPaid: bd.transfer,
      otherPaid: bd.other,
      totalReceived: round2(bd.totalReceived > 0 ? bd.totalReceived : (Number(b.grandTotal) || 0)),
      cashReceived: round2(bd.totalReceived > 0 ? bd.totalReceived : (Number(b.cashReceived) || Number(b.grandTotal) || 0)),
      change: Number(b.change) || 0,
      receiptImageUrl: sanitizeDriveImageUrl(b.receiptImageUrl || ''),
      slipImageUrl: bd.slipUrls[bd.slipUrls.length - 1] || '',
      ticketNumbersText: formatTicketList(b.ticketNumbers || []),
      slipImageUrls: bd.slipUrls,
      paymentRounds: bd.rounds.map((r) => ({ ...r, time: r.paidAt ? formatTimeTH(r.paidAt) : (b.paidAt ? formatTimeTH(b.paidAt) : '') }))
    };
  });
  const activityDetails = (appState.activityLogs || [])
    .filter((l) => String(l.date || '') === dateStr)
    .map((l) => {
      const itemsText = Array.isArray(l.items) && l.items.length > 0
        ? l.items.map((it) => `${it.name} x${it.qty}${it.unit ? ' ' + it.unit : ''}`).join(', ')
        : String(l.itemName || '');
      const typeLabel = l.type === 'mixed' ? 'สินค้า+เงินรางวัล' : (l.type === 'cash' ? 'เงินรางวัล' : 'แจกสินค้า');
      const prodCost = round2(Number(l.totalProductCost !== undefined ? l.totalProductCost : (l.type === 'product' ? l.totalCost : 0)) || 0);
      const cashAmt = round2(Number(l.cashAmount) || 0);
      const totalCostAll = round2(Number(l.totalCost !== undefined ? l.totalCost : (prodCost + cashAmt)) || (prodCost + cashAmt));
      return {
        id: String(l.id || ''),
        actId: String(l.id || ''),
        actBillNo: String(l.actBillNo || l.id || ''),
        date: String(l.date || dateStr),
        time: l.createdAt ? formatTimeTH(l.createdAt) : (l.time || ''),
        ticketNumber: normalizeTicketNumber(l.ticketNumber),
        claimRound: Number(l.claimRound) || 0,
        eventName: String(l.eventName || ''),
        linkedBillNo: String(l.linkedBillNo || ''),
        type: typeLabel,
        itemsText,
        itemName: itemsText,
        qty: Math.max(0, Number(l.qty) || 1),
        unit: String(l.unit || (l.type === 'cash' ? 'บาท' : '')),
        cashAmount: cashAmt,
        totalCost: totalCostAll,
        value: totalCostAll,
        status: l.status === 'voided' ? 'voided' : 'active',
        voidReason: String(l.voidReason || ''),
        recipient: String(l.recipient || ''),
        note: String(l.note || ''),
        paymentMethod: cashAmt > 0 ? paymentMethodLabel(l.paymentMethod || 'cash') : '',
        receiptImageUrl: String(l.receiptImageUrl || ''),
        handoverImageUrl: String(l.handoverImageUrl || ''),
        expenseId: String(l.expenseId || '')
      };
    });
  return {
    stockSnapshot: (appState.products || []).map((p) => {
      const opening = Math.max(0, Number(p.openingStock) || 0);
      const purchased = Math.max(0, Number(p.purchasedStock) || 0);
      const sold = Math.max(0, Number(p.soldQty) || 0);
      const gift = Math.max(0, Number(p.giftQty) || 0);
      const remaining = Math.max(0, opening + purchased - sold - gift);
      return {
        category: p.category || 'อื่นๆ',
        name: p.name,
        unit: p.unit || '',
        openingStock: opening,
        purchasedStock: purchased,
        soldQty: sold,
        giftQty: gift,
        remainingStock: remaining,
        cost: Math.max(0, Number(p.cost) || 0),
        price: Math.max(0, Number(p.price) || 0)
      };
    }),
    action: 'close_pond',
    summary: { date: dateStr, billCount: bills.length, totalRods, totalFishKg, cashTotal, transferTotal, otherTotal, totalSales, totalProductCost, grossProfit, totalExpenses, netProfit },
    billDetails,
    activityDetails
  };
}

function selectClosePondDate(dateStr) {
  const input = document.getElementById('cp-date');
  if (!input || !dateStr) return;
  input.value = dateStr;
  document.getElementById('cp-status-banner')?.classList.add('hidden');
  renderClosePondSummary();
}

function renderClosePondPendingDatesBanner(selectedDate) {
  const banner = document.getElementById('cp-pending-dates-banner');
  if (!banner) return;
  const byDate = {};
  (appState.paidBills || []).forEach((b) => {
    const d = toLocalDateStr(b.paidAt);
    if (!d || d === selectedDate) return;
    if (!byDate[d]) byDate[d] = { count: 0, total: 0 };
    byDate[d].count += 1;
    byDate[d].total = round2(byDate[d].total + (Number(b.grandTotal) || 0));
  });
  const pendingDates = Object.keys(byDate).sort();
  if (pendingDates.length === 0) {
    banner.innerHTML = '';
    banner.classList.add('hidden');
    return;
  }
  banner.innerHTML = `
    <p class="font-bold">⚠️ พบบิลที่ชำระแล้วค้างส่งจากวันที่อื่น</p>
    <div class="flex flex-wrap gap-2">
      ${pendingDates.map((d) => {
        const info = byDate[d];
        return `<button type="button" onclick="selectClosePondDate('${escapeHtml(d)}')" class="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100 border border-amber-400 text-amber-900 text-xs font-bold cursor-pointer transition">สลับไปวันที่ ${escapeHtml(d)} (${info.count} บิล • ${formatCurrency(info.total)})</button>`;
      }).join('')}
    </div>
  `;
  banner.classList.remove('hidden');
}

function renderClosePondSummary() {
  const dateStr = document.getElementById('cp-date').value || getTodayDateStr();
  renderClosePondPendingDatesBanner(dateStr);
  const { summary } = getClosePondPayload(dateStr);
  document.getElementById('cp-summary-grid').innerHTML = `
    <div class="rounded-xl bg-slate-50 border p-3"><p class="text-[11px] text-slate-500">จำนวนบิล</p><p class="text-lg font-extrabold">${summary.billCount}</p></div>
    <div class="rounded-xl bg-slate-50 border p-3"><p class="text-[11px] text-slate-500">คันเบ็ดรวม</p><p class="text-lg font-extrabold">${summary.totalRods}</p></div>
    <div class="rounded-xl bg-slate-50 border p-3"><p class="text-[11px] text-slate-500">ปลาชั่งออก</p><p class="text-lg font-extrabold">${formatKg(summary.totalFishKg)} กก.</p></div>
    <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3"><p class="text-[11px] text-emerald-700">รายรับรวม (อื่นๆ ${formatCurrency(summary.otherTotal)})</p><p class="text-lg font-extrabold text-emerald-800 tabular-nums">${formatCurrency(summary.totalSales)}</p></div>
    <div class="rounded-xl bg-rose-50 border border-rose-200 p-3"><p class="text-[11px] text-rose-700">ต้นทุนสินค้า + รายจ่าย</p><p class="text-lg font-extrabold text-rose-800 tabular-nums">${formatCurrency(round2(summary.totalProductCost + summary.totalExpenses))}</p><p class="text-[10px] text-rose-600 tabular-nums">ต้นทุน ${formatCurrency(summary.totalProductCost)} • จ่าย ${formatCurrency(summary.totalExpenses)}</p></div>
    <div class="rounded-xl bg-amber-50 border border-amber-200 p-3"><p class="text-[11px] text-amber-700">กำไรสุทธิ</p><p class="text-lg font-extrabold text-amber-900 tabular-nums">${formatCurrency(summary.netProfit)}</p></div>
  `;
}

function setClosePondStatus(msg, isError = false) {
  const el = document.getElementById('cp-status-banner');
  el.className = `rounded-xl p-3 text-xs font-bold ${isError ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`;
  el.textContent = msg;
  el.classList.remove('hidden');
}

function setClosePondProgress(pct, text, show = true) {
  const wrap = document.getElementById('cp-progress-wrap');
  const bar = document.getElementById('cp-progress-bar');
  const pctEl = document.getElementById('cp-progress-pct');
  const textEl = document.getElementById('cp-progress-text');
  if (!wrap) return;
  wrap.classList.toggle('hidden', !show);
  if (!show) return;
  const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  if (bar) bar.style.width = `${clamped}%`;
  if (pctEl) pctEl.textContent = `${clamped}%`;
  if (textEl && text != null) textEl.textContent = text;
}

async function testWebhookConnection() {
  const url = (document.getElementById('cp-webhook-url').value || '').trim();
  if (!url) { setClosePondStatus('กรุณากรอกลิงก์ Web App ก่อน', true); return; }
  try {
    const res = await apiPost(url, { action: 'ping' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    setClosePondStatus(json.ok ? 'เชื่อมต่อ Google Sheet สำเร็จ!' : (json.error || 'การเชื่อมต่อผิดพลาด'), !json.ok);
  } catch (e) {
    setClosePondStatus('เชื่อมต่อไม่สำเร็จ: ' + e.message, true);
  }
}

async function handleClosePondSendClick() {
  const url = (document.getElementById('cp-webhook-url').value || '').trim();
  if (!url) { setClosePondStatus('กรุณากรอกลิงก์ Google Apps Script ก่อน', true); return; }
  const dateStr = document.getElementById('cp-date').value || getTodayDateStr();
  const payload = getClosePondPayload(dateStr);
  const alreadyClosed = (appState.closePondHistory || []).some((h) => h.date === dateStr);
  if (alreadyClosed && payload.summary.billCount === 0) {
    setClosePondStatus(`วันที่ ${dateStr} ปิดบ่อไปแล้วและไม่มีบิลใหม่ค้างส่ง ระบบป้องกันการเขียนทับยอดขายเป็น 0`, true);
    return;
  }
  if (payload.summary.billCount === 0 && payload.summary.totalExpenses === 0) {
    setClosePondStatus(`ไม่พบบิลหรือรายจ่ายของวันที่ ${dateStr}`, true);
    return;
  }
  appState.settings.webhookUrl = url;
  saveState();
  const btn = document.getElementById('cp-send-btn');
  btn.disabled = true;
  btn.textContent = 'กำลังปิดบ่อตกปลา...';
  setClosePondProgress(5, 'กำลังเตรียมข้อมูลปิดบ่อ...');
  try {
    const dayBills = (appState.paidBills || []).filter((b) => toLocalDateStr(b.paidAt) === dateStr);
    const totalBills = Math.max(1, dayBills.length);
    let generatedAny = false;
    let failedReceiptCount = 0;
    let failedSlipCount = 0;
    for (let i = 0; i < dayBills.length; i++) {
      const billObj = dayBills[i];
      const safeBillId = String(billObj.id || ('bill_' + (billObj.billNo || Date.now()))).replace(/[^a-zA-Z0-9_-]/g, '');
      const stepPct = 10 + Math.round((i / totalBills) * 65);
      setClosePondProgress(stepPct, `กำลังอัปโหลดรูปบิล #${billObj.billNo || (i + 1)} (${i + 1}/${dayBills.length})...`);
      const pendingMidLogs = Array.isArray(billObj.paymentLogs)
        ? billObj.paymentLogs.filter((lg) => lg && typeof lg.slipImageUrl === 'string' && lg.slipImageUrl.startsWith('data:image/'))
        : [];
      const hasCheckoutSlip = typeof billObj.slipImageUrl === 'string' && billObj.slipImageUrl.startsWith('data:image/');
      const totalPendingSlips = pendingMidLogs.length + (hasCheckoutSlip ? 1 : 0);
      let slipSeq = 0;
      if (hasCheckoutSlip) {
        slipSeq += 1;
        const sName = totalPendingSlips > 1 ? `${safeBillId}_${slipSeq}.jpg` : `${safeBillId}.jpg`;
        try {
          const up = await uploadImageDataUrlToDrive(billObj.slipImageUrl, sName, 'สลิปโอนเงิน_บ่อตกปลาสาย4');
          if (up && up.imageUrl) { billObj.slipImageUrl = up.imageUrl; generatedAny = true; }
          else failedSlipCount += 1;
        } catch (err) { failedSlipCount += 1; console.warn('Slip upload failed:', err); }
      }
      if (Array.isArray(billObj.paymentLogs)) {
        for (let j = 0; j < billObj.paymentLogs.length; j++) {
          const lg = billObj.paymentLogs[j];
          if (lg && typeof lg.slipImageUrl === 'string' && lg.slipImageUrl.startsWith('data:image/')) {
            slipSeq += 1;
            const sName = totalPendingSlips > 1 ? `${safeBillId}_${slipSeq}.jpg` : `${safeBillId}.jpg`;
            try {
              const up = await uploadImageDataUrlToDrive(lg.slipImageUrl, sName, 'สลิปโอนเงิน_บ่อตกปลาสาย4');
              if (up && up.imageUrl) { lg.slipImageUrl = up.imageUrl; generatedAny = true; }
              else failedSlipCount += 1;
            } catch (err) { failedSlipCount += 1; console.warn('Mid-day slip upload failed:', err); }
          }
        }
      }
      if (!billObj.receiptImageUrl) {
        const uploadedUrl = await ensureReceiptImageOnDrive(billObj);
        if (uploadedUrl) generatedAny = true;
        else failedReceiptCount += 1;
      }
    }
    const dayActs = (appState.activityLogs || []).filter((l) => String(l.date || '') === dateStr);
    for (let i = 0; i < dayActs.length; i++) {
      const act = dayActs[i];
      if (act && typeof act.handoverImageUrl === 'string' && act.handoverImageUrl.startsWith('data:image/')) {
        const safeActId = String(act.id || ('act_' + Date.now())).replace(/[^a-zA-Z0-9_-]/g, '');
        try {
          const up = await uploadImageDataUrlToDrive(act.handoverImageUrl, `${safeActId}_prize.jpg`, 'มอบรางวัล_บ่อตกปลาสาย4');
          if (up && up.imageUrl) { act.handoverImageUrl = up.imageUrl; generatedAny = true; }
        } catch (err) { console.warn('Handover photo upload failed:', err); }
      }
    }
    if (generatedAny) saveState(true);
    setClosePondProgress(80, 'กำลังส่งข้อมูลเข้า Google Sheet...');
    const finalPayload = getClosePondPayload(dateStr);
    const res = await apiPost(url, finalPayload);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'บันทึกไม่สำเร็จ');
    if (!json.sheets || !json.sheets.summary || !json.sheets.bills) {
      throw new Error('Apps Script ยังไม่รองรับการแยกชีทสรุปและรายละเอียดบิล กรุณาอัปเดตโค้ดใหม่');
    }
    setClosePondProgress(95, 'กำลังยกยอดสต๊อกและอัปเดตหน้าจอ...');
    const beforeCount = appState.paidBills.length;
    appState.paidBills = appState.paidBills.filter((b) => toLocalDateStr(b.paidAt) !== dateStr);
    const deletedCount = beforeCount - appState.paidBills.length;
    if (appState.activeBills.length === 0 && appState.paidBills.length === 0) appState.billCounter = 1;
    appState.closePondHistory.unshift({
      date: dateStr,
      billCount: payload.summary.billCount,
      deletedCount,
      netProfit: payload.summary.netProfit,
      savedAt: new Date().toISOString()
    });
    if (Array.isArray(appState.products)) {
      appState.products.forEach((p) => {
        const remain = getProductRemainingStock(p);
        p.openingStock = remain;
        p.purchasedStock = 0;
        p.soldQty = 0;
        p.giftQty = 0;
      });
      appState.stockRolloverDate = getTodayDateStr();
    }
    const tReg = ensureTicketRegistry();
    tReg[dateStr] = [];
    saveState();
    renderHeaderAndKPIs();
    renderHistory();
    renderClosePondSummary();
    if (typeof renderStockTable === 'function') renderStockTable();
    const warnParts = [];
    if (failedReceiptCount > 0) warnParts.push(`อัปโหลดใบเสร็จไม่สำเร็จ ${failedReceiptCount} บิล`);
    if (failedSlipCount > 0) warnParts.push(`อัปโหลดสลิปไม่สำเร็จ ${failedSlipCount} รูป`);
    if (payload.summary.billCount > 0 && json.sheets && json.sheets.slipRowsWritten === 0 && !json.sheets.slips) {
      warnParts.push('ชีทประวัติชำระและสลิปยังไม่ได้รับข้อมูล (กรุณาตรวจสอบการ Deploy Code.gs เวอร์ชันล่าสุด)');
    }
    const receiptInfo = (json.sheets && typeof json.sheets.receiptsLinked === 'number') ? ` • แนบรูปใบเสร็จ ${json.sheets.receiptsLinked}/${payload.summary.billCount} บิล` : '';
    const slipInfo = (json.sheets && typeof json.sheets.slipRowsWritten === 'number') ? ` • บันทึกชำระ/สลิป ${json.sheets.slipRowsWritten} รายการ` : '';
    if (warnParts.length > 0) {
      setClosePondStatus(`ส่งเข้า Google Sheet แล้ว (${deletedCount} บิล${receiptInfo}${slipInfo}) ⚠️ ข้อควรตรวจ: ${warnParts.join(' | ')}`, true);
    } else {
      setClosePondStatus(`ส่งเข้า Google Sheet เรียบร้อย (รวมสต๊อกประจำวัน) ยกยอดคงเหลือไปวันถัดไปแล้ว และลบบิล ${deletedCount} บิล${receiptInfo}${slipInfo}`);
    }
    setClosePondProgress(100, 'ปิดบ่อตกปลาเรียบร้อย!', true);
  } catch (e) {
    setClosePondProgress(0, '', false);
    setClosePondStatus('ส่งไม่สำเร็จ: ' + e.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ยืนยันปิดบ่อตกปลา & ส่งเข้า Google Sheet';
  }
}

function openAppsScriptModal() {
  document.getElementById('apps-script-textarea').value = getAppsScriptCode();
  openModal('modal-apps-script');
}

function copyAppsScriptCode() {
  const ta = document.getElementById('apps-script-textarea');
  ta.select();
  document.execCommand('copy');
  showToast('คัดลอกโค้ด Apps Script เรียบร้อย');
}

function copyTextFallback(text, label) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  showToast(`คัดลอก${label}เรียบร้อย`);
}

function copySummaryTsvRow() {
  const s = getClosePondPayload(document.getElementById('cp-date').value || getTodayDateStr()).summary;
  copyTextFallback([s.date, s.billCount, s.totalRods, s.totalFishKg, s.cashTotal, s.transferTotal, s.otherTotal, s.totalSales, s.totalProductCost, s.grossProfit, s.totalExpenses, s.netProfit].join('\t'), 'แถวสรุป');
}

function downloadSummaryCsv() {
  const s = getClosePondPayload(document.getElementById('cp-date').value || getTodayDateStr()).summary;
  const csv = '\uFEFFวันที่,จำนวนบิล,คันเบ็ด,ปลาชั่งออก(กก.),เงินสด,โอนเงิน,อื่นๆ,รายรับ,ต้นทุนสินค้า,กำไรขั้นต้น(หักต้นทุน),รายจ่าย,กำไรสุทธิ\n' +
    [s.date, s.billCount, s.totalRods, s.totalFishKg, s.cashTotal, s.transferTotal, s.otherTotal, s.totalSales, s.totalProductCost, s.grossProfit, s.totalExpenses, s.netProfit].map(csvCell).join(',');
  triggerDownload(csv, `summary_${s.date}.csv`);
}

function copyBillsTsv() {
  const rows = getClosePondPayload(document.getElementById('cp-date').value || getTodayDateStr()).billDetails;
  const tsv = rows.map((r) => [r.id, r.date, r.billNo, r.customerName, r.spot, r.type, r.rodsText, r.ordersText, r.fishWeightKg, r.fishTotal, r.discount, r.grandTotal, r.orderCost, r.profit, r.paymentMethod].join('\t')).join('\n');
  copyTextFallback(tsv, 'รายการบิล');
}

function downloadBillsCsv() {
  const d = document.getElementById('cp-date').value || getTodayDateStr();
  const rows = getClosePondPayload(d).billDetails;
  const header = 'รหัสบิล,วันที่,เลขบิล,ลูกค้า,ซุ้ม,ประเภท,คันเบ็ด,สินค้า,ปลา(กก.),ค่าปลา,ส่วนลด,ยอดสุทธิ,ต้นทุนสินค้า,กำไร(หักต้นทุน),ช่องทาง';
  const body = rows.map((r) => [r.id, r.date, r.billNo, r.customerName, r.spot, r.type, r.rodsText, r.ordersText, r.fishWeightKg, r.fishTotal, r.discount, r.grandTotal, r.orderCost, r.profit, r.paymentMethod].map(csvCell).join(',')).join('\n');
  triggerDownload('\uFEFF' + header + '\n' + body, `bills_${d}.csv`);
}

function triggerDownload(content, filename) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function getAppsScriptCode() {
  return `function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('บ่อตกปลาสาย 4 ฟิชชิ่ง - ระบบจัดการบ่อ (POS)')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function normalizeDateKey_(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function toDriveThumbnailUrl_(raw) {
  const s = String(raw || '').trim();
  if (!s || s.indexOf('data:image/') === 0) return '';
  if (s.indexOf('http://') !== 0 && s.indexOf('https://') !== 0) return '';
  const m = s.match(new RegExp('/d/([^/?#]+)'));
  const m2 = s.match(new RegExp('[?&]id=([^&#]+)'));
  const id = (m && m[1]) ? m[1] : ((m2 && m2[1]) ? m2[1] : '');
  return id ? ('https://drive.google.com/thumbnail?id=' + id + '&sz=w600') : s;
}

function timingSafeEqual_(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  const len = Math.max(sa.length, sb.length);
  let diff = sa.length ^ sb.length;
  for (let i = 0; i < len; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function safeCell_(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const s = String(val);
  return /^[=+\\-@\\t\\r]/.test(s) ? "'" + s : s;
}

function stripBase64Deep_(val) {
  if (typeof val === 'string') {
    return val.indexOf('data:image/') === 0 ? '' : val;
  }
  if (Array.isArray(val)) return val.map(stripBase64Deep_);
  if (val && typeof val === 'object') {
    const out = {};
    Object.keys(val).forEach(function(k) {
      out[k] = stripBase64Deep_(val[k]);
    });
    return out;
  }
  return val;
}

function safeSetNumberFormat_(range, fmt) {
  try {
    range.setNumberFormat(fmt);
  } catch (e) {
    // Google Sheets Tables with typed columns reject programmatic setNumberFormat()
  }
  return range;
}

function appendDailyActivitySnapshot_(ss, dateVal, activityItems) {
  const dKey = normalizeDateKey_(dateVal || '');
  const items = Array.isArray(activityItems) ? activityItems : [];
  if (!dKey || items.length === 0) return false;
  const actSheet = ss.getSheetByName('ประวัติกิจกรรม') || ss.insertSheet('ประวัติกิจกรรม');
  const headers = [
    'รหัสบิลกิจกรรม', 'วันที่', 'เวลา', 'เลขบิล', 'เลขตั๋ว', 'รอบที่',
    'กิจกรรม', 'บิลที่ผูก', 'ผู้รับ/ซุ้ม', 'ประเภท', 'รายการของแจก',
    'เงินรางวัล', 'ต้นทุนรวม', 'สถานะ', 'หมายเหตุ', 'ลิงก์ใบเสร็จ', 'ตัวอย่างใบเสร็จ',
    'ลิงก์รูปมอบรางวัล', 'ตัวอย่างรูปมอบรางวัล'
  ];
  const colCount = headers.length;
  if (actSheet.getLastRow() === 0 || actSheet.getRange(1, 1).getValue() !== 'รหัสบิลกิจกรรม' || actSheet.getLastColumn() < colCount) {
    actSheet.getRange(1, 1, 1, colCount).setValues([headers])
      .setBackground('#6d28d9').setFontColor('#ffffff').setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
    actSheet.setRowHeight(1, 38);
    actSheet.setFrozenRows(1);
    const widths = [165, 100, 75, 145, 78, 70, 150, 95, 140, 105, 220, 105, 105, 105, 180, 175, 110, 175, 110];
    widths.forEach(function(w, i) { actSheet.setColumnWidth(i + 1, w); });
  }

  // Keep existing receipt links by actId before replacing same-day rows
  const existingReceiptById = {};
  const existingHandoverById = {};
  if (actSheet.getLastRow() > 1) {
    const existingAll = actSheet.getRange(2, 1, actSheet.getLastRow() - 1, colCount).getValues();
    for (let r = existingAll.length - 1; r >= 0; r--) {
      const exId = String(existingAll[r][0] || '').trim();
      const exLink = String(existingAll[r][15] || '').trim();
      const exHandover = String(existingAll[r][17] || '').trim();
      if (exId && exLink) existingReceiptById[exId] = exLink;
      if (exId && exHandover) existingHandoverById[exId] = exHandover;
      if (normalizeDateKey_(existingAll[r][1]) === dKey) {
        actSheet.deleteRow(r + 2);
      }
    }
  }

  const startRow = actSheet.getLastRow() + 1;
  const rows = items.map(function(it, idx) {
    const r = startRow + idx;
    const actId = String(it.actId || it.id || '').trim();
    const safeActFile = (actId || ('act_' + Date.now() + '_' + idx)).replace(/[^a-zA-Z0-9_-]/g, '');
    const rawTicket = String(it.ticketNumber !== undefined && it.ticketNumber !== null ? it.ticketNumber : '').replace(/[^0-9]/g, '');
    const ticketText = rawTicket !== '' ? ('00' + rawTicket).slice(-2) : '';
    const rawStatus = String(it.status || 'active').trim().toLowerCase();
    const statusText = rawStatus === 'voided' ? 'ยกเลิกแล้ว' : 'ใช้งานอยู่';
    const noteParts = [];
    if (String(it.note || '').trim()) noteParts.push(String(it.note || '').trim());
    if (rawStatus === 'voided' && String(it.voidReason || '').trim()) noteParts.push('เหตุผลยกเลิก: ' + String(it.voidReason || '').trim());
    const finalNote = noteParts.join(' • ');

    let receiptLink = existingReceiptById[actId] || '';
    const incomingUrl = String(it.receiptImageUrl || '').trim();
    if (incomingUrl.indexOf('data:image/') === 0) {
      try {
        const uploaded = uploadBase64Image_(incomingUrl, 'image/jpeg', safeActFile + '.jpg', 'ใบเสร็จกิจกรรม_บ่อตกปลาสาย4');
        if (uploaded && uploaded.imageUrl) receiptLink = uploaded.imageUrl;
      } catch (upErr) {}
    } else if (incomingUrl && (incomingUrl.indexOf('http://') === 0 || incomingUrl.indexOf('https://') === 0)) {
      receiptLink = toDriveThumbnailUrl_(incomingUrl);
    }
    const receiptFormula = receiptLink ? ('=IMAGE(P' + r + ')') : '';
    let handoverLink = existingHandoverById[actId] || '';
    const incomingHandover = String(it.handoverImageUrl || '').trim();
    if (incomingHandover.indexOf('data:image/') === 0) {
      try {
        const upPrize = uploadBase64Image_(incomingHandover, 'image/jpeg', safeActFile + '_prize.jpg', 'มอบรางวัล_บ่อตกปลาสาย4');
        if (upPrize && upPrize.imageUrl) handoverLink = upPrize.imageUrl;
      } catch (upPrizeErr) {}
    } else if (incomingHandover && (incomingHandover.indexOf('http://') === 0 || incomingHandover.indexOf('https://') === 0)) {
      handoverLink = toDriveThumbnailUrl_(incomingHandover);
    }
    const handoverFormula = handoverLink ? ('=IMAGE(R' + r + ')') : '';
    const itemsText = String(it.itemsText || it.itemName || '').trim();
    const billNoText = String(it.actBillNo || it.billNo || actId).trim();
    const linkedBillText = String(it.linkedBillNo || it.linkedBill || '').trim();
    const recipientText = String(it.recipient || it.spot || '').trim();
    const claimRound = Number(it.claimRound) || 0;
    const cashAmt = Math.max(0, Number(it.cashAmount) || 0);
    const totalCost = Math.max(0, Number(it.totalCost !== undefined ? it.totalCost : it.value) || 0);

    return [
      safeCell_(actId),
      dKey,
      safeCell_(String(it.time || '').trim()),
      safeCell_(billNoText),
      ticketText,
      claimRound > 0 ? claimRound : '',
      safeCell_(String(it.eventName || '').trim()),
      safeCell_(linkedBillText),
      safeCell_(recipientText),
      safeCell_(String(it.type || '').trim()),
      safeCell_(itemsText),
      cashAmt,
      totalCost,
      statusText,
      safeCell_(finalNote),
      receiptLink,
      receiptFormula,
      handoverLink,
      handoverFormula
    ];
  });

  safeSetNumberFormat_(actSheet.getRange(startRow, 2, rows.length, 2), '@');
  safeSetNumberFormat_(actSheet.getRange(startRow, 5, rows.length, 1), '@');
  actSheet.getRange(startRow, 1, rows.length, colCount).setValues(rows);

  actSheet.getRange(startRow, 1, rows.length, 6).setHorizontalAlignment('center');
  actSheet.getRange(startRow, 7, rows.length, 1).setHorizontalAlignment('left').setWrap(true);
  actSheet.getRange(startRow, 8, rows.length, 1).setHorizontalAlignment('center');
  actSheet.getRange(startRow, 9, rows.length, 1).setHorizontalAlignment('left').setWrap(true);
  actSheet.getRange(startRow, 10, rows.length, 1).setHorizontalAlignment('center');
  actSheet.getRange(startRow, 11, rows.length, 1).setHorizontalAlignment('left').setWrap(true);
  safeSetNumberFormat_(actSheet.getRange(startRow, 12, rows.length, 2).setHorizontalAlignment('right'), '#,##0.00');
  actSheet.getRange(startRow, 14, rows.length, 1).setHorizontalAlignment('center').setFontWeight('bold');
  actSheet.getRange(startRow, 15, rows.length, 1).setHorizontalAlignment('left').setWrap(true);
  actSheet.getRange(startRow, 16, rows.length, 2).setHorizontalAlignment('center');
  actSheet.getRange(startRow, 1, rows.length, colCount).setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

  for (let i = 0; i < rows.length; i++) {
    const r = startRow + i;
    const hasImg = Boolean(rows[i][15]);
    actSheet.setRowHeight(r, hasImg ? 90 : 30);
    actSheet.getRange(r, 1, 1, colCount).setBackground(i % 2 === 1 ? '#f8fafc' : '#ffffff');
  }
  return true;
}

function appendDailyStockSnapshot_(ss, dateVal, stockItems) {
  const dKey = normalizeDateKey_(dateVal || '');
  const items = Array.isArray(stockItems) ? stockItems : [];
  if (!dKey || items.length === 0) return false;
  const stockSheet = ss.getSheetByName('สต๊อกสินค้า') || ss.insertSheet('สต๊อกสินค้า');
  const headers = [
    'วันที่', 'หมวดหมู่', 'รายการสินค้า', 'หน่วย',
    'ยอดยกมา', 'ยอดสั่งซื้อ', 'ยอดขาย', 'แจกรางวัล', 'ยอดคงเหลือ', 'สถานะสต๊อก',
    'ราคาทุน/หน่วย', 'ราคาขาย/หน่วย', 'กำไร/หน่วย',
    'มูลค่ายอดขาย', 'มูลค่าต้นทุน', 'มูลค่ากำไร'
  ];
  const colCount = headers.length;
  if (stockSheet.getLastRow() === 0 || stockSheet.getRange(1, 1).getValue() !== 'วันที่' || stockSheet.getLastColumn() < colCount) {
    stockSheet.getRange(1, 1, 1, colCount).setValues([headers])
      .setBackground('#14532d').setFontColor('#ffffff').setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
    stockSheet.setRowHeight(1, 38);
    stockSheet.setFrozenRows(1);
    const widths = [100, 115, 190, 80, 75, 78, 72, 78, 85, 95, 98, 98, 92, 105, 105, 105];
    widths.forEach(function(w, i) { stockSheet.setColumnWidth(i + 1, w); });
  }

  // Read existing same-day rows so closing twice on the same day merges/accumulates
  // instead of wiping out earlier purchased/sold/gift counts (or overwriting with all zeros).
  const existingByName = {};
  let hasExistingForDate = false;
  if (stockSheet.getLastRow() > 1) {
    const existingVals = stockSheet.getRange(2, 1, stockSheet.getLastRow() - 1, 8).getValues();
    for (let r = 0; r < existingVals.length; r++) {
      if (normalizeDateKey_(existingVals[r][0]) === dKey) {
        hasExistingForDate = true;
        const eName = String(existingVals[r][2] || '').trim();
        if (eName) {
          existingByName[eName] = {
            openingStock: Math.max(0, Number(existingVals[r][4]) || 0),
            purchasedStock: Math.max(0, Number(existingVals[r][5]) || 0),
            soldQty: Math.max(0, Number(existingVals[r][6]) || 0),
            giftQty: Math.max(0, Number(existingVals[r][7]) || 0)
          };
        }
      }
    }
  }
  const incomingHasActivity = items.some(function(it) {
    return (Number(it.purchasedStock) || 0) > 0 || (Number(it.soldQty) || 0) > 0 || (Number(it.giftQty) || 0) > 0;
  });
  if (hasExistingForDate && !incomingHasActivity) {
    return true;
  }

  // Delete existing rows for this date before writing merged snapshot
  if (stockSheet.getLastRow() > 1) {
    const existingDates = stockSheet.getRange(2, 1, stockSheet.getLastRow() - 1, 1).getValues();
    for (let r = existingDates.length - 1; r >= 0; r--) {
      if (normalizeDateKey_(existingDates[r][0]) === dKey) {
        stockSheet.deleteRow(r + 2);
      }
    }
  }

  const startRow = stockSheet.getLastRow() + 1;
  const rows = items.map(function(it, idx) {
    const r = startRow + idx;
    const pName = String(it.name || '').trim();
    const prev = pName && existingByName[pName] ? existingByName[pName] : null;
    const opening = prev ? prev.openingStock : Math.max(0, Number(it.openingStock) || 0);
    const purchased = (prev ? prev.purchasedStock : 0) + Math.max(0, Number(it.purchasedStock) || 0);
    const sold = (prev ? prev.soldQty : 0) + Math.max(0, Number(it.soldQty) || 0);
    const gift = (prev ? prev.giftQty : 0) + Math.max(0, Number(it.giftQty) || 0);
    const cost = Math.max(0, Number(it.cost) || 0);
    const price = Math.max(0, Number(it.price) || 0);
    return [
      dKey,
      String(it.category || 'อื่นๆ'),
      String(it.name || ''),
      String(it.unit || ''),
      opening,
      purchased,
      sold,
      gift,
      '=MAX(0,N(E' + r + ')+N(F' + r + ')-N(G' + r + ')-N(H' + r + '))',
      '=IF(I' + r + '<=0,"สินค้าหมด",IF(I' + r + '<=5,"ใกล้หมด","พร้อมขาย"))',
      cost > 0 ? cost : '',
      price > 0 ? price : '',
      '=IF(N(K' + r + ')>0,N(L' + r + ')-N(K' + r + '),"")',
      '=IF(N(G' + r + ')>0,N(G' + r + ')*N(L' + r + '),0)',
      '=IF(AND((N(G' + r + ')+N(H' + r + '))>0,N(K' + r + ')>0),(N(G' + r + ')+N(H' + r + '))*N(K' + r + '),0)',
      '=N(N' + r + ')-N(O' + r + ')'
    ];
  });

  safeSetNumberFormat_(stockSheet.getRange(startRow, 1, rows.length, 1), '@');
  stockSheet.getRange(startRow, 1, rows.length, colCount).setValues(rows);

  stockSheet.getRange(startRow, 1, rows.length, 2).setHorizontalAlignment('center');
  stockSheet.getRange(startRow, 3, rows.length, 1).setHorizontalAlignment('left');
  stockSheet.getRange(startRow, 4, rows.length, 1).setHorizontalAlignment('center');
  safeSetNumberFormat_(stockSheet.getRange(startRow, 5, rows.length, 5).setHorizontalAlignment('center'), '#,##0.##');
  stockSheet.getRange(startRow, 10, rows.length, 1).setHorizontalAlignment('center').setFontWeight('bold');
  safeSetNumberFormat_(stockSheet.getRange(startRow, 11, rows.length, 6).setHorizontalAlignment('right'), '฿#,##0.00');
  stockSheet.getRange(startRow, 1, rows.length, colCount).setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

  for (let i = 0; i < rows.length; i++) {
    const r = startRow + i;
    stockSheet.setRowHeight(r, 26);
    stockSheet.getRange(r, 1, 1, colCount).setBackground(i % 2 === 1 ? '#f8fafc' : '#ffffff');
  }

  // Conditional formatting for สถานะสต๊อก (Col J)
  const statusRange = stockSheet.getRange(2, 10, Math.max(1, stockSheet.getLastRow() - 1), 1);
  const rules = [
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('สินค้าหมด').setBackground('#fee2e2').setFontColor('#b91c1c').setBold(true).setRanges([statusRange]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('ใกล้หมด').setBackground('#fef3c7').setFontColor('#b45309').setBold(true).setRanges([statusRange]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('พร้อมขาย').setBackground('#dcfce7').setFontColor('#15803d').setBold(true).setRanges([statusRange]).build()
  ];
  try {
    stockSheet.setConditionalFormatRules(rules);
  } catch (cfErr) {}

  try {
    const fullRange = stockSheet.getRange(1, 1, stockSheet.getLastRow(), colCount);
    const existingFilter = stockSheet.getFilter();
    if (existingFilter) existingFilter.remove();
    fullRange.createFilter();
  } catch (fErr) {}

  return true;
}

function sheetHasTimeCol_(sheet) {
  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 3) return false;
  return String(sheet.getRange(1, 3).getValue() || '').replace(/\\s+/g, '') === 'เวลา';
}

function recalcDailySummary_(ss, dateVal) {
  const dKey = normalizeDateKey_(dateVal || '');
  if (!dKey) return null;
  const round2_ = function(n) { return Math.round((Number(n) || 0) * 100) / 100; };
  const summarySheet = ss.getSheetByName('สรุปยอดขายรายวัน') || ss.insertSheet('สรุปยอดขายรายวัน');
  const summaryHeaders = ['วันที่', 'จำนวนบิล', 'คันเบ็ดรวม', 'ปลาชั่งออก(กก.)', 'เงินสด', 'โอนเงิน/QR', 'อื่นๆ', 'รายรับรวม', 'ต้นทุนสินค้า', 'กำไรขั้นต้น(หักต้นทุน)', 'รายจ่ายรวม', 'กำไรสุทธิ'];
  if (summarySheet.getLastRow() === 0) summarySheet.appendRow(summaryHeaders);

  const billsSheet = ss.getSheetByName('รายละเอียดบิล');
  let rBillCount = 0;
  let rTotalRods = 0;
  let rTotalFishKg = 0;
  let rCash = 0;
  let rTransfer = 0;
  let rOther = 0;
  let rTotalSales = 0;
  let rTotalCost = 0;
  const seenBillIds = {};

  if (billsSheet && billsSheet.getLastRow() > 1) {
    const bOff = sheetHasTimeCol_(billsSheet) ? 1 : 0;
    const allBillRows = billsSheet.getRange(2, 1, billsSheet.getLastRow() - 1, 17 + bOff).getValues();
    allBillRows.forEach(function(r) {
      if (normalizeDateKey_(r[1]) !== dKey) return;
      const bId = String(r[0] || '').trim();
      if (bId && seenBillIds[bId]) return;
      if (bId) seenBillIds[bId] = true;
      rBillCount += 1;
      const bTypeStr = String(r[5 + bOff] || '');
      if (bTypeStr.indexOf('ไม่เปิดบิล/ชั่งปลาออก') === -1) {
        const rodsStr = String(r[6 + bOff] || '');
        const rodMatches = rodsStr.match(/[x×]\\s*(\\d+)/g) || [];
        rodMatches.forEach(function(tok) {
          const n = Number(tok.replace(/[^0-9]/g, '')) || 0;
          rTotalRods += n;
        });
      }
      const fishKg = Number(r[8 + bOff]) || 0;
      const grand = Number(r[11 + bOff]) || 0;
      const cost = Number(r[12 + bOff]) || 0;
      const pmStr = String(r[14 + bOff] || '').toLowerCase();
      rTotalFishKg += fishKg;
      rTotalSales += grand;
      rTotalCost += cost;
      const cashM = pmStr.match(/เงินสด\\s*฿?([\\d,]+(?:\\.\\d+)?)/);
      const trM = pmStr.match(/โอน[^,]*?\\s*฿?([\\d,]+(?:\\.\\d+)?)/);
      const othM = pmStr.match(/อื่นๆ\\s*฿?([\\d,]+(?:\\.\\d+)?)/);
      if (cashM || trM || othM) {
        if (cashM) rCash += Number(cashM[1].replace(/,/g, '')) || 0;
        if (trM) rTransfer += Number(trM[1].replace(/,/g, '')) || 0;
        if (othM) rOther += Number(othM[1].replace(/,/g, '')) || 0;
      } else if (pmStr.indexOf('โอน') >= 0 || pmStr.indexOf('qr') >= 0 || pmStr === 'transfer') {
        rTransfer += grand;
      } else if (pmStr.indexOf('สด') >= 0 || pmStr === 'cash') {
        rCash += grand;
      } else {
        rOther += grand;
      }
    });
  }

  let rExpenses = 0;
  const seenExpIds = {};
  const expSheetRef = ss.getSheetByName('บันทึกรายจ่าย');
  if (expSheetRef && expSheetRef.getLastRow() > 1) {
    const eOff = sheetHasTimeCol_(expSheetRef) ? 1 : 0;
    const allExpRows = expSheetRef.getRange(2, 1, expSheetRef.getLastRow() - 1, 5 + eOff).getValues();
    allExpRows.forEach(function(er) {
      if (normalizeDateKey_(er[1]) !== dKey) return;
      const eId = String(er[0] || '').trim();
      if (eId && seenExpIds[eId]) return;
      if (eId) seenExpIds[eId] = true;
      rExpenses += Number(er[4 + eOff]) || 0;
    });
  }

  rTotalFishKg = round2_(rTotalFishKg);
  rCash = round2_(rCash);
  rTransfer = round2_(rTransfer);
  rOther = round2_(rOther);
  rTotalSales = round2_(rTotalSales);
  rTotalCost = round2_(rTotalCost);
  const rGrossProfit = round2_(rTotalSales - rTotalCost);
  rExpenses = round2_(rExpenses);
  const rNetProfit = round2_(rGrossProfit - rExpenses);

  const existingDates = summarySheet.getLastRow() > 1
    ? summarySheet.getRange(2, 1, summarySheet.getLastRow() - 1, 1).getValues().flat().map(normalizeDateKey_)
    : [];
  const matchIdx = existingDates.findIndex(function(d) { return d === dKey; });
  let targetRow = -1;
  if (matchIdx >= 0) {
    targetRow = matchIdx + 2;
  } else {
    const emptyIdx = existingDates.findIndex(function(d) { return !d; });
    targetRow = emptyIdx >= 0 ? (emptyIdx + 2) : (summarySheet.getLastRow() + 1);
  }
  safeSetNumberFormat_(summarySheet.getRange(targetRow, 1), '@').setValue(dKey);
  const existingFormulaB = String(summarySheet.getRange(targetRow, 2).getFormula() || '');
  if (!existingFormulaB) {
    const formulaRow = [
      '=IF(A' + targetRow + '="","",COUNTIF(\\'รายละเอียดบิล\\'!$B$2:$B,A' + targetRow + '))',
      '=IF(A' + targetRow + '="","",IFERROR(SUM(MAP(\\'รายละเอียดบิล\\'!$B$2:$B,\\'รายละเอียดบิล\\'!$G$2:$G,\\'รายละเอียดบิล\\'!$H$2:$H,LAMBDA(d,t,r,IF(AND(d=A' + targetRow + ',t<>"ไม่เปิดบิล/ชั่งปลาออก",r<>""),SUM(ARRAYFORMULA(IFERROR(VALUE(REGEXEXTRACT(SPLIT(TO_TEXT(r),","),"x\\\\s*(\\\\d+)")),0))),0)))),0))',
      '=IF(A' + targetRow + '="","",SUMIF(\\'รายละเอียดบิล\\'!$B$2:$B,A' + targetRow + ',\\'รายละเอียดบิล\\'!$J$2:$J))',
      '=IF(A' + targetRow + '="","",SUMIFS(\\'ประวัติชำระและสลิป\\'!$H$2:$H,\\'ประวัติชำระและสลิป\\'!$B$2:$B,A' + targetRow + ',\\'ประวัติชำระและสลิป\\'!$G$2:$G,"*เงินสด*"))',
      '=IF(A' + targetRow + '="","",SUMIFS(\\'ประวัติชำระและสลิป\\'!$H$2:$H,\\'ประวัติชำระและสลิป\\'!$B$2:$B,A' + targetRow + ',\\'ประวัติชำระและสลิป\\'!$G$2:$G,"*โอน*"))',
      '=IF(A' + targetRow + '="","",SUMIFS(\\'ประวัติชำระและสลิป\\'!$H$2:$H,\\'ประวัติชำระและสลิป\\'!$B$2:$B,A' + targetRow + ',\\'ประวัติชำระและสลิป\\'!$G$2:$G,"<>*เงินสด*",\\'ประวัติชำระและสลิป\\'!$G$2:$G,"<>*โอน*",\\'ประวัติชำระและสลิป\\'!$G$2:$G,"<>"))',
      '=IF(A' + targetRow + '="","",SUMIF(\\'รายละเอียดบิล\\'!$B$2:$B,A' + targetRow + ',\\'รายละเอียดบิล\\'!$M$2:$M))',
      '=IF(A' + targetRow + '="","",SUMIF(\\'รายละเอียดบิล\\'!$B$2:$B,A' + targetRow + ',\\'รายละเอียดบิล\\'!$N$2:$N))',
      '=IF(A' + targetRow + '="","",H' + targetRow + '-I' + targetRow + ')',
      '=IF(A' + targetRow + '="","",SUMIF(\\'บันทึกรายจ่าย\\'!$B$2:$B,A' + targetRow + ',\\'บันทึกรายจ่าย\\'!$F$2:$F))',
      '=IF(A' + targetRow + '="","",J' + targetRow + '-K' + targetRow + ')'
    ];
    summarySheet.getRange(targetRow, 2, 1, formulaRow.length).setFormulas([formulaRow]);
  }
  formatSheetAsTable_(summarySheet, summaryHeaders, { headerBg: '#14532d', weightCols: [4], currencyCols: [5, 6, 7, 8, 9, 10, 11, 12] });
  return { date: dKey, billCount: rBillCount, totalRods: rTotalRods, totalFishKg: rTotalFishKg, cash: rCash, transfer: rTransfer, other: rOther, totalSales: rTotalSales, totalCost: rTotalCost, grossProfit: rGrossProfit, totalExpenses: rExpenses, netProfit: rNetProfit };
}

function formatSheetAsTable_(sheet, headers, opts) {
  const numCols = headers.length;
  const options = opts || {};
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  } else if (!options.preserveHeaderWhenExists || sheet.getLastColumn() < numCols) {
    sheet.getRange(1, 1, 1, numCols).setValues([headers]);
  }
  const headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange
    .setBackground(options.headerBg || '#14532d')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 34);
  sheet.setFrozenRows(1);

  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const bodyRange = sheet.getRange(2, 1, lastRow - 1, numCols);
    bodyRange.setVerticalAlignment('middle');
    const bgColors = [];
    for (let r = 0; r < lastRow - 1; r++) {
      const rowBg = r % 2 === 0 ? '#ffffff' : '#f8fafc';
      bgColors.push(new Array(numCols).fill(rowBg));
    }
    bodyRange.setBackgrounds(bgColors);
    sheet.getRange(1, 1, lastRow, numCols).setBorder(
      true, true, true, true, true, true,
      '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID
    );
    if (options.currencyCols && options.currencyCols.length) {
      options.currencyCols.forEach(function(col) {
        safeSetNumberFormat_(sheet.getRange(2, col, lastRow - 1, 1), '#,##0.00');
      });
    }
    if (options.weightCols && options.weightCols.length) {
      options.weightCols.forEach(function(col) {
        safeSetNumberFormat_(sheet.getRange(2, col, lastRow - 1, 1), '#,##0.00');
      });
    }
    if (options.imageRowHeight && options.imageCol) {
      for (let r = 2; r <= lastRow; r++) {
        const val = sheet.getRange(r, options.imageCol).getValue();
        if (val) sheet.setRowHeight(r, options.imageRowHeight);
      }
    }
  }
  try {
    if (sheet.getFilter()) sheet.getFilter().remove();
    if (lastRow >= 1) {
      sheet.getRange(1, 1, Math.max(lastRow, 2), numCols).createFilter();
    }
  } catch (e) {}
  for (let c = 1; c <= numCols; c++) {
    sheet.autoResizeColumn(c);
  }
}

function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = data.action || 'close_pond';
    if (action !== 'ping' && action !== 'close_pond' && action !== 'save_state' && action !== 'load_state' && action !== 'upload_image' && action !== 'daily_kpi' && action !== 'sync_stock' && action !== 'load_stock' && action !== 'load_history' && action !== 'expense' && action !== 'delete_bill') {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'ไม่รองรับคำสั่ง: ' + action })).setMimeType(ContentService.MimeType.JSON);
    }
    const expectedToken = String(PropertiesService.getScriptProperties().getProperty('API_TOKEN') || '').trim();
    if (action === 'ping') {
      const providedPing = String(data.token || '').trim();
      const tokenValid = !expectedToken || (!!providedPing && timingSafeEqual_(providedPing, expectedToken));
      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        message: 'pong',
        tokenRequired: !!expectedToken,
        tokenValid: tokenValid
      })).setMimeType(ContentService.MimeType.JSON);
    }
    if (expectedToken) {
      const providedToken = String(data.token || '').trim();
      if (!providedToken || !timingSafeEqual_(providedToken, expectedToken)) {
        return ContentService.createTextOutput(JSON.stringify({
          ok: false,
          code: 'UNAUTHORIZED',
          error: 'รหัส API Token ไม่ถูกต้องหรือยังไม่ได้ตั้งค่าในเครื่องนี้'
        })).setMimeType(ContentService.MimeType.JSON);
      }
    }

    const APP_ROOT_FOLDER_ID = '1kTfL7rUI8XGrpx_6mdfOjalxhaK0-Ql9';

    function getOrCreateFolder_(name) {
      const parent = DriveApp.getFolderById(APP_ROOT_FOLDER_ID);
      const inside = parent.getFoldersByName(name);
      if (inside.hasNext()) return inside.next();
      const anywhere = DriveApp.getFoldersByName(name);
      if (anywhere.hasNext()) {
        const existing = anywhere.next();
        existing.moveTo(parent);
        return existing;
      }
      return parent.createFolder(name);
    }

    function uploadBase64Image_(base64Str, mimeTypeHint, fileName, folderName) {
      const parts = String(base64Str).split(',');
      const mimeMatch = parts[0].match(/data:(.*?);base64/);
      const mimeType = (mimeMatch && mimeMatch[1]) || mimeTypeHint || 'image/jpeg';
      const bytes = Utilities.base64Decode(parts[1] || '');
      const folder = getOrCreateFolder_(folderName);
      const blob = Utilities.newBlob(bytes, mimeType, fileName);
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      return {
        fileId: file.getId(),
        fileUrl: file.getUrl(),
        imageUrl: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w600'
      };
    }

    if (action === 'upload_image') {
      const b64 = String(data.imageBase64 || '');
      const mimeMatch = b64.match(/^data:(image\\/(?:jpeg|jpg|png|webp));base64,/i);
      if (!mimeMatch) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'รองรับเฉพาะไฟล์รูปภาพ JPEG, PNG หรือ WebP เท่านั้น' })).setMimeType(ContentService.MimeType.JSON);
      }
      const rawB64 = b64.slice(mimeMatch[0].length);
      if (rawB64.length > 7 * 1024 * 1024) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'ไฟล์รูปภาพใหญ่เกิน 5 MB' })).setMimeType(ContentService.MimeType.JSON);
      }
      const ALLOWED_FOLDERS = {
        'รูปสินค้า_บ่อตกปลาสาย4': true,
        'สลิปโอนเงิน_บ่อตกปลาสาย4': true,
        'ใบเสร็จ_บ่อตกปลาสาย4': true,
        'บิลรายจ่าย_บ่อตกปลาสาย4': true
      };
      const reqFolder = String(data.folderName || 'รูปสินค้า_บ่อตกปลาสาย4').trim();
      const folderName = ALLOWED_FOLDERS[reqFolder] ? reqFolder : 'รูปสินค้า_บ่อตกปลาสาย4';
      const rawName = String(data.fileName || ('img_' + Date.now() + '.jpg')).replace(/[\\\\/\\r\\n\\t:*?"<>|]/g, '_').slice(0, 120);
      const safeMime = mimeMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : mimeMatch[1].toLowerCase();
      const uploaded = uploadBase64Image_(b64, safeMime, rawName, folderName);
      return ContentService.createTextOutput(JSON.stringify({ ok: true, fileId: uploaded.fileId, fileUrl: uploaded.fileUrl, imageUrl: uploaded.imageUrl })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'save_state') {
      const lock = LockService.getScriptLock();
      lock.waitLock(15000);
      try {
        const folder = getOrCreateFolder_('ข้อมูลระบบ_บ่อตกปลาสาย4');
        const fileName = 'pos_data.json';
        const content = JSON.stringify(stripBase64Deep_(data.state || {}));
        const files = folder.getFilesByName(fileName);
        let file;
        if (files.hasNext()) {
          file = files.next();
          file.setContent(content);
        } else {
          file = folder.createFile(fileName, content, MimeType.PLAIN_TEXT);
        }
        return ContentService.createTextOutput(JSON.stringify({ ok: true, fileId: file.getId(), fileUrl: file.getUrl(), savedAt: new Date().toISOString() })).setMimeType(ContentService.MimeType.JSON);
      } finally {
        lock.releaseLock();
      }
    }

    if (action === 'load_state') {
      const folder = getOrCreateFolder_('ข้อมูลระบบ_บ่อตกปลาสาย4');
      const files = folder.getFilesByName('pos_data.json');
      if (!files.hasNext()) {
        return ContentService.createTextOutput(JSON.stringify({ ok: true, found: false })).setMimeType(ContentService.MimeType.JSON);
      }
      const file = files.next();
      const raw = file.getBlob().getDataAsString('UTF-8');
      const parsed = JSON.parse(raw || '{}');
      return ContentService.createTextOutput(JSON.stringify({ ok: true, found: true, state: parsed, fileUrl: file.getUrl(), savedAt: file.getLastUpdated().toISOString() })).setMimeType(ContentService.MimeType.JSON);
    }
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'daily_kpi') {
      const round2_ = function(n) { return Math.round((Number(n) || 0) * 100) / 100; };
      const targetDate = normalizeDateKey_(data.date || '') || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
      const billsSheet = ss.getSheetByName('รายละเอียดบิล');
      const expSheetRef = ss.getSheetByName('บันทึกรายจ่าย');
      let totalSales = 0;
      let totalCost = 0;
      let billCount = 0;
      const billIds = [];
      const seenBillIds = {};

      if (billsSheet && billsSheet.getLastRow() > 1) {
        const bOff = sheetHasTimeCol_(billsSheet) ? 1 : 0;
        const bRows = billsSheet.getRange(2, 1, billsSheet.getLastRow() - 1, 13 + bOff).getValues();
        bRows.forEach(function(r) {
          if (normalizeDateKey_(r[1]) !== targetDate) return;
          const bId = String(r[0] || '').trim();
          if (bId && seenBillIds[bId]) return;
          if (bId) {
            seenBillIds[bId] = true;
            billIds.push(bId);
          }
          billCount += 1;
          totalSales += Number(r[11 + bOff]) || 0;
          totalCost += Number(r[12 + bOff]) || 0;
        });
      }

      let totalExpenses = 0;
      let expenseCount = 0;
      let allExpensesTotal = 0;
      let allExpenseCount = 0;
      const expenseIds = [];
      const allExpenseIds = [];
      const seenExpIds = {};
      const seenAllExpIds = {};

      if (expSheetRef && expSheetRef.getLastRow() > 1) {
        const eLastCol = Math.max(6, expSheetRef.getLastColumn());
        const eHeaders = expSheetRef.getRange(1, 1, 1, eLastCol).getValues()[0].map(function(h) { return String(h || '').replace(/\\s+/g, ''); });
        const eOff = sheetHasTimeCol_(expSheetRef) ? 1 : 0;
        const amtIdxHeader = eHeaders.indexOf('จำนวนเงิน');
        const dateIdxHeader = eHeaders.indexOf('วันที่จ่าย');
        const amtIdx = amtIdxHeader !== -1 ? amtIdxHeader : (4 + eOff);
        const dateIdx = dateIdxHeader !== -1 ? dateIdxHeader : 1;
        const eRows = expSheetRef.getRange(2, 1, expSheetRef.getLastRow() - 1, Math.max(amtIdx + 1, dateIdx + 1)).getValues();
        eRows.forEach(function(er) {
          const eId = String(er[0] || '').trim();
          const amtRaw = er[amtIdx];
          const amt = typeof amtRaw === 'number' ? amtRaw : (Number(String(amtRaw || '').replace(/[฿,\\s]/g, '')) || 0);
          if (!eId || !seenAllExpIds[eId]) {
            if (eId) {
              seenAllExpIds[eId] = true;
              allExpenseIds.push(eId);
            }
            allExpenseCount += 1;
            allExpensesTotal += amt;
          }
          if (normalizeDateKey_(er[dateIdx]) !== targetDate) return;
          if (eId && seenExpIds[eId]) return;
          if (eId) {
            seenExpIds[eId] = true;
            expenseIds.push(eId);
          }
          expenseCount += 1;
          totalExpenses += amt;
        });
      }

      totalSales = round2_(totalSales);
      totalCost = round2_(totalCost);
      totalExpenses = round2_(totalExpenses);
      allExpensesTotal = round2_(allExpensesTotal);
      const netCash = round2_(totalSales - totalExpenses);
      const netProfit = round2_(totalSales - totalCost - totalExpenses);
      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        date: targetDate,
        billCount: billCount,
        totalSales: totalSales,
        totalCost: totalCost,
        expenseCount: expenseCount,
        totalExpenses: totalExpenses,
        allExpenseCount: allExpenseCount,
        allExpensesTotal: allExpensesTotal,
        netCash: netCash,
        netProfit: netProfit,
        billIds: billIds,
        expenseIds: expenseIds,
        allExpenseIds: allExpenseIds,
        fetchedAt: new Date().toISOString()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'sync_stock') {
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองอีกครั้ง' })).setMimeType(ContentService.MimeType.JSON);
      }
      try {
        const items = Array.isArray(data.items) ? data.items : [];
        const stockSheet = ss.getSheetByName('สต๊อกสินค้า') || ss.insertSheet('สต๊อกสินค้า');
        const stockHeaders = ['รายการสินค้า', 'หน่วย', 'ยอดยกมา', 'ยอดสั่งซื้อ', 'ยอดขาย', 'ยอดคงเหลือ', 'ราคาทุนต่อหน่วย', 'ราคาขายต่อหน่วย', 'กำไรต่อหน่วย', 'มูลค่ายอดขาย', 'มูลค่าต้นทุน', 'มูลค่ากำไร'];
        const titleText = String(data.title || 'บ่อตกปลา สาย4 ฟิชชิ่ง');

        const maxR = Math.max(stockSheet.getLastRow(), 5);
        if (maxR >= 3) {
          stockSheet.getRange(3, 1, maxR - 2, 12).breakApart();
          stockSheet.getRange(3, 1, maxR - 2, 12).clearContent();
        }

        // Row 3: Banner Title
        stockSheet.getRange(3, 1, 1, 12).merge()
          .setValue(titleText)
          .setFontSize(18)
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle')
          .setBackground('#ffffff')
          .setFontColor('#0f172a');
        stockSheet.setRowHeight(3, 40);

        // Row 4: Headers (matching reference image)
        stockSheet.getRange(4, 1, 1, 12).setValues([stockHeaders])
          .setBackground('#14532d')
          .setFontColor('#ffffff')
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle')
          .setWrap(true);
        stockSheet.setRowHeight(4, 38);
        stockSheet.setFrozenRows(4);

        if (items.length > 0) {
          const rows = items.map(function(it, idx) {
            const r = idx + 5;
            const opening = it.openingStock === '' || it.openingStock === null || it.openingStock === undefined ? '' : (Number(it.openingStock) || 0);
            const purchased = it.purchasedStock === '' || it.purchasedStock === null || it.purchasedStock === undefined ? '' : (Number(it.purchasedStock) || 0);
            const sold = Number(it.soldQty) || 0;
            const cost = Number(it.cost) || 0;
            const price = Number(it.price) || 0;
            return [
              String(it.name || ''),
              String(it.unit || ''),
              opening,
              purchased,
              sold > 0 ? sold : '',
              '=IF(AND(C' + r + '="",D' + r + '="",E' + r + '=""),0,MAX(0,N(C' + r + ')+N(D' + r + ')-N(E' + r + ')))',
              cost > 0 ? cost : '',
              price > 0 ? price : '',
              '=IF(N(G' + r + ')>0,N(H' + r + ')-N(G' + r + '),"")',
              '=IF(N(E' + r + ')>0,N(E' + r + ')*N(H' + r + '),"")',
              '=IF(AND(N(E' + r + ')>0,N(G' + r + ')>0),N(E' + r + ')*N(G' + r + '),"")',
              '=IF(AND(J' + r + '<>"",K' + r + '<>""),N(J' + r + ')-N(K' + r + '),"")'
            ];
          });
          stockSheet.getRange(5, 1, rows.length, 12).setValues(rows);

          const lastDataRow = 4 + rows.length;
          const totalRow = lastDataRow + 1;
          stockSheet.getRange(totalRow, 1, 1, 12).setValues([[
            'รวมทั้งหมด', '', '=SUM(C5:C' + lastDataRow + ')', '=SUM(D5:D' + lastDataRow + ')',
            '=SUM(E5:E' + lastDataRow + ')', '=SUM(F5:F' + lastDataRow + ')', '', '', '',
            '=SUM(J5:J' + lastDataRow + ')', '=SUM(K5:K' + lastDataRow + ')', '=SUM(L5:L' + lastDataRow + ')'
          ]])
            .setBackground('#f1f5f9')
            .setFontWeight('bold')
            .setVerticalAlignment('middle');
          stockSheet.setRowHeight(totalRow, 28);

          // Formatting
          stockSheet.getRange(5, 1, rows.length, 1).setHorizontalAlignment('left');
          stockSheet.getRange(5, 2, rows.length, 1).setHorizontalAlignment('center');
          safeSetNumberFormat_(stockSheet.getRange(5, 3, rows.length + 1, 4).setHorizontalAlignment('center'), '#,##0.##');
          safeSetNumberFormat_(stockSheet.getRange(5, 7, rows.length + 1, 6).setHorizontalAlignment('right'), '฿#,##0.00');
          stockSheet.getRange(5, 1, rows.length, 12).setVerticalAlignment('middle');
          stockSheet.getRange(4, 1, rows.length + 2, 12).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
          for (let i = 0; i < rows.length; i++) {
            stockSheet.setRowHeight(5 + i, 26);
            if (i % 2 === 1) {
              stockSheet.getRange(5 + i, 1, 1, 12).setBackground('#f8fafc');
            }
          }
        }

        const widths = [190, 90, 85, 85, 80, 90, 105, 105, 100, 105, 105, 105];
        widths.forEach(function(w, i) { stockSheet.setColumnWidth(i + 1, w); });

        return ContentService.createTextOutput(JSON.stringify({
          ok: true,
          count: items.length,
          sheetName: 'สต๊อกสินค้า',
          syncedAt: new Date().toISOString()
        })).setMimeType(ContentService.MimeType.JSON);
      } finally {
        lock.releaseLock();
      }
    }

    if (action === 'load_stock') {
      const targetDate = normalizeDateKey_(data.date || '');
      const stockSheet = ss.getSheetByName('สต๊อกสินค้า');
      if (!stockSheet || stockSheet.getLastRow() < 2) {
        return ContentService.createTextOutput(JSON.stringify({ ok: true, items: [], dates: [], targetDate: targetDate, format: 'flat15', fetchedAt: new Date().toISOString() })).setMimeType(ContentService.MimeType.JSON);
      }
      const parseNum_ = function(v) {
        if (v === '' || v === null || v === undefined) return '';
        if (typeof v === 'number') return isNaN(v) ? '' : v;
        const cleaned = String(v).replace(/[฿,\\s]/g, '');
        if (!cleaned) return '';
        const n = Number(cleaned);
        return isNaN(n) ? '' : n;
      };
      const lastCol = Math.max(13, stockSheet.getLastColumn());
      const headers = stockSheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h || '').trim(); });
      const firstHeader = headers[0] || '';
      if (firstHeader === 'วันที่') {
        const idxOf = function(names) {
          for (let i = 0; i < names.length; i++) {
            const p = headers.indexOf(names[i]);
            if (p !== -1) return p;
          }
          return -1;
        };
        const cDate = idxOf(['วันที่']);
        const cCat = idxOf(['หมวดหมู่']);
        const cName = idxOf(['รายการสินค้า']);
        const cUnit = idxOf(['หน่วย']);
        const cOpen = idxOf(['ยอดยกมา']);
        const cPur = idxOf(['ยอดสั่งซื้อ']);
        const cSold = idxOf(['ยอดขาย']);
        const cGift = idxOf(['แจกรางวัล', 'แจกฟรี/รางวัล']);
        const cRem = idxOf(['ยอดคงเหลือ']);
        const cStatus = idxOf(['สถานะสต๊อก']);
        const cCost = idxOf(['ราคาทุน/หน่วย', 'ราคาทุนต่อหน่วย']);
        const cPrice = idxOf(['ราคาขาย/หน่วย', 'ราคาขายต่อหน่วย']);
        const cUnitProfit = idxOf(['กำไร/หน่วย', 'กำไรต่อหน่วย']);
        const cSalesVal = idxOf(['มูลค่ายอดขาย']);
        const cCostVal = idxOf(['มูลค่าต้นทุน']);
        const cProfitVal = idxOf(['มูลค่ากำไร']);
        const formatName = cGift !== -1 ? 'flat16' : (cCat !== -1 ? 'flat15' : 'flat13');

        const lastRow = stockSheet.getLastRow();
        const vals = stockSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
        const dateSet = {};
        const items = [];
        vals.forEach(function(r) {
          const rowDate = cDate !== -1 ? normalizeDateKey_(r[cDate]) : '';
          const name = cName !== -1 ? String(r[cName] || '').trim() : '';
          if (!name || name === 'รวมทั้งหมด' || name.indexOf('สรุปรวม') === 0) return;
          if (rowDate) dateSet[rowDate] = true;
          if (targetDate && rowDate !== targetDate) return;
          const openRaw = cOpen !== -1 ? parseNum_(r[cOpen]) : '';
          const purRaw = cPur !== -1 ? parseNum_(r[cPur]) : '';
          const soldRaw = cSold !== -1 ? parseNum_(r[cSold]) : '';
          const giftRaw = cGift !== -1 ? parseNum_(r[cGift]) : '';
          const opening = openRaw === '' ? 0 : openRaw;
          const purchased = purRaw === '' ? 0 : purRaw;
          const sold = soldRaw === '' ? 0 : soldRaw;
          const gift = giftRaw === '' ? 0 : giftRaw;
          const remRaw = cRem !== -1 ? parseNum_(r[cRem]) : '';
          const remain = Math.max(0, remRaw === '' ? (opening + purchased - sold - gift) : remRaw);
          const costRaw = cCost !== -1 ? parseNum_(r[cCost]) : '';
          const priceRaw = cPrice !== -1 ? parseNum_(r[cPrice]) : '';
          const cost = costRaw === '' ? 0 : costRaw;
          const price = priceRaw === '' ? 0 : priceRaw;
          const upRaw = cUnitProfit !== -1 ? parseNum_(r[cUnitProfit]) : '';
          const svRaw = cSalesVal !== -1 ? parseNum_(r[cSalesVal]) : '';
          const cvRaw = cCostVal !== -1 ? parseNum_(r[cCostVal]) : '';
          const pvRaw = cProfitVal !== -1 ? parseNum_(r[cProfitVal]) : '';
          items.push({
            date: rowDate,
            category: cCat !== -1 ? String(r[cCat] || '').trim() : '',
            name: name,
            unit: cUnit !== -1 ? String(r[cUnit] || '').trim() : '',
            openingStock: opening,
            purchasedStock: purchased,
            soldQty: sold,
            giftQty: gift,
            remainingStock: remain,
            status: (cStatus !== -1 ? String(r[cStatus] || '').trim() : '') || (remain <= 0 ? 'สินค้าหมด' : (remain <= 5 ? 'ใกล้หมด' : 'พร้อมขาย')),
            cost: cost,
            price: price,
            unitProfit: upRaw === '' ? (cost > 0 ? price - cost : null) : upRaw,
            salesVal: svRaw === '' ? (sold * price) : svRaw,
            costVal: cvRaw === '' ? (cost > 0 ? (sold + gift) * cost : 0) : cvRaw,
            profitVal: pvRaw === '' ? (cost > 0 ? (sold * price) - ((sold + gift) * cost) : null) : pvRaw
          });
        });
        const dates = Object.keys(dateSet).sort().reverse();
        return ContentService.createTextOutput(JSON.stringify({ ok: true, items: items, dates: dates, targetDate: targetDate, format: formatName, fetchedAt: new Date().toISOString() })).setMimeType(ContentService.MimeType.JSON);
      }
      if (stockSheet.getLastRow() < 5) {
        return ContentService.createTextOutput(JSON.stringify({ ok: true, items: [], dates: [], targetDate: targetDate, format: 'legacy12', fetchedAt: new Date().toISOString() })).setMimeType(ContentService.MimeType.JSON);
      }
      const numRows = stockSheet.getLastRow() - 4;
      const vals = stockSheet.getRange(5, 1, numRows, 12).getValues();
      const items = [];
      vals.forEach(function(r) {
        const name = String(r[0] || '').trim();
        if (!name || name === 'รวมทั้งหมด' || name.indexOf('สรุปรวม') === 0) return;
        const openRaw = parseNum_(r[2]);
        const purRaw = parseNum_(r[3]);
        const soldRaw = parseNum_(r[4]);
        const opening = openRaw === '' ? 0 : openRaw;
        const purchased = purRaw === '' ? 0 : purRaw;
        const sold = soldRaw === '' ? 0 : soldRaw;
        const remRaw = parseNum_(r[5]);
        const remain = Math.max(0, remRaw === '' ? (opening + purchased - sold) : remRaw);
        const costRaw = parseNum_(r[6]);
        const priceRaw = parseNum_(r[7]);
        const cost = costRaw === '' ? 0 : costRaw;
        const price = priceRaw === '' ? 0 : priceRaw;
        items.push({
          date: '',
          category: '',
          name: name,
          unit: String(r[1] || '').trim(),
          openingStock: opening,
          purchasedStock: purchased,
          soldQty: sold,
          giftQty: 0,
          remainingStock: remain,
          status: remain <= 0 ? 'สินค้าหมด' : (remain <= 5 ? 'ใกล้หมด' : 'พร้อมขาย'),
          cost: cost,
          price: price,
          unitProfit: cost > 0 ? price - cost : null,
          salesVal: sold * price,
          costVal: cost > 0 ? sold * cost : 0,
          profitVal: cost > 0 ? (sold * price) - (sold * cost) : null
        });
      });
      return ContentService.createTextOutput(JSON.stringify({ ok: true, items: items, dates: [], targetDate: targetDate, format: 'legacy12', fetchedAt: new Date().toISOString() })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'load_history') {
      const targetDate = normalizeDateKey_(data.date || '');
      const billsSheet = ss.getSheetByName('รายละเอียดบิล');
      const slipSheet = ss.getSheetByName('ประวัติชำระและสลิป');
      const summarySheet = ss.getSheetByName('สรุปยอดขายรายวัน');
      const slipsByBillId = {};
      if (slipSheet && slipSheet.getLastRow() > 1) {
        const sOff = sheetHasTimeCol_(slipSheet) ? 1 : 0;
        const sColCount = Math.max(8 + sOff, Math.min(9 + sOff, slipSheet.getLastColumn()));
        const slRows = slipSheet.getRange(2, 1, slipSheet.getLastRow() - 1, sColCount).getValues();
        for (let s = 0; s < slRows.length; s++) {
          const sr = slRows[s];
          const sbId = String(sr[0] || '').trim();
          if (!sbId) continue;
          const sDate = normalizeDateKey_(sr[1]);
          if (targetDate && sDate !== targetDate) continue;
          if (!slipsByBillId[sbId]) slipsByBillId[sbId] = [];
          slipsByBillId[sbId].push({
            time: sOff ? String(sr[2] || '').trim() : '',
            label: String(sr[4 + sOff] || 'ชำระเงิน'),
            paymentMethodLabel: String(sr[5 + sOff] || ''),
            amount: Number(sr[6 + sOff]) || 0,
            slipImageUrl: String(sr[7 + sOff] || '').trim()
          });
        }
      }
      const bills = [];
      if (billsSheet && billsSheet.getLastRow() > 1) {
        const bOff = sheetHasTimeCol_(billsSheet) ? 1 : 0;
        const colCount = Math.max(17 + bOff, Math.min(19 + bOff, billsSheet.getLastColumn()));
        const rows = billsSheet.getRange(2, 1, billsSheet.getLastRow() - 1, colCount).getValues();
        for (let i = rows.length - 1; i >= 0; i--) {
          const r = rows[i];
          const rowDate = normalizeDateKey_(r[1]);
          if (targetDate && rowDate !== targetDate) continue;
          const bId = String(r[0] || ('sheet-' + i)).trim();
          const rounds = slipsByBillId[bId] || [];
          const realSlips = rounds.map(function(x) { return x.slipImageUrl; }).filter(Boolean);
          bills.push({
            id: bId,
            date: rowDate,
            time: bOff ? String(r[2] || '').trim() : (rounds.length > 0 ? rounds[rounds.length - 1].time : ''),
            billNo: String(r[2 + bOff] || ''),
            customerName: String(r[3 + bOff] || ''),
            spot: String(r[4 + bOff] || ''),
            type: String(r[5 + bOff] || ''),
            rodsText: String(r[6 + bOff] || ''),
            ordersText: String(r[7 + bOff] || ''),
            fishWeightKg: Number(r[8 + bOff]) || 0,
            fishTotal: Number(r[9 + bOff]) || 0,
            discount: Number(r[10 + bOff]) || 0,
            grandTotal: Number(r[11 + bOff]) || 0,
            orderCost: Number(r[12 + bOff]) || 0,
            profit: Number(r[13 + bOff]) || 0,
            paymentMethodLabel: String(r[14 + bOff] || ''),
            cashReceived: Number(r[15 + bOff]) || 0,
            change: Number(r[16 + bOff]) || 0,
            receiptImageUrl: String(r[17 + bOff] || '').trim(),
            slipImageUrl: realSlips.length > 0 ? realSlips[realSlips.length - 1] : '',
            slipImageUrls: realSlips,
            paymentRounds: rounds
          });
          if (!targetDate && bills.length >= 200) break;
        }
      }
      const summaries = [];
      if (summarySheet && summarySheet.getLastRow() > 1) {
        const sRows = summarySheet.getRange(2, 1, summarySheet.getLastRow() - 1, 12).getValues();
        for (let j = sRows.length - 1; j >= 0; j--) {
          const s = sRows[j];
          const sDate = normalizeDateKey_(s[0]);
          if (targetDate && sDate !== targetDate) continue;
          summaries.push({
            date: sDate,
            billCount: Number(s[1]) || 0,
            totalRods: Number(s[2]) || 0,
            totalFishKg: Number(s[3]) || 0,
            cashTotal: Number(s[4]) || 0,
            transferTotal: Number(s[5]) || 0,
            otherTotal: Number(s[6]) || 0,
            grandTotal: Number(s[7]) || 0,
            totalProductCost: Number(s[8]) || 0,
            grossProfit: Number(s[9]) || 0,
            totalExpenses: Number(s[10]) || 0,
            netProfit: Number(s[11]) || 0
          });
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ ok: true, date: targetDate, bills: bills, summaries: summaries })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'expense') {
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองอีกครั้ง' })).setMimeType(ContentService.MimeType.JSON);
      }
      try {
        const exp = data.expense || {};
        const expSheet = ss.getSheetByName('บันทึกรายจ่าย') || ss.insertSheet('บันทึกรายจ่าย');
        const expHasTime = expSheet.getLastRow() === 0 || sheetHasTimeCol_(expSheet);
        const expOff = expHasTime ? 1 : 0;
        const expHeaders = expHasTime
          ? ['รหัสรายจ่าย', 'วันที่จ่าย', 'เวลา', 'หมวดหมู่', 'รายการ/ร้านค้า', 'จำนวนเงิน', 'ช่องทางจ่าย', 'หมายเหตุ', 'ลิงก์ภาพบิล', 'ตัวอย่างภาพบิล']
          : ['รหัสรายจ่าย', 'วันที่จ่าย', 'หมวดหมู่', 'รายการ/ร้านค้า', 'จำนวนเงิน', 'ช่องทางจ่าย', 'หมายเหตุ', 'ลิงก์ภาพบิล', 'ตัวอย่างภาพบิล'];
        if (expSheet.getLastRow() === 0) expSheet.appendRow(expHeaders);

        const expId = String(exp.id || '').trim();
        if (expId && expSheet.getLastRow() > 1) {
          const rows = expSheet.getRange(2, 1, expSheet.getLastRow() - 1, 8 + expOff).getValues();
          const dup = rows.find(function(r) { return String(r[0] || '').trim() === expId; });
          if (dup) {
            const dupThumb = toDriveThumbnailUrl_(dup[7 + expOff] || '');
            return ContentService.createTextOutput(JSON.stringify({ ok: true, duplicate: true, fileUrl: dupThumb, imageUrl: dupThumb })).setMimeType(ContentService.MimeType.JSON);
          }
        }

        const safeExpFile = (expId || ('exp_' + Date.now())).replace(/[^a-zA-Z0-9_-]/g, '');
        let thumbUrl = '';
        if (exp.imageBase64 && String(exp.imageBase64).indexOf('data:image/') === 0) {
          const uploaded = uploadBase64Image_(exp.imageBase64, exp.imageMimeType || 'image/jpeg', safeExpFile + '.jpg', 'ใบเสร็จรายจ่าย_บ่อตกปลา');
          thumbUrl = uploaded.imageUrl;
        } else if (exp.imageUrl) {
          thumbUrl = toDriveThumbnailUrl_(exp.imageUrl);
        }
        const nextRow = expSheet.getLastRow() + 1;
        const imgColLetter = expHasTime ? 'I' : 'H';
        const imageFormula = thumbUrl ? ('=IMAGE(' + imgColLetter + nextRow + ')') : '';
        const expRow = expHasTime
          ? [safeCell_(expId), String(exp.date || ''), safeCell_(String(exp.time || '')), safeCell_(exp.category || ''), safeCell_(exp.title || ''), exp.amount || 0, safeCell_(exp.paymentMethodLabel || ''), safeCell_(exp.note || ''), thumbUrl, imageFormula]
          : [safeCell_(expId), String(exp.date || ''), safeCell_(exp.category || ''), safeCell_(exp.title || ''), exp.amount || 0, safeCell_(exp.paymentMethodLabel || ''), safeCell_(exp.note || ''), thumbUrl, imageFormula];
        expSheet.appendRow(expRow);
        safeSetNumberFormat_(expSheet.getRange(nextRow, 2), '@');
        if (expHasTime) safeSetNumberFormat_(expSheet.getRange(nextRow, 3), '@');
        formatSheetAsTable_(expSheet, expHeaders, { headerBg: '#9f1239', currencyCols: [5 + expOff], imageCol: 9 + expOff, imageRowHeight: 90, preserveHeaderWhenExists: true });
        if (exp.date) recalcDailySummary_(ss, exp.date);
        SpreadsheetApp.flush();
        return ContentService.createTextOutput(JSON.stringify({ ok: true, fileUrl: thumbUrl, imageUrl: thumbUrl })).setMimeType(ContentService.MimeType.JSON);
      } finally {
        lock.releaseLock();
      }
    }

    if (action === 'delete_bill') {
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'ระบบกำลังทำงานอื่นอยู่ กรุณาลองอีกครั้ง' })).setMimeType(ContentService.MimeType.JSON);
      }
      try {
        const billId = String(data.billId || '').trim();
        if (!billId) {
          return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'ไม่พบรหัสบิลที่ต้องการลบ' })).setMimeType(ContentService.MimeType.JSON);
        }
        const affectedDates = {};
        if (data.date) {
          const nd = normalizeDateKey_(data.date);
          if (nd) affectedDates[nd] = true;
        }
        let deletedBillRows = 0;
        let deletedSlipRows = 0;

        const billsSheetDel = ss.getSheetByName('รายละเอียดบิล');
        if (billsSheetDel && billsSheetDel.getLastRow() > 1) {
          const lastR = billsSheetDel.getLastRow();
          const vals = billsSheetDel.getRange(2, 1, lastR - 1, 2).getValues();
          for (let i = vals.length - 1; i >= 0; i--) {
            if (String(vals[i][0] || '').trim() === billId) {
              const rowDate = normalizeDateKey_(vals[i][1]);
              if (rowDate) affectedDates[rowDate] = true;
              billsSheetDel.deleteRow(i + 2);
              deletedBillRows += 1;
            }
          }
        }

        const slipSheetDel = ss.getSheetByName('ประวัติชำระและสลิป');
        if (slipSheetDel && slipSheetDel.getLastRow() > 1) {
          const lastR = slipSheetDel.getLastRow();
          const vals = slipSheetDel.getRange(2, 1, lastR - 1, 2).getValues();
          for (let i = vals.length - 1; i >= 0; i--) {
            if (String(vals[i][0] || '').trim() === billId) {
              const rowDate = normalizeDateKey_(vals[i][1]);
              if (rowDate) affectedDates[rowDate] = true;
              slipSheetDel.deleteRow(i + 2);
              deletedSlipRows += 1;
            }
          }
        }

        const recalculatedDates = Object.keys(affectedDates);
        recalculatedDates.forEach(function(dKey) {
          recalcDailySummary_(ss, dKey);
        });
        SpreadsheetApp.flush();
        return ContentService.createTextOutput(JSON.stringify({
          ok: true,
          billId: billId,
          deletedBillRows: deletedBillRows,
          deletedSlipRows: deletedSlipRows,
          recalculatedDates: recalculatedDates,
          codeVersion: '2026-12-24-v10-delete-bill-rod-fix'
        })).setMimeType(ContentService.MimeType.JSON);
      } finally {
        lock.releaseLock();
      }
    }

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'ระบบกำลังบันทึกข้อมูลปิดบ่ออื่นอยู่ กรุณาลองอีกครั้ง' })).setMimeType(ContentService.MimeType.JSON);
    }
    try {
      const s = data.summary || {};
      const dateVal = normalizeDateKey_(s.date || '');
      const billsSheet = ss.getSheetByName('รายละเอียดบิล') || ss.insertSheet('รายละเอียดบิล');
      const bHasTime = billsSheet.getLastRow() === 0 || sheetHasTimeCol_(billsSheet);
      const bOff = bHasTime ? 1 : 0;
      const billsHeaders = bHasTime
        ? ['รหัสบิล', 'วันที่', 'เวลา', 'เลขบิล', 'ลูกค้า', 'ซุ้ม', 'ประเภท', 'คันเบ็ด', 'สินค้า', 'ปลา(กก.)', 'ค่าปลา', 'ส่วนลด', 'ยอดสุทธิ', 'ต้นทุนสินค้า', 'กำไร(หักต้นทุน)', 'ช่องทาง', 'รับเงิน', 'เงินทอน', 'ลิงก์รูปใบเสร็จ', 'ตัวอย่างรูปใบเสร็จ', 'เลขตั๋ว']
        : ['รหัสบิล', 'วันที่', 'เลขบิล', 'ลูกค้า', 'ซุ้ม', 'ประเภท', 'คันเบ็ด', 'สินค้า', 'ปลา(กก.)', 'ค่าปลา', 'ส่วนลด', 'ยอดสุทธิ', 'ต้นทุนสินค้า', 'กำไร(หักต้นทุน)', 'ช่องทาง', 'รับเงิน', 'เงินทอน', 'ลิงก์รูปใบเสร็จ', 'ตัวอย่างรูปใบเสร็จ', 'เลขตั๋ว'];
      if (billsSheet.getLastRow() === 0) {
        billsSheet.appendRow(billsHeaders);
      } else {
        billsSheet.getRange(1, 1, 1, billsHeaders.length).setValues([billsHeaders]);
      }

      const slipSheet = ss.getSheetByName('ประวัติชำระและสลิป') || ss.insertSheet('ประวัติชำระและสลิป');
      const sHasTime = slipSheet.getLastRow() === 0 || sheetHasTimeCol_(slipSheet);
      const sOff = sHasTime ? 1 : 0;
      const slipHeaders = sHasTime
        ? ['รหัสบิล', 'วันที่', 'เวลา', 'เลขบิล', 'ลูกค้า', 'รายการชำระ', 'ช่องทาง', 'ยอดชำระ', 'ลิงก์สลิป', 'ตัวอย่างสลิป']
        : ['รหัสบิล', 'วันที่', 'เลขบิล', 'ลูกค้า', 'รายการชำระ', 'ช่องทาง', 'ยอดชำระ', 'ลิงก์สลิป', 'ตัวอย่างสลิป'];
      if (slipSheet.getLastRow() === 0) slipSheet.appendRow(slipHeaders);

      const resolveImageLink_ = function(raw, folderNameOpt, fileNameOpt) {
        let sUrl = String(raw || '').trim();
        if (sUrl.indexOf('data:image/') === 0) {
          try {
            const uploaded = uploadBase64Image_(sUrl, 'image/jpeg', fileNameOpt || ('slip_' + Date.now() + '.jpg'), folderNameOpt || 'สลิปโอนเงิน_บ่อตกปลาสาย4');
            if (uploaded && uploaded.imageUrl) return uploaded.imageUrl;
          } catch (err) {
            return '';
          }
        }
        return toDriveThumbnailUrl_(sUrl);
      };

      const details = Array.isArray(data.billDetails) ? data.billDetails : [];
      const existingBillRowMap = {};
      if (billsSheet.getLastRow() > 1) {
        const bVals = billsSheet.getRange(2, 1, billsSheet.getLastRow() - 1, 19 + bOff).getValues();
        bVals.forEach(function(row, idx) {
          const id = String(row[0] || '').trim();
          if (id) existingBillRowMap[id] = { rowNum: idx + 2, receiptLink: String(row[17 + bOff] || '').trim(), paidCol: Number(row[15 + bOff]) || 0 };
        });
      }

      const existingSlipKeys = new Set();
      if (slipSheet.getLastRow() > 1) {
        const slVals = slipSheet.getRange(2, 1, slipSheet.getLastRow() - 1, 7 + sOff).getValues();
        slVals.forEach(function(row) {
          existingSlipKeys.add(String(row[0] || '').trim() + '|' + String(row[4 + sOff] || '').trim() + '|' + (Number(row[6 + sOff]) || 0));
        });
      }

      let addedSlipRows = false;
      let slipRowsWritten = 0;
      let receiptsLinked = 0;
      details.forEach(function(b) {
        const bId = String(b.id || '').trim();
        const bDate = normalizeDateKey_(b.date || dateVal);
        const bTime = String(b.time || '').trim();
        const safeBId = (bId || ('bill_' + (b.billNo || Date.now()))).replace(/[^a-zA-Z0-9_-]/g, '');
        const totalReceived = Number(b.totalReceived) > 0
          ? Number(b.totalReceived)
          : (Number(b.cashReceived) > 0 ? Number(b.cashReceived) : (Number(b.grandTotal) || 0));
        const receiptLink = resolveImageLink_(b.receiptImageUrl || '', 'ใบเสร็จ_บ่อตกปลาสาย4', safeBId + '.jpg');
        const rColLetter = bHasTime ? 'S' : 'R';

        const ticketStr = String(b.ticketNumbersText || (Array.isArray(b.ticketNumbers) ? b.ticketNumbers.join(', ') : '') || '').trim();
        const ticketColIdx = 20 + bOff;
        if (!existingBillRowMap[bId]) {
          const nextBillRow = billsSheet.getLastRow() + 1;
          const receiptFormula = receiptLink ? ('=IMAGE(' + rColLetter + nextBillRow + ')') : '';
          const bRow = bHasTime
            ? [safeCell_(bId), bDate, safeCell_(bTime), safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(b.spot), safeCell_(b.type), safeCell_(b.rodsText), safeCell_(b.ordersText), b.fishWeightKg, b.fishTotal, b.discount, b.grandTotal, b.orderCost || 0, b.profit || 0, safeCell_(b.paymentMethod), totalReceived, b.change || 0, receiptLink, receiptFormula, safeCell_(ticketStr)]
            : [safeCell_(bId), bDate, safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(b.spot), safeCell_(b.type), safeCell_(b.rodsText), safeCell_(b.ordersText), b.fishWeightKg, b.fishTotal, b.discount, b.grandTotal, b.orderCost || 0, b.profit || 0, safeCell_(b.paymentMethod), totalReceived, b.change || 0, receiptLink, receiptFormula, safeCell_(ticketStr)];
          billsSheet.appendRow(bRow);
          safeSetNumberFormat_(billsSheet.getRange(nextBillRow, 2), '@');
          if (bHasTime) safeSetNumberFormat_(billsSheet.getRange(nextBillRow, 3), '@');
          safeSetNumberFormat_(billsSheet.getRange(nextBillRow, ticketColIdx), '@');
          if (receiptLink) receiptsLinked += 1;
          existingBillRowMap[bId] = { rowNum: nextBillRow, receiptLink: receiptLink, paidCol: totalReceived };
        } else {
          const ex = existingBillRowMap[bId];
          const finalReceiptLink = receiptLink || ex.receiptLink || '';
          const finalReceiptFormula = finalReceiptLink ? ('=IMAGE(' + rColLetter + ex.rowNum + ')') : '';
          const updRow = bHasTime
            ? [safeCell_(bId), bDate, safeCell_(bTime), safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(b.spot), safeCell_(b.type), safeCell_(b.rodsText), safeCell_(b.ordersText), b.fishWeightKg, b.fishTotal, b.discount, b.grandTotal, b.orderCost || 0, b.profit || 0, safeCell_(b.paymentMethod), totalReceived, b.change || 0, finalReceiptLink, finalReceiptFormula, safeCell_(ticketStr)]
            : [safeCell_(bId), bDate, safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(b.spot), safeCell_(b.type), safeCell_(b.rodsText), safeCell_(b.ordersText), b.fishWeightKg, b.fishTotal, b.discount, b.grandTotal, b.orderCost || 0, b.profit || 0, safeCell_(b.paymentMethod), totalReceived, b.change || 0, finalReceiptLink, finalReceiptFormula, safeCell_(ticketStr)];
          billsSheet.getRange(ex.rowNum, 1, 1, updRow.length).setValues([updRow]);
          safeSetNumberFormat_(billsSheet.getRange(ex.rowNum, 2), '@');
          if (bHasTime) safeSetNumberFormat_(billsSheet.getRange(ex.rowNum, 3), '@');
          safeSetNumberFormat_(billsSheet.getRange(ex.rowNum, ticketColIdx), '@');
          if (finalReceiptLink) {
            ex.receiptLink = finalReceiptLink;
            receiptsLinked += 1;
          }
          ex.paidCol = totalReceived;
        }

        const rounds = Array.isArray(b.paymentRounds) ? b.paymentRounds : [];
        const positiveRounds = rounds.filter(function(rd) { return (Number(rd.amount) || 0) > 0; });
        const allSlips = Array.isArray(b.slipImageUrls)
          ? b.slipImageUrls.filter(function(u) { const su = String(u || '').trim(); return su && (su.indexOf('http://') === 0 || su.indexOf('https://') === 0 || su.indexOf('data:image/') === 0); })
          : [];
        const fallbackSlip = String(b.slipImageUrl || '').trim();
        if (allSlips.length === 0 && fallbackSlip && (fallbackSlip.indexOf('http://') === 0 || fallbackSlip.indexOf('https://') === 0 || fallbackSlip.indexOf('data:image/') === 0)) {
          allSlips.push(fallbackSlip);
        }

        const slipColLetter = sHasTime ? 'I' : 'H';
        const multiSlipsCount = positiveRounds.filter(function(rd) { return String(rd.slipImageUrl || '').trim().length > 0; }).length;
        let slipSeq = 0;
        if (positiveRounds.length > 0) {
          positiveRounds.forEach(function(rd) {
            const amt = Number(rd.amount) || 0;
            const lbl = String(rd.label || 'ชำระเงิน').trim();
            const cKey = bId + '|' + lbl + '|' + amt;
            if (existingSlipKeys.has(cKey)) return;
            const hasRawSlip = String(rd.slipImageUrl || '').trim().length > 0;
            if (hasRawSlip) slipSeq += 1;
            const slipFileName = multiSlipsCount > 1 ? (safeBId + '_' + slipSeq + '.jpg') : (safeBId + '.jpg');
            const slipLink = resolveImageLink_(rd.slipImageUrl || '', 'สลิปโอนเงิน_บ่อตกปลาสาย4', slipFileName);
            const nextSlipRow = slipSheet.getLastRow() + 1;
            const slipFormula = slipLink ? ('=IMAGE(' + slipColLetter + nextSlipRow + ')') : '';
            const sRow = sHasTime
              ? [safeCell_(bId), bDate, safeCell_(String(rd.time || bTime || '')), safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(lbl), safeCell_(rd.paymentMethodLabel || b.paymentMethod || ''), amt, slipLink, slipFormula]
              : [safeCell_(bId), bDate, safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(lbl), safeCell_(rd.paymentMethodLabel || b.paymentMethod || ''), amt, slipLink, slipFormula];
            slipSheet.appendRow(sRow);
            safeSetNumberFormat_(slipSheet.getRange(nextSlipRow, 2), '@');
            if (sHasTime) safeSetNumberFormat_(slipSheet.getRange(nextSlipRow, 3), '@');
            existingSlipKeys.add(cKey);
            addedSlipRows = true;
            slipRowsWritten += 1;
          });
        } else if (allSlips.length > 0) {
          allSlips.forEach(function(su, si) {
            const amt = si === 0 ? (Number(b.grandTotal) || 0) : 0;
            const lbl = 'สลิปการโอนที่ ' + (si + 1);
            const cKey = bId + '|' + lbl + '|' + amt;
            if (existingSlipKeys.has(cKey)) return;
            const slipFileName = allSlips.length > 1 ? (safeBId + '_' + (si + 1) + '.jpg') : (safeBId + '.jpg');
            const slipLink = resolveImageLink_(su, 'สลิปโอนเงิน_บ่อตกปลาสาย4', slipFileName);
            const nextSlipRow = slipSheet.getLastRow() + 1;
            const slipFormula = slipLink ? ('=IMAGE(' + slipColLetter + nextSlipRow + ')') : '';
            const sRow = sHasTime
              ? [safeCell_(bId), bDate, safeCell_(bTime), safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(lbl), safeCell_(b.paymentMethod || ''), amt, slipLink, slipFormula]
              : [safeCell_(bId), bDate, safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(lbl), safeCell_(b.paymentMethod || ''), amt, slipLink, slipFormula];
            slipSheet.appendRow(sRow);
            safeSetNumberFormat_(slipSheet.getRange(nextSlipRow, 2), '@');
            if (sHasTime) safeSetNumberFormat_(slipSheet.getRange(nextSlipRow, 3), '@');
            existingSlipKeys.add(cKey);
            addedSlipRows = true;
            slipRowsWritten += 1;
          });
        } else {
          const amt = Number(b.grandTotal) || 0;
          const lbl = amt > 0 ? 'ชำระเงิน (สรุปจากบิล)' : 'ปิดบิล (ชำระครบแล้ว)';
          const cKey = bId + '|' + lbl + '|' + amt;
          if (!existingSlipKeys.has(cKey)) {
            const nextSlipRow = slipSheet.getLastRow() + 1;
            const sRow = sHasTime
              ? [safeCell_(bId), bDate, safeCell_(bTime), safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(lbl), safeCell_(b.paymentMethod || ''), amt, '', '']
              : [safeCell_(bId), bDate, safeCell_(b.billNo), safeCell_(b.customerName), safeCell_(lbl), safeCell_(b.paymentMethod || ''), amt, '', ''];
            slipSheet.appendRow(sRow);
            safeSetNumberFormat_(slipSheet.getRange(nextSlipRow, 2), '@');
            if (sHasTime) safeSetNumberFormat_(slipSheet.getRange(nextSlipRow, 3), '@');
            existingSlipKeys.add(cKey);
            addedSlipRows = true;
            slipRowsWritten += 1;
          }
        }
      });

      formatSheetAsTable_(billsSheet, billsHeaders, { headerBg: '#1e3a8a', weightCols: [9 + bOff], currencyCols: [10 + bOff, 11 + bOff, 12 + bOff, 13 + bOff, 14 + bOff, 16 + bOff, 17 + bOff], imageCol: 19 + bOff, imageRowHeight: 90 });
      if (addedSlipRows || slipSheet.getLastRow() > 1) {
        formatSheetAsTable_(slipSheet, slipHeaders, { headerBg: '#0369a1', currencyCols: [7 + sOff], imageCol: 9 + sOff, imageRowHeight: 90 });
      }

      // Single Source of Truth: คำนวณยอดสรุปรายวันใหม่ทั้งหมดจากชีท รายละเอียดบิล + บันทึกรายจ่าย เสมอ
      recalcDailySummary_(ss, dateVal);
      const stockSaved = appendDailyStockSnapshot_(ss, dateVal, data.stockSnapshot);
      const activitySaved = appendDailyActivitySnapshot_(ss, dateVal, data.activityDetails);
      let backupSaved = false;
      try {
        const dKeyBackup = normalizeDateKey_(dateVal || '');
        if (dKeyBackup) {
          const dataFolder = getOrCreateFolder_('ข้อมูลระบบ_บ่อตกปลาสาย4');
          const curFiles = dataFolder.getFilesByName('pos_data.json');
          if (curFiles.hasNext()) {
            const rawJson = curFiles.next().getBlob().getDataAsString('UTF-8');
            const backupFolder = getOrCreateFolder_('สำรองข้อมูล_บ่อตกปลาสาย4');
            const backupName = 'backup_pos_data_' + dKeyBackup + '.json';
            const oldBackups = backupFolder.getFilesByName(backupName);
            if (oldBackups.hasNext()) {
              oldBackups.next().setContent(rawJson);
            } else {
              backupFolder.createFile(backupName, rawJson, MimeType.PLAIN_TEXT);
            }
            backupSaved = true;
          }
        }
      } catch (bkErr) {}
      SpreadsheetApp.flush();
      const slipTotalRows = Math.max(0, slipSheet.getLastRow() - 1);
      return ContentService.createTextOutput(JSON.stringify({ ok: true, sheets: { summary: true, bills: true, slips: slipRowsWritten > 0 || slipTotalRows > 0, slipRowsWritten: slipRowsWritten, slipsTotal: slipTotalRows, receiptsLinked: receiptsLinked, stock: stockSaved, activity: activitySaved, backup: backupSaved } })).setMimeType(ContentService.MimeType.JSON);
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.message, codeVersion: '2026-12-24-v10-delete-bill-rod-fix' })).setMimeType(ContentService.MimeType.JSON);
  }
}`;
}

// รายจ่าย & เติมสต๊อก
function openExpenseModal() {
  renderExpenseCategoryOptions();
  document.getElementById('exp-date').value = getTodayDateStr();
  document.getElementById('exp-title').value = '';
  document.getElementById('exp-amount').value = '';
  document.getElementById('exp-note').value = '';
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
            <span class="text-[11px] font-bold text-rose-600">${escapeHtml(e.category)} • ${e.date}</span>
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
  const header = 'รหัส,วันที่,หมวดหมู่,รายการ,จำนวนเงิน,ช่องทาง,สถานะซิงก์,ลิงก์รูป';
  const body = getFilteredExpenses().map((e) => [e.id, e.date, e.category, e.title, e.amount, paymentMethodLabel(e.paymentMethod), e.synced ? 'synced' : 'pending', e.driveUrl || ''].map(csvCell).join(',')).join('\n');
  triggerDownload('\uFEFF' + header + '\n' + body, `expenses_${getTodayDateStr()}.csv`);
}

// สินค้า & ตั้งค่า
function renderCatalog() {
  document.getElementById('catalog-fish-rule-text').textContent = `ปลาชั่งกิโลออก ${formatCurrency(appState.settings.fishPricePerKg)}/กก. • ฟรี ${formatKg(appState.settings.freeFishKgPerRod)} กก./คัน`;
  document.getElementById('rod-types-list').innerHTML = (appState.rodTypes || []).map((rt) => `
    <div class="rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 bg-slate-50/40">
      <div class="flex items-baseline justify-between gap-2">
        <p class="text-base font-extrabold text-slate-900">${escapeHtml(rt.name)}</p>
        <p class="text-base font-extrabold text-brand-700 tabular-nums shrink-0">${formatCurrency(rt.price)}</p>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" onclick="openRodTypeModal('${rt.id}')" class="min-h-[42px] px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-sm font-bold cursor-pointer transition">✏️ แก้ไข</button>
        <button type="button" data-rod-id="${escapeHtml(rt.id)}" onclick="deleteRodType(this.dataset.rodId)" class="min-h-[42px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-sm font-bold cursor-pointer transition">🗑️ ลบ</button>
      </div>
    </div>
  `).join('');

  document.getElementById('catalog-category-pills').innerHTML = ['all', ...(appState.categories || [])].map((c) => `
    <button type="button" data-category="${escapeHtml(c)}" onclick="catalogCategoryFilter=this.dataset.category;renderCatalog()" class="min-h-[40px] px-4 py-2 rounded-xl text-sm font-bold cursor-pointer transition ${catalogCategoryFilter === c ? 'bg-slate-900 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}">${c === 'all' ? 'ทั้งหมด' : escapeHtml(c)}</button>
  `).join('');

  const prods = (appState.products || []).filter((p) => catalogCategoryFilter === 'all' || p.category === catalogCategoryFilter);
  document.getElementById('products-list').innerHTML = prods.length === 0
    ? '<div class="sm:col-span-2 lg:col-span-3 rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">ยังไม่มีสินค้าในหมวดหมู่นี้</div>'
    : prods.map((p) => `
    <div class="rounded-2xl border border-slate-200 p-3.5 flex flex-col justify-between gap-3 bg-white">
      <div class="flex gap-3 items-start">
        ${p.image ? `<img src="${escapeHtml(normalizeDriveImageUrl(p.image))}" alt="${escapeHtml(p.name)}" class="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200" />` : '<div class="w-16 h-16 rounded-xl bg-slate-100 flex items-center justify-center text-2xl shrink-0">🛍️</div>'}
        <div class="flex-1 min-w-0">
          <p class="text-base font-extrabold text-slate-900 leading-snug break-words">${escapeHtml(p.name)}</p>
          <p class="text-xs font-semibold text-slate-500 mt-0.5">${escapeHtml(p.category)}</p>
          <div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-700 tabular-nums mt-1.5">
            <span>ทุน <b>${formatCurrency(p.cost || 0)}</b></span>
            <span>ขาย <b class="text-brand-700 text-sm">${formatCurrency(p.price)}</b></span>
            <span class="font-bold ${round2((Number(p.price) || 0) - (Number(p.cost) || 0)) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">กำไร ${formatCurrency(round2((Number(p.price) || 0) - (Number(p.cost) || 0)))}</span>
          </div>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
        <button type="button" onclick="openProductModal('${p.id}')" class="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-sm font-bold cursor-pointer transition">✏️ แก้ไข</button>
        <button type="button" data-product-id="${escapeHtml(p.id)}" onclick="deleteProduct(this.dataset.productId)" class="min-h-[42px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-sm font-bold cursor-pointer transition">🗑️ ลบ</button>
      </div>
    </div>
  `).join('');
}

function openRodTypeModal(id = '') {
  const rt = (appState.rodTypes || []).find((r) => r.id === id);
  document.getElementById('rod-edit-id').value = rt ? rt.id : '';
  document.getElementById('rod-name-input').value = rt ? rt.name : '';
  document.getElementById('rod-price-input').value = rt ? String(rt.price) : '';
  openModal('modal-rod-type');
}

function saveRodType() {
  const id = document.getElementById('rod-edit-id').value;
  const name = (document.getElementById('rod-name-input').value || '').trim();
  const price = Math.max(0, Number(document.getElementById('rod-price-input').value) || 0);
  if (!name) {
    showToast('กรุณากรอกชื่อประเภทคันเบ็ด', 'error');
    return;
  }
  if (id) {
    const rt = appState.rodTypes.find((r) => r.id === id);
    if (rt) { rt.name = name; rt.price = price; }
  } else {
    appState.rodTypes.push({ id: 'rod-' + Date.now(), name, price });
  }
  saveState();
  closeModal('modal-rod-type');
  renderCatalog();
}

function deleteRodType(id) {
  const rt = (appState.rodTypes || []).find((r) => String(r.id) === String(id));
  if (!rt) return;
  if ((appState.rodTypes || []).length <= 1) {
    showToast('ต้องมีประเภทคันเบ็ดอย่างน้อย 1 ประเภท', 'error');
    return;
  }
  openConfirmDialog(
    'ยืนยันลบประเภทคันเบ็ด',
    `ต้องการลบ "${rt.name}" ออกจากรายการหรือไม่?`,
    () => {
      const i = (appState.rodTypes || []).findIndex((r) => String(r.id) === String(id));
      if (i === -1) return;
      appState.rodTypes.splice(i, 1);
      delete newBillRodDraft[rt.id];
      saveState();
      renderCatalog();
      showToast(`ลบ "${rt.name}" เรียบร้อย`);
    },
    'ลบ',
    true
  );
}

window.handleProductPreviewError = function () {
  document.getElementById('prod-img-preview')?.classList.add('hidden');
};

function openProductModal(id = '') {
  const p = (appState.products || []).find((x) => x.id === id);
  document.getElementById('prod-edit-id').value = p ? p.id : '';
  document.getElementById('prod-name-input').value = p ? p.name : '';
  const unitInput = document.getElementById('prod-unit-input');
  if (unitInput) unitInput.value = p ? (p.unit || '') : '';
  document.getElementById('prod-cost-input').value = p ? String(Number(p.cost) || 0) : '0';
  document.getElementById('prod-price-input').value = p ? String(p.price) : '';
  const sel = document.getElementById('prod-category-select');
  sel.innerHTML = (appState.categories || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  sel.value = p ? p.category : (appState.categories[0] || 'อื่นๆ');
  productImageDraft = p?.image || '';
  document.getElementById('prod-image-url-input').value = productImageDraft.startsWith('http') ? productImageDraft : '';
  setProductImgStatus('');
  syncProductPreviewUI();
  openModal('modal-product');
}

function setProductImgStatus(msg, isError = false) {
  const el = document.getElementById('prod-img-status');
  if (!el) return;
  if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
  el.className = `text-[11px] font-semibold ${isError ? 'text-rose-600' : 'text-sky-700'}`;
  el.textContent = msg;
  el.classList.remove('hidden');
}

async function uploadImageDataUrlToDrive(dataUrl, fileName, folderName) {
  const url = (appState?.settings?.webhookUrl || '').trim();
  if (!url || !String(dataUrl || '').startsWith('data:image/')) return null;
  const res = await apiPost(url, {
      action: 'upload_image',
      imageBase64: dataUrl,
      imageMimeType: 'image/jpeg',
      fileName,
      folderName
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (!json.ok || !json.imageUrl) throw new Error(json.error || 'อัปโหลดรูปไม่สำเร็จ');
  return json;
}

function handleProductImageUrlChange() {
  productImageDraft = normalizeDriveImageUrl((document.getElementById('prod-image-url-input').value || '').trim());
  setProductImgStatus('');
  syncProductPreviewUI();
}

function handleProductImageFileSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = async () => {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 600 / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      productImageDraft = dataUrl;
      syncProductPreviewUI();
      if (appState?.settings?.webhookUrl) {
        setProductImgStatus('กำลังอัปโหลดรูปขึ้น Google Drive...');
        try {
          const up = await uploadImageDataUrlToDrive(dataUrl, `product_${Date.now()}.jpg`, 'รูปสินค้า_บ่อตกปลาสาย4');
          if (up && up.imageUrl) {
            productImageDraft = up.imageUrl;
            document.getElementById('prod-image-url-input').value = up.imageUrl;
            syncProductPreviewUI();
            setProductImgStatus('อัปโหลดขึ้น Google Drive สำเร็จ (ใช้ URL จาก Drive)');
          }
        } catch (err) {
          console.error(err);
          setProductImgStatus('อัปโหลดขึ้น Drive ไม่สำเร็จ ใช้ภาพชั่วคราวในเครื่องแทน: ' + err.message, true);
        }
      } else {
        setProductImgStatus('ยังไม่ได้เชื่อม Google Drive (ใช้ภาพในเครื่องชั่วคราว)');
      }
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function clearProductImageDraft() {
  productImageDraft = '';
  document.getElementById('prod-image-url-input').value = '';
  syncProductPreviewUI();
}

function syncProductPreviewUI() {
  const img = document.getElementById('prod-img-preview');
  const btn = document.getElementById('prod-img-clear-btn');
  if (productImageDraft) {
    img.src = productImageDraft;
    img.classList.remove('hidden');
    btn.classList.remove('hidden');
  } else {
    img.removeAttribute('src');
    img.classList.add('hidden');
    btn.classList.add('hidden');
  }
}

function saveProduct() {
  const id = document.getElementById('prod-edit-id').value;
  const name = (document.getElementById('prod-name-input').value || '').trim();
  const category = document.getElementById('prod-category-select').value;
  const unit = (document.getElementById('prod-unit-input')?.value || '').trim();
  const cost = Math.max(0, Number(document.getElementById('prod-cost-input').value) || 0);
  const price = Math.max(0, Number(document.getElementById('prod-price-input').value) || 0);
  if (!name) {
    showToast('กรุณากรอกชื่อสินค้า', 'error');
    return;
  }
  if (id) {
    const p = appState.products.find((x) => x.id === id);
    if (p) { p.name = name; p.category = category; p.unit = unit; p.cost = cost; p.price = price; p.image = productImageDraft; }
  } else {
    appState.products.push({ id: 'p-' + Date.now(), name, category, unit, openingStock: 0, purchasedStock: 0, soldQty: 0, cost, price, image: productImageDraft });
  }
  saveState();
  closeModal('modal-product');
  renderCatalog();
  if (typeof renderStockTable === 'function') renderStockTable();
}

function deleteProduct(id) {
  const p = (appState.products || []).find((x) => String(x.id) === String(id));
  if (!p) return;
  openConfirmDialog(
    'ยืนยันลบสินค้า',
    `ต้องการลบสินค้า "${p.name}" ออกจากรายการหรือไม่?`,
    () => {
      const i = (appState.products || []).findIndex((x) => String(x.id) === String(id));
      if (i === -1) return;
      appState.products.splice(i, 1);
      saveState();
      renderCatalog();
      if (typeof renderStockTable === 'function') renderStockTable();
          showToast(`ลบสินค้า "${p.name}" เรียบร้อย`);
    },
    'ลบสินค้า',
    true
  );
}

function getActiveCategoryArray() {
  return categoryManagerMode === 'expense' ? appState.expenseCategories : appState.categories;
}

function openCategoryManagerModal() {
  categoryManagerMode = 'product';
  document.getElementById('cat-modal-title').textContent = 'จัดการหมวดหมู่สินค้า';
  document.getElementById('cat-new-input').value = '';
  renderCategoryList();
  openModal('modal-categories');
}

function openExpenseCategoryManagerModal() {
  categoryManagerMode = 'expense';
  document.getElementById('cat-modal-title').textContent = 'จัดการหมวดหมู่รายจ่าย';
  document.getElementById('cat-new-input').value = '';
  renderCategoryList();
  openModal('modal-categories');
}

function renderCategoryList() {
  const cats = getActiveCategoryArray() || [];
  document.getElementById('cat-manage-list').innerHTML = cats.map((c, i) => `
    <div class="flex items-center gap-1.5">
      <input id="cat-edit-${i}" type="text" value="${escapeHtml(c)}" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs" />
      <button type="button" onclick="renameCategory(${i})" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer shrink-0">บันทึก</button>
      <button type="button" onclick="deleteCategory(${i})" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer shrink-0">ลบ</button>
    </div>
  `).join('');
}

function refreshAfterCategoryChange() {
  if (categoryManagerMode === 'expense') {
    renderExpenseCategoryOptions();
    renderExpenses();
  } else {
    renderCatalog();
  }
}

function addCategory() {
  const cats = getActiveCategoryArray();
  const input = document.getElementById('cat-new-input');
  const name = (input.value || '').trim();
  if (!name) {
    showToast('กรุณากรอกชื่อหมวดหมู่', 'error');
    return;
  }
  if (cats.includes(name)) {
    showToast('มีหมวดหมู่นี้อยู่แล้ว', 'error');
    return;
  }
  cats.push(name);
  input.value = '';
  saveState();
  renderCategoryList();
  refreshAfterCategoryChange();
  showToast('เพิ่มหมวดหมู่เรียบร้อย');
}

function renameCategory(i) {
  const cats = getActiveCategoryArray();
  const oldName = cats[i];
  const newName = (document.getElementById(`cat-edit-${i}`).value || '').trim();
  if (!newName || oldName === newName) return;
  if (cats.includes(newName)) {
    showToast('มีหมวดหมู่นี้อยู่แล้ว', 'error');
    return;
  }
  cats[i] = newName;
  if (categoryManagerMode === 'expense') {
    (appState.expenses || []).forEach((e) => { if (e.category === oldName) e.category = newName; });
  } else {
    (appState.products || []).forEach((p) => { if (p.category === oldName) p.category = newName; });
    if (catalogCategoryFilter === oldName) catalogCategoryFilter = newName;
  }
  saveState();
  renderCategoryList();
  refreshAfterCategoryChange();
  showToast('อัปเดตหมวดหมู่เรียบร้อย');
}

function deleteCategory(i) {
  const cats = getActiveCategoryArray();
  const targetName = cats[i];
  if (!targetName) return;
  if (cats.length <= 1) {
    showToast('ต้องมีหมวดหมู่อย่างน้อย 1 หมวดหมู่', 'error');
    return;
  }
  const mode = categoryManagerMode;
  const itemsLabel = mode === 'expense' ? 'รายจ่าย' : 'สินค้า';
  const fallback = cats.find((_, idx) => idx !== i) || 'อื่นๆ';
  openConfirmDialog(
    `ยืนยันลบหมวดหมู่${itemsLabel}`,
    `ต้องการลบหมวดหมู่ "${targetName}" หรือไม่? รายการ${itemsLabel}ในหมวดนี้จะถูกย้ายไป "${fallback}"`,
    () => {
      const arr = mode === 'expense' ? appState.expenseCategories : appState.categories;
      const idx = arr.indexOf(targetName);
      if (idx === -1 || arr.length <= 1) return;
      arr.splice(idx, 1);
      const nextCat = arr[0] || 'อื่นๆ';
      if (mode === 'expense') {
        (appState.expenses || []).forEach((e) => { if (e.category === targetName) e.category = nextCat; });
      } else {
        (appState.products || []).forEach((p) => { if (p.category === targetName) p.category = nextCat; });
        if (catalogCategoryFilter === targetName) catalogCategoryFilter = 'all';
      }
      saveState();
      renderCategoryList();
      refreshAfterCategoryChange();
      showToast(`ลบหมวดหมู่ "${targetName}" เรียบร้อย`);
    },
    'ลบหมวดหมู่',
    true
  );
}

function setSettingsWebhookStatus(msg, isError = false) {
  const el = document.getElementById('set-webhook-status');
  if (!el) return;
  el.className = `rounded-xl p-2.5 text-xs font-bold ${isError ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`;
  el.textContent = msg;
  el.classList.remove('hidden');
}

async function testSettingsWebhook() {
  const url = (document.getElementById('set-webhook-url')?.value || '').trim();
  const tokInput = document.getElementById('set-api-token');
  if (tokInput) setLocalApiToken(tokInput.value);
  if (!url) {
    setSettingsWebhookStatus('กรุณากรอกลิงก์ Google Apps Script (Web App URL) ก่อนทดสอบ', true);
    return;
  }
  const btn = document.getElementById('set-webhook-test-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'กำลังทดสอบการเชื่อมต่อ...';
  }
  try {
    const res = await apiPost(url, { action: 'ping' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const tokMsg = json.tokenRequired === undefined
      ? ' (⚠️ Code.gs เวอร์ชันเก่ายังไม่รองรับ API Token)'
      : (json.tokenRequired
          ? (json.tokenValid ? ' (API Token ถูกต้อง ✅)' : ' (แต่ API Token ไม่ถูกต้องหรือยังไม่ได้กรอก ❌)')
          : ' (ยังไม่ได้เปิดใช้ API_TOKEN ใน Script Properties)');
    setSettingsWebhookStatus(json.ok ? `✅ เชื่อมต่อสำเร็จ!${tokMsg}` : (json.error || 'การเชื่อมต่อผิดพลาด'), !json.ok || (json.tokenRequired && !json.tokenValid));
  } catch (e) {
    setSettingsWebhookStatus('เชื่อมต่อไม่สำเร็จ: ' + e.message, true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🔌 ทดสอบการเชื่อมต่อ Google Apps Script';
    }
  }
}

function copyShareableAppLink() {
  const url = (document.getElementById('set-webhook-url')?.value || appState?.settings?.webhookUrl || '').trim();
  if (!url) {
    setSettingsWebhookStatus('กรุณากรอกลิงก์ Google Apps Script ก่อนสร้างลิงก์แชร์', true);
    return;
  }
  const PUBLIC_APP_URL = 'https://jaauey.github.io/sai4fishing/';
  const base = (window.location.origin && window.location.origin.includes('github.io')) ? `${window.location.origin}${window.location.pathname}` : PUBLIC_APP_URL;
  const shareUrl = (url === DEFAULT_STATE.settings.webhookUrl) ? PUBLIC_APP_URL : `${base}?api=${encodeURIComponent(url)}`;
  const onDone = () => {
    setSettingsWebhookStatus('คัดลอกลิงก์สำหรับเปิดบนเครื่องอื่นแล้ว! ส่งเข้า LINE ให้เครื่องอื่นกดเปิดได้เลย');
    showToast('คัดลอกลิงก์เปิดบนเครื่องอื่นเรียบร้อย');
  };
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(shareUrl).then(onDone).catch(() => {
      fallbackCopyText(shareUrl);
      onDone();
    });
  } else {
    fallbackCopyText(shareUrl);
    onDone();
  }
}

function fallbackCopyText(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (_) {}
  if (ta.parentNode) ta.parentNode.removeChild(ta);
}

const API_TOKEN_STORAGE_KEY = 'sai4_api_token';

function getLocalApiToken() {
  try {
    return (localStorage.getItem(API_TOKEN_STORAGE_KEY) || '').trim();
  } catch (_) {
    return '';
  }
}

function setLocalApiToken(val) {
  try {
    const clean = String(val || '').trim();
    if (clean) localStorage.setItem(API_TOKEN_STORAGE_KEY, clean);
    else localStorage.removeItem(API_TOKEN_STORAGE_KEY);
  } catch (_) {}
}

function toggleApiTokenVisibility() {
  const el = document.getElementById('set-api-token');
  const btn = document.getElementById('set-api-token-toggle');
  if (!el) return;
  const show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  if (btn) btn.textContent = show ? '🙈' : '👁️';
}

function apiPost(url, payload) {
  const token = getLocalApiToken();
  const bodyObj = (payload && typeof payload === 'object') ? { ...payload } : {};
  if (token) bodyObj.token = token;
  return fetch(url, {
    method: 'POST',
    body: JSON.stringify(bodyObj)
  });
}

let apiTokenPromptOpen = false;
let apiTokenPromptDismissed = false;

function setApiTokenPromptStatus(msg, isError = false) {
  const el = document.getElementById('atp-status');
  if (!el) return;
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.className = `rounded-xl p-2.5 text-xs font-bold ${isError ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`;
}

function openApiTokenPromptModal(reasonText = '') {
  const modal = document.getElementById('modal-api-token-prompt');
  if (!modal || apiTokenPromptOpen) return;
  apiTokenPromptOpen = true;
  const reasonEl = document.getElementById('atp-reason');
  if (reasonEl && reasonText) reasonEl.textContent = reasonText;
  const inp = document.getElementById('atp-input');
  if (inp) {
    inp.type = 'password';
    inp.value = getLocalApiToken();
  }
  const tog = document.getElementById('atp-toggle-btn');
  if (tog) tog.textContent = '👁️';
  setApiTokenPromptStatus('');
  openModal('modal-api-token-prompt');
  setTimeout(() => { try { inp?.focus(); } catch (_) {} }, 120);
}

function dismissApiTokenPrompt() {
  // ปิดการข้ามชั่วคราว — ต้องกรอก API Token ที่ถูกต้องก่อนเข้าใช้งานเสมอ
  return;
}

function toggleApiTokenPromptVisibility() {
  const el = document.getElementById('atp-input');
  const btn = document.getElementById('atp-toggle-btn');
  if (!el) return;
  const show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  if (btn) btn.textContent = show ? '🙈' : '👁️';
}

function handleApiUnauthorizedIfNeeded(json) {
  if (json && json.code === 'UNAUTHORIZED') {
    if (!apiTokenPromptOpen) {
      openApiTokenPromptModal('รหัสผ่าน (API Token) ไม่ถูกต้องหรือเครื่องนี้ยังไม่ได้ใส่รหัส กรุณากรอกเพื่อเชื่อมต่อระบบ');
    }
    return true;
  }
  return false;
}

async function checkApiTokenOnStartup() {
  const url = (appState?.settings?.webhookUrl || '').trim();
  if (!url) return false;
  try {
    const res = await apiPost(url, { action: 'ping' });
    if (!res.ok) return false;
    const json = await res.json();
    if (json && json.tokenRequired && !json.tokenValid) {
      openApiTokenPromptModal(
        getLocalApiToken()
          ? 'รหัสผ่าน (API Token) ที่บันทึกไว้ในเครื่องนี้ไม่ถูกต้อง กรุณากรอกรหัสใหม่'
          : 'เครื่องนี้ยังไม่ได้ใส่รหัสผ่าน (API Token) สำหรับเชื่อมต่อ Google Sheet / Drive'
      );
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

async function submitApiTokenPrompt() {
  const url = (appState?.settings?.webhookUrl || '').trim();
  const inp = document.getElementById('atp-input');
  const btn = document.getElementById('atp-submit-btn');
  const tok = String(inp?.value || '').trim();
  if (!tok) {
    setApiTokenPromptStatus('กรุณากรอกรหัส API Token ก่อนครับ', true);
    return;
  }
  if (!url) {
    setLocalApiToken(tok);
    apiTokenPromptOpen = false;
    apiTokenPromptDismissed = false;
    closeModal('modal-api-token-prompt');
    showToast('บันทึกรหัส API Token ในเครื่องแล้ว');
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = 'กำลังตรวจสอบ...'; }
  setApiTokenPromptStatus('กำลังตรวจสอบรหัสกับ Google Apps Script...');
  try {
    const res = await fetch(url, { method: 'POST', body: JSON.stringify({ action: 'ping', token: tok }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.tokenRequired && !json.tokenValid) {
      setApiTokenPromptStatus('❌ รหัส API Token ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง', true);
      return;
    }
    setLocalApiToken(tok);
    apiTokenPromptOpen = false;
    apiTokenPromptDismissed = false;
    closeModal('modal-api-token-prompt');
    showToast('ยืนยันรหัสผ่านเรียบร้อย กำลังซิงก์ข้อมูล...');
    loadStateFromDrive(false);
    loadTodayKpiFromSheet(false);
  } catch (e) {
    setApiTokenPromptStatus('เชื่อมต่อไม่สำเร็จ: ' + e.message, true);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'ยืนยัน & เข้าใช้งาน'; }
  }
}

function isValidAppsScriptWebhookUrl(url) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec(?:\?.*)?$/.test(String(url || '').trim());
}

function getWebhookUrlFromQuery() {
  try {
    const params = new URLSearchParams(window.location.search || '');
    const raw = (params.get('api') || params.get('webhook') || '').trim();
    if (!raw) return '';
    return isValidAppsScriptWebhookUrl(raw) ? raw : '';
  } catch (_) {
    return '';
  }
}

const APP_VERSION = 'v2.8.2';
const APP_UPDATED_AT = '23/12/2026';

function openSettingsModal() {
  const verEl = document.getElementById('set-app-version');
  if (verEl) verEl.textContent = `เวอร์ชันเว็บ ${APP_VERSION} • อัปเดต ${APP_UPDATED_AT}`;
  document.getElementById('set-pond-name').value = appState.settings.pondName || '';
  document.getElementById('set-fish-price').value = String(appState.settings.fishPricePerKg ?? 70);
  const fishCostEl = document.getElementById('set-fish-cost-per-kg');
  if (fishCostEl) fishCostEl.value = String(appState.settings.fishCostPerKg ?? 0);
  document.getElementById('set-free-fish-per-rod').value = String(appState.settings.freeFishKgPerRod ?? 1);
  const urlEl = document.getElementById('set-webhook-url');
  if (urlEl) urlEl.value = appState.settings.webhookUrl || '';
  const tokEl = document.getElementById('set-api-token');
  if (tokEl) {
    tokEl.type = 'password';
    tokEl.value = getLocalApiToken();
  }
  const tokBtn = document.getElementById('set-api-token-toggle');
  if (tokBtn) tokBtn.textContent = '👁️';
  const statusEl = document.getElementById('set-webhook-status');
  if (statusEl) statusEl.classList.add('hidden');
  openModal('modal-settings');
}

function saveSettings() {
  appState.settings.pondName = (document.getElementById('set-pond-name').value || '').trim() || 'บ่อตกปลา';
  const rawFishPrice = document.getElementById('set-fish-price').value;
  const rawFishCost = document.getElementById('set-fish-cost-per-kg')?.value ?? '';
  const rawFreeFish = document.getElementById('set-free-fish-per-rod').value;
  appState.settings.fishPricePerKg = rawFishPrice === '' ? 0 : Math.max(0, Number(rawFishPrice) || 0);
  appState.settings.fishCostPerKg = rawFishCost === '' ? 0 : Math.max(0, Number(rawFishCost) || 0);
  appState.settings.freeFishKgPerRod = rawFreeFish === '' ? 0 : Math.max(0, Number(rawFreeFish) || 0);
  const urlEl = document.getElementById('set-webhook-url');
  if (urlEl) appState.settings.webhookUrl = urlEl.value.trim();
  const tokEl = document.getElementById('set-api-token');
  if (tokEl) setLocalApiToken(tokEl.value);
  saveState();
  closeModal('modal-settings');
  renderHeaderAndKPIs();
  renderCatalog();
  showToast('บันทึกการตั้งค่าเรียบร้อย');
}

function confirmLoadSampleData() {
  openConfirmDialog(
    'โหลดข้อมูลตัวอย่าง',
    'ต้องการเพิ่มบิลตัวอย่าง (#001 คุณสมชาย) เข้าสู่รายการบิลที่เปิดอยู่หรือไม่?',
    () => {
  const sampleBill = {
    id: 'sample-1',
    billNo: '001',
    customerName: 'คุณสมชาย (ตัวอย่าง)',
    spot: 'ซุ้ม 2',
    openedAt: new Date().toISOString(),
    rods: [{ typeId: 'rod-normal', name: 'คันเบ็ดปกติ', price: 150, qty: 2 }],
    orders: [{ productId: 'p-1', name: 'รำหอมสูตรบ่อ', price: 30, qty: 2 }],
    fishWeightKg: 3.5,
    fishPricePerKg: appState.settings.fishPricePerKg,
    fishCostPerKg: appState.settings.fishCostPerKg ?? 0,
    freeFishKgPerRod: appState.settings.freeFishKgPerRod,
    discount: 0
  };
  if (!appState.activeBills.some((b) => b.id === 'sample-1')) appState.activeBills.unshift(sampleBill);
  selectedBillId = sampleBill.id;
  saveState();
  renderHeaderAndKPIs();
  switchTab('bills');
  showToast('โหลดบิลตัวอย่างเรียบร้อย');
    },
    'โหลดตัวอย่าง',
    false
  );
}

function confirmResetAllData() {
  openConfirmDialog(
    'ยืนยันล้างข้อมูลทั้งหมด',
    'บิล ประวัติ รายจ่าย และการตั้งค่า (รวมลิงก์ Google Sheet) จะถูกลบทิ้งทั้งหมด',
    () => {
  appState = structuredClone(DEFAULT_STATE);
  selectedBillId = null;
  saveState();
  renderHeaderAndKPIs();
  renderBillsList();
  renderCatalog();
  showToast('ล้างข้อมูลทั้งหมดเรียบร้อย');
    },
    'ล้างทั้งหมด',
    true
  );
}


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
    if (qty <= 0) return;
    const p = (appState.products || []).find((x) => (o.productId && x.id === o.productId) || String(x.name || '').trim() === String(o.name || '').trim());
    if (p) {
      p.soldQty = (Number(p.soldQty) || 0) + qty;
      changed = true;
    }
  });
  if (changed) {
    saveState();
    renderStockTable();
    }
}

async function syncStockSheetToGoogle(manual = false) {
  const url = (appState?.settings?.webhookUrl || '').trim();
  const statusEl = document.getElementById('stock-sync-status');
  if (!url) {
    if (manual) showToast('กรุณาตั้งค่าลิงก์ Google Apps Script ก่อน', 'error');
    return false;
  }
  if (statusEl) statusEl.textContent = 'กำลังซิงก์ตารางสต๊อกสินค้าเข้า Google Sheet...';
  try {
    const items = (appState.products || []).map((p) => ({
      name: p.name,
      unit: p.unit || '',
      openingStock: Number(p.openingStock) || 0,
      purchasedStock: Number(p.purchasedStock) || 0,
      soldQty: Number(p.soldQty) || 0,
      cost: Number(p.cost) || 0,
      price: Number(p.price) || 0
    }));
    const res = await apiPost(url, {
        action: 'sync_stock',
        title: appState.settings.pondName || 'บ่อตกปลา สาย4 ฟิชชิ่ง',
        items
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'ซิงก์สต๊อกไม่สำเร็จ');
    if (json.sheetName !== 'สต๊อกสินค้า') {
      throw new Error('Apps Script เวอร์ชันที่ Deploy อยู่ยังไม่รองรับ sync_stock กรุณานำ Code.gs ล่าสุดไป Deploy เป็น New version');
    }
    if (statusEl) statusEl.textContent = `ซิงก์ชีท "สต๊อกสินค้า" ล่าสุด ${formatTimeTH(json.syncedAt || new Date().toISOString())} น. (${json.count} รายการ)`;
    if (manual) showToast(`ซิงก์ชีท "สต๊อกสินค้า" เรียบร้อย (${json.count} รายการ)`);
    return true;
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.textContent = 'ซิงก์ชีทสต๊อกไม่สำเร็จ (ตรวจสอบการ Deploy Code.gs ใหม่)';
    if (manual) showToast('ซิงก์ชีทสต๊อกไม่สำเร็จ: ' + e.message, 'error');
    return false;
  }
}

async function loadStockSheetFromGoogle(manual = false) {
  const url = (appState?.settings?.webhookUrl || '').trim();
  if (!url) {
    if (manual) showToast('กรุณาตั้งค่าลิงก์ Google Apps Script ก่อน', 'error');
    return false;
  }
  try {
    const res = await apiPost(url, { action: 'load_stock' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'ดึงข้อมูลสต๊อกไม่สำเร็จ');
    if (!Array.isArray(json.items)) {
      throw new Error('Apps Script เวอร์ชันที่ Deploy อยู่ยังไม่รองรับ load_stock กรุณานำ Code.gs ล่าสุดไป Deploy เป็น New version');
    }
    const items = json.items;
    if (!items.length) {
      if (manual) showToast('ยังไม่มีข้อมูลในชีท "สต๊อกสินค้า"');
      return false;
    }
    appState.products = appState.products || [];
    items.forEach((it, idx) => {
      const ex = appState.products.find((p) => String(p.name || '').trim() === it.name);
      if (ex) {
        ex.unit = it.unit || ex.unit || '';
        ex.openingStock = Number(it.openingStock) || 0;
        ex.purchasedStock = Number(it.purchasedStock) || 0;
        ex.soldQty = Number(it.soldQty) || 0;
        if (it.cost > 0) ex.cost = it.cost;
        if (it.price > 0) ex.price = it.price;
      } else {
        appState.products.push({
          id: 'p-sh-' + idx + '-' + Date.now().toString().slice(-3),
          name: it.name,
          category: 'เครื่องดื่ม',
          unit: it.unit || '',
          openingStock: Number(it.openingStock) || 0,
          purchasedStock: Number(it.purchasedStock) || 0,
          soldQty: Number(it.soldQty) || 0,
          cost: Number(it.cost) || 0,
          price: Number(it.price) || 0,
          image: ''
        });
      }
    });
    saveState();
    renderStockTable();
    if (typeof renderCatalog === 'function') renderCatalog();
    if (manual) showToast(`ดึงข้อมูลสต๊อกจากชีทแล้ว ${items.length} รายการ`);
    return true;
  } catch (e) {
    console.error(e);
    if (manual) showToast('ดึงข้อมูลสต๊อกไม่สำเร็จ: ' + e.message, 'error');
    return false;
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


// ==================== เมนูกิจกรรม & แจกรางวัล (v2.8.0) ====================
let editingCashPrizeId = null;
let giveAwardContext = { type: 'product', productId: null, prizeId: null };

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
      category: 'รางวัล/กิจกรรม/แจกฟรี',
      title: `รางวัล: ${eventName || actId}${ticketNo ? ' (ตั๋ว #' + ticketNo + ')' : ''}${recipient ? ' - ' + recipient : ''}`,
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

function openGiveProductAwardModal(productId) {
  const p = (appState.products || []).find((x) => x.id === productId);
  if (!p) return;
  const remain = getProductRemainingStock(p);
  if (remain <= 0) {
    showToast('สินค้าหมด ไม่สามารถแจกได้ กรุณาเติมสต๊อกก่อน', 'error');
    return;
  }
  giveAwardContext = { type: 'product', productId: p.id, prizeId: null };
  document.getElementById('ga-title').textContent = '🎁 แจกสินค้าในสต๊อก';
  document.getElementById('ga-subtitle').textContent = p.name;
  document.getElementById('ga-product-fields').classList.remove('hidden');
  document.getElementById('ga-cash-fields').classList.add('hidden');
  document.getElementById('ga-product-stock-info').textContent = `คงเหลือปัจจุบัน: ${remain} ${p.unit || ''} • ทุน/หน่วย ${formatCurrency(Number(p.cost) || 0)}`;
  document.getElementById('ga-qty').value = '1';
  document.getElementById('ga-qty').max = String(remain);
  document.getElementById('ga-recipient').value = '';
  document.getElementById('ga-note').value = '';
  const btn = document.getElementById('ga-confirm-btn');
  if (btn) {
    btn.textContent = 'ยืนยันแจกสินค้า';
    btn.className = 'flex-1 min-h-[46px] px-4 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 text-white text-sm font-bold cursor-pointer';
  }
  openModal('modal-give-award');
}

function openGiveCashAwardModal(prizeId) {
  ensureActivityState();
  const cz = appState.cashPrizes.find((x) => x.id === prizeId);
  if (!cz) return;
  giveAwardContext = { type: 'cash', productId: null, prizeId: cz.id };
  document.getElementById('ga-title').textContent = '💵 แจกเงินรางวัล';
  document.getElementById('ga-subtitle').textContent = cz.name;
  document.getElementById('ga-product-fields').classList.add('hidden');
  document.getElementById('ga-cash-fields').classList.remove('hidden');
  document.getElementById('ga-cash-amount').value = String(cz.amount || 0);
  document.getElementById('ga-payment-method').value = 'cash';
  document.getElementById('ga-recipient').value = '';
  document.getElementById('ga-note').value = cz.note || '';
  const btn = document.getElementById('ga-confirm-btn');
  if (btn) {
    btn.textContent = 'ยืนยันจ่ายเงินรางวัล';
    btn.className = 'flex-1 min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer';
  }
  openModal('modal-give-award');
}

function confirmGiveAward() {
  ensureActivityState();
  const today = getTodayDateStr();
  const nowIso = new Date().toISOString();
  const recipient = (document.getElementById('ga-recipient')?.value || '').trim();
  const note = (document.getElementById('ga-note')?.value || '').trim();

  if (giveAwardContext.type === 'product') {
    const p = (appState.products || []).find((x) => x.id === giveAwardContext.productId);
    if (!p) return;
    const remain = getProductRemainingStock(p);
    const qty = Math.max(1, Math.floor(Number(document.getElementById('ga-qty')?.value) || 0));
    if (qty > remain) {
      showToast(`สต๊อกไม่พอ (คงเหลือ ${remain} ${p.unit || ''})`, 'error');
      return;
    }
    const unitCost = Math.max(0, Number(p.cost) || 0);
    const totalCost = round2(qty * unitCost);
    p.giftQty = (Number(p.giftQty) || 0) + qty;
    appState.activityLogs.unshift({
      id: 'act-' + Date.now(),
      date: today,
      createdAt: nowIso,
      type: 'product',
      productId: p.id,
      itemName: p.name,
      qty,
      unit: p.unit || '',
      unitCost,
      totalCost,
      cashAmount: 0,
      recipient,
      note
    });
    saveState();
    closeModal('modal-give-award');
    renderActivities();
    if (typeof renderStockTable === 'function') renderStockTable();
    showToast(`แจก ${p.name} x${qty} เรียบร้อย (ตัดสต๊อกแล้ว)`);
    return;
  }

  const cz = appState.cashPrizes.find((x) => x.id === giveAwardContext.prizeId);
  if (!cz) return;
  const amount = Math.max(0, round2(Number(document.getElementById('ga-cash-amount')?.value) || 0));
  if (amount <= 0) {
    showToast('กรุณาระบุจำนวนเงินรางวัลมากกว่า 0', 'error');
    return;
  }
  const paymentMethod = document.getElementById('ga-payment-method')?.value || 'cash';
  const expId = 'exp-' + Date.now();
  const exp = {
    id: expId,
    date: today,
    category: 'รางวัล/กิจกรรม/แจกฟรี',
    title: `รางวัล: ${cz.name}${recipient ? ' (' + recipient + ')' : ''}`,
    amount,
    paymentMethod,
    note: note || 'บันทึกอัตโนมัติจากเมนูกิจกรรม',
    synced: false
  };
  appState.expenses = appState.expenses || [];
  appState.expenses.unshift(exp);
  if (appState.settings?.webhookUrl && typeof syncExpenseToSheet === 'function') {
    syncExpenseToSheet(expId);
  }
  appState.activityLogs.unshift({
    id: 'act-' + (Date.now() + 1),
    date: today,
    createdAt: nowIso,
    type: 'cash',
    prizeId: cz.id,
    itemName: cz.name,
    qty: 1,
    unit: '',
    unitCost: 0,
    totalCost: 0,
    cashAmount: amount,
    paymentMethod,
    recipient,
    note,
    expenseId: expId
  });
  saveState();
  closeModal('modal-give-award');
  renderHeaderAndKPIs();
  renderExpenses();
  renderActivities();
  showToast(`จ่ายเงินรางวัล ${formatCurrency(amount)} และลงรายจ่ายเรียบร้อย`);
}

function deleteActivityLog(logId) {
  ensureActivityState();
  const idx = appState.activityLogs.findIndex((l) => l.id === logId);
  if (idx === -1) return;
  const l = appState.activityLogs[idx];
  const isCash = l.type === 'cash';
  openConfirmDialog(
    'ยืนยันลบประวัติการแจกรางวัล',
    isCash
      ? `ต้องการลบ "${l.itemName}" (${formatCurrency(l.cashAmount)}) หรือไม่? (จะลบรายการรายจ่ายในแอปที่ผูกกันด้วย หากยังไม่ซิงก์)`
      : `ต้องการลบ "${l.itemName} x${l.qty}" และคืนจำนวนกลับสต๊อกหรือไม่?`,
    () => {
      const i = appState.activityLogs.findIndex((x) => x.id === logId);
      if (i === -1) return;
      const item = appState.activityLogs[i];
      if (item.type === 'product' && item.productId) {
        const p = (appState.products || []).find((x) => x.id === item.productId);
        if (p) p.giftQty = Math.max(0, (Number(p.giftQty) || 0) - (Number(item.qty) || 0));
      } else if (item.type === 'cash' && item.expenseId) {
        appState.expenses = (appState.expenses || []).filter((e) => !(e.id === item.expenseId && !e.synced));
      }
      appState.activityLogs.splice(i, 1);
      saveState();
      renderHeaderAndKPIs();
      renderExpenses();
      if (typeof renderStockTable === 'function') renderStockTable();
      renderActivities();
      showToast(`ลบรายการ "${item.itemName}" เรียบร้อย`);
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
  let changed = false;
  bill.orders.forEach((o) => {
    const qty = Number(o.qty) || 0;
    if (qty <= 0) return;
    const p = (appState.products || []).find((x) => (o.productId && x.id === o.productId) || String(x.name || '').trim() === String(o.name || '').trim());
    if (p) {
      p.soldQty = Math.max(0, (Number(p.soldQty) || 0) - qty);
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
  const b = (appState.paidBills || []).find((x) => String(x.id) === String(billId))
    || (sheetHistoryBills || []).find((x) => String(x.id) === String(billId));
  if (!b) {
    showToast('ไม่พบข้อมูลบิลที่ต้องการยกเลิก', 'error');
    return;
  }
  cancelTargetBillId = String(b.id);
  const bDate = b.fromSheet ? (b.dateStr || toLocalDateStr(b.paidAt)) : toLocalDateStr(b.paidAt);
  const sumEl = document.getElementById('cb-bill-summary');
  if (sumEl) {
    sumEl.textContent = `บิล #${b.billNo || '-'} • ${b.customerName || 'ลูกค้า'} • ${formatCurrency(b.grandTotal)} • ${bDate}`;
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
  const sheetIdx = (sheetHistoryBills || []).findIndex((x) => String(x.id) === billId);
  const b = (localIdx >= 0 ? appState.paidBills[localIdx] : null) || (sheetIdx >= 0 ? sheetHistoryBills[sheetIdx] : null);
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
    const bDate = b.fromSheet ? (b.dateStr || toLocalDateStr(b.paidAt)) : toLocalDateStr(b.paidAt);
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
      const removed = appState.paidBills.splice(localIdx, 1)[0];
      revertBillSalesFromStock(removed);
      if (bDate === getTodayDateStr() && Array.isArray(removed.ticketNumbers) && removed.ticketNumbers.length) {
        releaseTodayTickets(removed.ticketNumbers, bDate);
      }
    }
    if (sheetIdx >= 0) {
      sheetHistoryBills.splice(sheetIdx, 1);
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