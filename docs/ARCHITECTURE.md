# Arquitectura del Sistema - Scoreboard Juvenil

Este documento describe la arquitectura técnica, la estructura modular y los principios de diseño de **Scoreboard Juvenil** establecidos en la **Etapa 1**.

---

## 1. Visión General

**Scoreboard Juvenil** es una plataforma web en tiempo real diseñada para administrar y proyectar puntuaciones de competencias juveniles (entre 6 y 10 grupos).

El sistema está concebido bajo una arquitectura desacoplada en dos entornos visuales principales:
1. **Entorno Administrativo (`/admin`)**: Diseñado para el registro ágil de puntos (+/- 10, 50, 100), acciones globales, auditoría, confirmación de deshacer y configuración de grupos y roles.
2. **Entorno de Proyección (`/display`)**: Diseñado para pantallas gigantes y proyectores, con tipografía de alto contraste, animaciones fluidas para cambios de posición, resolución visual de empates y modo ceremonia de premiación.

---

## 2. Pila Tecnológica Base

| Capa / Herramienta | Tecnología | Justificación |
|---|---|---|
| **Librería UI** | React 19 | Renderizado declarativo y eficiente basado en componentes modernos. |
| **Lenguaje** | TypeScript (Modo Estricto) | Seguridad de tipos en tiempo de compilación, interfaces rigurosas y prevención de regresiones. |
| **Herramienta de Construcción** | Vite 6 | Inicio instantáneo en desarrollo y empaquetado optimizado mediante Rollup. |
| **Estilos** | Tailwind CSS v4 | Enfoque de utilidades moderno, ligero, sin CSS redundante y diseño responsivo inmediato. |
| **Enrutamiento** | React Router v7 | Separación declarativa de rutas administrativas y de proyección con soporte para layouts anidados. |
| **Animaciones** | Framer Motion | Transiciones declarativas y fluidas para el reordenamiento de posiciones y ceremonia. |
| **Calidad de Código** | ESLint 9 (Flat Config) | Control de estándares, buenas prácticas de React y prevención de errores de tipado. |

---

## 3. Estructura Modular del Proyecto

La estructura del código fuente (`src/`) se encuentra estrictamente organizada por responsabilidades:

```text
juv-scoreboard/
├── public/                 # Recursos estáticos (favicons, assets públicos)
├── docs/                   # Documentación técnica de arquitectura y diseño
│   ├── ARCHITECTURE.md     # Documento de arquitectura técnica
│   └── SCORING_RULES.md    # Especificación de reglas de puntuación y cálculo
├── tests/                  # Pruebas unitarias de dominio con Vitest
│   ├── group/              # Pruebas de reglas de grupos (6-10, unicidad, estado)
│   └── scoring/            # Pruebas de puntuación, empates, saldos negativos y deshacer
├── src/
│   ├── domain/             # Lógica central pura de negocio (independiente de la UI)
│   │   ├── group/          # Validadores y reglas de configuración de grupos
│   │   ├── scoring/        # Motor de cálculo, empates, ranking y protocolo de reversión
│   │   ├── display/        # Selectores, franjas por época/contador/escena y actualizaciones Realtime
│   │   ├── ceremony/       # Clasificación definitiva, podio, secuencia 3°→1° e instantáneas inmutables
│   │   └── users/          # Validación de alta, roles y protección de Superadmin
│   ├── components/         # Componentes de UI reutilizables
│   │   ├── common/         # Componentes transversales (Button, Card, Badge, Modal, etc.)
│   │   ├── admin/          # Componentes específicos de la consola administrativa
│   │   └── display/        # Componentes específicos de la pantalla de proyección
│   ├── layouts/            # Estructuras visuales (shells) por contexto
│   │   ├── AdminLayout.tsx # Layout administrativo con barra de herramientas y estado
│   │   └── DisplayLayout.tsx # Layout de proyección inmersivo y sin distracciones
│   ├── pages/              # Vistas de la aplicación asociadas a rutas
│   │   ├── admin/          # Subvistas administrativas (Dashboard, History, Settings, Ceremony)
│   │   ├── display/        # Subvistas de proyección (Scoreboard, Ceremony)
│   │   ├── HomePage.tsx    # Portal de acceso / navegación principal
│   │   └── NotFoundPage.tsx# Manejo de error 404
│   ├── hooks/              # Hooks de estado: useAdminScoreboard, useAdminCeremony, useDisplayScoreboard, useDisplayControl, useAdminUsers...
│   ├── services/           # Clientes Supabase (datos, Realtime, acceso, usuarios) y adaptadores de almacenamiento
│   ├── types/              # Definición de tipos e interfaces TypeScript estrictas
│   │   ├── auth.ts         # Roles fijos: Superadmin, Admin, Helper, Observer
│   │   ├── group.ts        # Entidad Group (con isActive) y validaciones
│   │   ├── score.ts        # ScoreMovement, RankedGroup, operaciones rápidas y reversión
│   │   └── ceremony.ts     # Posiciones, empates compartidos y fases de podio
│   ├── utils/              # Constantes y formateadores reutilizables
│   │   ├── constants.ts    # Límites (6-10 grupos, acciones 10/50/100, colores)
│   │   ├── formatters.ts   # Formato numérico y de fechas/horas
│   │   └── mockData.ts     # Datos ficticios para desarrollo y visualización
│   ├── styles/             # Configuración y capas de estilo globales
│   │   └── index.css       # Directivas base de Tailwind CSS
│   ├── App.tsx             # Configuración central del árbol de rutas
│   └── main.tsx            # Punto de entrada de la aplicación React
├── eslint.config.js        # Reglas de linting
├── index.html              # Plantilla HTML base
├── package.json            # Manifiesto del proyecto y scripts
├── tsconfig.json           # Configuración del compilador TypeScript (strict: true)
└── vite.config.ts          # Configuración del bundler Vite y alias de rutas (@/*)
```

