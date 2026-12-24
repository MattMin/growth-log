import type { SupabaseClient } from '@supabase/supabase-js';

// Strict Mode can run initialization twice. Reuse both an existing session and an
// in-flight sign-in. The browser lock also serializes first use across tabs.
let pending: Promise<string> | undefined;
export function ensureIdentity(client: SupabaseClient): Promise<string> {
  async function start() {
    const current = await client.auth.getSession();
    if (current.error) throw new Error('读取登录状态失败');
    if (current.data.session) return current.data.session.user.id;
    const login = await client.auth.signInAnonymously();
    if (login.error || !login.data.session) throw new Error('匿名登录失败');
    return login.data.session.user.id;
  }
  if (!pending) {
    const locks = globalThis.navigator?.locks;
    pending = Promise.resolve(locks ? locks.request('growth-log-initialize', start) : start())
      .finally(() => { pending = undefined; });
  }
  return pending;
}

export function readIds(key: string): string[] {
  const ids: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) {
    throw new Error('设备列表格式错误');
  }
  return ids;
}

const hiddenKey = (userId: string) => 'growth-log-hidden-' + userId;
export function hiddenBabies(userId: string) {
  return readIds(hiddenKey(userId));
}

export function setHidden(userId: string, id: string, hidden: boolean) {
  const ids = new Set(hiddenBabies(userId));
  if (hidden) ids.add(id);
  else ids.delete(id);
  localStorage.setItem(hiddenKey(userId), JSON.stringify([...ids]));
}

export type Editor = { id: string; since: string };
export type AccessOperation = 'list' | 'share' | 'recovery' | 'revoke' | 'remove';
export type ImportOperation = 'preview' | 'sync' | 'copy' | 'recover';

export async function manageAccess(client: SupabaseClient, target: string, operation: AccessOperation, memberId?: string) {
  const { data, error } = await client.rpc('manage_baby', { target, operation, member_id: memberId ?? null });
  if (error || !data) throw new Error('无权限或请求失败');
  return data as { editors?: Editor[]; code?: string };
}

export async function redeem(client: SupabaseClient, code: string, operation: ImportOperation) {
  const { data, error } = await client.rpc('import_baby', { code: code.trim(), operation });
  if (error || !data) throw new Error('凭证无效或操作失败');
  return data as { id?: string; name?: string; code?: string };
}
