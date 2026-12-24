'use client';

import { useState, useEffect } from 'react';
import { getSupabase } from '@/lib/supabase';
import { AccessOperation, Editor, manageAccess } from '@/lib/cloud-access';
import type { Baby } from '@/lib/types';

export function CopyValue({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState('');
  return (
    <div className="flex items-center gap-2">
      <input readOnly value={value} aria-label={label} onFocus={e => e.target.select()}
        className="min-w-0 flex-1 rounded-lg bg-gray-100 px-3 py-2 font-mono text-xs dark:bg-gray-700" />
      <button className="text-sm text-blue-500" onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setStatus('已复制');
        } catch {
          setStatus('请手动复制');
        }
      }}>{status || '复制'}</button>
    </div>
  );
}

export function Credential({ code }: { code: string }) {
  const recovery = code.startsWith('R-');
  const label = recovery ? '恢复 ID' : '分享 ID';
  return (
    <section className="space-y-2 rounded-xl border border-blue-300 p-3" role="status">
      <strong>{label} · 仅本次显示</strong>
      <CopyValue key={code} value={code} label={label} />
      <p className="text-sm">{recovery
        ? '请立即存入密码管理器。持有人可接管宝宝并移除原所有者，切勿发给家人。'
        : '24 小时内可用一次。接收人可以共同编辑、删除测量记录或复制全部资料。仅发给可信的人。'}</p>
    </section>
  );
}

export default function BabyAccess({ baby, onClose }: { baby: Baby; onClose: () => void }) {
  const [editors, setEditors] = useState<Editor[]>([]);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(true);
  const id = baby.id!;

  useEffect(() => {
    let active = true;
    manageAccess(getSupabase()!, id, 'list').then(result => {
      if (active) setEditors(result.editors ?? []);
    }).catch(() => {
      if (active) setNotice('无法获取成员，请刷新并检查所有者权限。');
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [id]);

  async function run(operation: AccessOperation, member?: string) {
    if (operation === 'remove' && !confirm('移除此成员并作废未使用的分享 ID？已导出的副本无法撤回。')) return;
    if (operation === 'recovery' && !confirm('生成新的恢复 ID？之前的恢复 ID 会立即失效。')) return;
    if (code.startsWith('R-') && !confirm('已安全保存恢复 ID？离开后无法再次查看。')) return;
    setBusy(true);
    setNotice('');
    try {
      const result = await manageAccess(getSupabase()!, id, operation, member);
      setCode(result.code ?? '');
      if (result.editors) setEditors(result.editors);
      if (operation === 'revoke') setNotice('未使用的分享 ID 已失效。已加入的成员不受影响。');
      if (operation === 'remove') setNotice('成员已移除，未使用的分享 ID 已失效。');
    } catch {
      setNotice('无法确认操作结果，请刷新后检查权限或重新生成 ID。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div role="dialog" aria-modal="true" aria-label="共享与恢复"
        className="max-h-[90dvh] w-full space-y-5 overflow-auto rounded-t-2xl bg-white p-6 text-sm sm:w-[440px] sm:rounded-2xl dark:bg-gray-800">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{baby.name} · 共享与恢复</h2>
          <button disabled={busy} className="text-blue-500" onClick={() => {
            if (!code.startsWith('R-') || confirm('已安全保存恢复 ID？关闭后无法再次查看。')) onClose();
          }}>完成</button>
        </div>
        <p className="text-gray-500">更换浏览器或清除网站数据后需用恢复 ID 取回管理权。请先保存恢复 ID。</p>
        <fieldset disabled={busy} className="space-y-3 disabled:opacity-50">
          <button className="w-full rounded-xl bg-blue-500 p-3 text-white" onClick={() => run('recovery')}>生成或重置恢复 ID</button>
          <div className="flex justify-between text-blue-500">
            <button onClick={() => run('share')}>生成或替换分享 ID</button>
            <button onClick={() => run('revoke')}>作废分享 ID</button>
          </div>
          {code && <Credential code={code} />}
          <p role="status">{busy ? '处理中…' : notice}</p>
          <h3 className="font-semibold">共同编辑成员（{editors.length}）</h3>
          {editors.map(member => (
            <div key={member.id} className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="break-all font-mono text-xs">{member.id}</p>
                <p className="text-xs text-gray-500">{new Date(member.since).toLocaleString()} 加入</p>
              </div>
              <button className="shrink-0 text-red-500" onClick={() => run('remove', member.id)}>移除</button>
            </div>
          ))}
        </fieldset>
      </div>
    </div>
  );
}
