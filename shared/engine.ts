// Scoring, alert rules and phase logic. Pure functions, used by both the web app
// (to render the EKG and the demo) and the worker (to persist alerts and briefs).
import {
  AUTHORITATIVE_FAMILIES, CHANNELS,
  type Alert, type AlertRule, type Channel, type Phase, type Response, type SignalEvent, type SourceFamily,
} from './types';

const DAY = 86_400_000;

export function weekStart(d: string | Date): string {
  const x = new Date(d);
  const day = (x.getUTCDay() + 6) % 7; // Monday = 0
  const m = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate() - day));
  return m.toISOString().slice(0, 10);
}

export function weeksBetween(fromIso: string, toIso: string): string[] {
  const out: string[] = [];
  let t = new Date(weekStart(fromIso)).getTime();
  const end = new Date(weekStart(toIso)).getTime();
  while (t <= end) { out.push(new Date(t).toISOString().slice(0, 10)); t += 7 * DAY; }
  return out;
}

const isAdverse = (e: SignalEvent) => e.stance === 'opposing' || e.stance === 'mixed';

/** Group events into clusters (one underlying event, possibly reported by many sources). */
export interface Cluster {
  id: string;
  events: SignalEvent[];
  channel: Channel;
  families: SourceFamily[];
  at: number;              // earliest occurrence (ms)
  adverse: boolean;
}

export function clusterEvents(events: SignalEvent[]): Cluster[] {
  const by = new Map<string, SignalEvent[]>();
  for (const e of events) {
    const k = e.cluster_id || e.id;
    if (!by.has(k)) by.set(k, []);
    by.get(k)!.push(e);
  }
  return [...by.entries()].map(([id, evs]) => {
    const lead = [...evs].sort((a, b) => weightOf(b) - weightOf(a))[0];
    return {
      id,
      events: evs,
      channel: lead.channel,
      families: [...new Set(evs.map((e) => e.family))],
      at: Math.min(...evs.map((e) => new Date(e.occurred_at).getTime())),
      adverse: evs.some(isAdverse),
    };
  });
}

const AUTH_MULT = { binding: 2.2, formal: 1.35, informal: 1 } as const;
const STANCE_MULT = { opposing: 1, mixed: 0.6, neutral: 0.2, supportive: -0.4 } as const;

/** Weight of a single classified item, using the four per-item dimensions. */
export function weightOf(e: SignalEvent): number {
  const d = e.dims;
  return (1 + d.intensity) * (1 + 0.5 * d.power) * (1 + 0.3 * d.proximity) * (1 + 0.5 * d.conversion)
    * AUTH_MULT[e.authority] * STANCE_MULT[e.stance] * (0.5 + 0.5 * e.confidence);
}

/** Weight of a cluster: strongest item, boosted by the number of independent families (not article count). */
export function clusterWeight(c: Cluster): number {
  const top = Math.max(...c.events.map(weightOf));
  return top * (1 + 0.25 * (c.families.length - 1));
}

export interface ChannelWeek {
  week: string;
  scores: Record<Channel, number>;   // 0–100
  raw: Record<Channel, number>;
  composite: number;                 // 0–100
  recurrent: Record<Channel, boolean>; // "frequency": signals in ≥3 of the last 6 weeks
}

const emptyRec = <T,>(v: T) => Object.fromEntries(CHANNELS.map((c) => [c, v])) as Record<Channel, T>;
const squash = (x: number, k: number) => Math.round(100 * (1 - Math.exp(-Math.max(0, x) / k)));

/** Half-life in weeks: binding decisions keep weighing on a channel far longer than a news story. */
const HALF_LIFE = { binding: 16, formal: 6, informal: 3 } as const;

/** Weekly channel scores. Each cluster decays by its half-life, so persistence shows in the trace. */
export function channelSeries(events: SignalEvent[], weeks: string[]): ChannelWeek[] {
  const clusters = clusterEvents(events).map((c) => {
    const auth = c.events.some((e) => e.authority === 'binding') ? 'binding' : c.events.some((e) => e.authority === 'formal') ? 'formal' : 'informal';
    return { c, w: clusterWeight(c), hl: HALF_LIFE[auth] };
  });
  const out: ChannelWeek[] = [];
  weeks.forEach((w) => {
    const end = new Date(w).getTime() + 7 * DAY;
    const start = end - 7 * DAY;
    const raw = emptyRec(0);
    const scores = emptyRec(0);
    const recurrent = emptyRec(false);
    const activeWeeks = emptyRec(0);
    const seen = new Map<Channel, Set<number>>();
    for (const { c, w: weight, hl } of clusters) {
      if (c.at >= end) continue;
      const ageWeeks = Math.max(0, (end - c.at) / (7 * DAY) - 1);
      raw[c.channel] += weight * Math.pow(0.5, ageWeeks / hl);
      if (c.at >= end - 42 * DAY && weight > 0.5) {
        if (!seen.has(c.channel)) seen.set(c.channel, new Set());
        seen.get(c.channel)!.add(Math.floor((end - c.at) / (7 * DAY)));
      }
    }
    void start;
    for (const ch of CHANNELS) {
      scores[ch] = squash(raw[ch], 18);
      activeWeeks[ch] = seen.get(ch)?.size ?? 0;
      recurrent[ch] = activeWeeks[ch] >= 3;
    }
    const sorted = CHANNELS.map((c) => scores[c]).sort((a, b) => b - a);
    const elevated = sorted.filter((s) => s >= 45).length;
    const top3 = (sorted[0] + sorted[1] + sorted[2]) / 3;
    // Correlation across channels, not one spike: each extra elevated channel adds 10 %.
    const composite = squash(top3 * (1 + 0.1 * Math.max(0, elevated - 1)), 60);
    out.push({ week: w, scores, raw, composite, recurrent });
  });
  return out;
}

