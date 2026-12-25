'use client';

import { localDate } from '@/lib/calendar-age';
import { submitOnce, validateMeasurement } from '@/lib/measurements';
import { GrowthRecord } from '@/lib/types';
import { useState, useRef } from 'react';

import { Button, Input } from '@heroui/react';
import { Panel } from './GameUI';

interface GrowthRecordFormProps {
  babyId: string;
  birthDate: string;
  record?: GrowthRecord | null;
  onSave: (record: GrowthRecord) => Promise<void>;
  onDelete?: () => void;
  onCancel: () => void;
}

export default function GrowthRecordForm({ babyId, birthDate, record, onSave, onCancel, onDelete }: GrowthRecordFormProps) {
  const [date, setDate] = useState(() => record?.date ?? localDate());
  const [weight, setWeight] = useState(record?.weight?.toString() ?? '');
  const [height, setHeight] = useState(record?.height?.toString() ?? '');
  const [headCircumference, setHeadCircumference] = useState(record?.headCircumference?.toString() ?? '');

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
    <Panel title={record ? '编辑记录' : '新增记录'} busy={saving} onClose={onCancel}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <small>至少填写一项测量值</small>
        <fieldset disabled={saving} className="space-y-3">
          <label className="field">日期
            <Input type="date" min={birthDate} max={localDate()} value={date} onChange={e => setDate(e.target.value)} required />
          </label>
          {([
            ['身高 (cm)', height, setHeight, '例 50.0'],
            ['体重 (kg)', weight, setWeight, '例 3.5'],
            ['头围 (cm)', headCircumference, setHeadCircumference, '例 34.0'],
          ] as const).map(([label, value, setValue, placeholder]) => (
            <label className="field" key={label}>{label}
              <Input type="number" inputMode="decimal" step="any" min="0" value={value}
                onChange={e => setValue(e.target.value)} placeholder={placeholder} />
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="red">{error}</p>}
        <Button className="w-full" type="submit" isDisabled={saving || !hasValue}>{saving ? '保存中…' : '保存记录'}</Button>
        {onDelete && <Button type="button" variant="ghost" className="red mx-auto" isDisabled={saving} onPress={onDelete}>删除整条记录</Button>}
      </form>
    </Panel>
  );
}
