/**
 * Pure Web Crypto utilities (works identically on Windows WebView2, Android WebView & Browser).
 * - SHA-256 hash chain for finalized bill tamper detection
 * - PBKDF2-HMAC-SHA256 for Owner PIN / Password
 * - AES-256-GCM for encrypted Cloud & Pen Drive `.djbackup` snapshots
 */

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

export async function computeBillHash(params: {
  prevHash: string;
  id: string;
  billNo: string;
  billDate: string;
  customerName: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  invoiceTotalPaise: number;
  netPayablePaise: number;
}): Promise<string> {
  const canonical = [
    params.prevHash || 'GENESIS',
    params.id,
    params.billNo,
    params.billDate,
    params.customerName.trim(),
    String(params.taxablePaise),
    String(params.cgstPaise),
    String(params.sgstPaise),
    String(params.igstPaise),
    String(params.invoiceTotalPaise),
    String(params.netPayablePaise),
  ].join('|');
  return sha256Hex(canonical);
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey', 'deriveBits']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function hashOwnerPin(pin: string, existingSalt?: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = existingSalt
    ? fromBase64(existingSalt)
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes as BufferSource, iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return { hash: toHex(bits), salt: toBase64(saltBytes) };
}

export async function verifyOwnerPin(pin: string, storedHash: string, storedSalt: string): Promise<boolean> {
  if (!storedHash || !storedSalt) return true;
  const { hash } = await hashOwnerPin(pin, storedSalt);
  return hash === storedHash;
}

export interface EncryptedBackupEnvelope {
  app: 'deep-jewellers';
  formatVersion: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  plainChecksum: string;
  createdAt: string;
}

export async function encryptBackupPayload(
  plainJson: string,
  recoveryPassword: string
): Promise<{ envelopeText: string; checksum: string }> {
  if (!recoveryPassword || recoveryPassword.length < 4) {
    throw new Error('Backup recovery password kam se kam 4 characters ka hona chahiye.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = 150_000;
  const key = await deriveKey(recoveryPassword, salt, iterations);

  const plainBytes = new TextEncoder().encode(plainJson);
  const plainChecksum = await sha256Hex(plainJson);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plainBytes
  );

  const envelope: EncryptedBackupEnvelope = {
    app: 'deep-jewellers',
    formatVersion: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
    plainChecksum,
    createdAt: new Date().toISOString(),
  };

  return { envelopeText: JSON.stringify(envelope, null, 2), checksum: plainChecksum };
}

export async function decryptBackupPayload(
  envelopeText: string,
  recoveryPassword: string
): Promise<string> {
  let parsed: EncryptedBackupEnvelope;
  try {
    parsed = JSON.parse(envelopeText) as EncryptedBackupEnvelope;
  } catch {
    throw new Error('Invalid backup file format (.djbackup JSON expected).');
  }
  if (parsed.app !== 'deep-jewellers' || parsed.formatVersion !== 1) {
    throw new Error('Yeh Deep Jewellers ka valid backup file nahi hai.');
  }

  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const ciphertext = fromBase64(parsed.ciphertext);
  const key = await deriveKey(recoveryPassword, salt, parsed.iterations || 150_000);

  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
  } catch {
    throw new Error('Galat Backup Recovery Password ya file damaged hai.');
  }

  const plainJson = new TextDecoder().decode(plainBuf);
  const check = await sha256Hex(plainJson);
  if (parsed.plainChecksum && check !== parsed.plainChecksum) {
    throw new Error('Backup checksum mismatch! File corrupted lag rahi hai.');
  }
  return plainJson;
}
