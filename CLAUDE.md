# CLAUDE.md

Context for AI coding sessions on DevPulse AI. Keep this file current when architecture or conventions change.

## What this is
A single Next.js 15 App Router app (React 19, TypeScript, Tailwind 4, Prisma 6 + PostgreSQL), deployed on Vercel. It analyzes a public GitHub profile and returns a report: detected technologies, a deterministic 0–100 score, and LLM-written insights. Google OAuth gates access. **There is no separate backend.** Everything is route handlers in `src/app/api`.

## Commands
```bash
npm run dev          # dev server on :3000
npm run typecheck    # tsc --noEmit
npm run lint         # eslint, --max-warnings=0
npm run build        # next build
npm test             # vitest run (unit tests, no network)
npm run test:e2e     # Playwright against the production build (npm run build first; local Postgres on :55432 or E2E_DATABASE_URL)
npm run screenshots  # regenerate docs/screenshots (after npm run build)
npm run eval         # AI insights eval against real profiles (needs GITHUB_TOKEN + an LLM key)
npm run ai:status    # provider chain + remaining free AI quota (OpenRouter key info; -- --gemini spends 1 Gemini request)
npm run eval:chat    # profile chat (RAG) eval; needs GEMINI_API_KEY for embeddings (answers come from Gemini, then OpenRouter) and a LOCAL pgvector Postgres (EVAL_DATABASE_URL, refuses remote hosts)
npm run eval:resume  # resume-claim extraction eval over the synthetic resumes in src/lib/__tests__/fixtures/resumes (needs an LLM key)
npm run demo:generate  # regenerate the landing-page sample report
npm run db:migrate   # prisma migrate dev (creates + applies migrations)
npm run db:deploy    # prisma migrate deploy (production)
```
Run typecheck, lint, test, and build before every commit.

