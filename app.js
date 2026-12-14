const AUTH_KEY = 'kaswarga_auth_v1';
const STORAGE_PREFIX = 'kaswarga_data_';

const defaultState = {
  settings: {
    orgName: 'Kas Lingkungan RT 01',
    period: 'Desember 2026',
    iuranAmount: 25000
  },
  transactions: [
    {
      id: 'tx-init-1',
      type: 'in',
      desc: 'Saldo Awal Kas Bulan Lalu',
      amount: 450000,
      date: new Date().toISOString().slice(0, 10),
      linkedWargaId: null
    }
  ],
  warga: [
    { id: 'w-1', name: 'Bpk. Hendra (No. 01)', paid: false },
    { id: 'w-2', name: 'Bpk. Sutrisno (No. 02)', paid: false },
    { id: 'w-3', name: 'Ibu Ratna (No. 03)', paid: false }
  ]
};

let currentSession = null;
let state = structuredClone(defaultState);

function normalizeUserId(raw) {
  return String(raw || '').trim().toLowerCase();
}

function getAuthStore() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY)) || { accounts: {}, activeSession: null };
  } catch {
    return { accounts: {}, activeSession: null };
  }
}

function saveAuthStore(store) {
  localStorage.setItem(AUTH_KEY, JSON.stringify(store));
}

function getStorageKeyForUser(userId) {
  return STORAGE_PREFIX + (userId || 'default');
}

function loadUserData(userId) {
  try {
    const raw = localStorage.getItem(getStorageKeyForUser(userId));
    if (raw) return JSON.parse(raw);

    const legacyRaw = localStorage.getItem('kaswarga_lite_v1');
    if (legacyRaw) return JSON.parse(legacyRaw);

    return structuredClone(defaultState);
  } catch {
    return structuredClone(defaultState);
  }
}

function saveState() {
  if (!currentSession || currentSession.role !== 'admin') return;
  localStorage.setItem(getStorageKeyForUser(currentSession.userId), JSON.stringify(state));
  renderAll();
}

function formatRupiah(num) {
  return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 2500);
}

function enterDashboard(session) {
  currentSession = session;
  state = loadUserData(session.userId);

  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('mainAppView').classList.remove('hidden');

  const isAdmin = session.role === 'admin';
  document.getElementById('roleBadge').textContent = isAdmin
    ? `PENGURUS • ${session.displayId}`
    : 'MODE WARGA (CEK IURAN)';

  document.querySelectorAll('.admin-only').forEach(el => {
    if (isAdmin) el.classList.remove('hidden');
    else el.classList.add('hidden');
  });

  renderAll();
}

function logoutDashboard() {
  const store = getAuthStore();
  store.activeSession = null;
  saveAuthStore(store);

  currentSession = null;
  document.getElementById('mainAppView').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
  document.getElementById('loginPin').value = '';
  showToast('Berhasil keluar dari akun');
}

function renderHeaderAndBalance() {
  document.getElementById('headerOrgName').textContent = state.settings.orgName;
  document.getElementById('headerPeriod').textContent = `Periode: ${state.settings.period}`;
  document.getElementById('iuranRateInfo').textContent =
    `Iuran wajib: ${formatRupiah(state.settings.iuranAmount)} / warga`;

  let income = 0;
  let expense = 0;
  state.transactions.forEach(tx => {
    if (tx.type === 'in') income += Number(tx.amount);
    else expense += Number(tx.amount);
  });

  document.getElementById('totalIncome').textContent = formatRupiah(income);
  document.getElementById('totalExpense').textContent = formatRupiah(expense);
  document.getElementById('totalBalance').textContent = formatRupiah(income - expense);
}

