import { CHANNELS, CHANNEL_SHORT, type Phase } from '../../shared/types';
import { PHASE_LABEL, RESPONSE_LABEL } from '../../shared/engine';
import { Sparkline } from '../components/Ekg';
import { useData } from '../state';

const ORDER: Phase[] = ['critical', 'escalation', 'early_warning', 'steady'];

export function Portfolio() {
  const { assets, views, loading, error } = useData();
  if (loading) return <p className="empty">Loading assets…</p>;
  if (error) return <p className="empty">Could not load assets: {error}</p>;
  if (!assets.length) return (
    <div className="empty">
      <p>No assets are being monitored yet.</p>
      <a className="btn" href="#new">Add your first asset</a>
    </div>
  );

  const sorted = [...assets].sort((a, b) => {
    const pa = ORDER.indexOf(views[a.id].phase), pb = ORDER.indexOf(views[b.id].phase);
    return pa - pb || views[b.id].series.at(-1)!.composite - views[a.id].series.at(-1)!.composite;
  });
  const counts = ORDER.map((p) => ({ p, n: assets.filter((a) => views[a.id].phase === p).length }));

  return (
    <section>
      <header className="page-head">
        <h1>Portfolio</h1>
        <p className="lede">Which assets face trouble that is not yet in the investment thesis. Sorted by phase, then signal load.</p>
        <ul className="phase-count">
          {counts.map(({ p, n }) => <li key={p} className={`ph-${p}`}><strong>{n}</strong> {PHASE_LABEL[p].toLowerCase()}</li>)}
        </ul>
      </header>

      <div className="table-wrap">
        <table className="portfolio">
          <thead>
            <tr>
              <th scope="col">Asset</th>
              <th scope="col">Phase</th>
              <th scope="col" className="col-trace">Last 20 weeks</th>
              <th scope="col" className="num">Load</th>
              <th scope="col">Elevated channels</th>
              <th scope="col" className="num">Open alerts</th>
              <th scope="col">Suggested response</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((a) => {
              const v = views[a.id];
              const last = v.series.at(-1)!;
              const hot = CHANNELS.filter((c) => last.scores[c] >= 45);
              const open = v.alerts.filter((x) => x.status === 'open').length;
              return (
                <tr key={a.id} onClick={() => (window.location.hash = `#asset-${a.id}`)}>
                  <th scope="row">
                    <a href={`#asset-${a.id}`}>{a.name}</a>
                    <span className="sub">{a.country}, {a.region}. {a.stage}</span>
                  </th>
                  <td><span className={`phase-tag ph-${v.phase}`}>{PHASE_LABEL[v.phase]}</span></td>
                  <td className="col-trace"><Sparkline values={v.series.map((s) => s.composite)} phases={v.phases} /></td>
                  <td className="num">{last.composite}</td>
                  <td>{hot.length ? <div className="chips">{hot.map((c) => <span key={c} className="chip">{CHANNEL_SHORT[c]}</span>)}</div> : <span className="muted">None</span>}</td>
                  <td className="num">{open || <span className="muted">0</span>}</td>
                  <td>{RESPONSE_LABEL[v.response]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="footnote">Load is 0–100: the three strongest channels this week, raised when several channels are elevated at once. Channels count as elevated from 45. Responses are suggestions for an analyst to confirm.</p>
    </section>
  );
}
