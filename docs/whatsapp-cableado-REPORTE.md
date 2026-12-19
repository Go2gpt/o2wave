# Cableado WhatsApp (WABA) — reporte (18/12/2026, ejecución nocturna)

Rama `feat/whatsapp-cableado` (sale de `feat/anuncios-pagados`). **Nada desplegado, nada enviado, ninguna migración ejecutada.** `tsc --noEmit` y `npm run build` pasan.

## Qué he creado

| Archivo | Qué hace |
|---|---|
| `docs/migracion-whatsapp-optin-2026-12-18.sql` | Tabla `whatsapp_optin` (id uuid pk, telefono text unique not null, consentimiento bool default true, origen text, opt_out bool default false, created_at). RLS activada sin políticas → solo service role. **No ejecutada.** |
| `src/lib/whatsapp/optin.ts` | Helpers: validación E.164 (`telefonoE164`), detección de "BAJA" (`esBaja`), enmascarado de teléfonos para logs. |
| `src/app/api/whatsapp/optin/route.ts` | `POST {telefono, origen, consentimiento:true}` → upsert del opt-in. No envía nada. |
| `src/app/api/whatsapp/webhook/route.ts` | `GET` verificación de Meta con `WABA_VERIFY_TOKEN`. `POST` mensajes entrantes: si el texto (o botón) es "BAJA" → `opt_out=true`. No responde mensajes. |
| `src/app/api/admin/whatsapp/enviar/route.ts` | `POST {plantilla, telefono, variables[]}` → `enviarPlantilla()`. Protegido con `requireAdmin()` (mismo patrón que `/api/admin/embajador`, etc.). |

Además entran en el commit los archivos que ya existían sin commitear y son la base de esto: `src/lib/whatsapp/config.ts`, `src/lib/whatsapp/send.ts`, `docs/whatsapp-plantillas-base.md`, `docs/whatsapp-waba-montaje.md`. **`docs/meta-app-review-solicitud.md` lo he dejado sin commitear** (no es de este encargo).

## Decisiones por defecto que he tomado

1. **Formato del teléfono en BD: E.164 sin "+"** (solo dígitos, p. ej. `34600111222`). Es lo que usa la Cloud API en `to` y lo que llega en `from` del webhook → se comparan sin conversión. La API exige recibirlo **con "+"** (E.164 estricto); no acepta números nacionales de 9 cifras.
2. **Opt-in exige `consentimiento: true` explícito** en el body; si no, 400. Un nuevo opt-in de alguien que se dio de baja lo **reactiva** (opt_out=false), porque es un consentimiento nuevo y explícito.
3. **Envío admin con 4 candados**: `WABA_ENABLED` + credenciales presentes → plantilla en lista blanca (las 4 base) → teléfono E.164 → fila con `consentimiento=true` y `opt_out=false`. Si falla cualquiera, no se llama a Meta. Cada intento queda en `logs_admin_actions` (accion `whatsapp_enviar`, teléfono enmascarado).
4. **BAJA de alguien sin fila**: se inserta con `consentimiento=false, opt_out=true, origen='webhook-baja'` para que quede bloqueado para siempre.
5. **Firma del webhook**: si existe `WABA_APP_SECRET` (clave secreta de la app "o2Wave Avisos") se valida `X-Hub-Signature-256`; si no existe, se acepta sin validar (lo único que puede hacer el POST es dar bajas). No reutilizo `META_APP_SECRET` porque es de la app o2Wave principal, no de "o2Wave Avisos".
6. El webhook **siempre devuelve 200** a Meta (si no, Meta reintenta y acaba desactivando el webhook).
7. **Cero disparadores automáticos**: no hay hook de blog, cron ni nada que llame al envío. Solo la ruta manual de admin.
8. El middleware ya deja pasar `/api/*` sin sesión, así que Meta puede llegar al webhook sin tocar nada más.

## ⚠️ Riesgo conocido a cerrar antes de abrir el opt-in al público

`/api/whatsapp/optin` es **público y sin captcha/secreto**: cualquiera podría registrar números ajenos. Hoy **no envía nada**, así que no es explotable todavía, pero antes de usarlo de verdad hay que: (a) protegerlo (captcha, secreto compartido si lo llama el WordPress, o sesión si lo llama la app) y (b) mandar `go2_optin_confirmacion` como confirmación (doble opt-in). Lo he dejado así porque depende de cuál sea la fuente real del opt-in (punto 3 abajo).

## Lo que queda para Sebas

1. **Añadir `WABA_VERIFY_TOKEN` en Render** (cadena que te inventes) y pegar la misma en Meta → App "o2Wave Avisos" → WhatsApp → Configuración → Webhook, con URL `https://<dominio-render>/api/whatsapp/webhook`, y suscribirte al campo `messages`. Opcional pero recomendado: `WABA_APP_SECRET` (clave secreta de esa app).
2. **Ejecutar la migración** `docs/migracion-whatsapp-optin-2026-12-18.sql` en el SQL Editor de Supabase.
3. **Decidir la fuente real de opt-in**: formularios CF7 de generacion-o2.org (habría que llamar a la ruta desde WP) y/o alta en la app (casilla en el perfil). Según eso, blindar la ruta (ver riesgo).
4. **Método de pago en la WABA** (las plantillas MARKETING se cobran por mensaje). Revisar lo de "pagos: India" que estaba pendiente.
5. **App Review** de la app "o2Wave Avisos" si hace falta para producción.
6. Esperar la **aprobación de las 4 plantillas** en Meta antes de cualquier envío.
7. Revisar y mergear el PR borrador hacia `feat/anuncios-pagados` (no toca `main`).
