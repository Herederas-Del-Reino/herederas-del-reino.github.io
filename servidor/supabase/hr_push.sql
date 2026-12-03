-- =============================================================================
-- Recordatorios de Herederas del Reino (Web Push) — tablas y tarea de cada minuto.
-- Se ejecuta UNA vez en el editor SQL de Supabase (proyecto reino-conecta), DESPUÉS
-- de crear la función «hr-push». No toca las tablas de Reino Conecta.
-- Todo queda cerrado al público: solo la función (clave de servicio) lee y escribe.
-- =============================================================================

create table if not exists public.hr_push_suscripciones (
  id bigint generated always as identity primary key,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  zona text,
  preferencias jsonb not null default '{}'::jsonb,   -- {encuentros:{berea:true}, antes:[60,15], especiales:true}
  activa boolean not null default true,
  fallos int not null default 0,
  ultimo_ok timestamptz,
  creada timestamptz not null default now(),
  actualizada timestamptz not null default now()
);

create table if not exists public.hr_push_envios (       -- evita duplicados: una fila por (aviso, suscripción)
  clave text not null,
  suscripcion bigint not null references public.hr_push_suscripciones(id) on delete cascade,
  estado text not null default 'enviando',             -- enviando | enviado | error
  detalle text,
  creado timestamptz not null default now(),
  primary key (clave, suscripcion)
);
create index if not exists hr_push_envios_creado on public.hr_push_envios (creado);

create table if not exists public.hr_push_avisos (       -- avisos especiales de las administradoras
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(titulo) <= 80),
  cuerpo text not null check (char_length(cuerpo) <= 240),
  url text,
  encuentro text,                                       -- null = para todas
  programado timestamptz not null default now(),
  activo boolean not null default true,
  estado text not null default 'pendiente',            -- pendiente | enviando | enviado
  enviados int not null default 0,
  fallidos int not null default 0,
  enviado timestamptz,
  creado_por text,
  creado timestamptz not null default now()
);

create table if not exists public.hr_push_ajustes (      -- claves VAPID, token del cron, configuración
  clave text primary key,
  valor jsonb not null
);

create table if not exists public.hr_push_admins (       -- quién puede usar el panel de avisos
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Cerrado: nadie desde el navegador (anon / authenticated) puede leer ni escribir
alter table public.hr_push_suscripciones enable row level security;
alter table public.hr_push_envios enable row level security;
alter table public.hr_push_avisos enable row level security;
alter table public.hr_push_ajustes enable row level security;
alter table public.hr_push_admins enable row level security;
revoke all on public.hr_push_suscripciones, public.hr_push_envios, public.hr_push_avisos, public.hr_push_ajustes, public.hr_push_admins from anon, authenticated;
grant all on public.hr_push_suscripciones, public.hr_push_envios, public.hr_push_avisos, public.hr_push_ajustes, public.hr_push_admins to service_role;

-- Tras 5 envíos fallidos seguidos, la suscripción se desactiva
create or replace function public.hr_push_sumar_fallo(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update public.hr_push_suscripciones set fallos = fallos + 1, activa = (fallos + 1) < 5 where id = p_id;
$$;
revoke all on function public.hr_push_sumar_fallo(bigint) from public, anon, authenticated;
grant execute on function public.hr_push_sumar_fallo(bigint) to service_role;

-- Token secreto del cron (lo genera la base; nadie lo escribe a mano)
insert into public.hr_push_ajustes (clave, valor)
values ('cron', jsonb_build_object('token', encode(extensions.gen_random_bytes(32), 'hex')))
on conflict (clave) do nothing;
insert into public.hr_push_ajustes (clave, valor)
values ('recordatorios', '{"activos": true, "antes": [60, 15], "encuentros": {}}'::jsonb)
on conflict (clave) do nothing;

-- Cada minuto: la función revisa si toca algún recordatorio o aviso
create extension if not exists pg_net;
select cron.unschedule('hr-push-recordatorios') where exists (select 1 from cron.job where jobname = 'hr-push-recordatorios');
select cron.schedule('hr-push-recordatorios', '* * * * *', $$
  select net.http_post(
    url := 'https://yqbuevwnabpjitfypjqr.supabase.co/functions/v1/hr-push/tick',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select valor->>'token' from public.hr_push_ajustes where clave = 'cron')),
    body := '{}'::jsonb
  )
$$);

-- Administradoras: después de crear su usuario en Authentication → Users, agregar su correo aquí:
-- insert into public.hr_push_admins (user_id) select id from auth.users where email = 'CORREO_DE_LA_ADMINISTRADORA';
