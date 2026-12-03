/* =====================================================================
   HEREDERAS DEL REINO — Configuración central del sitio
   Cambia aquí los enlaces y datos; el sitio y el muro de oración
   los leen desde este único archivo.
   ===================================================================== */
window.HR_CONFIG = {

  /* ---------- Canales oficiales ---------- */
  instagram: {
    usuario: "herederasdelreino.oficial",
    url: "https://www.instagram.com/herederasdelreino.oficial/"
  },
  youtube: {
    nombre: "Pastora Jennyfer de Amarales",
    url: "https://youtube.com/@pastorajennyferdeamarales"
  },
  zoom: {
    id: "817 0376 4228",
    // Enlace directo de la reunión (incluye la contraseña, así entran con un solo clic).
    url: "https://us06web.zoom.us/j/81703764228?pwd=gxlIYXBBEyshMWWFtRuOfMq1eVA2za.1"
  },
  // Número de WhatsApp con indicativo y sin espacios ni "+", p. ej. "573001234567".
  // Mientras esté vacío, el botón de WhatsApp no se muestra.
  whatsapp: "34656600768", // Pastora Jennyfer: +34 656 60 07 68

  /* ---------- Formulario y hoja de oración ---------- */
  formularioOracion: "https://docs.google.com/forms/d/1RDzBU8FyOKMrvH_dZsYgSBcgDusPadXHiQlIaFUqkN4/viewform",

  // CSV publicado SOLO de la pestaña "Muro" (fecha y nombre; nunca la hoja completa).
  hojaPeticionesCSV: "https://docs.google.com/spreadsheets/d/e/2PACX-1vTTJYyIXGyDc7Qcjbj4Q9naSF3Yp-y1C02NDhqHwZnZYFYTs8ygxMsJksseB3vFQnLJyzAMVguyMyPi/pub?gid=915962882&single=true&output=csv",

  // Columnas de la pestaña "Muro" (0 = primera).
  columnas: {
    fecha: 0,
    nombre: 1,
    // Columna opcional con la respuesta "¿Cómo quieres que oremos por ti?".
    // Si existe y dice "confidencial", el nombre NO se publica.
    privacidad: 2
  },

  /* ---------- Privacidad ---------- */
  privacidad: {
    soloPrimerNombre: true,          // "María Fernanda López" → "María F."
    nombreAnonimo: "Una hija del Rey",
    palabraConfidencial: "confidencial"
  },

  /* ---------- Encuentros (hora de España peninsular) ----------
     Las horas se escriben en hora de España; el sitio las convierte sola a cada país
     y aplica el horario de verano. diasSemana: 0 = domingo … 6 = sábado. */
  encuentros: [
    {
      id: "berea",
      titulo: "Berea",
      descripcion: "Juntas en el estudio de la Palabra.",
      dias: "Lunes y Viernes", diasSemana: [1, 5],
      hora: "20:00",
      icono: "biblia"
    },
    {
      id: "entre-amigas",
      titulo: "Entre Amigas",
      descripcion: "Un espacio para compartir, crecer y apoyarnos.",
      dias: "Miércoles", diasSemana: [3],
      hora: "18:00",
      icono: "amigas"
    },
    {
      id: "devocional",
      titulo: "Devocional de Madrugada",
      descripcion: "Comenzamos el día en la Presencia de Dios.",
      dias: "Martes", diasSemana: [2],
      hora: "05:00",
      icono: "amanecer"
    }
  ],
  zonaHorariaBase: "Europe/Madrid",
  nombreZonaBase: "Hora España",

  /* ---------- «Nuestro tiempo juntas» (modulos/nuestro-tiempo/) ----------
     Usa los encuentros de arriba y además estos. Nada aquí se inventa:
     - duracionMin: minutos que dura cada encuentro. Mientras sea null, no se muestra
       «Estamos en vivo» y el calendario guarda solo la hora de inicio.
     - zoom: enlace de cada encuentro. Si un encuentro no aparece aquí, usa el Zoom
       general de arriba (zoom.url). null = ese encuentro no tiene Zoom publicado. */
  relojMundial: {
    // Encuentros de otros ministerios (por ahora ninguno). Formato de ejemplo:
    // { id: "…", titulo: "…", subtitulo: "…", diasSemana: [2], hora: "20:00", icono: "escudo", enlace: "https://…", enlaceTexto: "…" }
    otrosEncuentros: [],
    duracionMin: { "berea": null, "entre-amigas": null, "devocional": null },
    zoom: {}
  },
  // Países de la tabla «Horarios internacionales» (zonas IANA; el horario de verano se calcula solo)
  paises: [
    { nombre: "España", zona: "Europe/Madrid", bandera: "b-esp" },
    { nombre: "Colombia", zona: "America/Bogota", bandera: "b-col" },
    { nombre: "Venezuela", zona: "America/Caracas", bandera: "b-ven" },
    { nombre: "Argentina", zona: "America/Argentina/Buenos_Aires", bandera: "b-arg" },
    { nombre: "México", zona: "America/Mexico_City", bandera: "b-mex" },
    { nombre: "Perú", zona: "America/Lima", bandera: "b-per" },
    { nombre: "Chile", zona: "America/Santiago", bandera: "b-chl" },
    { nombre: "EE. UU. (Florida)", zona: "America/New_York", bandera: "b-usa" },
    { nombre: "Ecuador", zona: "America/Guayaquil", bandera: "b-ecu" },
    { nombre: "Brasil", zona: "America/Sao_Paulo", bandera: "b-bra" }
  ],

  /* ---------- Nuestros libros ----------
     Para agregar un libro: copia un bloque, cambia los datos y pon la portada
     en assets/img/libros/ (ideal: 600 px de ancho o más, formato .webp o .jpg).
     Usa solo información confirmada del libro. */
  libros: [
    {
      // destacado: se muestra primero, a lo ancho, con el detalle dorado de lanzamiento
      destacado: true,
      sello: "Nuevo lanzamiento · Preventa",
      tipo: "Nuevo libro",
      titulo: "¿Cómo reconstruirme?",
      subtitulo: "Del dolor al propósito de Dios",
      autora: "Jennyfer Vásquez de Amarales",
      descripcion: "Proceso real, una fe verdadera y una mujer nueva. Ya está en preventa: reserva hoy tu ejemplar.",
      portada: "assets/img/libros/como-reconstruirme.webp",
      ancho: 440, alto: 691,
      // Mientras no haya tienda, la reserva se hace por WhatsApp con la Pastora
      enlace: "https://wa.me/34656600768?text=Hola%20Pastora%20Jennyfer%2C%20quiero%20reservar%20mi%20ejemplar%20de%20%C2%AB%C2%BFC%C3%B3mo%20reconstruirme%3F%C2%BB.",
      boton: "Reserva tu ejemplar"
    },
    {
      tipo: "Libro",
      titulo: "Transformada por su Voz",
      subtitulo: "Del Quebranto al Propósito",
      autora: "Jennyfer Vásquez de Amarales",
      descripcion: "De la pastora Jennyfer Vásquez de Amarales: un camino del quebranto al propósito.",
      portada: "assets/img/libros/transformada-por-su-voz.webp",
      ancho: 440, alto: 654,
      enlace: "https://amzn.eu/d/0ehcYWz3",
      boton: "Conócelo en Amazon"
    },
    {
      tipo: "Cuaderno de notas",
      titulo: "Perlas de Sabiduría",
      subtitulo: "Mi Cuaderno de Notas",
      autora: "",
      descripcion: "“Porque Jehová da la sabiduría, y de su boca viene el conocimiento y la inteligencia.” — Proverbios 2:6",
      portada: "assets/img/libros/perlas-de-sabiduria.webp",
      ancho: 455, alto: 647,
      enlace: "https://amzn.eu/d/01rzXo8T",
      boton: "Conócelo en Amazon"
    }
  ],

  /* ---------- Testimonios ----------
     Publica SOLO testimonios con autorización expresa de la persona.
     Ejemplo: { nombre: "Ana M.", pais: "Colombia", texto: "…" }  */
  testimonios: [],

  /* ---------- Recordatorios (notificaciones push) ----------
     servidor: dirección de la función «hr-push» en Supabase. Mientras esté vacía,
     la tarjeta «Activar recordatorios» no se muestra (no se ofrece algo que no funcione).
     Ejemplo: "https://yqbuevwnabpjitfypjqr.supabase.co/functions/v1/hr-push" */
  push: {
    servidor: "https://yqbuevwnabpjitfypjqr.supabase.co/functions/v1/hr-push",
    // Para el panel de avisos (modulos/avisos/): proyecto de Supabase y su clave pública
    // (la «publishable», hecha para estar en el navegador; nunca la secreta).
    supabase: "https://yqbuevwnabpjitfypjqr.supabase.co",
    clavePublicaSupabase: "sb_publishable_8NIdD42jQ4tI0jfjwYqD9A_oJMuSqPH"
  },

  /* ---------- Galería «Conoce nuestra familia» (Quiénes somos) ----------
     Fotos en assets/img/familia/ (archivo grande y su miniatura «-p»).
     categoria: pastora | servidoras | integrantes | momentos. posicion: qué parte
     de la foto se ve en el recuadro de la galería (para no cortar caras). Una categoría sin
     fotos no se muestra. No pongas nombres ni cargos que no estén confirmados. */
  familia: {
    categorias: [
      { id: "pastora", nombre: "Pastora" },
      { id: "servidoras", nombre: "Servidoras" },
      { id: "integrantes", nombre: "Integrantes" },
      { id: "momentos", nombre: "Momentos especiales" }
    ],
    fotos: [
      { archivo: "celebracion", posicion: "center 62%", ancho: 1320, alto: 858, categoria: "momentos", texto: "Celebramos juntas como familia" },
      { archivo: "mesa", posicion: "center 32%", ancho: 1165, alto: 950, categoria: "momentos", texto: "Un encuentro alrededor de la mesa" },
      { archivo: "danza", posicion: "center 26%", ancho: 822, alto: 1400, categoria: "momentos", texto: "Danza en adoración" },
      { archivo: "alabanza", posicion: "center 16%", ancho: 832, alto: 1400, categoria: "pastora", texto: "Alabando al Señor" },
      { archivo: "trio-1", posicion: "center 55%", ancho: 1254, alto: 1254, categoria: "integrantes", texto: "Herederas del Reino" },
      { archivo: "trio-2", posicion: "center 45%", ancho: 1254, alto: 1254, categoria: "integrantes", texto: "Herederas del Reino" },
      { archivo: "retrato", posicion: "center 38%", ancho: 1254, alto: 1254, categoria: "integrantes", texto: "Herederas del Reino" },
      { archivo: "adoracion-1", posicion: "center 12%", ancho: 824, alto: 1400, categoria: "integrantes", texto: "Un tiempo de adoración" },
      { archivo: "adoracion-2", posicion: "center 18%", ancho: 883, alto: 1400, categoria: "integrantes", texto: "Un tiempo de adoración" }
    ]
  },

  /* ---------- Pregúntale a la Pastora ----------
     El formulario es un Google Form incrustado en consejeria/index.html.
     Estos datos completan el aviso de privacidad (consejeria/privacidad/).
     Mientras estén vacíos, el aviso se muestra como borrador. */
  consejeria: {
    /* El formulario de la página es propio, pero cada respuesta llega al
       Google Form del ministerio (y a su hoja). Estos códigos son los de cada
       pregunta del Google Form: si se borra o se cambia una pregunta allí,
       hay que actualizarlos aquí (guía: docs/preguntale-a-la-pastora.md). */
    googleForm: {
      envio: "https://docs.google.com/forms/d/e/1FAIpQLSd5wpfnfChXNsFDs8vdb8wkiEpupyosBLXOxADdqyDX2Hc7Sg/formResponse",
      editar: "https://docs.google.com/forms/d/1D1aD-RWy8OBPXG3_QddlYtJX8g8kBIqO20ASgTsi0pw/edit",
      campos: {
        identidad: "entry.247459331",   // ¿Cómo deseas compartir tu inquietud?
        nombre: "entry.1723979380",     // ¿Cómo te llamas?
        tema: "entry.182868789",        // ¿Sobre qué tema necesitas orientación?
        consulta: "entry.153933767",    // Hija del Rey, ¿qué hay en tu corazón?
        correo: "entry.954892756"       // Déjanos tu correo electrónico
      },
      // Deben coincidir EXACTAMENTE con las opciones del Google Form (incluidos los emojis)
      opcionesIdentidad: {
        anonima: "Prefiero permanecer en el anonimato 🤍",
        nombre: "Deseo compartir mi nombre 🌷"
      }
    },
    maxCaracteres: 3000,

    responsable: "Herederas del Reino, ministerio liderado por la pastora Jennyfer Vásquez de Amarales",
    correoPrivacidad: "",            // correo para ejercer derechos; mientras esté vacío se usa el Instagram oficial
    conservacion: "Conservamos tu consulta hasta 12 meses después de que sea respondida o cerrada",
    actualizado: "6 de noviembre de 2026",
    avisoAprobado: true              // false vuelve a mostrar el aviso como borrador
  },

  /* ---------- La Pastora responde ----------
     Solo videos YA publicados en las redes oficiales de la pastora.
     La galería permanece oculta mientras esta lista esté vacía.
     Ejemplo:
     { titulo: "¿Cómo perdonar cuando duele?", categoria: "Perdón y restauración",
       red: "Instagram", url: "https://www.instagram.com/reel/…",
       miniatura: "assets/img/ensenanzas/perdon.webp" }   ← vertical 9:16, opcional */
  ensenanzas: []
};