// ---------------------------------------------------------------- alert rules

interface RuleHit { rule: AlertRule; title: string; explanation: string; evidence: string[]; families: SourceFamily[]; }

const within = (c: Cluster, from: number, to: number) => c.at >= from && c.at <= to;

function evaluateAt(clusters: Cluster[], t: number): RuleHit[] {
  const hits: RuleHit[] = [];
  const last30 = clusters.filter((c) => within(c, t - 30 * DAY, t));

  // 1. Immediate red alert: binding adverse legal/administrative event.
  for (const c of clusters.filter((c) => within(c, t - 7 * DAY, t))) {
    const b = c.events.find((e) => e.binding_type && isAdverse(e));
    if (b) hits.push({
      rule: 'red', title: b.title,
      explanation: `Binding event (${b.binding_type!.replace(/_/g, ' ')}) from ${b.source_name}.`,
      evidence: c.events.map((e) => e.id), families: c.families,
    });
  }

  // 2. Cross-signal: adverse clusters from ≥3 independent families in 30 days, ≥1 authoritative.
  const adv = last30.filter((c) => c.adverse);
  const fams = new Set(adv.flatMap((c) => c.families));
  if (fams.size >= 3 && [...fams].some((f) => AUTHORITATIVE_FAMILIES.includes(f))) {
    hits.push({
      rule: 'cross_signal', title: `Adverse signals from ${fams.size} independent source families in 30 days`,
      explanation: `Families: ${[...fams].join(', ')}. Counted by underlying event, not by article.`,
      evidence: adv.flatMap((c) => c.events.map((e) => e.id)), families: [...fams],
    });
  }

  // 3. Persistent legitimacy: community opposition in both of the last two 14-day periods,
  //    plus repeated protest or political intervention.
  const p1 = clusters.filter((c) => within(c, t - 14 * DAY, t));
  const p2 = clusters.filter((c) => within(c, t - 28 * DAY, t - 14 * DAY));
  const comm = (cs: Cluster[]) => cs.filter((c) => c.channel === 'community' && c.adverse);
  const mob = [...p1, ...p2].filter((c) => c.adverse && (c.events.some((e) => e.stream === 'S12' || e.stream === 'X1') || c.channel === 'political'));
  if (comm(p1).length && comm(p2).length && mob.length >= 2) {
    const ev = [...comm(p1), ...comm(p2), ...mob];
    hits.push({
      rule: 'persistent_legitimacy', title: 'Local opposition has persisted across two reporting periods',
      explanation: `${comm(p1).length + comm(p2).length} community-opposition events and ${mob.length} protest or political interventions in 28 days.`,
      evidence: [...new Set(ev.flatMap((c) => c.events.map((e) => e.id)))], families: [...new Set(ev.flatMap((c) => c.families))],
    });
  }

  // 4. Execution divergence: company says on track while permits/consultation indicate delay.
  const claims = last30.filter((c) => c.events.some((e) => e.corporate_progress_claim));
  if (claims.length) {
    const contra = clusters.filter((c) => within(c, t - 45 * DAY, t) && c.adverse &&
      (c.channel === 'regulatory' || c.events.some((e) => ['S1', 'S6', 'S17'].includes(e.stream))));
    if (contra.length) hits.push({
      rule: 'execution_divergence', title: 'Company reports progress while permits or consultation point to delay',
      explanation: `${claims.length} corporate progress statement(s) against ${contra.length} adverse regulatory or consultation signal(s).`,
      evidence: [...claims, ...contra].flatMap((c) => c.events.map((e) => e.id)),
      families: [...new Set([...claims, ...contra].flatMap((c) => c.families))],
    });
  }

  // 5. Contagion: local controversy followed by lender / partner / buyer / customs action.
  const recentConsequence = last30.filter((c) => c.adverse && ['partner', 'capital'].includes(c.channel) &&
    c.families.some((f) => f === 'finance' || f === 'trade' || f === 'corporate'));
  if (recentConsequence.length) {
    const first = Math.min(...recentConsequence.map((c) => c.at));
    const prior = clusters.filter((c) => c.adverse && (c.channel === 'community' || c.channel === 'public') && within(c, first - 90 * DAY, first));
    if (prior.length) hits.push({
      rule: 'contagion', title: 'Local controversy is reaching lenders, partners or buyers',
      explanation: `${recentConsequence.length} commercial consequence(s) following ${prior.length} local controversy event(s) in the prior 90 days.`,
      evidence: [...prior.slice(-3), ...recentConsequence].flatMap((c) => c.events.map((e) => e.id)),
      families: [...new Set([...prior, ...recentConsequence].flatMap((c) => c.families))],
    });
  }
  return hits;
}

