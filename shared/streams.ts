import type { Channel, SourceFamily, StreamId } from './types';

export type Collector =
  | 'pagewatch'   // hash a list of URLs / PDFs and flag changes (S1, S2, S3, S5, S6...)
  | 'rss'         // any RSS/Atom feed incl. Google News query feeds and outlet feeds
  | 'gdelt'       // GDELT DOC 2.0 API (free, no key)
  | 'telegram'    // public Telegram channels via the t.me/s/ web preview
  | 'edgar'       // SEC EDGAR JSON (free) — other exchanges via RSS/pagewatch
  | 'search'      // web search API gap-filler (Perplexity Search / Exa / Tavily)
  | 'acled'       // ACLED API (licence required for commercial use)
  | 'planned';    // not in the MVP yet

export interface StreamDef {
  id: StreamId;
  name: string;
  group: 'Legal, regulatory and political' | 'Company, finance and accountability' | 'Public attention and mobilisation' | 'Ownership, ground truth and consequences' | 'From the working sketch';
  family: SourceFamily;
  channels: Channel[];
  detects: string;
  cadence: 'daily' | 'weekly' | 'monthly';
  collectors: Collector[];
  core: boolean;               // part of the 13-stream starting set
  activateWhen?: string;       // for the 7 specialist streams
  mvp: 'live' | 'partial' | 'planned';
}

