# Modelo de Base de Datos - Scoreboard Juvenil

Este documento describe la arquitectura de datos, el diseño de tablas relacionales, índices, restricciones de integridad, triggers automáticos y configuración de replicación en tiempo real (Supabase Realtime) implementados en las **Etapas 4 a 7**.

---

## 1. Visión General de la Arquitectura de Datos

El backend de **Scoreboard Juvenil** utiliza **PostgreSQL** alojado en **Supabase**, estructurado bajo un enfoque desacoplado, transaccional y reactivo:

1. **Gestión de Identidad & Auditoría**: Integración directa con `auth.users` mediante la tabla `public.profiles`.
2. **Contexto de Evento**: Soporte para múltiples competencias o ediciones a través de `public.competitions`.
3. **Equipos y Participantes**: Gestión de 6 a 10 grupos activos por competencia en `public.groups`.
4. **Libro Mayor Inmutable de Puntuación**: Cada suma, resta, acción global o anulación queda registrada en `public.score_movements`.
5. **Publicaciones y Resultados Inmutables**: Historial de versiones en `public.competition_result_publications` y copias de clasificación final en `public.competition_results` para la ceremonia interactiva; ninguna versión puede sobrescribirse.
6. **Sincronización Atómica por Triggers**: El saldo acumulado de los grupos se actualiza en el motor de PostgreSQL en tiempo real al registrarse o revertirse un movimiento.

---

## 2. Diagrama Entidad-Relación (ERD)

```text
  +------------------+          1:N         +-------------------------+
  |  auth.users (ID) |--------------------->|     public.profiles     |
  +------------------+                      +-------------------------+
                                                         | 1:N
                                                         v
  +-----------------------+     1:N         +-------------------------+
  |  public.competitions  |<----------------|  created_by / audit     |
  +-----------------------+                 +-------------------------+
         |           |
     1:N |           | 1:N
         v           v
  +--------------+  +--------------------------+
  | public.groups|  | public.score_movements   |
  +--------------+  +--------------------------+
         ^           | group_id
         |-----------+
         | 1:N
  +----------------------------------------+      1:N      +------------------------------+
  | public.competition_result_publications |---------------->| public.competition_results   |
  +----------------------------------------+                 +------------------------------+
  | competition_id, publication_number     |                 | publication_id, group_id,    |
  | results_count, published_by, published_at |              | group_name, group_color,     |
  +----------------------------------------+                 | final_score, rank, is_tied   |
                                                             +------------------------------+
```

---

## 3. Especificación Detallada de Tablas

