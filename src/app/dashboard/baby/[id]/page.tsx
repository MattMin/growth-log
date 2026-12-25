'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useData } from '@/contexts/DataContext';
import { GrowthRecord, MeasureType } from '@/lib/types';
import { Button, Chip, Spinner } from '@heroui/react';
import { ArrowDownWideNarrow, ArrowUpWideNarrow, ChevronDown, ChevronLeft, ChevronUp, Download, Expand, Plus, Settings, Shrink, Upload } from 'lucide-react';
import { Options, Panel, Portrait } from '@/components/GameUI';
import GrowthOverview from '@/components/GrowthOverview';
import ShareOverview from '@/components/ShareOverview';
import ThemeToggle from '@/components/ThemeToggle';
import { calendarAge, localDate } from '@/lib/calendar-age';
import { asMeasure, displayNumber, measurementRows, measures } from '@/lib/growth-view';
import { calculateAgeInMonths, calculatePercentile, formatPercentile, getMeasureTypeLabel, getMeasureTypeUnit, AVAILABLE_STANDARDS } from '@/lib/growth-standards';
import GrowthRecordList from '@/components/GrowthRecordList';
import GrowthRecordForm from '@/components/GrowthRecordForm';
import GrowthChart from '@/components/GrowthChart';
import { SyncError } from '@/lib/growth-sync';
import { csvHeaders, duplicateDays } from '@/lib/measurements';
import CsvImport from '@/components/CsvImport';

type ViewMode = 'overview' | 'list' | 'chart';
const RECENT_RECORD_LIMIT = 8;

