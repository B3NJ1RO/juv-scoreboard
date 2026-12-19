# Reglas de Puntuación y Dominio - Scoreboard Juvenil

Este documento establece las especificaciones técnicas, reglas de negocio y algoritmos de cálculo para el sistema de puntuación del proyecto **Scoreboard Juvenil** (Etapa 3).

---

## 1. Modelo de Grupos

Cada grupo participante en el evento se modela con los siguientes atributos:

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `id` | `string` | Sí | Identificador único alfanumérico (ej. `grp-1`). |
| `name` | `string` | Sí | Nombre representativo del grupo (debe ser único entre grupos activos). |
| `color` | `string` | Sí | Color distintivo en formato hexadecimal válido (ej. `#3b82f6`). |
| `isActive` | `boolean` | Sí | Estado del grupo en la competencia (permite habilitar o deshabilitar sin borrar datos). |
| `score` | `number` | Calculado | Puntuación acumulada agregada a partir del historial de movimientos activos. |
| `order` | `number` | Opcional | Orden de presentación o visualización preferente. |

### Restricción de Cantidad de Grupos
- **Rango Permitido**: Mínimo **6** y máximo **10** grupos.
- El sistema valida que la cantidad de grupos configurados para la competencia se mantenga estrictamente dentro de este intervalo `[6, 10]`, garantizando la paridad del evento y el diseño visual de pantalla completa para OBS Studio.

---

## 2. Modelo de Movimientos (Transacciones de Puntos)

Cada alteración de puntuación se registra como una transacción inmutable en el historial:

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `id` | `string` | Sí | Identificador único del movimiento (ej. `mov-uuid`). |
| `groupId` | `string` | Sí | Identificador del grupo que recibe la bonificación o penalización. |
| `points` | `number` | Sí | Cantidad de puntos a sumar (positivo) o restar (negativo). |
| `operationType` | `ScoreOperationType` | Sí | Tipo de operación: `'quick'`, `'custom'`, `'bulk'`, o `'undo'`. |
| `responsibleUser` | `string` | Sí | Nombre o identificador del usuario que realizó la acción. |
| `timestamp` | `string` | Sí | Fecha y hora de la transacción en formato ISO 8601 UTC. |
| `reason` | `string` | No (Opcional) | **No se exige justificación ni motivo** para registrar movimientos (Requisito 9). |
| `undone` | `boolean` | Sí | Bandera que indica si el movimiento fue revertido. |
| `undoneAt` | `string` | Opcional | Fecha y hora en la que se revirtió el movimiento. |
| `undoneBy` | `string` | Opcional | Usuario que confirmó la reversión. |

---

## 3. Tipos de Operación y Reglas de Puntuación

### 3.1 Operaciones Rápidas (`quick`)
- Botones de un clic para agilizar la interacción en juegos en vivo:
  - **Incrementos**: `+10`, `+50`, `+100` puntos.
  - **Decrementos**: `-10`, `-50`, `-100` puntos.

### 3.2 Operaciones Personalizadas (`custom`)
- Permiten ingresar cualquier valor entero, positivo o negativo, según dinámicas especiales o decisiones de jueces.

### 3.3 Operaciones Globales (`bulk`)
- Permiten aplicar una bonificación o penalización a **todos los grupos activos simultáneamente**.
- Se genera un movimiento individual por cada grupo para preservar la trazabilidad granular en el historial de auditoría.

### 3.4 Puntuaciones Negativas y Saldo Mínimo
- **Sin límite inferior**: El sistema **no impone un saldo mínimo ni piso de cero** (Requisito 5).
- Si un grupo tiene 0 puntos y recibe `-50 pts`, su puntuación es `-50 pts`.
- Las clasificaciones, gráficos y tablas de posiciones admiten y visualizan valores negativos con exactitud matemática.

---

## 4. Cálculo Automático de Puntuaciones

La puntuación total de un grupo $G$ en cualquier instante $t$ se calcula mediante la sumatoria de todos los movimientos dirigidos a $G$ que **no hayan sido revertidos**:

$$\text{Puntaje}(G) = \sum_{m \in M,\; m.\text{groupId} = G.\text{id},\; m.\text{undone} = \text{false}} m.\text{points}$$