### 3.1. Tabla: `public.profiles`
Extensión del perfil público vinculado a la cuenta del sistema de autenticación de Supabase.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY`, `REFERENCES auth.users(id) ON DELETE CASCADE` | Identificador único del usuario. |
| `email` | `TEXT` | `NOT NULL` | Correo electrónico del usuario. |
| `full_name` | `TEXT` | Opcional | Nombre o alias del operador/usuario. |
| `role` | `public.user_role` | `NOT NULL DEFAULT 'Observer'` | Uno de los 4 roles fijos (`Superadmin`, `Admin`, `Helper`, `Observer`). |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | Estado de habilitación de la cuenta. |
| `created_at` | `TIMESTAMPTZ`| `NOT NULL DEFAULT timezone('utc', now())` | Fecha de creación del registro. |
| `updated_at` | `TIMESTAMPTZ`| `NOT NULL DEFAULT timezone('utc', now())` | Fecha de última actualización. |

---

### 3.2. Tabla: `public.competitions`
Define las competencias o torneos juveniles administrados en la plataforma.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador de la competencia. |
| `name` | `TEXT` | `NOT NULL` | Nombre del evento o competencia. |
| `description` | `TEXT` | Opcional | Detalles o notas sobre la competencia. |
| `status` | `TEXT` | `NOT NULL DEFAULT 'active'`, `CHECK (status IN ('draft', 'active', 'paused', 'finished'))` | Estado operativo del evento. |
| `min_groups` | `INT` | `NOT NULL DEFAULT 6 CHECK (min_groups >= 2)` | Límite mínimo de grupos permitidos. |
| `max_groups` | `INT` | `NOT NULL DEFAULT 10 CHECK (max_groups >= min_groups)` | Límite máximo de grupos permitidos. |
| `created_by` | `UUID` | `REFERENCES public.profiles(id) ON DELETE SET NULL` | Creador de la competencia. |
| `created_at` | `TIMESTAMPTZ`| `NOT NULL DEFAULT timezone('utc', now())` | Fecha de creación. |
| `updated_at` | `TIMESTAMPTZ`| `NOT NULL DEFAULT timezone('utc', now())` | Fecha de última actualización. |

---

### 3.3. Tabla: `public.groups`
Almacena los equipos o grupos juveniles participantes (entre 6 y 10 por competencia).

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único del grupo. |
| `competition_id` | `UUID` | `NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE` | Competencia a la que pertenece. |
| `name` | `TEXT` | `NOT NULL` | Nombre del grupo. |
| `color` | `TEXT` | `NOT NULL CHECK (color ~* '^#[0-9a-fA-F]{6}$')` | Código de color hexadecimal para la UI. |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | Si el grupo está activo en el marcador. |
| `display_order` | `INT` | `NOT NULL DEFAULT 0` | Orden de visualización en parrilla. |
| `score` | `INT` | `NOT NULL DEFAULT 0` | Puntaje acumulado (permite valores negativos, sin saldo mínimo). |
| `created_at` | `TIMESTAMPTZ`| `NOT NULL DEFAULT timezone('utc', now())` | Marca de tiempo de registro. |
| `updated_at` | `TIMESTAMPTZ`| `NOT NULL DEFAULT timezone('utc', now())` | Marca de tiempo de actualización. |
| *(Constraint)* | `UNIQUE` | `(competition_id, name)` | Nombres únicos por competencia. |

---

### 3.4. Tabla: `public.score_movements`
Libro mayor (ledger) con historial cronológico e inmutable de todos los movimientos de puntuación.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único del movimiento. |
| `competition_id` | `UUID` | `NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE` | Competencia asociada. |
| `group_id` | `UUID` | `NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE` | Grupo destinatario del puntaje. |
| `points` | `INT` | `NOT NULL` | Puntos asignados (+/- 10, 50, 100 o valor libre). |
| `operation_type` | `TEXT` | `NOT NULL CHECK (operation_type IN ('quick', 'custom', 'bulk', 'undo'))` | Tipo de operación ejecutada. |
| `reason` | `TEXT` | Opcional | Motivo o justificación opcional. |
| `created_by` | `UUID` | `NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT` | Usuario responsable del registro. |
| `undone` | `BOOLEAN` | `NOT NULL DEFAULT false` | Indica si el movimiento fue anulado. |
| `undone_at` | `TIMESTAMPTZ`| Opcional | Marca temporal de la anulación. |
| `undone_by` | `UUID` | `REFERENCES public.profiles(id) ON DELETE RESTRICT` | Usuario que ejecutó la reversión. |
| `related_movement_id` | `UUID` | `REFERENCES public.score_movements(id) ON DELETE SET NULL` | ID del movimiento de reversión si aplica. |
| `created_at` | `TIMESTAMPTZ`| `NOT NULL DEFAULT timezone('utc', now())` | Fecha de creación del movimiento. |

---

### 3.5. Tabla: `public.competition_result_publications`
Historial inmutable de publicaciones oficiales realizadas por competencia. Cada fila representa una versión de la clasificación.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador de la publicación. |
| `competition_id` | `UUID` | `NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE` | Competencia publicada. |
| `publication_number` | `INT` | `NOT NULL CHECK (publication_number >= 1)` | Número consecutivo de versión dentro de la competencia. |
| `results_count` | `INT` | `NOT NULL CHECK (results_count >= 0)` | Cantidad de grupos incluidos en la instantánea. |
| `published_by` | `UUID` | `REFERENCES public.profiles(id) ON DELETE SET NULL` | Operador que ejecutó la publicación. |
| `published_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT timezone('utc', now())` | Fecha/hora oficial de la publicación. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT timezone('utc', now())` | Fecha de registro. |
| *(Constraint)* | `UNIQUE` | `(competition_id, publication_number)` | Evita duplicar una versión de la misma competencia. |

---

