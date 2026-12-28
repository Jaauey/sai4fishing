const LOCKED_EXPENSE_CATEGORIES = ['ลงปลาเพิ่ม', 'ซื้อเครื่องดื่มมาขาย', 'ซื้อเหยื่อตกปลามาขาย', 'ซื้ออุปกรณ์ตกปลามาขาย'];
function isLockedExpenseCategory(name) {
  return LOCKED_EXPENSE_CATEGORIES.includes(String(name || '').trim());
}
function ensureLockedExpenseCategories(stateObj) {
  const target = stateObj || (typeof appState !== 'undefined' ? appState : null);
  if (!target) return;
  if (!Array.isArray(target.expenseCategories)) target.expenseCategories = [];
  LOCKED_EXPENSE_CATEGORIES.slice().reverse().forEach((c) => {
    if (!target.expenseCategories.includes(c)) target.expenseCategories.unshift(c);
  });
}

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
  expenseCategories: ['ซื้อเหยื่อ/อาหารปลามาขาย', 'ซื้อเครื่องดื่ม/ของชำมาขาย', 'ซื้ออุปกรณ์ตกปลามาขาย', 'ต่อเติม/ติดตั้งถาวร', 'ซื้ออุปกรณ์ใช้ระยะยาว', 'ค่าน้ำ/ค่าไฟ/ซ่อมเล็ก', 'ค่าน้ำมันรถ', 'ค่าแรง/จ้างรายวัน', 'ถุง/น้ำแข็ง/ของใช้สิ้นเปลือง', 'อื่นๆ'],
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
  if (tab === 'report' && typeof renderCostProfitReport === 'function') renderCostProfitReport();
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

const REQUIRED_API_VERSION = '2026-12-28.3';
let hasWarnedApiVersionMismatch = false;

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
    const serverApiVersion = String(json.apiVersion || '').trim();
    if (!serverApiVersion || serverApiVersion < REQUIRED_API_VERSION) {
      updateKpiSyncLabel(`⚠ Apps Script เวอร์ชันเก่า (${serverApiVersion || 'ไม่ระบุ'}) — กรุณาอัปเดต Code.gs ก่อนปิดบ่อ`, 'error');
      if (!hasWarnedApiVersionMismatch || manual) {
        hasWarnedApiVersionMismatch = true;
        showToast('พบ Apps Script เวอร์ชันเก่า กรุณาอัปเดต Code.gs (Manage deployments → New version) ก่อนบันทึกปิดบ่อ', 'error');
      }
    } else {
      hasWarnedApiVersionMismatch = false;
      updateKpiSyncLabel(`KPI ซิงก์จากชีทแล้ว (${formatTimeTH(json.fetchedAt || new Date().toISOString())})`, 'ok');
      if (manual) showToast('ซิงก์ยอด KPI จาก Google Sheet เรียบร้อย');
    }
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

function resolveExpenseGroup_(exp) {
  const raw = String((exp && exp.expenseGroup) || '').trim();
  if (raw === 'ลงทุน/ต่อเติมร้าน' || raw === 'ซื้อของมาขายเพิ่ม' || raw === 'รายจ่ายประจำวัน') return raw;
  if (typeof suggestExpenseGroupByCategory === 'function') return suggestExpenseGroupByCategory(exp && exp.category);
  return 'รายจ่ายประจำวัน';
}

