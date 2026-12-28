import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Chart, Plugin } from 'chart.js';
import { chartView, closestPoint, monthWindow, type MonthWindow } from '@/lib/chart-window';

type Point = { key: string; x: number; y: number; date: string };
type Touch = { x: number; y: number };
type Gesture = { start: Touch; width: number; anchor: number; distance?: number; inspecting: boolean };

export const crosshair: Plugin<'line'> = {
  id: 'measurementCursor',
  afterDraw(chart) {
    const active = chart.getActiveElements()[0];
    if (!active) return;
    const { x, y } = active.element;
    const { ctx, chartArea: area } = chart;
    const bubble = chart.canvas.parentElement?.querySelector<HTMLElement>('.point-bubble');
    if (bubble) {
      bubble.style.left = Math.max(0, Math.min(area.right - bubble.offsetWidth,
        x - bubble.offsetWidth / 2)) + 'px';
      bubble.style.top = (y > bubble.offsetHeight + 22 ? y - bubble.offsetHeight - 18 : y + 18) + 'px';
    }
    ctx.save();
    ctx.strokeStyle = String(chart.data.datasets[active.datasetIndex].borderColor);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x, area.top);
    ctx.lineTo(x, area.bottom);
    ctx.moveTo(area.left, y);
    ctx.lineTo(area.right, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffda3a';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  },
};

export function useExplorerState() {
  const [range, setRange] = useState<number | MonthWindow>();
  const [selection, setSelection] = useState<string>();
  return { range, setRange, selection, setSelection };
}

export function useChartExplorer(points: Point[], limit: number, theme: string, state: ReturnType<typeof useExplorerState>) {
  const chart = useRef<Chart<'line'> | null>(null);
  const touches = useRef(new Map<number, Touch>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ time: number; point: Touch } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const { range, setRange, selection, setSelection } = state;
  const view = chartView(range, points.at(-1)?.x, limit);
  const span = view.max - view.min;
  const zoomed = span < limit;
  // A background refresh can insert, remove or reorder rows while the cursor is open.
  const index = selection == null ? -1 : points.findIndex(point =>
    point.key === selection && point.x >= view.min && point.x <= view.max);
  const selected = points[index];

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const plot = chart.current;
    if (!plot) return;
    plot.setActiveElements(selected ? [{ datasetIndex: plot.data.datasets.length - 1, index }] : []);
    plot.draw();
  }, [index, selected, points, theme]);

  function move(width: number, anchor: number, fraction = 0.5) {
    setRange(width >= limit ? undefined : monthWindow(limit, width, anchor, fraction));
    setSelection(undefined);
  }

  function step(delta: number) {
    if (!points.length) return;
    const next = index < 0 ? (delta < 0 ? points.length - 1 : 0)
      : Math.max(0, Math.min(points.length - 1, index + delta));
    const x = points[next].x;
    if (x < view.min || x > view.max) setRange(monthWindow(limit, span, x, 0.5));
    setSelection(points[next].key);
  }

  function inspect(position: Touch) {
    const plot = chart.current;
    if (!plot) return;
    const x = plot.scales.x.getValueForPixel(position.x);
    const y = plot.scales.y.getValueForPixel(position.y);
    if (x != null && y != null) setSelection(points[closestPoint(points, view, x, y)]?.key);
  }

  function position(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    const plot = chart.current;
    if (!plot || event.button !== 0 || touches.current.size >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    touches.current.set(event.pointerId, position(event));
    clearTimeout(timer.current);
    const [a, b] = touches.current.values();
    const center = b ? (a.x + b.x) / 2 : a.x;
    const anchor = plot.scales.x.getValueForPixel(center) ?? 0;
    gesture.current = { start: a, width: span, anchor, inspecting: false,
      distance: b && Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)) };
    if (!b) timer.current = window.setTimeout(() => {
      if (!gesture.current) return;
      gesture.current.inspecting = true;
      inspect(a);
    }, 320);
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const action = gesture.current;
    const area = chart.current?.chartArea;
    if (!area || !action || !touches.current.has(event.pointerId)) return;
    touches.current.set(event.pointerId, position(event));
    const [a, b] = touches.current.values();
    if (b && action.distance) {
      const distance = Math.max(12, Math.hypot(a.x - b.x, a.y - b.y));
      move(action.width * action.distance / distance, action.anchor, ((a.x + b.x) / 2 - area.left) / area.width);
      return;
    }
    const dx = a.x - action.start.x;
    const dy = a.y - action.start.y;
    if (!action.inspecting) {
      if (Math.hypot(dx, dy) < 6) return;
      clearTimeout(timer.current);
      if (Math.abs(dy) > Math.abs(dx)) {
        gesture.current = null;
        return;
      }
      if (zoomed) {
        move(action.width, action.anchor, (a.x - area.left) / area.width);
        return;
      }
      action.inspecting = true;
    }
    inspect(a);
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (!touches.current.delete(event.pointerId)) return;
    clearTimeout(timer.current);
    const action = gesture.current;
    const point = position(event);
    const last = lastTap.current;
    lastTap.current = null;
    if (event.type === 'pointerup' && action && !action.distance && !action.inspecting &&
      Math.hypot(point.x - action.start.x, point.y - action.start.y) < 6) {
      if (last && event.timeStamp - last.time < 320 && Math.hypot(point.x - last.point.x, point.y - last.point.y) < 24) {
        move(limit, limit / 2);
      } else {
        inspect(point);
        lastTap.current = { time: event.timeStamp, point };
      }
    }
    gesture.current = null;
  }

  return {
    chart, view, selected, index, step, zoomed,
    zoom: () => move(span / 2, selected?.x ?? points.at(-1)?.x ?? (view.min + view.max) / 2),
    canZoom: span > 1,
    reset: () => move(limit, limit / 2),
    handlers: { onPointerDown: start, onPointerMove: drag, onPointerUp: end,
      onPointerCancel: end, onLostPointerCapture: end },
  };
}