### 3.6. Tabla: `public.competition_results`
Instantáneas inmutables de la clasificación asociadas a una publicación. Conservan nombres y colores del momento para que cambios posteriores en `groups` no afecten la ceremonia.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador del resultado. |
| `publication_id` | `UUID` | `NOT NULL REFERENCES public.competition_result_publications(id) ON DELETE CASCADE` | Publicación/versión a la que pertenece la fila. |
| `competition_id` | `UUID` | `NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE` | Competencia asociada. |
| `group_id` | `UUID` | `NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE` | Grupo clasificado (referencia de identidad). |
| `group_name` | `TEXT` | `NOT NULL` | Nombre del grupo congelado al publicar. |
| `group_color` | `TEXT` | `NOT NULL` | Color del grupo congelado al publicar. |
| `final_score` | `INT` | `NOT NULL` | Puntaje final congelado al publicar. |
| `rank` | `INT` | `NOT NULL CHECK (rank >= 1)` | Posición final según ranking de competencia (`1-2-2-4`). |
| `is_tied` | `BOOLEAN` | `NOT NULL DEFAULT false` | Si comparte posición por empate. |
| `tied_with_group_ids` | `UUID[]` | `NOT NULL DEFAULT '{}'` | IDs de los grupos con los que empató. |
| `published_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT timezone('utc', now())` | Fecha de publicación oficial. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT timezone('utc', now())` | Fecha de registro. |
| *(Constraint)* | `UNIQUE` | `(publication_id, group_id)` | Un resultado por grupo dentro de cada versión publicada. |

---

## 4. Estrategia de Índices de Rendimiento

Para asegurar consultas menores a 10 ms bajo concurrencia, se aplican los siguientes índices B-Tree:

```sql
CREATE INDEX idx_profiles_role ON public.profiles(role);
CREATE INDEX idx_profiles_email ON public.profiles(email);

CREATE INDEX idx_competitions_status ON public.competitions(status);
CREATE INDEX idx_competitions_created_at ON public.competitions(created_at DESC);

CREATE INDEX idx_groups_competition_id ON public.groups(competition_id);
CREATE INDEX idx_groups_is_active ON public.groups(competition_id, is_active);
CREATE INDEX idx_groups_score ON public.groups(competition_id, score DESC);

CREATE INDEX idx_score_movements_comp_created ON public.score_movements(competition_id, created_at DESC);
CREATE INDEX idx_score_movements_group_id ON public.score_movements(group_id);
CREATE INDEX idx_score_movements_created_by ON public.score_movements(created_by);
CREATE INDEX idx_score_movements_undone ON public.score_movements(undone);
CREATE INDEX idx_score_movements_related ON public.score_movements(related_movement_id);

CREATE INDEX idx_competition_results_comp_rank ON public.competition_results(competition_id, rank ASC);
CREATE INDEX idx_result_publications_comp_number ON public.competition_result_publications(competition_id, publication_number DESC);
CREATE INDEX idx_competition_results_publication_rank ON public.competition_results(publication_id, rank ASC);
```

---

## 5. Triggers de PostgreSQL

### 5.1. `on_auth_user_created` (`public.handle_new_user()`)
- Se dispara automáticamente tras la inserción de un usuario en `auth.users`.
- Si es el primer usuario del sistema, se le asigna de manera autónoma el rol `Superadmin`.
- Todos los usuarios posteriores se crean por defecto con el rol `Observer`.

### 5.2. `trg_profile_role_protection` (`public.enforce_profile_role_protection()`)
- Se dispara antes de actualizar un registro en `public.profiles`.
- Si `NEW.role != OLD.role`, valida estrictamente que `auth.uid()` tenga rol `Superadmin`.
- De lo contrario, lanza una excepción de Postgres impidiendo la modificación.

### 5.3. `trg_sync_group_score` (`public.sync_group_score_from_movement()`)
- Se dispara tras cada inserción o cambio en `undone` de `public.score_movements`.
- **En INSERT**: Si `undone = false`, suma inmediatamente `points` al campo `score` de `public.groups`.
- **En UPDATE (undo)**: Si transiciona de `undone = false` a `true`, descuenta los puntos del grupo.
- **Validación de doble anulación**: Impide anular dos veces un mismo movimiento.

### 5.4. `trg_competition_result_publications_immutable` y `trg_competition_results_immutable` (`public.prevent_published_results_mutation()`)
- Se disparan `BEFORE UPDATE OR DELETE` sobre `public.competition_result_publications` y `public.competition_results`.
- Impiden cualquier modificación o borrado directo de una publicación o de sus resultados, garantizando que la copia oficial sea inmutable. Las nuevas versiones se crean insertando nuevas filas mediante la RPC transaccional de publicación.

---

## 6. Configuración de Supabase Realtime

Las tablas están integradas en la publicación oficial de WebSocket:

```sql
ALTER TABLE public.competitions REPLICA IDENTITY FULL;
ALTER TABLE public.groups REPLICA IDENTITY FULL;
ALTER TABLE public.score_movements REPLICA IDENTITY FULL;
ALTER TABLE public.competition_results REPLICA IDENTITY FULL;
ALTER TABLE public.competition_display_state REPLICA IDENTITY FULL;