function getSyncedTodayTotals() {
  const paidBills = appState.paidBills || [];
  const expenses = appState.expenses || [];
  const today = getTodayDateStr();
  const splitExpenseGroups = (list) => {
    let daily = 0, capex = 0, restock = 0;
    list.forEach((e) => {
      const amt = Number(e && e.amount) || 0;
      const grp = resolveExpenseGroup_(e);
      if (grp === 'ลงทุน/ต่อเติมร้าน') capex += amt;
      else if (grp === 'ซื้อของมาขายเพิ่ม') restock += amt;
      else daily += amt;
    });
    return { daily: round2(daily), capex: round2(capex), restock: round2(restock) };
  };
  if (sheetTodayKpi && sheetTodayKpi.date === today) {
    const sheetBillIds = new Set((sheetTodayKpi.billIds || []).map((id) => String(id || '').trim()).filter(Boolean));
    const sheetExpIds = new Set((sheetTodayKpi.expenseIds || []).map((id) => String(id || '').trim()).filter(Boolean));
    const unsyncedBills = paidBills.filter((b) => !b.voided && toLocalDateStr(b.paidAt) === today && (!b.id || !sheetBillIds.has(String(b.id).trim())));
    const localUnsyncedSales = unsyncedBills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
    const localUnsyncedCost = unsyncedBills.reduce((s, b) => s + calcBillTotalCost(b), 0);
    const sheetExpSum = Number(sheetTodayKpi.totalExpenses) || 0;
    const localTodayExps = expenses.filter((e) => e.date === today);
    const localTodayExpSum = localTodayExps.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    // Only add genuinely unsynced local expenses (!e.synced); synced items absent from Sheet were removed on Sheet
    const unsyncedLocalExps = localTodayExps.filter((e) => !e.synced && (!e.id || !sheetExpIds.has(String(e.id).trim())));
    const localUnsyncedExpenses = unsyncedLocalExps.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const unsyncedSplit = splitExpenseGroups(unsyncedLocalExps);
    const isFallbackLocalExp = (sheetExpSum === 0 && sheetExpIds.size > 0 && localTodayExpSum > 0);
    const effectiveTodayExpenses = isFallbackLocalExp
      ? round2(localTodayExpSum)
      : round2(sheetExpSum + localUnsyncedExpenses);
    let todayDailyExpenses, todayCapexExpenses, todayRestockExpenses;
    if (isFallbackLocalExp) {
      const localSplit = splitExpenseGroups(localTodayExps);
      todayDailyExpenses = localSplit.daily;
      todayCapexExpenses = localSplit.capex;
      todayRestockExpenses = localSplit.restock;
    } else if (sheetTodayKpi.dailyExpenses !== undefined) {
      todayDailyExpenses = round2((Number(sheetTodayKpi.dailyExpenses) || 0) + unsyncedSplit.daily);
      todayCapexExpenses = round2((Number(sheetTodayKpi.capexExpenses) || 0) + unsyncedSplit.capex);
      todayRestockExpenses = round2((Number(sheetTodayKpi.restockExpenses) || 0) + unsyncedSplit.restock);
    } else {
      todayDailyExpenses = effectiveTodayExpenses;
      todayCapexExpenses = 0;
      todayRestockExpenses = 0;
    }
    return {
      todaySales: round2((Number(sheetTodayKpi.totalSales) || 0) + localUnsyncedSales),
      todayCost: round2((Number(sheetTodayKpi.totalCost) || 0) + localUnsyncedCost),
      todayExpenses: effectiveTodayExpenses,
      todayDailyExpenses,
      todayCapexExpenses,
      todayRestockExpenses
    };
  }
  const todayBills = paidBills.filter((b) => !b.voided && toLocalDateStr(b.paidAt) === today);
  const todayExps = expenses.filter((e) => e.date === today);
  const localSplit = splitExpenseGroups(todayExps);
  return {
    todaySales: round2(todayBills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0)),
    todayCost: round2(todayBills.reduce((s, b) => s + calcBillTotalCost(b), 0)),
    todayExpenses: round2(todayExps.reduce((s, e) => s + (Number(e.amount) || 0), 0)),
    todayDailyExpenses: localSplit.daily,
    todayCapexExpenses: localSplit.capex,
    todayRestockExpenses: localSplit.restock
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
    if (b.voided || b.fromSheet) return;
    if (toLocalDateStr(b.paidAt) !== today) return;
    todayTotalRods += countRegisteredRods(b);
  });

  const { todaySales, todayCost, todayDailyExpenses, todayCapexExpenses, todayRestockExpenses } = getSyncedTodayTotals();
  const pendingExpenses = expenses.filter((e) => !e.synced).length;

  const closedPondCount = (typeof sheetHistoryActive !== 'undefined' && sheetHistoryActive && Array.isArray(sheetHistoryBills))
    ? sheetHistoryBills.filter((b) => !b.voided).length
    : 0;
  document.getElementById('badge-active-bills').textContent = String(activeBills.length);
  document.getElementById('badge-paid-bills').textContent = String(closedPondCount);
  document.getElementById('badge-pending-expenses').textContent = String(pendingExpenses);
  document.getElementById('badge-unassigned-bills').textContent = String(unassignedCount);

  document.getElementById('kpi-active-bills').textContent = String(activeBills.length);
  document.getElementById('kpi-active-rods').textContent = `${todayTotalRods} คัน`;
  document.getElementById('kpi-open-total').textContent = formatCurrency(openTotal);
  document.getElementById('kpi-today-sales').textContent = formatCurrency(todaySales);
  const todayRealProfit = round2(todaySales - todayCost - todayDailyExpenses);
  const kpiNetEl = document.getElementById('kpi-today-net');
  if (kpiNetEl) {
    kpiNetEl.textContent = formatCurrency(todayRealProfit);
    kpiNetEl.classList.remove('text-slate-900', 'text-emerald-700', 'text-rose-600');
    kpiNetEl.classList.add(todayRealProfit > 0 ? 'text-emerald-700' : (todayRealProfit < 0 ? 'text-rose-600' : 'text-slate-900'));
  }
  const kpiNonOpEl = document.getElementById('kpi-today-nonop-note');
  if (kpiNonOpEl) {
    const parts = [];
    if (todayCapexExpenses > 0) parts.push(`ลงทุน ${formatCurrency(todayCapexExpenses)}`);
    if (todayRestockExpenses > 0) parts.push(`ซื้อของเพิ่ม ${formatCurrency(todayRestockExpenses)}`);
    kpiNonOpEl.textContent = parts.length ? `ไม่หัก: ${parts.join(' • ')}` : 'ไม่มีลงทุน/ซื้อของเพิ่ม';
  }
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

