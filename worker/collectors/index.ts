// Collectors turn sources into RawItems. Each is cheap, polite and free unless noted.
import { XMLParser } from 'fast-xml-parser';
import type { Asset, StreamId } from '../../shared/types';
import { db, env, getText, mentionsAny, sha256, sleep, stripHtml, UA } from '../lib';

export interface RawItem {
  asset_id: string;
  stream: StreamId;
  url: string | null;
  title: string;
  text: string;
  source_name: string;
  language: string | null;
  published_at: string | null;
  hash: string;
}

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });
const since = (days: number) => Date.now() - days * 86_400_000;
const item = (r: Omit<RawItem, 'hash'>): RawItem => ({ ...r, hash: sha256(`${r.url ?? ''}|${r.title}`) });

/** Feeds on the asset are classified by shape: t.me/… = Telegram, edgar:CIK = SEC, rss/atom/xml = RSS, anything else = watched page. */
export function feedsOf(asset: Asset) {
  const out = { telegram: [] as string[], edgar: [] as string[], rss: [] as string[], pages: [] as { url: string; stream: StreamId }[] };
  for (const raw of asset.feeds ?? []) {
    const f = raw.trim();
    const m = f.match(/^(S\d+|X\d)\s+(.+)$/); // optional stream prefix, e.g. "S3 https://court.example/docket?id=..."
    const stream = (m?.[1] ?? null) as StreamId | null;
    const url = m ? m[2] : f;
    if (/(^|\/\/)t\.me\//.test(url) || url.startsWith('@')) out.telegram.push(url.replace(/^@/, '').replace(/^https?:\/\/t\.me\/(s\/)?/, ''));
    else if (url.startsWith('edgar:')) out.edgar.push(url.slice(6));
    else if (/rss|atom|\.xml|feed/i.test(url) && !stream) out.rss.push(url);
    else out.pages.push({ url, stream: stream ?? 'S1' });
  }
  return out;
}

// ---------------------------------------------------------------- GDELT DOC 2.0 (S11, S12) — free, no key, ~1 request / 5 s

export async function gdelt(asset: Asset, days = 2): Promise<RawItem[]> {
  const terms = asset.aliases.filter((a) => a.length >= 4).slice(0, 8).map((a) => `"${a.replace(/"/g, '')}"`);
  if (!terms.length) return [];
  const q = `(${terms.join(' OR ')})`;
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&format=json&maxrecords=75&sort=datedesc&timespan=${days * 24}h`;
  let body = '';
  for (let i = 0; i < 3; i++) {
    try { body = await getText(url); break; } catch { await sleep(6000 * (i + 1)); }
  }
  await sleep(5500);
  if (!body.trim().startsWith('{')) return [];
  const j = JSON.parse(body) as { articles?: { url: string; title: string; seendate: string; domain: string; language: string }[] };
  return (j.articles ?? []).map((a) => item({
    asset_id: asset.id, stream: 'S11', url: a.url, title: a.title, text: a.title, source_name: a.domain, language: a.language,
    published_at: a.seendate ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}T${a.seendate.slice(9, 11)}:${a.seendate.slice(11, 13)}:00Z` : null,
  }));
}

// ---------------------------------------------------------------- RSS: outlet feeds + Google News query feeds (S11, S4, S14, S8)

const GN_LOCALE: Record<string, [string, string]> = {
  es: ['es-419', 'US'], pt: ['pt-BR', 'BR'], fr: ['fr', 'FR'], id: ['id', 'ID'], sw: ['sw', 'KE'], en: ['en', 'US'], de: ['de', 'DE'],
};

