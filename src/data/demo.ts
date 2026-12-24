// Demo data: five fictional assets with storylines that exercise every alert rule.
// Names, companies, outlets and events are invented. Dates are anchored to "now"
// so the demo always looks current.
import { CORE_STREAMS, STREAM_BY_ID } from '../../shared/streams';
import type {
  Asset, Channel, SignalEvent, SourceFamily, StreamId, StreamStatus, WeeklyBrief, Stance, AuthorityLevel, Reach, Issue, BindingEventType,
} from '../../shared/types';
import { weekStart } from '../../shared/engine';

const DAY = 86_400_000;
const NOW = Date.now();
const thisMonday = new Date(weekStart(new Date(NOW))).getTime();
/** weeksAgo=0 is the current week; day is 0..6 within that week. */
/** Future dates (deadlines) are not capped at now. */
const fut = (weeksAhead: number) => new Date(thisMonday + weeksAhead * 7 * DAY + 3 * DAY).toISOString().slice(0, 10);
const at = (weeksAgo: number, day = 2) => new Date(Math.min(NOW - 3600_000, thisMonday - weeksAgo * 7 * DAY + day * DAY + 10 * 3600_000)).toISOString();

let seq = 0;
interface E {
  w: number; d?: number; stream: StreamId; channel: Channel; title: string; summary: string; source: string;
  family?: SourceFamily; stance?: Stance; authority?: AuthorityLevel; reach?: Reach; actor?: string; actorType?: string;
  issues?: Issue[]; dims?: [number, number, number, number]; binding?: BindingEventType; progress?: boolean;
  cluster?: string; lang?: string; stage?: string; conf?: number;
}
function mk(asset: string, lang: string, e: E): SignalEvent {
  const id = `${asset}-e${++seq}`;
  const [intensity, proximity, power, conversion] = e.dims ?? [1, 1, 1, 1];
  return {
    id, asset_id: asset, cluster_id: e.cluster ? `${asset}-${e.cluster}` : id,
    stream: e.stream, family: e.family ?? STREAM_BY_ID[e.stream].family, channel: e.channel,
    occurred_at: at(e.w, e.d), published_at: at(e.w, (e.d ?? 2) + 0.3),
    title: e.title, summary: e.summary, source_name: e.source, source_url: null, language: e.lang ?? lang,
    actor: e.actor ?? '', actor_type: e.actorType ?? '', procedural_stage: e.stage ?? null,
    issues: e.issues ?? [], stance: e.stance ?? 'opposing', authority: e.authority ?? 'informal', reach: e.reach ?? 'local',
    dims: { intensity, proximity, power, conversion }, binding_type: e.binding ?? null,
    corporate_progress_claim: !!e.progress, confidence: e.conf ?? 0.85, is_novel: true, doc_hash: null,
  };
}

// Small deterministic RNG for background noise.
function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

function noise(asset: string, lang: string, seed: number, outlets: string[], topic: string, weeks = 20, rate = 0.7): SignalEvent[] {
  const r = rng(seed);
  const out: SignalEvent[] = [];
  for (let w = weeks; w >= 0; w--) {
    if (r() > rate) continue;
    const supportive = r() < 0.45;
    out.push(mk(asset, lang, {
      w, d: Math.floor(r() * 5), stream: 'S11', channel: r() < 0.6 ? 'public' : 'livelihoods',
      title: supportive ? `${topic}: local suppliers report new contracts` : `${topic}: routine coverage of project update`,
      summary: supportive ? 'Coverage of local procurement and jobs; no opposition voiced.' : 'Neutral coverage restating company figures and timeline.',
      source: outlets[Math.floor(r() * outlets.length)], stance: supportive ? 'supportive' : 'neutral', dims: [0, 1, 0, 0], conf: 0.7,
    }));
  }
  return out;
}

// ---------------------------------------------------------------- assets

const base = { created_at: at(22), demo: true, feeds: [] as string[] };

