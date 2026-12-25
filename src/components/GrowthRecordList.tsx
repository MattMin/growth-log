'use client';

import { ChevronRight } from 'lucide-react';
import { getMeasureTypeLabel, getMeasureTypeUnit } from '@/lib/growth-standards';
import { displayNumber } from '@/lib/growth-view';
import type { GrowthRecord, MeasureType } from '@/lib/types';

export default function GrowthRecordList({ rows, type, percentile, onEdit }: {
  rows: GrowthRecord[];
  type: MeasureType;
  percentile: (row: GrowthRecord, type: MeasureType) => string;
  onEdit: (row: GrowthRecord) => void;
}) {
  if (!rows.length) return <p className="py-8 text-center">暂无{getMeasureTypeLabel(type)}数据</p>;
  return rows.map(row => (
    <button className="row stat" key={row.id || row.recordName} onClick={() => onEdit(row)}>
      <span className="flex-1">{row.date}</span>
      <strong>{displayNumber(row[type])} {getMeasureTypeUnit(type)}</strong>
      <span className="percent">{percentile(row, type)}</span>
      <ChevronRight size={15} />
    </button>
  ));
}
