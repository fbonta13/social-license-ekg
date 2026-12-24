import { CHANNEL_SHORT } from '../../shared/types';
import { STREAMS, type Collector } from '../../shared/streams';

const COLLECTOR_LABEL: Record<Collector, string> = {
  pagewatch: 'Page and PDF change watcher', rss: 'RSS feeds', gdelt: 'GDELT news search', telegram: 'Public Telegram channels',
  edgar: 'SEC EDGAR', search: 'Web search API', acled: 'ACLED (licence needed)', planned: 'Not built yet',
};
const MVP_LABEL = { live: 'Built', partial: 'Partly built', planned: 'Phase 2' } as const;

export function Sources() {
  const groups = [...new Set(STREAMS.map((s) => s.group))];
  return (
    <section>
      <header className="page-head">
        <h1>Sources</h1>
        <p className="lede">The 20 open data streams from the methodology, plus two from the working sketch. Core streams run for every asset; specialist streams switch on per asset.</p>
      </header>
      {groups.map((g) => (
        <div key={g} className="src-group">
          <h2>{g}</h2>
          <div className="table-wrap">
            <table className="sources">
              <thead><tr><th scope="col">Stream</th><th scope="col">What it detects</th><th scope="col">Channels</th><th scope="col">How</th><th scope="col">Cadence</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {STREAMS.filter((s) => s.group === g).map((s) => (
                  <tr key={s.id}>
                    <th scope="row"><span className="sid">{s.id}</span> {s.name}{!s.core && <span className="hint">Specialist: {s.activateWhen?.toLowerCase()}</span>}</th>
                    <td>{s.detects}</td>
                    <td>{s.channels.map((c) => CHANNEL_SHORT[c]).join(', ')}</td>
                    <td>{s.collectors.map((c) => COLLECTOR_LABEL[c]).join('; ')}</td>
                    <td>{s.cadence}</td>
                    <td><span className={`mvp mvp-${s.mvp}`}>{MVP_LABEL[s.mvp]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}
