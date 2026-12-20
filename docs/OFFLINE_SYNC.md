# Sincronización offline y PWA — Etapa 8

## Objetivo

Permitir registrar y revertir puntuaciones sin conexión manteniendo el historial
consistente, con Supabase como backend central y **IndexedDB (Dexie)** como
almacenamiento local. La app funciona como PWA (instalable, caché del shell y
datos previamente sincronizados) y sincroniza automáticamente al recuperar
Internet.

Principios:

1. **Supabase es la fuente de verdad** cuando hay conexión.
2. **Nunca se sobrescribe el servidor con una sincronización ciega.** Toda
   operación encola la ronda (`score_epoch`) y los datos observados en el momento
   de encolarla; si el servidor no coincide, la operación pasa a `conflict` y
   requiere decisión humana (Reintentar o Descartar).
3. **No se simula éxito.** Una operación solo se marca como sincronizada cuando
   la RPC del servidor la aceptó (o cuando se demuestra que ya estaba aplicada).
4. **La proyección local es determinista** y se recalcula desde la última
   instantánea confirmada más la cola optimista.

## Arquitectura

```
App (React + Vite PWA)
├── IndexedDB / Dexie  (juv-scoreboard-offline)
│   ├── snapshots    : última instantánea confirmada por competencia
│   │                  (competencia, grupos, movimientos, perfiles, fetchedAt)
│   └── outbox       : operaciones pendientes con id UUID de cliente
└── Supabase (central)
    ├── RPC admin_record_score / admin_record_bulk_score / admin_undo_score_movement
    └── score_movements.client_operation_id (único por grupo)
```

### Esquema local (Dexie)

- `snapshots`: `competitionId` (clave), `fetchedAt`; guarda la copia confirmada.
- `outbox`: `id` (UUID de cliente, también clave de idempotencia),
  `competitionId`, `operatorId`, `status`, `createdAt`, `nextAttemptAt`.

Estados de una operación:

| Estado | Significado |
| --- | --- |
| `pending` | En cola, espera de sincronización (o reintento programado). |
| `syncing` | Se está procesando ahora; lease de 30 s para no duplicar tras caídas. |
| `conflict` | Servidor rechazó por conflicto; requiere Reintentar o Descartar. |
| `synced` | Confirmada por el servidor; `resultMovements` conserva el recibo y se poda después. |

### Flujo de registro offline

1. El operador registra un movimiento. El hook genera un UUID (`clientOperationId`)
   y captura `competitionId`, `baseEpoch` y el estado previsto de la operación.
2. La operación se guarda en `outbox` con `status = pending`. **No se marca
   como sincronizada**.
3. La proyección (`projectScoreboard`) suma la operación de forma optimista a la
   copia local y expone `pendingMovementIds` / `pendingGroupIds` (UI muestra
   “Pendiente de sincronizar”).
4. Al volver Internet (evento `online`, visibilidad, reconexión Realtime o botón
   “Sincronizar ahora”), el motor procesa las operaciones vencidas en orden
   cronológico.
5. Para cada operación: marca `syncing` (lease), revisa el servidor, revalida la
   ronda/grupos/movimiento, ejecuta la RPC idempotente, guarda el snapshot
   confirmado con los movimientos devueltos y marca `synced`.
6. Si el servidor ya tenía la operación (ACK perdido, reintento), la RPC devuelve
   la fila existente y no se escribe una segunda vez.

## Idempotencia y prevención de duplicados

- El **id de operación del cliente** (`client_operation_id`) se envía en todas
  las RPC: `admin_record_score(UUID, INTEGER, TEXT, TEXT, UUID)`,
  `admin_record_bulk_score(UUID, INTEGER, TEXT, UUID)` y
  `admin_undo_score_movement(UUID, UUID)`.
- La migración `20261221000010_offline_idempotency.sql` añade
  `client_operation_id` y `undo_client_operation_id` a `score_movements`, con
  índices únicos parciales y RPCs que:

  - Devuelven la fila existente al reintentar **si los datos coinciden**;
  - Fallan con `P0001` si el id se reutilizó con datos distintos;
  - Para el bulk, devuelven todas las filas de la operación y no insertan otra
    vez (evita duplicar por grupo);
  - Para el undo, devuelven la fila si la reversión ya se hizo con ese id y
    fallan si el id se usó para otro movimiento o si el movimiento ya estaba
    revertido.
- Las RPC son `SECURITY DEFINER` con `REVOKE ... FROM PUBLIC, anon, authenticated`
  y `GRANT EXECUTE ... TO authenticated`, manteniendo el DML directo revocado en
  `groups` y `score_movements`.
- El cliente también deduplica en local: `enqueueOperation` usa el mismo id como
  clave; si la operación ya existe, no crea segunda fila ni segunda llamada.

## Conflictos y resolución

El motor detecta y clasifica estos conflictos:

- `stale_epoch`: la ronda (`competitions.score_epoch`) cambió desde que se encoló
  la operación (p. ej. reinicio de puntuaciones).
- `group_inactive` / `group_missing`: el grupo desapareció o está inactivo.
- `active_groups_changed`: un bulk se encoló con un conjunto de grupos activos y
  ese conjunto ya no es el mismo; no se aplica para no tocar grupos no previstos.
