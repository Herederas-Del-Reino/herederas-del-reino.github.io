/* ==========================================================================
   Quiénes somos — foto principal que se alterna y galería «Conoce nuestra familia».
   Fotos de la galería: config.js → familia. Sin bibliotecas.
   ========================================================================== */
(function () {
  'use strict';
  var C = window.HR_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  var reducido = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- Foto principal con fundido ---------- */
  var cont = $('familia-principal'), puntosCaja = $('familia-puntos'), bloque = $('familia');
  if (cont && puntosCaja) {
    var imgs = Array.prototype.slice.call(cont.querySelectorAll('img'));
    var actual = 0, timer = null, pausas = {};
    puntosCaja.innerHTML = imgs.map(function (_, i) {
      return '<button type="button" class="familia__punto" aria-label="Foto ' + (i + 1) + ' de ' + imgs.length + '"' + (i === 0 ? ' aria-current="true"' : '') + '></button>';
    }).join('');
    var puntos = Array.prototype.slice.call(puntosCaja.children);
    function mostrar(i) {
      actual = (i + imgs.length) % imgs.length;
      imgs.forEach(function (img, k) {
        img.classList.toggle('activa', k === actual);
        if (k === actual && img.loading === 'lazy') img.loading = 'eager';
      });
      puntos.forEach(function (p, k) { if (k === actual) p.setAttribute('aria-current', 'true'); else p.removeAttribute('aria-current'); });
      var sig = imgs[(actual + 1) % imgs.length]; if (sig.loading === 'lazy') sig.loading = 'eager';
    }
    function pausada() { for (var k in pausas) if (pausas[k]) return true; return false; }
    function programar() {
      clearTimeout(timer); timer = null;
      if (reducido || pausada() || imgs.length < 2) return;
      timer = setTimeout(function () { mostrar(actual + 1); programar(); }, 6500);
    }
    function pausar(motivo, valor) { pausas[motivo] = valor; programar(); }
    puntos.forEach(function (p, k) { p.addEventListener('click', function () { mostrar(k); programar(); }); });
    bloque.addEventListener('mouseenter', function () { pausar('cursor', true); });
    bloque.addEventListener('mouseleave', function () { pausar('cursor', false); });
    bloque.addEventListener('focusin', function () { pausar('foco', true); });
    bloque.addEventListener('focusout', function (e) { if (!bloque.contains(e.relatedTarget)) pausar('foco', false); });
    document.addEventListener('visibilitychange', function () { pausar('oculta', document.hidden); });
    // Solo corre cuando la sección está a la vista
    if ('IntersectionObserver' in window) {
      pausas.fuera = true;
      new IntersectionObserver(function (e) { pausar('fuera', !e[0].isIntersecting); }).observe(bloque);
    }
    programar();
  }

  /* ---------- Galería ---------- */
  var dlg = $('galeria-familia'), abrirBtn = $('familia-abrir');
  var F = C.familia || {};
  var fotos = F.fotos || [];
  if (!dlg || !abrirBtn || !fotos.length || typeof dlg.showModal !== 'function') { if (abrirBtn && !fotos.length) abrirBtn.hidden = true; return; }

  var filtros = $('galeria-familia-filtros'), rejilla = $('galeria-familia-rejilla');
  var visor = $('galeria-familia-visor'), vImg = $('gf-visor-img'), vTexto = $('gf-visor-texto');
  var cat = 'todas', lista = [], pos = 0;
  var cats = [{ id: 'todas', nombre: 'Todas' }].concat((F.categorias || []).filter(function (c) {
    return fotos.some(function (f) { return f.categoria === c.id; });
  }));
  var ruta = function (f, peq) { return 'assets/img/familia/' + f.archivo + (peq ? '-p' : '') + '.webp'; };
  var alt = function (f) { return (f.texto || 'Herederas del Reino') + ' — Herederas del Reino'; };

  function pintarFiltros() {
    filtros.innerHTML = cats.map(function (c) {
      var n = c.id === 'todas' ? fotos.length : fotos.filter(function (f) { return f.categoria === c.id; }).length;
      return '<button type="button" class="gf-filtro" data-cat="' + esc(c.id) + '" aria-pressed="' + (c.id === cat) + '">' + esc(c.nombre) + ' <span>' + n + '</span></button>';
    }).join('');
  }
  function pintarRejilla() {
    lista = fotos.filter(function (f) { return cat === 'todas' || f.categoria === cat; });
    rejilla.innerHTML = lista.map(function (f, i) {
      return '<button type="button" class="gf-foto" data-i="' + i + '">' +
        '<img src="' + esc(ruta(f, true)) + '" alt="' + esc(alt(f)) + '" decoding="async"' +
        (f.posicion ? ' style="object-position:' + esc(f.posicion) + '"' : '') + '></button>';
    }).join('');
  }
  function verFoto(i) {
    pos = (i + lista.length) % lista.length;
    var f = lista[pos];
    vImg.src = ruta(f, false); vImg.alt = alt(f);
    vTexto.textContent = (f.texto || '') + ' · ' + (pos + 1) + ' de ' + lista.length;
    // precarga la siguiente
    var s = lista[(pos + 1) % lista.length]; if (s) { var im = new Image(); im.src = ruta(s, false); }
  }
  function abrirVisor(i) { visor.hidden = false; verFoto(i); $('gf-siguiente').focus(); }
  function cerrarVisor() {
    if (visor.hidden) return;
    visor.hidden = true;
    var b = rejilla.querySelector('[data-i="' + pos + '"]'); if (b) b.focus();
  }

  // Al acercarse al botón, se adelantan las miniaturas para que la galería abra completa
  var precargadas = false;
  function precargar() {
    if (precargadas) return; precargadas = true;
    fotos.forEach(function (f) { var im = new Image(); im.src = ruta(f, true); });
  }
  abrirBtn.addEventListener('pointerenter', precargar);
  abrirBtn.addEventListener('focus', precargar);
  abrirBtn.addEventListener('touchstart', precargar, { passive: true });
  abrirBtn.addEventListener('click', function () {
    cat = 'todas'; pintarFiltros(); pintarRejilla(); visor.hidden = true;
    dlg.showModal(); document.documentElement.classList.add('gf-abierta');
  });
  dlg.addEventListener('close', function () { document.documentElement.classList.remove('gf-abierta'); visor.hidden = true; abrirBtn.focus(); });
  $('galeria-familia-cerrar').addEventListener('click', function () { dlg.close(); });
  filtros.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cat]'); if (!b) return;
    cat = b.getAttribute('data-cat'); pintarFiltros(); pintarRejilla();
  });
  rejilla.addEventListener('click', function (e) {
    var b = e.target.closest('[data-i]'); if (b) abrirVisor(+b.getAttribute('data-i'));
  });
  $('gf-anterior').addEventListener('click', function () { verFoto(pos - 1); });
  $('gf-siguiente').addEventListener('click', function () { verFoto(pos + 1); });
  $('gf-volver').addEventListener('click', cerrarVisor);
  dlg.addEventListener('keydown', function (e) {
    if (visor.hidden) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); verFoto(pos + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); verFoto(pos - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); cerrarVisor(); }
  });
  // Deslizar con el dedo en el visor
  var x0 = null;
  visor.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') x0 = e.clientX; });
  visor.addEventListener('pointerup', function (e) {
    if (x0 === null) return; var dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 45) verFoto(pos + (dx < 0 ? 1 : -1));
  });
  // Esc con una foto abierta vuelve a la galería en vez de cerrarla
  dlg.addEventListener('cancel', function (e) { if (!visor.hidden) { e.preventDefault(); cerrarVisor(); } });
  // Clic en el fondo oscuro cierra
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
})();
