import { describe, expect, it } from 'vitest';
import {
  computeBillHash,
  decryptBackupPayload,
  encryptBackupPayload,
  hashOwnerPin,
  verifyOwnerPin,
} from './crypto';

describe('Crypto: AES-256-GCM Backup, Owner PIN & Tamper Hash Chain', () => {
  it('encrypts and decrypts backup JSON cleanly with recovery password', async () => {
    const sample = JSON.stringify({ shop: 'M/s. Deep Jewellers', bills: [{ id: '1', total: 500000 }] });
    const { envelopeText, checksum } = await encryptBackupPayload(sample, 'Deep@2026#Safe');
    expect(checksum).toHaveLength(64);
    expect(envelopeText).not.toContain('Deep Jewellers');

    const restored = await decryptBackupPayload(envelopeText, 'Deep@2026#Safe');
    expect(restored).toBe(sample);
  });

  it('rejects wrong backup recovery password', async () => {
    const { envelopeText } = await encryptBackupPayload('{"ok":true}', 'CorrectPass123');
    await expect(decryptBackupPayload(envelopeText, 'WrongPass123')).rejects.toThrow();
  });

  it('hashes and verifies Owner PIN securely', async () => {
    const { hash, salt } = await hashOwnerPin('4829');
    expect(await verifyOwnerPin('4829', hash, salt)).toBe(true);
    expect(await verifyOwnerPin('1111', hash, salt)).toBe(false);
  });

  it('produces deterministic tamper-evident bill hash chain', async () => {
    const base = {
      prevHash: 'GENESIS',
      id: 'bill-1',
      billNo: 'DJ/2026-27/0001',
      billDate: '2026-11-16',
      customerName: 'अरुण',
      taxablePaise: 485_400,
      cgstPaise: 7_281,
      sgstPaise: 7_281,
      igstPaise: 0,
      invoiceTotalPaise: 500_000,
      netPayablePaise: 500_000,
    };
    const h1 = await computeBillHash(base);
    const h2 = await computeBillHash({ ...base, invoiceTotalPaise: 499_900 });
    expect(h1).toHaveLength(64);
    expect(h1).not.toBe(h2);
  });
});
