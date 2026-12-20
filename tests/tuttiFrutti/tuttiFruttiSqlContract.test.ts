import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/20261220000009_tutti_frutti_module.sql'
);
const schemaPath = resolve(process.cwd(), 'supabase/schema.sql');
const migrationSql = readFileSync(migrationPath, 'utf8');
const schemaSql = readFileSync(schemaPath, 'utf8');

const RPC_NAMES = [
  'admin_get_tutti_frutti_state',
  'get_tutti_frutti_display_state',
  'claim_tutti_frutti_token',
  'get_tutti_frutti_player_state',
  'submit_tutti_frutti_answers',
  'admin_manage_tutti_frutti_sections',
  'admin_ensure_tutti_frutti_tokens',
  'admin_start_tutti_frutti_match',
  'admin_start_tutti_frutti_round',
  'admin_lock_tutti_frutti_round',
  'admin_begin_tutti_frutti_round',
  'admin_set_tutti_frutti_review_group',
  'admin_finish_tutti_frutti_round',
  'admin_score_tutti_frutti_answer',
  'admin_publish_tutti_frutti_round',
  'admin_finish_tutti_frutti_match',
  'admin_set_tutti_frutti_scene',
];

describe('Tutti Frutti - contrato SQL de migración 009', () => {
  it('define todas las tablas con RLS y sin acceso DML directo', () => {
    const tables = [
      'tutti_frutti_sections',
      'tutti_frutti_group_tokens',
      'tutti_frutti_matches',
      'tutti_frutti_match_groups',
      'tutti_frutti_rounds',
      'tutti_frutti_round_sections',
      'tutti_frutti_submissions',
      'tutti_frutti_answers',
    ];
    for (const table of tables) {
      expect(migrationSql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
      expect(migrationSql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`
      );
      expect(migrationSql).toContain(
        `REVOKE ALL ON TABLE public.${table} FROM anon, authenticated;`
      );
    }
  });

  it('define todas las funciones RPC en migración y esquema consolidado', () => {
    for (const name of RPC_NAMES) {
      expect(migrationSql).toContain(`FUNCTION public.${name}`);
      expect(schemaSql).toContain(`FUNCTION public.${name}`);
    }
  });

  it('restringe operaciones de operador a Admin, Helper y Superadmin', () => {
    expect(
      migrationSql.match(
        /ARRAY\['Admin', 'Helper', 'Superadmin'\]::public\.user_role\[\]/g
      )?.length
    ).toBeGreaterThanOrEqual(13);
    expect(migrationSql).toContain(
      "IF v_token.claimed_device_id IS NOT NULL\n     AND v_token.claimed_device_id <> p_device_id THEN"
    );
    expect(migrationSql).toContain(
      'Este enlace ya está vinculado a otro dispositivo.'
    );
  });

  it('genera tokens con gen_random_uuid del catálogo core (compatible con Supabase)', () => {
    expect(migrationSql).not.toContain('gen_random_bytes');
    expect(schemaSql).not.toContain('gen_random_bytes');
    expect(migrationSql).toContain(
      "replace(gen_random_uuid()::text, '-', '')"
    );
  });

  it('habilita la escena tutti_frutti en la restricción de proyección', () => {
    expect(migrationSql).toContain(
      "CHECK (scene IN ('scoreboard', 'ceremony', 'tutti_frutti'))"
    );
    expect(schemaSql).toContain(
      "CHECK (scene IN ('scoreboard', 'ceremony', 'tutti_frutti'))"
    );
  });

  it('aplica reglas de secciones, contador y puntuación manual', () => {
    expect(migrationSql).toContain('IF v_active_count < 7 THEN');
    expect(migrationSql).toContain("interval '120 seconds'");
    expect(migrationSql).toContain(
      'v_new_ends_at := v_now + ((v_round.ends_at - v_now) / 2);'
    );
    expect(migrationSql).toContain('p_score NOT IN (0, 50, 100)');
    expect(migrationSql).toContain(
      "p_scene NOT IN ('tutti_frutti', 'scoreboard')"
    );
    // Los puntos de Tutti Frutti nunca se insertan en score_movements.
    expect(migrationSql).not.toMatch(/INSERT INTO public\.score_movements/i);
  });

  it('revela secciones y bloquea respuestas durante la cuenta regresiva', () => {
    expect(migrationSql).toContain("status = 'reveal'");
    expect(migrationSql).toContain("v_starts_at := v_now + interval '3 seconds';");
    expect(migrationSql).toContain(
      "ends_at = v_starts_at + interval '120 seconds'"
    );
    expect(migrationSql).toContain(
      'IF v_round.starts_at IS NOT NULL AND v_now < v_round.starts_at THEN'
    );
    expect(migrationSql).toContain('La ronda aún no ha comenzado.');
    expect(schemaSql).toContain('FUNCTION public.admin_begin_tutti_frutti_round');
  });

  it('sincroniza el grupo revisado con /display y expone el acumulado de rondas', () => {
    expect(migrationSql).toContain('review_group_id UUID REFERENCES public.groups(id)');
    expect(migrationSql).toContain(
      'FUNCTION public.admin_set_tutti_frutti_review_group('
    );
    expect(migrationSql).toContain(
      'SET review_group_id = p_group_id'
    );
    expect(migrationSql).toContain(
      "IF v_round.status NOT IN ('review', 'results') THEN"
    );
    expect(schemaSql).toContain(
      'FUNCTION public.admin_set_tutti_frutti_review_group'
    );
    const displayStart = migrationSql.indexOf(
      'CREATE FUNCTION public.get_tutti_frutti_display_state'
    );
    const displayEnd = migrationSql.indexOf(
      '-- 10.3 Reclamar token',
      displayStart
    );
    expect(displayStart).toBeGreaterThan(-1);
    expect(displayEnd).toBeGreaterThan(displayStart);
    const displayBody = migrationSql.slice(displayStart, displayEnd);
    expect(displayBody).toContain("'roundScores'");
    expect(displayBody).toContain("AND r.status IN ('review', 'results', 'closed')");
  });
});
