# Guía de Operaciones - Scoreboard Juvenil

Este documento describe los procedimientos operativos para administrar y mantener la aplicación Scoreboard Juvenil en producción.

---

## 1. Operaciones Diarias

### 1.1. Inicio del Evento

1. **Verificar conexión**: Acceder a `/admin/status` y confirmar que Supabase está conectado
2. **Activar competencia**: Desde `/admin`, configurar la competencia como "activa"
3. **Crear grupos**: Desde `/admin/settings`, crear los grupos participantes con nombre y color
4. **Compartir enlace público**: Generar QR en `/admin/access` y compartir con asistentes
5. **Probar pantalla**: Abrir `/display` en un proyector o pantalla y verificar que se ven los grupos

### 1.2. Durante el Evento

| Tarea | Ruta | Rol requerido |
|-------|------|--------------|
| Registrar puntos | `/admin` | Superadmin, Admin, Helper |
| Ver historial | `/admin/history` | Superadmin, Admin, Helper |
| Controlar escena/contador | `/admin/control` | Superadmin, Admin |
| Publicar resultados | `/admin/ceremony` | Superadmin, Admin |
| Gestionar usuarios | `/admin/users` | Superadmin |
| Ver diagnóstico | `/admin/status` | Superadmin, Admin |

### 1.3. Cierre del Evento

1. Publicar resultados finales desde `/admin/ceremony`
2. Exportar historial desde `/admin/history` (si aplica)
3. Desactivar competencia desde `/admin`
4. Respaldo de base de datos en Supabase

---

## 2. Gestión de Usuarios

### 2.1. Crear un operador nuevo

```
Ruta: /admin/users
Rol requerido: Superadmin
```

Pasos:
1. Ir a `/admin/users`
2. Hacer clic en "Crear usuario"
3. Ingresar: correo, contraseña (≥8 caracteres), nombre completo, rol
4. Seleccionar rol: Helper, Admin o Superadmin
5. Guardar

El usuario recibe acceso inmediato. No se envía correo de verificación automático (configurable en Supabase Auth).

### 2.2. Cambiar rol de un usuario

```
Ruta: /admin/users
Rol requerido: Superadmin
```

> **Restricción de seguridad:** Ningún usuario puede modificar su propio rol. Solo Superadmin puede cambiar roles de otros usuarios. Este requisito se aplica tanto en el frontend como en la base de datos (trigger `enforce_profile_role_protection`).

### 2.3. Activar/Desactivar usuario

```
Ruta: /admin/users
Rol requerido: Superadmin
```

Un usuario desactivado no puede iniciar sesión. Sus datos se conservan para auditoría.

### 2.4. Recuperación de acceso administrativo

Si se pierde el acceso de todos los administradores:

1. Acceder a Supabase Dashboard → SQL Editor
2. Ejecutar:
   ```sql
   UPDATE public.profiles SET is_active = true WHERE id = '<user-id>';
   UPDATE public.profiles SET role = 'Superadmin' WHERE id = '<user-id>';
   ```
3. El usuario puede iniciar sesión en `/admin`

> **Nota:** Esta operación requiere acceso directo a la base de datos de Supabase.

---

## 3. Gestión de la Competencia

### 3.1. Crear grupos

```
Ruta: /admin/settings
Rol requerido: Superadmin, Admin
```

