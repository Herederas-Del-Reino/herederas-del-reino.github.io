/* =====================================================================
   Service worker de la app Herederas del Reino
   - Páginas, estilos y código: primero internet (siempre lo más nuevo);
     sin conexión se usa la última copia guardada.
   - Imágenes y fuentes: se guardan para que la app abra rápido.
   - NO toca: formularios ni envíos (POST), la hoja del Muro de oración,
     Google Forms, la canción (audio), el portal original /bienvenida/
     ni ningún otro sitio externo.
   Al publicar cambios en este archivo, sube VERSION: la app mostrará
   «Hay una versión nueva» y limpiará la caché anterior.
   ===================================================================== */
const VERSION = 'hr-app-v3';
const CACHE_PAGINAS = `${VERSION}-paginas`;
const CACHE_RECURSOS = `${VERSION}-recursos`;
const MAX_RECURSOS = 180;

const ESENCIALES = [
  '/offline.html',
  '/assets/app/app.css?v=3',
  '/assets/app/app.js?v=4',
  '/assets/app/offline.js',
  '/assets/app/iconos/icono-192.png',
  '/assets/img/logo-oficial.webp',
];

const FUENTES = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_PAGINAS).then((c) => c.addAll(ESENCIALES)));
  // Se activa enseguida: así los recordatorios (push) funcionan aunque nadie toque
  // «Actualizar». La página no se recarga sola (solo si la persona pulsó «Actualizar»).
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter((n) => n.startsWith('hr-app-') && !n.startsWith(VERSION)).map((n) => caches.delete(n)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'ACTUALIZAR') self.skipWaiting();
});

const esRecurso = (url) => /\.(?:webp|png|jpe?g|gif|svg|ico|woff2?|ttf)$/i.test(url.pathname);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                       // formularios y envíos: directo a internet
  if (req.headers.has('range')) return;                   // audio y video por partes
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) {
    if (FUENTES.includes(url.hostname)) e.respondWith(guardadoYRenovar(e, req));
    return;                                               // Google Forms, hoja del Muro, redes: sin tocar
  }
  if (url.pathname === '/bienvenida' || url.pathname.startsWith('/bienvenida/')) return;  // portal original (otro repositorio)
  if (url.pathname === '/sw.js' || /\.(?:mp3|m4a|ogg|wav|mp4|webm)$/i.test(url.pathname)) return;

  if (req.mode === 'navigate') e.respondWith(paginaPrimeroInternet(e));
  else if (esRecurso(url)) e.respondWith(guardadoYRenovar(e, req));
  else e.respondWith(primeroInternet(req));               // css, js, manifiesto, datos propios
});

async function paginaPrimeroInternet(e) {
  const cache = await caches.open(CACHE_PAGINAS);
  try {
    const respuesta = (await e.preloadResponse) || await fetch(e.request);
    if (respuesta.ok && respuesta.type === 'basic') cache.put(sinParametrosApp(e.request.url), respuesta.clone());
    return respuesta;
  } catch {
    return (await cache.match(sinParametrosApp(e.request.url), { ignoreSearch: false }))
      || (await cache.match(sinParametrosApp(e.request.url), { ignoreSearch: true }))
      || (await caches.match('/offline.html'));
  }
}

// /?origen=app y / son la misma página
function sinParametrosApp(direccion) {
  const u = new URL(direccion); u.hash = ''; u.searchParams.delete('origen'); return u.href;
}

async function primeroInternet(req) {
  const cache = await caches.open(CACHE_PAGINAS);
  try {
    const respuesta = await fetch(req);
    if (respuesta.ok && respuesta.type === 'basic') cache.put(req, respuesta.clone());
    return respuesta;
  } catch {
    const guardada = await caches.match(req);
    if (guardada) return guardada;
    throw new Error('sin conexión');
  }
}

async function guardadoYRenovar(e, req) {
  const cache = await caches.open(CACHE_RECURSOS);
  const guardada = await caches.match(req);
  const renovar = fetch(req).then(async (respuesta) => {
    if (respuesta.ok || respuesta.type === 'opaque') {
      await cache.put(req, respuesta.clone());
      recortar(cache);
    }
    return respuesta;
  }).catch(() => guardada || Response.error());
  if (guardada) { e.waitUntil(renovar.catch(() => {})); return guardada; }
  return renovar;
}

async function recortar(cache) {
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - MAX_RECURSOS; i++) await cache.delete(claves[i]);
}

/* ---------- Recordatorios: notificaciones push ----------
   El servidor (función hr-push) envía { titulo, cuerpo, url, etiqueta }.
   Mismo «tag» = la notificación se reemplaza en vez de repetirse. */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { cuerpo: e.data ? e.data.text() : '' }; }
  const titulo = d.titulo || 'Herederas del Reino';
  e.waitUntil(self.registration.showNotification(titulo, {
    body: d.cuerpo || '',
    icon: '/assets/app/iconos/icono-192.png',
    badge: '/assets/app/iconos/icono-192.png',
    tag: d.etiqueta || undefined,
    renotify: false,
    lang: 'es',
    data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin);
  // Solo se abren direcciones del propio sitio o enlaces https (por ejemplo, Zoom)
  if (destino.protocol !== 'https:' && destino.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (destino.origin === self.location.origin) {
      for (const v of ventanas) {
        if (new URL(v.url).origin === self.location.origin && 'focus' in v) {
          await v.focus();
          if ('navigate' in v) { try { await v.navigate(destino.href); } catch { /* otra pestaña */ } }
          return;
        }
      }
    }
    await self.clients.openWindow(destino.href);
  })());
});

// El navegador renovó la suscripción: se avisa al servidor para no perder los recordatorios
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil((async () => {
    const ajustes = await caches.open('hr-push-ajustes').then((c) => c.match('/__hr-push-ajustes')).then((r) => (r ? r.json() : null)).catch(() => null);
    if (!ajustes || !ajustes.servidor) return;
    const opciones = (e.oldSubscription && e.oldSubscription.options) || null;
    const nueva = e.newSubscription || (opciones ? await self.registration.pushManager.subscribe(opciones) : null);
    if (!nueva) return;
    await fetch(ajustes.servidor + '/renovar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anterior: e.oldSubscription ? e.oldSubscription.endpoint : null, suscripcion: nueva.toJSON() }),
    });
  })().catch(() => {}));
});
