/* ==========================================================================
   «Nuestro tiempo juntas» — reloj mundial de los encuentros.
   Datos: /assets/js/config.js (encuentros, Zoom y relojMundial).
   Cálculo de horas: zonas.js (Intl + zonas IANA, sin diferencias fijas).
   ========================================================================== */
(function () {
  'use strict';

  var C = window.HR_CONFIG || {};
  var Z = window.HRZonas;
  var CIUDADES = window.HRCiudades || [];
  if (!Z) return;

  var BASE = C.zonaHorariaBase || 'Europe/Madrid';
  var RM = C.relojMundial || {};
  var ZOOM_GENERAL = (C.zoom && C.zoom.url) || '';
  var PAGINA = 'https://herederas-del-reino.github.io/modulos/nuestro-tiempo/';
  var CLAVE_ZONA = 'hr-tiempo-zona', CLAVE_FORMATO = 'hr-tiempo-formato';
  var ICONOS = { biblia: 't-biblia', amanecer: 't-amanecer', amigas: 't-amigas', escudo: 't-escudo' };

  var $ = function (id) { return document.getElementById(id); };
  function leer(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function guardar(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sinTildes(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function mayus(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function zonaValida(z) { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch (_) { return false; } }

  /* ---------- Encuentros ---------- */
  var duraciones = RM.duracionMin || {};
  var zooms = RM.zoom || {};
  var ENCUENTROS = (C.encuentros || []).map(function (e) {
    return { id: e.id, titulo: e.titulo, subtitulo: '', diasSemana: e.diasSemana, hora: e.hora, icono: e.icono, enlace: null, enlaceTexto: '' };
  }).concat((RM.otrosEncuentros || []).map(function (e) { return Object.assign({}, e); }));
  ENCUENTROS.forEach(function (e) {
    e.duracionMin = typeof duraciones[e.id] === 'number' ? duraciones[e.id] : null;
    e.zoom = Object.prototype.hasOwnProperty.call(zooms, e.id) ? zooms[e.id] : ZOOM_GENERAL;
  });

  /* ---------- Estado: zona y formato ---------- */
  var detectada = (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || BASE; } catch (_) { return BASE; } })();
  var opciones = CIUDADES.filter(function (c) { return zonaValida(c.zona); });
  function lugarDe(zona) {
    return opciones.filter(function (c) { return c.zona === zona; })[0] || null;
  }
  function etiquetaLugar(zona) {
    var c = lugarDe(zona);
    if (c) return c.pais + ' · ' + c.ciudad;
    return zona.split('/').pop().replace(/_/g, ' ');
  }
  var guardada = leer(CLAVE_ZONA);
  var zona = guardada && zonaValida(guardada) ? guardada : (zonaValida(detectada) ? detectada : BASE);
  var doce = leer(CLAVE_FORMATO) !== '24';

  /* ---------- Reloj analógico: marcas y números ---------- */
  (function dibujarEsfera() {
    var ns = 'http://www.w3.org/2000/svg', marcas = $('tj-marcas'), nums = $('tj-numeros');
    for (var i = 0; i < 60; i++) {
      var a = i * 6 * Math.PI / 180, larga = i % 5 === 0;
      var r1 = larga ? 92 : 97, r2 = 101;
      var l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', 120 + r1 * Math.sin(a)); l.setAttribute('y1', 120 - r1 * Math.cos(a));
      l.setAttribute('x2', 120 + r2 * Math.sin(a)); l.setAttribute('y2', 120 - r2 * Math.cos(a));
      l.setAttribute('stroke', larga ? '#B8862B' : '#D9C3A6'); l.setAttribute('stroke-width', larga ? 2.2 : 1);
      l.setAttribute('stroke-linecap', 'round');
      marcas.appendChild(l);
    }
    for (var n = 1; n <= 12; n++) {
      var b = n * 30 * Math.PI / 180, t = document.createElementNS(ns, 'text');
      t.setAttribute('x', (120 + 76 * Math.sin(b)).toFixed(1));
      t.setAttribute('y', (120 - 76 * Math.cos(b) + 7).toFixed(1));
      t.textContent = n;
      nums.appendChild(t);
    }
  })();

  var manoH = $('tj-hora'), manoM = $('tj-minuto'), manoS = $('tj-segundo');
  var ultimoSegundo = -1;
  function girar(el, grados, sinTransicion) {
    el.style.transition = sinTransicion ? 'none' : '';
    el.style.transform = 'rotate(' + grados + 'deg)';
  }

  /* ---------- Tarjetas de encuentros ---------- */
  var lista = $('tj-encuentros');
  function hora(i) { return Z.hora(i, zona, doce); }
  function nombreCorto() {
    var c = lugarDe(zona);
    return c ? 'hora de ' + (c.pais === 'España' && c.zona === BASE ? 'España' : c.ciudad) : 'tu hora';
  }

  function textoDias(e, ahora) {
    var locales = Z.diasLocales(e, zona, BASE, ahora);
    var orden = locales.slice().sort(function (a, b) { return ((a + 6) % 7) - ((b + 6) % 7); });
    return mayus(Z.listaDias(orden));
  }

  function pintarEncuentros(ahora) {
    lista.innerHTML = ENCUENTROS.map(function (e) {
      var i = Z.proxima(e, ahora, BASE);
      var dif = Z.diferenciaDias(i, zona, BASE);
      var aviso = dif === 0 ? '' : '<span class="tj-tarjeta__nota">En España: ' + esc(Z.DIAS[Z.partes(i, BASE).wd]) + ' ' + esc(Z.hora(i, BASE, doce)) + ' · aquí es ' + (dif < 0 ? 'el día anterior' : 'el día siguiente') + '</span>';
      var vivo = Z.enVivo(e, ahora, BASE);
      return '<li class="tj-tarjeta' + (vivo ? ' tj-tarjeta--vivo' : '') + '">' +
        '<span class="tj-tarjeta__icono" aria-hidden="true"><svg><use href="#' + (ICONOS[e.icono] || 't-biblia') + '"/></svg></span>' +
        '<div class="tj-tarjeta__nombre"><h3>' + esc(e.titulo) + '</h3>' +
          (e.subtitulo ? '<span class="tj-tarjeta__sub">' + esc(e.subtitulo) + '</span>' : '') +
          '<span class="tj-tarjeta__dias"><svg aria-hidden="true"><use href="#t-calendario"/></svg>' + esc(textoDias(e, ahora)) + '</span></div>' +
        '<div class="tj-tarjeta__hora"><svg aria-hidden="true"><use href="#t-reloj"/></svg><span><b>' + esc(hora(i)) + '</b><small>(' + esc(nombreCorto()) + ')</small></span>' + aviso + '</div>' +
        '<div class="tj-tarjeta__botones">' +
          '<button type="button" class="tj-mini" data-cal="' + esc(e.id) + '" aria-label="Agregar ' + esc(e.titulo) + ' al calendario" title="Agregar al calendario"><svg aria-hidden="true"><use href="#t-calendario"/></svg></button>' +
          '<a class="tj-mini tj-mini--wa" href="' + esc(enlaceWhatsApp(textoEncuentro(e, ahora))) + '" target="_blank" rel="noopener noreferrer" aria-label="Compartir el horario de ' + esc(e.titulo) + ' por WhatsApp" title="Compartir por WhatsApp"><svg aria-hidden="true"><use href="#t-whatsapp"/></svg></a>' +
          (e.enlace ? '<a class="tj-mini tj-mini--enlace" href="' + esc(e.enlace) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(e.enlaceTexto || 'Ver más') + '" title="' + esc(e.enlaceTexto || 'Ver más') + '"><svg aria-hidden="true"><use href="#t-flecha"/></svg></a>' : '') +
        '</div></li>';
    }).join('');
  }

  /* ---------- Próximo encuentro, cuenta regresiva y «en vivo» ---------- */
  var proximo = null, proximoInst = null;
  function calcularProximo(ahora) {
    var mejor = null;
    ENCUENTROS.forEach(function (e) {
      var i = Z.proxima(e, ahora, BASE);
      if (i && (!mejor || i < mejor.i)) mejor = { e: e, i: i };
    });
    return mejor;
  }

  function cuando(i, ahora) {
    var hoy = Z.fechaClave(ahora, zona), dia = Z.fechaClave(i, zona);
    var manana = Z.fechaClave(new Date(ahora.getTime() + 864e5), zona);
    var fecha = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', timeZone: zona }).format(i);
    var nombreDia = Z.DIAS[Z.partes(i, zona).wd];
    var prefijo = dia === hoy ? 'Hoy, ' + nombreDia : dia === manana ? 'Mañana, ' + nombreDia : mayus(nombreDia);
    return prefijo + ' ' + fecha + ' · ' + hora(i) + ' (' + nombreCorto() + ')';
  }

  function pintarProximo(ahora) {
    var p = calcularProximo(ahora);
    if (!p) return;
    proximo = p.e; proximoInst = p.i;
    $('tj-proximo-titulo').textContent = p.e.titulo + (p.e.subtitulo ? ' · ' + p.e.subtitulo : '');
    $('tj-proximo-cuando').textContent = cuando(p.i, ahora);
    $('tj-proximo-icono').innerHTML = '<svg><use href="#' + (ICONOS[p.e.icono] || 't-biblia') + '"/></svg>';
    var zoom = $('tj-zoom');
    if (p.e.zoom) { zoom.hidden = false; zoom.href = p.e.zoom; zoom.lastChild.textContent = 'Unirme por Zoom'; }
    else if (p.e.enlace) { zoom.hidden = false; zoom.href = p.e.enlace; zoom.lastChild.textContent = p.e.enlaceTexto || 'Ver más'; }
    else zoom.hidden = true;
    $('tj-cal-google').href = enlaceGoogle(p.e, ahora);
    // En vivo: solo encuentros con duración configurada
    var vivo = ENCUENTROS.filter(function (e) { return Z.enVivo(e, ahora, BASE); })[0];
    var caja = $('tj-vivo');
    caja.hidden = !vivo;
    if (vivo) {
      $('tj-vivo-texto').textContent = vivo.titulo + ' está ocurriendo ahora.';
      var enlace = vivo.zoom || vivo.enlace;
      $('tj-vivo-zoom').hidden = !enlace;
      if (enlace) $('tj-vivo-zoom').href = enlace;
    }
  }

  function pintarCuenta(ahora) {
    if (!proximoInst) return;
    var falta = proximoInst.getTime() - ahora.getTime();
    var c = Z.cuentaRegresiva(falta);
    $('tj-cd-d').textContent = c.d; $('tj-cd-h').textContent = c.h;
    $('tj-cd-m').textContent = String(c.m).padStart(2, '0'); $('tj-cd-s').textContent = String(c.s).padStart(2, '0');
    $('tj-proximo').classList.toggle('tj-proximo--ahora', falta <= 0);
  }

  /* ---------- Reloj digital ---------- */
  function pintarReloj(ahora) {
    var p = Z.partes(ahora, zona);
    var sinSalto = p.s === 0 && ultimoSegundo === 59;
    girar(manoS, p.s * 6, sinSalto || ultimoSegundo < 0);
    girar(manoM, (p.min + p.s / 60) * 6, ultimoSegundo < 0);
    girar(manoH, ((p.h % 12) + p.min / 60) * 30, ultimoSegundo < 0);
    if (sinSalto) requestAnimationFrame(function () { manoS.style.transition = ''; });
    ultimoSegundo = p.s;
    var h = doce ? (p.h % 12 || 12) : String(p.h).padStart(2, '0');
    $('tj-digital-hora').innerHTML = esc(h) + ':' + String(p.min).padStart(2, '0') + '<span>:' + String(p.s).padStart(2, '0') + '</span>' + (doce ? '<small>' + (p.h < 12 ? 'a. m.' : 'p. m.') + '</small>' : '');
    $('tj-digital-fecha').textContent = mayus(new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: zona }).format(ahora));
    $('tj-digital-zona').textContent = 'Hora local: ' + etiquetaLugar(zona) + ' (' + Z.etiquetaGMT(zona, ahora) + ')';
  }

  /* ---------- Textos para compartir ---------- */
  function textoEncuentro(e, ahora) {
    var i = Z.proxima(e, ahora, BASE);
    return 'Herederas del Reino · ' + e.titulo + (e.subtitulo ? ' (' + e.subtitulo + ')' : '') + '\n' +
      textoDias(e, ahora) + ', ' + hora(i) + ' (' + etiquetaLugar(zona) + ')\n' +
      'Mira la hora en tu país: ' + PAGINA;
  }
  function textoTodos(ahora) {
    return 'Herederas del Reino · Nuestro tiempo juntas\nHorarios en ' + etiquetaLugar(zona) + ':\n' +
      ENCUENTROS.map(function (e) {
        return '• ' + e.titulo + (e.subtitulo ? ' (' + e.subtitulo + ')' : '') + ': ' + textoDias(e, ahora).toLowerCase() + ', ' + hora(Z.proxima(e, ahora, BASE));
      }).join('\n') + '\nMira la hora en tu país: ' + PAGINA;
  }
  function enlaceWhatsApp(texto) { return 'https://wa.me/?text=' + encodeURIComponent(texto); }

  /* ---------- Calendario ---------- */
  var BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  function relojBase(i) {
    var p = Z.partes(i, BASE);
    return p.y + String(p.m).padStart(2, '0') + String(p.d).padStart(2, '0') + 'T' + String(p.h).padStart(2, '0') + String(p.min).padStart(2, '0') + '00';
  }
  function descripcion(e) {
    return (e.zoom ? 'Zoom: ' + e.zoom + '\n' : e.enlace ? e.enlace + '\n' : '') + 'Horario en tu país: ' + PAGINA;
  }
  function enlaceGoogle(e, ahora) {
    var i = Z.proxima(e, ahora, BASE);
    var fin = e.duracionMin ? new Date(i.getTime() + e.duracionMin * 60000) : i;
    var p = new URLSearchParams({
      action: 'TEMPLATE', text: e.titulo + (e.subtitulo ? ' · ' + e.subtitulo : '') + ' — Herederas del Reino',
      dates: relojBase(i) + '/' + relojBase(fin), ctz: BASE,
      recur: 'RRULE:FREQ=WEEKLY;BYDAY=' + e.diasSemana.map(function (d) { return BYDAY[d]; }).join(','),
      details: descripcion(e)
    });
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }
  function textoICS(e, ahora) {
    var i = Z.proxima(e, ahora, BASE);
    var lineas = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Herederas del Reino//Nuestro tiempo juntas//ES', 'CALSCALE:GREGORIAN',
      'BEGIN:VTIMEZONE', 'TZID:Europe/Madrid',
      'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
      'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
      'END:VTIMEZONE',
      'BEGIN:VEVENT',
      'UID:' + e.id + '@herederas-del-reino.github.io',
      'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''),
      'DTSTART;TZID=Europe/Madrid:' + relojBase(i)
    ];
    if (e.duracionMin) lineas.push('DURATION:PT' + e.duracionMin + 'M');
    lineas.push('RRULE:FREQ=WEEKLY;BYDAY=' + e.diasSemana.map(function (d) { return BYDAY[d]; }).join(','));
    lineas.push('SUMMARY:' + e.titulo + (e.subtitulo ? ' · ' + e.subtitulo : '') + ' — Herederas del Reino');
    lineas.push('DESCRIPTION:' + descripcion(e).replace(/\n/g, '\\n').replace(/[,;]/g, '\\$&'));
    if (e.zoom) lineas.push('URL:' + e.zoom);
    lineas.push('END:VEVENT', 'END:VCALENDAR');
    return lineas.join('\r\n');
  }
  function descargarICS(e) {
    var blob = new Blob([textoICS(e, new Date())], { type: 'text/calendar;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = e.id + '-herederas-del-reino.ics';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------- Aviso breve ---------- */
  var tAviso;
  function avisar(t) {
    var el = $('tj-aviso'); el.textContent = t; el.classList.add('visible');
    clearTimeout(tAviso); tAviso = setTimeout(function () { el.classList.remove('visible'); }, 3200);
  }

  /* ---------- Selector de país y ciudad con búsqueda ---------- */
  var boton = $('tj-selector-boton'), panel = $('tj-panel'), buscar = $('tj-buscar'), listaCiudades = $('tj-lista');
  var activa = -1, visibles = [];
  function opcionesSelector() {
    var auto = { pais: 'Automática', ciudad: 'la de este dispositivo (' + etiquetaLugar(detectada) + ')', zona: detectada, auto: true, buscar: 'automatica dispositivo' };
    return [auto].concat(opciones);
  }
  function filtrar() {
    var q = sinTildes(buscar.value.trim());
    visibles = opcionesSelector().filter(function (c) { return !q || sinTildes(c.pais + ' ' + c.ciudad + ' ' + (c.buscar || '')).indexOf(q) >= 0; });
    activa = visibles.length ? 0 : -1;
    listaCiudades.innerHTML = visibles.length ? visibles.map(function (c, k) {
      var sel = !c.auto && c.zona === zona && lugarDe(zona) === c;
      return '<li role="option" id="tj-op-' + k + '" class="tj-op' + (k === activa ? ' activa' : '') + (c.auto ? ' tj-op--auto' : '') + '" aria-selected="' + sel + '" data-k="' + k + '">' +
        '<b>' + esc(c.pais) + '</b><span>' + esc(c.ciudad) + '</span><small>' + esc(Z.etiquetaGMT(c.zona)) + '</small></li>';
    }).join('') : '<li class="tj-op tj-op--vacia">No encontramos ese lugar. Prueba con el nombre del país.</li>';
    buscar.setAttribute('aria-activedescendant', activa >= 0 ? 'tj-op-' + activa : '');
  }
  function marcar(k) {
    var ops = listaCiudades.querySelectorAll('.tj-op[data-k]');
    if (!ops.length) return;
    activa = (k + ops.length) % ops.length;
    ops.forEach(function (o, n) { o.classList.toggle('activa', n === activa); });
    ops[activa].scrollIntoView({ block: 'nearest' });
    buscar.setAttribute('aria-activedescendant', 'tj-op-' + activa);
  }
  function abrir() {
    panel.hidden = false; boton.setAttribute('aria-expanded', 'true');
    buscar.value = ''; filtrar(); buscar.focus();
  }
  function cerrar(devolverFoco) {
    if (panel.hidden) return;
    panel.hidden = true; boton.setAttribute('aria-expanded', 'false');
    if (devolverFoco) boton.focus();
  }
  function elegir(c) {
    zona = c.zona;
    if (c.auto) { try { localStorage.removeItem(CLAVE_ZONA); } catch (_) {} } else guardar(CLAVE_ZONA, zona);
    cerrar(true);
    todo(true);
    avisar('Listo: horarios en ' + etiquetaLugar(zona) + '.');
  }
  boton.addEventListener('click', function () { panel.hidden ? abrir() : cerrar(true); });
  buscar.addEventListener('input', filtrar);
  buscar.addEventListener('keydown', function (ev) {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); marcar(activa + 1); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); marcar(activa - 1); }
    else if (ev.key === 'Enter') { ev.preventDefault(); if (visibles[activa]) elegir(visibles[activa]); }
    else if (ev.key === 'Escape') { ev.preventDefault(); cerrar(true); }
  });
  listaCiudades.addEventListener('click', function (ev) {
    var li = ev.target.closest('.tj-op[data-k]');
    if (li) elegir(visibles[+li.getAttribute('data-k')]);
  });
  document.addEventListener('click', function (ev) {
    if (!panel.hidden && !ev.target.closest('.tj-selector')) cerrar(false);
    var cal = $('tj-cal-menu');
    if (!cal.hidden && !ev.target.closest('.tj-calendario')) { cal.hidden = true; $('tj-cal-boton').setAttribute('aria-expanded', 'false'); }
  });

  /* ---------- Formato de hora ---------- */
  var botonesFormato = document.querySelectorAll('.tj-formato__opcion');
  function pintarFormato() {
    botonesFormato.forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-formato') === '12') === doce)); });
  }
  botonesFormato.forEach(function (b) {
    b.addEventListener('click', function () {
      doce = b.getAttribute('data-formato') === '12';
      guardar(CLAVE_FORMATO, doce ? '12' : '24');
      pintarFormato(); todo(true);
    });
  });

  /* ---------- Botones de acción ---------- */
  $('tj-cal-boton').addEventListener('click', function () {
    var m = $('tj-cal-menu'); m.hidden = !m.hidden;
    this.setAttribute('aria-expanded', String(!m.hidden));
  });
  $('tj-cal-ics').addEventListener('click', function () {
    if (proximo) descargarICS(proximo);
    $('tj-cal-menu').hidden = true; $('tj-cal-boton').setAttribute('aria-expanded', 'false');
  });
  lista.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-cal]');
    if (!b) return;
    var e = ENCUENTROS.filter(function (x) { return x.id === b.getAttribute('data-cal'); })[0];
    if (e) { descargarICS(e); avisar('Se descargó el recordatorio de ' + e.titulo + '. Ábrelo para agregarlo a tu calendario.'); }
  });
  $('tj-compartir').addEventListener('click', function () {
    window.open(enlaceWhatsApp(textoTodos(new Date())), '_blank', 'noopener');
  });
  $('tj-copiar').addEventListener('click', function () {
    var t = textoTodos(new Date());
    var ok = function () { avisar('Horarios copiados. Pégalos donde quieras.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { avisar('No se pudo copiar automáticamente.'); });
    else avisar('Tu navegador no permite copiar automáticamente.');
  });

  /* ---------- Ciclo: un solo temporizador alineado al segundo ---------- */
  var timer = null, minutoPintado = -1;
  function todo(forzar) {
    var ahora = new Date();
    $('tj-selector-valor').textContent = etiquetaLugar(zona) + (leer(CLAVE_ZONA) ? '' : ' · automática');
    var nota = $('tj-digital-nota');
    nota.textContent = zona === detectada ? 'Es la zona horaria de este dispositivo.' : 'Estás viendo otra zona. Tu dispositivo está en ' + etiquetaLugar(detectada) + '.';
    pintarReloj(ahora);
    var min = Math.floor(ahora.getTime() / 60000);
    if (forzar || min !== minutoPintado || (proximoInst && ahora >= proximoInst)) {
      minutoPintado = min;
      pintarEncuentros(ahora);
      pintarProximo(ahora);
    }
    pintarCuenta(ahora);
  }
  function latir() {
    todo(false);
    timer = setTimeout(latir, 1000 - (Date.now() % 1000) + 5);
  }
  document.addEventListener('visibilitychange', function () {
    clearTimeout(timer); timer = null;
    if (!document.hidden) { ultimoSegundo = -1; latir(); }
  });

  pintarFormato();
  todo(true);
  latir();
})();
