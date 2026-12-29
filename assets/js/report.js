// รายงานต้นทุนและกำไรของรายการสินค้า แยก 4 กลุ่ม KPI + งบประมาณลงปลาเพิ่มรอบถัดไป
// บ่อตกปลาสาย 4 ฟิชชิ่ง POS

let reportState = {
  preset: '7d', // 'today' | '7d' | 'all' | 'custom'
  startDate: '',
  endDate: '',
  categoryFilter: 'all', // 'all' | 'เครื่องดื่ม' | 'เหยื่อตกปลา' | 'อุปกรณ์ตกปลา' | 'อื่นๆ'
  search: '',
  loading: false,
  error: '',
  lastFetchedAt: '',
  sheetData: null // { availableDates, bills, stockRows, summaryTotals, apiVersion }
};

function reportRound2_(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function reportNormalizeDate_(val) {
  if (!val) return '';
  const s = String(val).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function reportShiftDate_(dateStr, deltaDays) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + deltaDays);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

function reportClassifyCategory_(rawCategory) {
  const c = String(rawCategory || '').trim();
  if (c === 'เครื่องดื่ม') return 'drinks';
  if (c === 'เหยื่อตกปลา' || c === 'เหยื่อ') return 'bait';
  if (c === 'อุปกรณ์ตกปลา' || c === 'อุปกรณ์') return 'gear';
  return 'other';
}

function reportCategoryLabel_(key) {
  if (key === 'drinks') return 'เครื่องดื่ม';
  if (key === 'bait') return 'เหยื่อตกปลา';
  if (key === 'gear') return 'อุปกรณ์ตกปลา';
  return 'อื่นๆ';
}

function reportParseRodTotalFromText_(rodsText, rodTypes) {
  const text = String(rodsText || '').trim();
  if (!text) return 0;
  // ข้ามข้อความที่ระบุว่าเป็นสิทธิ์ปลาฟรี/ไม่คิดเงิน
  if (text.includes('สิทธิ์ปลาฟรี') && !/\d+\s*(?:บาท|บ\.)/.test(text)) return 0;

  let total = 0;
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    // รูปแบบยอดรวมในวงเล็บ เช่น "คันสปิน x2 (200 บาท)" หรือ "(200 บ.)"
    const parenAmt = part.match(/\(\s*([\d,]+(?:\.\d+)?)\s*(?:บาท|บ\.?)\s*\)/);
    if (parenAmt) {
      total += Number(parenAmt[1].replace(/,/g, '')) || 0;
      continue;
    }
    // รูปแบบ "ชื่อคัน xN"
    const xMatch = part.match(/^(.*?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:คัน)?$/i);
    if (xMatch) {
      const name = xMatch[1].trim();
      const qty = Number(xMatch[2]) || 0;
      const matched = (rodTypes || []).find((rt) => String(rt.name || '').trim() === name);
      if (matched) {
        total += (Number(matched.price) || 0) * qty;
      }
      continue;
    }
    // รูปแบบตรงชื่อคัน (จำนวน 1)
    const exact = (rodTypes || []).find((rt) => String(rt.name || '').trim() === part);
    if (exact) {
      total += Number(exact.price) || 0;
    }
  }
  return reportRound2_(total);
}

/**
 * คำนวณรายงานต้นทุน & กำไรแยก 4 กลุ่ม KPI (Pure function สำหรับทดสอบยูนิตเทสต์ได้)
 *
 * 1. คันเบ็ดและปลาชั่งออก:
 *    revenue = ค่าคันเบ็ด + ค่าปลา
 *    cost    = น้ำหนักปลาชั่งออก (กก.) × fishCostPerKg
 *    profit  = revenue − cost
 *    งบลงปลาเพิ่มรอบถัดไป (แยกเฉพาะกลุ่มนี้) = cost (ทุนคืนปลาชั่งออก) + profit (กำไรคันเบ็ดและปลา)
 * 2. เครื่องดื่ม
 * 3. เหยื่อตกปลา
 * 4. อุปกรณ์ตกปลา
 * หมายเหตุด้านล่าง: ต้นทุนของแจกลูกค้า และ ต้นทุนคนในร้านเบิก (แยกออก ไม่หักจากกำไร 4 กลุ่ม)
 */