- **Idempotencia y Determinismo**: El estado actual se deriva puramente del registro cronológico de transacciones.

---

## 5. Resolución de Empates (Clasificación de Competencia)

El sistema implementa el algoritmo estándar de clasificación deportiva o de competencia (**"1224" ranking**):

1. Los grupos activos se ordenan descendentemente por su puntuación acumulada.
2. Si dos o más grupos tienen exactamente la misma puntuación:
   - **Comparten la misma posición/rango** (ej. si dos grupos empatan con 800 pts en el primer lugar, ambos reciben el rango `1°`).
   - Se activan las propiedades `isTied: true` y `tiedWithGroupIds: [...]` para renderizar el badge visual de *"Empate"* en `/display` y `/admin`.
   - El siguiente grupo en la lista **salta los puestos ocupados** (en el ejemplo anterior, el siguiente grupo recibe el rango `3°`, no el `2°`).
3. En caso de empate en puntuación, el criterio secundario de visualización mantiene el orden alfabético para estabilidad en el renderizado de UI.

---

## 6. Protocolo de Reversión (Deshacer)

Para evitar errores humanos en la consola de control de puntos:
1. **Validación de Existencia**: El movimiento debe existir en el historial.
2. **Prevención de Doble Deshacer**: Un movimiento con `undone: true` no puede volver a revertirse.
3. **Inmutabilidad**: El movimiento original no se borra; se actualiza con `undone = true`, `undoneAt` y `undoneBy`, garantizando auditoría completa.
4. **Recálculo Instantáneo**: La función `calculateGroupScores` excluye inmediatamente el movimiento revertido, actualizando el ranking en tiempo real.

---

## 7. Operaciones Administrativas en Servidor (Etapa 5)

El panel `/admin` no escribe directamente en `groups` ni `score_movements`. Las operaciones se ejecutan mediante RPC transaccionales:

- `admin_record_score`: movimiento individual `quick` o `custom`; valida entero distinto de cero, grupo/competencia activos, perfil activo y rol `Superadmin`, `Admin` o `Helper`.
- `admin_record_bulk_score`: crea un movimiento `bulk` por cada grupo activo dentro de una única transacción y devuelve los movimientos creados.
- `admin_undo_score_movement`: solo `Superadmin`/`Admin`; bloquea el movimiento con `FOR UPDATE` y aplica una transición condicional para impedir dobles reversiones simultáneas.
- `admin_create_group`, `admin_update_group`, `admin_delete_group`: solo `Superadmin`/`Admin`; validan límites 6–10, nombres únicos, color hexadecimal y bloquean la eliminación si existen movimientos o resultados asociados.

La nota (`reason`) es opcional en todas las operaciones y se normaliza a `NULL` si está vacía; se admiten valores positivos, negativos y resultados por debajo de cero.

---

## 8. Publicación Oficial de Resultados y Ceremonia (Etapa 7)

- `admin_publish_competition_results` es la única vía para crear una publicación y su instantánea; requiere `Superadmin` o `Admin`, perfil activo y un `p_expected_publications` coincidente con el historial actual.
- El ranking se calcula en PostgreSQL con `RANK() OVER (ORDER BY score DESC)`, por lo que los empates comparten posición (`1-2-2-4` / `1-1-3`) y se guardan `is_tied` y `tied_with_group_ids`.
- La competencia no cambia de estado al publicar y `admin_record_score`/`admin_record_bulk_score` siguen funcionando; las puntuaciones posteriores solo actualizan `groups.score` y no tocan la instantánea publicada.
- Los triggers `trg_competition_result_publications_immutable` y `trg_competition_results_immutable` bloquean `UPDATE`/`DELETE`, de modo que las versiones históricas permanecen inmutables.
- `/display` muestra la ceremonia embebida solo cuando la escena compartida es `ceremony` y existe publicación oficial; sin publicación presenta el marcador. `/display/ceremony` redirige a `/display`.
- En `/admin/ceremony`, “Presentar ganadores” activa la ceremonia con la última publicación oficial y un segundo control vuelve al marcador. Solo un `Superadmin` puede eliminar una versión del historial con confirmación; si se borra la publicación proyectada se vuelve al marcador y la numeración admite huecos (`MAX + 1`).
- `src/domain/ceremony/ceremonySelectors.ts` mantiene la lógica pura de clasificación, podio, secuencia 3° → 2° → 1° y creación de instantáneas de demostración para pruebas.

