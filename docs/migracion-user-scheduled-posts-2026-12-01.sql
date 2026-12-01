-- ============================================================================
-- Migración: cola de publicaciones PROGRAMADAS por cada USUARIO
-- Fecha: 2026-12-01
-- Encargo: que el público pueda PROGRAMAR un post (día elegido, 08:00 Madrid) en
--          SU cuenta conectada, no solo publicar al instante. Hoy el "Programar"
--          solo funciona con las cuentas internas de Go2 (autopost_cuentas); esta
--          tabla da una cola propia por usuario sobre user_social_accounts, que
--          publica el cron /api/cron/social-publicar con el motor de siempre
--          (publicarPieza, que consume fb_page_id + ig_user_id + token_cifrado).
--
--          No toca el sistema autopost de Go2: va en paralelo. La API de
--          programar enruta las cuentas de Go2 al autopost y las del público a
--          esta cola.
--
-- RLS: el usuario solo LEE sus propias filas (columnas de display, nunca token).
--      insert/update/delete server-side (cron + API con service role).
--
-- Idempotente. Envuelto en BEGIN/COMMIT. Ejecutar en Supabase → SQL Editor.
-- ============================================================================

begin;

create table if not exists public.user_scheduled_posts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  cuenta_id       uuid not null references public.user_social_accounts(id) on delete cascade,
  texto           text not null,
  imagen_url      text,
  red             text not null default 'instagram' check (red in ('instagram','facebook','ambas')),
  publish_at      timestamptz not null,
  estado          text not null default 'scheduled'
                    check (estado in ('scheduled','publishing','published','failed','cancelled')),
  intentos        int not null default 0,
  ultimo_error    text,
  ig_post_id      text,
  ig_post_url     text,
  fb_post_id      text,
  fb_post_url     text,
  publicado_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.user_scheduled_posts is
  'Cola de posts programados por cada usuario (publicación server-side a las 08:00 Madrid del día elegido). Publica el cron /api/cron/social-publicar usando el token cifrado de user_social_accounts. Gestión server-side (service role); el cliente solo lee columnas de display de sus propias filas.';

-- El cron busca por estado + fecha.
create index if not exists idx_user_sched_due
  on public.user_scheduled_posts(estado, publish_at);

-- Listado/cola por usuario.
create index if not exists idx_user_sched_user
  on public.user_scheduled_posts(user_id, publish_at);

alter table public.user_scheduled_posts enable row level security;

-- El usuario solo LEE sus propias programaciones (nunca el token; no hay token aquí).
drop policy if exists "user_sched_own_select" on public.user_scheduled_posts;
create policy "user_sched_own_select"
  on public.user_scheduled_posts for select using (auth.uid() = user_id);

commit;

-- Verificación (opcional):
-- select estado, count(*) from public.user_scheduled_posts group by estado;
