(function () {
  'use strict';

  const { api, formatDateTime, escapeHtml, $, showAlert } = window.FP;
  const SESSION_KEY = 'fp_admin_session';

  let session = loadSession();
  let festivalRate = 0;

  function loadSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }

  function saveSession(value) {
    session = value;
    if (value) localStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else localStorage.removeItem(SESSION_KEY);
  }

  function showLogin(message) {
    $('#appScreen').classList.add('hidden');
    $('#loginScreen').classList.remove('hidden');
    showAlert($('#loginError'), message || '', 'error');
  }

  function showApp() {
    $('#loginScreen').classList.add('hidden');
    $('#appScreen').classList.remove('hidden');
  }

  function handleAuthError(err) {
    if (err && err.status === 401) {
      saveSession(null);
      showLogin('Session khatam ho gaya. Dobara login karein.');
      return true;
    }
    return false;
  }

  // ---------- Quantity & price ----------

  function readQty(selector) {
    const raw = $(selector).value.trim();
    if (raw === '') return NaN;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 && n <= 500 ? n : NaN;
  }

  function updatePricePreview() {
    const male = readQty('#uMale');
    const female = readQty('#uFemale');
    const children = readQty('#uChildren');
    const total = [male, female, children].every(Number.isFinite) ? male + female + children : 0;
    $('#priceBreak').textContent = total + ' log × ₹' + festivalRate;
    $('#priceShow').textContent = '₹' + total * festivalRate;
  }

  function qtySummary(t) {
    return (t.male || 0) + ' Male, ' + (t.female || 0) + ' Female, ' + (t.children || 0) + ' Children';
  }

  // ---------- Render ----------

  function renderFestival(festival, fillForm) {
    $('#festNameTop').textContent = festival.name;
    festivalRate = Number(festival.price) || 0;
    if (fillForm) {
      $('#fName').value = festival.name;
      $('#fAddress').value = festival.address;
      $('#fPrice').value = festival.price;
    }
    updatePricePreview();
  }

  async function renderPickupQr() {
    const info = await window.FP.pickupInfo();
    const pickupUrl = info.url;
    $('#pickupQrImg').src = '/api/qr?text=' + encodeURIComponent(pickupUrl);
    $('#pickupQrUrl').textContent = pickupUrl;

    const hint = $('#qrHostHint');
    if (info.kind === 'lan') {
      hint.style.display = 'block';
      hint.textContent =
        'QR me is computer ka Wi-Fi address hai. Phone ko isi Wi-Fi par rakh kar scan karein. ' +
        'Network badalne par ye address badal sakta hai; user ke apne mobile data par kholne ke liye website ko internet par host karein (steps README me hain).';
      if (info.ips && info.ips.length > 1) {
        hint.textContent += ' Doosre Wi-Fi addresses: ' + info.ips.slice(1).map(function (ip) {
          return 'http://' + ip + ':' + info.port + '/pickup';
        }).join(', ');
      }
    } else if (info.kind === 'localhost') {
      hint.style.display = 'block';
      hint.textContent = 'Abhi QR me localhost hai — ye sirf isi computer par khulega. User ke phone se scan karwane ke liye website ko internet par host karein (steps README me hain).';
    } else {
      hint.style.display = 'none';
      hint.textContent = '';
    }
  }

  function renderTickets(data) {
    const tickets = data.tickets || [];
    const stats = data.stats || { total: 0, used: 0, unused: 0 };
    $('#statTotal').textContent = stats.total;
    $('#statUnused').textContent = stats.unused;
    $('#statUsed').textContent = stats.used;

    const tbody = $('#ticketsBody');
    if (!tickets.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty">Abhi koi ticket nahi bana.</td></tr>';
      return;
    }

    tbody.innerHTML = tickets.map(function (t) {
      const badge = t.status === 'used'
        ? '<span class="badge used">Used</span>'
        : '<span class="badge ok">Unused</span>';
      return (
        '<tr>' +
        '<td class="mono"><b>' + escapeHtml(t.ticketNo) + '</b></td>' +
        '<td class="mono">' + escapeHtml(t.mobile) + '</td>' +
        '<td>' + escapeHtml(t.male) + '</td>' +
        '<td>' + escapeHtml(t.female) + '</td>' +
        '<td>' + escapeHtml(t.children) + '</td>' +
        '<td><b>₹' + escapeHtml(t.price) + '</b></td>' +
        '<td>' + badge + '</td>' +
        '<td>' + escapeHtml(formatDateTime(t.createdAt)) + '</td>' +
        '<td>' + (t.usedAt ? escapeHtml(formatDateTime(t.usedAt)) : '—') + '</td>' +
        '</tr>'
      );
    }).join('');
  }

  // ---------- Data loading ----------

  async function loadAll() {
    const data = await api('/api/admin/tickets', { token: session.token });
    renderFestival(data.festival, true);
    await renderPickupQr();
    renderTickets(data);
    showAlert($('#listAlert'), '', 'error');
  }

  async function refreshTickets() {
    const btn = $('#refreshBtn');
    btn.disabled = true;
    try {
      const data = await api('/api/admin/tickets', { token: session.token });
      renderTickets(data);
      showAlert($('#listAlert'), '', 'error');
    } catch (err) {
      if (!handleAuthError(err)) showAlert($('#listAlert'), err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- Login / Logout ----------

  $('#loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = $('#loginBtn');
    btn.disabled = true;
    showAlert($('#loginError'), '', 'error');
    try {
      const data = await api('/api/login', {
        method: 'POST',
        body: { username: $('#loginUser').value.trim(), password: $('#loginPass').value },
      });
      if (data.role !== 'admin') {
        await api('/api/logout', { method: 'POST', token: data.token }).catch(function () {});
        throw new Error('Ye Admin login nahi hai. Guard ke liye /guard page use karein.');
      }
      saveSession({ token: data.token, username: data.username });
      $('#loginPass').value = '';
      showApp();
      try {
        await loadAll();
      } catch (loadErr) {
        if (!handleAuthError(loadErr)) showAlert($('#ticketAlert'), loadErr.message, 'error');
      }
    } catch (err) {
      showAlert($('#loginError'), err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  $('#logoutBtn').addEventListener('click', async function () {
    const token = session && session.token;
    saveSession(null);
    showLogin('');
    if (token) {
      try {
        await api('/api/logout', { method: 'POST', token: token });
      } catch (e) { /* ignore */ }
    }
  });

  // ---------- Create ticket ----------

  $('#ticketForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = $('#createBtn');
    const mobileDigits = $('#uMobile').value.replace(/\D/g, '');
    const male = readQty('#uMale');
    const female = readQty('#uFemale');
    const children = readQty('#uChildren');

    showAlert($('#ticketAlert'), '', 'error');
    $('#ticketSuccess').classList.add('hidden');

    if (!/^\d{10}$/.test(mobileDigits)) {
      showAlert($('#ticketAlert'), 'Mobile number 10 digit ka hona chahiye.', 'error');
      return;
    }
    if (![male, female, children].every(Number.isFinite)) {
      showAlert($('#ticketAlert'), 'Male, Female, Children ki ginti 0 ya usse zyada poori sankhya me daalein.', 'error');
      return;
    }
    if (male + female + children < 1) {
      showAlert($('#ticketAlert'), 'Kam se kam 1 log ki ticket honi chahiye (Male/Female/Children me se koi ek).', 'error');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Ticket ban raha hai…';
    try {
      const data = await api('/api/admin/tickets', {
        method: 'POST',
        token: session.token,
        body: { mobile: mobileDigits, male: male, female: female, children: children },
      });
      const t = data.ticket;

      const box = $('#ticketSuccess');
      box.innerHTML =
        '<div><b>✅ Ticket ban gaya!</b></div>' +
        '<div style="margin-top:6px;"><span class="tno">' + escapeHtml(t.ticketNo) + '</span> &nbsp;·&nbsp; ' +
        escapeHtml(t.totalPersons) + ' log (' + escapeHtml(qtySummary(t)) + ')</div>' +
        '<div style="margin-top:6px;">Mobile: <b>' + escapeHtml(t.mobile) + '</b> &nbsp;·&nbsp; Total: <b>₹' + escapeHtml(t.price) + '</b></div>' +
        '<div style="margin-top:8px; font-size:.85rem;">User ab counter par chipke QR ko scan karke apne mobile par ticket PDF download kar sakta hai.</div>';
      box.classList.remove('hidden');

      $('#uMobile').value = '';
      $('#uMale').value = '1';
      $('#uFemale').value = '0';
      $('#uChildren').value = '0';
      updatePricePreview();
      $('#uMobile').focus();

      await refreshTickets();
    } catch (err) {
      if (!handleAuthError(err)) showAlert($('#ticketAlert'), err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '✅ Payment mil gaya → Ticket banao';
    }
  });

  $('#uMobile').addEventListener('input', function () {
    this.value = this.value.replace(/\D/g, '').slice(0, 10);
  });

  ['#uMale', '#uFemale', '#uChildren'].forEach(function (sel) {
    $(sel).addEventListener('input', updatePricePreview);
  });

  // ---------- Festival settings ----------

  $('#festForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = $('#saveFestBtn');
    btn.disabled = true;
    showAlert($('#festAlert'), '', 'error');
    try {
      const data = await api('/api/admin/festival', {
        method: 'PUT',
        token: session.token,
        body: {
          name: $('#fName').value.trim(),
          address: $('#fAddress').value.trim(),
          price: Number($('#fPrice').value),
        },
      });
      renderFestival(data.festival, true);
      showAlert($('#festAlert'), 'Festival details save ho gayi ✅', 'ok');
    } catch (err) {
      if (!handleAuthError(err)) showAlert($('#festAlert'), err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  $('#refreshBtn').addEventListener('click', refreshTickets);

  // ---------- Boot ----------

  (async function boot() {
    if (!session || !session.token) {
      showLogin('');
      return;
    }
    showApp();
    try {
      await loadAll();
    } catch (err) {
      if (!handleAuthError(err)) showAlert($('#ticketAlert'), err.message, 'error');
    }
  })();
})();
