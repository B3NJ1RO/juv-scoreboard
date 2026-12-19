import React from 'react';
import { Link } from 'react-router-dom';
import { Card, Button, Badge } from '@/components/common';

export const HomePage: React.FC = () => {
  return (
    <div className="min-h-screen bg-bg text-ink flex flex-col justify-center items-center p-6">
      <div className="max-w-3xl w-full text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-arena/10 border border-arena/40 text-azulgris text-xs font-semibold uppercase tracking-wider">
          Etapa 7.5 &bull; Control de proyección, ceremonia y contador
        </div>

        <h1 className="text-4xl sm:text-6xl font-black tracking-tight bg-gradient-to-r from-ink via-arena to-arena bg-clip-text text-transparent">
          Scoreboard Juvenil
        </h1>

        <p className="text-muted text-base sm:text-lg max-w-xl mx-auto">
          Sistema modular de puntuación en tiempo real para eventos juveniles. Diseñado para alta disponibilidad, funcionamiento offline y proyección en pantallas gigantes.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 text-left">
          <Card className="flex flex-col justify-between hover:border-arena/50 transition-all">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-2xl">⚙️</span>
                <Badge variant="info">Gestión</Badge>
              </div>
              <h2 className="text-xl font-bold text-ink">Panel Administrativo</h2>
              <p className="text-sm text-muted">
                Panel con barra lateral para Superadmin, Admin y Helpers. Registro rápido de puntos, acciones en lote, auditoría, gestión de usuarios y control móvil de escena y contador.
              </p>
            </div>
            <div className="pt-6">
              <Link to="/admin">
                <Button className="w-full">Acceder a /admin</Button>
              </Link>
            </div>
          </Card>

          <Card className="flex flex-col justify-between hover:border-salvia/50 transition-all">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-2xl">🏆</span>
                <Badge variant="success">Proyección</Badge>
              </div>
              <h2 className="text-xl font-bold text-ink">Pantalla de Proyección</h2>
              <p className="text-sm text-muted">
                Lista vertical de grupos con franjas proporcionales por movimiento, contador superpuesto y ceremonia embebida. Enlace público sin login ni registro para observadores.
              </p>
            </div>
            <div className="pt-6">
              <Link to="/display">
                <Button variant="secondary" className="w-full">
                  Acceder a /display
                </Button>
              </Link>
            </div>
          </Card>
        </div>

        <div className="pt-4 flex flex-wrap justify-center gap-4 text-sm">
          <Link to="/login" className="text-azulgris hover:text-arena font-semibold">
            Iniciar sesión en /login →
          </Link>
          <Link to="/admin/control" className="text-arena hover:text-ink font-semibold">
            Control móvil /admin/control
          </Link>
          <Link to="/admin/status" className="text-muted hover:text-ink font-semibold">
            Diagnóstico /admin/status
          </Link>
        </div>

        <div className="pt-4 flex flex-wrap justify-center gap-4 text-xs text-muted/80">
          <span>React 19</span>
          <span>&bull;</span>
          <span>TypeScript Estricto</span>
          <span>&bull;</span>
          <span>Tailwind CSS</span>
          <span>&bull;</span>
          <span>React Router</span>
          <span>&bull;</span>
          <span>Framer Motion</span>
        </div>
      </div>
    </div>
  );
};
