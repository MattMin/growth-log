'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useData, useGrowthRecords } from '@/contexts/DataContext';
import type { GrowthMetric, GrowthRecord, GrowthStandard } from '@/lib/types';
import { Button } from '@heroui/react';
import { ArrowDownWideNarrow, ArrowUpWideNarrow, ChevronDown, ChevronLeft, ChevronUp, Download, Plus, Settings, Star, Upload } from 'lucide-react';
import { Options, Panel, Portrait } from '@/components/GameUI';
import GrowthOverview from '@/components/GrowthOverview';
import ShareOverview from '@/components/ShareOverview';
import ThemeToggle from '@/components/ThemeToggle';
import { calendarAge, localDate } from '@/lib/calendar-age';
import { displayNumber, measurementRows, measurementValue, measures } from '@/lib/growth-view';
import { calculateMeasurementAge, calculatePercentile, formatPercentile, getMeasureTypeLabel, getMeasureTypeUnit, AVAILABLE_STANDARDS } from '@/lib/growth-standards';
import GrowthRecordList from '@/components/GrowthRecordList';
import GrowthRecordForm from '@/components/GrowthRecordForm';
import GrowthChart from '@/components/GrowthChart';
import { SyncError, watchResume } from '@/lib/growth-sync';
import { measurementSummary, csvHeaders, duplicateDays } from '@/lib/measurements';
import CsvImport from '@/components/CsvImport';
import BabyDetailLoading, { GrowthPlaceholder } from './loading';
import { useGrowthNavigation } from './useGrowthNavigation';

const EMPTY_RECORDS: GrowthRecord[] = [];
const RECENT_RECORD_LIMIT = 4;

export default function BabyDetailPage() {
  const params = useParams();
  const babyId = params.id as string;
  return <BabyDetail key={babyId} babyId={babyId} />;
}

