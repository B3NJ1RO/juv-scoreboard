# Guía de Usuario - Scoreboard Juvenil

Este documento explica cómo utilizar la aplicación Scoreboard Juvenil, diferenciando entre el acceso público (visualización) y el acceso privado (administración).

---

## 1. Resumen de Enlaces

| Enlace | URL | Propósito | Acceso |
|--------|-----|-----------|--------|
| **Público** | `https://scoreboard.tudominio.com/display` | Visualización de la puntuación en vivo | Sin login, solo lectura |
| **Privado** | `https://scoreboard.tudominio.com/admin` | Gestión de la competencia | Requiere autenticación |

---

## 2. Panel Público de Visualización (`/display`)

### 2.1. ¿Quién puede acceder?

Cualquier persona con el enlace puede acceder, sin necesidad de cuenta ni contraseña. Ideal para:
- Asistentes del evento con celulares
- Proyectores y pantallas gigantes (OBS)
- Tablets en mesas de jueces

### 2.2. Qué se puede ver

- Lista de grupos participantes con sus colores
- Puntuación en tiempo real de cada grupo
- Movimientos recientes (últimos puntajes aplicados)
- Resultados oficiales cuando son publicados
- Ceremonia de premiación (cuando se activa)
- Temporizador del evento

### 2.3. Qué NO se puede hacer (solo lectura)

Un visitante público NO puede:
- ❌ Modificar puntuaciones
- ❌ Crear o eliminar grupos
- ❌ Deshacer movimientos
- ❌ Modificar configuraciones
- ❌ Gestionar usuarios
- ❌ Acceder a funciones administrativas

Todas estas restricciones se aplican tanto en el frontend como en la base de datos (RLS).

### 2.4. Cómo compartir el enlace público

1. Copiar la URL: `https://scoreboard.tudominio.com/display`
2. Compartir por WhatsApp, redes sociales o email
3. O imprimir el código QR generado en `/admin/access`

---

## 3. Panel Administrativo (`/admin`)

### 3.1. ¿Quién puede acceder?

Solo usuarios con roles autorizados:
- ✅ **Superadmin**: Acceso completo
- ✅ **Admin**: Gestión de competencia, grupos, puntuaciones
- ✅ **Helper**: Registro de puntos en estaciones de juego
- ❌ **Observer**: Sin acceso al panel administrativo

### 3.2. Cómo iniciar sesión

1. Ir a `https://scoreboard.tudominio.com/admin`
2. Si no hay sesión activa, se redirige automáticamente a `/login`
3. Ingresar correo electrónico y contraseña
4. Al autenticar, se accede al panel administrativo

### 3.3. Funcionalidades disponibles

| Funcionalidad | Superadmin | Admin | Helper |
|--------------|-----------|-------|--------|
| Gestionar grupos | ✅ | ✅ | ❌ |
| Registrar puntuaciones | ✅ | ✅ | ✅ |
| Consultar historial | ✅ | ✅ | ✅ |
| Deshacer movimientos | ✅ | ✅ | ❌ |
| Administrar competencia | ✅ | ✅ | ❌ |
| Gestionar configuraciones | ✅ | ✅ | ❌ |
| Publicar resultados | ✅ | ✅ | ❌ |
| Gestionar usuarios y roles | ✅ | ❌ | ❌ |

---

## 4. Código QR para Observadores

### 4.1. Qué es

Un código QR que contiene exclusivamente el enlace público de visualización (`/display`). Permite que los asistentes accedan rápidamente escaneando con su celular.

### 4.2. Cómo generar y descargar el QR

1. Iniciar sesión en `/admin` como Superadmin o Admin
2. Ir a la sección **Acceso** (`/admin/access`)
3. Verificar que el enlace mostrado sea el de producción (no localhost)
4. El QR se genera automáticamente
5. Hacer clic en la imagen o usar "Descargar" para guardar
6. Imprimir en carteles, pantallas de bienvenida o materiales del evento

### 4.3. Requisitos para el QR

- `VITE_PUBLIC_APP_URL` debe estar configurado con el dominio de producción (HTTPS)
- Si apunta a localhost, se mostrará una advertencia y el QR no funcionará desde celulares externos

---

## 5. Gestión de Usuarios y Roles

### 5.1. Roles disponibles

| Rol | Descripción | Puede acceder a /admin |
|-----|-------------|----------------------|
| Superadmin | Control total del sistema | ✅ |
| Admin | Operador principal del evento | ✅ |
| Helper | Registro de puntos en estaciones | ✅ |
| Observer | Solo lectura (sin panel admin) | ❌ |

### 5.2. Cómo crear un operador

1. Iniciar sesión como Superadmin
2. Ir a `/admin/users` (Gestión de Usuarios)
3. Completar formulario: correo, contraseña, nombre, rol
4. Seleccionar rol: Helper, Admin o Superadmin
5. Guardar

El usuario recibe un correo de bienvenida y puede iniciar sesión inmediatamente.

### 5.3. Cómo cambiar el rol de un usuario

1. Ir a `/admin/users`
2. Seleccionar el usuario en la lista
3. Elegir el nuevo rol
4. Guardar cambios

> **Importante:** Solo Superadmin puede asignar o modificar roles. Ningún usuario puede modificar su propio rol.

### 5.4. Cómo activar/desactivar un usuario

1. Ir a `/admin/users`
2. Alternar el estado "Activo/Inactivo" del usuario
3. Los usuarios inactivos no pueden iniciar sesión

---

## 6. Gestión de la Competencia

### 6.1. Crear y configurar grupos

1. Ir a `/admin/settings` (Configuración de Grupos)
2. Agregar grupo: nombre y color hexadecimal
3. Configurar orden de visualización
4. Activar/desactivar grupos según sea necesario

### 6.2. Registrar puntuaciones

1. Ir a `/admin` (Panel Principal)
2. Seleccionar grupo y puntos (rápido: +10, +50, +100 o personalizado)
3. Agregar motivo opcional
4. Confirmar registro

### 6.3. Deshacer movimientos

1. Ir a `/admin/history` (Historial de Movimientos)
2. Seleccionar el movimiento a revertir
3. Confirmar deshacer (solo Superadmin y Admin)

### 6.4. Publicar resultados

1. Ir a `/admin/ceremony` (Ceremonia)
2. Revisar clasificación actual
3. Publicar resultados (instantánea inmutable)
4. Los resultados aparecen en `/display` y en la ceremonia

---

## 7. Solución de Problemas Comunes

| Problema | Posible causa | Solución |
|----------|--------------|----------|
| No puedo acceder a `/admin` | No autenticado o rol Observer | Iniciar sesión con rol autorizado |
| `/display` no muestra datos | Sin competencia activa | Activar competencia desde `/admin` |
| QR apunta a localhost | `VITE_PUBLIC_APP_URL` no configurado | Configurar dominio de producción |
| No puedo registrar puntos | Rol sin permiso o grupo inactivo | Verificar rol y estado del grupo |
| Error de conexión | Supabase no configurado | Verificar variables de entorno |

---

## 8. Seguridad

- Todas las contraseñas se gestionan mediante Supabase Auth (nunca en texto claro)
- Las operaciones de escritura están protegidas por RLS en la base de datos
- El acceso público es exclusivamente de lectura
- No se exponen claves privadas ni credenciales en el frontend
