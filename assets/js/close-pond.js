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
  const bills = (appState.paidBills || []).filter((b) => !b.voided && toLocalDateStr(b.paidAt) === dateStr);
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
        distributionType: String(l.distributionType || 'แจกลูกค้า'),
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
        receiptImageUrl: sanitizeDriveImageUrl(l.receiptImageUrl || ''),
        handoverImageUrl: String(l.handoverImageUrl || ''),
        expenseId: String(l.expenseId || '')
      };
    });
  const rodFishAgg = {};
  let dayFishKg = 0;
  let dayFishSales = 0;
  let dayFishCost = 0;
  let dayFreeRods = 0;
  (bills || []).forEach((b) => {
    if (!b || b.voided || b.isVoided || b.status === 'cancelled' || b.status === 'voided') return;
    (b.rods || []).forEach((r) => {
      const rName = String(r.name || 'คันเบ็ด').trim();
      const rQty = Math.max(0, Number(r.qty) || 0);
      const rPrice = Math.max(0, Number(r.price) || 0);
      if (rQty <= 0) return;
      const key = `${rName}::${rPrice}`;
      if (!rodFishAgg[key]) rodFishAgg[key] = { itemType: 'คันเบ็ด', name: rName, qty: 0, unit: 'คัน', unitPrice: rPrice, unitCost: 0, salesValue: 0, costValue: 0 };
      rodFishAgg[key].qty = round2(rodFishAgg[key].qty + rQty);
      rodFishAgg[key].salesValue = round2(rodFishAgg[key].qty * rPrice);
    });
    const freeCnt = Math.max(0, Number(b.fishOnlyRodCount) || 0);
    if (freeCnt > 0) dayFreeRods += freeCnt;
    const fKg = Math.max(0, Number(b.fishWeightKg) || 0);
    const fTot = Math.max(0, Number(b.fishTotal) || 0);
    const fCostRate = (b.fishCostPerKg !== '' && b.fishCostPerKg != null && Number.isFinite(Number(b.fishCostPerKg)))
      ? Math.max(0, Number(b.fishCostPerKg))
      : Math.max(0, Number(appState?.settings?.fishCostPerKg) || 0);
    if (fKg > 0 || fTot > 0) {
      dayFishKg = round2(dayFishKg + fKg);
      dayFishSales = round2(dayFishSales + fTot);
      dayFishCost = round2(dayFishCost + (fKg * fCostRate));
    }
  });
  const rodFishSnapshot = Object.values(rodFishAgg);
  if (dayFreeRods > 0) {
    rodFishSnapshot.push({ itemType: 'สิทธิ์ปลาฟรี', name: 'สิทธิ์ปลาฟรี (ไม่คิดค่าคันเบ็ด)', qty: dayFreeRods, unit: 'คัน', unitPrice: 0, unitCost: 0, salesValue: 0, costValue: 0 });
  }
  if (dayFishKg > 0 || dayFishSales > 0) {
    const avgSell = dayFishKg > 0 ? round2(dayFishSales / dayFishKg) : 0;
    const avgCost = dayFishKg > 0 ? round2(dayFishCost / dayFishKg) : Math.max(0, Number(appState?.settings?.fishCostPerKg) || 0);
    rodFishSnapshot.push({ itemType: 'ปลาชั่งออก', name: 'ปลาชั่งออกรวม', qty: dayFishKg, unit: 'กก.', unitPrice: avgSell, unitCost: avgCost, salesValue: dayFishSales, costValue: dayFishCost });
  }

  return {
    rodFishSnapshot,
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

function clearClosedDatePaidBills(dateStr) {
  const target = String(dateStr || '').trim();
  if (!target) return;
  const before = (appState.paidBills || []).length;
  appState.paidBills = (appState.paidBills || []).filter((b) => toLocalDateStr(b.paidAt) !== target);
  const removed = before - appState.paidBills.length;
  if (removed > 0) {
    saveState(true);
    if (typeof syncStateToDrive === 'function') syncStateToDrive(false);
    renderHeaderAndKPIs();
    renderHistory();
    renderClosePondSummary();
    if (typeof showToast === 'function') showToast(`ล้างบิลเก่าที่ปิดแล้ววันที่ ${target} (${removed} บิล) เรียบร้อย`);
  }
}

function renderClosePondPendingDatesBanner(selectedDate) {
  const banner = document.getElementById('cp-pending-dates-banner');
  if (!banner) return;
  const closedDates = new Set((appState.closePondHistory || []).map((h) => String(h.date || '').trim()).filter(Boolean));
  const byDate = {};
  (appState.paidBills || []).forEach((b) => {
    if (b.voided) return;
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
  const unclosedDates = pendingDates.filter((d) => !closedDates.has(d));
  const staleClosedDates = pendingDates.filter((d) => closedDates.has(d));
  const sections = [];
  if (unclosedDates.length > 0) {
    sections.push(`
      <p class="font-bold">⚠️ พบบิลที่ชำระแล้วค้างส่งจากวันที่อื่น</p>
      <div class="flex flex-wrap gap-2">
        ${unclosedDates.map((d) => {
          const info = byDate[d];
          return `<button type="button" onclick="selectClosePondDate('${escapeHtml(d)}')" class="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100 border border-amber-400 text-amber-900 text-xs font-bold cursor-pointer transition">สลับไปวันที่ ${escapeHtml(d)} (${info.count} บิล • ${formatCurrency(info.total)})</button>`;
        }).join('')}
      </div>
    `);
  }
  if (staleClosedDates.length > 0) {
    sections.push(`
      <p class="font-bold text-slate-700 mt-1">ℹ️ พบบิลเก่าค้างจากวันที่ปิดบ่อไปแล้ว (ห้ามปิดบ่อซ้ำ)</p>
      <div class="flex flex-wrap gap-2">
        ${staleClosedDates.map((d) => {
          const info = byDate[d];
          return `<button type="button" onclick="clearClosedDatePaidBills('${escapeHtml(d)}')" class="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-slate-700 hover:text-rose-700 text-xs font-bold cursor-pointer transition">ล้างบิลเก่าวันที่ ${escapeHtml(d)} (${info.count} บิล • ${formatCurrency(info.total)})</button>`;
        }).join('')}
      </div>
    `);
  }
  banner.innerHTML = sections.join('');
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
    const dayBills = (appState.paidBills || []).filter((b) => !b.voided && toLocalDateStr(b.paidAt) === dateStr);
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
    saveState(true);
    let driveSyncedAfterClose = false;
    if (typeof syncStateToDrive === 'function') {
      // Wait briefly if another background sync is still finishing
      for (let w = 0; w < 6 && typeof isDriveSyncing !== 'undefined' && isDriveSyncing; w++) {
        await new Promise((r) => setTimeout(r, 300));
      }
      driveSyncedAfterClose = await syncStateToDrive(false);
    }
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
      setClosePondStatus(`ส่งเข้า Google Sheet เรียบร้อย (รวมสต๊อกประจำวัน) ยกยอดคงเหลือไปวันถัดไปแล้ว และลบบิล ${deletedCount} บิล${receiptInfo}${slipInfo}${driveSyncedAfterClose ? ' • ซิงก์ Drive ล่าสุดแล้ว' : ''}`);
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

async function openAppsScriptModal() {
  const ta = document.getElementById('apps-script-textarea');
  ta.value = 'กำลังโหลดโค้ดจากไฟล์ Code.gs...';
  openModal('modal-apps-script');
  try {
    const res = await fetch('Code.gs', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    ta.value = await res.text();
  } catch (e) {
    ta.value = '// โหลดไฟล์ Code.gs อัตโนมัติไม่สำเร็จ (หากเปิดไฟล์ผ่าน file:// กรุณาเปิดผ่าน HTTP server หรือคัดลอกจากไฟล์ Code.gs โดยตรง)\n// Error: ' + (e?.message || e);
  }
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