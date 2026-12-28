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
  if (categoryManagerMode === 'expense' && typeof ensureLockedExpenseCategories === 'function') {
    ensureLockedExpenseCategories(appState);
  }
  const cats = getActiveCategoryArray() || [];
  document.getElementById('cat-manage-list').innerHTML = cats.map((c, i) => {
    const isLocked = categoryManagerMode === 'expense' && typeof isLockedExpenseCategory === 'function' && isLockedExpenseCategory(c);
    if (isLocked) {
      return `
      <div class="flex items-center gap-1.5 bg-slate-50 rounded-lg px-2 py-1 border border-slate-200">
        <span class="text-xs font-bold text-slate-700 flex-1 min-w-0 truncate">🔒 ${escapeHtml(c)}</span>
        <span class="px-2 py-1 rounded-md bg-slate-200 text-slate-600 text-[11px] font-bold shrink-0">ล็อกตาม KPI</span>
      </div>`;
    }
    return `
    <div class="flex items-center gap-1.5">
      <input id="cat-edit-${i}" type="text" value="${escapeHtml(c)}" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs" />
      <button type="button" onclick="renameCategory(${i})" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer shrink-0">บันทึก</button>
      <button type="button" onclick="deleteCategory(${i})" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer shrink-0">ลบ</button>
    </div>`;
  }).join('');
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
  if (categoryManagerMode === 'expense' && typeof isLockedExpenseCategory === 'function' && isLockedExpenseCategory(oldName)) { showToast('หมวดหมู่นี้ถูกล็อกตาม KPI ไม่สามารถแก้ไขได้', 'error'); return; }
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
  if (categoryManagerMode === 'expense' && typeof isLockedExpenseCategory === 'function' && isLockedExpenseCategory(targetName)) { showToast('หมวดหมู่นี้ถูกล็อกตาม KPI ไม่สามารถลบได้', 'error'); return; }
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