export const DEMO_ASSETS: Asset[] = [
  {
    ...base, id: 'cerro-alto', name: 'Cerro Alto copper', commodity: 'Copper', country: 'Peru', region: 'Apurímac', lat: -14.05, lon: -72.9,
    operator: 'Andes Meridian Resources', stage: 'Construction', languages: ['es', 'qu'],
    aliases: ['Cerro Alto', 'Proyecto Cerro Alto', 'Andes Meridian', 'río Chalhuanca', 'Comunidad Campesina Huancaray', 'EIA-d 0412-2024'],
    actors: [
      { name: 'Comunidad Campesina Huancaray', role: 'Affected community', stance: 'opposing' },
      { name: 'Junta de Usuarios de Riego Chalhuanca', role: 'Irrigators’ association', stance: 'opposing' },
      { name: 'Environmental certification agency', role: 'Regulator', stance: 'neutral' },
      { name: 'Provincial council', role: 'Local government', stance: 'opposing' },
    ],
    investors: [{ name: 'Pacific Copper Offtake Ltd', role: 'Offtaker' }, { name: 'Andean Infrastructure Fund', role: 'Equity partner' }],
    deadlines: [{ date: fut(3), label: 'Regulator deadline for hydrology addendum' }, { date: fut(10), label: 'First concentrate shipment (company guidance)' }],
    elections: [{ date: fut(40), label: 'Regional and municipal elections' }],
    summary: 'Open-pit copper mine in construction, 2,000 m upstream of an irrigated valley. Water-use permit amendment pending.',
    considerations: 'Irrigators fear dry-season flow loss. Community consultation for the EIA modification is disputed.',
    streams: [...CORE_STREAMS, 'S7'],
  },
  {
    ...base, id: 'san-ildefonso', name: 'San Ildefonso silver', commodity: 'Silver', country: 'Guatemala', region: 'Santa Rosa', lat: 14.3, lon: -90.3,
    operator: 'Lumen Silver Corp', stage: 'Care and maintenance', languages: ['es'],
    aliases: ['San Ildefonso', 'Minera Lumen', 'Lumen Silver', 'licencia LEXT-031', 'Parlamento Xinka'],
    actors: [
      { name: 'Xinka Parliament', role: 'Indigenous representative body', stance: 'opposing' },
      { name: 'Ministry of Energy and Mines', role: 'Regulator', stance: 'mixed' },
      { name: 'Constitutional Court', role: 'Court', stance: 'neutral' },
    ],
    investors: [{ name: 'Northern Export Credit Agency', role: 'Lender' }, { name: 'Silverline Streaming', role: 'Streaming partner' }],
    deadlines: [{ date: fut(6), label: 'Court-ordered consultation progress report' }],
    elections: [{ date: fut(30), label: 'General election' }],
    summary: 'Underground silver mine suspended by court order pending ILO 169 consultation.',
    considerations: 'Representation of the Indigenous community in the consultation is disputed. Lender disbursement on hold.',
    streams: [...CORE_STREAMS, 'S7', 'S9', 'S10', 'S15'],
  },
  {
    ...base, id: 'tavu', name: 'Tavu nickel', commodity: 'Nickel', country: 'Indonesia', region: 'Central Sulawesi', lat: -1.6, lon: 121.4,
    operator: 'Sulawesi Laterite Holdings', stage: 'Operation', languages: ['id'],
    aliases: ['Tavu', 'Tambang Tavu', 'Sulawesi Laterite', 'Sungai Tavu', 'Koperasi Nelayan Tavu'],
    actors: [
      { name: 'Koperasi Nelayan Tavu', role: 'Fishers’ cooperative', stance: 'opposing' },
      { name: 'Regency environment office', role: 'Local regulator', stance: 'neutral' },
    ],
    investors: [{ name: 'EV Cathode Partners', role: 'Offtaker' }],
    deadlines: [{ date: fut(8), label: 'Annual environmental monitoring report due' }],
    elections: [],
    summary: 'Laterite nickel mine feeding an HPAL plant. Expanding into a forested ridge above the Tavu river.',
    considerations: 'Sediment in the river during the wet season. The offtaker has a deforestation-free policy.',
    streams: [...CORE_STREAMS, 'S18'],
  },
  {
    ...base, id: 'kawana', name: 'Kawana lithium', commodity: 'Lithium', country: 'Australia', region: 'Western Australia', lat: -29.5, lon: 117.8,
    operator: 'Kawana Minerals', stage: 'Permitting', languages: ['en'],
    aliases: ['Kawana', 'Kawana Minerals', 'Kawana project', 'M59/1234'],
    actors: [{ name: 'Native title holders (Prescribed Body Corporate)', role: 'Traditional owners', stance: 'supportive' }],
    investors: [{ name: 'Southern Battery Materials', role: 'Offtaker' }],
    deadlines: [{ date: fut(12), label: 'State environmental approval decision' }],
    elections: [{ date: fut(60), label: 'State election' }],
    summary: 'Spodumene project with a signed land-use agreement and a state approval due next quarter.',
    considerations: 'Low exposure. Watch heritage survey outcomes along the haul road.',
    streams: [...CORE_STREAMS],
  },
  {
    ...base, id: 'ruvuma', name: 'Ruvuma graphite', commodity: 'Graphite', country: 'Tanzania', region: 'Ruvuma', lat: -10.7, lon: 36.3,
    operator: 'Ruvuma Carbon Ltd', stage: 'Construction', languages: ['sw', 'en'],
    aliases: ['Ruvuma graphite', 'Ruvuma Carbon', 'Mradi wa grafiti', 'Namtumbo'],
    actors: [{ name: 'Village land councils', role: 'Affected community', stance: 'mixed' }],
    investors: [{ name: 'Regional Development Bank', role: 'Lender' }],
    deadlines: [{ date: fut(5), label: 'Resettlement compensation payments complete' }],
    elections: [],
    summary: 'Graphite mine with a resettlement action plan covering two villages.',
    considerations: 'Compensation rates for crops are contested by some households.',
    streams: [...CORE_STREAMS, 'S9'],
  },
];