export const STREAMS: StreamDef[] = [
  { id: 'S1', name: 'Environmental assessment, permit and licence portals', group: 'Legal, regulatory and political', family: 'official', channels: ['regulatory'], detects: 'Permit delay, withdrawn documents, changed conditions, consultation requirements, adverse findings, refusal.', cadence: 'daily', collectors: ['pagewatch', 'rss'], core: true, mvp: 'live' },
  { id: 'S2', name: 'Official gazettes, ministerial resolutions, decrees', group: 'Legal, regulatory and political', family: 'official', channels: ['regulatory', 'political'], detects: 'Authorisation, annulment, compulsory acquisition, emergency measures, royalty changes, repeal.', cadence: 'daily', collectors: ['pagewatch', 'search'], core: true, mvp: 'live' },
  { id: 'S3', name: 'Court and tribunal dockets and judgments', group: 'Legal, regulatory and political', family: 'judicial', channels: ['litigation'], detects: 'Injunctions, constitutional challenges, consultation litigation, appeals, enforcement.', cadence: 'daily', collectors: ['pagewatch', 'search'], core: true, mvp: 'partial' },
  { id: 'S4', name: 'Parliamentary records, inquiries, bill trackers', group: 'Legal, regulatory and political', family: 'official', channels: ['political'], detects: 'Political salience, impending legal reform, testimony, cross-party shifts.', cadence: 'weekly', collectors: ['rss', 'pagewatch'], core: true, mvp: 'live' },
  { id: 'S5', name: 'Municipal and provincial records', group: 'Legal, regulatory and political', family: 'official', channels: ['political', 'community'], detects: 'Local legitimacy, land-use resistance, referenda, whether opposition survives elections.', cadence: 'weekly', collectors: ['pagewatch'], core: true, mvp: 'live' },
  { id: 'S6', name: 'Indigenous, tribal and community consultation records', group: 'Legal, regulatory and political', family: 'community', channels: ['community'], detects: 'Consent or rejection, representation disputes, consultation slippage, heritage claims.', cadence: 'weekly', collectors: ['pagewatch', 'rss'], core: true, mvp: 'live' },
  { id: 'S7', name: 'Human-rights and public-accountability mechanisms', group: 'Legal, regulatory and political', family: 'civil_society', channels: ['community', 'litigation'], detects: 'Violence, coercion, displacement, criminalisation of protest, remedy failures.', cadence: 'weekly', collectors: ['pagewatch', 'rss'], core: false, activateWhen: 'Security forces, displacement or human-rights allegations are present', mvp: 'live' },
  { id: 'S8', name: 'Corporate filings, exchange announcements, releases', group: 'Company, finance and accountability', family: 'corporate', channels: ['capital', 'partner'], detects: 'Care and maintenance, impairment, reserve changes, slippage, new risk language.', cadence: 'daily', collectors: ['edgar', 'rss'], core: true, mvp: 'live' },
  { id: 'S9', name: 'Development-finance, export-credit and lender disclosures', group: 'Company, finance and accountability', family: 'finance', channels: ['capital', 'partner'], detects: 'Financing conditions, safeguard classification, complaints, delayed approval, loss of finance.', cadence: 'weekly', collectors: ['pagewatch'], core: false, activateWhen: 'The project is externally financed', mvp: 'live' },
  { id: 'S10', name: 'International disputes and responsible-business complaints', group: 'Company, finance and accountability', family: 'judicial', channels: ['litigation'], detects: 'Treaty arbitration, compensation claims, OECD NCP complaints.', cadence: 'weekly', collectors: ['pagewatch'], core: false, activateWhen: 'A treaty claim or responsible-business complaint appears', mvp: 'live' },
  { id: 'S11', name: 'Local-language news and public web', group: 'Public attention and mobilisation', family: 'media', channels: ['public', 'community'], detects: 'New actors, issue vocabulary, protest planning, official responses, spread.', cadence: 'daily', collectors: ['gdelt', 'rss', 'search'], core: true, mvp: 'live' },
  { id: 'S12', name: 'Protest, conflict and political-violence events', group: 'Public attention and mobilisation', family: 'event_data', channels: ['community', 'public'], detects: 'Demonstrations, blockades, arrests, security deployment, escalation of tactics.', cadence: 'daily', collectors: ['gdelt', 'acled'], core: true, mvp: 'partial' },
  { id: 'S13', name: 'Search-interest data', group: 'Public attention and mobilisation', family: 'media', channels: ['public'], detects: 'Sudden salience and whether attention persists beyond one news cycle.', cadence: 'weekly', collectors: ['planned'], core: false, activateWhen: 'Only as a cheap attention corroborator', mvp: 'planned' },
  { id: 'S14', name: 'Civil-society, union, church and campaign publications', group: 'Public attention and mobilisation', family: 'civil_society', channels: ['community', 'livelihoods', 'public'], detects: 'Coalitions, strike threats, campaigns, demands, emerging local leaders.', cadence: 'daily', collectors: ['rss', 'pagewatch'], core: true, mvp: 'live' },
  { id: 'S15', name: 'Mining cadastres, concessions, land titles', group: 'Ownership, ground truth and consequences', family: 'official', channels: ['regulatory'], detects: 'Expiry, renewal, transfer, area reduction, overlaps with customary or protected land.', cadence: 'monthly', collectors: ['pagewatch'], core: false, activateWhen: 'Tenure or licence continuity is uncertain', mvp: 'live' },
  { id: 'S16', name: 'Contracts, revenues, production, beneficial ownership', group: 'Ownership, ground truth and consequences', family: 'official', channels: ['livelihoods', 'political'], detects: 'Distributional disputes, opaque counterparties, royalty changes, payment discrepancies.', cadence: 'monthly', collectors: ['planned'], core: false, activateWhen: 'Royalties, ownership or benefit sharing are central', mvp: 'planned' },
  { id: 'S17', name: 'Satellite imagery of construction and land disturbance', group: 'Ownership, ground truth and consequences', family: 'geospatial', channels: ['livelihoods'], detects: 'Unannounced construction, pit expansion, clearing, shutdown and restart.', cadence: 'monthly', collectors: ['planned'], core: true, mvp: 'planned' },
  { id: 'S18', name: 'Forest, protected-area and heritage overlays', group: 'Ownership, ground truth and consequences', family: 'geospatial', channels: ['community', 'regulatory'], detects: 'Footprint conflicts with forests, sacred sites, protected areas, community land.', cadence: 'monthly', collectors: ['planned'], core: false, activateWhen: 'Heritage-, forest- or protected-area-sensitive assets', mvp: 'planned' },
  { id: 'S19', name: 'Water, rainfall, river flow, water quality, tailings', group: 'Ownership, ground truth and consequences', family: 'geospatial', channels: ['livelihoods'], detects: 'Drought, flooding or water-quality excursions that can amplify a dispute.', cadence: 'monthly', collectors: ['planned'], core: true, mvp: 'planned' },
  { id: 'S20', name: 'Trade, export, port and supply-chain consequences', group: 'Ownership, ground truth and consequences', family: 'trade', channels: ['partner', 'capital'], detects: 'Production interruption, export displacement, sanctions, buyer avoidance.', cadence: 'monthly', collectors: ['rss', 'search'], core: true, mvp: 'partial' },
  { id: 'X1', name: 'Public social channels (Telegram, public pages)', group: 'From the working sketch', family: 'social', channels: ['community', 'public'], detects: 'Earliest local mobilisation, rumours, calls to protest, union and syndicate notices.', cadence: 'daily', collectors: ['telegram'], core: true, mvp: 'live' },
  { id: 'X2', name: 'Socio-economic context (unemployment, tax, land sales, tariffs)', group: 'From the working sketch', family: 'official', channels: ['livelihoods', 'political'], detects: 'Economic stress and distributional pressure around the asset.', cadence: 'monthly', collectors: ['planned'], core: false, activateWhen: 'Benefit sharing, employment or fiscal terms are disputed', mvp: 'planned' },
];

export const STREAM_BY_ID: Record<string, StreamDef> = Object.fromEntries(STREAMS.map((s) => [s.id, s]));

export const CORE_STREAMS = STREAMS.filter((s) => s.core).map((s) => s.id);
