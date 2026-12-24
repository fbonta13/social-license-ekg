import { useEffect, useMemo, useState } from 'react';
import { CHANNEL_LABEL, CHANNEL_SHORT, type Channel, type SignalEvent, type StreamStatus, type WeeklyBrief } from '../../shared/types';
import { PHASE_LABEL, RESPONSE_LABEL, RULE_LABEL, clusterEvents, weightOf } from '../../shared/engine';
import { STREAM_BY_ID } from '../../shared/streams';
import { Ekg } from '../components/Ekg';
import { repo } from '../data/repo';
import { fmtDate, fmtDateY, useData } from '../state';

const FAMILY_LABEL: Record<string, string> = {
  official: 'Official', judicial: 'Court', community: 'Community body', corporate: 'Company', finance: 'Lender',
  media: 'News', civil_society: 'Civil society', social: 'Social channel', event_data: 'Event data', geospatial: 'Geospatial', trade: 'Trade',
};

function Dims({ e }: { e: SignalEvent }) {
  const rows: [string, number][] = [['Intensity', e.dims.intensity], ['Proximity', e.dims.proximity], ['Power', e.dims.power], ['Conversion', e.dims.conversion]];
  return (
    <span className="dims" title={rows.map(([k, v]) => `${k}: ${v}/3`).join('\n')}>
      {rows.map(([k, v]) => <span key={k} className="dim" aria-label={`${k} ${v} of 3`}>{[0, 1, 2].map((i) => <i key={i} className={i < v ? 'on' : ''} />)}</span>)}
    </span>
  );
}

