'use client';

import { localDate } from '@/lib/calendar-age';
import { measurementSummary, reviewChanges, submitOnce, validateMeasurement } from '@/lib/measurements';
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
  onSave: (record: GrowthRecord, supplemental?: GrowthRecord) => Promise<boolean>;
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

  // Keep the exact version chosen, even if a background refresh changes the row.
  const [choice, setChoice] = useState<GrowthRecord | 'new'>();
  const target = choice === 'new' ? undefined : choice;
  const sameDay = record ? [] : records.filter(row => row.date === date);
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
    if (needsChoice || !hasValue || lock.current) return;
    const result = validateMeasurement({ date, weight, height, headCircumference },
      { babyId, birthDate, today: localDate() });
    if ('error' in result) {
      setError(result.error);
      return;
    }
    const original = record ?? target;
    const next = { ...target, ...result.record, id: original?.id, recordName: original?.recordName };
    const warnings = reviewChanges(next, records, original);
    if (warnings.length && !window.confirm(warnings.join('\n') + '\n变化较大，请核对小数点和单位。确认保存吗？')) return;
    await submitOnce(lock, async () => {
      setSaving(true);
      setError('');
      try {
        const close = await onSave(next, target);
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
  const previousField = fields.findLastIndex(([key], i) => i < active && target?.[key] == null);
  const nextField = fields.findIndex(([key], i) => i > active && target?.[key] == null);
  const invalid = (v: string) => v !== '' && (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(v) || !Number.isFinite(+v) || +v <= 0);
  const badDate = !date || date < birthDate || date > localDate();
  const eligible = sameDay.filter(row => fields.some(([key]) => row[key] == null) &&
    !fields.some(([key, , value]) => row[key] != null && value));
  const needsChoice = eligible.length > 0 && !choice;
  const addingAgain = sameDay.length > 0 && !target && !needsChoice;
  const saveLabel = target ? '保存补充' : addingAgain ? '新增测量' : '保存记录';
  const hasValue = fields.some(([key, , value]) => target?.[key] == null && value);

  return (
    <Panel title={record ? '编辑记录' : target ? '补充记录' : '新增记录'} busy={saving} onClose={cancel}
      footer={<div className="w-full">
        <div className="between field-tools">
          <button type="button" disabled={saving || previousField < 0} onClick={() => refs.current[previousField]?.focus()}>上一项</button>
          <button type="button" disabled={saving || nextField < 0} onClick={() => refs.current[nextField]?.focus()}>下一项</button>
          <button type="button" onClick={() => refs.current[active]?.blur()}>完成</button>
        </div>
        {needsChoice && <small className="save-hint" role="status">请选择补充已有记录或新增一次测量</small>}
        <Button className="w-full" type="submit" form={formId} isDisabled={saving || needsChoice || !hasValue || badDate || fields.some(f => invalid(f[2]))}>{saving ? '保存中…' : saveLabel}</Button>
      </div>}>
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
        <small>{focusMetric === 'bmi' ? '同时填写身高和体重即可计算 BMI，单项也可保存。' : '至少填写一项测量值'}</small>
        <fieldset disabled={saving} className="space-y-3">
          <label className="field">日期
            <Input type="date" min={birthDate} max={localDate()} value={date} onChange={e => { setDate(e.target.value); setChoice(undefined); }} required />
          </label>
          {badDate && <small role="alert">请选择出生日至今天之间的日期</small>}
          {addingAgain && !eligible.length && <p role="status" className="same-day">当天已有记录，当前项目无法补充，将新增一次测量。</p>}
          {(eligible.length > 0 || target) && <fieldset className="same-day">
            <legend>当天已有测量，请选择保存方式</legend>
            {sameDay.map((row, index) => {
              const id = row.id || row.recordName;
              const selected = target && (target.id || target.recordName) === id;
              const blocked = !eligible.includes(row);
              return <label key={id}>
                <input type="radio" name="save-mode" checked={!!selected} disabled={blocked && !selected}
                  onChange={() => {
                    setChoice(row);
                    const empty = fields.findIndex(([k]) => row[k] == null);
                    if (empty >= 0) setActive(empty);
                  }} />
                <span>补充第 {index + 1} 条 · {measurementSummary(selected ? target : row)}
                  {eligible.length === 1 && !blocked && <strong className="recommended">推荐</strong>}
                  {blocked && !selected && <small>（已有项目无法覆盖）</small>}</span>
              </label>;
            })}
            <label><input type="radio" name="save-mode" checked={choice === 'new'}
              onChange={() => setChoice('new')} />新增一次测量</label>
            {target && <small>只补充空白项目，保留原有测量值。</small>}
          </fieldset>}
          {fields.map(([key, label, value, setValue, placeholder, unit], i) => {
            const prior = measurementRows(records, key).find(row => row.date < date &&
              (!record || (row.id || row.recordName) !== (record.id || record.recordName)));
            return <label className="field" key={key}>
              <span className="between">{label} ({unit})
                {prior && <small>上次 {prior[key]} {unit} · {dayGap(date, prior.date)}前</small>}
              </span>
              <Input type="text" inputMode="decimal" autoFocus={i === initialField} ref={el => { refs.current[i] = el; }}
                onFocus={() => setActive(i)} readOnly={target?.[key] != null} value={target?.[key] ?? value} aria-invalid={invalid(value)}
                enterKeyHint={fields.some(([k], j) => j > i && target?.[k] == null) ? 'next' : 'done'}
                onKeyDown={event => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  if (nextField >= 0) refs.current[nextField]?.focus();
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
