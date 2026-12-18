import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/20261218000005_admin_scoring_rpc.sql'
);
const schemaPath = resolve(process.cwd(), 'supabase/schema.sql');
const migrationSql = readFileSync(migrationPath, 'utf8');
const schemaSql = readFileSync(schemaPath, 'utf8');

describe('Contrato SQL de administración - permisos y concurrencia', () => {
  it('define las RPC transaccionales de puntuación, reversión y grupos', () => {
    [
      'admin_record_score',
      'admin_record_bulk_score',
      'admin_undo_score_movement',
      'admin_create_group',
      'admin_update_group',
      'admin_delete_group',
    ].forEach((functionName) => {
      expect(migrationSql).toContain(`FUNCTION public.${functionName}`);
      expect(schemaSql).toContain(`FUNCTION public.${functionName}`);
    });
  });

  it('valida perfil activo y los roles permitidos dentro de PostgreSQL', () => {
    expect(migrationSql).toMatch(/FROM public\.profiles[\s\S]*is_active/);
    expect(migrationSql).toContain("ARRAY['Superadmin', 'Admin', 'Helper']::public.user_role[]");
    expect((migrationSql.match(/ARRAY\['Superadmin', 'Admin'\]::public\.user_role\[\]/g) ?? []).length)
      .toBeGreaterThanOrEqual(4);
    expect(migrationSql).toContain("USING ERRCODE = '42501'");
  });

  it('protege la reversión simultánea con bloqueo y transición condicional', () => {
    expect(migrationSql).toMatch(
      /FROM public\.score_movements\s+WHERE id = p_movement_id\s+FOR UPDATE/
    );
    expect(migrationSql).toContain('IF v_movement.undone THEN');
    expect(migrationSql).toMatch(/WHERE id = p_movement_id\s+AND undone = false/);
    expect(migrationSql).toContain('El movimiento ya fue revertido con anterioridad.');
  });

  it('serializa la gestión de grupos y aplica límites e integridad', () => {
    expect(migrationSql).toMatch(/FROM public\.competitions\s+WHERE id = p_competition_id\s+FOR UPDATE/);
    expect(migrationSql).toContain('v_count >= v_competition.max_groups');
    expect(migrationSql).toContain('v_count <= v_competition.min_groups');
    expect(migrationSql).toContain('FROM public.score_movements');
    expect(migrationSql).toContain('FROM public.competition_results');
    expect(migrationSql).toContain("USING ERRCODE = '23503'");
  });

  it('calcula el puntaje con trigger atómico y operaciones de bulk en una transacción', () => {
    expect(migrationSql).toContain("'bulk'");
    expect(migrationSql).toContain('RETURN NEXT v_movement');
    expect(schemaSql).toContain('score = score + NEW.points');
    expect(schemaSql).toContain('score = score - NEW.points');
  });

  it('revoca DML directo y solo concede ejecución RPC a authenticated', () => {
    expect(migrationSql).toContain(
      'REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM authenticated;'
    );
    expect(migrationSql).toContain(
      'REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM authenticated;'
    );
    expect(migrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;'
    );
    expect(migrationSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT) TO authenticated;'
    );
    expect(migrationSql).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.admin_record_score.* TO (?:PUBLIC|anon)/);
    expect(schemaSql).toContain(
      'REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM authenticated;'
    );
    expect(schemaSql).toContain(
      'REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM authenticated;'
    );
  });

  it('protege todas las funciones internas y de administración contra ejecución pública', () => {
    expect(migrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.require_active_operator(public.user_role[]) FROM PUBLIC, anon, authenticated;'
    );
    [
      'admin_record_score(UUID, INTEGER, TEXT, TEXT)',
      'admin_record_bulk_score(UUID, INTEGER, TEXT)',
      'admin_undo_score_movement(UUID)',
      'admin_create_group(UUID, TEXT, TEXT)',
      'admin_update_group(UUID, TEXT, TEXT, BOOLEAN)',
      'admin_delete_group(UUID)',
    ].forEach((signature) => {
      expect(migrationSql).toContain(
        `REVOKE ALL ON FUNCTION public.${signature} FROM PUBLIC, anon, authenticated;`
      );
      expect(migrationSql).toContain(
        `GRANT EXECUTE ON FUNCTION public.${signature} TO authenticated;`
      );
    });
  });
});
