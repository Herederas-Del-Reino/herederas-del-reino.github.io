// =============================================================================
// Núcleo de «hr-push» (sin dependencias): Web Push estándar con WebCrypto.
//  - Cifrado del mensaje: RFC 8291 (aes128gcm, RFC 8188).
//  - Identificación del servidor: VAPID, RFC 8292 (JWT ES256).
//  - Cálculo de recordatorios a partir de los encuentros del sitio (zonas.js).
// Funciona en Supabase Edge (Deno) y en Node 24 (pruebas).
// =============================================================================

const te = new TextEncoder();

export function b64u(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function deB64u(texto: string): Uint8Array {
  const pad = '='.repeat((4 - (texto.length % 4)) % 4);
  const bin = atob((texto + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function unir(...partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}
async function hkdf(sal: Uint8Array, ikm: Uint8Array, info: Uint8Array, largo: number): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, k, largo * 8));
}

// Clave pública P-256 «sin comprimir» (65 bytes) -> JWK con x/y
function jwkPublica(raw: Uint8Array) {
  return { kty: 'EC', crv: 'P-256', x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33, 65)), ext: true };
}

/** Claves VAPID nuevas: privada en JWK (se guarda en la base) y pública en base64url (va al navegador). */
export async function crearClavesVapid() {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const privada = await crypto.subtle.exportKey('jwk', par.privateKey);
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  return { privadaJwk: privada, publica: b64u(publica) };
}

/** JWT VAPID firmado (ES256). aud = origen del servicio push. */
export async function firmaVapid(endpoint: string, privadaJwk: JsonWebKey, contacto: string, ahoraSeg?: number) {
  const aud = new URL(endpoint).origin;
  const exp = (ahoraSeg ?? Math.floor(Date.now() / 1000)) + 12 * 3600;
  const cab = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const carga = b64u(te.encode(JSON.stringify({ aud, exp, sub: contacto })));
  const clave = await crypto.subtle.importKey('jwk', privadaJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const firma = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clave, te.encode(cab + '.' + carga)));
  return cab + '.' + carga + '.' + b64u(firma); // WebCrypto ya entrega r||s (formato JWS)
}

/**
 * Cifra el mensaje para un navegador (RFC 8291). Devuelve el cuerpo listo para enviar.
 * `fijo` solo se usa en pruebas (vectores del RFC).
 */
export async function cifrar(texto: Uint8Array, p256dh: string, auth: string,
  fijo?: { sal: Uint8Array; privada: JsonWebKey; publica: Uint8Array }) {
  const uaPublica = deB64u(p256dh);
  const secretoAuth = deB64u(auth);
  let asPrivada: CryptoKey, asPublica: Uint8Array;
  if (fijo) {
    asPrivada = await crypto.subtle.importKey('jwk', fijo.privada, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    asPublica = fijo.publica;
  } else {
    const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    asPrivada = par.privateKey;
    asPublica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  }
  const uaClave = await crypto.subtle.importKey('jwk', jwkPublica(uaPublica), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secretoEcdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaClave }, asPrivada, 256));
  const ikm = await hkdf(secretoAuth, secretoEcdh, unir(te.encode('WebPush: info\0'), uaPublica, asPublica), 32);
  const sal = fijo ? fijo.sal : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sal, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const claveAes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, claveAes, unir(texto, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return unir(sal, rs, new Uint8Array([asPublica.length]), asPublica, cifrado);
}

export type Suscripcion = { endpoint: string; p256dh: string; auth: string };
export type Vapid = { privadaJwk: JsonWebKey; publica: string; contacto: string };

/** Envía una notificación. Devuelve el código HTTP del servicio push (201 = entregada al servicio). */
export async function enviarPush(sub: Suscripcion, datos: unknown, vapid: Vapid, opciones: { ttl?: number; tema?: string; urgencia?: string } = {}) {
  const cuerpo = await cifrar(te.encode(JSON.stringify(datos)), sub.p256dh, sub.auth);
  const jwt = await firmaVapid(sub.endpoint, vapid.privadaJwk, vapid.contacto);
  const cabeceras: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    'Content-Encoding': 'aes128gcm',
    TTL: String(opciones.ttl ?? 3600),
    Urgency: opciones.urgencia ?? 'high',
    Authorization: `vapid t=${jwt}, k=${vapid.publica}`,
  };
  if (opciones.tema) cabeceras.Topic = opciones.tema.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const r = await fetch(sub.endpoint, { method: 'POST', headers: cabeceras, body: cuerpo });
  return { estado: r.status, detalle: r.ok ? '' : (await r.text().catch(() => '')).slice(0, 200) };
}

