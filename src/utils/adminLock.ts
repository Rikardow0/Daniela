import { safeGetItem, safeSetItem } from './safeStorage';

const MAX_FAILED_ATTEMPTS = 3;
const EXPECTED_HASH = 'fdf1b07566ffa9f0';

const LS_KEY = 'hanabira_admin_guard_v2';
const SESSION_KEY = 'hanabira_admin_session_v1';
const COOKIE_NAME = 'hanabira_ag_blk_v2';
const GUARD_DB_NAME = 'hanabira_device_guard';
const GUARD_STORE_NAME = 'state';
const GUARD_RECORD_KEY = 'admin_lock_v2';
const GUARD_IDB_TIMEOUT_MS = 1500;

export interface DeviceLockState {
  failedAttempts: number;
  isBlocked: boolean;
  blockedAt: number | null;
}

function hashAdminPassword(input: string): string {
  const normalized = String(input || '').trim().toLowerCase();
  const salted = 'hanabira::admin::' + normalized + '::sakura_v1';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < salted.length; i++) {
    const c = salted.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i * 31;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function readLocalStorageGuard(): DeviceLockState {
  try {
    const raw = safeGetItem(LS_KEY);
    if (!raw) {
      return { failedAttempts: 0, isBlocked: false, blockedAt: null };
    }
    const parsed = JSON.parse(raw) as Partial<DeviceLockState>;
    const failedAttempts =
      typeof parsed.failedAttempts === 'number' &&
      Number.isFinite(parsed.failedAttempts)
        ? Math.max(0, Math.min(MAX_FAILED_ATTEMPTS, Math.floor(parsed.failedAttempts)))
        : 0;
    const isBlocked =
      Boolean(parsed.isBlocked) || failedAttempts >= MAX_FAILED_ATTEMPTS;
    return {
      failedAttempts: isBlocked ? MAX_FAILED_ATTEMPTS : failedAttempts,
      isBlocked,
      blockedAt: typeof parsed.blockedAt === 'number' ? parsed.blockedAt : null,
    };
  } catch {
    return { failedAttempts: 0, isBlocked: false, blockedAt: null };
  }
}

function readCookieBlocked(): boolean {
  try {
    if (typeof document === 'undefined') return false;
    return document.cookie
      .split(';')
      .some((part) => part.trim().startsWith(`${COOKIE_NAME}=1`));
  } catch {
    return false;
  }
}

function writeCookieBlocked(): void {
  try {
    if (typeof document === 'undefined') return;
    document.cookie = `${COOKIE_NAME}=1; max-age=315360000; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie errors in restricted contexts
  }
}

function openGuardDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let settled = false;
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            if (!settled) {
              settled = true;
              reject(new Error('IndexedDB timeout'));
            }
          }, GUARD_IDB_TIMEOUT_MS)
        : null;

    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      if (timer !== null && typeof window !== 'undefined') {
        window.clearTimeout(timer);
      }
      cb();
    };

    try {
      const req = indexedDB.open(GUARD_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(GUARD_STORE_NAME)) {
          db.createObjectStore(GUARD_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        if (settled) {
          req.result.close();
        } else {
          finish(() => resolve(req.result));
        }
      };
      req.onerror = () => finish(() => reject(req.error));
      req.onblocked = () => finish(() => reject(new Error('IndexedDB blocked')));
    } catch (err) {
      finish(() => reject(err));
    }
  });
}

async function readIdbGuard(): Promise<DeviceLockState> {
  let db: IDBDatabase | null = null;
  try {
    db = await openGuardDb();
    return await new Promise<DeviceLockState>((resolve) => {
      const tx = db!.transaction(GUARD_STORE_NAME, 'readonly');
      const req = tx.objectStore(GUARD_STORE_NAME).get(GUARD_RECORD_KEY);
      req.onsuccess = () => {
        const val = req.result as Partial<DeviceLockState> | undefined;
        if (!val) {
          resolve({ failedAttempts: 0, isBlocked: false, blockedAt: null });
          return;
        }
        const failedAttempts =
          typeof val.failedAttempts === 'number'
            ? Math.max(0, Math.min(MAX_FAILED_ATTEMPTS, Math.floor(val.failedAttempts)))
            : 0;
        const isBlocked =
          Boolean(val.isBlocked) || failedAttempts >= MAX_FAILED_ATTEMPTS;
        resolve({
          failedAttempts: isBlocked ? MAX_FAILED_ATTEMPTS : failedAttempts,
          isBlocked,
          blockedAt: typeof val.blockedAt === 'number' ? val.blockedAt : null,
        });
      };
      req.onerror = () =>
        resolve({ failedAttempts: 0, isBlocked: false, blockedAt: null });
    });
  } catch {
    return { failedAttempts: 0, isBlocked: false, blockedAt: null };
  } finally {
    if (db) db.close();
  }
}

async function writeIdbGuard(state: DeviceLockState): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openGuardDb();
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(GUARD_STORE_NAME, 'readwrite');
      tx.objectStore(GUARD_STORE_NAME).put(state, GUARD_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Non-fatal fallback
  } finally {
    if (db) db.close();
  }
}

async function persistGuardState(state: DeviceLockState): Promise<void> {
  safeSetItem(LS_KEY, JSON.stringify(state));
  if (state.isBlocked) {
    writeCookieBlocked();
  }
  await writeIdbGuard(state);
}

/**
 * Reads device lockout state across localStorage, cookie, and IndexedDB,
 * merging to the strictest state so clearing one storage layer cannot bypass the block.
 */
export async function loadDeviceLockState(): Promise<DeviceLockState> {
  const lsState = readLocalStorageGuard();
  const idbState = await readIdbGuard();
  const cookieBlocked = readCookieBlocked();

  const isBlocked = lsState.isBlocked || idbState.isBlocked || cookieBlocked;
  const failedAttempts = isBlocked
    ? MAX_FAILED_ATTEMPTS
    : Math.max(lsState.failedAttempts, idbState.failedAttempts);
  const blockedAt = isBlocked
    ? lsState.blockedAt ?? idbState.blockedAt ?? Date.now()
    : null;

  const merged: DeviceLockState = { failedAttempts, isBlocked, blockedAt };

  // Re-sync all layers if any layer drifted
  if (
    merged.isBlocked !== lsState.isBlocked ||
    merged.failedAttempts !== lsState.failedAttempts ||
    merged.isBlocked !== idbState.isBlocked ||
    merged.failedAttempts !== idbState.failedAttempts ||
    (merged.isBlocked && !cookieBlocked)
  ) {
    await persistGuardState(merged);
  }

  return merged;
}

export interface PasswordVerifyResult {
  success: boolean;
  state: DeviceLockState;
  remainingAttempts: number;
}

/**
 * Verifies the admin password ("Ela") and enforces permanent device lockout
 * after 3 consecutive failed attempts.
 */
export async function verifyAdminPasswordAttempt(
  password: string
): Promise<PasswordVerifyResult> {
  const current = await loadDeviceLockState();
  if (current.isBlocked) {
    return {
      success: false,
      state: current,
      remainingAttempts: 0,
    };
  }

  const digest = hashAdminPassword(password);
  if (constantTimeEquals(digest, EXPECTED_HASH)) {
    const cleanState: DeviceLockState = {
      failedAttempts: 0,
      isBlocked: false,
      blockedAt: null,
    };
    await persistGuardState(cleanState);
    setAdminSessionUnlocked(true);
    return {
      success: true,
      state: cleanState,
      remainingAttempts: MAX_FAILED_ATTEMPTS,
    };
  }

  const nextFailed = Math.min(MAX_FAILED_ATTEMPTS, current.failedAttempts + 1);
  const nowBlocked = nextFailed >= MAX_FAILED_ATTEMPTS;
  const nextState: DeviceLockState = {
    failedAttempts: nextFailed,
    isBlocked: nowBlocked,
    blockedAt: nowBlocked ? Date.now() : null,
  };
  await persistGuardState(nextState);
  if (nowBlocked) {
    setAdminSessionUnlocked(false);
  }

  return {
    success: false,
    state: nextState,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - nextFailed),
  };
}

export function isAdminSessionUnlocked(): boolean {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    return window.sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAdminSessionUnlocked(unlocked: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (unlocked) {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } else {
      window.sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}
