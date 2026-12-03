// ARCHIVO GENERADO — no editar. Fuente: nucleo.ts + index.ts
// =============================================================================
// Núcleo de «hr-push» (sin dependencias): Web Push estándar con WebCrypto.
//  - Cifrado del mensaje: RFC 8291 (aes128gcm, RFC 8188).
//  - Identificación del servidor: VAPID, RFC 8292 (JWT ES256).
//  - Cálculo de recordatorios a partir de los encuentros del sitio (zonas.js).
// Funciona en Supabase Edge (Deno) y en Node 24 (pruebas).
// =============================================================================

const te = new TextEncoder();

function b64u(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function deB64u(texto: string): Uint8Array {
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
async function crearClavesVapid() {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const privada = await crypto.subtle.exportKey('jwk', par.privateKey);
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  return { privadaJwk: privada, publica: b64u(publica) };
}

/** JWT VAPID firmado (ES256). aud = origen del servicio push. */
async function firmaVapid(endpoint: string, privadaJwk: JsonWebKey, contacto: string, ahoraSeg?: number) {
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
async function cifrar(texto: Uint8Array, p256dh: string, auth: string,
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

type Suscripcion = { endpoint: string; p256dh: string; auth: string };
type Vapid = { privadaJwk: JsonWebKey; publica: string; contacto: string };

/** Envía una notificación. Devuelve el código HTTP del servicio push (201 = entregada al servicio). */
async function enviarPush(sub: Suscripcion, datos: unknown, vapid: Vapid, opciones: { ttl?: number; tema?: string; urgencia?: string } = {}) {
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
function endpointValido(endpoint: string): boolean {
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
type Encuentro = { id: string; titulo: string; subtitulo?: string; diasSemana: number[]; hora: string };
type Pendiente = { clave: string; encuentro: Encuentro; inicio: Date; minutosAntes: number };

/**
 * Recordatorios que deben salir en este momento.
 * Un aviso «L minutos antes» sale cuando ahora ∈ [inicio − L, inicio − L + ventana) y el encuentro no ha empezado.
 */
function recordatoriosDebidos(encuentros: Encuentro[], Z: any, zonaBase: string, ahora: Date, antes: number[], ventanaMin = 10): Pendiente[] {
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
function mensajeRecordatorio(p: Pendiente, sitio: string) {
  const cuando = p.minutosAntes >= 60 ? (p.minutosAntes === 60 ? 'en 1 hora' : `en ${Math.round(p.minutosAntes / 60)} horas`) : `en ${p.minutosAntes} minutos`;
  return {
    titulo: `${p.encuentro.titulo} empieza ${cuando}`,
    cuerpo: 'Te esperamos, Hija del Rey. Toca para ver el horario y entrar al encuentro.',
    url: `${sitio}/modulos/nuestro-tiempo/?encuentro=${encodeURIComponent(p.encuentro.id)}`,
    etiqueta: `hr-${p.encuentro.id}-${p.inicio.toISOString().slice(0, 16)}`,
  };
}

/** ¿Quiere esta suscripción el aviso? (preferencias guardadas desde el sitio) */
function quiereRecordatorio(pref: any, encuentroId: string, minutosAntes: number): boolean {
  const p = pref || {};
  if (p.encuentros && p.encuentros[encuentroId] === false) return false;
  if (Array.isArray(p.antes) && !p.antes.includes(minutosAntes)) return false;
  return true;
}

/** Carga config.js y zonas.js publicados en el sitio y los evalúa aislados. */
async function cargarDatosSitio(sitio: string) {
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

// ---- index.ts ----
// =============================================================================
// Función «hr-push» (Supabase Edge Functions, plan gratuito) — Herederas del Reino
// Rutas:
//   GET  /clave        clave pública VAPID (la crea la primera vez y la guarda)
//   POST /suscribir    alta o cambio de preferencias de una integrante
//   POST /baja         baja (pide endpoint + auth de esa misma suscripción)
//   POST /renovar      el navegador cambió la suscripción (service worker)
//   POST /tick         cada minuto, desde pg_cron (cabecera x-cron-token)
//   /admin/...         panel de administradoras (sesión de Supabase Auth + tabla hr_push_admins)
// Configuración: "Verify JWT" desactivado (la función hace su propia verificación).
// Secretos: ninguno en el código. SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y
// SUPABASE_ANON_KEY los pone Supabase solo. Claves VAPID y token del cron viven en la base.
// =============================================================================

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SITIO = (Deno.env.get('HR_SITIO') ?? 'https://herederas-del-reino.github.io').replace(/\/$/, '');
const ORIGENES = [SITIO, 'http://localhost:5500'];
const CONTACTO = SITIO + '/';

// ---------- Base de datos (PostgREST con la clave de servicio; solo en el servidor) ----------
async function db(ruta: string, opciones: RequestInit & { preferir?: string } = {}) {
  const r = await fetch(`${URL_SB}/rest/v1/${ruta}`, {
    ...opciones,
    headers: { apikey: SERVICIO, Authorization: `Bearer ${SERVICIO}`, 'Content-Type': 'application/json', ...(opciones.preferir ? { Prefer: opciones.preferir } : {}), ...(opciones.headers || {}) },
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`db ${r.status}: ${texto.slice(0, 200)}`);
  return texto ? JSON.parse(texto) : null;
}
async function ajuste(clave: string) {
  const f = await db(`hr_push_ajustes?clave=eq.${encodeURIComponent(clave)}&select=valor`);
  return f && f[0] ? f[0].valor : null;
}
async function guardarAjuste(clave: string, valor: unknown) {
  await db('hr_push_ajustes?on_conflict=clave', { method: 'POST', body: JSON.stringify({ clave, valor }), preferir: 'resolution=merge-duplicates' });
}
async function vapid() {
  let v = await ajuste('vapid');
  if (!v) {
    const n = await crearClavesVapid();
    // Solo se guarda si todavía no existe (dos llamadas a la vez no crean claves distintas)
    await db('hr_push_ajustes?on_conflict=clave', { method: 'POST', body: JSON.stringify({ clave: 'vapid', valor: n }), preferir: 'resolution=ignore-duplicates' });
    v = await ajuste('vapid');
  }
  return { privadaJwk: v.privadaJwk, publica: v.publica, contacto: CONTACTO };
}
async function configRecordatorios() {
  return { activos: true, antes: [60, 15], encuentros: {}, ...(await ajuste('recordatorios') || {}) };
}

// ---------- Respuestas ----------
function cors(origen: string | null) {
  const o = origen && ORIGENES.includes(origen) ? origen : SITIO;
  return { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', Vary: 'Origin' };
}
const json = (datos: unknown, estado = 200, c: Record<string, string> = {}) =>
  new Response(JSON.stringify(datos), { status: estado, headers: { 'Content-Type': 'application/json; charset=utf-8', ...c } });

// ---------- Envío a un grupo con prevención de duplicados ----------
// Se reserva la clave (clave + suscripción) en hr_push_envios ANTES de enviar: si ya existía, no se envía.
async function enviarAGrupo(clave: string, subs: any[], datos: unknown, tema: string) {
  if (!subs.length) return { enviados: 0, fallidos: 0, omitidos: 0 };
  const reservadas: any[] = await db('hr_push_envios?on_conflict=clave,suscripcion', {
    method: 'POST', preferir: 'resolution=ignore-duplicates,return=representation',
    body: JSON.stringify(subs.map((s) => ({ clave, suscripcion: s.id, estado: 'enviando' }))),
  }) || [];
  const ids = new Set(reservadas.map((r) => r.suscripcion));
  const v = await vapid();
  let enviados = 0, fallidos = 0;
  for (const s of subs.filter((x) => ids.has(x.id))) {
    let estado = 0, detalle = '';
    try { ({ estado, detalle } = await enviarPush(s, datos, v, { tema, ttl: 3600 })); } catch (e) { detalle = String(e).slice(0, 200); }
    const ok = estado >= 200 && estado < 300;
    ok ? enviados++ : fallidos++;
    await db(`hr_push_envios?clave=eq.${encodeURIComponent(clave)}&suscripcion=eq.${s.id}`, { method: 'PATCH', body: JSON.stringify({ estado: ok ? 'enviado' : 'error', detalle: ok ? null : `${estado} ${detalle}` }) });
    if (ok) await db(`hr_push_suscripciones?id=eq.${s.id}`, { method: 'PATCH', body: JSON.stringify({ ultimo_ok: new Date().toISOString(), fallos: 0 }) });
    else if (estado === 404 || estado === 410) await db(`hr_push_suscripciones?id=eq.${s.id}`, { method: 'DELETE' }); // vencida o revocada
    else await db('rpc/hr_push_sumar_fallo', { method: 'POST', body: JSON.stringify({ p_id: s.id }) }); // tras 5 fallos seguidos se desactiva
  }
  return { enviados, fallidos, omitidos: subs.length - ids.size };
}

// ---------- Tarea de cada minuto ----------
async function tick() {
  const ahora = new Date();
  const resumen: any = { recordatorios: [], avisos: [] };
  const cfg = await configRecordatorios();
  const subs: any[] = await db('hr_push_suscripciones?activa=is.true&select=id,endpoint,p256dh,auth,preferencias');

  if (cfg.activos) {
    const { encuentros, Z, zonaBase } = await cargarDatosSitio(SITIO);
    const activos = encuentros.filter((e) => cfg.encuentros[e.id] !== false);
    for (const p of recordatoriosDebidos(activos, Z, zonaBase, ahora, cfg.antes)) {
      const grupo = subs.filter((s) => quiereRecordatorio(s.preferencias, p.encuentro.id, p.minutosAntes));
      const r = await enviarAGrupo(p.clave, grupo, mensajeRecordatorio(p, SITIO), `${p.encuentro.id}${p.minutosAntes}`);
      resumen.recordatorios.push({ clave: p.clave, ...r });
    }
  }

  // Avisos de administradoras que ya tocan (se «toman» uno a uno para que dos ejecuciones no los repitan)
  const pendientes: any[] = await db(`hr_push_avisos?estado=eq.pendiente&activo=is.true&programado=lte.${ahora.toISOString()}&select=*&order=programado`);
  for (const a of pendientes) {
    const tomado: any[] = await db(`hr_push_avisos?id=eq.${a.id}&estado=eq.pendiente`, { method: 'PATCH', preferir: 'return=representation', body: JSON.stringify({ estado: 'enviando' }) });
    if (!tomado.length) continue;
    // Aviso de un encuentro concreto: solo a quienes siguen ese encuentro
    const grupo = subs.filter((s) => (s.preferencias || {}).especiales !== false && (!a.encuentro || (s.preferencias?.encuentros || {})[a.encuentro] !== false));
    const r = await enviarAGrupo(`aviso|${a.id}`, grupo, { titulo: a.titulo, cuerpo: a.cuerpo, url: a.url || `${SITIO}/`, etiqueta: `hr-aviso-${a.id}` }, `aviso${a.id}`);
    await db(`hr_push_avisos?id=eq.${a.id}`, { method: 'PATCH', body: JSON.stringify({ estado: 'enviado', enviado: new Date().toISOString(), enviados: r.enviados, fallidos: r.fallidos }) });
    resumen.avisos.push({ id: a.id, ...r });
  }
  await guardarAjuste('ultimo_tick', { en: ahora.toISOString(), ...resumen });
  // Limpieza: registros de envío de más de 60 días
  await db(`hr_push_envios?creado=lt.${new Date(ahora.getTime() - 60 * 864e5).toISOString()}`, { method: 'DELETE' });
  return resumen;
}

// ---------- Administradoras ----------
async function administradora(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || !ANON) return null;
  const r = await fetch(`${URL_SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json();
  const f = await db(`hr_push_admins?user_id=eq.${u.id}&select=user_id`);
  return f && f.length ? u : null;
}

function texto(v: unknown, max: number) { return String(v ?? '').trim().slice(0, max); }

async function rutasAdmin(req: Request, ruta: string, u: any) {
  if (req.method === 'GET' && ruta === '/admin/resumen') {
    const [subs, avisos, cfg, ultimo, envios] = await Promise.all([
      db('hr_push_suscripciones?select=id,activa,creada,ultimo_ok,fallos'),
      db('hr_push_avisos?select=*&order=creado.desc&limit=50'),
      configRecordatorios(), ajuste('ultimo_tick'),
      db(`hr_push_envios?creado=gte.${new Date(Date.now() - 7 * 864e5).toISOString()}&select=clave,estado`),
    ]);
    const porEstado: Record<string, number> = {};
    for (const e of envios) porEstado[e.estado] = (porEstado[e.estado] || 0) + 1;
    const { encuentros } = await cargarDatosSitio(SITIO);
    return json({ suscriptoras: subs.filter((s: any) => s.activa).length, inactivas: subs.filter((s: any) => !s.activa).length, avisos, recordatorios: cfg, ultimoTick: ultimo, envios7dias: porEstado, encuentros: encuentros.map((e) => ({ id: e.id, titulo: e.titulo })) });
  }
  const datos = await req.json().catch(() => ({}));
  if (req.method === 'POST' && ruta === '/admin/avisos') {
    const titulo = texto(datos.titulo, 80), cuerpo = texto(datos.cuerpo, 240);
    if (!titulo || !cuerpo) return json({ error: 'Falta el título o el texto.' }, 400);
    let url = texto(datos.url, 300);
    if (url && !/^https:\/\//.test(url) && !url.startsWith('/')) return json({ error: 'El enlace debe empezar por https://' }, 400);
    if (url.startsWith('/')) url = SITIO + url;
    const programado = datos.programado ? new Date(datos.programado) : new Date();
    if (isNaN(programado.getTime())) return json({ error: 'Fecha no válida.' }, 400);
    const fila = await db('hr_push_avisos', { method: 'POST', preferir: 'return=representation', body: JSON.stringify({ titulo, cuerpo, url: url || null, encuentro: texto(datos.encuentro, 40) || null, programado: programado.toISOString(), creado_por: u.email }) });
    return json(fila[0], 201);
  }
  const m = ruta.match(/^\/admin\/avisos\/(\d+)$/);
  if (req.method === 'PATCH' && m) {
    const cambios: any = {};
    if (typeof datos.activo === 'boolean') cambios.activo = datos.activo;
    const fila = await db(`hr_push_avisos?id=eq.${m[1]}&estado=eq.pendiente`, { method: 'PATCH', preferir: 'return=representation', body: JSON.stringify(cambios) });
    return fila.length ? json(fila[0]) : json({ error: 'Ese aviso ya se envió.' }, 409);
  }
  if (req.method === 'POST' && ruta === '/admin/recordatorios') {
    const antes = (Array.isArray(datos.antes) ? datos.antes : [60, 15]).map(Number).filter((n: number) => [5, 10, 15, 30, 60, 120, 1440].includes(n));
    const encuentros: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(datos.encuentros || {})) encuentros[texto(k, 40)] = v !== false;
    const cfg = { activos: datos.activos !== false, antes: [...new Set(antes)].sort((a, b) => b - a), encuentros };
    await guardarAjuste('recordatorios', cfg);
    return json(cfg);
  }
  return json({ error: 'Ruta no encontrada' }, 404);
}

// ---------- Servidor ----------
Deno.serve(async (req) => {
  const c = cors(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c });
  const ruta = new URL(req.url).pathname.replace(/^.*\/hr-push/, '') || '/';
  try {
    if (req.method === 'GET' && ruta === '/clave') return json({ clavePublica: (await vapid()).publica }, 200, c);

    if (req.method === 'POST' && (ruta === '/suscribir' || ruta === '/renovar')) {
      const d = await req.json().catch(() => ({}));
      const s = d.suscripcion || {};
      const endpoint = texto(s.endpoint, 1000), p256dh = texto(s.keys?.p256dh, 200), auth = texto(s.keys?.auth, 100);
      if (!endpointValido(endpoint) || !p256dh || !auth) return json({ error: 'Suscripción no válida.' }, 400, c);
      if (ruta === '/renovar' && d.anterior) await db(`hr_push_suscripciones?endpoint=eq.${encodeURIComponent(texto(d.anterior, 1000))}`, { method: 'DELETE' });
      const p = d.preferencias || {};
      const preferencias = ruta === '/renovar' ? undefined : {
        encuentros: Object.fromEntries(Object.entries(p.encuentros || {}).slice(0, 20).map(([k, v]) => [texto(k, 40), v !== false])),
        antes: (Array.isArray(p.antes) ? p.antes : [60, 15]).map(Number).filter((n: number) => n > 0 && n <= 1440).slice(0, 4),
        especiales: p.especiales !== false,
      };
      const fila: any = { endpoint, p256dh, auth, zona: texto(d.zona, 60) || null, activa: true, fallos: 0, actualizada: new Date().toISOString() };
      if (preferencias) fila.preferencias = preferencias;
      await db('hr_push_suscripciones?on_conflict=endpoint', { method: 'POST', body: JSON.stringify(fila), preferir: 'resolution=merge-duplicates' });
      return json({ ok: true }, 200, c);
    }

    if (req.method === 'POST' && ruta === '/baja') {
      const d = await req.json().catch(() => ({}));
      await db(`hr_push_suscripciones?endpoint=eq.${encodeURIComponent(texto(d.endpoint, 1000))}&auth=eq.${encodeURIComponent(texto(d.auth, 100))}`, { method: 'DELETE' });
      return json({ ok: true }, 200, c);
    }

    if (req.method === 'POST' && ruta === '/tick') {
      const esperado = (await ajuste('cron'))?.token;
      if (!esperado || req.headers.get('x-cron-token') !== esperado) return json({ error: 'No autorizado' }, 401);
      return json(await tick());
    }

    if (ruta.startsWith('/admin/')) {
      const u = await administradora(req);
      if (!u) return json({ error: 'Inicia sesión con una cuenta de administradora.' }, 401, c);
      const r = await rutasAdmin(req, ruta, u);
      for (const [k, v] of Object.entries(c)) r.headers.set(k, v);
      return r;
    }
    return json({ error: 'Ruta no encontrada' }, 404, c);
  } catch (e) {
    console.error(e);
    return json({ error: 'Error del servidor' }, 500, c);
  }
});