/** Solo servicios push conocidos (evita que alguien registre direcciones arbitrarias). */
export function endpointValido(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:') return false;
    return /(^|\.)fcm\.googleapis\.com$|(^|\.)push\.services\.mozilla\.com$|(^|\.)push\.apple\.com$|(^|\.)notify\.windows\.com$|(^|\.)push\.api\.chromium\.org$/.test(u.hostname);
  } catch { return false; }
}

// -----------------------------------------------------------------------------
// Recordatorios: qué avisos tocan ahora. Usa los encuentros y el cálculo de
// zonas horarias del propio sitio (config.js + zonas.js), sin copiarlos.
// -----------------------------------------------------------------------------
export type Encuentro = { id: string; titulo: string; subtitulo?: string; diasSemana: number[]; hora: string };
export type Pendiente = { clave: string; encuentro: Encuentro; inicio: Date; minutosAntes: number };

/**
 * Recordatorios que deben salir en este momento.
 * Un aviso «L minutos antes» sale cuando ahora ∈ [inicio − L, inicio − L + ventana) y el encuentro no ha empezado.
 */
export function recordatoriosDebidos(encuentros: Encuentro[], Z: any, zonaBase: string, ahora: Date, antes: number[], ventanaMin = 10): Pendiente[] {
  const out: Pendiente[] = [];
  for (const e of encuentros) {
    const inicio: Date | null = Z.proxima({ diasSemana: e.diasSemana, hora: e.hora }, ahora, zonaBase);
    if (!inicio || inicio.getTime() <= ahora.getTime()) continue;
    for (const L of antes) {
      const desde = inicio.getTime() - L * 60000;
      if (ahora.getTime() >= desde && ahora.getTime() < desde + ventanaMin * 60000) {
        out.push({ clave: `${e.id}|${inicio.toISOString()}|${L}`, encuentro: e, inicio, minutosAntes: L });
      }
    }
  }
  return out;
}

/** Texto del recordatorio (la hora exacta la muestra cada teléfono; aquí solo «en 1 hora / en 15 minutos»). */
export function mensajeRecordatorio(p: Pendiente, sitio: string) {
  const cuando = p.minutosAntes >= 60 ? (p.minutosAntes === 60 ? 'en 1 hora' : `en ${Math.round(p.minutosAntes / 60)} horas`) : `en ${p.minutosAntes} minutos`;
  return {
    titulo: `${p.encuentro.titulo} empieza ${cuando}`,
    cuerpo: 'Te esperamos, Hija del Rey. Toca para ver el horario y entrar al encuentro.',
    url: `${sitio}/modulos/nuestro-tiempo/?encuentro=${encodeURIComponent(p.encuentro.id)}`,
    etiqueta: `hr-${p.encuentro.id}-${p.inicio.toISOString().slice(0, 16)}`,
  };
}

/** ¿Quiere esta suscripción el aviso? (preferencias guardadas desde el sitio) */
export function quiereRecordatorio(pref: any, encuentroId: string, minutosAntes: number): boolean {
  const p = pref || {};
  if (p.encuentros && p.encuentros[encuentroId] === false) return false;
  if (Array.isArray(p.antes) && !p.antes.includes(minutosAntes)) return false;
  return true;
}

/** Carga config.js y zonas.js publicados en el sitio y los evalúa aislados. */
export async function cargarDatosSitio(sitio: string) {
  const [cfg, zonas] = await Promise.all([
    fetch(`${sitio}/assets/js/config.js`, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('config.js ' + r.status); return r.text(); }),
    fetch(`${sitio}/modulos/nuestro-tiempo/zonas.js`, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('zonas.js ' + r.status); return r.text(); }),
  ]);
  const ventana: any = {};
  new Function('window', cfg)(ventana);
  const modulo: any = { exports: {} };
  new Function('module', 'self', zonas)(modulo, {});
  const C = ventana.HR_CONFIG || {};
  const encuentros: Encuentro[] = (C.encuentros || []).concat((C.relojMundial && C.relojMundial.otrosEncuentros) || [])
    .map((e: any) => ({ id: e.id, titulo: e.titulo, subtitulo: e.subtitulo, diasSemana: e.diasSemana, hora: e.hora }));
  return { encuentros, Z: modulo.exports, zonaBase: C.zonaHorariaBase || 'Europe/Madrid' };
}
