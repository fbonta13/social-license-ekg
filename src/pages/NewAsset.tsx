import { useState } from 'react';
import { STREAMS, CORE_STREAMS } from '../../shared/streams';
import type { Actor, Asset, Deadline, StreamId } from '../../shared/types';
import { repo } from '../data/repo';
import { useData } from '../state';

type Row = Record<string, string>;

function Rows({ legend, rows, setRows, cols }: { legend: string; rows: Row[]; setRows: (r: Row[]) => void; cols: { key: string; label: string; type?: string; placeholder?: string }[] }) {
  return (
    <fieldset className="rows">
      <legend>{legend}</legend>
      {rows.map((r, i) => (
        <div className="row" key={i}>
          {cols.map((c) => (
            <label key={c.key}><span className="sr">{c.label}</span>
              <input type={c.type ?? 'text'} placeholder={c.placeholder ?? c.label} value={r[c.key] ?? ''}
                onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [c.key]: e.target.value } : x)))} />
            </label>
          ))}
          <button type="button" className="link" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove row ${i + 1}`}>Remove</button>
        </div>
      ))}
      <button type="button" className="btn-quiet" onClick={() => setRows([...rows, {}])}>Add a row</button>
    </fieldset>
  );
}

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const lines = (s: string) => s.split(/\n|,/).map((x) => x.trim()).filter(Boolean);

export function NewAsset() {
  const { addAsset } = useData();
  const [f, setF] = useState({ name: '', commodity: '', operator: '', stage: 'Permitting', country: '', region: '', lat: '', lon: '', languages: '', aliases: '', feeds: '', summary: '', considerations: '' });
  const [actors, setActors] = useState<Row[]>([{}]);
  const [investors, setInvestors] = useState<Row[]>([{}]);
  const [deadlines, setDeadlines] = useState<Row[]>([{}]);
  const [elections, setElections] = useState<Row[]>([]);
  const [streams, setStreams] = useState<Set<StreamId>>(new Set(CORE_STREAMS));
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const toggle = (s: StreamId) => { const n = new Set(streams); n.has(s) ? n.delete(s) : n.add(s); setStreams(n); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name || !f.country) { setErr('Add at least a name and a country.'); return; }
    setSaving(true); setErr(null);
    const asActors = (rs: Row[]): Actor[] => rs.filter((r) => r.name).map((r) => ({ name: r.name, role: r.role ?? '' }));
    const asDates = (rs: Row[]): Deadline[] => rs.filter((r) => r.date && r.label).map((r) => ({ date: r.date, label: r.label }));
    const asset: Asset = {
      id: slug(f.name), name: f.name, commodity: f.commodity, operator: f.operator, stage: f.stage,
      country: f.country, region: f.region, lat: Number(f.lat) || 0, lon: Number(f.lon) || 0,
      languages: lines(f.languages), aliases: [f.name, ...lines(f.aliases)], feeds: lines(f.feeds),
      actors: asActors(actors), investors: asActors(investors), deadlines: asDates(deadlines), elections: asDates(elections),
      summary: f.summary, considerations: f.considerations, streams: [...streams], created_at: new Date().toISOString(),
    };
    try {
      await addAsset(asset);
      window.location.hash = `#asset-${asset.id}`;
    } catch (x) { setErr(`Could not save: ${(x as Error).message}`); } finally { setSaving(false); }
  }

  const specialist = STREAMS.filter((s) => !s.core);

  return (
    <section className="form-page">
      <header className="page-head">
        <h1>Add an asset</h1>
        <p className="lede">Describe the asset once. The collectors use the location, languages and project dictionary to find signals, and the actors and deadlines to judge them.</p>
        {repo.mode === 'demo' && <p className="note">Demo mode: the asset is kept until you reload the page. Connect Supabase to save it and start collection.</p>}
      </header>
      <form onSubmit={submit}>
        <fieldset>
          <legend>Asset</legend>
          <div className="grid2">
            <label>Name<input value={f.name} onChange={set('name')} required placeholder="Cerro Alto copper" /></label>
            <label>Commodity<input value={f.commodity} onChange={set('commodity')} placeholder="Copper" /></label>
            <label>Operator<input value={f.operator} onChange={set('operator')} /></label>
            <label>Stage
              <select value={f.stage} onChange={set('stage')}>
                {['Exploration', 'Permitting', 'Construction', 'Operation', 'Care and maintenance', 'Closure'].map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Location</legend>
          <div className="grid2">
            <label>Country<input value={f.country} onChange={set('country')} required /></label>
            <label>Region or province<input value={f.region} onChange={set('region')} /></label>
            <label>Latitude<input value={f.lat} onChange={set('lat')} inputMode="decimal" placeholder="-14.05" /></label>
            <label>Longitude<input value={f.lon} onChange={set('lon')} inputMode="decimal" placeholder="-72.90" /></label>
          </div>
          <label>Languages to monitor<input value={f.languages} onChange={set('languages')} placeholder="es, qu" /><span className="hint">ISO codes, separated by commas. Local languages matter more than English.</span></label>
        </fieldset>

        <Rows legend="Actors and their roles" rows={actors} setRows={setActors} cols={[{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role', placeholder: 'Role, e.g. affected community, regulator' }]} />
        <Rows legend="Investors, lenders and offtakers" rows={investors} setRows={setInvestors} cols={[{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role', placeholder: 'Role, e.g. lender, offtaker' }]} />
        <Rows legend="Timeline and deadlines" rows={deadlines} setRows={setDeadlines} cols={[{ key: 'date', label: 'Date', type: 'date' }, { key: 'label', label: 'What happens' }]} />
        <Rows legend="Elections in the area" rows={elections} setRows={setElections} cols={[{ key: 'date', label: 'Date', type: 'date' }, { key: 'label', label: 'Election' }]} />

        <fieldset>
          <legend>Project dictionary and sources</legend>
          <label>Search terms<textarea rows={4} value={f.aliases} onChange={set('aliases')} placeholder={'One per line: local spellings, former owners, subsidiaries, permit numbers, nearby towns, rivers, Indigenous groups, protest slogans'} /></label>
          <label>Extra feeds and pages to watch<textarea rows={3} value={f.feeds} onChange={set('feeds')} placeholder={'One per line: RSS feeds of local outlets, t.me/channel names, regulator or court pages'} /></label>
        </fieldset>

        <fieldset>
          <legend>Project summary and considerations</legend>
          <label>Summary<textarea rows={3} value={f.summary} onChange={set('summary')} /></label>
          <label>Considerations<textarea rows={3} value={f.considerations} onChange={set('considerations')} placeholder="What could make communities, regulators or partners turn against the project?" /></label>
        </fieldset>

        <fieldset>
          <legend>Specialist streams</legend>
          <p className="hint">The {CORE_STREAMS.length} core streams are always on. Turn on a specialist stream when its condition applies.</p>
          <ul className="checks">
            {specialist.map((s) => (
              <li key={s.id}>
                <label className="check">
                  <input type="checkbox" checked={streams.has(s.id)} onChange={() => toggle(s.id)} />
                  <span><strong>{s.id}</strong> {s.name}<span className="hint">{s.activateWhen}{s.mvp === 'planned' ? '. Collector arrives in phase 2.' : '.'}</span></span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>

        {err && <p className="error" role="alert">{err}</p>}
        <div className="actions">
          <button className="btn" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Start monitoring'}</button>
          <a href="#portfolio" className="link">Cancel</a>
        </div>
      </form>
    </section>
  );
}
