import React from 'react';
import { Link } from 'react-router-dom';
import { Card, Button, Badge } from '@/components/common';

export const HomePage: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center p-6">
      <div className="max-w-3xl w-full text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-950/60 border border-indigo-800 text-indigo-400 text-xs font-semibold uppercase tracking-wider">
          Etapa 6 &bull; Proyección OBS Conectada en Tiempo Real
        </div>

        <h1 className="text-4xl sm:text-6xl font-black tracking-tight bg-gradient-to-r from-white via-indigo-200 to-indigo-400 bg-clip-text text-transparent">
          Scoreboard Juvenil
        </h1>

        <p className="text-slate-400 text-base sm:text-lg max-w-xl mx-auto">
          Sistema modular de puntuación en tiempo real para eventos juveniles. Diseñado para alta disponibilidad, funcionamiento offline y proyección en pantallas gigantes.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 text-left">
          <Card className="flex flex-col justify-between hover:border-indigo-500/50 transition-all">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-2xl">⚙️</span>
                <Badge variant="info">Gestión</Badge>
              </div>
              <h2 className="text-xl font-bold text-white">Panel Administrativo</h2>
              <p className="text-sm text-slate-400">
                Interfaz para Superadmin, Admin y Helpers. Permite registro rápido de puntos (10, 50, 100), acciones en lote, deshacer movimientos y configurar entre 6 y 10 grupos.
              </p>
            </div>
            <div className="pt-6">
              <Link to="/admin">
                <Button className="w-full">Acceder a /admin</Button>
              </Link>
            </div>
          </Card>

          <Card className="flex flex-col justify-between hover:border-emerald-500/50 transition-all">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-2xl">🏆</span>
                <Badge variant="success">Proyección</Badge>
              </div>
              <h2 className="text-xl font-bold text-white">Pantalla de Proyección</h2>
              <p className="text-sm text-slate-400">
                Tarjetas de grupos con nombres y colores personalizados, movimientos recientes y actualización automática mediante Supabase Realtime. Diseñada para OBS Studio en formato 16:9.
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
          <Link to="/login" className="text-indigo-400 hover:text-indigo-300 font-semibold">
            Iniciar sesión en /login →
          </Link>
          <Link to="/admin/status" className="text-slate-400 hover:text-slate-200 font-semibold">
            Diagnóstico /admin/status
          </Link>
        </div>

        <div className="pt-4 flex flex-wrap justify-center gap-4 text-xs text-slate-500">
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