export async function rss(asset: Asset, days = 3): Promise<RawItem[]> {
  const feeds = [...feedsOf(asset).rss];
  // One Google News search feed per language, querying the strongest aliases.
  const q = asset.aliases.slice(0, 5).map((a) => `"${a}"`).join(' OR ');
  for (const lang of asset.languages.length ? asset.languages : ['en']) {
    const [hl, gl] = GN_LOCALE[lang] ?? ['en', 'US'];
    feeds.push(`https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:${days}d`)}&hl=${hl}&gl=${gl}&ceid=${gl}:${hl.split('-')[0]}`);
  }
  const out: RawItem[] = [];
  for (const f of feeds) {
    try {
      const doc = xml.parse(await getText(f));
      const entries = doc?.rss?.channel?.item ?? doc?.feed?.entry ?? [];
      for (const e of Array.isArray(entries) ? entries : [entries]) {
        const title = String(e.title?.['#text'] ?? e.title ?? '').trim();
        const link = typeof e.link === 'string' ? e.link : e.link?.href ?? (Array.isArray(e.link) ? e.link[0]?.href : null);
        const date = e.pubDate ?? e.published ?? e.updated ?? null;
        const text = stripHtml(String(e.description ?? e.summary?.['#text'] ?? e.summary ?? e.content?.['#text'] ?? ''));
        if (date && new Date(date).getTime() < since(days)) continue;
        const isGoogle = f.includes('news.google.com');
        // Outlet feeds are broad: keep only items that mention the project dictionary.
        if (!isGoogle && !mentionsAny(`${title} ${text}`, asset.aliases)) continue;
        out.push(item({
          asset_id: asset.id, stream: 'S11', url: link, title, text: text.slice(0, 4000),
          source_name: isGoogle ? String(e.source?.['#text'] ?? 'Google News') : new URL(f).hostname, language: null,
          published_at: date ? new Date(date).toISOString() : null,
        }));
      }
    } catch (err) { console.warn(`rss ${f}: ${(err as Error).message}`); }
    await sleep(800);
  }
  return out;
}

// ---------------------------------------------------------------- Public Telegram channels via t.me/s/ web preview (X1) — free

export async function telegram(asset: Asset, days = 3): Promise<RawItem[]> {
  const out: RawItem[] = [];
  for (const ch of feedsOf(asset).telegram) {
    try {
      const html = await getText(`https://t.me/s/${encodeURIComponent(ch)}`);
      const blocks = html.split('tgme_widget_message_wrap').slice(1);
      for (const b of blocks) {
        const post = b.match(/data-post="([^"]+)"/)?.[1];
        const dt = b.match(/<time[^>]*datetime="([^"]+)"/)?.[1];
        const body = b.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1];
        if (!post || !body || (dt && new Date(dt).getTime() < since(days))) continue;
        const text = stripHtml(body);
        // Channels chosen for the asset are kept whole; they are local by design.
        out.push(item({ asset_id: asset.id, stream: 'X1', url: `https://t.me/${post}`, title: text.slice(0, 140), text: text.slice(0, 4000), source_name: `t.me/${ch}`, language: null, published_at: dt ?? null }));
      }
    } catch (err) { console.warn(`telegram ${ch}: ${(err as Error).message}`); }
    await sleep(1500);
  }
  return out;
}

// ---------------------------------------------------------------- SEC EDGAR submissions JSON (S8) — free, needs a descriptive User-Agent

const MATERIAL_FORMS = new Set(['8-K', '6-K', '10-Q', '10-K', '40-F', '20-F', 'S-1', 'F-1', '8-K/A', '6-K/A']);
export async function edgar(asset: Asset, days = 7): Promise<RawItem[]> {
  const out: RawItem[] = [];
  for (const cik of feedsOf(asset).edgar) {
    const padded = cik.replace(/\D/g, '').padStart(10, '0');
    try {
      const j = JSON.parse(await getText(`https://data.sec.gov/submissions/CIK${padded}.json`, { headers: { 'user-agent': UA } }));
      const r = j.filings.recent;
      for (let i = 0; i < r.form.length; i++) {
        if (!MATERIAL_FORMS.has(r.form[i]) || new Date(r.filingDate[i]).getTime() < since(days)) continue;
        const url = `https://www.sec.gov/Archives/edgar/data/${Number(padded)}/${r.accessionNumber[i].replace(/-/g, '')}/${r.primaryDocument[i]}`;
        let text = r.primaryDocDescription?.[i] ?? '';
        try { text = stripHtml(await getText(url, { headers: { 'user-agent': UA } })).slice(0, 12000); } catch { /* keep description */ }
        out.push(item({ asset_id: asset.id, stream: 'S8', url, title: `${j.name} ${r.form[i]} filed ${r.filingDate[i]}`, text, source_name: 'SEC EDGAR', language: 'en', published_at: new Date(r.filingDate[i]).toISOString() }));
        await sleep(300);
      }
    } catch (err) { console.warn(`edgar ${cik}: ${(err as Error).message}`); }
  }
  return out;
}

// ---------------------------------------------------------------- Page and PDF change watcher (S1, S2, S3, S5, S6, S9, S10, S15)

