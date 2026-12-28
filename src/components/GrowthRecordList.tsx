'use client';

import { ChevronRight } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { getMeasureTypeLabel, getMeasureTypeUnit } from '@/lib/growth-standards';
import { displayNumber, measurementValue } from '@/lib/growth-view';
import type { GrowthMetric, GrowthRecord } from '@/lib/types';
import { useRowGesture } from './useRowGesture';

type Props = {
  rows: GrowthRecord[];
  type: GrowthMetric;
  percentile: (row: GrowthRecord, type: GrowthMetric) => string;
  onEdit: (row: GrowthRecord) => void;
  onDelete: (row: GrowthRecord) => void;
  grouped: boolean;
  selectedKey?: string;
};

function RecordRow({ row, type, percentile, onEdit, onDelete, selectedKey, open, reveal }: Omit<Props, 'rows' | 'grouped'> & {
  row: GrowthRecord; open: boolean; reveal: (show: boolean) => void;
}) {
  const { handlers, tap } = useRowGesture(() => reveal(true), reveal);
  return <div className="record-wrap" onKeyDown={e => {
    if (e.key === 'Escape') reveal(false);
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) reveal(true);
  }}>
    <button {...handlers} className="row stat" aria-current={selectedKey && selectedKey === (row.id || row.recordName) ? "true" : undefined} aria-expanded={open}
      onClick={() => tap(() => open ? reveal(false) : onEdit(row))}>
      <span className="flex-1">{row.date}</span>
      <strong>{displayNumber(measurementValue(row, type), type)} {getMeasureTypeUnit(type)}</strong>
      <span className="percent">{percentile(row, type)}</span>
      <ChevronRight size={15} />
    </button>
    {open && <div className="row-actions">
      <button onClick={() => { reveal(false); onEdit(row); }}>编辑</button>
      <button onClick={() => { reveal(false); onDelete(row); }}>删除</button>
    </div>}
  </div>;
}

export default function GrowthRecordList({ rows, grouped, ...props }: Props) {
  const [active, setActive] = useState<string>();
  const opened = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) return;
    const collapse = (event: Event) => {
      if (!opened.current?.contains(event.target as Node)) setActive(undefined);
    };
    document.addEventListener('pointerdown', collapse, true);
    document.addEventListener('focusin', collapse);
    return () => {
      document.removeEventListener('pointerdown', collapse, true);
      document.removeEventListener('focusin', collapse);
    };
  }, [active]);
  if (!rows.length) return <p className="py-8 text-center">暂无{getMeasureTypeLabel(props.type)}数据</p>;
  const months = new Set(rows.map(row => row.date.slice(0, 7)));
  return <>
    {grouped && months.size > 1 && <label className="between month-jump">按月定位
      <select value="" onChange={e => document.getElementById('month-' + e.target.value)?.scrollIntoView()}>
        <option disabled value="">选择月份</option>
        {[...months].map(month => <option key={month}>{month}</option>)}
      </select>
    </label>}
    {rows.map((row, i) => {
      const month = row.date.slice(0, 7);
      const key = row.id || row.recordName;
      return <div className="contents" key={key} ref={active === key ? opened : null}>
        {grouped && month !== rows[i - 1]?.date.slice(0, 7) &&
          <h3 className="month-title" id={'month-' + month}>{month.replace('-', ' 年 ')} 月</h3>}
        <RecordRow {...props} row={row} open={active === key} reveal={show => setActive(show ? key : undefined)} />
      </div>;
    })}
  </>;
}