export default function BabyDetailPage() {
  const params = useParams();
  const router = useRouter();
  const babyId = params.id as string;
  const { babies, getBabyAvatar, refreshBabies, isSupabase, loading: initializing, cloudError, getGrowthRecords, addGrowthRecord, updateGrowthRecord, removeGrowthRecord } = useData();

  const baby = babies.find(b => (b.id || b.recordName) === babyId);
  const [failed, setFailed] = useState(false);
  const [records, setRecords] = useState<GrowthRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const shortcut = asMeasure(useSearchParams().get('measure'));
  const [viewMode, setViewMode] = useState<ViewMode>(shortcut ? 'chart' : 'overview');
  const [recordsExpanded, setRecordsExpanded] = useState(false);
  const [ascending, setAscending] = useState(false);
  const [full, setFull] = useState(false);
  const [avatar, setAvatar] = useState<{ id: string; src?: string }>();
  const [deleting, setDeleting] = useState<GrowthRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [showRecordForm, setShowRecordForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState<GrowthRecord | null>(null);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [standard, setStandard] = useState('WHO');
  const [chartType, setChartType] = useState<MeasureType>(shortcut ?? 'weight');
  const [showSettings, setShowSettings] = useState(false);
  const overviewRef = useRef<HTMLDivElement>(null);
  const recordsSectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const id = baby?.id;
    if (!id || !isSupabase) return;
    let active = true;
    getBabyAvatar(id).then(src => { if (active) setAvatar({ id, src }); });
    return () => { active = false; };
  }, [baby, getBabyAvatar, isSupabase]);

  const request = useRef(0);
  const loadRecords = useCallback(async () => {
    const sequence = ++request.current;
    const data = await getGrowthRecords(babyId);
    if (sequence === request.current) setRecords(data);
    return data;
  }, [babyId, getGrowthRecords]);

  useEffect(() => {
    if (isSupabase) void refreshBabies();
  }, [babyId, isSupabase, refreshBabies]);

  useEffect(() => {
    if (initializing) return;
    if (!baby) {
      router.replace('/dashboard');
      return;
    }
    const sequence = ++request.current;
    getGrowthRecords(babyId).then(data => {
      if (sequence !== request.current) return;
      setRecords(data);
      setLoading(false);
      setFailed(false);
    }).catch(() => {
      if (sequence === request.current) setFailed(true);
    });
  }, [initializing, baby, router, babyId, getGrowthRecords]);

  const handleSaveRecord = async (record: GrowthRecord) => {
    try {
      if (editingRecord) await updateGrowthRecord(record, editingRecord);
      else await addGrowthRecord(record);
    } catch (error) {
      if (error instanceof SyncError && error.reason === 'conflict') {
        if (!confirm('这条记录已被修改或删除，本次未覆盖。确定关闭草稿并重新加载？取消可保留输入以便核对。')) return;
      } else {
        alert(error instanceof SyncError ? error.message : '保存失败，请检查网络和编辑权限。');
        return;
      }
    }
    setShowRecordForm(false);
    setEditingRecord(null);
    await loadRecords().catch(() => setFailed(true));
  };

  const handleDeleteRecord = async (record: GrowthRecord) => {
    if (busy) return;
    setBusy(true);
    try {
      await removeGrowthRecord(record);
      setShowRecordForm(false);
      setEditingRecord(null);
    } catch (error) {
      alert(error instanceof SyncError ? error.message : '删除失败，请检查网络和编辑权限。');
      return;
    } finally {
      setBusy(false);
      setDeleting(null);
    }
    await loadRecords().catch(() => setFailed(true));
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

  if (failed || cloudError) return (
    <Button onPress={() => window.location.reload()}>数据加载失败，点击重试</Button>
  );
  if (loading || !baby) return <div className="loading"><Spinner aria-label="加载中" /></div>;

  const duplicates = duplicateDays(records);
  const chart = viewMode === 'chart';
  const overview = viewMode === 'overview';
  const rows = overview ? [] : measurementRows(records, chartType, !chart && ascending);
  const canExpandRecords = chart && rows.length > RECENT_RECORD_LIMIT;
  const showAllChartRecords = canExpandRecords && recordsExpanded;
  const latest = rows[0];
  const sex = baby.gender === 'male' ? '男孩' : '女孩';
  const percentile = (row: GrowthRecord, type: MeasureType) => {
    const value = row[type];
    if (value == null) return '—';
    return formatPercentile(calculatePercentile(value, calculateAgeInMonths(baby.birthDate, row.date), type, baby.gender, standard));
  };
  const standards = <Options label="生长标准" items={AVAILABLE_STANDARDS} value={standard} onChange={setStandard} />;
  const csv = (
    <div className="csv">
      <Button variant="ghost" onPress={() => { setShowSettings(false); setShowCsvImport(true); }}><Upload />导入</Button>
      <Button variant="ghost" onPress={handleCsvExport} isDisabled={!records.length}><Download />导出</Button>
    </div>
  );
  const navigate = (view: ViewMode) => {
    setRecordsExpanded(false);
    setViewMode(view);
    window.scrollTo(0, 0);
  };
  const changeMeasure = (type: MeasureType) => {
    setRecordsExpanded(false);
    setChartType(type);
  };
  const toggleRecords = () => {
    const section = recordsSectionRef.current;
    if (showAllChartRecords && section && section.getBoundingClientRect().top < 0) {
      section.scrollIntoView({ block: 'start' });
    }
    setRecordsExpanded(!showAllChartRecords);
  };
  const returnToOverview = () => {
    navigate('overview');
    if (shortcut) {
      const url = new URL(window.location.href);
      url.searchParams.delete('measure');
      window.history.replaceState(null, '', url);
    }
  };
  const listRecords = () => {
    // A baby may have only one measurement type, e.g. after a partial CSV import.
    if (!records.some(row => row[chartType] != null)) {
      const available = measures.find(type => records.some(row => row[type] != null));
      if (available) setChartType(available);
    }
    navigate('list');
  };
  const add = () => { setEditingRecord(null); setShowRecordForm(true); };
  const edit = (row: GrowthRecord) => { setEditingRecord(row); setShowRecordForm(true); };

  return (
    <div className={viewMode} ref={overview ? overviewRef : undefined}>
      <header className="player">
        {!overview && <Button isIconOnly variant="ghost" aria-label="返回成长概览" onPress={returnToOverview}><ChevronLeft /></Button>}
        <button className="baby-link" aria-label="我的宝宝" onClick={() => router.push('/dashboard')}>
          <Portrait gender={baby.gender} avatar={baby.avatar ?? (avatar?.id === baby.id ? avatar?.src : undefined)} size={overview ? 58 : 42} />
          <span><b>{baby.name}<ChevronDown size={18} /></b>{calendarAge(baby.birthDate, localDate())}</span>
        </button>
        {!overview && <Button className="miniAdd" isIconOnly aria-label="新增记录" onPress={add}><Plus /></Button>}
        {overview && <ShareOverview overviewRef={overviewRef} />}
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
                  <button className="text-red-500" onClick={() => setDeleting(row)}>删除</button>
                </div>
              ))}
            </div>
          ))}
        </details>
      )}

      {overview ? (
        <GrowthOverview records={records} percentile={percentile} onAdd={add} onEdit={edit}
          onChart={type => { setChartType(type); navigate('chart'); }} onList={listRecords} />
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
                      {displayNumber(latest?.[chartType])}<span>{getMeasureTypeUnit(chartType)}</span>
                      {latest && <Chip>{percentile(latest, chartType)}</Chip>}
                    </div>
                  </div>
                  <div className="std">{standards}</div>
                </div>
                <div className="between legend">
                  <small><i />{baby.name}<i className="dash" />P50<i className="band" />P1–P99</small>
                  <Button variant="ghost" isIconOnly aria-label={full ? '聚焦测量区间' : '完整参考范围'} onPress={() => setFull(!full)}>
                    {full ? <Shrink /> : <Expand />}
                  </Button>
                </div>
                <GrowthChart records={records} birthDate={baby.birthDate} gender={baby.gender} standard={standard}
                  measureType={chartType} babyName={baby.name} full={full} />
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
              ) : <div className="between my-3"><small>{standard} · {sex}百分位</small>{csv}</div>}
              <div id="growth-records">
                <GrowthRecordList rows={chart && !showAllChartRecords ? rows.slice(0, RECENT_RECORD_LIMIT) : rows}
                  type={chartType} percentile={percentile} onEdit={edit} />
              </div>
            </section>
          </div>
        </>
      )}
      {showSettings && (
        <Panel title="选项" onClose={() => setShowSettings(false)}>
          <div className="between"><div><h2>{baby.name}</h2><small>{sex} · 出生于 {baby.birthDate}</small></div><ThemeToggle /></div>
          <h3>生长标准</h3>
          {standards}
          <div className="between"><h3>CSV 数据</h3>{csv}</div>
          <Button variant="secondary" onPress={() => router.push('/dashboard')}>我的宝宝</Button>
        </Panel>
      )}
      {deleting && (
        <Panel title="删除整条记录" busy={busy} onClose={() => setDeleting(null)}>
          <p>确定删除 {deleting.date} 的整条记录（包括所有测量值）吗？</p>
          <Button className="w-full destructive" variant="danger" isDisabled={busy} onPress={() => handleDeleteRecord(deleting)}>确认删除</Button>
          <Button variant="ghost" isDisabled={busy} onPress={() => setDeleting(null)}>保留记录</Button>
        </Panel>
      )}
      {/* Forms */}
      {showRecordForm && (
        <GrowthRecordForm
          babyId={babyId}
          birthDate={baby.birthDate}
          record={editingRecord}
          onSave={handleSaveRecord}
          onDelete={editingRecord ? () => setDeleting(editingRecord) : undefined}
          onCancel={() => { setShowRecordForm(false); setEditingRecord(null); }}
        />
      )}

      {showCsvImport && (
        <CsvImport
          babyId={babyId}
          birthDate={baby.birthDate}
          records={records}
          reload={loadRecords}
          onCancel={() => setShowCsvImport(false)}
        />
      )}
    </div>
  );
}