// ---------------------------------------------------------------- storylines

const CA: E[] = [
  { w: 16, stream: 'S11', channel: 'livelihoods', title: 'Irrigators question dry-season water balance of Cerro Alto', summary: 'Valley irrigators say the mine’s water model ignores the 2023 drought; ask for an independent study.', source: 'Radio Chalhuanca', actor: 'Junta de Usuarios de Riego', actorType: 'Livelihood group', issues: ['water'], dims: [1, 3, 1, 1] },
  { w: 14, stream: 'S14', channel: 'livelihoods', title: 'Irrigators’ association publishes open letter on water licence', summary: 'Open letter to the water authority asking to suspend the licence amendment until a public hearing.', source: 'Junta de Usuarios (website)', actor: 'Junta de Usuarios de Riego', actorType: 'Livelihood group', issues: ['water'], dims: [2, 3, 1, 1] },
  { w: 12, stream: 'S11', channel: 'community', title: 'Huancaray assembly debates the project’s consultation process', summary: 'Assembly minutes report division over whether the 2024 agreement covers the EIA modification.', source: 'Diario del Sur Andino', actor: 'Comunidad Campesina Huancaray', actorType: 'Community', issues: ['consultation'], stance: 'mixed', dims: [1, 3, 2, 1] },
  { w: 9, stream: 'S6', channel: 'community', title: 'Community assembly rejects EIA modification', summary: 'The assembly voted 212–40 to reject the modification and withdraw from the dialogue table.', source: 'Community assembly record', actor: 'Comunidad Campesina Huancaray', actorType: 'Community', issues: ['consultation', 'water'], authority: 'formal', dims: [3, 3, 2, 2], cluster: 'reject' },
  { w: 9, d: 3, stream: 'S11', channel: 'community', title: 'Comunidad rechaza modificación del EIA de Cerro Alto', summary: 'Regional press reports the assembly vote; quotes community president.', source: 'Diario del Sur Andino', issues: ['consultation'], dims: [2, 3, 2, 1], cluster: 'reject' },
  { w: 9, d: 3, stream: 'S11', channel: 'community', title: 'Peru community votes against copper mine plan', summary: 'Wire story repeating the regional report.', source: 'International wire (via GDELT)', lang: 'en', reach: 'international', issues: ['consultation'], dims: [2, 3, 2, 1], cluster: 'reject' },
  { w: 8, stream: 'X1', channel: 'community', title: 'Telegram channel calls for road blockade on Thursday', summary: 'Public channel of the valley defence front announces an indefinite blockade of the access road.', source: 'Frente de Defensa (public Telegram)', actorType: 'Protest group', issues: ['water'], dims: [2, 3, 1, 2] },
  { w: 7, stream: 'S12', channel: 'community', title: 'Access road blocked for four days; police deployed', summary: 'Around 600 people blocked the access road. Police cleared it on day four; two arrests.', source: 'GDELT event record', family: 'event_data', actorType: 'Protest group', issues: ['water', 'violence'], dims: [3, 3, 2, 2], cluster: 'blockade' },
  { w: 7, d: 4, stream: 'S11', channel: 'community', title: 'Bloqueo en vía de acceso a Cerro Alto', summary: 'Local outlet confirms the blockade and arrests.', source: 'Radio Chalhuanca', issues: ['violence'], dims: [3, 3, 2, 2], cluster: 'blockade' },
  { w: 6, stream: 'S1', channel: 'regulatory', title: 'Regulator requests additional hydrogeological analysis', summary: 'Observation letter gives the company 60 business days to submit a dry-season model and groundwater baseline.', source: 'Environmental certification portal', actor: 'Environmental certification agency', actorType: 'Regulator', authority: 'formal', reach: 'national', issues: ['water'], dims: [2, 1, 3, 2], stage: 'EIA modification review' },
  { w: 5, stream: 'S8', channel: 'capital', title: 'Andes Meridian: construction on schedule, first concentrate next year', summary: 'Quarterly report states construction is on schedule and permits are “in the ordinary course”.', source: 'Company quarterly report', actor: 'Andes Meridian Resources', actorType: 'Operator', stance: 'supportive', authority: 'formal', reach: 'international', dims: [1, 1, 2, 0], progress: true },
  { w: 4, stream: 'S5', channel: 'political', title: 'Provincial council motion asks for suspension of works', summary: 'Council approved a non-binding motion asking the national government to suspend works until the hydrology study.', source: 'Provincial council minutes', actor: 'Provincial council', actorType: 'Local government', authority: 'formal', reach: 'regional', issues: ['water'], dims: [2, 2, 2, 1] },
  { w: 3, stream: 'S4', channel: 'political', title: 'Congressional question on Cerro Alto water licence', summary: 'A regional deputy filed a written question to the environment minister about the licence amendment.', source: 'Congress records', actorType: 'Legislator', authority: 'formal', reach: 'national', issues: ['water'], dims: [1, 1, 2, 1] },
  { w: 2, stream: 'S3', channel: 'litigation', title: 'Community files amparo over consultation', summary: 'Constitutional action alleges the EIA modification required prior consultation; admissibility pending.', source: 'Judicial docket', family: 'judicial', actor: 'Comunidad Campesina Huancaray', actorType: 'Community', authority: 'formal', reach: 'national', issues: ['consultation', 'law'], dims: [2, 3, 2, 3] },
  { w: 1, stream: 'S20', channel: 'partner', title: 'Offtaker says it is “monitoring” community situation', summary: 'Offtaker’s responsible-sourcing update names the project among sites under enhanced review.', source: 'Offtaker sustainability update', family: 'trade', actor: 'Pacific Copper Offtake', actorType: 'Offtaker', stance: 'mixed', reach: 'international', dims: [1, 0, 3, 2] },
  { w: 0, stream: 'X1', channel: 'community', title: 'New assembly called to discuss second blockade', summary: 'Valley defence front calls an assembly for Saturday; mentions the amparo and the council motion.', source: 'Frente de Defensa (public Telegram)', actorType: 'Protest group', issues: ['water'], dims: [2, 3, 1, 2] },
];

