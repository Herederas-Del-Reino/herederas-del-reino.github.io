/* Pruebas del cálculo de horarios de «Nuestro tiempo juntas».
   Ejecutar:  node --test herramientas/pruebas/
   Fechas de cambio de hora en 2026:
   - España: verano del 29 de marzo al 25 de octubre (UTC+2), resto UTC+1.
   - EE. UU.: verano del 8 de marzo al 1 de noviembre.
   - Chile (Santiago): horario de invierno (UTC-4) del 5 de abril al 6 de septiembre; el resto UTC-3. */
const test = require('node:test');
const assert = require('node:assert/strict');
const Z = require('../../modulos/nuestro-tiempo/zonas.js');

const MAD = 'Europe/Madrid';
const berea = { diasSemana: [1, 5], hora: '20:00' };          // lunes y viernes 20:00
const devocional = { diasSemana: [2], hora: '05:00' };        // martes 05:00
const amigas = { diasSemana: [3], hora: '18:00' };            // miércoles 18:00
const valientes = { diasSemana: [2], hora: '20:00' };         // martes 20:00

// Próxima ocurrencia vista desde un momento dado, mostrada en otra zona
const ver = (ev, desdeISO, zona) => {
  const i = Z.proxima(ev, new Date(desdeISO), MAD);
  return { dia: Z.DIAS[Z.partes(i, zona).wd], hora: Z.hora(i, zona, false), madrid: Z.hora(i, MAD, false), utc: i.toISOString() };
};

test('Berea en invierno: España UTC+1 → Colombia 14:00, mismo día', () => {
  const r = ver(berea, '2026-01-12T08:00:00Z', 'America/Bogota'); // lunes 12 ene
  assert.equal(r.madrid, '20:00');
  assert.equal(r.utc, '2026-01-12T19:00:00.000Z');
  assert.deepEqual([r.dia, r.hora], ['lunes', '14:00']);
});

test('Berea en verano de España (UTC+2) → Colombia 13:00', () => {
  const r = ver(berea, '2026-06-15T08:00:00Z', 'America/Bogota'); // lunes 15 jun
  assert.equal(r.utc, '2026-06-15T18:00:00.000Z');
  assert.deepEqual([r.dia, r.hora], ['lunes', '13:00']);
});

test('España cambia de hora: la última Berea de marzo antes y la primera después', () => {
  // viernes 27 mar 2026 (aún UTC+1) y lunes 30 mar 2026 (ya UTC+2)
  assert.equal(Z.proxima(berea, new Date('2026-03-27T10:00:00Z'), MAD).toISOString(), '2026-03-27T19:00:00.000Z');
  assert.equal(Z.proxima(berea, new Date('2026-03-28T10:00:00Z'), MAD).toISOString(), '2026-03-30T18:00:00.000Z');
  // octubre: viernes 23 (UTC+2) y lunes 26 (vuelve a UTC+1)
  assert.equal(Z.proxima(berea, new Date('2026-10-23T10:00:00Z'), MAD).toISOString(), '2026-10-23T18:00:00.000Z');
  assert.equal(Z.proxima(berea, new Date('2026-10-24T10:00:00Z'), MAD).toISOString(), '2026-10-26T19:00:00.000Z');
});

test('Estados Unidos cambia antes que España: tres semanas con 5 horas de diferencia', () => {
  assert.equal(ver(berea, '2026-03-02T08:00:00Z', 'America/New_York').hora, '14:00'); // lun 2 mar: 6 h
  assert.equal(ver(berea, '2026-03-09T08:00:00Z', 'America/New_York').hora, '15:00'); // lun 9 mar: EE. UU. ya en verano, España no
  assert.equal(ver(berea, '2026-03-30T08:00:00Z', 'America/New_York').hora, '14:00'); // lun 30 mar: ambos en verano
  assert.equal(ver(berea, '2026-10-26T08:00:00Z', 'America/New_York').hora, '15:00'); // lun 26 oct: España ya volvió, EE. UU. no
  assert.equal(ver(berea, '2026-11-02T08:00:00Z', 'America/New_York').hora, '14:00'); // lun 2 nov: ambos en invierno
});

