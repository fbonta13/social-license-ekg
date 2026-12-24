// Core domain types shared by the web app and the collection worker.
// They follow the "minimum event record" in the methodology note and the
// 8 channels / 6 dimensions / 3 phases from the Social License EKG deck.

export const CHANNELS = [
  'community',     // Community and Indigenous opposition
  'public',        // Public opinion and ballot box
  'livelihoods',   // Competing livelihoods and economic interest
  'regulatory',    // Regulatory signals
  'political',     // Political signals
  'partner',       // Strategic-partner behaviour
  'capital',       // Capital destruction and financial stress
  'litigation',    // Litigation and formal disputes
] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABEL: Record<Channel, string> = {
  community: 'Community and Indigenous opposition',
  public: 'Public opinion and ballot box',
  livelihoods: 'Competing livelihoods',
  regulatory: 'Regulatory signals',
  political: 'Political signals',
  partner: 'Strategic-partner behaviour',
  capital: 'Capital and financial stress',
  litigation: 'Litigation and formal disputes',
};

export const CHANNEL_SHORT: Record<Channel, string> = {
  community: 'Community',
  public: 'Public opinion',
  livelihoods: 'Livelihoods',
  regulatory: 'Regulatory',
  political: 'Political',
  partner: 'Partners',
  capital: 'Capital',
  litigation: 'Litigation',
};

/** Independent source families, used to decide whether signals corroborate each other. */
export const SOURCE_FAMILIES = [
  'official',      // regulators, gazettes, parliaments, municipalities
  'judicial',      // courts, tribunals, arbitration
  'community',     // Indigenous / community bodies and consultation records
  'corporate',     // company filings and releases
  'finance',       // lenders, DFIs, export-credit agencies
  'media',         // news and public web
  'civil_society', // NGOs, unions, churches, campaigns
  'social',        // public social channels (Telegram, etc.)
  'event_data',    // GDELT / ACLED style event records
  'geospatial',    // satellite, forest, water
  'trade',         // customs, ports, buyers, sanctions
] as const;
export type SourceFamily = (typeof SOURCE_FAMILIES)[number];

/** Families that satisfy the "at least one authoritative source" condition of the cross-signal rule. */
export const AUTHORITATIVE_FAMILIES: SourceFamily[] = ['official', 'judicial', 'community', 'corporate'];

export type Stance = 'supportive' | 'opposing' | 'neutral' | 'mixed';
export type AuthorityLevel = 'binding' | 'formal' | 'informal';
export type Reach = 'local' | 'regional' | 'national' | 'international';
export type Issue = 'water' | 'land' | 'consultation' | 'heritage' | 'benefits' | 'violence' | 'finance' | 'law' | 'labour' | 'environment';

/** The binding events that trigger an immediate red alert. */
export const BINDING_EVENT_TYPES = [
  'permit_refusal', 'injunction', 'licence_non_renewal', 'annulment',
  'nationalization', 'compulsory_suspension', 'closure_direction',
] as const;
export type BindingEventType = (typeof BINDING_EVENT_TYPES)[number];

export type StreamId =
  | 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | 'S7' | 'S8' | 'S9' | 'S10'
  | 'S11' | 'S12' | 'S13' | 'S14' | 'S15' | 'S16' | 'S17' | 'S18' | 'S19' | 'S20'
  | 'X1' | 'X2'; // X = extra streams from the working sketch (social channels, socio-economic data)

/** 0–3 scores for the deck's dimensions that can be judged from a single item. */
export interface Dimensions {
  intensity: number;   // how strong is the signal
  proximity: number;   // how close the stakeholder is to the asset
  power: number;       // how much the stakeholder can change the outcome
  conversion: number;  // how likely this converts into a binding/commercial consequence
}

/** One retrieved item after classification (the "minimum event record"). */
export interface SignalEvent {
  id: string;
  asset_id: string;
  cluster_id: string;          // same underlying event => same cluster
  stream: StreamId;
  family: SourceFamily;
  channel: Channel;
  occurred_at: string;         // document/event timestamp (ISO)
  published_at: string;        // publication timestamp (ISO)
  title: string;
  summary: string;
  source_name: string;
  source_url: string | null;
  language: string;
  actor: string;
  actor_type: string;
  procedural_stage: string | null;
  issues: Issue[];
  stance: Stance;
  authority: AuthorityLevel;
  reach: Reach;
  dims: Dimensions;
  binding_type: BindingEventType | null;
  corporate_progress_claim: boolean; // company says things are on track
  confidence: number;          // 0–1, classifier confidence
  is_novel: boolean;           // not a re-telling of a previously seen document
  doc_hash: string | null;
}

export interface Actor {
  name: string;
  role: string;        // e.g. "Affected community", "Regulator", "Offtaker"
  stance?: Stance;
}

export interface Deadline {
  date: string;        // ISO date
  label: string;
}

export interface Asset {
  id: string;
  name: string;
  commodity: string;
  country: string;
  region: string;
  lat: number;
  lon: number;
  operator: string;
  stage: string;                 // exploration, permitting, construction, operation, care & maintenance
  languages: string[];
  aliases: string[];             // project dictionary: spellings, permit numbers, towns, rivers, groups, slogans
  actors: Actor[];
  investors: Actor[];
  deadlines: Deadline[];
  elections: Deadline[];
  summary: string;
  considerations: string;
  streams: StreamId[];           // active streams
  feeds: string[];               // extra RSS / Telegram / watched URLs for this asset
  created_at: string;
  demo?: boolean;
}

export type AlertRule = 'red' | 'cross_signal' | 'persistent_legitimacy' | 'execution_divergence' | 'contagion';

export interface Alert {
  id: string;
  asset_id: string;
  rule: AlertRule;
  raised_at: string;
  title: string;
  explanation: string;
  evidence: string[];            // event ids
  families: SourceFamily[];
  status: 'open' | 'acknowledged' | 'closed';
}

export type Phase = 'steady' | 'early_warning' | 'escalation' | 'critical';
export type Response = 'continue' | 'redesign' | 'pause_renegotiate' | 'exit';

export interface WeeklyBrief {
  id: string;
  asset_id: string;
  week_start: string;  // ISO date (Monday)
  phase: Phase;
  response: Response;
  headline: string;
  body: string;        // markdown-ish plain text paragraphs
  generated_by: string;
}

export interface StreamStatus {
  asset_id: string;
  stream: StreamId;
  last_polled_at: string | null;
  last_item_at: string | null;
  items_7d: number;
  status: 'ok' | 'error' | 'not_configured';
  note?: string;
}