const SI: E[] = [
  { w: 19, stream: 'S6', channel: 'community', title: 'Xinka Parliament rejects company-led dialogue', summary: 'Resolution states that only a state-led consultation under ILO 169 is legitimate.', source: 'Xinka Parliament communiqué', actor: 'Xinka Parliament', actorType: 'Indigenous body', authority: 'formal', issues: ['consultation'], dims: [3, 3, 3, 2] },
  { w: 17, stream: 'S11', channel: 'community', title: 'Protest at municipal hall over mine consultation', summary: 'Several hundred people gathered; organisers say they will continue weekly.', source: 'Prensa Oriente', issues: ['consultation'], dims: [2, 3, 2, 1] },
  { w: 15, stream: 'S12', channel: 'community', title: 'Weekly protests continue at the mine gate', summary: 'Event data show protests in four consecutive weeks.', source: 'GDELT event record', family: 'event_data', issues: ['consultation'], dims: [2, 3, 2, 1] },
  { w: 13, stream: 'S2', channel: 'regulatory', title: 'Ministry publishes consultation pre-agreement in the gazette', summary: 'Pre-agreement names participating bodies; the Xinka Parliament is not listed.', source: 'Official gazette', actor: 'Ministry of Energy and Mines', actorType: 'Regulator', authority: 'formal', reach: 'national', stance: 'mixed', issues: ['consultation'], dims: [2, 2, 3, 2] },
  { w: 12, stream: 'S3', channel: 'litigation', title: 'Court orders suspension of licence pending consultation', summary: 'Constitutional Court grants provisional amparo and suspends the exploitation licence until consultation is complete.', source: 'Constitutional Court ruling', family: 'judicial', actor: 'Constitutional Court', actorType: 'Court', authority: 'binding', reach: 'national', issues: ['consultation', 'law'], dims: [3, 2, 3, 3], binding: 'injunction', cluster: 'ruling' },
  { w: 12, d: 3, stream: 'S11', channel: 'litigation', title: 'Corte suspende licencia de mina San Ildefonso', summary: 'National press coverage of the ruling.', source: 'Prensa Libre (demo outlet)', reach: 'national', issues: ['law'], dims: [3, 2, 3, 3], cluster: 'ruling' },
  { w: 11, stream: 'S8', channel: 'capital', title: 'Lumen Silver places San Ildefonso on care and maintenance', summary: 'Material-change report; 700 workers furloughed.', source: 'Exchange announcement', actor: 'Lumen Silver Corp', actorType: 'Operator', authority: 'formal', reach: 'international', issues: ['finance'], dims: [3, 1, 3, 3] },
  { w: 9, stream: 'S9', channel: 'capital', title: 'Export-credit agency pauses disbursement', summary: 'Project page updated: disbursement suspended pending resolution of the consultation.', source: 'Export-credit agency project page', family: 'finance', actor: 'Northern Export Credit Agency', actorType: 'Lender', authority: 'formal', reach: 'international', issues: ['finance'], dims: [2, 0, 3, 3] },
  { w: 7, stream: 'S8', channel: 'capital', title: 'Lumen records impairment on San Ildefonso', summary: 'Interim results include an impairment and new risk-factor language on consultation timing.', source: 'Company interim results', actor: 'Lumen Silver Corp', actorType: 'Operator', authority: 'formal', reach: 'international', issues: ['finance'], dims: [3, 1, 3, 3] },
  { w: 6, stream: 'S20', channel: 'partner', title: 'Streaming partner invokes force majeure review', summary: 'Partner notes the delay may trigger renegotiation of the stream agreement.', source: 'Partner quarterly report', family: 'corporate', actor: 'Silverline Streaming', actorType: 'Partner', authority: 'formal', reach: 'international', issues: ['finance'], dims: [2, 0, 3, 3] },
  { w: 4, stream: 'S10', channel: 'litigation', title: 'Notice of intent under bilateral investment treaty', summary: 'Company’s parent serves notice of intent to arbitrate against the state.', source: 'Arbitration case register', family: 'judicial', actorType: 'Operator', authority: 'formal', reach: 'international', issues: ['law'], dims: [2, 1, 3, 3] },
  { w: 3, stream: 'S6', channel: 'community', title: 'Consultation session postponed for the third time', summary: 'Ministry postpones; Xinka Parliament says it will not attend without recognition.', source: 'Ministry consultation calendar', family: 'official', authority: 'formal', issues: ['consultation'], dims: [2, 3, 3, 2] },
  { w: 2, stream: 'S7', channel: 'community', title: 'Human-rights ombudsman reports on criminalisation of protest leaders', summary: 'Report lists 11 criminal complaints against community leaders since the suspension.', source: 'Human rights ombudsman', actorType: 'Ombudsman', authority: 'formal', reach: 'national', issues: ['violence'], dims: [2, 3, 2, 2] },
  { w: 1, stream: 'S4', channel: 'political', title: 'Congress committee schedules hearing on mining consultation law', summary: 'Hearing on a draft consultation law that would apply retroactively.', source: 'Congress committee agenda', actorType: 'Legislature', authority: 'formal', reach: 'national', stance: 'mixed', issues: ['law', 'consultation'], dims: [2, 1, 3, 2] },
];

