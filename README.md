# Scoreboard Juvenil

Sistema modular de puntuación en tiempo real para eventos y competencias juveniles. Diseñado para ofrecer una administración ágil de puntos y una visualización de alto impacto en proyectores y pantallas gigantes.

---

## 📌 Objetivos del Proyecto

- Brindar una plataforma de registro de puntuaciones fluida, rápida y segura durante eventos en vivo.
- Ofrecer una pantalla de proyección optimizada para alta legibilidad en pantallas gigantes y proyectores.
- Garantizar resiliencia operativa frente a conectividad intermitente o caídas de red.
- Permitir una ceremonia de premiación interactiva con revelación progresiva y soporte de empates con posiciones compartidas.

---

## ✨ Características Principales

- **Gestión de Grupos**: Soporte configurable entre 6 y 10 grupos con personalización de nombres y colores.
- **Entrada Rápida de Puntuación**: Botones de un clic para sumar o restar 10, 50 y 100 puntos.
- **Acciones Globales**: Aplicación simultánea de puntos a todos los grupos.
- **Historial y Deshacer**: Registro cronológico de movimientos con confirmación antes de revertir.
- **Doble Entorno de Interfaz**:
  - `/admin`: Consola operativa con control de roles y auditoría.
  - `/display`: Interfaz de proyección limpia, de alto contraste y animada.
- **Roles Fijos**: Superadmin, Admin, Helper y Observer.
- **Gestión de Cuentas Privilegiadas**: Solo un Superadmin activo crea usuarios (correo, contraseña y rol `Helper`, `Admin` o `Superadmin`), cambia roles y activa/desactiva cuentas mediante la Edge Function `admin-manage-users`; la base impide dejar el sistema sin Superadmin activo.
- **Control de Proyección y Ceremonia Embebida**: `Resultados` publica versiones inmutables y “Presentar ganadores” cambia `/display` a la escena de ceremonia 3° → 2° → 1°; la ceremonia puede volver al marcador y las versiones del historial se pueden eliminar (solo Superadmin).
- **Franjas por Movimiento en `/display`**: Lista vertical estática por `display_order` (nunca por puntos) con barras de ancho proporcional al valor absoluto de cada movimiento de la ronda vigente (verdes sumas, terracota restas) y franja neutra para grupos sin movimientos.
- **Contador Compartido**: Configurable en minutos y segundos, superpuesto y grande en `/display`, sincronizado por hora del servidor y Realtime (iniciar, pausar/reanudar, detener, +30 s y “Tiempo agotado”).
- **Control Móvil y Enlace Público**: Ruta `/admin/control` para Admin/Superadmin con escena, ceremonia, contador y pausa; `/admin/access` genera un QR público reutilizable que abre `/display` sin login ni registro.
- **Reinicio Auditable de Puntuaciones**: Deja todos los grupos en 0 creando una nueva ronda (`score_epoch`) y conserva el historial; los movimientos de rondas anteriores dejan de contar en franjas y no pueden deshacerse.
- **Interfaz Responsive y Nueva Paleta**: Barra lateral administrativa (drawer en móvil), barra superior con identidad, correo, rol y salir, botones táctiles ≥44 px, modales con scroll interno y tokens Arena/Pizarra/Salvia/Azul grisáceo/Terracota sin alterar los colores de los grupos.
- **Soporte de Empates**: Reconocimiento dinámico de posiciones compartidas.

---

## 🛠️ Tecnologías

