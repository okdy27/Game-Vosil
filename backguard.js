/* Pelindung tombol Kembali HP: usapan layar / gestur kembali tidak langsung menutup game atau mini app.
 * - Bila ada halaman/panel terbuka, Kembali menutupnya dulu (lewat window.VosilBack.handlers).
 * - Selain itu, tekan Kembali SEKALI = peringatan; tekan lagi dalam 2,5 detik = keluar. */
(function () {
  'use strict';
  var H = window.VosilBack = window.VosilBack || { handlers: [] }, armed = 0, tm = null, box = null;
  function msg() { try { return (typeof L !== 'undefined' && L.t) ? L.t('bg_exit') : 'Tekan kembali sekali lagi untuk keluar'; } catch (e) { return 'Tekan kembali sekali lagi untuk keluar'; } }
  function toast() {
    try {
      if (!box) { box = document.createElement('div'); box.style.cssText = 'position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 70px);transform:translateX(-50%);z-index:99999;background:rgba(0,0,0,.82);color:#fff;font:700 14px system-ui,sans-serif;padding:9px 16px;border-radius:18px;pointer-events:none;max-width:84vw;text-align:center'; document.body.appendChild(box); }
      box.textContent = msg(); box.style.display = 'block'; clearTimeout(tm); tm = setTimeout(function () { box.style.display = 'none'; }, 2400);
    } catch (e) { /* abaikan */ }
  }
  function guard() { try { history.pushState({ vguard: 1 }, '', location.href); } catch (e) { /* abaikan */ } }
  guard();
  window.addEventListener('popstate', function () {
    for (var i = 0; i < H.handlers.length; i++) { var ok = false; try { ok = H.handlers[i](); } catch (e) { ok = false; } if (ok) { guard(); return; } }
    var n = Date.now();
    if (n - armed < 2500) { armed = 0; try { history.back(); } catch (e) { /* abaikan */ } return; }   // tekan kedua: biarkan keluar
    armed = n; toast(); guard();
  });
})();
