'use client';

import { useTheme } from '@/contexts/ThemeContext';
import { useMemo } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  type ChartData,
  type ChartOptions,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { GrowthRecord, MeasureType } from '@/lib/types';
import { getPercentileData, getPercentileLabel, percentileKeys, calculateAgeInMonths, getMeasureTypeLabel, getMeasureTypeUnit } from '@/lib/growth-standards';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

interface GrowthChartProps {
  records: GrowthRecord[];
  birthDate: string;
  gender: 'male' | 'female';
  standard: string;
  measureType: MeasureType;
  babyName: string;
  full: boolean;
}

export default function GrowthChart({ records, birthDate, gender, standard, measureType, babyName, full }: GrowthChartProps) {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const ink = dark ? '#c4dafa' : '#445578';
  const measurement = dark ? '#53e8ce' : '#0062c9';
  const babyPoints = useMemo(() => records.flatMap(record => {
    const x = calculateAgeInMonths(birthDate, record.date);
    const y = record[measureType];
    return Number.isFinite(x) && y != null && Number.isFinite(y) && y > 0 ? [{ x, y }] : [];
  }).sort((a, b) => a.x - b.x), [records, birthDate, measureType]);

  const percentileData = useMemo(() => getPercentileData(
    standard, measureType, gender, babyPoints.map(point => point.x)
  ), [standard, measureType, gender, babyPoints]);

  const months = percentileData.months;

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
    P3:  { color: 'rgba(156, 163, 175, 0.5)', width: 1, dash: [4, 4] },
    P15: { color: 'rgba(156, 163, 175, 0.6)', width: 1, dash: [] },
    P50: { color: dark ? '#f1cd66' : '#947338', width: 2, dash: [5, 3] },
    P85: { color: 'rgba(156, 163, 175, 0.6)', width: 1, dash: [] },
    P97: { color: 'rgba(156, 163, 175, 0.5)', width: 1, dash: [4, 4] },
    P99: { color: 'rgba(156, 163, 175, 0.3)', width: 1, dash: [4, 4] },
  };

  const datasets: ChartData<'line'>['datasets'] = [];

  // Add percentile lines
  percentileKeys.forEach((key, index) => {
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

  const chartData: ChartData<'line'> = { datasets };

  const unit = getMeasureTypeUnit(measureType);

  // Limit x-axis to latest measurement + 2 months
  const maxDataMonth = babyPoints.length > 0 ? babyPoints[babyPoints.length - 1].x : 12;
  const xAxisMax = full ? Math.max(maxDataMonth, months[months.length - 1]) : maxDataMonth + 2;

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
      ctx.font = '10px sans-serif';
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

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    layout: {
      padding: {
        right: 39,
      },
    },
    interaction: {
      mode: 'nearest',
      intersect: false,
    },
    scales: {
      x: {
        type: 'linear',
        title: {
          display: true,
          text: '年龄 (月)',
          color: ink,
        },
        min: 0,
        max: xAxisMax,
        ticks: {
          maxTicksLimit: 8,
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
      tooltip: {
        callbacks: {
          label: (ctx) => {
            if (ctx.dataset.order === -1) {
              return `${babyName}: ${ctx.parsed.y} ${unit} (${(ctx.parsed.x ?? 0).toFixed(1)} 月)`;
            }
            return `${ctx.dataset.label}: ${ctx.parsed.y?.toFixed(2)} ${unit}`;
          },
        },
      },
    },
  };

  return (
    <div className="w-full">
      <div className="plot">
        <Line key={theme} data={chartData} options={options} plugins={[rightLabelPlugin]}
          aria-label={babyName + ' · ' + getMeasureTypeLabel(measureType) + '生长曲线'} />
      </div>
      <small>
        {standard} 参考范围 0–{months[months.length - 1]} 月龄
        {measureType === 'height' && ' · 24 月龄前按卧位身长，此后按站立身高'}
      </small>
    </div>
  );
}
