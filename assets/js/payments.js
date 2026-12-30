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
  const autoPrintEl = document.getElementById('co-auto-print-toggle');
  if (autoPrintEl) autoPrintEl.checked = isAutoPrintThermalEnabled();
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

const AUTO_PRINT_THERMAL_KEY = 'sai4_auto_print_58mm';

function isAutoPrintThermalEnabled() {
  try {
    return localStorage.getItem(AUTO_PRINT_THERMAL_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function setAutoPrintThermalEnabled(enabled) {
  try {
    localStorage.setItem(AUTO_PRINT_THERMAL_KEY, enabled ? '1' : '0');
  } catch (e) {}
}

function isAndroidDevice() {
  return /Android/i.test(navigator.userAgent || '');
}

function canvasToEscPosRasterBase64_(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  const widthBytes = Math.ceil(width / 8);
  const ctx = canvas.getContext('2d');
  const imgData = ctx.getImageData(0, 0, width, height).data;

  // Split into small 32px-tall GS v 0 strips so 58mm BT printers with small buffers never drop the job
  const stripH = 32;
  const parts = [];
  parts.push(0x1b, 0x40); // ESC @ init

  for (let yStart = 0; yStart < height; yStart += stripH) {
    const h = Math.min(stripH, height - yStart);
    parts.push(
      0x1d, 0x76, 0x30, 0x00,
      widthBytes & 0xff, (widthBytes >> 8) & 0xff,
      h & 0xff, (h >> 8) & 0xff
    );
    for (let y = yStart; y < yStart + h; y++) {
      for (let xByte = 0; xByte < widthBytes; xByte++) {
        let b = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = xByte * 8 + bit;
          if (x < width) {
            const idx = (y * width + x) * 4;
            const a = imgData[idx + 3];
            const lum = a < 128 ? 255 : (0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2]);
<<<<<<< HEAD
            if (lum < 165) b |= (1 << (7 - bit));
=======
            if (lum < 140) b |= (1 << (7 - bit));
>>>>>>> 5c57f2b68159746f0597c3d7a3a5bdb2231804c5
          }
        }
        parts.push(b);
      }
    }
  }
  // Feed 4 lines for manual tear bar on 58mm thermal printers
  parts.push(0x1b, 0x64, 0x04);

  const bytes = new Uint8Array(parts);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function generateThermal58mmCanvas_(bill) {
  if (!bill) return null;
  const rods = Array.isArray(bill.rods) ? bill.rods : [];
  const fishOnlyRodCount = Math.max(0, Number(bill.fishOnlyRodCount) || 0);
  const orders = Array.isArray(bill.orders) ? bill.orders : [];
  const rodTotal = bill.rodTotal != null ? Number(bill.rodTotal) : round2(rods.reduce((s, r) => s + (Number(r.price) || 0) * (Number(r.qty) || 0), 0));
  const orderTotal = bill.orderTotal != null ? Number(bill.orderTotal) : round2(orders.reduce((s, o) => s + (Number(o.price) || 0) * (Number(o.qty) || 0), 0));
  const fishKg = Math.max(0, Number(bill.fishWeightKg) || 0);
  const fishTotal = Number(bill.fishTotal) || 0;
  const discount = Math.max(0, Number(bill.discount) || 0);
  const grandTotal = Number(bill.grandTotal) || 0;
  const hasSplit = bill.paidAtCheckout != null;
  const isCash = bill.paymentMethod === 'cash';
  const hasFish = fishKg > 0 || fishTotal > 0;
  const rodsDisplayCount = rods.length + (fishOnlyRodCount > 0 ? 1 : 0);

  const W = 384; // 58mm thermal head width @ 203 dpi
  const pad = 8;
  const fontSans = "'Noto Sans Thai', 'Inter', sans-serif";
  const pondName = String(appState?.settings?.pondName || 'บ่อตกปลาสาย 4 ฟิชชิ่ง');
  const logoImg = await loadReceiptLogoImage();

  const wrapLine_ = (ctx, text, maxW) => {
    const str = String(text || '');
    if (!str) return [''];
    if (ctx.measureText(str).width <= maxW) return [str];
    const out = [];
    let cur = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (cur && ctx.measureText(cur + ch).width > maxW) {
        out.push(cur);
        cur = ch;
      } else {
        cur += ch;
      }
    }
    if (cur) out.push(cur);
    return out;
  };

  // Pre-measure height with a temporary canvas
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return null;

  const drawOps = [];
  let y = 10;

  const addDash = () => {
    y += 8;
    const yy = y;
    drawOps.push((ctx) => {
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pad, yy);
      ctx.lineTo(W - pad, yy);
      ctx.stroke();
      ctx.restore();
    });
    y += 10;
  };

  const addCenterText = (text, size, weight = 'bold', lineH = null) => {
    const lh = lineH || Math.round(size * 1.32);
    const yy = y + size;
    drawOps.push((ctx) => {
      ctx.fillStyle = '#000000';
      ctx.font = `${weight} ${size}px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(text || ''), W / 2, yy);
    });
    y += lh;
  };

  const addLeftText = (text, size, weight = 'bold', lineH = null) => {
    mctx.font = `${weight} ${size}px ${fontSans}`;
    const lines = wrapLine_(mctx, text, W - pad * 2);
    const lh = lineH || Math.round(size * 1.32);
    lines.forEach((ln) => {
      const yy = y + size;
      drawOps.push((ctx) => {
        ctx.fillStyle = '#000000';
        ctx.font = `${weight} ${size}px ${fontSans}`;
        ctx.textAlign = 'left';
        ctx.fillText(ln, pad, yy);
      });
      y += lh;
    });
  };

  const addRow = (leftText, rightText, size = 17, weight = 'bold', rightSize = null, lineH = null) => {
    const rSz = rightSize || size;
    const rStr = String(rightText || '');
    mctx.font = `${weight} ${rSz}px ${fontSans}`;
    const rightW = mctx.measureText(rStr).width;
    const leftMaxW = Math.max(80, W - pad * 2 - rightW - 10);
    mctx.font = `${weight} ${size}px ${fontSans}`;
    const lines = wrapLine_(mctx, leftText, leftMaxW);
    const lh = lineH || Math.round(Math.max(size, rSz) * 1.36);
    lines.forEach((ln, idx) => {
      const yy = y + Math.max(size, rSz);
      drawOps.push((ctx) => {
        ctx.fillStyle = '#000000';
        ctx.font = `${weight} ${size}px ${fontSans}`;
        ctx.textAlign = 'left';
        ctx.fillText(ln, pad, yy);
        if (idx === 0 && rStr) {
          ctx.font = `${weight} ${rSz}px ${fontSans}`;
          ctx.textAlign = 'right';
          ctx.fillText(rStr, W - pad, yy);
        }
      });
      y += lh;
    });
  };

  // 1) Logo + Header
  if (logoImg) {
    const logoSize = 84;
    const aspect = logoImg.width && logoImg.height ? logoImg.width / logoImg.height : 1;
    const lw = aspect >= 1 ? logoSize : logoSize * aspect;
    const lh = aspect >= 1 ? logoSize / aspect : logoSize;
    const ly = y;
    drawOps.push((ctx) => {
      ctx.drawImage(logoImg, (W - lw) / 2, ly + (logoSize - lh) / 2, lw, lh);
    });
    y += logoSize + 4;
  }
  addCenterText(pondName, 24, 'bold', 32);
  addCenterText('ใบเสร็จรับเงิน', 18, 'normal', 24);
  addDash();

  // 2) Bill Meta
  const typeLabel = bill.billType === 'quick_sale' ? 'ไม่เปิดบิล/ขายหน้าร้าน' : (bill.billType === 'fish_only' ? 'ซื้อปลาอย่างเดียว' : 'บิลตกปลา');
  addRow(`#${bill.billNo || '-'}`, typeLabel, 19, 'bold', 16, 26);
  addLeftText(bill.customerName || '-', 19, 'normal', 25);
  if (bill.spot) addLeftText(`ซุ้ม/จุด: ${bill.spot}`, 16, 'normal', 22);
  if (bill.ticketNumbers && bill.ticketNumbers.length) {
    addLeftText(`เลขตั๋ว: ${bill.ticketNumbers.join(', ')}`, 16, 'normal', 22);
  }
  const paidDateStr = bill.paidAt ? `${toLocalDateStr(bill.paidAt)} ${formatTimeTH(bill.paidAt)} น.` : '';
  if (paidDateStr) addLeftText(`ชำระ: ${paidDateStr}`, 16, 'normal', 22);
  addDash();

  // 3) Rods
  if (rodsDisplayCount > 0) {
    addLeftText('รายการคันเบ็ด', 18, 'bold', 25);
    rods.forEach((r) => {
      const qty = Number(r.qty) || 0;
      const amt = round2((Number(r.price) || 0) * qty);
      addRow(`${r.name || 'คันเบ็ด'} x${qty}`, formatCurrency(amt), 17, 'normal', 17, 25);
    });
    if (fishOnlyRodCount > 0) {
      addRow(`สิทธิ์ปลาฟรี x${fishOnlyRodCount} คัน`, '฿0', 17, 'normal', 17, 25);
    }
    addDash();
  }

  // 4) Orders
  if (orders.length > 0) {
    addLeftText('สินค้าเพิ่มเติม', 18, 'bold', 25);
    orders.forEach((o) => {
      const qty = Number(o.qty) || 0;
      const amt = round2((Number(o.price) || 0) * qty);
      addRow(`${o.name || 'สินค้า'} x${qty}`, formatCurrency(amt), 17, 'normal', 17, 25);
    });
    addDash();
  }

  // 5) Fish
  if (hasFish) {
    addRow(`ปลาชั่งออก (${fishKg.toFixed(2)} กก.)`, formatCurrency(fishTotal), 17, 'normal', 17, 25);
    addDash();
  }

  // 6) Totals
  if (rodTotal > 0) addRow('ค่าคันเบ็ด', formatCurrency(rodTotal), 17, 'normal', 17, 24);
  if (orderTotal > 0) addRow('ค่าสินค้าเพิ่มเติม', formatCurrency(orderTotal), 17, 'normal', 17, 24);
  if (fishTotal > 0) addRow('ค่าปลาชั่งออก', formatCurrency(fishTotal), 17, 'normal', 17, 24);
  if (discount > 0) addRow('ส่วนลด', `-${formatCurrency(discount)}`, 17, 'normal', 17, 24);
  y += 4;
  addRow('ยอดสุทธิ', formatCurrency(grandTotal), 24, 'bold', 28, 36);
  if (hasSplit && Number(bill.alreadyPaidAmount) > 0) {
    addRow('ชำระแล้วระหว่างวัน', formatCurrency(bill.alreadyPaidAmount), 16, 'normal', 16, 22);
    addRow('ชำระตอนปิดบิล', formatCurrency(bill.paidAtCheckout), 17, 'normal', 17, 24);
  }
  addDash();

  // 7) Payment
  addRow('ช่องทางชำระ', paymentMethodLabel(bill.paymentMethod || 'cash'), 17, 'normal', 17, 24);
  if (isCash) {
    addRow('รับเงินสด', formatCurrency(bill.cashReceived || 0), 17, 'normal', 17, 24);
    addRow('เงินทอน', formatCurrency(bill.change || 0), 18, 'normal', 19, 26);
  }
  y += 10;
  addCenterText('ขอบคุณที่ใช้บริการครับ', 17, 'normal', 26);
  y += 14;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Math.max(120, y);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawOps.forEach((fn) => fn(ctx));
  return canvas;
}

async function printThermalBillViaRawBT(bill) {
  if (!bill) return false;
  try {
    const canvas = await generateThermal58mmCanvas_(bill);
    if (!canvas) {
      if (typeof showToast === 'function') showToast('สร้างรูปใบเสร็จ 58mm ไม่สำเร็จ', 'error');
      return false;
    }
    const escPosBase64 = canvasToEscPosRasterBase64_(canvas);
    const a = document.createElement('a');
    a.href = 'rawbt:base64,' + escPosBase64;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { if (a.parentNode) a.parentNode.removeChild(a); }, 100);
    if (typeof showToast === 'function') showToast(`กำลังส่งใบเสร็จ #${bill.billNo || ''} ไปพิมพ์ 58mm`);
    return true;
  } catch (err) {
    console.warn('RawBT print error:', err);
    if (typeof showToast === 'function') showToast('ส่งพิมพ์เข้า RawBT ไม่สำเร็จ', 'error');
    return false;
  }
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
  if (isAutoPrintThermalEnabled()) {
    if (isAndroidDevice()) {
      printThermalBillViaRawBT(paid);
    } else if (typeof printReceiptModal === 'function') {
      setTimeout(() => printReceiptModal(), 250);
    }
  }
  ensureReceiptImageOnDrive(paid).then((rUrl) => {
    if (rUrl) saveState();
  });
}