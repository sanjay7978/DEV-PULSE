<div align="center">

# DevPulse AI

### Turn a public GitHub profile into a structured, evidence-based developer report.

[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white)](https://neon.tech/)
[![Vitest](https://img.shields.io/badge/tested_with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-22C55E)](./LICENSE)

[Live demo](https://dev-pulse-alpha-nine.vercel.app) · [Report a bug](https://github.com/sanjay7978/DEV-PULSE/issues)

</div>

---

## What it does

Enter a GitHub username and DevPulse produces a recruiter-ready report:

- **Developer Intelligence Score (0–100).** Deterministic and rule-based, with **evidence for every point**: expand any category to see which signals and which repositories produced it. No LLM is involved in the number.
- **Technology detection from code, not prose.** Dependencies (`package.json`, `requirements.txt`, `pyproject.toml`), config files, CI workflows, and GitHub language stats. Technologies only *mentioned* in READMEs or topics are shown separately and never scored.
- **Honest repo accounting.** Forks and empty repos count for nothing; tutorial clones, unmodified boilerplate, bulk uploads, and repos mostly written by others are discounted, with the reason shown.
- **Grounded AI insights.** A summary, strengths, areas with limited evidence, a project briefing, and suggested roles. Every strength cites the repositories that support it; claims citing non-existent repos or undetected technologies are filtered out before you see them.

Anyone can open the landing page and read a full sample report without signing in. Running new analyses requires Google sign-in. Every report gets a **shareable public URL** (`/report/<username>`) with a generated Open Graph preview image; report pages are `noindex`, because they are automated assessments of real people.

**For hiring workflows** (signed in):
- **Role-specific scoring.** Re-weight any report for Frontend, Backend, or ML/AI in one click. It runs in the browser from the stored evidence, with no refetch, and the choice is kept in share links (`?role=backend`).
- **Side-by-side comparison** of two developers (`/compare?a=&b=`) under the same role weighting: component table, shared vs unique code-backed technologies, cited strengths.
- **Interview questions** generated per report: strength questions about specific repositories the person wrote, plus neutral questions about areas with limited public evidence, each with what a strong answer shows. Grounded like the insights; cached per report.
- **Analysis history** on the dashboard; reopening a report is instant and free (served from the cache).
- **PDF export** via the browser's "Save as PDF", with a dedicated print stylesheet (light, evidence expanded, no navigation) and no PDF library.

**UX details:** analysis progress is streamed from the server as real stages (fetching → detecting → scoring → insights), not a fake timer. Light and dark themes with no flash on load. Responsive down to 320 px. Specific states for user not found, organization accounts, rate limits, expired sessions, and profiles with no original repos. Axe (WCAG 2 A/AA + best practices) reports zero violations on the landing, dashboard, and report pages in both themes.

## Architecture

DevPulse is a single Next.js App Router application deployed on Vercel. There is no separate backend: API routes run as serverless functions.

```
Browser ──► POST /api/analyze          (cache miss → NDJSON stream of stage events + result)
              1. same-origin check, session lookup .................. Postgres
              2. zod-validate { username }
              3. cache lookup (username + scoring version) .......... Postgres ── hit ──► response (~20 ms)
              4. rate limit: per user + per IP ...................... Postgres
              5. GitHub GraphQL: 5 requests in 2 rounds
                   profile + 100 repos ∥ contribution calendar
                   → root files, README, manifests, workflows,
                     authored-commit counts for the top 24 repos
              6. src/engine  (pure, deterministic, ~40 ms)
                   facts → classification/weights → technologies → score + evidence
              7. AI insights: Gemini → OpenRouter → rule-based
                   untrusted text isolated · zod-validated · grounded
              8. response validated against the shared zod schema → cache
```

| Path | Responsibility |
|---|---|
| `src/engine/` | **Pure scoring engine**: no Next, Prisma, or network imports. `analyzeProfile(profile, now)`, `scoreForRole(result, role)` |
| `src/services/github/` | GraphQL client and profile fetcher (produces the engine's `ProfileInput`) |
| `src/services/ai/` | LLM providers, prompt construction, output validation, grounding filter, fallback chain |
| `src/services/analysis.ts` | The pipeline (GitHub → engine → AI), free of HTTP/DB so the eval script reuses it |
| `src/app/api/` | Route handlers: `analyze` (streams NDJSON progress), `auth/login`, `auth/callback`, `auth/logout` |
| `src/app/report/[username]/` | Public share page and its dynamic Open Graph image (`next/og`) |
| `src/app/compare/` | Side-by-side comparison |
| `src/app/api/interview-questions/`, `src/app/api/history/` | Interview questions (grounded LLM + cache) and history removal |
| `src/components/report/` | The report UI (gauge, evidence breakdown, cited insights, radar), shared by dashboard, share page, and landing demo |
| `src/demo/demo-report.json` | Static sample report for the landing page (`npm run demo:generate`) |
| `src/lib/` | Auth/sessions, rate limiter, analysis cache, env validation, shared API schemas |
| `scripts/eval-insights.mts` | Eval harness for the AI layer |
| `prisma/` | Schema and migrations (`User`, `Session`, `RateLimitBucket`, `Analysis`, `AnalysisHistory`, `InterviewQuestionSet`) |

## How scoring works

Five capped categories sum to 100. Each category is a set of signals; each signal has a maximum, a value, and the evidence that produced it.

| Category | Max | Signals |
|---|---:|---|
| Repository quality | 30 | Substantive READMEs (10) · structured docs with setup/usage (6) · deployed demos via the repo homepage field (5) · licenses (4) · descriptions + topics (5) |
| Project complexity | 25 | Multi-layer apps combining auth/database/API/realtime/payments/AI/queues/cloud, from dependencies (12) · breadth of those integrations (8) · substantial codebases (5) |
| Skill diversity | 20 | Engineering areas with code-backed technologies (12) · distinct code-backed technologies (8) |
| Activity | 15 | Weeks with contributions in the last year (8) · recency (4) · projects with ≥10 authored commits pushed this year (3) |
| Engineering practices | 10 | Automated tests (4) · CI workflows that run something (3) · static typing (2) · containerization (1) |

**Repo weights.** Each repo's contribution is multiplied by a weight: original work 1.0, single-commit bulk uploads ×0.6, repos where the user authored <25% of commits 0.5, tutorial names (`todo`, `*-clone`, `weather-app`…) or unmodified CRA/Vite/Next boilerplate READMEs 0.3, forks and empty repos 0. All discounted repos together count as at most one full repo.

**Anti-gaming properties** (each covered by a unit test):

- Keywords in a README earn nothing: complexity comes from dependencies, not prose.
- 30 empty repos, or a forks-only profile, score 0.
- Ten polished-looking tutorial clones score ~30 vs ~75 for two real projects.
- Count-based signals saturate: 50 copies of a good repo score within 3 points of 4 copies.
- Stars are not scored, so they can't be farmed.
- Results are deterministic and independent of input order; the scoring version is stamped on every report and keys the cache.

**Role weighting.** The default ("General") weights are shown above. Role presets keep each category's achieved fraction and re-weight it, and add a **stack fit** component (coverage of the role's technology areas):

| Role | Quality | Complexity | Diversity | Activity | Practices | Stack fit (areas) |
|---|---:|---:|---:|---:|---:|---|
| General | 30 | 25 | 20 | 15 | 10 | — |
| Frontend | 25 | 15 | 10 | 15 | 15 | 20 (frontend, testing) |
| Backend | 20 | 25 | 10 | 15 | 10 | 20 (backend, database, DevOps) |
| ML / AI | 20 | 15 | 10 | 15 | 10 | 30 (AI/ML) |

**Known limitations.**

- The score measures *breadth of public application engineering*. Library authors and people with one monumental repo (e.g. `torvalds`, 39) score lower than their real impact.
- Private work is invisible.
- Authored-commit counts depend on commit emails being linked to the GitHub account; if no repo has attributed commits, authorship discounts are switched off rather than penalizing the user.
- Only the 24 most relevant repos get file-level analysis.

## AI layer

- **Separation of instructions and data.** Instructions live only in the system prompt. Text a GitHub user controls (bio, repo names, descriptions, topics) is sanitized, length-capped, and passed in a delimited `<untrusted_profile_data>` block. Facts DevPulse computed are passed separately as trusted.
- **Structured, cited output.** Strengths are `{ claim, repos[] }`. Gemini uses a `responseSchema`; OpenRouter uses JSON mode; both are zod-validated.
- **Grounding filter.** After generation, strengths citing repos that don't exist (or are forks/empty) are dropped, and any strength or sentence naming a technology that wasn't detected is removed. If too few strengths survive, rule-based strengths (which cite repos by construction) fill in.
- **Resilience and cost.** Gemini → OpenRouter → rule-based, one retry per provider for 429/5xx/timeouts, a 25 s budget, "thinking" disabled on Flash models, and a global daily LLM cap.

### Eval

`npm run eval` runs the real pipeline against 8 accounts with different shapes (sparse, systems, frontend, prolific OSS, ML, framework author, ML educator, app developer) and reports schema validity, citation validity, hallucinated technologies caught by the filter, and anything ungrounded that leaked into the final output. Latest run (Gemini 2.5 Flash), see [`eval/results`](./eval/results):

| Metric | Result |
|---|---|
| Profiles completed | 8/8 |
| LLM output passing schema validation | 100% |
| Invalid repo citations | 0 |
| Undetected technologies named by the model | 0 |
| Ungrounded technologies in final output | 0 |
| Median end-to-end latency | 14.1 s |

Eight well-known profiles is a small sample; the filter's behavior on bad output is verified by unit tests with deliberately hallucinated input.

## Security

- Google OAuth 2.0 with `state` and PKCE (S256), verified in the callback.
- Opaque 256-bit session tokens in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookies; only their SHA-256 hash is stored.
- Postgres-backed rate limiting that holds across serverless instances: per user and per IP per hour, plus a global daily LLM cap.
- Same-origin checks on state-changing POST routes; logout is POST-only.
- All inputs, LLM outputs, cached rows, and API responses validated with zod; server secrets never reach the client.

## Getting started

**Prerequisites:** Node.js 20+, a PostgreSQL database (a free [Neon](https://neon.tech/) project works), a Google OAuth client, and a GitHub token.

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

### Environment variables

Every variable is documented in [`.env.example`](./.env.example).

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | recommended | Public base URL for absolute Open Graph image links |
| `DATABASE_URL` | yes | Postgres connection string (pooled is fine) |
| `DIRECT_URL` | no | Direct connection for migrations (Neon: host without `-pooler`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | yes | Google OAuth client ("Web application") |
| `GOOGLE_REDIRECT_URI` | yes | e.g. `http://localhost:3000/api/auth/callback`; must match the OAuth client |
| `GITHUB_TOKEN` | yes | The GraphQL API requires a token. A fine-grained PAT with public read-only access is enough |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | no | Primary LLM (free tier works) |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | no | Fallback LLM (free models available) |
| `RATE_LIMIT_USER_PER_HOUR`, `RATE_LIMIT_IP_PER_HOUR`, `AI_DAILY_CALL_LIMIT` | no | Limits (defaults 10 / 20 / 200) |
| `ANALYSIS_CACHE_TTL_HOURS` | no | Cache lifetime (default 24) |

With no LLM key configured, the app still works and produces rule-based insights.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm test` | Vitest unit tests (engine, grounding, schemas) |
| `npm run eval` | AI insights eval against real profiles (needs GitHub + LLM keys) |
| `npm run demo:generate` | Regenerate the landing-page sample report (`-- <username>` to pick another) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm run db:migrate` | Create/apply migrations in development |
| `npm run db:deploy` | Apply migrations in production |

### Deploying to Vercel

1. Import the repository and add the environment variables above.
2. Set `GOOGLE_REDIRECT_URI` to `https://<your-domain>/api/auth/callback` and add the same URI to the Google OAuth client.
3. Run `npm run db:deploy` against the production database whenever a migration is added.

## Tech stack

| Layer | Technology |
|---|---|
| App | Next.js 15 (App Router, route handlers), React 19, TypeScript 5 |
| UI | Tailwind CSS 4 (CSS-variable design tokens, light/dark), Geist + Instrument Serif via `next/font`, Recharts, lucide-react, `next/og` |
| Data | PostgreSQL (Neon), Prisma 6 |
| GitHub | GraphQL API v4 |
| Auth | Google OAuth 2.0 via `google-auth-library`, database sessions |
| AI | Google Gemini, OpenRouter (fallback) |
| Validation & tests | zod, Vitest |
| Hosting | Vercel |

## Roadmap

- [x] Pure, unit-tested scoring engine with per-category evidence
- [x] GitHub GraphQL (5 requests instead of ~120 REST calls + ~300 raw fetches)
- [x] Cached analyses in Postgres
- [x] Citation-checked AI insights and an eval harness
- [x] Landing page with a public sample report, streamed progress, shareable report URLs with OG images, light/dark mode, accessibility pass
- [x] Analysis history, side-by-side comparison, interview questions, PDF export, role-specific weights
- [ ] Playwright e2e tests, CI, structured logging

## Author

**R Sanjay** · [GitHub](https://github.com/sanjay7978)

## License

[MIT](./LICENSE)
