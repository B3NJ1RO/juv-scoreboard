// Edge Function: admin-manage-users
// Gestión segura de cuentas privilegiadas (crear usuario, cambiar rol y
// activar/desactivar). Solo un Superadmin activo puede invocarla.
// La service_role se usa exclusivamente en el servidor (variable de entorno
// inyectada por Supabase Functions); nunca se expone al cliente.

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_ROLES = ['Superadmin', 'Admin', 'Helper', 'Observer'] as const;
const CREATE_ROLES = ['Superadmin', 'Admin', 'Helper'] as const;

type UserRole = (typeof ALLOWED_ROLES)[number];

interface ActionBody {
  action?: 'create' | 'update-role' | 'set-active';
  email?: string;
  password?: string;
  fullName?: string;
  role?: UserRole;
  userId?: string;
  isActive?: boolean;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      { error: 'La función no tiene configurada la conexión de servidor.' },
      500
    );
  }

  const authorization = req.headers.get('Authorization') ?? '';
  const token = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return jsonResponse({ error: 'Falta el token de sesión.' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Verificar el usuario autenticado con su propio JWT.
  const { data: authData, error: authError } =
    await adminClient.auth.getUser(token);
  if (authError || !authData.user) {
    return jsonResponse({ error: 'Sesión inválida o expirada.' }, 401);
  }

  // 2. Verificar que su perfil sea Superadmin activo.
  const { data: callerProfile, error: callerError } = await adminClient
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (callerError) {
    return jsonResponse({ error: callerError.message }, 500);
  }
  if (
    !callerProfile ||
    callerProfile.role !== 'Superadmin' ||
    !callerProfile.is_active
  ) {
    return jsonResponse(
      { error: 'Acceso denegado: solo un Superadmin activo puede gestionar usuarios.' },
      403
    );
  }

  let body: ActionBody;
  try {
    body = (await req.json()) as ActionBody;
  } catch {
    return jsonResponse({ error: 'Cuerpo de solicitud inválido.' }, 400);
  }

  const action = body.action;

  async function countOtherActiveSuperadmins(excludedUserId: string): Promise<number> {
    const { data, error } = await adminClient
      .from('profiles')
      .select('id')
      .eq('role', 'Superadmin')
      .eq('is_active', true)
      .neq('id', excludedUserId);
    if (error) throw new Error(error.message);
    return (data ?? []).length;
  }

  try {
    if (action === 'create') {
      const email = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const fullName = (body.fullName ?? '').trim();
      const role = body.role ?? 'Helper';

      if (!isValidEmail(email)) {
        return jsonResponse({ error: 'Ingresa un correo electrónico válido.' }, 400);
      }
      if (password.length < 8) {
        return jsonResponse(
          { error: 'La contraseña debe tener al menos 8 caracteres.' },
          400
        );
      }
      if (!CREATE_ROLES.includes(role as (typeof CREATE_ROLES)[number])) {
        return jsonResponse(
          { error: 'El rol debe ser Helper, Admin o Superadmin.' },
          400
        );
      }
      if (fullName.length > 120) {
        return jsonResponse(
          { error: 'El nombre no puede superar 120 caracteres.' },
          400
        );
      }

      const { data: created, error: createError } =
        await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName || email },
        });

      if (createError || !created.user) {
        return jsonResponse(
          { error: createError?.message ?? 'No se pudo crear el usuario.' },
          400
        );
      }

      const { data: profile, error: profileError } = await adminClient
        .from('profiles')
        .upsert(
          {
            id: created.user.id,
            email,
            full_name: fullName || email,
            role,
            is_active: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();

      if (profileError) {
        // Revertir el alta de Auth si falla el perfil.
        await adminClient.auth.admin.deleteUser(created.user.id);
        return jsonResponse({ error: profileError.message }, 500);
      }

      return jsonResponse({ user: profile }, 201);
    }

    if (action === 'update-role') {
      const userId = (body.userId ?? '').trim();
      const role = body.role;
      if (!userId) {
        return jsonResponse({ error: 'Falta el identificador del usuario.' }, 400);
      }
      if (!role || !ALLOWED_ROLES.includes(role)) {
        return jsonResponse({ error: 'Rol no válido.' }, 400);
      }
      if (userId === authData.user.id && role !== 'Superadmin') {
        return jsonResponse(
          { error: 'No puedes revocar tus propios privilegios de Superadmin.' },
          400
        );
      }

      const { data: target, error: targetError } = await adminClient
        .from('profiles')
        .select('id, role, is_active')
        .eq('id', userId)
        .maybeSingle();
      if (targetError) throw targetError;
      if (!target) {
        return jsonResponse({ error: 'El usuario indicado no existe.' }, 404);
      }

      if (
        target.role === 'Superadmin' &&
        target.is_active &&
        role !== 'Superadmin' &&
        (await countOtherActiveSuperadmins(userId)) === 0
      ) {
        return jsonResponse(
          { error: 'Debe permanecer al menos un Superadmin activo.' },
          400
        );
      }

      const { data: updated, error: updateError } = await adminClient
        .from('profiles')
        .update({ role, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select('*')
        .single();

      if (updateError) throw updateError;
      return jsonResponse({ user: updated });
    }

    if (action === 'set-active') {
      const userId = (body.userId ?? '').trim();
      const isActive = body.isActive;
      if (!userId || typeof isActive !== 'boolean') {
        return jsonResponse({ error: 'Solicitud de activación inválida.' }, 400);
      }
      if (userId === authData.user.id && !isActive) {
        return jsonResponse(
          { error: 'No puedes desactivar tu propia cuenta.' },
          400
        );
      }

      const { data: target, error: targetError } = await adminClient
        .from('profiles')
        .select('id, role, is_active')
        .eq('id', userId)
        .maybeSingle();
      if (targetError) throw targetError;
      if (!target) {
        return jsonResponse({ error: 'El usuario indicado no existe.' }, 404);
      }

      if (
        target.role === 'Superadmin' &&
        target.is_active &&
        !isActive &&
        (await countOtherActiveSuperadmins(userId)) === 0
      ) {
        return jsonResponse(
          { error: 'Debe permanecer al menos un Superadmin activo.' },
          400
        );
      }

      const { data: updated, error: updateError } = await adminClient
        .from('profiles')
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select('*')
        .single();

      if (updateError) throw updateError;

      // Bloquear/desbloquear el acceso en Supabase Auth (sin exponer service_role).
      await adminClient.auth.admin.updateUserById(userId, {
        ban_duration: isActive ? 'none' : '876000h',
      });

      return jsonResponse({ user: updated });
    }

    return jsonResponse({ error: 'Acción no reconocida.' }, 400);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Error inesperado del servidor.';
    return jsonResponse({ error: message }, 500);
  }
});