export async function pagewatch(asset: Asset): Promise<RawItem[]> {
  const out: RawItem[] = [];
  for (const { url, stream } of feedsOf(asset).pages) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`${res.status}`);
      const isPdf = (res.headers.get('content-type') ?? '').includes('pdf');
      const buf = Buffer.from(await res.arrayBuffer());
      const text = isPdf ? '' : stripHtml(buf.toString('utf8'));
      const hash = sha256(isPdf ? buf : text);
      const { data: prev } = await db().from('page_watch').select('last_hash,last_text').eq('asset_id', asset.id).eq('url', url).maybeSingle();
      await db().from('page_watch').upsert({ asset_id: asset.id, url, stream, last_hash: hash, last_text: text.slice(0, 200_000), last_checked: new Date().toISOString() });
      if (!prev || prev.last_hash === hash) continue; // first sighting sets the baseline
      const before = new Set((prev.last_text ?? '').split('\n'));
      const added = text.split('\n').filter((l) => l.trim().length > 20 && !before.has(l)).slice(0, 60).join('\n');
      out.push(item({
        asset_id: asset.id, stream, url, title: `Change detected on ${new URL(url).hostname}${isPdf ? ' (PDF replaced)' : ''}`,
        text: isPdf ? 'The PDF at this address changed. Text extraction for PDFs arrives in phase 2.' : `New or changed lines:\n${added}`,
        source_name: new URL(url).hostname, language: null, published_at: new Date().toISOString(),
      }));
    } catch (err) { console.warn(`pagewatch ${url}: ${(err as Error).message}`); }
    await sleep(1000);
  }
  return out;
}

// ---------------------------------------------------------------- Web search gap-filler (S2, S3, S20) — paid, capped per asset per day

type SearchHit = { title: string; url: string; text: string; date: string | null };

async function searchProvider(query: string, days: number): Promise<SearchHit[]> {
  const provider = process.env.SEARCH_PROVIDER ?? '';
  const key = process.env.SEARCH_API_KEY ?? '';
  if (!provider || !key) return [];
  const post = async (url: string, headers: Record<string, string>, body: unknown) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`${provider} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  };
  // Check request shapes against each provider's current docs before going live.
  if (provider === 'perplexity') {
    const j = await post('https://api.perplexity.ai/search', { authorization: `Bearer ${key}` }, { query, max_results: 8 });
    return (j.results ?? []).map((r: any) => ({ title: r.title, url: r.url, text: r.snippet ?? '', date: r.date ?? null }));
  }
  if (provider === 'exa') {
    const j = await post('https://api.exa.ai/search', { 'x-api-key': key }, { query, numResults: 8, startPublishedDate: new Date(since(days)).toISOString(), contents: { text: { maxCharacters: 2000 } } });
    return (j.results ?? []).map((r: any) => ({ title: r.title, url: r.url, text: r.text ?? '', date: r.publishedDate ?? null }));
  }
  if (provider === 'tavily') {
    const j = await post('https://api.tavily.com/search', { authorization: `Bearer ${key}` }, { query, max_results: 8, days, topic: 'news' });
    return (j.results ?? []).map((r: any) => ({ title: r.title, url: r.url, text: r.content ?? '', date: r.published_date ?? null }));
  }
  throw new Error(`Unknown SEARCH_PROVIDER ${provider}`);
}

const SEARCH_TEMPLATES: { stream: StreamId; q: (name: string, lang: string) => string }[] = [
  { stream: 'S2', q: (n, l) => l === 'es' ? `${n} resolución ministerial OR decreto` : l === 'pt' ? `${n} portaria OR decreto` : `${n} ministerial decree OR gazette` },
  { stream: 'S3', q: (n, l) => l === 'es' ? `${n} tribunal OR amparo OR demanda` : l === 'pt' ? `${n} tribunal OR liminar OR ação` : `${n} court OR injunction OR lawsuit` },
  { stream: 'S20', q: (n) => `${n} offtake OR buyer OR export OR sanctions` },
];

export async function search(asset: Asset, days = 3): Promise<RawItem[]> {
  const cap = Number(env('SEARCH_MAX_QUERIES_PER_ASSET', '3'));
  const name = asset.aliases[0] ?? asset.name;
  const lang = asset.languages[0] ?? 'en';
  const out: RawItem[] = [];
  for (const t of SEARCH_TEMPLATES.filter((t) => asset.streams.includes(t.stream)).slice(0, cap)) {
    try {
      for (const h of await searchProvider(`"${name}" ${t.q('', lang)}`, days)) {
        out.push(item({ asset_id: asset.id, stream: t.stream, url: h.url, title: h.title, text: h.text.slice(0, 4000), source_name: (() => { try { return new URL(h.url).hostname; } catch { return 'search'; } })(), language: null, published_at: h.date ? new Date(h.date).toISOString() : null }));
      }
    } catch (err) { console.warn(`search ${t.stream}: ${(err as Error).message}`); }
  }
  return out;
}

export const COLLECTORS = { gdelt, rss, telegram, edgar, pagewatch, search } as const;