const TV: E[] = [
  { w: 10, stream: 'S14', channel: 'community', title: 'NGO report: forest clearing on Tavu ridge outside permit boundary', summary: 'Report compares satellite images and alleges 140 ha cleared beyond the approved footprint.', source: 'Forest watch NGO report', actorType: 'NGO', reach: 'international', issues: ['environment', 'land'], dims: [2, 1, 2, 2] },
  { w: 7, stream: 'S11', channel: 'livelihoods', title: 'Fishers say river turbidity is cutting catches', summary: 'Local outlet interviews cooperative members about brown water after rain.', source: 'Sulteng Pos (demo outlet)', actor: 'Koperasi Nelayan Tavu', actorType: 'Livelihood group', issues: ['water'], dims: [2, 3, 1, 1] },
  { w: 5, stream: 'X1', channel: 'community', title: 'Fishers’ cooperative posts photos of sediment plume', summary: 'Public channel shares photos and calls for a meeting with the regency.', source: 'Koperasi Nelayan (public Telegram)', actorType: 'Livelihood group', issues: ['water'], dims: [2, 3, 1, 1] },
  { w: 3, stream: 'S14', channel: 'livelihoods', title: 'Cooperative files grievance with company mechanism', summary: 'Formal grievance asks for compensation and sediment ponds.', source: 'Cooperative statement', actor: 'Koperasi Nelayan Tavu', actorType: 'Livelihood group', authority: 'formal', issues: ['water', 'benefits'], dims: [2, 3, 1, 2] },
  { w: 1, stream: 'S11', channel: 'public', title: 'National outlet picks up Tavu river story', summary: 'Feature on nickel-related water impacts in Sulawesi mentions Tavu.', source: 'National daily (demo outlet)', reach: 'national', issues: ['water', 'environment'], dims: [1, 1, 1, 1] },
];

