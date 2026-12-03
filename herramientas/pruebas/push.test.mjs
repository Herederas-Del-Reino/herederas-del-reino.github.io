// Pruebas del servidor de recordatorios (núcleo sin dependencias).
// Ejecutar: node --test herramientas/pruebas/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as N from '../../servidor/supabase/functions/hr-push/nucleo.ts';

const require = createRequire(import.meta.url);
const Z = require('../../modulos/nuestro-tiempo/zonas.js');
const te = new TextEncoder(), td = new TextDecoder();

// Vector oficial del RFC 8291, apéndice A
const V = {
  texto: 'When I grow up, I want to be a watermelon',
  asPriv: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPub: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPriv: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPub: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  sal: 'DGv6ra1nlYgDCS1FRnbzlw',
  esperado: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};
const jwk = (pub, priv) => {
  const r = N.deB64u(pub);
  return { kty: 'EC', crv: 'P-256', x: N.b64u(r.slice(1, 33)), y: N.b64u(r.slice(33, 65)), ...(priv ? { d: priv } : {}) };
};

// Descifrado del lado del navegador (para comprobar ida y vuelta)
async function descifrar(cuerpo, uaPub, uaPriv, auth) {
  const sal = cuerpo.slice(0, 16), idlen = cuerpo[20], asPub = cuerpo.slice(21, 21 + idlen), datos = cuerpo.slice(21 + idlen);
  const priv = await crypto.subtle.importKey('jwk', jwk(uaPub, uaPriv), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const pubAs = await crypto.subtle.importKey('jwk', jwk(N.b64u(asPub)), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pubAs }, priv, 256));
  const hk = async (s, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const ua = N.deB64u(uaPub);
  const info = new Uint8Array([...te.encode('WebPush: info\0'), ...ua, ...asPub]);
  const ikm = await hk(N.deB64u(auth), ecdh, info, 32);
  const cek = await hk(sal, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(sal, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const claro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), datos));
  assert.equal(claro[claro.length - 1], 2, 'delimitador de último registro');
  return td.decode(claro.slice(0, -1));
}

test('Cifrado idéntico al vector oficial del RFC 8291', async () => {
  const cuerpo = await N.cifrar(te.encode(V.texto), V.uaPub, V.auth, { sal: N.deB64u(V.sal), privada: jwk(V.asPub, V.asPriv), publica: N.deB64u(V.asPub) });
  assert.equal(N.b64u(cuerpo), V.esperado);
});

test('Ida y vuelta con claves nuevas: el navegador lo puede descifrar', async () => {
  const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = N.b64u(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)));
  const priv = (await crypto.subtle.exportKey('jwk', par.privateKey)).d;
  const auth = N.b64u(crypto.getRandomValues(new Uint8Array(16)));
  const msg = JSON.stringify({ titulo: 'Berea empieza en 15 minutos', url: '/modulos/nuestro-tiempo/' });
  const cuerpo = await N.cifrar(te.encode(msg), pub, auth);
  assert.equal(await descifrar(cuerpo, pub, priv, auth), msg);
});

test('Firma VAPID válida (ES256) con aud del servicio push', async () => {
  const v = await N.crearClavesVapid();
  const jwt = await N.firmaVapid('https://fcm.googleapis.com/fcm/send/abc', v.privadaJwk, 'https://herederas-del-reino.github.io/', 1_800_000_000);
  const [c, p, f] = jwt.split('.');
  const carga = JSON.parse(td.decode(N.deB64u(p)));
  assert.deepEqual(carga, { aud: 'https://fcm.googleapis.com', exp: 1_800_000_000 + 43200, sub: 'https://herederas-del-reino.github.io/' });
  const pub = await crypto.subtle.importKey('jwk', jwk(v.publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, N.deB64u(f), te.encode(c + '.' + p)));
  assert.equal(N.deB64u(v.publica).length, 65);
});

