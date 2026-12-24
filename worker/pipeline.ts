// The pipeline: collect -> filter -> classify (LLM) -> cluster -> alerts -> weekly brief.
import { STREAM_BY_ID } from '../shared/streams';
import {
  BINDING_EVENT_TYPES, CHANNELS, CHANNEL_SHORT as CHANNEL_SHORT_FOR_PROMPT, SOURCE_FAMILIES,
  type Alert, type Asset, type SignalEvent, type StreamId, type WeeklyBrief,
} from '../shared/types';
import { analyseAsset, clusterEvents, weekStart, weeksBetween, weightOf, PHASE_LABEL, RESPONSE_LABEL, RULE_LABEL } from '../shared/engine';
import { COLLECTORS, type RawItem } from './collectors';
import { db, env, llmJson, mentionsAny, titleSimilarity } from './lib';

const DAY = 86_400_000;

async function assets(): Promise<Asset[]> {
  const { data, error } = await db().from('assets').select('*');
  if (error) throw error;
  return (data as Asset[]).filter((a) => !a.demo);
}

// ---------------------------------------------------------------- 1. collect

export async function collect() {
  for (const a of await assets()) {
    const wanted = new Set(a.streams.flatMap((s) => STREAM_BY_ID[s]?.collectors ?? []));
    const items: RawItem[] = [];
    const runs: [string, () => Promise<RawItem[]>][] = [
      ['gdelt', () => COLLECTORS.gdelt(a)], ['rss', () => COLLECTORS.rss(a)], ['telegram', () => COLLECTORS.telegram(a)],
      ['edgar', () => COLLECTORS.edgar(a)], ['pagewatch', () => COLLECTORS.pagewatch(a)], ['search', () => COLLECTORS.search(a)],
    ];
    for (const [name, run] of runs) {
      if (!wanted.has(name as never)) continue;
      try { items.push(...await run()); } catch (err) { console.warn(`${a.id} ${name}: ${(err as Error).message}`); }
    }
    // Insert; (asset_id, hash) is unique so re-seen items are ignored.
    if (items.length) {
      const { error } = await db().from('raw_items').upsert(items.map((i) => ({ ...i, status: 'new' })), { onConflict: 'asset_id,hash', ignoreDuplicates: true });
      if (error) console.warn(`${a.id} insert: ${error.message}`);
    }
    const now = new Date().toISOString();
    const byStream = new Map<StreamId, number>();
    for (const i of items) byStream.set(i.stream, (byStream.get(i.stream) ?? 0) + 1);
    await db().from('stream_status').upsert(a.streams.map((s) => ({
      asset_id: a.id, stream: s, last_polled_at: STREAM_BY_ID[s]?.mvp === 'planned' ? null : now,
      items_7d: byStream.get(s) ?? 0, status: STREAM_BY_ID[s]?.mvp === 'planned' ? 'not_configured' : 'ok',
      ...(byStream.get(s) ? { last_item_at: now } : {}),
    })), { onConflict: 'asset_id,stream' });
    console.log(`${a.id}: collected ${items.length} items`);
  }
}

// ---------------------------------------------------------------- 2. classify

interface Classified {
  i: number;
  relevant: boolean;
  channel: string; stance: string; issues: string[]; actor: string; actor_type: string; procedural_stage: string | null;
  authority: string; reach: string; source_family: string; protest_event: boolean;
  intensity: number; proximity: number; power: number; conversion: number;
  binding_type: string | null; corporate_progress_claim: boolean; confidence: number;
  summary_en: string; event_signature: string; occurred_on: string | null;
}

const SYSTEM = `You classify documents for a social-licence early-warning system for mining and energy assets.
For each document decide whether it is about the named asset, then score it. Be conservative: rumours and opinion pieces are informal; only court orders, permit decisions and government acts with legal force are "binding".
Return JSON: {"items":[...]} with one object per input document. For a document that is not about the asset, return only {"i": <index>, "relevant": false}. Otherwise use these keys:
i (input index), relevant (bool), channel (${CHANNELS.join('|')}), stance toward the project (supportive|opposing|neutral|mixed),
issues (array of water|land|consultation|heritage|benefits|violence|finance|law|labour|environment), actor, actor_type, procedural_stage (or null),
authority (binding|formal|informal), reach (local|regional|national|international), source_family (${SOURCE_FAMILIES.join('|')}),
protest_event (bool: reports a demonstration, blockade, strike or clash),
intensity, proximity, power, conversion (integers 0-3: strength of the signal; closeness of the actor to the asset; the actor's ability to change the outcome; likelihood this turns into a binding or commercial consequence),
binding_type (${BINDING_EVENT_TYPES.join('|')} or null; only for binding adverse decisions), corporate_progress_claim (bool: the operator says the project is on track),
confidence (0-1), summary_en (one or two plain English sentences, facts only), event_signature (actor + action + object, e.g. "community assembly rejects EIA modification"), occurred_on (YYYY-MM-DD if the document dates the event, else null).`;

