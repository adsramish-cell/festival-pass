(function () {
  'use strict';

  const { api, formatDateTime, escapeHtml, $, showAlert } = window.FP;
  const SESSION_KEY = 'fp_guard_session';

  let session = null;
  let stream = null;
  let scanning = false;
  let scanTimer = null;
  let handling = false;
  let scanLoopRunning = false;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // ---------- Session ----------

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

  function markLocalUsed(qrId) {
    if (!qrId) return;
    const set = new Set(session.usedIds || []);
    set.add(qrId);
    session.usedIds = Array.from(set);
    saveSession(session);
  }

  // ---------- Screens ----------

  function showLogin(message) {
    $('#appScreen').classList.add('hidden');
    $('#loginScreen').classList.remove('hidden');
    showAlert($('#loginError'), message || '', 'error');
  }

  function showApp() {
    $('#loginScreen').classList.add('hidden');
    $('#appScreen').classList.remove('hidden');
  }

  function updateNet() {
    const online = navigator.onLine;
    $('#netText').textContent = online ? 'Online' : 'Offline';
    $('#netPill').classList.toggle('offline', !online);
    $('#guardSub').textContent = online
      ? 'Ticket ka QR scan karein'
      : 'Offline verify — QR scan karein';
  }

  // ---------- Camera ----------

  function showCamError(message) {
    showAlert($('#camError'), message, 'error');
    $('#camStatus').textContent = 'Camera band hai';
  }

  async function startCamera() {
    showAlert($('#camError'), '', 'error');
    $('#resultPanel').classList.add('hidden');
    $('#videoShell').classList.remove('hidden');

    if (stream) {
      resumeScan();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCamError('Is browser me camera available nahi hai. Phone par HTTPS ya localhost se kholein.');
      return;
    }

    try {
      $('#camStatus').textContent = 'Camera ki permission ka intezaar…';
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      const video = $('#video');
      video.srcObject = stream;
      await video.play();
      $('#camStatus').textContent = 'QR code ko frame ke andar rakhein';
      resumeScan();
    } catch (err) {
      stream = null;
      let msg = 'Camera nahi khul raha. ';
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
        msg += 'Browser me camera ki permission dein.';
      } else if (err && err.name === 'NotFoundError') {
        msg += 'Is device par camera nahi mila.';
      } else if (!window.isSecureContext) {
        msg += 'Camera ke liye HTTPS ya localhost zaroori hai.';
      } else {
        msg += (err && err.message) || '';
      }
      showCamError(msg);
    }
  }

  function stopCamera() {
    scanning = false;
    clearTimeout(scanTimer);
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    const video = $('#video');
    if (video) video.srcObject = null;
  }

  function resumeScan() {
    if (!stream) {
      startCamera();
      return;
    }
    showAlert($('#camError'), '', 'error');
    $('#resultPanel').classList.add('hidden');
    $('#videoShell').classList.remove('hidden');
    $('#camStatus').textContent = 'QR code ko frame ke andar rakhein';
    handling = false;
    scanning = true;
    if (!scanLoopRunning) {
      scanLoopRunning = true;
      tick();
    }
  }

  function tick() {
    if (!scanning || !stream) {
      scanLoopRunning = false;
      return;
    }
    const video = $('#video');
    if (video.readyState >= 2 && video.videoWidth) {
      const scale = Math.min(1, 640 / video.videoWidth);
      const w = Math.max(1, Math.round(video.videoWidth * scale));
      const h = Math.max(1, Math.round(video.videoHeight * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      ctx.drawImage(video, 0, 0, w, h);
      let code = null;
      try {
        const img = ctx.getImageData(0, 0, w, h);
        code = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
      } catch (e) {
        code = null;
      }
      if (code && code.data) {
        handleDecoded(code.data);
        scanLoopRunning = false;
        return;
      }
    }
    scanTimer = setTimeout(tick, 170);
  }

  // ---------- Verification ----------

  function fromServer(res) {
    if (res.result === 'allowed') {
      return { result: 'allowed', mode: 'online', ticket: res.ticket };
    }
    if (res.result === 'used') {
      return { result: 'used', mode: 'online', ticket: res.ticket, usedAt: res.usedAt };
    }
    return { result: 'invalid', mode: 'online' };
  }

  function verifyOffline(qr) {
    const parsed = window.FestivalPassCrypto.verifyTicketQr(session.secret, qr);
    if (!parsed) return { result: 'invalid', mode: 'offline' };

    if ((session.usedIds || []).indexOf(parsed.qrId) !== -1) {
      return { result: 'used', mode: 'offline', ticket: { ticketNo: parsed.ticketNo } };
    }

    // Offline entry allowed → local record + sync ke liye pending
    session.usedIds = Array.from(new Set([].concat(session.usedIds || [], [parsed.qrId])));
    session.pending = Array.from(new Set([].concat(session.pending || [], [parsed.qrId])));
    saveSession(session);

    return { result: 'allowed', mode: 'offline', ticket: { ticketNo: parsed.ticketNo } };
  }

  async function handleDecoded(text) {
    if (handling) return;
    handling = true;
    scanning = false;
    clearTimeout(scanTimer);

    const qr = String(text || '').trim();
    let outcome = null;

    if (navigator.onLine) {
      try {
        const res = await api('/api/guard/verify', {
          method: 'POST',
          token: session.token,
          body: { qr: qr },
        });
        outcome = fromServer(res);
        if ((outcome.result === 'allowed' || outcome.result === 'used') && res.ticket) {
          markLocalUsed(res.ticket.qrId);
        }
      } catch (err) {
        if (err && err.status === 401) {
          handling = false;
          logoutWithMessage('Session khatam ho gaya. Dobara login karein.');
          return;
        }
        // Server tak nahi pahunch paye → offline verify
        outcome = verifyOffline(qr);
      }
    } else {
      outcome = verifyOffline(qr);
    }

    showResult(outcome);
    handling = false;
  }

  function showResult(outcome) {
    const panel = $('#resultPanel');
    const icon = $('#resIcon');
    const title = $('#resTitle');
    const details = $('#resDetails');
    const modeNote = $('#resMode');

    panel.classList.remove('allowed', 'used', 'invalid');

    if (outcome.result === 'allowed') {
      panel.classList.add('allowed');
      icon.textContent = '✅';
      title.textContent = 'ENTRY ALLOWED';
      const t = outcome.ticket || {};
      details.innerHTML =
        (t.name ? '<b>' + escapeHtml(t.name) + '</b><br>' : '') +
        'Ticket No: <b>' + escapeHtml(t.ticketNo || '') + '</b><br>' +
        'Entry de dein.';
      if (navigator.vibrate) navigator.vibrate(120);
    } else if (outcome.result === 'used') {
      panel.classList.add('used');
      icon.textContent = '⚠️';
      title.textContent = 'ALREADY USED';
      const t = outcome.ticket || {};
      let html = '';
      if (t.name) html += '<b>' + escapeHtml(t.name) + '</b><br>';
      html += 'Ticket No: <b>' + escapeHtml(t.ticketNo || '') + '</b><br>';
      html += 'Ye ticket pehle use ho chuka hai.';
      if (outcome.usedAt) html += '<br>Pehli entry: ' + escapeHtml(formatDateTime(outcome.usedAt));
      else if (outcome.mode === 'offline') html += '<br>(Offline record ke hisaab se)';
      details.innerHTML = html;
      if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
    } else {
      panel.classList.add('invalid');
      icon.textContent = '⛔';
      title.textContent = 'INVALID TICKET';
      details.innerHTML = 'Ye QR kisi valid ticket ka nahi hai.<br>Entry mat dein.';
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    }

    modeNote.textContent = outcome.mode === 'offline'
      ? 'Offline verify hua — online hone par sync ho jayega'
      : 'Online verify hua';

    $('#videoShell').classList.add('hidden');
    panel.classList.remove('hidden');
  }

  // ---------- Sync (online) ----------

  async function syncAndRefresh() {
    if (!session || !navigator.onLine) return;
    try {
      if ((session.pending || []).length) {
        const res = await api('/api/guard/sync', {
          method: 'POST',
          token: session.token,
          body: { usedIds: session.pending },
        });
        session.pending = [];
        session.usedIds = Array.from(new Set([].concat(session.usedIds || [], res.usedIds || [])));
        saveSession(session);
      } else {
        const res = await api('/api/guard/used', { token: session.token });
        session.usedIds = Array.from(new Set([].concat(session.usedIds || [], res.usedIds || [])));
        saveSession(session);
      }
    } catch (err) {
      if (err && err.status === 401) {
        logoutWithMessage('Session khatam ho gaya. Dobara login karein.');
      }
      // network error → ignore, offline me kaam chalega
    }
  }

  // ---------- Login / Logout ----------

  function logoutWithMessage(message) {
    stopCamera();
    saveSession(null);
    showLogin(message || '');
  }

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
      if (data.role !== 'guard') {
        await api('/api/logout', { method: 'POST', token: data.token }).catch(function () {});
        throw new Error('Ye Guard login nahi hai. Admin ke liye /admin page use karein.');
      }

      const keyData = await api('/api/guard/offline-key', { method: 'POST', token: data.token });
      let usedIds = [];
      try {
        const used = await api('/api/guard/used', { token: data.token });
        usedIds = used.usedIds || [];
      } catch (e) { /* pehli baar offline? */ }

      saveSession({
        token: data.token,
        username: data.username,
        secret: keyData.secret,
        usedIds: usedIds,
        pending: [],
      });

      $('#loginPass').value = '';
      showApp();
      updateNet();
      startCamera();
    } catch (err) {
      showAlert($('#loginError'), err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  $('#logoutBtn').addEventListener('click', async function () {
    const token = session && session.token;
    stopCamera();
    saveSession(null);
    showLogin('');
    if (token) {
      try {
        await api('/api/logout', { method: 'POST', token: token });
      } catch (e) { /* ignore */ }
    }
  });

  $('#nextBtn').addEventListener('click', function () {
    setTimeout(resumeScan, 250);
  });

  window.addEventListener('online', function () {
    updateNet();
    syncAndRefresh();
  });
  window.addEventListener('offline', updateNet);

  // ---------- Boot ----------

  (function boot() {
    session = loadSession();
    if (session && session.token && session.secret) {
      showApp();
      updateNet();
      startCamera();
      syncAndRefresh();
    } else {
      showLogin('');
    }
  })();
})();