test('Solo se aceptan servicios push conocidos', () => {
  assert.ok(N.endpointValido('https://fcm.googleapis.com/fcm/send/x'));
  assert.ok(N.endpointValido('https://web.push.apple.com/QG'));
  assert.ok(N.endpointValido('https://updates.push.services.mozilla.com/wpush/v2/x'));
  assert.ok(N.endpointValido('https://wns2-par02p.notify.windows.com/w/?token=x'));
  assert.ok(!N.endpointValido('http://fcm.googleapis.com/x'));
  assert.ok(!N.endpointValido('https://ejemplo.com/x'));
  assert.ok(!N.endpointValido('https://fcm.googleapis.com.ejemplo.com/x'));
});

// Encuentros tal como están en config.js
const ventana = {};
new Function('window', readFileSync(new URL('../../assets/js/config.js', import.meta.url), 'utf8'))(ventana);
const ENC = ventana.HR_CONFIG.encuentros;

test('Recordatorios 1 hora y 15 minutos antes, en el instante real (invierno en España)', () => {
  // Berea lunes 12 ene 2026 20:00 Madrid = 19:00Z
  const a1 = N.recordatoriosDebidos(ENC, Z, 'Europe/Madrid', new Date('2026-01-12T18:00:30Z'), [60, 15]);
  assert.deepEqual(a1.map((p) => p.clave), ['berea|2026-01-12T19:00:00.000Z|60']);
  const a2 = N.recordatoriosDebidos(ENC, Z, 'Europe/Madrid', new Date('2026-01-12T18:45:00Z'), [60, 15]);
  assert.deepEqual(a2.map((p) => p.clave), ['berea|2026-01-12T19:00:00.000Z|15']);
  assert.equal(N.recordatoriosDebidos(ENC, Z, 'Europe/Madrid', new Date('2026-01-12T18:30:00Z'), [60, 15]).length, 0);
  assert.equal(N.recordatoriosDebidos(ENC, Z, 'Europe/Madrid', new Date('2026-01-12T19:00:00Z'), [60, 15]).length, 0, 'ya empezó');
});

test('Horario de verano de España: el aviso se adelanta una hora en UTC', () => {
  // Berea lunes 15 jun 2026 20:00 Madrid = 18:00Z → aviso de 15 min a las 17:45Z
  const a = N.recordatoriosDebidos(ENC, Z, 'Europe/Madrid', new Date('2026-06-15T17:45:00Z'), [15]);
  assert.deepEqual(a.map((p) => p.clave), ['berea|2026-06-15T18:00:00.000Z|15']);
  // Devocional martes 5:00 Madrid en invierno = 04:00Z → aviso de 1 h a las 03:00Z (lunes por la noche en América)
  const d = N.recordatoriosDebidos(ENC, Z, 'Europe/Madrid', new Date('2026-01-13T03:02:00Z'), [60]);
  assert.deepEqual(d.map((p) => p.clave), ['devocional|2026-01-13T04:00:00.000Z|60']);
});

test('La clave es la misma en cada minuto de la ventana (evita duplicados)', () => {
  const claves = new Set();
  for (let m = 0; m < 10; m++) N.recordatoriosDebidos(ENC, Z, 'Europe/Madrid', new Date(Date.parse('2026-01-12T18:45:00Z') + m * 60000), [15]).forEach((p) => claves.add(p.clave));
  assert.equal(claves.size, 1);
});

test('Preferencias de cada integrante', () => {
  assert.ok(N.quiereRecordatorio({}, 'berea', 60));
  assert.ok(!N.quiereRecordatorio({ encuentros: { berea: false } }, 'berea', 60));
  assert.ok(!N.quiereRecordatorio({ antes: [15] }, 'berea', 60));
  assert.ok(N.quiereRecordatorio({ antes: [15], encuentros: { berea: true } }, 'berea', 15));
  const m = N.mensajeRecordatorio({ encuentro: ENC[0], inicio: new Date('2026-01-12T19:00:00Z'), minutosAntes: 15 }, 'https://herederas-del-reino.github.io');
  assert.equal(m.titulo, 'Berea empieza en 15 minutos');
  assert.ok(m.url.startsWith('https://herederas-del-reino.github.io/modulos/nuestro-tiempo/'));
});
