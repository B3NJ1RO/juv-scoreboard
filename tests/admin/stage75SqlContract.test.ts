import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/20261219000007_display_control_timer_reset.sql'
);
const schemaPath = resolve(process.cwd(), 'supabase/schema.sql');
const edgeFunctionPath = resolve(
  process.cwd(),
  'supabase/functions/admin-manage-users/index.ts'
);
const migrationSql = readFileSync(migrationPath, 'utf8');
const schemaSql = readFileSync(schemaPath, 'utf8');
const edgeFunctionSource = readFileSync(edgeFunctionPath, 'utf8');

describe('Contrato SQL Etapa 7.5 - control de proyección y contador', () => {
  it('añade épocas de puntuación, auditoría de reinicios y estado compartido', () => {
    [migrationSql, schemaSql].forEach((sql) => {
      expect(sql).toContain(
        'ADD COLUMN IF NOT EXISTS score_epoch INT NOT NULL DEFAULT 0'
      );
      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS public.competition_score_resets'
      );
      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS public.competition_display_state'
      );
      expect(sql).toContain('ceremony_publication_id UUID');
      expect(sql).toContain('timer_ends_at TIMESTAMPTZ');
      expect(sql).toContain('timer_show_minutes BOOLEAN');
      expect(sql).toContain('timer_sequence BIGINT');
      expect(sql).toContain('timer_last_action TEXT');
      expect(sql).toContain(
        'CONSTRAINT uq_competition_reset_epoch UNIQUE (competition_id, epoch_number)'
      );
    });
  });

  it('define RPCs para reiniciar, reordenar grupos, escena, contador y borrar versiones', () => {
    const functions = [
      'admin_reset_scores',
      'admin_reorder_groups',
      'admin_set_display_scene',
      'admin_timer_action',
      'admin_delete_competition_result_publication',
      'get_display_control_state',
    ];
    [migrationSql, schemaSql].forEach((sql) => {
      functions.forEach((name) => {
        expect(sql).toContain(`FUNCTION public.${name}`);
      });
    });
  });

  it('reinicia puntuaciones conservando auditoría e incrementando la ronda', () => {
    expect(migrationSql).toContain('UPDATE public.competitions');
    expect(migrationSql).toContain('SET score_epoch = score_epoch + 1');
    expect(migrationSql).toContain('SET score = 0');
    expect(migrationSql).toContain('INSERT INTO public.competition_score_resets');
    expect(migrationSql).toContain('previous_score_sum');
    expect(migrationSql).toContain(
      "ARRAY['Superadmin', 'Admin']::public.user_role[]"
    );
  });

  it('restringe el borrado de versiones a Superadmin con bypass transaccional controlado', () => {
    expect(migrationSql).toContain(
      'FUNCTION public.prevent_published_results_mutation()'
    );
    expect(migrationSql).toContain(
      "current_setting('app.allow_publication_delete', true) = 'on'"
    );
    expect(migrationSql).toContain('AND public.is_superadmin()');
    expect(migrationSql).toMatch(
      /admin_delete_competition_result_publication[\s\S]*ARRAY\['Superadmin'\]::public\.user_role\[\]/
    );
    expect(migrationSql).toContain("PERFORM set_config('app.allow_publication_delete', 'on', true)");
    expect(migrationSql).toContain('ceremony_publication_id = NULL');
  });

  it('protege al menos un Superadmin activo mediante triggers', () => {
    expect(migrationSql).toContain(
      'FUNCTION public.enforce_profile_role_protection()'
    );
    expect(migrationSql).toContain(
      'FUNCTION public.enforce_profile_delete_protection()'
    );
    expect(migrationSql).toContain(
      'Debe permanecer al menos un Superadmin activo en el sistema.'
    );
    expect(migrationSql).toContain('trg_profile_role_protection');
    expect(migrationSql).toContain('trg_profile_delete_protection');
  });

  it('calcula el contador con hora del servidor y soporta +30 s en marcha o pausa', () => {
    expect(migrationSql).toContain("p_action = 'start'");
    expect(migrationSql).toContain("p_action = 'pause'");
    expect(migrationSql).toContain("p_action = 'resume'");
    expect(migrationSql).toContain("p_action = 'stop'");
    expect(migrationSql).toContain("p_action = 'add_30'");
    expect(migrationSql).toContain('timer_ends_at = v_now + make_interval');
    expect(migrationSql).toContain('v_remaining + 30');
    expect(migrationSql).toContain('timezone(\'utc\'::text, now())');
  });

  it('expone solo lectura pública del estado display y ejecución RPC autenticada', () => {
    [migrationSql, schemaSql].forEach((sql) => {
      expect(sql).toContain(
        'GRANT SELECT ON TABLE public.competition_display_state TO anon, authenticated;'
      );
      expect(sql).toContain(
        'REVOKE ALL ON TABLE public.competition_display_state FROM anon, authenticated;'
      );
      expect(sql).toContain('GRANT SELECT ON TABLE public.competition_score_resets TO authenticated;');
      expect(sql).toContain(
        'GRANT EXECUTE ON FUNCTION public.get_display_control_state(UUID) TO anon, authenticated;'
      );
      expect(sql).toContain(
        'REVOKE ALL ON FUNCTION public.admin_set_display_scene(UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;'
      );
      expect(sql).toContain(
        'GRANT EXECUTE ON FUNCTION public.admin_set_display_scene(UUID, TEXT, UUID) TO authenticated;'
      );
      expect(sql).toContain(
        'GRANT EXECUTE ON FUNCTION public.admin_timer_action(UUID, TEXT, INTEGER, INTEGER) TO authenticated;'
      );
      expect(sql).toContain(
        'GRANT EXECUTE ON FUNCTION public.admin_delete_competition_result_publication(UUID) TO authenticated;'
      );
    });
    expect(schemaSql).toContain(
      "ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_display_state;"
    );
  });

  it('incluye la Edge Function admin-manage-users con verificación de Superadmin', () => {
    expect(existsSync(edgeFunctionPath)).toBe(true);
    expect(edgeFunctionSource).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(edgeFunctionSource).toContain("from('profiles')");
    expect(edgeFunctionSource).toContain("callerProfile.role !== 'Superadmin'");
    expect(edgeFunctionSource).toContain('auth.admin.createUser');
    expect(edgeFunctionSource).toContain("action === 'update-role'");
    expect(edgeFunctionSource).toContain("action === 'set-active'");
    expect(edgeFunctionSource).toContain('Debe permanecer al menos un Superadmin activo.');
  });
});