---

## 9. Rondas, Franjas de Proyección y Contador (Etapa 7.5)

### 9.1. Reinicio auditable de puntuaciones
- `admin_reset_scores` (Superadmin/Admin) incrementa `competitions.score_epoch`, deja todos los grupos en `score = 0`, conserva todos los movimientos y registra la operación en `competition_score_resets` con la suma previa.
- Cada movimiento guarda la ronda en la que se creó (`score_movements.score_epoch`). Los movimientos de rondas anteriores no se borran, dejan de contar para las franjas de `/display` y no pueden deshacerse (el RPC de reversión y la UI lo bloquean). Las publicaciones existentes no se alteran.

### 9.2. Franjas proporcionales en `/display`
- `/display` muestra una lista vertical estática de grupos activos ordenados por `display_order` (configurable con Subir/Bajar; nunca se ordena por puntos), sin panel lateral de movimientos ni cintillo inferior.
- Cada grupo tiene una franja compuesta por todos sus movimientos no revertidos de la `score_epoch` vigente. El ancho de cada segmento es `|puntos| / Σ|puntos|` del grupo (todos suman 100 %): ejemplo `+100`, `+10`, `-50` ocupa `62.5 %`, `6.25 %` y `31.25 %`.
- Sumas en Salvia y restas en Terracota; un grupo sin movimientos muestra una franja neutra vacía. No se exponen cifras ni deltas numéricos (solo animación). Deshacer un movimiento elimina su segmento al recalcularse.
- La ceremonia embebida (`CeremonyScene`) reemplaza el marcador dentro de `/display` cuando la escena es `ceremony` y hay publicación oficial.

### 9.3. Contador compartido
- Configurable en minutos (0–999) y segundos (0–59) con duración total > 0. Si los minutos son 0 se muestra únicamente `SS` (sin `00:`); si hay minutos se muestra `MM:SS`.
- Superpuesto y grande en `/display`; acciones `iniciar`, `pausar/reanudar`, `detener` y `+30 s` (solo con contador activo o en pausa y tiempo restante > 0), con animación visible al sumar 30 s. Al agotarse muestra “Tiempo agotado”.
- El estado vive en `competition_display_state`, se sincroniza por Realtime y calcula los segundos restantes con la hora del servidor (`get_display_control_state` → `server_now` + `timer_ends_at`) y el desfase de reloj del dispositivo.
- `/admin/control` (Admin/Superadmin) expone escena, ceremonia, contador y pausa desde móvil; público/Observer nunca controla.

### 9.4. Usuarios y roles
- Solo un Superadmin activo crea usuarios (`Helper`, `Admin` o `Superadmin`) con correo y contraseña desde `/admin/users`, cambia roles y activa/desactiva cuentas a través de la Edge Function `admin-manage-users` (validación de JWT y perfil, `service_role` solo en servidor).
- La base y la función impiden auto-degradación/auto-desactivación y garantizan siempre al menos un Superadmin activo.

---

## 10. Desacoplamiento de la Lógica de Negocio

Toda la lógica de dominio reside en `src/domain/`:
- `src/domain/scoring/scoringEngine.ts`: Funciones puras de cálculo de puntuaciones, clasificación, creación de movimientos y validación de reversión.
- `src/domain/ceremony/ceremonySelectors.ts`: Funciones puras de clasificación definitiva, podio, secuencia de revelación con empates e instantáneas inmutables.
- `src/domain/display/displayBars.ts` y `displayState.ts`: franjas proporcionales por época, orden estático, validación y resolución del contador/escena.
- `src/domain/users/userValidation.ts`: validación de alta de usuarios y protección de Superadmin.
- `src/utils/publicAccess.ts`: construcción del enlace público `/display` y detección de `localhost` para el QR.
- `src/domain/group/groupValidator.ts`: Funciones puras para validación de grupos y rangos permitidos (6-10).
- **Cero acoplamiento a React o a la UI**: El motor puede ejecutarse en el cliente, en pruebas unitarias con Vitest o en un entorno Node/Edge sin dependencias de componentes gráficos.