export async function classify(batchSize = 8, maxBatches = Number(env('CLASSIFY_MAX_BATCHES', '40'))) {
  const all = await assets();
  const byId = new Map(all.map((a) => [a.id, a]));
  for (let b = 0; b < maxBatches; b++) {
    const { data: rows, error } = await db().from('raw_items').select('*').eq('status', 'new').order('fetched_at').limit(batchSize * 4);
    if (error) throw error;
    if (!rows?.length) break;
    // Cheap filter first: items that never mention the project dictionary never reach the LLM.
    const keep: typeof rows = [];
    for (const r of rows) {
      const a = byId.get(r.asset_id);
      const direct = ['X1', 'S1', 'S2', 'S3', 'S5', 'S6', 'S8', 'S9', 'S10', 'S15'].includes(r.stream); // chosen sources: always relevant enough to read
      if (!a || (!direct && !mentionsAny(`${r.title} ${r.text}`, a.aliases))) await db().from('raw_items').update({ status: 'irrelevant' }).eq('id', r.id);
      else keep.push(r);
    }
    const groups = new Map<string, typeof rows>();
    for (const r of keep) groups.set(r.asset_id, [...(groups.get(r.asset_id) ?? []), r]);
    for (const [assetId, items] of groups) {
      const a = byId.get(assetId)!;
      for (let k = 0; k < items.length; k += batchSize) {
        const chunk = items.slice(k, k + batchSize);
        const context = `Asset: ${a.name} (${a.commodity}, ${a.region}, ${a.country}). Operator: ${a.operator}. Stage: ${a.stage}.
Summary: ${a.summary}
Known actors: ${a.actors.map((x) => `${x.name} (${x.role})`).join('; ')}
Investors/partners: ${a.investors.map((x) => `${x.name} (${x.role})`).join('; ')}
Project dictionary: ${a.aliases.join('; ')}`;
        const docs = chunk.map((r, i) => `[${i}] stream=${r.stream} source=${r.source_name} date=${r.published_at ?? 'unknown'}\nTITLE: ${r.title}\nTEXT: ${String(r.text).slice(0, 2500)}`).join('\n\n');
        try {
          const out = await llmJson<{ items: Classified[] }>('classify', SYSTEM, `${context}\n\nDocuments:\n${docs}`, assetId);
          for (const c of out.items ?? []) {
            const r = chunk[c.i];
            if (!r) continue;
            if (!c.relevant) { await db().from('raw_items').update({ status: 'irrelevant' }).eq('id', r.id); continue; }
            const ev = toEvent(r, c);
            ev.cluster_id = await assignCluster(ev, c.event_signature);
            const { error: e2 } = await db().from('events').upsert({ ...ev, event_signature: c.event_signature, raw_item_id: r.id });
            if (e2) console.warn(e2.message);
            await db().from('raw_items').update({ status: 'classified' }).eq('id', r.id);
          }
        } catch (err) {
          console.warn(`classify ${assetId}: ${(err as Error).message}`);
          await db().from('raw_items').update({ status: 'error' }).in('id', chunk.map((r) => r.id));
        }
      }
    }
  }
}

const clamp = (n: unknown) => Math.max(0, Math.min(3, Math.round(Number(n) || 0)));
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);

