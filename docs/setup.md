# Setup, configuration and deployment

[← README](../README.md)

To look around without any keys or a database, use the [quickstart in the README](../README.md#run-it-in-a-minute).

**Prerequisites:** Node.js 20.19+ (22 LTS recommended, see `.nvmrc`), a PostgreSQL database with the `pgvector` extension available (a free [Neon](https://neon.tech/) project works; the migration enables it), a Google OAuth client, and a GitHub token.

```bash
git clone https://github.com/sanjay7978/DEV-PULSE.git
cd DEV-PULSE
npm install                 # also runs `prisma generate`
cp .env.example .env.local  # Next.js reads .env.local
cp .env.example .env        # the Prisma CLI reads .env
# fill in the values (see below)
npm run db:migrate          # apply migrations to your database
npm run dev                 # http://localhost:3000
```

## Environment variables

Every variable is documented in [`.env.example`](../.env.example).

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | recommended | Public base URL for absolute Open Graph image links |
| `DATABASE_URL` | yes | Postgres connection string (pooled is fine) |
| `DIRECT_URL` | no | Direct connection for migrations (Neon: host without `-pooler`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | yes | Google OAuth client ("Web application") |
| `GOOGLE_REDIRECT_URI` | yes | e.g. `http://localhost:3000/api/auth/callback`; must match the OAuth client |
| `GITHUB_TOKEN` | yes | The GraphQL API requires a token. A fine-grained PAT with public read-only access is enough |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | no | Primary LLM (free tier works) |
| `GEMINI_EMBEDDING_MODEL` | no | Embeddings for "Ask this profile" (default `gemini-embedding-001`, 768-d); without a Gemini key, retrieval is full-text only |
| `OPENROUTER_API_KEY` | recommended | Fallback LLM, free with a free account. Takes over when Gemini's free quota (20 requests/day per model) is used up |
| `OPENROUTER_MODEL` | no | One model or a comma-separated fallback list; default `cohere/north-mini-code:free,dots-studio/dots-3-note-preview:free,nvidia/nemotron-3.5-super-vl:free` |
| `RATE_LIMIT_USER_PER_HOUR`, `RATE_LIMIT_IP_PER_HOUR`, `AI_DAILY_CALL_LIMIT` | no | Limits (defaults 10 / 20 / 200) |
| `ANON_ANALYSES_PER_DAY` | no | Free analyses per day for signed-out visitors (default 1) |
| `ANON_HASH_SALT` | in production | Random secret for the HMACs that key IP rate limits |
| `HOMEPAGE_PROBES` | no | `disabled` by default; see [Security](../SECURITY.md) before enabling |
| `ANALYSIS_CACHE_TTL_HOURS` | no | Cache lifetime (default 24) |

With no LLM key configured, the app still works and produces rule-based insights.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm test` | Vitest unit tests (engine, grounding, schemas, logger) |
| `npm run test:e2e` | Playwright e2e tests against the production build (run `npm run build` first; needs local Postgres) |
| `npm run screenshots` | Regenerate the README screenshots (after `npm run build`) |
| `npm run readme:art` | Redraw the README hero and attack chart from the engine (no keys, no database) |
| `npm run demo:video` | Re-record the one-minute demo (after `npm run build`; needs ffmpeg): `public/demo/*` and `docs/demo.gif` |
| `npm run eval` | AI insights eval against real profiles (needs GitHub + LLM keys) |
| `npm run ai:status` | Which AI providers are configured and how much free quota is left (`-- --gemini` also checks Gemini, using one request) |
| `npm run eval:chat` | Profile chat (RAG) eval against real profiles (needs GitHub + Gemini keys (Gemini for embeddings; answers fall back to OpenRouter) and a local pgvector Postgres) |
| `npm run eval:resume` | Resume-claim extraction eval over 10 synthetic resumes (needs a Gemini or OpenRouter key; no database or GitHub) |
| `npm run eval:lines` | Suggested resume lines eval: 4 cases against the sample profile (needs a Gemini or OpenRouter key; no database or GitHub) |
| `npm run eval:score` | Score calibration against `eval/score-labels/labels.csv`: Spearman, band match, confusion matrix, biggest disagreements (needs `GITHUB_TOKEN` for profiles not yet cached; no database or LLM) |
| `npm run demo:score` | Score the saved sample again after a scoring change (no network) |
| `npm run demo:generate` | Regenerate the landing-page sample report (`-- <username>` to pick another) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm run db:migrate` | Create/apply migrations in development |
| `npm run db:deploy` | Apply migrations in production |

## Deploying to Vercel

1. Import the repository and add the environment variables above.
2. Set `GOOGLE_REDIRECT_URI` to `https://<your-domain>/api/auth/callback` and add the same URI to the Google OAuth client.
3. Run `npm run db:deploy` against the production database whenever a migration is added.
