import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/common';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center">
      <div className="space-y-4 max-w-md">
        <h1 className="text-7xl font-black text-indigo-500">404</h1>
        <h2 className="text-2xl font-bold">Página no encontrada</h2>
        <p className="text-slate-400 text-sm">
          La ruta a la que intentas acceder no existe en el sistema Scoreboard Juvenil.
        </p>
        <div className="pt-4 flex justify-center gap-3">
          <Link to="/">
            <Button variant="primary">Ir al Inicio</Button>
          </Link>
          <Link to="/admin">
            <Button variant="secondary">Ir a /admin</Button>
          </Link>
        </div>
      </div>
    </div>
  );
};
