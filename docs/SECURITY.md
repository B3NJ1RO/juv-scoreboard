# Modelo de Seguridad y Control de Acceso - Scoreboard Juvenil

Este documento establece las directivas de seguridad, el modelo de control de acceso basado en roles (RBAC), la implementación de Row Level Security (RLS) y los mecanismos de prevención contra escalación de privilegios implementados en las **Etapas 4 a 7**.

---

## 1. Principios Fundamentales de Seguridad

1. **Defensa en Profundidad**: La seguridad no depende exclusivamente del frontend. Cada regla de autorización está forzada a nivel de base de datos en PostgreSQL mediante **Row Level Security (RLS)** y **Triggers**.
2. **Principio de Menor Privilegio**: Cada rol cuenta únicamente con las capacidades estrictamente necesarias para cumplir su función operativa.
3. **Imposibilidad de Escalación de Privilegios**: Ningún usuario ordinario puede modificar, elevar o reasignar sus propios roles o permisos.
4. **Cero Exposición de Secretos**:
   - La clave `service_role` **NUNCA** se almacena, importa ni utiliza en el frontend.
   - Únicamente se expone la clave pública `anon` de Supabase.
   - Las variables con credenciales locales se ignoran mediante `.gitignore`.
5. **No Almacenamiento Manual de Contraseñas**: Las contraseñas nunca pasan por tablas públicas ni se almacenan en texto claro. La autenticación es delegada a **Supabase Auth** utilizando cifrado HTTPS y hashing en el servidor.

---

## 2. Los Cuatro Roles Fijos del Sistema

El sistema implementa de forma inmutable cuatro niveles de acceso:

| Rol | Descripción Funcional | Nivel de Confianza |
|---|---|---|
| **Superadmin** | Administrador general de la plataforma con control total sobre usuarios, roles, auditoría y mantenimiento del sistema. | Máximo |
| **Admin** | Operador principal del evento: puede configurar competencias, crear/editar grupos, aplicar y anular puntos. No puede alterar usuarios ni roles. | Alto |
| **Helper** | Colaborador en estaciones de juego: solo puede ingresar puntos rápidos (+/- 10, 50, 100) y personalizados a los grupos activos. No puede revertir ni reconfigurar. | Operativo |
| **Observer** | Modo solo lectura: acceso a auditoría y visualización de marcadores en vivo sin privilegios de edición. | Lectura |

---

## 3. Matriz de Permisos Operativos

| Operación / Recurso | Superadmin | Admin | Helper | Observer |
|---|:---:|:---:|:---:|:---:|
| Crear / Configurar Competencias | ✅ | ✅ | ❌ | ❌ |
| Publicar Resultados Oficiales / Ceremonia | ✅ | ✅ | ❌ | ❌ |
| Crear / Editar / Eliminar Grupos | ✅ | ✅ | ❌ | ❌ |
| Registrar Movimientos de Puntos | ✅ | ✅ | ✅ | ❌ |
| Anular Puntos (Deshacer / Reversión) | ✅ | ✅ | ❌ | ❌ |
| Ver Auditoría e Historial Completo | ✅ | ✅ | ✅ | ✅ |
| Modificar Ajustes Visuales / OBS | ✅ | ✅ | ❌ | ❌ |
| Asignar o Modificar Roles de Usuario | ✅ | ❌ | ❌ | ❌ |
| Eliminar Registros Históricos | ✅ (Mantenimiento) | ❌ | ❌ | ❌ |

---

## 4. Prevención de Escalación de Privilegios

### 4.1. Regla en PostgreSQL (Trigger Inquebrantable)
En la tabla `public.profiles`, un trigger `BEFORE UPDATE` intercepta cualquier intento de modificación de la columna `role`:

```sql
CREATE OR REPLACE FUNCTION public.enforce_profile_role_protection()
RETURNS TRIGGER AS $$
DECLARE
  v_caller_role public.user_role;
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS NULL OR v_caller_role != 'Superadmin'::public.user_role THEN
      RAISE EXCEPTION 'Acceso denegado: Solo los usuarios con rol Superadmin pueden modificar privilegios o roles de usuario.';
    END IF;
  END IF;

  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
```

