'use client';

import { Button, Chip } from '@heroui/react';
import { Activity, Baby as Head, ChevronRight, Plus, Ruler, Star, Weight } from 'lucide-react';
import { getMeasureTypeLabel, getMeasureTypeUnit } from '@/lib/growth-standards';
import { displayNumber, measurementRows, measurementValue, measures } from '@/lib/growth-view';
import type { GrowthMetric, GrowthRecord } from '@/lib/types';

function Spark({ rows }: { rows: GrowthRecord[] }) {
  const points = rows.flatMap(row => row.height == null ? [] : [{ time: Date.parse(row.date), height: row.height }])
    .filter(point => Number.isFinite(point.time)).slice(0, 7).reverse();
  if (points.length === 0) return null;

  // Keep repeated measurements on the same date at the same horizontal position.
  const start = points[0].time;
  const duration = points[points.length - 1].time - start;
  const heights = points.map(point => point.height);
  const low = Math.min(...heights);
  const range = Math.max(...heights) - low;
  const xy = points.map(({ time, height }) => [
    duration ? 6 + 146 * (time - start) / duration : 79,
    range ? 53 - 45 * (height - low) / range : 31,
  ]);
  return (
    <svg className="spark" viewBox="0 0 158 64" aria-label="近期身高趋势">
      {duration > 0 && <polyline points={xy.join(' ')} stroke="#095f52" strokeWidth="5" fill="none" strokeLinejoin="round" />}
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4.7" fill="#ceffd8" stroke="#095f52" strokeWidth="3" />)}
    </svg>
  );
}

const icons = { height: Ruler, weight: Weight, headCircumference: Head, bmi: Activity };

export default function GrowthOverview({ records, percentile, onChart, onEdit, onAdd, onList }: {
  records: GrowthRecord[];
  percentile: (row: GrowthRecord, type: GrowthMetric) => string;
  onChart: (type: GrowthMetric) => void;
  onEdit: (row: GrowthRecord) => void;
  onAdd: () => void;
  onList: () => void;
}) {
  const ordered = measurementRows(records);
  return (
    <>
      <div className="hero"><h1>成长概览</h1><Star className="star" fill="#ffda3a" strokeWidth={2.6} /></div>
      <p className="date">{ordered.length ? '最近测量 · ' + ordered[0].date : '暂无测量'}</p>
      <div className="arena">
        <div>
          <h2 className="attributes">成长属性</h2>
          <div className="powers">
            {measures.map(type => {
              const Icon = icons[type];
              const latest = ordered.find(row => measurementValue(row, type) != null);
              const number = displayNumber(measurementValue(latest, type), type);
              return (
                <Button variant="ghost" className="power" data-metric={type} key={type} onPress={() => onChart(type)}>
                  <span className="caption"><Icon />{getMeasureTypeLabel(type)}</span>
                  <span className={number.length > 4 ? 'num compact' : 'num'}>
                    {number}{latest && <small>{getMeasureTypeUnit(type)}</small>}
                  </span>
                  {latest
                    ? <Chip>{percentile(latest, type)}</Chip>
                    : <span className="empty-measurement">暂无记录</span>}
                  {latest && latest.date !== ordered[0].date && <span className="measured">{latest.date}</span>}
                  {type === 'height' && latest && <Spark rows={ordered} />}
                </Button>
              );
            })}
          </div>
          <Button className="new" onPress={onAdd}><Plus strokeWidth={3.5} />新增记录</Button>
        </div>
        <section className="last">
          <div className="between">
            <h2>最近记录</h2>
            <Button variant="ghost" onPress={onList}>全部记录<ChevronRight /></Button>
          </div>
          {ordered.slice(0, 7).map(row => (
            <button key={row.id || row.recordName} className="row" onClick={() => onEdit(row)}>
              <span>{row.date}</span>
              <b>{measures.map(type => {
                const value = measurementValue(row, type);
                return value != null && (
                  <span key={type}>{getMeasureTypeLabel(type)} {displayNumber(value, type)} {getMeasureTypeUnit(type)}</span>
                );
              })}</b>
              <ChevronRight />
            </button>
          ))}
          {!ordered.length && <p>暂无记录</p>}
        </section>
      </div>
    </>
  );
}
