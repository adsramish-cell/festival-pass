(function () {
  'use strict';

  const { api, pickupInfo, $ } = window.FP;

  $('#printBtn').addEventListener('click', function () {
    window.print();
  });

  (async function load() {
    // Counter QR: localhost par khula ho to LAN/Wi-Fi address wala QR banega (phone same Wi-Fi par khulega)
    try {
      const info = await pickupInfo();
      $('#pUrl').textContent = info.url;
      $('#pQr').src = '/api/qr?text=' + encodeURIComponent(info.url);
    } catch (err) {
      $('#pQr').src = '/api/qr?text=' + encodeURIComponent(window.location.origin + '/pickup');
    }

    try {
      const data = await api('/api/festival');
      const f = data.festival;
      document.title = f.name + ' — Counter QR Poster';
      $('#pName').textContent = f.name;
      $('#pAddr').textContent = f.address;
      $('#pMeta').textContent = 'Ticket ₹' + f.price + ' per person';
    } catch (err) {
      $('#pMeta').textContent = 'Festival details load nahi hui';
    }
  })();
})();