function computeCostProfitReport(params) {
  const {
    bills = [],
    stockRows = [],
    rodFishRows = [],
    restockExpenses = [],
    liveBills = [],
    products = [],
    rodTypes = [],
    fishCostPerKg = 0,
    promoCost = 0,
    internalCost = 0,
    startDate = '',
    endDate = ''
  } = params || {};

  const inRange = (d) => {
    const dk = reportNormalizeDate_(d);
    if (!dk) return !startDate && !endDate;
    if (startDate && dk < startDate) return false;
    if (endDate && dk > endDate) return false;
    return true;
  };

  const productByName = {};
  (products || []).forEach((p) => {
    if (p && p.name) productByName[String(p.name).trim()] = p;
  });

  // รวบรวมวันที่ที่มีข้อมูลจริงใน ชีทสต๊อกสินค้า เพื่อป้องกันการนับซ้ำกับบิลสดวันนี้
  const stockDates = new Set();
  const filteredStockRows = (stockRows || []).filter((r) => inRange(r.date));
  filteredStockRows.forEach((r) => {
    const dk = reportNormalizeDate_(r.date);
    if (dk) stockDates.add(dk);
  });

  // --- กลุ่ม 1: คันเบ็ดและปลาชั่งออก ---
  const billDatesInSheet = new Set();
  const filteredSheetBills = (bills || []).filter((b) => inRange(b.date));
  filteredSheetBills.forEach((b) => {
    const dk = reportNormalizeDate_(b.date);
    if (dk) billDatesInSheet.add(dk);
  });

  let rodTotal = 0;
  let paidRodCount = 0;
  let freeQuotaRodCount = 0;
  let fishTotal = 0;
  let fishWeightKg = 0;
  let fishCost = 0;
  let billCount = 0;

  // ใช้ชีท รายละเอียดคันเบ็ดและปลา เป็นแหล่งข้อมูลหลัก (ตัวเลขจริง ณ วันขาย ไม่ต้องแกะข้อความ)
  const filteredRodFishRows = (rodFishRows || []).filter((r) => inRange(r.date));
  const rodFishDatesInSheet = new Set();
  filteredRodFishRows.forEach((r) => {
    const dk = reportNormalizeDate_(r.date);
    if (dk) rodFishDatesInSheet.add(dk);
    const itype = String(r.itemType || '').trim();
    const qty = Number(r.qty) || 0;
    const sales = r.salesValue != null && r.salesValue !== '' ? Number(r.salesValue) : qty * (Number(r.unitPrice) || 0);
    const cost = r.costValue != null && r.costValue !== '' ? Number(r.costValue) : qty * (Number(r.unitCost) || 0);
    if (itype === 'คันเบ็ด') {
      paidRodCount += qty;
      rodTotal += sales;
    } else if (itype === 'สิทธิ์ปลาฟรี') {
      freeQuotaRodCount += qty;
    } else if (itype === 'ปลาชั่งออก') {
      fishWeightKg += qty;
      fishTotal += sales;
      fishCost += cost;
    }
  });

  const consumeLiveBillRodsAndFish = (b) => {
    if (!b || b.voided || b.isVoided || b.status === 'cancelled' || b.status === 'voided') return;
    const dk = reportNormalizeDate_(b.date || (b.paidAt || b.createdAt || '').slice(0, 10));
    if (dk && !inRange(dk)) return;
    let rTot = 0;
    if (Array.isArray(b.rods) && b.rods.length > 0) {
      b.rods.forEach((r) => {
        const rq = Math.max(0, Number(r.qty) || 0);
        const rp = Math.max(0, Number(r.price) || 0);
        if (rp > 0) paidRodCount += rq;
        rTot += rq * rp;
      });
    } else if (b.rodTotal != null) {
      rTot = Number(b.rodTotal) || 0;
    } else {
      rTot = reportParseRodTotalFromText_(b.rodsText, rodTypes);
    }
    freeQuotaRodCount += Math.max(0, Number(b.fishOnlyRodCount) || 0);
    const fKg = Math.max(0, Number(b.fishWeightKg) || 0);
    const fTot = Math.max(0, Number(b.fishTotal) || 0);
    const fCostRate = (b.fishCostPerKg !== '' && b.fishCostPerKg != null && Number.isFinite(Number(b.fishCostPerKg)))
      ? Math.max(0, Number(b.fishCostPerKg))
      : Math.max(0, Number(fishCostPerKg) || 0);

    rodTotal += rTot;
    fishTotal += fTot;
    fishWeightKg += fKg;
    fishCost += fKg * fCostRate;
    billCount += 1;
  };

  filteredSheetBills.forEach((b) => {
    if (String(b.type || '').includes('ยกเลิก')) return;
    billCount += 1;
    const dk = reportNormalizeDate_(b.date);
    // ถ้าวันนั้นมีอยู่ในชีท รายละเอียดคันเบ็ดและปลา แล้ว ไม่ต้องแกะข้อความซ้ำ
    if (dk && rodFishDatesInSheet.has(dk)) return;
    const rTot = b.rodTotal != null && Number.isFinite(Number(b.rodTotal))
      ? Number(b.rodTotal)
      : reportParseRodTotalFromText_(b.rodsText, rodTypes);
    const fKg = Math.max(0, Number(b.fishWeightKg) || 0);
    const fTot = Math.max(0, Number(b.fishTotal) || 0);
    const fCostRate = (b.fishCostPerKg !== '' && b.fishCostPerKg != null && Number.isFinite(Number(b.fishCostPerKg)))
      ? Math.max(0, Number(b.fishCostPerKg))
      : Math.max(0, Number(fishCostPerKg) || 0);

    rodTotal += rTot;
    fishTotal += fTot;
    fishWeightKg += fKg;
    fishCost += fKg * fCostRate;
  });

  // เติมบิลสดวันนี้ถ้าวันนั้นยังไม่ได้ซิงก์ขึ้นชีท
  (liveBills || []).forEach((b) => {
    const dk = reportNormalizeDate_(b.date || (b.paidAt || b.createdAt || '').slice(0, 10));
    if (dk && (billDatesInSheet.has(dk) || rodFishDatesInSheet.has(dk))) return;
    consumeLiveBillRodsAndFish(b);
  });

  rodTotal = reportRound2_(rodTotal);
  fishTotal = reportRound2_(fishTotal);
  fishWeightKg = reportRound2_(fishWeightKg);
  fishCost = reportRound2_(fishCost);
  const rodFishRevenue = reportRound2_(rodTotal + fishTotal);
  const rodFishProfit = reportRound2_(rodFishRevenue - fishCost);

  // --- กลุ่ม 2, 3, 4 (และอื่นๆ) ---
  const initGroup = (key, label) => ({
    key,
    label,
    soldQty: 0,
    revenue: 0,
    cost: 0,
    profit: 0
  });

  const groups = {
    drinks: initGroup('drinks', 'เครื่องดื่ม'),
    bait: initGroup('bait', 'เหยื่อตกปลา'),
    gear: initGroup('gear', 'อุปกรณ์ตกปลา'),
    other: initGroup('other', 'อื่นๆ')
  };

  const itemsMap = {};
  const addItem = (name, categoryRaw, unit, qty, salesVal, costVal) => {
    const cleanName = String(name || '').trim();
    if (!cleanName) return;
    const gKey = reportClassifyCategory_(categoryRaw);
    const gLabel = reportCategoryLabel_(gKey);
    const q = Math.max(0, Number(qty) || 0);
    const rev = reportRound2_(Math.max(0, Number(salesVal) || 0));
    const cst = reportRound2_(Math.max(0, Number(costVal) || 0));
    if (q === 0 && rev === 0 && cst === 0) return;

    const grp = groups[gKey] || groups.other;
    grp.soldQty += q;
    grp.revenue = reportRound2_(grp.revenue + rev);
    grp.cost = reportRound2_(grp.cost + cst);
    grp.profit = reportRound2_(grp.revenue - grp.cost);

    const mapKey = `${gKey}::${cleanName}`;
    if (!itemsMap[mapKey]) {
      itemsMap[mapKey] = {
        name: cleanName,
        categoryKey: gKey,
        category: gLabel,
        unit: String(unit || '').trim() || 'ชิ้น',
        soldQty: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
        unitPrice: 0,
        unitCost: 0
      };
    }
    const it = itemsMap[mapKey];
    it.soldQty += q;
    it.revenue = reportRound2_(it.revenue + rev);
    it.cost = reportRound2_(it.cost + cst);
    it.profit = reportRound2_(it.revenue - it.cost);
    it.unitPrice = it.soldQty > 0 ? reportRound2_(it.revenue / it.soldQty) : 0;
    it.unitCost = it.soldQty > 0 ? reportRound2_(it.cost / it.soldQty) : 0;
  };

  // ดึงจากชีท สต๊อกสินค้า
  filteredStockRows.forEach((r) => {
    const sold = Number(r.soldQty) || 0;
    const unitPrice = Number(r.unitPrice) || 0;
    const unitCost = Number(r.unitCost) || 0;
    const salesVal = (r.salesValue != null && r.salesValue !== '') ? Number(r.salesValue) : (sold * unitPrice);
    const costVal = (r.costValue != null && r.costValue !== '') ? Number(r.costValue) : (sold * unitCost);
    addItem(r.name, r.category, r.unit, sold, salesVal, costVal);
  });

  // เติมรายการสินค้าจากบิลสดวันนี้เฉพาะวันที่ยังไม่มีใน สต๊อกสินค้า
  (liveBills || []).forEach((b) => {
    if (!b || b.voided || b.isVoided || b.status === 'cancelled' || b.status === 'voided') return;
    const dk = reportNormalizeDate_(b.date || (b.paidAt || b.createdAt || '').slice(0, 10));
    if (dk && !inRange(dk)) return;
    if (dk && stockDates.has(dk)) return;
    (b.orders || []).forEach((o) => {
      const pInfo = productByName[String(o.name || '').trim()] || {};
      const q = Math.max(0, Number(o.qty) || 0);
      const uPrice = Number(o.price != null ? o.price : pInfo.price) || 0;
      const uCost = Number(o.cost != null ? o.cost : pInfo.cost) || 0;
      addItem(o.name, o.category || pInfo.category || 'อื่นๆ', o.unit || pInfo.unit || 'ชิ้น', q, q * uPrice, q * uCost);
    });
  });

  const items = Object.values(itemsMap).sort((a, b) => b.revenue - a.revenue || b.soldQty - a.soldQty);

  // รายจ่ายซื้อของมาขายเพิ่ม / ลงปลาเพิ่มจริง (จากชีท บันทึกรายจ่าย)
  const restockSpent = { fish: 0, drinks: 0, bait: 0, gear: 0 };
  (restockExpenses || []).forEach((re) => {
    const dk = reportNormalizeDate_(re.date);
    if (dk && !inRange(dk)) return;
    let rk = re.restockKey || '';
    if (!rk) {
      const cat = String(re.category || '').trim();
      if (cat === 'ลงปลาเพิ่ม' || cat.includes('ลงปลา')) rk = 'fish';
      else if (cat === 'ซื้อเครื่องดื่มมาขาย' || cat.includes('เครื่องดื่ม')) rk = 'drinks';
      else if (cat === 'ซื้อเหยื่อตกปลามาขาย' || cat.includes('เหยื่อ')) rk = 'bait';
      else if (cat === 'ซื้ออุปกรณ์ตกปลามาขาย' || cat.includes('อุปกรณ์ตกปลา')) rk = 'gear';
    }
    const amt = Math.max(0, Number(re.amount) || 0);
    if (rk && restockSpent[rk] !== undefined) {
      restockSpent[rk] = reportRound2_(restockSpent[rk] + amt);
    }
  });

  // งบลงปลาเพิ่มรอบถัดไป (แยกเฉพาะจากยอดคันเบ็ดและปลาชั่งออก ตามข้อตกลงข้อ 4)
  const fishStockingBudget = {
    recoveredFishCost: fishCost,
    rodFishProfit: rodFishProfit,
    totalBudget: reportRound2_(fishCost + rodFishProfit) // เท่ากับ ค่าคันเบ็ด + ค่าปลา
  };

  // งบซื้อของเติมสต๊อกสินค้า (เครื่องดื่ม + เหยื่อ + อุปกรณ์ + อื่นๆ)
  const productRestockCost = reportRound2_(groups.drinks.cost + groups.bait.cost + groups.gear.cost + groups.other.cost);
  const productSalesTotal = reportRound2_(groups.drinks.revenue + groups.bait.revenue + groups.gear.revenue + groups.other.revenue);
  const productProfitTotal = reportRound2_(groups.drinks.profit + groups.bait.profit + groups.gear.profit + groups.other.profit);

  const totalRevenueAll = reportRound2_(rodFishRevenue + productSalesTotal);
  const totalCostAll = reportRound2_(fishCost + productRestockCost);
  const totalProfitAll = reportRound2_(rodFishProfit + productProfitTotal);

  return {
    billCount,
    rodAndFish: {
      rodTotal,
      paidRodCount: reportRound2_(paidRodCount),
      freeQuotaRodCount: reportRound2_(freeQuotaRodCount),
      fishTotal,
      fishWeightKg,
      revenue: rodFishRevenue,
      cost: fishCost,
      profit: rodFishProfit
    },
    drinks: groups.drinks,
    bait: groups.bait,
    gear: groups.gear,
    other: groups.other,
    fishStockingBudget,
    productSummary: {
      restockCost: productRestockCost,
      salesTotal: productSalesTotal,
      profitTotal: productProfitTotal
    },
    grandTotal: {
      revenue: totalRevenueAll,
      cost: totalCostAll,
      profit: totalProfitAll
    },
    restockSpent,
    separateCosts: {
      promoCost: reportRound2_(promoCost),
      internalCost: reportRound2_(internalCost)
    },
    items
  };
}

