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
import { crearClavesVapid, enviarPush, endpointValido, recordatoriosDebidos, mensajeRecordatorio, quiereRecordatorio, cargarDatosSitio } from './nucleo.ts';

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
