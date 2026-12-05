import { describe, expect, it } from 'vitest';
import { mergeDatabasesConflictFree } from './sync/supabaseSync';
import { createEmptyDatabase } from './db/storage';
import type { Customer } from '@/types/models';

describe('Conflict-Free Backup Restore Merge', () => {
  it('merges missing records without deleting newer local records', () => {
    const local = createEmptyDatabase();
    const c1Old: Customer = {
      id: 'c-1',
      name: 'Arun',
      phone: '9999900001',
      address: 'Old',
      aadhaarPan: '',
      gstin: '',
      notes: '',
      createdAt: '2026-11-01T10:00:00Z',
      updatedAt: '2026-11-01T10:00:00Z',
      deletedAt: null,
      version: 1,
    };
    const c1New: Customer = {
      ...c1Old,
      address: 'Ramgarh Updated',
      updatedAt: '2026-12-01T10:00:00Z',
      version: 2,
    };
    const c2BackupOnly: Customer = {
      ...c1Old,
      id: 'c-2',
      name: 'Rajesh',
      phone: '9999900002',
    };

    local.customers = [c1New];

    const res = mergeDatabasesConflictFree(local, {
      customers: [c1Old, c2BackupOnly],
    });

    expect(res.addedCustomers).toBe(1);
    expect(res.merged.customers).toHaveLength(2);
    // Newer local c-1 is NOT overwritten by older backup c-1!
    const keptC1 = res.merged.customers.find((c) => c.id === 'c-1');
    expect(keptC1?.address).toBe('Ramgarh Updated');
    // Missing c-2 from backup IS restored!
    const restoredC2 = res.merged.customers.find((c) => c.id === 'c-2');
    expect(restoredC2?.name).toBe('Rajesh');
  });
});
