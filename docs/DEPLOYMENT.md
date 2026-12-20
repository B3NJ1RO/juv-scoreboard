# Despliegue en Producción - Scoreboard Juvenil

Este documento describe el proceso completo de despliegue de la aplicación Scoreboard Juvenil en producción, incluyendo Cloudflare Pages, Supabase, variables de entorno y configuración de seguridad.

---

## 1. Arquitectura de Despliegue

```
┌─────────────────────────────────────────────────────────────────┐
│                    USUARIOS / ASISTENTES                        │
└──────────────────────────┬──────────────────────────────────────┘
                           │
        ┌──────────────────┴──────────────────┐
        │                                     │
        ▼                                     ▼
┌───────────────┐                   ┌───────────────┐
│ ENLACE PÚBLICO│                   │ ENLACE PRIVADO│
│   /display    │                   │   /admin      │
│  (lectura)    │                   │ (autenticado) │
└───────┬───────┘                   └───────┬───────┘
        │                                   │
        ▼                                   ▼
┌───────────────┐                   ┌───────────────┐
│ Cloudflare    │                   │ Cloudflare    │
│ Pages         │                   │ Pages         │
│ (SPA estático)│                   │ (SPA estático)│
└───────┬───────┘                   └───────┬───────┘
        │                                   │
        └──────────────┬────────────────────┘
                       │
                       ▼
          ┌───────────────────────┐
          │     Supabase          │
          │   (Backend as Service)│
          │  - Auth (Auth)        │
          │  - Base de Datos      │
          │  - Realtime           │
          │  - Edge Functions     │
          └───────────────────────┘
```

---

## 2. Enlaces del Sistema

### 2.1. Enlace Público - Panel de Visualización

| Propiedad | Valor |
|-----------|-------|
| URL | `https://scoreboard.tudominio.com/display` |
| Acceso | Público, sin autenticación |
| Método | Solo lectura |
| Requerimientos | Ninguno (cualquier asistente) |
| Contenido | Grupos, colores, movimientos, resultados, ceremonia |

### 2.2. Enlace Privado - Panel Administrativo

| Propiedad | Valor |
|-----------|-------|
| URL | `https://scoreboard.tudominio.com/admin` |
| Acceso | Autenticado (requiere login) |
| Roles permitidos | Superadmin, Admin, Helper |
| Roles denegados | Observer (sin acceso) |
| Contenido | Gestión completa de la competencia |

---

## 3. Despliegue en Cloudflare Pages

### 3.1. Requisitos Previos

- Cuenta en Cloudflare
- Proyecto conectado a GitHub (repositorio `B3NJ1RO/juv-scoreboard`)
- Supabase configurado con base de datos y Auth

### 3.2. Pasos de Despliegue

1. **Conectar el repositorio a Cloudflare Pages**
   - Ir a Cloudflare Dashboard → Pages → Create a project
   - Conectar con GitHub y seleccionar el repositorio `juv-scoreboard`
   - Configurar rama de despliegue: `main`

2. **Configurar comandos de build**
   - Comando de build: `npm run build`
   - Directorio de publicación: `dist`
   - Comando de instalación: `npm install`

3. **Configurar variables de entorno**
   En Cloudflare Pages → Settings → Environment variables, agregar:

   | Variable | Valor de ejemplo | Descripción |
   |----------|-----------------|-------------|
   | `VITE_SUPABASE_URL` | `https://abcdefghijklmnop.supabase.co` | URL del proyecto Supabase |
   | `VITE_SUPABASE_ANON_KEY` | `eyJhbGciOiJ...` | Clave pública anónima |
   | `VITE_PUBLIC_APP_URL` | `https://scoreboard.tudominio.com` | URL pública para QR |
   | `VITE_APP_ENV` | `production` | Entorno de ejecución |

   ⚠️ **IMPORTANTE:** Nunca agregar `SUPABASE_SERVICE_ROLE_KEY` como variable VITE_*. Esta clave solo se usa en Supabase Edge Functions.

4. **Desplegar**
   - Hacer push a la rama `main`
   - Cloudflare Pages detectará el cambio y desplegará automáticamente

### 3.3. Configuración de Dominio

1. Ir a Cloudflare Pages → Proyecto → Custom domains
2. Agregar dominio: `scoreboard.tudominio.com`
3. Configurar DNS (CNAME o A record según indicaciones de Cloudflare)
4. Habilitar HTTPS automático (incluido con Cloudflare)

---

## 4. Configuración de Supabase

### 4.1. Base de Datos

Ejecutar las migraciones en el orden correcto:

```sql
-- Migración 001: Esquema base
-- Migración 002: Seguridad, RLS y roles
-- Migración 003: (si existe)
-- Migración 004: (si existe)
-- Migración 005: Administración de puntuación (RPC)
-- Migración 006: Publicación de resultados y ceremonia
-- Migración 007: (si existe)
-- Migración 008: Idempotencia offline
```

