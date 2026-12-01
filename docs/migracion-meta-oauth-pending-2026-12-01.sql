-- ============================================================================
-- Migración: almacén temporal de Páginas pendientes de elegir tras el OAuth
-- Fecha: 2026-12-01
-- Encargo: para el App Review de Meta, el flujo de conectar cuenta debe MOSTRAR
--          en la UI de o2Wave (1) la lista de Páginas que administra el usuario
--          con su nombre + ID, (2) la selección de UNA, y (3) la lectura de su
--          contenido (pages_read_engagement) antes de publicar. Antes el callback
--          conectaba todas las Páginas en silencio (server-side) → el revisor no
--          podía ver la selección "dentro de la app" y rechazaba pages_show_list
--          y pages_read_engagement.
--
--          Este almacén guarda, entre el callback del OAuth y la pantalla de
--          selección, la lista de Páginas que trajo /me/accounts (con su page
--          token CIFRADO AES-256-GCM, mismo helper que el resto). En cuanto el
--          usuario elige una Página, se mueve a user_social_accounts y la fila
--          pendiente se borra. Es efímero: una fila por usuario, se reemplaza en
--          cada nuevo OAuth.
--
-- RLS: bloqueado (sin políticas). Solo se lee/escribe server-side con service
--      role (callback + APIs). El cliente NUNCA toca esta tabla ni los tokens.
--
-- Idempotente. Envuelto en BEGIN/COMMIT. Ejecutar en Supabase → SQL Editor.
-- ============================================================================

begin;

create table if not exists public.meta_oauth_pending (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  -- Array de { fb_page_id, fb_page_nombre, ig_user_id, ig_username,
  --            token_cifrado, token_expira_at }. token_cifrado = page access
  -- token (larga duración) cifrado AES-256-GCM.
  paginas    jsonb not null,
  created_at timestamptz not null default now()
);

comment on table public.meta_oauth_pending is
  'Páginas devueltas por el OAuth de Meta, pendientes de que el usuario elija cuál conectar (App Review: la selección debe verse en la UI). Una fila por usuario, efímera: se reemplaza en cada OAuth y se borra al conectar. Solo server-side (service role); RLS sin políticas.';

alter table public.meta_oauth_pending enable row level security;
-- Sin políticas a propósito: el cliente no accede; callback y APIs usan service role.

commit;

-- Verificación (opcional):
-- select user_id, jsonb_array_length(paginas) as n_paginas, created_at
--   from public.meta_oauth_pending;
