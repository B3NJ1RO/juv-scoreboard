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
│   │   ├── display/        # Selectores y actualizaciones Realtime para /display
│   │   └── ceremony/       # Clasificación definitiva, podio, secuencia 3°→1° e instantáneas inmutables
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
│   ├── hooks/              # Custom hooks desacoplados para lógica de estado
│   │   └── useScoreboard.ts# Contrato del estado del marcador y sincronización
│   ├── services/           # Capa de infraestructura y servicios de datos
│   │   └── storage.ts      # Adaptador de almacenamiento offline-first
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

- **Rutas Administrativas (`/admin`)**:
  - `AdminLayout`: Barra de navegación responsive con selector de rol en modo demo, indicador de conexión y enlaces directos.
  - Subsecciones administrativas conectadas a Supabase:
    - `/admin` (`AdminDashboardPage`): indicadores operativos, tarjetas de grupos activos (`GroupCardAdmin`) con ±10/±50/±100 y cantidad personalizada, acciones globales (`BulkActionPanel` con cantidad libre y nota opcional), historial reciente (`HistoryFeedAdmin`) y confirmación de reversión.
    - `/admin/history` (`AdminHistoryPage`): tabla cronológica real con filtro por grupo, operador, tipo, nota opcional y reversión segura.
    - `/admin/settings` (`AdminSettingsPage`): creación, edición de nombre/color, activación/desactivación y eliminación de grupos con validación 6–10 e integridad de historial.
    - `/admin/ceremony` (`AdminCeremonyPage`): vista previa de clasificación con empates, publicación oficial con confirmación y control optimista, última publicación inmutable e historial de versiones. Solo `Superadmin` y `Admin` pueden publicar.
  - Estado y acciones centralizados en `useAdminScoreboard` y `useAdminCeremony`, que combinan carga inicial, Realtime, recarga tras mutaciones, bloqueo de envíos duplicados y fallback local en modo demo.
- **Rutas de Proyección (`/display`)**:
  - `DisplayLayout`: Lienzo inmersivo oscuro fijo al viewport (`fixed inset-0`) con `overflow-hidden` y sin barras, menús ni controles administrativos; evita desplazamientos accidentales en OBS.
  - Subsecciones de proyección:
    - `/display` (`ScoreboardDisplayPage`): Proyección pública conectada a Supabase Realtime mediante `useDisplayScoreboard` (competencia activa, grupos y movimientos). Muestra tarjetas por grupo con nombre y color personalizados, iniciales y último movimiento (sin totales acumulados ni ranking), panel con los últimos 5 movimientos activos y cintillo inferior con la última actividad. La cuadrícula es adaptativa para 6–10 grupos (3×2, 4×2 o 5×2) con tipografía escalable y animaciones de Framer Motion; sin Supabase configurado usa un modo demo local.
    - `/display/ceremony` (`CeremonyDisplayPage`): ceremonia pública conectada a publicaciones oficiales mediante `useCeremonyScoreboard`. Sin publicación autorizada muestra una pantalla de espera sin revelar posiciones ni puntajes. Con publicación, reproduce la secuencia animada 3.er puesto → 2.º puesto → 1.er puesto con Framer Motion, podio festivo con tarjetas por color de grupo, destacado de campeón y soporte de empates (varios grupos comparten puesto y se omiten posiciones vacías). Se actualiza por Realtime al publicar una nueva versión y permite repetir la secuencia al concluir.
    - Componentes de soporte para OBS: `ObsHeader` (título del evento, reloj y estado real de conexión), `DisplayGroupCard` (tarjeta de grupo), `DisplayMovementFeed` (historial reciente en vivo) y `DisplayTicker` (cintillo inferior con último movimiento). La ceremonia construye sus piezas de podio en `CeremonyDisplayPage` a partir de los selectores puros de `src/domain/ceremony/`.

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
