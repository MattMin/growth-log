'use client';

import { localDate } from '@/lib/calendar-age';
import { submitOnce, validateMeasurement } from '@/lib/measurements';
import { GrowthRecord } from '@/lib/types';
import { useState, useEffect, useRef } from 'react';

interface GrowthRecordFormProps {
  babyId: string;
  birthDate: string;
  record?: GrowthRecord | null;
  onSave: (record: GrowthRecord) => Promise<void>;
  onCancel: () => void;
}

export default function GrowthRecordForm({ babyId, birthDate, record, onSave, onCancel }: GrowthRecordFormProps) {
  const [date, setDate] = useState(() => record?.date ?? localDate());
  const [weight, setWeight] = useState(record?.weight?.toString() ?? '');
  const [height, setHeight] = useState(record?.height?.toString() ?? '');
  const [headCircumference, setHeadCircumference] = useState(record?.headCircumference?.toString() ?? '');

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  const lock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateMeasurement({ date, weight, height, headCircumference },
      { babyId, birthDate, today: localDate() });
    if ('error' in result) {
      setError(result.error);
      return;
    }
    await submitOnce(lock, async () => {
      setSaving(true);
      setError('');
      try {
        await onSave({ ...result.record, id: record?.id, recordName: record?.recordName });
      } finally {
        setSaving(false);
      }
    });
  };

  const hasValue = weight || height || headCircumference;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm">
      <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-800 w-full sm:w-96 sm:rounded-2xl rounded-t-2xl p-6">
        <div className="flex items-center justify-between mb-6">
          <button type="button" disabled={saving} onClick={onCancel} className="text-blue-500 dark:text-blue-400">取消</button>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
            {record ? '编辑记录' : '新增记录'}
          </h2>
          <button
            type="submit"
            disabled={saving || !hasValue}
            className="text-blue-500 dark:text-blue-400 font-semibold disabled:opacity-40"
          >
            {saving ? '保存中…' : '完成'}
          </button>
        </div>

        {error && <p role="alert" className="mb-3 text-sm text-red-500">{error}</p>}
        <fieldset disabled={saving}>
          <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4 space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-xl">📅</span>
              <div className="flex-1">
                <label className="block text-xs text-gray-400 dark:text-gray-500">日期</label>
                <input
                  type="date"
                  min={birthDate}
                  max={localDate()}
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="w-full bg-transparent text-gray-800 dark:text-gray-100 focus:outline-none"
                  required
                />
              </div>
            </div>
            <div className="border-t border-gray-200 dark:border-gray-600 pt-4 flex items-center gap-3">
              <span className="text-xl">⚖️</span>
              <div className="flex-1">
                <label className="block text-xs text-gray-400 dark:text-gray-500">体重 (kg)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={weight}
                  onChange={e => setWeight(e.target.value)}
                  placeholder="例: 3.5"
                  className="w-full bg-transparent text-gray-800 dark:text-gray-100 focus:outline-none"
                />
              </div>
            </div>
            <div className="border-t border-gray-200 dark:border-gray-600 pt-4 flex items-center gap-3">
              <span className="text-xl">📏</span>
              <div className="flex-1">
                <label className="block text-xs text-gray-400 dark:text-gray-500">身高 (cm)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={height}
                  onChange={e => setHeight(e.target.value)}
                  placeholder="例: 50.0"
                  className="w-full bg-transparent text-gray-800 dark:text-gray-100 focus:outline-none"
                />
              </div>
            </div>
            <div className="border-t border-gray-200 dark:border-gray-600 pt-4 flex items-center gap-3">
              <span className="text-xl">📐</span>
              <div className="flex-1">
                <label className="block text-xs text-gray-400 dark:text-gray-500">头围 (cm)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={headCircumference}
                  onChange={e => setHeadCircumference(e.target.value)}
                  placeholder="例: 34.0"
                  className="w-full bg-transparent text-gray-800 dark:text-gray-100 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </fieldset>
      </form>
    </div>
  );
}
