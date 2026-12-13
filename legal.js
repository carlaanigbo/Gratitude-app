// Privacy policy, community guidelines and delete-account pages: language switch and contact email.
(function () {
  var LANGS = ['en', 'es', 'fr'];
  function pick() {
    var q = new URLSearchParams(location.search).get('lang'); if (LANGS.indexOf(q) >= 0) return q;
    try { var p = JSON.parse(localStorage.getItem('gratitude-prefs-v1') || '{}'); if (LANGS.indexOf(p.lang) >= 0) return p.lang; } catch (e) {}
    var n = (navigator.language || 'en').slice(0, 2); return LANGS.indexOf(n) >= 0 ? n : 'en';
  }
  function show(l) {
    document.documentElement.lang = l;
    document.querySelectorAll('article[lang]').forEach(function (a) { a.hidden = a.lang !== l; });
    document.querySelectorAll('.langs button').forEach(function (b) { b.classList.toggle('sel', b.dataset.l === l); b.setAttribute('aria-pressed', b.dataset.l === l); });
    var t = document.querySelector('article[lang="' + l + '"] h1'); if (t) document.title = t.textContent + ' · Gratitude app';
    var F = { en: ['Community guidelines', 'Privacy policy', 'Delete account'], es: ['Normas de la comunidad', 'Política de privacidad', 'Eliminar cuenta'], fr: ['Règles de la communauté', 'Politique de confidentialité', 'Supprimer le compte'] }[l];
    var f = document.querySelector('footer');
    if (f) f.innerHTML = '<a href="./">Gratitude app</a> · <a href="terms.html?lang=' + l + '">' + F[0] + '</a> · <a href="privacy.html?lang=' + l + '">' + F[1] + '</a> · <a href="delete-account.html?lang=' + l + '">' + F[2] + '</a>';
    window.LEGAL_LANG = l; document.dispatchEvent(new Event('legal-lang'));
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.langs button'); if (!b) return;
    show(b.dataset.l); var u = new URL(location.href); u.searchParams.set('lang', b.dataset.l); history.replaceState(null, '', u);
  });
  var mail = (window.APP_CONFIG || {}).contactEmail || '';
  document.querySelectorAll('[data-email]').forEach(function (el) {
    if (mail) { var a = document.createElement('a'); a.href = 'mailto:' + mail; a.textContent = mail; el.replaceChildren(a); }
  });
  show(pick());
})();