- `movement_already_undone` / `movement_epoch_changed`: el movimiento ya se
  revertió o pertenece a otra ronda.
- `competition_missing` / `competition_inactive`: la competencia ya no existe o
  ya no está activa.
- `rejected_by_server`: error de negocio/permiso devuelto por la RPC (por ejemplo
  `P0001`, `42501`, `22023`).

Política:

- Los conflictos **no se aplican** en la proyección; la pantalla sigue mostrando
  el estado canónico confirmado.
- El operador ve el conflicto en el panel y elige **Reintentar** (vuelve a
  `pending` con intentos a 0) o **Descartar** (elimina la operación local y no
  escribe nada en el servidor).
- Los errores de red/transitorios (`Failed to fetch`, `PGRST301`, códigos
  `08xxx`/`57P`, desconocidos) se reintentan con **backoff exponencial**
  (`SYNC_RETRY_BASE_MS = 1000`, máximo 60 s) y **no** se marcan como sincronizados.
- Si el lease de `syncing` expira (30 s) por un cierre del app, la operación vuelve
  a `pending` con un mensaje claro; el reintento reutiliza el mismo id y es
  idempotente.
- Un fallo ambiguo después de enviar la RPC se encola reutilizando el mismo
  `operationId` para que el servidor deduplique.

## Caché de sesión y autenticación offline

- El perfil y la sesión autenticada se guardan en `localStorage` (`authCache.ts`)
  para permitir recarga offline. Al **cerrar sesión** se limpian.
- Las permisos siguen validados por el servidor en cada RPC; la caché solo habilita
  la UI y la cola para el operador autenticado. El motor de sincronización se
  vincula al `operatorId` de la sesión.
- En demo (`!isConfigured`) las acciones usan `localStorage` y no hay outbox; la
  PWA sí se registra para el shell.

## Estado de conexión y sincronización (UI)

- `OfflineSyncProvider` expone `isOnline`, `syncState` (cuentas por estado,
  próximo reintento, último error) y acciones `syncNow`, `retryConflict`,
  `discardConflict`.
- `OfflineSyncStatus` muestra: online/offline, sincronizando, operaciones
  pendientes/en sincronización/conflictos/sincronizadas, próximo reintento y
  detalle de conflictos con acciones.
- `AdminLayout` muestra estados de conexión en sidebar/footer y el botón de
  instalación PWA.
- `/display` usa la última instantánea local + proyección optimista cuando no hay
  red y muestra un mensaje claro de “últimos datos sincronizados”.
- `useAdminScoreboard` bloquea mutaciones que no son offline-friendly (grupos,
  orden, reinicio, borrado de historial) y devuelve un error explícito hasta
  recuperar conexión.

## Migración y despliegue

1. Aplicar `supabase/migrations/20261221000010_offline_idempotency.sql` (o
   `supabase/schema.sql`, ya incluye el contrato).
2. Desplegar el build con los iconos PWA (`public/icons/*`,
   `public/apple-touch-icon.png`) y el manifest/workbox generados por
   `vite-plugin-pwa`.
3. En un navegador compatible: “Instalar” desde la UI o el menú del navegador.
4. Verificar con `npm run verify:supabase` que las columnas/RPC existen y que
   anon sigue bloqueado.

## Pruebas

Suite Vitest en `tests/offline/`:

- **proyección**: operación optimista, idempotencia de recibos, bulk por grupo,
  reversión local, conflicto no aplicado y fusión sin duplicados.
- **retry**: backoff exponencial con techo de 60 s y clasificación reintentable/
  conflicto.
- **syncEngine**: offline no escribe; al recuperar sincroniza; ACK perdido no
  duplica; conflicto por ronda antigua con Reintentar/Descartar; grupo inactivo
  y bulk con grupos activos cambiados; cancelación local de movimientos;
  recuperación de leases `syncing` vencidos.
- **sqlContract**: columnas, índices únicos parciales, firmas RPC con
  `p_client_operation_id`, grants/revokes y DML directo prohibido.
- **supabaseAdapter**: propagación del id de operación a las tres RPC y errores
  de negocio.
- **authCache**: guardado/lectura/limpieza de sesión offline y JSON corrupto.

Las pruebas usan `fake-indexeddb` y un adapter simulado para simular pérdida y
recuperación de conexión, reintentos y respuestas perdidas.

## Limitaciones conocidas

- El motor optimiza el orden por fecha de creación y procesa una operación a la
  vez por ejecución; no hay paralelización intra-run.
- Si el usuario cierra sesión y otra inicia sesión, la cola del operador anterior
  sigue almacenada pero el motor no la procesa sin sesión; debe resolverse o
  descartarse desde el panel.
- El borrado de operaciones `synced` es retenido según la retención del outbox
  (no se borra inmediatamente); para espacio, se puede podar manualmente en el
  futuro.
- Las escrituras de grupos/orden/reinicio/borrado siguen requiriendo conexión
  explícita (son operaciones estructurales de mayor riesgo).
- La PWA no tiene background Sync API: la sincronización ocurre al abrir, al
  recuperar red o al pulsar “Sincronizar ahora”.