---

## 4. Separación de Entornos y Rutas

La aplicación aísla sus dos contextos mediante layouts dedicados completamente independientes:

- **Paleta y sistema visual (Etapa 7.5)**:
  - Tokens centralizados en `src/styles/index.css` mediante `@theme` de Tailwind v4: Arena `#C1A87D` (acento/CTA), Pizarra `#647475` (neutros), Salvia `#949587` (positivo), Azul grisáceo `#739099` (información/enlaces/EN VIVO) y Terracota `#B8665A` (pérdidas/alertas), con superficies oscuras derivadas de Pizarra. Los colores de los grupos se almacenan y aplican sin cambios.
  - Componentes comunes (`Button`, `Modal`, `Card`, `Badge`, etc.) con objetivos táctiles ≥44 px y modales con altura máxima y scroll interno.
- **Rutas Administrativas (`/admin`)**:
  - `AdminLayout`: sidebar izquierda fija en escritorio y drawer deslizable en móvil; barra superior con “Scoreboard Admin”, correo, rol y botón Salir, además de selector de rol en modo demo, estado de conexión y enlace directo a `/display`.
  - Subsecciones administrativas conectadas a Supabase:
    - `/admin` (`AdminDashboardPage`): indicadores operativos, tarjetas de grupos activos (`GroupCardAdmin`) con ±10/±50/±100 y cantidad personalizada, acciones globales (`BulkActionPanel` con cantidad libre y nota opcional), historial reciente (`HistoryFeedAdmin`) y confirmación de reversión; bloquea deshacer en movimientos de rondas anteriores.
    - `/admin/history` (`AdminHistoryPage`): historial cronológico real con filtro por grupo, operador, tipo, nota opcional, indicación de ronda anterior y reversión segura.
    - `/admin/settings` (`AdminSettingsPage`): creación, edición de nombre/color, activación/desactivación, eliminación y reordenamiento `display_order` (Subir/Bajar) de grupos con validación 6–10 e integridad de historial; incluye confirmación de “Reiniciar puntuaciones” (`admin_reset_scores`).
    - `/admin/ceremony` (`AdminCeremonyPage`): vista de Resultados y Ceremonia simplificada; publicación oficial con confirmación y control optimista, última publicación oficial, historial de versiones con borrado solo Superadmin (confirmación; si se borra la publicación proyectada se vuelve al marcador), botón “Presentar ganadores” y botón para volver al marcador.
    - `/admin/control` (`AdminControlPage`, `Admin`/`Superadmin`): control móvil de escena (marcador/ceremonia), contador (minutos/segundos), pausa/reanudar, detener y `+30 s`.
    - `/admin/users` (`AdminUsersPage`, solo `Superadmin`): alta de usuarios privilegiados (correo, contraseña y rol `Helper`/`Admin`/`Superadmin`), cambio de rol y activación/desactivación mediante la Edge Function `admin-manage-users`.
    - `/admin/access` (`AdminAccessPage`, dentro del panel autenticado): genera un único enlace público reutilizable `/display` y su QR local con `qrcode` (advierte si es `localhost`; admite `VITE_PUBLIC_APP_URL`).
  - Estado y acciones centralizados en `useAdminScoreboard`, `useAdminCeremony`, `useDisplayControl` y `useAdminUsers`, con carga inicial, Realtime, recarga tras mutaciones, bloqueo de envíos duplicados y fallback local en modo demo. `ProtectedRoute` admite `allowedRoles` para restringir rutas por rol.
