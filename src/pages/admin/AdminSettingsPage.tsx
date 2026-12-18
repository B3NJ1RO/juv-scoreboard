import React, { useState } from 'react';
import { Card, Badge, Button } from '@/components/common';
import { GROUP_CONSTRAINTS, USER_ROLES, DEFAULT_GROUP_COLORS, MOCK_GROUPS } from '@/utils';
import type { Group } from '@/types';

export const AdminSettingsPage: React.FC = () => {
  const [groups, setGroups] = useState<Group[]>(MOCK_GROUPS);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleNameChange = (id: string, newName: string) => {
    setGroups(groups.map((g) => (g.id === id ? { ...g, name: newName } : g)));
  };

  const handleColorChange = (id: string, newColor: string) => {
    setGroups(groups.map((g) => (g.id === id ? { ...g, color: newColor } : g)));
  };

  const handleSaveSimulated = () => {
    setFeedback('Configuración guardada exitosamente (Modo Visualización)');
    setTimeout(() => setFeedback(null), 3000);
  };

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-indigo-950 text-indigo-300 border border-indigo-800">
            Ajustes
          </span>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
            Configuración de Grupos &amp; Proyección
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Personaliza nombres, paleta de colores y parámetros de captura para OBS Studio.
          </p>
        </div>

        <Button variant="primary" onClick={handleSaveSimulated}>
          Guardar Cambios
        </Button>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-indigo-950 border border-indigo-700 text-indigo-200 text-xs font-semibold">
          ✨ {feedback}
        </div>
      )}

      {/* Group Configuration Card */}
      <Card className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-800">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <span>🎨</span> Grupos en Competencia ({groups.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Restricción del sistema: mínimo {GROUP_CONSTRAINTS.MIN_GROUPS} y máximo {GROUP_CONSTRAINTS.MAX_GROUPS} grupos.
            </p>
          </div>
          <Badge variant={groups.length >= 6 && groups.length <= 10 ? 'success' : 'warning'}>
            {groups.length} de 10 grupos activos
          </Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groups.map((group, index) => (
            <div
              key={group.id}
              className="p-4 rounded-xl border border-slate-800 bg-slate-950/60 flex flex-col gap-3 relative overflow-hidden"
            >
              <div
                className="absolute left-0 top-0 bottom-0 w-2"
                style={{ backgroundColor: group.color }}
              />

              <div className="flex items-center justify-between pl-2">
                <span className="text-xs font-bold text-slate-400">Grupo #{index + 1}</span>
                <span className="font-mono text-xs text-slate-500 font-semibold">{group.score} pts</span>
              </div>

              <div className="pl-2 space-y-2">
                <div>
                  <label htmlFor={`group-name-${group.id}`} className="text-[11px] text-slate-400 font-medium block mb-1">
                    Nombre del grupo:
                  </label>
                  <input
                    id={`group-name-${group.id}`}
                    type="text"
                    value={group.name}
                    onChange={(e) => handleNameChange(group.id, e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <span className="text-[11px] text-slate-400 font-medium block mb-1.5">
                    Color representativo:
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={group.color}
                      onChange={(e) => handleColorChange(group.id, e.target.value)}
                      className="w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer"
                      title="Elegir color personalizado"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {DEFAULT_GROUP_COLORS.slice(0, 6).map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => handleColorChange(group.id, color)}
                          className="w-5 h-5 rounded-full border border-white/20 transition-transform hover:scale-125 cursor-pointer"
                          style={{ backgroundColor: color }}
                          title={`Seleccionar color ${color}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* OBS Studio & System Integration Info */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="font-bold text-white flex items-center gap-2">
              <span>📺</span> Parámetros para OBS Studio
            </h3>
            <Badge variant="info">Proyección</Badge>
          </div>
          <div className="space-y-3 text-xs text-slate-300">
            <p>
              La ruta <code className="text-indigo-400 bg-slate-800 px-1.5 py-0.5 rounded">/display</code> está optimizada como <strong>Fuente de Navegador (Browser Source)</strong> o captura de ventana en OBS Studio.
            </p>
            <ul className="list-disc pl-4 space-y-1.5 text-slate-400">
              <li>Resolución sugerida: 1920x1080 (16:9).</li>
              <li>Fondo oscuro de alto contraste apto para proyectores de alto brillo.</li>
              <li>Actualizaciones de posición y empates fluidas mediante Framer Motion.</li>
            </ul>
          </div>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="font-bold text-white flex items-center gap-2">
              <span>🛡️</span> Roles del Sistema
            </h3>
            <Badge variant="default">4 Roles</Badge>
          </div>
          <ul className="space-y-2 text-xs">
            {USER_ROLES.map((role) => (
              <li
                key={role}
                className="flex items-center justify-between p-2 rounded-lg bg-slate-800/40 border border-slate-800"
              >
                <span className="font-semibold text-slate-200">{role}</span>
                <span className="text-slate-400">
                  {role === 'Superadmin'
                    ? 'Acceso total y configuración'
                    : role === 'Admin'
                    ? 'Gestión de puntos y auditoría'
                    : role === 'Helper'
                    ? 'Asignación ágil en juegos'
                    : 'Modo lectura de proyección'}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
};
