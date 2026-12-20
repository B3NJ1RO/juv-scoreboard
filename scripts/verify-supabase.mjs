/**
 * Verificación de conectividad con Supabase (solo clave pública anon/publishable).
 * Uso: npm run verify:supabase
 * Requiere .env.local con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.
 * No necesita contraseña de usuario ni service_role.
 */
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

function normalizeSupabaseUrl(rawUrl) {
  return rawUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '')
    .replace(/\/+$/, '');
}

const url = process.env.VITE_SUPABASE_URL
  ? normalizeSupabaseUrl(process.env.VITE_SUPABASE_URL)
  : '';
const key = process.env.VITE_SUPABASE_ANON_KEY;

let failures = 0;

function report(name, ok, detail = '') {
  if (ok) {
    console.log(`[OK]   ${name}${detail ? ` - ${detail}` : ''}`);
  } else {
    failures += 1;
    console.log(`[FAIL] ${name}${detail ? ` - ${detail}` : ''}`);
  }
}

if (!url || !key) {
  console.error(
    '[FAIL] Faltan variables. Comprueba .env.local (VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY).'
  );
  process.exit(1);
}

if (key.trim().startsWith('sb_secret_')) {
  console.error(
    '[FAIL] La clave parece ser sb_secret_... (secreta). Usa solo la publishable/anon key.'
  );
  process.exit(1);
}