- **Lenguaje**: [TypeScript](https://www.typescriptlang.org/) (Strict Mode)
- **Framework UI**: [React 19](https://react.dev/)
- **Bundler**: [Vite 6](https://vite.dev/)
- **Estilos**: [Tailwind CSS v4](https://tailwindcss.com/)
- **Enrutamiento**: [React Router v7](https://reactrouter.com/)
- **Animaciones**: [Framer Motion](https://www.framer.com/motion/)
- **Backend**: [Supabase](https://supabase.com/) (PostgreSQL, Auth y Realtime)
- **Calidad de Código**: [ESLint 9](https://eslint.org/) (Flat Config)

---

## 📋 Requisitos de Instalación

- **Node.js**: Versión `>= 20.6.0` (recomendado v22 o superior; `verify:supabase` usa `--env-file`).
- **npm**: Versión `>= 10.0.0`.

---

## 🚀 Instrucciones de Ejecución

1. **Instalar dependencias**:
   ```bash
   npm install
   ```

2. **Iniciar servidor de desarrollo**:
   ```bash
   npm run dev
   ```
   La aplicación estará accesible en:
   - Portal principal: `http://localhost:3000/`
   - Inicio de sesión: `http://localhost:3000/login`
   - Consola Administrativa (Control de Puntos): `http://localhost:3000/admin`
   - Auditoría e Historial Administrativo: `http://localhost:3000/admin/history`
   - Configuración de Grupos: `http://localhost:3000/admin/settings`
   - Publicación de Resultados y Ceremonia: `http://localhost:3000/admin/ceremony`
   - Diagnóstico del sistema: `http://localhost:3000/admin/status`
   - Pantalla de Proyección (OBS Studio): `http://localhost:3000/display`
   - Ceremonia de Premiación (OBS Studio): `http://localhost:3000/display/ceremony`

   Sin Supabase configurado, la aplicación funciona en **modo demo** con datos ficticios.

3. **Verificación de tipos, pruebas y linting**:
   ```bash
   npm run typecheck
   npm run lint
   npm run test
   ```

4. **Compilación para producción**:
   ```bash
   npm run build
   ```

5. **Previsualizar la compilación de producción**:
   ```bash
   npm run preview
   ```

---

## 🔐 Configuración de Supabase

1. Crea un proyecto en Supabase con **Data API** habilitada, **Grant API access to new tables automatically** y **Enable RLS on new tables automatically** activados.
2. Copia `.env.example` a `.env.local` y completa únicamente la URL y la clave pública:
   ```env
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu_anon_o_publishable_key
   ```
   Nunca pegues la `service_role`, `sb_secret_...` ni la Database Password en el frontend ni en el chat.
3. En **SQL Editor** de Supabase ejecuta primero `supabase/schema.sql` y luego `supabase/seed.sql` (crea la competencia activa "Cena de Gala Juvenil" y 6 grupos en cero).
   - Si ya aplicaste el esquema de una etapa anterior, ejecuta las migraciones pendientes en orden: `supabase/migrations/20261218000004_api_grants.sql`, `supabase/migrations/20261218000005_admin_scoring_rpc.sql`, `supabase/migrations/20261219000006_competition_results_publication.sql`, `supabase/migrations/20261219000007_display_control_timer_reset.sql`, `supabase/migrations/20261219000008_clear_score_movements.sql` y `supabase/migrations/20261220000009_tutti_frutti_module.sql`.
4. En **Authentication → URL Configuration** define:
   - Site URL: `http://localhost:3000`
   - Redirect URLs: `http://localhost:3000/**`
5. Reinicia `npm run dev` y verifica la conexión:
   ```bash
   npm run verify:supabase
   ```
6. En **Authentication → Users → Add user** crea el primer usuario con **Auto Confirm User**. Ese primer usuario recibe automáticamente el rol `Superadmin`; los siguientes se crean como `Observer` y solo un `Superadmin` puede cambiar sus roles.
7. Despliega la Edge Function de gestión de usuarios (requiere configurar su `SUPABASE_SERVICE_ROLE_KEY` como secreto del proyecto, nunca en el frontend):
   ```bash
   supabase functions deploy admin-manage-users
   ```
   Desde `/admin/users` el Superadmin crea cuentas `Helper`, `Admin` o `Superadmin`, cambia roles y activa/desactiva usuarios; el sistema protege al menos un Superadmin activo.
8. Opcionalmente define `VITE_PUBLIC_APP_URL` en `.env.local` con la URL accesible desde celulares para los QR públicos de `/admin/access` y Tutti Frutti (`/admin/tutti-frutti/qr`, enlace `/play/:token`); si se omite se usa el origen actual y se advierte cuando es `localhost`.
9. Inicia sesión en `http://localhost:3000/login` y abre `http://localhost:3000/admin/status` para comprobar entorno, sesión, perfil, RLS y Realtime.

> **Orden importante:** aplica el esquema SQL antes de crear usuarios. Si un usuario se crea antes del trigger `on_auth_user_created`, no tendrá perfil en `profiles`.

---

## 📖 Documentación Adicional

- [Arquitectura del Sistema](docs/ARCHITECTURE.md)
- [Reglas de Puntuación y Dominio](docs/SCORING_RULES.md)
- [Modelo de Base de Datos y Supabase](docs/DATABASE.md)
- [Modelo de Seguridad y Control de Acceso (RLS)](docs/SECURITY.md)
- [Sincronización offline y PWA](docs/OFFLINE_SYNC.md)
- [Estado del Proyecto](docs/STATUS.md)

---

## 📊 Estado del Desarrollo

- [x] **Etapa 1**: Estructura modular inicial, configuración de TypeScript estricto, Tailwind CSS, React Router, Framer Motion y separación de entornos `/admin` y `/display`.
- [x] **Etapa 2**: Interfaz visual inicial, navegación administrativa (`/admin`, `/admin/history`, `/admin/settings`), pantalla de proyección independiente para OBS Studio (`/display`), componentes reutilizables (pantalla de carga, estados vacíos, modal, tarjetas métricas) y datos ficticios de prueba.
- [x] **Etapa 3**: Modelo de grupos (6-10 grupos, estado activo), modelo de movimientos, lógica central de puntuación (valores positivos, negativos sin saldo mínimo, operaciones rápidas y globales), resolución matemática de empates, protocolo de reversión (deshacer con validación), pruebas unitarias con Vitest y documentación en `docs/SCORING_RULES.md`.
- [x] **Etapa 4**: Integración de backend con Supabase (PostgreSQL, Auth y Realtime), 5 tablas relacionales con RLS y 4 roles fijos (Superadmin, Admin, Helper, Observer), protección contra escalación de privilegios, triggers de sincronización atómica, login (`/login`), protección de `/admin`, diagnóstico (`/admin/status`), seed de competencia y grupos, verificación automatizada (`npm run verify:supabase`) y documentación de base de datos y seguridad.
- [x] **Etapa 5**: Panel administrativo conectado a Supabase: gestión real de grupos, puntuación individual/global con cantidades personalizadas y nota opcional, historial con operador, Realtime y reversión segura mediante RPC transaccionales con validación de rol y concurrencia en PostgreSQL.
- [x] **Etapa 6**: Pantalla pública de proyección para OBS Studio (`/display`) conectada a Supabase Realtime: diseño 16:9 sin controles ni scroll accidental, tarjetas por grupo con nombre/color personalizados y último movimiento sin revelar totales finales, feed de movimientos recientes, cuadrícula adaptativa para 6–10 grupos, estados de conexión y modo demo local.
- [x] **Etapa 7**: Resultados oficiales y ceremonia de premiación: cálculo definitivo con empates (ranking de competencia 1-2-2-4), publicación inmutable con control optimista contra doble envío, historial de versiones, RPC transaccional `admin_publish_competition_results`, panel `/admin/ceremony` y ceremonia pública `/display/ceremony` con secuencia animada 3° → 2° → 1° conectada por Realtime. La competencia sigue recibiendo puntuaciones después de publicar sin alterar la copia oficial.
- [x] **Etapa 7.5**: Correcciones y mejoras previas a PWA: nueva paleta centralizada (Arena, Pizarra, Salvia, Azul grisáceo, Terracota), barra lateral admin con drawer móvil y barra superior con identidad/correo/rol/salir, interfaz táctil y responsive (botones ≥44 px, modales con scroll interno), `/display` simplificada con lista vertical estática por `display_order`, franjas proporcionales por movimiento de la ronda vigente sin cifras, ceremonia embebida con “Presentar ganadores”/volver al marcador y redirección de `/display/ceremony`, contador compartido sincronizado con hora del servidor y Realtime (+30 s, pausa/reanudar, detener, “Tiempo agotado”), control móvil `/admin/control` (Admin/Superadmin), enlace público/QR reutilizable sin login en `/admin/access`, gestión de usuarios/roles vía Edge Function `admin-manage-users`, reinicio auditable de puntuaciones por épocas con `admin_reset_scores`, orden de grupos `admin_reorder_groups` y borrado de versiones del historial solo para Superadmin con confirmación. Migración `20261219000007_display_control_timer_reset.sql`.
- [x] **Etapa 8 — PWA y funcionamiento offline (IndexedDB + Dexie)**: App shell instalable con manifest/workbox (`vite-plugin-pwa`), iconos 192/512/maskable/apple-touch y botón de instalación (`InstallPwaButton`). IndexedDB `juv-scoreboard-offline` con tablas `snapshots` (última instantánea confirmada por competencia + perfiles) y `outbox` (`pending`/`syncing`/`conflict`/`synced`, id UUID de cliente, `baseEpoch`, intentos, backoff, lease 30 s). Registro offline de `record_score`, `record_bulk_score` y `undo_movement` con proyección determinista y badges “Pendiente de sincronizar”; sincronización automática al recuperar Internet, reconciliación idempotente por `client_operation_id` y conflictos de época/grupos/movimiento con Reintentar/Descartar. Migración `20261221000010_offline_idempotency.sql` y RPCs `admin_record_score`, `admin_record_bulk_score`, `admin_undo_score_movement` con `p_client_operation_id` y grants/revokes. Caché de sesión/perfil en `localStorage` para recarga offline y limpieza al cerrar sesión. Documentación en `docs/OFFLINE_SYNC.md` y pruebas en `tests/offline/` con `fake-indexeddb`. No avanza a Etapa 9.
- [x] **Módulo Tutti Frutti (¡Basta! / Stop)**: secciones configurables con CRUD, sorteo animado de las 27 letras del alfabeto español (incluye Ñ), selección aleatoria de 7 secciones por ronda con revelado animado, botón **Comenzar** del operador con cuenta regresiva 3‑2‑1 y campos de respuesta bloqueados hasta terminar, contador de 120 s que mantiene continuo el tiempo restante y acelera la velocidad del temporizador x2, x4, x8, x16… por cada envío grupal (sin reducir el contador visible), acceso público sin login por QR fijo de un dispositivo por grupo (`/admin/tutti-frutti/qr` → `/play/:token`), revisión manual 0/+50/+100 por grupo con navegador de todos los equipos (incluidos los que no enviaron) y advertencia visual por letra inicial, escena proyectable `/display` (`scene = 'tutti_frutti'`) sincronizada con el grupo que selecciona el operador en la revisión: muestra sus 7 respuestas, los puntos obtenidos en la ronda durante la revisión y el acumulado total de Tutti Frutti al publicar resultados hasta terminar la partida; resumen final copiable para registrar manualmente en el marcador general (no escribe en `score_movements`). Migración `20261220000009_tutti_frutti_module.sql`.