// ---------- UI / State Controllers ----------

function fmtReportBaht_(n) {
  const num = reportRound2_(n);
  return '฿' + num.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function getReportDateBounds_() {
  const today = typeof getTodayDateStr === 'function' ? getTodayDateStr() : new Date().toISOString().slice(0, 10);
  if (reportState.preset === 'today') {
    return { startDate: today, endDate: today };
  }
  if (reportState.preset === '7d') {
    return { startDate: reportShiftDate_(today, -6), endDate: today };
  }
  if (reportState.preset === 'custom') {
    return { startDate: reportState.startDate || '', endDate: reportState.endDate || '' };
  }
  return { startDate: '', endDate: '' };
}

function setReportPreset(preset) {
  reportState.preset = preset;
  const customWrap = document.getElementById('report-custom-range');
  if (customWrap) customWrap.classList.toggle('hidden', preset !== 'custom');

  document.querySelectorAll('.report-preset-btn').forEach((btn) => {
    const active = btn.dataset.rpreset === preset;
    btn.className = `report-preset-btn min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer transition ${
      active ? 'bg-slate-900 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
    }`;
  });

  if (preset === 'custom') {
    const { startDate, endDate } = getReportDateBounds_();
    const sEl = document.getElementById('report-start-date');
    const eEl = document.getElementById('report-end-date');
    if (sEl && !sEl.value && startDate) sEl.value = startDate;
    if (eEl && !eEl.value && endDate) eEl.value = endDate;
    return;
  }
  loadCostProfitReport(false);
}

function applyReportCustomRange() {
  const sEl = document.getElementById('report-start-date');
  const eEl = document.getElementById('report-end-date');
  reportState.startDate = sEl ? sEl.value : '';
  reportState.endDate = eEl ? eEl.value : '';
  if (reportState.startDate && reportState.endDate && reportState.startDate > reportState.endDate) {
    if (typeof showToast === 'function') showToast('วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด', 'error');
    return;
  }
  loadCostProfitReport(true);
}

function setReportCategoryFilter(cat) {
  reportState.categoryFilter = cat;
  document.querySelectorAll('.report-cat-btn').forEach((btn) => {
    const active = btn.dataset.rcat === cat;
    btn.className = `report-cat-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition ${
      active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
    }`;
  });
  renderCostProfitReportView_();
}

function onReportSearchInput(val) {
  reportState.search = String(val || '').trim().toLowerCase();
  renderCostProfitReportView_();
}

async function loadCostProfitReport(manual = false) {
  const url = (appState?.settings?.webhookUrl || '').trim();
  const { startDate, endDate } = getReportDateBounds_();

  if (!url) {
    reportState.sheetData = null;
    reportState.error = 'ยังไม่ได้ตั้งค่า Apps Script URL — แสดงเฉพาะข้อมูลบิลสดวันนี้ในเครื่อง';
    renderCostProfitReportView_();
    return;
  }

  reportState.loading = true;
  reportState.error = '';
  renderCostProfitReportView_();

  try {
    const payload = {
      action: 'cost_profit_report',
      startDate,
      endDate
    };
    const res = (typeof apiPost === 'function')
      ? await apiPost(url, payload)
      : await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) { json = null; }
    if (!json || !json.ok) {
      throw new Error((json && json.error) ? json.error : 'Apps Script ยังไม่รองรับคำสั่งรายงาน (กรุณา Deploy เวอร์ชั่นใหม่)');
    }
    reportState.sheetData = json;
    reportState.lastFetchedAt = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    if (manual && typeof showToast === 'function') showToast('อัปเดตรายงานต้นทุนและกำไรล่าสุดแล้ว', 'success');
  } catch (err) {
    reportState.error = err.message || 'ไม่สามารถดึงรายงานจาก Google Sheet ได้';
    if (manual && typeof showToast === 'function') showToast(reportState.error, 'error');
  } finally {
    reportState.loading = false;
    renderCostProfitReportView_();
  }
}

