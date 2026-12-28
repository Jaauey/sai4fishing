const API_VERSION = '2026-12-28.3';

function doGet() {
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
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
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
    'ลิงก์รูปมอบรางวัล', 'ตัวอย่างรูปมอบรางวัล', 'แจกให้ใคร'
  ];
  const colCount = headers.length;
  if (actSheet.getLastRow() === 0 || actSheet.getRange(1, 1).getValue() !== 'รหัสบิลกิจกรรม' || actSheet.getLastColumn() < colCount) {
    actSheet.getRange(1, 1, 1, colCount).setValues([headers])
      .setBackground('#6d28d9').setFontColor('#ffffff').setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
    actSheet.setRowHeight(1, 38);
    actSheet.setFrozenRows(1);
    const widths = [165, 100, 75, 145, 78, 70, 150, 95, 140, 105, 220, 105, 105, 105, 180, 175, 110, 175, 110, 140];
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
      handoverFormula,
      safeCell_(String(it.distributionType || 'แจกลูกค้า').trim() || 'แจกลูกค้า')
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

function appendDailyRodFishSnapshot_(ss, dateVal, rodFishItems) {
  const dKey = normalizeDateKey_(dateVal || '');
  const items = Array.isArray(rodFishItems) ? rodFishItems : [];
  if (!dKey || items.length === 0) return false;
  const sheet = ss.getSheetByName('รายละเอียดคันเบ็ดและปลา') || ss.insertSheet('รายละเอียดคันเบ็ดและปลา');
  const headers = ['วันที่', 'ประเภทรายการ', 'ชื่อรายการ', 'จำนวน/น้ำหนัก', 'หน่วย', 'ราคาขาย/หน่วย', 'ต้นทุน/หน่วย', 'มูลค่ายอดขาย', 'มูลค่าต้นทุน', 'มูลค่ากำไร'];
  if (sheet.getLastRow() === 0 || String(sheet.getRange(1, 1).getValue() || '').trim() !== 'วันที่') {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  // ลบแถวของวันเดียวกันก่อนบันทึกใหม่ (idempotent)
  if (sheet.getLastRow() > 1) {
    const existingDates = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    for (let r = existingDates.length - 1; r >= 0; r--) {
      if (normalizeDateKey_(existingDates[r][0]) === dKey) {
        sheet.deleteRow(r + 2);
      }
    }
  }
  const rows = items.map(function(it) {
    const qty = Number(it.qty) || 0;
    const uPrice = Number(it.unitPrice) || 0;
    const uCost = Number(it.unitCost) || 0;
    const sales = it.salesValue != null ? Number(it.salesValue) : Math.round(qty * uPrice * 100) / 100;
    const cost = it.costValue != null ? Number(it.costValue) : Math.round(qty * uCost * 100) / 100;
    const profit = Math.round((sales - cost) * 100) / 100;
    return [dKey, String(it.itemType || 'คันเบ็ด'), String(it.name || ''), qty, String(it.unit || 'คัน'), uPrice, uCost, sales, cost, profit];
  });
  if (rows.length > 0) {
    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rows.length, headers.length).setValues(rows);
    safeSetNumberFormat_(sheet.getRange(startRow, 1, rows.length, 1), '@');
    safeSetNumberFormat_(sheet.getRange(startRow, 4, rows.length, 1), '#,##0.00');
    safeSetNumberFormat_(sheet.getRange(startRow, 6, rows.length, 5), '#,##0.00');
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
  const c1 = String(sheet.getRange(1, 3).getValue() || '').replace(/\s+/g, '');
  if (c1 === 'เวลา') return true;
  // Safeguard against missing/overwritten 'เวลา' header so rows never shift left
  const sheetName = String(sheet.getName() || '');
  const lastCol = sheet.getLastColumn();
  if (sheetName === 'รายละเอียดบิล' && lastCol >= 21) return true;
  if (sheetName === 'บันทึกรายจ่าย' && lastCol >= 10) return true;
  if (sheetName === 'ประวัติชำระและสลิป' && lastCol >= 10) return true;
  const checkRows = Math.min(sheet.getLastRow() - 1, 15);
  if (checkRows > 0) {
    const cVals = sheet.getRange(2, 3, checkRows, 1).getValues();
    for (let i = 0; i < cVals.length; i++) {
      const v = String(cVals[i][0] || '').trim();
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(v)) return true;
    }
  }
  return false;
}

function colIndexToLetter_(idx0) {
  let n = Number(idx0);
  if (isNaN(n) || n < 0) return 'A';
  let letter = '';
  n = Math.floor(n) + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function getHeaderIndexMap_(sheet) {
  const map = {};
  if (!sheet || sheet.getLastRow() === 0) return map;
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return map;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  headers.forEach(function(h, i) {
    const key = String(h || '').replace(/\s+/g, '');
    if (key && map[key] === undefined) map[key] = i;
  });
  return map;
}

function buildRowByHeaders_(sheet, defaultHeaders, valueMap) {
  let headers = defaultHeaders;
  if (sheet && sheet.getLastRow() > 0 && sheet.getLastColumn() > 0) {
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function(h) {
      return String(h || '');
    });
  }
  const normalizedMap = {};
  Object.keys(valueMap || {}).forEach(function(k) {
    normalizedMap[String(k || '').replace(/\s+/g, '')] = valueMap[k];
  });
  return headers.map(function(h) {
    const key = String(h || '').replace(/\s+/g, '');
    return Object.prototype.hasOwnProperty.call(normalizedMap, key) ? normalizedMap[key] : '';
  });
}

function recalcDailySummary_(ss, dateVal) {
  const dKey = normalizeDateKey_(dateVal || '');
  if (!dKey) return null;
  const round2_ = function(n) { return Math.round((Number(n) || 0) * 100) / 100; };
  const summarySheet = ss.getSheetByName('สรุปยอดขายรายวัน') || ss.insertSheet('สรุปยอดขายรายวัน');
  const summaryHeaders = ['วันที่', 'จำนวนบิล', 'คันเบ็ดรวม', 'ปลาชั่งออก(กก.)', 'เงินสด', 'โอนเงิน/QR', 'อื่นๆ', 'รายรับรวม', 'ต้นทุนสินค้า', 'กำไรขั้นต้น(หักต้นทุน)', 'รายจ่ายรวม', 'กำไรสุทธิ', 'รายจ่ายประจำวัน', 'ลงทุน/ต่อเติมร้าน', 'ซื้อของมาขายเพิ่ม', 'กำไรจริงประจำวัน', 'ต้นทุนของแจกลูกค้า', 'ต้นทุนคนในร้านเบิก'];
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
        const rodMatches = rodsStr.match(/[x×]\s*(\d+)/g) || [];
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
      const cashM = pmStr.match(/เงินสด\s*฿?([\d,]+(?:\.\d+)?)/);
      const trM = pmStr.match(/โอน[^,]*?\s*฿?([\d,]+(?:\.\d+)?)/);
      const othM = pmStr.match(/อื่นๆ\s*฿?([\d,]+(?:\.\d+)?)/);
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
  const formulaRow = [
    '=IF(A' + targetRow + '="","",COUNTIF(\'รายละเอียดบิล\'!$B$2:$B,A' + targetRow + '))',
    '=IF(A' + targetRow + '="","",IFERROR(SUM(MAP(\'รายละเอียดบิล\'!$B$2:$B,\'รายละเอียดบิล\'!$G$2:$G,\'รายละเอียดบิล\'!$H$2:$H,LAMBDA(d,t,r,IF(AND(d=A' + targetRow + ',t<>"ไม่เปิดบิล/ชั่งปลาออก",r<>""),SUM(ARRAYFORMULA(IFERROR(VALUE(REGEXEXTRACT(SPLIT(TO_TEXT(r),","),"x\\s*(\\d+)")),0))),0)))),0))',
    '=IF(A' + targetRow + '="","",SUMIF(\'รายละเอียดบิล\'!$B$2:$B,A' + targetRow + ',\'รายละเอียดบิล\'!$J$2:$J))',
    '=IF(A' + targetRow + '="","",SUMIFS(\'ประวัติชำระและสลิป\'!$H$2:$H,\'ประวัติชำระและสลิป\'!$B$2:$B,A' + targetRow + ',\'ประวัติชำระและสลิป\'!$G$2:$G,"*เงินสด*"))',
    '=IF(A' + targetRow + '="","",SUMIFS(\'ประวัติชำระและสลิป\'!$H$2:$H,\'ประวัติชำระและสลิป\'!$B$2:$B,A' + targetRow + ',\'ประวัติชำระและสลิป\'!$G$2:$G,"*โอน*"))',
    '=IF(A' + targetRow + '="","",SUMIFS(\'ประวัติชำระและสลิป\'!$H$2:$H,\'ประวัติชำระและสลิป\'!$B$2:$B,A' + targetRow + ',\'ประวัติชำระและสลิป\'!$G$2:$G,"<>*เงินสด*",\'ประวัติชำระและสลิป\'!$G$2:$G,"<>*โอน*",\'ประวัติชำระและสลิป\'!$G$2:$G,"<>"))',
    '=IF(A' + targetRow + '="","",SUMIF(\'รายละเอียดบิล\'!$B$2:$B,A' + targetRow + ',\'รายละเอียดบิล\'!$M$2:$M))',
    '=IF(A' + targetRow + '="","",SUMIF(\'รายละเอียดบิล\'!$B$2:$B,A' + targetRow + ',\'รายละเอียดบิล\'!$N$2:$N))',
    '=IF(A' + targetRow + '="","",H' + targetRow + '-I' + targetRow + ')',
    '=IF(A' + targetRow + '="","",SUMIF(\'บันทึกรายจ่าย\'!$B$2:$B,A' + targetRow + ',\'บันทึกรายจ่าย\'!$F$2:$F))',
    '=IF(A' + targetRow + '="","",J' + targetRow + '-K' + targetRow + ')',
    '=IF(A' + targetRow + '="","",K' + targetRow + '-N' + targetRow + '-O' + targetRow + ')',
    '=IF(A' + targetRow + '="","",SUMIFS(\'บันทึกรายจ่าย\'!$F$2:$F,\'บันทึกรายจ่าย\'!$B$2:$B,A' + targetRow + ',\'บันทึกรายจ่าย\'!$K$2:$K,"ลงทุน/ต่อเติมร้าน"))',
    '=IF(A' + targetRow + '="","",SUMIFS(\'บันทึกรายจ่าย\'!$F$2:$F,\'บันทึกรายจ่าย\'!$B$2:$B,A' + targetRow + ',\'บันทึกรายจ่าย\'!$K$2:$K,"ซื้อของมาขายเพิ่ม"))',
    '=IF(A' + targetRow + '="","",J' + targetRow + '-M' + targetRow + ')',
    '=IF(A' + targetRow + '="","",SUMIFS(\'ประวัติกิจกรรม\'!$M$2:$M,\'ประวัติกิจกรรม\'!$B$2:$B,A' + targetRow + ',\'ประวัติกิจกรรม\'!$N$2:$N,"ใช้งานอยู่",\'ประวัติกิจกรรม\'!$T$2:$T,"แจกลูกค้า"))',
    '=IF(A' + targetRow + '="","",SUMIFS(\'ประวัติกิจกรรม\'!$M$2:$M,\'ประวัติกิจกรรม\'!$B$2:$B,A' + targetRow + ',\'ประวัติกิจกรรม\'!$N$2:$N,"ใช้งานอยู่",\'ประวัติกิจกรรม\'!$T$2:$T,"คนในร้านเบิกใช้"))'
  ];
  // Never overwrite any cell in B:R that already contains a formula
  const existingFormulas = summarySheet.getRange(targetRow, 2, 1, formulaRow.length).getFormulas()[0];
  let hasMissingFormula = false;
  const mergedFormulas = formulaRow.map(function(f, idx) {
    const cur = String(existingFormulas[idx] || '').trim();
    if (cur) return cur;
    hasMissingFormula = true;
    return f;
  });
  if (hasMissingFormula) {
    summarySheet.getRange(targetRow, 2, 1, mergedFormulas.length).setFormulas([mergedFormulas]);
  }
  formatSheetAsTable_(summarySheet, summaryHeaders, { headerBg: '#14532d', weightCols: [4], currencyCols: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18] });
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
    if (action !== 'ping' && action !== 'close_pond' && action !== 'save_state' && action !== 'load_state' && action !== 'upload_image' && action !== 'daily_kpi' && action !== 'sync_stock' && action !== 'load_stock' && action !== 'load_history' && action !== 'expense' && action !== 'delete_bill' && action !== 'cost_profit_report') {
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
      const mimeMatch = b64.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,/i);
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
      const rawName = String(data.fileName || ('img_' + Date.now() + '.jpg')).replace(/[\\/\r\n\t:*?"<>|]/g, '_').slice(0, 120);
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
      let dailyExpenses = 0;
      let capexExpenses = 0;
      let restockExpenses = 0;
      let expenseCount = 0;
      let allExpensesTotal = 0;
      let allExpenseCount = 0;
      const expenseIds = [];
      const allExpenseIds = [];
      const seenExpIds = {};
      const seenAllExpIds = {};

      if (expSheetRef && expSheetRef.getLastRow() > 1) {
        const eLastCol = Math.max(6, expSheetRef.getLastColumn());
        const eHeaders = expSheetRef.getRange(1, 1, 1, eLastCol).getValues()[0].map(function(h) { return String(h || '').replace(/\s+/g, ''); });
        const eOff = sheetHasTimeCol_(expSheetRef) ? 1 : 0;
        const amtIdxHeader = eHeaders.indexOf('จำนวนเงิน');
        const dateIdxHeader = eHeaders.indexOf('วันที่จ่าย');
        const groupIdxHeader = eHeaders.indexOf('กลุ่มรายจ่าย');
        const amtIdx = amtIdxHeader !== -1 ? amtIdxHeader : (4 + eOff);
        const dateIdx = dateIdxHeader !== -1 ? dateIdxHeader : 1;
        const groupIdx = groupIdxHeader !== -1 ? groupIdxHeader : -1;
        const maxExpCol = Math.max(amtIdx + 1, dateIdx + 1, groupIdx !== -1 ? groupIdx + 1 : 0);
        const eRows = expSheetRef.getRange(2, 1, expSheetRef.getLastRow() - 1, maxExpCol).getValues();
        eRows.forEach(function(er) {
          const eId = String(er[0] || '').trim();
          const amtRaw = er[amtIdx];
          const amt = typeof amtRaw === 'number' ? amtRaw : (Number(String(amtRaw || '').replace(/[฿,\s]/g, '')) || 0);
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
          const eGroup = groupIdx !== -1 ? String(er[groupIdx] || '').trim() : '';
          if (eGroup === 'ลงทุน/ต่อเติมร้าน') {
            capexExpenses += amt;
          } else if (eGroup === 'ซื้อของมาขายเพิ่ม') {
            restockExpenses += amt;
          } else {
            dailyExpenses += amt;
          }
        });
      }

      totalSales = round2_(totalSales);
      totalCost = round2_(totalCost);
      totalExpenses = round2_(totalExpenses);
      dailyExpenses = round2_(dailyExpenses);
      capexExpenses = round2_(capexExpenses);
      restockExpenses = round2_(restockExpenses);
      allExpensesTotal = round2_(allExpensesTotal);
      const netCash = round2_(totalSales - totalExpenses);
      const netProfit = round2_(totalSales - totalCost - totalExpenses);
      const realProfit = round2_(totalSales - totalCost - dailyExpenses);
      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        apiVersion: API_VERSION,
        date: targetDate,
        billCount: billCount,
        totalSales: totalSales,
        totalCost: totalCost,
        expenseCount: expenseCount,
        totalExpenses: totalExpenses,
        dailyExpenses: dailyExpenses,
        capexExpenses: capexExpenses,
        restockExpenses: restockExpenses,
        allExpenseCount: allExpenseCount,
        allExpensesTotal: allExpensesTotal,
        netCash: netCash,
        netProfit: netProfit,
        realProfit: realProfit,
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
        const cleaned = String(v).replace(/[฿,\s]/g, '');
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
        const sColCount = Math.max(12, Math.min(18, summarySheet.getLastColumn()));
        const sRows = summarySheet.getRange(2, 1, summarySheet.getLastRow() - 1, sColCount).getValues();
        for (let j = sRows.length - 1; j >= 0; j--) {
          const s = sRows[j];
          const sDate = normalizeDateKey_(s[0]);
          if (targetDate && sDate !== targetDate) continue;
          const hasExt = sColCount >= 16 && s[12] !== '' && s[12] !== null && s[12] !== undefined;
          const totalExpVal = Number(s[10]) || 0;
          const grossVal = Number(s[9]) || 0;
          const dailyExpVal = hasExt ? (Number(s[12]) || 0) : totalExpVal;
          const capexVal = sColCount >= 14 ? (Number(s[13]) || 0) : 0;
          const restockVal = sColCount >= 15 ? (Number(s[14]) || 0) : 0;
          const realProfitVal = hasExt ? (Number(s[15]) || 0) : (grossVal - dailyExpVal);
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
            grossProfit: grossVal,
            totalExpenses: totalExpVal,
            netProfit: Number(s[11]) || 0,
            dailyExpenses: dailyExpVal,
            capexExpenses: capexVal,
            restockExpenses: restockVal,
            realProfit: realProfitVal,
            promoGiftCost: sColCount >= 17 ? (Number(s[16]) || 0) : 0,
            internalUseCost: sColCount >= 18 ? (Number(s[17]) || 0) : 0
          });
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ ok: true, apiVersion: API_VERSION, date: targetDate, bills: bills, summaries: summaries })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'cost_profit_report') {
      const startDate = normalizeDateKey_(data.startDate || '');
      const endDate = normalizeDateKey_(data.endDate || '');
      const rodFishSheet = ss.getSheetByName('รายละเอียดคันเบ็ดและปลา');
      const expSheet = ss.getSheetByName('บันทึกรายจ่าย');
      const inRange_ = function(dk) {
        if (!dk) return false;
        if (startDate && dk < startDate) return false;
        if (endDate && dk > endDate) return false;
        return true;
      };

      const billsSheet = ss.getSheetByName('รายละเอียดบิล');
      const stockSheet = ss.getSheetByName('สต๊อกสินค้า');
      const summarySheet = ss.getSheetByName('สรุปยอดขายรายวัน');

      const bills = [];
      if (billsSheet && billsSheet.getLastRow() > 1) {
        const bOff = sheetHasTimeCol_(billsSheet) ? 1 : 0;
        const bCols = Math.max(14 + bOff, Math.min(18 + bOff, billsSheet.getLastColumn()));
        const bRows = billsSheet.getRange(2, 1, billsSheet.getLastRow() - 1, bCols).getValues();
        for (let i = 0; i < bRows.length; i++) {
          const r = bRows[i];
          const dk = normalizeDateKey_(r[1]);
          if (!inRange_(dk)) continue;
          bills.push({
            date: dk,
            type: String(r[5 + bOff] || ''),
            rodsText: String(r[6 + bOff] || ''),
            fishWeightKg: Number(r[8 + bOff]) || 0,
            fishTotal: Number(r[9 + bOff]) || 0,
            discount: Number(r[10 + bOff]) || 0,
            grandTotal: Number(r[11 + bOff]) || 0,
            orderCost: Number(r[12 + bOff]) || 0
          });
        }
      }

      const stockRows = [];
      if (stockSheet && stockSheet.getLastRow() > 1) {
        const stCols = Math.min(16, stockSheet.getLastColumn());
        const stRows = stockSheet.getRange(2, 1, stockSheet.getLastRow() - 1, stCols).getValues();
        for (let j = 0; j < stRows.length; j++) {
          const s = stRows[j];
          const dk = normalizeDateKey_(s[0]);
          if (!inRange_(dk)) continue;
          if (stCols >= 16) {
            stockRows.push({
              date: dk,
              category: String(s[1] || '').trim(),
              name: String(s[2] || '').trim(),
              unit: String(s[3] || '').trim(),
              soldQty: Number(s[6]) || 0,
              unitCost: Number(s[10]) || 0,
              unitPrice: Number(s[11]) || 0,
              salesValue: Number(s[13]) || 0,
              costValue: Number(s[14]) || 0,
              profitValue: Number(s[15]) || 0
            });
          } else {
            const sold = Number(s[5]) || 0;
            stockRows.push({
              date: dk,
              category: String(s[1] || '').trim(),
              name: String(s[2] || '').trim(),
              unit: String(s[3] || '').trim(),
              soldQty: sold,
              unitCost: 0,
              unitPrice: 0,
              salesValue: 0,
              costValue: 0,
              profitValue: 0
            });
          }
        }
      }

      const availableDatesSet = {};
      let promoCost = 0;
      let internalCost = 0;
      if (summarySheet && summarySheet.getLastRow() > 1) {
        const smCols = Math.min(18, summarySheet.getLastColumn());
        const smRows = summarySheet.getRange(2, 1, summarySheet.getLastRow() - 1, smCols).getValues();
        for (let k = 0; k < smRows.length; k++) {
          const sm = smRows[k];
          const dk = normalizeDateKey_(sm[0]);
          if (!dk) continue;
          availableDatesSet[dk] = true;
          if (!inRange_(dk)) continue;
          if (smCols >= 17) promoCost += Number(sm[16]) || 0;
          if (smCols >= 18) internalCost += Number(sm[17]) || 0;
        }
      }

      const rodFishRows = [];
      if (rodFishSheet && rodFishSheet.getLastRow() > 1) {
        const rfCols = Math.min(10, rodFishSheet.getLastColumn());
        const rfRows = rodFishSheet.getRange(2, 1, rodFishSheet.getLastRow() - 1, rfCols).getValues();
        for (let m = 0; m < rfRows.length; m++) {
          const rf = rfRows[m];
          const dk = normalizeDateKey_(rf[0]);
          if (!inRange_(dk)) continue;
          rodFishRows.push({
            date: dk,
            itemType: String(rf[1] || '').trim(),
            name: String(rf[2] || '').trim(),
            qty: Number(rf[3]) || 0,
            unit: String(rf[4] || '').trim(),
            unitPrice: Number(rf[5]) || 0,
            unitCost: Number(rf[6]) || 0,
            salesValue: Number(rf[7]) || 0,
            costValue: Number(rf[8]) || 0,
            profitValue: Number(rf[9]) || 0
          });
        }
      }

      const classifyRestockKey_ = function(cat) {
        const c = String(cat || '').trim();
        if (c === 'ลงปลาเพิ่ม' || c.indexOf('ลงปลา') !== -1) return 'fish';
        if (c === 'ซื้อเครื่องดื่มมาขาย' || c.indexOf('เครื่องดื่ม') !== -1) return 'drinks';
        if (c === 'ซื้อเหยื่อตกปลามาขาย' || c.indexOf('เหยื่อ') !== -1) return 'bait';
        if (c === 'ซื้ออุปกรณ์ตกปลามาขาย' || c.indexOf('อุปกรณ์ตกปลา') !== -1) return 'gear';
        return '';
      };
      const restockExpenses = [];
      const restockDatesByCategory = {};
      if (expSheet && expSheet.getLastRow() > 1) {
        const eCols = Math.min(11, expSheet.getLastColumn());
        const eRows = expSheet.getRange(2, 1, expSheet.getLastRow() - 1, eCols).getValues();
        for (let ei = 0; ei < eRows.length; ei++) {
          const er = eRows[ei];
          const dk = normalizeDateKey_(er[1]);
          if (!dk) continue;
          const cat = String(er[3] || '').trim();
          const item = String(er[4] || '').trim();
          const amt = Number(er[5]) || 0;
          const grp = eCols >= 11 ? String(er[10] || '').trim() : '';
          const rKey = classifyRestockKey_(cat);
          const isLockedMatch = (cat === 'ลงปลาเพิ่ม' || cat === 'ซื้อเครื่องดื่มมาขาย' || cat === 'ซื้อเหยื่อตกปลามาขาย' || cat === 'ซื้ออุปกรณ์ตกปลามาขาย');
          if (!isLockedMatch && grp !== 'ซื้อของมาขายเพิ่ม') continue;
          if (!rKey) continue;
          if (!restockDatesByCategory[dk]) restockDatesByCategory[dk] = [];
          if (restockDatesByCategory[dk].indexOf(rKey) === -1) restockDatesByCategory[dk].push(rKey);
          if (!inRange_(dk)) continue;
          restockExpenses.push({ date: dk, category: cat, restockKey: rKey, item: item, amount: amt, group: grp });
        }
      }

      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        apiVersion: API_VERSION,
        startDate: startDate,
        endDate: endDate,
        availableDates: Object.keys(availableDatesSet).sort(),
        bills: bills,
        stockRows: stockRows,
        rodFishRows: rodFishRows,
        restockExpenses: restockExpenses,
        restockDatesByCategory: restockDatesByCategory,
        summaryTotals: {
          promoCost: Math.round(promoCost * 100) / 100,
          internalCost: Math.round(internalCost * 100) / 100
        }
      })).setMimeType(ContentService.MimeType.JSON);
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
          ? ['รหัสรายจ่าย', 'วันที่จ่าย', 'เวลา', 'หมวดหมู่', 'รายการ/ร้านค้า', 'จำนวนเงิน', 'ช่องทางจ่าย', 'หมายเหตุ', 'ลิงก์ภาพบิล', 'ตัวอย่างภาพบิล', 'กลุ่มรายจ่าย']
          : ['รหัสรายจ่าย', 'วันที่จ่าย', 'หมวดหมู่', 'รายการ/ร้านค้า', 'จำนวนเงิน', 'ช่องทางจ่าย', 'หมายเหตุ', 'ลิงก์ภาพบิล', 'ตัวอย่างภาพบิล', 'กลุ่มรายจ่าย'];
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
        const expHeaderMap = getHeaderIndexMap_(expSheet);
        const imgColIdx = expHeaderMap['ลิงก์ภาพบิล'] !== undefined ? expHeaderMap['ลิงก์ภาพบิล'] : (expHasTime ? 8 : 7);
        const imgColLetter = colIndexToLetter_(imgColIdx);
        const imageFormula = thumbUrl ? ('=IMAGE(' + imgColLetter + nextRow + ')') : '';
        const rawExpGroup = String(exp.expenseGroup || 'รายจ่ายประจำวัน').trim();
        const allowedExpGroups = ['รายจ่ายประจำวัน', 'ลงทุน/ต่อเติมร้าน', 'ซื้อของมาขายเพิ่ม'];
        const expGroupVal = allowedExpGroups.indexOf(rawExpGroup) >= 0 ? rawExpGroup : 'รายจ่ายประจำวัน';
        const expValueMap = {
          'รหัสรายจ่าย': safeCell_(expId),
          'วันที่จ่าย': String(exp.date || ''),
          'เวลา': safeCell_(String(exp.time || '')),
          'หมวดหมู่': safeCell_(exp.category || ''),
          'รายการ/ร้านค้า': safeCell_(exp.title || ''),
          'จำนวนเงิน': exp.amount || 0,
          'ช่องทางจ่าย': safeCell_(exp.paymentMethodLabel || ''),
          'หมายเหตุ': safeCell_(exp.note || ''),
          'ลิงก์ภาพบิล': thumbUrl,
          'ตัวอย่างภาพบิล': imageFormula,
          'กลุ่มรายจ่าย': safeCell_(expGroupVal)
        };
        const expRow = buildRowByHeaders_(expSheet, expHeaders, expValueMap);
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
      } else if (bHasTime) {
        const curC1 = String(billsSheet.getRange(1, 3).getValue() || '').replace(/\s+/g, '');
        if (curC1 !== 'เวลา' || billsSheet.getLastColumn() < billsHeaders.length) {
          billsSheet.getRange(1, 1, 1, billsHeaders.length).setValues([billsHeaders]);
        }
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
      const rodFishSaved = appendDailyRodFishSnapshot_(ss, dateVal, data.rodFishSnapshot);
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
}