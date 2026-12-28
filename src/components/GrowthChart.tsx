'use client';

import { useTheme } from '@/contexts/ThemeContext';
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import { crosshair, useChartExplorer, useExplorerState } from './useChartExplorer';
import { Maximize2, X, ChevronLeft, ChevronRight, Ruler, RotateCcw, ZoomIn } from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Legend,
  Filler,
  type ChartData,
  type ChartOptions,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import type { GrowthMetric, GrowthRecord, GrowthStandard } from '@/lib/types';
import { calculateMeasurementAge, calculatePercentile, formatPercentile, getPercentileData, getPercentileLabel, percentileKeys, getMeasureTypeLabel, getMeasureTypeUnit } from '@/lib/growth-standards';
import { monthWindow } from '@/lib/chart-window';
import { calendarAge } from '@/lib/calendar-age';
import { changeLabel, displayNumber, measurementValue } from '@/lib/growth-view';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Legend, Filler);

interface GrowthChartProps {
  ref?: React.Ref<{ highlight: (key: string) => void }>;
  records: GrowthRecord[];
  birthDate: string;
  gender: 'male' | 'female';
  standard: GrowthStandard;
  measureType: GrowthMetric;
  babyName: string;
  full: boolean;
  onToggleRange: () => void;
  onSelection: (key?: string) => void;
}

