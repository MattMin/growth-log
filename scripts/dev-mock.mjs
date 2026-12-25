import { createServer } from 'node:http';
import next from 'next';

const hostname = '127.0.0.1';
const port = 3100;

process.env.NEXT_PUBLIC_SUPABASE_URL = '';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = '';
process.env.NEXT_TELEMETRY_DISABLED = '1';

const now = Date.now();
const daysAgo = days => new Date(now - days * 86_400_000).toISOString().slice(0, 10);

const history = { recordName: 'mock-growth-history', name: '小禾（测试）', birthDate: daysAgo(370), gender: 'female' };
const threshold = { recordName: 'mock-growth-threshold', name: '小舟（测试）', birthDate: daysAgo(140), gender: 'male' };
const historyRecords = Array.from({ length: 24 }, (_, index) => ({
  recordName: `${history.recordName}-${index}`,
  babyId: history.recordName,
  date: daysAgo(336 - index * 14),
  weight: Number((4.1 + Math.sqrt(index) * 1.13).toFixed(2)),
  ...(index % 7 === 0 ? { height: Number((53 + Math.sqrt(index) * 5.9).toFixed(1)) } : {}),
}));
const thresholdRecords = Array.from({ length: 5 }, (_, index) => ({
  recordName: `${threshold.recordName}-${index}`,
  babyId: threshold.recordName,
  date: daysAgo(112 - index * 25),
  weight: Number((4.5 + index * 0.7).toFixed(1)),
  height: 55 + index * 3,
  headCircumference: 37 + index,
}));

const fixtures = [
  { baby: history, records: historyRecords },
  { baby: threshold, records: thresholdRecords },
];

const mockPage = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<title>加载测试数据</title>
<p id="status">正在加载测试数据…</p>
<script>
  try {
    const babiesKey = 'growth-log-babies';
    const recordsKey = 'growth-log-records';
    const babies = JSON.parse(localStorage.getItem(babiesKey) ?? '[]');
    const records = JSON.parse(localStorage.getItem(recordsKey) ?? '[]');
    const fixtures = ${JSON.stringify(fixtures)};
    for (const { baby, records: measurements } of fixtures) {
      if (babies.some(existing => existing.recordName === baby.recordName)) continue;
      babies.push(baby);
      for (const measurement of measurements) {
        if (!records.some(existing => existing.recordName === measurement.recordName)) records.push(measurement);
      }
    }
    localStorage.setItem(recordsKey, JSON.stringify(records));
    localStorage.setItem(babiesKey, JSON.stringify(babies));
    location.replace('/dashboard');
  } catch {
    document.getElementById('status').textContent = '测试数据未能加载，请确认浏览器允许访问本地存储。';
  }
</script>
</html>`;

const app = next({ dev: true, hostname, port });
const handle = app.getRequestHandler();
await app.prepare();

const server = createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/__mock') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(mockPage);
    return;
  }
  void handle(request, response).catch(error => {
    console.error(error);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  });
});

server.once('error', error => {
  console.error(`启动测试服务器失败：${error.message}`);
  process.exit(1);
});
server.listen(port, hostname, () => {
  console.log(`打开 http://${hostname}:${port}/__mock 加载测试数据`);
});
