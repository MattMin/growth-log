'use client';

import { localDate } from '@/lib/calendar-age';
import { submitOnce, validateMeasurement } from '@/lib/measurements';
import { dayGap, measurementRows } from '@/lib/growth-view';
import type { GrowthMetric, GrowthRecord } from '@/lib/types';
import { useState, useRef, useId, useEffect, useEffectEvent } from 'react';

import { Button, Input } from '@heroui/react';
import { Panel } from './GameUI';

interface GrowthRecordFormProps {
  babyId: string;
  birthDate: string;
  records: GrowthRecord[];
  focusMetric?: GrowthMetric;
  record?: GrowthRecord | null;
  onSave: (record: GrowthRecord) => Promise<boolean>;
  onDelete?: () => void;
  onCancel: () => void;
  deleting: boolean;
  onKeep: () => void;
}

export default function GrowthRecordForm({ babyId, birthDate, records, focusMetric, record, onSave, onCancel, onDelete, deleting, onKeep }: GrowthRecordFormProps) {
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
        const close = await onSave({ ...result.record, id: record?.id, recordName: record?.recordName });
        if (!close) return;
        const sheet = document.getElementById(formId)?.closest('.modal__dialog');
        if (sheet?.animate && matchMedia('(max-width: 639px) and (prefers-reduced-motion: no-preference)').matches) {
          await sheet.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(100%)', opacity: 0 }],
            { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
        }
        if (document.getElementById(formId)) onCancel();
      } finally {
        setSaving(false);
      }
    });
  };

  const fields = [
    ['height', '身高', height, setHeight, '例 50.0', 'cm'],
    ['weight', '体重', weight, setWeight, '例 3.5', 'kg'],
    ['headCircumference', '头围', headCircumference, setHeadCircumference, '例 34.0', 'cm'],
  ] as const;
  const [initialField] = useState(Math.max(0, fields.findIndex(([key]) => key === focusMetric)));
  const [active, setActive] = useState(initialField);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const invalid = (v: string) => v !== '' && (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(v) || !Number.isFinite(+v) || +v <= 0);
  const badDate = !date || date < birthDate || date > localDate();
  const hasValue = weight || height || headCircumference;

  return (
    <Panel title={record ? '编辑记录' : '新增记录'} busy={saving} onClose={cancel}
      footer={<div className="w-full">
        <div className="between field-tools">
          <button type="button" disabled={saving || active === 0} onClick={() => refs.current[active - 1]?.focus()}>上一项</button>
          <button type="button" disabled={saving || active === 2} onClick={() => refs.current[active + 1]?.focus()}>下一项</button>
          <button type="button" onClick={() => refs.current[active]?.blur()}>完成</button>
        </div>
        <Button className="w-full" type="submit" form={formId} isDisabled={saving || !hasValue || badDate || fields.some(f => invalid(f[2]))}>{saving ? '保存中…' : '保存记录'}</Button>
      </div>}>
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
        <small>{focusMetric === 'bmi' ? '同时填写身高和体重即可计算 BMI，单项也可保存。' : '至少填写一项测量值'}</small>
        <fieldset disabled={saving} className="space-y-3">
          <label className="field">日期
            <Input type="date" min={birthDate} max={localDate()} value={date} onChange={e => setDate(e.target.value)} required />
          </label>
          {badDate && <small role="alert">请选择出生日至今天之间的日期</small>}
          {fields.map(([key, label, value, setValue, placeholder, unit], i) => {
            const prior = measurementRows(records, key).find(row => row.date < date &&
              (!record || (row.id || row.recordName) !== (record.id || record.recordName)));
            return <label className="field" key={key}>
              <span className="between">{label} ({unit})
                {prior && <small>上次 {prior[key]} {unit} · {dayGap(date, prior.date)}前</small>}
              </span>
              <Input type="text" inputMode="decimal" autoFocus={i === initialField} ref={el => { refs.current[i] = el; }}
                onFocus={() => setActive(i)} value={value} aria-invalid={invalid(value)}
                enterKeyHint={i === 2 ? 'done' : 'next'}
                onKeyDown={event => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  if (i < 2) refs.current[i + 1]?.focus();
                  else event.currentTarget.blur();
                }}
                onChange={e => setValue(e.target.value.replace(',', '.'))} placeholder={placeholder} />
              {invalid(value) && <small className="red" role="alert">请输入大于 0 的数字</small>}
            </label>;
          })}
        </fieldset>
        {error && <p role="alert" className="red">{error}</p>}
        {onDelete && <Button type="button" variant="ghost" className="red mx-auto" isDisabled={saving} onPress={onDelete}>删除整条记录</Button>}
      </form>
    </Panel>
  );
}