test('Chile tiene el verano al revés que España', () => {
  assert.equal(ver(berea, '2026-01-12T08:00:00Z', 'America/Santiago').hora, '16:00'); // Chile UTC-3, España UTC+1
  assert.equal(ver(berea, '2026-06-15T08:00:00Z', 'America/Santiago').hora, '14:00'); // Chile UTC-4, España UTC+2
  assert.equal(ver(berea, '2026-09-07T08:00:00Z', 'America/Santiago').hora, '15:00'); // lun 7 sep: Chile UTC-3, España UTC+2
});

test('Devocional del martes 5:00 en España es el lunes por la noche en América', () => {
  const r = ver(devocional, '2026-01-12T08:00:00Z', 'America/Bogota');
  assert.deepEqual([r.dia, r.hora], ['lunes', '23:00']);
  assert.equal(Z.diferenciaDias(Z.proxima(devocional, new Date('2026-01-12T08:00:00Z'), MAD), 'America/Bogota', MAD), -1);
  assert.deepEqual(ver(devocional, '2026-01-12T08:00:00Z', 'America/Los_Angeles').dia, 'lunes');
  assert.deepEqual(ver(devocional, '2026-01-12T08:00:00Z', 'America/Mexico_City').hora, '22:00');
});

test('Entre Amigas del miércoles 18:00 es jueves de madrugada en Asia', () => {
  const r = ver(amigas, '2026-01-12T08:00:00Z', 'Asia/Tokyo');
  assert.deepEqual([r.dia, r.hora], ['jueves', '02:00']);
  assert.equal(Z.diferenciaDias(Z.proxima(amigas, new Date('2026-01-12T08:00:00Z'), MAD), 'Asia/Tokyo', MAD), 1);
});

test('Días locales de Berea en Colombia y en Japón', () => {
  assert.deepEqual(Z.diasLocales(berea, 'America/Bogota', MAD, new Date('2026-01-12T08:00:00Z')).sort(), [1, 5]);
  assert.deepEqual(Z.diasLocales(berea, 'Asia/Tokyo', MAD, new Date('2026-01-12T08:00:00Z')).sort(), [2, 6]);
  assert.equal(Z.listaDias([1, 5]), 'lunes y viernes');
});

test('Un encuentro en curso sigue siendo el actual mientras dura (si hay duración)', () => {
  const conDuracion = { ...valientes, duracionMin: 60 };
  const ahora = new Date('2026-01-13T19:30:00Z'); // martes 20:30 en España
  assert.equal(Z.enVivo(conDuracion, ahora, MAD), true);
  assert.equal(Z.proxima(conDuracion, ahora, MAD).toISOString(), '2026-01-13T19:00:00.000Z');
  assert.equal(Z.enVivo(valientes, ahora, MAD), false, 'sin duración configurada no se marca en vivo');
  assert.equal(Z.proxima(valientes, ahora, MAD).toISOString(), '2026-01-20T19:00:00.000Z');
});

test('Etiqueta GMT y cuenta regresiva', () => {
  assert.equal(Z.etiquetaGMT('America/Bogota', new Date('2026-01-12T00:00:00Z')), 'GMT-5');
  assert.equal(Z.etiquetaGMT(MAD, new Date('2026-07-01T00:00:00Z')), 'GMT+2');
  assert.equal(Z.etiquetaGMT('Asia/Kolkata', new Date('2026-07-01T00:00:00Z')), 'GMT+5:30');
  assert.deepEqual(Z.cuentaRegresiva(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000), { d: 2, h: 3, m: 4, s: 5 });
});

test('Formato de 12 horas', () => {
  const i = Z.proxima(berea, new Date('2026-01-12T08:00:00Z'), MAD);
  assert.equal(Z.hora(i, 'America/Bogota', true), '2:00 p. m.');
  assert.equal(Z.hora(Z.proxima(devocional, new Date('2026-01-12T08:00:00Z'), MAD), MAD, true), '5:00 a. m.');
});
