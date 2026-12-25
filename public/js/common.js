(function () {
  'use strict';

  async function api(path, options) {
    options = options || {};
    const opts = { method: options.method || 'GET', headers: {} };
    if (options.token) opts.headers['Authorization'] = 'Bearer ' + options.token;
    if (options.body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(options.body);
    }

    let res;
    try {
      res = await fetch(path, opts);
    } catch (e) {
      const err = new Error('Server se connection nahi ho raha. Internet/server check karein.');
      err.network = true;
      throw err;
    }

    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      /* ignore non-JSON */
    }

    if (!res.ok) {
      const err = new Error((data && data.error) || 'Kuch gadbad ho gayi');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function formatDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1];
  }

  function formatTime(hhmm) {
    const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
    if (!m) return String(hhmm || '');
    const h = Number(m[1]);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = ((h + 11) % 12) + 1;
    return h12 + ':' + m[2] + ' ' + ampm;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateTime(isoTs) {
    if (!isoTs) return '';
    const d = new Date(isoTs);
    if (Number.isNaN(d.getTime())) return String(isoTs);
    const hhmm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ', ' + formatTime(hhmm);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function showAlert(el, message, type) {
    if (!el) return;
    if (!message) {
      el.classList.remove('show');
      el.textContent = '';
      return;
    }
    el.textContent = message;
    el.className = 'alert show ' + (type || 'error');
  }

  // PWA service worker (sirf HTTPS/localhost par register hota hai)
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }

  // Counter QR ke liye pickup URL:
  // - Agar site public/LAN address se khuli hai to wahi origin.
  // - Agar localhost par khuli hai to phone ke liye computer ka Wi-Fi (LAN) IP use karo,
  //   kyunki phone par "localhost" matlab phone khud hota hai.
  async function pickupInfo() {
    const host = window.location.hostname;
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host);
    if (!isLocal) return { url: window.location.origin + '/pickup', kind: 'public', ips: [] };
    try {
      const info = await api('/api/host-info');
      if (info && Array.isArray(info.ips) && info.ips.length) {
        return {
          url: 'http://' + info.ips[0] + ':' + info.port + '/pickup',
          kind: 'lan',
          ips: info.ips,
          port: info.port,
        };
      }
    } catch (e) { /* ignore */ }
    return { url: window.location.origin + '/pickup', kind: 'localhost', ips: [] };
  }

  function pickupUrl() {
    return pickupInfo();
  }

  window.FP = {
    api: api,
    formatDate: formatDate,
    formatTime: formatTime,
    formatDateTime: formatDateTime,
    escapeHtml: escapeHtml,
    $: $,
    showAlert: showAlert,
    pickupInfo: pickupInfo,
    pickupUrl: pickupUrl,
  };
})();