export default function GrowthChart({ ref, ...props }: GrowthChartProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const state = useExplorerState();
  const highlightTimer = useRef<number | undefined>(undefined);
  const { setSelection } = state;
  useImperativeHandle(ref, () => ({
    highlight(key) {
      clearTimeout(highlightTimer.current);
      setSelection(key);
      highlightTimer.current = window.setTimeout(() => {
        setSelection(current => current === key ? undefined : current);
      }, 2500);
    },
  }), [setSelection]);
  useEffect(() => () => clearTimeout(highlightTimer.current), []);
  useEffect(() => {
    const sync = () => {
      if (history.state?.curveScreen) {
        dialog.current?.showModal();
        setExpanded(true);
      } else {
        dialog.current?.close();
        setExpanded(false);
      }
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  function close() {
    setExpanded(false);
    if (history.state?.curveScreen) history.back();
  }
  return <>
    <Plot {...props} state={state} enlarge={() => {
      history.pushState({ ...history.state, curveScreen: true }, '');
      setExpanded(true);
      dialog.current?.showModal();
    }} />
    <dialog className="curve-screen" ref={dialog} aria-label="全屏曲线" onClose={close}>
      <div className="between">
        <h2>{getMeasureTypeLabel(props.measureType)} · {props.standard}</h2>
        <Button aria-label="退出全屏" isIconOnly onPress={() => dialog.current?.close()}><X /></Button>
      </div>
      {expanded && <Plot {...props} state={state} />}
    </dialog>
  </>;
}

function Plot({ state, enlarge, onSelection, records, birthDate, gender, standard, measureType, babyName, full, onToggleRange }: GrowthChartProps & { state: ReturnType<typeof useExplorerState>; enlarge?: () => void }) {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const ink = dark ? '#c4dafa' : '#445578';
  const measurement = dark ? '#53e8ce' : '#0062c9';
  const babyPoints = useMemo(() => records.flatMap((record, position) => {
    const x = calculateMeasurementAge(birthDate, record.date, measureType);
    const y = measurementValue(record, measureType);
    if (!Number.isFinite(x) || y == null || !Number.isFinite(y) || y <= 0) return [];
    return [{ x, y, date: record.date, key: record.id || record.recordName || String(position) }];
  }).sort((a, b) => a.x - b.x), [records, birthDate, measureType]);

  const percentileData = useMemo(() => getPercentileData(
    standard, measureType, gender, babyPoints.map(point => point.x)
  ), [standard, measureType, gender, babyPoints]);

  const months = percentileData.months;
  const firstMonth = months[0];
  const lastMonth = months[months.length - 1];
  const maxDataMonth = babyPoints.length ? babyPoints[babyPoints.length - 1].x : 12;
  const xAxisMax = full ? Math.max(maxDataMonth, lastMonth) : maxDataMonth + 2;
  const { selected, view, index, handlers, chart, step, zoomed, canZoom, zoom, reset } =
    useChartExplorer(babyPoints, xAxisMax, theme, state);
  const primary = Boolean(enlarge);
  useEffect(() => {
    if (primary) onSelection(selected?.key);
  }, [primary, selected?.key, onSelection]);
  const showReference = full || maxDataMonth >= firstMonth;

  // Dragging the cursor should only redraw the crosshair, not rebuild every LMS series.
  const chartData = useMemo<ChartData<'line'>>(() => {
    // Percentile band colors (light shading)
    const bandColors = [
      'rgba(156, 163, 175, 0.08)', // P1-P3
      'rgba(156, 163, 175, 0.12)', // P3-P15
      'rgba(156, 163, 175, 0.18)', // P15-P50
      'rgba(156, 163, 175, 0.18)', // P50-P85
      'rgba(156, 163, 175, 0.12)', // P85-P97
      'rgba(156, 163, 175, 0.08)', // P97-P99
    ];

    const percentileLineStyles: Record<string, { color: string; width: number; dash: number[] }> = {
      P1:  { color: 'rgba(156, 163, 175, 0.3)', width: 1, dash: [4, 4] },
      P3:  { color: 'rgba(156, 163, 175, 0.34)', width: 1, dash: [4, 4] },
      P15: { color: 'rgba(156, 163, 175, 0.4)', width: 1, dash: [] },
      P50: { color: dark ? '#f1cd66' : '#947338', width: 2, dash: [5, 3] },
      P85: { color: 'rgba(156, 163, 175, 0.4)', width: 1, dash: [] },
      P97: { color: 'rgba(156, 163, 175, 0.34)', width: 1, dash: [4, 4] },
      P99: { color: 'rgba(156, 163, 175, 0.3)', width: 1, dash: [4, 4] },
    };

    const datasets: ChartData<'line'>['datasets'] = [];

    // Add percentile lines
    (showReference ? percentileKeys : []).forEach((key, index) => {
      const style = percentileLineStyles[key];
      datasets.push({
        label: getPercentileLabel(key),
        data: months.map((m, idx) => ({ x: m, y: percentileData[key][idx] })),
        borderColor: style.color,
        borderWidth: style.width,
        borderDash: style.dash,
        pointRadius: 0,
        fill: index === 0 ? false : '-1',
        backgroundColor: bandColors[index - 1],
        tension: 0,
      });
    });

    // Add baby's data line
    datasets.push({
      label: babyName,
      data: babyPoints,
      borderColor: measurement,
      backgroundColor: measurement,
      borderWidth: 2.5,
      pointRadius: 4,
      pointBackgroundColor: 'white',
      pointBorderColor: measurement,
      pointBorderWidth: 2,
      fill: false,
      tension: 0,
      order: -1, // Draw on top
    });

    return { datasets };
  }, [babyName, babyPoints, dark, measurement, months, percentileData, showReference]);

  const unit = getMeasureTypeUnit(measureType);

  // Find the x value to use for right-side labels (the visible max)
  const labelsToAnnotate = percentileKeys.map(getPercentileLabel);

  // Custom plugin to draw percentile labels on the right side of the chart
  const rightLabelPlugin = {
    id: 'rightLabels',
    afterDraw(chart: ChartJS<'line'>) {
      const { ctx, chartArea, scales } = chart;
      const yScale = scales.y;
      if (!yScale) return;
      const visibleXMax = scales.x.max;
      const labels: { text: string; y: number }[] = [];

      chart.data.datasets.forEach((dataset) => {
        if (dataset.order === -1 || !labelsToAnnotate.includes(dataset.label as string)) return;
        const data = dataset.data as { x: number; y: number }[];
        if (!data || data.length < 2) return;

        // Find the y value at visibleXMax by interpolation
        let yAtMax: number | null = null;
        // At 24 months use the standing-height side of the transition.
        for (let j = data.length - 2; j >= 0; j--) {
          if (data[j].x <= visibleXMax && data[j + 1].x >= visibleXMax) {
            const t = (visibleXMax - data[j].x) / (data[j + 1].x - data[j].x);
            yAtMax = data[j].y + t * (data[j + 1].y - data[j].y);
            break;
          }
        }
        if (yAtMax === null) return;

        labels.push({ text: dataset.label as string, y: yScale.getPixelForValue(yAtMax) });
      });

      // Keep labels readable even when several reference lines end within a few pixels.
      labels.sort((a, b) => a.y - b.y);
      const gap = Math.min(13, chartArea.height / Math.max(labels.length, 1));
      let next = chartArea.top + gap / 2;
      ctx.save();
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = ink;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.6;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      labels.forEach(({ text, y }, i) => {
        const bottom = chartArea.bottom - (labels.length - i - 0.5) * gap;
        const labelY = Math.min(bottom, Math.max(next, y));
        ctx.beginPath();
        ctx.moveTo(chartArea.right, y);
        ctx.lineTo(chartArea.right + 10, labelY);
        ctx.stroke();
        ctx.fillText(text, chartArea.right + 13, labelY);
        next = labelY + gap;
      });
      ctx.restore();
    },
  };

  const options = useMemo<ChartOptions<'line'>>(() => ({
    responsive: true,
    animation: false,
    events: [],
    maintainAspectRatio: false,
    layout: {
      padding: {
        right: 43,
      },
    },
    scales: {
      x: {
        type: 'linear',
        title: {
          display: true,
          text: '年龄 (月)',
          color: ink,
        },
        min: view.min,
        max: view.max,
        ticks: {
          maxTicksLimit: 6,
          maxRotation: 0,
          includeBounds: false,
          font: { size: 12, weight: 'bold' },
          callback: value => String(Number(Number(value).toFixed(2))),
          color: ink,
        },
        grid: {
          color: 'rgba(156, 163, 175, 0.15)',
        },
      },
      y: {
        title: {
          display: true,
          text: unit,
          color: ink,
        },
        ticks: {
          maxTicksLimit: 6,
          color: ink,
        },
        grid: {
          color: 'rgba(156, 163, 175, 0.15)',
        },
      },
    },
    plugins: {
      legend: {
        display: false,
      },
      tooltip: { enabled: false },
    },
  }), [ink, unit, view.min, view.max]);
  const rank = selected && calculatePercentile(selected.y, selected.x, measureType, gender, standard);

  return (
    <div className="w-full">
      <div className="between legend">
        <small><i />{babyName}{showReference && <><i className="dash" />P50<i className="band" />P1–P99</>}</small>
        <div className="chart-actions">
          <Button variant="ghost" aria-label={full ? '聚焦测量区间' : '完整参考范围'} onPress={onToggleRange}>
            <Ruler />{full ? '测量区间' : '完整参考范围'}
          </Button>
          {enlarge && <Button variant="ghost" aria-label="全屏查看" onPress={enlarge}><Maximize2 />全屏</Button>}
        </div>
      </div>
      <div className="plot" {...handlers} onContextMenu={event => event.preventDefault()}>
        <Line ref={chart} key={theme} data={chartData} options={options} plugins={[rightLabelPlugin, crosshair]}
          aria-label={babyName + ' · ' + getMeasureTypeLabel(measureType) + '生长曲线'} />
        {selected && <div className="point-bubble" aria-hidden>
          <span>{selected.date} · {calendarAge(birthDate, selected.date)}</span>
          <b>{displayNumber(selected.y, measureType)} {unit} {rank != null && ' · ' + formatPercentile(rank)}</b>
        </div>}
      </div>
      <div className="range-picker" role="group" aria-label="截至最近测量的时间范围">
        {[3, 6, 12, 0].map(width => {
          const active = width ? zoomed && state.range === width : !zoomed;
          return <button key={width} aria-pressed={active} disabled={!!width && (!babyPoints.length || width >= xAxisMax)}
            onClick={() => {
              state.setSelection(undefined);
              state.setRange(width || undefined);
            }}>{width === 12 ? '近1年' : width ? '近' + width + '个月' : '全部'}</button>;
        })}
      </div>
      {babyPoints.length > 0 && (maxDataMonth > view.max || maxDataMonth < view.min) &&
        <button className="return-latest" onClick={() => {
          state.setRange(monthWindow(xAxisMax, view.max - view.min, maxDataMonth + 0.15, 1));
          state.setSelection(babyPoints.at(-1)!.key);
        }}>回到最新</button>}
      <div className="plot-tools" role="group" aria-label="浏览测量点"
        onKeyDown={event => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            step(event.key === 'ArrowLeft' ? -1 : 1);
          }
          if (event.key === 'Escape') reset();
        }}>
        <Button isIconOnly variant="ghost" aria-label="上一条测量" isDisabled={!babyPoints.length || index === 0}
          onPress={() => step(-1)}><ChevronLeft /></Button>
        <output aria-live="polite">
          {selected ? <>
            <span className="sr-only">{selected.date} · {calendarAge(birthDate, selected.date)} · {displayNumber(selected.y, measureType)} {unit}
              {rank != null && ' · ' + formatPercentile(rank)}</span>
            <small>第 {index + 1} / {babyPoints.length} 条</small>
            <b>{index > 0 ? '较上次 ' + changeLabel(selected.y, babyPoints[index - 1].y, measureType, unit) : '首次测量'}</b>
          </> : !babyPoints.length ? '暂无测量点' : <>
            <b>长按查看数据</b>
            <small>{zoomed ? '左右滑动平移' : '双指缩放时间轴'}</small>
          </>}
        </output>
        <Button isIconOnly variant="ghost" aria-label="下一条测量" isDisabled={!babyPoints.length || index === babyPoints.length - 1}
          onPress={() => step(1)}><ChevronRight /></Button>
        <Button isIconOnly variant="ghost" aria-label="放大时间轴" isDisabled={!canZoom}
          onPress={zoom}><ZoomIn /></Button>
        <Button className={zoomed || selected ? undefined : "idle-reset"} isIconOnly variant="ghost" aria-label="重置视图" isDisabled={!zoomed && !selected}
          onPress={reset}><RotateCcw /></Button>
      </div>
      <small className="reference-note">
        {standard} 参考范围 {firstMonth}–{lastMonth} 月龄
        {(measureType === 'height' || (measureType === 'bmi' && standard === 'WHO')) &&
          ' · 24 月龄前按卧位身长，此后按站立身高'}
      </small>
    </div>
  );
}