## Layout
- `src/engine/`: **pure scoring engine**. No imports from Next, Prisma, `@/lib`, or the network; keep it that way. `analyzeProfile(profile, now)` is deterministic: `facts.ts` (manifests, README structure, tests/CI/typing) → `classify.ts` (repo weights + reasons) → `technology.ts` (strong vs weak evidence) → `scoring.ts` (5 categories, signals, evidence) → `grounding.ts` (tech vocabulary for LLM checks). `rules.ts` is the technology table. **Bump `SCORING_VERSION` in `index.ts` whenever results change**; it keys the cache. Tests and fixtures live in `src/engine/__tests__/`.
- `src/app/api/analyze/route.ts`: origin check → session → zod parse → cache lookup (hits return plain JSON and skip the rate limit) → rate limit → NDJSON stream of `analysisEventSchema` events (`stage` × 4, then `result` or `error`) → cache store. Errors before streaming are normal JSON responses with status codes. `src/lib/analyze-client.ts` handles both shapes.
- UI: `src/components/report/report.tsx` is the single report view, used by the dashboard (`components/analyzer`), the public `/report/[username]` page (reads `getStoredReport`, which ignores TTL so share links keep working; `noindex`), and the landing page (static `src/demo/demo-report.json`, validated at build time). The OG image is `src/app/report/[username]/opengraph-image.tsx`: every `<div>` there needs `display: flex` (Satori).
- Styling: design tokens are CSS variables in `globals.css` (`:root` light, `.dark` dark); use token classes (`bg-card`, `text-muted-foreground`, `text-subtle-foreground`, `bg-primary-soft`, `text-warning`…), never raw palette colors like `text-slate-400`, or one theme breaks. The theme class is set before paint by an inline script in `layout.tsx`. Fonts: `font-sans` (Geist), `font-mono` (Geist Mono), `font-display` (Instrument Serif).
- `src/services/analysis.ts`: `runAnalysis(username, { aiAllowed })`: GitHub → engine → AI, returning the `AnalysisResult`. No HTTP/DB, so `scripts/eval-insights.mts` reuses it.
- `src/services/github/`: GraphQL only (`GITHUB_TOKEN` required). `profile.ts` makes 5 requests: profile + 100 repos ∥ calendar, then 3 detail batches (root tree, README, manifests, workflows, authored-commit counts) for the top 24 repos. A detail batch that times out is retried without commit history.
- Phase 5 features: `src/engine/roles.ts` (`scoreForRole`, pure, also used client-side by `components/report/score-panel.tsx` and `components/compare`); `src/lib/history.ts` + `AnalysisHistory` (recorded in `/api/analyze`, cache hits included); `src/services/ai/interview.ts` + `/api/interview-questions` + `src/lib/interview-cache.ts` (`InterviewQuestionSet`, tied to the report's `analyzedAt`); `src/services/ai/fallback.ts` (`runWithFallback`, shared Gemini → OpenRouter chain for every LLM feature); PDF = `@media print` in `globals.css` + `components/report/print-button.tsx` (mark non-printing UI with `data-print-hide`).
- Phase 7 features: **job match** = `src/services/ai/job-requirements.ts` (LLM extracts requirements from the JD only; `groundRequirements` drops anything not in the text; keyword fallback) → `src/lib/job-match.ts` (pure: `canonicalizeRequirement` onto TECH_RULES/groups/languages/practice signals, `matchJob` statuses + fit score) → `/api/job-match`, with `JobRequirementSet` caching **LLM extractions only**, keyed by JD hash + `EXTRACTOR_VERSION` (bump it when the prompt or rules change). The raw JD is never stored. **Badge** = `src/lib/badge.ts` + `/api/badge/[username]` (stored report only, never starts an analysis; edge-cached via `s-maxage`; 200 placeholder for unknown users). **Next steps** = `src/lib/improvement-plan.ts` (pure, per-signal templates; a new score signal needs a template there).
- Phase 8 features: **profile chat** = `src/services/rag/chunks.ts` (pure: `factChunks` from the report = trusted; `readmeChunks` + repo descriptions = self-reported, sanitized) → `src/services/rag/index.ts` (`ensureProfileIndex`: lazy, keyed to the report's `analyzedAt`, Gemini embeddings via `src/services/ai/embeddings.ts`, vectors written with raw SQL since Prisma can't write `vector`; `retrieve`: pgvector `<=>` + full-text, fused with `reciprocalRankFusion`) → `src/services/ai/profile-chat.ts` (prompt with an `<untrusted_sources>` block, `checkAnswer` strips invalid `[S#]` and flags uncited answers) → `/api/profile-chat` (NDJSON: stage/delta/reset/result/error). Providers implement `stream()`; use `streamWithFallback` for free-text answers. **Score history** = `ScoreSnapshot` recorded in `/api/analyze` (`src/lib/score-history.ts`), `src/lib/score-diff.ts` compares within a scoring version only, `/api/score-history/[username]` (public, edge-cached; the client busts the cache with `?v=<analyzedAt>`).
- Shortlist: `/shortlist` (`src/components/shortlist/shortlister.tsx`) runs `requestAnalysis(…, { insights: "rules" })` two at a time. `/api/analyze` accepts `insights: "rules"` to skip the AI budget, and those results are cached 1 h. The JD goes once to `/api/job-requirements`; `resolveJobRequirements` (`src/services/ai/resolve-job-requirements.ts`) is shared with `/api/job-match`. Ranking and CSV are pure in `src/lib/shortlist.ts` (`csvCell` neutralizes formula-looking cells). Never put the JD in the URL.
- Resume check: `/resume-check` (`src/components/resume/`) → `POST /api/resume-check` (multipart: PDF via `unpdf` in `src/services/resume/pdf.ts`, or text). Pipeline: `normalizeResumeText` → `stripInstructions` (lines addressed to AI tools are removed in code, counted in `extraction.ignoredInstructions`) → `findGithubUsername` → `getStoredReport` (404 `REPORT_NOT_FOUND` with `details.username` → the client runs `requestAnalysis(…, { insights: "rules" })` and retries) → `redactContactDetails` → `resolveResumeClaims` (`src/services/ai/resume-claims.ts`: one LLM extraction, grounded to the text with `termPattern`, rules fallback; cached in `ResumeClaimSet` by text hash + `RESUME_EXTRACTOR_VERSION` for 7 days, LLM results only) → `checkResume` (`src/lib/resume-check.ts`, pure: skill depth via job match's `matchOne`, `matchProjects`, authorship, timeline, deterministic interview questions). The resume is never stored or logged. Reports carry `projects` (every inspected repo: dates, commits, `authoredShare` (null when GitHub can't attribute commits), code-backed tech, tests/CI), built by the engine.
- `languageShare` comes back from Postgres JSONB with keys in arbitrary order: always read it through `sortedLanguages()` / `topProgrammingLanguages()` in `src/lib/languages.ts`.
- `src/lib/analysis-cache.ts`: `Analysis` table keyed by (lowercase username, scoring version). AI results live 24 h, rule-based results 1 h. Cached rows are re-validated with zod before being served.
- `src/app/api/auth/{login,callback,logout}`: Google OAuth with state + PKCE cookies (`src/lib/google-oauth.ts`). Logout is POST-only.
- `src/lib/auth.ts`: DB sessions. The cookie holds a 32-byte base64url token; the DB stores only its SHA-256 hash (`Session.tokenHash`). Use `getSessionUser()` / `requireSessionUser()`; there is no middleware.
- `src/lib/rate-limit.ts`: Postgres fixed-window limiter (`RateLimitBucket`, atomic `INSERT … ON CONFLICT`). Never use in-memory limiters: they don't work on serverless.
- `src/lib/env.ts`: zod-validated env, split into `getAuthEnv / getGitHubEnv / getAiEnv / getRateLimitEnv / getCacheEnv` so one missing key only breaks its own feature. Every new env var goes here **and** in `.env.example`.
- `src/lib/schemas.ts`: the API wire contract (request + response zod schemas). Types are inferred from it, and both server and client validate against it.
- `src/lib/logger.ts`: dependency-free JSON logger. Wrap route handlers in `withRequestLogging("<route>", async (request, log) => …)` (request id, `X-Request-Id`, status + latency line) and log through `log`/`logger` with snake_case event names and flat fields, never `console.*` on the server. Never log tokens, cookies, emails, or IPs.
- Tests: unit tests in `__tests__` next to the code (Vitest). E2E in `e2e/` (Playwright): `global-setup.ts` migrates a local Postgres, seeds a user + session + cached reports, and writes the cookie to `e2e/.auth/user.json`; the web server runs with every external key blanked, so tests never hit the network. Don't add test-only branches to production code; seed data instead. CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit, build, and e2e on Node 22.
- `src/lib/errors.ts` + `src/lib/api.ts`: `AppError` (user-safe message, `ErrorCode`, status) and `errorResponse()` / `jsonError()`. Unknown errors are logged, never echoed.
- AI quotas: Gemini free tier = 20 text requests/day per model. `providerFetch` (`src/services/ai/types.ts`) turns a daily-quota 429 into a non-retryable `ProviderError` with `cooldownMs`; `runWithFallback`/`streamWithFallback` skip providers in cooldown (per-instance memory). `OPENROUTER_MODEL` is a comma-separated list sent as OpenRouter's `models` array; free model ids change, so check `https://openrouter.ai/api/v1/models` when the fallback starts returning 404s.
- `src/services/ai/`: `LlmProvider` interface, `gemini.ts`, `openrouter.ts`, `prompt.ts` (system prompt + trusted facts + sanitized `<untrusted_profile_data>` block), `schema.ts` (zod output validation; strengths are `{ claim, repos[] }`), `grounding.ts` (drops strengths citing invalid repos or undetected tech, removes ungrounded sentences), `rules.ts` (deterministic fallback), `index.ts` (fallback chain with a 25 s budget).