ALTER PUBLICATION supabase_realtime ADD TABLE public.competitions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.groups;
ALTER PUBLICATION supabase_realtime ADD TABLE public.score_movements;
ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_results;
ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_display_state;
```

---

## 7. Despliegue de Migraciones

Las migraciones se encuentran modularizadas en `supabase/migrations/`:
- `20261217000001_create_scoreboard_schema.sql`
- `20261217000002_security_rls_and_roles.sql`
- `20261217000003_realtime_and_triggers.sql`
- `20261218000004_api_grants.sql`
- `20261218000005_admin_scoring_rpc.sql`
- `20261219000006_competition_results_publication.sql`
- `20261219000007_display_control_timer_reset.sql`

O de manera consolidada en:
- `supabase/schema.sql` (para pegar directamente en el **SQL Editor** del Dashboard de Supabase).

---

## 8. Permisos de API (`GRANT`) y Datos Semilla

### 8.1. `GRANT` explícitos
Además de RLS, el esquema revoca permisos por defecto y concede explícitamente (incluidas las actualizaciones de la Etapa 7):

```sql
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- profiles: sin acceso anónimo; usuarios autenticados sujetos a RLS
REVOKE ALL ON TABLE public.profiles FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;

-- competitions: lectura pública; mutaciones solo autenticados sujetos a RLS
REVOKE ALL ON TABLE public.competitions FROM anon;
GRANT SELECT ON TABLE public.competitions TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.competitions TO authenticated;

-- groups: lectura pública; sin DML directo para authenticated
REVOKE ALL ON TABLE public.groups FROM anon;
GRANT SELECT ON TABLE public.groups TO anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM authenticated;
GRANT SELECT ON TABLE public.groups TO authenticated;

-- score_movements: lectura pública; sin DML directo para authenticated
REVOKE ALL ON TABLE public.score_movements FROM anon;
GRANT SELECT ON TABLE public.score_movements TO anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM authenticated;
GRANT SELECT ON TABLE public.score_movements TO authenticated;

-- competition_result_publications: metadatos de versiones de lectura pública; sin DML directo
REVOKE ALL ON TABLE public.competition_result_publications FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_result_publications TO anon, authenticated;

