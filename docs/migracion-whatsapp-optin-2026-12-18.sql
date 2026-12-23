-- ============================================================================
-- Migración: opt-in de avisos de Go2 por WhatsApp (WABA)
-- Fecha: 2026-12-18
-- Encargo: registrar quién ha dado consentimiento para recibir avisos de
--          Generación o2 por WhatsApp Business API, y quién se ha dado de baja
--          (respondiendo BAJA). Sin opt-in registrado NO se envía nada.
--
-- Teléfono: se guarda en E.164 SIN el "+" (solo dígitos, p. ej. 34600111222),
--           que es el formato que usa la Cloud API en `to` y en el `from` de
--           los mensajes entrantes del webhook. Así se comparan sin conversión.
--
-- RLS: activada y SIN políticas → solo service role (rutas de servidor).
--      El cliente nunca lee ni escribe esta tabla.
--
-- ⚠️ NO ejecutada todavía. Ejecutar a mano en el SQL Editor de Supabase
--    cuando se decida activar el canal.
-- ============================================================================

create table if not exists public.whatsapp_optin (
  id uuid primary key default gen_random_uuid(),
  telefono text unique not null,
  consentimiento boolean not null default true,
  origen text,
  opt_out boolean not null default false,
  created_at timestamptz default now()
);

alter table public.whatsapp_optin enable row level security;

comment on table public.whatsapp_optin is
  'Opt-in de avisos Go2 por WhatsApp (WABA). telefono = E.164 sin "+". Solo service role.';
