import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpcMock, fromMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('@/services/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => ({
    rpc: rpcMock,
    from: fromMock,
  }),
}));

import { competitionDataService } from '@/services/supabase/competitions';

describe('CompetitionDataService - RPC administrativas', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    fromMock.mockReset();
  });

  it('envía el movimiento individual a admin_record_score sin created_by cliente', async () => {
    const movement = { id: 'mov-1', points: 25 };
    rpcMock.mockResolvedValue({ data: movement, error: null });

    const result = await competitionDataService.recordScoreMovement({
      groupId: 'group-1',
      points: 25,
      operationType: 'custom',
      reason: '  Nota  ',
    });

    expect(rpcMock).toHaveBeenCalledWith('admin_record_score', {
      p_group_id: 'group-1',
      p_points: 25,
      p_operation_type: 'custom',
      p_reason: 'Nota',
    });
    expect(result).toEqual({ data: movement, error: null });
  });

  it('envía la acción global a admin_record_bulk_score y normaliza la respuesta', async () => {
    const movements = [{ id: 'mov-1' }, { id: 'mov-2' }];
    rpcMock.mockResolvedValue({ data: movements, error: null });

    const result = await competitionDataService.recordBulkScore({
      competitionId: 'comp-1',
      points: -10,
    });

    expect(rpcMock).toHaveBeenCalledWith('admin_record_bulk_score', {
      p_competition_id: 'comp-1',
      p_points: -10,
      p_reason: null,
    });
    expect(result).toEqual({ data: movements, error: null });
  });

  it('incluye la clave de idempotencia del cliente al registrar individual, global y reversión', async () => {
    rpcMock.mockResolvedValueOnce({ data: { id: 'mov-1' }, error: null });
    await competitionDataService.recordScoreMovement({
      groupId: 'group-1',
      points: 25,
      operationType: 'quick',
      reason: 'Offline',
      clientOperationId: 'op-1',
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_record_score', {
      p_group_id: 'group-1',
      p_points: 25,
      p_operation_type: 'quick',
      p_reason: 'Offline',
      p_client_operation_id: 'op-1',
    });

    rpcMock.mockResolvedValueOnce({ data: [{ id: 'mov-2' }], error: null });
    await competitionDataService.recordBulkScore({
      competitionId: 'comp-1',
      points: 10,
      clientOperationId: 'op-2',
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_record_bulk_score', {
      p_competition_id: 'comp-1',
      p_points: 10,
      p_reason: null,
      p_client_operation_id: 'op-2',
    });

    rpcMock.mockResolvedValueOnce({ data: { id: 'mov-1', undone: true }, error: null });
    await competitionDataService.undoScoreMovement({
      movementId: 'mov-1',
      clientOperationId: 'op-3',
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_undo_score_movement', {
      p_movement_id: 'mov-1',
      p_client_operation_id: 'op-3',
    });
  });

  it('omite el argumento opcional cuando no hay clave de idempotencia (llamadas legacy)', async () => {
    rpcMock.mockResolvedValueOnce({ data: { id: 'mov-1' }, error: null });
    await competitionDataService.recordScoreMovement({
      groupId: 'group-1',
      points: 5,
      operationType: 'custom',
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_record_score', {
      p_group_id: 'group-1',
      p_points: 5,
      p_operation_type: 'custom',
      p_reason: null,
    });

    rpcMock.mockResolvedValueOnce({ data: [], error: null });
    await competitionDataService.recordBulkScore({
      competitionId: 'comp-1',
      points: 5,
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_record_bulk_score', {
      p_competition_id: 'comp-1',
      p_points: 5,
      p_reason: null,
    });

    rpcMock.mockResolvedValueOnce({ data: { id: 'mov-1' }, error: null });
    await competitionDataService.undoScoreMovement({ movementId: 'mov-1' });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_undo_score_movement', {
      p_movement_id: 'mov-1',
    });
  });

  it('propaga los errores de servidor como Error', async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: { message: 'El movimiento ya fue revertido con anterioridad.' },
    });

    const result = await competitionDataService.undoScoreMovement({
      movementId: 'mov-1',
    });

    expect(result.data).toBeNull();
    expect(result.error?.message).toBe('El movimiento ya fue revertido con anterioridad.');
  });

  it('invoca las RPC de grupos con los argumentos esperados', async () => {
    const group = { id: 'group-1', name: 'Grupo' };
    rpcMock.mockResolvedValueOnce({ data: group, error: null });
    await competitionDataService.createGroup({
      competitionId: 'comp-1',
      name: 'Grupo',
      color: '#3b82f6',
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_create_group', {
      p_competition_id: 'comp-1',
      p_name: 'Grupo',
      p_color: '#3b82f6',
    });

    rpcMock.mockResolvedValueOnce({ data: group, error: null });
    await competitionDataService.updateGroup({
      groupId: 'group-1',
      name: 'Grupo editado',
      color: '#22c55e',
      isActive: false,
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_update_group', {
      p_group_id: 'group-1',
      p_name: 'Grupo editado',
      p_color: '#22c55e',
      p_is_active: false,
    });

    rpcMock.mockResolvedValueOnce({ data: true, error: null });
    const deleted = await competitionDataService.deleteGroup({ groupId: 'group-1' });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_delete_group', {
      p_group_id: 'group-1',
    });
    expect(deleted).toEqual({ success: true, error: null });
  });

  it('no reporta éxito si admin_delete_group no devuelve true', async () => {
    rpcMock.mockResolvedValue({ data: false, error: null });
    const result = await competitionDataService.deleteGroup({ groupId: 'group-1' });
    expect(result.success).toBe(false);
    expect(result.error).toBeNull();
  });

  it('publica resultados invocando admin_publish_competition_results con control de versión', async () => {
    const publication = {
      id: 'pub-2',
      competition_id: 'comp-1',
      publication_number: 2,
      results_count: 6,
      published_by: 'admin-1',
      published_at: '2026-12-19T21:00:00Z',
      created_at: '2026-12-19T21:00:00Z',
    };
    rpcMock.mockResolvedValue({ data: publication, error: null });

    const result = await competitionDataService.publishCompetitionResults({
      competitionId: 'comp-1',
      expectedPublications: 1,
    });

    expect(rpcMock).toHaveBeenCalledWith(
      'admin_publish_competition_results',
      {
        p_competition_id: 'comp-1',
        p_expected_publications: 1,
      }
    );
    expect(result).toEqual({ data: publication, error: null });
  });

  it('propaga el rechazo de doble publicación accidental desde la RPC', async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: {
        message:
          'La clasificación ya fue publicada o el historial cambió. Actualiza los datos antes de volver a publicar.',
      },
    });

    const result = await competitionDataService.publishCompetitionResults({
      competitionId: 'comp-1',
      expectedPublications: 0,
    });

    expect(result.data).toBeNull();
    expect(result.error?.message).toContain('ya fue publicada');
  });

  it('carga la última publicación y sus resultados inmutables', async () => {
    const publication = {
      id: 'pub-2',
      competition_id: 'comp-1',
      publication_number: 2,
      results_count: 2,
      published_by: 'admin-1',
      published_at: '2026-12-19T21:00:00Z',
      created_at: '2026-12-19T21:00:00Z',
    };
    const results = [
      { id: 'res-1', publication_id: 'pub-2', rank: 1 },
      { id: 'res-2', publication_id: 'pub-2', rank: 2 },
    ];

    const makeQuery = (response: { data: unknown; error: null }) => {
      const query = {
        select: vi.fn(),
        eq: vi.fn(),
        order: vi.fn(),
        limit: vi.fn(),
        then: (
          resolve: (value: { data: unknown; error: null }) => unknown,
          reject?: (reason: unknown) => unknown
        ) => Promise.resolve(response).then(resolve, reject),
      };
      query.select.mockReturnValue(query);
      query.eq.mockReturnValue(query);
      query.order.mockReturnValue(query);
      query.limit.mockReturnValue(query);
      return query;
    };

    const publicationsQuery = makeQuery({ data: [publication], error: null });
    const resultsQuery = makeQuery({ data: results, error: null });

    fromMock.mockImplementation((table: string) => {
      if (table === 'competition_result_publications') return publicationsQuery;
      if (table === 'competition_results') return resultsQuery;
      throw new Error(`Tabla no esperada: ${table}`);
    });

    const latest = await competitionDataService.getLatestPublishedResults('comp-1');

    expect(fromMock).toHaveBeenNthCalledWith(
      1,
      'competition_result_publications'
    );
    expect(publicationsQuery.eq).toHaveBeenCalledWith('competition_id', 'comp-1');
    expect(publicationsQuery.order).toHaveBeenCalledWith('publication_number', {
      ascending: false,
    });
    expect(publicationsQuery.limit).toHaveBeenCalledWith(1);
    expect(fromMock).toHaveBeenNthCalledWith(2, 'competition_results');
    expect(resultsQuery.eq).toHaveBeenCalledWith('competition_id', 'comp-1');
    expect(resultsQuery.eq).toHaveBeenCalledWith('publication_id', 'pub-2');
    expect(resultsQuery.order).toHaveBeenCalledWith('rank', { ascending: true });
    expect(latest).toEqual({ publication, results });
  });

  it('devuelve vacío sin consultar resultados si no hay publicaciones', async () => {
    const makeQuery = (response: { data: unknown; error: null }) => {
      const query = {
        select: vi.fn(),
        eq: vi.fn(),
        order: vi.fn(),
        limit: vi.fn(),
        then: (
          resolve: (value: { data: unknown; error: null }) => unknown,
          reject?: (reason: unknown) => unknown
        ) => Promise.resolve(response).then(resolve, reject),
      };
      query.select.mockReturnValue(query);
      query.eq.mockReturnValue(query);
      query.order.mockReturnValue(query);
      query.limit.mockReturnValue(query);
      return query;
    };

    fromMock.mockImplementation((table: string) => {
      if (table === 'competition_result_publications') {
        return makeQuery({ data: [], error: null });
      }
      throw new Error(`No debe consultar ${table} sin publicación vigente`);
    });

    const latest = await competitionDataService.getLatestPublishedResults('comp-1');
    expect(latest).toEqual({ publication: null, results: [] });
  });
});
