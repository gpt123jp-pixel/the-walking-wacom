const DEVICE_ID_KEY = 'wacom_device_fingerprint_v1';
const DEVICE_CREATED_ACC_KEY = 'wacom_device_created_acc_v1';

/**
 * Persistent device fingerprint for the 1-Device = 1-Account creation lock.
 */
export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 12) return existing;
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    const nextId = `dev_${randomPart}`;
    localStorage.setItem(DEVICE_ID_KEY, nextId);
    return nextId;
  } catch {
    return `dev_ephemeral_${Date.now().toString(36)}`;
  }
}

export function getDeviceCreatedAccountId(): string | null {
  try {
    const val = localStorage.getItem(DEVICE_CREATED_ACC_KEY);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

export function markDeviceCreatedAccountId(userId: string): void {
  try {
    localStorage.setItem(DEVICE_CREATED_ACC_KEY, userId);
  } catch {
    // ignore storage quota errors
  }
}

export function clearDeviceCreatedAccountId(): void {
  try {
    localStorage.removeItem(DEVICE_CREATED_ACC_KEY);
  } catch {
    // ignore
  }
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

/**
 * Deterministic SHA-256 PIN hash with per-account salt so raw 4-digit PINs are never stored in plaintext.
 */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const input = `wacom_pin_v1::${salt.trim().toLowerCase()}::${pin.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a 64-bit hex for non-secure contexts
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `fnv_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export async function verifyPin(
  pin: string,
  salt: string,
  storedHash?: string
): Promise<boolean> {
  if (!storedHash || !isValidPinFormat(pin)) return false;
  const candidate = await hashPin(pin, salt);
  return candidate === storedHash;
}