/** Replay the rules week by week; a rule re-fires only after 21 quiet days (red alerts fire per event). */
export function computeAlerts(assetId: string, events: SignalEvent[], weeks: string[]): Alert[] {
  const clusters = clusterEvents(events);
  const out: Alert[] = [];
  const lastFired = new Map<string, number>();
  for (const w of weeks) {
    const t = new Date(w).getTime() + 7 * DAY - 1;
    for (const h of evaluateAt(clusters.filter((c) => c.at <= t), t)) {
      const key = h.rule === 'red' ? `red:${h.evidence[0]}` : h.rule;
      const prev = lastFired.get(key);
      if (prev !== undefined && (h.rule === 'red' || t - prev < 21 * DAY)) { if (h.rule !== 'red') lastFired.set(key, t); continue; }
      lastFired.set(key, t);
      out.push({
        id: `${assetId}-${h.rule}-${w}${h.rule === 'red' ? '-' + h.evidence[0] : ''}`,
        asset_id: assetId, rule: h.rule, raised_at: new Date(t).toISOString(),
        title: h.title, explanation: h.explanation, evidence: h.evidence, families: h.families,
        status: h.rule === 'red' || t > Date.now() - 21 * DAY ? 'open' : 'closed',
      });
    }
  }
  return out.sort((a, b) => b.raised_at.localeCompare(a.raised_at));
}

// ---------------------------------------------------------------- phase and response

export function phaseAt(cw: ChannelWeek, alerts: Alert[]): Phase {
  const s = cw.scores;
  const t = new Date(cw.week).getTime() + 7 * DAY;
  const recent = (rule: AlertRule, days: number) => alerts.some((a) => a.rule === rule && new Date(a.raised_at).getTime() <= t && new Date(a.raised_at).getTime() > t - days * DAY);
  const elevated = CHANNELS.filter((c) => s[c] >= 45).length;
  const redInForce = alerts.some((a) => a.rule === 'red' && a.status !== 'closed' && new Date(a.raised_at).getTime() <= t);
  if (redInForce || recent('red', 60) || elevated >= 5 || (s.partner >= 50 && s.capital >= 50 && s.litigation >= 45)) return 'critical';
  const local = s.community >= 35 || s.public >= 35 || s.livelihoods >= 35 || recent('persistent_legitimacy', 30);
  const propagated = ['regulatory', 'political', 'partner', 'capital', 'litigation'].some((c) => s[c as Channel] >= 45);
  if ((local && propagated) || recent('cross_signal', 30) || recent('contagion', 30)) return 'escalation';
  if (local) return 'early_warning';
  return 'steady';
}

export function suggestResponse(phase: Phase, cw: ChannelWeek, alerts: Alert[]): Response {
  const s = cw.scores;
  const t = new Date(cw.week).getTime() + 7 * DAY;
  const has = (r: AlertRule) => alerts.some((a) => a.rule === r && new Date(a.raised_at).getTime() <= t && new Date(a.raised_at).getTime() > t - 60 * DAY);
  const redInForce = alerts.some((a) => a.rule === 'red' && a.status !== 'closed' && new Date(a.raised_at).getTime() <= t);
  if (phase === 'critical') return (redInForce || has('red')) && s.capital >= 60 && s.partner >= 45 ? 'exit' : 'pause_renegotiate';
  if (phase === 'escalation') return s.partner >= 55 || s.capital >= 55 ? 'pause_renegotiate' : 'redesign';
  if (phase === 'early_warning') return has('persistent_legitimacy') ? 'redesign' : 'continue';
  return 'continue';
}

export const PHASE_LABEL: Record<Phase, string> = {
  steady: 'Steady', early_warning: 'Early warning', escalation: 'Escalation', critical: 'Critical',
};
export const RESPONSE_LABEL: Record<Response, string> = {
  continue: 'Continue', redesign: 'Redesign', pause_renegotiate: 'Pause and renegotiate', exit: 'Exit',
};
export const RULE_LABEL: Record<AlertRule, string> = {
  red: 'Binding event', cross_signal: 'Cross-signal', persistent_legitimacy: 'Persistent legitimacy',
  execution_divergence: 'Execution divergence', contagion: 'Contagion',
};

export interface AssetView {
  series: ChannelWeek[];
  alerts: Alert[];
  phases: Phase[];
  phase: Phase;
  response: Response;
}

export function analyseAsset(assetId: string, events: SignalEvent[], weeks: string[]): AssetView {
  const series = channelSeries(events, weeks);
  const alerts = computeAlerts(assetId, events, weeks);
  const phases = series.map((cw) => phaseAt(cw, alerts));
  const last = series[series.length - 1];
  const phase = phases[phases.length - 1];
  return { series, alerts, phases, phase, response: suggestResponse(phase, last, alerts) };
}
