'use client';

import { useRef, useState, useEffect } from 'react';
import { useData } from '@/contexts/DataContext';
import { localDate } from '@/lib/calendar-age';
import { applyImport, csvHeaders, planImport, submitOnce, type ImportPlan } from '@/lib/measurements';
import type { GrowthRecord } from '@/lib/types';

interface CsvImportProps {
  babyId: string;
  birthDate: string;
  records: GrowthRecord[];
  reload: () => Promise<GrowthRecord[]>;
  onCancel: () => void;
}

export default function CsvImport({ babyId, birthDate, records, reload, onCancel }: CsvImportProps) {
  const { addGrowthRecord, updateGrowthRecord } = useData();
  const [preview, setPreview] = useState<ImportPlan>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const selection = useRef(0);
  const contents = useRef('');
  const lock = useRef(false);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  const plan = (text: string, current: GrowthRecord[]) =>
    planImport(text, { babyId, birthDate, today: localDate() }, current);

  const resetSelection = () => {
    selection.current++;
    setPreview(undefined);
    setMessage('');
    setError('');
    setReading(false);
    contents.current = '';
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    resetSelection();
    const file = e.target.files?.[0];
    if (!file) return;
    const request = selection.current;
    setReading(true);
    try {
      const text = await file.text();
      if (selection.current !== request) return;
      contents.current = text;
      setPreview(plan(text, records));
    } catch (cause) {
      if (selection.current === request) {
        setError(contents.current && cause instanceof Error ? cause.message : '无法读取文件，请重新选择。');
      }
    } finally {
      if (selection.current === request) setReading(false);
    }
  };

  const handleImport = () => submitOnce(lock, async () => {
    if (!preview?.changes.length || reading || !contents.current) return;
    setImporting(true);
    setError('');
    try {
      const current = plan(contents.current, await reload());
      if (JSON.stringify(current) !== JSON.stringify(preview)) {
        setPreview(current);
        setError('现有记录已变化，请核对更新后的预览再导入。');
        return;
      }
      const saved = await applyImport(current, {
        add: record => addGrowthRecord(record, true),
        update: (record, original) => updateGrowthRecord(record, original, true),
      });
      const remaining = current.changes.length - saved.add - saved.update;
      setMessage(`已新增 ${saved.add} 条，更新 ${saved.update} 条。`);
      contents.current = '';
      try {
        await reload();
      } catch {
        setError(`刷新失败，请重新加载页面核对结果。${remaining ? '有 ' + remaining + ' 条未确认保存。' : ''}`);
        return;
      }
      if (saved.failedDate) {
        const reason = saved.reason === 'conflict' ? '记录已变化，本条未覆盖' :
          saved.reason === 'denied' ? '共享权限已失效' : '保存未确认';
        setError(`${saved.failedDate} ${reason}，已停止。另有 ${remaining - 1} 条未执行，请核对后重新选择文件。`);
      }
    } catch {
      setError('无法核对最新记录，本次未写入。请检查网络和权限后重试。');
    } finally {
      setImporting(false);
    }
  });

  const added = preview?.changes.filter(item => item.action === 'add').length ?? 0;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center">
      <div role="dialog" aria-modal="true" aria-label="导入数据"
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-6 sm:w-[480px] sm:rounded-2xl dark:bg-gray-800">
        <div className="mb-5 flex items-center justify-between">
          <button disabled={importing} onClick={onCancel} className="text-blue-500 disabled:opacity-40">
            {message ? '完成' : '取消'}
          </button>
          <h2 className="text-lg font-semibold">导入数据</h2>
          <button onClick={handleImport} disabled={!preview?.changes.length || reading || importing || !!message}
            className="font-semibold text-blue-500 disabled:opacity-40">
            {importing ? '导入中…' : '导入'}
          </button>
        </div>
        <div className="space-y-4 text-sm">
          <div className="space-y-2 rounded-xl bg-gray-50 p-4 dark:bg-gray-700/50">
            <p>CSV 需包含日期和至少一项测量值。日期建议用 YYYY-MM-DD。</p>
            <code className="block text-xs">{csvHeaders.join(', ')}</code>
            <p className="text-xs text-gray-500 dark:text-gray-400">同日互补值会合并，空白保留原值。异常行不导入，冲突日期请手动核对。</p>
            <input aria-label="选择 CSV 文件" type="file" accept=".csv" disabled={importing}
              onClick={e => {
                // Reset before opening the chooser so cancel/reselect cannot submit stale rows.
                resetSelection();
                e.currentTarget.value = '';
              }} onChange={handleFileChange}
              className="w-full truncate file:mr-3 file:rounded-lg file:bg-blue-50 file:px-3 file:py-2 file:text-blue-600" />
          </div>
          {reading && <p role="status">正在读取文件…</p>}
          {message && <p role="status" className="font-medium">{message}</p>}
          {error && <p role="alert" className="text-red-500">{error}</p>}
          {preview && (
            <>
              {!message && <p>预计新增 {added} 条，更新 {preview.changes.length - added} 条</p>}
              <p>合并 {preview.merged} 行 · 无变化跳过 {preview.skipped} 条 · 异常 {preview.issues.length} 行</p>
              {preview.issues.length > 0 && (
                <div className="max-h-32 overflow-auto text-xs text-amber-700 dark:text-amber-300">
                  {preview.issues.map(issue => <p key={issue.row}>第 {issue.row} 行 · {issue.message}</p>)}
                </div>
              )}
              {!message && preview.changes.length > 0 && (
                <div className="max-h-60 divide-y divide-gray-200 overflow-auto text-xs dark:divide-gray-700">
                  {preview.changes.map(({ action, record: r }) => (
                    <div key={r.date} className="flex flex-wrap justify-between gap-2 py-2">
                      <span>{action === 'add' ? '新增' : '更新'} · {r.date}</span>
                      <span>{r.weight != null && `${r.weight} kg `}
                        {r.height != null && `${r.height} cm `}
                        {r.headCircumference != null && `头围 ${r.headCircumference} cm`}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
