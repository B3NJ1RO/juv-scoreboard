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
});
