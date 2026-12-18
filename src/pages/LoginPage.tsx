import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Card, Button, Badge } from '@/components/common';
import { useAuth } from '@/hooks';
import { shouldRedirectAuthenticatedFromLogin } from '@/services/supabase';

interface LocationState {
  from?: string;
}

export const LoginPage: React.FC = () => {
  const { signIn, isConfigured, isLoading, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const redirectTo =
    (location.state as LocationState | null)?.from &&
    (location.state as LocationState).from !== '/login'
      ? (location.state as LocationState).from!
      : '/admin';

  useEffect(() => {
    if (shouldRedirectAuthenticatedFromLogin({ isConfigured, isLoading, isAuthenticated })) {
      navigate(redirectTo, { replace: true });
    }
  }, [isConfigured, isLoading, isAuthenticated, navigate, redirectTo]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Ingresa tu correo electrónico.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    const { error: signInError } = await signIn(trimmedEmail, password);
    setSubmitting(false);

    if (signInError) {
      setError(signInError.message);
      return;
    }

    navigate(redirectTo, { replace: true });
  };

  if (!isConfigured) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <Card className="max-w-xl w-full space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-xl font-black text-white">Supabase no está configurado</h1>
            <Badge variant="warning">Modo demo</Badge>
          </div>
          <p className="text-sm text-slate-400">
            La aplicación sigue funcionando con datos ficticios. Para activar autenticación y base
            de datos real, pega tus credenciales en el archivo{' '}
            <code className="text-indigo-300 bg-slate-800 px-1.5 py-0.5 rounded">.env.local</code>{' '}
            en la raíz del proyecto:
          </p>
          <pre className="text-xs bg-slate-950 border border-slate-800 rounded-xl p-4 overflow-x-auto text-slate-300">
{`VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu_anon_o_publishable_key`}
          </pre>
          <ul className="text-xs text-slate-400 list-disc pl-5 space-y-1.5">
            <li>Usa solo la clave pública (<code>anon</code> / <code>publishable</code>).</li>
            <li>Nunca pegues la <code>service_role</code> ni la Database Password.</li>
            <li>Reinicia <code>npm run dev</code> después de guardar.</li>
            <li>Aplica <code>supabase/schema.sql</code> y <code>supabase/seed.sql</code> en el SQL Editor.</li>
          </ul>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link to="/admin">
              <Button variant="secondary" size="sm">Entrar en modo demo</Button>
            </Link>
            <Link to="/">
              <Button variant="outline" size="sm">Volver al inicio</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <Card className="max-w-md w-full space-y-6">
        <div className="space-y-1.5 text-center">
          <div className="w-10 h-10 mx-auto rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 p-0.5 shadow-md">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center text-base">
              ⚡
            </div>
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">Scoreboard Juvenil</h1>
          <p className="text-xs text-slate-400">
            Inicia sesión con un usuario autorizado de Supabase Auth.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-xs font-medium"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-slate-400 mb-1.5">
              Correo electrónico
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@ejemplo.com"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-slate-400 mb-1.5">
              Contraseña
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={submitting || isLoading}
          >
            {submitting || isLoading ? 'Ingresando...' : 'Iniciar sesión'}
          </Button>
        </form>

        <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-500">Las contraseñas se validan en Supabase Auth.</span>
          <Link to="/" className="text-indigo-400 hover:text-indigo-300 font-semibold">
            Inicio
          </Link>
        </div>
      </Card>
    </div>
  );
};
