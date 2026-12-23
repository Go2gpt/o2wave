# Solicitud de Acceso Avanzado — Marketing API (o2Wave)

> Objetivo: que la app **o2Wave Publisher - Interno** (App ID `1371776674871537`)
> pueda **crear y gestionar anuncios por API** en modo real, para que el "Modo
> anuncio" (lanzar publicidad con 1 clic) funcione — primero first-party para Go2
> y después para clientes.

---

## 1. Dónde estamos (lo bueno)

| Pieza | Estado |
|---|---|
| Negocio **o2Wave** (`1660364045225029`) | ✅ **VERIFICADO** (el requisito más duro, ya hecho) |
| Cuenta publicitaria `act_2491154304305115` | ✅ Operativa, con tarjeta válida |
| App `o2Wave Publisher - Interno` | ✅ Panel completo (privacidad, condiciones, borrado de datos, icono, categoría) · ⚠️ en modo **Desarrollo** |
| Motor de anuncios (código) | ✅ **Terminado y probado** (crea campaña + conjunto + creativo + anuncio sin errores) |

Lo único que falta es **permiso de Meta sobre la app**. No es código.

---

## 2. Qué hay que conseguir (3 piezas + 1 limpieza)

1. **Advanced Access** para `ads_management` (hoy "Listo para prueba" = estándar).
2. **Advanced Access** para `ads_read` (hoy "Listo para prueba").
3. **Marketing API Access Tier**: pasar de "Acceso limitado" (Standard) a **Advanced**.
   → Al tener esto, el botón **Publicar (modo Live)** se desbloquea.
4. **Limpieza:** quitar `business_management` del caso de uso. Está en "Revisión
   rechazada" y **no lo necesitamos** para crear anuncios (usamos `ads_management`).
   Si se queda, puede seguir bloqueando la publicación. → eliminarlo del caso de uso.

---

## 3. Textos para el formulario de Meta (en INGLÉS, listos para pegar)

Meta revisa en inglés. Pega estos textos tal cual en cada apartado.

### 3.1 · `ads_management` — "How will your app use this permission?"

> o2Wave is a SaaS used by nonprofit organizations and small teams to create,
> schedule and auto-publish social content, and to launch and manage paid
> advertising campaigns for the Facebook Pages and Instagram accounts they own,
> all from a single dashboard.
>
> We use `ads_management` to programmatically create and manage advertising
> campaigns — campaigns, ad sets, ad creatives and ads — exclusively on ad
> accounts that the organization owns and explicitly connects to o2Wave. Every
> action is initiated by the organization's own admin inside the product. For
> safety, campaigns are always created in a PAUSED state and are only activated
> after the user explicitly confirms the budget. Users can pause any campaign at
> any time from o2Wave. We never create or manage ads on accounts the user does
> not control.

### 3.2 · `ads_read` — "How will your app use this permission?"

> We use `ads_read` to read back the status and basic delivery metrics (reach,
> impressions, cost per result) of the campaigns our users launch through
> o2Wave, so we can show them results inside the dashboard and let them pick the
> best-performing creative. We only read data for ad accounts the user owns and
> has connected to o2Wave.

### 3.3 · Marketing API Access Tier → Advanced — justification

> We are requesting the Advanced access tier because o2Wave creates and manages
> real advertising campaigns on behalf of the organizations that use it, each on
> their own connected ad account. The Standard tier's rate limits and
> development-mode restrictions prevent us from creating live campaigns. All
> management is scoped to ad accounts the user owns and connects; nothing is done
> on third-party accounts without an explicit connection and the user's action.

### 3.4 · Pasos de prueba para el revisor ("Instructions for reviewer")