**Efecto:**
- Si un usuario con rol `Admin`, `Helper` u `Observer` intenta enviar un `UPDATE` a `profiles` modificando su propio rol o el de otro usuario, la base de datos aborta la transacción con una excepción formal.
- Incluso si se burlaran las validaciones de la interfaz web, el motor de base de datos impide el cambio.

### 4.2. Protección en Capa de Aplicación
En TypeScript (`src/services/supabase/permissions.ts` y `src/services/supabase/auth.ts`):
- Se comprueba mediante `canAssignRole` que el actor sea `Superadmin`.
- Se prohíbe que un Superadmin se auto-degrade desde su propia sesión activa.

---

## 5. Políticas de Row Level Security (RLS)

RLS está activado en las 6 tablas de la aplicación:

### 5.1. `public.profiles`
- **SELECT**: Permitido a usuarios autenticados (`TO authenticated USING (true)`). Oculto para `anon`.
- **INSERT**: Exclusivo para el trigger del sistema `on_auth_user_created` o usuarios con rol `Superadmin`.
- **UPDATE**: Cada usuario puede editar sus propios datos de perfil no privilegiados (p. ej. `full_name`). Superadmin puede editar cualquier perfil. El trigger bloquea cambios al campo `role`.
- **DELETE**: Exclusivo para `Superadmin`.

### 5.2. `public.competitions`
- **SELECT**: Público (`TO anon, authenticated USING (true)`), permitiendo la proyección en vivo en pantallas gigantes sin requerir inicio de sesión del proyector.
- **INSERT / UPDATE**: Permitido únicamente para `Superadmin` y `Admin`.
- **DELETE**: Exclusivo para `Superadmin`.

### 5.3. `public.groups`
- **SELECT**: Público (`TO anon, authenticated USING (true)`).
- **DML directo**: `INSERT`, `UPDATE` y `DELETE` están revocados para `authenticated`. Las mutaciones solo se realizan mediante las RPC `admin_create_group`, `admin_update_group` y `admin_delete_group`, que exigen rol `Superadmin` o `Admin`, perfil activo, bloqueo de competencia/grupo y validación de límites e integridad.
- Los Helpers no pueden mutar grupos; los cambios de puntaje se realizan exclusivamente a través de `score_movements`.

### 5.4. `public.score_movements`
- **SELECT**: Público (`TO anon, authenticated USING (true)`).
- **DML directo**: `INSERT`, `UPDATE` y `DELETE` están revocados para `authenticated`; las políticas RLS históricas se conservan como defensa adicional.
- **Registro**: `admin_record_score` (Superadmin, Admin, Helper) y `admin_record_bulk_score` (Superadmin, Admin, Helper) validan perfil activo, rol, grupo/competencia activa y cantidad entera distinta de cero; asignan `created_by = auth.uid()` del lado servidor.
- **Reversión**: `admin_undo_score_movement` (Superadmin, Admin) bloquea la fila con `FOR UPDATE`, rechaza movimientos ya revertidos y ejecuta una transición condicional `undone = false` para impedir dobles reversiones concurrentes. El trigger descuenta los puntos una sola vez.

### 5.5. `public.competition_result_publications`
- **SELECT**: Público de solo lectura (`TO anon, authenticated USING (true)`), necesario para que `/display/ceremony` descubra la publicación vigente y para que el panel administrativo muestre el historial.
- **DML directo**: `INSERT`, `UPDATE` y `DELETE` revocados para `anon` y `authenticated`. Las filas solo se crean mediante la RPC `admin_publish_competition_results`; los triggers de inmutabilidad bloquean cualquier `UPDATE`/`DELETE`.

### 5.6. `public.competition_results`
- **SELECT**: Público de solo lectura (`TO anon, authenticated USING (true)`).
- **DML directo**: `INSERT`, `UPDATE` y `DELETE` revocados para `anon` y `authenticated`. Solo la RPC `admin_publish_competition_results` inserta instantáneas nuevas; los triggers de inmutabilidad impiden modificar o borrar resultados ya publicados. Cada fila conserva `group_name` y `group_color` del momento de publicación, por lo que cambios posteriores en `groups` no alteran la ceremonia.

