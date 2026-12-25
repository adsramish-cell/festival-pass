(function () {
  'use strict';

  const { api, formatDateTime, escapeHtml, $, showAlert } = window.FP;
  let festival = null;

  function renderHero() {
    if (!festival) return;
    $('#heroName').textContent = festival.name;
    $('#heroAddr').textContent = festival.address;
    $('#heroChips').innerHTML =
      '<span class="chip">🎟️ ₹' + escapeHtml(festival.price) + ' per person</span>';
    document.title = festival.name + ' — Ticket Pickup';
  }

  async function loadFestival() {
    try {
      const data = await api('/api/festival');
      festival = data.festival;
      renderHero();
    } catch (err) {
      $('#heroAddr').textContent = 'Festival details load nahi hui. Internet/server check karein.';
    }
  }

  function renderTickets(mobile, tickets) {
    const result = $('#result');
    if (!tickets.length) {
      result.innerHTML =
        '<div class="empty">Is mobile number (' + escapeHtml(mobile) + ') par koi ticket nahi mili.<br>' +
        'Check karein ki number wahi hai jo counter par bataya tha.</div>';
      return;
    }

    let html = '<div class="hr"></div>' +
      '<p class="sub" style="margin-bottom:4px;"><b>' + tickets.length + '</b> ticket mili:</p>';

    html += tickets.map(function (t) {
      const isUsed = t.status === 'used';
      const badge = isUsed
        ? '<span class="badge used">Used</span>'
        : '<span class="badge ok">Valid</span>';
      const pdfUrl = '/api/pickup/ticket/' + encodeURIComponent(t.id) + '/pdf?mobile=' + encodeURIComponent(mobile);
      const qty = (t.male || 0) + ' Male · ' + (t.female || 0) + ' Female · ' + (t.children || 0) + ' Children';
      return (
        '<div class="ticket-item">' +
        '<div class="top"><span class="tno">' + escapeHtml(t.ticketNo) + '</span>' + badge + '</div>' +
        '<div class="qty">👥 ' + escapeHtml(qty) + '</div>' +
        '<p class="meta">Total price: ₹' + escapeHtml(t.price) + ' (' + escapeHtml(t.totalPersons) + ' × ₹' + escapeHtml(t.rate) + ')' +
        ' · Banaya: ' + escapeHtml(formatDateTime(t.createdAt)) +
        (isUsed ? ' · Entry ho gayi' : '') + '</p>' +
        '<a class="btn green block" href="' + pdfUrl + '">⬇ Download Ticket (PDF)</a>' +
        '</div>'
      );
    }).join('');

    result.innerHTML = html;
  }

  $('#mobile').addEventListener('input', function () {
    this.value = this.value.replace(/\D/g, '').slice(0, 10);
  });

  $('#pickupForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = $('#pickupBtn');
    const mobile = $('#mobile').value.replace(/\D/g, '');
    showAlert($('#pickupAlert'), '', 'error');
    $('#result').innerHTML = '';

    if (!/^\d{10}$/.test(mobile)) {
      showAlert($('#pickupAlert'), 'Sahi 10 digit mobile number daalein.', 'error');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Ticket dhoondhi ja rahi hai…';
    try {
      const data = await api('/api/pickup?mobile=' + encodeURIComponent(mobile));
      festival = data.festival;
      renderHero();
      renderTickets(mobile, data.tickets || []);
    } catch (err) {
      showAlert($('#pickupAlert'), err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Meri Ticket Dekhein';
    }
  });

  loadFestival();
})();
