import { OcrDateStatus } from '../types/wacom';

/**
 * Run-once localStorage flags preventing automatic startup Firestore reads/writes.
 */
export const WACOM_ROSTER_SEEDED_KEY = 'wacom_roster_seeded_v2';
export const WACOM_MAIN_TEAMS_SYNCED_KEY = 'wacom_main_teams_synced_v2';
export const WACOM_PENDING_STEP_LOG_KEY = 'wacom_pending_step_log';

/**
 * Cache keys & TTLs (5–15 minutes) for infrequently changing collections.
 */
export const CACHE_KEYS = {
  USERS: 'wacom_cache_users_v2',
  TEAM_BATTLE_STATE: 'wacom_cache_tb_state_v2',
  ACTIVITY_FEED: 'wacom_cache_feed_v2',
  MOMENTS: 'wacom_cache_moments_v2',
  SPECIAL_EVENTS: 'wacom_cache_events_v2',
  BOTTOM_UP_LINEUPS: 'wacom_cache_bu_v2',
  RANGE_LOGS_PREFIX: 'wacom_cache_range_v2_',
  CLOSED_LOGS_PREFIX: 'wacom_cache_closed_logs_v2_',
  MEMBER_HISTORY_PREFIX: 'wacom_cache_mhist_v2_',
} as const;

export const CACHE_TTL_MS = {
  USERS: 10 * 60 * 1000, // 10 minutes
  TEAM_BATTLE_STATE: 24 * 60 * 60 * 1000, // 24 hours (revalidated live via onSnapshot)
  ACTIVITY_FEED: 5 * 60 * 1000, // 5 minutes
  MOMENTS: 10 * 60 * 1000, // 10 minutes
  SPECIAL_EVENTS: 15 * 60 * 1000, // 15 minutes
  BOTTOM_UP_LINEUPS: 15 * 60 * 1000, // 15 minutes
  HISTORICAL_LOGS: 10 * 60 * 1000, // 10 minutes (recent/open window)
  CLOSED_LOGS: 24 * 60 * 60 * 1000, // 24 hours (immutable finalized days < yesterday)
} as const;

export interface PendingStepLogEntry {
  memberId: string;
  memberName: string;
  steps: number;
  targetLogDate: string;
  isYesterdayBackfill?: boolean;
  isValidForTeamScore?: boolean;
  proofImage?: string;
  proofSizeKB?: number;
  isDateVerified?: boolean;
  ocrDateStatus?: OcrDateStatus;
  ocrDateText?: string;
  isManualEdited?: boolean;
  savedAtIso: string;
}

/**
 * Detect Firebase Firestore Quota Exceeded / Resource Exhausted errors reliably.
 */
export function isFirestoreQuotaError(err: unknown): boolean {
  if (!err) return false;
  const obj = err as { code?: unknown; message?: unknown };
  const code = typeof obj.code === 'string' ? obj.code.toLowerCase() : '';
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : typeof obj.message === 'string'
      ? obj.message.toLowerCase()
      : String(err).toLowerCase();

  return (
    code.includes('resource-exhausted') ||
    code.includes('quota') ||
    msg.includes('quota exceeded') ||
    msg.includes('resource-exhausted') ||
    msg.includes('resource_exhausted') ||
    msg.includes('too many requests') ||
    msg.includes('429')
  );
}

/**
 * Exact user-facing Vietnamese warning when step submission hits daily Firebase free-tier quota.
 */
export function formatQuotaStepDraftMessage(steps: number): string {
  const formatted = Math.max(0, Math.round(steps)).toLocaleString('vi-VN');
  return `⚠️ Máy chủ tạm hết lượt ghi miễn phí trong ngày (đã lưu nháp kết quả ${formatted} bước trên máy bạn). Vui lòng bấm nộp lại sau hoặc báo Admin kiểm tra!`;
}

/**
 * Convert raw Firestore errors into clear, friendly Vietnamese messages.
 */
export function formatFriendlyFirestoreError(err: unknown, fallbackLabel?: string): string {
  if (isFirestoreQuotaError(err)) {
    return '⚠️ Máy chủ tạm hết lượt đọc/ghi miễn phí trong ngày của Firebase. Dữ liệu đã lưu trên máy bạn vẫn an toàn — vui lòng thử lại sau ít phút hoặc báo Admin kiểm tra!';
  }
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  if (!rawMsg) {
    return fallbackLabel || 'Lỗi đồng bộ Cloud Firestore. Vui lòng thử lại sau.';
  }
  return fallbackLabel ? `${fallbackLabel}: ${rawMsg}` : rawMsg;
}

/**
 * Safe run-once localStorage flags.
 */
export function hasOnceFlag(key: string): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function setOnceFlag(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, '1');
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clearOnceFlag(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

interface StoredCacheEnvelope<T> {
  expiresAt: number;
  savedAt?: number;
  data: T;
}

/**
 * Read a TTL-guarded JSON payload from localStorage (returns null if missing or expired).
 */
export function readLocalCache<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredCacheEnvelope<T>;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= Date.now()) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

/**
 * Stale-While-Revalidate reader: returns cached data immediately even if TTL expired,
 * along with `isFresh` flag so UI renders at 0ms while revalidating silently in the background.
 */
export function readStaleLocalCache<T>(
  key: string
): { data: T; isFresh: boolean; savedAt: number } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredCacheEnvelope<T>;
    if (!parsed || parsed.data === undefined || typeof parsed.expiresAt !== 'number') {
      return null;
    }
    return {
      data: parsed.data,
      isFresh: parsed.expiresAt > Date.now(),
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

/**
 * Write a TTL-guarded JSON payload to localStorage (gracefully no-ops if browser storage is full).
 */
export function writeLocalCache<T>(key: string, data: T, ttlMs: number): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const now = Date.now();
    const envelope: StoredCacheEnvelope<T> = {
      savedAt: now,
      expiresAt: now + ttlMs,
      data,
    };
    localStorage.setItem(key, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function removeLocalCache(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

export function clearLocalCacheByPrefix(prefix: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

/**
 * Save AI-verified step payload locally under `wacom_pending_step_log` when Firestore quota is exhausted.
 * If browser localStorage is tight because of the Base64 proof image, automatically retries without the image
 * so the verified step count is never lost.
 */
export function savePendingStepLog(entry: PendingStepLogEntry): PendingStepLogEntry {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WACOM_PENDING_STEP_LOG_KEY, JSON.stringify(entry));
      return entry;
    }
  } catch {
    try {
      const compact: PendingStepLogEntry = { ...entry, proofImage: undefined };
      localStorage.setItem(WACOM_PENDING_STEP_LOG_KEY, JSON.stringify(compact));
      return compact;
    } catch {
      // Ignore storage failure
    }
  }
  return entry;
}

export function loadPendingStepLog(): PendingStepLogEntry | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(WACOM_PENDING_STEP_LOG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingStepLogEntry>;
    if (!parsed || typeof parsed.memberId !== 'string' || typeof parsed.steps !== 'number') {
      return null;
    }
    return parsed as PendingStepLogEntry;
  } catch {
    return null;
  }
}

export function clearPendingStepLog(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(WACOM_PENDING_STEP_LOG_KEY);
    }
  } catch {
    // Ignore
  }
}
