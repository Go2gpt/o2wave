-- Contador de seguidores (v1) — foto diaria del nº de seguidores por cuenta.
-- El histórico se construye desde el día que se instala/activa: la Graph API no
-- da el crecimiento pasado, así que guardamos una fila por cuenta y día.
--
-- Fuente: 'autopost' = cuentas Go2 (autopost_cuentas) | 'user' = cuentas de
-- usuarios (user_social_accounts). cuenta_id referencia la fila de esa tabla.
-- Una foto por (fuente, cuenta_id, fecha) — el cron hace upsert idempotente.

create table if not exists follower_snapshots (
  id           uuid primary key default gen_random_uuid(),
  fuente       text not null,            -- 'autopost' | 'user'
  cuenta_id    uuid not null,            -- id en autopost_cuentas o user_social_accounts
  user_id      uuid,                     -- dueño (solo 'user'); null en 'autopost'
  etiqueta     text,                     -- nombre visible de la cuenta (go2.bcn, @o2wave.app...)
  ig_user_id   text,
  fb_page_id   text,
  ig_followers integer,                  -- seguidores de Instagram ese día
  fb_followers integer,                  -- seguidores de la Página de Facebook ese día
  fecha        date not null default ((now() at time zone 'utc')::date),
  captured_at  timestamptz not null default now()
);

create unique index if not exists follower_snapshots_dia_uq
  on follower_snapshots (fuente, cuenta_id, fecha);

create index if not exists follower_snapshots_cuenta_idx
  on follower_snapshots (cuenta_id, fecha desc);

create index if not exists follower_snapshots_user_idx
  on follower_snapshots (user_id, fecha desc);

-- RLS activado SIN políticas: la tabla queda cerrada a las claves anon/authenticated
-- (que son públicas). La lectura la hace el servidor con service role
-- (createAdminClient), que omite RLS. Así nadie puede leerla desde el cliente.
alter table follower_snapshots enable row level security;
