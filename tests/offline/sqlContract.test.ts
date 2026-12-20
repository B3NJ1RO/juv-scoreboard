import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/20261221000010_offline_idempotency.sql'
);
const schemaPath = resolve(process.cwd(), 'supabase/schema.sql');
const migrationSql = readFileSync(migrationPath, 'utf8');
const schemaSql = readFileSync(schemaPath, 'utf8');

describe('Contrato SQL - idempotencia offline (Etapa 8)', () => {
  it('añade columnas e índices únicos parciales de idempotencia', () => {
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS client_operation_id UUID');
    expect(migrationSql).toContain(
      'ADD COLUMN IF NOT EXISTS undo_client_operation_id UUID'
    );
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS uq_score_movements_client_operation'
    );
    expect(migrationSql).toContain(
      'ON public.score_movements (client_operation_id, group_id)'
    );
    expect(migrationSql).toContain(
      'WHERE client_operation_id IS NOT NULL'
    );
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS uq_score_movements_undo_client_operation'
    );
    expect(migrationSql).toContain(
      'ON public.score_movements (undo_client_operation_id)'
    );
    expect(schemaSql).toContain('client_operation_id UUID,');
    expect(schemaSql).toContain('undo_client_operation_id UUID,');
    expect(schemaSql).toContain(
      'uq_score_movements_client_operation'
    );
    expect(schemaSql).toContain(
      'uq_score_movements_undo_client_operation'
    );
  });

  it('mantiene las tres RPC con la clave de idempotencia opcional y permisos solo para authenticated', () => {
    for (const signature of [
      'admin_record_score(UUID, INTEGER, TEXT, TEXT, UUID)',
      'admin_record_bulk_score(UUID, INTEGER, TEXT, UUID)',
      'admin_undo_score_movement(UUID, UUID)',
    ]) {
      expect(schemaSql).toContain(`FUNCTION public.${signature}`);
      expect(migrationSql).toContain(`FUNCTION public.${signature}`);
      expect(schemaSql).toContain(
        `GRANT EXECUTE ON FUNCTION public.${signature} TO authenticated`
      );
      expect(migrationSql).toContain(
        `REVOKE ALL ON FUNCTION public.${signature} FROM PUBLIC, anon, authenticated`
      );
      expect(schemaSql).toContain(
        `REVOKE ALL ON FUNCTION public.${signature} FROM PUBLIC, anon, authenticated`
      );
    }
    expect(schemaSql).not.toMatch(
      /REVOKE ALL ON FUNCTION public\.admin_record_score\(UUID, INTEGER, TEXT, TEXT\) FROM PUBLIC, anon, authenticated;/
    );
    expect(schemaSql).not.toMatch(
      /REVOKE ALL ON FUNCTION public\.admin_undo_score_movement\(UUID\) FROM PUBLIC, anon, authenticated;/
    );
  });

  it('elimina la operación duplicada y devuelve la fila existente al reintentar', () => {
    expect(migrationSql).toContain('ON CONFLICT DO NOTHING');
    expect(migrationSql).toMatch(
      /SELECT \* INTO v_movement\s+FROM public\.score_movements\s+WHERE client_operation_id = p_client_operation_id\s+AND group_id = v_group\.id\s+FOR UPDATE;/
    );
    expect(migrationSql).toContain(
      'El identificador de operación ya fue utilizado con datos distintos.'
    );
    expect(migrationSql).toContain(
      'El identificador de operación ya fue utilizado para revertir otro movimiento.'
    );
    expect(migrationSql).toContain('v_movement.undo_client_operation_id = p_client_operation_id');
    expect(migrationSql).toContain(
      'AND undone = false\n  RETURNING * INTO v_movement'
    );
  });

  it('serializa el bulk y la reversión con bloqueo y devuelve las filas confirmadas', () => {
    expect(migrationSql).toContain(
      'SELECT * INTO v_competition\n  FROM public.competitions\n  WHERE id = p_competition_id\n  FOR UPDATE;'
    );
    expect(migrationSql).toContain('FOR KEY SHARE');
    expect(migrationSql).toContain('RETURN NEXT v_movement');
    expect(migrationSql).toContain(
      'SELECT * INTO v_movement\n  FROM public.score_movements\n  WHERE id = p_movement_id\n  FOR UPDATE;'
    );
    expect(migrationSql).toContain('undo_client_operation_id = p_client_operation_id');
    expect(migrationSql).toContain('undone_at = timezone(\'utc\'::text, now())');
  });

  it('mantiene prohibido el DML directo en tablas de administración', () => {
    for (const sql of [migrationSql, schemaSql]) {
      expect(sql).toContain(
        'REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM authenticated;'
      );
      expect(sql).toContain(
        'REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM authenticated;'
      );
      const hasSelectGrant =
        sql.includes(
          'GRANT SELECT ON TABLE public.score_movements TO anon, authenticated;'
        ) ||
        (sql.includes('GRANT SELECT ON TABLE public.score_movements TO anon;') &&
          sql.includes(
            'GRANT SELECT ON TABLE public.score_movements TO authenticated;'
          ));
      expect(hasSelectGrant).toBe(true);
    }
  });
});
