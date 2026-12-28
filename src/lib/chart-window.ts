export type MonthWindow = { min: number; max: number };

export function monthWindow(limit: number, width: number, anchor: number, fraction: number): MonthWindow {
  const span = Math.min(limit, Math.max(1, width));
  const min = Math.max(0, Math.min(limit - span, anchor - span * fraction));
  return { min, max: min + span };
}

// Repeated measurements can share an age. Break ties by distance to the touch vertically.
export function closestPoint(points: { x: number; y: number }[], view: MonthWindow, x: number, y: number) {
  let best = -1;
  points.forEach((point, index) => {
    if (point.x < view.min || point.x > view.max) return;
    const dx = Math.abs(point.x - x);
    const previous = points[best];
    if (!previous || dx < Math.abs(previous.x - x) ||
      (dx === Math.abs(previous.x - x) && Math.abs(point.y - y) < Math.abs(previous.y - y))) best = index;
  });
  return best;
}

// A preset follows the newest measurement. Panning and pinching freeze the bounds.
export function chartView(range: number | MonthWindow | undefined, latest: number | undefined, limit: number): MonthWindow {
  if (typeof range === 'number' && latest != null && range < limit) {
    return {
      min: Math.max(0, latest - range),
      max: Math.min(limit, Math.max(range, latest + 0.15)),
    };
  }
  if (typeof range === 'object' && range.max <= limit) return range;
  return { min: 0, max: limit };
}
