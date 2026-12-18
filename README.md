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
- **Ceremonia de Premiación**: Modo de podio y revelación interactiva.
- **Soporte de Empates**: Reconocimiento dinámico de posiciones compartidas.

---

## 🛠️ Tecnologías

- **Lenguaje**: [TypeScript](https://www.typescriptlang.org/) (Strict Mode)
- **Framework UI**: [React 19](https://react.dev/)
- **Bundler**: [Vite 6](https://vite.dev/)
- **Estilos**: [Tailwind CSS v4](https://tailwindcss.com/)
- **Enrutamiento**: [React Router v7](https://reactrouter.com/)
- **Animaciones**: [Framer Motion](https://www.framer.com/motion/)
- **Calidad de Código**: [ESLint 9](https://eslint.org/) (Flat Config)

---

## 📋 Requisitos de Instalación

- **Node.js**: Versión `>= 20.0.0` (recomendado v22 o superior).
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
   - Consola Administrativa (Control de Puntos): `http://localhost:3000/admin`
   - Auditoría e Historial Administrativo: `http://localhost:3000/admin/history`
   - Configuración de Grupos: `http://localhost:3000/admin/settings`
   - Pantalla de Proyección (OBS Studio): `http://localhost:3000/display`
   - Modo Ceremonia de Premiación: `http://localhost:3000/display/ceremony`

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

## 📖 Documentación Adicional

- [Arquitectura del Sistema](docs/ARCHITECTURE.md)
- [Reglas de Puntuación y Dominio](docs/SCORING_RULES.md)
- [Modelo de Base de Datos y Supabase](docs/DATABASE.md)
- [Modelo de Seguridad y Control de Acceso (RLS)](docs/SECURITY.md)
- [Estado del Proyecto](docs/STATUS.md)

---

## 📊 Estado del Desarrollo

- [x] **Etapa 1**: Estructura modular inicial, configuración de TypeScript estricto, Tailwind CSS, React Router, Framer Motion y separación de entornos `/admin` y `/display`.
- [x] **Etapa 2**: Interfaz visual inicial, navegación administrativa (`/admin`, `/admin/history`, `/admin/settings`), pantalla de proyección independiente para OBS Studio (`/display`), componentes reutilizables (pantalla de carga, estados vacíos, modal, tarjetas métricas) y datos ficticios de prueba.
- [x] **Etapa 3**: Modelo de grupos (6-10 grupos, estado activo), modelo de movimientos, lógica central de puntuación (valores positivos, negativos sin saldo mínimo, operaciones rápidas y globales), resolución matemática de empates, protocolo de reversión (deshacer con validación), pruebas unitarias con Vitest y documentación en `docs/SCORING_RULES.md`.
- [x] **Etapa 4**: Integración de backend con Supabase (PostgreSQL, Auth y Realtime), 5 tablas relacionales con RLS y 4 roles fijos (Superadmin, Admin, Helper, Observer), protección contra escalación de privilegios, triggers de sincronización atómica y documentación de base de datos y seguridad.
- [ ] **Etapa 5**: Interfaz administrativa definitiva y ceremonia de premiación interactiva.
