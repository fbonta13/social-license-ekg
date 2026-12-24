// Data access. Without Supabase env vars the app runs on the bundled demo data,
// so the interface works immediately (local dev, previews, sales demos).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Asset, SignalEvent, StreamStatus, WeeklyBrief } from '../../shared/types';
import { DEMO_ASSETS, DEMO_BRIEFS, DEMO_EVENTS, demoStreamStatus } from './demo';

export interface Repo {
  mode: 'demo' | 'live';
  client?: SupabaseClient;
  listAssets(): Promise<Asset[]>;
  events(assetId?: string): Promise<SignalEvent[]>;
  briefs(assetId: string): Promise<WeeklyBrief[]>;
  streamStatus(asset: Asset): Promise<StreamStatus[]>;
  saveAsset(a: Asset): Promise<void>;
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
/** VITE_APP_MODE=demo forces the bundled demo data even if database keys are present. */
const forceDemo = (import.meta.env.VITE_APP_MODE as string | undefined) === 'demo';

/** Addresses of the two deployments, for the switch in the header. Either may be empty. */
export const LIVE_URL = (import.meta.env.VITE_LIVE_URL as string | undefined) ?? '';
export const DEMO_URL = (import.meta.env.VITE_DEMO_URL as string | undefined) ?? '';

const localAssets: Asset[] = [];

const demoRepo: Repo = {
  mode: 'demo',
  async listAssets() { return [...DEMO_ASSETS, ...localAssets]; },
  async events(assetId) { return assetId ? DEMO_EVENTS.filter((e) => e.asset_id === assetId) : DEMO_EVENTS; },
  async briefs(assetId) { return DEMO_BRIEFS.filter((b) => b.asset_id === assetId); },
  async streamStatus(asset) { return demoStreamStatus(asset); },
  async saveAsset(a) { localAssets.push(a); },
};

function liveRepo(client: SupabaseClient): Repo {
  const must = <T,>(r: { data: T | null; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data as T; };
  return {
    mode: 'live',
    client,
    async listAssets() { return must(await client.from('assets').select('*').order('name')); },
    async events(assetId) {
      let q = client.from('events').select('*').gte('occurred_at', new Date(Date.now() - 26 * 7 * 86_400_000).toISOString()).order('occurred_at', { ascending: false }).limit(5000);
      if (assetId) q = q.eq('asset_id', assetId);
      return must(await q);
    },
    async briefs(assetId) { return must(await client.from('briefs').select('*').eq('asset_id', assetId).order('week_start', { ascending: false }).limit(12)); },
    async streamStatus(asset) { return must(await client.from('stream_status').select('*').eq('asset_id', asset.id)); },
    async saveAsset(a) { const { demo: _d, ...row } = a; must(await client.from('assets').upsert(row)); },
  };
}

export const repo: Repo = !forceDemo && url && key ? liveRepo(createClient(url, key)) : demoRepo;
