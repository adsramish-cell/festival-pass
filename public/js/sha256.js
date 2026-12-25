/*
 * Offline QR verification ke liye pure-JS SHA-256 + HMAC-SHA256 (base64url).
 * Server Node ke crypto.createHmac('sha256', ...).digest('base64url') se exactly match karta hai.
 */
(function (global) {
  'use strict';

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256Bytes(data) {
    var len = data.length;
    var bitLen = len * 8;
    var withOne = len + 1;
    var total = Math.ceil((withOne + 8) / 64) * 64;
    var msg = new Uint8Array(total);
    msg.set(data);
    msg[len] = 0x80;

    var dv = new DataView(msg.buffer);
    dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(total - 4, bitLen >>> 0, false);

    var H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    var W = new Uint32Array(64);

    for (var off = 0; off < total; off += 64) {
      var i;
      for (i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4, false);
      for (i = 16; i < 64; i++) {
        var s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        var s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }

      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      H[0] = (H[0] + a) >>> 0;
      H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0;
      H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0;
      H[7] = (H[7] + h) >>> 0;
    }

    var out = new Uint8Array(32);
    var odv = new DataView(out.buffer);
    for (var j = 0; j < 8; j++) odv.setUint32(j * 4, H[j], false);
    return out;
  }

  function hmacSha256(keyBytes, msgBytes) {
    if (keyBytes.length > 64) keyBytes = sha256Bytes(keyBytes);
    var k = new Uint8Array(64);
    k.set(keyBytes);
    var oKey = new Uint8Array(64);
    var iKey = new Uint8Array(64);
    for (var i = 0; i < 64; i++) {
      oKey[i] = k[i] ^ 0x5c;
      iKey[i] = k[i] ^ 0x36;
    }
    var inner = new Uint8Array(64 + msgBytes.length);
    inner.set(iKey, 0);
    inner.set(msgBytes, 64);
    var innerHash = sha256Bytes(inner);

    var outer = new Uint8Array(64 + 32);
    outer.set(oKey, 0);
    outer.set(innerHash, 64);
    return sha256Bytes(outer);
  }

  function hexToBytes(hex) {
    var clean = String(hex || '').trim();
    var out = new Uint8Array(clean.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
    return out;
  }

  function bytesToBase64Url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  var encoder = new TextEncoder();

  function hmacSha256B64Url(keyHex, message) {
    var sigBytes = hmacSha256(hexToBytes(keyHex), encoder.encode(String(message)));
    return bytesToBase64Url(sigBytes);
  }

  function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  var QR_RE = /^FEST1\.([A-Z0-9]{16})\.(TKT-\d{4,})\.([A-Za-z0-9_-]{43})$/;

  // Offline QR check: signature sahi hai to { qrId, ticketNo } warna null
  function verifyTicketQr(secretHex, qrText) {
    var m = QR_RE.exec(String(qrText == null ? '' : qrText).trim());
    if (!m) return null;
    var expected = hmacSha256B64Url(secretHex, 'FEST1.' + m[1] + '.' + m[2]);
    if (!safeEqual(expected, m[3])) return null;
    return { qrId: m[1], ticketNo: m[2] };
  }

  global.FestivalPassCrypto = {
    sha256Bytes: sha256Bytes,
    hmacSha256: hmacSha256,
    hmacSha256B64Url: hmacSha256B64Url,
    hexToBytes: hexToBytes,
    bytesToBase64Url: bytesToBase64Url,
    verifyTicketQr: verifyTicketQr,
  };
})(window);
