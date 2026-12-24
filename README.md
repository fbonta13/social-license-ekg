# Social License EKG — MVP

Continuous monitoring of the social licence of mining and resource assets. Public signals are collected from 22 streams, classified into 8 channels, scored over time and turned into alerts, a phase (steady, early warning, escalation, critical) and a suggested response (continue, redesign, pause and renegotiate, exit). Every asset gets a weekly summary.

```
Asset setup ─► Collectors ─► Filter ─► LLM classification ─► Clustering ─► Scores, alerts, phase ─► Web app, weekly summary, alerts
(location,     (GDELT, RSS,   (project   (minimum event        (same event    (shared/engine.ts:        (Slack / e-mail)
 actors,        Telegram,      dictionary) record, 4 dims)      = one signal)  the same code runs in
 deadlines)     EDGAR, pages,                                                   the browser and the worker)
                search API)
```

## Run it

```bash
npm install
npm run dev            # http://localhost:5173, runs on the fictional demo data
npm run build:preview  # one self-contained HTML file in dist-preview/ for sharing the demo
npm run build:demo     # small static demo site in dist-demo/ (Preact, no database client)
```

## Live app and demo

One repository, two Vercel projects, both deployed on every push to `main`:

| Address | Vercel project | Data | Settings |
|---|---|---|---|
| https://social-license-ekg-app.vercel.app | social-license-ekg-app | Real data from Supabase, sign-in required | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DEMO_URL` |
| https://social-license-ekg-demo.vercel.app | social-license-ekg-demo | Fictional demo data, public | `VITE_APP_MODE=demo`, `VITE_LIVE_URL` |

Any change to the interface therefore appears on both. The Live / Demo switch in the header moves between them.

**Access:** anyone can request a sign-in link, but only active e-mails in the `app_users` table see data. Add someone in the Supabase SQL editor:

```sql
insert into app_users (email, role) values ('name@example.com', 'analyst');  -- roles: admin, analyst, viewer
```

## Go live (all free tiers)

1. **Database.** Create a Supabase project and run `supabase/migrations/0001_init.sql` in the SQL editor. In Authentication, enable e-mail (magic link) sign-in and add your site URL.
2. **Web app.** Import the repository into Vercel (framework: Vite). Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Hobby is fine while this is an internal prototype; move to Pro before any client uses it (Hobby is non-commercial only).
3. **LLM.** Get an API key for any OpenAI-compatible endpoint. The Gemini free tier is enough for a handful of assets. See `.env.example`.
4. **Worker.** Add the worker variables from `.env.example` as repository secrets, then add a repository variable `EKG_ENABLED` = `true` (Settings → Secrets and variables → Actions → Variables) to switch the scheduled jobs on. `collect.yml` runs every 6 hours; `weekly-brief.yml` runs on Monday mornings. Use **Run workflow** to trigger either by hand.
5. Optional: `npm run seed:demo` loads the demo assets into Supabase (they are skipped by the collectors).

## Adding an asset

Use **Add asset** in the app. The fields follow the working sketch: location, languages, actors with roles, investors, timeline and deadlines, elections, project summary and considerations. Two fields drive collection:

- **Search terms** (project dictionary): local spellings, former owners, subsidiaries, permit numbers, towns, rivers, Indigenous groups, protest slogans. GDELT and Google News searches use these, and broad outlet feeds are filtered by them before anything reaches the LLM.
- **Extra feeds and pages**, one per line:
  - `https://outlet.example/feed` → RSS (S11)
  - `t.me/channelname` → public Telegram channel (X1)
  - `edgar:0001234567` → SEC filings for that CIK (S8)
  - `S3 https://court.example/case/123` → watch a page for changes and file changes under that stream (works for S1, S2, S3, S5, S6, S9, S10, S15)

## Where things are

| Path | What |
|---|---|
| `shared/types.ts` | 8 channels, source families, the minimum event record |
| `shared/streams.ts` | The 20 + 2 stream catalogue, with core and specialist flags |
| `shared/engine.ts` | Clustering, channel scores, the five alert rules, phase and response logic |
| `worker/collectors/` | GDELT, RSS / Google News, Telegram, EDGAR, page watcher, search API |
| `worker/pipeline.ts` | Collect, classify (batched LLM calls), cluster, alerts, notifications, weekly brief |
| `src/` | The web app (React + Vite, hash routing, no server needed) |
| `supabase/migrations/` | Schema and row-level security |

## Cost controls already in place

- Items that never mention the project dictionary are dropped before the LLM.
- Classification is batched (8 documents per call) and capped per run (`CLASSIFY_MAX_BATCHES`).
- Phase and response come from explicit rules, not the LLM; the LLM only classifies and writes.
- Every LLM call is logged to `llm_usage` (see the `llm_usage_daily` view), which is the data you need to decide whether self-hosting pays off.
- The LLM endpoint is three environment variables, so moving to a cheaper provider or a self-hosted vLLM server needs no code change.

## Known gaps in the MVP

- Streams S13, S16, S17, S18, S19 and X2 have no collector yet. S12 uses GDELT only; ACLED needs a commercial licence.
- PDFs on watched pages are detected as changed but not read yet.
- Alert acknowledgement is stored but has no button in the interface yet.
- Single workspace: everyone who can sign in sees every asset.
