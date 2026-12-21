# AI_PROGRESS — Bosque Inn Redesign

## Fase 0 — Análisis (Completada)

### Backend y contratos reales
- **Backend real**: Express + TypeScript (`server/src/app.ts`) conectado a PostgreSQL/Supabase (`pg` pool + `supabaseClient.ts`), con autenticación por sesión en servidor (`HttpOnly` cookie + CSRF token `X-CSRF-Token`) e idempotencia (`Idempotency-Key`).
- **Cliente HTTP**: `src/api/httpClient.ts` apunta a `VITE_API_BASE_URL` (modo mock deshabilitado explícitamente).
- **Endpoints principales**:
  - Auth: `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
  - Config: `GET /api/config` (`currency`, `timezone`, `roomsCount`, `rentalTimeOptions`, `extendTimeOptions`)
  - Habitaciones: `GET /api/rooms`, `GET /api/rooms/:id/vehicle`, `PATCH /api/rooms/:id/status`, `PATCH /api/rooms/:id/cost`
  - Tickets: `POST /api/tickets`, `GET /api/tickets/:folio(?includeExtras=true)`, `GET /api/rooms/:id/ticket`, `GET /api/tickets/:folio/extras`, `POST /api/rooms/:id/reprint`, `POST /api/rooms/:id/extend`, `POST /api/rooms/:id/sales`, `POST /api/rooms/:id/vehicle`
  - Logs: `GET /api/logs`
  - Reportes (ADMIN): `GET /api/admin/reports/details?fromDate&toDate&page&pageSize&roomId`
  - Usuarios (ADMIN): `GET /api/admin/users`, `POST /api/admin/users`, `PATCH /api/admin/users/:id`, `POST /api/admin/users/:id/reset-password`, `DELETE /api/admin/users/:id`

### Hallazgo crítico sobre `room.cost`
- **Confirmado en backend (`server/src/services/hotelOps.ts:180`) y frontend (`RoomModal.tsx:579`, `formatters.ts:41-56`)**:
  `room.cost` corresponde al **costo completo del periodo base** (ej. `$250.00 MXN` = `base_cost` total del ticket emitido, sin multiplicar por horas). Las extensiones se calculan proporcionalmente: `baseCost * (addedMinutes / initialMinutes)`.
- **Decisión**: Se conserva esta interpretación intacta en Fases 1–6 (sin etiquetar como `/ hora` ni multiplicar por horas). En Fase 7 se solicitará confirmación explícita antes de cualquier cambio al significado tarifario de `room.cost`.

### Funcionalidades existentes a conservar
- Autenticación con cookie de sesión, CSRF, expiración (`SessionWatcher`), horarios semanales y `allow_any_time`, roles `ADMIN`/`STAFF`.
- 10 habitaciones con estados `DISPONIBLE`, `OCUPADA`, `POR ASEAR`, `CERRADA`, temporizador en vivo, alerta no bloqueante a los 15 minutos deduplicada por folio (`sessionStorage`).
- Emisión de ticket con idempotencia, recuperación parcial si falla carga de vehículo, cámara + OCR (`tesseract.js`) + edición manual de placas, reimpresión con log, extensión de tiempo, ventas generales, edición de precio (ADMIN) con historial, impresión térmica 80mm (`TicketPrintPage.tsx`).
- Corte de caja con filtros, zona horaria del hotel, criterio contable, gráfica apilada MUI X, snapshot de habitaciones, tabla paginada y totales.
- Gestión de usuarios con creación, edición de perfil/horarios, toggle `allow_any_time`, restablecimiento de contraseña y eliminación con confirmación.

### Siguiente fase
- **Fase 1 — Sistema visual guinda**: Centralizar paleta guinda, tipografía serif/sans, radios, sombras y estados en `AppTheme.tsx`, `themePrimitives.ts`, `index.css` e `index.html`.

## Fase 1 — Sistema visual guinda (Completada)
- **Archivos modificados**: `index.html`, `src/index.css`, `src/template/shared-theme/themePrimitives.ts`, `src/template/shared-theme/AppTheme.tsx`, `src/template/shared-theme/customizations/{surfaces.ts,inputs.tsx,feedback.tsx,navigation.tsx,dataDisplay.tsx}`.
- **Decisiones técnicas**: Se centralizó `bosquePalette` en `theme.palette.bosque` (con extensión de tipos de MUI) y variables CSS `--bosque-*`, tipografía `Playfair Display` (títulos serif) + `Inter` (interfaz sans), radios 16px/10px/20px, sombras suaves sin degradados y estilos de impresión 80mm intactos.
- **Siguiente fase**: Fase 2 — Layout y navegación.

## Fase 2 — Layout y navegación (Completada)
- **Archivos modificados**: `src/features/dashboard/Dashboard.tsx`, `src/features/dashboard/ToastContext.tsx` (nuevo), `src/features/sidebar/SideMenu.tsx`, `src/features/sidebar/SideMenuMobile.tsx`, `src/features/sidebar/MenuContent.tsx`, `src/features/sidebar/AppNavbar.tsx`, `src/template/dashboard/components/Header.tsx`.
- **Decisiones técnicas**: Sidebar fijo de 248px en guinda con avatar circular, nombre/rol reales, navegación con restricciones `ADMIN`/`STAFF` y `Cerrar sesión` al pie; contenido máximo de 1200px sin desbordamiento horizontal a 390px; `ToastProvider` con snackbar oscuro inferior centrado de 2 segundos.
- **Siguiente fase**: Fase 3 — Habitaciones.

## Fase 3 — Habitaciones (Completada)
- **Archivos modificados**: `src/features/rooms/RoomStatusMenu.tsx` (nuevo), `src/features/rooms/RoomCard.tsx`, `src/features/rooms/RoomsGrid.tsx`.
- **Decisiones técnicas**: Se eliminó `CardActionArea` de toda la tarjeta; toda transición pasa por `RoomStatusMenu` (mín. 215px, puntos de color, etiqueta `actual`, `abre registro` y `Venta / abre ticket` con divisor). Se agregó franja superior de 5px, leyenda de 4 estados, precio atenuado en `CERRADA`, aviso amarillo de taxi, protección contra envíos duplicados y diálogo de confirmación al salir de `OCUPADA`.
- **Siguiente fase**: Fase 4 — Modales.

## Fase 4 — Modales (Completada)
- **Archivos modificados**: `src/features/rooms/RoomModal.tsx`, `src/features/rooms/rooms.types.ts`, `src/features/rooms/rooms.api.types.ts`.
- **Decisiones técnicas**: `RoomModal` unificado a máximo 520px, franja superior de 6px por estado, cierre X circular y footer en superficie secundaria. En `DISPONIBLE` incluye tarjetas de entrada (`En coche`, `Caminando`, `En taxi`), cámara + OCR ocultos para `Caminando`, y aviso con total estimado usando el cálculo real (`room.cost`). En `OCUPADA` incorpora 4 indicadores, reimpresión y pestañas `Tiempo y ventas` / `Placas` sin cambio de estado en el modal. Se preservan respaldo funcional de `POR ASEAR`/`CERRADA`, recuperación parcial y `RoomPriceDialog`.
- **Siguiente fase**: Fase 5 — Corte de Caja.

## Fase 5 — Corte de Caja (Completada)
- **Archivos modificados**: `src/features/reports/ReportsPage.tsx`, `src/features/ticket/TicketPrintPage.tsx`.
- **Decisiones técnicas**: Tarjeta única de filtros (`Hoy`, `Ayer`, `Esta semana`, `Desde`, `Hasta`, `Habitación`, `Limpiar`), 6 indicadores con `Ingreso total` destacado en guinda, gráfica apilada MUI X con tokens del tema y panel de estado actual en 2 columnas apilables bajo 980px con indicador de taxi. Tabla con totales, importes alineados a la derecha, paginación y estado vacío `Sin movimientos en este periodo`. Cálculos y zona horaria intactos.
- **Siguiente fase**: Fase 6 — Usuarios.

## Fase 6 — Usuarios (Completada)
- **Archivos modificados**: `src/features/users/UsersPage.tsx`, `src/features/rooms/api/rooms.client.ts`, `src/features/rooms/services/rooms.service.ts`.
- **Decisiones técnicas**: Se implementaron pestañas `Usuarios` y `Habitaciones` con indicador inferior. `Usuarios` muestra contador, botón `+ Nuevo usuario`, badges de rol (`ADMIN` guinda / `STAFF` secundario), estado verde/rojo, checkbox de ingreso libre, botones de edición/reset/eliminación con protección del administrador y diálogos rediseñados. `Habitaciones` permite editar nombre, costo base y tiempo base (0.5–24 hrs) con validación inline y aviso de aplicación solo a tickets nuevos.
- **Siguiente fase**: Fase 7 — Persistencia de nuevas funciones.

## Fase 7 — Persistencia de nuevas funciones (Completada)
- **Archivos modificados**: `server/src/config/businessRules.ts`, `server/src/utils/normalizers.ts`, `server/src/services/hotelOps.ts`, `server/src/app.ts`, `server/migrations/005_taxi_entry_and_room_config.sql` (nuevo, aditivo, sin ejecutar).
- **Decisiones técnicas**: Se amplió `EntryType` con `TAXI` en backend y reportes (`rooms` snapshot incluye `entryType` activo). Se añadió `PATCH /api/rooms/:id/config` (`requireAdmin`) validando nombre, costo positivo y `baseMinutes` (1–1440 min) sin afectar sesiones activas ni tickets históricos. **Decisión de negocio detenida**: `room.cost` sigue siendo el costo completo del periodo base; no se convirtió a tarifa por hora a la espera de confirmación explícita del usuario.
- **Siguiente fase**: Fase 8 — Validación.

## Fase 8 — Validación (Completada)
- **Validaciones ejecutadas**:
  - `npm run build` (`tsc -b && vite build`): Exitoso (0 errores).
  - `npm --prefix server run build` (`tsc`): Exitoso (0 errores).
  - `npm test` (Vitest frontend): 10/10 pruebas aprobadas sin advertencias.
  - `npm --prefix server test` (Vitest backend unit): 12/12 pruebas en `businessAndSecurity.test.ts` aprobadas (`devDb.integration.test.ts` omitida por entorno sin red hacia Supabase).
  - `eslint` sobre todos los archivos frontend modificados: 0 errores. (El comando global `npm run lint` reporta únicamente errores preexistentes de `@typescript-eslint/no-explicit-any` y reglas legacy en archivos ajenos a las fases).
- **Pendientes para revisión/decisión del usuario**:
  1. **Decisión de negocio sobre `room.cost`**: Actualmente `room.cost` representa el costo completo del periodo base (ej. `$250` por 4 horas). Confirmar si debe mantenerse así o migrarse a tarifa por hora (`cost * horas`).
  2. **Revisión y ejecución manual de migración SQL**: Revisar y aplicar [`server/migrations/005_taxi_entry_and_room_config.sql`](server/migrations/005_taxi_entry_and_room_config.sql) en DEV/Supabase cuando se apruebe.
  3. **Verificación visual e interactiva en DEV**: Validar con el backend conectado los flujos en vivo (login/horarios, 10 habitaciones, cámara/OCR, impresión 80mm, persistencia de TAXI y configuración, responsive 390/768/1366/1920px).
