import { useLayoutEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { asMeasure } from '@/lib/growth-view';

type View = 'overview' | 'chart' | 'list';
type Entry = { babyId: string; key: string; overviewDistance?: number };

// Only offsets live here. Each visit to the same URL has its own history entry.
const offsets = new Map<string, number>();

function currentEntry(babyId: string): Entry | undefined {
  const entry = history.state?.growth;
  return entry?.babyId === babyId ? entry : undefined;
}

export function useGrowthNavigation(babyId: string, ready: boolean) {
  const params = useSearchParams();
  const measure = asMeasure(params.get('measure'));
  const viewMode: View = params.get('view') === 'list' ? 'list' : measure ? 'chart' : 'overview';
  const chartType = measure ?? 'weight';
  const recordsExpanded = params.get('expanded') === '1';

  useLayoutEffect(() => {
    if (!ready) return;
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    let entry = currentEntry(babyId);
    if (!entry) {
      entry = { babyId, key: crypto.randomUUID?.() ?? Math.random().toString(36) };
      history.replaceState({ ...history.state, growth: entry }, '');
    }
    const { key } = entry;
    window.scrollTo(0, offsets.get(key) ?? 0);
    const remember = () => {
      if (currentEntry(babyId)?.key === key) offsets.set(key, window.scrollY);
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.removeEventListener('scroll', remember);
      history.scrollRestoration = previous;
    };
  }, [babyId, ready, viewMode, chartType]);

  function navigate(view: View, type = chartType) {
    if (view === viewMode && type === chartType) return;
    const current = currentEntry(babyId);
    if (current) offsets.set(current.key, window.scrollY);
    // The header goes straight to the originating overview, skipping metric changes.
    // A dashboard shortcut has no originating overview in this history chain.
    if (view === 'overview' && current?.overviewDistance) {
      history.go(-current.overviewDistance);
      return;
    }
    const url = new URL(location.href);
    url.searchParams.delete('expanded');
    url.searchParams.delete('view');
    url.searchParams.delete('measure');
    if (view === 'list') url.searchParams.set('view', 'list');
    if (view !== 'overview') url.searchParams.set('measure', type);
    const growth: Entry = { babyId, key: crypto.randomUUID?.() ?? Math.random().toString(36) };
    if (viewMode === 'overview') growth.overviewDistance = 1;
    else if (current?.overviewDistance) growth.overviewDistance = current.overviewDistance + 1;
    // Next patches the native History API to update useSearchParams without a fetch.
    history.pushState({ growth }, '', url);
  }

  function setRecordsExpanded(expanded: boolean) {
    const url = new URL(location.href);
    if (expanded) url.searchParams.set('expanded', '1');
    else url.searchParams.delete('expanded');
    history.replaceState({ growth: currentEntry(babyId) }, '', url);
  }

  return { viewMode, chartType, navigate, recordsExpanded, setRecordsExpanded };
}