> Test URL: https://o2wave.app
> Test login: [CORREO DE PRUEBA] / [CONTRASEÑA DE PRUEBA]  ← rellenar (ver §6)
>
> 1. Log in at https://o2wave.app with the test credentials above.
> 2. Open the "Modo anuncio" (Ad mode) section.
> 3. Pick an audience and an objective, then press "Preparar anuncio"
>    (Prepare ad). The app generates the creative, the copy, the audience and a
>    test budget.
> 4. Press "Lanzar en Meta" (Launch on Meta). The app creates the full campaign
>    (campaign + ad set + creative + ad) in the connected ad account, in a
>    PAUSED state — nothing spends yet.
> 5. Open "Revisar en Meta" to see the paused campaign in Ads Manager.
> 6. Back in o2Wave, confirm the budget and press "Activar" to set it live, or
>    "Pausar" to pause it. This shows the full create → review → activate/pause
>    flow powered by ads_management.

---

## 4. Guion del vídeo / screencast (si Meta lo pide)

Grabar la pantalla (sin audio hace falta, pero mejor con voz en inglés) mostrando,
seguido y sin cortes:

1. Login en o2wave.app con la cuenta de prueba.
2. Entrar en "Modo anuncio".
3. Elegir público + objetivo → "Preparar anuncio" → se ve el anuncio generado.
4. "Lanzar en Meta" → mensaje de borrador creado.
5. "Revisar en Meta" → se ve la campaña **en pausa** en el Administrador de anuncios.
6. Volver a o2Wave → confirmar importe → "Activar" (y enseñar que se puede "Pausar").

Duración ideal: 1–2 min. Subir el archivo en el formulario de revisión.

---

## 5. Pasos exactos (checklist, en orden)

En el panel de la app → **Casos de uso** → "Crea y administra tus anuncios" →
**Permisos y funciones**:

- [ ] **(Limpieza)** Quitar `business_management` del caso de uso (está rechazado
      y no lo usamos). Si no deja quitarlo, dejarlo fuera de la revisión.
- [ ] Fila **Marketing API Access Tier** ("Acceso limitado") → **Acciones** →
      solicitar la actualización a **Advanced** (rellenar con el texto §3.3).
- [ ] Fila **`ads_management`** ("Listo para prueba") → **Acciones** → **Obtener
      acceso avanzado** / Añadir a la revisión (texto §3.1).
- [ ] Fila **`ads_read`** → lo mismo (texto §3.2).
- [ ] En **Revisión de la aplicación** → adjuntar los pasos de prueba (§3.4) y, si
      lo piden, el vídeo (§4). Enviar.
- [ ] Cuando Meta apruebe → **Publicar** (pasar la app a **Live**).
- [ ] Reintentar "Lanzar en Meta" en o2wave.app → debería crear el borrador sin el
      error de "modo de desarrollo".

> Nota: con el negocio ya verificado, `ads_management`/`ads_read` a veces se
> conceden casi al momento; el tier Advanced puede tardar más (revisión). No se
> sabe hasta enviarlo.

---

## 6. Qué necesito de ti / qué hago yo

**Lo hago yo (en tu navegador, cuando me digas):**
- La limpieza de `business_management`.
- Rellenar las solicitudes con los textos de arriba.
- Montar los pasos de prueba en el formulario.

**Solo lo puedes hacer tú:**
- Crear/confirmar una **cuenta de prueba** en o2wave.app para el revisor (correo +
  contraseña) y decírmela, o autorizarme a crearla. Sin eso el revisor no entra.
- **Grabar el vídeo** (es tu pantalla) si Meta lo exige — o dártelo yo guionizado y
  tú le das a grabar.
- **Enviar** la solicitud final (el botón de "Enviar a revisión").

---

## 7. Mientras Meta responde (opcional)

La **cuenta publicitaria sí puede anunciar ya** (lo capado es la app por API, no la
cuenta). Si quieres un anuncio real esta semana sin esperar a Meta, lanzamos el
teaser de 5 € **a mano** en Ads Manager con el creativo + texto que ya generó el
"Modo anuncio" (te los dejo descargados y listos para pegar).