## Conventions
- Validate every external input (request bodies, LLM output, env, cached JSON) with zod; never `as`-cast untrusted JSON.
- Score signals must come from structure (dependencies, file listings, metadata, the calendar), never keywords in prose. Every awarded point needs evidence; add a unit test for any new signal, including an adversarial one.
- Anything a GitHub user can write is untrusted LLM input: sanitize it and keep it out of the system prompt.
- Route handlers: `export const runtime = "nodejs"`, wrap the body in try/catch → `errorResponse(error)`.
- Server-only modules (`env`, `prisma`, `auth`, services) must never be imported from client components.
- Stay within free tiers (Vercel Hobby: maxDuration ≤ 60 s; Gemini/OpenRouter free models; Neon free). Ask before adding paid services or heavy dependencies.
- Small, focused commits.

## Database
Migrations live in `prisma/migrations`. Change `schema.prisma`, then `npm run db:migrate -- --name <change>`. For a destructive change, hand-edit the generated SQL, as `20261015120000_hashed_sessions_rate_limits` does to clear plaintext sessions. Migrations use `DIRECT_URL` when set (`prisma.config.ts`).

## Local testing tips
- A throwaway Postgres: `docker run -d --rm --name devpulse-pg -e POSTGRES_PASSWORD=devpulse -e POSTGRES_DB=devpulse -p 55432:5432 pgvector/pgvector:pg16` (pgvector is required since Phase 8), then point `DATABASE_URL`/`DIRECT_URL` at it and run `npx prisma migrate deploy`.
- `GITHUB_TOKEN` is required (GraphQL). Locally, `GITHUB_TOKEN=$(gh auth token) npm run dev` works if the GitHub CLI is logged in.
- Without any LLM key, insights come from `rules.ts` (`insightsSource: "rules"`).

## Roadmap status
Done: Phases 2–8 (security/honesty, engine + GraphQL + grounded AI + eval, product/UX, roadmap features, e2e + CI + logging + final README, job match + badge + next steps, RAG chat + score history), shortlist mode, and the resume check. A student-hiring platform (workspaces, pipeline board) was built and reverted (PR #33) at the owner's request; don't reintroduce it unless asked. Ship one complete feature per PR. Ideas: evidence-backed resume-line suggestions, resume + JD + GitHub three-way match, README demo GIF from the launch video, AI quality dashboard. Open: a recorded demo GIF for the README. Open PRs straight against `main` (stacked PRs don't retarget unless the base branch is deleted). Test GitHub access with the scopeless token in `.env.local`, not `gh auth token`.
