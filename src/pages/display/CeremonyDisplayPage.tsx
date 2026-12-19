import React from 'react';
import { Navigate } from 'react-router-dom';

/**
 * La ceremonia quedó embebida en `/display` y se activa desde el control
 * compartido. Cualquier acceso directo a la ruta histórica vuelve al marcador.
 */
export const CeremonyDisplayPage: React.FC = () => {
  return <Navigate to="/display" replace />;
};
