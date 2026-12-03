/* Panel de notificaciones de las administradoras.
   Inicia sesión con Supabase Auth; todo lo demás lo decide el servidor (función hr-push),
   que comprueba que la cuenta esté en la tabla hr_push_admins. */
(function () {
  'use strict';
  var P = (window.HR_CONFIG || {}).push || {};
  var SERVIDOR = (P.servidor || '').replace(/\/$/, '');
  var AUTH = (P.supabase || '').replace(/\/$/, ''), LLAVE = P.clavePublicaSupabase || '';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function msg(t) { $('av-mensaje').textContent = t; }
  if (!SERVIDOR || !AUTH || !LLAVE) { $('av-sin-servidor').hidden = false; return; }

  var token = null;
  try { token = sessionStorage.getItem('hr-avisos-token'); } catch (_) {}

  function api(ruta, metodo, datos) {
    return fetch(SERVIDOR + ruta, {
      method: metodo || 'GET',
      headers: Object.assign({ Authorization: 'Bearer ' + token }, datos ? { 'Content-Type': 'application/json' } : {}),
      body: datos ? JSON.stringify(datos) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) { salir(); throw new Error(j.error || 'Sesión no válida.'); }
        if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
        return j;
      });
    });
  }
  function salir() {
    token = null; try { sessionStorage.removeItem('hr-avisos-token'); } catch (_) {}
    $('av-panel').hidden = true; $('av-salir').hidden = true; $('av-entrar').hidden = false;
  }

  $('av-entrar').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    $('av-error-entrar').textContent = '';
    fetch(AUTH + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: { apikey: LLAVE, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: f.email.value.trim(), password: f.password.value })
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error('Correo o contraseña incorrectos.'); return j; }); })
      .then(function (j) {
        token = j.access_token; f.password.value = '';
        try { sessionStorage.setItem('hr-avisos-token', token); } catch (_) {}
        cargar();
      }).catch(function (err) { $('av-error-entrar').textContent = err.message; });
  });
  $('av-salir').addEventListener('click', salir);

  function fecha(iso) { return iso ? new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : '—'; }

  function cargar() {
    api('/admin/resumen').then(function (d) {
      $('av-entrar').hidden = true; $('av-panel').hidden = false; $('av-salir').hidden = false;
      var e7 = d.envios7dias || {};
      $('av-cifras').innerHTML =
        '<li><b>' + d.suscriptoras + '</b> dispositivos con recordatorios</li>' +
        '<li><b>' + (e7.enviado || 0) + '</b> enviados en 7 días</li>' +
        '<li><b>' + (e7.error || 0) + '</b> con error en 7 días</li>' +
        '<li>Última revisión: <b>' + esc(d.ultimoTick ? fecha(d.ultimoTick.en) : 'todavía ninguna') + '</b></li>';
      var r = d.recordatorios, f = $('av-recordatorios');
      f.activos.checked = r.activos !== false;
      f.querySelectorAll('input[name="antes"]').forEach(function (i) { i.checked = (r.antes || []).indexOf(+i.value) >= 0; });
      $('av-rec-encuentros').innerHTML = d.encuentros.map(function (en) {
        return '<label class="av__check"><input type="checkbox" name="enc" value="' + esc(en.id) + '"' + ((r.encuentros || {})[en.id] === false ? '' : ' checked') + '> ' + esc(en.titulo) + '</label>';
      }).join('');
      $('av-encuentro').innerHTML = '<option value="">Todas las que aceptan avisos especiales</option>' + d.encuentros.map(function (en) {
        return '<option value="' + esc(en.id) + '">Solo quienes siguen ' + esc(en.titulo) + '</option>';
      }).join('');
      $('av-lista').innerHTML = (d.avisos || []).map(function (a) {
        return '<tr><td>' + esc(a.titulo) + '</td><td>' + esc(fecha(a.programado)) + '</td><td>' + esc(a.estado) + '</td><td>' + a.enviados + (a.fallidos ? ' (' + a.fallidos + ' con error)' : '') + '</td><td>' +
          (a.estado === 'pendiente' ? '<label class="av__check"><input type="checkbox" data-aviso="' + a.id + '"' + (a.activo ? ' checked' : '') + '> activo</label>' : '—') + '</td></tr>';
      }).join('') || '<tr><td colspan="5">Todavía no hay avisos.</td></tr>';
    }).catch(function (err) { msg(err.message); if (!token) salir(); });
  }

  $('av-recordatorios').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, enc = {}, antes = [];
    f.querySelectorAll('input[name="enc"]').forEach(function (i) { enc[i.value] = i.checked; });
    f.querySelectorAll('input[name="antes"]').forEach(function (i) { if (i.checked) antes.push(+i.value); });
    api('/admin/recordatorios', 'POST', { activos: f.activos.checked, antes: antes, encuentros: enc })
      .then(function () { msg('Recordatorios guardados.'); cargar(); }).catch(function (err) { msg(err.message); });
  });

  $('av-nuevo').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target; $('av-error-nuevo').textContent = '';
    var prog = f.programado.value ? new Date(f.programado.value).toISOString() : null;
    api('/admin/avisos', 'POST', { titulo: f.titulo.value, cuerpo: f.cuerpo.value, url: f.url.value, encuentro: f.encuentro.value, programado: prog })
      .then(function () { f.reset(); msg(prog ? 'Aviso programado.' : 'Aviso guardado: sale en el próximo minuto.'); cargar(); })
      .catch(function (err) { $('av-error-nuevo').textContent = err.message; });
  });

  $('av-lista').addEventListener('change', function (e) {
    var i = e.target.closest('[data-aviso]'); if (!i) return;
    api('/admin/avisos/' + i.getAttribute('data-aviso'), 'PATCH', { activo: i.checked })
      .then(function () { msg(i.checked ? 'Aviso activado.' : 'Aviso desactivado.'); }).catch(function (err) { msg(err.message); cargar(); });
  });

  if (token) cargar(); else salir();
})();
