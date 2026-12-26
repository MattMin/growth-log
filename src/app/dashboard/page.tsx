'use client';

import { Button } from '@heroui/react';
import { Plus } from 'lucide-react';
import Header from '@/components/Header';
import { Panel, Portrait } from '@/components/GameUI';
import { useEffect, useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { SyncError } from '@/lib/growth-sync';
import { Baby } from '@/lib/types';
import BabyAccess, { CopyValue } from '@/components/BabyAccess';
import BabyCard from '@/components/BabyCard';
import BabyForm from '@/components/BabyForm';
import ImportById from '@/components/ImportById';

export default function DashboardPage() {
  const { userId, cloudError, hidden, legacyIds, importBabyById, babies, loading, addBaby, updateBaby, removeBaby, isSupabase, getBabyAvatar, refreshBabies } = useData();
  const [showForm, setShowForm] = useState(false);
  const [editingBaby, setEditingBaby] = useState<Baby | null>(null);
  const [showImportById, setShowImportById] = useState(false);

  const [removing, setRemoving] = useState<string>();
  const [managing, setManaging] = useState<Baby | null>(null);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState<string>();

  useEffect(() => {
    const url = new URL(location.href);
    if (loading || cloudError || url.searchParams.get('add') !== '1') return;
    const timer = window.setTimeout(() => {
      url.searchParams.delete('add');
      history.replaceState(null, '', url);
      setShowForm(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [loading, cloudError]);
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

  const handleDelete = async () => {
    if (!removing || saving) return;
    setSaving(true);
    try {
      await removeBaby(removing);
      setRemoving(undefined);
    } catch {
      alert('移除失败，请检查浏览器存储。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="home">
      <Header onImport={() => setShowImportById(true)} disabled={loading || cloudError} />
      <div className="between my-6">
        <h1>我的宝宝</h1>
        <Button isDisabled={loading || cloudError} onPress={() => { setEditingBaby(null); setShowForm(true); }}><Plus />添加宝宝</Button>
      </div>
      {loading ? (
        <div className="panel h-44 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="正在读取宝宝列表" />
      ) : cloudError ? (
        <div role="alert" className="panel">
          <p>无法读取数据，请检查网络、浏览器存储、Supabase 匿名登录及权限配置。</p>
          <Button onPress={() => void refreshBabies()}>重新加载</Button>
        </div>
      ) : babies.length === 0 ? (
        <div className="panel flex flex-col items-center gap-4">
          <Portrait gender="male" size={82} />
          <h2>还没有添加宝宝</h2>
          <Button onPress={() => setShowForm(true)}>添加第一个宝宝</Button>
        </div>
      ) : (
        <div className="cards">
          {babies.map(baby => (
            <BabyCard
              key={baby.id ? baby.id + ":" + baby.version : baby.recordName}
              baby={baby}
              onEdit={handleEdit}
              onDelete={setRemoving}
              onManage={baby.role === 'owner' ? () => setManaging(baby) : undefined}
              loadAvatar={isSupabase ? getBabyAvatar : undefined}
            />
          ))}
        </div>
      )}

      {isSupabase && !loading && !cloudError && (
        <details className="panel mt-6 text-sm">
          <summary className="cursor-pointer">本机身份与恢复{legacyIds.length > 0 ? ' · 有旧 ID 待核对' : ''}</summary>
          <div className="mt-3 space-y-3">
            <p>本机用户 ID（用于旧数据绑定和识别共享成员）</p>
            <CopyValue label="本机用户 ID" value={userId} />
            <p>清除网站数据前，请在「共享与恢复」保存恢复 ID。新设备共同编辑请使用分享 ID。</p>
            {legacyIds.length > 0 && <p>以下旧 ID 暂无权限。请管理员核实归属后绑定，或向所有者索取分享 ID。</p>}
            {legacyIds.map(id => <CopyValue key={id} label="旧宝宝 ID" value={id} />)}
            {hidden.map(baby => (
              <button key={baby.id} disabled={Boolean(restoring)} className="block text-blue-500 disabled:opacity-60" onClick={async () => {
                setRestoring(baby.id);
                try { await importBabyById(baby.id!, 'sync'); }
                catch { alert('无法重新显示，请检查权限或稍后再试。'); }
                finally { setRestoring(undefined); }
              }}>{restoring === baby.id ? '正在恢复' : '重新显示'}「{baby.name}」</button>
            ))}
          </div>
        </details>
      )}

      {removing && (
        <Panel title={isSupabase ? '移除宝宝' : '删除宝宝'} busy={saving} onClose={() => setRemoving(undefined)}>
          <p>{isSupabase
            ? '确定要移除这个宝宝吗？数据不会从云端删除，以后可以通过 ID 重新导入。'
            : '确定要删除这个宝宝的所有数据吗？此操作不可撤销。'}</p>
          <Button variant="danger" className="w-full destructive" isDisabled={saving} onPress={handleDelete}>
            {isSupabase ? '确认移除' : '确认删除'}
          </Button>
        </Panel>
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
