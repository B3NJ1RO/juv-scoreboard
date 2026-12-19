import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/20261219000006_competition_results_publication.sql'
);
const schemaPath = resolve(process.cwd(), 'supabase/schema.sql');
const migrationSql = readFileSync(migrationPath, 'utf8');
const schemaSql = readFileSync(schemaPath, 'utf8');

describe('Contrato SQL de publicación inmutable de resultados - Etapa 7', () => {
  it('define historial de publicaciones y resultados versionados', () => {
    [
      migrationSql,
      schemaSql,
    ].forEach((sql) => {
      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS public.competition_result_publications'
      );
      expect(sql).toContain(
        'CONSTRAINT uq_competition_publication_number UNIQUE (competition_id, publication_number)'
      );
      expect(sql).toContain('publication_id UUID');
      expect(sql).toContain('group_name TEXT');
      expect(sql).toContain('group_color TEXT');
      expect(sql).toContain(
        'CONSTRAINT uq_result_publication_group UNIQUE (publication_id, group_id)'
      );
    });
    expect(migrationSql).toContain(
      'DROP CONSTRAINT IF EXISTS uq_competition_group_result;'
    );
  });

  it('publica una instantánea atómica con ranking de competencia y empates', () => {
    [migrationSql, schemaSql].forEach((sql) => {
      expect(sql).toContain(
        'CREATE OR REPLACE FUNCTION public.admin_publish_competition_results('
      );
      expect(sql).toMatch(
        /admin_publish_competition_results[\s\S]*RETURNS public\.competition_result_publications/
      );
      expect(sql).toMatch(/SECURITY DEFINER[\s\S]*SET search_path = public, pg_temp/);
      expect(sql).toContain(
        "ARRAY['Superadmin', 'Admin']::public.user_role[]"
      );
      expect(sql).toMatch(
        /FROM public\.competitions\s+WHERE id = p_competition_id\s+FOR UPDATE/
      );
      expect(sql).toContain('v_existing_count <> p_expected_publications');
      expect(sql).toContain(
        'La clasificación ya fue publicada o el historial cambió.'
      );
      expect(sql).toContain('RANK() OVER (ORDER BY g.score DESC)::INTEGER');
      expect(sql).toContain('COUNT(*) OVER (PARTITION BY g.score)');
      expect(sql).toContain('r.tie_count > 1');
      expect(sql).toContain('WHERE other.score = r.score');
      expect(sql).toContain('INSERT INTO public.competition_result_publications');
      expect(sql).toContain('INSERT INTO public.competition_results');
      // La publicación toma la instantánea sin tocar el puntaje de los grupos.
      const functionStart = sql.indexOf(
        'FUNCTION public.admin_publish_competition_results'
      );
      const functionEnd = sql.indexOf('END;\n$$;', functionStart);
      const functionBody = sql.slice(
        functionStart,
        functionEnd > functionStart ? functionEnd : undefined
      );
      expect(functionBody).toContain('RETURN v_publication;');
      expect(functionBody).not.toMatch(/UPDATE\s+public\.groups/i);
      expect(functionBody).not.toMatch(/UPDATE\s+public\.competitions/i);
    });
  });

  it('impide modificar o borrar publicaciones y resultados ya emitidos', () => {
    [migrationSql, schemaSql].forEach((sql) => {
      expect(sql).toContain(
        'CREATE OR REPLACE FUNCTION public.prevent_published_results_mutation()'
      );
      expect(sql).toContain(
        'trg_competition_result_publications_immutable'
      );
      expect(sql).toContain('trg_competition_results_immutable');
      expect(sql).toMatch(
        /BEFORE UPDATE OR DELETE ON public\.competition_result_publications/
      );
      expect(sql).toMatch(
        /BEFORE UPDATE OR DELETE ON public\.competition_results/
      );
      expect(sql).toContain(
        'Los resultados publicados son inmutables'
      );
    });
  });

  it('restringe escrituras directas y expone solo lectura pública y RPC autenticada', () => {
    [migrationSql, schemaSql].forEach((sql) => {
      expect(sql).toContain(
        'REVOKE ALL ON TABLE public.competition_result_publications FROM anon, authenticated;'
      );
      expect(sql).toContain(
        'GRANT SELECT ON TABLE public.competition_result_publications TO anon, authenticated;'
      );
      expect(sql).toContain(
        'REVOKE ALL ON TABLE public.competition_results FROM anon, authenticated;'
      );
      expect(sql).toContain(
        'GRANT SELECT ON TABLE public.competition_results TO anon, authenticated;'
      );
      expect(sql).toContain(
        'REVOKE ALL ON FUNCTION public.admin_publish_competition_results(UUID, INTEGER) FROM PUBLIC, anon, authenticated;'
      );
      expect(sql).toContain(
        'GRANT EXECUTE ON FUNCTION public.admin_publish_competition_results(UUID, INTEGER) TO authenticated;'
      );
      expect(sql).not.toMatch(
        /GRANT EXECUTE ON FUNCTION public\.admin_publish_competition_results.* TO (?:PUBLIC|anon)/
      );
      expect(sql).toContain(
        'REVOKE ALL ON FUNCTION public.prevent_published_results_mutation() FROM PUBLIC, anon, authenticated;'
      );
      expect(sql).toContain(
        'CREATE POLICY "competition_result_publications_select_all"'
      );
      expect(sql).toContain(
        'CREATE POLICY "competition_results_select_all"'
      );
    });
    expect(schemaSql).not.toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.competition_results TO authenticated;'
    );
  });
});
