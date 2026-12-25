'use client';

import { ChevronRight } from 'lucide-react';
import { getMeasureTypeLabel, getMeasureTypeUnit } from '@/lib/growth-standards';
import { displayNumber, measurementValue } from '@/lib/growth-view';
import type { GrowthMetric, GrowthRecord } from '@/lib/types';

export default function GrowthRecordList({ rows, type, percentile, onEdit }: {
  rows: GrowthRecord[];
  type: GrowthMetric;
  percentile: (row: GrowthRecord, type: GrowthMetric) => string;
  onEdit: (row: GrowthRecord) => void;
}) {
  if (!rows.length) return <p className="py-8 text-center">暂无{getMeasureTypeLabel(type)}数据</p>;
  return rows.map(row => (
    <button className="row stat" key={row.id || row.recordName} onClick={() => onEdit(row)}>
      <span className="flex-1">{row.date}</span>
      <strong>{displayNumber(measurementValue(row, type), type)} {getMeasureTypeUnit(type)}</strong>
      <span className="percent">{percentile(row, type)}</span>
      <ChevronRight size={15} />
    </button>
  ));
}
