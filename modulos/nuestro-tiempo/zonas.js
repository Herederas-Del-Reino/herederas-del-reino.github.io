/* ==========================================================================
   Nuestro tiempo juntas — cálculo de horarios entre zonas horarias.
   Solo Intl.DateTimeFormat y zonas IANA: nada de diferencias fijas con UTC,
   así el horario de verano (España, Chile, EE. UU., …) se aplica solo.
   Funciona en el navegador (window.HRZonas) y en Node (pruebas).
   ========================================================================== */
(function (raiz, fabrica) {
  var api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.HRZonas = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var cache = {};

  function formateador(zona) {
    if (!cache[zona]) {
      cache[zona] = new Intl.DateTimeFormat('en-US', {
        timeZone: zona, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit',
        day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
    }
    return cache[zona];
  }

  /** Hora de reloj (año, mes, día, hora, minuto, segundo, día de la semana) de un instante en una zona */
  function partes(instante, zona) {
    var p = {};
    formateador(zona).formatToParts(instante).forEach(function (x) { p[x.type] = x.value; });
    return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute, s: +p.second, wd: WD[p.weekday] };
  }

  /** Diferencia (ms) entre la hora de reloj de la zona y UTC en ese instante */
  function desfase(zona, instante) {
    var t = Math.floor(instante.getTime() / 1000) * 1000;
    var p = partes(new Date(t), zona);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - t;
  }

  /** Instante real que corresponde a una hora de reloj en una zona (resuelve el cambio de hora) */
  function instanteEn(y, m, d, hh, mm, zona) {
    var g = Date.UTC(y, m - 1, d, hh, mm);
    var t = g - desfase(zona, new Date(g));
    t = g - desfase(zona, new Date(t));
    return new Date(t);
  }

  /**
   * Próximas ocurrencias de un encuentro semanal definido en la zona base.
   * evento: { diasSemana: [0-6], hora: "HH:MM", duracionMin?: number }
   * Un encuentro en curso (dentro de su duración) cuenta todavía como actual.
   */
  function ocurrencias(evento, ahora, zonaBase, cantidad) {
    var hm = evento.hora.split(':').map(Number);
    var b = partes(ahora, zonaBase);
    var dur = (evento.duracionMin || 0) * 60000;
    var lista = [];
    for (var k = -1; k < 15 && lista.length < (cantidad || 1); k++) {
      var dia = new Date(Date.UTC(b.y, b.m - 1, b.d + k));
      if (evento.diasSemana.indexOf(dia.getUTCDay()) < 0) continue;
      var inst = instanteEn(dia.getUTCFullYear(), dia.getUTCMonth() + 1, dia.getUTCDate(), hm[0], hm[1], zonaBase);
      if (inst.getTime() + dur > ahora.getTime()) lista.push(inst);
    }
    return lista;
  }
  function proxima(evento, ahora, zonaBase) { return ocurrencias(evento, ahora, zonaBase, 1)[0] || null; }

  /** ¿Está ocurriendo ahora? Solo si el encuentro tiene duración configurada */
  function enVivo(evento, ahora, zonaBase) {
    if (!evento.duracionMin) return false;
    var i = proxima(evento, ahora, zonaBase);
    return !!i && i.getTime() <= ahora.getTime() && ahora.getTime() < i.getTime() + evento.duracionMin * 60000;
  }

  /** Clave de fecha AAAA-MM-DD en una zona */
  function fechaClave(instante, zona) {
    var p = partes(instante, zona);
    return p.y + '-' + String(p.m).padStart(2, '0') + '-' + String(p.d).padStart(2, '0');
  }

  /** -1 si en la zona es el día anterior a la zona base, +1 si es el siguiente, 0 si es el mismo */
  function diferenciaDias(instante, zona, zonaBase) {
    var a = Date.parse(fechaClave(instante, zona)), b = Date.parse(fechaClave(instante, zonaBase));
    return Math.round((a - b) / 864e5);
  }

  /** Días de la semana (0-6) en que cae el encuentro en otra zona, en el orden de la base */
  function diasLocales(evento, zona, zonaBase, ahora) {
    var lista = ocurrencias(evento, ahora || new Date(), zonaBase, evento.diasSemana.length);
    return lista.map(function (i) { return partes(i, zona).wd; });
  }

  function hora(instante, zona, doce) {
    var t = new Intl.DateTimeFormat('es-CO', { hour: doce ? 'numeric' : '2-digit', minute: '2-digit', hour12: !!doce, hourCycle: doce ? 'h12' : 'h23', timeZone: zona }).format(instante);
    return t.replace(/ | /g, ' ').replace(/\s*a\.?\s*m\.?/i, ' a. m.').replace(/\s*p\.?\s*m\.?/i, ' p. m.');
  }

  /** «GMT-5», «GMT+1», «GMT+5:30» */
  function etiquetaGMT(zona, instante) {
    var min = Math.round(desfase(zona, instante || new Date()) / 60000);
    var s = min < 0 ? '-' : '+', a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
    return min === 0 ? 'GMT' : 'GMT' + s + h + (m ? ':' + String(m).padStart(2, '0') : '');
  }

  function cuentaRegresiva(ms) {
    var t = Math.max(0, Math.floor(ms / 1000));
    return { d: Math.floor(t / 86400), h: Math.floor(t % 86400 / 3600), m: Math.floor(t % 3600 / 60), s: t % 60 };
  }

  /** «lunes y viernes», «martes», «lunes, miércoles y viernes» */
  function listaDias(numeros) {
    var n = numeros.map(function (x) { return DIAS[x]; });
    return n.length < 2 ? (n[0] || '') : n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1];
  }

  return {
    DIAS: DIAS, partes: partes, desfase: desfase, instanteEn: instanteEn, ocurrencias: ocurrencias,
    proxima: proxima, enVivo: enVivo, fechaClave: fechaClave, diferenciaDias: diferenciaDias,
    diasLocales: diasLocales, hora: hora, etiquetaGMT: etiquetaGMT, cuentaRegresiva: cuentaRegresiva, listaDias: listaDias
  };
});
