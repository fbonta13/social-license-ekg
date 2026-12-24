// Shared worker plumbing: database client, LLM client, small helpers.
import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SINGLE_LINE = new Set(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL', 'SEARCH_API_KEY', 'RESEND_API_KEY']);

export function env(name: string, fallback?: string): string {
  const raw = process.env[name];
  const v = raw === undefined || raw.trim() === '' ? fallback : raw.trim();
  if (v === undefined) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  if (SINGLE_LINE.has(name) && /\s/.test(v)) {
    throw new Error(`${name} contains a space or line break. Re-enter it as a single line (GitHub: Settings > Secrets and variables > Actions > ${name} > Update).`);
  }
  return v;
}

let _db: SupabaseClient | null = null;
/** Service-role client. Only the worker uses this key; never ship it to the browser. */
export function db(): SupabaseClient {
  if (!_db) _db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  return _db;
}

export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const UA = env('HTTP_USER_AGENT', 'SocialLicenseEKG/0.1 (research monitoring; contact: ops@example.com)');

export async function getText(url: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<string> {
  const res = await fetch(url, { ...init, headers: { 'user-agent': UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.text();
}

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

/** Lower-case, accent-free form for alias matching and title similarity. */
export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function mentionsAny(text: string, aliases: string[]): boolean {
  const t = ` ${norm(text)} `;
  return aliases.some((a) => { const n = norm(a); return n.length >= 3 && t.includes(` ${n} `); });
}

/** Jaccard similarity on word trigrams; used to cluster re-tellings of the same story. */
export function titleSimilarity(a: string, b: string): number {
  const grams = (s: string) => { const w = norm(s).split(' '); const g = new Set<string>(); for (let i = 0; i < w.length - 2; i++) g.add(w.slice(i, i + 3).join(' ')); if (!g.size) g.add(w.join(' ')); return g; };
  const A = grams(a), B = grams(b);
  let inter = 0; for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter || 1);
}

// ---------------------------------------------------------------- LLM

/**
 * Any OpenAI-compatible chat endpoint: Gemini (OpenAI compatibility layer), Groq, OpenRouter,
 * Mistral, Perplexity's Orchestrator API, or a self-hosted vLLM / Ollama server.
 * Switching provider, or moving to self-hosted, is a change of three environment variables.
 */
export async function llmJson<T>(task: string, system: string, user: string, assetId?: string): Promise<T> {
  const base = env('LLM_BASE_URL').replace(/\/$/, '');
  const model = env('LLM_MODEL');
  const body = {
    model,
    temperature: 0.1,
    response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env('LLM_API_KEY', 'none')}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (res.status === 429 || res.status >= 500) { await sleep(2 ** attempt * 4000); continue; }
    if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = await res.json() as { choices: { message: { content: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    await db().from('llm_usage').insert({
      task, model, asset_id: assetId ?? null,
      input_tokens: j.usage?.prompt_tokens ?? null, output_tokens: j.usage?.completion_tokens ?? null,
    });
    const text = j.choices[0].message.content.replace(/^```(?:json)?\s*|\s*```$/g, '');
    return JSON.parse(text) as T;
  }
  throw new Error('LLM rate-limited after 4 attempts');
}