- **Rutas de Proyección (`/display`)**:
  - `DisplayLayout`: Lienzo inmersivo oscuro fijo al viewport (`fixed inset-0`) con `overflow-hidden` y sin barras, menús ni controles administrativos; evita desplazamientos accidentales en OBS y se adapta a móvil.
  - `/display` (`ScoreboardDisplayPage`): proyección pública conectada a Supabase Realtime mediante `useDisplayScoreboard` (competencia activa, grupos, movimientos, publicación oficial y `competition_display_state`). Cabecera mínima `ObsHeader` con identidad, reloj y “EN VIVO”. Lista vertical estática de grupos activos ordenados por `display_order` (`DisplayGroupBarsList`) con franjas proporcionales al valor absoluto de cada movimiento de la ronda vigente (`score_epoch`) mediante `getDisplayGroupBars`/`buildGroupBarSegments`: verdes Salvia para sumas, Terracota para restas, franja neutra si no hay movimientos; sin cifras ni deltas numéricos visibles, sin panel lateral de movimientos ni cintillo inferior. `DisplayTimerOverlay` superpone el contador grande resolviendo segundos restantes con la hora del servidor (`resolveTimerSnapshot`), mostrando solo `SS` cuando no hay minutos configurados, “Tiempo agotado” al expirar y animación visible al sumar `+30 s`.
  - **Ceremonia embebida**: `CeremonyScene` reemplaza el marcador dentro de `/display` cuando `resolveActiveScene` confirma escena `ceremony` y publicación oficial existente; reproduce la secuencia animada 3° → 2° → 1° con empates y podio. `/display/ceremony` redirige a `/display`; se conserva `CeremonyDisplayPage` como redirección por compatibilidad.
  - Componentes de soporte para OBS: `ObsHeader`, `CeremonyScene`, `DisplayGroupBars`, `DisplayTimerOverlay`; los selectores históricos de tarjetas/feed permanecen disponibles en `src/components/display/` sin usarse en la proyección simplificada.

---

## 5. Componentes Reutilizables y Estados Visuales

Para mantener consistencia estética y robustez en la experiencia de usuario, se implementó una biblioteca de componentes modulares:
- `LoadingScreen`: Pantalla de carga animada con anillos pulsantes y mensajes de sincronización.
- `EmptyState`: Contenedor estilizado para vistas sin datos o estados iniciales con botones de acción.
- `Modal`: Ventana modal accesible con backdrop blur y animaciones fluidas para confirmaciones críticas (p. ej., deshacer movimientos).
- `StatCard`: Tarjetas de resumen con indicadores de acento por color.
- `ScoreBadge`: Indicador visual con estilos diferenciados para puntos positivos (`+pts`), neutros y negativos (`-pts`).

---

## 6. Roles Fijos del Sistema

El modelo contempla 4 roles definidos:
1. **Superadmin**: Control total sobre el sistema, grupos, roles y auditoría.
2. **Admin**: Gestión de puntos, configuración de grupos y ceremonias.
3. **Helper**: Asignación ágil de puntos en estaciones de juego.
4. **Observer**: Modo lectura para visualización y verificación sin privilegios de edición.

---

## 7. Resiliencia y Funcionamiento Offline

La capa de infraestructura en `src/services/storage.ts` define la abstracción `StorageService`, permitiendo almacenar en el navegador el estado completo del evento (grupos, puntos, auditoría) para tolerar caídas de conectividad y reconexiones automáticas en etapas posteriores.


## Offline y PWA (Etapa 8)

La aplicación se comporta como PWA mediante `vite-plugin-pwa` (manifest,
precache del shell y `navigateFallback`). Para funcionar offline se usa
IndexedDB/Dexie (`juv-scoreboard-offline`) con dos tablas: `snapshots` (última
instantánea confirmada por competencia: competencia, grupos, movimientos y
perfiles) y `outbox` (operaciones `pending`/`syncing`/`conflict`/`synced` con
UUID de cliente como clave de idempotencia). `OfflineSyncEngine` procesa la cola
al recuperar conexión con backoff exponencial y leases de 30 s; la proyección
combina snapshot canónico + operaciones optimistas y no aplica conflictos.
El servidor expone RPCs idempotentes `admin_record_score`,
`admin_record_bulk_score` y `admin_undo_score_movement` con
`p_client_operation_id` (migración `20261221000010_offline_idempotency.sql`).
La estrategia completa, limitaciones y pruebas están en `docs/OFFLINE_SYNC.md`.
