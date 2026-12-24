'use client';

import { useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { SyncError } from '@/lib/growth-sync';
import { Baby } from '@/lib/types';
import BabyAccess, { CopyValue } from '@/components/BabyAccess';
import BabyCard from '@/components/BabyCard';
import BabyForm from '@/components/BabyForm';
import ImportById from '@/components/ImportById';

export default function DashboardPage() {
  const { userId, cloudError, hidden, legacyIds, importBabyById, babies, loading, addBaby, updateBaby, removeBaby, isSupabase, getBabyAvatar } = useData();
  const [showForm, setShowForm] = useState(false);
  const [editingBaby, setEditingBaby] = useState<Baby | null>(null);
  const [showImportById, setShowImportById] = useState(false);

  const [managing, setManaging] = useState<Baby | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async (baby: Baby) => {
    if (saving) return;
    setSaving(true);
    try {
      if (editingBaby) {
        await updateBaby(baby, editingBaby);
      } else {
        const saved = await addBaby(baby);
        if (saved.role === 'owner') setManaging(saved);
      }
      setShowForm(false);
      setEditingBaby(null);
    } catch (error) {
      if (error instanceof SyncError && error.reason === 'conflict') {
        if (confirm('宝宝资料已在其他设备修改，本次未覆盖。确定关闭草稿并查看最新资料？取消可保留输入以便核对。')) {
          setShowForm(false);
          setEditingBaby(null);
        }
      } else alert(error instanceof SyncError ? error.message : '保存失败，请检查网络及编辑权限。');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (baby: Baby) => {
    setEditingBaby(baby);
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    const msg = isSupabase
      ? '确定要移除这个宝宝吗？数据不会从云端删除，以后可以通过ID重新导入。'
      : '确定要删除这个宝宝的所有数据吗？此操作不可撤销。';
    if (confirm(msg)) {
      try {
        await removeBaby(id);
      } catch {
        alert('移除失败，请检查浏览器存储。');
      }
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (cloudError) return (
    <div role="alert" className="space-y-4 py-10 text-center">
      <p>无法读取数据，请检查网络、浏览器存储、Supabase 匿名登录及权限配置。</p>
      <button className="text-blue-500" onClick={() => window.location.reload()}>重新加载</button>
    </div>
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100">我的宝宝</h1>
        <div className="flex gap-2">
          <button
            onClick={() => setShowImportById(true)}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors text-gray-500 dark:text-gray-400"
            title="通过ID导入"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>
          <button
            onClick={() => { setEditingBaby(null); setShowForm(true); }}
            className="w-10 h-10 flex items-center justify-center bg-blue-500 text-white rounded-full hover:bg-blue-600 transition-colors shadow-lg shadow-blue-500/25"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>
      </div>

      {babies.length === 0 ? (
        <div className="text-center py-20">
          <div className="text-5xl mb-4">👶</div>
          <p className="text-gray-500 dark:text-gray-400 mb-4">还没有添加宝宝</p>
          <button
            onClick={() => setShowForm(true)}
            className="text-blue-500 dark:text-blue-400 font-medium"
          >
            添加第一个宝宝
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {babies.map(baby => (
            <BabyCard
              key={baby.id ? baby.id + ":" + baby.version : baby.recordName}
              baby={baby}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onManage={baby.role === 'owner' ? () => setManaging(baby) : undefined}
              loadAvatar={isSupabase ? getBabyAvatar : undefined}
            />
          ))}
        </div>
      )}

      {isSupabase && (
        <details className="mt-6 rounded-xl bg-gray-50 p-4 text-sm dark:bg-gray-800">
          <summary className="cursor-pointer">本机身份与恢复{legacyIds.length > 0 ? ' · 有旧 ID 待核对' : ''}</summary>
          <div className="mt-3 space-y-3">
            <p>本机用户 ID（用于旧数据绑定和识别共享成员）</p>
            <CopyValue label="本机用户 ID" value={userId} />
            <p>清除网站数据前，请在「共享与恢复」保存恢复 ID。新设备共同编辑请使用分享 ID。</p>
            {legacyIds.length > 0 && <p>以下旧 ID 暂无权限。请管理员核实归属后绑定，或向所有者索取分享 ID。</p>}
            {legacyIds.map(id => <CopyValue key={id} label="旧宝宝 ID" value={id} />)}
            {hidden.map(baby => (
              <button key={baby.id} className="block text-blue-500" onClick={async () => {
                try { await importBabyById(baby.id!, 'sync'); }
                catch { alert('无法重新显示，请检查权限或稍后再试。'); }
              }}>重新显示「{baby.name}」</button>
            ))}
          </div>
        </details>
      )}

      {managing && <BabyAccess baby={managing} onClose={() => setManaging(null)} />}

      {showForm && (
        <BabyForm
          saving={saving}
          baby={editingBaby}
          onSave={handleSave}
          onCancel={() => { setShowForm(false); setEditingBaby(null); }}
        />
      )}

      {showImportById && (
        <ImportById
          onImported={() => setShowImportById(false)}
          onCancel={() => setShowImportById(false)}
        />
      )}
    </div>
  );
}