function renderCostProfitReport() {
  if (!reportState.sheetData && !reportState.loading) {
    loadCostProfitReport(false);
  } else {
    renderCostProfitReportView_();
  }
}

function jumpReportToDate(dateStr) {
  if (!dateStr) return;
  reportState.preset = 'custom';
  reportState.startDate = dateStr;
  reportState.endDate = dateStr;
  const customWrap = document.getElementById('report-custom-range');
  if (customWrap) customWrap.classList.remove('hidden');
  const sEl = document.getElementById('report-start-date');
  const eEl = document.getElementById('report-end-date');
  if (sEl) sEl.value = dateStr;
  if (eEl) eEl.value = dateStr;
  document.querySelectorAll('.report-preset-btn').forEach((btn) => {
    const active = btn.dataset.rpreset === 'custom';
    btn.className = `report-preset-btn min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer transition ${
      active ? 'bg-slate-900 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
    }`;
  });
  loadCostProfitReport(false);
}

function buildRestockDatePickerStrip_(restockDatesByCategory, startDate, endDate) {
  const map = restockDatesByCategory || {};
  const dates = Object.keys(map).sort().reverse();
  const colorMeta = {
    fish:   { dot: 'bg-sky-500',     pill: 'bg-sky-50 border-sky-300 text-sky-800',         label: 'ลงปลาเพิ่ม' },
    drinks: { dot: 'bg-emerald-500', pill: 'bg-emerald-50 border-emerald-300 text-emerald-800', label: 'ซื้อเครื่องดื่ม' },
    bait:   { dot: 'bg-amber-500',   pill: 'bg-amber-50 border-amber-300 text-amber-800',     label: 'ซื้อเหยื่อ' },
    gear:   { dot: 'bg-indigo-500',  pill: 'bg-indigo-50 border-indigo-300 text-indigo-800',  label: 'ซื้ออุปกรณ์ตกปลา' }
  };
  const legendHtml = Object.values(colorMeta).map((m) =>
    `<span class="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600"><span class="w-2.5 h-2.5 rounded-full ${m.dot}"></span>${m.label}</span>`
  ).join('');
  if (dates.length === 0) {
    return `<div class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>ยังไม่มีวันที่มีรายการเติมสต๊อก</span><div class="flex flex-wrap gap-3">${legendHtml}</div></div>`;
  }
  const pillsHtml = dates.map((dk) => {
    const keys = Array.isArray(map[dk]) ? map[dk] : [];
    const active = startDate === dk && endDate === dk;
    const primary = colorMeta[keys[0]] || colorMeta.bait;
    const dots = keys.map((k) => `<span class="w-2 h-2 rounded-full ${(colorMeta[k] || primary).dot}"></span>`).join('');
    return `<button type="button" onclick="jumpReportToDate('${dk}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer transition ${active ? 'ring-2 ring-slate-900 ' + primary.pill : primary.pill + ' hover:brightness-95'}">${dots}<span>${dk}</span></button>`;
  }).join('');
  return `
    <div class="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 space-y-2 shadow-sm">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-extrabold text-slate-700">📅 วันที่มีการเติมสต๊อก / ลงปลา (กดเพื่อดูวันนั้น)</span>
        <div class="flex flex-wrap items-center gap-3">${legendHtml}</div>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">${pillsHtml}</div>
    </div>
  `;
}

