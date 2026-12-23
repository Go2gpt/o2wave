# Activar publicaciones pagadas (modo anuncio) — o2Wave

**Estado:** construido entero (motor + API + página `/anuncios`), **apagado** por 2 variables de
entorno que faltan. Esta guía lo enciende **para Go2 (first-party, tus propios posts)**. Para que
lo usen clientes hace falta App Review de `ads_management` (fase posterior).

## Qué hace ya
- Página **`/anuncios`** (solo admin, hoy accesible por URL, no enlazada en el menú).
- La IA **recomienda** ángulo, público, presupuesto y copy.
- Crea el anuncio en Meta (campaña + público + presupuesto + creativo) **siempre EN PAUSA** → no
  gasta nada.
- Pide **confirmar el importe** y solo entonces **activa** (empieza a gastar).
- **Freno de emergencia** (pausar). Cumple DSA (UE) y el `advantage_audience`.

Código: `src/lib/meta/ads.ts`, `src/lib/meta/adsConfig.ts`, `src/app/api/anuncios/*`,
`src/app/(protected)/anuncios/*`.

## Lo que falta (3 pasos)

### Paso 1 — Token de Meta con `ads_management` (lo hace Sebas; es credencial)
En **business.facebook.com**, negocio **Generación o2**:
1. **Configuración del negocio → Usuarios → Usuarios del sistema.** Si no hay, "Agregar" →
   nombre (p. ej. "o2Wave Ads") → rol **Administrador**.
2. En ese usuario → **"Agregar activos"**:
   - Cuentas publicitarias → **act_2491154304305115** → acceso total.
   - Páginas → **go2.bcn** → acceso total.
3. **"Generar token nuevo"** → App = la app de o2Wave en Meta (la del login de Instagram/autopost)
   → permisos: **`ads_management`, `pages_show_list`, `pages_read_engagement`,
   `pages_manage_posts`, `business_management`** → Generar.
4. **Copia el token** (no se vuelve a mostrar). Usuario del sistema = no caduca.

### Paso 2 — Variables de entorno en Render (servicio web o2wave → Environment)
- `META_AD_ACCOUNT_ID` = `act_2491154304305115`
- `META_ADS_USER_TOKEN` = *(token del paso 1 — lo pega Sebas, no se guarda en el repo)*
- *(opcional)* `META_ADS_PAGE_ID` = page_id de go2.bcn (si no, usa la cuenta de autopost activa)
- Guardar → redeploy.

El gate es `adsLanzamientoConfigurado()` = necesita las dos primeras. Sin ellas, `/api/anuncios/lanzar`
devuelve 503 "Falta configurar META_AD_ACCOUNT_ID y META_ADS_USER_TOKEN."

### Paso 3 — Método de pago
En Business Manager → Facturación → que **act_2491154304305115** tenga método de pago.

## Probar (first-party)
1. `o2wave.app/anuncios` (como admin).
2. Deja que la IA recomiende o rellena → **"Lanzar"** → crea borrador **PAUSADO** (no gasta).
3. Revisa en Ads Manager (link que devuelve la respuesta).
4. **Confirma importe → "Activar"** (empieza a gastar).
5. **"Pausar"** = freno de emergencia.

## Primer anuncio sugerido
Carrusel de lanzamiento (o la lámina CTA) → destino **o2wave.app**, objetivo tráfico/registros,
**25 € / 7 días**, España, 18-65.

## Pendiente opcional (código)
- Enlazar `/anuncios` en el menú admin (hoy solo por URL).
- Clientes (cada usuario impulsa lo suyo) = App Review de `ads_management` en Meta.