function toEvent(r: any, c: Classified): SignalEvent {
  const stream: StreamId = c.protest_event && r.stream === 'S11' ? 'S12' : r.stream;
  const fallbackFamily = STREAM_BY_ID[r.stream]?.family ?? 'media';
  return {
    id: `ev-${r.id}`, asset_id: r.asset_id, cluster_id: '', stream,
    family: pick(c.source_family, SOURCE_FAMILIES, fallbackFamily),
    channel: pick(c.channel, CHANNELS, 'public'),
    occurred_at: c.occurred_on ? new Date(c.occurred_on).toISOString() : (r.published_at ?? r.fetched_at),
    published_at: r.published_at ?? r.fetched_at,
    title: r.title, summary: c.summary_en ?? '', source_name: r.source_name, source_url: r.url, language: r.language ?? 'und',
    actor: c.actor ?? '', actor_type: c.actor_type ?? '', procedural_stage: c.procedural_stage ?? null,
    issues: (c.issues ?? []) as SignalEvent['issues'],
    stance: pick(c.stance, ['supportive', 'opposing', 'neutral', 'mixed'] as const, 'neutral'),
    authority: pick(c.authority, ['binding', 'formal', 'informal'] as const, 'informal'),
    reach: pick(c.reach, ['local', 'regional', 'national', 'international'] as const, 'local'),
    dims: { intensity: clamp(c.intensity), proximity: clamp(c.proximity), power: clamp(c.power), conversion: clamp(c.conversion) },
    binding_type: c.binding_type && (BINDING_EVENT_TYPES as readonly string[]).includes(c.binding_type) ? c.binding_type as SignalEvent['binding_type'] : null,
    corporate_progress_claim: !!c.corporate_progress_claim,
    confidence: Math.max(0, Math.min(1, Number(c.confidence) || 0.5)),
    is_novel: true, doc_hash: r.hash,
  };
}

/** Same underlying event = similar title or same LLM event signature within ±5 days. Copies of one press release become one cluster. */
async function assignCluster(ev: SignalEvent, signature: string): Promise<string> {
  const t = new Date(ev.occurred_at).getTime();
  const { data } = await db().from('events').select('id,cluster_id,title,event_signature,occurred_at')
    .eq('asset_id', ev.asset_id).gte('occurred_at', new Date(t - 5 * DAY).toISOString()).lte('occurred_at', new Date(t + 5 * DAY).toISOString());
  for (const o of data ?? []) {
    if (titleSimilarity(o.title, ev.title) >= 0.5 || (signature && o.event_signature && titleSimilarity(o.event_signature, signature) >= 0.6)) {
      ev.is_novel = false;
      return o.cluster_id;
    }
  }
  return ev.id;
}

// ---------------------------------------------------------------- 3. alerts and notifications

async function loadEvents(assetId: string): Promise<SignalEvent[]> {
  const { data, error } = await db().from('events').select('*').eq('asset_id', assetId).gte('occurred_at', new Date(Date.now() - 30 * 7 * DAY).toISOString());
  if (error) throw error;
  return data as SignalEvent[];
}

const window20 = () => weeksBetween(new Date(Date.now() - 19 * 7 * DAY).toISOString(), new Date().toISOString());

export async function alerts() {
  for (const a of await assets()) {
    const view = analyseAsset(a.id, await loadEvents(a.id), window20());
    const { data: existing } = await db().from('alerts').select('id,status,notified_at').eq('asset_id', a.id);
    const known = new Map((existing ?? []).map((x) => [x.id, x]));
    const fresh: Alert[] = view.alerts.filter((x) => !known.has(x.id));
    // Keep analyst decisions (acknowledged / closed) on alerts we have seen before.
    await db().from('alerts').upsert(view.alerts.map((x) => ({ ...x, status: known.get(x.id)?.status ?? x.status })));
    const toSend = fresh.filter((x) => x.status === 'open');
    if (toSend.length) {
      await notify(`${a.name}: ${toSend.length} new alert${toSend.length > 1 ? 's' : ''}`,
        toSend.map((x) => `${RULE_LABEL[x.rule]}: ${x.title}\n${x.explanation}`).join('\n\n') + `\n\nPhase: ${PHASE_LABEL[view.phase]}. Suggested response: ${RESPONSE_LABEL[view.response]}.`);
      await db().from('alerts').update({ notified_at: new Date().toISOString() }).in('id', toSend.map((x) => x.id));
    }
    console.log(`${a.id}: ${view.alerts.length} alerts (${toSend.length} new), phase ${view.phase}`);
  }
}

/** Slack webhook and/or e-mail through Resend (free tier). Both optional. */
export async function notify(subject: string, text: string) {
  const app = process.env.APP_URL ? `\n\n${process.env.APP_URL}` : '';
  if (process.env.SLACK_WEBHOOK_URL) {
    await fetch(process.env.SLACK_WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: `*${subject}*\n${text}${app}` }) });
  }
  if (process.env.RESEND_API_KEY && process.env.ALERT_EMAIL_TO) {
    await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: JSON.stringify({ from: env('ALERT_EMAIL_FROM', 'EKG <onboarding@resend.dev>'), to: process.env.ALERT_EMAIL_TO.split(','), subject, text: text + app }),
    });
  }
  if (!process.env.SLACK_WEBHOOK_URL && !process.env.RESEND_API_KEY) console.log(`[notify] ${subject}\n${text}`);
}

