'use client';

import { localDate } from '@/lib/calendar-age';
import { submitOnce, validateMeasurement } from '@/lib/measurements';
import { GrowthRecord } from '@/lib/types';
import { useState, useRef, useId, useEffect, useEffectEvent } from 'react';

import { Button, Input } from '@heroui/react';
import { Panel } from './GameUI';

interface GrowthRecordFormProps {
  babyId: string;
  birthDate: string;
  record?: GrowthRecord | null;
  onSave: (record: GrowthRecord) => Promise<void>;
  onDelete?: () => void;
  onCancel: () => void;
  deleting: boolean;
  onKeep: () => void;
}

export default function GrowthRecordForm({ babyId, birthDate, record, onSave, onCancel, onDelete, deleting, onKeep }: GrowthRecordFormProps) {
  const [date, setDate] = useState(() => record?.date ?? localDate());
  const [weight, setWeight] = useState(record?.weight?.toString() ?? '');
  const [height, setHeight] = useState(record?.height?.toString() ?? '');
  const [headCircumference, setHeadCircumference] = useState(record?.headCircumference?.toString() ?? '');

  const formId = useId();
  const [initial] = useState({ date, weight, height, headCircumference });
  const dirty = date !== initial.date || weight !== initial.weight ||
    height !== initial.height || headCircumference !== initial.headCircumference;
  const canDiscard = () => !dirty || window.confirm('有未保存的修改，确定放弃吗？');
  const cancel = () => { if (canDiscard()) onCancel(); };

  const lock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const onBack = useEffectEvent(() => {
    if (history.state?.recordSheet === babyId) return;
    if (!deleting && !lock.current && canDiscard()) {
      onCancel();
      return;
    }
    // Keep the form in front if a write is pending or the user kept the draft.
    history.pushState({ ...history.state, recordSheet: babyId, editKey: record?.id || record?.recordName }, '');
    if (deleting) onKeep();
  });
  useEffect(() => {
    const back = () => onBack();
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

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
    <Panel title={record ? '编辑记录' : '新增记录'} busy={saving} onClose={cancel}
      footer={
        <Button className="w-full" type="submit" form={formId} isDisabled={saving || !hasValue}>{saving ? '保存中…' : '保存记录'}</Button>
      }>
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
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
        {onDelete && <Button type="button" variant="ghost" className="red mx-auto" isDisabled={saving} onPress={onDelete}>删除整条记录</Button>}
      </form>
    </Panel>
  );
}
