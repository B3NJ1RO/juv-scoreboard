import type { Session, User as SupabaseAuthUser } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from './client';
import type { AuthUser, ProfileRow, UserRole } from '@/types';
import { canAssignRole } from './permissions';

export class AuthService {
  /**
   * Inicia sesión con correo y contraseña.
   * Las contraseñas NUNCA se almacenan en claro en la app; se envían a Supabase Auth
   * mediante canal seguro HTTPS para hashing bcrypt/argon2 en el servidor PostgreSQL.
   */
  async signIn(email: string, password?: string): Promise<{ session: Session | null; user: SupabaseAuthUser | null; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return {
        session: null,
        user: null,
        error: new Error('Supabase no está configurado. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.'),
      };
    }

    const client = getSupabaseClient();

    if (password) {
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      return { session: data.session, user: data.user, error: error ? new Error(error.message) : null };
    }

    // Magic link / OTP si no se ingresa contraseña
    const { data, error } = await client.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });

    return { session: null, user: data.user, error: error ? new Error(error.message) : null };
  }

  /**
   * Cierra la sesión activa.
   */
  async signOut(): Promise<{ error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { error: null };
    }

    const client = getSupabaseClient();
    const { error } = await client.auth.signOut();
    return { error: error ? new Error(error.message) : null };
  }

  /**
   * Obtiene la sesión activa actual.
   */
  async getSession(): Promise<Session | null> {
    if (!isSupabaseConfigured()) return null;
    const client = getSupabaseClient();
    const { data } = await client.auth.getSession();
    return data.session;
  }

  /**
   * Obtiene el perfil de la tabla `profiles` para el usuario indicado.
   */
  async getProfile(userId: string): Promise<ProfileRow | null> {
    if (!isSupabaseConfigured()) return null;
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return data as ProfileRow;
  }

  /**
   * Transforma un SupabaseAuthUser y su ProfileRow en la entidad unificada AuthUser.
   */
  toAuthUser(authUser: SupabaseAuthUser, profile: ProfileRow | null): AuthUser {
    return {
      id: authUser.id,
      email: authUser.email ?? profile?.email ?? '',
      role: profile?.role ?? 'Observer',
      fullName: profile?.full_name ?? authUser.user_metadata?.full_name ?? 'Usuario',
      isActive: profile?.is_active ?? true,
    };
  }

  /**
   * Actualiza el perfil de un usuario (campos seguros: nombre completo).
   * Un usuario no puede alterar su propio rol a través de este método.
   */
  async updateProfile(userId: string, data: { full_name?: string }): Promise<{ error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { error } = await client
      .from('profiles')
      .update({
        full_name: data.full_name,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    return { error: error ? new Error(error.message) : null };
  }

  /**
   * Modifica el rol de un usuario.
   * PROTECCIÓN ESTRICTA:
   * Valida en capa de aplicación que el actor sea Superadmin Y no se degrade a sí mismo.
   * Adicionalmente, el trigger en PostgreSQL trg_profile_role_protection y las RLS
   * rechazan la transacción si no proviene de un Superadmin.
   */
  async updateUserRole(
    actorRole: UserRole,
    actorUserId: string,
    targetUserId: string,
    newRole: UserRole
  ): Promise<{ success: boolean; error: Error | null }> {
    const validation = canAssignRole(actorRole, actorUserId, targetUserId, newRole);
    if (!validation.allowed) {
      return { success: false, error: new Error(validation.reason) };
    }

    if (!isSupabaseConfigured()) {
      return { success: false, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { error } = await client
      .from('profiles')
      .update({
        role: newRole,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetUserId);

    if (error) {
      return { success: false, error: new Error(error.message) };
    }

    return { success: true, error: null };
  }

  /**
   * Suscribe a cambios en el estado de autenticación.
   */
  onAuthStateChange(callback: (event: string, session: Session | null) => void) {
    if (!isSupabaseConfigured()) {
      return { unsubscribe: () => {} };
    }

    const client = getSupabaseClient();
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      callback(event, session);
    });

    return {
      unsubscribe: () => subscription.unsubscribe(),
    };
  }
}

export const authService = new AuthService();