### 5.7. RPC `SECURITY DEFINER`
- Todas las funciones administrativas usan `SET search_path = public, pg_temp`.
- La función interna `require_active_operator` valida sesión (`auth.uid()`), existencia/actividad del perfil y rol permitido; su `EXECUTE` está revocado para `PUBLIC`, `anon` y `authenticated`.
- Las RPC públicas solo tienen `GRANT EXECUTE` para `authenticated` y revocan `PUBLIC`/`anon`; no son invocables sin sesión.
- La gestión de grupos bloquea la fila de competencia (`FOR UPDATE`) para serializar creación/edición/eliminación y evitar carreras de límites o nombres duplicados.
- La puntuación usa bloqueo `FOR KEY SHARE` sobre grupos para impedir borrados concurrentes sin serializar los incrementos atómicos del trigger de score.
- La publicación de resultados (`admin_publish_competition_results`) exige rol `Superadmin` o `Admin`, bloquea la competencia con `FOR UPDATE`, valida el número esperado de publicaciones para evitar dobles envíos accidentales y bloquea los grupos activos para tomar una instantánea consistente sin detener la competencia ni modificar `groups`/`competitions`.

---

## 6. Manejo Seguro de Variables y Secretos

1. **Variables de Entorno**:
   - `VITE_SUPABASE_URL`: URL pública del proyecto.
   - `VITE_SUPABASE_ANON_KEY`: Token JWT público de lectura/escritura gobernado por RLS.
2. **Plantilla Segura (`.env.example`)**:
   - Disponible en la raíz del repositorio sin valores reales ni secretos.
3. **Exclusiones de Git (`.gitignore`)**:
   - Bloquea `.env`, `.env.local`, `.env.*.local`.
4. **Verificación en Ejecución (`src/services/supabase/client.ts`)**:
   - Contiene un detector en tiempo de arranque que analiza la clave configurada: rechaza claves nuevas `sb_secret_...` y también payloads JWT con `"role": "service_role"`, interrumpiendo la ejecución con una excepción crítica. Solo se acepta la clave pública `anon` o `publishable`.

---

## 7. Privilegios Explícitos de API y Verificación

- **Defensa en profundidad**: además de RLS, `supabase/schema.sql` (sección 11) y la migración `20261218000004_api_grants.sql` revocan privilegios por defecto y otorgan permisos explícitos.
- **`anon`**: solo `GRANT SELECT` sobre `competitions`, `groups`, `score_movements`, `competition_result_publications` y `competition_results` para permitir la proyección pública `/display` y la ceremonia `/display/ceremony` sin login. Sin acceso a `profiles` ni escritura en ninguna tabla.
- **`authenticated`**: puede leer las tablas de evento, `profiles` y el historial de publicaciones; `groups`, `score_movements`, `competition_result_publications` y `competition_results` solo permiten `SELECT` directo. Las escrituras de puntuación, grupos y publicación de resultados pasan por las RPC de las migraciones `20261218000005_admin_scoring_rpc.sql` y `20261219000006_competition_results_publication.sql`, que revalidan rol, estado del perfil, concurrencia y reglas de dominio en PostgreSQL. `competitions` mantiene sus políticas RLS actuales.
- **Funciones helper de RLS**: `EXECUTE` revocado para `PUBLIC` y `anon`, concedido solo a `authenticated`.
- **Funciones de trigger**: `EXECUTE` revocado para `PUBLIC`, `anon` y `authenticated`; solo PostgreSQL las ejecuta al disparar los triggers, por lo que no son invocables vía API/RPC.
- **Detección de escalación**: aunque un usuario `authenticated` reciba permisos de escritura, no puede modificar `role` en `profiles` salvo que sea `Superadmin` (trigger `enforce_profile_role_protection` + política RLS).
- **Verificación automática**: `npm run verify:supabase` usa solo `VITE_SUPABASE_ANON_KEY` y comprueba lectura pública, bloqueo de escritura anónima, bloqueo de `profiles` para `anon`, Realtime y Auth. El panel `/admin/status` muestra el diagnóstico equivalente tras iniciar sesión.
