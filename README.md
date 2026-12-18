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
   - Consola Administrativa: `http://localhost:3000/admin`
   - Pantalla de Proyección: `http://localhost:3000/display`

3. **Verificación de tipos y linting**:
   ```bash
   npm run typecheck
   npm run lint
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

## 📊 Estado del Desarrollo

- [x] **Etapa 1**: Estructura modular inicial, configuración de TypeScript estricto, Tailwind CSS, React Router, Framer Motion y separación de entornos `/admin` y `/display`.
- [ ] **Etapa 2**: Implementación de lógica de grupos, puntuación y persistencia local (offline-first).
- [ ] **Etapa 3**: Sincronización en tiempo real y gestión de roles.
- [ ] **Etapa 4**: Modo ceremonia de premiación y optimización de proyección.
