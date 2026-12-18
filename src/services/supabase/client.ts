import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

/**
 * Acepta la URL del proyecto con o sin el sufijo `/rest/v1/`, ya que algunos
 * paneles de Supabase muestran la Data API URL con ese path.
 */
export function normalizeSupabaseUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '')
    .replace(/\/+$/, '');
}

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseUrl = rawSupabaseUrl ? normalizeSupabaseUrl(rawSupabaseUrl) : rawSupabaseUrl;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * Validador de seguridad en tiempo de ejecución:
 * Garantiza de forma estricta que NUNCA se configure ni exponga la service_role key en el frontend.
 */
function validateAnonKey(key: string | undefined): void {
  if (!key) return;

  if (key.trim().startsWith('sb_secret_')) {
    throw new Error(
      'CRITICAL SECURITY ERROR: Se ha detectado una clave secreta (sb_secret_...) en el frontend. ' +
      'NUNCA debe incluirse en la aplicación cliente. Usa exclusivamente la publishable/anon key.'
    );
  }

  // Comprobar si la clave parece tener rol de servicio
  try {
    const parts = key.split('.');
    if (parts.length === 3 && typeof atob === 'function') {
      const payload = JSON.parse(atob(parts[1] ?? ''));
      if (payload.role === 'service_role') {
        throw new Error(
          'CRITICAL SECURITY ERROR: Se ha detectado una "service_role" key en el frontend. ' +
          'Esta clave tiene privilegios totales y NUNCA debe incluirse en la aplicación cliente. ' +
          'Usa exclusivamente la "anon" public key.'
        );
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('CRITICAL SECURITY ERROR')) {
      throw err;
    }
    // Ignorar errores de parsing en keys de formato mock/test
  }
}

validateAnonKey(supabaseAnonKey);

/**
 * Indica si Supabase cuenta con credenciales válidas en las variables de entorno.
 */
export function isSupabaseConfigured(): boolean {
  return (
    typeof supabaseUrl === 'string' &&
    supabaseUrl.trim().length > 0 &&
    typeof supabaseAnonKey === 'string' &&
    supabaseAnonKey.trim().length > 0 &&
    !supabaseUrl.includes('your-project-id')
  );
}

let cachedClient: SupabaseClient<Database> | null = null;

/**
 * Devuelve la instancia singleton del cliente Supabase fuertemente tipado.
 */
export function getSupabaseClient(): SupabaseClient<Database> {
  if (cachedClient) {
    return cachedClient;
  }

  const url = isSupabaseConfigured() ? supabaseUrl! : 'https://placeholder.supabase.co';
  const key = isSupabaseConfigured() ? supabaseAnonKey! : 'placeholder-anon-key';

  cachedClient = createClient<Database>(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });

  return cachedClient;
}

/** Instancia singleton exportada directamente para conveniencia */
export const supabase = getSupabaseClient();
