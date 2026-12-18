import React from 'react';
import { Card, Badge } from '@/components/common';
import { GROUP_CONSTRAINTS, USER_ROLES } from '@/utils';

export const AdminSettingsPage: React.FC = () => {
  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Configuración del Sistema</h2>
        <p className="text-sm text-slate-400 mt-1">
          Parámetros de grupos, personalización de colores e identidades y roles de acceso.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <h3 className="font-bold text-white">Reglas de Grupos</h3>
            <Badge variant="info">Restricción</Badge>
          </div>
          <div className="space-y-3 text-sm text-slate-300">
            <div className="flex justify-between py-2 border-b border-slate-800/60">
              <span className="text-slate-400">Mínimo de grupos:</span>
              <span className="font-semibold text-white">{GROUP_CONSTRAINTS.MIN_GROUPS}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-800/60">
              <span className="text-slate-400">Máximo de grupos:</span>
              <span className="font-semibold text-white">{GROUP_CONSTRAINTS.MAX_GROUPS}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-400">Personalización:</span>
              <span className="font-semibold text-emerald-400">Nombre & Color hexadecimal</span>
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <h3 className="font-bold text-white">Roles del Sistema</h3>
            <Badge variant="default">4 Roles</Badge>
          </div>
          <ul className="space-y-2 text-sm">
            {USER_ROLES.map((role) => (
              <li
                key={role}
                className="flex items-center justify-between p-2 rounded-lg bg-slate-800/40 border border-slate-800"
              >
                <span className="font-medium text-slate-200">{role}</span>
                <span className="text-xs text-slate-400">Rol fijo predeterminado</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <div className="py-8 text-center text-slate-500 border border-dashed border-slate-800 rounded-lg">
          <p className="text-sm font-medium">Formularios de configuración listos para la siguiente etapa</p>
          <p className="text-xs text-slate-600 mt-1">
            Persistencia en storage local y sincronización con el backend.
          </p>
        </div>
      </Card>
    </div>
  );
};
