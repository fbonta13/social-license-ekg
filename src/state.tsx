import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Asset, SignalEvent } from '../shared/types';
import { analyseAsset, weeksBetween, type AssetView } from '../shared/engine';
import { repo } from './data/repo';

export const WEEKS_SHOWN = 20;

interface Ctx {
  assets: Asset[];
  events: SignalEvent[];
  weeks: string[];
  views: Record<string, AssetView>;
  loading: boolean;
  error: string | null;
  reload: () => void;
  addAsset: (a: Asset) => Promise<void>;
}

const C = createContext<Ctx | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [events, setEvents] = useState<SignalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setLoading(true);
    Promise.all([repo.listAssets(), repo.events()])
      .then(([a, e]) => { if (live) { setAssets(a); setEvents(e); setError(null); } })
      .catch((err) => live && setError(String(err.message ?? err)))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [tick]);

  const weeks = useMemo(() => weeksBetween(new Date(Date.now() - (WEEKS_SHOWN - 1) * 7 * 86_400_000).toISOString(), new Date().toISOString()), []);

  const views = useMemo(() => {
    const out: Record<string, AssetView> = {};
    for (const a of assets) out[a.id] = analyseAsset(a.id, events.filter((e) => e.asset_id === a.id), weeks);
    return out;
  }, [assets, events, weeks]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const addAsset = useCallback(async (a: Asset) => { await repo.saveAsset(a); reload(); }, [reload]);

  return <C.Provider value={{ assets, events, weeks, views, loading, error, reload, addAsset }}>{children}</C.Provider>;
}

export function useData() {
  const c = useContext(C);
  if (!c) throw new Error('useData outside provider');
  return c;
}

// Tiny hash router on plain #names (hosted previews only pass plain names through):
// #portfolio (or empty)  #asset-<id>  #new  #sources
export function useRoute(): string[] {
  const [h, setH] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => { setH(window.location.hash); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const name = h.replace(/^#\/?/, '');
  if (name.startsWith('asset-')) return ['asset', name.slice(6)];
  return name && name !== 'portfolio' ? [name] : [];
}

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const fmtDateY = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