// ---------------------------------------------------------------- 4. weekly brief

const BRIEF_SYSTEM = `You write the weekly social-licence brief for an investor or trading desk.
Plain English, no jargon, no hype. Three short paragraphs: what changed this week and how it connects to earlier signals; which channels the concern has spread into and whether independent sources corroborate it; what the suggested response means in practice and what to watch next week.
The phase and suggested response are already decided by explicit rules; explain them, do not change them. Cite sources by name in the text. Never invent facts that are not in the signals.
Return JSON {"headline": "...", "body": "paragraph\\n\\nparagraph\\n\\nparagraph"}.`;

export async function brief() {
  const wk = weekStart(new Date(Date.now() - 7 * DAY)); // brief covers the week that just ended
  for (const a of await assets()) {
    const evs = await loadEvents(a.id);
    const view = analyseAsset(a.id, evs, window20());
    const lastWeek = clusterEvents(evs).filter((c) => c.at >= new Date(wk).getTime() && c.at < new Date(wk).getTime() + 7 * DAY).sort((x, y) => Math.max(...y.events.map(weightOf)) - Math.max(...x.events.map(weightOf)));
    const earlier = clusterEvents(evs).filter((c) => c.at < new Date(wk).getTime() && c.adverse).sort((x, y) => y.at - x.at).slice(0, 12);
    const cur = view.series.at(-1)!;
    const fmt = (c: ReturnType<typeof clusterEvents>[number]) => {
      const e = [...c.events].sort((x, y) => weightOf(y) - weightOf(x))[0];
      return `- ${e.occurred_at.slice(0, 10)} [${CHANNEL_SHORT_FOR_PROMPT[e.channel]}, ${e.stance}, ${e.authority}] ${e.summary || e.title} (${e.source_name}; ${c.families.length} source families)`;
    };
    const prompt = `Asset: ${a.name}, ${a.commodity}, ${a.region}, ${a.country}. ${a.summary}
Phase: ${PHASE_LABEL[view.phase]}. Suggested response: ${RESPONSE_LABEL[view.response]}.
Channel scores this week (0-100): ${CHANNELS.map((c) => `${CHANNEL_SHORT_FOR_PROMPT[c]} ${cur.scores[c]}`).join(', ')}.
Open alerts: ${view.alerts.filter((x) => x.status === 'open').map((x) => `${RULE_LABEL[x.rule]}: ${x.title}`).join('; ') || 'none'}.
Upcoming deadlines: ${a.deadlines.map((d) => `${d.date} ${d.label}`).join('; ') || 'none'}.

Signals this week:
${lastWeek.map(fmt).join('\n') || '- none'}

Earlier adverse signals:
${earlier.map(fmt).join('\n') || '- none'}`;
    const out = await llmJson<{ headline: string; body: string }>('brief', BRIEF_SYSTEM, prompt, a.id);
    const row: WeeklyBrief = { id: `${a.id}-${wk}`, asset_id: a.id, week_start: wk, phase: view.phase, response: view.response, headline: out.headline, body: out.body, generated_by: env('LLM_MODEL') };
    await db().from('briefs').upsert(row);
    await notify(`${a.name}, week of ${wk}: ${out.headline}`, `${out.body}\n\nPhase: ${PHASE_LABEL[view.phase]}. Suggested response: ${RESPONSE_LABEL[view.response]}.`);
    console.log(`${a.id}: brief written`);
  }
}

// ---------------------------------------------------------------- demo seed

export async function seedDemo() {
  const { DEMO_ASSETS, DEMO_EVENTS, DEMO_BRIEFS } = await import('../src/data/demo');
  await db().from('assets').upsert(DEMO_ASSETS);
  for (let i = 0; i < DEMO_EVENTS.length; i += 200) await db().from('events').upsert(DEMO_EVENTS.slice(i, i + 200));
  await db().from('briefs').upsert(DEMO_BRIEFS);
  console.log(`Seeded ${DEMO_ASSETS.length} demo assets, ${DEMO_EVENTS.length} events.`);
}