const KW: E[] = [
  { w: 14, stream: 'S6', channel: 'community', title: 'Traditional owners endorse heritage management plan', summary: 'PBC notice confirms agreement on the haul-road heritage survey.', source: 'PBC notice', stance: 'supportive', authority: 'formal', dims: [1, 3, 2, 0] },
  { w: 8, stream: 'S1', channel: 'regulatory', title: 'Environmental assessment enters public comment period', summary: 'Eight-week public comment period opens; no objections lodged yet.', source: 'State EPA portal', stance: 'neutral', authority: 'formal', reach: 'regional', dims: [1, 1, 2, 1] },
  { w: 3, stream: 'S14', channel: 'livelihoods', title: 'Pastoral lessee raises dust concerns', summary: 'Submission asks for dust monitoring along the haul road.', source: 'Public submission', stance: 'mixed', dims: [1, 2, 1, 0] },
];

const RV: E[] = [
  { w: 13, stream: 'S11', channel: 'livelihoods', title: 'Some households dispute crop compensation rates', summary: 'Radio interviews with farmers who say rates are below market.', source: 'Radio Ruvuma (demo outlet)', lang: 'sw', issues: ['benefits', 'land'], stance: 'mixed', dims: [1, 3, 1, 1] },
  { w: 9, stream: 'S5', channel: 'community', title: 'District council confirms compensation schedule', summary: 'Council minutes record payments to 80% of households.', source: 'District council minutes', stance: 'supportive', authority: 'formal', dims: [1, 2, 2, 0] },
  { w: 2, stream: 'S9', channel: 'capital', title: 'Lender publishes monitoring report: resettlement on track', summary: 'Independent monitor finds minor gaps in livelihood restoration.', source: 'Development bank project page', stance: 'neutral', authority: 'formal', reach: 'international', dims: [1, 1, 2, 1] },
];

export const DEMO_EVENTS: SignalEvent[] = [
  ...CA.map((e) => mk('cerro-alto', 'es', e)), ...noise('cerro-alto', 'es', 11, ['Diario del Sur Andino', 'Radio Chalhuanca'], 'Cerro Alto'),
  ...SI.map((e) => mk('san-ildefonso', 'es', e)), ...noise('san-ildefonso', 'es', 23, ['Prensa Oriente'], 'San Ildefonso', 20, 0.4),
  ...TV.map((e) => mk('tavu', 'id', e)), ...noise('tavu', 'id', 37, ['Sulteng Pos (demo outlet)'], 'Tavu'),
  ...KW.map((e) => mk('kawana', 'en', e)), ...noise('kawana', 'en', 41, ['Mining Weekly WA (demo outlet)', 'Regional Courier (demo outlet)'], 'Kawana'),
  ...RV.map((e) => mk('ruvuma', 'sw', e)), ...noise('ruvuma', 'sw', 53, ['Radio Ruvuma (demo outlet)'], 'Ruvuma', 20, 0.5),
];

// ---------------------------------------------------------------- weekly briefs