-- competition_results: lectura pública inmutable; sin DML directo
REVOKE ALL ON TABLE public.competition_results FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_results TO anon, authenticated;
```

`public.profiles` **no** tiene `GRANT` para `anon`. Las políticas RLS de las tablas restantes siguen filtrando cada operación por rol (`Superadmin`, `Admin`, `Helper`, `Observer`).

Las funciones helper de RLS (`get_current_user_role`, `is_superadmin`, `is_admin_or_superadmin`, `can_record_scores`) solo son ejecutables por `authenticated`. Las funciones de trigger (`handle_new_user`, `enforce_profile_role_protection`, `sync_group_score_from_movement`, `prevent_published_results_mutation`) tienen `EXECUTE` revocado para `PUBLIC`, `anon` y `authenticated`, ya que solo las invoca PostgreSQL al disparar los triggers.

### 8.1.1. RPC transaccionales de administración (Etapa 5)

La migración `20261218000005_admin_scoring_rpc.sql` y la sección 8.1 de `supabase/schema.sql` definen funciones `SECURITY DEFINER` con `search_path = public, pg_temp`. La función interna `require_active_operator` exige sesión, perfil activo y rol autorizado; no es ejecutable por la API. Las RPC expuestas solo tienen `GRANT EXECUTE` para `authenticated`:

| RPC | Roles permitidos | Comportamiento |
|---|---|---|
| `admin_record_score(p_group_id, p_points, p_operation_type, p_reason)` | Superadmin, Admin, Helper | Valida entero distinto de cero, operación `quick`/`custom`, grupo activo y competencia activa; inserta el movimiento con `created_by = auth.uid()`. El trigger actualiza el score atómicamente. |
| `admin_record_bulk_score(p_competition_id, p_points, p_reason)` | Superadmin, Admin, Helper | Valida competencia activa y grupos activos; inserta un movimiento `bulk` por grupo dentro de una sola transacción y devuelve las filas creadas. |
| `admin_undo_score_movement(p_movement_id)` | Superadmin, Admin | Bloquea el movimiento con `FOR UPDATE`, rechaza movimientos ya revertidos y actualiza `undone`, `undone_at` y `undone_by` con `WHERE id = p_movement_id AND undone = false`. El trigger descuenta los puntos una sola vez. |
| `admin_create_group(p_competition_id, p_name, p_color)` | Superadmin, Admin | Bloquea la competencia, valida nombre/color, máximo de grupos, escritura única y asignación de orden; inserta el grupo. |
| `admin_update_group(p_group_id, p_name, p_color, p_is_active)` | Superadmin, Admin | Valida nombre/color/estado, bloquea la competencia y el grupo, comprueba duplicados y actualiza. |
| `admin_delete_group(p_group_id)` | Superadmin, Admin | Bloquea competencia y grupo, exige respetar `min_groups`, rechaza grupos con movimientos o resultados y elimina solo si no hay restricciones. |

Las operaciones de escritura directa (`INSERT`, `UPDATE`, `DELETE`) de `authenticated` sobre `groups` y `score_movements` quedan revocadas; cualquier mutación debe pasar por estas RPC. `SELECT` sigue disponible públicamente para las pantallas de proyección.

### 8.1.2. RPC transaccional de publicación de resultados (Etapa 7)

La migración `20261219000006_competition_results_publication.sql` y la sección 8.2 de `supabase/schema.sql` añaden:

| RPC | Roles permitidos | Comportamiento |
|---|---|---|
| `admin_publish_competition_results(p_competition_id, p_expected_publications)` | Superadmin, Admin | Valida `p_expected_publications >= 0`, bloquea la fila de la competencia con `FOR UPDATE` y verifica que el número de publicaciones existentes coincida con el esperado (control optimista contra doble publicación accidental). Bloquea los grupos activos para una instantánea consistente, crea la nueva fila en `competition_result_publications` y copia todos los grupos activos en `competition_results` con `RANK() OVER (ORDER BY score DESC)` (ranking de competencia `1-2-2-4`), `is_tied`, `tied_with_group_ids`, `group_name` y `group_color` congelados. No modifica `competitions` ni `groups`, por lo que la competencia sigue activa y admite puntuaciones posteriores; devuelve la publicación creada. |

Los permisos directos de escritura sobre `competition_result_publications` y `competition_results` están revocados para `anon` y `authenticated`; la única vía de publicación es esta RPC. Las funciones de inmutabilidad tienen `EXECUTE` revocado para roles de API.

### 8.1.3. Reinicio por rondas, orden de grupos, escena, contador y borrado (Etapa 7.5)

La migración `20261219000007_display_control_timer_reset.sql` añade:
- Columnas `score_epoch INT NOT NULL DEFAULT 0` en `competitions` y `score_movements` (check ≥ 0).
- Tabla `competition_score_resets` (auditoría de cada reinicio: `epoch_number`, `reset_by`, `reset_at`, `previous_score_sum`, única por competencia/época).
- Tabla `competition_display_state` (una fila por competencia): `scene` (`scoreboard`/`ceremony`), `ceremony_publication_id`, estado del contador (`timer_status`, `timer_duration_seconds`, `timer_remaining_seconds`, `timer_ends_at`, `timer_show_minutes`, `timer_sequence`, `timer_last_action`), `updated_by` y `updated_at`.
- Triggers `enforce_profile_role_protection` (solo Superadmin o `service_role` cambia roles; nunca se queda el sistema sin Superadmin activo) y `enforce_profile_delete_protection`.
- Trigger de sincronización de puntaje actualizado para aplicar solo movimientos de la `score_epoch` vigente.

| RPC | Roles permitidos | Comportamiento |
|---|---|---|
| `admin_reset_scores(p_competition_id)` | Superadmin, Admin | Bloquea competencia y grupos, incrementa `score_epoch`, guarda la suma previa en `competition_score_resets`, deja todos los grupos en `score = 0` y conserva todos los movimientos (los de épocas anteriores dejan de contar y no pueden deshacerse). |
| `admin_reorder_groups(p_competition_id, p_group_ids)` | Superadmin, Admin | Valida que el arreglo contenga exactamente todos los grupos de la competencia sin duplicados ni nulos y actualiza `display_order` según la posición; el orden de `/display` es siempre por `display_order`. |
| `admin_set_display_scene(p_competition_id, p_scene, p_publication_id)` | Superadmin, Admin | Cambia la escena compartida a `scoreboard` o `ceremony`; para `ceremony` exige una publicación oficial existente de la competencia y la guarda como `ceremony_publication_id`. |
| `admin_timer_action(p_competition_id, p_action, p_minutes, p_seconds)` | Superadmin, Admin | Acciones `start`, `pause`, `resume`, `stop` y `add_30`. Valida minutos/segundos, usa hora del servidor (`timer_ends_at = now() + duración`), guarda `timer_show_minutes = (minutos > 0)` y aumenta `timer_sequence` en cada acción para animar cambios. `add_30` solo aplica con contador en marcha o pausa activos y tiempo restante. |
| `admin_delete_competition_result_publication(p_publication_id)` | Superadmin | Borra resultados y publicación en una transacción con bypass acotado del trigger de inmutabilidad (`app.allow_publication_delete`); si la publicación estaba proyectada, devuelve `scene` a `scoreboard` y limpia `ceremony_publication_id`. La numeración de publicaciones usa `MAX + 1`, por lo que se permiten huecos sin colisiones. |
| `get_display_control_state(p_competition_id)` | anon, authenticated | Devuelve el estado de escena y contador con `server_now` y segundos restantes calculados en servidor; `STABLE` y de solo lectura. |

Permisos: `anon` y `authenticated` solo tienen `SELECT` sobre `competition_display_state` (y Realtime); `competition_score_resets` solo `SELECT` para `authenticated`. Las escrituras se hacen exclusivamente mediante las RPC anteriores, con `EXECUTE` revocado para `PUBLIC`/`anon` (salvo `get_display_control_state`).

### 8.2. Seed idempotente (`supabase/seed.sql`)
- Inserta (si no existe, según UUID fijo) la competencia activa:
  - `id`: `11111111-1111-4111-8111-111111111111`
  - Nombre: **Cena de Gala Juvenil**
  - `status`: `active`, `min_groups`: 6, `max_groups`: 10
- Inserta 6 grupos con UUID fijos (`22222222-2222-4222-8222-2222222222xx`, del `01` al `06`), colores hexadecimales válidos, `score = 0`, `is_active = true` y `display_order` 1–6.
- Puede ejecutarse varias veces sin duplicar filas (`ON CONFLICT DO NOTHING`); no sobrescribe cambios existentes en los grupos.

### 8.3. Verificación
- `npm run verify:supabase` usa solo la clave pública (`--env-file=.env.local`) y comprueba:
  - Variables de entorno presentes y Data API operativa.
  - Lectura anónima de competencia activa y al menos 6 grupos.
  - RLS/GRANT bloquea `INSERT` anónimo en `groups`.
  - `profiles` no es accesible para `anon`.
  - Suscripción Realtime al canal de `groups` de la competencia.
  - Endpoint de Auth operativo.
  - Etapa 7.5: columnas `score_epoch`, lectura pública de `competition_display_state`, bloqueo de escritura anónima en ella, RPC pública `get_display_control_state`, bloqueo anónimo de `competition_score_resets` y de `admin_timer_action`; los faltantes se reportan como `[WARN]` con la migración 007 pendiente. El despliegue de la Edge Function `admin-manage-users` se recuerda como `[WARN]` porque no se verifica con clave anónima.
- `http://localhost:3000/admin/status` muestra el mismo diagnóstico dentro de la app una vez autenticado.