export function AssetPage({ id }: { id: string }) {
  const { assets, views, events, loading } = useData();
  const asset = assets.find((a) => a.id === id);
  const view = views[id];
  const [focus, setFocus] = useState<Channel | null>(null);
  const [adverseOnly, setAdverseOnly] = useState(true);
  const [limit, setLimit] = useState(12);
  const [briefs, setBriefs] = useState<WeeklyBrief[]>([]);
  const [streams, setStreams] = useState<StreamStatus[]>([]);
  const [openAlert, setOpenAlert] = useState<string | null>(null);

  useEffect(() => {
    if (!asset) return;
    repo.briefs(asset.id).then(setBriefs).catch(() => setBriefs([]));
    repo.streamStatus(asset).then(setStreams).catch(() => setStreams([]));
  }, [asset]);

  const assetEvents = useMemo(() => events.filter((e) => e.asset_id === id), [events, id]);
  const byId = useMemo(() => new Map(assetEvents.map((e) => [e.id, e])), [assetEvents]);
  const clusters = useMemo(() => clusterEvents(assetEvents)
    .filter((c) => (!focus || c.channel === focus) && (!adverseOnly || c.adverse))
    .sort((a, b) => b.at - a.at), [assetEvents, focus, adverseOnly]);

  if (loading) return <p className="empty">Loading…</p>;
  if (!asset || !view) return <p className="empty">This asset does not exist. <a href="#portfolio">Back to the portfolio</a></p>;

  const brief = briefs[0];
  const upcoming = [...asset.deadlines.map((d) => ({ ...d, kind: 'Deadline' })), ...asset.elections.map((d) => ({ ...d, kind: 'Election' }))]
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <article className="asset">
      <a className="back" href="#portfolio">Portfolio</a>
      <header className="asset-head">
        <div>
          <h1>{asset.name}</h1>
          <p className="sub">{asset.commodity}. {asset.region}, {asset.country}. Operated by {asset.operator}. {asset.stage}.</p>
        </div>
        <div className={`verdict ph-${view.phase}`}>
          <span className="verdict-phase">{PHASE_LABEL[view.phase]}</span>
          <span className="verdict-label">Suggested response</span>
          <strong className="verdict-response">{RESPONSE_LABEL[view.response]}</strong>
          <span className="verdict-note">For an analyst to confirm</span>
        </div>
      </header>

      <Ekg series={view.series} phases={view.phases} alerts={view.alerts} focus={focus} onFocus={setFocus} />

      <div className="asset-body">
        <div className="asset-main">
          <section className="brief" aria-labelledby="brief-h">
            <h2 id="brief-h">Weekly summary{brief && <span className="h-meta">week of {fmtDateY(brief.week_start)}</span>}</h2>
            {brief ? (
              <>
                <p className="brief-headline">{brief.headline}</p>
                {brief.body.split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
                <p className="muted small">Written by {brief.generated_by === 'demo' ? 'the demo' : brief.generated_by} from the signals below.</p>
              </>
            ) : <p className="muted">No summary yet. The first one is written on the Monday after collection starts.</p>}
          </section>

          <section aria-labelledby="alerts-h">
            <h2 id="alerts-h">Alerts</h2>
            {view.alerts.length === 0 && <p className="muted">No alert rule has fired in the last 20 weeks.</p>}
            <ul className="alerts">
              {view.alerts.map((a) => (
                <li key={a.id} className={`alert rule-${a.rule} st-${a.status}`}>
                  <button className="alert-head" onClick={() => setOpenAlert(openAlert === a.id ? null : a.id)} aria-expanded={openAlert === a.id}>
                    <span className="alert-rule">{RULE_LABEL[a.rule]}</span>
                    <span className="alert-title">{a.title}</span>
                    <span className="alert-date">{fmtDate(a.raised_at)}{a.status === 'open' ? '' : ', closed'}</span>
                  </button>
                  {openAlert === a.id && (
                    <div className="alert-body">
                      <p>{a.explanation}</p>
                      <ul className="evidence">
                        {[...new Set(a.evidence)].map((eid) => byId.get(eid)).filter(Boolean).slice(0, 8).map((e) => (
                          <li key={e!.id}><span className="ev-date">{fmtDate(e!.occurred_at)}</span> {e!.title} <span className="muted">({e!.source_name})</span></li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="feed-h">
            <div className="feed-head">
              <h2 id="feed-h">Signals{focus && <span className="h-meta">{CHANNEL_LABEL[focus]}</span>}</h2>
              <div className="feed-filters">
                {focus && <button className="link" onClick={() => setFocus(null)}>Show all channels</button>}
                <label><input type="checkbox" checked={adverseOnly} onChange={(e) => setAdverseOnly(e.target.checked)} /> Adverse only</label>
              </div>
            </div>
            {clusters.length === 0 && <p className="muted">No signals match these filters.</p>}
            <ol className="feed">
              {clusters.slice(0, limit).map((c) => {
                const lead = [...c.events].sort((a, b) => weightOf(b) - weightOf(a))[0];
                const others = c.events.filter((e) => e !== lead);
                return (
                  <li key={c.id} className={`signal st-${lead.stance}`}>
                    <div className="signal-meta">
                      <span>{fmtDate(lead.occurred_at)}</span>
                      <span className="stream" title={STREAM_BY_ID[lead.stream]?.name}>{lead.stream}</span>
                      <span>{FAMILY_LABEL[lead.family]}</span>
                      <span>{CHANNEL_SHORT[lead.channel]}</span>
                      {lead.binding_type && <span className="binding">Binding</span>}
                    </div>
                    <h3>{lead.source_url ? <a href={lead.source_url} target="_blank" rel="noreferrer">{lead.title}</a> : lead.title}</h3>
                    <p>{lead.summary}</p>
                    <div className="signal-foot">
                      <span className="source">{lead.source_name}{lead.language !== 'en' ? ` (${lead.language})` : ''}</span>
                      <span className={`stance s-${lead.stance}`}>{lead.stance}</span>
                      <Dims e={lead} />
                      {others.length > 0 && <span className="corrob">Same event in {others.length} more source{others.length > 1 ? 's' : ''}, {c.families.length} famil{c.families.length > 1 ? 'ies' : 'y'}</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
            {clusters.length > limit && <button className="btn-quiet" onClick={() => setLimit(limit + 20)}>Show {Math.min(20, clusters.length - limit)} more</button>}
          </section>
        </div>

        <aside className="asset-side">
          <section>
            <h2>Timeline and deadlines</h2>
            <ul className="dates">
              {upcoming.map((d, i) => (
                <li key={i} className={d.date < new Date().toISOString().slice(0, 10) ? 'past' : ''}>
                  <span className="d">{fmtDateY(d.date)}</span><span>{d.label}</span>{d.kind === 'Election' && <span className="kind">Election</span>}
                </li>
              ))}
              {!upcoming.length && <li className="muted">None recorded.</li>}
            </ul>
          </section>
          <section>
            <h2>Actors</h2>
            <ul className="actors">
              {asset.actors.map((a) => <li key={a.name}><span>{a.name}</span><span className="role">{a.role}{a.stance ? `, ${a.stance}` : ''}</span></li>)}
            </ul>
            <h3 className="h3">Investors and partners</h3>
            <ul className="actors">
              {asset.investors.map((a) => <li key={a.name}><span>{a.name}</span><span className="role">{a.role}</span></li>)}
            </ul>
          </section>
          <section>
            <h2>Project dictionary</h2>
            <p className="muted small">Terms the collectors search for, in {asset.languages.join(', ')}.</p>
            <p className="aliases">{asset.aliases.map((a) => <span key={a}>{a}</span>)}</p>
          </section>
          <section>
            <h2>Summary and considerations</h2>
            <p>{asset.summary}</p>
            <p>{asset.considerations}</p>
          </section>
          <section>
            <h2>Streams</h2>
            <table className="streams">
              <thead><tr><th scope="col">Stream</th><th scope="col" /><th scope="col" className="num">This week</th></tr></thead>
              <tbody>
                {streams.map((s) => (
                  <tr key={s.stream} className={`ss-${s.status}`}>
                    <th scope="row" title={STREAM_BY_ID[s.stream]?.name}>{s.stream}</th>
                    <td>{STREAM_BY_ID[s.stream]?.name}</td>
                    <td className="num">{s.status === 'not_configured' ? <span className="muted">Not built</span> : s.items_7d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </aside>
      </div>
    </article>
  );
}
