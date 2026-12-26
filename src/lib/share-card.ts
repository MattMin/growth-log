import { calendarAge, localDate } from './calendar-age';
import { getMeasureTypeLabel, getMeasureTypeUnit } from './growth-standards';
import { displayNumber, measurementRows, measurementValue, measures } from './growth-view';
import type { GrowthRecord } from './types';

// Draw an allowlisted snapshot, independent of the dashboard, photos, dialogs and device size.
export function drawShareCard(name: string, birthDate: string, records: GrowthRecord[], dark: boolean, limited = false) {
  const rows = measurementRows(records);
  const date = rows[0]?.date ?? localDate();
  const metrics = measures.filter(type => rows.some(row => measurementValue(row, type) != null));
  const canvas = document.createElement('canvas');
  const width = 420;
  const height = 184 + 108 * Math.max(1, metrics.length);
  canvas.width = width * 3;
  canvas.height = height * 3;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法绘制图片');
  ctx.scale(3, 3);
  const edge = '#10224a';
  const ink = dark ? '#f4f8ff' : edge;
  const text = (value: string, x: number, y: number, size: number, color: string, maxWidth: number) => {
    ctx.font = '900 ' + size + 'px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, maxWidth);
  };
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.fillStyle = color;
    ctx.shadowColor = edge;
    ctx.shadowOffsetY = 12;
    ctx.fill();
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = edge;
    ctx.stroke();
  };
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, dark ? '#193f86' : '#338eff');
  sky.addColorStop(1, dark ? '#0b1840' : '#1449bb');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(338, 54);
  for (let i = 0; i < 16; i++) {
    ctx.rotate(Math.PI / 8);
    ctx.fillStyle = '#ffffff0d';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(800, -68);
    ctx.lineTo(800, 68);
    ctx.fill();
  }
  ctx.restore();
  text('★  成长记录', 25, 38, 18, '#ffdf4a', 174);
  text(limited ? date.slice(0, 7) : date, 285, 38, 17, 'white', 112);
  const label = Array.from(limited ? '' : name);
  const title = label.length > 12 ? label.slice(0, 12).join('') + '…' : label.join('');
  text(title || '宝宝', 25, 87, 34, edge, 366);
  text(title || '宝宝', 25, 84, 34, 'white', 366);
  text('最近测量时  ·  ' + calendarAge(birthDate, date, limited), 26, 116, 16, 'white', 365);
  const colors = { height: '#59e7ad', weight: '#b69bff', headCircumference: '#ffc55b', bmi: '#73d5ff' };
  metrics.forEach((type, i) => {
    const data = rows.flatMap(row => {
      const value = measurementValue(row, type);
      return value == null ? [] : [{ date: row.date, value }];
    }).slice(0, 7).reverse();
    const latest = data[data.length - 1];
    const y = 134 + i * 108;
    box(20, y, 380, 94, dark ? '#1c345e' : '#fffbea');
    ctx.fillStyle = colors[type];
    ctx.beginPath();
    ctx.roundRect(32, y + 12, 7, 70, 4);
    ctx.fill();
    text(getMeasureTypeLabel(type), 50, y + 26, 15, ink, 118);
    text(displayNumber(latest.value, type) + ' ' + getMeasureTypeUnit(type), 49, y + 58, 25, ink, 164);
    text(limited ? latest.date.slice(0, 7) : latest.date, 50, y + 79, 13, dark ? '#bfd3ef' : '#536486', 150);
    const values = data.map(item => item.value);
    const first = Date.parse(data[0].date);
    const duration = Date.parse(latest.date) - first;
    const min = Math.min(...values);
    const range = Math.max(...values) - min;
    const points = data.map(item => ({
      x: duration ? 226 + 149 * (Date.parse(item.date) - first) / duration : 301,
      y: y + (range ? 62 - 32 * (item.value - min) / range : 47),
    }));
    if (duration) {
      text(displayNumber(values[0], type), 215, y + 83, 12, ink, 60);
      text(displayNumber(latest.value, type), 344, y + 83, 12, ink, 45);
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = dark ? colors[type] : '#264d8a';
    ctx.beginPath();
    for (const point of points) ctx.lineTo(point.x, point.y);
    if (duration) ctx.stroke();
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = colors[type];
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });
  if (!metrics.length) text('暂无测量记录', 25, 188, 20, 'white', 350);
  text('各项趋势取最近 7 次以内的测量', 25, height - 18, 13, '#e0edff', 366);
  return canvas;
}
