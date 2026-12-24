import { OfflineDatabaseError } from '@/lib/productsApi';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import type { ShopUser, UserRole } from '@/types/inventory';

const SESSION_KEY = 'barcode-studio:shop-user';

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /Failed to fetch|NetworkError|Load failed|fetch failed|network/i.test(msg);
}

function assertReady(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OfflineDatabaseError();
  }
  if (!isSupabaseConfigured()) {
    throw new Error('Database is not configured.');
  }
}

export function loadSessionUser(): ShopUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ShopUser>;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      typeof parsed.username === 'string' &&
      typeof parsed.display_name === 'string' &&
      parsed.role === 'admin'
    ) {
      return {
        id: parsed.id,
        username: parsed.username,
        display_name: parsed.display_name,
        role: parsed.role,
        active: parsed.active ?? true,
      };
    }
    clearSessionUser();
    return null;
  } catch {
    return null;
  }
}

export function saveSessionUser(user: ShopUser): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } catch {
    // Ignore private mode restrictions
  }
}

export function clearSessionUser(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}

export async function listShopAccounts(): Promise<ShopUser[]> {
  assertReady();
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('shop_users')
      .select('id, username, display_name, role, active')
      .order('created_at', { ascending: true });

    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    return (data ?? []).map((r) => ({
      id: String(r.id),
      username: String(r.username),
      display_name: String(r.display_name),
      role: String(r.role) as UserRole,
      active: Boolean(r.active),
    }));
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function bootstrapShopAccount(params: {
  username: string;
  displayName: string;
  passcode: string;
}): Promise<ShopUser> {
  assertReady();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('bootstrap_shop_account', {
    p_username: params.username.trim().toLowerCase(),
    p_display_name: params.displayName.trim(),
    p_passcode: params.passcode,
    p_role: 'admin',
  });

  if (error) {
    if (isNetworkFailure(error)) throw new OfflineDatabaseError();
    throw new Error(error.message);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Could not create Admin account.');
  return {
    id: String(row.id),
    username: String(row.username),
    display_name: String(row.display_name),
    role: String(row.role) as UserRole,
    active: Boolean(row.active),
  };
}

export async function verifyShopLogin(params: {
  username: string;
  passcode: string;
}): Promise<ShopUser> {
  assertReady();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('verify_shop_login', {
    p_username: params.username.trim().toLowerCase(),
    p_passcode: params.passcode,
  });

  if (error) {
    if (isNetworkFailure(error)) throw new OfflineDatabaseError();
    throw new Error(error.message);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error('Invalid Admin username or PIN / passcode.');
  }
  if (String(row.role) !== 'admin') {
    throw new Error('Only Admin accounts can access the scanner and management site.');
  }
  return {
    id: String(row.id),
    username: String(row.username),
    display_name: String(row.display_name),
    role: String(row.role) as UserRole,
    active: Boolean(row.active),
  };
}

export async function adminCreateShopUser(params: {
  adminUsername: string;
  adminPasscode: string;
  newUsername: string;
  newDisplayName: string;
  newPasscode: string;
  newRole: UserRole;
}): Promise<ShopUser> {
  assertReady();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('admin_create_shop_user', {
    p_admin_username: params.adminUsername.trim().toLowerCase(),
    p_admin_passcode: params.adminPasscode,
    p_new_username: params.newUsername.trim().toLowerCase(),
    p_new_display_name: params.newDisplayName.trim(),
    p_new_passcode: params.newPasscode,
    p_new_role: params.newRole,
  });

  if (error) {
    if (isNetworkFailure(error)) throw new OfflineDatabaseError();
    throw new Error(error.message);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Failed to create user.');
  return {
    id: String(row.id),
    username: String(row.username),
    display_name: String(row.display_name),
    role: String(row.role) as UserRole,
    active: Boolean(row.active),
  };
}

export async function adminUpdateShopUser(params: {
  adminUsername: string;
  adminPasscode: string;
  targetUserId: string;
  active?: boolean;
  newPasscode?: string;
}): Promise<ShopUser> {
  assertReady();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('admin_update_shop_user', {
    p_admin_username: params.adminUsername.trim().toLowerCase(),
    p_admin_passcode: params.adminPasscode,
    p_target_user_id: params.targetUserId,
    p_active: params.active ?? null,
    p_new_passcode: params.newPasscode ?? null,
  });

  if (error) {
    if (isNetworkFailure(error)) throw new OfflineDatabaseError();
    throw new Error(error.message);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Failed to update user.');
  return {
    id: String(row.id),
    username: String(row.username),
    display_name: String(row.display_name),
    role: String(row.role) as UserRole,
    active: Boolean(row.active),
  };
}