const wk = weekStart(new Date(NOW));
export const DEMO_BRIEFS: WeeklyBrief[] = [
  { id: 'b-ca', asset_id: 'cerro-alto', week_start: wk, phase: 'escalation', response: 'redesign', generated_by: 'demo',
    headline: 'Water dispute has moved from the valley into the courts and Congress.',
    body: 'Opposition that began with irrigators 16 weeks ago is now visible in five channels. The community formally rejected the EIA modification, a four-day blockade followed, and the regulator has asked for a new dry-season hydrology model. In the last three weeks a provincial council motion, a congressional question and a constitutional amparo were added.\n\nThe company’s quarterly report still describes construction as on schedule. That contradicts the open regulatory request and triggered an execution-divergence alert. The offtaker has put the project under enhanced review, the first sign of commercial consequences.\n\nSuggested response: redesign. The core grievance is physical (dry-season flow), so messaging will not resolve it. Options worth costing: a water-storage commitment, an independent hydrology panel co-chosen with the irrigators, or a phased start. Watch the amparo admissibility decision and Saturday’s assembly.' },
  { id: 'b-si', asset_id: 'san-ildefonso', week_start: wk, phase: 'critical', response: 'exit', generated_by: 'demo',
    headline: 'Suspension, lender pause and arbitration notice: the asset is stranding.',
    body: 'The licence has been suspended by court order for 12 weeks. Since then the operator has moved to care and maintenance and recorded an impairment, the export-credit agency has paused disbursement, and the streaming partner is reviewing force majeure. The parent company’s treaty notice signals it expects a long dispute rather than a negotiated restart.\n\nThe consultation has been postponed three times, and the Indigenous body that brought the case says it will not take part without recognition. A draft consultation law could make the timeline longer still.\n\nSuggested response: exit or a deep restructuring. Restart would need a recognised consultation and a renegotiated stream. Neither is in sight within the current financing window.' },
  { id: 'b-tv', asset_id: 'tavu', week_start: wk, phase: 'early_warning', response: 'continue', generated_by: 'demo',
    headline: 'Fishers’ water grievance is building; no authority has acted yet.',
    body: 'An NGO report on clearing outside the permit boundary was followed by fishers’ complaints about river sediment, photos on a public channel and a formal grievance. A national outlet picked up the story this week.\n\nNo regulator, court or partner has acted, so this remains early warning. The offtaker’s deforestation-free policy makes the forest allegation the likeliest path to commercial consequences.\n\nSuggested response: continue, with action. Answer the grievance within its deadline, publish sediment-pond plans and verify the clearing boundary with satellite imagery before the offtaker asks.' },
  { id: 'b-kw', asset_id: 'kawana', week_start: wk, phase: 'steady', response: 'continue', generated_by: 'demo',
    headline: 'Quiet week. One dust submission during the comment period.',
    body: 'Traditional owners endorsed the heritage plan earlier in the quarter and the environmental assessment comment period has drawn one pastoral submission about dust. Nothing suggests organised opposition.\n\nSuggested response: continue. Track the approval decision date.' },
  { id: 'b-rv', asset_id: 'ruvuma', week_start: wk, phase: 'steady', response: 'continue', generated_by: 'demo',
    headline: 'Resettlement broadly on track; compensation complaints have not spread.',
    body: 'The lender’s monitoring report finds minor gaps in livelihood restoration. The crop-compensation dispute from three months ago has not reappeared in local media.\n\nSuggested response: continue. Close the remaining 20% of payments before the deadline.' },
];

export function demoStreamStatus(asset: Asset): StreamStatus[] {
  return asset.streams.map((s) => {
    const def = STREAM_BY_ID[s];
    const items = DEMO_EVENTS.filter((e) => e.asset_id === asset.id && e.stream === s && new Date(e.occurred_at).getTime() > NOW - 7 * DAY).length;
    const last = DEMO_EVENTS.filter((e) => e.asset_id === asset.id && e.stream === s).map((e) => e.occurred_at).sort().pop() ?? null;
    return {
      asset_id: asset.id, stream: s, items_7d: items, last_item_at: last,
      last_polled_at: def.mvp === 'planned' ? null : new Date(NOW - (s.length * 37 % 9) * 3600_000).toISOString(),
      status: def.mvp === 'planned' ? 'not_configured' : 'ok',
      note: def.mvp === 'planned' ? 'Collector not built yet (phase 2)' : undefined,
    };
  });
}