function BabyDetail({ babyId }: { babyId: string }) {
  const router = useRouter();
  const { babies, growthRecords, getBabyAvatar, refreshBabies, isSupabase, loading: initializing, cloudError, getGrowthRecords, addGrowthRecord, updateGrowthRecord, removeGrowthRecord } = useData();

  const baby = babies.find(b => (b.id || b.recordName) === babyId);
  const snapshot = useGrowthRecords(babyId);
  const lastRead = growthRecords.lastReadAt(babyId);
  const records = snapshot?.records ?? EMPTY_RECORDS;
  const hasRecords = snapshot?.records !== undefined;
  const hasBaby = Boolean(baby);
  const avatarVersion = baby?.version;
  const { viewMode, chartType, navigate, recordsExpanded, setRecordsExpanded } =
    useGrowthNavigation(babyId, hasBaby && hasRecords);
  const [notice, setNotice] = useState<{ message: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 2300);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [ascending, setAscending] = useState(false);
  const [full, setFull] = useState(false);
  const [avatar, setAvatar] = useState<{ id: string; src?: string }>();
  const [deleting, setDeleting] = useState<GrowthRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [showRecordForm, setShowRecordForm] = useState(false);
  // Edits already own a history entry. Only direct row deletion needs its own.
  const askDelete = useCallback((row: GrowthRecord) => {
    history.pushState({ ...history.state, deleteSheet: babyId, deleteKey: row.id || row.recordName }, '');
    setDeleting(row);
  }, [babyId]);
  const dismissDelete = () => {
    setDeleting(null);
    if (history.state?.deleteSheet === babyId) history.back();
  };
  useEffect(() => {
    const syncDelete = ({ state }: PopStateEvent) => {
      if (state?.deleteSheet === babyId) {
        const row = records.find(item => (item.id || item.recordName) === state.deleteKey);
        if (row) setDeleting(row);
      } else if (deleting && !showRecordForm) {
        if (busy) askDelete(deleting);
        else setDeleting(null);
      }
    };
    window.addEventListener('popstate', syncDelete);
    return () => window.removeEventListener('popstate', syncDelete);
  }, [babyId, busy, deleting, records, showRecordForm, askDelete]);
  const [editingRecord, setEditingRecord] = useState<GrowthRecord | null>(null);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const params = useSearchParams();
  const standard = params.get('standard') === 'CDC' ? 'CDC' : 'WHO';
  function setStandard(next: GrowthStandard) {
    const url = new URL(location.href);
    if (next === 'CDC') url.searchParams.set('standard', next);
    else url.searchParams.delete('standard');
    history.replaceState({ growth: history.state?.growth }, '', url);
  }

  const chartRef = useRef<{ highlight: (key: string) => void }>(null);
  const [selectedKey, setSelectedKey] = useState<string>();
  const [help, setHelp] = useState<GrowthMetric>();
  const explain = (type: GrowthMetric) => {
    history.pushState({ ...history.state, rankHelp: type }, '');
    setHelp(type);
  };
  const [switching, setSwitching] = useState(false);
  function openSwitcher() {
    history.pushState({ ...history.state, switchSheet: babyId }, '');
    setSwitching(true);
  }
  function closeSwitcher() {
    setSwitching(false);
    if (history.state?.switchSheet === babyId) history.back();
  }
  useEffect(() => {
    const sync = () => {
      setSwitching(history.state?.switchSheet === babyId);
      setHelp(measures.find(type => type === history.state?.rankHelp));
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [babyId]);
  const [focusMetric, setFocusMetric] = useState<GrowthMetric>();
  const [showSettings, setShowSettings] = useState(false);
  const recordsSectionRef = useRef<HTMLElement>(null);

  const cloudBabyId = baby?.id;
  useEffect(() => {
    const id = cloudBabyId;
    if (!id || !isSupabase) return;
    let active = true;
    getBabyAvatar(id).then(src => { if (active) setAvatar({ id, src }); });
    return () => { active = false; };
  }, [avatarVersion, cloudBabyId, getBabyAvatar, isSupabase]);

  const refreshRecords = useCallback(() => {
    // The cache exposes read errors to the relevant data section.
    void getGrowthRecords(babyId).catch(() => {});
  }, [babyId, getGrowthRecords]);

  useEffect(() => {
    if (isSupabase) void refreshBabies();
  }, [babyId, isSupabase, refreshBabies]);

  useEffect(() => {
    if (initializing || cloudError) return;
    if (!hasBaby) {
      router.replace('/dashboard');
      return;
    }
    refreshRecords();
    if (isSupabase) return watchResume(refreshRecords);
    const changed = (event: StorageEvent) => {
      if (event.key === 'growth-log-records' || event.key === null) refreshRecords();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [initializing, hasBaby, cloudError, isSupabase, router, refreshRecords]);

  useEffect(() => {
    // Forward can revisit a closed sheet. Resolve the latest cached row, never a discarded draft.
    const reopen = ({ state }: PopStateEvent) => {
      if (state?.recordSheet !== babyId || showRecordForm) return;
      const row = state.editKey
        ? records.find(item => (item.id || item.recordName) === state.editKey)
        : null;
      if (row === undefined) return;
      setEditingRecord(row);
      setShowRecordForm(true);
    };
    window.addEventListener('popstate', reopen);
    return () => window.removeEventListener('popstate', reopen);
  }, [babyId, records, showRecordForm]);

  const closeRecord = () => {
    setShowRecordForm(false);
    setEditingRecord(null);
    if (history.state?.recordSheet === babyId) history.back();
  };

  const handleSaveRecord = async (record: GrowthRecord, supplemental?: GrowthRecord) => {
    const original = editingRecord ?? supplemental;
    try {
      const saved = original ? await updateGrowthRecord(record, original) : await addGrowthRecord(record);
      const key = saved.id || saved.recordName;
      if (key && measurementValue(saved, chartType) != null) chartRef.current?.highlight(key);
      setNotice({ message: supplemental ? '记录已补充' : original ? '记录已更新' : '记录已添加' });
    } catch (error) {
      if (error instanceof SyncError && error.reason === 'conflict') {
        if (!confirm('这条记录已被修改或删除，本次未覆盖。确定关闭草稿并重新加载？取消可保留输入以便核对。')) return false;
      } else {
        alert(error instanceof SyncError ? error.message : '保存失败，请检查网络和编辑权限。');
        return false;
      }
    }
    refreshRecords();
    return true;
  };

  const handleDeleteRecord = async (record: GrowthRecord, onlyMetric = false) => {
    if (busy) return;
    setBusy(true);
    try {
      if (onlyMetric && chartType !== 'bmi') {
        await updateGrowthRecord({ ...record, [chartType]: undefined }, record);
        setNotice({ message: getMeasureTypeLabel(chartType) + '已移除' });
      } else {
        await removeGrowthRecord(record);
        setNotice({ message: '记录已删除' });
      }
      closeRecord();
    } catch (error) {
      alert(error instanceof SyncError ? error.message : '删除失败，请检查网络和编辑权限。');
      return;
    } finally {
      setBusy(false);
      dismissDelete();
    }
    refreshRecords();
  };

  const handleCsvExport = () => {
    if (records.length === 0) return;
    const header = csvHeaders.join(',');
    const rows = [...records]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(r => {
        const w = r.weight != null ? r.weight : '';
        const h = r.height != null ? r.height : '';
        const hc = r.headCircumference != null ? r.headCircumference : '';
        return `${r.date},${w},${h},${hc}`;
      });
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baby?.name || 'growth'}-data.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (cloudError) return (
    <Button onPress={() => void refreshBabies()}>数据加载失败，点击重试</Button>
  );
  if (!baby) return <BabyDetailLoading />;

  const recordError = snapshot?.failed && (
    <div className="panel my-3 flex items-center justify-between gap-3">
      <p role="alert">{hasRecords ? '无法更新记录，当前显示上次读取的数据。' : '无法读取成长记录。'}</p>
      <Button variant="secondary" onPress={refreshRecords}>重试</Button>
    </div>
  );

  const duplicates = duplicateDays(records);
  const chart = viewMode === 'chart';
  const overview = viewMode === 'overview';
  const rows = overview ? [] : measurementRows(records, chartType, !chart && ascending);
  const canExpandRecords = chart && rows.length > RECENT_RECORD_LIMIT;
  const showAllChartRecords = canExpandRecords && recordsExpanded;
  const latest = rows[0];
  const recent = rows.slice(0, RECENT_RECORD_LIMIT);
  const selectedRow = chart && selectedKey ? rows.find(row => (row.id || row.recordName) === selectedKey) : undefined;
  const showOlder = selectedRow && !showAllChartRecords && !recent.includes(selectedRow);
  const sex = baby.gender === 'male' ? '男孩' : '女孩';
  const beforeCdcBmi = (row: GrowthRecord) => standard === 'CDC' &&
    calculateMeasurementAge(baby.birthDate, row.date, 'bmi') < 24;
  const showBmiHelp = (overview || chartType === 'bmi') && records.some(row =>
    measurementValue(row, 'bmi') != null && beforeCdcBmi(row));
  const bmiHelp = showBmiHelp && (
    <div className="bmi-help">
      <span>CDC 的 BMI 参考值从 24 月龄开始。此前仅显示实测身高、体重计算的 BMI。</span>
      <Button variant="secondary" onPress={() => setStandard('WHO')}>切换 WHO</Button>
    </div>
  );
  const percentile = (row: GrowthRecord, type: GrowthMetric) => {
    const value = measurementValue(row, type);
    if (type === 'bmi' && beforeCdcBmi(row)) return '未满 2 岁';
    if (value == null) return '—';
    return formatPercentile(calculatePercentile(value, calculateMeasurementAge(baby.birthDate, row.date, type), type, baby.gender, standard));
  };
  const helpRow = help && measurementRows(records, help)[0];
  const rank = help && helpRow ? percentile(helpRow, help) : '—';
  const standards = <Options label="生长标准" items={AVAILABLE_STANDARDS} value={standard} onChange={setStandard} />;
  const csv = (
    <div className="csv">
      <Button variant="ghost" isDisabled={!hasRecords} onPress={() => { setShowSettings(false); setShowCsvImport(true); }}><Upload />导入</Button>
      <Button variant="ghost" onPress={handleCsvExport} isDisabled={!records.length}><Download />导出</Button>
    </div>
  );
  const changeMeasure = (type: GrowthMetric) => navigate(viewMode, type);
  const toggleRecords = () => {
    const section = recordsSectionRef.current;
    if (showAllChartRecords && section && section.getBoundingClientRect().top < 0) {
      section.scrollIntoView({ block: 'start' });
    }
    setRecordsExpanded(!showAllChartRecords);
  };
  const listRecords = () => {
    const available = [chartType, ...measures].find(type => records.some(row => measurementValue(row, type) != null));
    navigate('list', available);
  };
  const edit = (row: GrowthRecord | null, metric?: GrowthMetric) => {
    setFocusMetric(metric);
    // Back dismisses the sheet first. Keep drafts and measurements out of history.
    if (history.state?.recordSheet !== babyId) {
      history.pushState({ ...history.state, recordSheet: babyId, editKey: row?.id || row?.recordName }, '');
    }
    setEditingRecord(row);
    setShowRecordForm(true);
  };
  const add = () => edit(null, overview ? undefined : chartType);

  return (
    <div className={viewMode} data-updated={notice ? true : undefined}>
      <div className="record-notice" role="status" aria-atomic="true" data-html2canvas-ignore>
        {notice && <span>{notice.message}</span>}
      </div>
      <header className="player">
        {!overview && <Button isIconOnly variant="ghost" aria-label="返回成长概览" onPress={() => navigate('overview')}><ChevronLeft /></Button>}
        <button className="baby-link" aria-label="我的宝宝" onClick={openSwitcher}>
          <Portrait gender={baby.gender} avatar={baby.avatar ?? (avatar?.id === baby.id ? avatar?.src : undefined)} size={overview ? 58 : 42} />
          <span><b>{baby.name}<ChevronDown size={18} /></b>{calendarAge(baby.birthDate, localDate())}</span>
        </button>
        {!overview && <Button className="miniAdd" isIconOnly aria-label="新增记录" onPress={add}><Plus /></Button>}
        {overview && <ShareOverview name={baby.name} birthDate={baby.birthDate} records={records} disabled={!hasRecords} />}
        <Button isIconOnly variant="ghost" aria-label="选项" onPress={() => setShowSettings(true)}><Settings /></Button>
      </header>
      {duplicates.length > 0 && (
        <details className="panel mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <summary className="cursor-pointer">{duplicates.length} 天有多条记录，展开核对</summary>
          <p className="my-2">同一天可能测量多次。请确认后再编辑或删除，建议先导出备份。</p>
          {duplicates.map(({ date, kind, rows }) => (
            <div key={date} className="mt-3">
              <strong>{date} · {kind}</strong>
              {rows.map(row => (
                <div key={row.id || row.recordName} className="flex flex-wrap items-center gap-3 py-2 text-xs">
                  <span className="flex-1">体重 {row.weight ?? '—'} kg · 身高 {row.height ?? '—'} cm · 头围 {row.headCircumference ?? '—'} cm</span>
                  <button onClick={() => edit(row)}>编辑</button>
                  <button className="text-red-500" onClick={() => askDelete(row)}>删除</button>
                </div>
              ))}
            </div>
          ))}
        </details>
      )}

      {overview && <div className="hero"><h1>成长概览</h1><Star className="star" fill="#ffda3a" strokeWidth={2.6} /></div>}
      {snapshot?.slow && <div className="network-note" role="status">读取较慢，正在等待最新记录…</div>}
      {recordError}
      {overview && bmiHelp}
      {!hasRecords ? (
        <>
          {!overview && <Options label="测量项目" items={measures} value={chartType} onChange={changeMeasure} describe={getMeasureTypeLabel} />}
          {!snapshot?.failed && <GrowthPlaceholder />}
        </>
      ) : overview ? (
        <GrowthOverview records={records} percentile={percentile} onAdd={type => edit(null, type)} onEdit={edit}
          onChart={type => navigate('chart', type)} onList={listRecords} />
      ) : (
        <>
          <Options label="测量项目" items={measures} value={chartType} onChange={changeMeasure} describe={getMeasureTypeLabel} />
          <div className="layout">
            {chart ? (
              <section>
                <div className="between chart-heading">
                  <div>
                    <small>最新{getMeasureTypeLabel(chartType)}{latest && ' · ' + latest.date}</small>
                    <div className="value">
                      {displayNumber(measurementValue(latest, chartType), chartType)}<span>{getMeasureTypeUnit(chartType)}</span>
                      {latest && <button className="rank-help" aria-label={'百分位说明 ' + percentile(latest, chartType)}
                        onClick={() => explain(chartType)}>{percentile(latest, chartType)} ⓘ</button>}
                    </div>
                  </div>
                  <div className="std">{standards}</div>
                </div>
                {bmiHelp}
                <GrowthChart ref={chartRef} onSelection={setSelectedKey} key={chartType + standard + full} records={records} birthDate={baby.birthDate} gender={baby.gender} standard={standard}
                  measureType={chartType} babyName={baby.name} full={full} onToggleRange={() => setFull(value => !value)} />
              </section>
            ) : (
              <section className="between">
                <h2>{getMeasureTypeLabel(chartType)}记录 <em>{rows.length}</em></h2>
                <Button variant="ghost" onPress={() => setAscending(!ascending)}>
                  {ascending ? <ArrowUpWideNarrow /> : <ArrowDownWideNarrow />}{ascending ? '最早优先' : '最新优先'}
                </Button>
              </section>
            )}
            <section ref={recordsSectionRef}>
              {chart ? (
                <div className="between recent" data-expanded={showAllChartRecords}>
                  <h2>{showAllChartRecords ? '全部记录' : '近期记录'}</h2>
                  {canExpandRecords && (
                    <Button variant="ghost" aria-expanded={showAllChartRecords} aria-controls="growth-records" onPress={toggleRecords}>
                      {showAllChartRecords ? <>收起<ChevronUp /></> : <>查看全部<ChevronDown /></>}
                    </Button>
                  )}
                </div>
              ) : <div className="between my-3"><small>
                {standard} · {sex}百分位{chartType === 'bmi' && standard === 'CDC' && '（2 岁起）'}
              </small>{csv}</div>}
              {!chart && bmiHelp}
              <div id="growth-records">
                {showOlder && <GrowthRecordList grouped={false} onDelete={askDelete} rows={[selectedRow]}
                  selectedKey={selectedKey} type={chartType} percentile={percentile} onEdit={edit} />}
                <GrowthRecordList selectedKey={chart ? selectedKey : undefined} grouped={!chart} onDelete={askDelete} rows={chart && !showAllChartRecords ? recent : rows}
                  type={chartType} percentile={percentile} onEdit={edit} />
              </div>
            </section>
          </div>
        </>
      )}
      {help && (
        <Panel title="百分位说明" onClose={() => {
          setHelp(undefined);
          if (history.state?.rankHelp) history.back();
        }}>
          <h3>{getMeasureTypeLabel(help)} · {rank}</h3>
          <p>{standard} · {sex} · {helpRow?.date} {helpRow && calendarAge(baby.birthDate, helpRow.date)}</p>
          <p>{rank === '未满 2 岁' ? 'CDC 从 24 月龄开始提供 BMI 参考值，当前可切换 WHO 查看。'
            : rank === '—' ? '当前标准未提供对应的参考值。'
            : '在同龄、同性别的参考人群中，' +
              (rank === '>P99' ? '超过 99%' : rank === '<P1' ? '不足 1%' : '约 ' + rank.slice(1) + '%') +
              ' 的孩子该项测量值低于本次测量值。'}</p>
          <small>百分位没有好坏之分。建议结合多次测量看变化，单次结果不能用于诊断。</small>
        </Panel>
      )}
      {switching && (
        <Panel title="切换宝宝" onClose={closeSwitcher}>
          {babies.map(item => {
            const id = item.id || item.recordName;
            if (!id) return null;
            return <button className="row switch-baby" key={id} aria-current={id === babyId}
              onClick={() => {
                if (id === babyId) return closeSwitcher();
                const query = overview ? '' : (chart ? '?measure=' : '?view=list&measure=') + chartType;
                router.replace('/dashboard/baby/' + encodeURIComponent(id) + query +
                  (standard === 'CDC' ? (query ? '&' : '?') + 'standard=CDC' : ''));
              }}>
              <Portrait gender={item.gender} avatar={item.avatar} size={40} />
              <b>{item.name}</b><small>{calendarAge(item.birthDate, localDate())}</small>
              {id === babyId && <span aria-label="当前宝宝">✓</span>}
            </button>;
          })}
          <Button onPress={() => router.replace('/dashboard?add=1')}><Plus />添加宝宝</Button>
          <Button variant="secondary" onPress={() => router.replace('/dashboard')}>管理宝宝</Button>
        </Panel>
      )}
      {showSettings && (
        <Panel title="选项" onClose={() => setShowSettings(false)}>
          <div className="between"><div><h2>{baby.name}</h2><small>{sex} · 出生于 {baby.birthDate}</small></div><ThemeToggle /></div>
          <small>{isSupabase ? '云端' : '本机'}记录 · {lastRead
            ? '上次读取 ' + new Date(lastRead).toLocaleString('zh-CN', { hour12: false })
            : '尚未读取成功'}</small>
          <h3>生长标准</h3>
          {standards}
          <div className="between"><h3>CSV 数据</h3>{csv}</div>
          <Button variant="secondary" onPress={() => router.push('/dashboard')}>我的宝宝</Button>
        </Panel>
      )}
      {deleting && (
        <DeleteRecordPanel record={deleting} busy={busy} onClose={dismissDelete}
          metric={!overview && !showRecordForm && chartType !== 'bmi' ? chartType : undefined}
          onDelete={onlyMetric => handleDeleteRecord(deleting, onlyMetric)} />
      )}
      {/* Forms */}
      {showRecordForm && (
        <GrowthRecordForm records={records} focusMetric={focusMetric}
          babyId={babyId}
          birthDate={baby.birthDate}
          record={editingRecord}
          onSave={handleSaveRecord}
          onDelete={editingRecord ? () => setDeleting(editingRecord) : undefined}
          onCancel={closeRecord}
          deleting={Boolean(deleting)}
          onKeep={() => { if (!busy) setDeleting(null); }}
        />
      )}

      {showCsvImport && (
        <CsvImport
          babyId={babyId}
          birthDate={baby.birthDate}
          records={records}
          reload={() => getGrowthRecords(babyId, true)}
          onCancel={() => setShowCsvImport(false)}
        />
      )}
    </div>
  );
}

function DeleteRecordPanel({ record, metric, busy, onClose, onDelete }: {
  record: GrowthRecord;
  metric?: Exclude<GrowthMetric, 'bmi'>;
  busy: boolean;
  onClose: () => void;
  onDelete: (onlyMetric: boolean) => void;
}) {
  const [confirmAll, setConfirmAll] = useState(false);
  const partial = metric && record[metric] != null &&
    [record.height, record.weight, record.headCircumference].filter(value => value != null).length > 1;
  const choosing = partial && !confirmAll;
  const label = metric && getMeasureTypeLabel(metric);
  return (
    <Panel title={choosing ? '删除' + label + '记录？' : '删除整条记录'} busy={busy} onClose={onClose}>
      <p role="status">{choosing ? record.date + ' 还记录了其他测量值。' :
        '确定删除 ' + record.date + ' 的整条记录吗？以下测量值将全部删除。'}</p>
      <p className="measure-review">{measurementSummary(record)}</p>
      {choosing ? <>
        <Button className="w-full" isDisabled={busy} onPress={() => onDelete(true)}>
          仅移除{label}，保留其他测量
        </Button>
        <Button variant="ghost" className="red" isDisabled={busy} onPress={() => setConfirmAll(true)}>删除整条记录</Button>
      </> : <>
        {partial && <Button variant="secondary" isDisabled={busy} onPress={() => setConfirmAll(false)}>返回选择</Button>}
        <Button className="w-full destructive" variant="danger" isDisabled={busy} onPress={() => onDelete(false)}>确认删除</Button>
      </>}
      <Button variant="ghost" isDisabled={busy} onPress={onClose}>保留记录</Button>
    </Panel>
  );
}
