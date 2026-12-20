import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));

vi.mock('@/services/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => ({ rpc: rpcMock, from: vi.fn() }),
}));

import { supabaseSyncAdapter } from '@/services/offline/supabaseAdapter';

describe('SupabaseSyncAdapter - idempotencia y propagación de errores', () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it('envía el id de operación del cliente a todas las RPC', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'op-1',
        group_id: 'group-a',
        points: 10,
      },
      error: null,
    });
    await expect(
      supabaseSyncAdapter.recordScore({
        operationId: 'op-1',
        groupId: 'group-a',
        points: 10,
        operationType: 'quick',
        reason: 'Offline',
      })
    ).resolves.toMatchObject({ id: 'op-1' });

    expect(rpcMock).toHaveBeenCalledWith('admin_record_score', {
      p_group_id: 'group-a',
      p_points: 10,
      p_operation_type: 'quick',
      p_reason: 'Offline',
      p_client_operation_id: 'op-1',
    });

    rpcMock.mockResolvedValueOnce({
      data: [{ id: 'op-1:group-a' }],
      error: null,
    });
    await supabaseSyncAdapter.recordBulkScore({
      operationId: 'op-2',
      competitionId: 'comp-1',
      points: 10,
      reason: null,
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_record_bulk_score', {
      p_competition_id: 'comp-1',
      p_points: 10,
      p_reason: null,
      p_client_operation_id: 'op-2',
    });

    rpcMock.mockResolvedValueOnce({
      data: { id: 'mov-1', undone: true },
      error: null,
    });
    await supabaseSyncAdapter.undoMovement({
      operationId: 'op-3',
      movementId: 'mov-1',
    });
    expect(rpcMock).toHaveBeenLastCalledWith('admin_undo_score_movement', {
      p_movement_id: 'mov-1',
      p_client_operation_id: 'op-3',
    });
  });

  it('propaga los errores de negocio para que el motor los clasifique como conflicto', async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        message: 'El grupo indicado no existe.',
        code: 'P0002',
      },
    });

    await expect(
      supabaseSyncAdapter.recordScore({
        operationId: 'op-4',
        groupId: 'missing',
        points: 1,
        operationType: 'quick',
        reason: null,
      })
    ).rejects.toMatchObject({
      message: 'El grupo indicado no existe.',
      code: 'P0002',
    });
  });
});
