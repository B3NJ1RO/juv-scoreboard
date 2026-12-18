import React from 'react';
import { Card, Badge } from '@/components/common';
import { QUICK_POINTS } from '@/utils';

export const AdminDashboardPage: React.FC = () => {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Panel de Control de Puntuación</h2>
        <p className="text-sm text-slate-400 mt-1">
          Estructura modular preparada para asignación de puntos, acciones rápidas y registro de auditoría.
        </p>
      </div>

      {/* Quick Points Info Banner */}
      <Card className="border-indigo-900/50 bg-indigo-950/20">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold text-indigo-300">Botones Rápidos Disponibles</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Valores configurados para incremento y decremento con un clic:
            </p>
          </div>
          <div className="flex items-center gap-2">
            {QUICK_POINTS.map((points) => (
              <span
                key={points}
                className="px-3 py-1 bg-indigo-600/30 border border-indigo-500/40 text-indigo-200 rounded-md text-sm font-bold"
              >
                &plusmn;{points} pts
              </span>
            ))}
          </div>
        </div>
      </Card>

      {/* Grid Layout Placeholder */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <div>
                <h3 className="text-lg font-bold text-white">Grupos Activos (6 - 10)</h3>
                <p className="text-xs text-slate-400">Parrilla interactiva de grupos y acciones rápidas</p>
              </div>
              <Badge variant="default">Etapa 1 &bull; Andamiaje</Badge>
            </div>
            <div className="py-12 text-center text-slate-500 border border-dashed border-slate-800 rounded-lg">
              <p className="text-sm font-medium">Contenedor modular para administración de grupos</p>
              <p className="text-xs text-slate-600 mt-1">
                La lógica interactiva de puntuación y sincronización en tiempo real se habilitará en la siguiente etapa.
              </p>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <div className="border-b border-slate-800 pb-3 mb-4">
              <h3 className="text-base font-bold text-white">Historial Reciente & Deshacer</h3>
              <p className="text-xs text-slate-400">Auditoría con confirmación de reversión</p>
            </div>
            <div className="py-12 text-center text-slate-500 border border-dashed border-slate-800 rounded-lg">
              <p className="text-xs">Registro de movimientos preparado</p>
            </div>
          </Card>

          <Card>
            <div className="border-b border-slate-800 pb-3 mb-4">
              <h3 className="text-base font-bold text-white">Acciones Globales</h3>
              <p className="text-xs text-slate-400">Asignar puntos a todos los grupos en simultáneo</p>
            </div>
            <div className="py-8 text-center text-slate-500 border border-dashed border-slate-800 rounded-lg">
              <p className="text-xs">Módulo de acciones en lote preparado</p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
