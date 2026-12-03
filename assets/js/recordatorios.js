/* ==========================================================================
   Recordatorios de los encuentros (Web Push estándar).
   - Pide permiso solo cuando la persona pulsa «Activar recordatorios».
   - Guarda la suscripción en el servidor (config.js → push.servidor) con sus
     preferencias: qué encuentros, cuánto antes y si quiere avisos especiales.
   - Si push.servidor está vacío, la tarjeta no aparece.
   ========================================================================== */
(function () {
  'use strict';
  var C = window.HR_CONFIG || {};
  var SERVIDOR = ((C.push && C.push.servidor) || '').replace(/\/$/, '');
  var tarjeta = document.getElementById('recordatorios');
  if (!tarjeta || !SERVIDOR) return;

  var $ = function (id) { return document.getElementById(id); };
  var boton = $('recordatorios-activar'), form = $('recordatorios-preferencias'), estado = $('recordatorios-estado');
  var texto = $('recordatorios-texto'), cajaEnc = $('recordatorios-encuentros');
  var CLAVE = 'hr-recordatorios-preferencias';
  var ua = navigator.userAgent;
  var esIOS = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var enApp = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var soporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  var encuentros = (C.encuentros || []).concat((C.relojMundial && C.relojMundial.otrosEncuentros) || []);
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE)) || null; } catch (_) { return null; } }
  function guardar(p) { try { localStorage.setItem(CLAVE, JSON.stringify(p)); } catch (_) {} }
  function aviso(t, tipo) { estado.textContent = t; estado.className = 'recordatorios__estado' + (tipo ? ' recordatorios__estado--' + tipo : ''); }

  tarjeta.hidden = false;
  var atajo = document.getElementById('atajo-recordatorios');
  function verAtajo(v) { if (atajo) atajo.hidden = !v; }
  verAtajo(true);
  cajaEnc.innerHTML = encuentros.map(function (e) {
    return '<label><input type="checkbox" name="encuentro" value="' + esc(e.id) + '" checked> ' + esc(e.titulo) + '</label>';
  }).join('');

  /* Preferencias del formulario <-> objeto */
  function preferencias() {
    var enc = {};
    form.querySelectorAll('input[name="encuentro"]').forEach(function (i) { enc[i.value] = i.checked; });
    var antes = [];
    form.querySelectorAll('input[name="antes"]').forEach(function (i) { if (i.checked) antes.push(+i.value); });
    return { encuentros: enc, antes: antes, especiales: form.querySelector('input[name="especiales"]').checked };
  }
  function ponerPreferencias(p) {
    if (!p) return;
    form.querySelectorAll('input[name="encuentro"]').forEach(function (i) { i.checked = !p.encuentros || p.encuentros[i.value] !== false; });
    form.querySelectorAll('input[name="antes"]').forEach(function (i) { i.checked = !p.antes || p.antes.indexOf(+i.value) >= 0; });
    form.querySelector('input[name="especiales"]').checked = p.especiales !== false;
  }

  /* Servidor */
  function pedir(ruta, datos) {
    return fetch(SERVIDOR + ruta, {
      method: datos ? 'POST' : 'GET',
      headers: datos ? { 'Content-Type': 'application/json' } : {},
      body: datos ? JSON.stringify(datos) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ('Error ' + r.status));
        return j;
      });
    });
  }
  function claveAplicacion(b64) {
    var pad = '='.repeat((4 - b64.length % 4) % 4);
    var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var arr = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    return arr;
  }
  function zona() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) { return ''; } }
  function enviarSuscripcion(sub) {
    var p = preferencias(); guardar(p);
    return pedir('/suscribir', { suscripcion: sub.toJSON(), zona: zona(), preferencias: p });
  }
  // El service worker necesita saber a qué servidor avisar si el navegador renueva la suscripción
  function compartirServidorConSW() {
    if (!('caches' in window)) return;
    caches.open('hr-push-ajustes').then(function (c) {
      return c.put('/__hr-push-ajustes', new Response(JSON.stringify({ servidor: SERVIDOR }), { headers: { 'Content-Type': 'application/json' } }));
    }).catch(function () {});
  }

  function mostrarActivo() {
    verAtajo(false);
    boton.hidden = true; form.hidden = false;
    texto.textContent = 'Los recordatorios están activos en este dispositivo. Elige qué quieres recibir:';
  }
  function mostrarInactivo() { boton.hidden = false; form.hidden = true; verAtajo(true); }

  /* Estado inicial */
  if (!soporta) {
    boton.hidden = true;
    if (esIOS && !enApp) aviso('En iPhone, primero instala la app: toca Compartir → «Agregar a pantalla de inicio» y abre Herederas desde ese ícono. Ahí podrás activar los recordatorios.', 'info');
    else aviso('Este navegador no permite recibir notificaciones. Prueba con Chrome, Edge, Firefox o Safari actualizados.', 'info');
    return;
  }
  if (Notification.permission === 'denied') {
    aviso('Las notificaciones están bloqueadas para este sitio. Actívalas en los ajustes del navegador o del celular y vuelve a intentarlo.', 'error');
  }
  ponerPreferencias(leer());
  navigator.serviceWorker.ready.then(function (reg) {
    return reg.pushManager.getSubscription().then(function (sub) {
      if (sub && Notification.permission === 'granted') {
        mostrarActivo(); compartirServidorConSW();
        // Vuelve a registrar (por si el servidor la había dado de baja o cambió algo)
        enviarSuscripcion(sub).catch(function () {});
      } else mostrarInactivo();
    });
  }).catch(function () {});

  /* Activar */
  boton.addEventListener('click', function () {
    boton.disabled = true; aviso('Activando…');
    var permiso = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
    Promise.resolve(permiso).then(function (p) {
      if (p !== 'granted') throw new Error(p === 'denied' ? 'bloqueado' : 'sin-permiso');
      return Promise.all([navigator.serviceWorker.ready, pedir('/clave')]);
    }).then(function (r) {
      var reg = r[0], clave = r[1].clavePublica;
      return reg.pushManager.getSubscription().then(function (vieja) {
        return vieja || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveAplicacion(clave) });
      });
    }).then(enviarSuscripcion).then(function () {
      compartirServidorConSW(); mostrarActivo();
      aviso('¡Listo! Te avisaremos antes de cada encuentro.', 'ok');
    }).catch(function (e) {
      if (e.message === 'bloqueado') aviso('No diste permiso para notificaciones. Puedes activarlo en los ajustes del navegador o del celular.', 'error');
      else if (e.message === 'sin-permiso') aviso('Necesitamos tu permiso para enviarte los recordatorios.', 'info');
      else aviso('No pudimos activar los recordatorios. Revisa tu conexión e inténtalo de nuevo.', 'error');
    }).then(function () { boton.disabled = false; });
  });

  /* Cambiar preferencias (se guardan solas) */
  form.addEventListener('change', function () {
    navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) { mostrarInactivo(); return; }
      return enviarSuscripcion(sub).then(function () { aviso('Preferencias guardadas.', 'ok'); });
    }).catch(function () { aviso('No se pudieron guardar las preferencias. Inténtalo de nuevo.', 'error'); });
  });

  /* Desactivar */
  $('recordatorios-desactivar').addEventListener('click', function () {
    navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) return;
      var datos = sub.toJSON();
      return pedir('/baja', { endpoint: datos.endpoint, auth: datos.keys && datos.keys.auth }).catch(function () {}).then(function () { return sub.unsubscribe(); });
    }).then(function () {
      mostrarInactivo(); texto.textContent = 'Recibe un aviso en tu celular antes de cada encuentro, aunque no tengas la página abierta.';
      aviso('Recordatorios desactivados en este dispositivo.', 'info');
    }).catch(function () { aviso('No se pudo desactivar. Inténtalo de nuevo.', 'error'); });
  });
})();