- Nombre del grupo (máx. 80 caracteres)
- Color en formato hexadecimal (#RRGGBB)
- Orden de visualización
- Estado activo/inactivo

### 3.2. Registrar puntuaciones

```
Ruta: /admin
Rol requerido: Superadmin, Admin, Helper
```

- Selección de grupo activo
- Valor de puntos (positivo, cero o negativo)
- Tipo de operación: rápido, personalizado o global
- Motivo opcional

### 3.3. Deshacer movimientos

```
Ruta: /admin/history
Rol requerido: Superadmin, Admin
```

- Solo se puede deshacer el último movimiento de un grupo
- No se puede deshacer un movimiento ya deshecho
- No se puede deshacer si la ronda cambió (score_epoch diferente)

### 3.4. Reiniciar puntuaciones

```
Ruta: /admin/settings
Rol requerido: Superadmin, Admin
```

- Reinicia todos los grupos a 0 puntos
- Incrementa el score_epoch (invalida movimientos anteriores para deshacer)
- Genera entrada de auditoría

---

## 4. Publicación de Resultados

### 4.1. Publicar resultados

```
Ruta: /admin/ceremony
Rol requerido: Superadmin, Admin
```

1. Revisar clasificación actual de grupos
2. Hacer clic en "Publicar resultados"
3. Se crea una instantánea inmutable con nombres y colores del momento
4. Los resultados aparecen en `/display` y en la ceremonia

### 4.2. Ceremonia de premiación

- Se muestra en `/display` cuando se activa la escena "ceremonia"
- Muestra resultados publicados con nombres y colores originales
- No se modifica si cambian los grupos después de la publicación

---

## 5. Control de Escena y Contador

```
Ruta: /admin/control
Rol requerido: Superadmin, Admin
```

### 5.1. Escenas disponibles

- **scoreboard**: Vista de puntuación en vivo (predeterminada)
- **ceremony**: Vista de ceremonia de premiación
- **tutti_frutti**: Vista del juego Tutti Frutti

### 5.2. Contador

- Iniciar, pausar, reanudar o detener temporizador
- Agregar 30 segundos
- Configurar duración inicial
- Se refleja en tiempo real en `/display`

---

## 6. Monitoreo y Diagnóstico

```
Ruta: /admin/status
Rol requerido: Superadmin, Admin
```

### 6.1. Estado de conexión

- Supabase: conectado/desconectado
- Realtime: suscrito/desconectado
- Modo offline: activo/inactivo
- Última sincronización: timestamp

### 6.2. Verificaciones recomendadas

| Momento | Verificación | Acción si falla |
|---------|-------------|-----------------|
| Antes del evento | `/admin/status` conectado | Revisar variables de entorno y Supabase |
| Durante el evento | `/display` muestra datos | Verificar conexión a internet |
| Después del evento | Historial completo | Exportar y respaldar |

---

## 7. Operaciones de Seguridad

### 7.1. Verificar políticas RLS

En Supabase Dashboard → SQL Editor:

```sql
-- Verificar que RLS está habilitado
SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';

-- Verificar políticas activas
SELECT * FROM pg_policies WHERE schemaname = 'public';
```

### 7.2. Verificar acceso público (solo lectura)

```sql
-- Probar lectura como anon (simulado)
-- Debe permitir SELECT en tablas públicas
-- Debe rechazar INSERT/UPDATE/DELETE en todas las tablas
```

### 7.3. Verificar que no se puede modificar rol propio

```sql
-- Como usuario no-Superadmin, intentar UPDATE profiles SET role = 'Superadmin'
-- Debe fallar con excepción del trigger
```

### 7.4. Nunca exponer service_role

```
❌ NO configurar VITE_SUPABASE_SERVICE_ROLE_KEY en el frontend
✅ ÚNICAMENTE VITE_SUPABASE_ANON_KEY en variables VITE_*
✅ service_role solo en Supabase Edge Functions
```

---

## 8. Respaldos y Mantenimiento

### 8.1. Respaldos de Supabase

Supabase realiza respaldos automáticos diarios. Para respaldos manuales:

1. Supabase Dashboard → Project Settings → Backups
2. Descargar respaldo disponible
3. Almacenar en ubicación segura

### 8.2. Logs y Auditoría

- Historial de movimientos: `/admin/history` (interfaz)
- Logs de Supabase: Dashboard → Logs
- Cambios de perfil: tabla `profiles` con `updated_at`

### 8.3. Actualizaciones

1. Probar cambios en rama de staging
2. Ejecutar `npm run test` y `npm run build`
3. Hacer push a `main` (despliegue automático en Cloudflare Pages)
4. Verificar en producción

---

## 9. Contactos y Escalamiento

| Nivel | Quién | Cuándo contactar |
|-------|-------|------------------|
| Nivel 1 | Operador del evento | Problemas de uso diario |
| Nivel 2 | Superadmin | Gestión de usuarios, roles, configuración |
| Nivel 3 | Soporte técnico | Problemas de Supabase, Cloudflare, base de datos |

---

## 10. Lista de Verificación Operativa

```
□ Competencia activada
□ Grupos creados y configurados
□ Operadores autenticados con roles correctos
□ Enlace público compartido (/display)
□ Código QR generado y probado
□ Pantalla de proyección funcionando
□ Historial de movimientos accesible
□ Resultados publicados (al finalizar)
□ Respaldo de base de datos realizado