report('Variables de entorno presentes', true, url);

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  // 1. Data API + lectura pública (RLS permite SELECT a anon)
  const { data: competitions, error: compError } = await supabase
    .from('competitions')
    .select('id, name, status')
    .eq('status', 'active')
    .limit(1);

  report(
    'Data API responde y anon puede leer competitions',
    !compError && Array.isArray(competitions),
    compError ? compError.message : `${competitions?.length ?? 0} competencia(s) activa(s)`
  );

  if (compError || !competitions || competitions.length === 0) {
    console.log(
      '       Pista: aplica supabase/schema.sql y supabase/seed.sql en el SQL Editor.'
    );
    return;
  }

  const competition = competitions[0];

  // 2. Grupos semilla
  const { count: groupCount, error: groupError } = await supabase
    .from('groups')
    .select('id', { count: 'exact', head: true })
    .eq('competition_id', competition.id);

  report(
    'Grupos accesibles por anon (seed >= 6)',
    !groupError && (groupCount ?? 0) >= 6,
    groupError ? groupError.message : `${groupCount ?? 0} grupos en "${competition.name}"`
  );

  // 3. Escritura anónima bloqueada (RLS debe impedir INSERT en groups)
  const { error: anonInsertError } = await supabase.from('groups').insert({
    competition_id: competition.id,
    name: `__anon_should_fail_${Date.now()}`,
    color: '#000000',
  });

  report(
    'RLS/GRANT bloquea escritura anónima en groups',
    Boolean(anonInsertError),
    anonInsertError ? `rechazado (${anonInsertError.code ?? 'sin código'})` : 'PELIGRO: permitió INSERT anónimo'
  );

  // 4. profiles no accesible por anon
  const { data: anonProfiles, error: anonProfilesError } = await supabase
    .from('profiles')
    .select('id')
    .limit(1);

  report(
    'RLS/GRANT bloquea lectura anónima de profiles',
    Boolean(anonProfilesError) || (anonProfiles?.length ?? 0) === 0,
    anonProfilesError ? `rechazado (${anonProfilesError.code ?? 'sin código'})` : '0 filas visibles'
  );

  // 4b. Etapa 7: lectura pública de publicaciones y bloqueo de escritura anónima
  const { error: publicationsReadError } = await supabase
    .from('competition_result_publications')
    .select('id, publication_number')
    .limit(1);

  if (publicationsReadError) {
    console.log(
      `[WARN] Publicación inmutable (Etapa 7) no verificada - ${publicationsReadError.message}. Aplica supabase/migrations/20261219000006_competition_results_publication.sql.`
    );
  } else {
    report('Anon puede leer publicaciones oficiales (Etapa 7)', true);
    const { error: anonPublicationInsertError } = await supabase
      .from('competition_result_publications')
      .insert({
        competition_id: competition.id,
        publication_number: 2147483647,
        results_count: 0,
      });
    report(
      'RLS/GRANT bloquea escritura anónima en publicaciones',
      Boolean(anonPublicationInsertError),
      anonPublicationInsertError
        ? `rechazado (${anonPublicationInsertError.code ?? 'sin código'})`
        : 'PELIGRO: permitió INSERT anónimo'
    );
  }

  // 4c. Etapa 7.5: ronda de puntuación, estado compartido de proyección y RPC pública
  const stage75Checks = [];

  const { error: epochReadError } = await supabase
    .from('competitions')
    .select('id, score_epoch')
    .eq('id', competition.id)
    .maybeSingle();
  stage75Checks.push([
    'competitions.score_epoch disponible (Etapa 7.5)',
    !epochReadError,
    epochReadError?.message,
  ]);

  const { error: movementEpochReadError } = await supabase
    .from('score_movements')
    .select('id, score_epoch')
    .eq('competition_id', competition.id)
    .limit(1);
  stage75Checks.push([
    'score_movements.score_epoch disponible (Etapa 7.5)',
    !movementEpochReadError,
    movementEpochReadError?.message,
  ]);

  const { error: displayStateReadError } = await supabase
    .from('competition_display_state')
    .select('competition_id, scene, timer_status, timer_sequence')
    .limit(1);
  stage75Checks.push([
    'Anon puede leer competition_display_state (Etapa 7.5)',
    !displayStateReadError,
    displayStateReadError?.message,
  ]);

  if (!displayStateReadError) {
    const { error: anonDisplayWriteError } = await supabase
      .from('competition_display_state')
      .update({ scene: 'ceremony' })
      .eq('competition_id', competition.id);
    stage75Checks.push([
      'RLS/GRANT bloquea escritura anónima en competition_display_state',
      Boolean(anonDisplayWriteError),
      anonDisplayWriteError
        ? `rechazado (${anonDisplayWriteError.code ?? 'sin código'})`
        : 'PELIGRO: permitió UPDATE anónimo',
    ]);
  }

  const { data: controlState, error: controlStateError } = await supabase.rpc(
    'get_display_control_state',
    { p_competition_id: competition.id }
  );
  stage75Checks.push([
    'RPC get_display_control_state responde con hora del servidor',
    !controlStateError &&
      Array.isArray(controlState) &&
      controlState.length > 0 &&
      Boolean(controlState[0]?.server_now),
    controlStateError?.message,
  ]);

  const { error: resetsReadError } = await supabase
    .from('competition_score_resets')
    .select('id')
    .limit(1);
  stage75Checks.push([
    'RLS/GRANT bloquea lectura anónima de competition_score_resets',
    Boolean(resetsReadError),
    resetsReadError ? `rechazado (${resetsReadError.code ?? 'sin código'})` : 'PELIGRO: accesible por anon',
  ]);

  const { error: timerActionAnonError } = await supabase.rpc(
    'admin_timer_action',
    { p_competition_id: competition.id, p_action: 'stop' }
  );
  stage75Checks.push([
    'RPC admin_timer_action bloqueada para anon',
    Boolean(timerActionAnonError),
    timerActionAnonError
      ? `rechazado (${timerActionAnonError.code ?? 'sin código'})`
      : 'PELIGRO: ejecutada por anon',
  ]);

  for (const [name, ok, detail] of stage75Checks) {
    if (ok) {
      console.log(`[OK]   ${name}${detail ? ` - ${detail}` : ''}`);
    } else {
      console.log(
        `[WARN] ${name} no verificada${detail ? ` - ${detail}` : ''}. Aplica supabase/migrations/20261219000007_display_control_timer_reset.sql.`
      );
    }
  }

  // 4c. Etapa 8: columnas de idempotencia y RPCs con clave de cliente.
  const offlineChecks = [];

  const {
    data: offlineColumns,
    error: offlineColumnsError,
  } = await supabase
    .from('score_movements')
    .select(
      'id, client_operation_id, undo_client_operation_id'
    )
    .limit(1);
  offlineChecks.push([
    'score_movements admite client_operation_id / undo_client_operation_id (Etapa 8)',
    !offlineColumnsError,
    offlineColumnsError?.message,
  ]);

  const anonRecordScoreError = await supabase.rpc('admin_record_score', {
    p_group_id: '00000000-0000-0000-0000-000000000000',
    p_points: 1,
    p_operation_type: 'quick',
    p_reason: null,
    p_client_operation_id: '00000000-0000-0000-0000-000000000001',
  });
  offlineChecks.push([
    'RPC admin_record_score con clave de idempotencia existe y está bloqueada para anon',
    Boolean(anonRecordScoreError) &&
      anonRecordScoreError.code !== 'PGRST202',
    anonRecordScoreError.code === 'PGRST202'
      ? 'función inexistente (migración 010 pendiente)'
      : anonRecordScoreError
        ? `rechazado (${anonRecordScoreError.code ?? 'sin código'})`
        : 'PELIGRO: ejecutada por anon',
  ]);

  const anonRecordBulkError = await supabase.rpc('admin_record_bulk_score', {
    p_competition_id: competition.id,
    p_points: 1,
    p_reason: null,
    p_client_operation_id: '00000000-0000-0000-0000-000000000002',
  });
  offlineChecks.push([
    'RPC admin_record_bulk_score con clave de idempotencia existe y está bloqueada para anon',
    Boolean(anonRecordBulkError) &&
      anonRecordBulkError.code !== 'PGRST202',
    anonRecordBulkError.code === 'PGRST202'
      ? 'función inexistente (migración 010 pendiente)'
      : anonRecordBulkError
        ? `rechazado (${anonRecordBulkError.code ?? 'sin código'})`
        : 'PELIGRO: ejecutada por anon',
  ]);

  const anonUndoError = await supabase.rpc('admin_undo_score_movement', {
    p_movement_id: '00000000-0000-0000-0000-000000000003',
    p_client_operation_id: '00000000-0000-0000-0000-000000000004',
  });
  offlineChecks.push([
    'RPC admin_undo_score_movement con clave de idempotencia existe y está bloqueada para anon',
    Boolean(anonUndoError) && anonUndoError.code !== 'PGRST202',
    anonUndoError.code === 'PGRST202'
      ? 'función inexistente (migración 010 pendiente)'
      : anonUndoError
        ? `rechazado (${anonUndoError.code ?? 'sin código'})`
        : 'PELIGRO: ejecutada por anon',
  ]);

  for (const [name, ok, detail] of offlineChecks) {
    if (ok) {
      console.log(`[OK]   ${name}${detail ? ` - ${detail}` : ''}`);
    } else {
      console.log(
        `[WARN] ${name} no verificada${detail ? ` - ${detail}` : ''}. Aplica supabase/migrations/20261221000010_offline_idempotency.sql.`
      );
    }
  }

  // 4d. Tutti Frutti: verificación de migraciones 008 y 009 con clave anónima
  const tuttiFruttiChecks = [];

  const {
    data: tuttiDisplayState,
    error: tuttiDisplayError,
  } = await supabase.rpc('get_tutti_frutti_display_state', {
    p_competition_id: competition.id,
  });
  tuttiFruttiChecks.push([
    'RPC get_tutti_frutti_display_state responde (Tutti Frutti)',
    !tuttiDisplayError &&
      tuttiDisplayState !== null &&
      typeof tuttiDisplayState === 'object' &&
      Boolean(tuttiDisplayState.serverNow),
    tuttiDisplayError?.message,
  ]);

  const { error: tuttiSectionsReadError } = await supabase
    .from('tutti_frutti_sections')
    .select('id')
    .limit(1);
  tuttiFruttiChecks.push([
    'RLS/GRANT bloquea lectura anónima de tutti_frutti_sections',
    tuttiSectionsReadError?.code === '42501',
    tuttiSectionsReadError
      ? `rechazado (${tuttiSectionsReadError.code ?? 'sin código'})`
      : 'PELIGRO: accesible por anon',
  ]);

  const { error: tuttiAdminError } = await supabase.rpc(
    'admin_get_tutti_frutti_state',
    { p_competition_id: competition.id }
  );
  tuttiFruttiChecks.push([
    'RPC admin_get_tutti_frutti_state bloqueada para anon',
    Boolean(tuttiAdminError) && tuttiAdminError?.code !== 'PGRST202',
    tuttiAdminError?.code === 'PGRST202'
      ? 'función inexistente (migración 009 pendiente)'
      : tuttiAdminError
        ? `rechazado (${tuttiAdminError.code ?? 'sin código'})`
        : 'PELIGRO: ejecutada por anon',
  ]);

  const { error: tuttiBeginError } = await supabase.rpc(
    'admin_begin_tutti_frutti_round',
    { p_round_id: '00000000-0000-0000-0000-000000000000' }
  );
  tuttiFruttiChecks.push([
    'RPC admin_begin_tutti_frutti_round bloqueada para anon',
    Boolean(tuttiBeginError) && tuttiBeginError?.code !== 'PGRST202',
    tuttiBeginError?.code === 'PGRST202'
      ? 'función inexistente (migración 009 pendiente)'
      : tuttiBeginError
        ? `rechazado (${tuttiBeginError.code ?? 'sin código'})`
        : 'PELIGRO: ejecutada por anon',
  ]);

  const { error: tuttiReviewGroupError } = await supabase.rpc(
    'admin_set_tutti_frutti_review_group',
    {
      p_round_id: '00000000-0000-0000-0000-000000000000',
      p_group_id: '00000000-0000-0000-0000-000000000000',
    }
  );
  tuttiFruttiChecks.push([
    'RPC admin_set_tutti_frutti_review_group bloqueada para anon',
    Boolean(tuttiReviewGroupError) && tuttiReviewGroupError?.code !== 'PGRST202',
    tuttiReviewGroupError?.code === 'PGRST202'
      ? 'función inexistente (migración 009 pendiente)'
      : tuttiReviewGroupError
        ? `rechazado (${tuttiReviewGroupError.code ?? 'sin código'})`
        : 'PELIGRO: ejecutada por anon',
  ]);

  const { error: clearHistoryError } = await supabase.rpc(
    'admin_clear_score_movements',
    { p_competition_id: competition.id }
  );
  tuttiFruttiChecks.push([
    'RPC admin_clear_score_movements bloqueada para anon (solo Superadmin)',
    Boolean(clearHistoryError) && clearHistoryError?.code !== 'PGRST202',
    clearHistoryError?.code === 'PGRST202'
      ? 'función inexistente (migración 008 pendiente)'
      : clearHistoryError
        ? `rechazado (${clearHistoryError.code ?? 'sin código'})`
        : 'PELIGRO: ejecutada por anon',
  ]);

  for (const [name, ok, detail] of tuttiFruttiChecks) {
    if (ok) {
      console.log(`[OK]   ${name}${detail ? ` - ${detail}` : ''}`);
    } else {
      console.log(
        `[WARN] ${name} no verificada${detail ? ` - ${detail}` : ''}. Aplica supabase/migrations/20261219000008_clear_score_movements.sql y supabase/migrations/20261220000009_tutti_frutti_module.sql.`
      );
    }
  }

  if (!existsSync(new URL('../supabase/functions/admin-manage-users/index.ts', import.meta.url))) {
    console.log(
      '[WARN] Falta la Edge Function admin-manage-users en el repositorio.'
    );
  } else {
    console.log(
      '[WARN] Edge Function admin-manage-users: verifica su despliegue con `supabase functions deploy admin-manage-users` (no comprobable con clave anónima).'
    );
  }

  // 5. Realtime: suscripción al canal de la competencia
  const realtimeOk = await new Promise((resolve) => {
    let settled = false;
    let timer;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };

    supabase
      .channel(`verify-${competition.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'groups',
          filter: `competition_id=eq.${competition.id}`,
        },
        () => {}
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') finish(true);
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') finish(false);
      });

    timer = setTimeout(() => finish(false), 8000);
  });

  report('Realtime WebSocket conecta y se suscribe a groups', realtimeOk);

  // 6. Auth responde (sin sesión)
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  report(
    'Auth API responde (sin sesión activa en script)',
    !sessionError && sessionData.session === null,
    sessionError ? sessionError.message : 'ok'
  );

  console.log('');
  if (failures === 0) {
    console.log('RESULTADO: Supabase listo. Puedes iniciar sesión en http://localhost:3000/login');
  } else {
    console.log(`RESULTADO: ${failures} comprobación(es) fallida(s). Revisa los pasos anteriores.`);
  }
}

async function shutdown() {
  try {
    await supabase.removeAllChannels();
    supabase.realtime.disconnect();
  } catch (err) {
    console.error(
      'Advertencia al cerrar la conexión Realtime:',
      err instanceof Error ? err.message : err
    );
  } finally {
    process.exitCode = failures === 0 ? 0 : 1;
  }
}

main()
  .catch((err) => {
    failures += 1;
    console.error('[FAIL] Error inesperado:', err instanceof Error ? err.message : err);
  })
  .finally(shutdown);