function getBillListCategory(b, isPaidSource) {
  if (b.voided) return 'cancelled';
  if (isPaidSource) return b.isWalkin ? 'walkin' : 'closed';
  if (b.isUnassigned || b.type === 'unassigned') return 'unassigned';
  return 'open';
}

function getTodayCombinedBills() {
  const today = getTodayDateStr();
  const activeEntries = (appState.activeBills || []).map((b) => ({ bill: b, isPaidSource: false, category: getBillListCategory(b, false) }));
  const paidEntries = (appState.paidBills || [])
    .filter((b) => !b.fromSheet && toLocalDateStr(b.paidAt) === today)
    .map((b) => ({ bill: b, isPaidSource: true, category: getBillListCategory(b, true) }));
  const getSortTs = (b) => {
    const t = new Date(b.voidedAt || b.paidAt || b.openedAt || 0).getTime();
    return Number.isFinite(t) ? t : 0;
  };
  return activeEntries.concat(paidEntries).sort((a, b) => getSortTs(b.bill) - getSortTs(a.bill));
}

function renderBillsList() {
  const container = document.getElementById('bills-list-container');
  if (!container) return;
  const q = (document.getElementById('bill-search-input')?.value || '').trim().toLowerCase();
  const entries = getTodayCombinedBills().filter(({ bill: b, category }) => {
    if (billFilter !== 'all' && category !== billFilter) return false;
    if (q && !`${b.billNo || ''} ${b.customerName || ''} ${b.spot || ''} ${formatTicketList(b.ticketNumbers)}`.toLowerCase().includes(q)) return false;
    return true;
  });

  if (entries.length === 0) {
    container.innerHTML = `<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">ยังไม่มีบิลตามตัวกรองนี้</div>`;
    renderBillDetail();
    return;
  }
  if (!entries.some(({ bill }) => bill.id === selectedBillId)) selectedBillId = entries[0].bill.id;

  const badgeMap = {
    open: '<span class="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">เปิดอยู่</span>',
    closed: '<span class="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[10px] font-bold">ปิดแล้ว</span>',
    walkin: '<span class="px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 text-[10px] font-bold">ไม่ระบุบิล</span>',
    unassigned: '<span class="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[10px] font-bold">รอระบุบิล</span>',
    cancelled: '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold">ยกเลิกแล้ว</span>'
  };

  container.innerHTML = entries.map(({ bill: b, isPaidSource, category }) => {
    const isVoided = category === 'cancelled';
    const t = isPaidSource ? null : calcBillTotals(b);
    const totalVal = isPaidSource ? (Number(b.grandTotal) || 0) : t.grandTotal;
    const rodCount = isPaidSource ? (b.rods || []).reduce((s, r) => s + (Number(r.qty) || 0), 0) : t.totalRods;
    const orderCount = (b.orders || []).reduce((s, o) => s + (Number(o.qty) || 0), 0);
    const active = b.id === selectedBillId;
    const cardCls = isVoided
      ? (active ? 'bg-rose-50 border-rose-500 ring-1 ring-rose-500/20' : 'bg-rose-50/40 border-rose-200 opacity-80 hover:border-rose-300')
      : (active ? 'bg-brand-50/70 border-brand-500 ring-1 ring-brand-500/20' : 'bg-white border-slate-200 hover:border-brand-300');
    const timeNote = isVoided
      ? `<p class="text-[11px] font-semibold text-rose-700 mt-1 tabular-nums">ยกเลิกเมื่อ ${formatTimeTH(b.voidedAt || b.paidAt)} น.</p>`
      : isPaidSource
        ? `<p class="text-[11px] font-semibold text-sky-700 mt-1 tabular-nums">ปิดบิล ${formatTimeTH(b.paidAt)} น. • ${escapeHtml(paymentMethodLabel(b.paymentMethod))}</p>`
        : (b.openedAt ? `<p class="text-[11px] font-semibold text-amber-700 mt-1 tabular-nums">⏱ เปิดมา ${formatDuration(b.openedAt)} (ตั้งแต่ ${formatTimeTH(b.openedAt)} น.)</p>` : '');
    return `
      <button type="button" onclick="selectBill('${escapeHtml(b.id)}')" class="w-full text-left rounded-2xl border p-3.5 transition cursor-pointer ${cardCls}">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-xs font-extrabold ${isVoided ? 'text-rose-700' : 'text-brand-700'}">#${escapeHtml(b.billNo || '001')}</span>
            ${badgeMap[category] || ''}
            ${normalizeTicketArray(b.ticketNumbers).length > 0 ? `<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold tabular-nums">🎟️ ${escapeHtml(formatTicketList(b.ticketNumbers))}</span>` : ''}
          </div>
          <span class="text-sm font-extrabold tabular-nums ${isVoided ? 'text-rose-700 line-through' : 'text-slate-900'}">${formatCurrency(totalVal)}</span>
        </div>
        <p class="text-sm font-bold mt-1 truncate ${isVoided ? 'text-slate-500 line-through' : 'text-slate-900'}">${escapeHtml(b.customerName || 'ลูกค้า')}</p>
        <p class="text-[11px] text-slate-500 mt-0.5 truncate">${b.spot ? `${escapeHtml(b.spot)} • ` : ''}คันเบ็ด ${rodCount} คัน • สินค้า ${orderCount} ชิ้น</p>
        ${timeNote}
      </button>
    `;
  }).join('');
  renderBillDetail();
}

function renderPaidBillDetailInline(container, b) {
  const isVoided = !!b.voided;
  const rods = Array.isArray(b.rods) ? b.rods : [];
  const orders = Array.isArray(b.orders) ? b.orders : [];
  const tickets = normalizeTicketArray(b.ticketNumbers);
  const rodTotal = round2(b.rodTotal !== undefined ? Number(b.rodTotal) : rods.reduce((s, r) => s + (Number(r.price) || 0) * (Number(r.qty) || 0), 0));
  const orderTotal = round2(b.orderTotal !== undefined ? Number(b.orderTotal) : orders.reduce((s, o) => s + (Number(o.price) || 0) * (Number(o.qty) || 0), 0));
  const fishTotal = round2(Number(b.fishTotal) || 0);
  const discount = round2(Number(b.discount) || 0);
  const grandTotal = round2(Number(b.grandTotal) || 0);
  const statusBadge = isVoided
    ? '<span class="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-extrabold">ยกเลิกแล้ว</span>'
    : (b.isWalkin
      ? '<span class="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-xs font-extrabold">ไม่ระบุบิล (ปิดแล้ว)</span>'
      : '<span class="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-extrabold">บิลที่ปิดแล้ว</span>');
  const bd = calcBillPaymentBreakdown(b);
  container.innerHTML = `
    <div class="bg-white rounded-2xl border ${isVoided ? 'border-rose-200' : 'border-slate-200'} p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-sm font-extrabold ${isVoided ? 'text-rose-700' : 'text-brand-700'}">#${escapeHtml(b.billNo || '-')}</span>
            ${statusBadge}
            ${tickets.length > 0 ? `<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-xs font-extrabold tabular-nums">🎟️ ${escapeHtml(formatTicketList(tickets))}</span>` : ''}
          </div>
          <h3 class="text-lg font-extrabold mt-1 ${isVoided ? 'text-slate-500 line-through' : 'text-slate-900'}">${escapeHtml(b.customerName || 'ลูกค้า')}</h3>
          <p class="text-xs text-slate-500 mt-0.5">${b.spot ? `${escapeHtml(b.spot)} • ` : ''}ปิดบิล ${toLocalDateStr(b.paidAt)} ${formatTimeTH(b.paidAt)} น. • ชำระ: ${escapeHtml(bd.summaryLabel)}</p>
        </div>
        <div class="text-right">
          <p class="text-[11px] text-slate-500">ยอดสุทธิ</p>
          <p class="text-2xl font-extrabold tabular-nums ${isVoided ? 'text-rose-700 line-through' : 'text-slate-900'}">${formatCurrency(grandTotal)}</p>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
          <p class="font-extrabold text-slate-700 mb-1">คันเบ็ด</p>
          ${rods.length === 0 ? '<p class="text-slate-400">ไม่มี</p>' : rods.map((r) => `<div class="flex justify-between gap-2"><span>${escapeHtml(r.name)} x${Number(r.qty) || 0}</span><span class="font-bold tabular-nums">${formatCurrency((Number(r.price) || 0) * (Number(r.qty) || 0))}</span></div>`).join('')}
          <div class="flex justify-between pt-1 border-t border-slate-200 font-extrabold"><span>รวมค่าคัน</span><span class="tabular-nums">${formatCurrency(rodTotal)}</span></div>
        </div>
        <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
          <p class="font-extrabold text-slate-700 mb-1">สินค้า / อาหาร</p>
          ${orders.length === 0 ? '<p class="text-slate-400">ไม่มี</p>' : orders.map((o) => `<div class="flex justify-between gap-2"><span>${escapeHtml(o.name)} x${Number(o.qty) || 0}</span><span class="font-bold tabular-nums">${formatCurrency((Number(o.price) || 0) * (Number(o.qty) || 0))}</span></div>`).join('')}
          <div class="flex justify-between pt-1 border-t border-slate-200 font-extrabold"><span>รวมค่าสินค้า</span><span class="tabular-nums">${formatCurrency(orderTotal)}</span></div>
        </div>
      </div>

      ${(Number(b.fishWeightKg) > 0 || fishTotal > 0 || discount > 0) ? `
      <div class="rounded-xl bg-cyan-50/60 border border-cyan-200 p-3 text-xs space-y-1">
        ${Number(b.fishWeightKg) > 0 || fishTotal > 0 ? `<div class="flex justify-between"><span>ปลาชั่งออก (${formatKg(b.fishWeightKg)} กก.)</span><span class="font-bold tabular-nums">${formatCurrency(fishTotal)}</span></div>` : ''}
        ${discount > 0 ? `<div class="flex justify-between text-rose-700"><span>ส่วนลด</span><span class="font-bold tabular-nums">-${formatCurrency(discount)}</span></div>` : ''}
      </div>` : ''}

      <div class="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
        <button type="button" onclick="openPaidBillDetailModal('${escapeHtml(b.id)}')" class="flex-1 min-w-[120px] min-h-[44px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer">🖨️ ดูใบเสร็จเต็ม / พิมพ์</button>
        ${isVoided ? '' : `<button type="button" onclick="openTicketPicker('edit_paid_bill', '${escapeHtml(b.id)}')" class="flex-1 min-w-[100px] min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer">🎟️ แก้ไขตั๋ว</button>`}
        ${isVoided ? '' : `<button type="button" onclick="openCancelPaidBillModal('${escapeHtml(b.id)}')" class="flex-1 min-w-[100px] min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer">🗑️ ยกเลิกบิล</button>`}
      </div>
    </div>
  `;
}

function renderBillDetail() {
  const container = document.getElementById('bill-detail-container');
  if (!container) return;
  const bill = (appState.activeBills || []).find((b) => b.id === selectedBillId);
  if (!bill) {
    const paidBill = (appState.paidBills || []).find((b) => String(b.id) === String(selectedBillId));
    if (paidBill) {
      renderPaidBillDetailInline(container, paidBill);
      return;
    }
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
            ${normalizeTicketArray(bill.ticketNumbers).length > 0 ? `<span class="px-2.5 py-0.5 rounded-lg bg-amber-100 text-amber-800 border border-amber-300 text-xs font-extrabold tabular-nums">🎟️ ${escapeHtml(formatTicketList(bill.ticketNumbers))}</span>` : ''}
            ${isUnassigned ? '<span class="px-2.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 text-xs font-bold">รอระบุบิล</span>' : ''}
            ${bill.spot ? `<span class="text-xs font-semibold text-slate-500">${escapeHtml(bill.spot)}</span>` : ''}
          </div>
          <h2 class="text-lg sm:text-xl font-extrabold text-slate-900 mt-1">${escapeHtml(bill.customerName || 'ลูกค้า')}</h2>
          ${bill.openedAt ? `<p class="text-xs font-semibold text-amber-700 mt-0.5 tabular-nums">⏱ เปิดเมื่อ ${formatTimeTH(bill.openedAt)} น. • ระยะเวลา ${formatDuration(bill.openedAt)}</p>` : ''}
        </div>
        <div class="flex flex-wrap gap-2 w-full sm:w-auto">
          <button type="button" onclick="openOrderPickerForBill('${bill.id}')" class="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold cursor-pointer transition">+ สั่งของเพิ่ม</button>
          <button type="button" onclick="openTicketPicker('edit_active_bill', '${bill.id}')" class="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-sm font-bold cursor-pointer transition">🎟️ แก้ไขตั๋ว</button>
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
  const hasPaidRecords = (Array.isArray(bill.paymentLogs) && bill.paymentLogs.some((l) => l && !l.isUnpaid && (Number(l.amount) || 0) > 0))
    || !!bill.reopenedAt;
  if (hasPaidRecords && typeof openCancelPaidBillModal === 'function') {
    openCancelPaidBillModal(bill.id);
    return;
  }
  openConfirmDialog(
    'ยืนยันลบบิล',
    `ต้องการลบบิล #${bill.billNo} (${bill.customerName}) ออกจากรายการบิลที่เปิดอยู่หรือไม่?`,
    () => {
      const i = (appState.activeBills || []).findIndex((b) => String(b.id) === String(billId));
      if (i === -1) return;
      const target = appState.activeBills.splice(i, 1)[0];
      const bDate = toLocalDateStr(target.paidAt || target.openedAt || new Date().toISOString());
      if (Array.isArray(target.orders) && target.orders.some((o) => (Number(o.stockAppliedQty) || 0) > 0) && typeof revertBillSalesFromStock === 'function') {
        revertBillSalesFromStock(target);
      }
      if (bDate === getTodayDateStr() && Array.isArray(target.ticketNumbers) && target.ticketNumbers.length && typeof releaseTodayTickets === 'function') {
        releaseTodayTickets(target.ticketNumbers, bDate);
      }
      selectedBillId = appState.activeBills[0]?.id || null;
      saveState();
      renderHeaderAndKPIs();
      renderBillsList();
      showToast(`ลบบิล #${target.billNo} เรียบร้อย`);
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