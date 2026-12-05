import { describe, expect, it } from 'vitest';
import { mergeDatabasesConflictFree, reconcileCollection } from './sync/supabaseSync';
import { createEmptyDatabase } from './db/storage';
import type { Customer } from '@/types/models';

const makeCust = (id: string, name: string, updatedAt: string, syncState?: 'pending' | 'synced'): Customer => ({
  id,
  name,
  phone: '9999900001',
  address: 'Ramgarh',
  aadhaarPan: '',
  gstin: '',
  notes: '',
  createdAt: updatedAt,
  updatedAt,
  deletedAt: null,
  version: 1,
  syncState,
});

describe('Telegram-Style Sync Reconciler (Zero Zombies!)', () => {
  it('removes synced local items that were deleted on the server', () => {
    const local = [
      makeCust('c-1', 'Kept On Server', '2026-12-01T10:00:00Z', 'synced'),
      makeCust('c-deleted', 'Deleted On Server', '2026-12-01T09:00:00Z', 'synced'),
    ];
    const server = [makeCust('c-1', 'Kept On Server', '2026-12-01T10:00:00Z')];

    const reconciled = reconcileCollection(local, server, new Set());
    expect(reconciled.map((c) => c.id)).toEqual(['c-1']);
  });

  it('preserves offline pending items while still removing server-deleted synced items', () => {
    const local = [
      makeCust('c-1', 'Synced Row', '2026-12-01T10:00:00Z', 'synced'),
      makeCust('c-deleted', 'Deleted On Server', '2026-12-01T09:00:00Z', 'synced'),
      makeCust('c-offline', 'Created Offline', '2026-12-05T08:00:00Z', 'pending'),
    ];
    const server = [
      makeCust('c-1', 'Synced Row', '2026-12-01T10:00:00Z'),
      makeCust('c-other-device', 'Created On Laptop', '2026-12-05T07:55:00Z'),
    ];

    const reconciled = reconcileCollection(local, server, new Set(['c-offline']));
    const ids = reconciled.map((c) => c.id).sort();
    expect(ids).toEqual(['c-1', 'c-offline', 'c-other-device']);
  });
});

describe('Conflict-Free Backup Restore Merge', () => {
  it('merges missing records without deleting newer local records', () => {
    const local = createEmptyDatabase();
    const c1Old = makeCust('c-1', 'Arun Old', '2026-11-01T10:00:00Z');
    const c1New = { ...c1Old, address: 'Ramgarh Updated', updatedAt: '2026-12-01T10:00:00Z' };
    const c2Backup = makeCust('c-2', 'Rajesh', '2026-11-15T10:00:00Z');

    local.customers = [c1New];

    const res = mergeDatabasesConflictFree(local, { customers: [c1Old, c2Backup] });
    expect(res.addedCustomers).toBe(1);
    expect(res.merged.customers).toHaveLength(2);
    expect(res.merged.customers.find((c) => c.id === 'c-1')?.address).toBe('Ramgarh Updated');
    expect(res.merged.customers.find((c) => c.id === 'c-2')?.name).toBe('Rajesh');
  });
});