### 4.2. Políticas RLS (Row Level Security)

Las políticas están definidas en `supabase/migrations/20261217000002_security_rls_and_roles.sql`:

- **Tablas de lectura pública** (`anon` + `authenticated`): `competitions`, `groups`, `score_movements`, `competition_result_publications`, `competition_results`, `competition_display_state`
- **Tablas de lectura autenticada solo**: `profiles`
- **Escritura**: Solo mediante RPC autenticadas con validación de rol

### 4.3. Autenticación

- Proveedor: Supabase Auth (email + password)
- Confirmación de email: Configurable en Supabase Auth Settings
- URL de redirección: `https://scoreboard.tudominio.com/login`

### 4.4. Edge Functions

La función `admin-manage-users` permite crear y gestionar usuarios desde el panel administrativo. Requiere `SUPABASE_SERVICE_ROLE_KEY` configurada en Supabase Dashboard → Edge Functions → Settings.

---

## 5. Variables de Entorno

### 5.1. Plantilla (`.env.example`)

Copiar `.env.example` a `.env.local` en desarrollo o configurar en Cloudflare Pages para producción:

```
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_PUBLIC_APP_URL=https://scoreboard.tudominio.com
VITE_APP_ENV=production
```

### 5.2. Variables por Entorno

| Variable | Desarrollo | Staging | Producción |
|----------|-----------|---------|------------|
| `VITE_SUPABASE_URL` | URL local/desarrollo | URL staging | URL producción |
| `VITE_SUPABASE_ANON_KEY` | Clave desarrollo | Clave staging | Clave producción |
| `VITE_PUBLIC_APP_URL` | `http://localhost:5173` | URL staging | `https://scoreboard.tudominio.com` |
| `VITE_APP_ENV` | `development` | `staging` | `production` |

---

## 6. Seguridad de Despliegue

### 6.1. Headers de Seguridad

Configurados en `public/_headers`:

- `X-Frame-Options: DENY` - Evita clickjacking
- `X-Content-Type-Options: nosniff` - Evita MIME sniffing
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()` - Deshabilita permisos innecesarios

### 6.2. Redirecciones (SPA)

Configuradas en `public/_redirects`:

- Todas las rutas SPA → `index.html` (200)
- `/display` y `/play/:token` → públicas sin autenticación
- `/admin/*` → requieren autenticación en el frontend

### 6.3. Regla Crítica de Seguridad

```
NO EXPONER service_role key en el frontend
```

- La clave `service_role` solo se usa en Supabase Edge Functions (servidor)
- Todas las variables `VITE_*` son expuestas al navegador
- Verificar en `src/services/supabase/client.ts` que no se acepten claves `sb_secret_...`

---

## 7. Código QR

El código QR se genera automáticamente en `/admin/access` utilizando `QRCode.toDataURL()` de la librería `qrcode`.

- Contiene exclusivamente el enlace público: `https://scoreboard.tudominio.com/display`
- Se genera localmente en el navegador (no se envía a servicios externos)
- Puede descargarse e imprimirse en carteles y materiales del evento

### Cómo usar el QR

1. Iniciar sesión en `/admin` como Superadmin o Admin
2. Ir a `/admin/access`
3. Verificar que `VITE_PUBLIC_APP_URL` apunte al dominio de producción (no localhost)
4. Descargar la imagen del QR
5. Imprimir en materiales del evento

---

## 8. Lista de Verificación Pre-Despliegue

- [ ] Variables de entorno configuradas en Cloudflare Pages
- [ ] Migraciones de Supabase aplicadas
- [ ] `VITE_PUBLIC_APP_URL` apunta al dominio de producción (no localhost)
- [ ] Dominio personalizado configurado con HTTPS
- [ ] Reglas RLS verificadas en Supabase
- [ ] Build de producción exitoso (`npm run build`)
- [ ] Pruebas unitarias pasando (`npm run test`)
- [ ] Código QR generado y probado en dispositivo móvil
- [ ] Acceso público `/display` funciona sin login
- [ ] Acceso privado `/admin` requiere autenticación
- [ ] Rol Observer no puede acceder a `/admin`

---

## 9. Solución de Problemas

| Problema | Solución |
|----------|----------|
| El QR apunta a localhost | Configurar `VITE_PUBLIC_APP_URL` con el dominio de producción |
| `/admin` no requiere login | Verificar `ProtectedRoute` y variables de Supabase |
| `/display` no carga datos | Verificar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` |
| Error de CORS | Configurar CORS en Supabase Dashboard → API Settings |
| Build falla | Ejecutar `npm run build` localmente para ver errores |

---

## 10. Comandos Útiles

```bash
# Build de producción
npm run build

# Build y tipo de check
npm run typecheck

# Pruebas unitarias
npm run test

# Verificar Supabase (requiere .env.local)
npm run verify:supabase

# Desplegar manualmente con wrangler (opcional)
npx wrangler pages deploy dist --project-name juv-scoreboard
```