function renderTransactions() {
  const listEl = document.getElementById('txList');
  const filter = document.getElementById('filterTxType').value;
  const isAdmin = currentSession && currentSession.role === 'admin';

  const filtered = state.transactions
    .filter(tx => filter === 'all' || tx.type === filter)
    .slice()
    .reverse();

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="card hint-text" style="text-align:center">Belum ada catatan transaksi.</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(tx => {
      const sign = tx.type === 'in' ? '+' : '-';
      const cls = tx.type === 'in' ? 'amount-in' : 'amount-out';
      const delBtn = isAdmin
        ? `<button class="btn-del" onclick="deleteTransaction('${tx.id}')" title="Hapus">🗑️</button>`
        : '';
      return `
        <div class="list-item">
          <div class="item-info">
            <h3>${escapeHtml(tx.desc)}</h3>
            <span>${tx.date}${tx.linkedWargaId ? ' • Otomatis dari Ceklis Iuran' : ''}</span>
          </div>
          <div class="item-right">
            <span class="${cls}">${sign} ${formatRupiah(tx.amount)}</span>
            ${delBtn}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderWarga() {
  const listEl = document.getElementById('wargaList');
  const isAdmin = currentSession && currentSession.role === 'admin';
  const paidCount = state.warga.filter(w => w.paid).length;
  document.getElementById('iuranProgressText').textContent = `${paidCount} / ${state.warga.length} Lunas`;

  if (state.warga.length === 0) {
    listEl.innerHTML = `<div class="card hint-text" style="text-align:center">Belum ada daftar warga.</div>`;
    return;
  }

  listEl.innerHTML = state.warga
    .map(w => {
      const actionHtml = isAdmin
        ? `
          <button class="btn-check-iuran ${w.paid ? 'paid' : ''}" onclick="toggleWargaPaid('${w.id}')">
            ${w.paid ? '✓ Lunas' : 'Tandai Lunas'}
          </button>
          <button class="btn-del" onclick="deleteWarga('${w.id}')" title="Hapus Warga">✕</button>
        `
        : `<span class="status-badge-readonly ${w.paid ? 'paid' : ''}">${w.paid ? '✓ Lunas' : 'Belum Bayar'}</span>`;

      return `
        <div class="list-item">
          <div class="item-info">
            <h3>${escapeHtml(w.name)}</h3>
            <span>${w.paid ? 'Sudah bayar periode ini' : 'Belum bayar'}</span>
          </div>
          <div class="item-right">
            ${actionHtml}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderWhatsAppReport() {
  let income = 0;
  let expense = 0;
  state.transactions.forEach(tx => {
    if (tx.type === 'in') income += Number(tx.amount);
    else expense += Number(tx.amount);
  });
  const balance = income - expense;

  const recentOut = state.transactions
    .filter(tx => tx.type === 'out')
    .map(tx => `- ${tx.desc}: ${formatRupiah(tx.amount)}`)
    .join('\n');

  const paidWarga = state.warga.filter(w => w.paid).map(w => w.name);
  const unpaidWarga = state.warga.filter(w => !w.paid).map(w => w.name);

  const report = [
    `*LAPORAN KEUANGAN ${state.settings.orgName.toUpperCase()}*`,
    `Periode: ${state.settings.period}`,
    `--------------------------------`,
    `📥 Total Pemasukan : ${formatRupiah(income)}`,
    `📤 Total Pengeluaran: ${formatRupiah(expense)}`,
    `💰 *SALDO AKHIR KAS : ${formatRupiah(balance)}*`,
    ``,
    `*Rincian Pengeluaran:*`,
    recentOut || `- Tidak ada pengeluaran`,
    ``,
    `*Rekap Iuran Warga (${paidWarga.length}/${state.warga.length} Lunas):*`,
    `✅ Sudah Lunas: ${paidWarga.length ? paidWarga.join(', ') : '-'}`,
    `⏳ Belum Lunas: ${unpaidWarga.length ? unpaidWarga.join(', ') : 'Semua sudah lunas!'}`,
    `--------------------------------`,
    `_Dicatat otomatis via KasWarga Lite_`
  ].join('\n');

  document.getElementById('waReportOutput').value = report;
}

function renderAll() {
  renderHeaderAndBalance();
  renderTransactions();
  renderWarga();
  renderWhatsAppReport();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

window.deleteTransaction = function (id) {
  const tx = state.transactions.find(t => t.id === id);
  if (tx && tx.linkedWargaId) {
    const w = state.warga.find(item => item.id === tx.linkedWargaId);
    if (w) w.paid = false;
  }
  state.transactions = state.transactions.filter(t => t.id !== id);
  saveState();
  showToast('Transaksi dihapus & disimpan');
};

window.toggleWargaPaid = function (wargaId) {
  const w = state.warga.find(item => item.id === wargaId);
  if (!w) return;

  w.paid = !w.paid;
  if (w.paid) {
    state.transactions.push({
      id: 'tx-' + Date.now(),
      type: 'in',
      desc: `Iuran ${state.settings.period} - ${w.name}`,
      amount: Number(state.settings.iuranAmount),
      date: new Date().toISOString().slice(0, 10),
      linkedWargaId: w.id
    });
    showToast(`${w.name} ditandai Lunas`);
  } else {
    state.transactions = state.transactions.filter(t => t.linkedWargaId !== w.id);
    showToast(`Status lunas ${w.name} dibatalkan`);
  }
  saveState();
};

window.deleteWarga = function (wargaId) {
  state.warga = state.warga.filter(w => w.id !== wargaId);
  saveState();
  showToast('Nama warga dihapus');
};

function initInteractiveBanner() {
  const slides = document.querySelectorAll('#bannerSlides .banner-slide');
  const dots = document.querySelectorAll('#bannerDots .dot');
  const bannerEl = document.getElementById('loginHeroBanner');
  if (!slides.length || !bannerEl) return;

  let currentSlide = 0;
  let autoTimer = null;
  let touchStartX = 0;

  const store = getAuthStore();
  const userIds = Object.keys(store.accounts);
  if (userIds.length > 0) {
    const previewData = loadUserData(userIds[0]);
    const paidCount = previewData.warga.filter(w => w.paid).length;
    const liveInfo = document.getElementById('bannerLiveInfo');
    if (liveInfo) {
      liveInfo.textContent = `${previewData.settings.orgName} • ${paidCount}/${previewData.warga.length} warga tercatat lunas.`;
    }
  }

  const slidesTrack = document.getElementById('bannerSlides');

  function showSlide(index) {
    currentSlide = (index + slides.length) % slides.length;
    if (slidesTrack) {
      slidesTrack.style.transform = `translateX(-${currentSlide * 100}%)`;
    }
    slides.forEach((s, i) => s.classList.toggle('active', i === currentSlide));
    dots.forEach((d, i) => d.classList.toggle('active', i === currentSlide));
  }

  function resetAutoPlay() {
    clearInterval(autoTimer);
    autoTimer = setInterval(() => showSlide(currentSlide + 1), 4200);
  }

  dots.forEach(dot => {
    dot.addEventListener('click', () => {
      showSlide(Number(dot.dataset.slide));
      resetAutoPlay();
    });
  });

  const tapBalai = document.getElementById('btnTapBalai');
  if (tapBalai) {
    tapBalai.addEventListener('click', () => {
      showSlide(1);
      resetAutoPlay();
    });
  }

  bannerEl.addEventListener('touchstart', e => {
    touchStartX = e.changedTouches[0].screenX;
  }, { passive: true });

  bannerEl.addEventListener('touchend', e => {
    const diff = e.changedTouches[0].screenX - touchStartX;
    if (Math.abs(diff) > 40) {
      showSlide(diff < 0 ? currentSlide + 1 : currentSlide - 1);
      resetAutoPlay();
    }
  }, { passive: true });

  const demoBtn = document.getElementById('btnBannerDemoCheck');
  if (demoBtn) {
    let demoPaid = false;
    demoBtn.addEventListener('click', () => {
      demoPaid = !demoPaid;
      demoBtn.classList.toggle('demo-paid', demoPaid);
      demoBtn.textContent = demoPaid
        ? '✓ Simulasi: Lunas (+Rp 25.000 masuk kas)'
        : 'Coba Ketuk Simulasi: Belum Lunas';
    });
  }

  resetAutoPlay();
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('txDate').value = new Date().toISOString().slice(0, 10);
  initInteractiveBanner();

  const store = getAuthStore();
  const savedIds = Object.keys(store.accounts);
  if (savedIds.length > 0) {
    document.getElementById('loginPhone').value = store.accounts[savedIds[0]].displayId || savedIds[0];
  }

  if (store.activeSession) {
    enterDashboard(store.activeSession);
  }

  document.getElementById('btnTogglePin').addEventListener('click', () => {
    const pinInput = document.getElementById('loginPin');
    pinInput.type = pinInput.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('btnResetPinHint').addEventListener('click', () => {
    showToast('Masukkan ID/Nomor baru untuk membuat akun & PIN baru');
  });

  document.getElementById('loginForm').addEventListener('submit', e => {
    e.preventDefault();
    const rawInput = document.getElementById('loginPhone').value.trim();
    const userId = normalizeUserId(rawInput);
    const pin = document.getElementById('loginPin').value.trim();
    const remember = document.getElementById('loginRemember').checked;

    if (userId.length < 3) {
      showToast('Masukkan Nomor WA atau ID Pengurus minimal 3 karakter');
      return;
    }
    if (!/^\d{6}$/.test(pin)) {
      showToast('PIN harus terdiri dari 6 digit angka');
      return;
    }

    const authStore = getAuthStore();
    if (!authStore.accounts[userId]) {
      authStore.accounts[userId] = {
        displayId: rawInput,
        pin,
        createdAt: new Date().toISOString()
      };
      showToast('Akun pengurus baru terdaftar & login berhasil!');
    } else if (authStore.accounts[userId].pin !== pin) {
      showToast('PIN salah! Silakan periksa kembali');
      return;
    } else {
      showToast('Selamat datang kembali, Pengurus!');
    }

    const session = { role: 'admin', userId, displayId: rawInput };
    authStore.activeSession = remember ? session : null;
    saveAuthStore(authStore);

    enterDashboard(session);
  });

  document.getElementById('btnWargaView').addEventListener('click', () => {
    const authStore = getAuthStore();
    const userIds = Object.keys(authStore.accounts);
    const targetId = userIds[0] || 'default';
    enterDashboard({ role: 'warga', userId: targetId, displayId: 'Warga' });
    showToast('Masuk dalam Mode Cek Warga (Hanya Lihat)');
  });

  document.getElementById('btnLogout').addEventListener('click', logoutDashboard);

  document.getElementById('txForm').addEventListener('submit', e => {
    e.preventDefault();
    const type = document.querySelector('input[name="txType"]:checked').value;
    const desc = document.getElementById('txDesc').value.trim();
    const amount = Number(document.getElementById('txAmount').value);
    const date = document.getElementById('txDate').value;

    if (!desc || amount <= 0) return;

    state.transactions.push({
      id: 'tx-' + Date.now(),
      type,
      desc,
      amount,
      date,
      linkedWargaId: null
    });

    document.getElementById('txDesc').value = '';
    document.getElementById('txAmount').value = '';
    saveState();
    showToast('Transaksi tersimpan di perangkat');
  });

  document.getElementById('wargaForm').addEventListener('submit', e => {
    e.preventDefault();
    const input = document.getElementById('wargaNameInput');
    const name = input.value.trim();
    if (!name) return;

    state.warga.push({
      id: 'w-' + Date.now(),
      name,
      paid: false
    });
    input.value = '';
    saveState();
    showToast('Warga ditambahkan & disimpan');
  });

  document.getElementById('filterTxType').addEventListener('change', renderTransactions);

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.target).classList.add('active');
    });
  });

  const modal = document.getElementById('settingsModal');
  document.getElementById('btnOpenSettings').addEventListener('click', () => {
    document.getElementById('setOrgName').value = state.settings.orgName;
    document.getElementById('setPeriod').value = state.settings.period;
    document.getElementById('setIuranAmount').value = state.settings.iuranAmount;
    document.getElementById('setNewPin').value = '';
    modal.classList.remove('hidden');
  });

  document.getElementById('btnCloseSettings').addEventListener('click', () => {
    modal.classList.add('hidden');
  });

  document.getElementById('settingsForm').addEventListener('submit', e => {
    e.preventDefault();
    state.settings.orgName = document.getElementById('setOrgName').value.trim();
    state.settings.period = document.getElementById('setPeriod').value.trim();
    state.settings.iuranAmount = Number(document.getElementById('setIuranAmount').value);

    const newPin = document.getElementById('setNewPin').value.trim();
    if (newPin && /^\d{6}$/.test(newPin) && currentSession && currentSession.role === 'admin') {
      const authStore = getAuthStore();
      if (authStore.accounts[currentSession.userId]) {
        authStore.accounts[currentSession.userId].pin = newPin;
        saveAuthStore(authStore);
      }
    }

    modal.classList.add('hidden');
    saveState();
    showToast('Pengaturan & data tersimpan');
  });

  document.getElementById('btnCopyWa').addEventListener('click', () => {
    const text = document.getElementById('waReportOutput').value;
    navigator.clipboard.writeText(text).then(() => showToast('Laporan disalin ke clipboard!'));
  });

  document.getElementById('btnShareWa').addEventListener('click', () => {
    const text = encodeURIComponent(document.getElementById('waReportOutput').value);
    window.open(`https://wa.me/?text=${text}`, '_blank');
  });

  document.getElementById('btnExportJson').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `backup-kaswarga-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast('File backup diunduh');
  });

  document.getElementById('inputImportJson').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const imported = JSON.parse(ev.target.result);
        if (imported.settings && Array.isArray(imported.transactions) && Array.isArray(imported.warga)) {
          state = imported;
          saveState();
          showToast('Data berhasil dipulihkan & disimpan');
        } else {
          showToast('Format file backup tidak valid');
        }
      } catch {
        showToast('Gagal membaca file JSON');
      }
    };
    reader.readAsText(file);
  });
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then(reg => console.log('Service Worker KasWarga aktif:', reg.scope))
      .catch(err => console.error('Gagal daftar SW:', err));
  });
}