function renderCostProfitReportView_() {
  const root = document.getElementById('report-content');
  if (!root) return;

  const { startDate, endDate } = getReportDateBounds_();
  const sd = reportState.sheetData || {};
  const statusEl = document.getElementById('report-sync-status');
  if (statusEl) {
    if (reportState.loading) {
      statusEl.textContent = 'กำลังดึงข้อมูลจาก Google Sheet...';
      statusEl.className = 'text-xs font-bold text-amber-600';
    } else if (reportState.error) {
      statusEl.textContent = reportState.error;
      statusEl.className = 'text-xs font-bold text-rose-600';
    } else if (reportState.lastFetchedAt) {
      statusEl.textContent = `อัปเดตล่าสุด ${reportState.lastFetchedAt} น.`;
      statusEl.className = 'text-xs font-bold text-emerald-600';
    } else {
      statusEl.textContent = '';
    }
  }

  // รวมข้อมูลจากชีท + บิลสดในเครื่อง (ไม่นับซ้ำวัน)
  const liveBills = (appState.paidBills || []).concat((appState.activeBills || []).filter((b) => b.status === 'paid')).filter((b) => b && !b.voided && !b.isVoided && b.status !== 'cancelled' && b.status !== 'voided');
  const summaryTotals = sd.summaryTotals || {};
  const result = computeCostProfitReport({
    bills: sd.bills || [],
    stockRows: sd.stockRows || [],
    rodFishRows: sd.rodFishRows || [],
    restockExpenses: sd.restockExpenses || [],
    liveBills,
    products: appState.products || [],
    rodTypes: appState.rodTypes || [],
    fishCostPerKg: Number(appState?.settings?.fishCostPerKg) || 0,
    promoCost: Number(summaryTotals.promoCost) || 0,
    internalCost: Number(summaryTotals.internalCost) || 0,
    startDate,
    endDate
  });

  const rf = result.rodAndFish;
  const fsb = result.fishStockingBudget;
  const ps = result.productSummary;

  const rangeLabel = (startDate && endDate)
    ? (startDate === endDate ? startDate : `${startDate} ถึง ${endDate}`)
    : (startDate ? `ตั้งแต่ ${startDate}` : (endDate ? `ถึง ${endDate}` : 'ข้อมูลทั้งหมด'));

  const esc = typeof escapeHtml === 'function' ? escapeHtml : (x) => String(x || '');

  const rs = result.restockSpent || { fish: 0, drinks: 0, bait: 0, gear: 0 };
  const buildProductCard = (grp, accentBorder, accentText, icon, spentVal = 0) => `
    <div class="bg-white rounded-2xl border ${accentBorder} p-4 shadow-sm flex flex-col justify-between gap-2">
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs sm:text-sm font-extrabold text-slate-800">${icon} ${esc(grp.label)}</p>
        <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold tabular-nums">${grp.soldQty.toLocaleString('th-TH')} ชิ้น</span>
      </div>
      <div class="space-y-1.5 text-xs">
        <div class="flex items-center justify-between">
          <span class="text-slate-500">ยอดขาย</span>
          <span class="font-bold text-slate-800 tabular-nums">${fmtReportBaht_(grp.revenue)}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-slate-500">ต้นทุนซื้อเติมสต๊อก</span>
          <span class="font-bold text-amber-700 tabular-nums">${fmtReportBaht_(grp.cost)}</span>
        </div>
        ${spentVal > 0 ? `<div class="flex items-center justify-between text-[11px] bg-slate-50 rounded-lg px-2 py-1"><span class="text-slate-600">เติมสต๊อกจริง</span><span class="font-extrabold text-rose-700 tabular-nums">${fmtReportBaht_(spentVal)}</span></div>` : ''}
        <div class="pt-1.5 border-t border-slate-100 flex items-center justify-between">
          <span class="font-bold text-slate-700">กำไร</span>
          <span class="text-base font-extrabold ${grp.profit >= 0 ? accentText : 'text-rose-600'} tabular-nums">${fmtReportBaht_(grp.profit)}</span>
        </div>
      </div>
    </div>
  `;

  // กรองรายการสินค้าในตาราง
  const filteredItems = result.items.filter((it) => {
    if (reportState.categoryFilter !== 'all' && it.categoryKey !== reportState.categoryFilter) return false;
    if (reportState.search && !it.name.toLowerCase().includes(reportState.search) && !it.category.toLowerCase().includes(reportState.search)) return false;
    return true;
  });

  const rowsHtml = filteredItems.length === 0
    ? `<tr><td colspan="8" class="px-4 py-8 text-center text-xs sm:text-sm text-slate-400">ไม่พบรายการสินค้าที่ขายออกในช่วงวันที่เลือก</td></tr>`
    : filteredItems.map((it) => `
      <tr class="border-t border-slate-100 hover:bg-slate-50/70">
        <td class="px-3 py-2.5 text-xs sm:text-sm font-bold text-slate-800">${esc(it.name)}</td>
        <td class="px-3 py-2.5 text-xs text-slate-600">${esc(it.category)}</td>
        <td class="px-3 py-2.5 text-xs sm:text-sm text-right tabular-nums text-slate-700">${it.soldQty.toLocaleString('th-TH')} ${esc(it.unit)}</td>
        <td class="px-3 py-2.5 text-xs text-right tabular-nums text-slate-600">${fmtReportBaht_(it.unitPrice)}</td>
        <td class="px-3 py-2.5 text-xs text-right tabular-nums text-slate-600">${fmtReportBaht_(it.unitCost)}</td>
        <td class="px-3 py-2.5 text-xs sm:text-sm text-right tabular-nums font-bold text-slate-800">${fmtReportBaht_(it.revenue)}</td>
        <td class="px-3 py-2.5 text-xs sm:text-sm text-right tabular-nums font-bold text-amber-700">${fmtReportBaht_(it.cost)}</td>
        <td class="px-3 py-2.5 text-xs sm:text-sm text-right tabular-nums font-extrabold ${it.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtReportBaht_(it.profit)}</td>
      </tr>
    `).join('');

  root.innerHTML = `
    <!-- ช่วงเวลา & ปุ่มโหลดใหม่ -->
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
      <span>ช่วงวันที่: <strong class="text-slate-800">${esc(rangeLabel)}</strong> (${result.billCount.toLocaleString('th-TH')} บิล)</span>
      ${Number(appState?.settings?.fishCostPerKg || 0) <= 0
        ? '<span class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold">⚠ ยังไม่ได้ตั้งค่าต้นทุนปลา/กก. ในหน้าตั้งค่า</span>'
        : `<span class="text-slate-500">ต้นทุนปลาอ้างอิง: <strong class="text-slate-800">${fmtReportBaht_(appState.settings.fishCostPerKg)}/กก.</strong></span>`
      }
    </div>

    ${buildRestockDatePickerStrip_(sd.restockDatesByCategory, startDate, endDate)}

    <!-- 4 การ์ด KPI หลัก -->
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <!-- 1. คันเบ็ดและปลาชั่งออก -->
      <div class="bg-white rounded-2xl border border-sky-200 p-4 shadow-sm flex flex-col justify-between gap-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs sm:text-sm font-extrabold text-slate-800">🎣 คันเบ็ดและปลาชั่งออก</p>
          <span class="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[11px] font-bold tabular-nums">${rf.fishWeightKg.toFixed(2)} กก.</span>
        </div>
        <div class="space-y-1.5 text-xs">
          <div class="flex items-center justify-between">
            <span class="text-slate-500">ค่าคันเบ็ด (${rf.paidRodCount} คัน${rf.freeQuotaRodCount > 0 ? ` / ฟรี ${rf.freeQuotaRodCount}` : ''})</span>
            <span class="font-bold text-slate-700 tabular-nums">${fmtReportBaht_(rf.rodTotal)}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-500">ค่าปลา (เกินโควตา)</span>
            <span class="font-bold text-slate-700 tabular-nums">${fmtReportBaht_(rf.fishTotal)}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-500">ต้นทุนปลาชั่งออก</span>
            <span class="font-bold text-amber-700 tabular-nums">${fmtReportBaht_(rf.cost)}</span>
          </div>
          ${rs.fish > 0 ? `<div class="flex items-center justify-between text-[11px] bg-sky-50 rounded-lg px-2 py-1"><span class="text-sky-700">ลงปลาเพิ่มจริง</span><span class="font-extrabold text-rose-700 tabular-nums">${fmtReportBaht_(rs.fish)}</span></div>` : ''}
          <div class="pt-1.5 border-t border-slate-100 flex items-center justify-between">
            <span class="font-bold text-slate-700">กำไร (คัน+ปลา−ทุนปลา)</span>
            <span class="text-base font-extrabold ${rf.profit >= 0 ? 'text-sky-700' : 'text-rose-600'} tabular-nums">${fmtReportBaht_(rf.profit)}</span>
          </div>
        </div>
      </div>

      <!-- 2. เครื่องดื่ม -->
      ${buildProductCard(result.drinks, 'border-emerald-200', 'text-emerald-700', '🥤', rs.drinks)}
      <!-- 3. เหยื่อตกปลา -->
      ${buildProductCard(result.bait, 'border-amber-200', 'text-emerald-700', '🪱', rs.bait)}
      <!-- 4. อุปกรณ์ตกปลา -->
      ${buildProductCard(result.gear, 'border-indigo-200', 'text-indigo-700', '🧰', rs.gear)}
    </div>

    <!-- กล่องสรุปงบประมาณแยกอิสระ 4 หมวดชัดเจน -->
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <!-- งบประมาณลงปลาเพิ่มรอบถัดไป (แยกเฉพาะจากยอดคันเบ็ดและปลาชั่งออก) -->
      <div class="rounded-2xl border-2 border-sky-300 bg-sky-50/70 p-4 shadow-sm space-y-2.5">
        <div>
          <p class="text-xs font-bold text-sky-700">🎣 คงเหลืองบลงปลาเพิ่มรอบถัดไป</p>
          <p class="text-[11px] text-slate-600">เฉพาะยอดคันเบ็ดและปลาชั่งออก</p>
          <p class="text-2xl font-extrabold ${fsb.totalBudget - rs.fish >= 0 ? 'text-sky-900' : 'text-rose-600'} tabular-nums mt-1">${fmtReportBaht_(fsb.totalBudget - rs.fish)}</p>
        </div>
        <div class="flex items-center justify-between text-[11px] bg-white/80 rounded-xl px-2.5 py-1.5 border border-sky-100 tabular-nums">
          <span class="text-slate-600">งบกันไว้: <strong class="text-sky-800">${fmtReportBaht_(fsb.totalBudget)}</strong></span>
          <span class="text-slate-600">ลงปลาจริง: <strong class="text-rose-700">${fmtReportBaht_(rs.fish)}</strong></span>
        </div>
        <div class="grid grid-cols-2 gap-1.5 text-[11px]">
          <div class="bg-white/90 rounded-xl border border-sky-100 px-2.5 py-1.5">
            <p class="text-slate-500">ทุนคืนปลา</p>
            <p class="font-extrabold text-amber-700 tabular-nums">${fmtReportBaht_(fsb.recoveredFishCost)}</p>
          </div>
          <div class="bg-white/90 rounded-xl border border-sky-100 px-2.5 py-1.5">
            <p class="text-slate-500">กำไรคัน+ปลา</p>
            <p class="font-extrabold ${fsb.rodFishProfit >= 0 ? 'text-sky-700' : 'text-rose-600'} tabular-nums">${fmtReportBaht_(fsb.rodFishProfit)}</p>
          </div>
        </div>
      </div>

      <!-- งบซื้อเครื่องดื่มเติมสต๊อก -->
      <div class="rounded-2xl border-2 border-emerald-200 bg-emerald-50/50 p-4 shadow-sm space-y-2.5">
        <div>
          <p class="text-xs font-bold text-emerald-700">🥤 คงเหลืองบเติมสต๊อกเครื่องดื่ม</p>
          <p class="text-[11px] text-slate-600">ทุนกันไว้ − เติมสต๊อกจริง</p>
          <p class="text-2xl font-extrabold ${result.drinks.cost - rs.drinks >= 0 ? 'text-emerald-900' : 'text-rose-600'} tabular-nums mt-1">${fmtReportBaht_(result.drinks.cost - rs.drinks)}</p>
        </div>
        <div class="flex items-center justify-between text-[11px] bg-white/80 rounded-xl px-2.5 py-1.5 border border-emerald-100 tabular-nums">
          <span class="text-slate-600">ทุนกันไว้: <strong class="text-emerald-800">${fmtReportBaht_(result.drinks.cost)}</strong></span>
          <span class="text-slate-600">เติมจริง: <strong class="text-rose-700">${fmtReportBaht_(rs.drinks)}</strong></span>
        </div>
        <div class="grid grid-cols-2 gap-1.5 text-[11px]">
          <div class="bg-white/90 rounded-xl border border-emerald-100 px-2.5 py-1.5">
            <p class="text-slate-500">ยอดขาย</p>
            <p class="font-extrabold text-slate-800 tabular-nums">${fmtReportBaht_(result.drinks.revenue)}</p>
          </div>
          <div class="bg-white/90 rounded-xl border border-emerald-100 px-2.5 py-1.5">
            <p class="text-slate-500">กำไร</p>
            <p class="font-extrabold ${result.drinks.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'} tabular-nums">${fmtReportBaht_(result.drinks.profit)}</p>
          </div>
        </div>
      </div>

      <!-- งบซื้อเหยื่อตกปลาเติมสต๊อก -->
      <div class="rounded-2xl border-2 border-amber-200 bg-amber-50/50 p-4 shadow-sm space-y-2.5">
        <div>
          <p class="text-xs font-bold text-amber-800">🪱 คงเหลืองบเติมสต๊อกเหยื่อตกปลา</p>
          <p class="text-[11px] text-slate-600">ทุนกันไว้ − เติมสต๊อกจริง</p>
          <p class="text-2xl font-extrabold ${result.bait.cost - rs.bait >= 0 ? 'text-amber-900' : 'text-rose-600'} tabular-nums mt-1">${fmtReportBaht_(result.bait.cost - rs.bait)}</p>
        </div>
        <div class="flex items-center justify-between text-[11px] bg-white/80 rounded-xl px-2.5 py-1.5 border border-amber-100 tabular-nums">
          <span class="text-slate-600">ทุนกันไว้: <strong class="text-amber-800">${fmtReportBaht_(result.bait.cost)}</strong></span>
          <span class="text-slate-600">เติมจริง: <strong class="text-rose-700">${fmtReportBaht_(rs.bait)}</strong></span>
        </div>
        <div class="grid grid-cols-2 gap-1.5 text-[11px]">
          <div class="bg-white/90 rounded-xl border border-amber-100 px-2.5 py-1.5">
            <p class="text-slate-500">ยอดขาย</p>
            <p class="font-extrabold text-slate-800 tabular-nums">${fmtReportBaht_(result.bait.revenue)}</p>
          </div>
          <div class="bg-white/90 rounded-xl border border-amber-100 px-2.5 py-1.5">
            <p class="text-slate-500">กำไร</p>
            <p class="font-extrabold ${result.bait.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'} tabular-nums">${fmtReportBaht_(result.bait.profit)}</p>
          </div>
        </div>
      </div>

      <!-- งบซื้ออุปกรณ์ตกปลาเติมสต๊อก -->
      <div class="rounded-2xl border-2 border-indigo-200 bg-indigo-50/50 p-4 shadow-sm space-y-2.5">
        <div>
          <p class="text-xs font-bold text-indigo-700">🧰 คงเหลืองบเติมสต๊อกอุปกรณ์ตกปลา</p>
          <p class="text-[11px] text-slate-600">ทุนกันไว้ − เติมสต๊อกจริง</p>
          <p class="text-2xl font-extrabold ${result.gear.cost - rs.gear >= 0 ? 'text-indigo-900' : 'text-rose-600'} tabular-nums mt-1">${fmtReportBaht_(result.gear.cost - rs.gear)}</p>
        </div>
        <div class="flex items-center justify-between text-[11px] bg-white/80 rounded-xl px-2.5 py-1.5 border border-indigo-100 tabular-nums">
          <span class="text-slate-600">ทุนกันไว้: <strong class="text-indigo-800">${fmtReportBaht_(result.gear.cost)}</strong></span>
          <span class="text-slate-600">เติมจริง: <strong class="text-rose-700">${fmtReportBaht_(rs.gear)}</strong></span>
        </div>
        <div class="grid grid-cols-2 gap-1.5 text-[11px]">
          <div class="bg-white/90 rounded-xl border border-indigo-100 px-2.5 py-1.5">
            <p class="text-slate-500">ยอดขาย</p>
            <p class="font-extrabold text-slate-800 tabular-nums">${fmtReportBaht_(result.gear.revenue)}</p>
          </div>
          <div class="bg-white/90 rounded-xl border border-indigo-100 px-2.5 py-1.5">
            <p class="text-slate-500">กำไร</p>
            <p class="font-extrabold ${result.gear.profit >= 0 ? 'text-indigo-700' : 'text-rose-600'} tabular-nums">${fmtReportBaht_(result.gear.profit)}</p>
          </div>
        </div>
      </div>
    </div>
    ${(result.other.revenue > 0 || result.other.cost > 0) ? `
    <div class="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 tabular-nums">
      <span class="font-bold text-slate-700">หมวดอื่นๆ (เช่น อาหาร):</span>
      <div class="flex flex-wrap gap-4">
        <span>ยอดขาย: <strong>${fmtReportBaht_(result.other.revenue)}</strong></span>
        <span>ต้นทุนเติมสต๊อก: <strong class="text-amber-700">${fmtReportBaht_(result.other.cost)}</strong></span>
        <span>กำไร: <strong class="${result.other.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtReportBaht_(result.other.profit)}</strong></span>
      </div>
    </div>` : ''}

    <!-- หมายเหตุต้นทุนแยกส่วน (ไม่หักจากกำไร 4 กลุ่ม) -->
    <div class="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
      <span class="font-bold text-slate-700">หมายเหตุ (แยกออกจากกำไร 4 กลุ่มข้างต้น — ไม่ถูกนำมาหัก):</span>
      <div class="flex flex-wrap items-center gap-4 tabular-nums">
        <span>ต้นทุนของแจกลูกค้า: <strong class="text-rose-700">${fmtReportBaht_(result.separateCosts.promoCost)}</strong></span>
        <span>ต้นทุนคนในร้านเบิก: <strong class="text-slate-800">${fmtReportBaht_(result.separateCosts.internalCost)}</strong></span>
      </div>
    </div>

    <!-- ตารางแจกแจงรายสินค้า -->
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div class="p-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 overflow-x-auto">
          <button type="button" data-rcat="all" onclick="setReportCategoryFilter('all')" class="report-cat-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition ${reportState.categoryFilter === 'all' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">ทั้งหมด</button>
          <button type="button" data-rcat="drinks" onclick="setReportCategoryFilter('drinks')" class="report-cat-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition ${reportState.categoryFilter === 'drinks' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">เครื่องดื่ม</button>
          <button type="button" data-rcat="bait" onclick="setReportCategoryFilter('bait')" class="report-cat-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition ${reportState.categoryFilter === 'bait' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">เหยื่อตกปลา</button>
          <button type="button" data-rcat="gear" onclick="setReportCategoryFilter('gear')" class="report-cat-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition ${reportState.categoryFilter === 'gear' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">อุปกรณ์ตกปลา</button>
        </div>
        <input type="text" value="${esc(reportState.search)}" oninput="onReportSearchInput(this.value)" placeholder="ค้นหาชื่อสินค้า..." class="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs sm:text-sm w-full sm:w-56" />
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse min-w-[680px]">
          <thead class="bg-slate-50 text-[11px] font-extrabold text-slate-600 uppercase">
            <tr>
              <th class="px-3 py-2.5">รายการสินค้า</th>
              <th class="px-3 py-2.5">หมวดหมู่</th>
              <th class="px-3 py-2.5 text-right">ขายออก</th>
              <th class="px-3 py-2.5 text-right">ราคาขาย/หน่วย</th>
              <th class="px-3 py-2.5 text-right">ต้นทุน/หน่วย</th>
              <th class="px-3 py-2.5 text-right">ยอดขาย</th>
              <th class="px-3 py-2.5 text-right">ต้นทุนเติมสต๊อก</th>
              <th class="px-3 py-2.5 text-right">กำไร</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    computeCostProfitReport,
    reportParseRodTotalFromText_,
    reportClassifyCategory_
  };
}